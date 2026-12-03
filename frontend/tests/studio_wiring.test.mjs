// Mood Design Studio — Phase 7f: wiring and circuits. WIRE joins switches, lights and points with dashed arcs (or straight
// wires) that follow them; circuits are named on the wires; loads per point; CIRCUITS and the circuit schedule with the
// IS 732 checks; copies, the file, DXF, EXPLODE. Expected values worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as AR from "../src/studio/core/arch.js";
import * as WR from "../src/studio/core/wiring.js";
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
  return { drawing, eng, type, text, sel: (ids) => { selection = ids; } };
}
const all = (d, t) => d.doc.order.map((id) => d.get(id)).filter((e) => !t || e.type === t);
const symAt = (d, x, y) => all(d, "insert").find((e) => e.p.x === x && e.p.y === y);
// a switch at 0,0; downlights (12 W) at 1000,1000 / 2000,1000 / 3000,1000; a ceiling fan (75 W) at 2000,3000 — in the ceiling plan
const LAYOUT = ["RCP", "C", "SYMBOL", "Switch (one way)", "S", "250", "0,0", "", "SYMBOL", "Downlight", "S", "250", "1000,1000", "2000,1000", "3000,1000", "",
  "SYMBOL", "Ceiling fan", "S", "1200", "2000,3000", ""];
// a bulge of 0.3: the arc turns 4 atan 0.3 = 1.165829 rad; its length is the chord × θ / (2 sin θ/2) = chord × 1.058961
const K = (4 * Math.atan(0.3)) / (2 * Math.sin(2 * Math.atan(0.3)));

test("WIRE: a chain from the switch through the lights to the fan, joined to them, dashed arcs on ELECTRICAL, on circuit C1", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...LAYOUT, "WIRE", "C", "C1", "0,0", "1000,1000", "2000,1000", "3000,1000", "2000,3000", "");
  const ws = all(d, "wire");
  assert.equal(ws.length, 4);
  assert.match(t.text(), /4 wires on circuit C1/);
  const ids = [symAt(d, 0, 0), symAt(d, 1000, 1000), symAt(d, 2000, 1000), symAt(d, 3000, 1000), symAt(d, 2000, 3000)].map((e) => e.id);
  ws.forEach((w, i) => { assert.equal(w.from, ids[i]); assert.equal(w.to, ids[i + 1]); assert.equal(w.circuit, "C1"); assert.equal(w.bulge, 0.3); });
  assert.equal(d.layer(ws[0].layer).name, "ELECTRICAL");
  // wires to light fittings are shown in the ceiling plan only (as the lights); the floor plan shows none of them
  assert.ok(ws.every((w) => w.plan === "ceiling"));
  t.type("RCP", "F");
  assert.ok(![...d.visible()].some((e) => e.type === "wire"));
  t.type("RCP", "C");
  // 1000,1000 → 2000,1000: the arc bulges to the right of its way (south): its middle at 1500, 1000 − 500 × 0.3 = 850
  const mid = AR.wireMid(ws[1]);
  close(mid.x, 1500); close(mid.y, 850);
  const [arc] = E.archParts(ws[1]);
  assert.equal(arc.type, "arc"); assert.equal(arc.linetype, "dashed");
  close(G.dist(arc.c, mid), arc.r, 1e-6, "the arc passes through its middle");
  close(E.entityLength(ws[1]), 1000 * K, 1e-6);           // 1058.961
  // the whole run: (√2 × 1000 + 1000 + 1000 + √5 × 1000) × K = 5650.282 × 1.058961 = 5983.42
  close(ws.reduce((s, w) => s + AR.wireLength(w), 0), 5983.42, 0.01);
  // a click away from any symbol: the wire starts there, joined to nothing at that end; Straight; Undo
  t.type("WIRE", "C", ".", "S", "5000,0", "3000,1000", "4000,3000", "U", "");
  const w2 = all(d, "wire").slice(4);
  assert.equal(w2.length, 1, "Undo took the second one away");
  assert.equal(w2[0].from, undefined); assert.equal(w2[0].to, ids[3]); assert.equal(w2[0].bulge, 0); assert.equal(w2[0].circuit, undefined);
  assert.match(t.text(), /That is not on a light or a point/);
  assert.equal(E.archParts(w2[0])[0].type, "line");
  t.type("WIRE", "A", "");                              // back to arcs for the next tests (WIRE keeps its settings)
});

test("wires follow their lights in the same undo step; an erased light lets the wire go; a dragged end lets go; the middle grip bends it", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...LAYOUT, "WIRE", "C", "C1", "0,0", "1000,1000", "2000,1000", "3000,1000", "");
  const dl = symAt(d, 2000, 1000);
  const steps = d.undoStack.length;
  d.transact("Move", (tx) => tx.update({ ...dl, p: { x: 2000, y: 1500 } }));
  assert.equal(d.undoStack.length, steps + 1);
  let ws = all(d, "wire");
  assert.deepEqual([ws[1].b, ws[2].a], [{ x: 2000, y: 1500 }, { x: 2000, y: 1500 }]);
  d.undo();
  ws = all(d, "wire");
  assert.deepEqual(ws[1].b, { x: 2000, y: 1000 });
  // MOVE with the command: the light and its wires
  t.sel([dl.id]);
  t.type("MOVE", "0,0", "0,-500");
  ws = all(d, "wire");
  assert.deepEqual(ws[2].a, { x: 2000, y: 500 });
  d.undo();
  // erased: the wires keep their ends there and let go
  d.transact("Erase", (tx) => tx.remove(dl.id));
  ws = all(d, "wire");
  assert.equal(ws[1].to, undefined); assert.equal(ws[2].from, undefined);
  assert.deepEqual(ws[1].b, { x: 2000, y: 1000 });
  d.undo();
  // a wire's end grip dragged away lets go of that end only; the middle grip makes the arc pass through the point
  const w = all(d, "wire")[0];
  const moved = E.moveGrip(w, 2, { x: 500, y: 500 });
  assert.equal(moved.to, undefined); assert.equal(moved.from, w.from);
  // through 1000,0 the three points lie on a half circle (centre 500,500): bulge 1
  close(E.moveGrip(w, 1, { x: 1000, y: 0 }).bulge, 1);
  // a quarter circle on centre 0,1000 (radius 1000): its middle at 707.107, 292.893 (to the right of the way): bulge tan(90°/4)
  const bent = E.moveGrip(w, 1, { x: 1000 * Math.SQRT1_2, y: 1000 - 1000 * Math.SQRT1_2 });
  close(bent.bulge, Math.tan(Math.PI / 8), 1e-9);
  assert.equal(bent.from, w.from); assert.equal(bent.to, w.to);
});

test("circuits: lights, fans, sockets, power points, load and wiring; the IS 732 checks; Properties loads; CIRCUITS and its table", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...LAYOUT, "WIRE", "C", "C1", "0,0", "1000,1000", "2000,1000", "3000,1000", "2000,3000", "");
  let [c1] = WR.circuitsOf(d.doc);
  assert.deepEqual([c1.name, c1.lights, c1.fans, c1.sockets, c1.power, c1.load, c1.kind, c1.notes.length], ["C1", 3, 1, 0, 0, 3 * 12 + 75, "lighting", 0]);
  // a downlight's load set to 800 W in Properties: 2 × 12 + 800 + 75 = 899 W > 800 W
  const dl = symAt(d, 1000, 1000);
  d.transact("Properties", (tx) => tx.update({ ...dl, load: 800 }));
  [c1] = WR.circuitsOf(d.doc);
  assert.equal(c1.load, 899);
  assert.deepEqual(c1.notes, ["899 W (a lighting circuit: up to 800 W)"]);
  // a power circuit C2: a board and three 16 A sockets: 3 power points > 2; 3000 W
  t.type("SYMBOL", "Distribution board", "S", "300", "0,-2000", "", "SYMBOL", "Power socket 16 A", "S", "250", "1000,-2000", "2000,-2000", "3000,-2000", "");
  t.type("WIRE", "C", "C2", "0,-2000", "1000,-2000", "2000,-2000", "3000,-2000", "");
  const list = WR.circuitsOf(d.doc);
  assert.deepEqual(list.map((c) => c.name), ["C1", "C2"]);
  assert.deepEqual([list[1].power, list[1].load, list[1].kind, list[1].notes], [3, 3000, "power", ["3 power points (a power circuit: up to 2)"]]);
  // 11 downlights on one lighting circuit: 11 points > 10 (11 × 12 = 132 W)
  t.type("SYMBOL", "Downlight", ...Array.from({ length: 11 }, (_, i) => `${i * 500},6000`), "", "WIRE", "C", "C3", ...Array.from({ length: 11 }, (_, i) => `${i * 500},6000`), "");
  const c3 = WR.circuitsOf(d.doc).find((c) => c.name === "C3");
  assert.deepEqual([c3.lights, c3.load, c3.notes], [11, 132, ["11 points (a lighting circuit: up to 10)"]]);
  // CIRCUITS lists them and places the circuit schedule
  t.type("CIRCUITS", "T", "8000,0");
  assert.match(t.text(), /C1: 3 lights, 1 fan, 0 sockets, 0 power points; 899 W; wiring 5983\.42 mm — check: 899 W/);
  const tb = all(d, "table")[0];
  assert.deepEqual(tb.schedule, { kind: "circuits" });
  assert.deepEqual(tb.cells[1], ["Circuit", "Lights", "Fans", "Sockets", "Power", "Load", "Wire", "Check"]);
  // C2's wiring: 3 × 1000 × K = 3176.88 mm → 3.18 m; C3's: 10 × 500 × K = 5294.81 → 5.29 m
  assert.deepEqual(tb.cells[3], ["C2", "0", "0", "0", "3", "3000 W", "3.18 m", "3 power points (a power circuit: up to 2)"]);
  assert.deepEqual(tb.cells[4].slice(0, 7), ["C3", "11", "0", "0", "0", "132 W", "5.29 m"]);
  // total: 14 lights, 1 fan, 3 power, 899 + 3000 + 132 = 4031 W, 5.98 + 3.18 + 5.29 → 14455.11 mm = 14.46 m
  assert.deepEqual(tb.cells[5], ["Total", "14", "1", "0", "3", "4031 W", "14.46 m", ""]);
  // the schedule follows: the 800 W load back to the usual 12 W → C1 3 × 12 + 75 = 111 W, no check
  d.transact("Properties", (tx) => { const { load: _l, ...rest } = d.get(dl.id); tx.update(rest); });
  assert.deepEqual(all(d, "table")[0].cells[2], ["C1", "3", "1", "0", "0", "111 W", "5.98 m", ""]);
});

test("copies: wires copied with their lights join the copies; copied alone they let go; the file, DXF, EXPLODE", () => {
  const t = setup();
  const d = t.drawing;
  t.type(...LAYOUT, "WIRE", "C", "C1", "0,0", "1000,1000", "2000,1000", "");
  const [w1, w2] = all(d, "wire");
  const lights = [symAt(d, 1000, 1000), symAt(d, 2000, 1000)];
  t.sel([w2.id, ...lights.map((e) => e.id)]);
  t.type("COPY", "0,0", "0,5000", "");
  const copy = all(d, "wire")[2];
  const newLights = [symAt(d, 1000, 6000), symAt(d, 2000, 6000)];
  assert.equal(copy.from, newLights[0].id); assert.equal(copy.to, newLights[1].id);
  d.transact("Move", (tx) => tx.update({ ...newLights[1], p: { x: 2500, y: 6000 } }));
  assert.deepEqual(all(d, "wire")[2].b, { x: 2500, y: 6000 }, "the copy follows the copied light");
  assert.deepEqual(all(d, "wire")[1].b, { x: 2000, y: 1000 }, "the original stays");
  t.sel([w1.id]);
  t.type("COPY", "0,0", "10000,0", "");
  const alone = all(d, "wire")[3];
  assert.equal(alone.from, undefined); assert.equal(alone.to, undefined);
  assert.deepEqual([alone.a, alone.b], [{ x: 10000, y: 0 }, { x: 11000, y: 1000 }]);
  // the file keeps wires and loads; a wire with a bad circuit name is kept aside
  d.transact("Load", (tx) => tx.update({ ...lights[0], load: 18 }));
  const r = validateDocument(JSON.parse(JSON.stringify(d.doc)));
  assert.ok(r.ok); assert.equal(r.unreadableCount, 0);
  assert.equal(r.doc.entities[w1.id].circuit, "C1"); assert.equal(r.doc.entities[lights[0].id].load, 18);
  const bad = JSON.parse(JSON.stringify(d.doc));
  bad.entities[w1.id].circuit = "x".repeat(40);
  bad.entities[lights[1].id].load = -5;
  assert.equal(validateDocument(bad).unreadableCount, 2);
  assert.equal(WR.circuitNameError("C 1/a"), null);
  assert.match(WR.circuitNameError("C1;"), /letters, digits/);
  // DXF: an ARC on ELECTRICAL with the dashed linetype; the report says wires are written as plain drawing
  const out = documentToDxf(d.doc);
  assert.match(out.text, /\nARC\r?\n(?:.*\r?\n)*?8\r?\nELECTRICAL\r?\n/);
  assert.match(JSON.stringify(out.report ?? out), /wires/);
  // EXPLODE: an arc on ELECTRICAL
  t.sel([w1.id]);
  t.type("EXPLODE");
  assert.ok(all(d, "arc").some((a) => d.layer(a.layer).name === "ELECTRICAL"));
});

test("a wire straight across a room is not part of its boundary", () => {
  const t = setup();
  const d = t.drawing;
  t.type("WALL", "J", "C", "W", "230", "0,0", "4000,0", "4000,3000", "0,3000", "C", "ROOM", "HALL", "2000,2000");
  t.type("WIRE", "S", "115,1500", "3885,1500", "", "WIRE", "A", "");
  const room = all(d, "room")[0];
  d.transact("Rename", (tx) => tx.update({ ...room, name: "LOBBY" }));
  assert.equal(all(d, "room")[0].geom.area, 3770 * 2770);
});
