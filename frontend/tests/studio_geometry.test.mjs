// Mood Design Studio — mathematical verification (spec §33 tests 1-10 and more). Run: npm test
// Expected values are computed independently by hand, not by the code under test.
import test from "node:test";
import assert from "node:assert/strict";
import * as G from "../src/studio/core/geom.js";
import * as E from "../src/studio/core/entities.js";
import { parseLength, formatLength, parseAngle, formatArea, MM_PER, paperLength } from "../src/studio/core/units.js";
import { parsePoint } from "../src/studio/core/coords.js";

const close = (a, b, eps = 1e-9, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ""} expected ${b}, got ${a}`);
const closePt = (p, q, eps = 1e-9) => { close(p.x, q.x, eps, "x"); close(p.y, q.y, eps, "y"); };

test("T1 line (0,0)-(3000,4000) is 5000 mm", () => {
  close(G.dist({ x: 0, y: 0 }, { x: 3000, y: 4000 }), 5000);
  close(E.entityLength({ type: "line", a: { x: 0, y: 0 }, b: { x: 3000, y: 4000 } }), 5000);
  close(G.dist3({ x: 0, y: 0, z: 0 }, { x: 2, y: 3, z: 6 }), 7); // 2²+3²+6² = 49
});

test("T2 rectangle 4200 x 3600: area 15.12 m², perimeter 15.6 m", () => {
  const pts = [{ x: 0, y: 0 }, { x: 4200, y: 0 }, { x: 4200, y: 3600 }, { x: 0, y: 3600 }];
  close(G.polygonArea(pts) / 1e6, 15.12, 1e-12);
  close(G.polylineLength(pts, true) / 1000, 15.6, 1e-12);
  close(G.signedArea(pts), 15120000);            // CCW = positive
  close(G.signedArea([...pts].reverse()), -15120000);
  closePt(G.polygonCentroid(pts), { x: 2100, y: 1800 });
});

test("T3 units: 8' 6\" = 2590.8 mm and the other accepted forms", () => {
  const cases = [
    ["8' 6\"", 2590.8], ["8'6", 2590.8], ["8'-6\"", 2590.8], ["2400", 2400], ["2400 mm", 2400], ["2.4 m", 2400], ["2.4m", 2400],
    ["96 in", 2438.4], ["96\"", 2438.4], ["8 ft", 2438.4], ["8'", 2438.4], ["7' 4 1/2\"", 7 * 304.8 + 4.5 * 25.4],
    ["18 mm", 18], ["3/4\"", 19.05], ["1 1/2 in", 38.1], ["-500", -500], ["12.5cm", 125], [".5m", 500],
  ];
  for (const [s, mm] of cases) { const r = parseLength(s); assert.ok(r.ok, s); close(r.mm, mm, 1e-9, s); }
  close(parseLength("10", "in").mm, 254);       // bare number in the drawing unit
  for (const bad of ["", "abc", "1/0", "5 parsecs", "1e999", "alert(1)", "2+", "2 m * 2 m"]) assert.equal(parseLength(bad).ok, false, bad);
  close(parseLength("2+2").mm, 4);              // calculations are accepted since the calculator (spec §15); still no eval
  assert.equal(MM_PER.in, 25.4); assert.equal(MM_PER.ft, 304.8); assert.equal(MM_PER.m, 1000);
});

test("T4 circle r=500: circumference ≈ 3141.5926536 mm, area ≈ 785398.1634 mm²", () => {
  const c = { type: "circle", c: { x: 0, y: 0 }, r: 500 };
  close(E.entityLength(c), 3141.5926535897932, 1e-9);
  close(E.entityArea(c), 785398.1633974483, 1e-6);
});

test("T5 rotating a line 90° about its start point", () => {
  const ln = { type: "line", a: { x: 100, y: 200 }, b: { x: 1100, y: 200 } };
  const r = E.transform(ln, G.mRotate(Math.PI / 2, ln.a));
  closePt(r.a, { x: 100, y: 200 }, 1e-9);
  closePt(r.b, { x: 100, y: 1200 }, 1e-9);
  // rotation preserves length; mirror flips orientation (det < 0)
  close(G.dist(r.a, r.b), 1000, 1e-9);
  assert.ok(G.mDet(G.mMirror({ x: 0, y: 0 }, { x: 1, y: 1 })) < 0);
  closePt(G.mApply(G.mMirror({ x: 0, y: 0 }, { x: 1, y: 1 }), { x: 3, y: 1 }), { x: 1, y: 3 }, 1e-12);
});

test("T6 intersecting segments meet at the computed point", () => {
  const r = G.segmentIntersection({ x: 0, y: 0 }, { x: 4000, y: 4000 }, { x: 0, y: 4000 }, { x: 4000, y: 0 });
  assert.equal(r.kind, "point"); closePt(r.point, { x: 2000, y: 2000 });
  assert.equal(G.segmentIntersection({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: -1 }, { x: 2, y: 1 }).kind, "none");
  const lc = G.segmentCircleIntersections({ x: -1000, y: 0 }, { x: 1000, y: 0 }, { x: 0, y: 0 }, 500);
  assert.equal(lc.length, 2); closePt(lc[0].point, { x: -500, y: 0 }); closePt(lc[1].point, { x: 500, y: 0 });
  const cc = G.circleCircleIntersections({ x: 0, y: 0 }, 5, { x: 8, y: 0 }, 5);
  assert.equal(cc.length, 2); close(cc[0].x, 4); close(Math.abs(cc[0].y), 3);
  assert.equal(G.circleCircleIntersections({ x: 0, y: 0 }, 5, { x: 10, y: 0 }, 5).length, 1); // tangent
});

test("T7 parallel and overlapping segments: no NaN, correct overlap", () => {
  const par = G.segmentIntersection({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 1 }, { x: 10, y: 1 });
  assert.equal(par.kind, "parallel");
  const ov = G.segmentIntersection({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 0 }, { x: 20, y: 0 });
  assert.equal(ov.kind, "overlap"); closePt(ov.points[0], { x: 5, y: 0 }); closePt(ov.points[1], { x: 10, y: 0 });
  const touch = G.segmentIntersection({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 });
  assert.equal(touch.kind, "point"); closePt(touch.point, { x: 10, y: 0 });
  assert.equal(G.segmentIntersection({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 }).kind, "none"); // zero length
  for (const r of [par, ov, touch]) for (const p of [r.point, ...(r.points || [])].filter(Boolean)) assert.ok(G.isFinitePoint(p));
});

test("T8 arcs: 3-point arc, sweep, bounding box, mirror keeps the arc on the mirrored path", () => {
  const a = G.arcFrom3({ x: 1000, y: 0 }, { x: 0, y: 1000 }, { x: -1000, y: 0 }); // upper half, CCW
  closePt(a.c, { x: 0, y: 0 }, 1e-9); close(a.r, 1000, 1e-9);
  close(G.arcLength(a.r, a.a0, a.a1), Math.PI * 1000, 1e-9);
  const b = G.arcBBox(a.c, a.r, a.a0, a.a1);
  close(b.minY, 0, 1e-9); close(b.maxY, 1000, 1e-9); close(b.minX, -1000, 1e-9); close(b.maxX, 1000, 1e-9);
  const lower = G.arcFrom3({ x: 1000, y: 0 }, { x: 0, y: -1000 }, { x: -1000, y: 0 }); // passes through the bottom
  close(G.arcBBox(lower.c, lower.r, lower.a0, lower.a1).minY, -1000, 1e-9);
  const arc = { type: "arc", ...a };
  const m = E.transform(arc, G.mMirror({ x: 0, y: 0 }, { x: 1, y: 0 })); // mirror about X axis -> lower half
  const mb = E.bbox(m); close(mb.minY, -1000, 1e-9); close(mb.maxY, 0, 1e-9);
  assert.equal(G.circleFrom3({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }), null); // collinear
});

test("T9 room with a hole: net area; self-intersecting shapes are rejected", () => {
  const outer = [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 4000 }, { x: 0, y: 4000 }];
  const hole = [{ x: 1000, y: 1000 }, { x: 2000, y: 1000 }, { x: 2000, y: 1500 }, { x: 1000, y: 1500 }];
  const r = G.areaWithHoles(outer, [hole]);
  assert.ok(r.ok); close(r.area, 20e6 - 0.5e6);
  const bow = [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }];
  assert.equal(G.isSelfIntersecting(bow), true);
  assert.equal(G.areaWithHoles(bow).ok, false);
  assert.equal(G.areaWithHoles(outer, [[{ x: 6000, y: 0 }, { x: 7000, y: 0 }, { x: 7000, y: 1 }]]).ok, false);
});

test("T10 paper scale: 5000 mm at 1:50 = 100 mm on paper", () => {
  close(paperLength(5000, 50), 100);
  close(paperLength(3600, 20), 180);
  close(paperLength(1000, 1), 1000);
});

test("display formatting never changes the stored value", () => {
  assert.equal(formatLength(2590.8, { format: "ftin", fraction: 16 }), "8' 6\"");
  assert.equal(formatLength(2600, { format: "ftin", fraction: 16 }), "8' 6 3/8\"");
  assert.equal(formatLength(1234.5678, { format: "mm", precision: 1 }), "1234.6 mm");
  assert.equal(formatLength(1234.5678, { format: "m", precision: 3 }), "1.235 m");
  assert.equal(formatArea(15.12e6, { format: "mm", precision: 2 }), "15.12 m²");
  close(parseAngle("45").rad, Math.PI / 4); close(parseAngle("90°").rad, Math.PI / 2);
});

test("coordinate entry: absolute, relative, polar, direct distance, 3D guard", () => {
  closePt(parsePoint("1000,2000").point, { x: 1000, y: 2000 });
  closePt(parsePoint("@500,0", { last: { x: 1000, y: 2000 } }).point, { x: 1500, y: 2000 });
  closePt(parsePoint("@1200<45", { last: { x: 0, y: 0 } }).point, { x: 1200 * Math.SQRT1_2, y: 1200 * Math.SQRT1_2 }, 1e-9);
  closePt(parsePoint("@1000<90", { last: { x: 0, y: 0 } }).point, { x: 0, y: 1000 }, 1e-9);
  closePt(parsePoint("1000,2000,0").point, { x: 1000, y: 2000 });
  assert.equal(parsePoint("1000,2000,300").ok, false);
  closePt(parsePoint("600", { last: { x: 0, y: 0 }, direction: Math.PI }).point, { x: -600, y: 0 }, 1e-9);
  closePt(parsePoint("8',6\"").point, { x: 2438.4, y: 152.4 }, 1e-9);
  closePt(parsePoint("2.4m,1m").point, { x: 2400, y: 1000 });
  assert.equal(parsePoint("@5,0").ok, false); // no previous point
  assert.equal(parsePoint("1,2,3,4").ok, false);
  assert.equal(parsePoint("x,y").ok, false);
});

test("window vs crossing tests use real geometry", () => {
  const rect = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  const inside = { type: "line", a: { x: 10, y: 10 }, b: { x: 90, y: 90 } };
  const crossing = { type: "line", a: { x: 50, y: 50 }, b: { x: 150, y: 50 } };
  const outside = { type: "line", a: { x: 150, y: 0 }, b: { x: 300, y: 100 } };
  assert.equal(E.insideRect(inside, rect), true); assert.equal(E.insideRect(crossing, rect), false);
  assert.equal(E.touchesRect(crossing, rect), true); assert.equal(E.touchesRect(outside, rect), false);
  // a diagonal whose bounding box overlaps the rectangle but whose line misses it
  const diag = { type: "line", a: { x: 120, y: 0 }, b: { x: 200, y: -80 } };
  assert.equal(E.touchesRect(diag, { minX: 0, minY: -100, maxX: 100, maxY: 0 }), false);
  // circle around the rectangle (rectangle fully inside the circle) does not touch it
  assert.equal(E.touchesRect({ type: "circle", c: { x: 50, y: 50 }, r: 500 }, rect), false);
  assert.equal(E.touchesRect({ type: "circle", c: { x: 50, y: 50 }, r: 60 }, rect), true);
  // arc: the part that would cross the rectangle is not drawn
  const arc = { type: "arc", c: { x: 50, y: 50 }, r: 70, a0: Math.PI * 0.6, a1: Math.PI * 0.9 };
  assert.equal(E.touchesRect(arc, { minX: 100, minY: 0, maxX: 200, maxY: 100 }), false);
});
