// Mood Design Studio — Phase 3 batch 3: blocks (create, insert, redefine, nesting, cycle check, attributes, clipboard),
// polar tracking, object snap tracking, perpendicular / tangent / insertion snaps. Expected values worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine, findBoundary } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as M from "../src/studio/core/modify.js";
import { findSnap, trackPoint } from "../src/studio/core/snap.js";

const close = (a, b, eps = 1e-6, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const closePt = (p, q, eps = 1e-6) => { close(p.x, q.x, eps, "x"); close(p.y, q.y, eps, "y"); };
const base = { layer: "L0", color: null };
let CLIP = [], CLIPB = [];
function setup(doc = createDocument()) {
  const drawing = new Drawing(doc);
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; },
    clipboard: { get: () => CLIP, blocks: () => CLIPB, set: (i, b = []) => { CLIP = JSON.parse(JSON.stringify(i)); CLIPB = JSON.parse(JSON.stringify(b)); } },
    host: () => {}, onLog: (l) => log.push(l),
  });
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const add = (...ents) => drawing.transact("seed", (tx) => ents.map((e) => tx.add({ ...e, id: undefined })));
  const sel = (ids) => { selection = ids; };
  return { drawing, eng, type, log, add, sel };
}
const all = (d) => d.doc.order.map((id) => d.get(id));
const inserts = (d) => all(d).filter((e) => e.type === "insert");
const square = (x, y, w) => ({ type: "polyline", ...base, pts: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + w }, { x, y: y + w }], closed: true });
/** A 600 x 600 "chair" block made from a square and a circle, base point 0,0. */
function chair(t) {
  t.add(square(0, 0, 600), { type: "circle", ...base, c: { x: 300, y: 300 }, r: 100 });
  t.sel(t.drawing.doc.order.slice());
  t.type("B", "CHAIR", "0,0");
  return E.getBlock(inserts(t.drawing)[0].block);
}

test("BLOCK turns the selection into one block copy; INSERT places scaled and rotated copies", () => {
  const t = setup();
  const def = chair(t);
  assert.equal(def.name, "CHAIR"); assert.equal(def.ents.length, 2);
  assert.equal(all(t.drawing).length, 1);                                // the two objects became one block copy
  // insert at 1000,0, scale 2, rotation 90°: local (600,0) -> ×2 (1200,0) -> rotate 90° (0,1200) -> +1000,0 = (1000,1200)
  t.type("I", "CHAIR", "1000,0", "2", "90");
  const ins = inserts(t.drawing)[1];
  const kids = E.insertChildren(ins);
  closePt(kids[0].pts[1], { x: 1000, y: 1200 });
  closePt(kids[1].c, { x: 400, y: 600 });                                 // circle centre (300,300) -> (600,600) -> (-600,600) -> (400,600)
  close(kids[1].r, 200);
  const b = E.bbox(ins); close(b.minX, -200); close(b.maxX, 1000); close(b.minY, 0); close(b.maxY, 1200);
});

test("redefining a block changes every copy; one undo brings the old shape back", () => {
  const t = setup();
  chair(t);
  t.type("I", "CHAIR", "2000,0", "", "");
  const second = inserts(t.drawing)[1];
  close(E.bbox(second).maxX, 2600);
  // new CHAIR: an 800 wide square, same base point
  t.add(square(0, 2000, 800));
  t.sel([all(t.drawing).at(-1).id]);
  t.type("B", "CHAIR", "Y", "0,2000");
  assert.ok(t.log.some((l) => l.includes('Block "CHAIR" redefined') && l.includes("2 other copies updated")), t.log.join("\n"));
  close(t.drawing.bbox(second.id).maxX, 2800);                            // the untouched copy at 2000,0 is now 800 wide
  t.drawing.undo();
  close(t.drawing.bbox(second.id).maxX, 2600);
});

test("a block cannot contain itself, even through another block", () => {
  const t = setup();
  chair(t);
  // TABLE contains a CHAIR copy
  t.sel([inserts(t.drawing)[0].id]);
  t.type("B", "TABLE", "0,0");
  // redefining CHAIR with the TABLE copy inside would loop
  t.sel([inserts(t.drawing)[0].id]);
  t.type("B", "CHAIR", "Y", "0,0");
  assert.ok(t.log.includes("A block cannot contain itself."), t.log.join("\n"));
  assert.equal(E.getBlock(inserts(t.drawing)[0].block).name, "TABLE");
});

test("attributes: ATTDEF inside a block, values asked on INSERT, shown as text, changed with ATTEDIT", () => {
  const t = setup();
  t.add(square(0, 0, 1000));
  t.type("ATT", "room", "Room name", "ROOM", "100,500", "100");
  t.sel(t.drawing.doc.order.slice());
  t.type("B", "ROOMTAG", "0,0");
  t.type("I", "ROOMTAG", "5000,0", "", "", "MASTER BEDROOM");
  const ins = inserts(t.drawing)[1];
  assert.equal(ins.attrs.ROOM, "MASTER BEDROOM");
  const txt = E.insertChildren(ins).find((c) => c.type === "text");
  assert.equal(txt.value, "MASTER BEDROOM"); closePt(txt.p, { x: 5100, y: 500 });
  t.type("ATE", "5000,200", "KITCHEN");
  assert.equal(t.drawing.get(ins.id).attrs.ROOM, "KITCHEN");
  // the block made in place keeps the default value
  assert.equal(inserts(t.drawing)[0].attrs.ROOM, "ROOM");
});

test("mirror, explode and snaps of a block copy", () => {
  const t = setup();
  chair(t);
  const ins = inserts(t.drawing)[0];
  // mirror about the y axis: local (600,0) -> (-600,0)
  const m = E.transform(ins, G.mMirror({ x: 0, y: 0 }, { x: 0, y: 1 }));
  assert.equal(m.flip, true);
  closePt(E.insertChildren({ ...m, id: "m" })[0].pts[1], { x: -600, y: 0 });
  // explode gives the parts back in drawing coordinates
  const parts = M.explode(m);
  assert.equal(parts.length, 2); closePt(parts[1].c, { x: -300, y: 300 });
  // snaps: the insertion point and the corners inside the block
  const sn = findSnap(t.drawing, { x: 601, y: 599 }, { tol: 5 });
  assert.equal(sn.type, "endpoint"); closePt(sn.point, { x: 600, y: 600 });
  assert.ok(E.snapPoints(ins).some((s) => s.type === "insertion" && G.samePoint(s.point, { x: 0, y: 0 })));
});

test("blocks save and load; nested blocks; an undone block leaves nothing unreadable", () => {
  const t = setup();
  chair(t);
  t.sel([inserts(t.drawing)[0].id]);
  t.type("B", "SET", "0,0");                                              // SET contains CHAIR
  t.type("I", "SET", "3000,0", "", "");
  const v = validateDocument(JSON.parse(JSON.stringify(t.drawing.toJSON())));
  assert.equal(v.ok, true); assert.equal(v.unreadableCount, 0);
  assert.equal(Object.keys(v.doc.blocks).length, 2);
  const nested = Object.values(v.doc.entities).find((e) => e.type === "insert" && e.p.x === 3000);
  close(E.bbox(nested).maxX, 3600);                                       // SET -> CHAIR -> square 0..600 moved to 3000
  t.drawing.undo(); t.drawing.undo();                                     // undo the insert and the SET block
  const v2 = validateDocument(JSON.parse(JSON.stringify(t.drawing.toJSON())));
  assert.equal(v2.unreadableCount, 0);
});

test("copy a block to another drawing: its definition comes along", () => {
  const a = setup();
  chair(a);
  a.sel([inserts(a.drawing)[0].id]);
  a.type("COPYCLIP");
  const b = setup();
  b.type("PASTECLIP", "5000,5000");
  const ins = inserts(b.drawing)[0];
  assert.ok(ins && b.drawing.doc.blocks[ins.block], "definition added to the second drawing");
  assert.equal(b.drawing.doc.blocks[ins.block].name, "CHAIR");
  close(E.bbox(ins).minX, 5000);
});

test("hatching a room leaves a furniture block out as an island", () => {
  const t = setup();
  chair(t);
  t.sel([inserts(t.drawing)[0].id]);
  t.type("M", "0,0", "1000,1000");                                         // the chair copy moves to 1000..1600
  t.add(square(0, 0, 3000));
  const r = findBoundary(t.drawing, { x: 200, y: 200 });
  // room, chair outline, and the chair's circle (inside the outline: filled again, AutoCAD's "Normal" island style)
  assert.equal(r.loops.length, 3);
  const area = E.entityArea({ id: "h", type: "hatch", ...base, loops: r.loops, pattern: "SOLID", scale: 1, angle: 0 });
  close(area, 9e6 - 360000 + Math.PI * 100 * 100, Math.PI * 1e4 * 0.001);   // 8,640,000 + 31,416 (circle within 0.1 %)
});

test("polar tracking and object snap tracking", () => {
  // polar 45°: from 0,0 the cursor at (1000,1010) lies near the 45° ray; projection t = (1000+1010)/√2 -> (1005,1005)
  let r = trackPoint({ raw: { x: 1000, y: 1010 }, base: { x: 0, y: 0 }, polarInc: Math.PI / 4, tol: 20 });
  closePt(r.point, { x: 1005, y: 1005 }); assert.equal(r.guides[0].kind, "polar");
  // too far from any 45° ray: nothing
  assert.equal(trackPoint({ raw: { x: 1000, y: 400 }, base: { x: 0, y: 0 }, polarInc: Math.PI / 4, tol: 20 }), null);
  // tracking: horizontal through an acquired endpoint
  r = trackPoint({ raw: { x: 1003, y: 805 }, acquired: [{ point: { x: 500, y: 800 }, type: "endpoint" }], tol: 10 });
  closePt(r.point, { x: 1003, y: 800 });
  // two acquired points: horizontal through A meets vertical through B at (1000,800)
  r = trackPoint({ raw: { x: 1004, y: 797 }, acquired: [{ point: { x: 500, y: 800 }, type: "endpoint" }, { point: { x: 1000, y: 300 }, type: "midpoint" }], tol: 10 });
  closePt(r.point, { x: 1000, y: 800 }); assert.equal(r.guides.length, 2);
  // polar 45° from 0,0 meets the horizontal through (0,1000) at (1000,1000)
  r = trackPoint({ raw: { x: 998, y: 1003 }, base: { x: 0, y: 0 }, polarInc: Math.PI / 4, acquired: [{ point: { x: 0, y: 1000 }, type: "endpoint" }], tol: 10 });
  closePt(r.point, { x: 1000, y: 1000 });
});

test("perpendicular and tangent snaps from the last point", () => {
  const t = setup();
  t.add({ type: "line", ...base, a: { x: 0, y: 0 }, b: { x: 1000, y: 0 } }, { type: "circle", ...base, c: { x: 3000, y: 0 }, r: 100 });
  const os = { perpendicular: true, tangent: true };
  // from (300,500) the foot of the perpendicular on y = 0 is (300,0)
  let s = findSnap(t.drawing, { x: 305, y: 2 }, { osnap: os, tol: 10, base: { x: 300, y: 500 } });
  assert.equal(s.type, "perpendicular"); closePt(s.point, { x: 300, y: 0 });
  // from (3200,0), 200 from the centre of r 100: tangent points at ±60° -> (3050, ±86.603)
  s = findSnap(t.drawing, { x: 3052, y: 85 }, { osnap: os, tol: 10, base: { x: 3200, y: 0 } });
  assert.equal(s.type, "tangent"); closePt(s.point, { x: 3050, y: 100 * Math.sin(Math.PI / 3) });
});
