// Mood Design Studio — command engine, document, undo/redo, snapping and selection. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import { findSnap, rectSelect, pickAt, orthoPoint, gridSnap } from "../src/studio/core/snap.js";
import * as E from "../src/studio/core/entities.js";

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `expected ${b}, got ${a}`);

function setup(units = { format: "mm", precision: 2 }) {
  const drawing = new Drawing(createDocument());
  let selection = [];
  let clip = [];
  const log = [];
  const view = { calls: [], zoomExtents() { this.calls.push("extents"); }, zoomBy(k) { this.calls.push(`by${k}`); }, zoomWindow(r) { this.calls.push(r); }, panBy(dx, dy) { this.calls.push([dx, dy]); } };
  const hostCalls = [];
  const eng = new CommandEngine({
    drawing, units: () => units, view,
    selection: () => selection, setSelection: (ids) => { selection = ids; },
    clipboard: { get: () => clip, set: (x) => { clip = JSON.parse(JSON.stringify(x)); } },
    host: (n) => hostCalls.push(n), onLog: (l) => log.push(l),
  });
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  return { drawing, eng, type, log, view, hostCalls, sel: () => selection, setSel: (s) => { selection = s; } };
}
const all = (d) => d.doc.order.map((id) => d.get(id));

test("LINE by command line: the spec's 4200 x 3600 example with Close", () => {
  const { drawing, type } = setup();
  type("L", "0,0", "4200,0", "4200,3600", "0,3600", "C");
  const lines = all(drawing);
  assert.equal(lines.length, 4);
  assert.deepEqual(lines.map((l) => [l.a, l.b]), [
    [{ x: 0, y: 0 }, { x: 4200, y: 0 }], [{ x: 4200, y: 0 }, { x: 4200, y: 3600 }],
    [{ x: 4200, y: 3600 }, { x: 0, y: 3600 }], [{ x: 0, y: 3600 }, { x: 0, y: 0 }],
  ]);
  close(lines.reduce((s, l) => s + E.entityLength(l), 0), 15600);
  assert.ok(lines.every((l) => l.layer === "L0"));
});

test("LINE: relative and polar input, Undo option, Enter ends, Enter again repeats", () => {
  const { drawing, eng, type } = setup();
  type("LINE", "100,100", "@500,0", "@500<90", "U", "@0,250", "");
  const ls = all(drawing);
  assert.equal(ls.length, 2);
  assert.deepEqual(ls[1].b, { x: 600, y: 350 });
  assert.equal(eng.active, false);
  eng.submitEnter(); // repeat LINE
  assert.equal(eng.name, "LINE");
  eng.cancel();
});

test("invalid input keeps the prompt and explains; zero-length segments are refused", () => {
  const { drawing, eng, type, log } = setup();
  type("L", "0,0", "banana");
  assert.equal(eng.active, true);
  assert.match(log.at(-1), /not a point|not a valid/);
  type("0,0"); // same point -> zero length
  assert.equal(drawing.count, 0);
  assert.match(log.at(-1), /invalid or zero-size/);
  type("10,0", "");
  assert.equal(drawing.count, 1);
  type("NOPE");
  assert.match(log.at(-1), /Unknown command/);
});

test("PLINE closed, RECTANG with @w,h, units in input (feet-inches)", () => {
  const { drawing, type } = setup({ format: "ftin", fraction: 16, precision: 2 });
  type("PL", "0,0", "10',0", "10',8'6\"", "C");
  const pl = all(drawing)[0];
  assert.equal(pl.type, "polyline"); assert.equal(pl.closed, true); assert.equal(pl.pts.length, 3);
  close(pl.pts[2].y, 2590.8);
  type("REC", "0,0", "@120,96"); // bare numbers are inches in an architectural drawing
  const rec = all(drawing)[1];
  close(E.entityArea(rec), 120 * 25.4 * 96 * 25.4, 1e-6);
});

test("CIRCLE centre/radius, Diameter, 2P, 3P; ARC three points and Center", () => {
  const { drawing, type, log } = setup();
  type("C", "0,0", "500");
  type("C", "2000,0", "D", "1000");
  type("C", "2P", "0,3000", "1000,3000");
  type("C", "3P", "1000,0", "0,1000", "-1000,0");
  type("C", "3P", "0,0", "1,1", "2,2");
  assert.match(log.at(-1), /straight line/);
  type("A", "1000,0", "0,1000", "-1000,0");
  type("A", "C", "0,0", "0,-500", "500,0");
  const [c1, c2, c3, c4, a1, a2] = all(drawing);
  close(c1.r, 500); close(c2.r, 500); close(c3.r, 500); assert.deepEqual(c3.c, { x: 500, y: 3000 }); close(c4.r, 1000, 1e-9);
  close(E.entityLength(a1), Math.PI * 1000, 1e-9);
  close(E.entityLength(a2), (Math.PI / 2) * 500, 1e-9); // -90° -> 0° counter-clockwise = quarter
});

test("MOVE / COPY / ROTATE / SCALE / MIRROR / ERASE with pre-selection and typed values", () => {
  const { drawing, type, setSel, eng } = setup();
  type("L", "0,0", "1000,0", "");
  const id = drawing.doc.order[0];
  setSel([id]);
  type("M", "0,0", "@200,300");
  assert.deepEqual(drawing.get(id).a, { x: 200, y: 300 });
  setSel([id]);
  type("RO", "200,300", "90");
  const r = drawing.get(id); assert.ok(Math.abs(r.b.x - 200) < 1e-9 && Math.abs(r.b.y - 1300) < 1e-9);
  setSel([id]);
  type("SC", "200,300", "2");
  close(E.entityLength(drawing.get(id)), 2000, 1e-9);
  setSel([id]);
  type("SC", "200,300", "R", "2000", "500");
  close(E.entityLength(drawing.get(id)), 500, 1e-9);
  setSel([id]);
  type("CO", "0,0", "@1000,0", "@2000,0", "");
  assert.equal(drawing.count, 3);
  setSel([id]);
  type("MI", "0,0", "0,1", "N");
  assert.equal(drawing.count, 4);
  const mir = drawing.get(drawing.doc.order[3]);
  close(mir.a.x, -200, 1e-9);
  setSel([id]);
  type("SC", "0,0", "-1");
  assert.equal(eng.active, true); // refused, asks again
  eng.cancel();
  setSel(drawing.doc.order.slice());
  type("E");
  assert.equal(drawing.count, 0);
});

test("selection prompt: commands without a pre-selection ask, Enter with nothing ends", () => {
  const { eng, type, log } = setup();
  type("M");
  assert.equal(eng.request.want, "selection");
  eng.submitSelection([]);
  assert.equal(eng.active, false);
  assert.match(log.at(-1), /Nothing selected/);
});

test("undo / redo restore exact geometry, including layer and setting changes", () => {
  const { drawing, type, setSel } = setup();
  type("REC", "0,0", "4200,3600");
  const id = drawing.doc.order[0];
  const before = JSON.stringify(drawing.get(id));
  setSel([id]);
  type("M", "0,0", "100,100");
  assert.notEqual(JSON.stringify(drawing.get(id)), before);
  drawing.undo();
  assert.equal(JSON.stringify(drawing.get(id)), before);
  drawing.redo();
  assert.deepEqual(drawing.get(id).pts[0], { x: 100, y: 100 });
  drawing.undo(); drawing.undo();
  assert.equal(drawing.count, 0);
  drawing.redo();
  assert.equal(drawing.count, 1);
  drawing.transact("Layer", (tx) => tx.addLayer({ id: "LX", name: "NEW", color: "#ff0000", linetype: "continuous", lineweight: 0.25, visible: true, locked: false, plot: true }));
  drawing.transact("Units", (tx) => tx.set("settings.units.format", "m"));
  assert.ok(drawing.layer("LX")); assert.equal(drawing.doc.settings.units.format, "m");
  drawing.undo(); drawing.undo();
  assert.equal(drawing.layer("LX"), undefined); assert.equal(drawing.doc.settings.units.format, "mm");
  // a failed transaction leaves nothing behind
  assert.throws(() => drawing.transact("bad", (tx) => { tx.add({ type: "line", a: { x: 0, y: 0 }, b: { x: 5, y: 0 } }); tx.add({ type: "line", a: { x: 0, y: 0 }, b: { x: 0, y: 0 } }); }));
  assert.equal(drawing.count, 1);
});

test("locked and hidden layers cannot be picked or window-selected; layer rules", () => {
  const { drawing, type } = setup();
  type("L", "0,0", "1000,0", "");
  const e = drawing.get(drawing.doc.order[0]);
  assert.equal(pickAt(drawing, { x: 500, y: 2 }, 5), e.id);
  const L0 = drawing.layer("L0");
  drawing.transact("lock", (tx) => tx.updateLayer({ ...L0, locked: true }));
  assert.equal(pickAt(drawing, { x: 500, y: 2 }, 5), null);
  assert.deepEqual(rectSelect(drawing, { minX: -1, minY: -1, maxX: 2000, maxY: 1 }, "window"), []);
  drawing.transact("unlock", (tx) => tx.updateLayer({ ...L0, locked: false, visible: false }));
  assert.equal(pickAt(drawing, { x: 500, y: 2 }, 5), null);
  assert.throws(() => drawing.transact("x", (tx) => tx.removeLayer("L0")), /current layer/);
  assert.throws(() => drawing.transact("x", (tx) => tx.updateLayer({ ...drawing.layer("L1"), name: "0" })), /already exists/);
});

test("window vs crossing selection in a drawing", () => {
  const { drawing, type } = setup();
  type("L", "0,0", "100,0", "");        // inside
  type("L", "50,50", "500,50", "");     // crosses
  type("C", "1000,1000", "10");         // outside
  const win = rectSelect(drawing, { minX: -10, minY: -10, maxX: 200, maxY: 200 }, "window");
  const cross = rectSelect(drawing, { minX: -10, minY: -10, maxX: 200, maxY: 200 }, "crossing");
  assert.equal(win.length, 1); assert.equal(cross.length, 2);
});

test("object snaps: endpoint, midpoint, centre, quadrant, intersection; ortho and grid", () => {
  const { drawing, type } = setup();
  type("L", "0,0", "1000,1000", "");
  type("L", "0,1000", "1000,0", "");
  type("C", "3000,0", "500");
  const s = (x, y, tol = 20) => findSnap(drawing, { x, y }, { tol });
  assert.deepEqual([s(5, 4).type, s(5, 4).point], ["endpoint", { x: 0, y: 0 }]);
  assert.equal(s(498, 503).type, "intersection"); assert.deepEqual(s(498, 503).point, { x: 500, y: 500 });
  assert.equal(s(2995, 3).type, "center");
  assert.deepEqual([s(3505, 2).type, s(3505, 2).point], ["quadrant", { x: 3500, y: 0 }]);
  assert.equal(findSnap(drawing, { x: 250, y: 250 }, { tol: 20, osnap: { midpoint: true } }), null);
  assert.equal(findSnap(drawing, { x: 250, y: 250 }, { tol: 20, osnap: { nearest: true } }).type, "nearest");
  type("L", "5000,0", "6000,0", "");
  assert.equal(s(5502, 3).type, "midpoint");
  assert.deepEqual(orthoPoint({ x: 0, y: 0 }, { x: 100, y: 30 }), { x: 100, y: 0 });
  assert.deepEqual(orthoPoint({ x: 0, y: 0 }, { x: 10, y: -80 }), { x: 0, y: -80 });
  assert.deepEqual(gridSnap({ x: 149, y: 51 }, 100), { x: 100, y: 100 });
});

test("save / reopen round trip keeps editable geometry; damaged entities are reported, not dropped", () => {
  const { drawing, type } = setup();
  type("REC", "0,0", "4200,3600");
  type("A", "1000,0", "0,1000", "-1000,0");
  const json = JSON.parse(JSON.stringify(drawing.toJSON()));
  const back = validateDocument(json);
  assert.ok(back.ok); assert.equal(back.unreadableCount, 0);
  const d2 = new Drawing(back.doc);
  assert.equal(d2.count, 2);
  assert.deepEqual(d2.get(drawing.doc.order[0]), drawing.get(drawing.doc.order[0]));
  // continue editing after reopening: new ids do not collide
  d2.transact("x", (tx) => tx.add({ type: "line", a: { x: 0, y: 0 }, b: { x: 1, y: 0 } }));
  assert.equal(new Set(d2.doc.order).size, 3);
  json.entities[json.order[0]].pts[0].x = "NaN";
  const dmg = validateDocument(json);
  assert.ok(dmg.ok); assert.equal(dmg.unreadableCount, 1); assert.equal(dmg.doc.order.length, 1);
  assert.equal(validateDocument({ schema: "other" }).ok, false);
});

test("clipboard copy / paste at an insertion point", () => {
  const { drawing, type, setSel } = setup();
  type("REC", "100,100", "200,200");
  setSel([drawing.doc.order[0]]);
  type("COPYCLIP", "PASTECLIP", "1000,1000");
  const p = drawing.get(drawing.doc.order[1]);
  assert.deepEqual(p.pts[0], { x: 1000, y: 1000 });
});

test("ZOOM / PAN reach the view; host commands are delegated", () => {
  const { type, view, hostCalls } = setup();
  type("Z", "E"); type("Z", "I"); type("P", "0,0", "100,50"); type("LA"); type("UN");
  assert.deepEqual(view.calls, ["extents", "by2", [100, 50]]);
  assert.deepEqual(hostCalls, ["LAYER", "UNITS"]);
});

test("undo after erasing from the middle restores the exact draw order; redo re-applies it", () => {
  const { drawing, type, setSel } = setup();
  for (let i = 0; i < 8; i++) type("L", `${i * 100},0`, `${i * 100 + 50},0`, "");
  const original = drawing.doc.order.slice();
  setSel([original[1], original[4], original[5], original[7]]);
  type("E");
  assert.deepEqual(drawing.doc.order, [original[0], original[2], original[3], original[6]]);
  drawing.undo();
  assert.deepEqual(drawing.doc.order, original);
  drawing.redo();
  assert.deepEqual(drawing.doc.order, [original[0], original[2], original[3], original[6]]);
  drawing.undo();
  // a step that both adds and removes (mirror with erase-source keeps ids; copy adds)
  setSel([original[0], original[3]]);
  type("CO", "0,0", "0,500", "");
  const afterCopy = drawing.doc.order.slice();
  assert.equal(afterCopy.length, 10);
  drawing.undo();
  assert.deepEqual(drawing.doc.order, original);
  drawing.redo();
  assert.deepEqual(drawing.doc.order, afterCopy);
});
