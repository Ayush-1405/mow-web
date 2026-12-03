// Mood Design Studio — Phase 8 prototype: the 3D model worked out from the 2D drawing with Manifold (manifold-3d). Sizes
// and volumes in 3D equal the 2D model's; openings cut exactly width × height × thickness; levels stack; an edit in 2D gives
// the new 3D. Expected values worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import Module from "manifold-3d";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import { build3d } from "../src/studio/core/model3d.js";

const M = await Module();
M.setup();
const close = (a, b, eps = 1e-3, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; }, clipboard: { get: () => [], blocks: () => [], set() {} }, host: () => {}, onLog: () => {},
  });
  return { drawing, type: (...a) => a.forEach((t) => eng.submitText(t)) };
}
const all = (d, t) => d.doc.order.map((id) => d.get(id)).filter((e) => e.type === t);
const sumVol = (parts, type) => parts.filter((p) => p.type === type).reduce((s, p) => s + p.volume, 0);
// 230 walls 3000 high on centre lines 6000 × 4000 with a partition at x = 3000
const HOUSE = ["WALL", "J", "C", "W", "230", "H", "3000", "0,0", "6000,0", "6000,4000", "0,4000", "C", "WALL", "3000,0", "3000,4000", ""];
// plan area of the walls: 6230 × 4230 − 5770 × 3770 = 4,600,000 plus the partition 230 × 3770 = 867,100 → 5,467,100 mm²
const WALL_PLAN = 6230 * 4230 - 5770 * 3770 + 230 * 3770;

test("walls in 3D: their volume is the plan area × the height; the box 6230 × 4230 × 3000", () => {
  const t = setup();
  t.type(...HOUSE);
  const { parts, stats } = build3d(t.drawing.doc, M);
  assert.equal(stats.walls, 5);
  close(sumVol(parts, "wall"), WALL_PLAN * 3000, 1, "volume");           // 16,401,300,000 mm³
  const lo = [0, 1, 2].map((k) => Math.min(...parts.map((p) => p.bbox.min[k])));
  const hi = [0, 1, 2].map((k) => Math.max(...parts.map((p) => p.bbox.max[k])));
  assert.deepEqual(lo.map((v) => Math.round(v * 1000) / 1000), [-115, -115, 0]);
  assert.deepEqual(hi.map((v) => Math.round(v * 1000) / 1000), [6115, 4115, 3000]);
});

test("openings cut exactly width × height × thickness: a door 900 × 2100, a window 1200 × 1200 at sill 900", () => {
  const t = setup();
  t.type(...HOUSE, "DOOR", "W", "900", "H", "2100", "S", "SI", "1500,0", "", "", "WINDOW", "W", "1200", "H", "1200", "SI", "900", "S", "CA", "4500,4000", "");
  const { parts, stats } = build3d(t.drawing.doc, M);
  assert.equal(stats.openings, 2);
  // 16,401,300,000 − 900 × 230 × 2100 (434,700,000) − 1200 × 230 × 1200 (331,200,000) = 15,635,400,000 mm³
  close(sumVol(parts, "wall"), WALL_PLAN * 3000 - 900 * 230 * 2100 - 1200 * 230 * 1200, 1);
  // the bottom wall (y = 0) lost the door from the floor up: its top is still at 3000 and its base at 0
  const bottom = parts.find((p) => p.type === "wall" && Math.abs(p.bbox.min[1] + 115) < 1e-6 && p.bbox.max[1] < 200);
  assert.ok(bottom && Math.abs(bottom.bbox.max[2] - 3000) < 1e-6 && Math.abs(bottom.bbox.min[2]) < 1e-6);
  // every solid is closed (Manifold guarantees it): each triangle edge is shared by exactly two triangles
  for (const p of parts) {
    const edges = new Map();
    for (let i = 0; i < p.idx.length; i += 3) for (let k = 0; k < 3; k++) {
      const a = p.idx[i + k], b = p.idx[i + ((k + 1) % 3)], key = a < b ? `${a},${b}` : `${b},${a}`;
      edges.set(key, (edges.get(key) || 0) + 1);
    }
    assert.ok([...edges.values()].every((n) => n === 2), `${p.id}: closed`);
  }
});

test("floors, ceilings, columns, beams; levels stack; ceilings can be left out", () => {
  const t = setup();
  t.type(...HOUSE, "ROOM", "LIVING", "1500,2000", "FLOOR", "F", "Vitrified tile 600 × 600", "O", "0", "1500,2000", "", "CEILING", "1500,2000", "");
  t.type("COLUMN", "W", "230", "D", "450", "RO", "0", "4500,2000", "");
  t.type("BEAM", "W", "230", "D", "450", "0,2000", "6000,2000", "");
  let { parts, stats } = build3d(t.drawing.doc, M);
  assert.deepEqual([stats.floors, stats.ceilings, stats.columns], [1, 1, 1]);
  // the floor: 2770 × 3770 × 50 build-up from −50 to 0; the gypsum ceiling 12.5 thick at 2700
  const fl = parts.find((p) => p.type === "floor"), cl = parts.find((p) => p.type === "ceiling"), co = parts.find((p) => p.type === "column");
  close(fl.volume, 2770 * 3770 * 50, 1); close(fl.bbox.min[2], -50); close(fl.bbox.max[2], 0);
  close(cl.volume, 2770 * 3770 * 12.5, 1); close(cl.bbox.min[2], 2700); close(cl.bbox.max[2], 2712.5);
  close(co.volume, 230 * 450 * 3000, 1);
  // the beam: 6000 × 230 × 450 under the 3000 slab: from 2550 to 3000
  const bm = parts.find((p) => p.type === "beam");
  close(bm.volume, 6000 * 230 * 450, 1); close(bm.bbox.min[2], 2550); close(bm.bbox.max[2], 3000);
  assert.equal(stats.beams, 1);
  assert.equal(build3d(t.drawing.doc, M, { ceilings: false }).stats.ceilings, 0);
  // a second level 3000 up: its wall stands from 3000 to 6000
  t.type("LEVEL", "N", "First", "3000", "3000", "WALL", "0,0", "4000,0", "");
  ({ parts } = build3d(t.drawing.doc, M));
  const upper = all(t.drawing, "wall").find((w) => w.level && w.level !== all(t.drawing, "wall")[0].level);
  const up = parts.find((p) => p.id === upper.id);
  close(up.bbox.min[2], 3000); close(up.bbox.max[2], 6000);
  close(up.volume, 4000 * 230 * 3000, 1, "a lone wall: its drawn length 4000 × 230 × 3000");
});

test("an edit in 2D gives the new 3D: the door widened, the partition moved; 100 walls with 50 openings are built in time", () => {
  const t = setup();
  t.type(...HOUSE, "DOOR", "W", "900", "H", "2100", "S", "SI", "1500,0", "", "");
  const d = t.drawing;
  const door = all(d, "opening")[0];
  d.transact("Widen", (tx) => tx.update({ ...door, w: 1000 }));
  let { parts } = build3d(d.doc, M);
  close(sumVol(parts, "wall"), WALL_PLAN * 3000 - 1000 * 230 * 2100, 1);
  // the partition moved to x = 3500: the plan area is the same (it still spans the inside), so is the volume; its solid moved
  const part = all(d, "wall").find((w) => w.a.x === 3000);
  d.transact("Move", (tx) => tx.update({ ...part, a: { x: 3500, y: 0 }, b: { x: 3500, y: 4000 } }));
  ({ parts } = build3d(d.doc, M));
  const p3 = parts.find((p) => p.id === part.id);
  close(p3.bbox.min[0], 3385); close(p3.bbox.max[0], 3615);
  close(sumVol(parts, "wall"), WALL_PLAN * 3000 - 1000 * 230 * 2100, 1);
  // 100 separate walls 3000 long (230 × 3000 high), each second one with a 900 × 2100 door: 50 openings
  const big = setup();
  for (let i = 0; i < 100; i++) big.type("WALL", `0,${i * 1000}`, `3000,${i * 1000}`, "");
  for (let i = 0; i < 100; i += 2) big.type("DOOR", "W", "900", "H", "2100", "S", "SI", `1500,${i * 1000}`, "", "");
  const r = build3d(big.drawing.doc, M);
  assert.equal(r.stats.walls, 100); assert.equal(r.stats.openings, 50);
  // a lone wall's body is its drawn length × thickness: 3000 × 230
  close(sumVol(r.parts, "wall"), 100 * 3000 * 230 * 3000 - 50 * 900 * 230 * 2100, 10);
  assert.ok(r.stats.ms < 5000, `built in ${r.stats.ms} ms`);
  console.log(`# 100 walls, 50 openings: ${r.stats.ms} ms, ${r.stats.triangles} triangles`);
});

// ------------------------------------------------------------------ 8a: furniture, lights and points; materials' colours
const insertsOf = (parts, id) => parts.filter((p) => p.id.startsWith(`${id}/`));
const boxOf = (ps) => ({ min: [0, 1, 2].map((k) => Math.min(...ps.map((p) => p.bbox.min[k]))), max: [0, 1, 2].map((k) => Math.max(...ps.map((p) => p.bbox.max[k]))) });
const r3 = (v) => v.map((x) => Math.round(x * 1000) / 1000);

test("furniture in 3D at its real size, placed and turned as its block: a Queen bed; the same turned 90°", () => {
  const t = setup();
  t.type("SYMBOL", "Queen bed", "W", "1500", "D", "1950", "R", "0", "1000,1000", "", "SYMBOL", "Queen bed", "R", "90", "3000,0", "", "SYMBOL", "Queen bed", "R", "0", "");
  const [a, b] = all(t.drawing, "insert");
  const { parts, stats } = build3d(t.drawing.doc, M);
  assert.equal(stats.furniture, 2);
  // frame 1500 × 1950 × 300, mattress 1440 × 1860 from 300 to 500, headboard 1500 × 60 × 1000: the bed spans 250 … 1750 × 1000 … 2950 × 0 … 1000
  const bed = insertsOf(parts, a.id);
  assert.equal(bed.length, 3);
  assert.deepEqual([r3(boxOf(bed).min), r3(boxOf(bed).max)], [[250, 1000, 0], [1750, 2950, 1000]]);
  close(bed.reduce((s, p) => s + p.volume, 0), 1500 * 1950 * 300 + 1440 * 1860 * 200 + 1500 * 60 * 1000, 1);
  // turned 90° at 3000,0: the bed lies to the left of its base, 1050 … 3000 × −750 … 750
  const bb = boxOf(insertsOf(parts, b.id));
  assert.deepEqual([r3(bb.min), r3(bb.max)], [[1050, -750, 0], [3000, 750, 1000]]);
  assert.ok(parts.filter((p) => p.type === "furniture").every((p) => typeof p.color === "number"));
  assert.equal(build3d(t.drawing.doc, M, { symbols: false }).stats.furniture, 0, "furniture can be left out");
});

test("lights hang from their room's ceiling; points at their mounting heights; materials' colours", () => {
  const t = setup();
  t.type(...HOUSE, "ROOM", "LIVING", "1500,2000", "FLOOR", "F", "Vitrified tile 600 × 600", "O", "0", "1500,2000", "", "CEILING", "1500,2000", "");
  t.type("SYMBOL", "Downlight", "S", "250", "1500,2000", "4500,2000", "", "SYMBOL", "Switch (one way)", "S", "250", "200,300", "", "SYMBOL", "Ceiling fan", "S", "1200", "1500,1000", "");
  const d = t.drawing;
  const [dl1, dl2, sw, fan] = all(d, "insert");
  let { parts, stats } = build3d(d.doc, M);
  assert.deepEqual([stats.lights, stats.points], [3, 1]);
  // in LIVING (gypsum ceiling, CH 2700): a disc 250 across, 30 deep, under the ceiling: 2670 … 2700; in the other room (no
  // ceiling) from 2700 too
  assert.deepEqual([r3(boxOf(insertsOf(parts, dl1.id)).min), r3(boxOf(insertsOf(parts, dl1.id)).max)], [[1375, 1875, 2670], [1625, 2125, 2700]]);
  assert.deepEqual(r3([boxOf(insertsOf(parts, dl2.id)).min[2], boxOf(insertsOf(parts, dl2.id)).max[2]]), [2670, 2700]);
  // the fan: its rod from the ceiling down 400, its blades 1200 across from 2270 to 2300
  const fb = boxOf(insertsOf(parts, fan.id));
  assert.deepEqual(r3([fb.min[0], fb.max[0], fb.min[2], fb.max[2]]), [900, 2100, 2240, 2700]);
  // the switch plate 86 square at 1200 … 1286
  assert.deepEqual([r3(boxOf(insertsOf(parts, sw.id)).min), r3(boxOf(insertsOf(parts, sw.id)).max)], [[157, 257, 1200], [243, 343, 1286]]);
  // the ceiling lowered to 2600: the downlight in LIVING follows (2570 … 2600); the other one stays
  const cl = all(d, "ceiling")[0];
  d.transact("CH", (tx) => tx.update({ ...cl, ch: 2600 }));
  ({ parts } = build3d(d.doc, M));
  assert.deepEqual(r3([boxOf(insertsOf(parts, dl1.id)).min[2], boxOf(insertsOf(parts, dl1.id)).max[2]]), [2570, 2600]);
  assert.deepEqual(r3([boxOf(insertsOf(parts, dl2.id)).min[2], boxOf(insertsOf(parts, dl2.id)).max[2]]), [2670, 2700]);
  // colours: the floor's finish (Vitrified tile #e7e2d9), the ceiling's material (Gypsum false ceiling #fafafa); a wall given
  // the style "Brick 230 plastered" shows its outer component, cement plaster #cfc8b8; a wall with no style or material: none
  const w0 = all(d, "wall")[0];
  d.transact("Style", (tx) => tx.update({ ...w0, style: "Brick 230 plastered" }));
  ({ parts } = build3d(d.doc, M, { ceilings: true }));
  assert.equal(parts.find((p) => p.type === "floor").color, 0xe7e2d9);
  assert.equal(parts.find((p) => p.type === "ceiling").color, 0xfafafa);
  assert.equal(parts.find((p) => p.id === w0.id).color, 0xcfc8b8);
  assert.equal(parts.find((p) => p.type === "wall" && p.id !== w0.id).color, undefined);
});

test("every library symbol has solids in 3D, each with a size", async () => {
  const SY = await import("../src/studio/core/symbols.js");
  const { symbolSolids } = await import("../src/studio/core/symbols3d.js");
  assert.equal(SY.SYMBOLS.length, 38);
  for (const s of SY.SYMBOLS) {
    const r = symbolSolids(s, SY.symbolParams(s, {}));
    assert.ok(r && r.parts.length > 0 && ["floor", "ceiling"].includes(r.at), s.id);
    for (const q of r.parts) assert.ok(q.z1 > q.z0 && (q.k === "cyl" ? q.r > 0 : q.x1 > q.x0 && q.y1 > q.y0) && typeof q.c === "number", `${s.id}: ${JSON.stringify(q)}`);
  }
});
