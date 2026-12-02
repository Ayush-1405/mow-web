// Mood Design Studio — the double-click editors (batch D): a block copy's own attribute settings (Enhanced Attribute Editor,
// insert.ao), Edit Attribute Definition (TEXTEDIT on an attribute definition), the Hatch Editor's rules (pattern, scale, angle,
// origin, colour, layer, Match Properties, Recreate boundary, draw order) and the commands EATTEDIT, HATCHEDIT, -HATCHEDIT,
// HATCHSETORIGIN, HATCHTOBACK; DXF out and back. Expected values worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as A from "../src/studio/core/attribs.js";
import * as HE from "../src/studio/core/hatchedit.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";
import { readDxf } from "../src/studio/io/dxf/read.js";
import { dxfToDocument } from "../src/studio/io/dxfImport.js";
import { pickAt } from "../src/studio/core/snap.js";

const close = (a, b, eps = 1e-6, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const closePt = (p, q, eps = 1e-6, m = "") => { close(p.x, q.x, eps, `${m} x`); close(p.y, q.y, eps, `${m} y`); };
const D90 = Math.PI / 2;

function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [], hosts = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; },
    clipboard: { get: () => [], blocks: () => [], set() {} },
    host: (n, a) => hosts.push([n, a]), onLog: (l) => log.push(l),
  });
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const layer = drawing.doc.layers[0].id;
  const add = (...ents) => { const ids = []; drawing.transact("seed", (tx) => ents.forEach((e) => ids.push(tx.add({ layer, color: null, ...e }).id))); return ids; };
  return { drawing, eng, type, log, hosts, add, layer, sel: (ids) => { selection = ids; }, selection: () => selection };
}
const all = (d) => d.doc.order.map((id) => d.get(id));
const inserts = (d) => all(d).filter((e) => e.type === "insert");
const square = (x, y, w) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + w }, { x, y: y + w }];

/** A room tag block: a 1000 square and the attribute ROOM at 100,500 (height 100), inserted at 5000,0, scale 2, turned 90°. */
function roomTag(t) {
  t.add({ type: "polyline", pts: square(0, 0, 1000), closed: true });
  t.type("ATTDEF", "room", "Room name", "ROOM", "100,500", "100");
  t.sel(t.drawing.doc.order.slice());
  t.type("BLOCK", "ROOMTAG", "0,0");
  t.type("INSERT", "ROOMTAG", "5000,0", "2", "90", "MASTER BEDROOM");
  return inserts(t.drawing)[1];
}

test("a copy's attributes as the Enhanced Attribute Editor lists them: drawing coordinates, height, rotation, properties", () => {
  const t = setup();
  const ins = roomTag(t);
  const [r] = A.attribRows(ins);
  assert.equal(r.tag, "ROOM"); assert.equal(r.prompt, "Room name"); assert.equal(r.value, "MASTER BEDROOM");
  // local (100,500) × 2 = (200,1000); turned 90°: (-1000,200); + (5000,0) = (4000,200)
  closePt(r.p, { x: 4000, y: 200 });
  close(r.h, 200); close(r.rot, D90);
  assert.equal(r.hAlign, "left"); assert.equal(r.vAlign, "baseline"); assert.equal(r.style, "Standard");
  assert.equal(r.layer, ins.layer); assert.equal(r.color, null);
  // saved unchanged: nothing of its own is kept
  const same = A.applyAttribRows(ins, A.attribRows(ins));
  assert.equal(same.ao, undefined);
  assert.deepEqual(same.attrs, ins.attrs);
});

test("Text Options and Properties change this copy only, in the block's coordinates (they follow when the copy moves or scales)", () => {
  const t = setup();
  const ins = roomTag(t);
  const rows = A.attribRows(ins).map((r) => ({ ...r, value: "KITCHEN", h: 300, rot: 0, wf: 0.8, color: "#ff0000" }));
  const next = A.applyAttribRows(ins, rows);
  assert.equal(next.attrs.ROOM, "KITCHEN");
  // world height 300 at scale 2 = 150 in the block; world 0° in a copy turned 90° = 270° in the block
  close(next.ao.ROOM.h, 150); close(next.ao.ROOM.rot, 3 * D90); close(next.ao.ROOM.wf, 0.8);
  assert.equal(next.ao.ROOM.color, "#ff0000");
  assert.equal(next.ao.ROOM.p, undefined, "the place did not change");
  assert.ok(E.isValid(next));
  t.drawing.transact("Edit attributes", (tx) => tx.update(next));
  const txt = E.insertChildren(t.drawing.get(ins.id)).find((c) => c.type === "text");
  assert.equal(txt.value, "KITCHEN"); close(txt.h, 300); close(G.normAngle(txt.rot), 0); assert.equal(txt.color, "#ff0000");
  closePt(txt.p, { x: 4000, y: 200 });
  // the other copy (the block made in place) is not changed
  assert.equal(inserts(t.drawing)[0].ao, undefined);
  // scaling the copy by 2 about its insertion point: the attribute grows with it
  const big = E.transform(t.drawing.get(ins.id), G.mScale(2, ins.p));
  close(E.insertChildren(big).find((c) => c.type === "text").h, 600);
  // one undo step
  t.drawing.undo();
  assert.equal(t.drawing.get(ins.id).ao, undefined);
  assert.equal(t.drawing.get(ins.id).attrs.ROOM, "MASTER BEDROOM");
});

test("justification changes keep the text in place; the block's own definition stays as it was", () => {
  // "AB" at 0,0, height 10, Left: the box is 2 × 6.2 = 12.4 wide, 10 high
  const t0 = { p: { x: 0, y: 0 }, h: 10, rot: 0, value: "AB", hAlign: "left", vAlign: "baseline" };
  const mc = A.reanchor(t0, "center", "middle");
  closePt(mc.p, { x: 6.2, y: 5 }); assert.equal(mc.hAlign, "center"); assert.equal(mc.vAlign, "middle");
  const tr = A.reanchor(t0, "right", "top");
  closePt(tr.p, { x: 12.4, y: 10 });
  const back = A.reanchor(tr, "left", "baseline");
  closePt(back.p, { x: 0, y: 0 });
  // turned 90°: the box runs up the Y axis
  closePt(A.reanchor({ ...t0, rot: D90 }, "center", "middle").p, { x: -5, y: 6.2 });
  assert.deepEqual(A.justOf("Middle center"), { hAlign: "center", vAlign: "middle" });
  assert.equal(A.justName("right", "baseline"), "Right");
  // in a copy: the row's new place and justification are stored for the copy, the definition keeps Left
  const t = setup();
  const ins = roomTag(t);
  const [r] = A.attribRows(ins);
  const moved = A.applyAttribRows(ins, [{ ...r, ...A.reanchor(r, "center", "middle") }]);
  assert.equal(moved.ao.ROOM.hAlign, "center"); assert.equal(moved.ao.ROOM.vAlign, "middle");
  assert.ok(moved.ao.ROOM.p);
  const def = E.getBlock(ins.block).ents.find((k) => k.type === "attdef");
  assert.equal(def.hAlign, "left");
  // drawn where it was: the box's corners are the same before and after
  const box = (e) => E.textBox(E.insertChildren(e).find((c) => c.type === "text")).map((p) => [Math.round(p.x * 1e6) / 1e6, Math.round(p.y * 1e6) / 1e6]).sort();
  assert.deepEqual(box(moved), box(ins));
});

test("a copy's own settings are checked: wrong ones make the object invalid", () => {
  assert.equal(A.validAo(undefined), true);
  assert.equal(A.validAo({ ROOM: { h: 10, rot: 1, hAlign: "center", color: null, lineweight: 0.25, layer: "L1", p: { x: 1, y: 2 } } }), true);
  for (const bad of [{ ROOM: { h: 0 } }, { ROOM: { hAlign: "middle" } }, { ROOM: { color: "red" } }, { ROOM: { lineweight: 5 } }, { ROOM: { odd: 1 } }, { "TWO WORDS": { h: 1 } }, [], null])
    assert.equal(A.validAo(bad), false, JSON.stringify(bad));
  const inv = A.mInvert(G.mMultiply(G.mTranslate(5, 7), G.mRotate(0.3)));
  closePt(G.mApply(inv, { x: 5, y: 7 }), { x: 0, y: 0 });
  assert.equal(A.mInvert([0, 0, 0, 0, 1, 1]), null);
});

test("EATTEDIT: picks a block with attributes and opens the editor; a block without them is refused", () => {
  const t = setup();
  const ins = roomTag(t);
  t.type("EATTEDIT", "5000,200");
  assert.deepEqual(t.hosts.at(-1), ["EATTEDIT", ins.id]);
  t.eng.start("EATTEDIT", { id: ins.id });
  assert.deepEqual(t.hosts.at(-1), ["EATTEDIT", ins.id], "a double-click passes the block");
  t.add({ type: "circle", c: { x: 0, y: 0 }, r: 50 });
  t.sel([t.drawing.doc.order.at(-1)]);
  t.type("BLOCK", "DOT", "0,0");
  const dot = inserts(t.drawing).at(-1);
  const n = t.hosts.length;
  t.eng.start("EATTEDIT", { id: dot.id });
  assert.equal(t.hosts.length, n);
  assert.ok(t.log.some((l) => /no editable attributes/.test(l)));
});

test("TEXTEDIT on an attribute definition opens Edit Attribute Definition; a click picks one (it used to recurse without end)", () => {
  const t = setup();
  t.type("ATTDEF", "code", "Cabinet code", "C1", "0,0", "100");
  const ad = all(t.drawing).find((e) => e.type === "attdef");
  t.type("TEXTEDIT", "20,50");
  assert.deepEqual(t.hosts.at(-1), ["ATTDEFEDIT", ad.id]);
  assert.equal(pickAt(t.drawing, { x: 20, y: 50 }, 1), ad.id);
});

test("the Hatch Editor's rules: pattern, scale, angle, origin buttons, colour, layer, *VARIES*", () => {
  const h = { id: "h1", type: "hatch", layer: "L", color: null, loops: [square(100, 200, 1000)], pattern: "ANSI31", scale: 1, angle: 0 };
  let r = HE.changeHatch(h, { pattern: "net", scale: 20, angle: Math.PI / 4 });
  assert.equal(r.entity.pattern, "NET"); assert.equal(r.entity.scale, 20); close(r.entity.angle, Math.PI / 4);
  assert.ok(HE.changeHatch(h, { scale: 0 }).error);
  assert.ok(HE.changeHatch(h, { pattern: "NOPE" }).error);
  closePt(HE.changeHatch(h, { origin: "BL" }).entity.o, { x: 100, y: 200 });
  closePt(HE.changeHatch(h, { origin: "TR" }).entity.o, { x: 1100, y: 1200 });
  closePt(HE.changeHatch(h, { origin: "C" }).entity.o, { x: 600, y: 700 });
  closePt(HE.changeHatch(h, { origin: { x: 3, y: 4 } }).entity.o, { x: 3, y: 4 });
  assert.equal(HE.changeHatch({ ...h, o: { x: 1, y: 1 } }, { origin: null }).entity.o, undefined, "Use Current Origin: back to 0,0");
  // a pattern read from an AutoCAD file keeps its definition until a built-in pattern is chosen
  const imported = { ...h, pattern: "AR-CONC", def: [[50, 0, 0, 4, -6, 3, -5]] };
  assert.ok(HE.changeHatch(imported, { scale: 2 }).entity.def);
  const swapped = HE.changeHatch(imported, { pattern: "ANSI31" }).entity;
  assert.equal(swapped.def, undefined); assert.equal(swapped.pattern, "ANSI31");
  assert.equal(HE.changeHatch(h, { color: "#ff0000", layer: "M" }).entity.color, "#ff0000");
  assert.equal(HE.common([h, { ...h, scale: 2 }], (e) => e.scale), HE.VARIES);
  assert.equal(HE.common([h, { ...h }], (e) => e.pattern), "ANSI31");
  // Match Properties copies pattern, scale and angle, not the origin
  const m = HE.matchHatch({ ...h, o: { x: 9, y: 9 } }, imported);
  assert.equal(m.pattern, "AR-CONC"); assert.deepEqual(m.def, imported.def); closePt(m.o, { x: 9, y: 9 });
  // Recreate boundary: one closed polyline per loop, on the hatch's layer
  const b = HE.boundaryOf({ ...h, loops: [square(0, 0, 10), square(2, 2, 2)] });
  assert.equal(b.length, 2); assert.ok(b.every((p) => p.closed && p.layer === "L" && p.pts.length === 4));
});

test("-HATCHEDIT, HATCHSETORIGIN, HATCHTOBACK, and HATCHEDIT's Match Properties; one undo step each", () => {
  const t = setup();
  const [line] = t.add({ type: "line", a: { x: -100, y: 500 }, b: { x: 2000, y: 500 } });
  const [h1, h2] = t.add(
    { type: "hatch", loops: [square(0, 0, 1000)], pattern: "ANSI31", scale: 1, angle: 0 },
    { type: "hatch", loops: [square(3000, 0, 1000)], pattern: "BRICK", scale: 5, angle: 0 });
  t.sel([h1]);
  t.type("-HATCHEDIT", "P", "NET", "2", "45", "");
  let e = t.drawing.get(h1);
  assert.equal(e.pattern, "NET"); assert.equal(e.scale, 2); close(e.angle, Math.PI / 4);
  t.drawing.undo();
  assert.equal(t.drawing.get(h1).pattern, "ANSI31", "one undo step");
  t.sel([h1]);
  t.type("-HATCHEDIT", "O", "S", "TR", "B", "");
  closePt(t.drawing.get(h1).o, { x: 1000, y: 1000 });
  const polys = all(t.drawing).filter((x) => x.type === "polyline");
  assert.equal(polys.length, 1); assert.equal(polys[0].pts.length, 4);
  // HATCHSETORIGIN with a point
  t.sel([h1]);
  t.type("HATCHSETORIGIN", "250,250");
  closePt(t.drawing.get(h1).o, { x: 250, y: 250 });
  // HATCHTOBACK: both hatches behind the line
  t.type("HATCHTOBACK");
  const order = t.drawing.doc.order;
  assert.ok(order.indexOf(h1) < order.indexOf(line) && order.indexOf(h2) < order.indexOf(line));
  assert.ok(t.log.some((l) => /2 hatch objects sent to back/.test(l)));
  // Match Properties (from the Hatch Editor): h1 takes h2's pattern, scale and angle
  t.eng.start("HATCHEDIT", { match: [h1] });
  t.type("3500,500");
  e = t.drawing.get(h1);
  assert.equal(e.pattern, "BRICK"); assert.equal(e.scale, 5);
  closePt(e.o, { x: 250, y: 250 }, 1e-6, "the origin stays");
  // HATCHEDIT typed: picks the hatch and leaves it selected (the Hatch Editor tab shows)
  t.sel([]);
  t.type("HE", "3500,500");
  assert.deepEqual(t.selection(), [h2]);
});

test("DXF: a copy's own attribute settings are written to its ATTRIB and read back; an ATTRIB AutoCAD moved stays where it is", () => {
  const t = setup();
  const ins = roomTag(t);
  const rows = A.attribRows(ins).map((r) => ({ ...r, h: 300, rot: 0, wf: 0.8, color: "#ff0000" }));
  t.drawing.transact("Edit attributes", (tx) => tx.update(A.applyAttribRows(ins, rows)));
  const { text } = documentToDxf(JSON.parse(JSON.stringify(t.drawing.doc)));
  // the ATTRIB record as (code, value) pairs
  const L = text.split("\r\n");
  const pairs = []; for (let i = 0; i + 1 < L.length; i += 2) pairs.push([L[i].trim(), L[i + 1]]);
  const recs = pairs.map(([c, v], i) => (c === "0" && v === "ATTRIB" ? new Map(pairs.slice(i + 1, pairs.findIndex(([k], j) => j > i && k === "0"))) : null)).filter(Boolean);
  assert.equal(recs.length, 2, "one ATTRIB per copy");
  const rec = recs.find((m) => m.get("1") === "MASTER BEDROOM");
  assert.ok(rec, "the changed copy's ATTRIB");
  assert.equal(rec.get("62"), "1", "red");
  close(Number(rec.get("40")), 300, 1e-9, "height");
  close(Number(rec.get("41")), 0.8, 1e-9, "width factor");
  assert.equal(rec.has("50"), false, "rotation 0 is not written");
  const back = dxfToDocument(readDxf(text), { unit: "mm" }).doc;
  const bi = Object.values(back.entities).filter((e) => e.type === "insert").find((e) => e.attrs?.ROOM === "MASTER BEDROOM" && Math.abs(e.p.x - 5000) < 1e-6);
  assert.ok(bi, "the copy came back");
  assert.ok(bi.ao?.ROOM, "with its own settings");
  const r = A.attribRows(bi)[0];
  close(r.h, 300, 1e-6); close(G.normAngle(r.rot), 0, 1e-6); closePt(r.p, { x: 4000, y: 200 }, 1e-6);
});
