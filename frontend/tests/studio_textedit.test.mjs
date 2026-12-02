// Mood Design Studio — editing text in place (TEXTEDIT, double-click): what is edited on each kind of object, how the edit and
// the Text Editor tab's settings apply, dimension overrides with <>, table cells with Tab, the command typed (several objects,
// Undo) and started by a double-click (one object). Expected values are worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine, hasCommand } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as TE from "../src/studio/core/textedit.js";

function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => drawing.doc.settings.units,
    view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; },
    clipboard: { get: () => [], base: () => null, set() {} }, host: () => {}, onLog: (l) => log.push(l),
  });
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const ents = () => drawing.doc.order.map((id) => drawing.get(id));
  const of = (t) => ents().filter((e) => e.type === t);
  return { drawing, eng, type, log, ents, of };
}
const T = { id: "t", layer: "L0", type: "text", p: { x: 0, y: 0 }, h: 100, rot: 0, value: "HALL", hAlign: "left", vAlign: "baseline" };

test("editTarget: text, multiline text, dimension (its measurement), leader, table cell; other objects refused", () => {
  assert.deepEqual(TE.editTarget(T), { kind: "text", value: "HALL", multiline: false });
  assert.equal(TE.editTarget({ ...T, width: 1000 }).kind, "mtext");
  const dim = { id: "d", layer: "L0", type: "dim", kind: "linear", p1: { x: 0, y: 0 }, p2: { x: 2400, y: 0 }, at: { x: 1200, y: -500 }, rot: 0, h: 100 };
  assert.deepEqual(TE.editTarget(dim), { kind: "dim", value: "2400", measure: "2400", multiline: false });
  assert.equal(TE.editTarget({ ...dim, text: "<> MAX" }).value, "<> MAX", "an override is edited as it is stored");
  assert.equal(TE.editTarget({ id: "l", layer: "L0", type: "leader", pts: [{ x: 0, y: 0 }, { x: 500, y: 500 }], text: "NOTE", h: 100 }).value, "NOTE");
  assert.match(TE.editTarget({ id: "c", layer: "L0", type: "circle", c: { x: 0, y: 0 }, r: 5 }).error, /TEXTEDIT edits text/);
});

test("applyEdit: new text (single-line stays one line), emptied text goes, the Text Editor settings, errors", () => {
  const one = TE.applyEdit(T, TE.editTarget(T), "LIVING\nROOM");
  assert.equal(one.entity.value, "LIVING ROOM", "single-line text has no line breaks");
  assert.deepEqual(TE.applyEdit(T, TE.editTarget(T), "   "), { remove: true });
  const M = { ...T, width: 1000, vAlign: "top", style: "NOTES" };
  const r = TE.applyEdit(M, TE.editTarget(M), "A\nB", { h: 150, justify: "MC", width: 2000, wf: 0.8, style: "Standard" });
  assert.equal(r.entity.value, "A\nB");
  assert.deepEqual([r.entity.h, r.entity.vAlign, r.entity.hAlign, r.entity.width, r.entity.wf, r.entity.style], [150, "middle", "center", 2000, 0.8, undefined]);
  assert.equal(TE.applyEdit({ ...M, wf: 0.8 }, TE.editTarget(M), "A", { wf: 1 }).entity.wf, undefined, "width factor 1 = none stored");
  assert.equal(TE.justifyOf(r.entity), "MC");
  assert.match(TE.applyEdit(M, TE.editTarget(M), "A", { h: 0 }).error, /greater than zero/);
  assert.match(TE.applyEdit(M, TE.editTarget(M), "A", { justify: "XX" }).error, /Use one of TL/);
  assert.match(TE.applyEdit(M, TE.editTarget(M), "x".repeat(10001)).error, /10000 characters/);
  assert.ok(E.isValid(r.entity));
});

test("dimension text: <> stands for the measurement; empty, <> or the measurement itself removes the override", () => {
  const dim = { id: "d", layer: "L0", type: "dim", kind: "linear", p1: { x: 0, y: 0 }, p2: { x: 1200, y: 0 }, at: { x: 600, y: -500 }, rot: 0, h: 100 };
  const t = TE.editTarget(dim);
  const max = TE.applyEdit(dim, t, "<> MAX").entity;
  assert.equal(max.text, "<> MAX");
  assert.equal(E.dimGeometry(max).text.value, "1200 MAX", "drawn as 1200 MAX");
  assert.equal(E.dimGeometry({ ...dim, kind: "radius", p1: { x: 0, y: 0 }, p2: { x: 300, y: 0 }, text: "<> TYP" }).text.value, "R300 TYP");
  for (const v of ["", "<>", "1200"]) assert.equal(TE.applyEdit(max, t, v).entity.text, undefined, `"${v}"`);
  assert.equal(TE.applyEdit(dim, t, "APPROX 1.2 M").entity.text, "APPROX 1.2 M");
});

test("table cells: the cell under the point; Tab order skips the hidden cells of merged ranges", () => {
  const t = setup();
  t.type("TABLE", "2", "2", "W", "600", "0,0", "TITLE", "A", "B", "x1", "y1", ".");
  const tb = t.of("table")[0];
  const L = E.tableLayout(tb);
  const at = (r, c) => ({ x: (L.X[c] + L.X[c + 1]) / 2, y: (L.Y[r] + L.Y[r + 1]) / 2 });   // the table sits at 0,0, not turned
  const target = TE.editTarget(tb, { point: at(2, 1) });
  assert.deepEqual([target.kind, target.cell, target.value], ["cell", { r: 2, c: 1 }, "y1"]);
  assert.deepEqual(TE.nextCell(tb, { r: 0, c: 0 }), { r: 1, c: 0 }, "the title spans both columns: (0, 1) is skipped");
  assert.deepEqual(TE.nextCell(tb, { r: 1, c: 0 }, "prev"), { r: 0, c: 0 });
  assert.equal(TE.nextCell(tb, { r: 3, c: 1 }), null);
  assert.match(TE.editTarget(tb, { point: { x: 5000, y: 5000 } }).error, /inside a cell/);
});

test("TEXTEDIT from a double-click: one object, the answer applied in one undo step, Esc / an empty answer leaves it", () => {
  const t = setup();
  t.type("TEXT", "0,0", "100", "0", "HALL", "");
  const id = t.drawing.doc.order[0];
  assert.ok(hasCommand("TEXTEDIT") && t.eng.resolve("ED") === "TEXTEDIT" && t.eng.resolve("DDEDIT") === "TEXTEDIT");
  t.eng.start("TEXTEDIT", { id });
  assert.equal(t.eng.request.want, "textedit");
  assert.equal(t.eng.request.target.value, "HALL");
  t.eng.submitTextEdit("KITCHEN", {});
  assert.equal(t.drawing.get(id).value, "KITCHEN");
  assert.equal(t.eng.active, false, "a double-click edits one object");
  assert.equal(t.drawing.undo(), "Edit text");
  assert.equal(t.drawing.get(id).value, "HALL");
  t.eng.start("TEXTEDIT", { id }); t.eng.submitTextEdit(null);
  assert.equal(t.drawing.get(id).value, "HALL"); assert.equal(t.eng.active, false);
  t.eng.start("TEXTEDIT", { id }); t.type("");
  assert.equal(t.drawing.get(id).value, "HALL", "Enter with nothing typed leaves it");
  // emptied: the text goes
  t.eng.start("TEXTEDIT", { id }); t.eng.submitTextEdit("  ");
  assert.equal(t.drawing.get(id), undefined);
  assert.match(t.log.at(-1), /emptied, so it was deleted/);
});

test("TEXTEDIT typed: picks objects one after another (Undo takes back the last edit), \\P makes a new line in MText", () => {
  const t = setup();
  t.type("TEXT", "0,0", "100", "0", "HALL", "", "MTEXT", "0,1000", "H", "100", "1000,500", "NOTE", "");
  const [a, b] = t.drawing.doc.order;
  t.type("TEXTEDIT", "50,50");                                       // inside the text's box
  assert.equal(t.eng.request.want, "textedit");
  t.type("LOBBY");
  assert.match(t.eng.prompt, /Select an annotation object or \[Undo\]/, "it asks for the next object");
  t.type("50,950", "FIRST\\PSECOND");
  assert.equal(t.drawing.get(b).value, "FIRST\nSECOND");
  t.type("U");
  assert.equal(t.drawing.get(b).value, "NOTE");
  assert.equal(t.drawing.get(a).value, "LOBBY");
  t.type("3000,3000");
  assert.match(t.log.at(-1), /Nothing to pick there/);
  t.type("");
  assert.equal(t.eng.active, false);
});

test("TEXTEDIT on a table: Tab goes on to the next cell in the same command; a locked layer is refused", () => {
  const t = setup();
  t.type("TABLE", "2", "1", "W", "600", "0,0", "T", "A", "B", ".");
  const tb = t.of("table")[0];
  t.eng.start("TEXTEDIT", { id: tb.id, point: { x: 300, y: -(tb.rows[0] + tb.rows[1] + tb.rows[2] / 2) } });
  assert.deepEqual(t.eng.request.target.cell, { r: 2, c: 0 });
  t.eng.submitTextEdit("Oak", {}, "next");
  assert.deepEqual(t.eng.request.target.cell, { r: 2, c: 1 }, "on to the next cell");
  t.eng.submitTextEdit("Teak", {});
  assert.equal(t.eng.active, false);
  assert.deepEqual(t.drawing.get(tb.id).cells[2], ["Oak", "Teak"]);
  t.drawing.transact("lock", (tx) => tx.updateLayer({ ...t.drawing.layer("L0"), locked: true }));
  t.eng.start("TEXTEDIT", { id: tb.id, point: { x: 10, y: -10 } });
  assert.match(t.log.at(-1), /locked or hidden layer/);
  assert.equal(t.eng.active, false);
});
