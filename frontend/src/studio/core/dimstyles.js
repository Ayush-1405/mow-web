// Mood Design Studio — named dimension styles (AutoCAD's Dimension Style Manager and DIMSTYLE table).
//
// doc.dimStyles     = [{ name, ...vars }]  the saved styles; there is always one named Standard.
// settings.dimStyle = { name, ...vars }    the current dimension variables: the current style, plus AutoCAD's
//                     "<style overrides>" where they differ from the saved style (a DIM variable typed, Override...).
// A dimension keeps its own look (entities.js: h, arrow, as, exe, exo, fmt, linetype, lineweight, style, dv) and the name
// of its style (dstyle; none = Standard). Modifying a style updates every dimension of that style: each value the
// dimension still has from the style takes the new one; values changed on the dimension itself stay (its overrides).
//
// Style variables (all optional; AutoCAD's variable in brackets; lengths are millimetres before DIMSCALE):
//  Lines          linetype [DIMLTYPE] lineweight [DIMLWD] clrd [DIMCLRD] dle [DIMDLE] sd1 sd2 [DIMSD1/2] clre [DIMCLRE]
//                 lte1 lte2 [DIMLTEX1/2] lwe [DIMLWE] se1 se2 [DIMSE1/2] exe [DIMEXE] exo [DIMEXO] fxl [DIMFXL, DIMFXLON]
//  Symbols        arrow arrow2 [DIMBLK1/2] ldrArrow [DIMLDRBLK] arrowSize [DIMASZ] cen [DIMCEN: > 0 mark, < 0 line, 0 none]
//  Text           textStyle [DIMTXSTY] clrt [DIMCLRT] tfill tfillc [DIMTFILL, DIMTFILLCLR] textHeight [DIMTXT] tfac [DIMTFAC]
//                 frame [DIMGAP < 0] tad [DIMTAD] just [DIMJUST] tdir [DIMTXTDIRECTION] gap [DIMGAP] talign [DIMTIH, DIMTOH]
//  Fit            atfit [DIMATFIT] tix [DIMTIX] soxd [DIMSOXD] tmove [DIMTMOVE] scale [DIMSCALE] upt [DIMUPT] tofl [DIMTOFL]
//  Primary units  fmt [DIMLUNIT DIMDEC DIMFRAC DIMDSEP DIMRND DIMPOST DIMLFAC DIMZIN] (dimformat.js), afmt [DIMAUNIT DIMADEC DIMAZIN]
//  Alt units      alt [DIMALT DIMALTF DIMALTU DIMALTD DIMALTRND DIMAPOST DIMALTZ, placement] (dimformat.js; none = off)
//  Tolerances     tol [DIMTOL DIMLIM DIMTP DIMTM DIMTDEC DIMTOLJ DIMTALN DIMTZIN DIMALTTD DIMALTTZ] (dimformat.js; none = off;
//                 the method Basic is the frame, DIMGAP < 0); their height is tfac (DIMTFAC, shared with fractions)
//  Studio         layer: new dimensions go on it (AutoCAD's DIMLAYER)
import * as E from "./entities.js";
import { ANGLE_FORMAT_KINDS, validAltUnits, validAngleFormat, validDimFormat, validTolerance } from "./dimformat.js";

export const STANDARD = "Standard";
const same = (a, b) => String(a).toUpperCase() === String(b).toUpperCase();
const eq = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

/** Values a variable has when the style does not set it (what the drawing shows). */
export const DEFAULTS = Object.freeze({
  arrow: "arrow", tad: 1, just: 0, tdir: 0, talign: "aligned", atfit: 3, tmove: 0, tfac: 1, tfill: 0, cen: 0, dle: 0, scale: 1,
  sd1: false, sd2: false, se1: false, se2: false, frame: false, tix: false, soxd: false, upt: false, tofl: false,
});
/** AutoCAD's arrowheads (DIMBLK names), in the order of its lists. */
export const ARROWHEADS = [
  ["arrow", "Closed filled", ""], ["closedblank", "Closed blank", "_CLOSEDBLANK"], ["closed", "Closed", "_CLOSED"], ["dot", "Dot", "_DOT"],
  ["tick", "Architectural tick", "_ARCHTICK"], ["oblique", "Oblique", "_OBLIQUE"], ["open", "Open", "_OPEN"], ["origin", "Origin indicator", "_ORIGIN"],
  ["origin2", "Origin indicator 2", "_ORIGIN2"], ["open90", "Right angle", "_OPEN90"], ["open30", "Open 30", "_OPEN30"], ["dotsmall", "Dot small", "_DOTSMALL"],
  ["dotblank", "Dot blank", "_DOTBLANK"], ["dotsmallblank", "Dot small blank", "_SMALL"], ["boxblank", "Box blank", "_BOXBLANK"], ["boxfilled", "Box filled", "_BOXFILLED"],
  ["datumblank", "Datum triangle", "_DATUMBLANK"], ["datumfilled", "Datum triangle filled", "_DATUMFILLED"], ["integral", "Integral", "_INTEGRAL"], ["none", "None", "_NONE"],
];
export const ARROW_KEYS = ARROWHEADS.map((a) => a[0]);
/** AutoCAD block name of an arrowhead ("" = closed filled, drawn as a SOLID), and the other way. */
export const arrowBlockName = (k) => (ARROWHEADS.find((a) => a[0] === k) || ARROWHEADS[0])[2];
export const arrowOfBlock = (name) => (ARROWHEADS.find((a) => a[2] && a[2] === String(name || "").toUpperCase()) || [null])[0];
/**
 * Arrow size of an insert of an AutoCAD arrow block at scale 1: its blocks are drawn for DIMASZ = 1, but the Studio
 * draws a dot of radius 0.2 × size where AutoCAD's is 0.25, and a tick 1 × size long where AutoCAD's is √2.
 */
// (Sample 4's own _DOT block is a donut of outer radius 0.5 and its _ARCHTICK 1 long: to be checked against AutoCAD before
// the Studio's dot and tick sizes change — see DIMENSION_STYLES.md.)
export const arrowBlockFactor = (k) => (k.startsWith("dot") ? 1.25 : k === "tick" || k === "oblique" ? Math.SQRT2 : 1);
export const arrowLabel = (k) => (ARROWHEADS.find((a) => a[0] === k) || ARROWHEADS[0])[1];
export const TAD = ["Centered", "Above", "Outside", "JIS", "Below"];
export const JUST = ["Centered", "At Ext Line 1", "At Ext Line 2", "Over Ext Line 1", "Over Ext Line 2"];
export const ATFIT = ["Both text and arrows", "Arrows", "Text", "Either text or arrows (best fit)"];   // DIMATFIT 0..3
export const TMOVE = ["Beside the dimension line", "Over dimension line, with leader", "Over dimension line, without leader"];
export const TALIGN = [["horizontal", "Horizontal"], ["aligned", "Aligned with dimension line"], ["iso", "ISO standard"]];

const LEN = ["textHeight", "arrowSize", "exe", "exo", "dle", "fxl", "gap"];            // lengths ≥ 0
const BOOL = ["sd1", "sd2", "se1", "se2", "frame", "tix", "soxd", "upt", "tofl"];
const COLOR = ["clrd", "clre", "clrt", "tfillc"];
const isColor = (c) => c === null || c === "byblock" || /^#[0-9a-f]{6}$/i.test(c);
const INT = { tad: [0, 4], just: [0, 4], tdir: [0, 1], atfit: [0, 3], tmove: [0, 2], tfill: [0, 2] };

/** Style names: as AutoCAD, up to 255 characters, none of < > / \ " : ; ? * | , = `. */
export function styleNameError(name, list = [], except = null) {
  const n = String(name ?? "").trim();
  if (!n) return "Give the style a name.";
  if (n.length > 255) return "A style name can have up to 255 characters.";
  if (/[<>/\\":;?*|,=`]/.test(n)) return "A style name cannot contain < > / \\ \" : ; ? * | , = or `.";
  if (list.some((s) => same(s.name, n) && !(except && same(s.name, except)))) return `A dimension style named ${n} already exists.`;
  return null;
}

/** Keep only valid variables (a bad value from an old or damaged file is dropped, so the default shows). */
export function cleanVars(st) {
  const out = {};
  if (!st || typeof st !== "object") return out;
  for (const k of LEN) if (Number.isFinite(st[k]) && st[k] >= 0) out[k] = st[k];
  for (const k of BOOL) if (typeof st[k] === "boolean") out[k] = st[k];
  for (const k of COLOR) if (st[k] !== undefined && isColor(st[k])) out[k] = st[k];
  for (const [k, [a, b]] of Object.entries(INT)) if (Number.isInteger(st[k]) && st[k] >= a && st[k] <= b) out[k] = st[k];
  if (Number.isFinite(st.scale) && st.scale > 0) out.scale = st.scale;
  if (Number.isFinite(st.tfac) && st.tfac > 0 && st.tfac <= 10) out.tfac = st.tfac;
  if (Number.isFinite(st.cen) && Math.abs(st.cen) < 1e9) out.cen = st.cen;
  for (const k of ["arrow", "arrow2", "ldrArrow"]) if (ARROW_KEYS.includes(st[k])) out[k] = st[k];
  if (TALIGN.some(([k]) => k === st.talign)) out.talign = st.talign;
  if (st.fmt && validDimFormat(st.fmt)) out.fmt = clone(st.fmt);
  if (st.afmt && validAngleFormat(st.afmt)) out.afmt = clone(st.afmt);
  if (st.tol && validTolerance(st.tol)) out.tol = clone(st.tol);
  if (st.alt && validAltUnits(st.alt)) out.alt = clone(st.alt);
  if (typeof st.linetype === "string" && E.LINETYPES.includes(st.linetype)) out.linetype = st.linetype;
  for (const k of ["lte1", "lte2"]) if (typeof st[k] === "string" && E.LINETYPES.includes(st[k])) out[k] = st[k];
  for (const k of ["lineweight", "lwe"]) if (E.LINEWEIGHTS.includes(st[k])) out[k] = st[k];
  if (typeof st.layer === "string" && st.layer) out.layer = st.layer;
  if (typeof st.textStyle === "string" && st.textStyle) out.textStyle = st.textStyle;
  return out;
}

/** The saved styles of a document: valid, unique names, Standard first. Older drawings had one style in settings.dimStyle. */
export function sanitizeDimStyles(list, current) {
  const out = [];
  for (const s of Array.isArray(list) ? list : []) {
    if (!s || styleNameError(s.name, out)) continue;
    out.push({ name: String(s.name).trim(), ...cleanVars(s) });
  }
  if (!out.some((s) => same(s.name, STANDARD))) {
    // a drawing from before named styles: its one style was the current settings
    const fromCurrent = current && (!current.name || same(current.name, STANDARD)) ? cleanVars(current) : {};
    out.unshift({ name: STANDARD, ...fromCurrent });
  }
  return out;
}

export const stylesOf = (doc) => sanitizeDimStyles(doc.dimStyles, doc.settings?.dimStyle);
export const findStyle = (doc, name) => stylesOf(doc).find((s) => same(s.name, name)) || null;
/** Name of the current dimension style. */
export function currentName(doc) {
  const n = doc.settings?.dimStyle?.name;
  return n && findStyle(doc, n) ? findStyle(doc, n).name : STANDARD;
}
/** The saved variables of a style, without its name. */
export function savedVars(doc, name) { const s = findStyle(doc, name); if (!s) return null; const { name: _n, ...v } = s; return v; }
/** The current dimension variables (style + overrides), without the name. */
export function currentVars(doc) { const { name: _n, ...v } = cleanVars(doc.settings?.dimStyle || {}); return { ...v }; }
const ALL_KEYS = [...LEN, ...BOOL, ...COLOR, ...Object.keys(INT), "scale", "tfac", "cen", "arrow", "arrow2", "ldrArrow", "talign", "fmt", "afmt", "tol", "alt",
  "linetype", "lte1", "lte2", "lineweight", "lwe", "layer", "textStyle"];
/** AutoCAD's "<style overrides>": the variables the current settings change in the current style. {} = none. */
export function overridesOf(doc) {
  const saved = savedVars(doc, currentName(doc)) || {}, cur = currentVars(doc), out = {};
  for (const k of ALL_KEYS) if (!eq(saved[k], cur[k])) out[k] = cur[k];
  return out;
}
export const hasOverrides = (doc) => Object.keys(overridesOf(doc)).length > 0;

// ---------------------------------------------------------------- what a dimension takes from a style
/** Variables kept on the dimension in `dv` (the rest are its classic fields), and which of them are lengths (× DIMSCALE). */
export const DV_KEYS = ["arrow2", "clrd", "clre", "clrt", "dle", "sd1", "sd2", "se1", "se2", "lte1", "lte2", "lwe", "fxl", "cen", "tfill", "tfillc",
  "tfac", "frame", "tad", "just", "tdir", "gap", "talign", "atfit", "tix", "soxd", "tmove", "tofl", "afmt", "tol", "alt"];
export const DV_LENGTHS = ["dle", "fxl", "cen", "gap"];
/**
 * The fields a new dimension gets from dimension variables `st` (a style, or the current settings). autoH = the text
 * height to use when the style leaves it automatic. dv always comes (even empty): it marks a dimension drawn with style
 * rules (fit, text placement); older dimensions without it are drawn as before.
 */
export function dimLook(st, autoH = 100, name = null) {
  const k = st.scale > 0 ? st.scale : 1;
  const dv = {};
  for (const key of DV_KEYS) {
    const v = st[key];
    if (v === undefined || v === null || eq(v, DEFAULTS[key])) continue;        // null colour = ByBlock, the default
    if (typeof v === "object" && v.off) continue;                                 // tolerances / alternate units switched off
    dv[key] = DV_LENGTHS.includes(key) ? v * k : clone(v);
  }
  if (dv.arrow2 !== undefined && dv.arrow2 === (st.arrow || "arrow")) delete dv.arrow2;
  return {
    h: st.textHeight > 0 ? st.textHeight * k : autoH,
    ...(st.arrow && st.arrow !== "arrow" ? { arrow: st.arrow } : {}), ...(st.arrowSize > 0 ? { as: st.arrowSize * k } : {}),
    ...(st.exe >= 0 ? { exe: st.exe * k } : {}), ...(st.exo >= 0 ? { exo: st.exo * k } : {}),
    ...(st.fmt && validDimFormat(st.fmt) ? { fmt: clone(st.fmt) } : {}),
    ...(st.linetype && E.LINETYPES.includes(st.linetype) ? { linetype: st.linetype } : {}),
    ...(E.LINEWEIGHTS.includes(st.lineweight) ? { lineweight: st.lineweight } : {}),
    ...(st.textStyle && !same(st.textStyle, STANDARD) ? { style: st.textStyle } : {}),
    dv,
    ...(name && !same(name, STANDARD) ? { dstyle: name } : {}),
  };
}
const LOOK_FIELDS = ["h", "arrow", "as", "exe", "exo", "fmt", "linetype", "lineweight", "style"];
/**
 * A dimension restyled from old style variables to new ones: what it still has from the old style takes the new value;
 * what was changed on the dimension stays. An automatic text height (none in the style) counts as from the style.
 */
export function restyleDim(e, oldSt, newSt, name) {
  const before = dimLook(oldSt, e.h), after = dimLook(newSt, e.h, name);
  const out = { ...e };
  for (const f of LOOK_FIELDS) {
    if (f === "h" && !(oldSt.textHeight > 0)) { if (newSt.textHeight > 0) out.h = after.h; continue; }
    if (!eq(e[f], before[f])) continue;
    if (after[f] === undefined) delete out[f]; else out[f] = clone(after[f]);
  }
  const dv = { ...(e.dv || {}) }, bdv = before.dv, adv = after.dv;
  for (const key of DV_KEYS) {
    if (!eq(dv[key], bdv[key])) continue;
    if (adv[key] === undefined) delete dv[key]; else dv[key] = clone(adv[key]);
  }
  out.dv = dv;
  if (after.dstyle) out.dstyle = after.dstyle; else delete out.dstyle;
  return out;
}
/** Dimensions that use a style (no dstyle = Standard). */
export const dimsOfStyle = (doc, name) => Object.values(doc.entities).filter((e) => e.type === "dim" && same(e.dstyle || STANDARD, name));
/** Styles some dimension uses (the "Styles in use" list). */
export function stylesInUse(doc) {
  const used = new Set(Object.values(doc.entities).filter((e) => e.type === "dim").map((e) => (e.dstyle || STANDARD).toUpperCase()));
  return stylesOf(doc).filter((s) => used.has(s.name.toUpperCase()));
}

// ---------------------------------------------------------------- changes (inside one transaction each: one undo step)
const saveList = (tx, list) => tx.set("dimStyles", list);
/** Make a style current (its overrides are dropped, as AutoCAD's Set Current). */
export function setCurrent(drawing, name) {
  const s = findStyle(drawing.doc, name);
  if (!s) throw new Error(`No dimension style named ${name}.`);
  drawing.transact("Set current dimension style", (tx) => {
    if (!drawing.doc.dimStyles) saveList(tx, stylesOf(drawing.doc));
    tx.set("settings.dimStyle", clone(s));
  });
}
/** New style: a copy of `from` (its current overrides included when it is the current style), saved under `name`. */
export function createStyle(drawing, name, from = STANDARD, vars = null) {
  const list = stylesOf(drawing.doc);
  const err = styleNameError(name, list);
  if (err) throw new Error(err);
  const base = vars ? cleanVars(vars) : same(from, currentName(drawing.doc)) ? currentVars(drawing.doc) : savedVars(drawing.doc, from);
  if (!base) throw new Error(`No dimension style named ${from}.`);
  drawing.transact("New dimension style", (tx) => saveList(tx, [...list, { name: String(name).trim(), ...clone(base) }]));
}
/**
 * Modify a saved style: its dimensions follow it. When it is the current style the current settings follow too, and
 * any overrides stay on top.
 */
export function modifyStyle(drawing, name, vars) {
  const doc = drawing.doc;
  const list = stylesOf(doc);
  const i = list.findIndex((s) => same(s.name, name));
  if (i < 0) throw new Error(`No dimension style named ${name}.`);
  const old = savedVars(doc, name), next = cleanVars(vars);
  const isCur = same(currentName(doc), name), ov = isCur ? overridesOf(doc) : {};
  let n = 0;
  drawing.transact("Modify dimension style", (tx) => {
    saveList(tx, list.map((s, j) => (j === i ? { name: s.name, ...clone(next) } : s)));
    if (isCur) {
      const cur = { name: list[i].name, ...clone(next), ...clone(ov) };
      for (const k of Object.keys(cur)) if (cur[k] === undefined) delete cur[k];
      tx.set("settings.dimStyle", cur);
    }
    for (const e of dimsOfStyle(doc, name)) { tx.update(restyleDim(e, old, next, list[i].name)); n++; }
  });
  return n;
}
/** Override: change the current settings only (AutoCAD's "<style overrides>"); the saved style stays. */
export function setOverrides(drawing, vars) {
  const name = currentName(drawing.doc);
  drawing.transact("Dimension style override", (tx) => {
    if (!drawing.doc.dimStyles) saveList(tx, stylesOf(drawing.doc));
    tx.set("settings.dimStyle", { name, ...cleanVars(vars) });
  });
}
/** Save the overrides into the current style (AutoCAD: right-click <style overrides> > Save to current style). */
export function saveOverrides(drawing) { return modifyStyle(drawing, currentName(drawing.doc), currentVars(drawing.doc)); }
export function renameStyle(drawing, from, to) {
  const doc = drawing.doc, list = stylesOf(doc);
  if (same(from, STANDARD)) throw new Error("The Standard dimension style cannot be renamed.");
  const s = findStyle(doc, from);
  if (!s) throw new Error(`No dimension style named ${from}.`);
  const err = styleNameError(to, list, from);
  if (err) throw new Error(err);
  const nn = String(to).trim();
  const wasCurrent = same(currentName(doc), from);                       // asked before the list changes
  drawing.transact("Rename dimension style", (tx) => {
    saveList(tx, list.map((x) => (same(x.name, from) ? { ...x, name: nn } : x)));
    if (wasCurrent) tx.set("settings.dimStyle", { ...clone(doc.settings.dimStyle), name: nn });
    for (const e of dimsOfStyle(doc, from)) tx.update({ ...e, dstyle: nn });
  });
}
/** Delete a style nobody uses (as AutoCAD: not Standard, not the current one, not one a dimension uses). */
export function deleteStyle(drawing, name) {
  const doc = drawing.doc;
  if (same(name, STANDARD)) throw new Error("The Standard dimension style cannot be deleted.");
  if (same(currentName(doc), name)) throw new Error("The current dimension style cannot be deleted. Make another one current first.");
  if (dimsOfStyle(doc, name).length) throw new Error(`${name} is used by ${dimsOfStyle(doc, name).length} dimension(s), so it cannot be deleted.`);
  if (!findStyle(doc, name)) throw new Error(`No dimension style named ${name}.`);
  drawing.transact("Delete dimension style", (tx) => saveList(tx, stylesOf(doc).filter((s) => !same(s.name, name))));
}
/** Give dimensions a style (Properties, -DIMSTYLE Apply): each takes that style's look, as if drawn with it. */
export function applyStyleToDims(drawing, ids, name) {
  const doc = drawing.doc, s = findStyle(doc, name);
  if (!s) throw new Error(`No dimension style named ${name}.`);
  const vars = same(s.name, currentName(doc)) ? currentVars(doc) : savedVars(doc, s.name);
  let n = 0;
  drawing.transact("Dimension style", (tx) => {
    if (!doc.dimStyles) saveList(tx, stylesOf(doc));
    for (const id of ids) {
      const e = drawing.get(id);
      if (!e || e.type !== "dim") continue;
      const { dv: _dv, dstyle: _d, arrow: _a, as: _s, exe: _e1, exo: _e2, fmt: _f, linetype: _l, lineweight: _w, style: _t, ...rest } = e;
      tx.update({ ...rest, ...dimLook(vars, e.h, s.name) });
      n++;
    }
  });
  return n;
}

// ---------------------------------------------------------------- variables by AutoCAD name (Compare, -DIMSTYLE, DXF)
const onOff = (v) => (v ? "On" : "Off");
const colorText = (c) => (c === undefined || c === null ? "ByBlock" : c === "byblock" ? "ByBlock" : c);
const lenText = (v) => (v === undefined ? "auto" : String(+(+v).toFixed(4)));
/**
 * AutoCAD's zero suppression number (DIMZIN, DIMTZIN, DIMALTZ) of a number format's zero settings. Feet and inches
 * (kind arch / eng): 0 = no 0' and no 0", 1 = both written, 2 = 0' written and 0" dropped, 3 = 0" written and 0' dropped.
 */
const zin = (f, kind) => (f ? (kind === "arch" || kind === "eng" ? (f.zeroFt ? (f.z0in ? 2 : 1) : (f.z0in ? 0 : 3)) : 0) + (f.zLead ? 4 : 0) + (f.trim ? 8 : 0) : 0);
/** [AutoCAD variable, description, read the value from style variables as AutoCAD would print it]. */
export const VARIABLES = [
  ["DIMADEC", "Angular precision", (s) => String(s.afmt?.prec ?? 0)],
  ["DIMALT", "Alternate units selected", (s) => onOff(!!s.alt && !s.alt.off)],
  ["DIMALTD", "Alternate unit decimal places", (s) => (s.alt ? String(s.alt.fmt.kind === "frac" || s.alt.fmt.kind === "arch" ? Math.round(Math.log2(s.alt.fmt.den || 16)) : s.alt.fmt.prec ?? 2) : "2")],
  ["DIMALTF", "Alternate unit scale factor", (s) => String(+(s.alt?.f ?? 25.4).toFixed(6))],
  ["DIMALTRND", "Alternate units rounding value", (s) => String(s.alt?.fmt.rnd ?? 0)],
  ["DIMALTTD", "Alternate tolerance decimal places", (s) => String(s.tol?.altPrec ?? 2)],
  ["DIMALTTZ", "Alternate tolerance zero suppression", (s) => String((s.tol?.altZLead ? 4 : 0) + (s.tol?.altTrim ? 8 : 0))],
  ["DIMALTU", "Alternate units", (s) => String({ sci: 1, dec: 2, eng: 3, arch: 4, frac: 5 }[s.alt?.fmt.kind ?? "dec"])],
  ["DIMALTZ", "Alternate unit zero suppression", (s) => String(zin(s.alt?.fmt, s.alt?.fmt.kind))],
  ["DIMAPOST", "Prefix and suffix for alternate text", (s) => (s.alt?.fmt.prefix || s.alt?.fmt.suffix ? `${s.alt.fmt.prefix || ""}[]${s.alt.fmt.suffix || ""}` : '""')],
  ["DIMASZ", "Arrow size", (s) => lenText(s.arrowSize)],
  ["DIMATFIT", "Arrow and text fit", (s) => String(s.atfit ?? DEFAULTS.atfit)],
  ["DIMAUNIT", "Angular unit format", (s) => String(Math.max(0, ANGLE_FORMAT_KINDS.indexOf(s.afmt?.kind ?? "deg")))],
  ["DIMAZIN", "Angular zero suppression", (s) => String((s.afmt?.zLead ? 1 : 0) + (s.afmt?.zTrail ? 2 : 0))],
  ["DIMBLK1", "First arrow block name", (s) => arrowLabel(s.arrow || "arrow")],
  ["DIMBLK2", "Second arrow block name", (s) => arrowLabel(s.arrow2 || s.arrow || "arrow")],
  ["DIMCEN", "Center mark size", (s) => lenText(s.cen ?? 0)],
  ["DIMCLRD", "Dimension line and leader color", (s) => colorText(s.clrd)],
  ["DIMCLRE", "Extension line color", (s) => colorText(s.clre)],
  ["DIMCLRT", "Dimension text color", (s) => colorText(s.clrt)],
  ["DIMDEC", "Decimal places", (s) => String(s.fmt ? (s.fmt.kind === "frac" || s.fmt.kind === "arch" ? Math.round(Math.log2(s.fmt.den)) : s.fmt.prec) : "as the drawing units")],
  ["DIMDLE", "Dimension line extension", (s) => lenText(s.dle ?? 0)],
  ["DIMDSEP", "Decimal separator", (s) => `'${s.fmt?.dsep ?? "."}'`],
  ["DIMEXE", "Extension above dimension line", (s) => lenText(s.exe)],
  ["DIMEXO", "Extension line origin offset", (s) => lenText(s.exo)],
  ["DIMFRAC", "Fraction format", (s) => String(s.fmt?.stack ? 0 : s.fmt?.diag ? 1 : 2)],
  ["DIMFXL", "Fixed extension line length", (s) => lenText(s.fxl ?? 0)],
  ["DIMFXLON", "Fixed length extension lines", (s) => onOff(s.fxl !== undefined)],
  ["DIMGAP", "Gap from dimension line to text", (s) => (s.frame ? "-" : "") + lenText(s.gap)],
  ["DIMJUST", "Justification of text on dimension line", (s) => String(s.just ?? 0)],
  ["DIMLAYER", "Layer for new dimensions (Studio)", (s) => s.layer || "current layer"],
  ["DIMLDRBLK", "Leader arrow block name", (s) => arrowLabel(s.ldrArrow || "arrow")],
  ["DIMLFAC", "Linear unit scale factor", (s) => String(s.fmt?.lfac ?? 1)],
  ["DIMLIM", "Generate dimension limits", (s) => onOff(!s.tol?.off && s.tol?.m === "lim")],
  ["DIMLTEX1", "Linetype extension line 1", (s) => s.lte1 || s.linetype || "ByBlock"],
  ["DIMLTEX2", "Linetype extension line 2", (s) => s.lte2 || s.linetype || "ByBlock"],
  ["DIMLTYPE", "Dimension linetype", (s) => s.linetype || "ByBlock"],
  ["DIMLUNIT", "Linear unit format", (s) => (s.fmt ? String({ sci: 1, dec: 2, eng: 3, arch: 4, frac: 5 }[s.fmt.kind]) : "as the drawing units")],
  ["DIMLWD", "Dimension line lineweight", (s) => (s.lineweight !== undefined ? `${s.lineweight} mm` : "ByBlock")],
  ["DIMLWE", "Extension line lineweight", (s) => (s.lwe ?? s.lineweight) !== undefined ? `${s.lwe ?? s.lineweight} mm` : "ByBlock"],
  ["DIMPOST", "Prefix and suffix for dimension text", (s) => (s.fmt?.prefix || s.fmt?.suffix ? `${s.fmt.prefix || ""}<>${s.fmt.suffix || ""}` : '""')],
  ["DIMRND", "Rounding value", (s) => String(s.fmt?.rnd ?? 0)],
  ["DIMSCALE", "Overall scale factor", (s) => String(s.scale ?? 1)],
  ["DIMSD1", "Suppress the first dimension line", (s) => onOff(s.sd1)],
  ["DIMSD2", "Suppress the second dimension line", (s) => onOff(s.sd2)],
  ["DIMSE1", "Suppress the first extension line", (s) => onOff(s.se1)],
  ["DIMSE2", "Suppress the second extension line", (s) => onOff(s.se2)],
  ["DIMSOXD", "Suppress outside dimension lines", (s) => onOff(s.soxd)],
  ["DIMTAD", "Place text above the dimension line", (s) => String(s.tad ?? DEFAULTS.tad)],
  ["DIMTALN", "Tolerance alignment", (s) => String(s.tol?.aln ?? 0)],
  ["DIMTDEC", "Tolerance decimal places", (s) => String(s.tol?.prec ?? 2)],
  ["DIMTFAC", "Fraction height scale", (s) => String(s.tfac ?? 1)],
  ["DIMTFILL", "Text background enabled", (s) => String(s.tfill ?? 0)],
  ["DIMTFILLCLR", "Text background color", (s) => colorText(s.tfillc)],
  ["DIMTIH", "Text inside extensions is horizontal", (s) => onOff((s.talign ?? "aligned") === "horizontal")],
  ["DIMTIX", "Place text inside extensions", (s) => onOff(s.tix)],
  ["DIMTM", "Minus tolerance", (s) => lenText(s.tol ? (s.tol.m === "sym" ? s.tol.up : s.tol.lo) : 0)],
  ["DIMTMOVE", "Text movement", (s) => String(s.tmove ?? 0)],
  ["DIMTOFL", "Force line inside extension lines", (s) => onOff(s.tofl)],
  ["DIMTOH", "Text outside horizontal", (s) => onOff((s.talign ?? "aligned") !== "aligned")],
  ["DIMTOL", "Tolerance dimensioning", (s) => onOff(!s.tol?.off && (s.tol?.m === "sym" || s.tol?.m === "dev"))],
  ["DIMTOLJ", "Tolerance vertical justification", (s) => String(s.tol?.j ?? 1)],
  ["DIMTP", "Plus tolerance", (s) => lenText(s.tol?.up ?? 0)],
  ["DIMTXSTY", "Text style", (s) => s.textStyle || STANDARD],
  ["DIMTXT", "Text height", (s) => (s.textHeight > 0 ? lenText(s.textHeight) : "automatic")],
  ["DIMTXTDIRECTION", "Dimension text direction", (s) => String(s.tdir ?? 0)],
  ["DIMTZIN", "Tolerance zero suppression", (s) => String(zin(s.tol, s.fmt?.kind))],
  ["DIMUPT", "User positioned text", (s) => onOff(s.upt)],
  ["DIMZIN", "Zero suppression", (s) => String(zin(s.fmt, s.fmt?.kind))],
];
/**
 * Compare two styles (AutoCAD's Compare Dimension Styles): the variables that differ, or every variable of `a` when b is
 * null. Rows: { variable, description, a, b }.
 */
export function compareStyles(a, b = null) {
  return VARIABLES.map(([variable, description, read]) => ({ variable, description, a: read(a), b: b ? read(b) : undefined }))
    .filter((r) => b === null || r.a !== r.b);
}
/** One line per variable that differs from the saved style: what AutoCAD's "<style overrides>" description says. */
export function describeOverrides(doc) {
  const saved = savedVars(doc, currentName(doc)) || {};
  return compareStyles(saved, currentVars(doc)).map((r) => `${r.description} = ${r.b}`);
}
