// Mood Design Studio — the office standard (piece 2 of the Owner's reference video): the office layers, the office
// dimension style (dashed thin dimension lines, dots, 3" text, inches with stacked ½), new drawings on the office
// standard, and the same look read from / written to AutoCAD files. Expected values are worked out by hand; the real
// drawings (design-samples, never committed) are checked against the settings AutoCAD stored in them.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine, dimProps } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import { OFFICE_DIM_STYLE, OFFICE_LAYERS, applyOfficeStandard, createOfficeDocument } from "../src/studio/core/office.js";
import { stackRuns, fillTextLine, STACK_PART } from "../src/studio/render/textline.js";
import { plotToPdf } from "../src/studio/render/plot.js";
import { aciHex } from "../src/studio/io/acad.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";
import { readDxf } from "../src/studio/io/dxf/read.js";
import { dxfToDocument } from "../src/studio/io/dxfImport.js";
import { readDwg } from "../src/studio/io/dwg/index.js";
import { dwgToDocument, guessUnits } from "../src/studio/io/dwgImport.js";

const close = (a, b, eps = 1e-9, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const IN = 25.4;

function engineFor(drawing) {
  const eng = new CommandEngine({ drawing, units: () => drawing.doc.settings.units, view: { pickTolerance: () => 1, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => [], setSelection() {}, clipboard: { get: () => [], set() {} }, host: () => {}, onLog: () => {} });
  return (...t) => t.forEach((x) => eng.submitText(x));
}
const layerName = (d, e) => d.layer(e.layer)?.name;

// ------------------------------------------------------------------ the standard itself
test("office layers and dimension style are the ones the office drawings use", () => {
  const byName = Object.fromEntries(OFFICE_LAYERS.map((r) => [r[0], r]));
  assert.equal(byName.dim[1], 1, "dimensions red");
  assert.equal(byName.TEXT[1], 6, "text magenta");
  assert.equal(byName.WALL[1], 250, "walls dark grey");
  assert.equal(byName.Furniture[1], 30, "furniture orange");
  assert.equal(byName.HATCH[1], 8, "hatch grey");
  assert.equal(byName.Defpoints[4], false, "Defpoints never plots");
  assert.equal(aciHex(1), "#ff0000");
  assert.equal(aciHex(6), "#ff00ff");
  close(OFFICE_DIM_STYLE.textHeight, 3 * IN);
  close(OFFICE_DIM_STYLE.arrowSize, 1.25 * IN);
  assert.deepEqual({ ...OFFICE_DIM_STYLE.fmt }, { kind: "frac", den: 2, rnd: 0, stack: true });
  assert.equal(OFFICE_DIM_STYLE.linetype, "dashed");
  assert.equal(OFFICE_DIM_STYLE.lineweight, 0.13);
  assert.equal(OFFICE_DIM_STYLE.arrow, "dot");
  assert.equal(OFFICE_DIM_STYLE.layer, "dim");
  assert.ok(E.LINEWEIGHTS.includes(0.13) && OFFICE_LAYERS.every((r) => E.LINEWEIGHTS.includes(r[2]) && E.LINETYPES.includes(r[3])));
});

test("a new office drawing: office layers, inches, the office dimension style; it validates and saves", () => {
  const doc = createOfficeDocument();
  assert.deepEqual(doc.layers.map((l) => l.name), OFFICE_LAYERS.map((r) => r[0]));
  assert.equal(doc.layers.find((l) => l.name === "dim").color, "#ff0000");
  assert.equal(doc.layers.find((l) => l.name === "WALL").lineweight, 0.3);
  assert.equal(doc.settings.units.format, "in");
  close(doc.settings.grid, 12 * IN);
  assert.deepEqual(doc.settings.dimStyle, JSON.parse(JSON.stringify(OFFICE_DIM_STYLE)));
  assert.equal(doc.currentLayer, "L0");
  const v = validateDocument(JSON.parse(JSON.stringify(doc)));
  assert.equal(v.ok, true);
  assert.equal(v.unreadableCount, 0);
  doc.settings.dimStyle.fmt.den = 64;                                  // a copy, never the shared constant
  assert.equal(OFFICE_DIM_STYLE.fmt.den, 2);
});

test("DIMLINEAR in an office drawing: 81 1/2\", dashed 0.13 mm lines, dots, 3\" text, on layer dim (whatever layer is current)", () => {
  const d = new Drawing(createOfficeDocument());
  d.doc.currentLayer = d.layerByName("WALL").id;
  const type = engineFor(d);
  type("DLI", "0,0", "81.5,0", "40,-20");                          // inches (the drawing's unit)
  const e = d.get(d.doc.order[0]);
  assert.equal(layerName(d, e), "dim");
  close(e.h, 76.2); assert.equal(e.arrow, "dot"); close(e.as, 31.75);
  assert.equal(e.linetype, "dashed"); assert.equal(e.lineweight, 0.13);
  assert.deepEqual(e.fmt, { kind: "frac", den: 2, rnd: 0, stack: true });
  const g = E.dimGeometry(e, d.doc.settings.units);
  assert.equal(g.measure, "81 1/2\"");
  assert.equal(g.text.stack, true);
  // the two extension lines and the dimension line come first; the dots are arcs of zero sweep (filled)
  assert.equal(g.lineCount, 3);
  assert.equal(g.segments.length, 3);
  assert.equal(g.arcs.filter((a) => a.a0 === a.a1).length, 2);
  // stretch it to 144.2": the number follows in the office format
  const longer = { ...e, p2: { x: 144.2 * IN, y: 0 } };
  assert.equal(E.dimGeometry(longer, d.doc.settings.units).measure, "144\"");
  // dimStyle "layer" names a layer that is missing: the dimension goes on the current layer
  d.doc.settings.dimStyle = { ...d.doc.settings.dimStyle, layer: "NO SUCH LAYER" };
  assert.equal(dimProps({ drawing: d, view: { pickTolerance: () => 1 } }).layer, undefined);
});

test("end marks stay solid, only the dimension and extension lines take the linetype (arrowheads, ticks, radius, angle)", () => {
  const base = { id: "d", type: "dim", layer: "L0", color: null, h: 10, linetype: "dashed" };
  const lin = E.dimGeometry({ ...base, kind: "linear", p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, at: { x: 50, y: -20 }, rot: 0 });
  assert.equal(lin.lineCount, 3);
  // AutoCAD's default arrowhead (closed filled): a triangle outline of three strokes, filled, after the lines
  assert.equal(lin.segments.length, 3 + 6, "two closed arrowheads of three strokes each, after the lines");
  for (const [a, b] of lin.segments.slice(3)) assert.ok(G.dist(a, b) < 11, "arrowhead strokes are short");
  assert.equal(lin.fills.length, 2, "both arrowheads filled");
  assert.deepEqual(lin.parts.map((p) => p.k), ["dim", "ext1", "ext2", "mark"], "parts: the dimension line, the two extension lines, the end marks");
  const tick = E.dimGeometry({ ...base, arrow: "tick", kind: "aligned", p1: { x: 0, y: 0 }, p2: { x: 100, y: 100 }, at: { x: 0, y: 50 } });
  assert.equal(tick.segments.length - tick.lineCount, 2, "one stroke per tick");
  const rad = E.dimGeometry({ ...base, kind: "radius", p1: { x: 0, y: 0 }, p2: { x: 50, y: 0 }, at: { x: 80, y: 30 } });
  assert.ok(rad.lineCount >= 2, "radius line + leader + landing are lines");
  const ang = E.dimGeometry({ ...base, kind: "angular", c: { x: 0, y: 0 }, p1: { x: 100, y: 0 }, p2: { x: 0, y: 100 }, at: { x: 50, y: 50 } });
  assert.equal(ang.arcs.filter((a) => a.a0 !== a.a1).length, 1, "the angle's arc (dashed with the lines)");
});

// ------------------------------------------------------------------ stacked fractions
test("stacked fraction runs: 81 1/2\" → 81, ½, \" (the space goes, as AutoCAD writes it)", () => {
  assert.deepEqual(stackRuns("81 1/2\""), [{ s: "81" }, { num: "1", den: "2" }, { s: "\"" }]);
  assert.deepEqual(stackRuns("2'-0 1/2\""), [{ s: "2'-0" }, { num: "1", den: "2" }, { s: "\"" }]);
  assert.deepEqual(stackRuns("3/8\""), [{ num: "3", den: "8" }, { s: "\"" }]);
  assert.deepEqual(stackRuns("144\""), [{ s: "144\"" }]);
  assert.deepEqual(stackRuns("R12 3/4\""), [{ s: "R12" }, { num: "3", den: "4" }, { s: "\"" }]);
});

/** A context that records what is drawn; characters are 0.5 × size wide. */
function recorder() {
  const ops = [];
  const ctx = {
    font: "10px X", textAlign: "left", textBaseline: "alphabetic", fillStyle: "#f00", strokeStyle: "#000", lineWidth: 1,
    measureText(t) { return { width: String(t).length * 0.5 * +this.font.match(/([\d.]+)px/)[1] }; },
    fillText(t, x, y) { ops.push({ t, x, y, size: +this.font.match(/([\d.]+)px/)[1], align: this.textAlign, base: this.textBaseline }); },
    beginPath() {}, moveTo(x, y) { ops.push({ bar: [x, y] }); }, lineTo(x, y) { ops[ops.length - 1].bar.push(x, y); }, stroke() {},
  };
  return { ctx, ops };
}

test("stacked drawing: whole number full size, 1 over 2 at 0.6 size either side of a bar, centred as one piece", () => {
  const { ctx, ops } = recorder();
  ctx.textAlign = "center"; ctx.textBaseline = "bottom";
  fillTextLine(ctx, "81 1/2\"", 100, 50, 10, "X", true);
  const [whole, num, den, bar, inch] = ops;
  assert.equal(whole.t, "81"); assert.equal(whole.size, 10);
  assert.equal(num.t, "1"); assert.equal(den.t, "2"); assert.equal(num.size, 10 * STACK_PART); assert.equal(den.size, 10 * STACK_PART);
  assert.ok(num.y < bar.bar[1] && den.y > bar.bar[1], "numerator above the bar, denominator below (y down)");
  assert.equal(bar.bar[1], bar.bar[3], "the bar is level");
  assert.equal(inch.t, "\"");
  // widths: "81" 10, fraction 3 + 1 = 4, '"' 5 → 19 in all, centred on x = 100
  close(whole.x, 100 - 19 / 2);
  close(inch.x, 100 - 19 / 2 + 10 + 4);
  // the context is left as it was
  assert.equal(ctx.textAlign, "center"); assert.equal(ctx.textBaseline, "bottom"); assert.equal(ctx.font, "10px X");
  // without stacking (or without a fraction): exactly one fillText of the whole line
  const r2 = recorder(); fillTextLine(r2.ctx, "81 1/2\"", 0, 0, 10, "X", false);
  assert.deepEqual(r2.ops.map((o) => o.t), ["81 1/2\""]);
  const r3 = recorder(); fillTextLine(r3.ctx, "144\"", 0, 0, 10, "X", true);
  assert.deepEqual(r3.ops.map((o) => o.t), ["144\""]);
});

// ------------------------------------------------------------------ plotting
function contents(bytes) {
  const s = Buffer.from(bytes).toString("latin1"), out = [];
  const re = /<< \/Length (\d+)( \/Filter \/FlateDecode)? >>\nstream\n/g;
  let m;
  while ((m = re.exec(s))) { const st = m.index + m[0].length, raw = Buffer.from(bytes.slice(st, st + +m[1])); out.push((m[2] ? zlib.inflateSync(raw) : raw).toString("latin1")); }
  return out;
}

test("PDF of an office dimension: dashed lines on paper, solid dots, 0.13 mm line, 81 + stacked 1 over 2 + inch mark", async () => {
  const d = new Drawing(createOfficeDocument());
  engineFor(d)("DLI", "0,0", "81.5,0", "40,-20");
  const lo = { id: "LO1", name: "Layout1", paper: "A3", orient: "landscape", style: "color", margin: 10, titleBlock: { show: false, fields: {} },
    viewports: [{ id: "V1", border: false, x: 20, y: 20, w: 380, h: 250, cx: 40 * IN, cy: -10 * IN, scale: 10 }] };
  const { bytes } = await plotToPdf(d, [lo], { compress: false });
  const [c] = contents(bytes);
  // dashed: the 6 / 3 paper-mm pattern in points (1 mm = 72 / 25.4 pt)
  const pt = 72 / 25.4;
  assert.ok(c.includes(`[${+(6 * pt).toFixed(4)} ${+(3 * pt).toFixed(4)}] 0 d`) || /\[17\.00787\d* 8\.50393\d*\] 0 d/.test(c), "dash pattern 6 mm / 3 mm");
  assert.ok(c.includes(`${+(0.13 * pt).toFixed(4)} w`) || /0\.3685\d* w/.test(c), "0.13 mm line weight");
  const t = c.split("\n").filter((l) => l.startsWith("BT ")).map((l) => l.match(/\((.*)\) Tj/)?.[1]);
  for (const s of ["81", "1", "2", "\""]) assert.ok(t.includes(s), `text piece ${s}`);
  assert.ok(!t.includes("81 1/2\""), "not written flat");
  assert.ok(c.includes("1 0 0 rg"), "red (colour plot, layer dim)");
});

// ------------------------------------------------------------------ bringing an existing drawing to the standard
test("Office standard on an existing drawing: adds only the missing layers, sets the style, restyles dimensions, one undo", () => {
  const d = new Drawing(createDocument());                            // the Studio's plain template (has DIM, TEXT, WALL, FURNITURE…)
  const type = engineFor(d);
  type("DLI", "0,0", "1000,0", "500,-300");
  const before = JSON.parse(JSON.stringify(d.doc));
  const nLayers = d.doc.layers.length;
  const r = applyOfficeStandard(d, { restyleDims: true });
  assert.ok(!r.layersAdded.some((n) => ["dim", "TEXT", "WALL", "HATCH", "0"].includes(n)), "same-name layers (any case) are kept, not doubled");
  assert.ok(r.layersAdded.includes("wood") && r.layersAdded.includes("Defpoints") && !r.layersAdded.includes("Furniture"), "FURNITURE already there");
  assert.equal(d.doc.layers.length, nLayers + r.layersAdded.length);
  assert.equal(r.dimsChanged, 1);
  const e = d.get(d.doc.order[0]);
  assert.equal(layerName(d, e), "DIM"); assert.equal(e.linetype, "dashed"); assert.equal(e.fmt.stack, true); close(e.h, 76.2);
  assert.equal(E.dimGeometry(e, d.doc.settings.units).measure, "39 1/2\"", "1000 mm = 39.37\" → 39 1/2\"");
  d.undo();
  const after = JSON.parse(JSON.stringify(d.doc));
  delete after.layerSeq; delete before.layerSeq;                      // the id counter only grows: layer ids are never reused
  assert.deepEqual(after, before, "one undo step restores everything");
});

// ------------------------------------------------------------------ AutoCAD files
test("DXF: office dimensions keep dashed 0.13 mm lines and stacked fractions (\\S1/2;) out and back", () => {
  const d = new Drawing(createOfficeDocument());
  engineFor(d)("DLI", "0,0", "81.5,0", "40,-20");
  const { text } = documentToDxf(d.doc);
  assert.ok(text.includes("81\\S1/2;\""), "stacked fraction written as AutoCAD writes it");
  const dx = readDxf(text);
  const dim = dx.entities.find((x) => x.type === "DIMENSION");
  const blk = dx.blocks.get(dim.data.block.toUpperCase());
  const lines = blk.entities.filter((x) => x.type === "LINE");
  assert.equal(lines.length, 3);
  assert.ok(lines.every((l) => l.linetype === "DASHED" && l.lineweight === 13), "the block's lines carry DASHED and 0.13 mm");
  const back = dxfToDocument(dx);
  const e = Object.values(back.doc.entities).find((x) => x.type === "dim");
  assert.equal(e.linetype, "dashed"); assert.equal(e.lineweight, 0.13); assert.equal(e.arrow, "dot");
  assert.deepEqual(e.fmt, { kind: "frac", den: 2, rnd: 0, stack: true });
  assert.equal(E.dimGeometry(e, back.doc.settings.units).measure, "81 1/2\"");
  assert.equal(back.doc.settings.dimStyle.layer, "dim");
  assert.equal(back.doc.settings.dimStyle.linetype, "dashed");
});

const SAMPLES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../design-samples");
const dwgs = fs.existsSync(SAMPLES) ? fs.readdirSync(SAMPLES).filter((f) => /\.dwg$/i.test(f)) : [];
const skip = dwgs.length >= 3 ? false : "design-samples not present";

test("real drawing (sample 3, the video's drawing): its dimension style comes in as exactly the office standard", { skip }, () => {
  const dwg = readDwg(new Uint8Array(fs.readFileSync(path.join(SAMPLES, dwgs[2]))));
  const { doc, report } = dwgToDocument(dwg, { unitsMm: guessUnits(dwg).mmPerUnit });
  const st = doc.settings.dimStyle;
  close(st.textHeight, OFFICE_DIM_STYLE.textHeight, 1e-9, "text 3\"");
  close(st.arrowSize, OFFICE_DIM_STYLE.arrowSize, 1e-9, "dot 1.25\"");
  assert.equal(st.arrow, "dot");
  assert.deepEqual(st.fmt, { ...OFFICE_DIM_STYLE.fmt });
  assert.equal(st.linetype, "dashed");
  assert.equal(st.lineweight, 0.13);
  assert.equal(st.layer, "dim");
  assert.ok(report.dimStyle.used > 300);
  const dims = Object.values(doc.entities).filter((e) => e.type === "dim");
  assert.ok(dims.length > 400 && dims.every((e) => e.linetype === "dashed" && e.lineweight === 0.13), "every dimension dashed, 0.13 mm");
  assert.ok(dims.every((e) => !e.fmt || e.fmt.stack === true), "the style stacks its fractions");
  // a dimension drawn now in that drawing looks like AutoCAD's
  const d = new Drawing(doc);
  engineFor(d)("DLI", "0,0", "81.5,0", "40,-20");
  const e = d.get(d.doc.order[d.doc.order.length - 1]);
  assert.equal(layerName(d, e), "dim");
  assert.equal(E.dimGeometry(e, d.doc.settings.units).measure, "81 1/2\"");
  assert.equal(E.dimGeometry(e, d.doc.settings.units).text.stack, true);
});
