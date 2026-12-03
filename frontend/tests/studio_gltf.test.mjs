// Mood Design Studio — Phase 8c: the 3D model exported for rendering as glTF 2.0 binary (core/gltf.js). Checked two ways:
// the file read back here (sizes, volumes, names, materials worked out by hand) and opened by three.js's own glTF loader (an
// independent reader, as renderers are).
import test from "node:test";
import assert from "node:assert/strict";
import Module from "manifold-3d";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import { build3d, COLOURS } from "../src/studio/core/model3d.js";
import { linearColour, modelToGlb, readGlb, srgbToLinear } from "../src/studio/core/gltf.js";

const M = await Module();
M.setup();
function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; }, clipboard: { get: () => [], blocks: () => [], set() {} }, host: () => {}, onLog: () => {},
  });
  return { drawing, type: (...a) => a.forEach((t) => eng.submitText(t)) };
}
const close = (a, b, eps = 1e-6, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const HOUSE = ["WALL", "J", "C", "W", "230", "H", "3000", "0,0", "6000,0", "6000,4000", "0,4000", "C", "WALL", "3000,0", "3000,4000", ""];
const WALL_PLAN = 6230 * 4230 - 5770 * 3770 + 230 * 3770;     // mm², the walls' plan area (as tests/studio_3d.test.mjs)
const exportOf = (t, opts) => modelToGlb(build3d(t.drawing.doc, M, opts).parts, { colours: COLOURS, name: "Test house" });
/** A primitive's positions (metres) from the file. */
function positions(json, bin, prim) {
  const acc = json.accessors[prim.attributes.POSITION], view = json.bufferViews[acc.bufferView];
  return new Float32Array(bin.buffer.slice(bin.byteOffset + view.byteOffset, bin.byteOffset + view.byteOffset + view.byteLength));
}
/** A closed mesh's volume (m³) from its triangles. */
function volume(P) {
  let v = 0;
  for (let i = 0; i < P.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = P.subarray(i, i + 9);
    v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return v;
}
const nodeNamed = (json, re) => json.nodes.find((n) => re.test(n.name));
const loadThree = (bytes) => new Promise((resolve, reject) => new GLTFLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "", resolve, reject));

test("the house as a .glb: valid glTF 2.0; walls in metres, Y up, centred; their volume the plan area × the height", () => {
  const t = setup();
  t.type(...HOUSE);
  const r = exportOf(t);
  const { json, bin } = readGlb(r.bytes);
  assert.equal(json.asset.version, "2.0");
  assert.equal(json.asset.generator, "Mood Design Studio");
  assert.deepEqual(json.scenes[0].extras.originMm, [3000, 2000, 0]);          // the plan's middle: 3000, 2000
  const walls = nodeNamed(json, /^Walls$/);
  assert.equal(walls.children.length, 5);
  // the walls span −115 … 6115 × −115 … 4115 × 0 … 3000 mm → x −3.115 … 3.115, y 0 … 3, z −2.115 … 2.115 m
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let vol = 0;
  for (const k of walls.children) for (const prim of json.meshes[json.nodes[k].mesh].primitives) {
    const acc = json.accessors[prim.attributes.POSITION];
    acc.min.forEach((v, j) => { lo[j] = Math.min(lo[j], v); }); acc.max.forEach((v, j) => { hi[j] = Math.max(hi[j], v); });
    vol += volume(positions(json, bin, prim));
    assert.equal(json.accessors[prim.attributes.NORMAL].count, acc.count);
  }
  [[-3.115, 3.115], [0, 3], [-2.115, 2.115]].forEach(([a, b], j) => { close(lo[j], a, 1e-6, `min ${j}`); close(hi[j], b, 1e-6, `max ${j}`); });
  // 5,467,100 mm² × 3000 = 16,401,300,000 mm³ = 16.4013 m³ (positive: the faces point out, the axes are turned, not mirrored)
  close(vol, (WALL_PLAN * 3000) / 1e9, 1e-4, "volume");
  assert.equal(r.stats.triangles, json.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + json.accessors[p.attributes.POSITION].count / 3, 0));
});

test("axes: north in the drawing is −z in glTF; a bed is one object named after its block, its parts one primitive each", () => {
  const t = setup();
  t.type(...HOUSE, "SYMBOL", "Queen bed", "W", "1500", "D", "1950", "R", "0", "1000,1000", "");
  const { json } = readGlb(exportOf(t).bytes);
  const fur = nodeNamed(json, /^Furniture$/);
  assert.equal(fur.children.length, 1);
  const bed = json.nodes[fur.children[0]];
  assert.match(bed.name, /^Queen bed 1500/);
  const prims = json.meshes[bed.mesh].primitives;
  assert.equal(prims.length, 3);                                    // frame, mattress, headboard
  // the bed spans x 250 … 1750, y 1000 … 2950, 0 … 1000 mm; less the middle 3000, 2000: x −2.75 … −1.25 m, z = −(y − 2000):
  // −0.95 … 1.0 m, height 0 … 1.0
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of prims) { const a = json.accessors[p.attributes.POSITION]; a.min.forEach((v, j) => { lo[j] = Math.min(lo[j], v); }); a.max.forEach((v, j) => { hi[j] = Math.max(hi[j], v); }); }
  [[-2.75, -1.25], [0, 1], [-0.95, 1]].forEach(([a, b], j) => { close(lo[j], a, 1e-6, `bed min ${j}`); close(hi[j], b, 1e-6, `bed max ${j}`); });
});

test("materials: named as the drawing's, colours in linear light; light fittings glow; one material per name and colour", () => {
  // sRGB → linear by hand: 0 → 0, 255 → 1, 10 / 255 = 0.0392 (below 0.04045) → 0.0392 / 12.92 = 0.003035;
  // 207 / 255 = 0.811765 → ((0.811765 + 0.055) / 1.055)^2.4 = 0.821578^2.4 = 0.623960
  close(srgbToLinear(0), 0); close(srgbToLinear(1), 1, 1e-12);
  close(srgbToLinear(10 / 255), 10 / 255 / 12.92, 1e-12);
  close(linearColour(0xcfcfcf)[0], 0.62396, 1e-5);
  const t = setup();
  t.type(...HOUSE);
  t.type("ROOM", "LIVING", "1500,2000", "FLOOR", "F", "Vitrified tile 600 × 600", "O", "0", "1500,2000", "", "CEILING", "1500,2000", "");
  t.type("SYMBOL", "Downlight", "1500,2000", "");
  const wall = t.drawing.doc.order.map((id) => t.drawing.get(id)).find((e) => e.type === "wall");
  t.drawing.transact("Style", (tx) => tx.update({ ...wall, style: "Brick 230 plastered" }));
  const { json } = readGlb(exportOf(t).bytes);
  const names = json.materials.map((m) => m.name);
  assert.ok(names.includes("Cement plaster"), names.join(", "));           // the styled wall's outer finish
  assert.ok(names.includes("Vitrified tile 600 × 600"), names.join(", "));  // the floor's finish
  assert.ok(names.includes("Wall"), "the walls without a style keep the plain wall material");
  const plaster = json.materials.find((m) => m.name === "Cement plaster");
  // #cfc8b8 → 207, 200, 184 → linear 0.623960, 0.577581, 0.479320
  assert.deepEqual(plaster.pbrMetallicRoughness.baseColorFactor.map((v) => Math.round(v * 1e4) / 1e4), [0.624, 0.5776, 0.4793, 1]);
  assert.equal(plaster.pbrMetallicRoughness.metallicFactor, 0);
  const light = json.materials.find((m) => m.emissiveFactor);
  assert.ok(light && /^Light fitting/.test(light.name), "the downlight's material glows");
  assert.equal(new Set(json.materials.map((m) => `${m.name}|${m.pbrMetallicRoughness.baseColorFactor}`)).size, json.materials.length);
});

test("three.js's glTF loader opens the file: the same objects, names and size", async () => {
  const t = setup();
  t.type(...HOUSE, "DOOR", "W", "900", "H", "2100", "S", "SI", "1500,0", "", "", "ROOM", "LIVING", "1500,2000", "CEILING", "1500,2000", "");
  t.type("SYMBOL", "Queen bed", "1000,1000", "");
  const r = exportOf(t);
  const g = await loadThree(r.bytes);
  const groups = g.scene.children.map((c) => c.name);
  assert.deepEqual(groups, ["Walls", "Ceilings", "Furniture"]);
  const box = new THREE.Box3().setFromObject(g.scene);
  // walls 6230 × 4230 × 3000; the ceiling (2700 … 2712.5) inside; the bed inside → the walls' box
  close(box.min.x, -3.115, 1e-5); close(box.max.x, 3.115, 1e-5); close(box.min.y, 0, 1e-5); close(box.max.y, 3, 1e-5); close(box.min.z, -2.115, 1e-5); close(box.max.z, 2.115, 1e-5);
  let meshes = 0;
  g.scene.traverse((o) => { if (o.isMesh) meshes++; });
  assert.equal(meshes, 5 + 1 + 3);                                  // 5 walls, 1 ceiling, the bed's 3 parts
});

test("nothing in 3D: a valid file with no objects; ceilings and furniture left out on request", async () => {
  const empty = modelToGlb([], { colours: COLOURS });
  const { json, bin } = readGlb(empty.bytes);
  assert.equal(bin, null);
  assert.deepEqual(json.scenes[0].nodes, []);
  const g = await loadThree(empty.bytes);
  assert.equal(g.scene.children.length, 0);
  const t = setup();
  t.type(...HOUSE, "ROOM", "LIVING", "1500,2000", "CEILING", "1500,2000", "", "SYMBOL", "Queen bed", "1000,1000", "");
  const { json: j2 } = readGlb(exportOf(t, { ceilings: false, symbols: false }).bytes);
  assert.deepEqual(j2.scenes[0].nodes.map((k) => j2.nodes[k].name), ["Walls"]);
});

test("a large model: 100 walls with 50 doors export in reasonable time; the file's size is its triangles' data", () => {
  const t = setup();
  for (let i = 0; i < 100; i++) t.type("WALL", `0,${i * 1000}`, `3000,${i * 1000}`, "");
  for (let i = 0; i < 100; i += 2) t.type("DOOR", "W", "900", "H", "2100", "S", "SI", `1500,${i * 1000}`, "", "");
  const { parts } = build3d(t.drawing.doc, M);
  const t0 = performance.now();
  const r = modelToGlb(parts, { colours: COLOURS });
  const ms = performance.now() - t0;
  // each triangle: 3 corners × (position + normal) × 3 floats × 4 bytes = 72 bytes of data
  const { json } = readGlb(r.bytes);
  assert.equal(json.buffers[0].byteLength, r.stats.triangles * 72);
  assert.ok(ms < 2000, `${ms} ms`);
  console.log(`# 100 walls, 50 doors: ${r.stats.triangles} triangles, ${Math.round(r.stats.bytes / 1024)} KB, written in ${Math.round(ms)} ms`);
});
