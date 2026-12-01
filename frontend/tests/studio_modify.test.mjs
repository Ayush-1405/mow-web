// Mood Design Studio — Phase 3 editing tools. Expected values are worked out by hand (comments show the arithmetic).
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as M from "../src/studio/core/modify.js";

const close = (a, b, eps = 1e-6, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const closePt = (p, q, eps = 1e-6) => { close(p.x, q.x, eps, "x"); close(p.y, q.y, eps, "y"); };
const L = (id, ax, ay, bx, by) => ({ id, type: "line", layer: "L0", color: null, a: { x: ax, y: ay }, b: { x: bx, y: by } });

function setup(units = { format: "mm", precision: 2 }) {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => units, view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; },
    clipboard: { get: () => [], set: () => {} }, host: () => {}, onLog: (l) => log.push(l),
  });
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const add = (...ents) => drawing.transact("seed", (tx) => ents.map((e) => tx.add({ ...e, id: undefined })));
  return { drawing, eng, type, log, add, setSel: (s) => { selection = s; } };
}
const all = (d) => d.doc.order.map((id) => d.get(id));

// ------------------------------------------------------------------ TRIM
test("TRIM: a line crossed by two others loses only the middle part", () => {
  // horizontal 0..100 crossed at x=30 and x=70; pick at x=50 -> keeps 0..30 and 70..100
  const h = L("h", 0, 0, 100, 0), v1 = L("v1", 30, -10, 30, 10), v2 = L("v2", 70, -10, 70, 10);
  const r = M.trim(h, { x: 50, y: 0 }, [v1, v2]);
  assert.equal(r.remove, true);
  assert.equal(r.add.length, 2);
  closePt(r.add[0].a, { x: 0, y: 0 }); closePt(r.add[0].b, { x: 30, y: 0 });
  closePt(r.add[1].a, { x: 70, y: 0 }); closePt(r.add[1].b, { x: 100, y: 0 });
  // pick at x=10 -> only 30..100 remains
  const r2 = M.trim(h, { x: 10, y: 0 }, [v1, v2]);
  assert.equal(r2.add.length, 1); closePt(r2.add[0].a, { x: 30, y: 0 }); closePt(r2.add[0].b, { x: 100, y: 0 });
  // nothing crossing -> the object is removed
  assert.deepEqual(M.trim(h, { x: 50, y: 0 }, []), { remove: true, add: [] });
});

test("TRIM: a circle cut by a line through its centre keeps the far half", () => {
  // circle r=10 at origin, cut by the x-axis line; pick at the top (0,10) -> keeps the lower half: arc from 180° to 360°
  const c = { id: "c", type: "circle", layer: "L0", c: { x: 0, y: 0 }, r: 10 };
  const r = M.trim(c, { x: 0, y: 10 }, [L("x", -20, 0, 20, 0)]);
  assert.equal(r.add.length, 1);
  const a = r.add[0];
  assert.equal(a.type, "arc");
  close(a.a0, Math.PI); close(G.normAngle(a.a1) || G.TAU, G.TAU);
  close(E.entityLength(a), Math.PI * 10);
  assert.ok(M.trim(c, { x: 0, y: 10 }, [L("t", -20, 10, 20, 10)]).error, "touching once cannot trim a circle");
});

test("TRIM: closed rectangle cut by a line becomes an open polyline", () => {
  // 0..100 x 0..50 rectangle, vertical cut at x=60; pick the bottom edge at x=80 -> the right part between the cuts is removed
  const rect = { id: "r", type: "polyline", layer: "L0", pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }], closed: true };
  const r = M.trim(rect, { x: 80, y: 0 }, [L("cut", 60, -10, 60, 60)]);
  // kept path: (60,50) -> (0,50) -> (0,0) -> (60,0), length 60 + 50 + 60 = 170
  const p = r.add[0];
  assert.equal(p.closed, false);
  close(E.entityLength(p), 170);
});

// ------------------------------------------------------------------ EXTEND
test("EXTEND: a line reaches the next wall; an arc reaches a line", () => {
  const ln = L("a", 0, 0, 50, 0);
  const r = M.extend(ln, { x: 45, y: 0 }, [ln, L("w", 80, -10, 80, 10), L("w2", 120, -10, 120, 10)]);
  closePt(r.update.b, { x: 80, y: 0 }); closePt(r.update.a, { x: 0, y: 0 });
  assert.ok(M.extend(ln, { x: 45, y: 0 }, [ln]).error);
  // arc r=10 from 0° to 90°, extended past 90° until it meets the line x = -10*cos(45°)... use the y-axis mirror: line x=-5
  const arc = { id: "arc", type: "arc", layer: "L0", c: { x: 0, y: 0 }, r: 10, a0: 0, a1: Math.PI / 2 };
  const r2 = M.extend(arc, { x: 0, y: 10 }, [L("v", -5, 0, -5, 20)]);
  // circle meets x=-5 at angle acos(-0.5) = 120°
  close(r2.update.a1, (2 * Math.PI) / 3);
});

// ------------------------------------------------------------------ OFFSET
test("OFFSET: line, circle (in / out) and a closed rectangle grow exactly", () => {
  const r = M.offset(L("a", 0, 0, 100, 0), 25, { x: 50, y: 7 });
  closePt(r.add.a, { x: 0, y: 25 }); closePt(r.add.b, { x: 100, y: 25 });
  const c = { id: "c", type: "circle", layer: "L0", c: { x: 0, y: 0 }, r: 100 };
  close(M.offset(c, 18, { x: 200, y: 0 }).add.r, 118);
  close(M.offset(c, 18, { x: 10, y: 0 }).add.r, 82);
  assert.ok(M.offset(c, 100, { x: 10, y: 0 }).error);
  // 2400 x 600 counter top offset outwards by 18 -> 2436 x 636, corners mitred
  const rect = { id: "r", type: "polyline", layer: "L0", pts: [{ x: 0, y: 0 }, { x: 2400, y: 0 }, { x: 2400, y: 600 }, { x: 0, y: 600 }], closed: true };
  const o = M.offset(rect, 18, { x: -50, y: 300 }).add;
  const b = G.bboxOf(o.pts);
  close(b.maxX - b.minX, 2436); close(b.maxY - b.minY, 636);
  close(E.entityArea(o), 2436 * 636);
  const inner = M.offset(rect, 18, { x: 1200, y: 300 }).add;
  close(E.entityArea(inner), 2364 * 564);
});

// ------------------------------------------------------------------ FILLET / CHAMFER
test("FILLET: radius 50 between two perpendicular lines; radius 0 makes a sharp corner", () => {
  // lines meeting at (0,0): along +x (0..200) and along +y (0..200), with a 20 gap at the corner
  const a = L("a", 20, 0, 200, 0), b = L("b", 0, 20, 0, 200);
  const r = M.fillet(a, { x: 150, y: 0 }, b, { x: 0, y: 150 }, 50);
  // 90° corner: tangent distance = 50 / tan(45°) = 50; centre (50,50); arc from 180°... quarter circle length 25*pi
  const arc = r.add[0];
  closePt(arc.c, { x: 50, y: 50 }); close(arc.r, 50);
  close(E.entityLength(arc), (Math.PI * 50) / 2);
  const [na, nb] = r.update;
  closePt(na.a, { x: 200, y: 0 }); closePt(na.b, { x: 50, y: 0 });
  closePt(nb.a, { x: 0, y: 200 }); closePt(nb.b, { x: 0, y: 50 });
  const z = M.fillet(a, { x: 150, y: 0 }, b, { x: 0, y: 150 }, 0);
  closePt(z.update[0].b, { x: 0, y: 0 }); closePt(z.update[1].b, { x: 0, y: 0 });
  assert.ok(M.fillet(a, { x: 150, y: 0 }, b, { x: 0, y: 150 }, 500).error, "radius too big");
  assert.ok(M.fillet(a, { x: 150, y: 0 }, L("p", 0, 10, 100, 10), { x: 50, y: 10 }, 5).error, "parallel lines");
});

test("CHAMFER: 30 x 40 cut on a right-angle corner", () => {
  const a = L("a", 0, 0, 200, 0), b = L("b", 0, 0, 0, 200);
  const r = M.chamfer(a, { x: 100, y: 0 }, b, { x: 0, y: 100 }, 30, 40);
  closePt(r.add[0].a, { x: 30, y: 0 }); closePt(r.add[0].b, { x: 0, y: 40 });
  close(E.entityLength(r.add[0]), 50);   // 3-4-5 triangle
});

// ------------------------------------------------------------------ BREAK / JOIN / EXPLODE
test("BREAK, JOIN and EXPLODE", () => {
  const r = M.breakAt(L("a", 0, 0, 100, 0), { x: 20, y: 0 }, { x: 60, y: 0 });
  assert.equal(r.add.length, 2); close(E.entityLength(r.add[0]), 20); close(E.entityLength(r.add[1]), 40);
  const split = M.breakAt(L("a", 0, 0, 100, 0), { x: 25, y: 0 }, { x: 25, y: 0 });
  assert.equal(split.add.length, 2); close(E.entityLength(split.add[0]) + E.entityLength(split.add[1]), 100);
  // four lines of a square in mixed directions -> one closed polyline, area 100 x 100
  const j = M.join([L("1", 0, 0, 100, 0), L("2", 100, 100, 100, 0), L("3", 100, 100, 0, 100), L("4", 0, 0, 0, 100)]);
  assert.equal(j.add.length, 1); assert.equal(j.add[0].closed, true); close(E.entityArea(j.add[0]), 10000);
  assert.ok(M.join([L("1", 0, 0, 1, 0), L("2", 5, 5, 6, 6)]).error);
  const parts = M.explode({ id: "p", type: "polyline", layer: "L0", pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], closed: true });
  assert.equal(parts.length, 3);
});

test("ARRAY and POLYGON", () => {
  const src = [L("a", 0, 0, 10, 0)];
  const rect = M.rectArray(src, 2, 3, 100, 50);
  assert.equal(rect.length, 5);
  assert.ok(rect.some((e) => G.samePoint(e.a, { x: 100, y: 100 })));
  const polar = M.polarArray([L("a", 100, 0, 110, 0)], { x: 0, y: 0 }, 4);
  assert.equal(polar.length, 3);
  closePt(polar[0].a, { x: 0, y: 100 }); closePt(polar[1].a, { x: -100, y: 0 });
  // hexagon inscribed in r=100: side = 100; circumscribed: apothem 100 -> side = 200 / sqrt(3)
  const hex = M.polygonPoints({ x: 0, y: 0 }, 6, 100, true);
  close(G.dist(hex[0], hex[1]), 100);
  const hexC = M.polygonPoints({ x: 0, y: 0 }, 6, 100, false);
  close(G.dist(hexC[0], hexC[1]), 200 / Math.sqrt(3));
  close(G.dist({ x: 0, y: 0 }, G.mid(hexC[0], hexC[1])), 100);
});

// ------------------------------------------------------------------ dimensions
test("Dimension entity: measured value, units, transform, validity", () => {
  const d = { id: "d", type: "dim", layer: "L0", kind: "linear", p1: { x: 0, y: 0 }, p2: { x: 2400, y: 300 }, at: { x: 1200, y: 800 }, rot: 0, h: 100 };
  assert.ok(E.isValid(d));
  const g = E.dimGeometry(d, { format: "mm", precision: 2 });
  close(g.len, 2400); assert.equal(g.text.value, "2400");
  closePt(g.d1, { x: 0, y: 800 }); closePt(g.d2, { x: 2400, y: 800 });
  assert.equal(E.dimText(2438.4, { format: "in", precision: 2 }), "96\"");
  assert.equal(E.dimText(2438.4, { format: "ftin", fraction: 16 }), "8' 0\"");
  const vert = E.dimGeometry({ ...d, rot: Math.PI / 2 }, { format: "mm", precision: 0 });
  close(vert.len, 300);
  const al = E.dimGeometry({ ...d, kind: "aligned" });
  close(al.len, Math.hypot(2400, 300));
  const scaled = E.transform(d, G.mScale(2));
  close(E.dimGeometry(scaled).len, 4800); close(scaled.h, 200);
  const rotated = E.transform(d, G.mRotate(Math.PI / 2));
  close(E.dimGeometry(rotated).len, 2400, 1e-6, "a rotated linear dimension still measures along its own direction");
  assert.equal(E.isValid({ ...d, p2: d.p1 }), false);
  assert.ok(E.hitDistance(d, { x: 1200, y: 800 }) < 1);
});

// ------------------------------------------------------------------ the commands through the command line
test("Commands: OFFSET, TRIM, FILLET, POLYGON, TEXT and DIMLINEAR typed like AutoCAD", () => {
  const { drawing, type, add } = setup();
  add(L(null, 0, 0, 100, 0), L(null, 30, -10, 30, 10), L(null, 70, -10, 70, 10));
  type("TR", "50,0", "");
  const lines = all(drawing).filter((e) => e.type === "line" && Math.abs(e.a.y) < 1e-9 && Math.abs(e.b.y) < 1e-9);
  assert.equal(lines.length, 2, "middle of the horizontal line trimmed");
  close(lines.reduce((s, e) => s + E.entityLength(e), 0), 60);

  type("O", "25", "0,0", "10,50", "");
  assert.ok(all(drawing).some((e) => e.type === "line" && Math.abs(e.a.y - 25) < 1e-9), "offset copy 25 above");

  const s2 = setup();
  s2.add(L(null, 20, 0, 200, 0), L(null, 0, 20, 0, 200));
  s2.type("F", "R", "50", "150,0", "0,150");
  assert.ok(all(s2.drawing).some((e) => e.type === "arc" && Math.abs(e.r - 50) < 1e-9));

  s2.type("POL", "6", "1000,1000", "I", "100");
  const hex = all(s2.drawing).find((e) => e.type === "polyline" && e.pts.length === 6);
  assert.ok(hex && hex.closed);
  close(E.entityLength(hex), 600);

  s2.type("TEXT", "0,500", "120", "0", "LIVING ROOM 12'-0\"", "KITCHEN", "");
  const texts = all(s2.drawing).filter((e) => e.type === "text");
  assert.deepEqual(texts.map((t) => t.value), ["LIVING ROOM 12'-0\"", "KITCHEN"]);
  close(texts[0].h, 120);
  assert.ok(texts[1].p.y < texts[0].p.y, "second line goes below the first");

  s2.type("DLI", "0,0", "2400,0", "1200,-500");
  const dim = all(s2.drawing).find((e) => e.type === "dim");
  assert.equal(dim.kind, "linear"); close(dim.rot, 0); close(E.dimGeometry(dim).len, 2400);
  assert.equal(validateDocument(JSON.parse(JSON.stringify(s2.drawing.doc))).unreadableCount, 0);

  // undo removes the dimension again (every tool goes through the normal undo history)
  s2.drawing.undo();
  assert.equal(all(s2.drawing).filter((e) => e.type === "dim").length, 0);
});
