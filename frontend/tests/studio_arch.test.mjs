// Mood Design Studio — Phase 7 architecture (core/arch.js, core/archupdate.js): wall joins (L, T, X, any angle, straight on),
// justification, openings cut through walls, doors / windows hosted on walls, rooms with net areas and islands, columns,
// beams; everything kept right inside each edit (one undo). Expected values worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as A from "../src/studio/core/arch.js";
import * as M from "../src/studio/core/modify.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";

const close = (a, b, eps = 1e-6, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const key = (p) => `${Math.round(p.x * 1000) / 1000},${Math.round(p.y * 1000) / 1000}`;
const edgeSet = (edges) => new Set(edges.map(([p, q]) => [key(p), key(q)].sort().join(" ")));
const has = (edges, p, q) => edgeSet(edges).has([key(p), key(q)].sort().join(" "));
const w = (id, a, b, t = 200, just = "center") => ({ id, a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] }, t, just });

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
  return { drawing, eng, type, log, sel: (ids) => { selection = ids; } };
}
const all = (d, t) => d.doc.order.map((id) => d.get(id)).filter((e) => !t || e.type === t);

test("joins: an L is mitred, a T stops at the face, a cross is cut both ways, 60° is mitred at the angle", () => {
  let r = A.computeWalls([w("A", [0, 0], [4000, 0]), w("B", [4000, 0], [4000, 3000])]);
  const a = r.walls.get("A").edges, b = r.walls.get("B").edges;
  assert.ok(has(a, { x: 0, y: -100 }, { x: 4100, y: -100 }), "outer face of A runs to the outer corner 4100,-100");
  assert.ok(has(a, { x: 0, y: 100 }, { x: 3900, y: 100 }), "inner face of A stops at the inner corner 3900,100");
  assert.ok(has(b, { x: 4100, y: -100 }, { x: 4100, y: 3000 }) && has(b, { x: 3900, y: 100 }, { x: 3900, y: 3000 }));
  assert.equal(a.length + b.length, 6, "no line across the corner: 2 faces + 1 free end each");
  // T: the through wall's face is broken where the other one joins; no seam inside
  r = A.computeWalls([w("A", [0, 0], [4000, 0]), w("B", [2000, 0], [2000, 3000])]);
  const ta = r.walls.get("A").edges;
  assert.ok(has(ta, { x: 0, y: 100 }, { x: 1900, y: 100 }) && has(ta, { x: 2100, y: 100 }, { x: 4000, y: 100 }));
  assert.ok(![...edgeSet(ta)].some((s) => s.includes("2000,0")), "nothing drawn through the junction");
  assert.ok(has(r.walls.get("B").edges, { x: 1900, y: 100 }, { x: 1900, y: 3000 }));
  // a T drawn from the other wall's face (2000,100) joins the same way
  const tf = A.computeWalls([w("A", [0, 0], [4000, 0]), w("B", [2000, 100], [2000, 3000])]);
  assert.deepEqual(edgeSet(tf.walls.get("B").edges), edgeSet(r.walls.get("B").edges));
  // cross: four free ends, both walls cut at the faces
  r = A.computeWalls([w("A", [0, 0], [4000, 0]), w("B", [2000, -2000], [2000, 2000])]);
  assert.ok(has(r.walls.get("A").edges, { x: 0, y: -100 }, { x: 1900, y: -100 }) && has(r.walls.get("A").edges, { x: 2100, y: -100 }, { x: 4000, y: -100 }));
  assert.ok(has(r.walls.get("B").edges, { x: 1900, y: -2000 }, { x: 1900, y: -100 }) && has(r.walls.get("B").edges, { x: 1900, y: 100 }, { x: 1900, y: 2000 }));
  // 60° (the second wall turns 60° left): outer mitre at 4000 + 100·tan 30° = 4057.735
  r = A.computeWalls([w("A", [0, 0], [4000, 0]), w("B", [4000, 0], [4000 + 1500, 1500 * Math.sqrt(3)])]);
  const t30 = 100 * Math.tan(Math.PI / 6);
  assert.ok(has(r.walls.get("A").edges, { x: 0, y: -100 }, { x: 4000 + t30, y: -100 }));
  assert.ok(has(r.walls.get("A").edges, { x: 0, y: 100 }, { x: 4000 - t30, y: 100 }));
  // straight on: two walls end to end on one line draw one continuous face, no line between them
  r = A.computeWalls([w("A", [0, 0], [2000, 0]), w("B", [2000, 0], [4000, 0])]);
  assert.equal(r.walls.get("A").edges.length + r.walls.get("B").edges.length, 6, "2 faces + 1 end each");
});

test("justification: Left / Right put the wall on one side of the line; a closed box drawn on its outer faces", () => {
  // drawn counter-clockwise on the outside, Right: the line is the right face, the wall goes inside
  const r = A.computeWalls([w("A", [0, 0], [4000, 0], 230, "right"), w("B", [4000, 0], [4000, 3000], 230, "right"),
    w("C", [4000, 3000], [0, 3000], 230, "right"), w("D", [0, 3000], [0, 0], 230, "right")]);
  assert.ok(has(r.walls.get("A").edges, { x: 0, y: 0 }, { x: 4000, y: 0 }), "outer face on the drawn line");
  assert.ok(has(r.walls.get("A").edges, { x: 230, y: 230 }, { x: 3770, y: 230 }), "inner face 230 inside");
  const L = A.wallLine(w("X", [0, 0], [1000, 0], 230, "left"));
  close(L.a.y, -115, 1e-9, "Left: the centre line is 115 to the right of the drawn line");
});

test("walls drawn with WALL: areas by hand; the room inside: 3770 × 2770; a column is an island; the room follows its walls", () => {
  const t = setup();
  t.type("WALL", "J", "C", "0,0", "4000,0", "4000,3000", "0,3000", "C");
  const walls = all(t.drawing, "wall");
  assert.equal(walls.length, 4);
  // centre lines 14000 long × 230 = outer 4230 × 3230 − inner 3770 × 2770
  const plan = walls.reduce((s, e) => s + E.entityArea(e), 0);
  close(plan, 4230 * 3230 - 3770 * 2770, 1e-3);
  close(plan, 14000 * 230, 1e-3);
  t.type("ROOM", "BEDROOM", "2000,1500");
  let room = all(t.drawing, "room")[0];
  close(room.geom.area, 3770 * 2770, 1e-3); assert.equal(room.geom.areaText, "10.44 m²");
  close(room.geom.perimeter, 2 * (3770 + 2770), 1e-6);
  // a 230 × 450 column inside: an island, taken out of the area
  t.type("COLUMN", "1000,1000", "");
  room = all(t.drawing, "room")[0];
  assert.equal(room.geom.loops.length, 2);
  close(room.geom.area, 3770 * 2770 - 230 * 450, 1e-3);
  // the right wall moves 1000 to the right with the two walls that meet it: the room grows to 4770 × 2770 (less the column)
  const [w1, w2, w3] = walls;
  t.drawing.transact("stretch", (tx) => {
    tx.update({ ...t.drawing.get(w1.id), b: { x: 5000, y: 0 } });
    tx.update({ ...t.drawing.get(w2.id), a: { x: 5000, y: 0 }, b: { x: 5000, y: 3000 } });
    tx.update({ ...t.drawing.get(w3.id), a: { x: 5000, y: 3000 } });
  });
  close(all(t.drawing, "room")[0].geom.area, 4770 * 2770 - 230 * 450, 1e-3);
  t.drawing.undo();
  close(all(t.drawing, "room")[0].geom.area, 3770 * 2770 - 230 * 450, 1e-3, "one undo step");
});

test("doors and windows: cut the wall, net face area by hand, fit checks, door drawn from its hinge, move with their wall", () => {
  const t = setup();
  t.type("WALL", "J", "C", "0,0", "4000,0", "");
  const wall = all(t.drawing, "wall")[0];
  t.type("DOOR", "1000,0", "", "");
  t.type("WINDOW", "3000,0", "");
  const [door, win] = all(t.drawing, "opening");
  close(door.at, 1000); close(win.at, 3000);
  const g = t.drawing.get(wall.id).geom;
  assert.ok(has(g.edges, { x: 550, y: -115 }, { x: 550, y: 115 }) && has(g.edges, { x: 1450, y: -115 }, { x: 1450, y: 115 }), "the door's jambs");
  assert.ok(has(g.edges, { x: 2400, y: -115 }, { x: 2400, y: 115 }) && has(g.edges, { x: 3600, y: -115 }, { x: 3600, y: 115 }), "the window's jambs");
  // one face: 4000 × 3000 − door 900 × 2100 − window 1200 × 1200 = 8,670,000 mm²
  const info = A.wallInfo(t.drawing.get(wall.id), all(t.drawing, "opening"));
  close(info.face, 4000 * 3000 - 900 * 2100 - 1200 * 1200, 1e-6);
  close(info.plan, 4000 * 230 - 900 * 230 - 1200 * 230, 1e-3);
  // the door in plan: hinge on the start jamb, inside the 40 frame: clear half 410; the leaf open at 90°, 820 long
  const parts = E.archParts(t.drawing.get(door.id));
  const leaf = parts.find((k) => k.type === "line"), arc = parts.find((k) => k.type === "arc");
  const side = t.drawing.get(door.id).side;
  close(leaf.a.x, 1000 - 410); close(leaf.a.y, side * 115); close(G.dist(leaf.a, leaf.b), 820); close(arc.r, 820);
  // fit checks
  assert.match(A.openingFits(t.drawing.get(wall.id), all(t.drawing, "opening"), 1200, 900), /overlap/);
  assert.match(A.openingFits(t.drawing.get(wall.id), [], 200, 900), /does not fit/);
  assert.equal(A.openingFits(t.drawing.get(wall.id), all(t.drawing, "opening"), 2000, 600), null);
  // MOVE of the wall with its door: the door stays at 1000 along the wall
  t.sel([wall.id, door.id]);
  t.type("MOVE", "0,0", "0,500");
  close(t.drawing.get(door.id).at, 1000);
  close(t.drawing.get(door.id).geom.o.y, 500);
  // MOVE of the door alone slides it along the wall (the part across the wall is dropped)
  t.sel([door.id]);
  t.type("MOVE", "0,0", "300,700");
  close(t.drawing.get(door.id).at, 1300);
  close(t.drawing.get(door.id).geom.o.y, 500);
  // ERASE the wall: its door and window go too, in the same undo step
  t.sel([wall.id]);
  t.type("ERASE");
  assert.equal(all(t.drawing, "opening").length, 0);
  t.drawing.undo();
  assert.equal(all(t.drawing, "opening").length, 2);
});

test("columns, beams; DXF writes what they draw; EXPLODE gives plain objects; a mirror keeps a justified wall on its side", () => {
  const t = setup();
  t.type("WALL", "J", "L", "0,0", "4000,0", "");
  t.type("COLUMN", "R", "300", "6000,0", "");
  t.type("BEAM", "0,1000", "4000,1000", "");
  const col = all(t.drawing, "column")[0], beam = all(t.drawing, "beam")[0], wall = all(t.drawing, "wall")[0];
  close(col.r, 150); close(E.entityArea(col), Math.PI * 150 * 150, 1e-6);
  const bp = E.archParts(beam);
  assert.equal(bp.length, 2); assert.ok(bp.every((k) => k.linetype === "dashed")); close(bp[0].a.y, 1115);
  // Left: the wall lies to the right of 0,0 → 4000,0, i.e. below it
  close(E.bbox(wall).minY, -230); close(E.bbox(wall).maxY, 0);
  const { text, report } = documentToDxf(JSON.parse(JSON.stringify(t.drawing.doc)));
  assert.ok(/\nLINE\r?\n/.test(text.replace(/\r\n/g, "\n")) && /\nHATCH\r?\n/.test(text.replace(/\r\n/g, "\n")));
  assert.ok(Object.keys(report.approximated || {}).some((k) => /walls, doors, windows/.test(k)), "the report says what they became");
  const parts = M.explode(t.drawing.get(wall.id));
  assert.ok(parts.length === 4 && parts.every((k) => k.type === "line"));
  // MIRROR about the X axis: the drawn line stays, the wall must now be above it, so Left becomes Right
  t.sel([wall.id]);
  t.type("MIRROR", "0,0", "1000,0", "Y");
  const m = t.drawing.get(wall.id);
  assert.equal(m.just, "right");
  close(E.bbox(m).minY, 0); close(E.bbox(m).maxY, 230);
});

test("copies: a door copied with its wall goes in the copy of the wall (COPY, ARRAY; MIRROR and paste use the same step); copied alone it stays in its wall", () => {
  const t = setup();
  t.type("WALL", "J", "C", "0,0", "4000,0", "");
  t.type("DOOR", "1000,0", "", "");
  const wall = all(t.drawing, "wall")[0], door = all(t.drawing, "opening")[0];
  t.sel([wall.id, door.id]);
  t.type("COPY", "0,0", "0,2000", "");
  const walls = all(t.drawing, "wall"), doors = all(t.drawing, "opening");
  assert.equal(walls.length, 2); assert.equal(doors.length, 2);
  const copy = doors.find((d) => d.id !== door.id);
  assert.equal(copy.wall, walls[1].id, "in the copied wall");
  close(copy.at, 1000); close(copy.geom.o.y, 2000);
  assert.ok(t.drawing.get(walls[1].id).geom.edges.length === 8, "and it cuts the copied wall");
  // ARRAY: 3 rows, 1500 apart: every copy of the door in its own copy of the wall
  t.sel([wall.id, door.id]);
  t.type("ARRAY", "R", "3", "1", "1500");
  const hosted = all(t.drawing, "opening").map((d) => t.drawing.get(d.wall)?.a.y).sort((a, b) => a - b);
  assert.deepEqual(hosted, [0, 1500, 2000, 3000]);
  // the door alone copied 1000 along: a second door in the same wall
  t.sel([door.id]);
  t.type("COPY", "0,0", "2000,0", "");
  const inFirst = all(t.drawing, "opening").filter((d) => d.wall === wall.id).map((d) => d.at).sort((a, b) => a - b);
  assert.deepEqual(inFirst, [1000, 3000]);
});

test("a wall with a T in its middle and an opening in one half: both halves keep their faces (found in the browser test)", () => {
  // a 6000 wall, a wall from its middle up, a door in the left half: the right half's outer face runs 3000 → 6000
  const r = A.computeWalls([w("A", [0, 0], [6000, 0], 230), w("B", [3000, 0], [3000, 3000], 230)], [{ id: "d", wall: "A", at: 1500, w: 900 }]);
  const e = r.walls.get("A").edges;
  assert.ok(has(e, { x: 0, y: -115 }, { x: 1050, y: -115 }) && has(e, { x: 1950, y: -115 }, { x: 3000, y: -115 }), "left half's outer face, cut by the door");
  assert.ok(has(e, { x: 3000, y: -115 }, { x: 6000, y: -115 }), "the right half's outer face");
  assert.ok(has(e, { x: 3115, y: 115 }, { x: 6000, y: 115 }), "the right half's inner face");
  assert.ok(![...edgeSet(e)].some((s) => s.includes("3000,0")), "nothing drawn through the junction");
});
