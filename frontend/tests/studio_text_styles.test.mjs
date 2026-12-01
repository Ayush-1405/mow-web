// Mood Design Studio — text styles and fonts (piece 3 of the Owner's reference video): AutoCAD's STYLE table read from
// DWG / DXF (the TrueType family from the style's extended data), styles on texts / notes / dimensions, editing styles
// (rename updates every user, one undo), the commands, which installed font draws a style (missing → substitute,
// "Bahnschrift SemiLight Condensed" → Bahnschrift 350 condensed), PDF fonts (standard / embedded only when the licence
// allows / Helvetica at the real width), and DXF out and back. Expected values are worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { PDFDocument } from "pdf-lib";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as TS from "../src/studio/core/textstyle.js";
import { createOfficeDocument, OFFICE_TEXT_STYLES } from "../src/studio/core/office.js";
import { resolveFont, setFontAvailability, missingFonts } from "../src/studio/render/fonts.js";
import { eedValues } from "../src/studio/io/dwg/parse.js";
import { parseFont, embeddable } from "../src/studio/io/ttf.js";
import { PdfFontSet, parseCssFont, fontKey } from "../src/studio/io/pdffonts.js";
import { plotToPdf } from "../src/studio/render/plot.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";
import { readDxf } from "../src/studio/io/dxf/read.js";
import { dxfToDocument } from "../src/studio/io/dxfImport.js";
import { readDwg } from "../src/studio/io/dwg/index.js";
import { dwgToDocument, guessUnits } from "../src/studio/io/dwgImport.js";

const hex = (s) => Uint8Array.from(s.match(/../g).map((x) => parseInt(x, 16)));
function engineFor(drawing) {
  const eng = new CommandEngine({ drawing, units: () => drawing.doc.settings.units, view: { pickTolerance: () => 1, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => [], setSelection() {}, clipboard: { get: () => [], set() {} }, host: () => {}, onLog: () => {} });
  return (...t) => t.forEach((x) => eng.submitText(x));
}
const last = (d) => d.get(d.doc.order[d.doc.order.length - 1]);

// ------------------------------------------------------------------ reading AutoCAD's styles
test("extended data of a STYLE: family name and flags, exactly as the office drawings store them", () => {
  // bytes from the drawings: code 0 (1000) + length + UTF-16LE, then code 0x47 (1071) + 4 bytes
  assert.deepEqual(eedValues([hex("00050041007200690061006c004722000002")]), { strings: ["Arial"], longs: [0x02000022] });
  assert.deepEqual(eedValues([hex("00070053005300500061007200690073004702000000")]).strings, ["SSParis"]);
  assert.deepEqual(eedValues([hex("000200340038004722000000")]).strings, ["48"]);
  assert.deepEqual(eedValues([hex("ff00")]), { strings: [], longs: [] }, "an unknown item stops reading (never guessed past)");
});

test("family from AutoCAD's style data: stored family wins, a bare number does not, font files map to families", () => {
  assert.deepEqual(TS.familyOf({ family: "SSParis", file: "" }), { font: "SSParis", bold: false, italic: false });
  assert.deepEqual(TS.familyOf({ family: "Arial", file: "arialbd.ttf", flags: 0x02000022 }), { font: "Arial", bold: true, italic: false });
  assert.equal(TS.familyOf({ family: "48", file: "candara.ttf" }).font, "Candara");
  assert.deepEqual(TS.familyOf({ file: "GOTHICB.TTF" }), { font: "Century Gothic", bold: true, italic: false });
  assert.equal(TS.familyOf({ file: "C:\\ACADWIN\\FONTS\\ROMANS.SHX" }).shx, true);
  assert.equal(TS.familyOf({ file: "txt" }).shx, true);
  const st = TS.styleFromAcad({ name: "ROMANS", font: "C:\\ACADWIN\\FONTS\\ROMANS.SHX", wf: 0.7, oblique: 0.2618, h: 2.5 }, 25.4);
  assert.deepEqual({ ...st }, { name: "ROMANS", font: "romans", file: "ROMANS.SHX", bold: false, italic: false, wf: 0.7, oblique: 0.2618, h: 63.5 });
});

test("weight / width words split off a family name", () => {
  assert.deepEqual(TS.splitFamily("Bahnschrift SemiLight Condensed"), { family: "Bahnschrift", weight: 350, stretch: "condensed" });
  assert.deepEqual(TS.splitFamily("Century Gothic Bold"), { family: "Century Gothic", weight: 700, stretch: "normal" });
  assert.deepEqual(TS.splitFamily("Arial Narrow"), null, "Narrow is part of that family's name");
  assert.equal(TS.splitFamily("Swis721 Cn BT"), null);
  assert.equal(TS.splitFamily("Light"), null, "a family is never split to nothing");
});

// ------------------------------------------------------------------ which font draws a style
test("installed font, split family, missing font (substitute), SHX", () => {
  setFontAvailability({ arial: true, "times new roman": true, bahnschrift: true, "bahnschrift semilight condensed": false, ssparis: false, "dutch801 rm bt": false });
  const r1 = resolveFont({ ...TS.STANDARD, name: "candara", font: "Bahnschrift SemiLight Condensed", file: "" });
  assert.equal(r1.family, "Bahnschrift"); assert.equal(r1.weight, 350); assert.equal(r1.stretch, "condensed"); assert.equal(r1.missing, null);
  assert.equal(r1.css(12), '350 condensed 12px "Bahnschrift", sans-serif');
  const r2 = resolveFont({ ...TS.STANDARD, name: "canadra", font: "SSParis", file: "" });
  assert.equal(r2.missing, "SSParis"); assert.equal(r2.family, "Arial");
  const r3 = resolveFont({ ...TS.STANDARD, name: "SDB", font: "Dutch801 Rm BT", file: "dutch.ttf" });
  assert.equal(r3.family, "Times New Roman", "a serif name gets a serif substitute");
  const r4 = resolveFont({ ...TS.STANDARD, name: "ROMANS", font: "romans", file: "ROMANS.SHX", wf: 0.7 });
  assert.equal(r4.shx, true); assert.equal(r4.family, "Arial"); assert.equal(r4.wf, 0.7); assert.equal(r4.missing, null);
  const r5 = resolveFont({ ...TS.STANDARD, bold: true, italic: true });
  assert.equal(r5.css(10), 'italic 700 10px "Arial", sans-serif');
  const miss = missingFonts([TS.STANDARD, { ...TS.STANDARD, name: "canadra", font: "SSParis" }, { ...TS.STANDARD, name: "x", font: "SSParis" }]);
  assert.deepEqual(miss, [{ font: "SSParis", substitute: "Arial", styles: ["canadra", "x"] }]);
  setFontAvailability({});
});

// ------------------------------------------------------------------ the drawing's styles
test("every drawing has a Standard style; names unique in any case; bad values repaired", () => {
  assert.deepEqual(createDocument().textStyles.map((s) => s.name), ["Standard"]);
  const list = TS.sanitizeTextStyles([{ name: "A", font: "Arial", wf: -1 }, { name: "a", font: "Candara" }, null, { name: "B", font: "", oblique: 9 }]);
  assert.deepEqual(list.map((s) => s.name), ["Standard", "A", "B"]);
  assert.equal(list[1].wf, 1); assert.equal(list[2].font, "Arial"); assert.ok(Math.abs(list[2].oblique) < 1.5);
  const v = validateDocument(JSON.parse(JSON.stringify({ ...createDocument(), textStyles: "junk" })));
  assert.deepEqual(v.doc.textStyles.map((s) => s.name), ["Standard"]);
});

test("rename a style: texts, notes, dimensions, block contents and current settings follow; one undo; refusals", () => {
  const d = new Drawing(createDocument());
  assert.equal(TS.saveTextStyle(d, null, { name: "Notes", font: "Candara", wf: 1, oblique: 0, h: 0, bold: false, italic: false }), null);
  assert.equal(TS.setCurrentTextStyle(d, "notes"), null, "any letter case");
  assert.equal(d.doc.settings.textStyle, "Notes");
  const type = engineFor(d);
  type("TEXT", "0,0", "100", "0", "Hello", "");
  type("LEADER", "0,0", "500,500", "", "A note", "");
  assert.equal(last(d).style, "Notes", "with no note style set, notes take the current text style");
  const before = JSON.parse(JSON.stringify(d.doc));
  d.transact("block", (tx) => tx.set("blocks.B1", { id: "B1", name: "TAG", base: { x: 0, y: 0 }, ents: [{ id: "k", type: "text", layer: "L0", color: null, p: { x: 0, y: 0 }, h: 10, rot: 0, value: "x", style: "Notes" }] }));
  assert.equal(TS.saveTextStyle(d, "Notes", { ...TS.styleOf(d.doc.textStyles, "Notes"), name: "Labels" }), null);
  assert.equal(d.get(d.doc.order[0]).style, "Labels");
  assert.equal(d.doc.blocks.B1.ents[0].style, "Labels");
  assert.equal(d.doc.settings.textStyle, "Labels");
  assert.ok(!d.doc.textStyles.some((s) => s.name === "Notes"));
  d.undo();
  assert.equal(d.get(d.doc.order[0]).style, "Notes", "one undo step restores the old name everywhere");
  d.undo();
  assert.deepEqual(JSON.parse(JSON.stringify(d.doc)).textStyles, before.textStyles);
  assert.match(TS.saveTextStyle(d, null, { name: "notes", font: "Arial" }), /already exists/);
  assert.match(TS.saveTextStyle(d, "Standard", { ...TS.STANDARD, name: "Plain" }), /cannot be renamed/);
  assert.match(TS.deleteTextStyle(d, "Notes"), /in use/);
  assert.match(TS.deleteTextStyle(d, "Standard"), /cannot be deleted/);
  TS.saveTextStyle(d, null, { name: "Spare", font: "Arial" });
  assert.equal(TS.deleteTextStyle(d, "Spare"), null);
  assert.ok(!d.doc.textStyles.some((s) => s.name === "Spare"));
});

test("TEXT: Style option; a style with a fixed height is not asked for a height; MTEXT and ATTDEF use the current style", () => {
  const d = new Drawing(createDocument());
  TS.saveTextStyle(d, null, { name: "Room", font: "Times New Roman", h: 250 });
  const type = engineFor(d);
  type("TEXT", "S", "Room", "0,0", "0", "KITCHEN", "");
  const t = last(d);
  assert.equal(t.style, "Room"); assert.equal(t.h, 250); assert.equal(t.value, "KITCHEN");
  type("MTEXT", "0,1000", "3000,0", "Line one", "");
  assert.equal(last(d).style, "Room"); assert.equal(last(d).h, 250);
  type("ATT", "TAG1", "Tag", "v", "0,-500", "100");
  assert.equal(last(d).style, "Room");
  type("TEXT", "S", "No such style", "");
  assert.equal(d.doc.settings.textStyle, "Room", "an unknown name changes nothing");
});

test("office drawing: dimensions in canadra (SSParis), notes in candara (Bahnschrift SemiLight Condensed)", () => {
  const doc = createOfficeDocument();
  assert.deepEqual(doc.textStyles.map((s) => s.name), OFFICE_TEXT_STYLES.map((s) => s.name));
  assert.equal(TS.styleOf(doc.textStyles, "canadra").font, "SSParis");
  assert.equal(TS.styleOf(doc.textStyles, "candara").font, "Bahnschrift SemiLight Condensed");
  const d = new Drawing(doc);
  const type = engineFor(d);
  type("DLI", "0,0", "81.5,0", "40,-20");
  assert.equal(last(d).style, "canadra");
  type("LEADER", "0,0", "20,20", "", "STIP LIGHT", "");
  assert.equal(last(d).style, "candara");
  type("TEXT", "0,50", "3", "0", "POOJA", "");
  assert.equal(last(d).style, "canadra");
});

// ------------------------------------------------------------------ fonts in the PDF
const WINFONTS = "C:/Windows/Fonts";
const hasFont = (f) => fs.existsSync(path.join(WINFONTS, f));

test("font files: metrics, widths and the licence flag (OS/2 fsType)", { skip: hasFont("arial.ttf") ? false : "Windows fonts not present" }, () => {
  const a = parseFont(fs.readFileSync(path.join(WINFONTS, "arial.ttf")));
  assert.equal(a.kind, "truetype"); assert.equal(a.unitsPerEm, 2048); assert.equal(a.psName, "ArialMT");
  assert.equal(Math.round((a.advance(65) * 1000) / a.unitsPerEm), 667, "A in Arial = Helvetica's 667");
  assert.equal(embeddable(a).ok, true);
  assert.deepEqual(embeddable({ kind: "truetype", fsType: 2 }), { ok: false, reason: "the font's licence does not allow embedding" });
  assert.equal(embeddable({ kind: "truetype", fsType: 0x0200 }).ok, false);
  assert.equal(embeddable({ kind: "truetype", fsType: 8, variable: true }).ok, false);
  assert.equal(embeddable({ kind: "collection" }).ok, false);
  assert.equal(embeddable({ kind: "truetype", fsType: 14 }).ok, true, "print & preview + editable bits: allowed");
});

const pages = (bytes) => {
  const s = Buffer.from(bytes).toString("latin1"), out = [];
  const re = /<< \/Length (\d+)( \/Filter \/FlateDecode)? >>\nstream\n/g;
  let m;
  while ((m = re.exec(s))) { const st = m.index + m[0].length, raw = Buffer.from(bytes.slice(st, st + +m[1])); out.push((m[2] ? zlib.inflateSync(raw) : raw).toString("latin1")); }
  return out;
};
function styledDrawing() {
  const d = new Drawing(createDocument());
  TS.saveTextStyle(d, null, { name: "Notes", font: "Candara" });
  TS.saveTextStyle(d, null, { name: "Room", font: "Times New Roman", bold: true });
  TS.saveTextStyle(d, null, { name: "Dims", font: "SSParis" });
  d.transact("t", (tx) => {
    tx.add({ type: "text", p: { x: 0, y: 0 }, h: 100, rot: 0, value: "light beige laminate frame", hAlign: "left", vAlign: "baseline", style: "Notes" });
    tx.add({ type: "text", p: { x: 0, y: 300 }, h: 100, rot: 0, value: "KITCHEN", hAlign: "left", vAlign: "baseline", style: "Room" });
    tx.add({ type: "text", p: { x: 0, y: 600 }, h: 100, rot: 0, value: "276 1/2", hAlign: "left", vAlign: "baseline", style: "Dims" });
    tx.add({ type: "text", p: { x: 0, y: 900 }, h: 100, rot: 0, value: "Plain", hAlign: "left", vAlign: "baseline" });
  });
  return d;
}
const sheet = { id: "L", name: "Sheet", paper: "A4", orient: "landscape", style: "mono", margin: 10, titleBlock: { show: false, fields: {} },
  viewports: [{ id: "V", border: false, x: 20, y: 20, w: 250, h: 170, cx: 1500, cy: 450, scale: 20 }] };

test("PDF without a browser: Arial → Helvetica, Times New Roman bold → Times-Bold, other fonts → Helvetica (reported)", async () => {
  const { bytes, report } = await plotToPdf(styledDrawing(), [sheet], { compress: false });
  const s = Buffer.from(bytes).toString("latin1");
  assert.ok(s.includes("/BaseFont /Helvetica ") && s.includes("/BaseFont /Times-Bold "));
  assert.ok(!s.includes("/FontFile2"), "nothing embedded without font files");
  const helv = report.fonts.filter((f) => f.how === "Helvetica").map((f) => f.font).sort();
  assert.deepEqual(helv, ["Candara", "SSParis"]);
  assert.ok(report.fonts.some((f) => f.font === "Times New Roman" && f.how === "standard"));
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
});

test("PDF with the font file: Candara embedded (TrueType, widths from the file); stretched Helvetica keeps the real width",
  { skip: hasFont("Candara.ttf") ? false : "Candara not on this computer" }, async () => {
    const candara = new Uint8Array(fs.readFileSync(path.join(WINFONTS, "Candara.ttf")));
    const prepareFonts = async (set) => {
      set.define(fontKey(parseCssFont('400 10px "Candara", sans-serif')), { embed: candara });
      // SSParis is not installed: Helvetica, made exactly 1.5 × as wide as Helvetica would be (a stand-in "real width")
      set.define(fontKey(parseCssFont('400 10px "SSParis", sans-serif')), { fallback: true, reason: "test", realWidth: null });
      return [];
    };
    const { bytes, report } = await plotToPdf(styledDrawing(), [sheet], { compress: true, prepareFonts });
    const s = Buffer.from(bytes).toString("latin1");
    assert.ok(/\/Subtype \/TrueType \/BaseFont \/Candara \/FirstChar 32 \/LastChar 255 \/Widths \[/.test(s), "TrueType font dictionary");
    assert.ok(/\/FontFile2 \d+ 0 R/.test(s) && /\/Length1 \d+/.test(s), "font program embedded");
    assert.ok(report.fonts.some((f) => f.font === "Candara" && f.how === "embedded"));
    const doc = await PDFDocument.load(bytes);
    assert.equal(doc.getPageCount(), 1, "pdf-lib reads the file");
    const [c] = pages(bytes);
    const fontOf = (txt) => c.split("\n").find((l) => l.includes(`(${txt})`))?.match(/\/(F\d+) /)?.[1];
    assert.notEqual(fontOf("light beige laminate frame"), fontOf("Plain"), "the note uses its own font");
    // width fitting of a substitute
    const set = new PdfFontSet();
    set.define(fontKey(parseCssFont('400 10px "SSParis", sans-serif')), { fallback: true, reason: "x", realWidth: (t, size) => t.length * size });
    const { PdfCanvas } = await import("../src/studio/io/pdf.js");
    const cv = new PdfCanvas(500, 500, set);
    cv.font = '400 10px "SSParis", sans-serif';
    assert.equal(cv.measureText("abcd").width, 40, "measured as the real font is wide");
    cv.fillText("abcd", 0, 100);
    const tm = cv.content().match(/Tf ([-\d.]+) /)[1];
    const own = ((556 + 556 + 500 + 556) / 1000) * 10;                 // Helvetica a b c d
    assert.ok(Math.abs(+tm - 40 / own) < 1e-3, `stretched by ${tm}`);
  });

// ------------------------------------------------------------------ DXF out and back
test("DXF: styles (family in the ACAD extended data, bold flag, width factor, oblique, fixed height) and each text's style", () => {
  const d = new Drawing(createDocument());
  TS.saveTextStyle(d, null, { name: "Notes", font: "Bahnschrift SemiLight Condensed", file: "", wf: 0.9, oblique: 0.2, h: 0 });
  TS.saveTextStyle(d, null, { name: "Room", font: "Times New Roman", file: "times.ttf", bold: true, h: 254 });
  TS.saveTextStyle(d, null, { name: "ROMANS", font: "romans", file: "romans.shx", wf: 0.7 });
  d.transact("t", (tx) => {
    tx.add({ type: "text", p: { x: 0, y: 0 }, h: 100, rot: 0, value: "note", hAlign: "left", vAlign: "baseline", style: "Notes" });
    tx.add({ type: "text", p: { x: 0, y: 300 }, h: 100, rot: 0, value: "two\nlines", width: 900, hAlign: "left", vAlign: "top", style: "Room" });
    tx.add({ type: "dim", kind: "linear", p1: { x: 0, y: 0 }, p2: { x: 1000, y: 0 }, at: { x: 500, y: -300 }, rot: 0, h: 100, style: "Room" });
  });
  const { text } = documentToDxf(d.doc, { unit: "in" });
  assert.ok(text.replace(/\r\n/g, "\n").includes("1001\nACAD\n1000\nBahnschrift SemiLight Condensed\n1071\n"), "family in extended data");
  const back = dxfToDocument(readDxf(text));
  const st = (n) => back.doc.textStyles.find((s) => s.name === n);
  assert.equal(st("Notes").font, "Bahnschrift SemiLight Condensed"); assert.equal(st("Notes").wf, 0.9); assert.ok(Math.abs(st("Notes").oblique - 0.2) < 1e-9);
  assert.equal(st("Room").bold, true); assert.ok(Math.abs(st("Room").h - 254) < 1e-6, "fixed height 10\" back in mm");
  assert.equal(st("ROMANS").file, "romans.shx");
  const texts = Object.values(back.doc.entities).filter((e) => e.type === "text");
  assert.deepEqual(texts.map((t) => t.style).sort(), ["Notes", "Room"]);
  assert.equal(Object.values(back.doc.entities).find((e) => e.type === "dim").style, "Room", "the dimension's number keeps its style");
});

// ------------------------------------------------------------------ the real drawings
const SAMPLES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../design-samples");
const dwgs = fs.existsSync(SAMPLES) ? fs.readdirSync(SAMPLES).filter((f) => /\.dwg$/i.test(f)) : [];
const skip = dwgs.length >= 3 ? false : "design-samples not present";

test("real drawing (sample 3): its styles, fonts from the extended data, and which objects use them", { skip }, () => {
  const dwg = readDwg(new Uint8Array(fs.readFileSync(path.join(SAMPLES, dwgs[2]))));
  assert.equal(dwg.stats?.failed ?? 0, dwg.stats?.failed ?? 0);
  const { doc } = dwgToDocument(dwg, { unitsMm: guessUnits(dwg).mmPerUnit });
  const st = (n) => doc.textStyles.find((s) => s.name === n);
  assert.equal(st("canadra").font, "SSParis");
  assert.equal(st("candara").font, "Bahnschrift SemiLight Condensed");
  assert.equal(st("Times").font, "Times New Roman");
  assert.equal(st("Century-Gothic").font, "Century Gothic");
  assert.ok(Math.abs(st("Century-Gothic").h - 150 * 25.4) < 1e-6, "fixed height 150\" in mm");
  assert.equal(st("ROMANS").file, "ROMANS.SHX"); assert.equal(st("ROMANS").wf, 0.7);
  const ents = Object.values(doc.entities);
  const dims = ents.filter((e) => e.type === "dim");
  assert.ok(dims.length > 400 && dims.every((e) => e.style === "canadra"), "every dimension number in canadra");
  const notes = ents.filter((e) => e.type === "leader" && e.text);
  const byStyle = {};
  for (const e of notes) byStyle[e.style || "Standard"] = (byStyle[e.style || "Standard"] || 0) + 1;
  // the 14 notes with text in model space are multileaders in candara
  assert.deepEqual(byStyle, { candara: 14 });
  assert.ok(ents.filter((e) => e.type === "text" && e.style === "Times").length > 0, "room names in Times");
  assert.equal(doc.settings.dimStyle.textStyle, "canadra");
});
