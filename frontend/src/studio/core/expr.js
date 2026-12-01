// Mood Design Studio — safe engineering calculator (no eval: a small recursive-descent parser over a fixed grammar).
//
//   2400 - 2 * 18            → 2364        (plain numbers: the drawing's input unit when a length is asked for)
//   (1800 - 3 * 18) / 2      → 873
//   sqrt(3000² + 4000²)      → 5000
//   8 ft + 6 in              → 2590.8 mm
//   2 * pi * 500             → 3141.592654
//   2.4m * 3m                → 7.2 m² (an area: refused where a length is asked for)
//
// Every value carries its length dimension d (0 = plain number, 1 = length in mm, 2 = area in mm², 3 = volume).
// Adding a length to a plain number is refused ("8 ft + 6": which unit is 6?). Trigonometry works in degrees.
// Limits: 200 characters, nesting depth 40. Only the functions and constants listed below exist.

const UNITS = {
  mm: 1, millimetre: 1, millimetres: 1, millimeter: 1, millimeters: 1,
  cm: 10, centimetre: 10, centimetres: 10, centimeter: 10, centimeters: 10,
  m: 1000, metre: 1000, metres: 1000, meter: 1000, meters: 1000,
  in: 25.4, inch: 25.4, inches: 25.4, '"': 25.4,
  ft: 304.8, foot: 304.8, feet: 304.8, "'": 304.8,
};
const CONST = { pi: Math.PI, e: Math.E };
const D2R = Math.PI / 180;
const MAX_LEN = 200, MAX_DEPTH = 40;

class ExprError extends Error {}
const fail = (m) => { throw new ExprError(m); };
const num = (v, d = 0) => ({ v, d });

const scalarFn = (name, f) => (args) => {
  if (args.length !== 1) fail(`${name}() takes one value.`);
  if (args[0].d !== 0) fail(`${name}() needs a plain number (angles are in degrees), not a length.`);
  return num(f(args[0].v));
};
const sameDim = (name, args, min = 1) => {
  if (args.length < min) fail(`${name}() needs at least ${min} value${min > 1 ? "s" : ""}.`);
  if (args.some((a) => a.d !== args[0].d)) fail(`${name}() values must all be lengths or all plain numbers.`);
  return args[0].d;
};
const FUNCS = {
  sin: scalarFn("sin", (x) => Math.sin(x * D2R)),
  cos: scalarFn("cos", (x) => Math.cos(x * D2R)),
  tan: scalarFn("tan", (x) => {
    if (Math.abs(Math.cos(x * D2R)) < 1e-15) fail("tan() of 90° (or 270°) is infinite.");
    return Math.tan(x * D2R);
  }),
  asin: scalarFn("asin", (x) => { if (x < -1 || x > 1) fail("asin() needs a value from -1 to 1."); return Math.asin(x) / D2R; }),
  acos: scalarFn("acos", (x) => { if (x < -1 || x > 1) fail("acos() needs a value from -1 to 1."); return Math.acos(x) / D2R; }),
  atan: scalarFn("atan", (x) => Math.atan(x) / D2R),
  ln: scalarFn("ln", (x) => { if (x <= 0) fail("ln() needs a value above 0."); return Math.log(x); }),
  log: scalarFn("log", (x) => { if (x <= 0) fail("log() needs a value above 0."); return Math.log10(x); }),
  exp: scalarFn("exp", Math.exp),
  d2r: scalarFn("d2r", (x) => x * D2R),
  r2d: scalarFn("r2d", (x) => x / D2R),
  sqrt: (a) => {
    if (a.length !== 1) fail("sqrt() takes one value.");
    const { v, d } = a[0];
    if (v < 0) fail("sqrt() of a negative value.");
    if (d % 2) fail("sqrt() of a length has no unit (it would be √mm).");
    return num(Math.sqrt(v), d / 2);
  },
  abs: (a) => { if (a.length !== 1) fail("abs() takes one value."); return num(Math.abs(a[0].v), a[0].d); },
  round: (a) => { if (a.length !== 1) fail("round() takes one value."); return num(Math.round(a[0].v), a[0].d); },
  floor: (a) => { if (a.length !== 1) fail("floor() takes one value."); return num(Math.floor(a[0].v), a[0].d); },
  ceil: (a) => { if (a.length !== 1) fail("ceil() takes one value."); return num(Math.ceil(a[0].v), a[0].d); },
  min: (a) => num(Math.min(...a.map((x) => x.v)), sameDim("min", a)),
  max: (a) => num(Math.max(...a.map((x) => x.v)), sameDim("max", a)),
  hypot: (a) => num(Math.hypot(...a.map((x) => x.v)), sameDim("hypot", a)),
  atan2: (a) => {
    if (a.length !== 2) fail("atan2(y, x) takes two values.");
    sameDim("atan2", a, 2);
    if (a[0].v === 0 && a[1].v === 0) fail("atan2(0, 0) has no angle.");
    return num(Math.atan2(a[0].v, a[1].v) / D2R);
  },
};

const KNOWN = (n) => [FUNCS, CONST, UNITS].some((o) => Object.prototype.hasOwnProperty.call(o, n));
function tokenize(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const m = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(s.slice(i));
    if (m) { out.push({ t: "num", v: Number(m[0]), at: i }); i += m[0].length; continue; }
    let w = /^[a-z_][a-z0-9_]*/i.exec(s.slice(i));
    // names with digits (atan2, d2r) only when known: "8ft6in" is 8 ft 6 in
    if (w && /\d/.test(w[0]) && !KNOWN(w[0].toLowerCase())) w = /^[a-z_]+/i.exec(s.slice(i));
    if (w) { out.push({ t: "id", v: w[0].toLowerCase(), at: i }); i += w[0].length; continue; }
    if (c === "'" || c === '"' || c === "′" || c === "″") { out.push({ t: "id", v: c === "′" ? "'" : c === "″" ? '"' : c, at: i }); i++; continue; }
    const op = { "×": "*", "÷": "/", "−": "-" }[c] || c;
    if ("+-*/^(),²³".includes(op)) { out.push({ t: op, at: i }); i++; continue; }
    fail(`"${c}" is not allowed in a calculation.`);
  }
  return out;
}

function parse(tokens) {
  let k = 0, depth = 0;
  const peek = () => tokens[k];
  const take = (t) => (tokens[k]?.t === t ? tokens[k++] : null);
  const enter = () => { if (++depth > MAX_DEPTH) fail("The calculation is nested too deeply."); };

  function expr() {
    enter();
    let a = term();
    for (;;) {
      if (take("+")) a = add(a, term(), 1);
      else if (take("-")) a = add(a, term(), -1);
      else break;
    }
    depth--;
    return a;
  }
  function add(a, b, sign) {
    if (a.d !== b.d) {
      if (a.d === 0 || b.d === 0) fail("A length with a unit and a plain number cannot be added: write the unit on both (for example 8 ft + 6 in).");
      fail("A length and an area cannot be added.");
    }
    return num(a.v + sign * b.v, a.d);
  }
  function term() {
    let a = unary();
    for (;;) {
      if (take("*")) { const b = unary(); a = num(a.v * b.v, a.d + b.d); }
      else if (take("/")) {
        const b = unary();
        if (b.v === 0) fail("Division by zero.");
        a = num(a.v / b.v, a.d - b.d);
      } else break;
    }
    return a;
  }
  function unary() {
    if (take("-")) { enter(); const a = unary(); depth--; return num(-a.v, a.d); }
    if (take("+")) { enter(); const a = unary(); depth--; return a; }
    return power();
  }
  function power() {
    const base = postfix();
    if (!take("^")) return base;
    enter();
    const ex = unary();                                    // right-associative: 2^3^2 = 2^9
    depth--;
    return pow(base, ex);
  }
  function pow(base, ex) {
    if (ex.d !== 0) fail("A power must be a plain number.");
    if (base.d !== 0 && !Number.isInteger(ex.v)) fail("A length can only be raised to a whole power.");
    if (base.v < 0 && !Number.isInteger(ex.v)) fail("A negative value cannot be raised to a fractional power.");
    return num(Math.pow(base.v, ex.v), base.d * ex.v);
  }
  function postfix() {
    let a = primary();
    for (;;) {
      if (take("²")) a = pow(a, num(2));
      else if (take("³")) a = pow(a, num(3));
      else break;
    }
    return a;
  }
  function unitAfter() {
    const t = peek();
    if (t?.t === "id" && Object.prototype.hasOwnProperty.call(UNITS, t.v)) { k++; return UNITS[t.v]; }
    return null;
  }
  function primary() {
    const t = peek();
    if (!t) fail("The calculation ends too early.");
    if (t.t === "num") {
      k++;
      let mag = t.v;
      // a mixed fraction before a unit: 4 1/2 in
      if (peek()?.t === "num" && tokens[k + 1]?.t === "/" && tokens[k + 2]?.t === "num" && tokens[k + 3]?.t === "id" && UNITS[tokens[k + 3].v]) {
        const n = tokens[k].v, dd = tokens[k + 2].v;
        if (!dd) fail("Division by zero.");
        mag += n / dd; k += 3;
      }
      const u = unitAfter();
      if (u === null) return num(mag);
      let v = num(mag * u, 1);
      // lengths written one after another add up: 8' 6"  ·  2 ft 3 in  ·  7' 4 1/2"
      while (peek()?.t === "num") {
        const save = k;
        const next = primary();
        if (next.d !== 1) { k = save; break; }
        v = num(v.v + next.v, 1);
      }
      return v;
    }
    if (t.t === "(") { k++; const a = expr(); if (!take(")")) fail("A closing bracket is missing."); return a; }
    if (t.t === "id") {
      k++;
      if (Object.prototype.hasOwnProperty.call(CONST, t.v)) return num(CONST[t.v]);
      if (Object.prototype.hasOwnProperty.call(FUNCS, t.v)) {
        if (!take("(")) fail(`${t.v} needs brackets: ${t.v}(…).`);
        const args = [];
        if (!take(")")) {
          do args.push(expr()); while (take(","));
          if (!take(")")) fail("A closing bracket is missing.");
        }
        return FUNCS[t.v](args);
      }
      if (Object.prototype.hasOwnProperty.call(UNITS, t.v)) fail(`A unit (${t.v}) needs a number before it.`);
      fail(`"${t.v}" is not a known function or constant.`);
    }
    fail(`Unexpected "${t.t}".`);
  }

  const v = expr();
  if (k < tokens.length) fail(`Unexpected "${tokens[k].t === "num" || tokens[k].t === "id" ? tokens[k].v : tokens[k].t}" — an operator (+ - * / ^) is missing?`);
  return v;
}

/** Evaluate a calculation. Returns { ok, value, dim } (value in mm^dim) or { ok:false, error }. */
export function evaluate(text) {
  const s = String(text ?? "").trim();
  if (!s) return { ok: false, error: "Enter a calculation." };
  if (s.length > MAX_LEN) return { ok: false, error: "That calculation is too long." };
  try {
    const r = parse(tokenize(s));
    if (!Number.isFinite(r.v)) return { ok: false, error: "The result is not a finite number." };
    return { ok: true, value: r.v, dim: r.d };
  } catch (err) {
    if (err instanceof ExprError) return { ok: false, error: err.message };
    throw err;
  }
}

/** Does the text look like a calculation (an operator, bracket or function), not just a single value? */
export const looksLikeExpression = (text) => /[*/^()²³×÷]|[0-9.a-z'"\s)]\s*[+\-−]\s*[0-9.(a-z]|^[a-z]+\s*\(|[a-z'"]\s*[\d.]/i.test(String(text ?? "").trim());
