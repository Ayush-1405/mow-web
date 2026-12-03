// Mood Design Studio — system variables (spec §24): one typed registry of the drafting settings, read and changed with
// SETVAR (or by typing a variable's name), listed with SETVAR ? and edited in Tools › System variables (SYSVDLG).
//
// Each variable has: name, group, type, scope, status, the Studio's own default, the values it accepts, what it does,
// where it is kept and how it compares with AutoCAD. The registry does not hold values itself: every variable reads and
// writes the setting the Studio already uses, so a dialog, a status-bar button and SETVAR always agree.
//
// Scope (where the value lives):
//   application  fixed by the Studio; the same everywhere (only the supported value is accepted)
//   user         this person's preferences in this browser (every drawing; not undone with U)
//   drawing      saved in the drawing (changes are one undo step each)
//   viewport, session: not used — the Studio has one model view per drawing, and no variable is temporary.
// Status:
//   working   every value in its range works
//   fixed     only the value shown is supported; other values are refused with the reason
//   readonly  shows a value worked out by the Studio
//
// Values are the Studio's, not a copy of AutoCAD's desktop defaults (PICKBOX 6, APERTURE 12, TEXTSIZE 100 mm …).
// Where AutoCAD users type numeric codes from habit (OSMODE 4133, AUTOSNAP 63, LUNITS 4, CELWEIGHT 25) the codes are
// read the AutoCAD way, and any part the Studio cannot do is refused by name instead of being ignored.
import { LINETYPES, LINEWEIGHTS, PDMODES } from "./entities.js";
import { MM_PER_UNIT, validDimFormat } from "./dimformat.js";
import * as DS from "./dimstyles.js";
import { DEFAULT_UNIT_SETTINGS, defaultInputUnit, formatLength, parseAngle, parseLength, parseNumber } from "./units.js";
import { setCurrentTextStyle, styleOf } from "./textstyle.js";
import { aciHex } from "../io/acad.js";

export const SCOPES = Object.freeze({
  application: "Fixed by the Studio (the same for everyone)",
  user: "Your preferences in this browser (all drawings; not undone with U)",
  drawing: "Saved in the drawing (undo with U)",
});
export const GROUPS = ["Precision", "Units", "Properties", "Selection", "Dimensions", "Text", "Files", "Objects"];
/** Variables of spec §24 (the others — PDMODE, PDSIZE, WIPEOUTFRAME — came with the objects they control). */
export const SPEC_24 = new Set(("OSMODE SNAPMODE SNAPUNIT GRIDMODE GRIDUNIT ORTHOMODE POLARMODE POLARANG AUTOSNAP DYNMODE DYNPROMPT LUNITS LUPREC AUNITS AUPREC " +
  "INSUNITS ANGBASE ANGDIR MEASUREMENT CLAYER CECOLOR CELTYPE CELTSCALE CELWEIGHT LTSCALE PSLTSCALE MSLTSCALE LWDISPLAY PICKBOX PICKFIRST PICKADD PICKAUTO " +
  "GRIPS GRIPSIZE SELECTIONCYCLING APERTURE CURSORSIZE DIMSTYLE DIMSCALE DIMTXT DIMASZ DIMDEC DIMZIN DIMLFAC DIMEXE DIMEXO DIMRND DIMASSOC TEXTSIZE TEXTSTYLE " +
  "CANNOSCALE SAVETIME ISAVEPERCENT FILEDIA INSBASE").split(" "));

/** Studio defaults for the user-scope preferences the registry adds (the others are in StudioWorkspace's DEFAULT_PREFS). */
export const VAR_PREF_DEFAULTS = Object.freeze({ pickbox: 6, aperture: 12, grips: true, gripSize: 4, saveTime: 0.25, pickstyle: 1, peditAccept: false, selectSimilarMode: 130 });
export const DEFAULT_TEXT_SIZE = 100;   // mm, the height TEXT offers in a new drawing

// ------------------------------------------------------------------ value helpers
const err = (error) => ({ ok: false, error });
const ok = (value) => ({ ok: true, value });
const unitsOf = (env) => ({ ...DEFAULT_UNIT_SETTINGS, ...(env.drawing?.doc.settings.units || {}) });
const num = (v) => (Number.isInteger(v) ? String(v) : String(Number(v.toFixed(8))));
const ON = /^(1|on|yes|true)$/i, OFF = /^(0|off|no|false)$/i;
const prefOr = (env, k) => env.prefs()[k] ?? VAR_PREF_DEFAULTS[k];

function parseInt_(t, min, max) {
  const r = parseNumber(t);
  if (!r.ok || !Number.isInteger(r.value)) return err(`"${t}" is not a whole number.`);
  if (r.value < min || r.value > max) return err(`Give a whole number from ${min} to ${max}.`);
  return ok(r.value);
}
function parseReal(t, { min = -Infinity, max = Infinity, minExclusive = false } = {}) {
  const r = parseNumber(t);
  if (!r.ok || !Number.isFinite(r.value)) return err(`"${t}" is not a number.`);
  if (minExclusive ? !(r.value > min) : r.value < min) return err(minExclusive ? `The value must be greater than ${min}.` : `The value must be ${min} or more.`);
  if (r.value > max) return err(`The value must be ${max} or less.`);
  return ok(r.value);
}
function parseLen(t, env, { positive = false } = {}) {
  const r = parseLength(t, defaultInputUnit(unitsOf(env).format));
  if (!r.ok) return err(r.error || `"${t}" is not a length.`);
  if (positive ? !(r.mm > 0) : r.mm < 0) return err(positive ? "The length must be greater than zero." : "The length cannot be negative.");
  return ok(r.mm);
}
const parseBool = (t) => (ON.test(t) ? ok(1) : OFF.test(t) ? ok(0) : err("Type 1 (on) or 0 (off)."));

// ------------------------------------------------------------------ the registry
const LIST = [];
const BY_NAME = new Map();
function V(name, group, spec) {
  const v = { name, group, ...spec };
  if (!v.status) v.status = "working";
  LIST.push(v); BY_NAME.set(name, v);
}
/** A variable whose only supported value is `value` (status fixed, application scope). */
function F(name, group, value, desc, why, extra = {}) {
  V(name, group, { type: typeof value === "number" ? "int" : "string", scope: "application", status: "fixed", def: value, desc, why, get: () => value, ...extra });
}
const userBool = (key, dflt = false) => ({
  type: "bool", scope: "user", def: dflt ? 1 : 0, range: "0 or 1",
  get: (env) => (prefOr(env, key) ? 1 : 0), parse: parseBool, set: (env, v) => env.setPref(key, !!v),
});
const userInt = (key, min, max, dflt) => ({
  type: "int", scope: "user", def: dflt, range: `${min} to ${max}`,
  get: (env) => prefOr(env, key) ?? dflt, parse: (t) => parseInt_(t, min, max), set: (env, v) => env.setPref(key, v),
});

// ---- Precision
const OSNAP_BITS = [
  [1, "endpoint", "END"], [2, "midpoint", "MID"], [4, "center", "CEN"], [8, "node", "NOD"],
  [16, "quadrant", "QUA"], [32, "intersection", "INT"], [64, "insertion", "INS"], [128, "perpendicular", "PER"], [256, "tangent", "TAN"],
  [512, "nearest", "NEA"], [1024, null, "GCE", "Geometric center"], [2048, null, "APP", "Apparent intersection"],
  [4096, null, "EXT", "Extension"], [8192, null, "PAR", "Parallel"],
];
const OSNAP_OFF = 16384;
export const osnapNames = (v) => OSNAP_BITS.filter(([b, k]) => k && v & b).map(([, , n]) => n);
V("OSMODE", "Precision", {
  type: "bits", scope: "user", def: 1 + 2 + 4 + 8 + 16 + 32 + 64, range: "sum of the snap codes (or names: END,MID,CEN,NOD,QUA,INT,INS,PER,TAN,NEA, NONE); +16384 = object snap off (F3)",
  desc: "Running object snaps", effect: "Which points the cursor snaps to, and whether object snap is on (F3).",
  compat: "AutoCAD's codes. Geometric center (1024), apparent intersection (2048), extension (4096) and parallel (8192) are not built and are refused.",
  get: (env) => {
    const p = env.prefs(); let v = 0;
    for (const [b, k] of OSNAP_BITS) if (k && p.osnap?.[k]) v |= b;
    return p.osnapOn === false ? v | OSNAP_OFF : v;
  },
  format: (v) => `${v}${osnapNames(v).length ? ` (${osnapNames(v).join(", ")}${v & OSNAP_OFF ? "; snap off" : ""})` : v & OSNAP_OFF ? " (snap off)" : " (none)"}`,
  parse: (t) => {
    if (/^[a-z]/i.test(t)) {
      if (/^(none|off)$/i.test(t)) return ok(0);
      let v = 0;
      for (const w of t.split(/[\s,]+/).filter(Boolean)) {
        const b = OSNAP_BITS.find(([, , n]) => n === w.slice(0, 3).toUpperCase());
        if (!b) return err(`"${w}" is not an object snap. Use END, MID, CEN, NOD, QUA, INT, INS, PER, TAN, NEA or NONE.`);
        v |= b[0];
      }
      t = String(v);
    }
    const r = parseInt_(t, 0, 32767);
    if (!r.ok) return r;
    const missing = OSNAP_BITS.filter(([b, k]) => !k && r.value & b);
    if (missing.length) {
      const without = missing.reduce((s, [b]) => s & ~b, r.value);
      return err(`Not available in the Studio: ${missing.map(([b, , n, label]) => `${n} ${b} (${label})`).join(", ")}. Use ${without} for the other snaps.`);
    }
    return r;
  },
  set: (env, v) => {
    const o = {};
    for (const [b, k] of OSNAP_BITS) if (k) o[k] = !!(v & b);
    env.setPref("osnap", o);
    env.setPref("osnapOn", !(v & OSNAP_OFF));
  },
});
V("SNAPMODE", "Precision", { ...userBool("snap"), desc: "Grid snap (F9)", effect: "Picked points jump to the snap spacing (SNAPUNIT)." });
V("SNAPUNIT", "Precision", {
  type: "length", scope: "drawing", def: 0, range: "a length ≥ 0; 0 = the grid spacing (GRIDUNIT)",
  desc: "Grid snap spacing", effect: "The step grid snap (F9) uses.",
  compat: "AutoCAD keeps an X and a Y spacing; the Studio uses one spacing for both, so \"x,y\" with two different values is refused.",
  get: (env) => env.drawing.doc.settings.snapUnit || 0,
  format: (v, env) => (v ? formatLength(v, unitsOf(env)) : `0 (same as the grid, ${formatLength(env.drawing.doc.settings.grid || 100, unitsOf(env))})`),
  parse: (t, env) => {
    const parts = t.split(",").map((s) => s.trim());
    if (parts.length === 2) {
      const a = parseLen(parts[0], env), b = parseLen(parts[1], env);
      if (!a.ok) return a; if (!b.ok) return b;
      if (Math.abs(a.value - b.value) > 1e-9) return err("Different X and Y snap spacings are not available: give one length.");
      return a;
    }
    return parseLen(t, env);
  },
  set: (env, v, tx) => tx.set("settings.snapUnit", v || 0),
});
V("GRIDMODE", "Precision", { ...userBool("grid", true), desc: "Grid display (F7)", effect: "Shows the grid in model space." });
V("GRIDUNIT", "Precision", {
  type: "length", scope: "drawing", def: 100, range: "a length > 0",
  desc: "Grid spacing", effect: "Spacing of the grid lines; also the snap spacing when SNAPUNIT is 0.",
  compat: "One spacing for X and Y (see SNAPUNIT).",
  get: (env) => env.drawing.doc.settings.grid || 100,
  format: (v, env) => formatLength(v, unitsOf(env)),
  parse: (t, env) => { const r = parseLen(t.split(",")[0], env, { positive: true }); return r.ok && r.value < 0.001 ? err("The grid spacing must be at least 0.001 mm.") : r; },
  set: (env, v, tx) => tx.set("settings.grid", v),
});
V("ORTHOMODE", "Precision", { ...userBool("ortho"), desc: "Ortho (F8)", effect: "Lines and moves go only horizontally or vertically. Turning it on turns polar tracking off.", compat: "Kept per user, not per drawing." });
F("POLARMODE", "Precision", 0, "Polar tracking options", "Polar angles are measured from the X axis only. Angles relative to the last segment and additional angles are not built.");
V("POLARANG", "Precision", {
  type: "angle", scope: "user", def: 45, range: "an angle above 0° and up to 180° (degrees)",
  desc: "Polar tracking angle", effect: "Polar tracking (F10) snaps to multiples of this angle.",
  get: (env) => env.prefs().polarInc || 45,
  format: (v) => `${num(v)}°`,
  parse: (t) => { const r = parseAngle(t); if (!r.ok) return err(r.error); const d = Number(((r.rad * 180) / Math.PI).toFixed(6)); return d > 0 && d <= 180 ? ok(d) : err("Give an angle above 0° and up to 180°."); },
  set: (env, v) => env.setPref("polarInc", v),
});
V("AUTOSNAP", "Precision", {
  type: "bits", scope: "user", def: 35, range: "35 + 8 (polar tracking) + 16 (object snap tracking)",
  desc: "Snap marker, tips and tracking", effect: "Bit 8 turns polar tracking on (F10), bit 16 object snap tracking (F11). Bits 1 (marker), 2 (snap tip) and 32 (tracking tips) are always on.",
  compat: "AutoCAD's codes. The magnet (4) is not built, and the marker and tips cannot be turned off, so 63 is refused: use 59.",
  get: (env) => { const p = env.prefs(); return 35 | (p.polar ? 8 : 0) | (p.otrack ? 16 : 0); },
  parse: (t) => {
    const r = parseInt_(t, 0, 63);
    if (!r.ok) return r;
    if (r.value & 4) return err(`The snap magnet (4) is not available. Use ${r.value & ~4}.`);
    if ((r.value & 35) !== 35) return err(`The snap marker (1), snap tip (2) and tracking tips (32) are always on in the Studio. Use ${r.value | 35}.`);
    return r;
  },
  set: (env, v) => { env.setPref("polar", !!(v & 8)); env.setPref("otrack", !!(v & 16)); },
});
F("DYNMODE", "Precision", 0, "Dynamic input (F12)", "Dynamic input at the cursor is not built: the command line does the same job.");
F("DYNPROMPT", "Precision", 0, "Prompts at the cursor", "Dynamic input at the cursor is not built: prompts are on the command line.");

// ---- Units
V("LUNITS", "Units", {
  type: "enum", scope: "drawing", def: 2, range: "2 = decimal, 4 = architectural (feet-inches)",
  desc: "Length format", effect: "How lengths are shown and the unit a typed number is in. Decimal keeps the unit chosen in UNITS (mm, cm, m, in or ft); architectural shows 8' 6 1/2\".",
  compat: "AutoCAD's codes 2 and 4. Scientific (1), engineering (3) and fractional (5) are not available.",
  get: (env) => (unitsOf(env).format === "ftin" ? 4 : 2),
  format: (v) => `${v} (${v === 4 ? "architectural" : "decimal"})`,
  parse: (t) => { const r = parseInt_(t, 1, 5); if (!r.ok) return r; return [2, 4].includes(r.value) ? r : err(`${["", "Scientific", "", "Engineering", "", "Fractional"][r.value]} units are not available. Use 2 (decimal) or 4 (architectural).`); },
  set: (env, v, tx) => {
    const u = unitsOf(env);
    if (v === 4 && u.format !== "ftin") tx.set("settings.units", { ...u, format: "ftin" });
    if (v === 2 && u.format === "ftin") tx.set("settings.units", { ...u, format: "in" });
  },
});
V("LUPREC", "Units", {
  type: "int", scope: "drawing", def: 2, range: "decimal: 0 to 8 places; architectural: 1 to 6 (1/2\" to 1/64\")",
  desc: "Length precision", effect: "Decimal places shown (the stored geometry is never rounded); with architectural units, the smallest fraction (1/2^n inch).",
  get: (env) => { const u = unitsOf(env); return u.format === "ftin" ? Math.round(Math.log2(u.fraction || 16)) : u.precision; },
  format: (v, env) => (unitsOf(env).format === "ftin" ? `${v} (1/${2 ** v}")` : `${v}`),
  parse: (t, env) => (unitsOf(env).format === "ftin" ? parseInt_(t, 1, 6) : parseInt_(t, 0, 8)),
  set: (env, v, tx) => { const u = unitsOf(env); tx.set("settings.units", u.format === "ftin" ? { ...u, fraction: 2 ** v } : { ...u, precision: v }); },
});
F("AUNITS", "Units", 0, "Angle format", "Angles are decimal degrees. Degrees-minutes-seconds, grads, radians and surveyor's units are not available.");
V("AUPREC", "Units", {
  type: "int", scope: "drawing", def: 2, range: "0 to 8", desc: "Angle precision", effect: "Decimal places shown for angles.",
  get: (env) => unitsOf(env).anglePrecision ?? 2, parse: (t) => parseInt_(t, 0, 8),
  set: (env, v, tx) => tx.set("settings.units", { ...unitsOf(env), anglePrecision: v }),
});
F("INSUNITS", "Units", 4, "Drawing unit", "Coordinates are always stored in millimetres (4). LUNITS and UNITS change the unit you see and type; DXFOUT asks which unit the file uses and writes that code.");
F("ANGBASE", "Units", 0, "Direction of 0°", "0° always points along +X (east).");
F("ANGDIR", "Units", 0, "Angle direction", "Angles always grow counter-clockwise.");
F("MEASUREMENT", "Units", 1, "Metric or imperial patterns", "Linetype dash lengths and hatch patterns are metric (ISO). DXFOUT writes 0 for an inch or foot file.");

// ---- Properties
const BYLAYER = /^(bylayer|-1)$/i;
const COLOR_NAMES = { red: 1, yellow: 2, green: 3, cyan: 4, blue: 5, magenta: 6, white: 7, black: 7 };
const setOrClear = (tx, path, v) => tx.set(path, v ?? null);
V("CLAYER", "Properties", {
  type: "string", scope: "drawing", def: "0", range: "the name of a layer of this drawing",
  desc: "Current layer", effect: "New objects go on this layer (the layer list in the ribbon shows it).",
  get: (env) => env.drawing.currentLayer?.name ?? "0",
  parse: (t, env) => { const l = env.drawing.layerByName(t); return l ? ok(l.name) : err(`There is no layer "${t}". Make it in the layer manager (LA) first.`); },
  set: (env, v, tx) => tx.set("currentLayer", env.drawing.layerByName(v).id),
});
V("CECOLOR", "Properties", {
  type: "color", scope: "drawing", def: "BYLAYER", range: "BYLAYER, an AutoCAD colour number 1 to 255, a name (red, yellow, green, cyan, blue, magenta, white), #rrggbb or r,g,b",
  desc: "Colour of new objects", effect: "New objects get this colour instead of their layer's.",
  compat: "BYBLOCK is not available for new objects. Colour 7 (white) is stored as black so it prints on white paper, as on import.",
  get: (env) => env.drawing.doc.settings.cecolor || "BYLAYER",
  parse: (t) => {
    if (BYLAYER.test(t)) return ok("BYLAYER");
    if (/^byblock$/i.test(t)) return err("BYBLOCK is not available for new objects. Use BYLAYER or a colour.");
    if (/^#[0-9a-f]{6}$/i.test(t)) return ok(t.toLowerCase());
    const rgb = /^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/.exec(t);
    if (rgb) { const c = rgb.slice(1).map(Number); return c.every((x) => x <= 255) ? ok("#" + c.map((x) => x.toString(16).padStart(2, "0")).join("")) : err("Each of r, g, b is 0 to 255."); }
    const i = COLOR_NAMES[t.toLowerCase()] ?? (/^\d+$/.test(t) ? Number(t) : NaN);
    if (i >= 1 && i <= 255) return ok(aciHex(i));
    return err(`"${t}" is not a colour. Type BYLAYER, a number 1 to 255, a colour name, #rrggbb or r,g,b.`);
  },
  set: (env, v, tx) => setOrClear(tx, "settings.cecolor", v === "BYLAYER" ? null : v),
});
V("CELTYPE", "Properties", {
  type: "string", scope: "drawing", def: "BYLAYER", range: `BYLAYER or ${LINETYPES.join(", ")}`,
  desc: "Linetype of new objects", effect: "New objects get this linetype instead of their layer's.",
  compat: "BYBLOCK is not available for new objects. Only the Studio's linetypes can be used.",
  get: (env) => (env.drawing.doc.settings.celtype || "BYLAYER"),
  parse: (t) => {
    if (BYLAYER.test(t)) return ok("BYLAYER");
    if (/^byblock$/i.test(t)) return err("BYBLOCK is not available for new objects. Use BYLAYER or a linetype.");
    const lt = LINETYPES.find((x) => x === t.toLowerCase());
    return lt ? ok(lt) : err(`There is no linetype "${t}". Use BYLAYER or ${LINETYPES.join(", ")}.`);
  },
  set: (env, v, tx) => setOrClear(tx, "settings.celtype", v === "BYLAYER" ? null : v),
});
F("CELTSCALE", "Properties", 1, "Linetype scale of new objects", "Dashes have a fixed size on screen and on paper (see LTSCALE); a scale per object is not built.");
V("CELWEIGHT", "Properties", {
  type: "lineweight", scope: "drawing", def: "BYLAYER", range: `BYLAYER (-1) or a lineweight in mm: ${LINEWEIGHTS.join(", ")} (AutoCAD's 25 = 0.25 mm also works)`,
  desc: "Lineweight of new objects", effect: "New objects get this lineweight instead of their layer's.",
  compat: "BYBLOCK (-2) and DEFAULT (-3) are not available for new objects.",
  get: (env) => env.drawing.doc.settings.celweight ?? "BYLAYER",
  format: (v) => (v === "BYLAYER" ? "BYLAYER" : `${v} mm`),
  parse: (t) => {
    if (BYLAYER.test(t)) return ok("BYLAYER");
    if (/^(byblock|-2|default|-3)$/i.test(t)) return err("BYBLOCK and DEFAULT are not available for new objects. Use BYLAYER or a lineweight in mm.");
    const r = parseNumber(t.replace(/\s*mm$/i, ""));
    if (!r.ok) return err(`"${t}" is not a lineweight.`);
    const mm = Number.isInteger(r.value) && r.value > 2.11 ? r.value / 100 : r.value;
    const lw = LINEWEIGHTS.find((x) => Math.abs(x - mm) < 1e-9);
    return lw !== undefined ? ok(lw) : err(`${num(mm)} mm is not a standard lineweight. Use one of ${LINEWEIGHTS.join(", ")}.`);
  },
  set: (env, v, tx) => setOrClear(tx, "settings.celweight", v === "BYLAYER" ? null : v),
});
F("LTSCALE", "Properties", 1, "Global linetype scale", "Dashes are drawn at a fixed size on screen and at a fixed size on paper (6 mm dashes for DASHED), so a global scale is not needed and not built.");
F("PSLTSCALE", "Properties", 1, "Paper linetype scaling", "Dashes in plots are always the same size on paper, whatever the viewport scale (AutoCAD's 1).");
F("MSLTSCALE", "Properties", 0, "Model linetype scaling", "Dashes in model space have a fixed size on screen; they do not follow an annotation scale.");
V("LWDISPLAY", "Properties", { ...userBool("lwt"), desc: "Show lineweights", effect: "Lines are drawn with their lineweight on screen (status bar LWT). Plots always use lineweights." });

// ---- Selection
V("PICKBOX", "Selection", { ...userInt("pickbox", 1, 50, VAR_PREF_DEFAULTS.pickbox), desc: "Pick box size (pixels)", effect: "How close (in screen pixels) a click must be to select an object." });
F("PICKFIRST", "Selection", 1, "Select first, then the command", "Objects selected before a command are always used by it (MOVE, ERASE …).");
F("PICKADD", "Selection", 1, "Adding to a selection", "Each click or window adds to the selection; Shift+click removes.");
F("PICKAUTO", "Selection", 1, "Automatic window", "Dragging from empty space makes a window (left to right) or crossing (right to left) selection, with or without a command.");
V("GRIPS", "Selection", {
  ...userBool("grips", true), range: "0 or 1",
  desc: "Grips on selected objects", effect: "Shows the small squares on selected objects that you drag to edit them.",
  compat: "AutoCAD's 2 (grips on polyline segment middles) is not built.",
  parse: (t) => (t.trim() === "2" ? err("Grips in the middle of polyline segments (2) are not built. Use 1.") : parseBool(t)),
});
V("GRIPSIZE", "Selection", { ...userInt("gripSize", 1, 20, VAR_PREF_DEFAULTS.gripSize), desc: "Grip size (pixels)", effect: "Half the width of a grip square, in screen pixels; the grip can be caught 3 pixels beyond it." });
V("PICKSTYLE", "Selection", {
  type: "int", scope: "user", def: 1, range: "0 or 1",
  desc: "Group selection", effect: "1: clicking or windowing one object of a group selects the whole group. 0: objects are selected one by one. Ctrl+Shift+A switches it.",
  compat: "AutoCAD's 2 and 3 (associative hatch selection) are not built: hatches here are not associative.",
  get: (env) => ((prefOr(env, "pickstyle") ?? 1) ? 1 : 0),
  parse: (t) => { const r = parseInt_(t, 0, 3); return !r.ok ? r : r.value > 1 ? err("Associative hatch selection (2 and 3) is not built. Use 0 or 1.") : r; },
  set: (env, v) => env.setPref("pickstyle", v),
});
V("SELECTSIMILARMODE", "Selection", {
  ...userInt("selectSimilarMode", 0, 255, VAR_PREF_DEFAULTS.selectSimilarMode),
  desc: "What SELECTSIMILAR compares", effect: "Objects must be of the same kind, plus the sum of: 1 colour, 2 layer, 4 linetype, 8 linetype scale, 16 lineweight, 32 plot style, 64 object style (text style), 128 name (block). 130 = layer and name.",
  compat: "8 and 32 change nothing: objects here have no linetype scale or plot style of their own.",
});
F("SELECTIONCYCLING", "Selection", 0, "Selection cycling", "Cycling through overlapping objects is not built: the nearest object is picked.");
V("APERTURE", "Selection", { ...userInt("aperture", 1, 50, VAR_PREF_DEFAULTS.aperture), desc: "Object snap distance (pixels)", effect: "How close (in screen pixels) the cursor must be to a point for an object snap to catch it." });
V("CURSORSIZE", "Selection", { ...userInt("cursorSize", 1, 100, 100), desc: "Crosshair size (% of the screen)", effect: "Length of the crosshair lines; 100 = across the whole drawing area." });

// ---- Dimensions (the drawing's dimension style: settings.dimStyle). They set what NEW dimensions get; the DIMSTYLE dialog
// can apply the style to existing ones.
const dimSt = (env) => env.drawing.doc.settings.dimStyle || {};
const setDim = (env, tx, patch) => {
  const next = { ...dimSt(env), ...patch };
  for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
  tx.set("settings.dimStyle", next);
};
/** The number format dimensions use now: the style's own, or the one that follows the drawing units (as entities.dimText). */
export function effectiveDimFormat(doc) {
  const st = doc.settings.dimStyle || {};
  if (st.fmt && validDimFormat(st.fmt)) return { own: true, fmt: st.fmt };
  const u = { ...DEFAULT_UNIT_SETTINGS, ...(doc.settings.units || {}) };
  if (u.format === "ftin") return { own: false, fmt: { kind: "arch", den: u.fraction || 16, rnd: 0, sep: " ", zeroFt: true } };
  const unit = MM_PER_UNIT[u.format] ? u.format : "mm";
  return { own: false, fmt: { kind: "dec", unit, prec: Math.max(0, Math.min(8, u.precision | 0)), trim: true, rnd: 0, mark: { mm: "", cm: " cm", m: " m", in: "\"", ft: "'" }[unit] } };
}
const fmtOf = (env) => effectiveDimFormat(env.drawing.doc).fmt;
const setFmt = (env, tx, patch) => setDim(env, tx, { fmt: { ...fmtOf(env), ...patch } });
const roundUnitMm = (f) => (f.kind === "dec" ? MM_PER_UNIT[f.unit] : 25.4);
const AUTO = /^(auto|automatic)$/i;
const dimLen = (key, autoText, autoDesc) => ({
  type: "length", scope: "drawing", def: "AUTO", range: `a length ≥ 0, or AUTO (${autoDesc})`,
  get: (env) => (dimSt(env)[key] >= 0 && dimSt(env)[key] !== undefined ? dimSt(env)[key] : "AUTO"),
  format: (v, env) => (v === "AUTO" ? `AUTO (${autoText})` : formatLength(v, unitsOf(env))),
  parse: (t, env) => (AUTO.test(t) ? ok("AUTO") : parseLen(t, env)),
  set: (env, v, tx) => setDim(env, tx, { [key]: v === "AUTO" ? undefined : v }),
});
V("DIMSTYLE", "Dimensions", {
  type: "string", scope: "drawing", status: "readonly", def: "Standard", range: "a dimension style of the drawing",
  desc: "Current dimension style", why: "Read-only, as in AutoCAD: make a style current in the Dimension Style Manager (DIMSTYLE, D) or with -DIMSTYLE Restore.",
  get: (env) => DS.currentName(env.drawing.doc),
});
V("DIMSCALE", "Dimensions", {
  type: "real", scope: "drawing", def: 1, range: "a number > 0",
  desc: "Overall dimension scale", effect: "New dimensions multiply DIMTXT, DIMASZ, DIMEXE and DIMEXO by this (text height 2.5 at DIMSCALE 50 = 125 mm). An automatic text height is not scaled.",
  compat: "AutoCAD's 0 (scale from the paper viewport) is not available.",
  get: (env) => dimSt(env).scale > 0 ? dimSt(env).scale : 1,
  format: (v) => num(v),
  parse: (t) => (t.trim() === "0" ? err("0 (scale from the paper viewport) is not available. Give a number above 0.") : parseReal(t, { min: 0, minExclusive: true })),
  set: (env, v, tx) => setDim(env, tx, { scale: v === 1 ? undefined : v }),
});
V("DIMTXT", "Dimensions", {
  type: "length", scope: "drawing", def: 0, range: "a length ≥ 0; 0 = automatic (readable at the zoom of the moment)",
  desc: "Dimension text height", effect: "Text height of new dimensions (× DIMSCALE).",
  get: (env) => dimSt(env).textHeight > 0 ? dimSt(env).textHeight : 0,
  format: (v, env) => (v ? formatLength(v, unitsOf(env)) : "0 (automatic)"),
  parse: (t, env) => parseLen(t, env),
  set: (env, v, tx) => setDim(env, tx, { textHeight: v || undefined }),
});
V("DIMASZ", "Dimensions", {
  type: "length", scope: "drawing", def: 0, range: "a length ≥ 0; 0 = the text height",
  desc: "Arrow size", effect: "Size of the arrows, ticks or dots of new dimensions (× DIMSCALE).",
  get: (env) => dimSt(env).arrowSize > 0 ? dimSt(env).arrowSize : 0,
  format: (v, env) => (v ? formatLength(v, unitsOf(env)) : "0 (same as the text height)"),
  parse: (t, env) => parseLen(t, env),
  set: (env, v, tx) => setDim(env, tx, { arrowSize: v || undefined }),
});
V("DIMDEC", "Dimensions", {
  type: "int", scope: "drawing", def: 2, range: "decimal: 0 to 8 places; fractions and feet-inches: 0 to 6 (1/2^n inch)",
  desc: "Dimension precision", effect: "Decimal places of new dimensions, or their smallest fraction.",
  compat: "While dimensions follow the drawing units, setting DIMDEC, DIMZIN, DIMLFAC or DIMRND gives the style its own number format (written the AutoCAD way, 8'-0 1/2\").",
  get: (env) => { const f = fmtOf(env); return f.kind === "dec" ? f.prec : Math.round(Math.log2(f.den)); },
  parse: (t, env) => (fmtOf(env).kind === "dec" ? parseInt_(t, 0, 8) : parseInt_(t, 0, 6)),
  set: (env, v, tx) => setFmt(env, tx, fmtOf(env).kind === "dec" ? { prec: v } : { den: 2 ** v }),
});
V("DIMZIN", "Dimensions", {
  type: "int", scope: "drawing", def: 8, range: "decimal: 0 (keep trailing zeros) or 8 (drop them); feet-inches: 1 (write 0') or 3 (no 0' under a foot); fractions: 0",
  desc: "Zeros in dimension values", effect: "Whether new dimensions write trailing zeros (decimal) or zero feet (feet-inches).",
  compat: "Leading-zero suppression (4) and dropping zero inches (0, 2 for feet-inches) are not built.",
  get: (env) => { const f = fmtOf(env); return f.kind === "dec" ? (f.trim ? 8 : 0) : f.kind === "arch" ? (f.zeroFt ? 1 : 3) : 0; },
  parse: (t, env) => {
    const r = parseInt_(t, 0, 15); if (!r.ok) return r;
    const k = fmtOf(env).kind;
    const allowed = k === "dec" ? [0, 8] : k === "arch" ? [1, 3] : [0];
    return allowed.includes(r.value) ? r : err(`For ${k === "dec" ? "decimal" : k === "arch" ? "feet-inch" : "fraction"} dimensions use ${allowed.join(" or ")}. Leading-zero suppression and dropping zero inches are not built.`);
  },
  set: (env, v, tx) => setFmt(env, tx, fmtOf(env).kind === "dec" ? { trim: v === 8 } : fmtOf(env).kind === "arch" ? { zeroFt: v === 1 } : {}),
});
V("DIMLFAC", "Dimensions", {
  type: "real", scope: "drawing", def: 1, range: "a number > 0",
  desc: "Measurement scale factor", effect: "New dimensions show the measured length × this factor (for a detail drawn at another scale). Angles are not changed.",
  compat: "Negative values (AutoCAD's paper-space use) are not available.",
  get: (env) => fmtOf(env).lfac > 0 ? fmtOf(env).lfac : 1,
  format: (v) => num(v),
  parse: (t) => parseReal(t, { min: 0, minExclusive: true }),
  set: (env, v, tx) => setFmt(env, tx, { lfac: v === 1 ? undefined : v }),
});
V("DIMEXE", "Dimensions", { ...dimLen("exe", "half the text height", "half the text height"), desc: "Extension line overshoot", effect: "How far extension lines go past the dimension line on new dimensions (× DIMSCALE)." });
V("DIMEXO", "Dimensions", { ...dimLen("exo", "a quarter of the text height", "a quarter of the text height"), desc: "Extension line gap", effect: "Gap between the measured point and the start of the extension line on new dimensions (× DIMSCALE)." });
V("DIMRND", "Dimensions", {
  type: "length", scope: "drawing", def: 0, range: "a length ≥ 0; 0 = no extra rounding",
  desc: "Round dimension values", effect: "New dimensions round the value to a multiple of this length (for example 5 mm, or 1/4\").",
  get: (env) => { const f = fmtOf(env); return (f.rnd || 0) * roundUnitMm(f); },
  format: (v, env) => (v ? formatLength(v, unitsOf(env)) : "0 (no rounding)"),
  parse: (t, env) => parseLen(t, env),
  set: (env, v, tx) => setFmt(env, tx, { rnd: v / roundUnitMm(fmtOf(env)) }),
});
// tolerances (Tolerances tab): kept while off, as AutoCAD keeps DIMTP / DIMTM with DIMTOL 0
const tolOf = (env) => {
  const t = dimSt(env).tol;
  if (t) return t;
  const f = fmtOf(env);
  return { m: "dev", up: 0, lo: 0, prec: f.kind === "dec" || f.kind === "sci" || f.kind === "eng" ? f.prec : 4, off: true };
};
const tolOn = (env, m) => { const t = dimSt(env).tol; return !!t && !t.off && (m === "lim" ? t.m === "lim" : t.m !== "lim"); };
/** DIMTOL 1 writes ± when DIMTP = DIMTM, otherwise the two deviations (as AutoCAD). */
const devOrSym = (t) => (Math.abs(t.up - t.lo) < 1e-12 ? "sym" : "dev");
const setTol = (env, tx, patch) => {
  const t = { ...tolOf(env), ...patch };
  for (const k of Object.keys(t)) if (t[k] === undefined) delete t[k];
  if (!t.off && t.m !== "lim") t.m = devOrSym(t);
  setDim(env, tx, { tol: t });
};
V("DIMTOL", "Dimensions", {
  type: "bool", scope: "drawing", def: 0, range: "0 or 1",
  desc: "Tolerances", effect: "New dimensions write their tolerance after the value: ±DIMTP when DIMTP = DIMTM, otherwise +DIMTP over -DIMTM. Turns DIMLIM off.",
  get: (env) => (tolOn(env, "dev") ? 1 : 0), parse: parseBool,
  set: (env, v, tx) => (v ? setTol(env, tx, { off: undefined, m: "dev" }) : tolOn(env, "dev") ? setTol(env, tx, { off: true }) : undefined),
});
V("DIMLIM", "Dimensions", {
  type: "bool", scope: "drawing", def: 0, range: "0 or 1",
  desc: "Dimension limits", effect: "New dimensions write the largest and smallest sizes (value + DIMTP over value - DIMTM) instead of the value. Turns DIMTOL off.",
  get: (env) => (tolOn(env, "lim") ? 1 : 0), parse: parseBool,
  set: (env, v, tx) => (v ? setTol(env, tx, { off: undefined, m: "lim" }) : tolOn(env, "lim") ? setTol(env, tx, { off: true }) : undefined),
});
V("DIMTP", "Dimensions", {
  type: "real", scope: "drawing", def: 0, range: "a number (in the unit dimensions are written in)",
  desc: "Plus tolerance", effect: "The upper tolerance (DIMTOL) or what is added for the upper limit (DIMLIM).",
  get: (env) => tolOf(env).up, format: (v) => num(v), parse: (t) => parseReal(t, { min: -1e9, max: 1e9 }),
  set: (env, v, tx) => setTol(env, tx, { up: v }),
});
V("DIMTM", "Dimensions", {
  type: "real", scope: "drawing", def: 0, range: "a number (in the unit dimensions are written in); written with a minus sign",
  desc: "Minus tolerance", effect: "The lower tolerance (DIMTOL) or what is taken off for the lower limit (DIMLIM).",
  get: (env) => tolOf(env).lo, format: (v) => num(v), parse: (t) => parseReal(t, { min: -1e9, max: 1e9 }),
  set: (env, v, tx) => setTol(env, tx, { lo: v }),
});
V("DIMTDEC", "Dimensions", {
  type: "int", scope: "drawing", def: 2, range: "0 to 8 decimal places (fractions: 1/2^n inch, 0 to 6)",
  desc: "Tolerance precision", effect: "Decimal places of the tolerances of new dimensions.",
  get: (env) => tolOf(env).prec, parse: (t) => parseInt_(t, 0, 8), set: (env, v, tx) => setTol(env, tx, { prec: v }),
});
V("DIMTFAC", "Dimensions", {
  type: "real", scope: "drawing", def: 1, range: "a number > 0, up to 10",
  desc: "Tolerance and fraction height", effect: "Height of tolerances and stacked fractions against the dimension text.",
  get: (env) => (dimSt(env).tfac > 0 ? dimSt(env).tfac : 1), format: (v) => num(v), parse: (t) => parseReal(t, { min: 0, minExclusive: true, max: 10 }),
  set: (env, v, tx) => setDim(env, tx, { tfac: v === 1 ? undefined : v }),
});
// alternate units (Alternate Units tab): kept while off
const altOf = (env) => {
  const a = dimSt(env).alt;
  if (a) return a;
  const f = fmtOf(env), mm = f.kind === "dec" || f.kind === "sci" ? MM_PER_UNIT[f.unit] : 25.4, metric = !(mm === 25.4 || mm === 304.8);
  return metric ? { f: mm / 25.4, fmt: { kind: "dec", prec: 2 }, off: true } : { f: mm, fmt: { kind: "dec", prec: 0 }, off: true };
};
const setAlt = (env, tx, patch) => { const a = { ...altOf(env), ...patch }; if (!a.off) delete a.off; setDim(env, tx, { alt: a }); };
V("DIMALT", "Dimensions", {
  type: "bool", scope: "drawing", def: 0, range: "0 or 1",
  desc: "Alternate units", effect: "New dimensions also write the value × DIMALTF in [brackets] (inches beside millimetres, or the other way).",
  get: (env) => (dimSt(env).alt && !dimSt(env).alt.off ? 1 : 0), parse: parseBool,
  set: (env, v, tx) => setAlt(env, tx, { off: v ? undefined : true }),
});
V("DIMALTF", "Dimensions", {
  type: "real", scope: "drawing", def: 1 / 25.4, range: "a number > 0 (a new millimetre drawing: 1/25.4, inches beside millimetres; AutoCAD's imperial template: 25.4)",
  desc: "Alternate unit multiplier", effect: "The alternate value is the written value times this (0.03937 for inches beside millimetres, 25.4 the other way).",
  get: (env) => altOf(env).f, format: (v) => num(v), parse: (t) => parseReal(t, { min: 0, minExclusive: true }),
  set: (env, v, tx) => setAlt(env, tx, { f: v }),
});
V("DIMALTD", "Dimensions", {
  type: "int", scope: "drawing", def: 2, range: "0 to 8 decimal places (fractions: 1/2^n inch, 0 to 6)",
  desc: "Alternate unit precision", effect: "Decimal places (or the smallest fraction) of the alternate value.",
  get: (env) => { const f = altOf(env).fmt; return f.kind === "arch" || f.kind === "frac" ? Math.round(Math.log2(f.den)) : f.prec ?? 2; },
  parse: (t, env) => { const f = altOf(env).fmt; return parseInt_(t, 0, f.kind === "arch" || f.kind === "frac" ? 6 : 8); },
  set: (env, v, tx) => { const f = altOf(env).fmt; setAlt(env, tx, { fmt: { ...f, ...(f.kind === "arch" || f.kind === "frac" ? { den: 2 ** v } : { prec: v }) } }); },
});
V("DIMASSOC", "Dimensions", {
  type: "enum", scope: "drawing", def: 2, range: "2 = associative, 1 = not associative",
  desc: "Associative dimensions", effect: "2: a dimension whose points were picked with an object snap follows the object when it changes. 1: new dimensions stay where they are drawn.",
  compat: "AutoCAD's 0 (exploded dimensions) is not available.",
  get: (env) => (env.drawing.doc.settings.dimAssoc === 1 ? 1 : 2),
  parse: (t) => { const r = parseInt_(t, 0, 2); return !r.ok ? r : r.value === 0 ? err("Exploded dimensions (0) are not available. Use 1 or 2.") : r; },
  set: (env, v, tx) => setOrClear(tx, "settings.dimAssoc", v === 1 ? 1 : null),
});

// ---- Text
V("TEXTSIZE", "Text", {
  type: "length", scope: "drawing", def: DEFAULT_TEXT_SIZE, range: "a length > 0",
  desc: "Default text height", effect: "The height TEXT, MTEXT and ATTDEF offer; typing another height there changes it.",
  compat: "A text style with a fixed height still wins, as in AutoCAD.",
  get: (env) => env.drawing.doc.settings.textSize > 0 ? env.drawing.doc.settings.textSize : DEFAULT_TEXT_SIZE,
  format: (v, env) => formatLength(v, unitsOf(env)),
  parse: (t, env) => parseLen(t, env, { positive: true }),
  set: (env, v, tx) => tx.set("settings.textSize", v),
});
V("TEXTSTYLE", "Text", {
  type: "string", scope: "drawing", def: "Standard", range: "the name of a text style of this drawing (STYLE)",
  desc: "Current text style", effect: "The style new TEXT and MTEXT use.",
  get: (env) => styleOf(env.drawing.doc.textStyles, env.drawing.doc.settings.textStyle).name,
  parse: (t, env) => { const s = styleOf(env.drawing.doc.textStyles, t); return s.name.toLowerCase() === t.toLowerCase() ? ok(s.name) : err(`There is no text style "${t}". Make it with STYLE first.`); },
  set: (env, v) => { const e = setCurrentTextStyle(env.drawing, v, "text"); if (e) throw new Error(e); },
  ownTransaction: true,
});
F("CANNOSCALE", "Text", "1:1", "Annotation scale", "Annotative text and dimensions are not built: their sizes are model sizes (see DIMSCALE). Each paper viewport has its own scale (MVIEW).", { type: "string" });

// ---- Files
V("SAVETIME", "Files", {
  type: "real", scope: "user", def: VAR_PREF_DEFAULTS.saveTime, range: "0.25 to 60 minutes",
  desc: "Autosave interval (minutes)", effect: "How often changed drawings are saved to the server by themselves.",
  compat: "AutoCAD's 0 (autosave off) is refused: the server autosave is what keeps the work safe. The browser also keeps a recovery copy 1.5 seconds after each change.",
  get: (env) => prefOr(env, "saveTime"),
  format: (v) => `${num(v)} (${v < 1 ? `${Math.round(v * 60)} seconds` : `${num(v)} minute${v === 1 ? "" : "s"}`})`,
  parse: (t) => (t.trim() === "0" ? err("Autosave cannot be turned off: it is what keeps the drawing safe on the server. Give 0.25 to 60 minutes.") : parseReal(t, { min: 0.25, max: 60 })),
  set: (env, v) => env.setPref("saveTime", v),
});
F("ISAVEPERCENT", "Files", 0, "Incremental saves", "Every save stores the whole drawing on the server as a new version.");
F("FILEDIA", "Files", 1, "File dialogs", "Files are chosen in the browser's file dialog; typing a file path on the command line is not possible in a browser.");
V("INSBASE", "Files", {
  type: "point", scope: "drawing", def: "0,0", range: "a point X,Y",
  desc: "Drawing base point", effect: "Saved with the drawing and written to DXF files ($INSBASE): the point AutoCAD uses when this drawing is inserted into another.",
  compat: "Inserting one Studio drawing into another is not built yet; the base point is kept for AutoCAD and read from imported DXF files.",
  get: (env) => env.drawing.doc.settings.insBase || { x: 0, y: 0 },
  format: (v, env) => `${formatLength(v.x, unitsOf(env))}, ${formatLength(v.y, unitsOf(env))}`,
  parse: (t, env) => {
    const parts = t.split(",").map((s) => s.trim());
    if (parts.length < 2 || parts.length > 3) return err("Give the point as X,Y.");
    const x = parseLength(parts[0], defaultInputUnit(unitsOf(env).format)), y = parseLength(parts[1], defaultInputUnit(unitsOf(env).format));
    if (!x.ok || !y.ok) return err("Give the point as X,Y (for example 0,0 or 1200,600).");
    return ok({ x: x.mm, y: y.mm });
  },
  set: (env, v, tx) => tx.set("settings.insBase", v.x || v.y ? v : null),
});

// ---- Objects (came with POINT, DIVIDE, MEASURE and WIPEOUT)
V("PEDITACCEPT", "Objects", {
  ...userBool("peditAccept", false),
  desc: "PEDIT turns lines and arcs into polylines without asking", effect: "0: PEDIT asks before turning a picked line or arc into a polyline. 1: it does so at once.",
});
V("PDMODE", "Objects", {
  type: "int", scope: "drawing", def: 0, range: "0 dot, 1 nothing, 2 +, 3 ×, 4 tick; add 32 for a circle, 64 for a square (for example 35 = × in a circle)",
  desc: "Point style", effect: "How point objects (POINT, DIVIDE, MEASURE) are drawn and plotted. Changing it redraws every point.",
  get: (env) => env.drawing.doc.settings.pdmode ?? 0,
  parse: (t) => { const r = parseInt_(t, 0, 100); return !r.ok ? r : PDMODES.includes(r.value) ? r : err("Use 0 to 4, plus 32 (circle) and / or 64 (square)."); },
  set: (env, v, tx) => tx.set("settings.pdmode", v),
});
V("PDSIZE", "Objects", {
  type: "real", scope: "drawing", def: 0, range: "0 = 5% of the drawing area's height; above 0 = a size in drawing units; below 0 = that % of the drawing area's height",
  desc: "Point size", effect: "Size of point objects. 0 and negative values keep the same size on screen when you zoom; a positive value is a real size (and is what plots).",
  get: (env) => env.drawing.doc.settings.pdsize ?? 0,
  format: (v, env) => (v > 0 ? formatLength(v, unitsOf(env)) : v < 0 ? `${num(v)} (${num(-v)}% of the screen)` : "0 (5% of the screen)"),
  parse: (t, env) => { if (/^-/.test(t.trim())) { const r = parseReal(t, { min: -100, max: 0 }); return r; } return parseLen(t, env); },
  set: (env, v, tx) => tx.set("settings.pdsize", v),
});
V("WIPEOUTFRAME", "Objects", {
  type: "enum", scope: "drawing", def: 1, range: "0 = frames hidden, 1 = shown and plotted, 2 = shown, not plotted",
  desc: "Wipeout frames", effect: "Whether the outline of wipeouts is drawn. With 0, a wipeout can still be selected by clicking inside it.",
  get: (env) => env.drawing.doc.settings.wipeoutFrame ?? 1,
  parse: (t) => parseInt_(t, 0, 2),
  set: (env, v, tx) => tx.set("settings.wipeoutFrame", v),
});
V("DELOBJ", "Objects", {
  type: "int", scope: "drawing", def: 3, range: "0 = kept, 1 to 3 = deleted",
  desc: "What happens to the objects a 3D solid is made from", effect: "EXTRUDE and REVOLVE: 0 keeps the profiles; 1, 2 and 3 delete them (in the same undo step). 3 is AutoCAD's default.",
  compat: "AutoCAD's -1 to -3 (ask each time) are not built.",
  get: (env) => { const v = env.drawing.doc.settings.delobj; return [0, 1, 2, 3].includes(v) ? v : 3; },
  parse: (t) => { const r = parseInt_(t, -3, 3); return !r.ok ? r : r.value < 0 ? err("Asking each time (-1 to -3) is not built. Use 0 to keep the profiles or 3 to delete them.") : r; },
  set: (env, v, tx) => tx.set("settings.delobj", v),
});

export const SYSVARS = Object.freeze(LIST);
export const isSysvar = (name) => BY_NAME.has(String(name || "").trim().toUpperCase());
export const sysvarDef = (name) => BY_NAME.get(String(name || "").trim().toUpperCase()) || null;

// ------------------------------------------------------------------ reading, changing, listing
const needsDrawing = (v) => v.scope === "drawing" || v.name === "CLAYER";

/** Current value and its text. env: { prefs(), setPref(k, v), drawing, readOnly }. */
export function getVar(env, name) {
  const v = sysvarDef(name);
  if (!v) return err(`Unknown variable name "${String(name).trim()}". Type SETVAR then ? to list the variables.`);
  if (needsDrawing(v) && !env.drawing) return err(`${v.name} belongs to a drawing: open one first.`);
  const value = v.get(env);
  return { ok: true, def: v, value, text: v.format ? v.format(value, env) : typeof value === "number" ? num(value) : String(value) };
}

const same = (a, b) => (typeof a === "object" && a && b ? a.x === b.x && a.y === b.y : typeof a === "string" && typeof b === "string" ? a.toLowerCase() === b.toLowerCase() : a === b);

/** Change a variable from typed text. Returns { ok, message } or { ok: false, error }. Never half-applies a value. */
export function setVar(env, name, text) {
  const g = getVar(env, name);
  if (!g.ok) return g;
  const v = g.def;
  const t = String(text ?? "").trim();
  if (!t) return err(`Give a value for ${v.name}.`);
  if (v.status === "readonly") return err(`${v.name} is read-only. ${v.why}`);
  let r;
  if (v.status === "fixed") {
    r = v.type === "string" ? ok(t) : parseNumber(t);
    if (!r.ok || !same(r.value, v.def)) return err(`${v.name} can only be ${v.def} in the Studio. ${v.why}`);
    return { ok: true, unchanged: true, message: `${v.name} is ${v.def}.` };
  }
  r = v.parse(t, env);
  if (!r.ok) return err(`${v.name}: ${r.error}`);
  const before = g.value;
  if (v.scope === "drawing") {
    if (env.readOnly) return err(`${v.name} is saved in the drawing, and this is a read-only revision.`);
    if (same(before, r.value)) return { ok: true, unchanged: true, message: `${v.name} is already ${g.text}.` };
    try {
      if (v.ownTransaction) v.set(env, r.value);
      else env.drawing.transact(`SETVAR ${v.name}`, (tx) => v.set(env, r.value, tx));
    } catch (e) { return err(`${v.name}: ${e.message}`); }
  } else {
    if (same(before, r.value)) return { ok: true, unchanged: true, message: `${v.name} is already ${g.text}.` };
    v.set(env, r.value);
  }
  return { ok: true, message: `${v.name} = ${getVar(env, v.name).text}` };
}

/** Variables matching a pattern (* and ? wildcards, comma-separated; empty = all), with their values. */
export function listVars(env, pattern = "*") {
  const pats = String(pattern || "*").split(",").map((p) => p.trim()).filter(Boolean);
  const res = (pats.length ? pats : ["*"]).map((p) => new RegExp(`^${p.toUpperCase().replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`));
  return SYSVARS.filter((v) => res.some((re) => re.test(v.name))).map((v) => {
    const g = needsDrawing(v) && !env.drawing ? null : getVar(env, v.name);
    return { name: v.name, group: v.group, scope: v.scope, status: v.status, type: v.type, value: g ? g.value : null, text: g ? g.text : "(no drawing open)", desc: v.desc, range: v.range ?? String(v.def), effect: v.effect || v.why || "", compat: v.compat || (v.status === "fixed" ? v.why : "") };
  });
}

/** Properties a NEW object gets from CECOLOR / CELTYPE / CELWEIGHT (only those set to something other than BYLAYER). */
export function currentProps(settings) {
  const s = settings || {};
  return {
    ...(typeof s.cecolor === "string" && /^#[0-9a-f]{6}$/i.test(s.cecolor) ? { color: s.cecolor } : {}),
    ...(LINETYPES.includes(s.celtype) ? { linetype: s.celtype } : {}),
    ...(LINEWEIGHTS.includes(s.celweight) ? { lineweight: s.celweight } : {}),
  };
}
/** The height TEXT / MTEXT / ATTDEF offer (TEXTSIZE). */
export const textSizeOf = (doc) => (doc.settings?.textSize > 0 ? doc.settings.textSize : DEFAULT_TEXT_SIZE);
