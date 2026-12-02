// Mood Design Studio — editing commands, second set: GROUP / UNGROUP / GROUPEDIT (+ PICKSTYLE, DXF groups), MATCHPROP, ALIGN,
// PEDIT (convert, Close / Open, Join, Width, Edit vertex, Fit, Spline, Decurve, Reverse, Undo), OVERKILL and REVERSE.
// Expected values are worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine, matchProps } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as M from "../src/studio/core/modify.js";
import * as GR from "../src/studio/core/groups.js";
import { getVar } from "../src/studio/core/sysvars.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";
import { readDxf } from "../src/studio/io/dxf/read.js";
import { dxfToDocument } from "../src/studio/io/dxfImport.js";

const close = (a, b, eps = 1e-9, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const at = (p, x, y, eps = 1e-9, m = "") => { close(p.x, x, eps, `${m} x`); close(p.y, y, eps, `${m} y`); };

function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => drawing.doc.settings.units,
    view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; },
    clipboard: { get: () => [], base: () => null, set() {} }, host: () => {}, onLog: (l) => log.push(l),
  });
  eng.host.onSelectAllForCommand = () => eng.submitSelection(drawing.doc.order.filter((id) => drawing.isEditable(drawing.get(id))));
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const ents = () => drawing.doc.order.map((id) => drawing.get(id));
  const of = (t) => ents().filter((e) => e.type === t);
  const groups = () => GR.liveGroups(drawing.doc);
  return { drawing, eng, type, log, ents, of, groups, select: (ids) => { selection = ids; } };
}
const full = (e) => ({ id: "x", layer: "L0", color: null, linetype: null, lineweight: null, ...e });
/** Points along a polyline (arcs sampled), for "same curve" comparisons. */
const sample = (e, n = 64) => { const w = M.curveWalker(e); return Array.from({ length: n + 1 }, (_, i) => w.at((w.length * i) / n).point); };

// ------------------------------------------------------------------ groups
test("GROUP: named and unnamed groups, names checked, one undo step", () => {
  const t = setup();
  t.type("LINE", "0,0", "1000,0", "", "CIRCLE", "0,0", "100");
  t.type("GROUP", "N", "DESK", "D", "Office desk", "ALL");
  let g = t.groups();
  assert.equal(g.length, 1);
  assert.equal(g[0].name, "DESK"); assert.equal(g[0].desc, "Office desk"); assert.equal(g[0].unnamed, false);
  assert.deepEqual(g[0].ids, t.drawing.doc.order);
  t.type("GROUP", "N", "desk");                                   // names are compared without case
  assert.match(t.log.at(-1), /already exists/);
  t.type("A<B");
  assert.match(t.log.at(-1), /cannot start with \* or contain/);
  t.eng.cancel();
  t.type("GROUP", "L");                                           // unnamed
  g = t.groups();
  assert.equal(g.length, 2); assert.equal(g[1].name, "*A1"); assert.equal(g[1].unnamed, true);
  t.drawing.undo();
  assert.equal(t.groups().length, 1, "undo removes the group just made");
  t.drawing.undo();
  assert.equal(t.groups().length, 0);
});

test("group selection (PICKSTYLE): L brings the whole group; PICKSTYLE 0 picks one; 2 and 3 refused", () => {
  const t = setup();
  t.type("LINE", "0,0", "1000,0", "", "LINE", "0,500", "1000,500", "", "CIRCLE", "0,0", "100");
  const [l1, l2, c] = t.drawing.doc.order;
  t.type("GROUP", "N", "PAIR", "ALL");
  t.type("GROUPEDIT", "N", "PAIR", "R", "L");                        // GROUPEDIT Remove picks one by one: the circle leaves
  assert.deepEqual(t.groups()[0].ids, [l1, l2]);
  assert.deepEqual(GR.expandGroups(t.drawing.doc, [l2]), [l2, l1]);
  assert.deepEqual(GR.expandGroups(t.drawing.doc, [c]), [c]);
  let got = null;
  t.eng.host.onSelectIdsForCommand = (ids) => { got = ids; t.eng.submitSelection(ids); };
  t.type("ERASE", "L");                                              // last = the circle (not grouped)
  assert.deepEqual(got, [c]);
  t.drawing.undo();
  // make a group member the last object, then L takes its group
  t.drawing.transact("order", (tx) => tx.set("order", [c, l1, l2]));
  t.type("ERASE", "L");
  assert.deepEqual(got, [l2, l1], "L with PICKSTYLE 1 selects the group of the last object");
  t.drawing.undo();
  t.type("PICKSTYLE", "0");
  assert.equal(getVar(t.eng.sysvars(), "PICKSTYLE").value, 0);
  t.type("ERASE", "L");
  assert.deepEqual(got, [l2], "PICKSTYLE 0: one object");
  t.drawing.undo();
  t.type("PICKSTYLE", "2");
  assert.match(t.log.at(-1), /not built\. Use 0 or 1/);
});

test("groups follow their objects: erased members drop out, a saved drawing is repaired, COPY of a whole group makes an unnamed group", () => {
  const t = setup();
  t.type("LINE", "0,0", "1000,0", "", "LINE", "0,500", "1000,500", "");
  const [l1, l2] = t.drawing.doc.order;
  t.type("GROUP", "N", "PAIR", "ALL");
  t.select([l1]); t.type("ERASE");
  assert.deepEqual(GR.members(t.drawing.doc, t.groups()[0]), [l2]);
  t.drawing.undo();
  assert.deepEqual(GR.members(t.drawing.doc, t.groups()[0]), [l1, l2], "undo brings the member back into the group");
  // a stored drawing with a stale member and a broken group
  const raw = JSON.parse(JSON.stringify(t.drawing.doc));
  raw.groups.G1.ids.push("nope");
  raw.groups.BAD = { id: "BAD", name: "", ids: [] };
  const v = validateDocument(raw);
  assert.ok(v.ok);
  assert.deepEqual(Object.keys(v.doc.groups), ["G1"]);
  assert.deepEqual(v.doc.groups.G1.ids, [l1, l2]);
  // COPY both members: the copies form a new unnamed group
  t.select([l1, l2]);
  t.type("COPY", "0,0", "0,2000", "");
  const gs = t.groups();
  assert.equal(gs.length, 2);
  assert.equal(gs[1].unnamed, true);
  const copies = GR.members(t.drawing.doc, gs[1]).map((id) => t.drawing.get(id));
  assert.equal(copies.length, 2);
  at(copies[0].a, 0, 2000); at(copies[1].a, 0, 2500);
  // copying only one member makes no group
  t.select([l1]); t.type("COPY", "0,0", "0,4000", "");
  assert.equal(t.groups().length, 2);
});

test("UNGROUP (picked by name or by a pre-selection) and GROUPEDIT Add / Remove / Rename", () => {
  const t = setup();
  t.type("LINE", "0,0", "1000,0", "", "CIRCLE", "0,0", "100", "CIRCLE", "5000,0", "100");
  const [l, c1, c2] = t.drawing.doc.order;
  t.select([l, c1]); t.type("GROUP");
  assert.equal(t.groups()[0].name, "*A1");
  t.type("GROUPEDIT", "0,0", "REN", "TABLE");                    // picked by clicking a member (the circle's centre is not on it: line end)
  assert.equal(t.groups()[0].name, "TABLE"); assert.equal(t.groups()[0].unnamed, false);
  t.select([]);
  t.type("GROUPEDIT", "N", "TABLE", "A", "L");
  assert.deepEqual(t.groups()[0].ids, [l, c1, c2]);
  t.type("GROUPEDIT", "N", "TABLE", "A", "L");
  assert.match(t.log.at(-1), /already in the group/);
  t.select([c2]); t.type("UNGROUP");
  assert.equal(t.groups().length, 0, "a pre-selected member's group is dissolved");
  assert.equal(t.ents().length, 3, "the objects stay");
  t.drawing.undo();
  t.select([]);
  t.type("GROUPEDIT", "N", "TABLE", "R", "ALL");
  assert.equal(t.groups().length, 0);
  assert.match(t.log.at(-1), /was deleted/);
  t.drawing.undo();
  t.type("UNGROUP", "N", "NOSUCH");
  assert.match(t.log.at(-1), /no group named "NOSUCH"/);
  t.type("N", "TABLE");
  assert.equal(t.groups().length, 0);
});

test("DXF: groups go out as GROUP objects named in ACAD_GROUP (members carry reactors) and come back", () => {
  const t = setup();
  t.type("LINE", "0,0", "1000,0", "", "CIRCLE", "0,0", "100", "TEXT", "0,500", "100", "0", "NOTE", "");
  const [l, c] = t.drawing.doc.order;
  t.select([l, c]); t.type("GROUP");
  t.select([]); t.type("GROUP", "N", "LABEL", "D", "the note", "L");
  const { text, report } = documentToDxf(t.drawing.doc, { unit: "mm" });
  assert.equal(report.written.GROUP, 2);
  const lines = text.split(/\r?\n/);
  const val = (code, v) => lines.findIndex((x, i) => i % 2 === 0 && x.trim() === String(code) && lines[i + 1] === v);
  assert.ok(val(3, "LABEL") > 0 && val(3, "*A1") > 0, "both names in the group dictionary");
  assert.ok(val(0, "GROUP") > 0 && val(100, "AcDbGroup") > 0 && val(300, "the note") > 0);
  assert.equal(readDxf(text).groups.reduce((n, g) => n + g.handles.length, 0), 3, "3 member handles");
  assert.ok(lines.filter((x, i) => i % 2 === 1 && x === "{ACAD_REACTORS").length >= 5, "3 members + 2 groups carry reactors");
  const back = dxfToDocument(readDxf(text));
  assert.equal(back.report.imported.groups, 2);
  const gs = GR.liveGroups(back.doc);
  const named = gs.find((g) => g.name === "LABEL"), anon = gs.find((g) => g.unnamed);
  assert.equal(named.desc, "the note");
  assert.deepEqual(named.ids.map((id) => back.doc.entities[id].type), ["text"]);
  assert.deepEqual(anon.ids.map((id) => back.doc.entities[id].type).sort(), ["circle", "line"]);
  assert.ok(anon.name.startsWith("*A"));
});

// ------------------------------------------------------------------ MATCHPROP
test("matchProps: general properties always; text, dimension, hatch, polyline and leader settings only between the same kind", () => {
  const src = full({ type: "text", layer: "L3", color: "#ff0000", linetype: "dashed", lineweight: 0.5, p: { x: 0, y: 0 }, h: 250, value: "A", style: "ROMANS", wf: 0.8 });
  const dst = full({ type: "text", p: { x: 9, y: 9 }, h: 100, value: "B", rot: 1 });
  const out = matchProps(src, dst);
  assert.deepEqual({ layer: out.layer, color: out.color, linetype: out.linetype, lineweight: out.lineweight, h: out.h, style: out.style, wf: out.wf, value: out.value, rot: out.rot, p: out.p },
    { layer: "L3", color: "#ff0000", linetype: "dashed", lineweight: 0.5, h: 250, style: "ROMANS", wf: 0.8, value: "B", rot: 1, p: { x: 9, y: 9 } });
  const line = matchProps(src, full({ type: "line", a: { x: 0, y: 0 }, b: { x: 1, y: 0 } }));
  assert.equal(line.color, "#ff0000"); assert.equal(line.h, undefined, "a line takes no text height");
  const off = matchProps(src, dst, { color: false, layer: true, linetype: true, lineweight: true, text: false });
  assert.equal(off.color, null); assert.equal(off.h, 100);
  const h1 = full({ type: "hatch", loops: [[{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }]], pattern: "ANSI37", scale: 5, angle: 1 });
  const h2 = matchProps(h1, full({ type: "hatch", loops: [[{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 6, y: 6 }]], pattern: "SOLID", scale: 1 }));
  assert.deepEqual([h2.pattern, h2.scale, h2.angle, h2.loops[0][0].x], ["ANSI37", 5, 1, 5]);
  const p2 = matchProps(full({ type: "polyline", pts: [], w: 30 }), full({ type: "polyline", pts: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }));
  assert.equal(p2.w, 30);
  const d2 = matchProps(full({ type: "dim", h: 200, arrow: "tick", as: 50, exe: 20, exo: 10, fmt: { prec: 1 } }), full({ type: "dim", h: 100, text: "<>" }));
  assert.deepEqual([d2.h, d2.arrow, d2.as, d2.exe, d2.exo, d2.fmt.prec, d2.text], [200, "tick", 50, 20, 10, 1, "<>"]);
});

test("MATCHPROP: source, destinations (several picks), Settings switch one off, one undo step per pick", () => {
  const t = setup();
  t.type("SETVAR", "CECOLOR", "1", "LINE", "0,0", "1000,0", "", "SETVAR", "CECOLOR", "BYLAYER");
  t.type("LINE", "0,500", "1000,500", "", "CIRCLE", "3000,0", "100");
  const [src, l2, c] = t.drawing.doc.order.map((id) => t.drawing.get(id));
  t.type("MATCHPROP", "500,0");                                        // pick the source on the line
  assert.match(t.log.join("\n"), /Current active settings: Color, Layer, Ltype, Lweight, Text, Dim, Hatch, Polyline, Leader/);
  t.type("L");                                                         // the circle
  assert.equal(t.drawing.get(c.id).color, src.color);
  t.type("S", "C", "");                                                // colour off
  assert.match(t.log.join("\n"), /Current active settings: Layer, Ltype/);
  t.eng.submitSelection([l2.id]);
  assert.equal(t.drawing.get(l2.id).color ?? null, null, "colour not copied while switched off");
  t.type("");
  assert.equal(t.eng.active, false);
  t.drawing.undo();
  assert.equal(t.drawing.get(c.id).color ?? null, null, "one undo takes back the circle's change (the line had nothing to change)");
  t.type("MATCHPROP", "500,0", "S", "C", "");                          // settings are remembered: switch colour back on
  t.type("");
});

// ------------------------------------------------------------------ ALIGN
test("alignMatrix and ALIGN: one pair moves, two pairs move and turn, Yes also scales", () => {
  at(G.mApply(M.alignMatrix({ x: 0, y: 0 }, { x: 10, y: 5 }), { x: 1, y: 1 }), 11, 6);
  const m = M.alignMatrix({ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 1000, y: 0 }, { x: 100, y: 600 }, false);
  at(G.mApply(m, { x: 1000, y: 0 }), 100, 1100, 1e-9, "turned 90°, length kept");
  const k = M.alignMatrix({ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 1000, y: 0 }, { x: 100, y: 600 }, true);
  at(G.mApply(k, { x: 1000, y: 0 }), 100, 600, 1e-9, "scaled to the destination length");
  assert.equal(M.alignMatrix({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 0 }, { x: 5, y: 5 }), null);
  const t = setup();
  t.type("LINE", "0,0", "1000,0", "", "CIRCLE", "500,0", "100");
  t.type("ALIGN", "ALL", "0,0", "100,100", "1000,0", "100,600", "1,1");
  assert.match(t.log.at(-1), /only matters in 3D/);
  t.type("N");
  const [l, c] = t.ents();
  assert.deepEqual([l.a, l.b, c.c], [{ x: 100, y: 100 }, { x: 100, y: 1100 }, { x: 100, y: 600 }], "a quarter turn is exact"); close(c.r, 100);
  t.drawing.undo();
  t.type("ALIGN", "ALL", "0,0", "100,100", "1000,0", "100,600", "", "Y");
  const [l2, c2] = t.ents();
  at(l2.b, 100, 600); at(c2.c, 100, 350); close(c2.r, 50);
  assert.match(t.log.at(-1), /scaled by 0\.5/);
  t.drawing.undo();
  t.type("ALIGN", "ALL", "0,0", "-500,0", "");
  at(t.ents()[0].a, -500, 0); at(t.ents()[0].b, 500, 0);
});

// ------------------------------------------------------------------ REVERSE
test("REVERSE: lines, polylines with arcs and splines run the other way along the same curve; others are left", () => {
  const pl = full({ type: "polyline", pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }], b: [0.4, -0.3, 0] });
  const r = M.reverseEntity(pl);
  assert.deepEqual(r.pts, [{ x: 1000, y: 1000 }, { x: 1000, y: 0 }, { x: 0, y: 0 }]);
  assert.deepEqual(r.b, [0.3, -0.4, 0]);
  const a = sample(pl), b = sample(r).reverse();
  a.forEach((p, i) => at(p, b[i].x, b[i].y, 1e-6, `point ${i}`));
  const sp = full({ type: "spline", deg: 3, ctrl: [{ x: 0, y: 0 }, { x: 100, y: 300 }, { x: 400, y: -100 }, { x: 600, y: 200 }, { x: 900, y: 0 }], knots: [0, 0, 0, 0, 0.4, 1, 1, 1, 1] });
  const rs = M.reverseEntity(sp);
  assert.ok(E.isValid(rs));
  const P = E.curvePoints(sp), Q = E.curvePoints(rs);
  at(Q[0], 900, 0); at(Q.at(-1), 0, 0);
  // same curve: a point at the middle parameter of one lies on the other
  const mid = P[Math.floor(P.length / 2)];
  assert.ok(Math.min(...Q.map((q) => G.dist(q, mid))) < 2, "same shape");
  const t = setup();
  t.type("LINE", "0,0", "1000,0", "", "CIRCLE", "0,0", "50");
  t.type("REVERSE", "ALL");
  at(t.ents()[0].a, 1000, 0);
  assert.match(t.log.at(-1), /Reversed 1 object\(s\)\. 1 other object/);
});

// ------------------------------------------------------------------ PEDIT
test("PEDIT turns a line or an arc into a polyline (same id, same look), then Close / Width / Open; Undo steps back", () => {
  const t = setup();
  t.type("SETVAR", "CECOLOR", "3", "LINE", "0,0", "1000,0", "");
  const id = t.drawing.doc.order[0], green = t.drawing.get(id).color;
  assert.ok(green);
  t.type("PEDIT", "500,0");
  assert.match(t.eng.prompt, /not a polyline\. Do you want to turn it into one\?/);
  t.type("");                                                          // default Yes
  let p = t.drawing.get(id);
  assert.equal(p.type, "polyline"); assert.equal(p.color, green); assert.deepEqual(p.pts, [{ x: 0, y: 0 }, { x: 1000, y: 0 }]);
  t.type("C");
  assert.match(t.log.at(-1), /three points/, "two straight points cannot close");
  t.type("W", "25");
  close(t.drawing.get(id).w, 25);
  t.type("U");
  assert.equal(t.drawing.get(id).w, undefined, "Undo takes back the width");
  t.type("U");
  assert.equal(t.drawing.get(id).type, "line", "and then the conversion (PEDIT ends: nothing is a polyline any more)");
  assert.equal(t.eng.active, false);
  // an arc keeps its exact shape
  t.type("ARC", "1000,0", "0,1000", "-1000,0");
  const arcId = t.drawing.doc.order.at(-1);
  t.type("PEDITACCEPT", "1", "PEDIT", "0,1000");
  p = t.drawing.get(arcId);
  assert.equal(p.type, "polyline");
  close(p.b[0], 1, 1e-12, "half circle = bulge 1");
  at(sample(p, 2)[1], 0, 1000, 1e-6);
  t.type("C");
  assert.equal(t.drawing.get(arcId).closed, true);
  t.type("O", "");
  assert.equal(t.drawing.get(arcId).closed, false);
});

test("PEDIT Fit: a square becomes its circumscribed circle exactly (two arcs per side); Decurve gives the corners back, also after MOVE", () => {
  const sq = full({ type: "polyline", pts: [{ x: 1000, y: 0 }, { x: 0, y: 1000 }, { x: -1000, y: 0 }, { x: 0, y: -1000 }], closed: true });
  const f = M.fitPolyline(sq);
  assert.equal(f.pts.length, 8);
  for (const p of f.pts) close(Math.hypot(p.x, p.y), 1000, 1e-9, "every vertex on the circle");
  for (const b of f.b) close(b, Math.tan(Math.PI / 16), 1e-12, "each arc sweeps 45°");
  close(E.entityArea(f), Math.PI * 1e6, 1e-3, "area of the circle");
  assert.ok(M.curvedFrom(f));
  const back = M.decurve(f);
  assert.equal(back.restored, true);
  assert.deepEqual(back.e.pts, sq.pts); assert.equal(back.e.b, undefined); assert.equal(back.e.frame, undefined);
  // open polyline: passes through every vertex, smooth at every joint
  const op = full({ type: "polyline", pts: [{ x: 0, y: 0 }, { x: 1000, y: 500 }, { x: 2000, y: 0 }, { x: 3000, y: 800 }] });
  const fo = M.fitPolyline(op);
  for (const v of op.pts) assert.ok(fo.pts.some((p) => G.dist(p, v) < 1e-9), "goes through every original vertex");
  const w = M.curveWalker(fo), L = w.length;
  for (let s = 50; s < L - 50; s += 50) {
    const a = w.at(s - 1e-4).angle, b = w.at(s + 1e-4).angle;
    assert.ok(Math.abs(G.normAngle(a - b + Math.PI) - Math.PI) < 1e-3, `smooth at ${s}`);
  }
  // through the engine; MOVE keeps the frame with the curve
  const t = setup();
  t.type("PLINE", "1000,0", "0,1000", "-1000,0", "0,-1000", "C");
  const id = t.drawing.doc.order[0];
  t.type("PEDIT", "500,500", "F", "");
  assert.equal(t.drawing.get(id).pts.length, 8);
  t.type("MOVE", "ALL", "0,0", "5000,0");
  t.type("PEDIT", "5000,1000", "D", "");
  assert.deepEqual(t.drawing.get(id).pts, [{ x: 6000, y: 0 }, { x: 5000, y: 1000 }, { x: 4000, y: 0 }, { x: 5000, y: -1000 }]);
  assert.match(t.log.join("\n"), /1 curve\(s\) returned to their corners/);
  // a grip edit after Fit: Decurve can only straighten
  t.type("PEDIT", "6000,0", "F", "");
  const fitted = t.drawing.get(id);
  t.drawing.transact("grip", (tx) => tx.update(E.moveGrip(fitted, 1, { x: 5100, y: 1100 })));
  t.type("PEDIT", "6000,0", "D", "");
  assert.equal(t.drawing.get(id).pts.length, 8); assert.equal(t.drawing.get(id).b, undefined);
  assert.match(t.log.join("\n"), /1 polyline\(s\) with arcs made straight/);
});

test("PEDIT Spline: a cubic B-spline on the vertices, 8 pieces per segment; Close / Open curve the frame again; Decurve", () => {
  const tri = full({ type: "polyline", pts: [{ x: 0, y: 0 }, { x: 1000, y: 1000 }, { x: 2000, y: 0 }] });
  const s = M.splinePolyline(tri);
  assert.equal(s.pts.length, 17);
  at(s.pts[0], 0, 0); at(s.pts[16], 2000, 0);
  at(s.pts[8], 1000, 500, 1e-9, "quadratic (3 points): the middle is ¼ P0 + ½ P1 + ¼ P2");
  assert.equal(M.splinePolyline({ ...tri, pts: tri.pts.slice(0, 2) }).error !== undefined, true);
  const sq = full({ type: "polyline", pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }], closed: true });
  const cs = M.splinePolyline(sq);
  assert.equal(cs.pts.length, 32); assert.equal(cs.closed, true);
  // uniform cubic B-spline of a square: at a knot the point is (P[i-1] + 4 P[i] + P[i+1]) / 6
  const knots = cs.pts.filter((_, i) => i % 8 === 0);
  at(knots[0], 5000 / 6, 1000 / 6, 1e-9);
  const t = setup();
  t.type("PLINE", "0,0", "1000,1000", "2000,0", "");
  const id = t.drawing.doc.order[0];
  t.type("PEDIT", "0,0", "S", "C");
  const closed = t.drawing.get(id);
  assert.equal(closed.closed, true); assert.equal(closed.pts.length, 24, "the closed frame (3 segments) is curved again");
  assert.ok(M.curvedFrom(closed));
  t.type("O", "D", "");
  assert.deepEqual(t.drawing.get(id).pts, [{ x: 0, y: 0 }, { x: 1000, y: 1000 }, { x: 2000, y: 0 }]);
  assert.equal(t.drawing.get(id).closed, false);
});

test("PEDIT Join: lines and arcs that touch join the polyline; Multiple with a fuzz distance bridges small gaps", () => {
  const t = setup();
  t.type("PLINE", "0,0", "1000,0", "", "LINE", "1000,0", "1000,1000", "", "ARC", "1000,1000", "500,1500", "0,1000");
  t.type("PEDIT", "500,0", "J", "ALL", "");
  const p = t.of("polyline");
  assert.equal(p.length, 1); assert.equal(t.ents().length, 1);
  assert.equal(p[0].pts.length, 4);
  at(p[0].pts[3], 0, 1000, 1e-9);
  close(p[0].b[2], 1, 1e-9, "the half-circle arc kept as a bulge");
  const t2 = setup();
  t2.type("LINE", "0,0", "1000,0", "", "LINE", "1005,0", "2000,0", "");
  t2.type("PEDIT", "M", "ALL", "Y", "J", "10", "");
  const q = t2.of("polyline");
  assert.equal(q.length, 1);
  assert.deepEqual(q[0].pts, [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1005, y: 0 }, { x: 2000, y: 0 }], "a 5 mm bridge segment (AutoCAD's Add)");
  const t3 = setup();
  t3.type("LINE", "0,0", "1000,0", "", "LINE", "1005,0", "2000,0", "");
  t3.type("PEDIT", "M", "ALL", "Y", "J", "1", "");
  assert.match(t3.log.join("\n"), /None of the selected objects meet end to end/);
});

test("PEDIT Edit vertex: Next / Previous, Insert, Move, Straighten, Break (open and closed)", () => {
  const t = setup();
  t.type("PLINE", "0,0", "1000,0", "2000,0", "3000,0", "");
  const id = t.drawing.doc.order[0];
  t.type("PEDIT", "500,0", "E");
  assert.match(t.eng.prompt, /^Vertex 1 of 4/);
  t.type("N", "", "P");                                                 // Enter = Next
  assert.match(t.eng.prompt, /^Vertex 2 of 4/);
  t.type("I", "1500,500");
  assert.deepEqual(t.drawing.get(id).pts.map((p) => [p.x, p.y]), [[0, 0], [1000, 0], [1500, 500], [2000, 0], [3000, 0]]);
  assert.match(t.eng.prompt, /^Vertex 3 of 5/, "the marker moves to the new vertex");
  t.type("M", "1500,800");
  at(t.drawing.get(id).pts[2], 1500, 800);
  t.type("P", "S", "N", "N", "G");                                    // straighten from vertex 2 to 4: vertex 3 goes
  assert.deepEqual(t.drawing.get(id).pts.map((p) => [p.x, p.y]), [[0, 0], [1000, 0], [2000, 0], [3000, 0]]);
  t.type("N", "B", "G");                                               // break at vertex 3 (2000,0): two polylines
  const ps = t.of("polyline");
  assert.equal(ps.length, 2);
  assert.deepEqual(ps[0].pts.map((p) => [p.x, p.y]), [[0, 0], [1000, 0], [2000, 0]]);
  assert.deepEqual(ps[1].pts.map((p) => [p.x, p.y]), [[2000, 0], [3000, 0]]);
  t.type("X", "");
  // closed: Break at one vertex opens it there
  const c = setup();
  c.type("RECTANG", "0,0", "1000,1000");
  const cid = c.drawing.doc.order[0];
  c.type("PEDIT", "500,0", "E", "N", "N", "B", "G", "X", "");
  const o = c.drawing.get(cid);
  assert.equal(o.closed, false);
  assert.equal(o.pts.length, 5);
  assert.deepEqual(o.pts[0], o.pts[4], "opened at the third corner: starts and ends there");
  close(E.entityLength(o), 4000, 1e-9);
});

// ------------------------------------------------------------------ OVERKILL
test("OVERKILL: duplicates of every kind (reversed lines and polylines, a rotated closed polyline), properties respected unless ignored", () => {
  const L = (a, b, extra = {}) => full({ type: "line", a, b, ...extra });
  const ents = [
    { ...L({ x: 0, y: 0 }, { x: 1000, y: 0 }), id: "a" },
    { ...L({ x: 1000, y: 0 }, { x: 0, y: 1e-7 }), id: "b" },                           // reversed, within the tolerance
    { ...L({ x: 0, y: 0 }, { x: 1000, y: 0 }, { color: "#ff0000" }), id: "c" },         // other colour: kept
    { ...full({ type: "circle", c: { x: 0, y: 0 }, r: 50 }), id: "d" }, { ...full({ type: "circle", c: { x: 0, y: 0 }, r: 50 }), id: "e" },
    { ...full({ type: "text", p: { x: 0, y: 0 }, h: 100, value: "A" }), id: "f" }, { ...full({ type: "text", p: { x: 0, y: 0 }, h: 100, value: "B" }), id: "g" },
    { ...full({ type: "polyline", closed: true, pts: [{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 500, y: 500 }] }), id: "h" },
    { ...full({ type: "polyline", closed: true, pts: [{ x: 500, y: 500 }, { x: 500, y: 0 }, { x: 0, y: 0 }] }), id: "i" },  // reversed + rotated
  ];
  const r = M.overkill(ents, { polylines: false });
  assert.deepEqual(r.remove.sort(), ["b", "e", "i"]);
  assert.equal(r.stats.duplicates, 3);
  const r2 = M.overkill(ents, { ignore: ["color"], polylines: false });
  assert.ok(r2.remove.includes("c"), "colour ignored: the red line is a duplicate too");
  const r3 = M.overkill(ents, { tol: 1e-9, polylines: false });
  assert.ok(!r3.remove.includes("b"), "a tighter tolerance keeps the nearly equal line");
});

test("OVERKILL: lines on one line — contained ones go, partial overlaps merge, end-to-end only when asked; arcs of one circle", () => {
  const L = (id, x0, x1, y = 0) => full({ id, type: "line", a: { x: x0, y }, b: { x: x1, y } });
  const lines = [L("a", 0, 1000), L("b", 200, 400), L("c", 800, 1500), L("d", 1500, 2000), L("e", 0, 1000, 10)];
  let r = M.overkill(lines, {});
  assert.deepEqual(r.remove.sort(), ["b", "c"]);
  assert.equal(r.update.length, 1); at(r.update[0].a, 0, 0); at(r.update[0].b, 1500, 0);
  r = M.overkill(lines, { endToEnd: true });
  assert.deepEqual(r.remove.sort(), ["b", "c", "d"]); at(r.update[0].b, 2000, 0);
  r = M.overkill(lines, { overlap: false });
  assert.deepEqual(r.remove, ["b"], "without partial overlaps only the contained line goes");
  // a sloped pair (same line, opposite directions)
  const s = [full({ id: "p", type: "line", a: { x: 0, y: 0 }, b: { x: 300, y: 400 } }), full({ id: "q", type: "line", a: { x: 600, y: 800 }, b: { x: 150, y: 200 } })];
  r = M.overkill(s, {});
  assert.deepEqual(r.remove, ["q"]); at(r.update[0].b, 600, 800, 1e-9);
  // arcs
  const A = (id, a0, a1) => full({ id, type: "arc", c: { x: 0, y: 0 }, r: 100, a0, a1 });
  r = M.overkill([A("x", 0, Math.PI / 2), A("y", Math.PI / 4, Math.PI)], {});
  assert.deepEqual(r.remove, ["y"]); close(r.update[0].a1, Math.PI);
  r = M.overkill([A("x", 0, Math.PI), A("y", Math.PI / 2, 3 * Math.PI / 2), A("z", Math.PI, 2.1 * Math.PI)], {});
  assert.equal(r.add.length, 1); assert.equal(r.add[0].type, "circle"); assert.deepEqual(r.remove.sort(), ["x", "y", "z"]);
  r = M.overkill([A("x", 0, 1), full({ id: "c", type: "circle", c: { x: 0, y: 0 }, r: 100 })], {});
  assert.deepEqual(r.remove, ["x"], "an arc on a circle goes");
});

test("OVERKILL: polyline segments optimized (repeated vertices, straight runs); through the engine in one undo step", () => {
  const p = full({ type: "polyline", pts: [{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 500, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }] });
  const o = M.optimizePolyline(p, 1e-6);
  assert.deepEqual(o.pts, [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }]);
  assert.equal(M.optimizePolyline(o, 1e-6), null);
  const arcRun = full({ type: "polyline", pts: [{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 1000, y: 0 }], b: [0.5, 0, 0] });
  assert.equal(M.optimizePolyline(arcRun, 1e-6), null, "a vertex next to an arc stays");
  const t = setup();
  t.type("LINE", "0,0", "1000,0", "", "LINE", "0,0", "1000,0", "", "LINE", "500,0", "1500,0", "", "CIRCLE", "0,0", "100", "CIRCLE", "0,0", "100");
  t.type("PLINE", "0,500", "500,500", "1000,500", "");
  t.type("OVERKILL", "ALL", "O", "0.001", "");
  assert.match(t.log.at(-1), /2 duplicate\(s\) deleted, 1 overlapping object\(s\) merged, 1 polyline vertex\/vertices removed/);
  assert.equal(t.of("line").length, 1); assert.equal(t.of("circle").length, 1); assert.equal(t.of("polyline")[0].pts.length, 2);
  t.drawing.undo();
  assert.equal(t.ents().length, 6, "one undo brings everything back");
  t.type("LINE", "5000,0", "6000,0", "", "OVERKILL", "L", "");
  assert.match(t.log.at(-1), /No duplicates or overlaps found/);
});

test("Enter at a Select objects prompt ends the selection even without a screen (headless engines)", () => {
  const t = setup();
  t.type("LINE", "0,0", "1000,0", "", "ERASE");
  assert.equal(t.eng.active, true);
  t.type("");
  assert.equal(t.eng.active, false);
  assert.equal(t.ents().length, 1);
});
