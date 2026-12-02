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
