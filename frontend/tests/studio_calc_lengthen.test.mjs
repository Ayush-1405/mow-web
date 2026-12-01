// Mood Design Studio — calculator (CAL and calculations typed at any prompt), LENGTHEN, CHAMFER Angle / Polyline.
// Expected values worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as M from "../src/studio/core/modify.js";
import { evaluate } from "../src/studio/core/expr.js";
import { parseLength, parseNumber, parseAngle } from "../src/studio/core/units.js";

const close = (a, b, eps = 1e-9, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const closePt = (p, q, eps = 1e-9) => { close(p.x, q.x, eps, "x"); close(p.y, q.y, eps, "y"); };
const base = { layer: "L0", color: null };
function setup(format = "mm") {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format, precision: 3 }), view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; },
    clipboard: { get: () => [], set: () => {} }, host: () => {}, onLog: (l) => log.push(l),
  });
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const add = (...ents) => drawing.transact("seed", (tx) => ents.map((e) => tx.add({ ...e, id: undefined })));
  return { drawing, eng, type, log, add };
}
const all = (d) => d.doc.order.map((id) => d.get(id));

// ------------------------------------------------------------------ calculator
test("calculator: the spec's examples (§15)", () => {
  const v = (t) => { const r = evaluate(t); assert.ok(r.ok, `${t}: ${r.error}`); return r; };
  close(v("2400 - 2 * 18").value, 2364); assert.equal(v("2400 - 2 * 18").dim, 0);
  close(v("(1800 - 3 * 18) / 2").value, 873);
  close(v("sqrt(3000² + 4000²)").value, 5000);
  const ft = v("8 ft + 6 in"); close(ft.value, 2590.8); assert.equal(ft.dim, 1);
  close(v("2 * pi * 500").value, 3141.592653589793);
});

test("calculator: precedence, powers, functions in degrees, dimensions", () => {
  const val = (t) => evaluate(t).value;
  close(val("2 + 3 * 4"), 14); close(val("(2 + 3) * 4"), 20); close(val("-2^2"), -4); close(val("2^3^2"), 512);
  close(val("sin(30)"), 0.5); close(val("cos(60)"), 0.5); close(val("atan(1)"), 45); close(val("atan2(1, 1)"), 45);
  close(val("hypot(3, 4)"), 5); close(val("max(2, 7, 3)"), 7); close(val("10 / 4"), 2.5);
  const area = evaluate("2.4m * 3m"); assert.equal(area.dim, 2); close(area.value, 7.2e6);
  const side = evaluate("sqrt(7.2 m * 0.8 m)"); assert.equal(side.dim, 1); close(side.value, 2400);
  close(evaluate("7' 4 1/2\"").value, 2247.9);
  close(evaluate("2 ft 3 in").value, 685.8);
});

test("calculator: refuses what makes no sense, never evaluates code", () => {
  const bad = ["8 ft + 6", "1 / 0", "sqrt(-4)", "sqrt(2 m)", "sin(2 m)", "2 m ^ 0.5", "alert(1)", "constructor", "process.exit()", "2 +", "(2 + 3",
    "x = 1", "[1]", "tan(90)", "a".repeat(201), "((((((((((((((((((((((((((((((((((((((((((1))))))))))))))))))))))))))))))))))))))))))"];
  for (const t of bad) { const r = evaluate(t); assert.equal(r.ok, false, `${t.slice(0, 30)} should be refused`); assert.ok(r.error); }
});

test("calculations work at any prompt: lengths in the drawing's unit, numbers, angles", () => {
  close(parseLength("2400 - 2*18", "mm").mm, 2364);
  close(parseLength("10 + 2", "in").mm, 12 * 25.4);              // plain numbers are in the drawing's input unit
  assert.equal(parseLength("2.4m * 3m").ok, false);               // an area is not a length
  close(parseNumber("1/3").value, 1 / 3); assert.equal(parseNumber("2 m").ok, false);
  close(parseAngle("90/2").deg, 45);
  // typed into real commands: a line 2364 long, a circle of radius (1800 - 3*18)/2
  const { drawing, type, log } = setup();
  type("L", "0,0", "@2400-2*18,0", "");
  close(all(drawing)[0].b.x, 2364);
  type("C", "0,0", "(1800 - 3*18)/2");
  close(all(drawing)[1].r, 873);
  type("CAL", "8 ft + 6 in", "2.4m * 3m", "1/0", "");
  assert.ok(log.some((l) => l.includes("= 2590.800 mm")), log.join("\n"));
  assert.ok(log.some((l) => l.includes("7.200 m²") || l.includes("7.20 m²")), log.join("\n"));
  assert.ok(log.some((l) => l === "Division by zero."));
});

// ------------------------------------------------------------------ LENGTHEN
test("LENGTHEN line: delta, percent, total, dynamic; the end nearer the click moves", () => {
  const { drawing, type, add } = setup();
  add({ type: "line", ...base, a: { x: 0, y: 0 }, b: { x: 1000, y: 0 } });
  const id = drawing.doc.order[0];
  type("LEN", "DE", "250", "900,0", "");                           // near b: 1250 long
  closePt(drawing.get(id).b, { x: 1250, y: 0 }); closePt(drawing.get(id).a, { x: 0, y: 0 });
  type("LEN", "DE", "-100", "50,0", "");                           // near a: a moves in by 100
  closePt(drawing.get(id).a, { x: 100, y: 0 });
  type("LEN", "P", "50", "1200,0", "");                            // 1150 → 575, from a
  closePt(drawing.get(id).b, { x: 675, y: 0 });
  type("LEN", "T", "2000", "600,0", "");
  close(E.entityLength(drawing.get(id)), 2000);
  type("LEN", "DY", "2000,0", "3000,500", "");                     // end projected along the line: x = 3000
  closePt(drawing.get(id).b, { x: 3000, y: 0 });
  type("LEN", "DE", "-5000", "2900,0", "");                         // would vanish: refused, nothing changes
  closePt(drawing.get(id).b, { x: 3000, y: 0 });
  drawing.undo();
  closePt(drawing.get(id).b, { x: 2100, y: 0 });                    // one undo = the dynamic change
});

test("LENGTHEN arc by length and by angle; open polyline end segment (straight and arc)", () => {
  // quarter arc r 1000 from 0° to 90°: length 500π
  const arc = { id: "a", type: "arc", ...base, c: { x: 0, y: 0 }, r: 1000, a0: 0, a1: Math.PI / 2 };
  let r = M.lengthen(arc, { x: 0, y: 1000 }, "delta", 500 * Math.PI);   // + another quarter at the 90° end
  close(r.update.a1, Math.PI);
  r = M.lengthen(arc, { x: 1000, y: 0 }, "deltaAngle", Math.PI / 4);     // start end goes back 45°
  close(r.update.a0, G.normAngle(-Math.PI / 4)); close(r.update.a1, Math.PI / 2);
  r = M.lengthen(arc, { x: 0, y: 1000 }, "totalAngle", Math.PI / 3);
  close(r.update.a1, Math.PI / 3);
  assert.ok(M.lengthen(arc, { x: 0, y: 1000 }, "totalAngle", 2 * Math.PI).error);
  // polyline 0,0 → 1000,0 → 1000,1000 (half circle bulge on the second segment? no: straight) lengthened at the start
  const pl = { id: "p", type: "polyline", ...base, pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }], closed: false };
  r = M.lengthen(pl, { x: 0, y: 10 }, "delta", 200);
  closePt(r.update.pts[0], { x: -200, y: 0 }); closePt(r.update.pts[2], { x: 1000, y: 1000 });
  close(E.entityLength(r.update), 2200);
  // arc end segment: 0,0 → 1000,0 then a half circle (bulge 1) to 1000,1000; +90° of arc at that end (length 250π)
  const pa = { ...pl, pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }], b: [0, 1, 0] };
  r = M.lengthen(pa, { x: 1000, y: 1000 }, "delta", 250 * Math.PI);
  closePt(r.update.pts[2], { x: 500, y: 500 }, 1e-6);                  // centre (1000,500), r 500, 270° round from the bottom
  close(E.entityLength(r.update), 1000 + 750 * Math.PI, 1e-6);
  assert.ok(M.lengthen({ ...pl, closed: true }, { x: 0, y: 0 }, "delta", 10).error);
});

test("reversePolyline keeps the shape (bulges move and change sign)", () => {
  const pa = { id: "p", type: "polyline", ...base, pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }], b: [0, 1, 0], closed: false };
  const r = M.reversePolyline(pa);
  assert.deepEqual(r.pts.map((p) => p.x), [1000, 1000, 0]);
  close(E.entityLength(r), E.entityLength(pa)); close(r.b[0], -1); close(r.b[1], 0);
  for (const k of ["minX", "minY", "maxX", "maxY"]) close(E.bbox(r)[k], E.bbox(pa)[k], 1e-9, k);
});

// ------------------------------------------------------------------ CHAMFER
test("CHAMFER Polyline: every corner of a 1000 square cut 100/100 → area 1e6 − 4·(100·100/2)", () => {
  const { drawing, type } = setup();
  type("REC", "0,0", "1000,1000");
  type("CHA", "D", "100", "100");
  type("CHA", "P", "500,0");
  const p = all(drawing)[0];
  assert.equal(p.pts.length, 8);
  close(E.entityArea(p), 1e6 - 4 * 5000);
  close(E.entityLength(p), 4 * 800 + 4 * 100 * Math.SQRT2);
  drawing.undo();
  assert.equal(all(drawing)[0].pts.length, 4);
});

test("CHAMFER Angle: 100 along the first line at 30° → second distance 100·tan 30° on a right angle", () => {
  const { drawing, type } = setup();
  type("L", "0,0", "1000,0", ""); type("L", "0,0", "0,1000", "");
  type("CHA", "A", "100", "30");
  type("CHA", "500,0", "0,500");
  const cut = all(drawing).find((l) => l.type === "line" && G.samePoint(l.a, { x: 100, y: 0 }, 1e-9));
  assert.ok(cut, "chamfer line from (100,0)");
  closePt(cut.b, { x: 0, y: 100 * Math.tan(Math.PI / 6) });           // law of sines: 100·sin30 / sin60
  close(G.angleOf(cut.b, cut.a), -Math.PI / 6 + 0, 1e-9);              // the cut runs at 30° to the first line
});
