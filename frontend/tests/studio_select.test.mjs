// Mood Design Studio — selection (task 6): WPolygon / CPolygon / Fence (exact tests on segments, arcs and circles), the keywords
// of "Select objects" (W, C, F, WP, CP, P, L, ALL, G, A, R, U, SI, ?), the Previous set, SELECT, SELECTSIMILAR (+ SELECTSIMILARMODE)
// and Quick Select. Expected values are worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument, newLayer } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as SL from "../src/studio/core/select.js";
import { getVar } from "../src/studio/core/sysvars.js";

function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  let picked = [];
  const eng = new CommandEngine({
    drawing, units: () => drawing.doc.settings.units,
    view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; },
    clipboard: { get: () => [], base: () => null, set() {} }, host: () => {}, onLog: (l) => log.push(l), onPicked: (ids) => { picked = ids; },
  });
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const ents = () => drawing.doc.order.map((id) => drawing.get(id));
  const of = (t) => ents().filter((e) => e.type === t);
  const add = (e) => drawing.transact("add", (tx) => tx.add(e)).id;
  return { drawing, eng, type, log, ents, of, add, select: (ids) => { selection = ids; }, selection: () => selection, picked: () => picked };
}
const shape = (e) => E.selectShape({ id: "x", layer: "L0", color: null, ...e });

// a U-shaped polygon: a bar along the bottom (y 0 … 100) and two arms up to y = 300; the notch x 100 … 200, y > 100 is outside
const U = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 300 }, { x: 200, y: 300 }, { x: 200, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 300 }, { x: 0, y: 300 }];

test("WPolygon / CPolygon on a concave polygon are exact: a line or arc that leaves through the notch is not inside", () => {
  const across = shape({ type: "line", a: { x: 50, y: 200 }, b: { x: 250, y: 200 } });   // both ends in the arms, the middle in the notch
  assert.equal(SL.shapeInPolygon(across, U), false, "the middle (150, 200) is outside");
  assert.equal(SL.shapeCrossesPolygon(across, U), true);
  const bar = shape({ type: "line", a: { x: 20, y: 20 }, b: { x: 280, y: 20 } });
  assert.equal(SL.shapeInPolygon(bar, U), true);
  // an arc whose ends are inside but whose top (150, 110) pokes into the notch (it crosses y = 100 at x = 150 ± 33.2)
  const bump = shape({ type: "arc", c: { x: 150, y: 50 }, r: 60, a0: 0, a1: Math.PI });
  assert.equal(SL.shapeInPolygon(bump, U), false);
  assert.equal(SL.shapeCrossesPolygon(bump, U), true);
  const low = shape({ type: "arc", c: { x: 150, y: 50 }, r: 40, a0: 0, a1: Math.PI });   // top at y = 90: inside
  assert.equal(SL.shapeInPolygon(low, U), true);
  assert.equal(SL.shapeInPolygon(shape({ type: "circle", c: { x: 50, y: 50 }, r: 30 }), U), true);
  const around = shape({ type: "circle", c: { x: 150, y: 150 }, r: 1000 });               // encloses the polygon, touches nothing
  assert.equal(SL.shapeInPolygon(around, U), false);
  assert.equal(SL.shapeCrossesPolygon(around, U), false, "AutoCAD: a crossing polygon inside a circle does not pick it");
  // a solid hatch round the polygon counts as touched (as the crossing rectangle does); never inside
  const fill = shape({ type: "hatch", loops: [[{ x: -1000, y: -1000 }, { x: 2000, y: -1000 }, { x: 2000, y: 2000 }, { x: -1000, y: 2000 }]], pattern: "SOLID", scale: 1, angle: 0 });
  assert.equal(SL.shapeCrossesPolygon(fill, U), true);
  assert.equal(SL.shapeInPolygon(fill, U), false);
  const txt = shape({ type: "text", p: { x: 20, y: 20 }, h: 10, rot: 0, value: "AB", hAlign: "left", vAlign: "baseline" });
  assert.equal(SL.shapeInPolygon(txt, U), true, "text inside by its box");
  const xl = shape({ type: "xline", p: { x: 50, y: 50 }, d: { x: 1, y: 0 } });
  assert.equal(SL.shapeInPolygon(xl, U), false, "a construction line is never inside");
  assert.equal(SL.shapeCrossesPolygon(xl, U), true);
  // a line lying on the polygon's side counts as inside (as the window rectangle: its edges count)
  assert.equal(SL.shapeInPolygon(shape({ type: "line", a: { x: 0, y: 0 }, b: { x: 300, y: 0 } }), U), true);
  // a polygon whose sides would cross is refused
  assert.equal(SL.polygonWouldCross([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }], { x: 100, y: 100 }), true);
  assert.equal(SL.polygonWouldCross([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], { x: 0, y: 100 }), false);
});

test("Fence picks what it crosses: the missing part of an arc, a circle it stays inside, a point exactly on it", () => {
  const arc = shape({ type: "arc", c: { x: 500, y: 0 }, r: 200, a0: 0, a1: Math.PI });   // upper half: (500, 200) is on it
  assert.equal(SL.shapeOnFence(arc, [{ x: 500, y: -100 }, { x: 500, y: 100 }]), false, "the fence ends below the arc");
  assert.equal(SL.shapeOnFence(arc, [{ x: 500, y: -100 }, { x: 500, y: 300 }]), true);
  assert.equal(SL.shapeOnFence(arc, [{ x: 450, y: -300 }, { x: 550, y: -100 }]), false, "through the lower half, which is not drawn");
  const circle = shape({ type: "circle", c: { x: 2000, y: 0 }, r: 100 });
  assert.equal(SL.shapeOnFence(circle, [{ x: 1950, y: -500 }, { x: 1950, y: 500 }]), true);
  assert.equal(SL.shapeOnFence(circle, [{ x: 2000, y: 0 }, { x: 2010, y: 0 }]), false, "a fence inside the circle crosses nothing");
  const pt = shape({ type: "point", p: { x: 3000, y: 0 } });
  assert.equal(SL.shapeOnFence(pt, [{ x: 2900, y: 0 }, { x: 3100, y: 0 }]), true);
  assert.equal(SL.shapeOnFence(pt, [{ x: 2900, y: 1 }, { x: 3100, y: 1 }]), false);
  // a fence with several segments: only the second one crosses the line
  const line = shape({ type: "line", a: { x: 0, y: 500 }, b: { x: 1000, y: 500 } });
  assert.equal(SL.shapeOnFence(line, [{ x: -100, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 600 }]), true);
  const fill = shape({ type: "hatch", loops: [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]], pattern: "SOLID", scale: 1, angle: 0 });
  assert.equal(SL.shapeOnFence(fill, [{ x: 20, y: 50 }, { x: 80, y: 50 }]), true, "a fence over a filled area");
});

test("polygonSelect / fenceSelect over a drawing: hidden and locked layers are left out; the polygon is not its bounding box", () => {
  const t = setup();
  const l1 = t.add({ type: "line", a: { x: 0, y: 0 }, b: { x: 1000, y: 0 } });
  const c = t.add({ type: "circle", c: { x: 3000, y: 0 }, r: 100 });
  // a thin triangle: its bounding box covers part of the line, the triangle itself does not reach it (at x = 1000 it is y -50 … -30)
  const tri = [{ x: 500, y: -50 }, { x: 3000, y: -50 }, { x: 3000, y: 50 }];
  assert.deepEqual(SL.polygonSelect(t.drawing, tri, "crossing"), [c]);
  assert.deepEqual(SL.polygonSelect(t.drawing, tri, "window"), []);
  assert.deepEqual(SL.fenceSelect(t.drawing, [{ x: 500, y: -100 }, { x: 500, y: 100 }]), [l1]);
  t.drawing.transact("lock", (tx) => tx.updateLayer({ ...t.drawing.layer("L0"), locked: true }));
  assert.deepEqual(SL.fenceSelect(t.drawing, [{ x: 500, y: -100 }, { x: 500, y: 100 }]), [], "locked layer");
  t.drawing.transact("hide", (tx) => tx.updateLayer({ ...t.drawing.layer("L0"), locked: false, visible: false }));
  assert.deepEqual(SL.polygonSelect(t.drawing, tri, "crossing"), [], "hidden layer");
});

// ------------------------------------------------------------------ "Select objects" keywords
function three() {
  const t = setup();
  t.type("LINE", "0,0", "1000,0", "", "LINE", "0,500", "1000,500", "", "CIRCLE", "3000,0", "100");
  const [l1, l2, c] = t.drawing.doc.order;
  return { ...t, l1, l2, c };
}

test("F, WP, CP, W and C typed at Select objects ask for their points, add what they find and keep asking until Enter", () => {
  const t = three();
  t.type("ERASE", "F", "500,-100", "500,200", "");
  assert.equal(t.log.at(-1), "1 found, 1 total");
  assert.equal(t.eng.prompt, "Select objects:", "back at Select objects");
  assert.deepEqual(t.picked(), [t.l1]);
  t.type("");
  assert.deepEqual(t.ents().map((e) => e.id), [t.l2, t.c], "the fence took the lower line");
  t.drawing.undo();
  // WPolygon round both lines; the circle stays out
  t.type("MOVE", "WP", "-100,-100", "1100,-100", "1100,600", "-100,600", "", "", "0,0", "0,1000");
  assert.equal(t.drawing.get(t.l1).a.y, 1000); assert.equal(t.drawing.get(t.l2).a.y, 1500); assert.equal(t.drawing.get(t.c).c.y, 0);
  assert.deepEqual(t.selection(), [], "MOVE ends with nothing selected, as AutoCAD");
  t.drawing.undo();
  // CPolygon: the thin triangle touches only the circle
  t.type("ERASE", "CP", "500,-50", "3000,-50", "3000,50", "", "");
  assert.deepEqual(t.ents().map((e) => e.id), [t.l1, t.l2]);
  t.drawing.undo();
  // W and C: two corners, whatever the direction
  t.type("ERASE", "W", "1100,100", "-100,-100", "");
  assert.deepEqual(t.ents().map((e) => e.id), [t.l2, t.c], "window: only the lower line is inside");
  t.drawing.undo();
  t.type("ERASE", "C", "2950,-500", "2960,500", "");
  assert.deepEqual(t.ents().map((e) => e.id), [t.l1, t.l2], "crossing: the circle");
  t.drawing.undo();
  // a polygon whose sides would cross is refused, and too few points select nothing
  t.type("SELECT", "WP", "0,0", "100,0", "0,100", "100,100");
  assert.match(t.log.at(-1), /cannot cross each other/);
  t.type("", "");
  assert.match(t.log.join("\n"), /Nothing selected/);
  t.type("SELECT", "CP", "0,0", "100,0", "");
  assert.match(t.log.at(-1), /at least three points/);
  t.eng.cancel();
  // Undo inside the fence takes the last point back
  t.type("ERASE", "F", "500,-100", "2950,300", "U", "500,200", "", "");
  assert.deepEqual(t.ents().map((e) => e.id), [t.l2, t.c]);
});

test("Previous (P): the set the last command used, also when it was selected first; erased objects drop out", () => {
  const t = three();
  t.type("ERASE", "P");
  assert.match(t.log.at(-1), /no previous selection set/);
  t.type("ALL", "R", "L", "");                                       // ERASE everything but the circle
  assert.deepEqual(t.ents().map((e) => e.id), [t.c]);
  t.drawing.undo();
  t.type("MOVE", "W", "-100,-100", "1100,600", "", "0,0", "0,100");
  assert.deepEqual(t.selection(), []);
  t.type("COPY", "P", "", "0,0", "5000,0", "");
  assert.match(t.log.join("\n"), /Select objects: P\n2 found, 2 total/);
  assert.equal(t.of("line").length, 4, "P gave the two lines MOVE used");
  t.drawing.undo();
  t.select([t.c]); t.type("MOVE", "0,0", "100,0");                 // selected before the command: it becomes Previous too
  assert.deepEqual(t.selection(), []);
  t.type("ERASE", "P", "");
  assert.equal(t.drawing.get(t.c), undefined);
  t.type("ERASE", "P");                                              // the circle is gone
  assert.match(t.log.at(-1), /no previous selection set/);
  t.eng.cancel();
});

test("ALL, L, Remove / Add, Undo, SIngle, Group, duplicates, ? and unknown words", () => {
  const t = three();
  t.type("ERASE", "ALL");
  assert.equal(t.log.at(-1), "3 found, 3 total");
  t.type("R");
  assert.equal(t.eng.prompt, "Remove objects:");
  t.type("L");
  assert.equal(t.log.at(-1), "1 found, 1 removed, 2 total");
  t.type("A", "L");
  assert.equal(t.eng.prompt, "Select objects:");
  assert.equal(t.log.at(-1), "1 found, 3 total");
  t.type("L");
  assert.equal(t.log.at(-1), "1 found (1 duplicate), 3 total");
  t.type("U", "U");
  assert.deepEqual(t.picked(), [t.l1, t.l2], "two steps back: ALL minus the circle");
  t.type("U", "U", "U");
  assert.match(t.log.at(-1), /Nothing to undo in this selection/);
  t.type("?");
  assert.match(t.log.at(-1), /Fence \(F\), WPolygon \(WP\), CPolygon \(CP\), Previous \(P\)/);
  t.type("BANANA");
  assert.match(t.log.at(-1), /"BANANA" is not a selection method/);
  t.eng.cancel();
  // SIngle: the first pick ends the selection
  t.type("ERASE", "SI", "L");
  assert.equal(t.drawing.get(t.c), undefined);
  assert.equal(t.eng.active, false);
  t.drawing.undo();
  // Group by name (any case); with PICKSTYLE 1 a fence on one member brings the group
  t.drawing.transact("group", (tx) => tx.set("groups.G1", { id: "G1", name: "DESK", desc: "", unnamed: false, ids: [t.l1, t.l2] }));
  t.type("ERASE", "G", "desk", "");
  assert.deepEqual(t.ents().map((e) => e.id), [t.c]);
  t.drawing.undo();
  t.type("ERASE", "G", "NOPE");
  assert.match(t.log.at(-1), /no group named "NOPE"/);
  t.type("F", "500,-100", "500,100", "");
  assert.equal(t.log.at(-1), "2 found, 2 total", "the fence crossed one line; its group came along");
  t.type("PICKSTYLE", "0");                                          // typed in the middle of ERASE: not a keyword → refused
  assert.match(t.log.at(-1), /not a selection method/);
  t.eng.cancel();
  t.type("PICKSTYLE", "0", "ERASE", "F", "500,-100", "500,100", "");
  assert.equal(t.log.at(-1), "1 found, 1 total", "PICKSTYLE 0: one by one");
  t.eng.cancel();
});

test("SELECT leaves the objects selected; picks on screen (pickObjects) add, Shift removes", () => {
  const t = three();
  t.type("SELECT");
  t.eng.pickObjects([t.l1, t.c]);
  assert.equal(t.log.at(-1), "2 found, 2 total");
  t.eng.pickObjects([t.c], { remove: true });
  assert.equal(t.log.at(-1), "1 found, 1 removed, 1 total");
  t.type("");
  assert.deepEqual(t.selection(), [t.l1]);
  assert.match(t.log.at(-1), /1 object\(s\) selected/);
  assert.deepEqual(t.eng.previous, [t.l1]);
});

// ------------------------------------------------------------------ SELECTSIMILAR
test("SELECTSIMILAR: same kind and (by default) same layer and block name; SELECTSIMILARMODE and SEttings change what is compared", () => {
  const t = setup();
  t.drawing.transact("layer", (tx) => tx.addLayer(newLayer("LP", "PARTITION")));
  const c1 = t.add({ type: "circle", c: { x: 0, y: 0 }, r: 100 });
  const c2 = t.add({ type: "circle", c: { x: 500, y: 0 }, r: 50, color: "#ff0000" });
  const c3 = t.add({ type: "circle", c: { x: 1000, y: 0 }, r: 50, layer: "LP" });
  const ln = t.add({ type: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 } });
  t.type("TEXT", "0,2000", "100", "0", "HALL", "", "TEXT", "0,2500", "100", "0", "BED", "");
  t.type("MTEXT", "0,4000", "H", "100", "1000,3500", "LIVING ROOM", "");
  t.type("DIMLINEAR", "0,0", "2400,0", "1200,-500", "DIMLINEAR", "0,0", "0,900", "-500,450", "DIMALIGNED", "0,0", "3000,4000", "-400,300");
  t.type("CIRCLE", "9000,0", "10", "BLOCK", "A", "9000,0", "L", "", "LINE", "9000,0", "9100,0", "", "BLOCK", "B", "9000,0", "L", "");
  t.type("INSERT", "A", "0,8000", "1", "0", "INSERT", "A", "500,8000", "1", "0", "INSERT", "B", "1000,8000", "1", "0");
  const ids = (type, f = () => true) => t.ents().filter((e) => e.type === type && f(e)).map((e) => e.id).sort();
  const run = (pick) => { t.select([pick]); t.type("SELECTSIMILAR"); return [...t.selection()].sort(); };
  assert.equal(getVar(t.eng.sysvars(), "SELECTSIMILARMODE").value, 130);
  assert.deepEqual(run(c1), [c1, c2].sort(), "circles on layer 0 (colour not compared by default)");
  assert.match(t.log.at(-1), /2 object\(s\) selected: .*compared on Layer, Name/);
  const [hall] = ids("text", (e) => e.value === "HALL"), [bed] = ids("text", (e) => e.value === "BED");
  assert.deepEqual(run(hall), [hall, bed].sort(), "single-line text only: the MText differs");
  const dims = t.of("dim");
  assert.deepEqual(run(dims[0].id), ids("dim", (e) => e.kind === "linear"), "the two linear dimensions, not the aligned one");
  const ins = t.of("insert");
  assert.deepEqual(run(ins[0].id), ids("insert", (e) => e.block === ins[0].block), "references of block A only");
  t.type("SELECTSIMILARMODE", "2");
  assert.deepEqual(run(ins[0].id), ids("insert"), "layer only: every block reference");
  t.type("SELECTSIMILARMODE", "0");
  assert.deepEqual(run(c1), [c1, c2, c3].sort(), "0: every circle");
  t.type("SELECTSIMILARMODE", "131");
  assert.deepEqual(run(c1), [c1], "colour + layer + name");
  // SEttings switch one property at a time (here colour off again), then the command asks for objects
  t.select([]);
  t.type("SELECTSIMILAR", "SE", "C", "");
  assert.equal(getVar(t.eng.sysvars(), "SELECTSIMILARMODE").value, 130);
  t.eng.submitSelection([ln]);
  assert.deepEqual(t.selection(), [ln]);
  t.type("SELECTSIMILARMODE", "300");
  assert.match(t.log.at(-1), /0 to 255/);
});

// ------------------------------------------------------------------ QSELECT
test("quickSelect: numbers in drawing units with = <> > <, choices, wildcards, Exclude, Append, from the current selection, errors", () => {
  const t = setup();
  t.drawing.transact("cm", (tx) => tx.set("settings.units.format", "cm"));
  t.drawing.transact("layer", (tx) => tx.addLayer(newLayer("LP", "PARTITION")));
  const a = t.add({ type: "line", a: { x: 0, y: 0 }, b: { x: 1000, y: 0 } });
  const b = t.add({ type: "line", a: { x: 0, y: 0 }, b: { x: 0, y: 2500 }, layer: "LP", lineweight: 0.3 });
  const c = t.add({ type: "line", a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, color: "#ff0000" });
  const r1 = t.add({ type: "circle", c: { x: 0, y: 0 }, r: 450 });
  const tx1 = t.add({ type: "text", p: { x: 0, y: 0 }, h: 100, rot: 0, value: "LIVING ROOM", hAlign: "left", vAlign: "baseline" });
  const tx2 = t.add({ type: "text", p: { x: 0, y: 500 }, h: 100, rot: 0, value: "BED 2", hAlign: "left", vAlign: "baseline" });
  const mt = t.add({ type: "text", p: { x: 0, y: 900 }, h: 100, rot: 0, value: "KITCHEN", hAlign: "left", vAlign: "top", width: 1000 });
  const op = t.add({ type: "polyline", pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], closed: false });
  const q = (o) => { const r = SL.quickSelect(t.drawing, o); return r.error ? r.error : [...r.ids].sort(); };
  // 200 cm = 2000 mm
  assert.deepEqual(q({ type: "line", prop: "length", op: ">", value: "200" }), [b, c].sort());
  assert.deepEqual(q({ type: "line", prop: "length", op: "<", value: "200" }), [a]);
  assert.deepEqual(q({ type: "line", prop: "length", op: "=", value: "100" }), [a], "100 cm = the 1000 mm line");
  assert.deepEqual(q({ type: "line", prop: "length", op: "<>", value: "100" }), [b, c].sort());
  assert.deepEqual(q({ type: "line", prop: "length", op: "=", value: "1000mm" }), [a], "a unit typed with the value wins");
  assert.deepEqual(q({ type: "circle", prop: "diameter", op: "=", value: "90" }), [r1]);
  assert.deepEqual(q({ type: "line", prop: "angle", op: "=", value: "90" }), [b]);
  assert.deepEqual(q({ type: "line", prop: "angle", op: "=", value: "360" }), [a, c].sort(), "0° and 360° are the same direction");
  // choices (any case), across all types (Multiple)
  assert.deepEqual(q({ prop: "layer", op: "=", value: "partition" }), [b]);
  assert.deepEqual(q({ prop: "color", op: "=", value: "#FF0000" }), [c]);
  assert.equal(q({ prop: "color", op: "=", value: "ByLayer" }).length, 7);
  assert.deepEqual(q({ type: "line", prop: "lineweight", op: "=", value: "0.30" }), [b], "0.30 = 0.3");
  // text and multiline text are separate types; wildcards
  assert.deepEqual(q({ type: "text", prop: "contents", op: "*", value: "*ROOM" }), [tx1]);
  assert.deepEqual(q({ type: "text", prop: "contents", op: "*", value: "BED #" }), [tx2]);
  assert.deepEqual(q({ type: "text", prop: "contents", op: "*", value: "~*ROOM" }), [tx2]);
  assert.deepEqual(q({ type: "mtext", prop: "contents", op: "=", value: "kitchen" }), [mt]);
  assert.deepEqual(SL.qsTypesIn(t.ents()).map((x) => `${x.label} ${x.count}`), ["Circle 1", "Line 3", "MText 1", "Polyline 1", "Text 2"]);
  // an open polyline has no area: it never matches, not even with <>
  assert.deepEqual(q({ type: "polyline", prop: "area", op: "<>", value: "1" }), []);
  assert.deepEqual(q({ type: "polyline", prop: "closed", op: "=", value: "No" }), [op]);
  // Exclude, Append, from the current selection, Select all
  assert.deepEqual(q({ type: "line", prop: "layer", op: "=", value: "PARTITION", include: false }), [a, c].sort());
  assert.deepEqual(q({ type: "circle", prop: "layer", op: "=", value: "0", append: true, current: [a] }), [a, r1].sort());
  assert.deepEqual(q({ from: [a, b, r1], type: "line", prop: "color", op: "all" }), [a, b].sort());
  // errors
  assert.match(q({ prop: "layer", op: ">", value: "PARTITION" }), /only be compared with = or <>/);
  assert.match(q({ type: "line", prop: "length", op: "*", value: "1*" }), /wildcard match works on text/);
  assert.match(q({ type: "line", prop: "length", op: "=", value: "banana" }), /not a valid|not a number|length/i);
  assert.match(q({ type: "line", prop: "length", op: "=", value: "" }), /Type a value/);
  assert.match(q({ type: "line", prop: "nosuch", op: "=", value: "1" }), /Choose a property/);
});

test("AutoCAD wildcards: * ? # @ . [..] [~..] ~ ` and commas", () => {
  const m = (p, s) => SL.wildcardRegex(p).test(s);
  assert.ok(m("A#", "A1") && !m("A#", "AB"));
  assert.ok(m("@@", "ab") && !m("@@", "a1"));
  assert.ok(m("A.B", "A-B") && !m("A.B", "AxB"));
  assert.ok(m("[AB]*", "BED") && !m("[AB]*", "CAT"));
  assert.ok(m("[~AB]*", "CAT") && !m("[~AB]*", "BED"));
  assert.ok(m("~*X", "ABC") && !m("~*X", "ABX"));
  assert.ok(m("A`*", "A*") && !m("A`*", "AB"));
  assert.ok(m("DOOR,WIN*", "WINDOW") && m("DOOR,WIN*", "door") && !m("DOOR,WIN*", "WALL"));
  assert.ok(m("?ED", "BED") && !m("?ED", "BRED"));
});
