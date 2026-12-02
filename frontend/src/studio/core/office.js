// Mood Design Studio — the office drawing standard (read from the company's own AutoCAD drawings, see
// md/design-studio/OFFICE_STYLE_REFERENCE.md). One place for: the office layers, the office dimension style and the
// settings a new office drawing starts with. Lengths are millimetres (the Studio's canonical unit).
import { aciHex } from "../io/acad.js";
import { createDocument, newLayer } from "./document.js";
import { STANDARD, sanitizeTextStyles } from "./textstyle.js";
import * as DS from "./dimstyles.js";

const IN = 25.4;

/**
 * The office layers: [name, AutoCAD colour number, lineweight mm, linetype, plots]. Names and colours as the office
 * drawings use them (dim red 1, text magenta 6, walls dark grey 250, furniture orange 30, wood 26, hatch grey 8).
 */
export const OFFICE_LAYERS = Object.freeze([
  ["0", 7, 0.25, "continuous", true],
  ["WALL", 250, 0.3, "continuous", true],
  ["Furniture", 30, 0.2, "continuous", true],
  ["wood", 26, 0.18, "continuous", true],
  ["DOOR WINDOW", 5, 0.15, "continuous", true],
  ["ELEVATION", 1, 0.18, "continuous", true],
  ["ELECTRIC POINT", 1, 0.13, "continuous", true],
  ["PLUMBING", 3, 0.18, "continuous", true],
  ["HATCH", 8, 0.09, "continuous", true],
  ["dim", 1, 0.13, "continuous", true],
  ["TEXT", 6, 0.25, "continuous", true],
  ["TITLE BLOCK", 7, 0.3, "continuous", true],
  ["Defpoints", 7, 0.25, "continuous", false],
]);

/**
 * The office dimension style (the dimensions in the office drawings): dashed thin dimension and extension lines,
 * filled dots, 3" text, whole inches with ½" fractions written stacked (81½"), on layer "dim".
 */
export const OFFICE_DIM_STYLE = Object.freeze({
  textHeight: 3 * IN,
  arrow: "dot",
  arrowSize: 1.25 * IN,
  fmt: { kind: "frac", den: 2, rnd: 0, stack: true },
  linetype: "dashed",
  lineweight: 0.13,
  layer: "dim",
  textStyle: "canadra",
});

/**
 * The office text styles, with the names and fonts the office drawings use (read from their STYLE tables: the TrueType
 * family is stored in each style's extended data). "canadra" is the dimension style's font (SSParis, despite its name);
 * "candara" is the notes' font (Bahnschrift SemiLight Condensed); room names in Times New Roman; the title block in Arial.
 */
export const OFFICE_TEXT_STYLES = Object.freeze([
  { ...STANDARD },
  { name: "canadra", font: "SSParis", file: "", bold: false, italic: false, wf: 1, oblique: 0, h: 0 },
  { name: "candara", font: "Bahnschrift SemiLight Condensed", file: "", bold: false, italic: false, wf: 1, oblique: 0, h: 0 },
  { name: "Times", font: "Times New Roman", file: "times.ttf", bold: false, italic: false, wf: 1, oblique: 0, h: 0 },
  { name: "ARIAL", font: "Arial", file: "arial.ttf", bold: false, italic: false, wf: 1, oblique: 0, h: 0 },
  { name: "Century-Gothic", font: "Century Gothic", file: "GOTHIC.TTF", bold: false, italic: false, wf: 1, oblique: 0, h: 0 },
]);
/** New text in an office drawing: canadra (as the office's texts); notes (leaders): candara. */
export const OFFICE_CURRENT = Object.freeze({ textStyle: "canadra", leaderTextStyle: "candara" });

/** Units of an office drawing: inches (the office draws and dimensions in inches). Grid 12". */
export const OFFICE_UNITS = Object.freeze({ format: "in", precision: 2, fraction: 16, anglePrecision: 2 });
export const OFFICE_GRID = 12 * IN;

/** The office layers as Studio layers (ids L0, L1, …). */
export function officeLayers() {
  return OFFICE_LAYERS.map(([name, aci, lw, lt, plot], i) => ({ ...newLayer(`L${i}`, name, aciHex(aci)), lineweight: lw, linetype: lt, plot }));
}

/** A new, empty drawing on the office standard: office layers, inches, the office dimension style; current layer 0. */
export function createOfficeDocument() {
  const doc = createDocument({ withTemplate: false });
  doc.layers = officeLayers();
  doc.layerSeq = doc.layers.length;
  doc.currentLayer = "L0";
  doc.settings = { ...doc.settings, units: { ...OFFICE_UNITS }, grid: OFFICE_GRID, dimStyle: JSON.parse(JSON.stringify(OFFICE_DIM_STYLE)), ...OFFICE_CURRENT };
  doc.textStyles = sanitizeTextStyles(OFFICE_TEXT_STYLES);
  return doc;
}

/** Inside a transaction: add the office layers the drawing does not have (by name, any letter case). Returns their names. */
export function addOfficeLayers(drawing, tx) {
  const added = [];
  for (const [name, aci, lw, lt, plot] of OFFICE_LAYERS) {
    if (drawing.layerByName(name)) continue;
    tx.addLayer({ ...newLayer(drawing.newLayerId(), name, aciHex(aci)), lineweight: lw, linetype: lt, plot });
    added.push(name);
  }
  return added;
}

/**
 * Bring a drawing up to the office standard in one undo step: adds the office layers it does not have yet (a layer with
 * the same name, in any letter case, is left exactly as it is) and sets the office dimension style. With
 * `restyleDims`, the existing dimensions take the office look too (their own text overrides are kept).
 * Also adds the office text styles it lacks. Returns { layersAdded: [names], stylesAdded: [names], dimsChanged }.
 */
export function applyOfficeStandard(drawing, { restyleDims = false } = {}) {
  const added = [], stylesAdded = [];
  let dimsChanged = 0;
  drawing.transact("Office standard", (tx) => {
    added.push(...addOfficeLayers(drawing, tx));
    // the office text styles the drawing does not have yet (a style of the same name is kept as it is)
    const have = new Set((drawing.doc.textStyles || []).map((x) => x.name.toUpperCase()));
    const extra = OFFICE_TEXT_STYLES.filter((x) => !have.has(x.name.toUpperCase()));
    if (extra.length) tx.set("textStyles", sanitizeTextStyles([...(drawing.doc.textStyles || []), ...extra]));
    stylesAdded.push(...extra.map((x) => x.name));
    if (!drawing.doc.settings.leaderTextStyle) tx.set("settings.leaderTextStyle", OFFICE_CURRENT.leaderTextStyle);
    // the office look becomes the current dimension style (saved, so it shows no overrides in the Style Manager)
    const cur = DS.currentName(drawing.doc), office = JSON.parse(JSON.stringify(OFFICE_DIM_STYLE));
    tx.set("dimStyles", DS.stylesOf(drawing.doc).map((x) => (x.name === cur ? { name: x.name, ...office } : x)));
    tx.set("settings.dimStyle", { name: cur, ...office });
    if (restyleDims) {
      for (const e of Object.values(drawing.doc.entities)) {
        if (e.type !== "dim") continue;
        tx.update(officeDim(e, drawing));
        dimsChanged++;
      }
    }
  });
  return { layersAdded: added, stylesAdded, dimsChanged };
}

/** A dimension with the office look (geometry, measured points and any typed text kept). */
export function officeDim(e, drawing) {
  const st = OFFICE_DIM_STYLE;
  const layer = drawing.layerByName(st.layer);
  const out = { ...e, h: st.textHeight, arrow: st.arrow, as: st.arrowSize, linetype: st.linetype, lineweight: st.lineweight, style: st.textStyle };
  if (e.kind !== "angular") out.fmt = { ...st.fmt };
  if (layer) out.layer = layer.id;
  return out;
}
