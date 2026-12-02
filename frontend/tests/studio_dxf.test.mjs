// Mood Design Studio — DXF import and export (io/dxf/read.js, io/dxfImport.js, io/dxfExport.js).
// 1. A DXF written by hand here (group codes as in the AutoCAD DXF Reference) with expected values worked out by hand.
// 2. Round trip: a drawing made with Studio commands → DXF → read back: every object compared.
// 3. The written file's structure: unique handles, owners that exist, required tables, $HANDSEED.
// 4. Real company drawings (design-samples, never committed): DWG → Studio → DXF → Studio, counts and sizes compared.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readDxf, decodeDxf } from "../src/studio/io/dxf/read.js";
import { dxfToDocument, guessDxfUnits, affineEllipse } from "../src/studio/io/dxfImport.js";
import { documentToDxf, dxfString, colourCodes } from "../src/studio/io/dxfExport.js";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as C from "../src/studio/core/curves.js";

const close = (a, b, eps = 1e-9, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const closePt = (p, q, eps = 1e-9, m = "") => { close(p.x, q.x, eps, `${m} x`); close(p.y, q.y, eps, `${m} y`); };
const pairsOf = (x) => (Array.isArray(x) && x.length === 2 && typeof x[0] === "number" ? [x] : x.flatMap(pairsOf));
const dxf = (...groups) => pairsOf(groups).map(([c, v]) => `${String(c).padStart(3)}\n${v}`).join("\n") + "\n";
const ent = (type, ...g) => [[0, type], ...g];
const all = (doc) => doc.order.map((id) => doc.entities[id]);
const ofType = (doc, t) => all(doc).filter((e) => e.type === t);

// ------------------------------------------------------------------ 1. hand-written DXF
const SAMPLE = dxf(
  [[0, "SECTION"], [2, "HEADER"], [9, "$ACADVER"], [1, "AC1015"], [9, "$INSUNITS"], [70, 1], [9, "$DIMTXT"], [40, 0.18], [9, "$DIMSCALE"], [40, 10], [0, "ENDSEC"]],
  [[0, "SECTION"], [2, "TABLES"], [0, "TABLE"], [2, "LAYER"], [70, 2],
    [0, "LAYER"], [2, "0"], [70, 0], [62, 7], [6, "CONTINUOUS"],
    [0, "LAYER"], [2, "WALLS"], [70, 4], [62, -1], [6, "HIDDEN"], [370, 50],
    [0, "ENDTAB"], [0, "ENDSEC"]],
  [[0, "SECTION"], [2, "BLOCKS"],
    [0, "BLOCK"], [2, "CHAIR"], [70, 2], [10, 10], [20, 0], [30, 0], [3, "CHAIR"],
    [0, "CIRCLE"], [8, "0"], [10, 10], [20, 0], [40, 5],
    [0, "ATTDEF"], [8, "0"], [10, 10], [20, 10], [40, 2], [1, "OAK"], [3, "Material"], [2, "MAT"], [70, 0],
    [0, "ENDBLK"],
    [0, "BLOCK"], [2, "*D1"], [70, 1], [10, 0], [20, 0], [0, "LINE"], [8, "0"], [10, 0], [20, -5], [11, 100], [21, -5], [0, "ENDBLK"],
    [0, "ENDSEC"]],
  [[0, "SECTION"], [2, "ENTITIES"],
    ent("LINE", [5, "A1"], [8, "WALLS"], [10, 0], [20, 0], [30, 0], [11, 100], [21, 0], [31, 0]),
    ent("CIRCLE", [8, "0"], [62, 1], [10, 50], [20, 50], [40, 10]),
    ent("ARC", [8, "0"], [10, 0], [20, 0], [40, 10], [50, 0], [51, 90]),
    ent("ARC", [8, "0"], [10, 5], [20, 0], [40, 2], [50, 0], [51, 90], [210, 0], [220, 0], [230, -1]),       // upside down: mirrored in plan
    ent("LWPOLYLINE", [8, "0"], [90, 3], [70, 1], [10, 0], [20, 0], [10, 10], [20, 0], [42, 1], [10, 10], [20, 10]),
    ent("POLYLINE", [8, "0"], [66, 1], [70, 0]), ent("VERTEX", [8, "0"], [10, 0], [20, 20]), ent("VERTEX", [8, "0"], [10, 30], [20, 20]), ent("VERTEX", [8, "0"], [10, 30], [20, 40]), ent("SEQEND", [8, "0"]),
    ent("TEXT", [8, "0"], [10, 1], [20, 1], [40, 3], [1, "%%c25 PIPE"], [50, 90], [72, 1], [11, 5], [21, 5], [73, 2]),
    ent("MTEXT", [8, "0"], [10, 0], [20, 60], [40, 2.5], [41, 40], [71, 1], [3, "LIVING "], [1, "ROOM\\PFALSE {\\fArial;CEILING}"], [11, 1], [21, 0]),
    ent("ELLIPSE", [8, "0"], [10, 0], [20, 0], [11, 20], [21, 0], [40, 0.5], [41, 0], [42, Math.PI]),
    ent("ELLIPSE", [8, "0"], [10, 0], [20, 0], [11, 20], [21, 0], [40, 0.5], [41, 0], [42, Math.PI / 2], [210, 0], [220, 0], [230, -1]),
    ent("SPLINE", [8, "0"], [70, 8], [71, 3], [72, 8], [73, 4], [74, 0], [40, 0], [40, 0], [40, 0], [40, 0], [40, 1], [40, 1], [40, 1], [40, 1],
      [10, 0], [20, 0], [10, 10], [20, 10], [10, 20], [20, -10], [10, 30], [20, 0]),
    ent("INSERT", [8, "WALLS"], [66, 1], [2, "CHAIR"], [10, 200], [20, 100], [41, 2], [42, 2], [50, 90]),
    ent("ATTRIB", [8, "WALLS"], [10, 0], [20, 0], [40, 2], [1, "TEAK"], [2, "MAT"], [70, 0]), ent("SEQEND", [8, "WALLS"]),
    ent("INSERT", [8, "0"], [2, "CHAIR"], [10, 300], [20, 0], [41, -1], [42, 1]),                                // mirrored in X
    ent("INSERT", [8, "0"], [2, "CHAIR"], [10, 400], [20, 0], [41, 2], [42, 1]),                                 // uneven: exploded
    ent("INSERT", [8, "0"], [2, "CHAIR"], [10, 500], [20, 0], [70, 3], [71, 2], [44, 30], [45, 40]),             // MINSERT 3 × 2
    ent("HATCH", [8, "0"], [10, 0], [20, 0], [30, 0], [210, 0], [220, 0], [230, 1], [2, "ANSI31"], [70, 0], [71, 0], [91, 2],
      [92, 3], [72, 0], [73, 1], [93, 4], [10, 0], [20, 0], [10, 100], [20, 0], [10, 100], [20, 100], [10, 0], [20, 100], [97, 0],
      [92, 0], [93, 2], [72, 1], [10, 40], [20, 50], [11, 60], [21, 50], [72, 2], [10, 50], [20, 50], [40, 10], [50, 0], [51, 180], [73, 1], [97, 0],
      [75, 0], [76, 1], [52, 0], [41, 2], [77, 0], [78, 1], [53, 45], [43, 0], [44, 0], [45, -0.1767766952966369], [46, 0.1767766952966369], [79, 0], [98, 0]),
    ent("DIMENSION", [8, "0"], [2, "*D1"], [10, 100], [20, -5], [11, 50], [21, -4], [70, 32], [1, ""], [3, "STANDARD"], [13, 0], [23, 0], [14, 100], [24, 0], [50, 0]),
    ent("DIMENSION", [8, "0"], [2, "*D1"], [10, 50], [20, 50], [11, 70], [21, 60], [70, 36], [1, "R<> TYP"], [3, "STANDARD"], [15, 60], [25, 50], [42, 10]),
    ent("DIMENSION", [8, "0"], [2, "*D1"], [10, 0], [20, 0], [11, 0], [21, 0], [70, 38], [3, "STANDARD"]),            // ordinate: from the block
    ent("LEADER", [8, "0"], [3, "STANDARD"], [71, 1], [76, 3], [10, 0], [20, 0], [10, 10], [20, 10], [10, 20], [20, 10]),
    ent("POINT", [8, "0"], [10, 1], [20, 1]),
    ent("XLINE", [8, "0"], [10, 1], [20, 1], [11, 1], [21, 0]),
    ent("LINE", [8, "0"], [67, 1], [10, 0], [20, 0], [11, 1], [21, 1]),                                          // paper space
    [[0, "ENDSEC"]]],
  [[0, "EOF"]],
);

test("DXF read: header, layers, blocks, entities, polyline vertices and attributes gathered", () => {
  const d = readDxf(SAMPLE);
  assert.equal(d.version, "AC1015");
  assert.equal(d.header.$INSUNITS, 1);
  assert.equal(d.layers.get("WALLS").off, true); assert.equal(d.layers.get("WALLS").locked, true);
  assert.equal(d.blocks.get("CHAIR").entities.length, 2);
  const poly = d.entities.find((e) => e.type === "POLYLINE");
  assert.equal(poly.data.verts.length, 3);
  const ins = d.entities.find((e) => e.type === "INSERT");
  assert.equal(ins.data.attribs.length, 1); assert.equal(ins.data.attribs[0].data.text, "TEAK");
  assert.equal(d.entities.filter((e) => e.type === "VERTEX" || e.type === "SEQEND" || e.type === "ATTRIB").length, 0);
});

test("DXF import (inches): exact geometry in mm, objects kept as Studio objects, honest report", () => {
  const d = readDxf(SAMPLE);
  assert.deepEqual(guessDxfUnits(d), { code: 1, mmPerUnit: 25.4, reason: "set in the drawing" });
  const { doc, report } = dxfToDocument(d);
  const v = validateDocument(JSON.parse(JSON.stringify(doc)));
  assert.ok(v.ok, v.error); assert.equal(v.doc.unreadable.length, 0);
  assert.equal(doc.settings.units.format, "in");
  // line 100 in = 2540 mm on layer WALLS (off, locked, hidden, 0.5 mm)
  const line = ofType(doc, "line")[0];
  closePt(line.b, { x: 2540, y: 0 });
  const walls = doc.layers.find((l) => l.name === "WALLS");
  assert.equal(line.layer, walls.id); assert.equal(walls.visible, false); assert.equal(walls.locked, true); assert.equal(walls.linetype, "hidden"); assert.equal(walls.lineweight, 0.5);
  assert.equal(ofType(doc, "circle").find((c) => Math.abs(c.r - 254) < 1e-9).color, "#ff0000");
  // arcs: plain 0°→90°; the upside-down one (extrusion −Z) is mirrored: centre x −5 in, 90°→180°
  const arcs = ofType(doc, "arc");
  close(arcs[0].a1, Math.PI / 2);
  closePt(arcs[1].c, { x: -127, y: 0 }); close(arcs[1].a0, Math.PI / 2); close(arcs[1].a1, Math.PI);
  // LWPOLYLINE with a half-circle bulge kept as one polyline with b[]
  const lw = ofType(doc, "polyline").find((p) => p.b);
  assert.deepEqual(lw.b, [0, 1, 0]); assert.equal(lw.closed, true);
  close(E.entityLength(lw), (10 + 5 * Math.PI + Math.hypot(10, 10)) * 25.4, 1e-6);   // 10 + half circle r 5 + diagonal back
  // POLYLINE + VERTEX: 3 points, open
  const pl = ofType(doc, "polyline").find((p) => p.pts.length === 3 && !p.b && !p.fill);
  closePt(pl.pts[2], { x: 30 * 25.4, y: 40 * 25.4 });
  // TEXT: centre/middle aligned at the align point, 90°, %%c → Ø
  const txt = ofType(doc, "text").find((t) => t.value.startsWith("Ø"));
  assert.equal(txt.value, "Ø25 PIPE"); closePt(txt.p, { x: 127, y: 127 }); close(txt.rot, Math.PI / 2); assert.equal(txt.hAlign, "center"); assert.equal(txt.vAlign, "middle");
  // MTEXT: two lines, formatting removed, box width 40 in, top-left
  const mt = ofType(doc, "text").find((t) => t.value.startsWith("LIVING"));
  assert.equal(mt.value, "LIVING ROOM\nFALSE CEILING"); close(mt.width, 1016); assert.equal(mt.vAlign, "top");
  // ELLIPSE: half ellipse 0..π; the upside-down one runs the other way: π/2 .. π after mirroring in X
  const [el, elm] = ofType(doc, "ellipse");
  closePt(el.ax, { x: 508, y: 0 }); close(el.ratio, 0.5); close(el.t0, 0); close(el.t1, Math.PI);
  closePt(C.ellipsePoint(elm, elm.t0), { x: 0, y: -254 }, 1e-6); closePt(C.ellipsePoint(elm, elm.t1), { x: 508, y: 0 }, 1e-6);
  // SPLINE stays a spline (degree 3, 4 control points)
  const sp = ofType(doc, "spline")[0];
  assert.equal(sp.deg, 3); closePt(sp.ctrl[3], { x: 762, y: 0 });
  // blocks: CHAIR kept as a block; first copy scale 2, 90°, attribute MAT = TEAK
  assert.equal(Object.keys(doc.blocks).length, 1);
  const def = Object.values(doc.blocks)[0];
  assert.equal(def.name, "CHAIR"); closePt(def.base, { x: 254, y: 0 });
  const inserts = ofType(doc, "insert");
  assert.equal(inserts.length, 1 + 1 + 6);                                  // copy, mirrored copy, MINSERT 3 × 2 (the uneven one is exploded)
  close(inserts[0].s, 2); close(inserts[0].rot, Math.PI / 2); assert.equal(inserts[0].attrs.MAT, "TEAK"); closePt(inserts[0].p, { x: 5080, y: 2540 });
  // the mirrored copy draws its circle at insertion − (block circle − base) mirrored = (300 − 0, 0) in → centre x 300 in
  E.registerBlocks(doc.blocks);
  const kids = E.insertChildren(inserts[1]);
  closePt(kids.find((c) => c.type === "circle").c, { x: 7620, y: 0 }, 1e-6);
  // a point of the block 2 in right of its base (x 12) mirrored lands 2 in left of the insertion point
  const mirrorPt = G.mApply(E.insertMatrix(inserts[1], def), { x: 12 * 25.4, y: 0 });
  closePt(mirrorPt, { x: 298 * 25.4, y: 0 }, 1e-6);
  // MINSERT: the last copy is at (500 + 2·30, 0 + 1·40) in
  assert.ok(inserts.some((i) => G.samePoint(i.p, { x: 560 * 25.4, y: 40 * 25.4 }, 1e-6)));
  // uneven scale 2 × 1: the circle becomes an exact ellipse 20 × 10 in centred at 400 in
  const exploded = ofType(doc, "ellipse").find((e) => G.samePoint(e.c, { x: 400 * 25.4, y: 0 }, 1e-6));
  assert.ok(exploded, "exploded circle → ellipse"); close(G.len(exploded.ax), 254, 1e-6); close(exploded.ratio, 0.5, 1e-12);
  // HATCH: pattern kept, the outer square first, the island (line + half circle) after
  const hatch = ofType(doc, "hatch")[0];
  assert.equal(hatch.pattern, "ANSI31"); close(hatch.scale, 2, 1e-12);       // ANSI31 ×2 in inches = 0.25 in = 6.35 mm = Studio scale 2 assert.equal(hatch.loops.length, 2);
  close(G.polygonArea(hatch.loops[0]), (100 * 25.4) ** 2, 1e-3);
  // dimensions: linear 100 in, radius with "R<> TYP" kept as written text; the ordinate one drawn from its block
  const dims = ofType(doc, "dim");
  assert.equal(dims.length, 2);
  assert.equal(dims[0].kind, "linear"); close(E.dimGeometry(dims[0]).len, 2540);
  close(dims[0].h, 0.18 * 10 * 25.4, 1e-9);                                 // DIMTXT × DIMSCALE, in mm
  assert.equal(dims[1].kind, "radius"); assert.equal(dims[1].text, "R10 TYP"); close(E.dimGeometry(dims[1]).len, 254);
  assert.equal(ofType(doc, "leader").length, 1);
  // report: what was left out, and why
  assert.equal(ofType(doc, "point").length, 1, "points are imported");
  const xls = ofType(doc, "xline");
  assert.equal(xls.length, 1, "construction lines are imported");
  close(Math.hypot(xls[0].d.x, xls[0].d.y), 1, 1e-12);
  close(xls[0].p.x, 25.4, 1e-9); close(xls[0].p.y, 25.4, 1e-9); close(xls[0].d.x, 1, 1e-12);   // through 1,1 in, along X
  assert.equal(report.skipped["construction lines (XLINE) (not supported yet)"], undefined);
  assert.equal(report.skipped["paper-space / layout objects (model space only for now)"], 1);
  assert.equal(report.approximated["block copies with uneven X / Y scale (exploded into their objects)"], 1);
  assert.equal(report.approximated["ordinate / unusual dimensions (as lines and text)"], 1);
  assert.equal(report.approximated["curved hatch boundaries (follow the curve in short straight steps)"], 1);
});

test("affine ellipse: a circle r 10 under scale (2, 1) is an ellipse 20 × 10; under a shear the axes are still perpendicular", () => {
  const e = affineEllipse([2, 0, 0, 1, 0, 0], { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }, 0, 2 * Math.PI);
  close(G.len(e.ax), 20); close(e.ratio, 0.5);
  const s = affineEllipse([1, 0, 1, 1, 0, 0], { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }, 0, 2 * Math.PI);
  // the sheared circle: every sampled point of the true image lies on the Studio ellipse
  const st = { type: "ellipse", ...s };
  for (let k = 0; k < 12; k++) {
    const t = (k * Math.PI) / 6, p = { x: 10 * Math.cos(t) + 10 * Math.sin(t), y: 10 * Math.sin(t) };
    const q = C.ellipsePoint(st, C.ellipseParamAt(st, p));
    close(G.dist(p, q), 0, 1e-6);
  }
});

test("DXF read refuses binary DXF and non-DXF files with a message", () => {
  const bin = new TextEncoder().encode("AutoCAD Binary DXF\r\n\x1a\0rest");
  assert.throws(() => decodeDxf(bin), /binary DXF/);
  assert.throws(() => readDxf("hello\nworld\n"), /group code/);
  assert.throws(() => readDxf("  0\nSECTION\n  2\nNOTHING\n"), /./);
});

// ------------------------------------------------------------------ 2. round trip
function makeDrawing() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; }, clipboard: { get: () => [], set: () => {} }, host: () => {}, onLog: () => {},
  });
  eng.host.onSelectAllForCommand = () => eng.submitSelection(drawing.doc.order.slice());
  const type = (...t) => t.forEach((x) => eng.submitText(x));
  type("LINE", "0,0", "4200,0", "");
  type("CIRCLE", "1000,1000", "250");
  type("ARC", "C", "0,0", "500,0", "0,500");
  type("PLINE", "0,2000", "1000,2000", "A", "1000,3000", "L", "0,3000", "");
  type("RECTANG", "2000,2000", "3000,2600");
  type("ELLIPSE", "A", "-1000,0", "1000,0", "300", "0", "200");
  type("SPLINE", "0,-1000", "500,-500", "1000,-1200", "1500,-600", "");
  type("TEXT", "100,100", "120", "30", "KITCHEN Ø25 ±2°", "");
  type("MTEXT", "0,5000", "H", "100", "1500,4000", "LIVING ROOM", "FALSE CEILING", "");
  type("DIMLINEAR", "0,0", "4200,0", "2100,-500");
  type("DIMALIGNED", "0,0", "3000,4000", "-400,300");
  type("DIMRADIUS", "1250,1000", "1600,1000");
  type("DIMDIAMETER", "1000,1250", "1000,1000");
  type("LEADER", "3000,3000", "3500,3500", "4000,3500", "SEE DETAIL A", "");
  type("RECTANG", "5000,0", "6000,1000"); type("HATCH", "P", "ANSI37", "SC", "10", "5500,500", "");
  type("RECTANG", "7000,0", "8000,1000"); type("HATCH", "P", "SOLID", "7500,500", "");
  type("ATTDEF", "room", "Room name", "ROOM", "100,500", "100");
  return { drawing, type };
}

test("round trip: Studio → DXF → Studio keeps every object (types, geometry, text, blocks, attributes)", () => {
  const { drawing, type } = makeDrawing();
  // a block with an attribute, inserted twice (one mirrored)
  type("CIRCLE", "20000,0", "300");
  type("ATTDEF", "TAG", "Tag", "T1", "20000,400", "100");
  // BLOCK takes the pre-selection (the circle and the attribute definition just drawn)
  let sel = drawing.doc.order.slice(-2);
  const eng = new CommandEngine({ drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 2 }, selection: () => sel, setSelection: (x) => { sel = x; }, clipboard: {}, host: () => {}, onLog: () => {} });
  for (const t of ["BLOCK", "TABLE", "20000,0"]) eng.submitText(t);
  for (const t of ["INSERT", "TABLE", "25000,0", "2", "45", "T7"]) eng.submitText(t);
  const ins = ofType(drawing.doc, "insert");
  drawing.transact("mirror", (tx) => tx.add({ ...E.transform(ins[ins.length - 1], G.mMirror({ x: 30000, y: 0 }, { x: 30000, y: 1 })), id: undefined }));
  const src = JSON.parse(JSON.stringify(drawing.doc));
  E.registerBlocks(src.blocks);

  const { text, report } = documentToDxf(src, { unit: "mm" });
  assert.deepEqual(report.skipped, {});
  const back = dxfToDocument(readDxf(text)).doc;
  const v = validateDocument(JSON.parse(JSON.stringify(back)));
  assert.ok(v.ok); assert.equal(v.doc.unreadable.length, 0);

  const A = all(src), B = all(back);
  const count = (L) => L.reduce((m, e) => ({ ...m, [e.type + (e.fill ? "+fill" : "")]: (m[e.type + (e.fill ? "+fill" : "")] || 0) + 1 }), {});
  assert.deepEqual(count(B), count(A));
  // object by object (same order): extents and lengths equal
  E.registerBlocks(back.blocks);
  for (let i = 0; i < A.length; i++) {
    const a = A[i], b = B[i];
    assert.equal(b.type, a.type, `#${i}`);
    const ba = E.bbox(a), bb = E.bbox(b);
    for (const k of ["minX", "minY", "maxX", "maxY"]) close(bb[k], ba[k], 1e-6, `${a.type} #${i} ${k}`);
    if (a.type !== "insert" && a.type !== "text" && a.type !== "attdef") close(E.entityLength(b), E.entityLength(a), 1e-6, `${a.type} #${i} length`);
    if (a.type === "text") { assert.equal(b.value, a.value); close(b.h, a.h); close(b.rot ?? 0, a.rot ?? 0); }
    if (a.type === "dim") { assert.equal(b.kind, a.kind); close(E.dimGeometry(b).len, E.dimGeometry(a).len, 1e-9); }
    if (a.type === "hatch") { assert.equal(b.pattern, a.pattern); close(E.entityArea(b), E.entityArea(a), 1e-6); if (a.pattern !== "SOLID") close(b.scale, a.scale, 1e-9); }   // a solid fill has no scale in DXF
    if (a.type === "insert") { close(b.s, a.s); close(G.normAngle(b.rot), G.normAngle(a.rot)); assert.equal(!!b.flip, !!a.flip); assert.deepEqual(b.attrs, a.attrs); }
    if (a.type === "polyline") { assert.deepEqual((b.b || []).map((x) => Number(x.toFixed(12))), (a.b || []).map((x) => Number(x.toFixed(12)))); }
  }
  assert.equal(Object.values(back.blocks)[0].name, "TABLE");
});

test("round trip in inches: geometry written ÷ 25.4, read back × 25.4 (exact to 1e-9 mm)", () => {
  const { drawing } = makeDrawing();
  const src = JSON.parse(JSON.stringify(drawing.doc));
  const { text } = documentToDxf(src, { unit: "in" });
  const r = readDxf(text);
  assert.equal(r.header.$INSUNITS, 1);
  const line = r.entities.find((e) => e.type === "LINE");
  close(line.data.b.x, 4200 / 25.4, 1e-9);
  const back = dxfToDocument(r).doc;
  assert.equal(back.settings.units.format, "in");
  assert.deepEqual(ofType(back, "line")[0].b, { x: 4200, y: 0 });                    // exact: 4200 / 25.4 × 25.4 = 4200
  const hs = ofType(src, "hatch"), hb = ofType(back, "hatch");
  for (let i = 0; i < hs.length; i++) if (hs[i].pattern !== "SOLID") close(hb[i].scale, hs[i].scale, 1e-9);
});

// ------------------------------------------------------------------ 3. structure of the written file
function checkStructure(text) {
  const lines = text.split("\r\n");
  assert.equal(lines.at(-1), "");
  const P = [];
  for (let i = 0; i + 1 < lines.length; i += 2) { assert.match(lines[i], /^-?\d+$/, `group code at line ${i + 1}`); P.push([Number(lines[i]), lines[i + 1]]); }
  assert.deepEqual(P.at(-1), [0, "EOF"]);
  for (const [, v] of P) assert.ok(/^[\x20-\x7e]*$/.test(v), `non-ASCII value: ${v}`);
  const handles = new Set(), owners = [];
  let seed = null;
  for (let i = 0; i < P.length; i++) {
    const [c, v] = P[i];
    if ((c === 5 || c === 105) && P[i - 1]?.[0] !== 9) { assert.ok(!handles.has(v), `handle ${v} used twice`); handles.add(v); }
    if (c === 330 && v !== "0") owners.push(v);
    if (c === 9 && v === "$HANDSEED") seed = parseInt(P[i + 1][1], 16);
  }
  for (const o of owners) assert.ok(handles.has(o), `owner ${o} does not exist`);
  const max = Math.max(...[...handles].map((x) => parseInt(x, 16)));
  assert.ok(seed > max, `$HANDSEED ${seed} must be above every handle (${max})`);
  const sections = P.filter(([c], i) => c === 2 && P[i - 1][1] === "SECTION").map(([, v]) => v);
  assert.deepEqual(sections, ["HEADER", "CLASSES", "TABLES", "BLOCKS", "ENTITIES", "OBJECTS"]);
  const tables = P.filter(([c], i) => c === 2 && P[i - 1][1] === "TABLE").map(([, v]) => v);
  assert.deepEqual(tables, ["VPORT", "LTYPE", "LAYER", "STYLE", "VIEW", "UCS", "APPID", "DIMSTYLE", "BLOCK_RECORD"]);
  return P;
}

test("written DXF structure: sections, tables, unique handles, existing owners, $HANDSEED, ASCII only", () => {
  const { drawing } = makeDrawing();
  const { text } = documentToDxf(JSON.parse(JSON.stringify(drawing.doc)));
  const P = checkStructure(text);
  // every dimension has its drawn block, and that block has a block record
  const dimBlocks = P.filter(([c], i) => c === 2 && P[i - 1]?.[1] === "AcDbDimension").map(([, v]) => v);
  assert.equal(dimBlocks.length, 4);
  for (const n of dimBlocks) assert.ok(P.some(([c, v], i) => c === 2 && v === n && P[i - 5]?.[1] === "BLOCK_RECORD" || (c === 2 && v === n && P.slice(Math.max(0, i - 12), i).some(([, x]) => x === "AcDbBlockTableRecord"))), `block record for ${n}`);
  assert.ok(text.includes("KITCHEN \\U+00D825 \\U+00B12\\U+00B0"));
});

test("helpers: DXF strings and colour codes", () => {
  assert.equal(dxfString("Ø25\nx"), "\\U+00D825 x");
  assert.deepEqual(colourCodes("#ff0000"), { aci: 1, true: null });
  assert.deepEqual(colourCodes("#000000"), { aci: 7, true: null });
  const c = colourCodes("#123456"); assert.equal(c.true, 0x123456); assert.ok(c.aci >= 1 && c.aci <= 255);
});

// ------------------------------------------------------------------ 4. real company drawings (when present)
const SAMPLES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../design-samples");
const dwgs = fs.existsSync(SAMPLES) ? fs.readdirSync(SAMPLES).filter((f) => /\.dwg$/i.test(f)) : [];
test("real drawings: DWG → Studio → DXF → Studio keeps every object, the extents and the total length", { skip: dwgs.length ? false : "design-samples not present" }, async () => {
  const { readDwg } = await import("../src/studio/io/dwg/index.js");
  const { dwgToDocument, guessUnits } = await import("../src/studio/io/dwgImport.js");
  for (const f of dwgs) {
    const dwg = readDwg(new Uint8Array(fs.readFileSync(path.join(SAMPLES, f))));
    const { doc } = dwgToDocument(dwg, { unitsMm: guessUnits(dwg).mmPerUnit });
    const { text, report } = documentToDxf(doc);
    assert.deepEqual(report.skipped, {}, f);
    checkStructure(text);
    const back = dxfToDocument(readDxf(text)).doc;
    const A = all(doc), B = all(back);
    // a filled area with more than 4 corners is written as AutoCAD's solid hatch and comes back as a Studio solid hatch
    const kind = (e) => (e.fill || (e.type === "hatch" && e.pattern === "SOLID") ? "solid fill" : e.type);
    const tally = (L) => L.reduce((m, e) => ({ ...m, [kind(e)]: (m[kind(e)] || 0) + 1 }), {});
    assert.deepEqual(tally(B), tally(A), `${f}: objects by kind`);
    let la = 0, lb = 0, ea = null, eb = null;
    for (const e of A) { la += E.entityLength(e) || 0; ea = G.bboxUnion(ea, E.bbox(e)); }
    for (const e of B) { lb += E.entityLength(e) || 0; eb = G.bboxUnion(eb, E.bbox(e)); }
    close(lb, la, Math.max(1e-6, la * 1e-9), `${f}: total length`);
    for (const k of ["minX", "minY", "maxX", "maxY"]) close(eb[k], ea[k], 1e-3, `${f}: extents ${k}`);
    console.log(`  ${f.slice(0, 6)}…: ${A.length} objects, ${(text.length / 1e6).toFixed(1)} MB DXF, round trip equal`);
  }
});
