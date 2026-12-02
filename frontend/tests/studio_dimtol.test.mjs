// Mood Design Studio — AutoCAD's Alternate Units and Tolerances tabs (Dimension Style Manager, part 2): how the value,
// its tolerance and the alternate value are written; how they are drawn (stacked, at DIMTFAC, by DIMTOLJ / DIMTALN);
// styles, the typed variables (DIMTOL, DIMTP, DIMALT …), DXF out and back. Expected values are worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../src/studio/core/entities.js";
import * as DS from "../src/studio/core/dimstyles.js";
import { composeDimText, dimTextLength, plainDimText, stacked, sized, tolBaselines, tolReach, validAltUnits, validTolerance } from "../src/studio/core/dimformat.js";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import { getVar, setVar } from "../src/studio/core/sysvars.js";
import { fillTextLine, textRuns } from "../src/studio/render/textline.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";
import { readDxf } from "../src/studio/io/dxf/read.js";
import { dxfToDocument } from "../src/studio/io/dxfImport.js";

const close = (a, b, eps = 1e-6, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ""} ${a} ≠ ${b}`);
const MM2 = { kind: "dec", unit: "mm", prec: 2 };
const DEV = { m: "dev", up: 0.1, lo: 0.05, prec: 2 };
const INCH3 = { f: 1 / 25.4, fmt: { kind: "dec", prec: 3 } };
const text = (o) => composeDimText({ n: 25, base: MM2, core: "25.00", ...o });
const LIN = { id: "d", layer: "L0", type: "dim", kind: "linear", p1: { x: 0, y: 0 }, p2: { x: 25, y: 0 }, at: { x: 12.5, y: 10 }, rot: 0, h: 2.5, fmt: MM2 };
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
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const dims = () => drawing.doc.order.map((id) => drawing.get(id)).filter((e) => e.type === "dim");
  return { drawing, eng, type, log, dims };
}

// ---------------------------------------------------------------- the text
test("Tolerances: deviation stacked +up over -low, symmetrical ±, limits; signs and zero; precision; zeros", () => {
  assert.equal(text({ tol: DEV }), `25.00${stacked("+0.10", "-0.05")}`);
  assert.equal(text({ tol: { ...DEV, lo: -0.02 } }), `25.00${stacked("+0.10", "+0.02")}`, "a negative DIMTM is written with a plus");
  assert.equal(text({ tol: { ...DEV, up: 0 } }), `25.00${stacked("0", "-0.05")}`, "an exact zero has no sign");
  assert.equal(text({ tol: { m: "sym", up: 0.1, lo: 0.1, prec: 1 } }), `25.00${sized("±0.1")}`);
  assert.equal(text({ tol: { ...DEV, m: "lim" } }), stacked("25.10", "24.95"), "limits replace the value: 25 + 0.1 over 25 - 0.05");
  assert.equal(text({ tol: { ...DEV, prec: 3, trim: true } }), `25.00${stacked("+0.1", "-0.05")}`, "DIMTZIN 8: trailing zeros");
  assert.equal(text({ tol: { ...DEV, zLead: true } }), `25.00${stacked("+.10", "-.05")}`, "DIMTZIN 4: leading zero");
  assert.equal(text({ tol: DEV, pre: "R", suf: " mm" }), `R25.00 mm${stacked("+0.10", "-0.05")}`, "the tolerance follows the suffix");
  // a feet-inch value: the tolerance in fractions of an inch, 2^prec (prec 2 = quarters)
  assert.equal(composeDimText({ n: 72, base: { kind: "arch", den: 16 }, core: "6'-0\"", tol: { m: "sym", up: 0.5, lo: 0.5, prec: 2 } }), `6'-0"${sized("±1/2\"")}`);
  // angles: degrees
  const a = E.dimGeometry({ type: "dim", kind: "angular", c: { x: 0, y: 0 }, p1: { x: 10, y: 0 }, p2: { x: 0, y: 10 }, at: { x: 7, y: 7 }, h: 2.5, dv: { tol: { m: "dev", up: 0.5, lo: 0.2, prec: 1 } } });
  assert.equal(a.text.value, `90°${stacked("+0.5°", "-0.2°")}`);
  assert.equal(a.measure, "90°", "the measured value alone stays the measure (Properties, messages)");
});

test("Alternate units: [value × DIMALTF] after or below, format, precision, rounding, prefix / suffix, its tolerance", () => {
  assert.equal(text({ alt: INCH3 }), "25.00 [0.984]", "25 mm / 25.4 = 0.984 in");
  assert.equal(text({ alt: { ...INCH3, below: true } }), "25.00\n[0.984]");
  assert.equal(text({ alt: { f: 1 / 25.4, fmt: { kind: "dec", prec: 1, rnd: 0.5 } } }), "25.00 [1.0]", "0.984 rounded to 0.5 → 1.0");
  assert.equal(text({ alt: { f: 1 / 25.4, fmt: { kind: "dec", prec: 2, prefix: "~", suffix: " in" } } }), "25.00 [~0.98 in]");
  assert.equal(composeDimText({ n: 31.75, base: MM2, core: "31.75", alt: { f: 1 / 25.4, fmt: { kind: "frac", den: 16 } } }), "31.75 [1 1/4\"]", "31.75 mm = 1 1/4\"");
  assert.equal(composeDimText({ n: 12, base: { kind: "dec", unit: "in", prec: 2 }, core: "12.00\"", alt: { f: 25.4, fmt: { kind: "dec", prec: 0 } } }), "12.00\" [305]", "inches → mm: 304.8 → 305");
  // the alternate value's tolerance: × DIMALTF, at DIMALTTD (0.1 / 25.4 = 0.0039 → 0.004; 0.05 / 25.4 = 0.00197 → 0.002)
  assert.equal(text({ tol: { ...DEV, altPrec: 3 }, alt: INCH3 }), `25.00${stacked("+0.10", "-0.05")} [0.984${stacked("+0.004", "-0.002")}]`);
  assert.equal(text({ tol: { ...DEV, m: "lim", altPrec: 3 }, alt: INCH3 }), `${stacked("25.10", "24.95")} [${stacked("0.988", "0.982")}]`, "25.1 / 25.4 = 0.988; 24.95 / 25.4 = 0.982");
  // switched off: kept, not written
  assert.equal(text({ tol: { ...DEV, off: true }, alt: { ...INCH3, off: true } }), "25.00");
});

test("the dimension's own text: <> is the value with its tolerance, [] the alternate value; plain text stays as written", () => {
  assert.equal(text({ tol: DEV, alt: INCH3, override: "<> TYP" }), `25.00${stacked("+0.10", "-0.05")} TYP [0.984${stacked("+0.00", "-0.00")}]`);
  assert.equal(text({ alt: INCH3, override: "<> ([])" }), "25.00 (0.984)", "[] placed by hand: no second alternate value");
  assert.equal(text({ tol: DEV, alt: INCH3, override: "TYP" }), "TYP", "no <>: no tolerance, no alternate value");
  assert.equal(text({ override: "<> TYP" }), "25.00 TYP");
  // on a dimension
  const g = E.dimGeometry({ ...LIN, text: "<> MAX", dv: { tol: DEV } });
  assert.equal(g.text.value, `25.00${stacked("+0.10", "-0.05")} MAX`);
  assert.equal(g.measure, "25.00");
});

// ---------------------------------------------------------------- drawn
test("drawn: the stack's lines by DIMTOLJ, at DIMTFAC; text above the line moves off it by what the stack reaches", () => {
  // middle (j 1), height 1, cap 0.718: gap 0.35; upper baseline = -0.359 - 0.175, lower = -0.359 + 0.175 + 0.718
  const m = tolBaselines(1, 1);
  close(m.up, -0.534); close(m.dn, 0.534);
  const b = tolBaselines(0.5, 0), t = tolBaselines(0.5, 2);
  close(b.dn, 0, 1e-12, "bottom: the lower line on the value's baseline"); close(b.up, -0.359 - 0.175);
  close(t.up, -0.718 + 0.359, 1e-9, "top: the upper line's top at the value's cap height");
  assert.deepEqual(tolReach("25.00", 1, 1), { below: 0, above: 0 });
  close(tolReach(`25${stacked("+1", "-1")}`, 1, 1).below, 0.534);
  // length: the stack counts as its wider line at DIMTFAC (+0.3)
  close(dimTextLength(`25.00${stacked("+0.10", "-0.05")}`, 0.5), 5 + 5.3 * 0.5);
  // a dimension: text above the line (DIMTAD 1) with a stack sits higher than without (by 0.534 - 0.2 heights)
  const plain = E.dimGeometry({ ...LIN, dv: {} }), tol = E.dimGeometry({ ...LIN, dv: { tol: DEV } });
  close(tol.text.p.y - plain.text.p.y, (0.534 - 0.2) * 2.5, 1e-3);
  assert.deepEqual(tol.text.tol, { f: 1, j: 1, aln: 0 });
  assert.deepEqual(E.dimGeometry({ ...LIN, dv: { tol: { ...DEV, j: 0, aln: 1 }, tfac: 0.6 } }).text.tol, { f: 0.6, j: 0, aln: 1 });
  assert.equal(plain.text.tol, undefined);
  // the alternate value below: the value over the line, the alternate value under it, each clear of it by the gap (0.75)
  // h 2.5: first baseline 0.75 + 0.2 × 2.5 above the line (y 10); spacing 0.6 + 0.2 + 0.718 = 1.518 heights
  const below = E.dimGeometry({ ...LIN, dv: { alt: { ...INCH3, below: true } } });
  assert.equal(below.text.vAlign, "baseline");
  close(below.text.p.y, 11.25, 1e-9);
  close(below.text.ls, 1.518, 1e-9);
  close(below.text.p.y - below.text.ls * 2.5 + 0.718 * 2.5, 10 - 0.75, 1e-9, "the second line's top is the gap under the line");
  assert.equal(E.textLines(below.text).length, 2);
  // with a stack on the second line (middle, height 1: 0.534 above its cap) the lines open up so it stays clear too
  const both = E.dimGeometry({ ...LIN, dv: { tol: DEV, alt: { ...INCH3, below: true } } });
  close(both.text.p.y, 10 + 0.75 + 0.534 * 2.5, 1e-3, "the first line's stack reaches 0.534 below its baseline");
  close(both.text.p.y - both.text.ls * 2.5 + (0.718 + 0.534) * 2.5, 10 - 0.75, 1e-3, "the second line's stack top is the gap under the line");
  // older dimensions (no dv) are as before
  assert.equal(E.dimGeometry({ ...LIN }).text.value, "25.00");
});

test("renderer: a stack is two lines at DIMTFAC × size, lined up on the decimal separator or the sign", () => {
  assert.deepEqual(textRuns(`25${stacked("+0.1", "-10.05")} [1]`, false), [{ s: "25" }, { up: "+0.1", dn: "-10.05" }, { s: " [1]" }]);
  assert.deepEqual(textRuns(`R5${sized("±0.1")}`, false), [{ s: "R5" }, { one: "±0.1" }]);
  const calls = [];
  const ctx = { font: "", textAlign: "left", textBaseline: "alphabetic", fillStyle: "#000", lineWidth: 1, strokeStyle: "#000",
    measureText: (s) => ({ width: String(s).length * 10 }), fillText: (s, x, y) => calls.push({ s, x, y, font: ctx.font }),
    beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} };
  fillTextLine(ctx, `25${stacked("+0.1", "-10.05")}`, 0, 0, 20, "Arial", false, { f: 0.5, j: 1, aln: 0 });
  assert.deepEqual(calls.map((c) => c.s), ["25", "+0.1", "-10.05"]);
  assert.match(calls[1].font, /^10px/, "the tolerance at DIMTFAC 0.5 × 20 px");
  assert.ok(calls[2].y > calls[1].y, "the lower value below the upper one");
  // separators lined up: "+0" is 2 characters before its ".", "-10" is 3 → the upper line starts 1 character (10 px) later
  close(calls[1].x - calls[2].x, 10);
  calls.length = 0;
  fillTextLine(ctx, `25${stacked("+0.1", "-10.05")}`, 0, 0, 20, "Arial", false, { f: 0.5, j: 1, aln: 1 });
  close(calls[1].x, calls[2].x, 1e-9, "operational symbols lined up: both lines start together");
  calls.length = 0;
  fillTextLine(ctx, "25.00", 0, 0, 20, "Arial");
  assert.deepEqual(calls.map((c) => c.s), ["25.00"], "a line without a stack is drawn as before");
});

// ---------------------------------------------------------------- styles and variables
test("styles: tolerances and alternate units are kept, checked, given to new dimensions and followed on Modify", () => {
  assert.ok(validTolerance(DEV) && validAltUnits(INCH3));
  assert.ok(!validTolerance({ ...DEV, m: "x" }) && !validTolerance({ ...DEV, prec: 9 }) && !validAltUnits({ f: 0, fmt: { kind: "dec", prec: 2 } }));
  assert.deepEqual(DS.cleanVars({ tol: DEV, alt: INCH3 }), { tol: DEV, alt: INCH3 });
  assert.deepEqual(DS.cleanVars({ tol: { m: "x" }, alt: { f: -1 } }), {}, "a damaged value is dropped");
  const look = DS.dimLook({ tol: DEV, alt: INCH3 });
  assert.deepEqual(look.dv, { tol: DEV, alt: INCH3 });
  assert.deepEqual(DS.dimLook({ tol: { ...DEV, off: true } }).dv, {}, "switched off: not given to new dimensions");
  const t = setup();
  DS.createStyle(t.drawing, "TOL", "Standard", { textHeight: 2.5, fmt: MM2, tol: DEV });
  DS.setCurrent(t.drawing, "TOL");
  t.type("DLI", "0,0", "25,0", "12.5,10");
  const d = t.dims()[0];
  assert.equal(E.dimGeometry(d, t.drawing.doc.settings.units).text.value, `25.00${stacked("+0.10", "-0.05")}`);
  DS.modifyStyle(t.drawing, "TOL", { ...DS.savedVars(t.drawing.doc, "TOL"), tol: { ...DEV, up: 0.2 }, alt: INCH3 });
  assert.equal(E.dimGeometry(t.drawing.get(d.id), t.drawing.doc.settings.units).text.value, `25.00${stacked("+0.20", "-0.05")} [0.984${stacked("+0.01", "-0.00")}]`);
  const rows = Object.fromEntries(DS.compareStyles(DS.savedVars(t.drawing.doc, "TOL")).map((r) => [r.variable, r.a]));
  assert.equal(rows.DIMTOL, "On"); assert.equal(rows.DIMLIM, "Off"); assert.equal(rows.DIMTP, "0.2"); assert.equal(rows.DIMTM, "0.05");
  assert.equal(rows.DIMALT, "On"); assert.equal(rows.DIMALTD, "3"); assert.equal(rows.DIMALTU, "2"); close(+rows.DIMALTF, 1 / 25.4, 1e-6);
  const diff = DS.compareStyles(DS.savedVars(t.drawing.doc, "Standard"), DS.savedVars(t.drawing.doc, "TOL")).map((r) => r.variable);
  for (const v of ["DIMTOL", "DIMTP", "DIMTM", "DIMALT", "DIMALTF"]) assert.ok(diff.includes(v), v);
  // a document keeps them (and drops damaged ones)
  const doc = createDocument();
  doc.dimStyles = [{ name: "Standard", tol: DEV }, { name: "B", tol: { m: "?" } }];
  const v = validateDocument(doc);
  const ok = v.doc || doc;
  assert.deepEqual(DS.findStyle(ok, "Standard").tol, DEV);
  assert.equal(DS.findStyle(ok, "B").tol, undefined);
});

test("DIMZIN / DIMTZIN / DIMALTZ numbers as AutoCAD: 0 = no 0' and no 0\", 1 = both, 2 = 0' only, 3 = 0\" only; decimals: 4 / 8", () => {
  const z = (fmt) => DS.compareStyles({ fmt }).find((r) => r.variable === "DIMZIN").a;
  assert.equal(z({ kind: "arch", den: 16, z0in: true }), "0");
  assert.equal(z({ kind: "arch", den: 16, zeroFt: true }), "1");
  assert.equal(z({ kind: "arch", den: 16, zeroFt: true, z0in: true }), "2");
  assert.equal(z({ kind: "arch", den: 16 }), "3");
  assert.equal(z({ kind: "dec", unit: "mm", prec: 2, trim: true, zLead: true }), "12");
  assert.equal(z({ kind: "dec", unit: "mm", prec: 2 }), "0", "decimals have no feet part");
  const r = DS.compareStyles({ fmt: { kind: "dec", unit: "mm", prec: 2 }, tol: { ...DEV, trim: true }, alt: { f: 1, fmt: { kind: "dec", prec: 2, zLead: true } } });
  assert.equal(r.find((x) => x.variable === "DIMTZIN").a, "8");
  assert.equal(r.find((x) => x.variable === "DIMALTZ").a, "4");
});

test("typed variables: DIMTP / DIMTM kept while DIMTOL is 0; DIMTOL ± or deviations; DIMLIM; DIMALT, DIMALTF, DIMALTD; DIMTFAC", () => {
  const t = setup();
  const env = { drawing: t.drawing };
  DS.setCurrent(t.drawing, "Standard");                                     // the drawing gets its style table
  const sv = (n, v) => { const r = setVar(env, n, String(v)); assert.ok(r.ok !== false, `${n} ${v}: ${r.error || ""}`); };
  sv("DIMTP", 0.1); sv("DIMTM", 0.1);
  assert.equal(getVar(env, "DIMTOL").value ?? getVar(env, "DIMTOL"), 0);
  assert.equal(t.drawing.doc.settings.dimStyle.tol.off, true, "kept, switched off");
  sv("DIMTOL", 1);
  assert.equal(t.drawing.doc.settings.dimStyle.tol.m, "sym", "DIMTP = DIMTM: ±");
  sv("DIMTM", 0.05);
  assert.equal(t.drawing.doc.settings.dimStyle.tol.m, "dev");
  sv("DIMLIM", 1);
  assert.equal(t.drawing.doc.settings.dimStyle.tol.m, "lim");
  assert.equal(getVar(env, "DIMTOL").value ?? getVar(env, "DIMTOL"), 0, "DIMLIM turns DIMTOL off");
  sv("DIMTDEC", 3); sv("DIMTFAC", 0.7);
  assert.equal(t.drawing.doc.settings.dimStyle.tol.prec, 3);
  assert.equal(t.drawing.doc.settings.dimStyle.tfac, 0.7);
  sv("DIMALT", 1);
  const a = t.drawing.doc.settings.dimStyle.alt;
  assert.equal(a.off, undefined);
  close(a.f, 1 / 25.4, 1e-12, "a millimetre drawing: inches beside it");
  sv("DIMALTF", 0.0394); sv("DIMALTD", 1);
  assert.deepEqual(t.drawing.doc.settings.dimStyle.alt, { f: 0.0394, fmt: { kind: "dec", prec: 1 } });
  sv("DIMALT", 0);
  assert.equal(t.drawing.doc.settings.dimStyle.alt.off, true);
  // they show as overrides of the current style
  assert.ok(DS.describeOverrides(t.drawing.doc).some((l) => l.startsWith("Generate dimension limits = On")));
});

// ---------------------------------------------------------------- DXF
test("DXF: DIMTOL DIMLIM DIMTP DIMTM DIMTDEC DIMTOLJ DIMALT DIMALTF DIMALTD DIMALTU DIMAPOST in the style; stacks as \\S+^-; back again", () => {
  const t = setup();
  DS.createStyle(t.drawing, "TOL", "Standard", { textHeight: 2.5, fmt: MM2, tfac: 0.7, tol: { ...DEV, j: 0 },
    alt: { f: 1 / 25.4, fmt: { kind: "dec", prec: 3, suffix: " in" }, below: true } });
  DS.createStyle(t.drawing, "LIM", "Standard", { textHeight: 2.5, fmt: MM2, tol: { ...DEV, m: "lim" } });
  DS.setCurrent(t.drawing, "TOL");
  t.type("DLI", "0,0", "25,0", "12.5,10");
  DS.setCurrent(t.drawing, "LIM");
  t.type("DLI", "0,50", "40,50", "20,60");
  const dxf = documentToDxf(t.drawing.doc).text;
  const tables = dxf.slice(dxf.indexOf("AcDbDimStyleTable"), dxf.indexOf("ENDTAB", dxf.indexOf("AcDbDimStyleTable")));
  const recOf = (name) => { const at = tables.search(new RegExp(`\\n2\\r?\\n${name}\\r?\\n`)); const next = tables.indexOf("DIMSTYLE", at + 5); return tables.slice(at, next > 0 ? next : undefined); };
  const has = (rec, code, value) => assert.match(rec, new RegExp(`\\n${code}\\r?\\n${value}\\r?\\n`), `${code} = ${value}`);
  const T = recOf("TOL");
  has(T, 71, 1); has(T, 72, 0); has(T, 47, "0\\.1"); has(T, 48, "0\\.05"); has(T, 272, 2); has(T, 283, 0); has(T, 146, "0\\.7");
  has(T, 170, 1); has(T, 171, 3); has(T, 273, 2); has(T, 3, "<>\\\\X"); has(T, 4, "\\[\\] in");
  assert.match(T, /\n143\r?\n0\.0393700787/, "DIMALTF = 1 / 25.4 (a millimetre drawing)");
  const L = recOf("LIM");
  has(L, 71, 0); has(L, 72, 1);
  // the dimension's block: AutoCAD's tolerance stack at DIMTFAC, the alternate value on the next line
  assert.match(dxf, /\n1\r?\n25\.00\{\\H0\.7x;\\S\+0\.10\^-0\.05;\}\\P\[0\.984 in\{\\H0\.7x;\\S\+0\.00\^-0\.00;\}\]\r?\n/);
  assert.match(dxf, /\{\\S40\.10\^39\.95;\}/, "limits: 40 + 0.1 over 40 - 0.05");
  // back
  const back = dxfToDocument(readDxf(dxf)).doc;
  const tol = DS.findStyle(back, "TOL"), lim = DS.findStyle(back, "LIM");
  assert.equal(tol.tol.m, "dev"); close(tol.tol.up, 0.1); close(tol.tol.lo, 0.05); assert.equal(tol.tol.j, 0); assert.equal(tol.tfac, 0.7);
  close(tol.alt.f, 1 / 25.4, 1e-9); assert.equal(tol.alt.below, true); assert.equal(tol.alt.fmt.suffix, " in"); assert.equal(tol.alt.fmt.prec, 3);
  assert.equal(lim.tol.m, "lim");
  const texts = (doc) => Object.values(doc.entities).filter((e) => e.type === "dim").map((e) => E.dimGeometry(e, doc.settings.units).text.value).sort();
  assert.deepEqual(texts(back), texts(t.drawing.doc), "each dimension writes the same text after the round trip");
});

test("a tolerance AutoCAD drew that the style does not give (as in a DWG): the value stays live, the drawn tolerance follows it", () => {
  // dimension blocks hold AutoCAD's MTEXT "25.00\S+0.10^-0.05;", but the style says DIMTOL 0 (a DWG's styles are not read)
  const t = setup();
  DS.createStyle(t.drawing, "TOLS", "Standard", { textHeight: 2.5, fmt: MM2, tol: DEV });
  DS.createStyle(t.drawing, "LIMS", "Standard", { textHeight: 2.5, fmt: MM2, tol: { ...DEV, m: "lim" } });
  DS.setCurrent(t.drawing, "TOLS");
  t.type("DLI", "0,0", "25,0", "12.5,10");
  DS.setCurrent(t.drawing, "LIMS");
  t.type("DLI", "0,50", "40,50", "20,60");
  let dxf = documentToDxf(t.drawing.doc).text;
  dxf = dxf.replace(/(\n2\r?\nTOLS\r?\n[\s\S]*?\n71\r?\n)1(\r?\n)/, "$10$2").replace(/(\n2\r?\nLIMS\r?\n[\s\S]*?\n72\r?\n)1(\r?\n)/, "$10$2");
  const back = dxfToDocument(readDxf(dxf)).doc;
  assert.equal(DS.findStyle(back, "TOLS").tol, undefined, "the style has no tolerance now");
  const [d, lim] = ["TOLS", "LIMS"].map((n) => Object.values(back.entities).find((e) => e.type === "dim" && e.dstyle === n));
  assert.equal(d.text, `<>${stacked("+0.10", "-0.05")}`, "the measured value stays live, the tolerance follows it");
  assert.equal(d.dv, undefined);
  assert.equal(E.dimGeometry(d, back.settings.units).text.value, `25.00${stacked("+0.10", "-0.05")}`);
  assert.equal(E.dimGeometry({ ...d, p2: { x: 30, y: 0 } }, back.settings.units).text.value, `30.00${stacked("+0.10", "-0.05")}`, "moved: the value follows");
  assert.equal(lim.text, stacked("40.10", "39.95"), "limits are the whole text: kept as written");
  assert.equal(plainDimText(lim.text), "40.10/39.95");
});
