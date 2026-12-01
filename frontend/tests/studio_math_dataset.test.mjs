// Mood Design Studio — the owner's mathematical verification dataset (activation spec §44), run against the real engine:
// typed commands where a command exists, the geometry functions otherwise. Expected values are the spec's own numbers,
// worked out by hand — never produced by the code under test.
// Items whose engine does not exist yet (3D solids, furniture rules, walls, materials) are marked `todo`: node reports
// them as TODO, not as passed.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import { parseLength, paperLength } from "../src/studio/core/units.js";
import { parsePoint } from "../src/studio/core/coords.js";

const close = (a, b, eps = 1e-6, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const closePt = (p, q, eps = 1e-6) => { close(p.x, q.x, eps, "x"); close(p.y, q.y, eps, "y"); };
function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format: "mm", precision: 6 }), view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; },
    clipboard: { get: () => [], set: () => {} }, host: () => {}, onLog: (l) => log.push(l),
  });
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  return { drawing, eng, type, log, sel: (s) => { selection = s; } };
}
const all = (d) => d.doc.order.map((id) => d.get(id));

test("§44.1 distance (0,0)-(3000,4000) = 5000 mm (DIST command)", () => {
  const { type, log } = setup();
  type("DIST", "0,0", "3000,4000");
  assert.match(log.at(-1), /Distance = 5000\.000000 mm/);
  close(G.dist({ x: 0, y: 0 }, { x: 3000, y: 4000 }), 5000, 0);
});

test("§44.2 rectangle 4200 × 3600: 15.12 m², perimeter 15.6 m (RECTANG)", () => {
  const { drawing, type } = setup();
  type("REC", "0,0", "4200,3600");
  const r = all(drawing)[0];
  close(E.entityArea(r) / 1e6, 15.12, 1e-12);
  close(E.entityLength(r) / 1000, 15.6, 1e-12);
});

test("§44.3-4 units: 8 ft 6 in = 2590.8 mm, 3/4 in = 19.05 mm", () => {
  for (const t of ["8' 6\"", "8 ft 6 in", "8 ft + 6 in", "8ft6in"]) close(parseLength(t).mm, 2590.8, 1e-9, t);
  for (const t of ['3/4"', "3/4 in", "0.75in"]) close(parseLength(t).mm, 19.05, 1e-9, t);
});

test("§44.5 polar: (100,200) + 1000 at 90° = (100,1200)", () => {
  const r = parsePoint("@1000<90", { last: { x: 100, y: 200 } });
  closePt(r.point, { x: 100, y: 1200 }, 1e-9);
  closePt(G.polar({ x: 100, y: 200 }, 1000, Math.PI / 2), { x: 100, y: 1200 }, 1e-9);
});

test("§44.6 midpoint of (100,200),(500,600) = (300,400)", () => {
  closePt(G.mid({ x: 100, y: 200 }, { x: 500, y: 600 }), { x: 300, y: 400 }, 0);
});

test("§44.7-8 intersections: crossing diagonals meet at (500,500); distinct parallel lines never meet", () => {
  const r = G.segmentIntersection({ x: 0, y: 0 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }, { x: 1000, y: 0 });
  assert.equal(r.kind, "point"); closePt(r.point, { x: 500, y: 500 }, 1e-9);
  const p = G.segmentIntersection({ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 0, y: 100 }, { x: 1000, y: 100 }, { infiniteA: true, infiniteB: true });
  assert.equal(p.kind, "parallel");
});

test("§44.9 circle r 500: area 785398.163397 mm², circumference 3141.592654 mm (CIRCLE)", () => {
  const { drawing, type } = setup();
  type("C", "0,0", "500");
  const c = all(drawing)[0];
  close(E.entityArea(c), 785398.163397, 1e-6);
  close(E.entityLength(c), 3141.592654, 1e-6);
});

test("§44.10 arc r 1000, 90° = 1570.796327 mm (ARC by centre)", () => {
  const { drawing, type } = setup();
  type("A", "C", "0,0", "1000,0", "0,1000");
  const a = all(drawing)[0];
  close(E.entityLength(a), 1570.796327, 1e-6);
});

test("§44.11 polygon with a hole: 5000 × 4000 minus 1000 × 1000 = 19 m² (geometry and HATCH area)", () => {
  const sq = (x, y, w, h) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
  const r = G.areaWithHoles(sq(0, 0, 5000, 4000), [sq(2000, 1500, 1000, 1000)]);
  assert.ok(r.ok); close(r.area / 1e6, 19, 1e-12);
  const { drawing, type } = setup();
  type("REC", "0,0", "5000,4000"); type("REC", "2000,1500", "3000,2500");
  type("H", "500,500");                                              // click between the outer and the inner rectangle
  const h = all(drawing).find((e) => e.type === "hatch");
  assert.ok(h, "hatch created"); close(E.entityArea(h) / 1e6, 19, 1e-9);
});

test("§44.12 rotation: (1000,0) about the origin by 90° = (0,1000) (ROTATE)", () => {
  const { drawing, type, sel } = setup();
  type("L", "-1000,0", "1000,0", "");
  sel(drawing.doc.order.slice());
  type("RO", "0,0", "90");
  closePt(all(drawing)[0].b, { x: 0, y: 1000 }, 1e-9);
});

test("§44.13 fillet r 100 on perpendicular lines: radius 100, tangent to both (FILLET)", () => {
  const { drawing, type } = setup();
  type("L", "0,0", "1000,0", ""); type("L", "0,0", "0,1000", "");
  type("F", "R", "100"); type("F", "500,0", "0,500");
  const arc = all(drawing).find((e) => e.type === "arc");
  close(arc.r, 100, 1e-9); closePt(arc.c, { x: 100, y: 100 }, 1e-9);
  // tangency: the centre is exactly r from each line and the lines now end where the arc starts / ends
  const [h, v] = all(drawing).filter((e) => e.type === "line");
  close(G.pointLineDistance(arc.c, h.a, h.b), 100, 1e-9); close(G.pointLineDistance(arc.c, v.a, v.b), 100, 1e-9);
  const ends = [G.arcPoint(arc.c, arc.r, arc.a0), G.arcPoint(arc.c, arc.r, arc.a1)];
  assert.ok(ends.some((p) => G.samePoint(p, { x: 100, y: 0 }, 1e-9)) && ends.some((p) => G.samePoint(p, { x: 0, y: 100 }, 1e-9)));
});

test("§44.14 chamfer 50/50 on perpendicular lines: endpoints (50,0),(0,50), diagonal 70.710678 (CHAMFER)", () => {
  const { drawing, type } = setup();
  type("L", "0,0", "1000,0", ""); type("L", "0,0", "0,1000", "");
  type("CHA", "D", "50", "50"); type("CHA", "500,0", "0,500");
  const lines = all(drawing).filter((e) => e.type === "line");
  const has = (l, p) => G.samePoint(l.a, p, 1e-9) || G.samePoint(l.b, p, 1e-9);
  const diag = lines.find((l) => has(l, { x: 50, y: 0 }) && has(l, { x: 0, y: 50 }));
  assert.ok(diag, "the chamfer line joins (50,0) and (0,50)");
  assert.ok(lines.some((l) => has(l, { x: 1000, y: 0 }) && has(l, { x: 50, y: 0 })) && lines.some((l) => has(l, { x: 0, y: 1000 }) && has(l, { x: 0, y: 50 })), "the walls stop at the cut");
  close(G.dist(diag.a, diag.b), 50 * Math.SQRT2, 1e-9);
});

test("§44.16 plot scale: 5000 mm at 1:50 = 100 mm on paper (scale function; the PDF plot itself is not built yet)", () => {
  close(paperLength(5000, 50), 100, 0);
});

test("§44.15 box 1000 × 500 × 2000 = 1 m³", { todo: "3D solids (Phase 8) are not built yet" }, () => {});
test("§44.17 cabinet 1800 with 18 mm sides: inset top 1764 mm", { todo: "furniture construction rules (Phase 9) are not built yet" }, () => {});
test("§44.18 bays: 1800, two 18 sides, one 18 partition = 873 mm each", { todo: "furniture construction rules (Phase 9) are not built yet" }, () => {});
test("§44.19 wall 4000 × 2700 less 900 × 2100 opening = 8.91 m²", { todo: "walls and openings (Phase 7) are not built yet" }, () => {});
test("§44.20 mass: 0.018 m³ at 650 kg/m³ = 11.7 kg", { todo: "materials with density (Phase 9) are not built yet" }, () => {});
