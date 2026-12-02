// Mood Design Studio — dimension size and style: a new dimension is always readable (automatic height at the current zoom,
// or the drawing's dimension style), architectural ticks, dots, arrow size, and the text height saved for the drawing.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine, dimProps, niceHeight } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as M from "../src/studio/core/modify.js";

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `expected ${b}, got ${a}`);
function setup(pxPerMm) {
  const drawing = new Drawing(createDocument());
  const view = { pickTolerance: () => 6 / pxPerMm, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} };
  const eng = new CommandEngine({ drawing, units: () => ({ format: "mm", precision: 0 }), view, selection: () => [], setSelection() {},
    clipboard: { get: () => [], set() {} }, host: () => {}, onLog: () => {} });
  return { drawing, eng, type: (...t) => t.forEach((x) => eng.submitText(x)) };
}

test("round heights: 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 × 10^k", () => {
  assert.equal(niceHeight(4.67), 5); assert.equal(niceHeight(140), 150); assert.equal(niceHeight(2300), 2500); assert.equal(niceHeight(0.9), 1);
});

test("a dimension drawn on a large drawing gets readable text (about 14 px at the zoom it is drawn)", () => {
  // a house plan 30 m wide on a 1300 px canvas: 0.04333 px per mm -> 14 px = 323 mm -> rounded 300 mm (13 px on screen)
  const { drawing, type } = setup(1300 / 30000);
  type("DLI", "0,0", "12000,0", "6000,-1000");
  const d = drawing.get(drawing.doc.order[0]);
  assert.equal(d.h, 300);
  assert.equal(E.dimGeometry(d, { format: "in", precision: 0 }).measure, "472\"");   // 12000 mm = 472.44" -> 472"
  close(d.h * (1300 / 30000), 13, 1e-9);
});

test("the drawing's dimension style wins: height, ticks, arrow size", () => {
  const { drawing, type } = setup(0.05);
  drawing.doc.settings.dimStyle = { textHeight: 125, arrow: "tick", arrowSize: 50 };
  type("DLI", "0,0", "3000,0", "1500,-600");
  const d = drawing.get(drawing.doc.order[0]);
  assert.equal(d.h, 125); assert.equal(d.arrow, "tick"); assert.equal(d.as, 50);
  // the tick at the start of the dimension line (0,-600): a 50 long stroke at 45°, centred on the end
  const g = E.dimGeometry(d);
  const tick = g.segments.find(([a, b]) => G.samePoint(G.mid(a, b), { x: 0, y: -600 }) && Math.abs(G.dist(a, b) - 50) < 1e-9);
  assert.ok(tick, "tick at the start");
  close(Math.abs(G.normAngle(G.angleOf(tick[0], tick[1])) % Math.PI), Math.PI / 4);
  // dv: the dimension follows the style rules (fit, text placement); empty = every rule at its default
  assert.deepEqual(dimProps({ drawing, view: { pickTolerance: () => 1 } }), { h: 125, arrow: "tick", as: 50, dv: {} });
});

test("dots explode into circles; scaling a dimension scales its arrow size; unknown marks are refused", () => {
  const d = { id: "d", type: "dim", layer: "L0", color: null, kind: "linear", p1: { x: 0, y: 0 }, p2: { x: 1000, y: 0 }, at: { x: 500, y: -300 }, rot: 0, h: 100, arrow: "dot", as: 40 };
  assert.ok(E.isValid(d));
  const parts = M.explode(d);
  assert.equal(parts.filter((p) => p.type === "circle").length, 2);
  close(parts.find((p) => p.type === "circle").r, 8);                                 // dot radius = 0.2 × arrow size
  assert.equal(E.transform(d, G.mScale(2)).as, 80);
  assert.equal(E.isValid({ ...d, arrow: "star" }), false);
});

test("a text height typed in DIMLINEAR (T) is saved for the drawing and used from then on", () => {
  const { drawing, type } = setup(0.05);
  type("DLI", "0,0", "1000,0", "T", "200", "500,-300");
  assert.equal(drawing.doc.settings.dimStyle.textHeight, 200);
  assert.equal(drawing.get(drawing.doc.order[0]).h, 200);
  type("DLI", "0,1000", "1000,1000", "500,1300");
  assert.equal(drawing.get(drawing.doc.order[1]).h, 200);
});
