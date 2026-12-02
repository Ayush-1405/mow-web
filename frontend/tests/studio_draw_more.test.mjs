// Mood Design Studio — the second set of draw commands (spec §8): POINT (+ node snap, PDMODE / PDSIZE), DIVIDE, MEASURE,
// XLINE, RAY, DONUT (polyline width), REVCLOUD, BOUNDARY, WIPEOUT, DRAWORDER, TEXTTOFRONT, and what they need elsewhere:
// extents, trimming construction lines, DXF out and in, PDF plotting. Expected values are worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine, reorder, donut, cloudPolyline } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as M from "../src/studio/core/modify.js";
import { findSnap } from "../src/studio/core/snap.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";
import { readDxf } from "../src/studio/io/dxf/read.js";
import { dxfToDocument } from "../src/studio/io/dxfImport.js";
import { plotToPdf } from "../src/studio/render/plot.js";

const close = (a, b, eps = 1e-9, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const at = (p, x, y, eps = 1e-9, m = "") => { close(p.x, x, eps, `${m} x`); close(p.y, y, eps, `${m} y`); };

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
  eng.host.onSelectAllForCommand = () => eng.submitSelection(drawing.doc.order.filter((id) => drawing.isEditable(drawing.get(id))));
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const ents = () => drawing.doc.order.map((id) => drawing.get(id));
  const of = (t) => ents().filter((e) => e.type === t);
  return { drawing, eng, type, log, ents, of };
}
const full = (e) => ({ id: "x", layer: "L0", color: null, linetype: null, lineweight: null, ...e });

// ------------------------------------------------------------------ objects
test("point: valid, a node snap, inside a window, moved / scaled with everything else", () => {
  const p = full({ type: "point", p: { x: 10, y: 20 } });
  assert.ok(E.isValid(p));
  assert.ok(!E.isValid(full({ type: "point", p: { x: NaN, y: 0 } })));
  assert.deepEqual(E.snapPoints(p), [{ type: "node", point: { x: 10, y: 20 } }]);
  assert.ok(E.insideRect(p, { minX: 0, minY: 0, maxX: 15, maxY: 25 }));
  at(E.transform(p, G.mScale(2)).p, 20, 40);
  const d = new Drawing(createDocument());
  d.transact("p", (tx) => tx.add({ type: "point", p: { x: 1000, y: 1000 } }));
  const s = findSnap(d, { x: 1003, y: 998 }, { osnap: { node: true }, tol: 10 });
  assert.equal(s.type, "node"); at(s.point, 1000, 1000);
  assert.equal(findSnap(d, { x: 1003, y: 998 }, { osnap: { node: false, endpoint: true }, tol: 10 }), null, "node off: no snap");
});

test("point style glyphs: dot, +, ×, tick, circle and square added", () => {
  const p = { x: 0, y: 0 };
  assert.deepEqual(E.pointGlyph(p, 0, 10), { dot: true, segs: [], circle: null });
  assert.deepEqual(E.pointGlyph(p, 1, 10), { dot: false, segs: [], circle: null });
  const plus = E.pointGlyph(p, 2, 10).segs;
  assert.equal(plus.length, 2); at(plus[0][0], -5, 0); at(plus[1][1], 0, 5);
  const x = E.pointGlyph(p, 3, 10).segs;
  close(G.dist(x[0][0], x[0][1]), 10, 1e-9, "× arm length = size");
  close(x[0][0].x, -5 * Math.SQRT1_2);
  assert.deepEqual(E.pointGlyph(p, 4, 10).segs, [[p, { x: 0, y: 5 }]]);
  const g = E.pointGlyph(p, 99, 10);                   // 3 + 32 + 64: ×, circle and square
  assert.equal(g.circle, 5); assert.equal(g.segs.length, 2 + 4);
  assert.deepEqual(E.PDMODES.filter((m) => m & 32 && m & 64), [96, 97, 98, 99, 100]);
});

test("construction lines: unit direction, never inside a window, left out of the extents, cut other objects", () => {
  const d = new Drawing(createDocument());
  d.transact("a", (tx) => { tx.add({ type: "line", a: { x: 0, y: 0 }, b: { x: 1000, y: 0 } }); tx.add({ type: "xline", p: { x: 500, y: 500 }, d: { x: 0, y: 1 } }); tx.add({ type: "ray", p: { x: 0, y: 0 }, d: G.normalize({ x: 1, y: 1 }) }); });
  const [line, xl, ray] = d.doc.order.map((id) => d.get(id));
  assert.deepEqual(d.extents(), { minX: 0, minY: 0, maxX: 1000, maxY: 0 }, "only the line counts for zoom extents");
  assert.ok(!E.insideRect(xl, { minX: -1e9, minY: -1e9, maxX: 1e9, maxY: 1e9 }));
  assert.ok(E.touchesRect(xl, { minX: 400, minY: -10, maxX: 600, maxY: 10 }));
  assert.ok(!E.touchesRect(ray, { minX: -100, minY: 10, maxX: -50, maxY: 20 }), "nothing behind the ray's start");
  at(E.intersections(line, xl)[0], 500, 0);
  assert.equal(E.entityLength(xl), Infinity);
  assert.ok(!E.isValid(full({ type: "xline", p: { x: 0, y: 0 }, d: { x: 2, y: 0 } })), "the direction must be a unit vector");
  const r = E.transform(xl, G.mRotate(Math.PI / 2, { x: 0, y: 0 }));
  at(r.p, -500, 500); at(r.d, -1, 0, 1e-12);
});

test("TRIM a construction line: one side becomes a ray, the middle out leaves two rays; a ray leaves a line and a ray", () => {
  const x = full({ id: "xl", type: "xline", p: { x: 0, y: 0 }, d: { x: 1, y: 0 } });
  const v1 = full({ id: "v1", type: "line", a: { x: 100, y: -50 }, b: { x: 100, y: 50 } });
  const v2 = full({ id: "v2", type: "line", a: { x: 300, y: -50 }, b: { x: 300, y: 50 } });
  let r = M.trim(x, { x: 200, y: 0 }, [v1, v2]);
  assert.equal(r.add.length, 2);
  assert.deepEqual(r.add.map((e) => e.type), ["ray", "ray"]);
  at(r.add[0].p, 100, 0); at(r.add[0].d, -1, 0); at(r.add[1].p, 300, 0); at(r.add[1].d, 1, 0);
  r = M.trim(x, { x: -500, y: 0 }, [v1, v2]);
  assert.deepEqual(r.add.map((e) => [e.type, e.p.x, e.d.x]), [["ray", 100, 1]], "the left side picked: a ray from 100 to the right");
  const ray = full({ id: "ry", type: "ray", p: { x: 0, y: 0 }, d: { x: 1, y: 0 } });
  r = M.trim(ray, { x: 200, y: 0 }, [v1, v2]);
  assert.deepEqual(r.add.map((e) => e.type), ["line", "ray"]);
  at(r.add[0].b, 100, 0); at(r.add[1].p, 300, 0);
  assert.deepEqual(M.trim(ray, { x: 50, y: 0 }, []), { remove: true, add: [] }, "nothing crosses it: deleted, as AutoCAD");
  const o = M.offset(x, 250, { x: 0, y: -10 }).add;
  assert.equal(o.type, "xline"); at(o.p, 0, -250); at(o.d, 1, 0);
});

test("wipeout: area, a click inside picks it, too thin is invalid", () => {
  const w = full({ type: "wipeout", pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 500 }, { x: 0, y: 500 }] });
  assert.ok(E.isValid(w));
  close(E.entityArea(w), 500000);
  close(E.hitDistance(w, { x: 500, y: 250 }, 10), 9, 1e-9, "inside counts (a little less than a line under the cursor)");
  assert.ok(!E.isValid(full({ type: "wipeout", pts: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }] })));
});

test("polyline width (DONUT): ring geometry, bounding box grows by half the width, a click on the band picks it", () => {
  const dn = full(donut({ x: 0, y: 0 }, 50, 100));
  assert.ok(E.isValid(dn));
  close(dn.w, 25); assert.equal(dn.pts.length, 4);
  for (const q of dn.pts) close(Math.hypot(q.x, q.y), 37.5);
  const b = E.bbox(dn);
  close(b.minX, -50); close(b.maxY, 50);
  close(E.hitDistance(dn, { x: 45, y: 0 }), 0, 1e-9, "inside the band (37.5 ± 12.5)");
  close(E.hitDistance(dn, { x: 60, y: 0 }), 10, 1e-6, "10 outside the band");
  const disc = donut({ x: 0, y: 0 }, 0, 100);
  close(disc.w, 50); close(Math.hypot(disc.pts[0].x, disc.pts[0].y), 25, 1e-9, "inside 0: a filled disc");
  close(E.transform(dn, G.mScale(2)).w, 50);
  assert.ok(!E.isValid(full({ ...dn, w: -1 })));
});

test("curve walker: exact positions and directions along lines, arcs, circles and polylines with arcs", () => {
  const w1 = M.curveWalker(full({ type: "line", a: { x: 0, y: 0 }, b: { x: 300, y: 400 } }));
  close(w1.length, 500); at(w1.at(250).point, 150, 200); close(w1.at(0).angle, Math.atan2(4, 3));
  const c = M.curveWalker(full({ type: "circle", c: { x: 0, y: 0 }, r: 100 }));
  assert.ok(c.closed); close(c.length, 200 * Math.PI);
  at(c.at(50 * Math.PI).point, 0, 100, 1e-9); close(c.at(50 * Math.PI).angle, Math.PI);
  // polyline: 1000 straight, then a half circle (bulge 1) of radius 500 back up
  const pl = full({ type: "polyline", pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }], closed: false, b: [0, 1, 0] });
  const w = M.curveWalker(pl);
  close(w.length, 1000 + 500 * Math.PI);
  at(w.at(1000 + 250 * Math.PI).point, 1500, 500, 1e-9, "half way round the half circle");
  close(w.at(1000 + 250 * Math.PI).angle, Math.PI / 2, 1e-9);
  assert.equal(M.curveWalker(full({ type: "text", p: { x: 0, y: 0 }, h: 1, value: "a" })), null);
});

// ------------------------------------------------------------------ commands
test("DIVIDE: open objects get n−1 points, closed ones n (from the start); Block option aligned to the object", () => {
  const t = setup();
  t.type("CIRCLE", "0,0", "1000");
  t.type("DIVIDE", "1000,0", "4");
  const pts = t.of("point").map((e) => e.p);
  assert.equal(pts.length, 4);
  [[1000, 0], [0, 1000], [-1000, 0], [0, -1000]].forEach(([x, y], i) => at(pts[i], x, y, 1e-9));
  assert.equal(t.drawing.undoStack.at(-1).label, "Divide", "one undo step");
  t.drawing.undo();
  assert.equal(t.of("point").length, 0);
  // a block, aligned: rotated to the direction of the line
  t.type("LINE", "0,5000", "1000,6000", "");
  t.drawing.transact("blk", (tx) => tx.set("blocks.B1", { id: "B1", name: "MARK", base: { x: 0, y: 0 }, ents: [{ id: "k1", type: "line", layer: "L0", color: null, linetype: null, lineweight: null, a: { x: -10, y: 0 }, b: { x: 10, y: 0 } }], rev: 1 }));
  t.type("DIVIDE", "500,5500", "B", "MARK", "Y", "2");
  const ins = t.of("insert");
  assert.equal(ins.length, 1);
  at(ins[0].p, 500, 5500); close(ins[0].rot, Math.PI / 4);
  t.type("DIVIDE", "500,5500", "1");
  assert.match(t.log.at(-1), /from 2 to 32767/);
});

test("MEASURE: from the end nearer the pick; a short object places nothing; points along an arc", () => {
  const t = setup();
  t.type("LINE", "0,0", "1000,0", "");
  t.type("MEASURE", "100,0", "300");
  assert.deepEqual(t.of("point").map((e) => e.p.x), [300, 600, 900], "picked near the start: from 0");
  t.type("MEASURE", "100,0", "2000");
  assert.match(t.log.at(-1), /shorter than/);
  t.type("ARC", "1000,1000", `${1000 * Math.SQRT1_2},${1000 + 1000 * Math.SQRT1_2}`, "0,2000");   // centre 0,1000, radius 1000, a quarter
  const before = t.of("point").length;
  t.type("MEASURE", "1000,1000", String(250 * Math.PI));          // a quarter circle is 500π long: one point half way
  const p = t.of("point").slice(before);
  assert.equal(p.length, 1);
  at(p[0].p, 1000 * Math.SQRT1_2, 1000 + 1000 * Math.SQRT1_2, 1e-6);
});

test("XLINE options: Hor, Ver, Ang, Bisect, Offset; RAY", () => {
  const t = setup();
  t.type("XLINE", "H", "0,500", "0,800", "");
  t.type("XLINE", "V", "200,0", "");
  t.type("XLINE", "A", "30", "0,0", "");
  t.type("XLINE", "B", "0,0", "1000,0", "0,1000", "");
  const xs = t.of("xline");
  assert.equal(xs.length, 5);
  at(xs[0].d, 1, 0); at(xs[1].p, 0, 800); at(xs[2].d, 0, 1);
  close(Math.atan2(xs[3].d.y, xs[3].d.x), Math.PI / 6, 1e-12);
  close(Math.atan2(xs[4].d.y, xs[4].d.x), Math.PI / 4, 1e-12, "bisects the right angle");
  t.type("LINE", "0,-1000", "1000,-1000", "");
  t.type("XLINE", "O", "250", "500,-1000", "500,-2000", "");
  const off = t.of("xline")[5];
  at(off.p, 0, -1250, 1e-9); at(off.d, 1, 0);
  t.type("RAY", "0,0", "-100,0", "0,-100", "");
  assert.deepEqual(t.of("ray").map((r) => [r.d.x, r.d.y]), [[-1, 0], [0, -1]]);
});

test("DONUT: diameters remembered; outside must be bigger than inside", () => {
  const t = setup();
  t.type("DONUT", "200", "300", "0,0", "1000,0", "");
  assert.equal(t.of("polyline").length, 2);
  close(t.of("polyline")[1].w, 50);
  t.type("DONUT", "", "", "2000,0", "");
  close(t.of("polyline")[2].w, 50, 1e-9, "Enter keeps 200 / 300");
  t.type("DONUT", "300", "200");
  assert.match(t.log.at(-1), /bigger than the inside/);
});

test("REVCLOUD: polygonal and object clouds; the object becomes the cloud in one undo step", () => {
  const t = setup();
  t.type("REVCLOUD", "A", "1000", "P", "0,0", "3000,0", "0,3000", "");
  const c = t.of("polyline")[0];
  // edges 3000, 4243, 3000 → 3 + 4 + 3 arcs; the outline runs counter-clockwise, so the bulges are positive (outwards)
  assert.equal(c.pts.length, 10);
  assert.ok(c.b.every((x) => x > 0));
  t.type("CIRCLE", "10000,0", "1000");
  const circleId = t.of("circle")[0].id;
  t.type("REVCLOUD", "O", "11000,0");
  assert.equal(t.of("circle").length, 0);
  const cl = t.of("polyline")[1];
  assert.equal(cl.pts.length, Math.round((2000 * Math.PI) / 1000));
  for (const q of cl.pts) close(G.dist(q, { x: 10000, y: 0 }), 1000, 1e-6);
  t.drawing.undo();
  assert.ok(t.drawing.get(circleId), "undo gives the circle back");
  assert.equal(cloudPolyline([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }], 1e-5).error, "That would make more than 20000 arcs. Use a longer arc length (A).");
  t.type("REVCLOUD", "F");
  assert.match(t.log.at(-1), /Freehand clouds are not available/);
});

test("BOUNDARY: a closed polyline around the area and one around an island; the objects stay", () => {
  const t = setup();
  t.type("RECTANG", "0,0", "4000,3000");
  t.type("CIRCLE", "2000,1500", "500");
  t.type("BOUNDARY", "500,500", "");
  const pl = t.of("polyline");
  assert.equal(pl.length, 3, "the rectangle and two new boundaries");
  close(Math.abs(G.signedArea(pl[1].pts)), 12e6, 1e-3);
  const r = Math.sqrt(Math.abs(G.signedArea(pl[2].pts)) / Math.PI);
  close(r, 500, 0.1, "the island follows the circle within 0.1 mm");
  assert.equal(t.of("circle").length, 1);
});

test("WIPEOUT: corners, Polyline (erase or keep), Frames; DRAWORDER and TEXTTOFRONT; L picks the last object", () => {
  const t = setup();
  t.type("LINE", "0,0", "1000,0", "");
  t.type("WIPEOUT", "100,-100", "900,-100", "900,100", "100,100", "");
  assert.equal(t.of("wipeout").length, 1);
  assert.equal(t.ents()[1].type, "wipeout", "drawn after the line: it hides it");
  t.type("RECTANG", "2000,0", "2500,500");
  t.type("WIPEOUT", "P", "2000,250", "Y");
  assert.equal(t.of("wipeout").length, 2);
  assert.equal(t.of("polyline").length, 0, "the polyline was erased");
  t.type("WIPEOUT", "F", "OFF");
  assert.equal(t.drawing.doc.settings.wipeoutFrame, 0);
  t.type("TEXT", "0,0", "100", "0", "HALL", "");
  t.type("DRAWORDER", "L", "B");
  assert.equal(t.ents()[0].type, "text", "the text went to the back");
  t.type("TEXTTOFRONT", "T");
  assert.equal(t.ents().at(-1).type, "text");
  t.type("TEXTTOFRONT", "T");
  assert.match(t.log.at(-1), /already in front/);
  const n = t.drawing.undoStack.length;
  t.drawing.undo();
  assert.equal(t.ents()[0].type, "text", "undo puts the order back");
  assert.equal(t.drawing.undoStack.length, n - 1);
});

test("reorder: front, back, above and under keep the moved objects' own order", () => {
  const o = ["a", "b", "c", "d", "e"];
  assert.deepEqual(reorder(o, ["b", "d"], "front"), ["a", "c", "e", "b", "d"]);
  assert.deepEqual(reorder(o, ["b", "d"], "back"), ["b", "d", "a", "c", "e"]);
  assert.deepEqual(reorder(o, ["a"], "above", ["c", "d"]), ["b", "c", "d", "a", "e"]);
  assert.deepEqual(reorder(o, ["e"], "under", ["b", "d"]), ["a", "e", "b", "c", "d"]);
  assert.deepEqual(reorder(o, ["a"], "above", ["a"]), o, "a reference that is itself moved does not count");
});

// ------------------------------------------------------------------ DXF and PDF
test("DXF out and back in: points, construction lines, rays, wide polylines; wipeouts as white solid hatches (reported)", () => {
  const t = setup();
  t.type("POINT", "100,200", "");
  t.type("XLINE", "0,0", "100,100", "");
  t.type("RAY", "50,50", "50,500", "");
  t.type("DONUT", "50", "100", "1000,1000", "");
  t.type("WIPEOUT", "0,0", "500,0", "500,500", "");
  t.drawing.transact("style", (tx) => { tx.set("settings.pdmode", 35); tx.set("settings.pdsize", 25); });
  const { text, report } = documentToDxf(t.drawing.doc, { unit: "mm" });
  assert.match(text, /\r\nPOINT\r\n[\s\S]*?AcDbPoint\r\n10\r\n100\.0\r\n20\r\n200\.0\r\n/);
  assert.match(text, /\r\nXLINE\r\n[\s\S]*?AcDbXline\r\n10\r\n0\.0\r\n20\r\n0\.0\r\n30\r\n0\.0\r\n11\r\n0\.7071067811865475\r\n21\r\n0\.7071067811865475\r\n/);
  assert.match(text, /AcDbPolyline\r\n90\r\n4\r\n70\r\n1\r\n43\r\n25\.0\r\n/, "the donut's width");
  assert.match(text, /\$PDMODE\r\n70\r\n35\r\n9\r\n\$PDSIZE\r\n40\r\n25\.0\r\n/);
  assert.equal(report.written.HATCH, 1);
  assert.ok(Object.keys(report.approximated).some((k) => /wipeouts/.test(k)));
  const back = dxfToDocument(readDxf(text)).doc;
  const of = (ty) => back.order.map((id) => back.entities[id]).filter((e) => e.type === ty);
  at(of("point")[0].p, 100, 200);
  at(of("xline")[0].d, Math.SQRT1_2, Math.SQRT1_2, 1e-12);
  at(of("ray")[0].p, 50, 50); at(of("ray")[0].d, 0, 1, 1e-12);
  close(of("polyline")[0].w, 25);
  assert.equal(back.settings.pdmode, 35); assert.equal(back.settings.pdsize, 25);
  assert.equal(validateDocument(JSON.parse(JSON.stringify(back))).ok, true);
});

const ent = (type, ...pairs) => ["0", type, ...pairs.flatMap(([c, v]) => [String(c), String(v)])].join("\n");
const dxfOf = (...ents) => ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "4", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES", ...ents, "0", "ENDSEC", "0", "EOF"].join("\n");
test("DXF import: WIPEOUT clip boundaries (polygon and rectangle, in pixel space) become wipeout areas", () => {
  // insertion 100,100; one pixel = 1000 × 500 (image size 1 × 1); boundary from the upper-left corner, as the DXF reference
  const base = [[10, 100], [20, 100], [11, 1000], [21, 0], [12, 0], [22, 500], [13, 1], [23, 1]];
  const poly = ent("WIPEOUT", [8, "0"], ...base, [71, 2], [91, 5], [14, -0.5], [24, 0.5], [14, 0.5], [24, 0.5], [14, 0.5], [24, -0.5], [14, -0.5], [24, -0.5], [14, -0.5], [24, 0.5]);
  const rect = ent("WIPEOUT", [8, "0"], ...base, [71, 1], [91, 2], [14, -0.5], [24, 0.5], [14, 0.5], [24, -0.5]);
  const { doc, report } = dxfToDocument(readDxf(dxfOf(poly, rect)));
  const ws = doc.order.map((id) => doc.entities[id]).filter((e) => e.type === "wipeout");
  assert.equal(ws.length, 2, JSON.stringify(report.skipped));
  for (const w of ws) {
    assert.equal(w.pts.length, 4, "closing vertex dropped / rectangle made of 2 corners");
    const b = G.bboxOf(w.pts);
    assert.deepEqual([b.minX, b.minY, b.maxX, b.maxY], [100, 100, 1100, 600]);
  }
});

test("DXF import: LWPOLYLINE widths — constant (43) and equal on every vertex kept; tapering reported", () => {
  const lw = (extra, verts) => ent("LWPOLYLINE", [8, "0"], [90, verts.length], [70, 0], ...extra, ...verts.flatMap(([x, y, w0, w1]) => [[10, x], [20, y], ...(w0 !== undefined ? [[40, w0], [41, w1]] : [])]));
  const { doc, report } = dxfToDocument(readDxf(dxfOf(
    lw([[43, 6]], [[0, 0], [100, 0]]),
    lw([], [[0, 100, 4, 4], [100, 100, 4, 4]]),
    lw([], [[0, 200, 0, 8], [100, 200, 8, 0]]))));
  const pl = doc.order.map((id) => doc.entities[id]);
  assert.deepEqual(pl.map((e) => e.w), [6, 4, undefined]);
  assert.equal(report.approximated["polylines with changing widths (shown with no width)"], 1);
});

function contents(bytes) {
  const s = Buffer.from(bytes).toString("latin1"), out = [];
  const re = /<< \/Length (\d+)( \/Filter \/FlateDecode)? >>\nstream\n/g;
  let m;
  while ((m = re.exec(s))) { const st = m.index + m[0].length, raw = Buffer.from(bytes.slice(st, st + +m[1])); out.push((m[2] ? zlib.inflateSync(raw) : raw).toString("latin1")); }
  return out;
}
test("PDF plot: a wipeout is filled white over earlier objects; a construction line is cut to the viewport; points in their style", async () => {
  const t = setup();
  t.type("LINE", "0,0", "5000,0", "");
  t.type("WIPEOUT", "1000,-500", "2000,-500", "2000,500", "1000,500", "");
  t.type("XLINE", "H", "0,1000", "");
  t.type("POINT", "3000,0", "");
  t.drawing.transact("style", (tx) => { tx.set("settings.pdmode", 3); tx.set("settings.pdsize", 100); });
  const lo = { id: "LO1", name: "Layout1", paper: "A3", orient: "landscape", style: "mono", margin: 10, titleBlock: { show: false, fields: {} },
    viewports: [{ id: "V1", border: false, x: 20, y: 60, w: 200, h: 150, cx: 2500, cy: 0, scale: 50 }] };
  const { bytes } = await plotToPdf(t.drawing, [lo], { compress: false });
  const [c] = contents(bytes);
  assert.ok(/1 1 1 rg[\s\S]*?\nf\n/.test(c) || /1 1 1 rg[\s\S]*? f\n/.test(c), "white fill");
  const nums = c.split("\n").filter((l) => / [ml]$/.test(l)).flatMap((l) => l.trim().split(/\s+/).slice(0, -1).map(Number));
  assert.ok(nums.every((v) => Math.abs(v) < 1e5), "no coordinate of the 100 km construction line reaches the PDF");
  // × point at 1:50 with PDSIZE 100 mm: arms of 2 mm on paper = 5.67 pt
  const lens = [];
  const ls = c.split("\n");
  for (let i = 1; i < ls.length; i++) {
    const a = ls[i - 1].trim().split(/\s+/), b = ls[i].trim().split(/\s+/);
    if (a.at(-1) === "m" && b.at(-1) === "l") lens.push(Math.hypot(+b[0] - +a[0], +b[1] - +a[1]));
  }
  assert.ok(lens.filter((L) => Math.abs(L - (2 * 72) / 25.4) < 0.01).length >= 2, `two arms of 2 mm: ${lens.map((L) => L.toFixed(2)).join(", ")}`);
});
