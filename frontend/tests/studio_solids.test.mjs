// Mood Design Studio — Phase 8e: 3D solids drawn by hand (core/solids.js; BOX, EXTRUDE, REVOLVE). Every size, volume and
// position is worked out by hand in the comments; the 3D solids are built with the real kernel (manifold-3d) and measured.
import test from "node:test";
import assert from "node:assert/strict";
import Module from "manifold-3d";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as MO from "../src/studio/core/modify.js";
import * as SO from "../src/studio/core/solids.js";
import * as S3 from "../src/studio/core/section3d.js";
import { build3d, COLOURS } from "../src/studio/core/model3d.js";
import { modelToGlb, readGlb } from "../src/studio/core/gltf.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";

const M = await Module();
M.setup();
function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; }, clipboard: { get: () => [], blocks: () => [], set() {} }, host: () => {}, onLog: (l) => log.push(l),
    kernel: () => M, loadKernel: () => Promise.resolve(M),
  });
  const type = (...a) => { a.forEach((t) => eng.submitText(t)); assert.equal(eng.active, false, `still waiting: ${eng.prompt}`); };
  const all = (t) => drawing.doc.order.map((id) => drawing.get(id)).filter((e) => !t || e.type === t);
  return { drawing, eng, log, type, all, select: (ids) => { selection = ids; } };
}
const close = (a, b, eps = 1e-6, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const closeRel = (a, b, rel = 1e-9, m = "") => assert.ok(Math.abs(a - b) <= Math.abs(b) * rel, `${m} expected ${b}, got ${a}`);
/** The built 3D parts of a drawing's solids, by id. */
const solids3d = (t) => new Map(build3d(t.drawing.doc, M).parts.filter((p) => p.type === "solid").map((p) => [p.id, p]));
/** A solid's lowest and highest points, rounded to 1e-9 mm (sin π is 1.2e-16, not 0). */
const zs = (e) => SO.solidHeights(e).map((z) => Math.round(z * 1e9) / 1e9 + 0);
const box3 = (p, lo, hi, eps = 1e-6) => { lo.forEach((v, k) => close(p.bbox.min[k], v, eps, `min ${k}`)); hi.forEach((v, k) => close(p.bbox.max[k], v, eps, `max ${k}`)); };

test("BOX: corner to corner, either way round; a negative height goes down; Center; Cube along a picked direction; Length and a width on the right", () => {
  const t = setup();
  t.type("BOX", "0,0", "1000,600", "750");
  t.type("BOX", "3000,600", "2000,0", "-300");                 // corners the other way round, 300 down
  t.type("BOX", "C", "5500,300", "6000,600", "750");          // from its middle: x 5000 … 6000, y 0 … 600, z −375 … 375
  t.type("BOX", "8000,0", "C", "9000,1000");                   // a cube with sides √2 × 1000 = 1414.214, turned 45°
  t.type("BOX", "11000,0", "L", "2000", "-500", "2P", "0,0", "0,900");  // 2000 long, 500 wide on the right, 900 high
  const [a, b, c, d, e] = t.all("solid");
  assert.deepEqual([a.kind, a.p, a.w, a.d, a.h, a.z0, a.rot], ["box", { x: 0, y: 0 }, 1000, 600, 750, 0, 0]);
  assert.deepEqual([b.p, b.w, b.d, b.h, b.z0], [{ x: 2000, y: 0 }, 1000, 600, 300, -300]);
  assert.deepEqual([c.p, c.w, c.d, c.h, c.z0], [{ x: 5000, y: 0 }, 1000, 600, 750, -375]);
  const L = Math.SQRT2 * 1000;
  close(d.w, L, 1e-9); close(d.d, L, 1e-9); close(d.h, L, 1e-9); close(d.rot, Math.PI / 4, 1e-12);
  assert.deepEqual([e.p, e.w, e.d, e.h, e.rot], [{ x: 11000, y: -500 }, 2000, 500, 900, 0]);
  // the kernel's solids: the same sizes; volumes w × d × h
  const S = solids3d(t);
  box3(S.get(a.id), [0, 0, 0], [1000, 600, 750]); close(S.get(a.id).volume, 450e6, 1e-3);
  box3(S.get(b.id), [2000, 0, -300], [3000, 600, 0]);
  box3(S.get(c.id), [5000, 0, -375], [6000, 600, 375]);
  // the cube's corners: 8000,0 → 9000,1000 → 8000,2000 → 7000,1000
  box3(S.get(d.id), [7000, 0, 0], [9000, 2000, L], 1e-6); closeRel(S.get(d.id).volume, L ** 3, 1e-9);
  box3(S.get(e.id), [11000, -500, 0], [13000, 0, 900]);
  assert.equal(SO.solidVolume(a), 450e6);
  // corners in line: refused, asked again
  t.type("BOX", "0,0", "1000,0", "1000,1000", "100");
  assert.equal(t.all("solid").length, 6);
  assert.ok(t.log.some((l) => /must not be in line/.test(l)));
});

test("EXTRUDE: a region with a hole (its holes kept), lines that close a loop, a circle; open objects left out; the profiles used up in one undo step", () => {
  const t = setup();
  t.type("CIRCLE", "500,300", "100", "RECTANG", "0,0", "1000,600", "REGION", "ALL", "", "SUBTRACT", "L", "", "ALL", "");
  assert.equal(t.all("region").length, 1);
  t.type("LINE", "2000,0", "2400,0", "2400,300", "2000,0", "");           // a triangle of three lines: 400 × 300 / 2 = 60 000 mm²
  t.type("CIRCLE", "4000,0", "100", "PLINE", "6000,0", "7000,0", "");     // the open polyline cannot be extruded
  const before = t.all().length;
  t.type("EXTRUDE", "ALL", "", "200");
  const s = t.all("solid");
  assert.equal(s.length, 3);
  assert.equal(t.all().length, 4, "three solids and the open polyline left");
  assert.ok(t.log.some((l) => /3 solid\(s\) made, 200\.00 mm high\. 1 object\(s\) left out/.test(l)), t.log.slice(-3).join(" | "));
  const [reg, cir, tri] = s;                                   // closed objects first, then the loops lines make
  assert.equal(reg.loops.length, 2, "the hole kept");
  // (1000 × 600 − π 100²) × 200 = (600 000 − 31 415.927) × 200 = 113 716 814.7 mm³
  close(SO.solidVolume(reg), (600000 - Math.PI * 1e4) * 200, 1e-3);
  close(SO.solidVolume(tri), 60000 * 200, 1e-6);
  // in 3D the circle has 32 sides (each half: ⌈π / (2 acos(1 − 0.5 / 100))⌉ = ⌈π / 0.200335⌉ = 16): its area
  // 16 × 100² × sin(2π / 32) = 31 214.45 mm²; × 200 = 6 242 890 mm³
  const S = solids3d(t);
  closeRel(S.get(cir.id).volume, 16 * 1e4 * Math.sin((2 * Math.PI) / 32) * 200, 1e-9);
  closeRel(S.get(reg.id).volume, (600000 - 16 * 1e4 * Math.sin((2 * Math.PI) / 32)) * 200, 1e-9);
  closeRel(S.get(tri.id).volume, 60000 * 200, 1e-9);
  box3(S.get(tri.id), [2000, 0, 0], [2400, 300, 200]);
  // one undo: the profiles come back, the solids go
  t.drawing.undo();
  assert.equal(t.all().length, before);
  assert.equal(t.all("solid").length, 0);
  // DELOBJ 0 keeps them; a negative height goes down
  t.type("DELOBJ", "0");
  t.type("EXTRUDE", "ALL", "", "-150");
  const kept = t.all("solid");
  assert.equal(kept.length, 3);
  assert.equal(t.all().length, before + 3);
  assert.deepEqual([kept[0].z0, kept[0].h], [-150, 150]);
  t.type("DELOBJ", "-1", "");                                   // refused and asked again; Enter keeps 0
  assert.ok(t.log.some((l) => /not built/.test(l)));
});

test("REVOLVE lying in plan: a full turn by Pappus; a quarter turn goes down by the right-hand rule, Reverse goes up; STart angle", () => {
  const t = setup();
  // a 100 × 500 rectangle x 4000 … 4100 about x = 3900 (axis pointing +y): 100 … 200 from it, 0 … 500 along it.
  // ∫∫ X dA = 500 × (200² − 100²) / 2 = 7 500 000; a full turn: 2π × that = 47 123 889.8 mm³
  const Q = 7.5e6;
  const rect = ["RECTANG", "4000,0", "4100,500"];
  t.type(...rect, "REVOLVE", "L", "", "3900,0", "3900,1", "");
  const full = t.all("solid")[0];
  close(SO.solidVolume(full), 2 * Math.PI * Q, 1e-3);
  assert.deepEqual(zs(full), [-200, 200]);
  // in 3D: turnSegments(200, 2π) = ⌈2π / (2 acos(1 − 0.5 / 200))⌉ = ⌈2π / 0.141474⌉ = 45 sides; the volume of such a turned
  // solid is k sin(2π / k) × ∫∫ X dA
  assert.equal(SO.turnSegments(200, 2 * Math.PI), 45);
  let S = solids3d(t);
  closeRel(S.get(full.id).volume, 45 * Math.sin((2 * Math.PI) / 45) * Q, 1e-9);
  // 45 sides: the far side (a half turn) falls between two corners, at 22.5 steps: x = 3900 − 200 cos(π / 45)
  close(S.get(full.id).bbox.min[0], 3900 - 200 * Math.cos(Math.PI / 45), 1e-6); close(S.get(full.id).bbox.max[0], 4100, 1e-6);
  // a quarter turn: the axis points +y and the profile is to its right (+x); the right-hand rule about +y turns +x towards
  // −z: the solid is below the profile, z −200 … 0, x 3900 … 4100
  t.type(...rect, "REVOLVE", "L", "", "3900,0", "3900,1", "90");
  const q = t.all("solid")[1];
  assert.deepEqual(zs(q), [-200, 0]);
  S = solids3d(t);
  const k = SO.turnSegments(200, Math.PI / 2);
  assert.equal(k, 12);                                            // ⌈45 / 4⌉
  box3(S.get(q.id), [3900, 0, -200], [4100, 500, 0], 1e-6);
  closeRel(S.get(q.id).volume, k * Math.sin(Math.PI / 2 / k) * Q, 1e-9);
  // Reverse: up, z 0 … 200
  t.type(...rect, "REVOLVE", "L", "", "3900,0", "3900,1", "R", "90");
  const r = t.all("solid")[2];
  assert.equal(r.ang, -Math.PI / 2);
  assert.deepEqual(zs(r), [0, 200]);
  box3(solids3d(t).get(r.id), [3900, 0, 0], [4100, 500, 200], 1e-6);
  // a start angle of 90° and a further 90°: from straight down to the far side, x 3700 … 3900, z −200 … 0
  t.type(...rect, "REVOLVE", "L", "", "3900,0", "3900,1", "ST", "90", "90");
  const st = t.all("solid")[3];
  assert.deepEqual(zs(st), [-200, 0]);
  box3(solids3d(t).get(st.id), [3700, 0, -200], [3900, 500, 0], 1e-6);
  // in plan the quarter turn shows its profile, the profile seen edge-on (on the axis) and each corner's path
  const parts = E.archParts(q);
  assert.equal(parts.filter((p) => p.type === "polyline").length, 2);
  assert.deepEqual(parts.filter((p) => p.type === "line").map((l) => [l.a.x, l.a.y, l.b.x, l.b.y].join()).sort(),
    ["3900,0,4000,0", "3900,0,4100,0", "3900,500,4000,500", "3900,500,4100,500"]);
});

test("REVOLVE Upright: a vase profile stands at the axis start; volume = a cylinder and a frustum; Object and X axes; a profile across the axis is refused", () => {
  const t = setup();
  // the profile drawn beside an axis from 5000,1000 up to 5000,1400: (X, Y) = (0,0) (150,0) (150,100) (100,400) (0,400)
  // → a cylinder r 150, 100 high, under a frustum r 150 → 100, 300 high:
  //   π 150² × 100 + π × 300 / 3 × (150² + 150 × 100 + 100²) = 7 068 583.5 + 14 922 565.1 = 21 991 148.6 mm³ (= 2π × 3 500 000)
  t.type("PLINE", "5000,1000", "5150,1000", "5150,1100", "5100,1400", "5000,1400", "C");
  t.type("REVOLVE", "L", "", "5000,1000", "5000,1400", "U", "");
  const v = t.all("solid")[0];
  assert.equal(v.up, true);
  close(SO.solidVolume(v), 2 * Math.PI * 3.5e6, 1e-3);
  assert.deepEqual(zs(v), [0, 400]);
  const S = solids3d(t), p = S.get(v.id);
  assert.equal(SO.turnSegments(150, 2 * Math.PI), 39);           // ⌈2π / (2 acos(1 − 0.5 / 150))⌉ = ⌈38.46⌉
  closeRel(p.volume, 39 * Math.sin((2 * Math.PI) / 39) * 3.5e6, 1e-9);
  close(p.bbox.min[2], 0, 1e-9); close(p.bbox.max[2], 400, 1e-9);
  close(p.bbox.max[0], 5150, 1e-6);                               // the start angle points along +x (the profile's side)
  assert.ok(p.bbox.min[0] > 4850 - 1e-6 && p.bbox.min[0] < 4851);  // a 39-gon does not reach the far side exactly
  // in plan: circles for radii 150 and 100 about 5000,1000
  const circles = E.archParts(v).filter((k) => k.type === "circle");
  assert.deepEqual(circles.map((c) => [c.c.x, c.c.y, c.r].join()).sort(), ["5000,1000,100", "5000,1000,150"]);
  // a half turn upright: arcs and the profile's two radial lines
  t.type("CIRCLE", "6000,0", "50", "REVOLVE", "L", "", "6200,-100", "6200,100", "U", "180");
  const h = t.all("solid")[1];
  // the circle is 150 … 250 from the axis, its middle 100 up: π × (π 50² × 200) = 4 934 802.2 mm³; it turns from −x (its side)
  // counter-clockwise through −y: x 5950 … 6450, y −350 … −100 (seen from above)
  close(SO.solidVolume(h), Math.PI * Math.PI * 2500 * 200, 1e-3);
  assert.deepEqual(SO.solidHeights(h).map((z) => Math.round(z * 1e6) / 1e6), [50, 150]);
  const hp = solids3d(t).get(h.id);
  close(hp.bbox.min[1], -350, 0.5); close(hp.bbox.max[1], -100, 1e-6); close(hp.bbox.min[0], 5950, 1e-6); close(hp.bbox.max[0], 6450, 1e-6);
  assert.equal(E.archParts(h).filter((k) => k.type === "line").length, 2);
  // Object: the axis from a line; X: the drawing's x axis (a profile above it turns about it)
  t.type("LINE", "0,5000", "0,6000", "", "RECTANG", "100,5000", "300,5200");
  t.type("REVOLVE", "L", "", "O", "0,5500", "");
  const o = t.all("solid")[2];
  assert.deepEqual([o.a, o.b], [{ x: 0, y: 5000 }, { x: 0, y: 6000 }]);
  assert.equal(t.all("line").length, 1, "the axis line stays");
  t.type("RECTANG", "100,100", "300,300", "REVOLVE", "L", "", "X", "");
  const x = t.all("solid")[3];
  assert.deepEqual([x.a, x.b], [{ x: 0, y: 0 }, { x: 1, y: 0 }]);
  // ∫∫ X dA = 200 × (300² − 100²) / 2 = 8 000 000 → 2π × that
  close(SO.solidVolume(x), 2 * Math.PI * 8e6, 1e-3);
  // across the axis: refused, the profile kept
  t.type("RECTANG", "-100,8000", "100,8200", "REVOLVE", "L", "", "0,8000", "0,8200", "");
  assert.equal(t.all("solid").length, 4);
  assert.ok(t.log.some((l) => /Nothing was revolved: The profile crosses the axis/.test(l)));
  assert.equal(t.all("polyline").length, 1);
});

test("MOVE, ROTATE, MIRROR and SCALE carry solids; a mirrored box and a mirrored turn stay the same solid mirrored; the grip moves the solid", () => {
  const t = setup();
  t.type("BOX", "0,0", "1000,600", "750");
  const id = t.all("solid")[0].id;
  const get = () => t.drawing.get(id);
  t.select([id]); t.type("MOVE", "0,0", "500,100");
  assert.deepEqual(get().p, { x: 500, y: 100 });
  t.select([id]); t.type("ROTATE", "500,100", "90");
  close(get().rot, Math.PI / 2, 1e-12);
  // turned 90° about its corner: x −100 … 500, y 100 … 1100
  box3(solids3d(t).get(id), [-100, 100, 0], [500, 1100, 750], 1e-6);
  t.drawing.undo(); t.drawing.undo();
  // mirrored about the y axis: x −1000 … 0, y 0 … 600, the same height; the volume stays positive (not inside out)
  t.select([id]); t.type("MIRROR", "0,0", "0,1000", "Y");
  const m = get();
  close(m.rot, Math.PI, 1e-12); close(m.p.x, 0, 1e-9); close(m.p.y, 600, 1e-9);
  const mp = solids3d(t).get(id);
  box3(mp, [-1000, 0, 0], [0, 600, 750], 1e-6); close(mp.volume, 450e6, 1e-3);
  t.drawing.undo();
  // scaled 2 about 0,0: every size doubles, the volume × 8
  t.select([id]); t.type("SCALE", "0,0", "2");
  assert.deepEqual([get().w, get().d, get().h], [2000, 1200, 1500]);
  close(SO.solidVolume(get()), 8 * 450e6, 1e-3);
  t.drawing.undo();
  // the grip (its corner) moves the whole box
  const g = E.grips(get());
  assert.deepEqual(g, [{ x: 0, y: 0 }]);
  assert.deepEqual(E.moveGrip(get(), 0, { x: 10, y: 20 }).p, { x: 10, y: 20 });
  // a quarter turn lying in plan (below its profile), mirrored about the y axis: still below, now at x −4100 … −3900
  t.type("RECTANG", "4000,0", "4100,500", "REVOLVE", "L", "", "3900,0", "3900,1", "90");
  const rid = t.all("solid")[1].id;
  t.select([rid]); t.type("MIRROR", "0,0", "0,1000", "Y");
  const r = t.drawing.get(rid);
  assert.equal(r.ang, -Math.PI / 2);
  assert.deepEqual(zs(r), [-200, 0]);
  box3(solids3d(t).get(rid), [-4100, 0, -200], [-3900, 500, 0], 1e-6);
});

test("picking and windows: a click inside a box picks it; a window round it selects it; crossing its edge too", () => {
  const t = setup();
  t.type("BOX", "0,0", "1000,600", "750");
  const s = t.all("solid")[0];
  assert.ok(E.hitDistance(s, { x: 500, y: 300 }, 10) <= 9);
  assert.equal(E.hitDistance(s, { x: 1500, y: 300 }, 10), 500);
  assert.ok(E.insideRect(s, { minX: -1, minY: -1, maxX: 1001, maxY: 601 }));
  assert.ok(!E.insideRect(s, { minX: -1, minY: -1, maxX: 900, maxY: 601 }));
  assert.ok(E.touchesRect(s, { minX: 900, minY: 100, maxX: 1100, maxY: 200 }));
  assert.deepEqual(E.bbox(s), { minX: 0, minY: 0, maxX: 1000, maxY: 600 });
});

test("Properties-style edits: height, elevation, material (its colour and name in 3D and glTF); invalid values refused; levels lift a solid", () => {
  const t = setup();
  t.type("BOX", "0,0", "1000,600", "750");
  const s = t.all("solid")[0];
  t.drawing.transact("Properties", (tx) => tx.update({ ...s, h: 900, z0: 450, mat: "Cement plaster" }));
  const p = solids3d(t).get(s.id);
  box3(p, [0, 0, 450], [1000, 600, 1350]);
  assert.equal(p.mat, "Cement plaster");
  assert.equal(p.color, 0xcfc8b8);                               // the material's colour (as tests/studio_gltf.test.mjs)
  assert.throws(() => t.drawing.transact("Bad", (tx) => tx.update({ ...t.drawing.get(s.id), h: 0 })));
  assert.throws(() => t.drawing.transact("Bad", (tx) => tx.update({ ...t.drawing.get(s.id), w: -5 })));
  // a solid's own colour shows in 3D; a white layer's does not (the plain solid colour)
  t.drawing.transact("Colour", (tx) => tx.update({ ...t.drawing.get(s.id), mat: undefined, color: "#ff0000" }));
  assert.equal(solids3d(t).get(s.id).color, 0xff0000);
  t.drawing.transact("Colour", (tx) => tx.update({ ...t.drawing.get(s.id), color: null }));
  assert.equal(solids3d(t).get(s.id).color, undefined);
  // on a level 3000 up: z 3000 + 450 … 3000 + 1350
  t.type("LEVEL", "N", "First", "3000", "3000");
  t.type("BOX", "0,0", "500,500", "500");
  const up = t.all("solid")[1];
  box3(solids3d(t).get(up.id), [0, 0, 3000], [500, 500, 3500]);
  // the glTF file: a Solids node holding "Box …", its material named after the drawing's
  t.drawing.transact("Properties", (tx) => tx.update({ ...t.drawing.get(s.id), mat: "Cement plaster" }));
  const { json } = readGlb(modelToGlb(build3d(t.drawing.doc, M).parts, { colours: COLOURS }).bytes);
  const node = json.nodes.find((n) => n.name === "Solids");
  assert.equal(node.children.length, 2);
  assert.ok(node.children.map((k) => json.nodes[k].name).every((n) => /^Box e\d+$/.test(n)));
  assert.ok(json.materials.some((m) => m.name === "Cement plaster"));
});

test("a section through a box cuts it (kind solid); a box in a room does not change the room; EXPLODE gives the profile back; DXF writes the outline", () => {
  const t = setup();
  t.type("WALL", "J", "C", "W", "230", "H", "3000", "0,0", "4000,0", "4000,3000", "0,3000", "C", "ROOM", "HALL", "2000,1500");
  const area = t.all("room")[0].geom.area;
  t.type("BOX", "1000,1000", "2000,1600", "750");
  assert.equal(t.all("room")[0].geom.area, area, "the room is unchanged");
  // the line y = 1300 from x −500 looking north: X = x + 500 → the box cut at X 1500 … 2500, 0 … 750
  const v = S3.sectionView(t.drawing.doc, M, { a: { x: -500, y: 1300 }, b: { x: 4500, y: 1300 }, side: 1 });
  const cut = v.cut.filter((c) => c.kind === "solid").flatMap((c) => c.loops);
  assert.equal(cut.length, 1);
  const xs = cut[0].map((p) => p.x), ys = cut[0].map((p) => p.y);
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map((n) => Math.round(n * 1e6) / 1e6), [1500, 2500, 0, 750]);
  // a section view goes out of date when a solid changes
  const mark = { type: "section", kind: "section", a: { x: -500, y: 1300 }, b: { x: 4500, y: 1300 }, side: 1, name: "A", h: 250 };
  const before = S3.viewSource(t.drawing.doc, mark);
  const b = t.all("solid")[0];
  t.drawing.transact("Properties", (tx) => tx.update({ ...b, h: 800 }));
  assert.notEqual(S3.viewSource(t.drawing.doc, mark), before);
  // EXPLODE of an extrusion: its profile as a region again
  t.type("CIRCLE", "6000,0", "100", "EXTRUDE", "L", "", "300");
  const ex = t.all("solid")[1];
  const parts = MO.explode(ex);
  assert.equal(parts.length, 1); assert.equal(parts[0].type, "region");
  assert.deepEqual(parts[0].loops, ex.loops);
  // DXF: the outline in plan, reported as approximated
  const dxf = documentToDxf(t.drawing.doc);
  assert.ok(Object.entries(dxf.report.approximated).some(([k, n]) => /^3D solids/.test(k) && n === 2), JSON.stringify(dxf.report.approximated));
});

test("a drawing read back keeps its solids; damaged solids are refused", () => {
  const t = setup();
  t.type("BOX", "0,0", "1000,600", "750", "RECTANG", "4000,0", "4100,500", "REVOLVE", "L", "", "3900,0", "3900,1", "U", "270");
  const copy = new Drawing(JSON.parse(JSON.stringify(t.drawing.doc)));
  assert.equal(copy.doc.order.map((id) => copy.get(id)).filter((e) => e.type === "solid").length, 2);
  const [b, r] = t.all("solid");
  assert.ok(E.isValid(b) && E.isValid(r));
  assert.ok(!E.isValid({ ...b, w: 0 }));
  assert.ok(!E.isValid({ ...b, kind: "sphere" }));
  assert.ok(!E.isValid({ ...r, ang: 0 }));
  assert.ok(!E.isValid({ ...r, ang: 7 }));
  assert.ok(!E.isValid({ ...r, a: { x: 4050, y: 0 }, b: { x: 4050, y: 1 } }), "the axis through the profile");
  assert.ok(!E.isValid({ ...r, up: "yes" }));
  assert.ok(G.dist(r.a, { x: 3900, y: 0 }) === 0);
});
