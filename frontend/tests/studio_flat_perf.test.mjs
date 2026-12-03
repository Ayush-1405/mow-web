// Mood Design Studio — Phase 8d: a full flat (tests/fixtures/flat.mjs: two storeys of a 3-bedroom flat 12 × 10 m, about 340
// objects) through everything Phase 7 and 8 built, timed against budgets, with results checked by hand where they can be.
// Budgets are for this test machine running node; the browser's are in dev/e2e_flat_perf.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import Module from "manifold-3d";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import { build3d, COLOURS } from "../src/studio/core/model3d.js";
import * as S3 from "../src/studio/core/section3d.js";
import { modelToGlb, readGlb } from "../src/studio/core/gltf.js";
import { FLAT } from "./fixtures/flat.mjs";
import { pickAt } from "../src/studio/core/snap.js";

const M = await Module();
M.setup();
const now = () => performance.now();
const r1 = (v) => Math.round(v * 10) / 10;
function makeFlat() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; }, clipboard: { get: () => [], blocks: () => [], set() {} }, host: () => {}, onLog: (l) => log.push(l),
    kernel: () => M, loadKernel: () => Promise.resolve(M),
  });
  const t0 = now();
  for (const c of FLAT) { for (const t of c) eng.submitText(t); assert.equal(eng.active, false, `${c.join(" ")} left waiting: ${eng.prompt}`); }
  return { drawing, eng, log, ms: now() - t0 };
}
const all = (d, t) => d.doc.order.map((id) => d.get(id)).filter((e) => e.type === t);
const timings = {};
const time = (name, f) => { const t0 = now(); const r = f(); timings[name] = Math.round(now() - t0); return r; };

const flat = makeFlat();
const d = flat.drawing;

test("the flat: what it holds (two storeys)", () => {
  timings["type the whole flat (2 storeys, every command)"] = Math.round(flat.ms);
  const n = (t) => all(d, t).length;
  // a storey: 4 outer walls (one joined chain) + 8 partitions; 10 doors + 8 windows; 8 rooms, each with a floor and a ceiling;
  // a column, a beam; 17 furniture + 23 downlights (4 in each of 5 rooms, 1 in each of 3 small ones) + 5 fans + 8 switches +
  // 10 sockets + 4 AC points = 67 symbols
  assert.deepEqual([n("wall"), n("opening"), n("room"), n("floor"), n("ceiling"), n("column"), n("beam"), n("insert")], [24, 36, 16, 16, 16, 2, 2, 134]);
  assert.ok(!flat.log.some((l) => /^There is no|Unknown command|cannot|invalid/i.test(l)), flat.log.filter((l) => /^There is no|Unknown command|cannot|invalid/i.test(l)).join(" | "));
  // BED 2 by hand: 0 … 4000 × 0 … 5000 on centre lines, less half the 230 outer walls and half the 115 partitions:
  // 115 … 3942.5 × 115 … 4942.5 → 3827.5 × 4827.5 = 18.4776 m² (each storey)
  const bed2 = all(d, "room").filter((r) => r.name === "BED 2");
  assert.equal(bed2.length, 2);
  for (const r of bed2) assert.ok(Math.abs(r.geom.area - 3827.5 * 4827.5) < 1, `${r.geom.area}`);
});

test("an edit in 2D on the full flat: moving a partition re-joins the walls and re-finds the rooms, floors and ceilings in one step", () => {
  const part = all(d, "wall").find((w) => w.a.x === 4000 && w.a.y === 0 && w.b.y === 10000 && !w.level === !all(d, "wall")[0].level);
  assert.ok(part);
  const ms = time("move a partition (2D edit, everything that follows)", () => d.transact("Move", (tx) => tx.update({ ...part, a: { x: 3960, y: 0 }, b: { x: 3960, y: 10000 } })));
  void ms;
  const bed2 = all(d, "room").find((r) => r.name === "BED 2" && (r.level || "") === (part.level || ""));
  // moved 40 west, its faces are 3902.5 … 4017.5: the walls that end at x = 4000 still end inside it (they join); BED 2 is
  // now 115 … 3902.5 wide: 3787.5 × 4827.5
  assert.ok(Math.abs(bed2.geom.area - 3787.5 * 4827.5) < 1, `${bed2.geom.area}`);
  d.undo();
  assert.ok(Math.abs(all(d, "room").find((r) => r.name === "BED 2").geom.area - 3827.5 * 4827.5) < 1);
  assert.ok(timings["move a partition (2D edit, everything that follows)"] < 500, JSON.stringify(timings));
});

test("a click in the middle of a partition picks the wall, not the floor or room along its face (8d)", () => {
  // the 115 partition at x = 4000 between BED 2 and LIVING: its middle is 57.5 from both rooms' floors and outlines. With the
  // whole flat on screen (about 0.053 px a mm) the 6 px pick box is about 113 mm: those edges are within it; the wall must win
  const id = pickAt(d, { x: 4000, y: 3600 }, 113);
  assert.equal(d.get(id)?.type, "wall", `picked ${d.get(id)?.type}`);
  // a click on BED 1's floor away from the walls still picks the floor (its pattern)
  const id2 = pickAt(d, { x: 2000, y: 8800 }, 113);
  assert.ok(["floor", "room"].includes(d.get(id2)?.type), `picked ${d.get(id2)?.type}`);
});

test("the 3D model of the flat: every solid closed, built within budget", () => {
  const r = time("3D model (all of it)", () => build3d(d.doc, M));
  assert.equal(r.stats.walls, 24); assert.equal(r.stats.openings, 36); assert.equal(r.stats.floors, 16); assert.equal(r.stats.ceilings, 16);
  for (const p of r.parts) {
    const edges = new Map();
    for (let i = 0; i < p.idx.length; i += 3) for (let k = 0; k < 3; k++) {
      const a = p.idx[i + k], b = p.idx[i + ((k + 1) % 3)], key = a < b ? `${a},${b}` : `${b},${a}`;
      edges.set(key, (edges.get(key) || 0) + 1);
    }
    assert.ok([...edges.values()].every((c) => c === 2), `${p.id} closed`);
  }
  // every symbol stands inside the flat (its outer walls' outside faces: −115 … 12115 × −115 … 10115)
  for (const p of r.parts.filter((q) => ["furniture", "light", "point"].includes(q.type))) {
    assert.ok(p.bbox.min[0] >= -115 - 1e-6 && p.bbox.max[0] <= 12115 + 1e-6 && p.bbox.min[1] >= -115 - 1e-6 && p.bbox.max[1] <= 10115 + 1e-6, `${p.id} inside the flat: ${JSON.stringify(p.bbox)}`);
  }
  // the upper storey's walls stand 3000 … 6000
  const zs = r.parts.filter((p) => p.type === "wall").map((p) => [p.bbox.min[2], p.bbox.max[2]].join("…"));
  assert.deepEqual([...new Set(zs)].sort(), ["0…3000", "3000…6000"]);
  timings["3D triangles"] = r.stats.triangles;
  assert.ok(timings["3D model (all of it)"] < 3000, JSON.stringify(timings));
});

test("a section through both storeys: the cut by hand, within budget", () => {
  // the line at y = 2500 from x −500 to 12500 looking north: X = x + 500
  const v = time("section through the flat", () => S3.sectionView(d.doc, M, { a: { x: -500, y: 2500 }, b: { x: 12500, y: 2500 }, side: 1 }));
  const boxes = v.cut.filter((c) => c.kind === "structure").flatMap((c) => c.loops).map((L) => {
    const xs = L.map((p) => p.x), ys = L.map((p) => p.y);
    return `${r1(Math.min(...xs))}..${r1(Math.max(...xs))}x${r1(Math.min(...ys))}..${r1(Math.max(...ys))}`;
  }).sort();
  // by hand, X = x + 500:
  // - the west outer wall (x −115 … 115 → X 385 … 615): both storeys' walls meet at 3000 and are one solid: 0 … 6000;
  // - the east outer wall (X 12385 … 12615) holds LIVING's window at y 2000 … 3500 (1500 wide at 2750), sill 900, head 2100, on
  //   both storeys: cut 0 … 900, 2100 … 3900 (the head up to the next sill), 5100 … 6000;
  // - the partition at x = 4000 (3942.5 … 4057.5 → X 4442.5 … 4557.5) has BED 2's door here (y 2050 … 2950): only above it,
  //   2100 … 3000 and 5100 … 6000;
  // - the beam at x = 8000 (230 wide: X 8385 … 8615) under each storey's 3000: 2550 … 3000 and 5550 … 6000
  const want = ["385..615x0..6000", "12385..12615x0..900", "12385..12615x2100..3900", "12385..12615x5100..6000",
    "4442.5..4557.5x2100..3000", "4442.5..4557.5x5100..6000", "8385..8615x2550..3000", "8385..8615x5550..6000"];
  assert.deepEqual(boxes, want.sort());
  assert.ok(timings["section through the flat"] < 3000, JSON.stringify(timings));
  timings["section lines"] = v.stats.lines;
});

test("the living room's four interior elevations and the glTF export, within budget", () => {
  const living = all(d, "room").find((r) => r.name === "LIVING" && (!r.level || r.level === d.doc.currentLevel));
  const marks = S3.interiorMarks(living, { x: 8000, y: 2750 }, { names: ["1", "2", "3", "4"], h: 250, margin: 230, lvl: living.level });
  const views = time("4 interior elevations (living room)", () => marks.map((m) => S3.viewOf(d.doc, M, m)));
  assert.equal(views.length, 4);
  assert.ok(views.every((v) => v.box && v.box.maxY <= 3000 + 1e-6), "the ground floor only");
  const { parts } = build3d(d.doc, M);
  const g = time("glTF export (writing the file)", () => modelToGlb(parts, { colours: COLOURS, name: "Flat" }));
  const { json } = readGlb(g.bytes);
  assert.equal(json.scenes[0].nodes.map((k) => json.nodes[k].name).join(), "Walls,Floors,Ceilings,Columns,Beams,Furniture,Light fittings,Electrical points");
  timings["glTF size (KB)"] = Math.round(g.stats.bytes / 1024);
  assert.ok(timings["4 interior elevations (living room)"] < 4000 && timings["glTF export (writing the file)"] < 1000, JSON.stringify(timings));
  console.log(`# full flat timings: ${JSON.stringify(timings)}`);
});
