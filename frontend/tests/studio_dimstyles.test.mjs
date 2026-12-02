// Mood Design Studio — AutoCAD's Dimension Style Manager: number formats of the Primary Units tab, the 20 arrowheads, what
// the Lines / Text / Fit tabs do to a dimension's drawing, named styles (New, Set Current, Modify, Override, Rename, Delete,
// Compare), -DIMSTYLE, Properties' Dim style, DXF out and back. Expected values are worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import * as G from "../src/studio/core/geom.js";
import * as E from "../src/studio/core/entities.js";
import * as DS from "../src/studio/core/dimstyles.js";
import { dimNumber, formatDimAngle, formatDimValue, validDimFormat } from "../src/studio/core/dimformat.js";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import { explode } from "../src/studio/core/modify.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";
import { readDxf } from "../src/studio/io/dxf/read.js";
import { dxfToDocument } from "../src/studio/io/dxfImport.js";

const close = (a, b, eps = 1e-6, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ""} ${a} ≠ ${b}`);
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
const LIN = { id: "d", layer: "L0", type: "dim", kind: "linear", p1: { x: 0, y: 0 }, p2: { x: 2400, y: 0 }, at: { x: 1200, y: -500 }, rot: 0, h: 100 };
const parts = (g) => Object.fromEntries(g.parts.map((p) => [p.k, p.segs.length]));

// ---------------------------------------------------------------- Primary Units
test("Primary Units: engineering, scientific, separator, leading / trailing zeros, 0 inches, prefix and suffix", () => {
  assert.equal(formatDimValue(2070.1, { kind: "eng", prec: 2 }), "6'-9.50\"", "81.5\" = 6 ft 9.50 in");
  assert.equal(formatDimValue(1828.8, { kind: "eng", prec: 2, z0in: true }), "6'", "72\": zero inches dropped");
  assert.equal(formatDimValue(1828.8, { kind: "arch", den: 2, z0in: true }), "6'");
  assert.equal(formatDimValue(1828.8, { kind: "arch", den: 2 }), "6'-0\"", "without 0 inches suppression");
  assert.equal(formatDimValue(12.7, { kind: "dec", unit: "in", prec: 2, zLead: true, mark: "" }), ".50");
  assert.equal(formatDimValue(1234.5, { kind: "dec", unit: "mm", prec: 1, dsep: "," }), "1234,5");
  assert.equal(formatDimValue(2070.1, { kind: "sci", unit: "mm", prec: 2 }), "2.07E+03");
  assert.equal(formatDimValue(0.05, { kind: "sci", unit: "mm", prec: 1 }), "5.0E-02");
  assert.equal(dimNumber(300, { kind: "dec", unit: "mm", prec: 0, suffix: " TYP" }, "R"), "R300 TYP");
  assert.equal(dimNumber(300, { kind: "dec", unit: "mm", prec: 0, prefix: "RAD " }, "R"), "RAD 300", "a prefix replaces R, as AutoCAD");
  assert.ok(validDimFormat({ kind: "eng", prec: 2 }) && !validDimFormat({ kind: "eng", prec: 9 }) && !validDimFormat({ kind: "dec", unit: "mm", prec: 0, dsep: ";" }));
});
test("angular units: decimal degrees, degrees-minutes-seconds, gradians, radians; zeros", () => {
  const a = (45.5042 * Math.PI) / 180;
  assert.deepEqual([0, 1, 2, 3].map((p) => formatDimAngle(a, { kind: "dms", prec: p })), ["46°", "45°30'", "45°30'15\"", "45°30'15.1\""]);
  assert.equal(formatDimAngle(Math.PI / 4, { kind: "grad", prec: 2 }), "50.00g");
  assert.equal(formatDimAngle(Math.PI / 4, { kind: "rad", prec: 3, zLead: true }), ".785r");
  assert.equal(formatDimAngle(Math.PI / 4, { kind: "deg", prec: 2, zTrail: true }), "45°");
  const ang = { id: "a", layer: "L0", type: "dim", kind: "angular", c: { x: 0, y: 0 }, p1: { x: 1000, y: 0 }, p2: { x: 0, y: 1000 }, at: { x: 500, y: 500 }, rot: 0, h: 50 };
  assert.equal(E.dimGeometry({ ...ang, dv: { afmt: { kind: "dms", prec: 1 } } }).measure, "90°00'");
});

// ---------------------------------------------------------------- arrowheads
test("the 20 arrowheads: closed filled (a filled triangle 1/3 as wide as long), dots, ticks, boxes, datum, integral, none", () => {
  assert.equal(E.ARROW_TYPES.length, 20);
  assert.deepEqual(DS.ARROWHEADS.map((a) => a[0]), E.ARROW_TYPES, "the Manager lists every arrowhead the drawing can draw");
  const at = (type) => E.endMarkGeometry({ x: 0, y: 0 }, { x: 1, y: 0 }, type, 30);
  const cf = at("arrow");
  assert.equal(cf.fills.length, 1);
  assert.deepEqual(cf.fills[0].pts.map((p) => [Math.round(p.x), Math.round(p.y)]), [[0, 0], [30, 5], [30, -5]]);
  assert.deepEqual(at("none"), { segs: [], arcs: [], fills: [] });
  assert.equal(at("dot").fills[0].r, 6, "a dot: radius 0.2 × size");
  assert.equal(at("dotblank").arcs.length, 1); assert.equal(at("dotblank").fills.length, 0);
  assert.equal(at("origin2").arcs.length, 2);
  assert.equal(at("boxfilled").fills.length, 1); assert.equal(at("boxblank").segs.length, 4);
  assert.equal(at("closed").segs.length, 4, "closed: outline + the line to the tip");
  assert.equal(at("integral").arcs.length, 2);
  const t = at("tick").segs[0];
  close(G.dist(t[0], t[1]), 30); close(Math.abs(G.angleOf(t[0], t[1]) % Math.PI), Math.PI / 4);
  for (const type of E.ARROW_TYPES) assert.ok(E.isValid({ ...LIN, arrow: type, dv: {} }), type);
  // first and second arrowheads differ
  const g = E.dimGeometry({ ...LIN, arrow: "dot", dv: { arrow2: "boxfilled" } });
  assert.deepEqual(g.marks.map((m) => m.type), ["dot", "boxfilled"]);
});

// ---------------------------------------------------------------- what the tabs do to the drawing
test("older dimensions (no dv) look as before; dv: {} = AutoCAD's defaults (text above, both inside when they fit)", () => {
  const old = E.dimGeometry(LIN), now = E.dimGeometry({ ...LIN, dv: {} });
  assert.deepEqual(old.text, { p: { x: 1200, y: -470 }, h: 100, rot: 0, value: "2400", hAlign: "center", vAlign: "bottom" });
  assert.deepEqual(now.text.p, old.text.p);
  assert.deepEqual(parts(now), { dim: 1, ext1: 1, ext2: 1, mark: 6 });
  assert.deepEqual(now.fit, { textIn: true, arrowsIn: true });
});
test("Fit: best fit, arrows first, text first, both, always keep text inside, suppress arrows, line between", () => {
  // 200 long, text "200" ≈ 186 wide + 2 × 30 gap = 246: the text does not fit; 2 arrows (200) just do
  const sh = { ...LIN, p2: { x: 200, y: 0 } };
  const fit = (dv) => E.dimGeometry({ ...sh, dv }).fit;
  assert.deepEqual(fit({}), { textIn: false, arrowsIn: true }, "best fit: the text goes outside");
  close(E.dimGeometry({ ...sh, dv: {} }).text.p.x, 200 + 30 + 93, 1e-6, "past ext line 2: gap + half the text");
  assert.deepEqual(fit({ atfit: 0 }), { textIn: false, arrowsIn: false });
  assert.deepEqual(fit({ atfit: 1 }), { textIn: false, arrowsIn: false }, "arrows first: out, then the text does not fit either");
  assert.deepEqual(fit({ atfit: 2 }), { textIn: false, arrowsIn: true });
  assert.deepEqual(fit({ tix: true }), { textIn: true, arrowsIn: false });
  // 300 long: the text fits (246) but not with the arrows (446): best fit moves the arrows
  const mid = { ...LIN, p2: { x: 300, y: 0 } };
  const g = E.dimGeometry({ ...mid, dv: {} });
  assert.deepEqual(g.fit, { textIn: true, arrowsIn: false });
  assert.equal(parts(g).dim, 2, "no line between the extension lines: two outside stubs");
  assert.equal(parts(E.dimGeometry({ ...mid, dv: { tofl: true } })).dim, 1, "DIMTOFL: one line through");
  assert.equal(E.dimGeometry({ ...mid, dv: { soxd: true } }).marks.length, 0, "DIMSOXD: arrows that do not fit are not drawn");
  // ticks sit on the extension lines: they never move outside
  assert.deepEqual(E.dimGeometry({ ...mid, arrow: "tick", dv: {} }).fit, { textIn: true, arrowsIn: true });
  // over the dimension line with a leader (DIMTMOVE 1) when the text is outside
  assert.equal(parts(E.dimGeometry({ ...sh, dv: { tmove: 1 } })).leader, 1);
  assert.equal(parts(E.dimGeometry({ ...sh, dv: { tmove: 2 } })).leader, undefined);
});
test("Text: vertical (centred breaks the line, below, outside), horizontal (at / over an extension line), alignment, direction, gap", () => {
  const c = E.dimGeometry({ ...LIN, dv: { tad: 0 } });
  assert.equal(c.text.vAlign, "middle"); assert.deepEqual(c.text.p, { x: 1200, y: -500 });
  assert.equal(parts(c).dim, 2, "the dimension line stops either side of the text");
  const b = E.dimGeometry({ ...LIN, dv: { tad: 4 } });
  assert.equal(b.text.vAlign, "top"); close(b.text.p.y, -530);
  // outside: away from the measured points (they are above the line here, so the text goes below)
  assert.equal(E.dimGeometry({ ...LIN, dv: { tad: 2 } }).text.vAlign, "top");
  assert.equal(E.dimGeometry({ ...LIN, at: { x: 1200, y: 500 }, dv: { tad: 2 } }).text.vAlign, "bottom");
  // at extension line 1: 2 arrow sizes + the gap + half the text from it
  close(E.dimGeometry({ ...LIN, dv: { just: 1 } }).text.p.x, 200 + 30 + 124);
  close(E.dimGeometry({ ...LIN, dv: { just: 2 } }).text.p.x, 2400 - 354);
  const over = E.dimGeometry({ ...LIN, dv: { just: 3 } }).text;
  close(over.rot, Math.PI / 2); close(over.p.y, -500 - 50 - 30 - 124, 1e-6, "past the dimension line, along extension line 1");
  // horizontal text on a vertical dimension: level, centred on the line (which breaks)
  const v = E.dimGeometry({ ...LIN, p2: { x: 0, y: 2400 }, at: { x: -500, y: 1200 }, rot: Math.PI / 2, dv: { talign: "horizontal" } });
  assert.equal(v.text.rot, 0); assert.equal(v.text.vAlign, "middle"); assert.equal(parts(v).dim, 2);
  close(E.dimGeometry({ ...LIN, dv: { tdir: 1 } }).text.rot, Math.PI, 1e-9, "right-to-left: turned over");
  close(E.dimGeometry({ ...LIN, dv: { gap: 50 } }).text.p.y, -450);
  const fr = E.dimGeometry({ ...LIN, dv: { frame: true, tfill: 2, tfillc: "#ffff00", clrt: "#00ff00" } });
  assert.equal(parts(fr).frame, 4); assert.deepEqual([fr.textFill.mode, fr.textFill.color], [2, "#ffff00"]);
  assert.equal(E.dimPartStyle({ ...LIN, dv: { clrt: "#00ff00" } }, "text").color, "#00ff00");
});
test("Lines: suppress dimension / extension lines, extend beyond ticks, fixed-length extension lines, per-part colour and linetype", () => {
  assert.deepEqual(parts(E.dimGeometry({ ...LIN, dv: { se1: true } })), { dim: 1, ext2: 1, mark: 6 });
  const half = E.dimGeometry({ ...LIN, dv: { sd2: true } });
  assert.deepEqual(half.parts.find((p) => p.k === "dim").segs.map(([a, b]) => [a.x, b.x]), [[0, 1200]], "only the first half");
  assert.equal(half.marks.length, 1, "and only its arrow");
  const dle = E.dimGeometry({ ...LIN, arrow: "tick", dv: { dle: 60 } }).parts.find((p) => p.k === "dim").segs[0];
  assert.deepEqual([dle[0].x, dle[1].x], [-60, 2460]);
  assert.equal(E.dimGeometry({ ...LIN, dv: { dle: 60 } }).parts.find((p) => p.k === "dim").segs[0][0].x, 0, "not with arrowheads");
  const fx = E.dimGeometry({ ...LIN, dv: { fxl: 200 } }).parts.find((p) => p.k === "ext1").segs[0];
  assert.deepEqual([fx[0].y, fx[1].y], [-300, -550], "200 back from the dimension line, 50 past it");
  const st = { ...LIN, linetype: "dashed", lineweight: 0.13, dv: { clrd: "#ff0000", clre: "#0000ff", lte1: "center", lwe: 0.25 } };
  assert.deepEqual(E.dimPartStyle(st, "dim"), { color: "#ff0000", linetype: "dashed", lineweight: 0.13 });
  assert.deepEqual(E.dimPartStyle(st, "ext1"), { color: "#0000ff", linetype: "center", lineweight: 0.25 });
  assert.deepEqual(E.dimPartStyle(st, "ext2"), { color: "#0000ff", linetype: "dashed", lineweight: 0.25 });
  assert.deepEqual(E.dimPartStyle(st, "mark"), { color: "#ff0000", linetype: "continuous", lineweight: 0.13 });
});
test("centre marks on radius / diameter dimensions outside the circle; text placed by hand; the text grip", () => {
  const r = { id: "r", layer: "L0", type: "dim", kind: "radius", p1: { x: 0, y: 0 }, p2: { x: 500, y: 0 }, at: { x: 900, y: 300 }, rot: 0, h: 100 };
  assert.equal(parts(E.dimGeometry({ ...r, dv: { cen: 50 } })).cen, 2, "mark: a small cross");
  assert.equal(parts(E.dimGeometry({ ...r, dv: { cen: -50 } })).cen, 6, "line: the cross and four lines past the circle");
  assert.equal(parts(E.dimGeometry({ ...r, at: { x: 200, y: 0 }, dv: { cen: 50 } })).cen, undefined, "inside the circle: none, as AutoCAD");
  const m = E.dimGeometry({ ...LIN, tp: { x: 3000, y: -800 }, dv: {} });
  close(m.text.p.x, 3000); assert.deepEqual(m.fit.textIn, false);
  assert.ok(m.parts.find((p) => p.k === "dim").segs.some(([, b]) => b.x > 2400), "the line runs on under the text");
  assert.equal(E.grips({ ...LIN, dv: {} }).length, 4, "linear dimensions get a text grip");
  const moved = E.moveGrip(LIN, 3, { x: 500, y: -480 });
  assert.deepEqual(moved.tp, { x: 500, y: -480 }); assert.deepEqual(moved.dv, {});
  const scaled = E.transform({ ...LIN, tp: { x: 10, y: 0 }, dv: { gap: 20, cen: 5 } }, G.mScale(2, { x: 0, y: 0 }));
  assert.deepEqual([scaled.dv.gap, scaled.dv.cen, scaled.tp.x], [40, 10, 20]);
  assert.ok(!E.isValid({ ...LIN, dv: { tad: 9 } }) && !E.isValid({ ...LIN, dv: { nonsense: 1 } }));
});

// ---------------------------------------------------------------- named styles
test("styles of a drawing: older drawings get Standard from their settings; names as AutoCAD allows", () => {
  const doc = createDocument();
  doc.settings.dimStyle = { textHeight: 150, arrow: "tick" };
  const v = validateDocument({ ...doc, dimStyles: undefined });
  assert.deepEqual(DS.stylesOf(v.doc), [{ name: "Standard", textHeight: 150, arrow: "tick" }]);
  assert.equal(DS.currentName(v.doc), "Standard"); assert.equal(DS.hasOverrides(v.doc), false);
  assert.match(DS.styleNameError("A<B", []), /cannot contain/);
  assert.match(DS.styleNameError("standard", [{ name: "Standard" }]), /already exists/);
  assert.equal(DS.styleNameError("ARCH-50", [{ name: "Standard" }]), null);
  assert.deepEqual(DS.cleanVars({ tad: 7, arrow: "nope", gap: -1, frame: "yes", clrd: "#FF0000", scale: 0 }), { clrd: "#FF0000" });
});
test("New, Set Current, Modify (its dimensions follow, their own changes stay), Override, Save to style; one undo each", () => {
  const t = setup();
  t.type("DLI", "0,0", "2000,0", "1000,-500");                          // Standard (automatic text height)
  DS.createStyle(t.drawing, "ARCH", "Standard", { textHeight: 150, arrow: "tick", tad: 0 });
  DS.setCurrent(t.drawing, "ARCH");
  t.type("DLI", "0,1000", "2000,1000", "1000,1500", "DLI", "0,2000", "2000,2000", "1000,2500");
  const [std, a1, a2] = t.dims();
  assert.deepEqual([a1.dstyle, a1.h, a1.arrow, a1.dv.tad], ["ARCH", 150, "tick", 0]);
  assert.equal(std.dstyle, undefined);
  // a2 gets its own height (an override on that dimension)
  t.drawing.transact("own", (tx) => tx.update({ ...a2, h: 300 }));
  const n = DS.modifyStyle(t.drawing, "ARCH", { textHeight: 200, arrow: "dot", tad: 1, clrd: "#ff0000" });
  assert.equal(n, 2);
  const [s2, b1, b2] = t.dims();
  assert.deepEqual([b1.h, b1.arrow, b1.dv.tad, b1.dv.clrd], [200, "dot", undefined, "#ff0000"], "follows the style");
  assert.deepEqual([b2.h, b2.arrow], [300, "dot"], "its own height stays");
  assert.deepEqual(s2, std, "a Standard dimension does not change");
  assert.equal(t.drawing.undo(), "Modify dimension style");
  assert.equal(t.dims()[1].h, 150);
  t.drawing.redo();
  // Override: the current settings only
  DS.setOverrides(t.drawing, { ...DS.currentVars(t.drawing.doc), se1: true });
  assert.deepEqual(DS.overridesOf(t.drawing.doc), { se1: true });
  assert.deepEqual(DS.describeOverrides(t.drawing.doc), ["Suppress the first extension line = On"]);
  t.type("DLI", "0,3000", "2000,3000", "1000,3500");
  assert.equal(t.dims()[3].dv.se1, true, "new dimensions take the overrides");
  assert.equal(DS.findStyle(t.drawing.doc, "ARCH").se1, undefined, "the saved style does not");
  // modifying the current style keeps the overrides on top
  DS.modifyStyle(t.drawing, "ARCH", { ...DS.savedVars(t.drawing.doc, "ARCH"), textHeight: 250 });
  assert.equal(t.drawing.doc.settings.dimStyle.se1, true); assert.equal(t.drawing.doc.settings.dimStyle.textHeight, 250);
  DS.saveOverrides(t.drawing);
  assert.equal(DS.findStyle(t.drawing.doc, "ARCH").se1, true); assert.equal(DS.hasOverrides(t.drawing.doc), false);
  // Set Current drops overrides
  DS.setOverrides(t.drawing, { ...DS.currentVars(t.drawing.doc), tad: 4 });
  DS.setCurrent(t.drawing, "ARCH");
  assert.equal(DS.hasOverrides(t.drawing.doc), false);
});
test("Rename (the current style too), Delete rules, Styles in use, Compare, Properties' Dim style", () => {
  const t = setup();
  DS.createStyle(t.drawing, "ARCH", "Standard", { arrow: "tick" });
  DS.createStyle(t.drawing, "SPARE", "Standard", {});
  DS.setCurrent(t.drawing, "ARCH");
  t.type("DLI", "0,0", "2000,0", "1000,-500");
  assert.throws(() => DS.renameStyle(t.drawing, "Standard", "X"), /cannot be renamed/);
  DS.renameStyle(t.drawing, "ARCH", "ARCH-50");
  assert.equal(DS.currentName(t.drawing.doc), "ARCH-50", "the current style keeps being current under its new name");
  assert.equal(t.dims()[0].dstyle, "ARCH-50");
  assert.throws(() => DS.deleteStyle(t.drawing, "Standard"), /cannot be deleted/);
  assert.throws(() => DS.deleteStyle(t.drawing, "ARCH-50"), /current dimension style cannot be deleted/);
  DS.setCurrent(t.drawing, "Standard");
  assert.throws(() => DS.deleteStyle(t.drawing, "ARCH-50"), /used by 1 dimension/);
  DS.deleteStyle(t.drawing, "SPARE");
  assert.deepEqual(DS.stylesOf(t.drawing.doc).map((s) => s.name), ["Standard", "ARCH-50"]);
  assert.deepEqual(DS.stylesInUse(t.drawing.doc).map((s) => s.name), ["ARCH-50"]);
  const rows = DS.compareStyles(DS.savedVars(t.drawing.doc, "ARCH-50"), DS.savedVars(t.drawing.doc, "Standard"));
  assert.deepEqual(rows.map((r) => r.variable), ["DIMBLK1", "DIMBLK2"]);
  assert.deepEqual([rows[0].a, rows[0].b], ["Architectural tick", "Closed filled"]);
  // Properties › Dim style: the dimension takes Standard's look
  DS.applyStyleToDims(t.drawing, [t.dims()[0].id], "Standard");
  assert.deepEqual([t.dims()[0].dstyle, t.dims()[0].arrow], [undefined, undefined]);
});
test("commands: -DIMSTYLE Save / Restore / ? / STatus / Variables / Apply; DIMSTYLE reads the current name; DIMUPT places the text", () => {
  const t = setup();
  t.type("DLI", "0,0", "1000,0", "500,-300");
  t.type("DIMTXT", "150");                                           // before any named style: Standard itself
  t.type("-DIMSTYLE", "S", "ARCH");
  assert.equal(DS.currentName(t.drawing.doc), "ARCH");
  assert.equal(DS.findStyle(t.drawing.doc, "ARCH").textHeight, 150);
  t.type("SETVAR", "DIMSTYLE");
  assert.match(t.log.at(-1), /ARCH/, "the DIMSTYLE variable reads the current style");
  t.type("-DIMSTYLE", "?");
  assert.match(t.log.at(-1), /Dimension styles: Standard, ARCH/);
  t.type("-DIMSTYLE", "ST");
  assert.ok(t.log.some((l) => /^DIMTXT\s+150\s+Text height/.test(l)));
  t.type("-DIMSTYLE", "V", "Standard");
  assert.ok(t.log.some((l) => /^DIMBLK1\s+Closed filled/.test(l)));
  t.type("DIMASZ", "40");                                            // now an override on ARCH
  assert.deepEqual(DS.overridesOf(t.drawing.doc), { arrowSize: 40 });
  t.type("-DIMSTYLE", "A", "ALL", "");
  assert.deepEqual([t.dims()[0].dstyle, t.dims()[0].as], ["ARCH", 40]);
  t.type("-DIMSTYLE", "R", "Standard");
  assert.equal(DS.currentName(t.drawing.doc), "Standard");
  t.type("-DIMSTYLE", "", "");                                      // Restore by picking a dimension: Enter, then a click on it
  t.type("500,-300");
  assert.equal(DS.currentName(t.drawing.doc), "ARCH");
  // DIMUPT: the dimension line click also places the text
  DS.modifyStyle(t.drawing, "ARCH", { ...DS.savedVars(t.drawing.doc, "ARCH"), upt: true });
  t.type("DLI", "0,1000", "1000,1000", "1600,1400");
  assert.deepEqual(t.dims()[1].tp, { x: 1600, y: 1400 });
});
test("EXPLODE keeps each part's colour; filled arrowheads become filled polylines", () => {
  const out = explode({ ...LIN, dv: { clrd: "#ff0000", clre: "#0000ff" } }, null);
  assert.ok(out.filter((x) => x.type === "line" && x.color === "#0000ff").length === 2, "the two extension lines blue");
  assert.equal(out.filter((x) => x.type === "polyline" && x.fill && x.color === "#ff0000").length, 2, "two filled arrowheads, red");
  assert.equal(out.filter((x) => x.type === "text").length, 1);
});
test("DXF: every style in the DIMSTYLE table with its variables; dimensions name theirs; out and back keeps styles and arrowheads", () => {
  const t = setup();
  DS.createStyle(t.drawing, "ARCH", "Standard", { textHeight: 100, arrow: "dotsmall", tad: 0, just: 1, sd1: true, clrd: "#ff0000", fmt: { kind: "dec", unit: "mm", prec: 1, trim: false, rnd: 0, mark: "", suffix: " mm" } });
  DS.setCurrent(t.drawing, "ARCH");
  t.type("DLI", "0,0", "2000,0", "1000,-500");
  for (const [i, a] of ["open", "boxfilled", "datumblank", "origin2", "integral", "oblique", "tick", "dot"].entries()) {
    t.drawing.transact("x", (tx) => tx.add({ ...LIN, id: undefined, p1: { x: 0, y: 5000 + i * 1000 }, p2: { x: 2400, y: 5000 + i * 1000 }, at: { x: 1200, y: 4500 + i * 1000 }, arrow: a, dv: {} }));
  }
  const text = documentToDxf(t.drawing.doc).text;
  const tables = text.slice(text.indexOf("AcDbDimStyleTable"), text.indexOf("ENDTAB", text.indexOf("AcDbDimStyleTable")));
  assert.match(tables, /\n2\r?\nStandard\r?\n/);
  const at = tables.search(/\n2\r?\nARCH\r?\n/);
  assert.ok(at > 0, "an ARCH record");
  const rec = tables.slice(at);                                                       // the ARCH record (Standard's DIMTAD is 1)
  assert.match(rec, /\n3\r?\n<> mm\r?\n/, "DIMPOST");
  assert.match(rec, /\n77\r?\n0\r?\n/, "DIMTAD 0");
  assert.match(rec, /\n280\r?\n1\r?\n/, "DIMJUST 1");
  assert.match(rec, /\n281\r?\n1\r?\n/, "DIMSD1 on");
  assert.match(rec, /\n176\r?\n1\r?\n/, "DIMCLRD red (ACI 1)");
  assert.match(text, /\n9\r?\n\$DIMSTYLE\r?\n2\r?\nARCH\r?\n/);
  const back = dxfToDocument(readDxf(text)).doc;
  assert.deepEqual(DS.stylesOf(back).map((s) => s.name), ["Standard", "ARCH"]);
  assert.equal(DS.currentName(back), "ARCH");
  const kinds = (d) => Object.values(d.entities).filter((e) => e.type === "dim").map((e) => e.arrow || "arrow").sort();
  assert.deepEqual(kinds(back), kinds(t.drawing.doc), "every arrowhead comes back as the same kind");
  const arch = Object.values(back.entities).find((e) => e.dstyle === "ARCH");
  assert.equal(E.dimGeometry(arch, back.settings.units).text.value, "2000.0 mm");
});
