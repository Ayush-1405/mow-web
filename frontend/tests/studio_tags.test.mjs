// Mood Design Studio — door and window marks and tags (core/tags.js; DOORTAG, WINDOWTAG). Places and marks worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as MO from "../src/studio/core/modify.js";
import * as TG from "../src/studio/core/tags.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";

function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 20, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; }, clipboard: { get: () => [], blocks: () => [], set() {} }, host: () => {}, onLog: (l) => log.push(l),
  });
  const type = (...a) => { a.forEach((t) => eng.submitText(t)); assert.equal(eng.active, false, `still waiting: ${eng.prompt}`); };
  const all = (t) => drawing.doc.order.map((id) => drawing.get(id)).filter((e) => !t || e.type === t);
  return { drawing, log, type, all, select: (ids) => { selection = ids; } };
}
// a 6000 × 4000 room of 230 walls (centre lines), drawn counter-clockwise: the inside is on each wall's left
const HOUSE = ["WALL", "J", "C", "W", "230", "H", "3000", "0,0", "6000,0", "6000,4000", "0,4000", "C"];
const DOOR = (w, at, ...more) => ["DOOR", "W", String(w), "H", "2100", "S", "SI", ...more, at, "", ""];
const WIN = (w, h, sill, at, style = "CA") => ["WINDOW", "W", String(w), "H", String(h), "SI", String(sill), "S", style, at, ""];
const tagOf = (t, o) => t.all("tag").find((x) => x.of === o.id);
const doorAt = (t, x, y) => t.all("opening").find((o) => Math.abs(o.geom.o.x - x) < 1e-6 && Math.abs(o.geom.o.y - y) < 1e-6);

test("marks: one for each type and size, widest first (D1, D2 …; W1 …); plain openings none; a mark given by hand, the others skip it", () => {
  const t = setup();
  t.type(...HOUSE);
  t.type(...DOOR(900, "1500,0"), ...DOOR(750, "4500,0"), ...DOOR(900, "1500,4000"), ...DOOR(900, "4500,4000", "S", "DO"));   // the last double
  t.type(...WIN(1200, 1200, 900, "0,2000"), ...WIN(600, 600, 1500, "6000,1000", "FI"), ...WIN(1200, 1200, 900, "6000,3000"));
  t.type("OPENING", "W", "800", "3000,0", "");
  const m = TG.openingMarks(t.drawing.doc);
  // doors by width, then height, then single before double: 900 single D1 (two), 900 double D2, 750 single D3
  assert.deepEqual([doorAt(t, 1500, 0), doorAt(t, 1500, 4000), doorAt(t, 4500, 4000), doorAt(t, 4500, 0)].map((o) => m.get(o.id)), ["D1", "D1", "D2", "D3"]);
  assert.deepEqual([doorAt(t, 0, 2000), doorAt(t, 6000, 3000), doorAt(t, 6000, 1000)].map((o) => m.get(o.id)), ["W1", "W1", "W2"]);
  assert.equal(TG.markOf(t.drawing.doc, t.all("opening").find((o) => o.kind === "opening")), "");
  // the 750 door given "D1" by hand: the automatic marks skip D1, so the 900 singles become D2 and the double D3
  const d750 = doorAt(t, 4500, 0);
  t.drawing.transact("Mark", (tx) => tx.update({ ...d750, mark: "D1" }));
  const m2 = TG.openingMarks(t.drawing.doc);
  assert.deepEqual([doorAt(t, 4500, 0), doorAt(t, 1500, 0), doorAt(t, 4500, 4000)].map((o) => m2.get(o.id)), ["D1", "D2", "D3"]);
  // a mark is at most 16 characters and not blank
  assert.ok(!E.isValid({ ...doorAt(t, 4500, 0), mark: "  " }));
  assert.ok(!E.isValid({ ...doorAt(t, 4500, 0), mark: "X".repeat(17) }));
  assert.equal(TG.cleanMark("  D-12A  "), "D-12A");
});

test("DOORTAG All and WINDOWTAG: each tag where worked out by hand, its mark; picked places; a door already tagged is refused", () => {
  const t = setup();
  t.type(...HOUSE, "ROOM", "HALL", "3000,2000");
  t.type(...DOOR(900, "1500,0"), ...DOOR(750, "4500,0", "S", "SL"), ...DOOR(900, "1500,4000"));
  t.type(...WIN(1200, 1200, 900, "0,2000"));
  t.type("DOORTAG", "A", "");
  // the south door opens to its wall's left face (inside, +y): 115 + 0.45 × 900 = 520 in; the sliding 750: 115 + 2 × 150 =
  // 415; the north door (its wall runs west, its left face is −y): 520 down from 4000
  assert.deepEqual(t.all("tag").map((g) => [g.kind, g.value, g.p.x, g.p.y]), [["door", "D1", 1500, 520], ["door", "D2", 4500, 415], ["door", "D1", 1500, 3480]]);
  assert.ok(t.log.some((l) => /3 doors tagged/.test(l)));
  // a window: on the room's side, 115 + 2 × 150 = 415 in from the west wall; then a second time: refused
  t.type("WINDOWTAG", "0,2000", "", "0,2000", "");
  const w = t.all("tag").find((g) => g.kind === "window");
  assert.deepEqual([w.value, w.p, w.d], ["W1", { x: 415, y: 2000 }, { x: 415, y: 0 }]);
  assert.ok(t.log.some((l) => /already tagged \(W1\)/.test(l)));
  // a tag placed where picked; All then finds nothing left
  t.type("DOORTAG", "A", "");
  assert.ok(t.log.some((l) => /Every door already has a tag/.test(l)));
  t.type("ERASE", "L", "");                                       // the window tag goes
  t.type("WINDOWTAG", "0,2000", "1000,2500", "");
  assert.deepEqual(t.all("tag").find((g) => g.kind === "window").p, { x: 1000, y: 2500 });
  // tags never bound the room; they are drawn in a circle (doors) or a hexagon (windows) sized to the mark:
  // "D1" is 2 × 0.36 × 150 = 108 half wide → circle r max(142.5, 108 + 67.5) = 175.5; hexagon half-width max(172.5, 108 + 105) = 213
  assert.equal(t.all("room")[0].geom.area, 5770 * 3770);
  const [circle] = E.archParts(t.all("tag")[0]);
  assert.deepEqual([circle.type, circle.r], ["circle", 175.5]);
  const hex = E.archParts(t.all("tag").find((g) => g.kind === "window"))[0];
  assert.equal(hex.pts.length, 6);
  assert.equal(Math.max(...hex.pts.map((p) => p.x)) - 1000, 213);
});

test("tags follow: the door slides along its wall, its wall moves, it changes size (marks renumbered), it is deleted (one undo brings both back)", () => {
  const t = setup();
  t.type(...HOUSE, ...DOOR(900, "1500,0"), ...DOOR(750, "4500,0"), "DOORTAG", "A", "");
  const d9 = doorAt(t, 1500, 0), d7 = doorAt(t, 4500, 0);
  assert.deepEqual([tagOf(t, d9).value, tagOf(t, d7).value], ["D1", "D2"]);
  // slid 500 along the wall (Properties' Position along wall): the tag moves with it, its offset kept
  t.drawing.transact("Properties", (tx) => tx.update({ ...d9, at: d9.at + 500 }));
  assert.deepEqual(tagOf(t, d9).p, { x: 2000, y: 520 });
  // the whole south wall moved 300 down (MOVE): the doors stay where they were on it, the tags follow
  const south = t.all("wall").find((w) => w.a.y === 0 && w.b.y === 0);
  t.select([south.id]); t.type("MOVE", "0,0", "0,-300");
  assert.deepEqual(tagOf(t, d9).p, { x: 2000, y: 220 });
  t.drawing.undo();
  // the 750 door made 1000 wide: it is now the widest, D1; the 900 becomes D2
  t.drawing.transact("Properties", (tx) => tx.update({ ...t.drawing.get(d7.id), w: 1000 }));
  assert.deepEqual([tagOf(t, d9).value, tagOf(t, d7).value], ["D2", "D1"]);
  // the tag moved by hand: its new offset is kept when the door slides again
  const g = tagOf(t, d9);
  t.select([g.id]); t.type("MOVE", "0,0", "200,300");
  assert.deepEqual(tagOf(t, d9).p, { x: 2200, y: 820 });
  t.drawing.transact("Properties", (tx) => tx.update({ ...t.drawing.get(d9.id), at: t.drawing.get(d9.id).at - 500 }));
  assert.deepEqual(tagOf(t, d9).p, { x: 1700, y: 820 });
  // deleted: its tag goes in the same step; undo brings both
  t.drawing.transact("Erase", (tx) => tx.remove(d9.id));
  assert.equal(t.all("tag").length, 1);
  assert.equal(tagOf(t, t.drawing.get(d7.id)).value, "D1");
  t.drawing.undo();
  assert.equal(t.all("tag").length, 2);
  assert.deepEqual(tagOf(t, t.drawing.get(d9.id)).p, { x: 1700, y: 820 });
});

test("a mark given by hand shows on the tag and in the schedule; cleared, the automatic mark comes back", () => {
  const t = setup();
  t.type(...HOUSE, ...DOOR(900, "1500,0"), ...DOOR(900, "4500,0"), "DOORTAG", "A", "", "SCHEDULE", "D", "8000,4000");
  const [a, b] = t.all("opening");
  t.drawing.transact("Mark", (tx) => tx.update({ ...a, mark: "MD" }));
  assert.deepEqual([tagOf(t, a).value, tagOf(t, b).value], ["MD", "D1"]);
  const rows = (tb) => tb.cells.slice(2).map((r) => r.join(" | "));
  assert.deepEqual(rows(t.all("table")[0]), ["D1 | Single door | 900 | 2100 | 1", "MD | Single door | 900 | 2100 | 1", " | Total |  |  | 2"]);
  const { mark: _m, ...plain } = t.drawing.get(a.id);
  t.drawing.transact("Mark", (tx) => tx.update(plain));
  assert.equal(tagOf(t, a).value, "D1");
  assert.deepEqual(rows(t.all("table")[0]), ["D1 | Single door | 900 | 2100 | 2", " | Total |  |  | 2"]);
});

test("tags on levels, picked by a click, in DXF, exploded; damaged tags refused", () => {
  const t = setup();
  t.type("LEVEL", "N", "First", "3000", "3000");
  t.type(...HOUSE, ...DOOR(900, "1500,0"), "DOORTAG", "A", "");
  const g = t.all("tag")[0], o = t.all("opening")[0];
  assert.ok(g.level && g.level === o.level, "on its door's level");
  assert.ok(E.hitDistance(g, { x: 1500, y: 520 + 175.5 }, 5) < 1e-6);
  const dxf = documentToDxf(t.drawing.doc);
  assert.ok(Object.entries(dxf.report.approximated).some(([k, n]) => /^door and window tags/.test(k) && n === 1), JSON.stringify(dxf.report.approximated));
  assert.deepEqual(MO.explode(g).map((k) => k.type), ["circle", "text"]);
  assert.ok(E.isValid(g));
  assert.ok(!E.isValid({ ...g, kind: "room" }));
  assert.ok(!E.isValid({ ...g, h: 0 }));
  assert.ok(!E.isValid({ ...g, d: null }));
});
