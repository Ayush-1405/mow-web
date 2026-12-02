// Mood Design Studio — Phase 7b: curved walls (joins, rooms, doors round the curve, the bending grip), wall styles with
// components (lines between them meeting at the mitre, their materials' hatch, a style change redrawing its walls in one
// undo step, renaming, deleting refused while in use, mirror keeping each face's finish), materials (renaming and changes
// followed by the styles and walls), the drawing file keeping them. Expected values worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as A from "../src/studio/core/arch.js";
import * as S from "../src/studio/core/archstyles.js";
import * as M from "../src/studio/core/modify.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";

const close = (a, b, eps = 1e-6, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const near = (p, q, eps = 1e-6, m = "") => assert.ok(G.dist(p, q) <= eps, `${m} expected ${q.x},${q.y}, got ${p.x},${p.y}`);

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
const arcEdges = (g) => g.edges.filter((x) => x.length === 3);
// the segment of a circle of radius r cut off by a chord d from its centre: r² acos(d / r) − d √(r² − d²)
const segment = (r, d) => r * r * Math.acos(d / r) - d * Math.sqrt(r * r - d * d);

test("a curved wall closed by a straight one: faces drawn as arcs, mitred at the right-angle joins; the room inside by hand", () => {
  const t = setup();
  // a half circle of radius 3000 (centre 0,0) from 3000,0 round to -3000,0, then straight back: walls 200 thick on centre
  t.type("WALL", "W", "200", "J", "C", "3000,0", "A", "0,3000", "-3000,0", "3000,0", "");
  const [arc, line] = all(t.drawing, "wall");
  close(arc.bulge, 1, 1e-9, "a half circle: bulge tan(180°/4) = 1");
  close(A.wallLength(arc), Math.PI * 3000, 1e-6, "its length: π × 3000");
  const ae = arcEdges(arc.geom);
  assert.equal(ae.length, 2, "its two faces are arcs");
  assert.equal(arc.geom.edges.length, 2, "and nothing else: both ends joined");
  // where the faces meet the straight wall's faces (y = ±100): outer √(3100² − 100²), inner √(2900² − 100²)
  const xo = Math.sqrt(3100 ** 2 - 100 ** 2), xi = Math.sqrt(2900 ** 2 - 100 ** 2);
  const ends = ae.flatMap((x) => [x[0], x[1]]);
  for (const p of [{ x: xo, y: -100 }, { x: -xo, y: -100 }, { x: xi, y: 100 }, { x: -xi, y: 100 }]) assert.ok(ends.some((q) => G.dist(p, q) < 1e-6), `a face ends at ${p.x},${p.y}`);
  for (const x of ae) for (const q of x) { const R = G.dist(q, { x: 0, y: 0 }); assert.ok(Math.abs(R - 3100) < 1e-6 || Math.abs(R - 2900) < 1e-6, "on the face circles"); }
  assert.ok(line.geom.edges.some(([a, b]) => Math.abs(a.y + 100) < 1e-6 && Math.abs(Math.abs(a.x - b.x) - 2 * xo) < 1e-6), "the straight wall's outer face runs to both mitres");
  // what it draws: arcs, not chords
  const parts = E.archParts(arc);
  assert.equal(parts.filter((k) => k.type === "arc").length, 2);
  close(parts.find((k) => k.type === "arc" && Math.abs(k.r - 3100) < 1e-6).r, 3100);
  // the room: the circle of radius 2900 cut 100 above its centre
  t.type("ROOM", "APSE", "0,1500");
  const room = all(t.drawing, "room")[0];
  close(room.geom.area, segment(2900, 100), 400, "segment area (the arc is worked with as pieces at most 0.05 mm off it)");
  // 2900² × acos(100 / 2900) − 100 × √(2900² − 100²) = 8,410,000 × 1.536307 − 289,828 = 12,630,512 mm²
  close(segment(2900, 100), 12630512, 1);
  assert.equal(room.geom.areaText, "12.63 m²");
  // the curve flattened to radius 3750 (centre 0,-2250, top at 1500): the room's point 0,1500 is now inside the wall, so the
  // room looks again from the middle of its last boundary; inside: the circle of radius 3650 cut 2350 from its centre
  t.drawing.transact("radius", (tx) => tx.update({ ...arc, bulge: A.bulgeForRadius(arc.a, arc.b, 3750, 1) }));
  const r2 = all(t.drawing, "room")[0];
  close(r2.geom.area, segment(3650, 2350), 400);
  assert.ok(r2.seed.y < 1400, "its point moved inside the room");
  t.drawing.undo();
  close(all(t.drawing, "room")[0].geom.area, segment(2900, 100), 400, "one undo: as it was");
  assert.deepEqual(all(t.drawing, "room")[0].seed, { x: 0, y: 1500 });
});

test("curved walls: the middle grip bends it, Properties radius, a straight wall bent and straightened; a T on a curve", () => {
  const t = setup();
  t.type("WALL", "W", "200", "J", "C", "3000,0", "A", "0,3000", "-3000,0", "");
  let w = all(t.drawing, "wall")[0];
  near(A.wallMid(w), { x: 0, y: 3000 }, 1e-9, "the middle of a half circle");
  // the middle grip to 0,1500: the circle through 3000,0 / 0,1500 / -3000,0 has its centre at 0,-2250, radius 3750, and the
  // arc turns 2 × atan(3000 / 2250) = 106.26°: bulge tan(106.26° / 4) = 0.5
  const bent = E.moveGrip(w, 2, { x: 0, y: 1500 });
  close(bent.bulge, 0.5, 1e-12);
  // a bulge for a radius: chord 6000, radius 3750 → the same 0.5
  close(A.bulgeForRadius(w.a, w.b, 3750, 1), 0.5, 1e-12);
  assert.equal(A.bulgeForRadius(w.a, w.b, 2999, 1), null, "a radius under half the chord is refused");
  // the grip on the chord: straight again
  assert.equal(E.moveGrip(w, 2, { x: 0, y: 0 }).bulge, undefined);
  // a T: a straight wall from the curve's middle down to the chord's line: the curve's inner face is broken there
  t.type("WALL", "0,3000", "0,0", "");
  w = all(t.drawing, "wall")[0];
  const inner = arcEdges(w.geom).filter((x) => Math.abs(G.dist(x[0], { x: 0, y: 0 }) - 2900) < 1e-6);
  assert.equal(inner.length, 2, "the inner face in two arcs, either side of the T");
  const tee = all(t.drawing, "wall")[1];
  const corners = tee.geom.body[0].filter((p) => Math.abs(G.dist(p, { x: 0, y: 0 }) - 2900) < 1e-6);
  assert.equal(corners.length, 2, "the joining wall's corners are on the curved face (x = ±100, y = √(2900² − 100²))");
  for (const p of corners) { close(Math.abs(p.x), 100, 1e-6); close(p.y, Math.sqrt(2900 ** 2 - 100 ** 2), 1e-6); }
});

test("a door in a curved wall: placed round the curve, its cut follows the curve, its grip slides it round", () => {
  const t = setup();
  t.type("WALL", "W", "200", "J", "C", "3000,0", "A", "0,3000", "-3000,0", "");
  const r45 = { x: 3000 * Math.SQRT1_2, y: 3000 * Math.SQRT1_2 };
  t.type("DOOR", `${r45.x},${r45.y}`, "0,0");
  t.eng.cancel?.(true);
  let door = all(t.drawing, "opening")[0];
  close(door.at, (3000 * Math.PI) / 4, 1e-6, "at = the arc length to 45°");
  assert.equal(door.side, 1, "it opens to the inside (the left of a counter-clockwise wall: towards the centre)");
  assert.ok(door.geom.arc && door.geom.arc.r === 3000);
  // the faces stop at the jambs: ±450 round the centre line = ±0.15 rad
  const w = all(t.drawing, "wall")[0];
  const ends = w.geom.edges.flatMap((x) => [x[0], x[1]]);
  for (const a of [Math.PI / 4 - 0.15, Math.PI / 4 + 0.15]) for (const R of [3100, 2900]) {
    const p = G.arcPoint({ x: 0, y: 0 }, R, a);
    assert.ok(ends.some((q) => G.dist(p, q) < 1e-6), `a face ends at the jamb (${R}, ${(a * 180 / Math.PI).toFixed(3)}°)`);
  }
  assert.equal(w.geom.body.length, 2, "the wall in two pieces either side of the door");
  // its window lines follow the curve: a window drawn as arcs
  t.type("WINDOW", `${-r45.x},${r45.y}`, "");
  const win = all(t.drawing, "opening").find((o) => o.kind === "window");
  assert.ok(E.archParts(win).every((k) => k.type === "arc"), "a window in a curved wall: its frame and glass are arcs");
  // the grip: slide the door round to 60°
  door = all(t.drawing, "opening").find((o) => o.kind === "door");
  const moved = E.moveGrip(door, 0, G.arcPoint({ x: 0, y: 0 }, 3000, Math.PI / 3));
  close(moved.at, Math.PI * 1000, 1e-6, "3000 × π / 3");
});

test("wall styles: a wall with a style takes its width, draws its components (lines meet at the mitre) and their hatch", () => {
  const t = setup();
  const st = S.wallStyleOf(t.drawing.doc, "Brick 230 plastered");
  assert.equal(S.styleThickness(st), 254, "12 + 230 + 12");
  t.type("WALL", "J", "C", "S", "Brick 230 plastered", "0,0", "4000,0", "4000,3000", "");
  const [a, b] = all(t.drawing, "wall");
  assert.equal(a.style, "Brick 230 plastered");
  assert.equal(a.t, 254);
  assert.deepEqual(a.geom.comps.map((c) => [c.o0, c.o1, c.pattern]), [[127, 115, "none"], [115, -115, "ANSI31"], [-115, -127, "none"]]);
  const parts = E.archParts(a);
  const lines = parts.filter((k) => k.type === "line");
  // the lines between components: y = +115 from the free end to the inner mitre (4000 − 115), y = −115 to the outer one
  assert.ok(lines.some((k) => Math.abs(k.a.y - 115) < 1e-6 && Math.abs(k.b.y - 115) < 1e-6 && Math.abs(Math.min(k.a.x, k.b.x)) < 1e-6 && Math.abs(Math.max(k.a.x, k.b.x) - 3885) < 1e-6), "inner component line 0 → 3885");
  assert.ok(lines.some((k) => Math.abs(k.a.y + 115) < 1e-6 && Math.abs(Math.max(k.a.x, k.b.x) - 4115) < 1e-6), "outer component line to 4115");
  const bl = E.archParts(b).filter((k) => k.type === "line");
  assert.ok(bl.some((k) => Math.abs(k.a.x - 3885) < 1e-6 && Math.abs(Math.min(k.a.y, k.b.y) - 115) < 1e-6), "the other wall's line starts at the same point 3885,115");
  // the brick's hatch: the 230 core; on wall A: from x = 0 to the mitre, a trapezium 230 high, 3885 … 4115 long = 4000 × 230
  const h = parts.find((k) => k.type === "hatch");
  assert.equal(h.pattern, "ANSI31");
  assert.equal(h.scale, 20);
  close(h.loops.reduce((s, L) => s + G.polygonArea(L), 0), 4000 * 230, 1e-3);
  // DXF: the hatch and the lines go out
  const dxf = documentToDxf(t.drawing.doc).text;
  assert.ok(/\r?\nHATCH\r?\n/.test(dxf) && /ANSI31/.test(dxf));
});

test("changing a style redraws its walls in one undo step; renaming follows; deleting refused while used; Properties style", () => {
  const t = setup();
  t.type("WALL", "J", "C", "S", "Brick 230 plastered", "0,0", "4000,0", "");
  const d = t.drawing;
  const st = S.wallStyleOf(d.doc, "Brick 230 plastered");
  assert.equal(S.saveWallStyle(d, st.name, { ...st, comps: [st.comps[0], { material: "Brick", t: 300 }, st.comps[2]] }), null);
  let w = all(d, "wall")[0];
  assert.equal(w.t, 324, "12 + 300 + 12");
  assert.deepEqual(w.geom.comps.map((c) => c.o0), [162, 150, -150]);
  d.undo();
  w = all(d, "wall")[0];
  assert.equal(w.t, 254, "one undo: the style and its walls as they were");
  assert.equal(S.wallStyleOf(d.doc, "Brick 230 plastered").comps[1].t, 230);
  // rename: the wall follows
  assert.equal(S.saveWallStyle(d, "Brick 230 plastered", { ...st, name: "Outer wall" }), null);
  assert.equal(all(d, "wall")[0].style, "Outer wall");
  assert.match(S.deleteWallStyle(d, "Outer wall"), /used by 1 wall/);
  assert.equal(S.deleteWallStyle(d, "RCC 150"), null, "an unused style can be deleted");
  // errors: a name clash, a missing material, no components, a zero thickness
  assert.match(S.saveWallStyle(d, null, { name: "Outer wall", use: "external", comps: [{ material: "Brick", t: 100 }] }), /already exists/);
  assert.match(S.saveWallStyle(d, null, { name: "X", use: "external", comps: [{ material: "Unobtainium", t: 100 }] }), /no material/);
  assert.match(S.saveWallStyle(d, null, { name: "X", use: "external", comps: [] }), /at least one component/);
  assert.match(S.saveWallStyle(d, null, { name: "X", use: "external", comps: [{ material: "Brick", t: 0 }] }), /greater than 0/);
  assert.match(S.saveWallStyle(d, null, { name: "A/B", use: "external", comps: [{ material: "Brick", t: 100 }] }), /cannot contain/);
  // Properties: Standard keeps the width, drops the style; a style sets the width
  w = all(d, "wall")[0];
  const plain = S.styledWall(d.doc, w, "");
  assert.equal(plain.style, undefined); assert.equal(plain.t, 254);
  assert.equal(S.styledWall(d.doc, w, "Gypsum partition 100").t, 100);
});

test("materials: renaming follows in styles and walls; a new hatch redraws the walls of its styles; deleting refused while used", () => {
  const t = setup();
  t.type("WALL", "J", "C", "S", "Brick 115 plastered", "0,0", "4000,0", "");
  const d = t.drawing;
  const brick = S.materialOf(d.doc, "Brick");
  assert.equal(S.saveMaterial(d, "Brick", { ...brick, pattern: "ANSI37", scale: 10 }), null);
  let w = all(d, "wall")[0];
  assert.equal(w.geom.comps[1].pattern, "ANSI37", "the wall's core hatch follows its material");
  assert.equal(w.geom.comps[1].scale, 10);
  assert.equal(S.saveMaterial(d, "Brick", { ...brick, name: "Fly ash brick", pattern: "ANSI37", scale: 10 }), null);
  assert.ok(S.wallStyleOf(d.doc, "Brick 115 plastered").comps.some((c) => c.material === "Fly ash brick"));
  assert.ok(S.wallStyleOf(d.doc, "Brick 230 plastered").comps.some((c) => c.material === "Fly ash brick"));
  w = all(d, "wall")[0];
  assert.equal(w.geom.comps[1].material, "Fly ash brick");
  assert.match(S.deleteMaterial(d, "Fly ash brick"), /used by the wall styles/);
  assert.equal(S.deleteMaterial(d, "Glass"), null);
  assert.equal(S.materialOf(d.doc, "Glass"), null);
  assert.match(S.saveMaterial(d, null, { name: "Marble", cat: "Stone", pattern: "none", scale: 1, color: "#ffffff" }), /already exists/);
  assert.match(S.saveMaterial(d, null, { name: "", cat: "Stone" }), /Give it a material name/);
  // a plain wall's material: a name from the list, renamed with it
  t.type("WALL", "W", "150", "0,2000", "4000,2000", "");
  const plain = all(d, "wall")[1];
  d.transact("m", (tx) => tx.update({ ...plain, material: "Marble" }));
  assert.equal(S.saveMaterial(d, "Marble", { ...S.materialOf(d.doc, "Marble"), name: "Italian marble" }), null);
  assert.equal(d.get(plain.id).material, "Italian marble");
  assert.match(S.deleteMaterial(d, "Italian marble"), /material of 1 wall/);
});

test("a mirror keeps each finish on its face; the drawing file keeps styles and materials (bad ones dropped)", () => {
  const t = setup();
  // AAC 200 plastered: cement plaster (outside) on the left face, gypsum plaster on the right
  t.type("WALL", "J", "C", "S", "AAC 200 plastered", "0,0", "4000,0", "");
  const d = t.drawing;
  let w = all(d, "wall")[0];
  assert.equal(w.geom.comps[0].material, "Cement plaster");
  assert.equal(w.geom.comps[0].o0 > 0, true, "the left face is +y");
  // mirror about the wall's own line: the cement plaster goes to −y
  d.transact("mirror", (tx) => tx.update(E.transform(w, G.mMirror({ x: 0, y: 0 }, { x: 1, y: 0 }))));
  w = all(d, "wall")[0];
  assert.equal(w.flip, true);
  const cement = w.geom.comps.find((c) => c.material === "Cement plaster");
  assert.ok(cement.o0 < 0 && cement.o1 < 0, "cement plaster now on the −y face");
  // the file: kept, and bad entries dropped on reading
  assert.equal(S.saveMaterial(d, null, { name: "Kota stone", cat: "Stone", pattern: "NET", scale: 300, color: "#7a8c6e" }), null);
  const raw = JSON.parse(JSON.stringify(d.doc));
  raw.materials.push({ name: "bad|name", cat: "Stone" }, { name: "Kota stone", cat: "Other" });
  raw.wallStyles = [...S.wallStylesOf(d.doc), { name: "empty", comps: [] }];
  const v = validateDocument(raw);
  assert.ok(v.ok);
  assert.equal(v.doc.materials.filter((m) => /kota/i.test(m.name)).length, 1);
  assert.ok(!v.doc.materials.some((m) => m.name === "bad|name"));
  assert.ok(!v.doc.wallStyles.some((s) => s.name === "empty"));
  assert.equal(S.materialOf(v.doc, "Kota stone").scale, 300);
  // EXPLODE a styled curved wall: arcs, lines and the hatch, as plain objects
  t.type("WALL", "S", "Brick 230 plastered", "10000,0", "A", "13000,3000", "16000,0", "");
  const cw = all(d, "wall").find((x) => x.bulge);
  const bits = M.explode(cw);
  assert.ok(bits.some((k) => k.type === "arc") && bits.some((k) => k.type === "hatch"));
});
