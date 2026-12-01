// Mood Design Studio — Phase 3 batch 2: ellipse, spline, hatch (boundary + islands), multiline text, radius / diameter /
// angular dimensions, leaders, STRETCH. Expected values are worked out by hand (comments show the arithmetic).
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine, findBoundary } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as M from "../src/studio/core/modify.js";
import * as C from "../src/studio/core/curves.js";
import * as H from "../src/studio/core/hatch.js";
import { pickAt } from "../src/studio/core/snap.js";

const close = (a, b, eps = 1e-6, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const closePt = (p, q, eps = 1e-6) => { close(p.x, q.x, eps, "x"); close(p.y, q.y, eps, "y"); };
const base = { layer: "L0", color: null };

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
  return { drawing, eng, type, log, add };
}
const all = (d) => d.doc.order.map((id) => d.get(id));
const ofType = (d, t) => all(d).filter((e) => e.type === t);

// ------------------------------------------------------------------ ellipse
test("ellipse: points, extents, area, perimeter, rotation and mirror", () => {
  const e = { id: "e", type: "ellipse", ...base, c: { x: 0, y: 0 }, ax: { x: 100, y: 0 }, ratio: 0.5, t0: 0, t1: G.TAU };
  assert.ok(E.isValid(e));
  closePt(C.ellipsePoint(e, Math.PI / 2), { x: 0, y: 50 });                  // minor axis end = c + 0.5·(0,100)
  const b = E.bbox(e); close(b.minX, -100); close(b.maxX, 100); close(b.minY, -50); close(b.maxY, 50);
  close(E.entityArea(e), Math.PI * 100 * 50);                                // πab = 5000π
  close(E.entityLength(e), 484.4224, 1e-3);                                  // perimeter of a = 100, b = 50 (Ramanujan) = 484.4224
  const r = E.transform(e, G.mRotate(Math.PI / 2));
  const rb = E.bbox(r); close(rb.minX, -50); close(rb.maxX, 50); close(rb.minY, -100); close(rb.maxY, 100);
  // quarter arc (100,0) -> (0,50) mirrored about the y axis: (0,50) -> (-100,0), still counter-clockwise
  const q = { ...e, t1: Math.PI / 2 };
  const m = E.transform(q, G.mMirror({ x: 0, y: 0 }, { x: 0, y: 1 }));
  closePt(C.ellipsePoint(m, m.t0), { x: 0, y: 50 });
  closePt(C.ellipsePoint(m, m.t1), { x: -100, y: 0 });
  // snaps: centre and the four axis ends
  const sn = E.snapPoints(e);
  assert.ok(sn.some((s) => s.type === "center") && sn.filter((s) => s.type === "quadrant").length === 4);
});

test("ELLIPSE command: by two axis ends, the other axis longer, and an elliptical arc by angles", () => {
  const { drawing, type } = setup();
  type("EL", "-100,0", "100,0", "50");
  let e = ofType(drawing, "ellipse")[0];
  closePt(e.c, { x: 0, y: 0 }); closePt(e.ax, { x: 100, y: 0 }); close(e.ratio, 0.5);
  // axis 100 long, other half-axis 100 > 50: the other axis becomes the major one (0,100), ratio 50/100
  type("EL", "-50,0", "50,0", "100");
  e = ofType(drawing, "ellipse")[1];
  closePt(e.ax, { x: 0, y: 100 }); close(e.ratio, 0.5);
  // arc from 0° to 90° of the major axis: (100,0) -> (0,50)
  type("EL", "A", "-100,0", "100,0", "50", "0", "90");
  e = ofType(drawing, "ellipse")[2];
  closePt(C.ellipsePoint(e, e.t0), { x: 100, y: 0 }); closePt(C.ellipsePoint(e, e.t1), { x: 0, y: 50 });
});

// ------------------------------------------------------------------ spline
test("spline: passes exactly through its fit points; two points make a straight line", () => {
  const fit = [{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 0 }, { x: 300, y: 100 }];
  const s = C.splineThrough(fit);
  assert.equal(s.deg, 3);
  assert.ok(E.isValid({ id: "s", type: "spline", ...base, ...s }));
  // chord-length parameters: every chord is 100√2 long, so u = 0, 1/3, 2/3, 1
  [0, 1 / 3, 2 / 3, 1].forEach((u, i) => closePt(C.splinePoint(s, u), fit[i], 1e-9));
  const line = C.splineThrough([{ x: 0, y: 0 }, { x: 100, y: 100 }]);
  assert.equal(line.deg, 1);
  closePt(C.splinePoint(line, 0.5), { x: 50, y: 50 });
  // moving the whole spline moves its fit points
  const moved = E.transform({ id: "s", type: "spline", ...base, ...s }, G.mTranslate(10, 20));
  closePt(moved.fit[1], { x: 110, y: 120 });
  closePt(C.splinePoint(moved, 1 / 3), { x: 110, y: 120 }, 1e-9);
});

test("SPLINE command: fit points, Enter finishes", () => {
  const { drawing, type } = setup();
  type("SPL", "0,0", "100,100", "200,0", "300,100", "");
  const s = ofType(drawing, "spline")[0];
  assert.equal(s.fit.length, 4);
  closePt(E.curvePoints(s)[0], { x: 0, y: 0 });
  closePt(E.curvePoints(s).at(-1), { x: 300, y: 100 });
});

// ------------------------------------------------------------------ hatch
function plan(add) {
  // two rooms 0..2500 and 2500..4000 by 0..3000. Walls overshoot the corners by 100 (dangling ends, as drawn in real plans)
  add(
    { type: "line", ...base, a: { x: -100, y: 0 }, b: { x: 4100, y: 0 } },
    { type: "line", ...base, a: { x: 4000, y: -100 }, b: { x: 4000, y: 3100 } },
    { type: "line", ...base, a: { x: 4100, y: 3000 }, b: { x: -100, y: 3000 } },
    { type: "line", ...base, a: { x: 0, y: 3100 }, b: { x: 0, y: -100 } },
    { type: "line", ...base, a: { x: 2500, y: 0 }, b: { x: 2500, y: 3000 } },
    // a 400 x 400 column in the left room
    { type: "polyline", ...base, pts: [{ x: 1000, y: 1000 }, { x: 1400, y: 1000 }, { x: 1400, y: 1400 }, { x: 1000, y: 1400 }], closed: true },
  );
}
test("boundary detection: the room around the point, minus the column island; overshooting walls are ignored", () => {
  const { drawing, add } = setup();
  plan(add);
  const left = findBoundary(drawing, { x: 500, y: 500 });
  assert.equal(left.loops.length, 2);                         // room + column
  const h = { id: "h", type: "hatch", ...base, loops: left.loops, pattern: "SOLID", scale: 1, angle: 0 };
  close(E.entityArea(h), 2500 * 3000 - 400 * 400);            // 7,500,000 - 160,000 = 7,340,000 mm²
  const right = findBoundary(drawing, { x: 3000, y: 500 });
  assert.equal(right.loops.length, 1);
  close(G.polygonArea(right.loops[0]), 1500 * 3000);          // 4,500,000
  const col = findBoundary(drawing, { x: 1200, y: 1200 });
  close(G.polygonArea(col.loops[0]), 160000);
  assert.ok(findBoundary(drawing, { x: 6000, y: 6000 }).error);
  // a round island (r = 100): area within 0.1% of π·100² (the circle is followed with < 0.05 mm chord error)
  add({ type: "circle", ...base, c: { x: 2000, y: 2000 }, r: 100 });
  const withCircle = findBoundary(drawing, { x: 500, y: 500 });
  assert.equal(withCircle.loops.length, 3);
  const hc = { ...h, loops: withCircle.loops };
  close(E.entityArea(hc), 7340000 - Math.PI * 1e4, Math.PI * 1e4 * 0.001);
});

test("HATCH command: pick inside the room, the hatch is made with the right area and island count", () => {
  const { drawing, type, log, add } = setup();
  plan(add);
  type("H", "P", "ANSI37", "SC", "10", "500,500", "");
  const h = ofType(drawing, "hatch")[0];
  assert.equal(h.pattern, "ANSI37"); assert.equal(h.scale, 10); assert.equal(h.loops.length, 2);
  close(E.entityArea(h), 7340000);
  assert.ok(log.some((l) => l.startsWith("Hatched. Area = ") && l.includes("1 island")), log.join("\n"));
});
test("HATCH command: Select objects fills a closed polyline", () => {
  const { drawing, type, add, eng } = setup();
  plan(add);
  const col = all(drawing).find((e) => e.type === "polyline");
  type("H", "P", "SOLID", "S");
  assert.equal(eng.request.want, "selection");
  eng.submitSelection([col.id]);
  type("");
  const h = ofType(drawing, "hatch")[0];
  assert.equal(h.pattern, "SOLID");
  close(E.entityArea(h), 160000);
});

test("hatch pattern lines: spacing, clipping and dashes", () => {
  // LINE pattern at scale 10: lines every 31.75 mm. Square 0..100 -> inside lines at y = 31.75, 63.5, 95.25, each 100 long
  const sq = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const r = H.hatchSegments({ loops: [sq], pattern: "LINE", scale: 10, angle: 0 });
  const inside = r.segments.filter(([a]) => a.y > 1e-9 && a.y < 100 - 1e-9);
  assert.deepEqual(inside.map(([a]) => +a.y.toFixed(4)), [31.75, 63.5, 95.25]);
  inside.forEach(([a, b]) => close(G.dist(a, b), 100));
  // square with a hole 40..60: the middle line (y = 63.5 is outside the hole; use spacing 50 -> y = 50 crosses the hole)
  const hole = [{ x: 40, y: 40 }, { x: 60, y: 40 }, { x: 60, y: 60 }, { x: 40, y: 60 }];
  const r2 = H.hatchSegments({ loops: [sq, hole], pattern: "LINE", scale: 50 / 3.175, angle: 0 });
  const mid = r2.segments.filter(([a]) => Math.abs(a.y - 50) < 1e-6);
  assert.equal(mid.length, 2);                                       // 0..40 and 60..100
  close(mid.reduce((s, [a, b]) => s + G.dist(a, b), 0), 80);
  // DASH pattern at scale 1 on a 20 mm square: the line at y = 3.175 starts its dashes at x = 3.175 (shift 3.175 per line):
  // dashes x 3.175..6.35, 9.525..12.7, 15.875..19.05 -> 3 × 3.175 = 9.525 mm drawn
  const sq20 = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }];
  const r3 = H.hatchSegments({ loops: [sq20], pattern: "DASH", scale: 1, angle: 0 });
  const l1 = r3.segments.filter(([a]) => Math.abs(a.y - 3.175) < 1e-9);
  close(l1.reduce((s, [a, b]) => s + G.dist(a, b), 0), 9.525, 1e-9);
  closePt(l1[0][0], { x: 3.175, y: 3.175 }, 1e-9);
  // far too dense: refused instead of freezing the screen
  assert.equal(H.hatchSegments({ loops: [[{ x: 0, y: 0 }, { x: 1e6, y: 0 }, { x: 1e6, y: 1e6 }, { x: 0, y: 1e6 }]], pattern: "ANSI31", scale: 1, angle: 0 }).tooDense, true);
});

test("hatch picking: inside counts, but a wall under the cursor wins; rotation turns the pattern", () => {
  const { drawing, add } = setup();
  add({ type: "line", ...base, a: { x: 0, y: 0 }, b: { x: 1000, y: 0 } });
  add({ type: "hatch", ...base, loops: [[{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }]], pattern: "ANSI31", scale: 20, angle: 0 });
  const [line, hatch] = all(drawing);
  assert.equal(pickAt(drawing, { x: 500, y: 500 }, 5), hatch.id);   // empty inside: the hatch
  assert.equal(pickAt(drawing, { x: 500, y: 1 }, 5), line.id);      // on the wall: the wall, though the hatch is on top
  const rot = E.transform(hatch, G.mRotate(Math.PI / 6));
  close(rot.angle, Math.PI / 6); close(rot.scale, 20);
  close(E.entityArea(rot), 1e6, 1e-6);
});

// ------------------------------------------------------------------ multiline text
test("MTEXT: words wrap to the box width; explode gives one text per line", () => {
  // height 100 -> about 62 per character; width 1000 -> 16 characters per line.
  // "LIVING ROOM" (11) + " FALSE" would be 17 -> wraps: "LIVING ROOM" / "FALSE CEILING"
  const { drawing, type } = setup();
  type("MT", "0,1000", "H", "100", "1000,0", "LIVING ROOM FALSE CEILING", "");
  const t = ofType(drawing, "text")[0];
  assert.equal(t.width, 1000); closePt(t.p, { x: 0, y: 1000 }); assert.equal(t.vAlign, "top");
  assert.deepEqual(E.textLines(t), ["LIVING ROOM", "FALSE CEILING"]);
  const box = E.textBox(t);
  close(box[0].y, 1000 - (100 + 100 * E.TEXT_LINE_SPACING));        // two lines: h + 1.6667 h below the top
  close(box[1].x - box[0].x, 1000);
  const parts = M.explode(t);
  assert.deepEqual(parts.map((p) => p.value), ["LIVING ROOM", "FALSE CEILING"]);
  close(parts[0].p.y, 900); close(parts[1].p.y, 900 - 100 * E.TEXT_LINE_SPACING);   // baselines 900 and 733.33
});

// ------------------------------------------------------------------ dimensions
test("radius, diameter and angular dimensions measure correctly", () => {
  const rad = { id: "d", type: "dim", ...base, kind: "radius", p1: { x: 0, y: 0 }, p2: { x: 500, y: 0 }, at: { x: 1000, y: 0 }, rot: 0, h: 100 };
  assert.ok(E.isValid(rad));
  let g = E.dimGeometry(rad);
  assert.equal(g.measure, "R500");
  assert.ok(g.segments.some(([a, b]) => G.samePoint(a, { x: 500, y: 0 }) && G.samePoint(b, { x: 1000, y: 0 })));   // leader from the circle out to the text
  const dia = { ...rad, kind: "diameter", p1: { x: -500, y: 0 }, p2: { x: 500, y: 0 }, at: { x: 0, y: 200 } };
  g = E.dimGeometry(dia);
  assert.equal(g.measure, "Ø1000");
  assert.ok(g.segments.some(([a, b]) => G.samePoint(a, { x: 0, y: -500 }) && G.samePoint(b, { x: 0, y: 500 })));   // through the centre toward the text
  const ang = { ...rad, kind: "angular", c: { x: 0, y: 0 }, p1: { x: 1000, y: 0 }, p2: { x: 0, y: 1000 }, at: { x: 300, y: 300 } };
  assert.ok(E.isValid(ang));
  assert.equal(E.dimGeometry(ang).measure, "90°");
  assert.equal(E.dimGeometry({ ...ang, at: { x: -300, y: -300 } }).measure, "270°");   // the other side measures the reflex angle
  close(E.dimGeometry(ang).arcs[0].r, Math.hypot(300, 300));
  // inches: R 12.7 mm -> R0.5"
  assert.equal(E.dimGeometry({ ...rad, p2: { x: 12.7, y: 0 } }, { format: "in", precision: 2 }).measure, "R0.5\"");
  // explode an angular dimension -> its arc comes out as a real arc
  assert.ok(M.explode(ang).some((p) => p.type === "arc"));
});

test("DIMRADIUS / DIMDIAMETER / DIMANGULAR through the command line", () => {
  const { drawing, type, add } = setup();
  add({ type: "circle", ...base, c: { x: 0, y: 0 }, r: 500 });
  type("DRA", "500,0", "1000,0");
  let d = ofType(drawing, "dim")[0];
  assert.equal(d.kind, "radius"); closePt(d.p1, { x: 0, y: 0 }); closePt(d.p2, { x: 500, y: 0 });
  type("DDI", "0,500", "0,0");
  d = ofType(drawing, "dim")[1];
  assert.equal(E.dimGeometry(d).measure, "Ø1000");
  // two lines meeting at 60°: 60 between them, 120 on the other side
  add({ type: "line", ...base, a: { x: 3000, y: 0 }, b: { x: 4000, y: 0 } }, { type: "line", ...base, a: { x: 3000, y: 0 }, b: { x: 3500, y: 500 * Math.sqrt(3) } });
  type("DAN", "3800,0", "3250,433.0127", "3400,100");
  d = ofType(drawing, "dim")[2];
  assert.equal(E.dimGeometry(d).measure, "60°");
  type("DAN", "3800,0", "3250,433.0127", "2900,300");
  assert.equal(E.dimGeometry(ofType(drawing, "dim")[3]).measure, "120°");
  // vertex mode (Enter first)
  type("DAN", "", "0,0", "1,0", "0,1", "0.5,0.5");
  assert.equal(E.dimGeometry(ofType(drawing, "dim")[4]).measure, "90°");
});

// ------------------------------------------------------------------ leader
test("LEADER: arrow point, bend, landing, note", () => {
  const { drawing, type } = setup();
  drawing.doc.settings.dimStyle = { textHeight: 100 };                  // the drawing style sets leader / dimension text height
  type("LE", "0,0", "500,500", "1000,500", "SEE DETAIL A", "");
  const l = ofType(drawing, "leader")[0];
  assert.equal(l.pts.length, 3); assert.equal(l.text, "SEE DETAIL A");
  const g = E.leaderGeometry(l);
  // landing 100 (= text height) to the right of the last point, text after it, left-aligned
  assert.ok(g.segments.some(([a, b]) => G.samePoint(a, { x: 1000, y: 500 }) && G.samePoint(b, { x: 1100, y: 500 })));
  closePt(g.text.p, { x: 1130, y: 500 }); assert.equal(g.text.hAlign, "left");
});

// ------------------------------------------------------------------ stretch
test("STRETCH: only points inside the window move; an arc keeps its angle", () => {
  const rect = { id: "r", type: "polyline", ...base, pts: [{ x: 0, y: 0 }, { x: 2000, y: 0 }, { x: 2000, y: 1000 }, { x: 0, y: 1000 }], closed: true };
  const s = M.stretch(rect, { minX: 1500, minY: -100, maxX: 2500, maxY: 1100 }, { x: 500, y: 0 });
  assert.deepEqual(s.pts.map((p) => [p.x, p.y]), [[0, 0], [2500, 0], [2500, 1000], [0, 1000]]);
  // quarter arc r 1000 from (1000,0) to (0,1000); stretch its start to (2000,0):
  // chord (2000,0)-(0,1000) = √5 × 1000; r = chord / (2 sin 45°) = 1581.139; centre (500,-500)
  const arc = { id: "a", type: "arc", ...base, c: { x: 0, y: 0 }, r: 1000, a0: 0, a1: Math.PI / 2 };
  const a2 = M.stretch(arc, { minX: 900, minY: -100, maxX: 1100, maxY: 100 }, { x: 1000, y: 0 });
  closePt(a2.c, { x: 500, y: -500 }, 1e-6); close(a2.r, Math.sqrt(2.5e6), 1e-6); close(G.ccwSweep(a2.a0, a2.a1), Math.PI / 2, 1e-9);
  // nothing inside -> unchanged (null)
  assert.equal(M.stretch(arc, { minX: 5000, minY: 5000, maxX: 6000, maxY: 6000 }, { x: 1, y: 0 }), null);
});

test("STRETCH command: crossing window, base point, second point (one undo step)", () => {
  const { drawing, type, add } = setup();
  add({ type: "polyline", ...base, pts: [{ x: 0, y: 0 }, { x: 2000, y: 0 }, { x: 2000, y: 1000 }, { x: 0, y: 1000 }], closed: true });
  add({ type: "line", ...base, a: { x: 1800, y: 500 }, b: { x: 1900, y: 500 } });   // wholly inside: moves whole
  type("S", "1500,-100", "2500,1100", "0,0", "500,0");
  const [r, l] = all(drawing);
  assert.equal(r.pts[1].x, 2500); assert.equal(r.pts[0].x, 0);
  closePt(l.a, { x: 2300, y: 500 }); closePt(l.b, { x: 2400, y: 500 });
  drawing.undo();
  assert.equal(all(drawing)[0].pts[1].x, 2000);
});

// ------------------------------------------------------------------ saved drawings keep every new object
test("a drawing with every new object type saves and loads with nothing set aside", () => {
  const { drawing, type, add } = setup();
  plan(add);
  type("H", "500,500", "", "EL", "-100,0", "100,0", "50", "SPL", "0,0", "100,100", "200,0", "", "LE", "0,0", "500,500", "1000,500", "NOTE", "",
    "MT", "0,1000", "1000,0", "TEXT", "");
  const json = JSON.parse(JSON.stringify(drawing.toJSON()));
  const v = validateDocument(json);
  assert.equal(v.ok, true);
  assert.equal(v.unreadableCount, 0);
  for (const t of ["hatch", "ellipse", "spline", "leader", "text"]) assert.ok(Object.values(v.doc.entities).some((e) => e.type === t), t);
});
