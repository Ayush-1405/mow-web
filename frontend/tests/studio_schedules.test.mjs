// Mood Design Studio — Phase 7e: schedules (AutoCAD Architecture's schedule tables). A table of the rooms (number, name,
// area, perimeter, floor, ceiling, total), the doors and windows (type and size, counted), or the symbols in each room; on
// the table's level or every level; filled in again inside every edit that changes what it lists (the same undo step), or
// kept as it is. Rooms are never bounded by furniture symbols. Expected values worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as LV from "../src/studio/core/levels.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";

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
  return { drawing, eng, type, text, sel: (ids) => { selection = ids; } };
}
const all = (d, t) => d.doc.order.map((id) => d.get(id)).filter((e) => !t || e.type === t);
const room = (d, name) => all(d, "room").find((r) => r.name === name);
const rowsOf = (t) => t.cells.slice(1).map((r) => r.join(" | "));
/** The middle of a table's cell (r, c) as "x,y". */
const cellAt = (t, r, c) => { const L = E.tableLayout(t), p = G.mApply(E.tableMatrix(t), { x: (L.X[c] + L.X[c + 1]) / 2, y: (L.Y[r] + L.Y[r + 1]) / 2 }); return `${p.x},${p.y}`; };
// two rooms side by side: 230 mm walls on centre lines 6000 × 4000 with a partition at x = 3000.
// Each room inside: x 115 … 2885 (or 3115 … 5885) × y 115 … 3885 = 2770 × 3770 = 10,442,900 mm² (10.44 m²), perimeter 13,080 mm.
const HOUSE = ["WALL", "J", "C", "W", "230", "0,0", "6000,0", "6000,4000", "0,4000", "C", "WALL", "3000,0", "3000,4000", "", "ROOM", "LIVING", "1500,2000", "ROOM", "BED", "4500,2000"];
const FLOOR = ["FLOOR", "F", "Vitrified tile 600 × 600", "O", "0"];

test("room schedule: number, name, area, perimeter, floor and ceiling, total; it follows renames, walls and erasing, in the same undo step", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...HOUSE, ...FLOOR, "1500,2000", "", "CEILING", "4500,2000", "");
  t.type("SCHEDULE", "R", "8000,4000");
  const id = all(d, "table")[0].id;
  const sch = () => d.get(id);
  assert.deepEqual(sch().schedule, { kind: "rooms" });
  assert.equal(sch().cells[0][0], "Room schedule");
  assert.deepEqual(rowsOf(sch()), [
    "No. | Room | Area | Perimeter | Floor | Ceiling",
    " | BED | 10.44 m² | 13.08 m | — | Gypsum false ceiling (CH +2.700)",
    " | LIVING | 10.44 m² | 13.08 m | Vitrified tile 600 × 600 (FFL ±0.000) | —",
    " | Total | 20.89 m² |  |  | ",                           // 2 × 10,442,900 = 20,885,800 mm²
  ]);
  assert.match(t.text(), /Room schedule: 3 row\(s\)/);
  // a room numbered and renamed: one undo step, the schedule with it (numbers first, in natural order: 2 before 10)
  const steps = d.undoStack.length;
  d.transact("Rename", (tx) => { tx.update({ ...room(d, "BED"), name: "MASTER BED", num: "10" }); tx.update({ ...room(d, "LIVING"), num: "2" }); });
  assert.equal(d.undoStack.length, steps + 1);
  assert.deepEqual(rowsOf(sch()).slice(1, 3), ["2 | LIVING | 10.44 m² | 13.08 m | Vitrified tile 600 × 600 (FFL ±0.000) | —", "10 | MASTER BED | 10.44 m² | 13.08 m | — | Gypsum false ceiling (CH +2.700)"]);
  d.undo();
  assert.equal(sch().cells[2][1], "BED");
  // the partition moved to x = 3500: LIVING 3270 × 3770 = 12,327,900 (12.33 m², perimeter 14,080), BED 2270 × 3770 = 8,557,900 (8.56 m²)
  const part = all(d, "wall").find((w) => w.a.x === 3000);
  d.transact("Move wall", (tx) => tx.update({ ...part, a: { x: 3500, y: 0 }, b: { x: 3500, y: 4000 } }));
  assert.deepEqual(rowsOf(sch()).slice(1).map((r) => r.split(" | ").slice(1, 4).join(" | ")), ["BED | 8.56 m² | 12.08 m", "LIVING | 12.33 m² | 14.08 m", "Total | 20.89 m² | "]);
  d.undo();
  assert.equal(sch().cells[2][2], "10.44 m²");
  // a room erased: its row goes
  d.transact("Erase", (tx) => tx.remove(room(d, "BED").id));
  assert.deepEqual(rowsOf(sch()).slice(1).map((r) => r.split(" | ")[1]), ["LIVING", "Total"]);
  assert.equal(sch().cells[3][2], "10.44 m²");
});

test("door and window schedules: the same type and size counted together under one mark (D1, W1 …), largest first; they follow", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...HOUSE);
  t.type("DOOR", "W", "900", "H", "2100", "S", "SI", "1500,0", "", "4500,0", "", "");
  t.type("DOOR", "W", "1000", "3000,2000", "", "");
  t.type("WINDOW", "W", "1200", "H", "1200", "SI", "900", "S", "CA", "1500,4000", "4500,4000", "");
  t.type("WINDOW", "W", "600", "H", "600", "SI", "1500", "S", "FI", "6000,2000", "");
  assert.equal(all(d, "opening").length, 6);
  t.type("SCHEDULE", "D", "8000,4000", "SCHEDULE", "W", "8000,0");
  const [doors, wins] = all(d, "table");
  // marks (core/tags.js): one for each type and size, widest first: the 1000 door D1, the 900s D2; windows W1, W2
  assert.deepEqual(rowsOf(doors), ["Mark | Type | Width | Height | Number", "D1 | Single door | 1000 | 2100 | 1", "D2 | Single door | 900 | 2100 | 2", " | Total |  |  | 3"]);
  assert.deepEqual(rowsOf(wins), ["Mark | Type | Width | Height | Sill | Number", "W1 | Casement window | 1200 | 1200 | 900 | 2", "W2 | Fixed window | 600 | 600 | 1500 | 1", " | Total |  |  |  | 3"]);
  // a 900 door made double: its own row and mark (single before double at one size: D3); another erased: the count falls,
  // and the automatic marks close up (the double door becomes D2)
  const nines = all(d, "opening").filter((o) => o.kind === "door" && o.w === 900);
  d.transact("Style", (tx) => tx.update({ ...nines[0], style: "double" }));
  assert.deepEqual(rowsOf(d.get(doors.id)).slice(1), ["D1 | Single door | 1000 | 2100 | 1", "D2 | Single door | 900 | 2100 | 1", "D3 | Double door | 900 | 2100 | 1", " | Total |  |  | 3"]);
  d.transact("Erase", (tx) => tx.remove(nines[1].id));
  assert.deepEqual(rowsOf(d.get(doors.id)).slice(1), ["D1 | Single door | 1000 | 2100 | 1", "D2 | Double door | 900 | 2100 | 1", " | Total |  |  | 2"]);
  // the windows' schedule did not change
  assert.deepEqual(d.get(wins.id), wins);
});

test("symbol schedule: the symbols in each room (by their insertion point), one category; furniture never bounds a room", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...HOUSE);
  t.type("SYMBOL", "Downlight", "S", "250", "1000,1000", "2000,1000", "", "SYMBOL", "Downlight", "4500,3000", "");
  t.type("SYMBOL", "Power socket 16 A", "S", "250", "5000,500", "", "SYMBOL", "Queen bed", "W", "1500", "D", "1950", "R", "0", "4500,115", "");
  t.type("SYMBOL", "Sofa (3 seater)", "9000,9000", "");
  t.type("SCHEDULE", "S", "", "8000,4000", "SCHEDULE", "S", "L", "8000,0");
  const [every, lights] = all(d, "table");
  assert.equal(every.cells[0][0], "Symbol schedule");
  assert.deepEqual(rowsOf(every).slice(1), [
    "BED | Queen bed 1500x1950 | 1", "BED | Downlight 250 | 1", "BED | Power socket 16 A 250 | 1",
    "LIVING | Downlight 250 | 2", "(not in a room) | Sofa (3 seater) 2100x900 | 1", "Total |  | 6",
  ]);
  assert.equal(lights.cells[0][0], "Symbol schedule (Lighting)");
  assert.deepEqual(rowsOf(lights).slice(1), ["BED | Downlight 250 | 1", "LIVING | Downlight 250 | 2", "Total |  | 3"]);
  // the bed stands in BED: renaming the room (which looks for its boundary again) keeps the whole room, not the bed's outline
  d.transact("Rename", (tx) => tx.update({ ...room(d, "BED"), name: "GUEST" }));
  assert.equal(room(d, "GUEST").geom.area, 2770 * 3770);
  assert.equal(d.get(lights.id).cells[2][0], "GUEST");
  // a downlight moved from LIVING into GUEST
  const dl = all(d, "insert").find((e) => e.p.x === 2000);
  d.transact("Move", (tx) => tx.update({ ...dl, p: { x: 5000, y: 2000 } }));
  assert.deepEqual(rowsOf(d.get(lights.id)).slice(1), ["GUEST | Downlight 250 | 2", "LIVING | Downlight 250 | 1", "Total |  | 3"]);
});

test("levels: a schedule lists its own level's objects, or every level with a Level column; a renamed level is followed", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...HOUSE);
  t.type("LEVEL", "N", "First", "3000", "3000");
  t.type("WALL", "0,0", "4000,0", "4000,3000", "0,3000", "C", "ROOM", "STUDY", "2000,1500");
  t.type("SCHEDULE", "R", "C", "8000,4000", "SCHEDULE", "R", "A", "8000,0");
  const [own, every] = all(d, "table");
  assert.equal(own.level, LV.levelByName(d.doc, "First").id);
  assert.equal(own.cells[0][0], "Room schedule — First");
  assert.deepEqual(rowsOf(own).slice(1), [" | STUDY | 10.44 m² | 13.08 m | — | —", " | Total | 10.44 m² |  |  | "]);
  assert.equal(every.cells[0][0], "Room schedule — all levels");
  assert.deepEqual(every.schedule, { kind: "rooms", all: true });
  assert.deepEqual(rowsOf(every).map((r) => r.split(" | ").slice(0, 3).join(" | ")), ["Level | No. | Room", "Ground |  | BED", "Ground |  | LIVING", "First |  | STUDY", " |  | Total"]);
  assert.equal(every.cells[5][3], "31.33 m²");                 // 3 × 10,442,900 = 31,328,700 mm²
  // First renamed Upper (only the levels change): both titles follow
  const err = LV.saveLevels(d, d.doc.levels.map((l) => (l.name === "First" ? { ...l, name: "Upper" } : l)), d.doc.currentLevel, d.doc.levelShow);
  assert.equal(err, null);
  assert.equal(d.get(own.id).cells[0][0], "Room schedule — Upper");
  assert.equal(d.get(every.id).cells[4][0], "Upper");
  d.undo();
  assert.equal(d.get(own.id).cells[0][0], "Room schedule — First");
  // the table moved to Ground (Properties › Level): it lists Ground's rooms
  d.transact("Properties", (tx) => tx.update({ ...d.get(own.id), level: LV.levelByName(d.doc, "Ground").id }));
  assert.equal(d.get(own.id).cells[0][0], "Room schedule — Ground");
  assert.deepEqual(rowsOf(d.get(own.id)).slice(1).map((r) => r.split(" | ")[1]), ["BED", "LIVING", "Total"]);
});

test("kept as it is: a schedule that does not follow is left alone and can be edited; turned on again it is filled in; units; the file", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...HOUSE, "SCHEDULE", "R", "8000,4000");
  const id = all(d, "table")[0].id;
  d.transact("Properties", (tx) => tx.update({ ...d.get(id), schedule: { kind: "rooms", follow: false } }));
  d.transact("Rename", (tx) => tx.update({ ...room(d, "BED"), name: "KIDS" }));
  assert.equal(d.get(id).cells[2][1], "BED", "not followed");
  t.type("TABLEDIT", cellAt(d.get(id), 2, 1));
  assert.doesNotMatch(t.text(), /That table is a schedule/);
  t.type("T", "GUEST", "");
  assert.equal(d.get(id).cells[2][1], "GUEST", "typed into");
  d.transact("Properties", (tx) => tx.update({ ...d.get(id), schedule: { kind: "rooms" } }));
  assert.equal(d.get(id).cells[2][1], "KIDS", "filled in again");
  // a following schedule's cells are not typed into
  t.type("TABLEDIT", cellAt(d.get(id), 2, 1));
  assert.match(t.text(), /That table is a schedule/);
  t.type("");
  // feet and inches: 10,442,900 mm² = 112.4 sq ft; 13,080 mm = 514.96" → 42' 10 15/16"
  d.transact("Units", (tx) => tx.set("settings.units", { format: "ftin", precision: 2, fraction: 16, anglePrecision: 2 }));
  assert.deepEqual(d.get(id).cells[2].slice(2, 4), ["112.4 sq ft", "42' 10 15/16\""]);
  // the file keeps it; a schedule of something unknown is kept aside
  const r = validateDocument(JSON.parse(JSON.stringify(d.doc)));
  assert.ok(r.ok); assert.equal(r.unreadableCount, 0);
  assert.deepEqual(r.doc.entities[id].schedule, { kind: "rooms" });
  const bad = JSON.parse(JSON.stringify(d.doc));
  bad.entities[id].schedule = { kind: "stairs" };
  assert.equal(validateDocument(bad).unreadableCount, 1);
  // DXF: written as what it draws (lines and text)
  const dxf = documentToDxf(d.doc).text;
  assert.match(dxf, /Room schedule/);
  assert.match(dxf, /\n1\r?\nKIDS\r?\n/);
});
