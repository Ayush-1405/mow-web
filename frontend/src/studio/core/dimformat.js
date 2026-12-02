// Mood Design Studio — how a dimension writes its value (AutoCAD's DIMLUNIT / DIMDEC / DIMRND / DIMZIN in one object).
//
// fmt = { kind: "dec" | "frac" | "arch",
//         unit: "mm" | "cm" | "m" | "in" | "ft"   (dec only; frac and arch are inches),
//         prec: decimals (dec), trim: drop trailing zeros (dec),
//         den: fraction denominator 1 | 2 | 4 | 8 | 16 | 32 | 64 (frac, arch),
//         rnd: round to this step first, in the unit (0 = no extra rounding),
//         mark: text after the number (dec: e.g. "" or "\""),
//         sep: between feet and inches (arch, usually "-"), zeroFt: write 0' when under a foot (arch),
//         stack: draw the fractions stacked, ½ as a small 1 over 2 (frac, arch; the text value stays "81 1/2\""),
//         lfac: measurement scale factor (AutoCAD's DIMLFAC; the length is multiplied by it before it is written),
//         — added with the Dimension Style Manager (all optional) —
//         kind "eng": feet and decimal inches (6'-9.50", prec = decimals of the inches); kind "sci": scientific (2.07E+03),
//         dsep: decimal separator "." (default) | "," | " " (DIMDSEP), zLead: drop the leading zero (.50, DIMZIN 4),
//         z0in: drop zero inches (6'-0" -> 6', DIMZIN 2 / 3), diag: fractions drawn diagonally (DIMFRAC 1; stack = 0, neither
//         = not stacked, DIMFRAC 2), prefix / suffix: text before / after the value (DIMPOST "prefix<>suffix"; a prefix
//         replaces the R / Ø of radius and diameter dimensions, as AutoCAD) }
// Examples: 2020.02 mm → "2020" (dec mm, prec 0); 81.5" → "81 1/2\"" (frac, den 2); 102" → "8'-6\"" (arch, den 2).
// On import the format is worked out from what AutoCAD printed on the dimensions (inferDimFormat).

export const MM_PER_UNIT = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };
export const DIM_FORMAT_KINDS = ["dec", "eng", "arch", "frac", "sci"];
export const DSEPS = [".", ",", " "];
const DENS = [1, 2, 4, 8, 16, 32, 64];
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
// Half-up rounding with a tolerance of 1e-8 of the last digit, as AutoCAD: a stored 0.11499999999978 (0.115 after
// floating-point arithmetic) prints 0.12, not 0.11.
const EPS = 1e-8;
const roundTo = (v, step) => (step > 0 ? Math.round(v / step + EPS) * step : v);

/** Whole inches and a reduced fraction: 81.5 / den 2 → "81 1/2". */
function inchFrac(inches, den, keepWhole = false) {
  const total = Math.round(inches * den + EPS);
  const whole = Math.floor(total / den);
  let num = total - whole * den, d = den;
  if (num) { const g = gcd(num, d); num /= g; d /= g; }
  return num ? (whole || keepWhole ? `${whole} ${num}/${d}` : `${num}/${d}`) : `${whole}`;
}

export function validDimFormat(f) {
  if (!f || typeof f !== "object") return false;
  if (!DIM_FORMAT_KINDS.includes(f.kind)) return false;
  if ((f.kind === "dec" || f.kind === "sci") && (!MM_PER_UNIT[f.unit] || !(f.prec >= 0 && f.prec <= 8))) return false;
  if (f.kind === "eng" && !(f.prec >= 0 && f.prec <= 8)) return false;
  if ((f.kind === "frac" || f.kind === "arch") && !DENS.includes(f.den)) return false;
  if (f.dsep !== undefined && !DSEPS.includes(f.dsep)) return false;
  for (const k of ["prefix", "suffix"]) if (f[k] !== undefined && !(typeof f[k] === "string" && f[k].length <= 40)) return false;
  for (const k of ["zLead", "z0in", "diag", "trim", "zeroFt"]) if (f[k] !== undefined && typeof f[k] !== "boolean") return false;
  if (f.rnd !== undefined && !(Number.isFinite(f.rnd) && f.rnd >= 0)) return false;
  if (f.stack !== undefined && typeof f.stack !== "boolean") return false;
  if (f.lfac !== undefined && !(Number.isFinite(f.lfac) && f.lfac > 0)) return false;
  return true;
}

/** Decimal digits of v with prec places: rounding, trailing zeros (trim), leading zero (zLead), separator (dsep). */
function decDigits(v, prec, f) {
  const q = 10 ** prec;
  let s = (Math.round(v * q + EPS) / q).toFixed(prec);
  if (f.trim && s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  if (f.zLead && /^0\./.test(s)) s = s.slice(1);
  if (f.dsep && f.dsep !== ".") s = s.replace(".", f.dsep);
  return s;
}

/** The value of a length (mm) as the dimension writes it (without the prefix / suffix: see dimNumber). */
export function formatDimValue(mm, f) {
  const a = Math.abs(mm) * (f.lfac > 0 ? f.lfac : 1);   // DIMLFAC: a detail drawn at another scale shows its real size
  if (f.kind === "dec") return decDigits(roundTo(a / MM_PER_UNIT[f.unit], f.rnd || 0), f.prec, f) + (f.mark ?? "");
  if (f.kind === "sci") {
    const v = roundTo(a / MM_PER_UNIT[f.unit], f.rnd || 0);
    let [m, x] = v.toExponential(f.prec).split("e");
    if (f.trim && m.includes(".")) m = m.replace(/0+$/, "").replace(/\.$/, "");
    if (f.dsep && f.dsep !== ".") m = m.replace(".", f.dsep);
    const n = Number(x);
    return `${m}E${n < 0 ? "-" : "+"}${String(Math.abs(n)).padStart(2, "0")}`;
  }
  if (f.kind === "eng") {
    // feet and decimal inches: rounded as a whole first, so 11.999" does not print 0'-12.00"
    const q = 10 ** f.prec;
    const total = Math.round(roundTo(a / 25.4, f.rnd || 0) * q + EPS) / q;
    const ft = Math.floor((total + EPS) / 12);
    const inch = Math.max(0, total - ft * 12);
    if (ft && f.z0in && inch < 0.5 / q) return `${ft}'`;
    const inchText = decDigits(inch, f.prec, f);
    if (!ft && !f.zeroFt) return `${inchText}"`;
    return `${ft}'${f.sep ?? "-"}${inchText}"`;
  }
  const inches = roundTo(a / 25.4, f.rnd || 0);
  if (f.kind === "frac") return `${inchFrac(inches, f.den)}"`;
  // feet and inches: round the whole length to the fraction first so 11 31/32" does not become 0'-12"
  const totalDen = Math.round(inches * f.den + EPS);
  const ft = Math.floor(totalDen / (12 * f.den));
  if (ft && f.z0in && totalDen === ft * 12 * f.den) return `${ft}'`;                       // 6' (zero inches dropped)
  const inchPart = inchFrac((totalDen - ft * 12 * f.den) / f.den, f.den, ft > 0 || f.zeroFt);   // 2'-0 1/2", as AutoCAD
  if (!ft && !f.zeroFt) return `${inchPart}"`;
  return `${ft}'${f.sep ?? "-"}${inchPart}"`;
}

/** A dimension's number with the style's prefix and suffix. symbol = "R" / "Ø" for radius / diameter (a prefix replaces it). */
export function dimNumber(mm, f, symbol = "") {
  return `${f.prefix ? f.prefix : symbol}${formatDimValue(mm, f)}${f.suffix || ""}`;
}

// ---- angles (AutoCAD's DIMAUNIT / DIMADEC / DIMAZIN)
// afmt = { kind: "deg" (decimal degrees) | "dms" (degrees minutes seconds) | "grad" | "rad", prec, zLead?, zTrail? }
export const ANGLE_FORMAT_KINDS = ["deg", "dms", "grad", "rad"];
export function validAngleFormat(a) {
  return !!a && typeof a === "object" && ANGLE_FORMAT_KINDS.includes(a.kind) && Number.isInteger(a.prec) && a.prec >= 0 && a.prec <= 8
    && (a.zLead === undefined || typeof a.zLead === "boolean") && (a.zTrail === undefined || typeof a.zTrail === "boolean");
}
/** An angle (radians, ≥ 0) as an angular dimension writes it with afmt. dms precision: 0 = 45°, 1 = 45°30', 2 = 45°30'15", 3+ = decimals of the seconds. */
export function formatDimAngle(rad, a) {
  const deg = (Math.abs(rad) * 180) / Math.PI;
  const dec = (v, prec) => {
    let s = (Math.round(v * 10 ** prec + EPS) / 10 ** prec).toFixed(prec);
    if (a.zTrail && s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
    if (a.zLead && /^0\./.test(s)) s = s.slice(1);
    return s;
  };
  if (a.kind === "grad") return `${dec(deg / 0.9, a.prec)}g`;
  if (a.kind === "rad") return `${dec((deg * Math.PI) / 180, a.prec)}r`;
  if (a.kind === "deg") return `${dec(deg, a.prec)}\u00b0`;
  // degrees, minutes, seconds: rounded as a whole to the last unit shown
  const p = a.prec;
  const unit = p === 0 ? 1 : p === 1 ? 1 / 60 : 1 / 3600 / 10 ** Math.max(0, p - 2);
  const total = Math.round(deg / unit + EPS) * unit;
  const d = Math.floor(total + 1e-9);
  if (p === 0) return `${d}\u00b0`;
  const minutes = (total - d) * 60, m = Math.floor(minutes + 1e-9);
  if (p === 1) return `${d}\u00b0${String(m).padStart(2, "0")}'`;
  const sec = Math.max(0, (minutes - m) * 60).toFixed(Math.max(0, p - 2));
  return `${d}\u00b0${String(m).padStart(2, "0")}'${sec.padStart(p > 2 ? p + 1 : 2, "0")}"`;
}

/** Every format worth trying for a drawing in the given unit (mm per drawing unit). */
export function candidateFormats(unitMm) {
  const out = [];
  const unit = Object.keys(MM_PER_UNIT).find((k) => Math.abs(MM_PER_UNIT[k] - unitMm) < 1e-9) || "mm";
  // decimals in the file's own unit first, then in the others (a millimetre drawing may be saved in inches)
  for (const u of [unit, ...Object.keys(MM_PER_UNIT).filter((x) => x !== unit)]) {
    const marks = u === "in" ? ["\"", ""] : u === "ft" ? ["'", ""] : [""];
    for (const prec of [0, 1, 2, 3, 4]) for (const trim of [true, false]) for (const rnd of u === unit ? [0, 0.5, 1, 5, 10, 0.25] : [0]) for (const mark of marks) {
      if (!trim && prec === 0) continue;
      out.push({ kind: "dec", unit: u, prec, trim, rnd, mark });
    }
  }
  // inch fractions and feet-inches are tried whatever unit the file stores (a drawing in inches may be saved in mm)
  {
    for (const den of DENS) for (const rnd of [0, 0.5, 0.25, 1]) {
      out.push({ kind: "frac", den, rnd });
      for (const sep of ["-", " "]) for (const zeroFt of [true, false]) out.push({ kind: "arch", den, rnd, sep, zeroFt });
    }
  }
  return out;
}
const norm = (s) => String(s).replace(/\s+/g, " ").trim();

/**
 * Several formats for one set of samples: the best one, then the best for what it did not reproduce, and so on (AutoCAD
 * dimensions can override their style one by one). Returns [{ fmt, matched }] (at most `max`), total = samples.length.
 */
export function inferDimFormats(samples, unitMm, max = 3) {
  const out = [];
  let rest = samples;
  while (rest.length && out.length < max) {
    const r = inferDimFormat(rest, unitMm);
    if (!r) break;
    out.push({ fmt: r.fmt, matched: r.matched });
    rest = rest.filter((s) => norm(formatDimValue(s.mm, r.fmt)) !== norm(s.text));
  }
  return out;
}

/**
 * samples: [{ mm, text }] (the measured length and the text AutoCAD printed, without R / Ø prefixes).
 * Returns { fmt, matched, total } for the format that reproduces the most texts (the simplest one on a tie), or null.
 */
export function inferDimFormat(samples, unitMm) {
  if (!samples.length) return null;
  let best = null;
  for (const f of candidateFormats(unitMm)) {
    let n = 0;
    for (const s of samples) if (norm(formatDimValue(s.mm, f)) === norm(s.text)) n++;
    if (!best || n > best.matched) best = { fmt: f, matched: n, total: samples.length };
  }
  return best && best.matched > 0 ? best : null;
}

// ---------------------------------------------------------------- tolerances and alternate units
// (AutoCAD's Tolerances and Alternate Units tabs; kept in a dimension's dv and in a style)
// tol = { m: "sym" (±, DIMTOL with DIMTP = DIMTM) | "dev" (deviation, DIMTOL) | "lim" (limits, DIMLIM),
//         up: upper value (DIMTP), lo: lower value (DIMTM, written with a minus), in the unit the value is written in,
//         prec: decimal places (DIMTDEC; fractions: 2^prec), j: 0 bottom | 1 middle | 2 top (DIMTOLJ, the tolerance against
//         the value), aln: 0 decimal separators | 1 operational symbols (DIMTALN, how the two lines line up),
//         zLead, trim, zeroFt, z0in: zeros as in a number format (DIMTZIN),
//         altPrec, altZLead, altTrim: the same for the alternate value's tolerance (DIMALTTD, DIMALTTZ),
//         off: kept but not written (DIMTOL 0 and DIMLIM 0 with DIMTP / DIMTM set, as AutoCAD keeps them) }
// "Basic" (AutoCAD's fifth method) is the frame around the text (DIMGAP < 0): the style's frame.
// alt = { f: multiplier from the primary value to the alternate one (DIMALTF),
//         fmt: its number format (dimformat: kind, prec, den, rnd, prefix, suffix, zLead, trim, zeroFt, z0in;
//              DIMALTU DIMALTD DIMALTRND DIMAPOST DIMALTZ; the number is the alternate value itself, inches for
//              feet-inches, engineering and fractions), below: written under the primary value instead of after it,
//         off: kept but not written (DIMALT 0) }
export const TOL_METHODS = ["sym", "dev", "lim"];
/**
 * A tolerance inside a dimension's text is kept between private characters: stacked (upper over lower) or one line at the
 * tolerance height. The renderers draw them (render/textline.js); DXF export writes AutoCAD's \S upper^lower; for them.
 */
export const STK_A = "", STK_B = "", STK_Z = "";
export const stacked = (up, dn) => `${STK_A}${up}${STK_B}${dn}${STK_Z}`;
export const sized = (s) => `${STK_A}${s}${STK_Z}`;
export const STK_RE = /([^]*)(?:([^]*))?/g;
export const hasStack = (s) => //.test(String(s ?? ""));
/** A dimension text as plain characters (a stacked tolerance as upper/lower). */
export const plainDimText = (s) => String(s ?? "").replace(STK_RE, (m, a, b) => (b === undefined ? a : `${a}/${b}`));
/** Length of a line of dimension text in characters, a tolerance at its height f (for the text's width). */
export function dimTextLength(line, f = 1) {
  let n = 0;
  const rest = String(line).replace(STK_RE, (m, a, b) => { n += (b === undefined ? a.length + 0.2 : Math.max(a.length, b.length) + 0.3) * f; return ""; });
  return rest.length + n;
}
/** Gap between the two lines of a stacked tolerance (× their height). */
export const TOL_GAP = 0.35;
/**
 * Baselines of a tolerance's lines, down from the value's baseline, for text size 1 and cap height `cap`: the upper and
 * lower lines of a stack, or a single line (one). f = their height (DIMTFAC), j = DIMTOLJ.
 */
export function tolBaselines(f = 1, j = 1, cap = 0.718) {
  const g = f * TOL_GAP;
  if (j === 0) return { up: -cap * f - g, dn: 0, one: 0 };
  if (j === 2) { const up = -cap + cap * f; return { up, dn: up + g + cap * f, one: up }; }
  return { up: -cap / 2 - g / 2, dn: -cap / 2 + g / 2 + cap * f, one: -cap / 2 + (cap * f) / 2 };
}
/** How far a text's tolerances reach beyond the value (× text height): below its baseline and above its cap height. */
export function tolReach(value, f = 1, j = 1, cap = 0.718) {
  let below = 0, above = 0;
  for (const m of String(value ?? "").matchAll(STK_RE)) {
    const b = tolBaselines(f, j, cap);
    const top = m[2] === undefined ? b.one - cap * f : b.up - cap * f, bottom = m[2] === undefined ? b.one : b.dn;
    below = Math.max(below, bottom); above = Math.max(above, -top - cap);
  }
  return { below, above };
}

const NUMOK = (v) => Number.isFinite(v) && Math.abs(v) < 1e9;
const BOOLOK = (v) => v === undefined || typeof v === "boolean";
const PREC = (v) => Number.isInteger(v) && v >= 0 && v <= 8;
export function validTolerance(t) {
  return !!t && typeof t === "object" && !Array.isArray(t) && TOL_METHODS.includes(t.m) && NUMOK(t.up) && NUMOK(t.lo) && PREC(t.prec)
    && (t.j === undefined || t.j === 0 || t.j === 1 || t.j === 2) && (t.aln === undefined || t.aln === 0 || t.aln === 1)
    && ["zLead", "trim", "zeroFt", "z0in", "altZLead", "altTrim", "off"].every((k) => BOOLOK(t[k])) && (t.altPrec === undefined || PREC(t.altPrec));
}
export function validAltUnits(a) {
  return !!a && typeof a === "object" && !Array.isArray(a) && Number.isFinite(a.f) && a.f > 0 && a.f < 1e9
    && !!a.fmt && validDimFormat({ unit: "mm", ...a.fmt }) && BOOLOK(a.below) && BOOLOK(a.off);
}

/**
 * The number format a dimension without its own format writes in (the drawing's units: units.format, precision,
 * fraction), for its tolerances and alternate value.
 */
export function unitsFormat(units) {
  if (units?.format === "ftin") return { kind: "arch", den: DENS.includes(units.fraction) ? units.fraction : 16, sep: " " };
  const unit = MM_PER_UNIT[units?.format] ? units.format : "mm";
  return { kind: "dec", unit, prec: Math.max(0, Math.min(8, (units?.precision ?? 2) | 0)), trim: true };
}
/** The number a length is written as with format f: in its unit (decimal, scientific) or in inches (the others). */
export function shownNumber(mm, f) {
  const a = Math.abs(mm) * (f.lfac > 0 ? f.lfac : 1);
  return f.kind === "dec" || f.kind === "sci" ? a / MM_PER_UNIT[f.unit || "mm"] : a / 25.4;
}
/** A number (in the unit of f, as shownNumber gives it) written with format f, without prefix and suffix. */
export function writeNumber(n, f) {
  const mm = f.kind === "dec" || f.kind === "sci" ? n * MM_PER_UNIT[f.unit || "mm"] : n * 25.4;
  const s = formatDimValue(mm, { ...f, lfac: 1 });
  return n < 0 && !/^0*[.,]?0*$/.test(s.replace(/[^\d.,]/g, "")) ? `-${s}` : s;
}
/** The format a tolerance is written in: the value's format with the tolerance's precision and zeros. */
function tolFormat(base, t, alt) {
  const prec = alt ? (t.altPrec ?? 2) : t.prec;                     // DIMALTTD: AutoCAD starts at 2
  const f = { ...base, prec, rnd: 0, lfac: 1, zLead: !!(alt ? t.altZLead : t.zLead), trim: !!(alt ? t.altTrim : t.trim) };
  delete f.prefix; delete f.suffix;
  if (f.kind === "frac" || f.kind === "arch") f.den = 2 ** Math.min(6, prec);
  if (!alt && (f.kind === "arch" || f.kind === "eng")) { f.zeroFt = !!t.zeroFt; f.z0in = !!t.z0in; }
  return f;
}
/** A deviation as written: +0.10, -0.05, and an exact zero as 0 (no sign). */
function signed(v, f) {
  if (Math.abs(v) < 1e-12) return "0";
  return (v > 0 ? "+" : "-") + writeNumber(Math.abs(v), f);
}
/** The alternate number format: the number itself (no unit conversion) for decimals, inches for the others. */
const altFormat = (alt) => ({ unit: "mm", ...alt.fmt, lfac: 1 });

/**
 * A measured value with its tolerance and alternate value, as AutoCAD writes it:
 *   n       the measured number in the unit of `base` (shownNumber; degrees for angles)
 *   base    the value's number format; core: the value as already written (core of the primary text)
 *   pre/suf the text before / after the value (prefix or R / Ø, suffix)
 *   tol, alt  as above (null = none); alt is not used for angles (AutoCAD writes none)
 *   override  the dimension's own text: <> stands for the measured value (with its tolerance), [] for the alternate value;
 *             without <> the text is written as it is (no tolerance, no alternate value added)
 * Returns the text drawn (tolerances between the private stack characters; the alternate value below = a second line).
 */
export function composeDimText({ n, base, core, pre = "", suf = "", tol = null, alt = null, override = null }) {
  const t = tol && !tol.off && validTolerance(tol) ? tol : null;
  const a = alt && !alt.off && validAltUnits(alt) ? alt : null;
  const tolAfter = (num, f, isAlt, k) => {
    if (!t || t.m === "lim") return "";
    const tf = tolFormat(f, t, isAlt);
    if (t.m === "sym") return sized(`±${writeNumber(Math.abs(t.up) * k, tf)}`);
    return stacked(signed(t.up * k, tf), signed(-t.lo * k, tf));
  };
  const limits = (num, f, isAlt, k) => { const tf = tolFormat(f, t, isAlt); return stacked(writeNumber(num + t.up * k, tf), writeNumber(num - t.lo * k, tf)); };
  const primary = `${pre}${t?.m === "lim" ? limits(n, base, false, 1) : core}${suf}${tolAfter(n, base, false, 1)}`;
  let altText = "";
  if (a) {
    const af = altFormat(a), an = n * a.f;
    altText = `${a.fmt.prefix || ""}${t?.m === "lim" ? limits(an, af, true, a.f) : writeNumber(an, af)}${a.fmt.suffix || ""}${tolAfter(an, af, true, a.f)}`;
  }
  const join = (s) => (a ? `${s}${a.below ? "\n" : " "}[${altText}]` : s);
  if (override === null || override === undefined || override === "") return join(primary);
  let s = String(override);
  const hasMeasure = s.includes("<>"), hasAlt = s.includes("[]");
  if (hasAlt) s = s.replace(/\[\]/g, a ? altText : "");
  if (!hasMeasure) return s;
  s = s.replace(/<>/g, primary);
  return hasAlt ? s : join(s);
}
