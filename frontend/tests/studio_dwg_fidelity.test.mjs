// Mood Design Studio — faithful DWG import: one converter for DWG and DXF, leaders and multileaders, dimension number
// formats as AutoCAD printed them, hatch patterns from the file, AutoCAD's block rules (layer 0, ByBlock).
// Expected values are worked out by hand; the real drawings (design-samples, never committed) are checked against what
// AutoCAD itself drew in each dimension's block.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mtextPlain } from "../src/studio/io/acad.js";
import { formatDimValue, inferDimFormat, validDimFormat } from "../src/studio/core/dimformat.js";
import * as H from "../src/studio/core/hatch.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { readDwg } from "../src/studio/io/dwg/index.js";
import { dwgToDocument, guessUnits } from "../src/studio/io/dwgImport.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";
import { readDxf } from "../src/studio/io/dxf/read.js";
import { dxfToDocument } from "../src/studio/io/dxfImport.js";

const close = (a, b, eps = 1e-9, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const IN = 25.4;
const B = "\\";

test("stacked fractions in AutoCAD text read as the Studio writes inches", () => {
  assert.equal(mtextPlain(`276{${B}H0.7x;${B}S1/2;}"`), "276 1/2\"", "26 and a half, not 261/2");
  assert.equal(mtextPlain(`1'-1${B}S1/4;"`), "1'-1 1/4\"");
  assert.equal(mtextPlain(`${B}S3/8;"`), "3/8\"", "a fraction alone keeps no space");
  assert.equal(mtextPlain(`72"${B}P${B}S1#2;`), "72\"\n1/2");
});

test("dimension number formats: decimal, inch fractions, feet-inches, rounding", () => {
  const f = (mm, fmt) => formatDimValue(mm, fmt);
  assert.equal(f(2020.02, { kind: "dec", unit: "mm", prec: 0, trim: true, rnd: 0, mark: "" }), "2020");
  assert.equal(f(1250, { kind: "dec", unit: "mm", prec: 1, trim: false, rnd: 0, mark: "" }), "1250.0");
  assert.equal(f(1987, { kind: "dec", unit: "mm", prec: 0, trim: true, rnd: 5, mark: "" }), "1985", "rounded to 5");
  assert.equal(f(81.5 * IN, { kind: "frac", den: 2, rnd: 0 }), "81 1/2\"");
  assert.equal(f(144.14 * IN, { kind: "frac", den: 2, rnd: 0 }), "144\"", "144.14\" to the nearest half inch");
  assert.equal(f(0.375 * IN, { kind: "frac", den: 8, rnd: 0 }), "3/8\"");
  assert.equal(f(102 * IN, { kind: "arch", den: 2, rnd: 0, sep: "-", zeroFt: true }), "8'-6\"");
  assert.equal(f(47.5 * IN, { kind: "arch", den: 2, rnd: 0, sep: "-", zeroFt: true }), "3'-11 1/2\"");
  assert.equal(f(24 * IN, { kind: "arch", den: 2, rnd: 0, sep: "-", zeroFt: true }), "2'-0\"");
  assert.equal(f(6 * IN, { kind: "arch", den: 2, rnd: 0, sep: "-", zeroFt: false }), "6\"", "under a foot without 0'");
  assert.equal(f(11.99 * IN, { kind: "arch", den: 2, rnd: 0, sep: "-", zeroFt: true }), "1'-0\"", "never 0'-12\"");
  assert.ok(validDimFormat({ kind: "frac", den: 2 })); assert.ok(!validDimFormat({ kind: "frac", den: 3 })); assert.ok(!validDimFormat({ kind: "dec", unit: "yd", prec: 0 }));
  // the format is found from what AutoCAD printed
  const samples = [[81.5, "81 1/2\""], [144.14, "144\""], [84.18, "84\""], [18, "18\""], [7.5, "7 1/2\""]].map(([v, text]) => ({ mm: v * IN, text }));
  const r = inferDimFormat(samples, IN);
  assert.deepEqual([r.fmt.kind, r.fmt.den, r.matched], ["frac", 2, 5]);
  const ft = inferDimFormat([[102, "8'-6\""], [24, "2'-0\""], [47.5, "3'-11 1/2\""]].map(([v, text]) => ({ mm: v * IN, text })), IN);
  assert.deepEqual([ft.fmt.kind, ft.fmt.sep, ft.matched], ["arch", "-", 3]);
});

test("a dimension with its own format writes its value that way and stays live", () => {
  const d = { id: "d", type: "dim", layer: "L0", kind: "aligned", p1: { x: 0, y: 0 }, p2: { x: 81.5 * IN, y: 0 }, at: { x: 0, y: 100 }, h: 76.2, fmt: { kind: "frac", den: 2, rnd: 0 } };
  assert.ok(E.isValid(d));
  assert.equal(E.dimGeometry(d).text.value, "81 1/2\"");
  const moved = { ...d, p2: { x: 84.18 * IN, y: 0 } };
  assert.equal(E.dimGeometry(moved).text.value, "84\"", "measures again when its point moves");
  assert.equal(E.isValid({ ...d, fmt: { kind: "nope" } }), false);
});

test("hatch patterns from the file: drawn from their own line families; origin moves with blocks", () => {
  const def = [[45, 0, 0, 0, 10], [135, 0, 0, 0, 10, 5, -5]];
  assert.ok(H.validPatternDef(def)); assert.ok(!H.validPatternDef([[0, 0, 0, 0, 0]])); assert.ok(!H.validPatternDef([]));
  const h = { id: "h", type: "hatch", layer: "L0", loops: [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]], pattern: "AR-HBONE", def, scale: 1, angle: 0 };
  assert.ok(E.isValid(h));
  assert.equal(E.isValid({ ...h, def: undefined }), false, "an unknown pattern name needs its definition");
  const segs = H.hatchSegments(h).segments;
  assert.ok(segs.length > 20);
  // every segment lies on one of the two families: 45° lines with offset multiple of 10, or 135° dashes of 5
  for (const [a, b] of segs) {
    const ang = G.normAngle(G.angleOf(a, b)) % Math.PI;
    assert.ok(Math.abs(ang - Math.PI / 4) < 1e-9 || Math.abs(ang - (3 * Math.PI) / 4) < 1e-9 || G.dist(a, b) < 1e-12);
    if (Math.abs(ang - (3 * Math.PI) / 4) < 1e-9) assert.ok(G.dist(a, b) <= 5 + 1e-9, "135° family is dashed 5 on / 5 off");
  }
  // the origin travels with a move (a hatch carrying "o"), so the pattern stays put relative to its boundary
  const moved = E.transform({ ...h, o: { x: 0, y: 0 } }, G.mTranslate(3, 0));
  close(moved.o.x, 3);
  const before = H.hatchSegments({ ...h, o: { x: 0, y: 0 } }).segments.length, after = H.hatchSegments(moved).segments.length;
  assert.equal(after, before, "same pattern, shifted with the hatch");
});

test("AutoCAD block rules apply only to blocks from AutoCAD; Studio blocks keep theirs", () => {
  const d = new Drawing(createDocument());
  const L = (n) => d.layerByName(n).id;
  const parts = [
    { id: "k1", type: "line", layer: L("0"), color: null, a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, layer0: true },
    { id: "k2", type: "line", layer: L("WALL"), color: null, a: { x: 0, y: 0 }, b: { x: 0, y: 10 } },
    { id: "k3", type: "circle", layer: L("0"), color: null, c: { x: 0, y: 0 }, r: 2, layer0: true, bb: { color: true, linetype: true } },
  ];
  d.transact("blocks", (tx) => {
    tx.set("blocks.BA", { id: "BA", name: "ACAD", base: { x: 0, y: 0 }, ents: parts, acad: true });
    tx.set("blocks.BS", { id: "BS", name: "STUDIO", base: { x: 0, y: 0 }, ents: parts.map(({ layer0: _a, bb: _b, ...k }) => k) });
  });
  const ins = (block) => ({ id: `i${block}`, type: "insert", layer: L("FURNITURE"), color: "#ff0000", linetype: "dashed", block, p: { x: 0, y: 0 }, s: 1, rot: 0 });
  const [a1, a2, a3] = E.insertChildren(ins("BA"));
  assert.equal(a1.layer, L("FURNITURE"), "layer 0 → the reference's layer"); assert.equal(a1.color, null, "ByLayer stays ByLayer");
  assert.equal(a2.layer, L("WALL")); assert.equal(a2.color, null, "a part on its own layer keeps that layer's colour");
  assert.equal(a3.color, "#ff0000", "ByBlock colour"); assert.equal(a3.linetype, "dashed", "ByBlock line type");
  assert.ok(!("layer0" in a1) && !("bb" in a3), "the markers are not passed on");
  const [s1, s2] = E.insertChildren(ins("BS"));
  assert.equal(s1.color, "#ff0000"); assert.equal(s2.color, "#ff0000", "Studio blocks: uncoloured parts take the reference's colour (unchanged)");
});

test("curved (spline) leaders: from the arrow tip, arriving level with the landing; kept through DXF", () => {
  const l = { id: "l", type: "leader", layer: "L0", pts: [{ x: 0, y: 0 }, { x: 100, y: 80 }], text: "STIP LIGHT", h: 10, spline: true };
  assert.ok(E.isValid(l)); assert.equal(E.isValid({ ...l, spline: "yes" }), false);
  const segs = E.leaderGeometry(l).segments;
  const curve = segs.slice(0, 16);
  assert.ok(G.samePoint(curve[0][0], { x: 0, y: 0 }, 1e-9), "starts at the arrow tip");
  assert.ok(G.samePoint(curve[15][1], { x: 100, y: 80 }, 1e-9), "ends at the landing point");
  const [a, b] = curve[15];
  assert.ok(Math.abs(b.y - a.y) < Math.abs(b.x - a.x) * 0.2, "arrives nearly level (towards the text)");
  assert.ok(curve.some(([p]) => Math.abs(p.y - p.x * 0.8) > 1), "a curve, not the straight chord");
  const d = new Drawing(createDocument());
  d.transact("l", (tx) => tx.add({ ...l, id: undefined, layer: d.doc.currentLayer }));
  const back = dxfToDocument(readDxf(documentToDxf(d.toJSON()).text)).doc;
  const bl = Object.values(back.entities).find((e) => e.type === "leader");
  assert.equal(bl.spline, true); assert.equal(bl.text, "STIP LIGHT");
});

// ------------------------------------------------------------------ the real drawings
const SAMPLES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../design-samples");
const dwgs = fs.existsSync(SAMPLES) ? fs.readdirSync(SAMPLES).filter((f) => /\.dwg$/i.test(f)) : [];
const skip = dwgs.length ? false : "design-samples not present";

test("real drawings: every LEADER and MULTILEADER decodes bit-exactly", { skip }, () => {
  let leaders = 0, mleaders = 0;
  for (const [i, f] of dwgs.entries()) {
    const dwg = readDwg(new Uint8Array(fs.readFileSync(path.join(SAMPLES, f))));
    for (const s of dwg.stats.filter((x) => x.type === "LEADER" || x.type === "MULTILEADER")) {
      assert.equal(s.failed, 0, `sample ${i + 1}: ${s.type} misread ${JSON.stringify(s.errors)}`);
      if (s.type === "LEADER") leaders += s.read; else mleaders += s.read;
    }
  }
  assert.equal(leaders, 25, "the 25 leaders of the samples");
  assert.equal(mleaders, 17, "the 17 multileaders of the samples");
});

test("real drawings: blocks kept, leaders with their notes, dimension numbers exactly as AutoCAD printed them, patterns kept", { skip }, () => {
  let notes = 0, expectedNotes = 0;
  for (const [i, f] of dwgs.entries()) {
    const label = `sample ${i + 1}`;
    const dwg = readDwg(new Uint8Array(fs.readFileSync(path.join(SAMPLES, f))));
    const { doc, report } = dwgToDocument(dwg, { unitsMm: guessUnits(dwg).mmPerUnit });
    // multileaders placed in the drawing whose note has text (16 in the samples, 2 of them with an empty note)
    expectedNotes += dwg.model.filter((o) => o.typeName === "MULTILEADER" && mtextPlain(o.data.text?.text || "").trim()).length;
    const v = validateDocument(JSON.parse(JSON.stringify(doc)));
    assert.equal(v.unreadableCount, 0, `${label}: every converted object passes the checks`);
    assert.ok(Object.keys(doc.blocks).length > 10, `${label}: blocks are kept as blocks`);
    // every dimension format found reproduces every dimension of its style; none fell back to fixed text
    for (const r of report.dimensionFormats) assert.equal(r.formats.reduce((n, x) => n + x.matched, 0), r.total, `${label}: style ${r.style}: ${JSON.stringify(r.formats)} of ${r.total}`);
    assert.equal(report.approximated["dimension texts no format reproduces (kept as AutoCAD wrote them; they no longer update)"] || 0, 0, `${label}: no dimension falls back to fixed text`);
    for (const k of Object.keys(report.approximated)) assert.ok(!/shown as ANSI31/.test(k), `${label}: ${k}`);
    // leaders with their note, in the drawing and inside blocks
    notes += Object.values(doc.entities).filter((e) => e.type === "leader" && e.text).length;
    if (dwg.model.some((o) => o.typeName === "MULTILEADER" && o.data.leaderType === 2)) assert.ok(Object.values(doc.entities).some((e) => e.type === "leader" && e.spline), `${label}: curved multileaders stay curved`);
  }
  assert.ok(expectedNotes >= 14, `the samples have multileader notes (${expectedNotes})`);
  assert.equal(notes, expectedNotes, "every multileader note comes in as its leader's text");
});

test("real drawings: DWG → Studio → DXF → Studio keeps dimension end marks, number formats and file patterns", { skip }, () => {
  for (const [i, f] of dwgs.entries()) {
    const label = `sample ${i + 1}`;
    const dwg = readDwg(new Uint8Array(fs.readFileSync(path.join(SAMPLES, f))));
    const { doc } = dwgToDocument(dwg, { unitsMm: guessUnits(dwg).mmPerUnit });
    const back = dxfToDocument(readDxf(documentToDxf(doc).text)).doc;
    // exported in inches too: the copy in inches must still write the same values (it once wrote 0'-4" for 8'-6")
    const backIn = dxfToDocument(readDxf(documentToDxf(doc, { unit: "in" }).text)).doc;
    const dims = (dd) => Object.values(dd.entities).filter((e) => e.type === "dim");
    const sig = (dd) => dims(dd).map((e) => `${e.arrow || "arrow"}|${E.dimGeometry(e, dd.settings.units).text.value}`).sort();
    assert.deepEqual(sig(back), sig(doc), `${label}: dimension end marks and texts after DXF`);
    assert.deepEqual(sig(backIn), sig(doc), `${label}: the same after a DXF in inches`);
    const pats = (dd) => Object.values(dd.entities).filter((e) => e.type === "hatch" && e.def).map((e) => e.pattern).sort();
    assert.deepEqual(pats(back), pats(doc), `${label}: hatch patterns from the file after DXF`);
  }
});

// ------------------------------------------------------------------ wipeouts (DWG reader: WIPEOUT and IMAGE objects)
test("a WIPEOUT from a file: its pixel boundary (y downwards, centred on the pixel) in drawing co-ordinates", () => {
  // a 1 × 1 pixel image at 100,200 whose pixel is 400 wide and 300 high; the clip rectangle from pixel corner (-0.5, -0.5)
  // (the top left) to (0.5, 0.5) (the bottom right): corners 100,500 / 500,500 / 500,200 / 100,200 — 400 × 300
  const dxf = ["0", "SECTION", "2", "ENTITIES", "0", "WIPEOUT", "8", "0", "10", "100", "20", "200", "30", "0", "11", "400", "21", "0", "31", "0",
    "12", "0", "22", "300", "32", "0", "13", "1", "23", "1", "71", "1", "91", "2", "14", "-0.5", "24", "-0.5", "14", "0.5", "24", "0.5", "0", "ENDSEC", "0", "EOF", ""].join("\n");
  const { doc } = dxfToDocument(readDxf(dxf), { unitsMm: 1 });
  const w = Object.values(doc.entities).find((e) => e.type === "wipeout");
  assert.ok(w, "the wipeout comes in");
  const key = (p) => `${Math.round(p.x)},${Math.round(p.y)}`;
  assert.deepEqual(w.pts.map(key).sort(), ["100,200", "100,500", "500,200", "500,500"]);
  // a polygon boundary (type 2): a triangle of pixel corners → 100,500 / 500,500 / 300,200
  const tri = dxf.replace("71\n1\n91\n2\n14\n-0.5\n24\n-0.5\n14\n0.5\n24\n0.5", "71\n2\n91\n3\n14\n-0.5\n24\n-0.5\n14\n0.5\n24\n-0.5\n14\n0\n24\n0.5");
  const t = Object.values(dxfToDocument(readDxf(tri), { unitsMm: 1 }).doc.entities).find((e) => e.type === "wipeout");
  assert.deepEqual(t.pts.map(key), ["100,500", "500,500", "300,200"]);
});

test("real drawings: every WIPEOUT and IMAGE decodes bit-exactly; every wipeout of a kept block comes in as a wipeout", { skip }, () => {
  let wipeouts = 0, images = 0;
  for (const [i, f] of dwgs.entries()) {
    const label = `sample ${i + 1}`;
    const dwg = readDwg(new Uint8Array(fs.readFileSync(path.join(SAMPLES, f))));
    for (const s of dwg.stats.filter((x) => x.type === "WIPEOUT" || x.type === "IMAGE")) {
      assert.equal(s.failed + s.skipped, 0, `${label}: ${s.type} not read ${JSON.stringify(s.errors)}`);
      if (s.type === "WIPEOUT") wipeouts += s.read; else images += s.read;
    }
    const { doc, report } = dwgToDocument(dwg, { unitsMm: guessUnits(dwg).mmPerUnit });
    assert.ok(!Object.keys(report.skipped || {}).some((k) => /wipeout/i.test(k)), `${label}: no wipeout is left out`);
    // each block the drawing keeps has as many wipeouts as the file's block of that name
    const fileBlocks = new Map();
    for (const b of dwg.blocks.values()) fileBlocks.set(b, b.entities.filter((o) => o.typeName === "WIPEOUT").length);
    const kept = Object.values(doc.blocks).filter(Boolean);
    const inKept = kept.reduce((n, b) => n + (b.ents || []).filter((e) => e.type === "wipeout").length, 0);
    for (const b of kept) for (const w of (b.ents || []).filter((e) => e.type === "wipeout")) assert.ok(E.isValid(w) && Math.abs(G.polygonArea(w.pts)) > 1, `${label}: a valid wipeout with an area`);
    if ([...fileBlocks.values()].some((n) => n > 0)) assert.ok(inKept > 0, `${label}: wipeouts in blocks come in`);
  }
  assert.equal(wipeouts, 52, "the 52 wipeouts of the samples (14, 18, 20, 0)");
  assert.equal(images, 4, "the 4 raster images of the samples");
});

test("DWG RAY, XLINE and WIPEOUT objects come in (as decoded: a point and a direction; the image boundary)", () => {
  const ent = (h, typeName, data) => ({ handle: h, typeName, kind: "entity", data, common: { layer: 2, color: { index: 256 } } });
  const dwg = { units: 4, objects: new Map(), ltypes: new Map(), styles: new Map(), blocks: new Map(), layers: new Map([[2, { name: "0", color: { index: 7 } }]]), paper: [], stats: [],
    model: [ent(10, "RAY", { p: { x: 1, y: 2, z: 0 }, d: { x: 0, y: 3, z: 0 } }), ent(11, "XLINE", { p: { x: 5, y: 5, z: 0 }, d: { x: 4, y: 0, z: 0 } }),
      ent(12, "WIPEOUT", { ins: { x: 100, y: 200, z: 0 }, u: { x: 400, y: 0, z: 0 }, v: { x: 0, y: 300, z: 0 }, size: { x: 1, y: 1 }, clipType: 1, verts: [{ x: -0.5, y: -0.5 }, { x: 0.5, y: 0.5 }] })] };
  const { doc, report } = dwgToDocument(dwg, { unitsMm: 1 });
  const [ray, xl, wo] = Object.values(doc.entities);
  assert.deepEqual([ray.type, ray.p, ray.d], ["ray", { x: 1, y: 2 }, { x: 0, y: 1 }], "the direction made a unit vector");
  assert.deepEqual([xl.type, xl.p, xl.d], ["xline", { x: 5, y: 5 }, { x: 1, y: 0 }]);
  assert.deepEqual([wo.type, wo.pts], ["wipeout", [{ x: 100, y: 500 }, { x: 500, y: 500 }, { x: 500, y: 200 }, { x: 100, y: 200 }]]);
  assert.deepEqual(report.skipped, {});
});
