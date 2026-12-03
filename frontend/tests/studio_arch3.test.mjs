// Mood Design Studio — Phase 7c: floors and ceilings (from rooms and following them, finishes and their patterns, finished
// floor levels, ceiling types, heights and grids), the floor plan and the ceiling plan, levels (storeys: the drawing put on
// the first when a second is made, walls joining and rooms bounded only on their own level, other levels hidden or faded,
// elevations shown on floors), the drawing file keeping it all, materials followed by floors and ceilings, transforms and
// grips, DXF and EXPLODE. Expected values worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as A from "../src/studio/core/arch.js";
import * as S from "../src/studio/core/archstyles.js";
import * as LV from "../src/studio/core/levels.js";
import { levelText } from "../src/studio/core/archupdate.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";

const close = (a, b, eps = 1e-6, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);

function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; }, clipboard: { get: () => [], blocks: () => [], set() {} },
    host: () => {}, onLog: (l) => log.push(l),
  });
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const text = () => log.map((l) => (typeof l === "string" ? l : l.text)).join("\n");
  return { drawing, eng, type, log, text, sel: (ids) => { selection = ids; } };
}
const all = (d, t) => d.doc.order.map((id) => d.get(id)).filter((e) => !t || e.type === t);
const shown = (d) => [...d.visible()];
// a 230 mm wall box on centre lines 4000 × 3000: the room inside is 3770 × 2770
const BOX = ["WALL", "0,0", "4000,0", "4000,3000", "0,3000", "C"];
const ROOM_AREA = 3770 * 2770;          // 10,442,900 mm²
// FLOOR keeps its last finish and offset (as WALL its width): set them, so each test stands on its own
const FLOOR = ["FLOOR", "F", "Vitrified tile 600 × 600", "O", "0"];

test("a floor from a room: its finish's pattern, FFL, area; it follows the room in the same undo step; erasing the room lets it go", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...BOX, "ROOM", "LIVING", "2000,1500", ...FLOOR, "2000,1500", "");
  const room = all(d, "room")[0], f = all(d, "floor")[0];
  assert.ok(f, "a floor was made");
  assert.equal(f.room, room.id, "it follows the room");
  assert.equal(f.layer, d.layerByName("FLOORING").id, "on the FLOORING layer");
  assert.equal(f.finish, "Vitrified tile 600 × 600");
  assert.equal(f.ft, 50);
  close(f.geom.area, ROOM_AREA, 1e-3, "3770 × 2770");
  assert.deepEqual(f.geom.text, ["Vitrified tile 600 × 600", "FFL ±0.000"]);
  assert.deepEqual(f.loops, room.geom.loops, "the room's boundary");
  // label under the room's name and area: 3.2 × the room's label height (150) below its point
  close(f.p.x, 2000); close(f.p.y, 1500 - 3.2 * 150);
  // what it draws: the tile pattern from the room's lower left corner (115,115), its outline, its label
  const parts = E.archParts(f);
  const h = parts.find((k) => k.type === "hatch");
  assert.equal(h.pattern, "TILE"); assert.equal(h.scale, 1);
  assert.deepEqual(h.o, { x: 115, y: 115 });
  assert.equal(parts.filter((k) => k.type === "polyline").length, 1);
  assert.equal(parts.find((k) => k.type === "text").value, "Vitrified tile 600 × 600\nFFL ±0.000");
  // a second floor in the same room is refused
  t.type("FLOOR", "2000,1500", "");
  assert.equal(all(d, "floor").length, 1);
  assert.match(t.text(), /LIVING already has a floor/);
  // stretch the box 1000 to the right (the right wall and the ends of the top and bottom walls): one edit
  const [w0, w1, w2] = all(d, "wall");
  d.transact("Stretch", (tx) => {
    tx.update({ ...w0, b: { x: 5000, y: 0 } });
    tx.update({ ...w1, a: { x: 5000, y: 0 }, b: { x: 5000, y: 3000 } });
    tx.update({ ...w2, a: { x: 5000, y: 3000 } });
  });
  close(all(d, "room")[0].geom.area, 4770 * 2770, 1e-3, "the room: 4770 × 2770");
  close(all(d, "floor")[0].geom.area, 4770 * 2770, 1e-3, "the floor follows: 13,212,900");
  d.undo();
  close(all(d, "floor")[0].geom.area, ROOM_AREA, 1e-3, "one undo puts walls, room and floor back");
  // erase the room: the floor keeps its outline and no longer follows
  t.sel([room.id]);
  t.type("ERASE");
  const g = all(d, "floor")[0];
  assert.equal(g.room, undefined);
  close(g.geom.area, ROOM_AREA, 1e-3);
});

test("floor finish, offset (a toilet 20 below), pattern from the centre and at an angle; ceilings: types, heights, a grid", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...BOX, "ROOM", "TOILET", "2000,1500", "FLOOR", "O", "-20", "F", "Wooden flooring", "2000,1500", "");
  let f = all(d, "floor")[0];
  assert.equal(f.off, -20);
  assert.deepEqual(f.geom.text, ["Wooden flooring", "FFL -0.020"]);
  assert.equal(f.geom.pattern, "PLANK");
  // pattern from the centre of the room (2000,1500), turned 45°
  d.transact("Properties", (tx) => tx.update({ ...f, from: "centre", angle: Math.PI / 4 }));
  f = all(d, "floor")[0];
  const h = E.archParts(f).find((k) => k.type === "hatch");
  assert.deepEqual(h.o, { x: 2000, y: 1500 });
  close(h.angle, Math.PI / 4);
  // an unknown finish is refused at the prompt
  t.type("FLOOR", "F", "Granite", "");
  assert.match(t.text(), /There is no material "Granite"/);
  // a gypsum false ceiling (the default): no pattern, labelled with its type and height
  t.type("CEILING", "2000,1500", "");
  let c = all(d, "ceiling")[0];
  assert.equal(c.kind, "gypsum"); assert.equal(c.ch, 2700); assert.equal(c.material, "Gypsum false ceiling");
  assert.equal(c.layer, d.layerByName("CEILING").id);
  assert.deepEqual(c.geom.text, ["Gypsum false ceiling", "CH +2.700"]);
  assert.deepEqual(E.archParts(c).map((k) => k.type), ["polyline", "text"], "no hatch: the material has none");
  // made a grid ceiling of 1200 × 600 at 2600: its own pattern lines, 600 apart along y and 1200 along x
  d.transact("Properties", (tx) => tx.update({ ...c, kind: "grid", gx: 1200, gy: 600, ch: 2600 }));
  c = all(d, "ceiling")[0];
  assert.deepEqual(c.geom.def, [[0, 0, 0, 0, 600], [90, 0, 0, 0, 1200]]);
  assert.deepEqual(c.geom.text, ["Grid ceiling", "CH +2.600"]);
  const gh = E.archParts(c).find((k) => k.type === "hatch");
  assert.equal(gh.pattern, "_USER");
  assert.ok(E.isValid({ ...gh, id: "x" }), "a valid hatch with its own pattern");
  // the level text: metres to three places, with a sign; feet and inches for imperial drawings
  assert.equal(levelText(0), "±0.000"); assert.equal(levelText(3150), "+3.150"); assert.equal(levelText(-450), "-0.450");
  assert.equal(levelText(3048, { format: "ftin", fraction: 16 }), "+10' 0\"");
});

test("the floor plan shows floors and hides ceilings; the ceiling plan (RCP) the other way round; Enter switches", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...BOX, "ROOM", "HALL", "2000,1500", "FLOOR", "2000,1500", "", "CEILING", "2000,1500", "");
  const f = all(d, "floor")[0], c = all(d, "ceiling")[0];
  let s = shown(d).map((e) => e.type);
  assert.ok(s.includes("floor") && !s.includes("ceiling"), "floor plan");
  assert.ok(d.isEditable(f) && !d.isEditable(c));
  t.type("RCP", "C");
  s = shown(d).map((e) => e.type);
  assert.ok(!s.includes("floor") && s.includes("ceiling"), "ceiling plan");
  assert.equal(d.doc.planView, "ceiling");
  assert.ok(!d.isEditable(f) && d.isEditable(c));
  t.type("RCP", "");
  assert.equal(d.doc.planView, "floor", "Enter switches back");
  d.undo();
  assert.equal(d.doc.planView, "ceiling", "a change of plan is an undo step");
});

test("levels: the second level takes what is drawn to the first; walls join and rooms close only on their own level; others hidden or faded", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...BOX, "ROOM", "LIVING", "2000,1500", ...FLOOR, "2000,1500", "");
  const groundWalls = JSON.stringify(all(d, "wall").map((w) => w.geom));
  t.type("LEVEL", "N", "First", "3000", "3000");
  const ground = LV.levelByName(d.doc, "Ground"), first = LV.levelByName(d.doc, "First");
  assert.ok(ground && first, "Ground and First");
  assert.equal(ground.el, 0); assert.equal(first.el, 3000); assert.equal(first.h, 3000);
  assert.equal(d.doc.currentLevel, first.id);
  assert.ok(all(d).every((e) => e.level === ground.id), "everything drawn so far is on Ground");
  assert.equal(shown(d).length, 0, "only the current level is shown: First is empty");
  // a wall on First right across where Ground's walls are: it does not join them, and they do not change
  t.type("WALL", "2000,-1000", "2000,4000", "");
  const x = all(d, "wall").find((w) => w.level === first.id);
  assert.ok(x, "the new wall is on First");
  assert.equal(x.geom.edges.length, 4, "a wall on its own: two faces and two ends");
  assert.equal(JSON.stringify(all(d, "wall").filter((w) => w.level === ground.id).map((w) => w.geom)), groundWalls, "Ground's walls unchanged");
  // the same box on First, with the cross wall dividing it: the room left of it is 1885 - 115 = 1770 wide
  t.type(...BOX, "ROOM", "BED", "1000,1500", ...FLOOR, "1000,1500", "");
  const bed = all(d, "room").find((r) => r.name === "BED"), living = all(d, "room").find((r) => r.name === "LIVING");
  assert.equal(bed.level, first.id);
  close(bed.geom.area, 1770 * 2770, 1e-3, "BED on First: 1770 × 2770");
  close(living.geom.area, ROOM_AREA, 1e-3, "LIVING on Ground unchanged");
  const bedFloor = all(d, "floor").find((f) => f.room === bed.id);
  assert.equal(bedFloor.level, first.id);
  assert.deepEqual(bedFloor.geom.text, ["Vitrified tile 600 × 600", "FFL +3.000"], "First's floor: its level's elevation");
  // a door on First's bottom wall: Ground's wall under it is hidden, so First's is found; the door is on First
  t.type("DOOR", "3000,0", "", "");
  const door = all(d, "opening")[0];
  assert.equal(d.get(door.wall).level, first.id);
  assert.equal(door.level, first.id);
  // First moved up to 3150: its floor shows it
  assert.equal(LV.saveLevels(d, LV.levelsOf(d.doc).map((l) => (l.id === first.id ? { ...l, el: 3150 } : l)), first.id), null);
  assert.equal(all(d, "floor").find((f) => f.room === bed.id).geom.text[1], "FFL +3.150");
  assert.equal(all(d, "floor").find((f) => f.room === living.id).geom.text[1], "FFL ±0.000");
  // other levels shown faded: drawn, not editable
  const gw = all(d, "wall").find((w) => w.level === ground.id);
  assert.ok(!shown(d).includes(gw));
  t.type("LEVEL", "A");
  assert.ok(shown(d).some((e) => e.id === gw.id) && d.isFaded(gw) && !d.isEditable(gw), "Ground faded, not editable");
  t.type("LEVEL", "C");
  assert.ok(!shown(d).some((e) => e.id === gw.id));
  // Ground made current: its 6 objects (4 walls, room, floor)
  t.type("LEVEL", "Ground");
  assert.equal(d.doc.currentLevel, ground.id);
  assert.equal(shown(d).length, 6);
  // a level with objects cannot be deleted
  assert.match(LV.saveLevels(d, [first], first.id), /Ground has 6 objects on it/);
  t.type("LEVEL", "Basement");
  assert.match(t.text(), /There is no level "Basement"/);
});

test("undoing the second level gives the drawing back as it was; deleting down to one level drops objects' levels", () => {
  const t = setup();
  const d = t.drawing;
  t.type("WALL", "0,0", "4000,0", "");
  const before = JSON.stringify(d.doc.entities);
  t.type("LEVEL", "N", "First", "", "");
  assert.equal(LV.levelsOf(d.doc).length, 2);
  close(LV.levelByName(d.doc, "First").el, 3000, 0, "above Ground: 0 + 3000");
  d.undo();
  assert.ok(!LV.levelsOn(d.doc));
  assert.equal(JSON.stringify(d.doc.entities), before, "the wall has no level again");
  d.redo();
  const g = LV.levelByName(d.doc, "Ground");
  // First is empty: removing it leaves one level, and the wall loses its level
  assert.equal(LV.saveLevels(d, [g], g.id), null);
  assert.ok(!LV.levelsOn(d.doc));
  assert.equal(all(d, "wall")[0].level, undefined);
  // names: unique, valid; heights > 0
  assert.match(LV.saveLevels(d, [g, { id: "x", name: "ground", el: 3000, h: 3000 }], g.id), /two levels named/);
  assert.match(LV.saveLevels(d, [g, { id: "x", name: "A:B", el: 3000, h: 3000 }], g.id), /cannot contain/);
  assert.match(LV.saveLevels(d, [g, { id: "x", name: "Roof", el: 3000, h: 0 }], g.id), /height must be greater than 0/);
});

test("the drawing file keeps levels, floors and ceilings; bad entries are repaired", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...BOX, "ROOM", "HALL", "2000,1500", "FLOOR", "2000,1500", "", "CEILING", "T", "R", "2000,1500", "", "LEVEL", "N", "First", "3000", "3000", "LEVEL", "A", "RCP", "C");
  const raw = JSON.parse(JSON.stringify(d.doc));
  const r = validateDocument(raw);
  assert.ok(r.ok); assert.equal(r.unreadableCount, 0);
  assert.equal(r.doc.levels.length, 2); assert.equal(r.doc.levelShow, "all"); assert.equal(r.doc.planView, "ceiling");
  assert.equal(r.doc.currentLevel, LV.levelByName(r.doc, "First").id);
  assert.equal(Object.values(r.doc.entities).filter((e) => e.type === "floor" || e.type === "ceiling").length, 2);
  // damaged: a level twice, an object on a level that is gone, bad display settings, a floor with no outline
  const bad = JSON.parse(JSON.stringify(d.doc));
  bad.levels.push({ ...bad.levels[0], id: "dup" });
  const wid = bad.order.find((id) => bad.entities[id].type === "wall");
  bad.entities[wid].level = "gone";
  bad.levelShow = "everything"; bad.planView = "section";
  const fid = bad.order.find((id) => bad.entities[id].type === "floor");
  bad.entities[fid].loops = [];
  const r2 = validateDocument(bad);
  assert.ok(r2.ok);
  assert.equal(r2.doc.levels.length, 2, "the duplicate name is dropped");
  assert.equal(r2.doc.entities[wid].level, undefined, "on every level again");
  assert.equal(r2.doc.levelShow, "current"); assert.equal(r2.doc.planView, "floor");
  assert.equal(r2.unreadableCount, 1, "the floor without an outline is kept aside");
});

test("materials: a floor's finish renamed with it, redrawn when its pattern changes, and not deleted while in use", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...BOX, "ROOM", "HALL", "2000,1500", ...FLOOR, "2000,1500", "");
  const m = S.materialOf(d.doc, "Vitrified tile 600 × 600");
  assert.match(S.deleteMaterial(d, m.name), /is the finish of 1 floor/);
  assert.deepEqual(S.materialUse(d.doc, m.name).floors, 1);
  assert.equal(S.saveMaterial(d, m.name, { ...m, name: "Vitrified tile 800 × 800", pattern: "NET", scale: 250 }), null);
  const f = all(d, "floor")[0];
  assert.equal(f.finish, "Vitrified tile 800 × 800");
  assert.equal(f.geom.pattern, "NET"); assert.equal(f.geom.scale, 250);
  assert.equal(f.geom.text[0], "Vitrified tile 800 × 800");
  d.undo();
  assert.equal(all(d, "floor")[0].finish, "Vitrified tile 600 × 600", "one undo step");
});

test("a floor from a closed polyline or picked points; rotate, mirror, grips; DXF and EXPLODE", () => {
  const t = setup();
  const d = t.drawing;
  t.type("RECTANG", "0,0", "@3000,2000", "FLOOR", "1500,0", "");
  let f = all(d, "floor")[0];
  assert.ok(f && !f.room, "its own outline");
  close(f.geom.area, 3000 * 2000, 1e-6);
  close(f.p.x, 1500); close(f.p.y, 1000);
  // a vertex grip moves the outline's corner (grip 0 is the label)
  assert.equal(E.grips(f).length, 5);
  const g = E.moveGrip(f, 3, { x: 3000, y: 2500 });
  close(E.entityArea(g), 3000 * 2000 + 3000 * 500 / 2, 1e-6, "a corner raised 500: plus a triangle 3000 × 500 / 2");
  // rotated 90° about 0,0: the pattern turns with it
  t.sel([f.id]);
  t.type("ROTATE", "0,0", "90");
  f = all(d, "floor")[0];
  close(f.angle, Math.PI / 2, 1e-9);
  assert.ok(f.loops[0].some((q) => Math.abs(q.x + 2000) < 1e-6 && Math.abs(q.y - 3000) < 1e-6), "3000,2000 → -2000,3000");
  // mirrored in the x axis: the pattern angle mirrors too (90° → -90° = 270°)
  const mm = E.transform(f, G.mMirror({ x: 0, y: 0 }, { x: 1, y: 0 }));
  close(mm.angle, 3 * Math.PI / 2, 1e-9);
  close(E.entityArea(mm), 3000 * 2000, 1e-6);
  // picked points, clockwise: turned counter-clockwise
  t.type("FLOOR", "P", "5000,0", "5000,1000", "6000,1000", "6000,0", "", "");
  const p = all(d, "floor")[1];
  close(G.signedArea(p.loops[0]), 1e6, 1e-6, "1000 × 1000, counter-clockwise");
  // a floor that follows a room has only its label grip
  t.type(...BOX, "ROOM", "R", "2000,1500", "FLOOR", "2000,1500", "");
  assert.equal(E.grips(all(d, "floor")[2]).length, 1);
  // DXF: hatch, outline, label
  const dxf = documentToDxf(d.doc);
  assert.ok(/\r?\nHATCH\r?\n/.test(dxf.text) && /FFL/.test(dxf.text));
  assert.ok(Object.keys(dxf.report.approximated).some((k) => /floors and ceilings/.test(k)));
  // EXPLODE: the hatch, the polyline and the text
  t.sel([p.id]);
  t.type("EXPLODE");
  assert.ok(!d.get(p.id));
  assert.ok(all(d, "hatch").length >= 1 && all(d, "text").some((x) => /FFL/.test(x.value)));
});

test("DXF holds one level: the current one (and what is on every level); the others are reported", () => {
  const t = setup();
  const d = t.drawing;
  t.type("WALL", "0,0", "4000,0", "", "LEVEL", "N", "First", "3000", "3000", "WALL", "0,5000", "4000,5000", "");
  const r = documentToDxf(d.doc);
  const skipped = Object.entries(r.report.skipped).find(([k]) => /other levels than First/.test(k));
  assert.ok(skipped && skipped[1] === 1, "Ground's wall is left out and reported");
  t.type("LEVEL", "Ground");
  const r2 = documentToDxf(d.doc);
  assert.equal(Object.entries(r2.report.skipped).find(([k]) => /other levels than Ground/.test(k))?.[1], 1);
  assert.equal(A.ARCH_TYPES.includes("floor") && A.ARCH_TYPES.includes("ceiling"), true);
});

test("COPY: a floor copied with its room follows the copy; copied alone it keeps its outline", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...BOX, "ROOM", "HALL", "2000,1500", ...FLOOR, "2000,1500", "");
  t.sel(d.doc.order.slice());
  t.type("COPY", "0,0", "10000,0", "");
  const rooms = all(d, "room"), floors = all(d, "floor");
  assert.equal(rooms.length, 2); assert.equal(floors.length, 2);
  const copyRoom = rooms.find((r) => r.seed.x > 5000), copyFloor = floors.find((f) => f.p.x > 5000);
  assert.equal(copyFloor.room, copyRoom.id, "the copy follows the copied room");
  close(copyFloor.geom.area, ROOM_AREA, 1e-3);
  assert.ok(copyFloor.loops[0].every((q) => q.x > 10000), "on the copied walls");
  // the floor alone, copied up 5000: its own outline, following nothing
  t.sel([floors[0].id]);
  t.type("COPY", "0,0", "0,5000", "");
  const lone = all(d, "floor").find((f) => f.p.y > 4000);
  assert.ok(lone && lone.room === undefined);
  close(lone.geom.area, ROOM_AREA, 1e-3);
});
