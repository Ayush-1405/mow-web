// Mood Design Studio — Phase 3 batch 4: polylines with arc segments (PLINE Arc, FILLET Polyline, JOIN with arcs, OFFSET,
// EXPLODE, BREAK on arcs), associative dimensions, geometric constraints. Expected values worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as M from "../src/studio/core/modify.js";

const close = (a, b, eps = 1e-6, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const closePt = (p, q, eps = 1e-6) => { close(p.x, q.x, eps, "x"); close(p.y, q.y, eps, "y"); };
const base = { layer: "L0", color: null };
function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; },
    clipboard: { get: () => [], set: () => {} }, host: () => {}, onLog: (l) => log.push(l),
  });
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const add = (...ents) => drawing.transact("seed", (tx) => ents.map((e) => tx.add({ ...e, id: undefined })));
  return { drawing, eng, type, log, add, sel: (s) => { selection = s; } };
}
const all = (d) => d.doc.order.map((id) => d.get(id));
const line = (ax, ay, bx, by) => ({ type: "line", ...base, a: { x: ax, y: ay }, b: { x: bx, y: by } });

// ------------------------------------------------------------------ arcs in polylines
test("bulge geometry: half circle and quarter circle", () => {
  let a = G.bulgeArc({ x: 0, y: 0 }, { x: 10, y: 0 }, 1);                  // bulge 1 = 180°: centre on the chord middle
  closePt(a.c, { x: 5, y: 0 }); close(a.r, 5);
  a = G.bulgeArc({ x: 0, y: 0 }, { x: 10, y: 0 }, Math.tan(Math.PI / 8));  // 90°: r = 10 / (2 sin 45°) = 7.0711, centre (5,5)
  close(a.r, 10 / Math.SQRT2); closePt(a.c, { x: 5, y: 5 });
  // leaving (1000,0) heading +x and ending at (1000,1000): a half circle -> bulge 1
  close(G.bulgeFromTangent({ x: 1000, y: 0 }, { x: 1, y: 0 }, { x: 1000, y: 1000 }), 1);
});

test("a closed polyline with a half-circle top: area, length, extents, points along it", () => {
  // square 0..10 with the top edge (10,10) -> (0,10) bulged 1: a half circle bulging up to y = 15
  const p = { id: "p", type: "polyline", ...base, pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], closed: true, b: [0, 0, 1, 0] };
  assert.ok(E.isValid(p));
  close(E.entityArea(p), 100 + (Math.PI * 25) / 2);                           // 100 + half of π·5² = 139.27
  close(E.entityLength(p), 30 + 5 * Math.PI);
  close(E.bbox(p).maxY, 15);
  closePt(M.pointAt(p, 2.5), { x: 5, y: 15 });                                // halfway along the arc segment
  close(M.paramAt(p, { x: 5, y: 15.2 }), 2.5, 1e-9);
  const part = M.subCurve(p, 2.25, 2.75);                                     // a quarter of the half circle each side of the top
  close(part.b[0], Math.tan(Math.PI / 8), 1e-9);
  closePt(part.pts[0], G.arcPoint({ x: 5, y: 10 }, 5, Math.PI / 4), 1e-9);    // the part runs 45° -> 135° over the top
  closePt(part.pts[1], G.arcPoint({ x: 5, y: 10 }, 5, (3 * Math.PI) / 4), 1e-9);
  // mirrored: the arc turns the other way but bulges the same way in the drawing
  const m = E.transform(p, G.mMirror({ x: 0, y: 0 }, { x: 0, y: 1 }));
  assert.equal(m.b[2], -1); close(E.entityArea(m), 100 + (Math.PI * 25) / 2);
});

test("PLINE with A (arc) mode: tangent half circle, then L back to lines", () => {
  const { drawing, type } = setup();
  type("PL", "0,0", "1000,0", "A", "1000,1000", "L", "0,1000", "");
  const p = all(drawing)[0];
  assert.equal(p.b.length, 4); [0, 1, 0, 0].forEach((v, i) => close(p.b[i], v, 1e-12));
  close(E.entityLength(p), 2000 + 500 * Math.PI);
  const arc = E.pieces(p)[1];
  closePt(arc.c, { x: 1000, y: 500 }); close(arc.r, 500);
});

test("FILLET P rounds every corner of a polyline; one undo puts the corners back", () => {
  const { drawing, type } = setup();
  type("REC", "0,0", "1000,1000");
  type("F", "R", "100", "P", "500,0");
  const p = all(drawing)[0];
  assert.equal(p.pts.length, 8);
  close(E.entityArea(p), 1e6 - (4 - Math.PI) * 100 * 100);                    // each corner loses 100² − π·100²/4
  close(E.entityLength(p), 4 * 800 + 2 * Math.PI * 100);
  drawing.undo();
  assert.equal(all(drawing)[0].pts.length, 4);
});

test("JOIN makes one polyline from lines and an arc; OFFSET and EXPLODE keep the arc", () => {
  const { drawing, type, add, sel } = setup();
  add(line(0, 0, 1000, 0), { type: "arc", ...base, c: { x: 1000, y: 500 }, r: 500, a0: -Math.PI / 2, a1: Math.PI / 2 }, line(1000, 1000, 0, 1000));
  sel(drawing.doc.order.slice());
  type("J");
  const p = all(drawing)[0];
  assert.equal(all(drawing).length, 1); assert.equal(p.closed, false);
  close(E.entityLength(p), 2000 + 500 * Math.PI);
  // offset 100 to the inside: the straight parts move in by 100, the arc becomes r 400 about the same centre
  const o = M.offset(p, 100, { x: 500, y: 500 }).add;
  closePt(o.pts[0], { x: 0, y: 100 }); closePt(o.pts[1], { x: 1000, y: 100 }); closePt(o.pts[2], { x: 1000, y: 900 }); closePt(o.pts[3], { x: 0, y: 900 });
  close(E.pieces({ ...o, id: "o" })[1].r, 400);
  const parts = M.explode(p);
  assert.deepEqual(parts.map((x) => x.type), ["line", "arc", "line"]);
  close(parts[1].r, 500);
});

// ------------------------------------------------------------------ associative dimensions
test("a dimension snapped to a wall's ends follows the wall: stretched, moved, undone, deleted", () => {
  const { drawing, eng, type, add } = setup();
  add(line(0, 0, 1000, 0));
  const wall = all(drawing)[0];
  type("DLI");
  eng.submitPoint({ x: 0, y: 0 }, { point: { x: 0, y: 0 }, type: "endpoint", entityId: wall.id });
  eng.submitPoint({ x: 1000, y: 0 }, { point: { x: 1000, y: 0 }, type: "endpoint", entityId: wall.id });
  type("500,-300");
  let d = all(drawing)[1];
  assert.ok(d.assoc?.p1 && d.assoc?.p2);
  // lengthen the wall to 1500: the dimension now reads 1500
  drawing.transact("edit", (tx) => tx.update({ ...wall, b: { x: 1500, y: 0 } }));
  d = drawing.get(d.id);
  closePt(d.p2, { x: 1500, y: 0 }); assert.equal(E.dimGeometry(d).measure, "1500");
  // move the wall up 200: both points and the dimension line move together
  drawing.transact("move", (tx) => tx.update(E.transform(drawing.get(wall.id), G.mTranslate(0, 200))));
  d = drawing.get(d.id);
  closePt(d.p1, { x: 0, y: 200 }); closePt(d.at, { x: 500, y: -100 });
  drawing.undo(); drawing.undo();
  closePt(drawing.get(d.id).p2, { x: 1000, y: 0 });
  // dragging a dimension point by its grip detaches that point
  const g = E.moveGrip(drawing.get(d.id), 0, { x: -50, y: 0 });
  assert.equal(g.assoc.p1, undefined); assert.ok(g.assoc.p2);
  // deleting the wall leaves the dimension, no longer attached
  drawing.transact("del", (tx) => tx.remove(wall.id));
  assert.equal(drawing.get(d.id).assoc, undefined);
  // copies of a dimension never follow the original's objects
  assert.equal(M.rectArray([{ ...d, assoc: { p1: { id: "x", i: 0, type: "endpoint" } } }], 1, 2, 0, 100)[0].assoc, undefined);
});

// ------------------------------------------------------------------ constraints
test("constraints: parallel follows the leading line; horizontal, equal, coincident; fix protects", () => {
  const { drawing, type, add } = setup();
  add(line(0, 0, 1000, 0), line(0, 0, 800, 600));                                  // L2 is 1000 long at 36.87°
  const [L1, L2] = all(drawing);
  type("GCPA", "500,0", "400,300");
  // L2 turns about its middle (400,300) to lie parallel: (-100,300) -> (900,300)
  closePt(drawing.get(L2.id).a, { x: -100, y: 300 }); closePt(drawing.get(L2.id).b, { x: 900, y: 300 });
  // turn L1 upright: L2 follows (about its middle again)
  drawing.transact("rotate", (tx) => tx.update({ ...drawing.get(L1.id), b: { x: 0, y: 1000 } }));
  closePt(drawing.get(L2.id).a, { x: 400, y: -200 }); closePt(drawing.get(L2.id).b, { x: 400, y: 800 });
  drawing.undo();
  closePt(drawing.get(L2.id).b, { x: 900, y: 300 });

  add(line(5000, 0, 6000, 300), line(7000, 0, 7000, 500), line(8000, 500, 9000, 500));
  const [, , L3, L4, L5] = all(drawing);
  type("GCH", "5500,150");
  closePt(drawing.get(L3.id).b, { x: 6000, y: 0 });                                 // made horizontal: end moved to y = 0
  type("GCE", "5500,0", "7000,250");
  closePt(drawing.get(L4.id).b, { x: 7000, y: 1000 });                              // as long as L3 (1000)
  type("GCC", "5990,0", "8010,500");
  closePt(drawing.get(L5.id).a, { x: 6000, y: 0 });                                 // L5's near end moved onto L3's end
  type("GCF", "5500,0");
  assert.throws(() => drawing.transact("edit", (tx) => tx.update({ ...drawing.get(L3.id), a: { x: 4000, y: 0 } })), /fixed by a constraint/);
  closePt(drawing.get(L3.id).a, { x: 5000, y: 0 });                                 // nothing changed
  assert.equal(drawing.doc.constraints.length, 5);
  // constraints are saved; deleting a constrained line drops its constraints
  const v = validateDocument(JSON.parse(JSON.stringify(drawing.toJSON())));
  assert.equal(v.doc.constraints.length, 5);
  drawing.transact("del", (tx) => tx.remove(L5.id));
  assert.equal(drawing.doc.constraints.filter((c) => c.type === "coincident").length, 0);
  type("DELCON"); // nothing selected: asks to select
});

test("impossible constraints are refused and nothing changes", () => {
  const { drawing, type, add } = setup();
  add(line(0, 0, 1000, 500));
  const l = all(drawing)[0];
  type("GCH", "500,250");
  type("GCV", "500,0");                                                           // horizontal AND vertical: zero length
  closePt(drawing.get(l.id).b, { x: 1000, y: 0 });
  assert.equal(drawing.doc.constraints.length, 1);
});
