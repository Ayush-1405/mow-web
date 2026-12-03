// Mood Design Studio — Phase 8b: sections and elevations worked out from the 3D model (core/section3d.js). What the plane cuts
// is the solids' cross-section; what is seen beyond it has its hidden lines removed exactly. Expected values worked out by hand
// from the plan: a house of 230 walls 3000 high on centre lines 6000 × 4000, a partition at x = 3000.
import test from "node:test";
import assert from "node:assert/strict";
import Module from "manifold-3d";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as AR from "../src/studio/core/arch.js";
import * as S3 from "../src/studio/core/section3d.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";

const M = await Module();
M.setup();
function setup({ kernel = true } = {}) {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; }, clipboard: { get: () => [], blocks: () => [], set() {} }, host: () => {}, onLog: (l) => log.push(l),
    kernel: () => (kernel ? M : null), loadKernel: () => (kernel ? Promise.resolve(M) : null),
  });
  return { drawing, eng, log, type: (...a) => a.forEach((t) => eng.submitText(t)), select: (ids) => { selection = ids; } };
}
const all = (d, t) => d.doc.order.map((id) => d.get(id)).filter((e) => e.type === t);
const HOUSE = ["WALL", "J", "C", "W", "230", "H", "3000", "0,0", "6000,0", "6000,4000", "0,4000", "C", "WALL", "3000,0", "3000,4000", ""];
const r1 = (v) => Math.round(v * 10) / 10;
/** A view's lines as sorted strings "x1,y1-x2,y2" (each from its lower-left end), for comparing with the hand-worked set. */
const lineSet = (v, kind) => v.lines.filter((l) => !kind || l.kind === kind).map((l) => {
  const [p, q] = [l.a, l.b].sort((u, w) => u.x - w.x || u.y - w.y);
  return `${r1(p.x)},${r1(p.y)}-${r1(q.x)},${r1(q.y)}`;
}).sort();
/** A view's cut outlines as their boxes "minX..maxX × minY..maxY" (each a rectangle here). */
const cutBoxes = (v, kind) => v.cut.filter((c) => !kind || c.kind === kind).flatMap((c) => c.loops).map((L) => {
  const xs = L.map((p) => p.x), ys = L.map((p) => p.y);
  return `${r1(Math.min(...xs))}..${r1(Math.max(...xs))}x${r1(Math.min(...ys))}..${r1(Math.max(...ys))}`;
}).sort();

test("a section looking north: the three walls it crosses are cut, the far wall and its window seen beyond", () => {
  const t = setup();
  t.type(...HOUSE, "WINDOW", "W", "1200", "H", "1200", "SI", "900", "S", "CA", "4500,4000", "");
  // the line from x = −500 to 6500 at y = 2000, looking to its left (north): X = x + 500, Y = height
  const v = S3.sectionView(t.drawing.doc, M, { a: { x: -500, y: 2000 }, b: { x: 6500, y: 2000 }, side: 1 });
  // cut: the walls at x −115 … 115, 2885 … 3115, 5885 … 6115, each 0 … 3000 high
  assert.deepEqual(cutBoxes(v), ["3385..3615x0..3000", "385..615x0..3000", "6385..6615x0..3000"]);
  // beyond: the far wall's foot and top between the cut walls, and the window 1200 × 1200 (x 3900 … 5100, sill 900 … 2100)
  assert.deepEqual(lineSet(v), ["3615,0-6385,0", "3615,3000-6385,3000", "4400,2100-5600,2100", "4400,900-4400,2100", "4400,900-5600,900",
    "5600,900-5600,2100", "615,0-3385,0", "615,3000-3385,3000"].sort());
  assert.deepEqual(v.box, { minX: 385, maxX: 6615, minY: 0, maxY: 3000 });
});

test("looking the other way (south) the view is turned round: X = 6500 − x; the door in the near wall is seen, the floor line broken by it", () => {
  const t = setup();
  t.type(...HOUSE, "DOOR", "W", "900", "H", "2100", "S", "SI", "1500,0", "", "");
  const v = S3.sectionView(t.drawing.doc, M, { a: { x: -500, y: 2000 }, b: { x: 6500, y: 2000 }, side: -1 });
  assert.deepEqual(cutBoxes(v), ["3385..3615x0..3000", "385..615x0..3000", "6385..6615x0..3000"]);
  // the door x 1050 … 1950 → X 4550 … 5450, 0 … 2100: its sides and head; the far wall's foot stops at it
  assert.deepEqual(lineSet(v), ["3615,0-4550,0", "3615,3000-6385,3000", "4550,0-4550,2100", "4550,2100-5450,2100", "5450,0-5450,2100", "5450,0-6385,0",
    "615,0-3385,0", "615,3000-3385,3000"].sort());
});

test("hidden lines: a column in front of the window hides the window's lines behind it, and only those", () => {
  const t = setup();
  t.type(...HOUSE, "WINDOW", "W", "1200", "H", "1200", "SI", "900", "S", "CA", "4500,4000", "");
  // a column 230 wide × 450 deep at x = 4500, y = 3000 (x 4385 … 4615 → X 4885 … 5115), 3000 high
  t.type("COLUMN", "W", "230", "D", "450", "RO", "0", "4500,3000", "");
  const v = S3.sectionView(t.drawing.doc, M, { a: { x: -500, y: 2000 }, b: { x: 6500, y: 2000 }, side: 1 });
  const L = lineSet(v);
  // the window's sill and head are broken where the column stands in front of them
  for (const s of ["4400,900-4885,900", "5115,900-5600,900", "4400,2100-4885,2100", "5115,2100-5600,2100"]) assert.ok(L.includes(s), `${s} in ${L.join(" ")}`);
  assert.ok(!L.some((s) => /^4885,(900|2100)-5600/.test(s)), "nothing of the window is drawn across the column");
  // the column's two sides, full height, in front of everything
  assert.ok(L.includes("4885,0-4885,3000") && L.includes("5115,0-5115,3000"), L.join(" "));
  // a wardrobe 600 × 600 behind the far wall (outside the house: x 4200 … 4800 → X 4700 … 5300, y 4300 … 4900, 2100 high):
  // the wall hides it except through the window, where its two sides show from the sill (900) to the head (2100); its top at
  // 2100 is behind the wall above the window
  t.type("SYMBOL", "Wardrobe", "W", "600", "4500,4300", "");
  const w = all(t.drawing, "insert").at(-1);
  assert.ok(w && t.drawing.doc.blocks[w.block]?.sym, "the wardrobe is placed");
  const v2 = S3.sectionView(t.drawing.doc, M, { a: { x: -500, y: 2000 }, b: { x: 6500, y: 2000 }, side: 1 });
  assert.deepEqual(lineSet(v2, "furniture"), ["4700,900-4700,2100", "5300,900-5300,2100"]);
  assert.deepEqual(lineSet(v2, "structure"), lineSet(v, "structure"));
});

test("interior elevations of a room: four marks along its sides from the clicked point; the plane cuts the side walls, the floor, the ceiling and the wall over the door", () => {
  const t = setup();
  t.type(...HOUSE, "DOOR", "W", "900", "H", "2100", "S", "SI", "1500,0", "", "");
  t.type("ROOM", "LIVING", "1500,2000", "FLOOR", "F", "Vitrified tile 600 × 600", "O", "0", "1500,2000", "", "CEILING", "1500,2000", "");
  const room = all(t.drawing, "room")[0];
  const marks = S3.interiorMarks(room, { x: 1500, y: 2000 }, { names: ["1", "2", "3", "4"], h: 250, margin: 230 });
  assert.equal(marks.length, 4);
  // the room is 115 … 2885 × 115 … 3885: looking north the line runs x −115 … 3115 at y = 2000, 1885 + 230 deep
  const [n, e] = marks;
  assert.deepEqual([n.a, n.b, n.side, n.depth], [{ x: -115, y: 2000 }, { x: 3115, y: 2000 }, 1, 2115]);
  assert.equal(S3.viewTitle(n), "ELEVATION 1 — LIVING");
  const vn = S3.viewOf(t.drawing.doc, M, n);
  // cut: the left wall (X 0 … 230) and the partition (X 3000 … 3230); the floor (−50 … 0) and the gypsum ceiling (2700 … 2712.5)
  assert.deepEqual(cutBoxes(vn, "structure"), ["0..230x0..3000", "3000..3230x0..3000"]);
  assert.deepEqual(cutBoxes(vn, "floor"), ["230..3000x-50..0"]);
  assert.deepEqual(cutBoxes(vn, "ceiling"), ["230..3000x2700..2712.5"]);
  // looking east: the line runs y 4115 … −115 at x = 1500; X = 4115 − y. It crosses the bottom wall at the door's middle, so
  // that wall is cut only above the door (2100 … 3000)
  assert.deepEqual([e.a, e.b, e.depth].map((v) => (typeof v === "number" ? r1(v) : { x: r1(v.x), y: r1(v.y) })), [{ x: 1500, y: 4115 }, { x: 1500, y: -115 }, 1615]);
  const ve = S3.viewOf(t.drawing.doc, M, e);
  assert.deepEqual(cutBoxes(ve, "structure"), ["0..230x0..3000", "4000..4230x2100..3000"]);
});

test("SECTION: the mark, its drawing's block and the drawing in one undo step; SECTIONUPDATE after the plan changes; out of date shown", () => {
  const t = setup();
  t.type(...HOUSE, "WINDOW", "W", "1200", "H", "1200", "SI", "900", "S", "CA", "4500,4000", "");
  // line, side (a point north of it), name (Enter: A), depth (Enter: all), the drawing's place
  t.type("SECTION", "-500,2000", "6500,2000", "3000,3000", "", "", "0,-10000");
  const mark = all(t.drawing, "section")[0];
  assert.ok(mark, t.log.slice(-4).join(" | "));
  assert.deepEqual([mark.kind, mark.name, mark.side, mark.depth], ["section", "A", 1, undefined]);
  const def = t.drawing.doc.blocks[mark.blk];
  assert.ok(def?.secview && def.name === "SECTION A-A");
  const ins = all(t.drawing, "insert").find((i) => i.block === mark.blk);
  // the line's left end (X = 0) at the clicked point
  assert.deepEqual(ins.p, { x: 0, y: -10000 });
  const kids = E.insertChildren(ins);
  assert.equal(kids.filter((k) => k.type === "hatch").length, 1);
  assert.equal(kids.filter((k) => k.type === "polyline").length, 3);
  assert.equal(kids.filter((k) => k.type === "line").length, 8);
  const title = kids.find((k) => k.type === "text");
  assert.equal(title.value, "SECTION A–A");
  // a cut wall's outline in the drawing: X 385 … 615, −10000 + 0 … 3000
  assert.ok(kids.some((k) => k.type === "polyline" && k.pts.some((p) => Math.abs(p.x - 385) < 1e-6 && Math.abs(p.y + 10000) < 1e-6)));
  assert.equal(S3.viewStale(t.drawing.doc, mark), false);
  // one undo takes all of it away
  t.drawing.undo();
  assert.equal(all(t.drawing, "section").length, 0);
  assert.equal(all(t.drawing, "insert").length, 0);
  assert.equal(t.drawing.doc.blocks[mark.blk], undefined);
  t.drawing.redo();
  // the window moves 500 along its wall (drawn from x = 6000 to 0, so 500 east): the drawing is out of date until SECTIONUPDATE
  const win = all(t.drawing, "opening")[0];
  t.drawing.transact("Move window", (tx) => tx.update({ ...win, at: win.at - 500 }));
  const m2 = all(t.drawing, "section")[0];
  assert.equal(S3.viewStale(t.drawing.doc, m2), true);
  t.select([]);
  t.type("SECTIONUPDATE", "");
  assert.equal(S3.viewStale(t.drawing.doc, all(t.drawing, "section")[0]), false, t.log.slice(-2).join(" | "));
  const ins2 = all(t.drawing, "insert")[0];
  const sill = E.insertChildren(ins2).filter((k) => k.type === "line" && Math.abs(k.a.y - k.b.y) < 1e-6 && Math.abs(k.a.y + 10000 - 900) < 1e-6);
  // the sill now runs x 4400 … 5600 → X 4900 … 6100
  assert.deepEqual(sill.map((k) => [r1(Math.min(k.a.x, k.b.x)), r1(Math.max(k.a.x, k.b.x))]), [[4900, 6100]]);
  assert.equal(t.drawing.doc.blocks[ins2.block].rev, 2);
  // renamed in Properties: the mark, the block's name and the title change at once, and the drawing stays up to date
  const m3 = all(t.drawing, "section")[0];
  assert.equal(S3.markNameError(t.drawing.doc, m3, "B"), null);
  const rn = S3.renameMark(t.drawing.doc, m3, "B");
  t.drawing.transact("Rename section", (tx) => { tx.update(rn.mark); tx.set(`blocks.${rn.def.id}`, rn.def); });
  assert.equal(t.drawing.doc.blocks[ins2.block].name, "SECTION B-B");
  assert.equal(E.insertChildren(all(t.drawing, "insert")[0]).find((k) => k.type === "text").value, "SECTION B–B");
  assert.equal(S3.viewStale(t.drawing.doc, all(t.drawing, "section")[0]), false);
  // DXF: the mark as what it draws, the drawing as a block named after it
  const { text, report } = documentToDxf(JSON.parse(JSON.stringify(t.drawing.toJSON())), { unit: "mm" });
  assert.ok(text.includes("SECTION B-B"), "the block goes out");
  assert.ok(JSON.stringify(report).includes("section and elevation marks"), JSON.stringify(report).slice(0, 300));
});

test("ELEVATION in a room: four marks and four drawings in a row; names 1 … 4; with levels, only the room's level is shown", () => {
  const t = setup();
  t.type(...HOUSE, "ROOM", "LIVING", "1500,2000");
  t.type("ELEVATION", "1500,2000", "0,-10000");
  const marks = all(t.drawing, "section");
  assert.deepEqual(marks.map((m) => [m.kind, m.name]), [["elevation", "1"], ["elevation", "2"], ["elevation", "3"], ["elevation", "4"]], t.log.slice(-3).join(" | "));
  const ins = all(t.drawing, "insert");
  assert.equal(ins.length, 4);
  // in a row, left to right, at least 1000 apart
  for (let i = 1; i < 4; i++) {
    const p = E.bbox(ins[i - 1]), q = E.bbox(ins[i]);
    assert.ok(q.minX - p.maxX >= 1000 - 1e-6, `gap ${q.minX - p.maxX}`);
  }
  // a second level with a wall over the living room: the living room's elevations do not show it
  t.type("LEVEL", "N", "First", "3000", "3000", "WALL", "0,2000", "3000,2000", "");
  const first = t.drawing.doc.currentLevel;
  t.type("LEVEL", "Ground");                                        // back to the ground level (a level's name makes it current)
  const ground = t.drawing.doc.currentLevel;
  assert.ok(ground && ground !== first, "the ground level is current again");
  t.select([]);
  t.type("ELEVATION", "1500,2000", "0,-20000");
  const m5 = all(t.drawing, "section").find((m) => m.name === "5");
  assert.equal(m5?.lvl, ground, "the new marks keep the room's level (Ground)");
  const v = S3.viewOf(t.drawing.doc, M, m5);
  assert.ok(v.box.maxY <= 3000 + 1e-6, `nothing above 3000: ${JSON.stringify(v.box)}`);
  // the control: the same view without the level filter sees the first floor's wall (3000 … 6000) across the room
  const { lvl: _l, ...unfiltered } = m5;
  assert.ok(S3.sectionView(t.drawing.doc, M, unfiltered).box.maxY >= 6000 - 1e-6, "without the filter the upper wall shows");
});

test("the plan mark: arrows on the side it looks to, a mirror turns it round; it never bounds a room; DXF and validity", () => {
  const e = { id: "s1", type: "section", kind: "section", a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, side: 1, name: "A", h: 200, layer: "L0" };
  assert.ok(E.isValid(e));
  const parts = AR.sectionParts(e);
  const arrows = parts.filter((k) => k.type === "hatch");
  assert.equal(arrows.length, 2);
  // looking north (+y): each arrow's tip 1.2 × 200 = 240 above the line
  assert.deepEqual(arrows.map((k) => Math.max(...k.loops[0].map((p) => p.y))), [240, 240]);
  assert.deepEqual(parts.filter((k) => k.type === "text").map((k) => [k.value, k.p.x]), [["A", -180], ["A", 4180]]);
  const m = E.transform(e, [1, 0, 0, -1, 0, 0]);          // mirror about the x axis
  assert.equal(m.side, -1);
  const look = AR.sectionLook(m);
  assert.ok(Math.abs(look.x) < 1e-12 && look.y === -1);
  assert.ok(!E.isValid({ ...e, side: 0 }) && !E.isValid({ ...e, name: "" }) && !E.isValid({ ...e, depth: -1 }) && !E.isValid({ ...e, kind: "plan" }));
  // a section line drawn across a room's walls does not split the room
  const t = setup();
  t.type(...HOUSE, "SECTION", "1500,-1000", "1500,5000", "", "", "", "-5000,-10000", "ROOM", "LIVING", "1500,2000");
  const room = all(t.drawing, "room")[0];
  assert.ok(Math.abs(room.geom.area - 2770 * 3770) < 1, `area ${room.geom.area}`);
});

test("without the 3D kernel the command says so and changes nothing", () => {
  const t = setup({ kernel: false });
  t.type(...HOUSE, "SECTION", "-500,2000", "6500,2000", "", "", "", "0,-10000");
  assert.equal(all(t.drawing, "section").length, 0);
  assert.ok(t.log.some((l) => /need the 3D kernel/.test(l)), t.log.slice(-3).join(" | "));
});

test("the drawing's place is asked first; the command then waits for the kernel, goes on when it arrives, and not after Esc", async () => {
  let release;
  const later = new Promise((r) => { release = r; });
  const t = setup();
  t.eng.host.kernel = () => null;
  t.eng.host.loadKernel = () => later;
  t.type(...HOUSE, "SECTION", "-500,2000", "6500,2000", "", "", "", "0,-10000");
  assert.equal(t.eng.request?.want, "wait");
  assert.equal(t.eng.submitText("1,1"), false);                   // typing waits
  assert.equal(all(t.drawing, "section").length, 0);
  release(M);
  await later; await new Promise((r) => setTimeout(r, 0));
  assert.equal(t.eng.request, null);
  assert.equal(all(t.drawing, "section").length, 1);
  assert.deepEqual(all(t.drawing, "insert")[0].p, { x: 0, y: -10000 });
  // Esc while waiting: the answer is dropped
  let rel2;
  const later2 = new Promise((r) => { rel2 = r; });
  t.eng.host.loadKernel = () => later2;
  t.type("SECTION", "-500,1000", "6500,1000", "", "", "", "0,-20000");
  assert.equal(t.eng.request?.want, "wait");
  t.eng.cancel();
  rel2(M);
  await later2; await new Promise((r) => setTimeout(r, 0));
  assert.equal(t.eng.request, null);
  assert.equal(all(t.drawing, "section").length, 1);
});

test("a full house of 40 rooms: a section through it in reasonable time", () => {
  const t = setup();
  // a grid of 8 × 5 rooms 3000 × 3000 (walls on the grid lines), a door in each room's south wall
  for (let i = 0; i <= 8; i++) t.type("WALL", `${i * 3000},0`, `${i * 3000},15000`, "");
  for (let j = 0; j <= 5; j++) t.type("WALL", `0,${j * 3000}`, `24000,${j * 3000}`, "");
  for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) t.type("DOOR", "W", "900", "H", "2100", "S", "SI", `${i * 3000 + 1500},${j * 3000}`, "", "");
  const v = S3.sectionView(t.drawing.doc, M, { a: { x: -500, y: 7500 }, b: { x: 24500, y: 7500 }, side: 1 });
  // the line at y = 7500 crosses the 9 cross walls
  assert.equal(v.cut.flatMap((c) => c.loops).length, 9);
  assert.ok(v.stats.ms < 5000, `${v.stats.ms} ms`);
  console.log(`# 40 rooms, 40 doors: section in ${v.stats.ms} ms, ${v.stats.triangles} triangles, ${v.stats.lines} lines`);
});
