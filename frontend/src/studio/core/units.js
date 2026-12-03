// Mood Design Studio — measurement units.
// Canonical internal unit: millimetre (mm). Every stored coordinate and length is mm.
// Display units are only a view setting: the geometry is never rounded to the display precision.
// Exact conversions: 1 in = 25.4 mm, 1 ft = 304.8 mm, 1 m = 1000 mm.

import { evaluate, looksLikeExpression } from "./expr.js";

export const MM_PER = Object.freeze({ mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 });

export const UNIT_FORMATS = Object.freeze([
  { id: "mm", label: "Millimetres (mm)" },
  { id: "cm", label: "Centimetres (cm)" },
  { id: "m", label: "Metres (m)" },
  { id: "in", label: "Decimal inches (in)" },
  { id: "ft", label: "Decimal feet (ft)" },
  { id: "ftin", label: "Architectural feet-inches (8' 6 1/2\")" },
]);

export const DEFAULT_UNIT_SETTINGS = Object.freeze({
  format: "mm",        // display + default input unit
  precision: 2,        // decimal places shown (decimal formats)
  fraction: 16,        // denominator for architectural format (2, 4, 8, 16, 32, 64)
  anglePrecision: 2,   // decimal places for angles (degrees)
});

const UNIT_ALIASES = {
  mm: "mm", millimetre: "mm", millimetres: "mm", millimeter: "mm", millimeters: "mm",
  cm: "cm", centimetre: "cm", centimetres: "cm", centimeter: "cm", centimeters: "cm",
  m: "m", metre: "m", metres: "m", meter: "m", meters: "m",
  in: "in", inch: "in", inches: "in", '"': "in", "″": "in",
  ft: "ft", foot: "ft", feet: "ft", "'": "ft", "′": "ft",
};

// The unit a bare number (no unit written) is interpreted in, for a given display format.
export function defaultInputUnit(format) {
  return format === "ftin" ? "in" : (MM_PER[format] ? format : "mm");
}

const NUM = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?`;
const FRACTION_RE = /^(\d+)\s*\/\s*(\d+)$/;
const MIXED_RE = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/;

// "1/2" -> 0.5, "4 1/2" -> 4.5, "4.5" -> 4.5; null if not a plain magnitude
function parseMagnitude(s) {
  s = s.trim();
  if (!s) return null;
  let m = MIXED_RE.exec(s);
  if (m) { const d = Number(m[3]); return d ? Number(m[1]) + Number(m[2]) / d : null; }
  m = FRACTION_RE.exec(s);
  if (m) { const d = Number(m[2]); return d ? Number(m[1]) / d : null; }
  if (new RegExp(`^${NUM}$`).test(s)) return Number(s);
  return null;
}

/**
 * Parse a length typed by a user into millimetres.
 * Accepts: "2400", "2400 mm", "2.4m", "96 in", "96\"", "8ft", "8'", "8' 6\"", "8'6", "7' 4 1/2\"", "3/4\"", "-500".
 * A bare number is in `defaultUnit` (the drawing's input unit). Returns { ok, mm } or { ok:false, error }.
 * Never evaluates arbitrary expressions.
 */
export function parseLength(text, defaultUnit = "mm") {
  const r = parseLengthValue(text, defaultUnit);
  if (r.ok || !looksLikeExpression(text)) return r;
  // a calculation: 2400 - 2*18, (1800 - 3*18)/2, 8 ft + 6 in, sqrt(3000² + 4000²)
  const c = evaluate(text);
  if (!c.ok) return { ok: false, error: c.error };
  if (c.dim === 0) return finish(c.value * (MM_PER[defaultUnit] || 1));
  if (c.dim === 1) return finish(c.value);
  return { ok: false, error: `That calculation gives ${c.dim === 2 ? "an area" : "a volume or other quantity"}, not a length.` };
}

/** Calculation result that must be a plain number (scale factors, counts, angles in degrees). */
function plain(text, simple) {
  if (simple.ok || !looksLikeExpression(text)) return simple;
  const c = evaluate(text);
  if (!c.ok) return { ok: false, error: c.error };
  if (c.dim !== 0) return { ok: false, error: "A plain number is needed here, not a length." };
  return { ok: true, value: c.value };
}

function parseLengthValue(text, defaultUnit) {
  if (text === null || text === undefined) return { ok: false, error: "Enter a length." };
  let s = String(text).trim().toLowerCase().replace(/[″]/g, '"').replace(/[′]/g, "'");
  if (!s) return { ok: false, error: "Enter a length." };
  if (s.length > 40) return { ok: false, error: "That value is too long." };
  let sign = 1;
  if (s[0] === "-" || s[0] === "+") { if (s[0] === "-") sign = -1; s = s.slice(1).trim(); }

  // feet-inches:  8'  |  8' 6"  |  8'6  |  8'-6"  |  7' 4 1/2"
  const fi = /^(\d+(?:\.\d+)?)\s*'\s*-?\s*(.*)$/.exec(s);
  if (fi) {
    const feet = Number(fi[1]);
    let rest = fi[2].trim().replace(/"$/, "").replace(/\s*(in|inch|inches)$/, "").trim();
    let inches = 0;
    if (rest) {
      const v = parseMagnitude(rest);
      if (v === null) return { ok: false, error: `Could not read the inches in "${text}".` };
      inches = v;
    }
    return finish(sign * (feet * MM_PER.ft + inches * MM_PER.in));
  }

  // magnitude followed by an optional unit:  2400  |  2.4 m  |  96in  |  3/4"  |  4 1/2 in
  const um = /^(.*?)\s*(mm|millimet(?:re|er)s?|cm|centimet(?:re|er)s?|m|met(?:re|er)s?|in|inch(?:es)?|"|ft|foot|feet|')$/.exec(s);
  let unit = defaultUnit, mag = s;
  if (um && um[1] !== "") { mag = um[1]; unit = UNIT_ALIASES[um[2]] || UNIT_ALIASES[um[2].replace(/s$/, "")] || um[2]; }
  if (!MM_PER[unit]) return { ok: false, error: `Unknown unit in "${text}".` };
  const v = parseMagnitude(mag);
  if (v === null) return { ok: false, error: `"${text}" is not a valid length.` };
  return finish(sign * v * MM_PER[unit]);
}

function finish(mm) {
  if (!Number.isFinite(mm)) return { ok: false, error: "That value is not a valid number." };
  if (Math.abs(mm) > 1e9) return { ok: false, error: "That value is too large (limit 1,000 km)." };
  return { ok: true, mm };
}

/** Parse an angle in degrees ("45", "45d", "-30", "90°"). Returns { ok, rad }. */
export function parseAngle(text) {
  const simple = parseAngleValue(text);
  if (simple.ok) return simple;
  const r = plain(text, simple);
  return r.ok ? { ok: true, rad: (r.value * Math.PI) / 180, deg: r.value } : r;
}
function parseAngleValue(text) {
  const s = String(text ?? "").trim().toLowerCase().replace(/(°|d|deg|degrees?)$/, "").trim();
  if (!new RegExp(`^${NUM}$`).test(s)) return { ok: false, error: `"${text}" is not a valid angle.` };
  const deg = Number(s);
  if (!Number.isFinite(deg)) return { ok: false, error: "Not a valid angle." };
  return { ok: true, rad: (deg * Math.PI) / 180, deg };
}

/** Parse a plain number (scale factor, count). */
export function parseNumber(text) {
  const s = String(text ?? "").trim();
  if (!new RegExp(`^${NUM}$`).test(s)) return plain(text, { ok: false, error: `"${text}" is not a number.` });
  return { ok: true, value: Number(s) };
}

function gcd(a, b) { while (b) [a, b] = [b, a % b]; return a; }

/** Format millimetres for display in the drawing's unit format. Display only: never used to change geometry. */
export function formatLength(mm, settings = DEFAULT_UNIT_SETTINGS) {
  const st = { ...DEFAULT_UNIT_SETTINGS, ...settings };
  if (!Number.isFinite(mm)) return "—";
  if (st.format === "ftin") {
    const neg = mm < 0;
    const den = [2, 4, 8, 16, 32, 64].includes(st.fraction) ? st.fraction : 16;
    let totalUnits = Math.round((Math.abs(mm) / MM_PER.in) * den); // inches * den
    const feet = Math.floor(totalUnits / (12 * den));
    totalUnits -= feet * 12 * den;
    const whole = Math.floor(totalUnits / den);
    let num = totalUnits - whole * den, d = den;
    if (num) { const g = gcd(num, d); num /= g; d /= g; }
    const inch = num ? (whole ? `${whole} ${num}/${d}` : `${num}/${d}`) : `${whole}`;
    return `${neg ? "-" : ""}${feet}' ${inch}"`;
  }
  const unit = MM_PER[st.format] ? st.format : "mm";
  const v = mm / MM_PER[unit];
  const p = Math.max(0, Math.min(8, st.precision | 0));
  return `${(Object.is(Number(v.toFixed(p)), -0) ? 0 : v).toFixed(p)} ${unit}`;
}

export function formatAngle(rad, settings = DEFAULT_UNIT_SETTINGS) {
  const p = Math.max(0, Math.min(8, (settings.anglePrecision ?? 2) | 0));
  let deg = (rad * 180) / Math.PI;
  deg = ((deg % 360) + 360) % 360;
  if (Number(deg.toFixed(p)) === 360) deg = 0;
  return `${deg.toFixed(p)}°`;
}

/** Areas: mm² -> m² divide by 1e6; volumes mm³ -> m³ divide by 1e9. */
export const mm2ToM2 = (a) => a / 1e6;
export const mm3ToM3 = (v) => v / 1e9;

export function formatArea(mm2, settings = DEFAULT_UNIT_SETTINGS) {
  const st = { ...DEFAULT_UNIT_SETTINGS, ...settings };
  if (st.format === "ft" || st.format === "ftin") return `${(mm2 / (MM_PER.ft * MM_PER.ft)).toFixed(st.precision)} sq ft`;
  if (st.format === "in") return `${(mm2 / (MM_PER.in * MM_PER.in)).toFixed(st.precision)} sq in`;
  return `${mm2ToM2(mm2).toFixed(Math.max(2, st.precision))} m²`;
}

/** A volume (mm³) in the drawing's units: m³ for metric drawings, cu ft / cu in for imperial. */
export function formatVolume(mm3, settings = DEFAULT_UNIT_SETTINGS) {
  const st = { ...DEFAULT_UNIT_SETTINGS, ...settings };
  if (st.format === "ft" || st.format === "ftin") return `${(mm3 / MM_PER.ft ** 3).toFixed(st.precision)} cu ft`;
  if (st.format === "in") return `${(mm3 / MM_PER.in ** 3).toFixed(st.precision)} cu in`;
  return `${(mm3 / 1e9).toFixed(Math.max(3, st.precision))} m³`;
}

/** Paper length of a model length printed at 1:denominator (e.g. 5000 mm at 1:50 = 100 mm). */
export function paperLength(modelMm, denominator) {
  if (!(denominator > 0)) throw new Error("The drawing scale must be greater than zero.");
  return modelMm / denominator;
}
