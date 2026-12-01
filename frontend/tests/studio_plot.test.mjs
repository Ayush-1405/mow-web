// Mood Design Studio — paper layouts and vector PDF (core/layout.js, render/plot.js, io/pdf.js).
// The PDF is read back two ways: by our own content-stream parser (to measure every coordinate) and by pdf-lib, an
// independent PDF library, which must open the file and see the same pages and sizes.
// Expected values are worked out by hand: 1 mm = 72 / 25.4 pt = 2.834645669… pt.
import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { PDFDocument } from "pdf-lib";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as L from "../src/studio/core/layout.js";
import { plotToPdf, fitText, viewportAt } from "../src/studio/render/plot.js";
import { PdfDocument, PdfCanvas, num, winAnsi, PT_PER_MM } from "../src/studio/io/pdf.js";

const close = (a, b, eps, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const latin1 = (bytes) => Buffer.from(bytes).toString("latin1");

/** Page content streams of a PDF written by us (uncompressed or Flate). */
function contents(bytes) {
  const s = latin1(bytes), out = [];
  const re = /<< \/Length (\d+)( \/Filter \/FlateDecode)? >>\nstream\n/g;
  let m;
  while ((m = re.exec(s))) {
    const start = m.index + m[0].length, raw = Buffer.from(bytes.slice(start, start + +m[1]));
    out.push((m[2] ? zlib.inflateSync(raw) : raw).toString("latin1"));
  }
  return out;
}
/** Paths of a content stream: [{ pts: [[x,y]...] (all points incl. Bézier controls), segs: ops, paint }]. */
function paths(content) {
  const out = [];
  let cur = { segs: [] };
  for (const line of content.split("\n")) {
    const t = line.trim().split(/\s+/), op = t[t.length - 1];
    if (op === "m" || op === "l" || op === "c") cur.segs.push({ op, v: t.slice(0, -1).map(Number) });
    else if (op === "h") cur.segs.push({ op });
    else if (["S", "f", "f*", "n"].includes(op)) { cur.paint = line.trim(); out.push(cur); cur = { segs: [] }; }
  }
  return out;
}
const texts = (content) => content.split("\n").filter((l) => l.startsWith("BT ")).map((l) => {
  const m = l.match(/^BT \/F1 ([\d.]+) Tf ([-\d. ]+) Tm \((.*)\) Tj ET$/);
  return m && { size: +m[1], tm: m[2].split(" ").map(Number), text: m[3] };
});

function drawingWith(cmds) {
  const d = new Drawing(createDocument());
  const eng = new CommandEngine({ drawing: d, selection: () => [], setSelection: () => {}, units: () => d.doc.settings.units, view: {}, clipboard: { get: () => [], set: () => {} }, host: () => {} });
  for (const c of cmds) for (const t of c) eng.submitText(t);
  return d;
}
const layout1 = (vp, extra = {}) => ({ id: "LO1", name: "Layout1", paper: "A3", orient: "landscape", style: "mono", margin: 10,
  titleBlock: { show: false, fields: {} }, viewports: [{ id: "V1", border: false, ...vp }], ...extra });

// ------------------------------------------------------------------ the measurement test (spec: 1:50 plot of 5000 mm = 100 mm)
test("1:50 plot: a 5000 mm line measures exactly 100 mm on the PDF, at the right place", async () => {
  const d = drawingWith([["LINE", "0,0", "5000,0", ""]]);
  const lo = layout1({ x: 20, y: 60, w: 200, h: 150, cx: 2500, cy: 0, scale: 50 });
  const { bytes, report } = await plotToPdf(d, [lo], { compress: false });
  const [c] = contents(bytes);
  // A3 landscape = 420 × 297 mm
  assert.match(latin1(bytes), /\/MediaBox \[0 0 1190\.5512 841\.8898\]/);
  const line = paths(c).find((p) => p.paint === "S" && p.segs.length === 2 && p.segs[0].op === "m" && p.segs[1].op === "l");
  assert.ok(line, "the line is one stroked segment");
  const [x0, y0] = line.segs[0].v, [x1, y1] = line.segs[1].v;
  close((x1 - x0) / PT_PER_MM, 100, 1e-4, "length on paper (mm)");
  close(y1 - y0, 0, 1e-9, "horizontal");
  // model 0,0 -> paper (20 + 100 + (0 - 2500)/50, 60 + 75) = (70, 135) mm
  close(x0 / PT_PER_MM, 70, 1e-4, "x of the start"); close(y0 / PT_PER_MM, 135, 1e-4, "y of the start");
  assert.equal(report.pages[0].viewports[0].label, "1:50");
  // the viewport clips: its rectangle is the clip path
  assert.ok(c.includes("W n"), "viewport clip");
});

test("1:100 and 1:20: the same line measures 50 mm and 250 mm", async () => {
  const d = drawingWith([["LINE", "0,0", "5000,0", ""]]);
  for (const [scale, mm] of [[100, 50], [20, 250]]) {
    const { bytes } = await plotToPdf(d, [layout1({ x: 10, y: 10, w: 380, h: 250, cx: 2500, cy: 0, scale })], { compress: false });
    const line = paths(contents(bytes)[0]).find((p) => p.paint === "S" && p.segs.length === 2);
    close((line.segs[1].v[0] - line.segs[0].v[0]) / PT_PER_MM, mm, 1e-4, `1:${scale}`);
  }
});

test("imperial: 1/4\" = 1'-0\" plots 12 feet as exactly 3 inches (216 pt)", async () => {
  const d = drawingWith([["LINE", "0,0", `${12 * 304.8},0`, ""]]);
  assert.equal(L.parseScale("1/4\"=1'-0\""), 48);
  assert.equal(L.scaleLabel(48, true), "1/4\" = 1'-0\"");
  const { bytes } = await plotToPdf(d, [layout1({ x: 10, y: 10, w: 380, h: 250, cx: 1828.8, cy: 0, scale: 48 })], { compress: false });
  const line = paths(contents(bytes)[0]).find((p) => p.paint === "S" && p.segs.length === 2);
  close(line.segs[1].v[0] - line.segs[0].v[0], 216, 1e-4, "3 in = 216 pt");
});

test("circles and arcs are exact Bézier curves: every point within 0.0002 mm of the true circle", async () => {
  const d = drawingWith([["CIRCLE", "0,0", "1000"], ["ARC", "C", "0,0", "2000,0", "0,2000"]]);
  const { bytes } = await plotToPdf(d, [layout1({ x: 10, y: 10, w: 380, h: 250, cx: 0, cy: 0, scale: 50 })], { compress: false });
  const ps = paths(contents(bytes)[0]).filter((p) => p.paint === "S" && p.segs.some((s) => s.op === "c"));
  assert.equal(ps.length, 2);
  const centre = [(10 + 190) * PT_PER_MM, (10 + 125) * PT_PER_MM];
  for (const [p, Rmm, quarters] of [[ps[0], 20, 8], [ps[1], 40, 2]]) {
    const cs = p.segs.filter((s) => s.op === "c");
    assert.equal(cs.length, quarters, "one curve per 45°");
    let prev = p.segs[0].v;
    for (const s of cs) {
      const [x1, y1, x2, y2, x3, y3] = s.v;
      for (let t = 0; t <= 1; t += 0.05) {
        const u = 1 - t;
        const x = u * u * u * prev[0] + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
        const y = u * u * u * prev[1] + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
        close(Math.hypot(x - centre[0], y - centre[1]) / PT_PER_MM, Rmm, 0.0002, "distance from the centre (mm)");
      }
      prev = [x3, y3];
    }
  }
  // the arc runs anticlockwise from 0° to 90°: from (centre + 40 mm, centre) to (centre, centre + 40 mm) in PDF (y up)
  const a = ps[1].segs;
  close(a[0].v[0], centre[0] + 40 * PT_PER_MM, 1e-3); close(a[0].v[1], centre[1], 1e-3);
  close(a[2].v[4], centre[0], 1e-3); close(a[2].v[5], centre[1] + 40 * PT_PER_MM, 1e-3);
});

test("text: height 250 at 1:50 is 5 mm Helvetica text; centred text is centred by the font's real widths", async () => {
  const d = drawingWith([]);
  d.transact("Text", (tx) => tx.add({ type: "text", p: { x: 0, y: 0 }, h: 250, rot: 0, value: "KITCHEN", hAlign: "center", vAlign: "baseline" }));
  const { bytes } = await plotToPdf(d, [layout1({ x: 10, y: 10, w: 380, h: 250, cx: 0, cy: 0, scale: 50 })], { compress: false });
  const t = texts(contents(bytes)[0]).find((x) => x && x.text === "KITCHEN");
  assert.ok(t, "KITCHEN written as text");
  close(t.size, 5 * PT_PER_MM, 1e-3, "font size");
  // KITCHEN in Helvetica: K667 I278 T611 C722 H722 E667 N722 = 4389 / 1000 em
  const w = (4389 / 1000) * t.size;
  close(t.tm[4], (10 + 190) * PT_PER_MM - w / 2, 1e-3, "left edge = centre - half width");
  assert.deepEqual(t.tm.slice(0, 4), [1, 0, 0, 1], "upright, not mirrored");
});

test("line weights, linetypes, plot / off layers, monochrome and colour", async () => {
  const d = drawingWith([["LINE", "0,0", "1000,0", ""]]);
  const tx = (f) => d.transact("t", f);
  const wall = d.layerByName("WALL"), dim = d.layerByName("DIM"), door = d.layerByName("DOOR");
  tx((t) => {
    t.updateLayer({ ...wall, lineweight: 0.5, color: "#ff0000", linetype: "dashed" });
    t.updateLayer({ ...dim, plot: false });
    t.updateLayer({ ...door, visible: false });
    t.add({ type: "line", layer: wall.id, a: { x: 0, y: 100 }, b: { x: 1000, y: 100 } });
    t.add({ type: "line", layer: dim.id, a: { x: 0, y: 200 }, b: { x: 1000, y: 200 } });
    t.add({ type: "line", layer: door.id, a: { x: 0, y: 300 }, b: { x: 1000, y: 300 } });
  });
  const lo = layout1({ x: 10, y: 10, w: 380, h: 250, cx: 500, cy: 0, scale: 10 });
  const mono = contents((await plotToPdf(d, [lo], { compress: false })).bytes)[0];
  const strokes = paths(mono).filter((p) => p.paint === "S" && p.segs.length === 2);
  assert.equal(strokes.length, 2, "the no-plot layer and the off layer are not plotted");
  assert.ok(mono.includes(`${num(0.5 * PT_PER_MM)} w`), "0.5 mm line weight");
  assert.ok(mono.includes(`${num(0.25 * PT_PER_MM)} w`), "default 0.25 mm");
  assert.ok(mono.includes(`[${num(6 * PT_PER_MM)} ${num(3 * PT_PER_MM)}] 0 d`), "dashed = 6 mm dash, 3 mm gap on paper");
  assert.ok(!mono.includes("1 0 0 RG"), "monochrome: no red");
  const colour = contents((await plotToPdf(d, [{ ...lo, style: "color" }], { compress: false })).bytes)[0];
  assert.ok(colour.includes("1 0 0 RG"), "colour plot: the red layer is red");
});

test("objects outside the viewport are not written; objects crossing it are clipped by the viewport", async () => {
  const d = drawingWith([["LINE", "0,0", "100,0", ""], ["LINE", "1000000,0", "1000100,0", ""]]);
  const { bytes } = await plotToPdf(d, [layout1({ x: 10, y: 10, w: 100, h: 100, cx: 0, cy: 0, scale: 10 })], { compress: false });
  assert.equal(paths(contents(bytes)[0]).filter((p) => p.paint === "S" && p.segs.length === 2).length, 1);
});

test("title block: every field is written, the scale cell shows the viewport scales, long values shrink or are cut", async () => {
  const d = drawingWith([["LINE", "0,0", "5000,0", ""]]);
  const lo = L.newLayout([], { extents: d.extents(), units: d.doc.settings.units,
    fields: { company: "Mood of Wood", project: "Sharma Residence", client: "Mr Sharma", title: "Ground floor plan", drawingNo: "MW-101", date: "2026-12-01", drawnBy: "AK", checkedBy: "RS", revision: "A", sheet: "1 of 3" } });
  assert.equal(lo.viewports[0].scale, 20, "a 5 m drawing in a 390 mm wide area: 1:20 is the largest standard scale that fits");
  const { bytes } = await plotToPdf(d, [lo], { compress: false });
  const ts = texts(contents(bytes)[0]).filter(Boolean).map((t) => t.text);
  for (const v of ["Mood of Wood", "Sharma Residence", "Mr Sharma", "Ground floor plan", "MW-101", "2026-12-01", "AK", "RS", "A", "1 of 3", "1:20", "SCALE", "DRAWING TITLE"]) assert.ok(ts.includes(v), `title block shows ${v}`);
  const f = fitText("A very long drawing title that will never fit in a small cell", 30, 3);
  assert.ok(f.h >= 1.8 && f.text.endsWith("…"), "shrunk to the minimum then cut");
  assert.equal(fitText("Short", 30, 3).h, 3, "short text keeps its height");
});

test("several layouts publish as one PDF with one page each, read correctly by pdf-lib (an independent PDF library)", async () => {
  const d = drawingWith([["RECTANG", "0,0", "6000,4000"], ["CIRCLE", "3000,2000", "500"], ["TEXT", "100,100", "200", "0", "Ø 50 ±2 °C", ""]]);
  const a = L.newLayout([], { extents: d.extents(), units: d.doc.settings.units });
  const b = { ...L.newLayout([a], { extents: d.extents(), units: d.doc.settings.units, paper: "A4", orient: "portrait" }) };
  for (const compress of [false, true]) {
    const { bytes, report } = await plotToPdf(d, [a, b], { compress, title: "Test plot" });
    const pdf = await PDFDocument.load(bytes);
    assert.equal(pdf.getPageCount(), 2);
    const [p1, p2] = pdf.getPages().map((p) => p.getSize());
    close(p1.width, 420 * PT_PER_MM, 1e-3); close(p1.height, 297 * PT_PER_MM, 1e-3);
    close(p2.width, 210 * PT_PER_MM, 1e-3); close(p2.height, 297 * PT_PER_MM, 1e-3);
    assert.equal(pdf.getTitle(), "Test plot");
    assert.equal(report.pages.length, 2);
    assert.equal(report.missingChars, 0, "Ø, ± and ° are in the PDF's character set");
  }
  // compressed and uncompressed files carry the same drawing
  const u = contents((await plotToPdf(d, [a], { compress: false })).bytes), z = contents((await plotToPdf(d, [a], { compress: true })).bytes);
  assert.deepEqual(z, u);
});

test("file structure: every cross-reference offset points at its object; startxref points at the table", async () => {
  const doc = new PdfDocument({ title: "x" });
  const c = doc.addPage(100, 50);
  c.beginPath(); c.moveTo(0, 0); c.lineTo(10, 10); c.stroke();
  c.font = "10px Helvetica"; c.fillText("(a) \\ b", 5, 5);
  const bytes = await doc.toBytes({ compress: false });
  const s = latin1(bytes);
  assert.ok(s.startsWith("%PDF-1.4\n%"));
  assert.ok(s.endsWith("%%EOF\n"));
  const sx = +s.match(/startxref\n(\d+)\n/)[1];
  assert.equal(s.slice(sx, sx + 4), "xref");
  const entries = s.slice(sx).match(/(\d{10}) 00000 n /g).map((e) => +e.slice(0, 10));
  entries.forEach((off, i) => assert.equal(s.slice(off, off + `${i + 1} 0 obj`.length), `${i + 1} 0 obj`, `object ${i + 1}`));
  assert.ok(s.includes("(\\(a\\) \\\\ b) Tj"), "brackets and backslash escaped in text");
  const lengths = [...s.matchAll(/<< \/Length (\d+) >>\nstream\n/g)];
  for (const m of lengths) assert.equal(s.slice(m.index + m[0].length + +m[1], m.index + m[0].length + +m[1] + 10), "\nendstream", "stream length exact");
});

test("PdfCanvas follows the canvas rules: transforms, y flip, line width scaled by the transform, save / restore", () => {
  const c = new PdfCanvas(200, 100);
  c.save(); c.translate(10, 20); c.scale(2, 2);
  c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, 0); c.lineTo(5, 0); c.stroke();
  c.restore();
  c.beginPath(); c.moveTo(0, 0); c.lineTo(1, 0); c.lineWidth = 1; c.stroke();
  const t = c.content();
  assert.ok(t.includes("10 80 m\n20 80 l"), "translated, scaled, y flipped (100 - 20 = 80)");
  assert.ok(t.includes("3 w"), "line width 1.5 × scale 2");
  assert.ok(/Q[\s\S]*1 w/.test(t), "after restore the width is written again");
  assert.deepEqual(winAnsi("€Ø⌀中").codes, [0x80, 0xd8, 0xd8, 63]);
  assert.equal(winAnsi("中").missing, 1);
  assert.equal(num(-0.00001), "0"); assert.equal(num(1.23456), "1.2346"); assert.equal(num(2), "2");
});

test("scales: parse, label, best standard scale", () => {
  assert.equal(L.parseScale("1:50"), 50);
  assert.equal(L.parseScale("50"), 50);
  assert.equal(L.parseScale("2:1"), 0.5);
  assert.equal(L.parseScale("1\"=1'-0\""), 12);
  assert.equal(L.parseScale("1-1/2\"=1'-0\""), 8);
  assert.equal(L.parseScale("x"), null); assert.equal(L.parseScale("1:0"), null);
  assert.equal(L.scaleLabel(50), "1:50"); assert.equal(L.scaleLabel(0.5), "2:1");
  // 12 m wide model into a 380 mm viewport: needs 1:31.6 → 1:50
  assert.equal(L.bestScale({ minX: 0, minY: 0, maxX: 12000, maxY: 1000 }, { w: 400, h: 250 }), 50);
  assert.equal(L.bestScale({ minX: 0, minY: 0, maxX: 12000, maxY: 1000 }, { w: 400, h: 250 }, { format: "ftin" }), 32, "needs 1:31.6 → 3/8\" = 1'-0\" (1:32)");
  assert.equal(L.bestScale(null, { w: 1, h: 1 }), 50);
});

test("layouts: stored values are checked and repaired; viewport hit test; paper sizes and drawing area", () => {
  const raw = [
    { id: "LO1", name: "Plan", paper: "ZZ", orient: "portrait", viewports: [{ id: "V1", x: 10, y: 10, w: 100, h: 100, cx: 0, cy: 0, scale: 50 }, { x: 1, y: 1, w: 1, h: 1, cx: 0, cy: 0, scale: 50 }, { x: "a" }] },
    { id: "LO1", name: "plan", viewports: "no" },
    null,
  ];
  const s = L.sanitizeLayouts(raw);
  assert.equal(s.length, 2);
  assert.equal(s[0].paper, "A3"); assert.equal(s[0].orient, "portrait");
  assert.equal(s[0].viewports.length, 1, "too small and broken viewports are dropped");
  assert.notEqual(s[1].id, "LO1", "duplicate id replaced"); assert.equal(s[1].name, "plan (2)", "duplicate name renamed");
  assert.equal(s[1].titleBlock.fields.company, "");
  assert.deepEqual(L.paperSize({ paper: "A3", orient: "portrait" }), { w: 297, h: 420 });
  assert.deepEqual(L.paperSize({ paper: "A1", orient: "landscape" }), { w: 841, h: 594 });
  const lo = L.newLayout([]);
  const area = L.drawingArea(lo), tb = L.titleBlockRect(lo);
  assert.deepEqual(tb, { x: 230, y: 10, w: 180, h: 40 });
  assert.deepEqual(area, { x: 15, y: 55, w: 390, h: 227 });
  assert.equal(viewportAt(lo, { x: 100, y: 100 }).id, "V1");
  assert.equal(viewportAt(lo, { x: 5, y: 5 }), null);
  assert.equal(L.viewportError({ x: 0, y: 0, w: 2, h: 50, cx: 0, cy: 0, scale: 50 }), "A viewport must be at least 5 mm wide and high.");
  // a layout survives the document check and save / load
  const d = new Drawing(createDocument());
  d.transact("Layout", (tx) => tx.set("layouts", [lo]));
  const back = validateDocument(JSON.parse(JSON.stringify(d.toJSON())));
  assert.ok(back.ok);
  assert.deepEqual(back.doc.layouts, [lo]);
  d.undo();
  assert.deepEqual(d.doc.layouts, undefined, "undo removes the layout");
});

test("LAYOUT command: New, ?, Copy, Rename, Set, Delete, names checked, every change undoable; MVIEW only on a layout", () => {
  const d = drawingWith([["LINE", "0,0", "5000,0", ""]]);
  let space = null;
  const log = [];
  const eng = new CommandEngine({ drawing: d, selection: () => [], setSelection: () => {}, units: () => d.doc.settings.units, view: {}, clipboard: { get: () => [], set: () => {} }, host: () => {},
    onLog: (l) => log.push(l), space: { layout: () => (d.doc.layouts || []).find((l) => l.id === space) || null, set: (id) => { space = id; }, select: () => {}, defaults: () => ({ title: "Plan", date: "2026-12-01" }) } });
  const type = (...xs) => { for (const x of xs) eng.submitText(x); };
  type("MVIEW");
  assert.match(log.at(-1), /works on a layout tab/);
  type("LAYOUT", "N", "");
  assert.equal(d.doc.layouts[0].name, "Layout1"); assert.equal(space, "LO1", "the new layout is shown");
  assert.equal(d.doc.layouts[0].titleBlock.fields.title, "Plan", "title block filled from the drawing");
  type("LAYOUT", "N", "layout1");
  assert.match(log.at(-1), /already used/); assert.equal(d.doc.layouts.length, 1, "names are unique, ignoring case");
  type("LAYOUT", "N", "Model");
  assert.equal(d.doc.layouts.length, 1, "Model is reserved");
  type("LAYOUT", "C", "Layout1", "");
  assert.deepEqual(d.doc.layouts.map((l) => l.name), ["Layout1", "Layout1 (2)"]); assert.equal(space, d.doc.layouts[1].id);
  assert.deepEqual(d.doc.layouts[1].viewports, d.doc.layouts[0].viewports, "the copy has the same viewports");
  type("LAYOUT", "R", "Layout1 (2)", "Elevations");
  assert.equal(d.doc.layouts[1].name, "Elevations");
  type("LAYOUT", "S", "model"); assert.equal(space, null);
  type("LAYOUT", "S", "ELEVATIONS"); assert.equal(space, d.doc.layouts[1].id);
  type("LAYOUT", "?"); assert.match(log.at(-1), /Layout1 \(A3 landscape, 1 viewport\); Elevations/);
  type("MVIEW", "");
  assert.equal(d.doc.layouts[1].viewports.length, 2, "MVIEW Enter = Fit: a second viewport filling the free area");
  type("LAYOUT", "D", "Elevations");
  assert.deepEqual(d.doc.layouts.map((l) => l.name), ["Layout1"]); assert.equal(space, null, "deleting the layout shown goes back to Model");
  type("LAYOUT", "S", "Nope"); assert.match(log.at(-1), /no layout named "Nope"/);
  d.undo();
  assert.deepEqual(d.doc.layouts.map((l) => l.name), ["Layout1", "Elevations"], "undo brings the deleted layout back");
  assert.equal(d.doc.layouts[1].viewports.length, 2);
  d.undo(); d.undo(); d.undo(); d.undo();
  assert.deepEqual(d.doc.layouts, undefined, "undo all the way: no layouts");
});

// ------------------------------------------------------------------ the real company drawings (design-samples, never committed)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const SAMPLES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../design-samples");
const dwgs = fs.existsSync(SAMPLES) ? fs.readdirSync(SAMPLES).filter((f) => /\.dwg$/i.test(f)) : [];
test("real drawings: a layout of each plots to a PDF that pdf-lib opens; every object in view is written", { skip: dwgs.length ? false : "design-samples not present" }, async () => {
  const { readDwg } = await import("../src/studio/io/dwg/index.js");
  const { dwgToDocument, guessUnits } = await import("../src/studio/io/dwgImport.js");
  for (const [i, f] of dwgs.entries()) {
    const dwg = readDwg(new Uint8Array(fs.readFileSync(path.join(SAMPLES, f))));
    const { doc } = dwgToDocument(dwg, { unitsMm: guessUnits(dwg).mmPerUnit });
    const d = new Drawing(validateDocument(doc).doc);
    const label = `sample ${i + 1}`;   // client file names are never printed
    const lo = L.newLayout([], { extents: d.extents(), units: d.doc.settings.units, paper: "A1" });
    const t0 = performance.now();
    const { bytes, report } = await plotToPdf(d, [lo], { compress: true });
    const ms = performance.now() - t0;
    const pdf = await PDFDocument.load(bytes);
    assert.equal(pdf.getPageCount(), 1, label);
    // the whole drawing fits in the viewport, so every object on a plotted layer is drawn
    const plotLayers = new Set(d.doc.layers.filter((l) => l.visible && l.plot !== false).map((l) => l.id));
    const expected = d.doc.order.filter((id) => plotLayers.has(d.doc.entities[id].layer)).length;
    assert.equal(report.pages[0].objects, expected, `${label}: objects written`);
    console.log(`  ${label}: ${expected.toLocaleString()} of ${d.count.toLocaleString()} objects on plotted layers, A1 at ${L.scaleLabel(lo.viewports[0].scale)}, ${(bytes.length / 1024 / 1024).toFixed(1)} MB, ${Math.round(ms)} ms, ${report.hatchTint} hatch tints, ${report.missingChars} missing characters`);
  }
});
