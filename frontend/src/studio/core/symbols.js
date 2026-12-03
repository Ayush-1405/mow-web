// Mood Design Studio — the symbol library (Phase 7d): furniture, lighting fixtures and electrical points, placed as blocks.
//
// Each symbol is drawn here, in lines, arcs, circles, ellipses and solid fills (original drawings, no fonts), at the size
// asked for: a Queen bed 1500 × 1950 and a Queen bed 1600 × 2000 are two block definitions, each drawn at its real size, so
// nothing is stretched. The block definition carries `sym: { id, w, d, sz }` (what it is and its size) and is named after it
// ("Queen bed 1500x1950", "Downlight 300"): a DXF opens in AutoCAD with ordinary named blocks. Its parts are on layer 0, so
// they are drawn on the placed copy's layer (FURNITURE, LIGHTING / ELECTRICAL), as AutoCAD does with layer 0 in a block.
//
// Base points: furniture that stands against a wall (beds, wardrobes, sofas, kitchen and bath fittings) at the middle of its
// back edge, the rest of it in front (+y); free-standing furniture (dining and coffee tables) and every light and electrical
// point at its centre; a wall light at the wall.
// Plans: furniture is shown in the floor plan, lighting in the ceiling plan, electrical points in both (insert.plan).
import * as G from "./geom.js";

export const CATEGORIES = [
  { id: "furniture", label: "Furniture", layers: ["FURNITURE", "Furniture"], plan: "floor" },
  { id: "lighting", label: "Lighting", layers: ["LIGHTING", "ELECTRICAL"], plan: "ceiling" },
  { id: "electrical", label: "Electrical", layers: ["ELECTRICAL"], plan: null },
];
export const MAX_SIZE = 20000;

// ------------------------------------------------------------------ drawing helpers (local coordinates, mm)
const L = (x1, y1, x2, y2, extra = {}) => ({ type: "line", a: { x: x1, y: y1 }, b: { x: x2, y: y2 }, ...extra });
const R = (x0, y0, x1, y1) => ({ type: "polyline", pts: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], closed: true });
const K = Math.tan(Math.PI / 8);                                    // the bulge of a quarter circle
/** A rectangle with rounded corners (radius r, as far as it fits). */
function RR(x0, y0, x1, y1, r) {
  r = Math.max(0, Math.min(r, Math.abs(x1 - x0) / 2 - 1e-6, Math.abs(y1 - y0) / 2 - 1e-6));
  if (!(r > 0)) return R(x0, y0, x1, y1);
  const pts = [{ x: x0 + r, y: y0 }, { x: x1 - r, y: y0 }, { x: x1, y: y0 + r }, { x: x1, y: y1 - r }, { x: x1 - r, y: y1 }, { x: x0 + r, y: y1 }, { x: x0, y: y1 - r }, { x: x0, y: y0 + r }];
  return { type: "polyline", pts, closed: true, b: [0, K, 0, K, 0, K, 0, K] };
}
const C = (x, y, r) => ({ type: "circle", c: { x, y }, r });
const A = (x, y, r, d0, d1) => ({ type: "arc", c: { x, y }, r, a0: G.normAngle((d0 * Math.PI) / 180), a1: G.normAngle((d1 * Math.PI) / 180) });
/** An ellipse: centre, half width rx, half height ry. */
function EL(x, y, rx, ry) {
  const major = Math.max(rx, ry), minor = Math.min(rx, ry);
  return { type: "ellipse", c: { x, y }, ax: rx >= ry ? { x: major, y: 0 } : { x: 0, y: major }, ratio: minor / major, t0: 0, t1: G.TAU };
}
const FILL = (pts) => ({ type: "hatch", loops: [pts], pattern: "SOLID", scale: 1, angle: 0 });
const circlePts = (x, y, r, n = 24, a0 = 0, a1 = G.TAU) => Array.from({ length: n + 1 }, (_, i) => G.polar({ x, y }, r, a0 + ((a1 - a0) * i) / n));
const rot = (p, a) => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });

// ------------------------------------------------------------------ furniture
function bed(w, d) {
  const out = [R(-w / 2, 0, w / 2, d), L(-w / 2, 60, w / 2, 60)];                 // frame, headboard
  const n = w >= 1200 ? 2 : 1, gap = 60, pw = (w - gap * (n + 1)) / n;
  for (let i = 0; i < n; i++) { const x0 = -w / 2 + gap + i * (pw + gap); out.push(RR(x0, 110, x0 + pw, Math.min(450, d * 0.25), 60)); }   // pillows
  const fold = Math.max(d * 0.36, 500);
  out.push(L(-w / 2, fold, w / 2, fold));                                        // the sheet turned back
  out.push(L(w / 2 - Math.min(w * 0.35, 450), fold, w / 2, fold + Math.min(w * 0.35, 450)));
  return out;
}
function sofa(w, d) {
  const arm = Math.min(180, w * 0.15), back = Math.min(220, d * 0.25);
  const out = [RR(-w / 2, 0, w / 2, d, 40), L(-w / 2 + arm, back, w / 2 - arm, back), L(-w / 2 + arm, back, -w / 2 + arm, d), L(w / 2 - arm, back, w / 2 - arm, d)];
  const n = Math.max(1, Math.round((w - 2 * arm) / 600));
  for (let i = 1; i < n; i++) { const x = -w / 2 + arm + (i * (w - 2 * arm)) / n; out.push(L(x, back, x, d)); }
  return out;
}
/** A chair seen from above: its seat, its back on the side `back` (+1: at +y, −1: at −y), centred at x, y. */
function chair(x, y, s = 450, back = -1) {
  const h = s / 2;
  return [R(x - h, y - h, x + h, y + h), L(x - h, y + back * (h - 60), x + h, y + back * (h - 60))];
}
function dining(w, d) {
  const out = [R(-w / 2, -d / 2, w / 2, d / 2)];
  const n = Math.max(1, Math.round(w / 650));
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + ((i + 0.5) * w) / n;
    out.push(...chair(x, -d / 2 - 125, 450, -1), ...chair(x, d / 2 + 125, 450, 1));     // tucked 100 under the table
  }
  return out;
}
function wardrobe(w, d) {
  const out = [R(-w / 2, 0, w / 2, d), L(-w / 2 + 40, d / 2, w / 2 - 40, d / 2, { linetype: "dashed" })];   // the hanging rail
  const n = Math.max(1, Math.round(w / 600));
  for (let i = 1; i < n; i++) { const x = -w / 2 + (i * w) / n; out.push(L(x, d - 60, x, d)); }                  // the doors' meeting lines
  const m = Math.max(1, Math.min(6, Math.floor((w - 200) / 250)));
  for (let i = 0; i < m; i++) { const x = -w / 2 + 100 + ((i + 0.5) * (w - 200)) / m; out.push(L(x - 60, d / 2 - 120, x + 60, d / 2 + 120)); }   // hangers on the rail
  return out;
}
const FURNITURE = [
  { id: "bed-single", name: "Single bed", group: "Bedroom", w: 900, d: 1900, base: "back", draw: bed },
  { id: "bed-queen", name: "Queen bed", group: "Bedroom", w: 1500, d: 1950, base: "back", draw: bed },
  { id: "bed-king", name: "King bed", group: "Bedroom", w: 1800, d: 1950, base: "back", draw: bed },
  { id: "bedside", name: "Bedside table", group: "Bedroom", w: 450, d: 400, base: "back",
    draw: (w, d) => [R(-w / 2, 0, w / 2, d), C(0, d / 2, Math.min(w, d) * 0.28), C(0, d / 2, Math.min(w, d) * 0.1)] },
  { id: "wardrobe", name: "Wardrobe", group: "Bedroom", w: 1800, d: 600, base: "back", draw: wardrobe },
  { id: "dresser", name: "Dressing table", group: "Bedroom", w: 1000, d: 450, base: "back",
    draw: (w, d) => [R(-w / 2, 0, w / 2, d), L(-w / 2 + 60, 40, w / 2 - 60, 40), ...chair(0, d + 200, 400, 1).slice(0, 1)] },
  { id: "sofa-3", name: "Sofa (3 seater)", group: "Living", w: 2100, d: 900, base: "back", draw: sofa },
  { id: "sofa-2", name: "Sofa (2 seater)", group: "Living", w: 1500, d: 900, base: "back", draw: sofa },
  { id: "armchair", name: "Armchair", group: "Living", w: 850, d: 850, base: "back", draw: sofa },
  { id: "coffee", name: "Coffee table", group: "Living", w: 1200, d: 600, base: "centre",
    draw: (w, d) => [RR(-w / 2, -d / 2, w / 2, d / 2, 50), R(-w / 2 + 60, -d / 2 + 60, w / 2 - 60, d / 2 - 60)] },
  { id: "tv-unit", name: "TV unit", group: "Living", w: 1800, d: 450, base: "back",
    draw: (w, d) => [R(-w / 2, 0, w / 2, d), R(-Math.min(w * 0.35, 700), 60, Math.min(w * 0.35, 700), 110)] },
  { id: "dining-4", name: "Dining table (4)", group: "Dining", w: 1200, d: 800, base: "centre", draw: dining },
  { id: "dining-6", name: "Dining table (6)", group: "Dining", w: 1800, d: 900, base: "centre", draw: dining },
  { id: "chair", name: "Chair", group: "Dining", w: 450, d: 450, base: "back", draw: (w, d) => [R(-w / 2, 0, w / 2, d), L(-w / 2, 60, w / 2, 60)] },
  { id: "desk", name: "Study desk", group: "Study", w: 1200, d: 600, base: "back",
    draw: (w, d) => [R(-w / 2, 0, w / 2, d), ...chair(0, d + 150, 450, 1)] },
  { id: "hob", name: "Hob (4 burner)", group: "Kitchen", w: 600, d: 520, base: "back",
    draw: (w, d) => { const r = Math.min(w, d) * 0.14; return [R(-w / 2, 0, w / 2, d), ...[[-1, 1], [1, 1], [-1, 3], [1, 3]].map(([sx, sy]) => C((sx * w) / 4, (sy * d) / 4, r))]; } },
  { id: "sink", name: "Kitchen sink", group: "Kitchen", w: 800, d: 450, base: "back",
    draw: (w, d) => [R(-w / 2, 0, w / 2, d), RR(-w / 2 + 60, 90, w / 2 - 60, d - 50, 60), C(0, (90 + d - 50) / 2, 30), C(0, 45, 20)] },
  { id: "fridge", name: "Refrigerator", group: "Kitchen", w: 700, d: 700, base: "back",
    draw: (w, d) => [R(-w / 2, 0, w / 2, d), L(-w / 2, d - 60, w / 2, d - 60), L(-w / 2, 0, w / 2, d - 60), L(w / 2, 0, -w / 2, d - 60)] },
  { id: "wc", name: "WC", group: "Bath", w: 400, d: 650, base: "back",
    draw: (w, d) => { const c = Math.min(180, d * 0.3), ry = (d - c) / 2; return [R(-w / 2, 0, w / 2, c), EL(0, c + ry, w * 0.45, ry), EL(0, c + ry + ry * 0.08, w * 0.3, ry * 0.7)]; } },
  { id: "basin", name: "Wash basin", group: "Bath", w: 550, d: 450, base: "back",
    draw: (w, d) => [R(-w / 2, 0, w / 2, d), EL(0, d * 0.55, w * 0.38, d * 0.32), C(0, d * 0.55, 20), C(0, 50, 20)] },
  { id: "shower", name: "Shower", group: "Bath", w: 900, d: 900, base: "back",
    draw: (w, d) => [R(-w / 2, 0, w / 2, d), L(-w / 2, 0, w / 2, d), L(w / 2, 0, -w / 2, d), C(0, d / 2, 40)] },
];

// ------------------------------------------------------------------ lighting (sz: the symbol's diameter)
function fan(r) {
  const out = [C(0, 0, r * 0.22)];
  for (let i = 0; i < 3; i++) {
    const a = (i * G.TAU) / 3 + Math.PI / 2;
    const blade = [{ x: r * 0.22, y: -r * 0.12 }, { x: r, y: -r * 0.16 }, { x: r, y: r * 0.16 }, { x: r * 0.22, y: r * 0.12 }].map((p) => rot(p, a));
    out.push({ type: "polyline", pts: blade, closed: true });
  }
  return out;
}
const LIGHTING = [
  { id: "downlight", name: "Downlight", group: "Ceiling", sz: 250, draw: (s) => [C(0, 0, s / 2), L(-s / 2, 0, s / 2, 0), L(0, -s / 2, 0, s / 2)] },
  { id: "spotlight", name: "Spotlight", group: "Ceiling", sz: 200, draw: (s) => [C(0, 0, s / 2), FILL(circlePts(0, 0, s * 0.25))] },
  { id: "pendant", name: "Pendant light", group: "Ceiling", sz: 400, draw: (s) => [C(0, 0, s / 2), C(0, 0, s * 0.3), FILL(circlePts(0, 0, s * 0.08))] },
  { id: "chandelier", name: "Chandelier", group: "Ceiling", sz: 700,
    draw: (s) => { const out = [C(0, 0, s * 0.15)]; for (let i = 0; i < 6; i++) { const p = G.polar({ x: 0, y: 0 }, s * 0.4, (i * G.TAU) / 6); const q = G.polar({ x: 0, y: 0 }, s * 0.15, (i * G.TAU) / 6); out.push(L(q.x, q.y, p.x, p.y), C(p.x, p.y, s * 0.1)); } return out; } },
  { id: "wall-light", name: "Wall light", group: "Wall", sz: 300, draw: (s) => [L(-s / 2, 0, s / 2, 0), A(0, 0, s * 0.35, 0, 180), FILL(circlePts(0, 0, s * 0.35, 12, 0, Math.PI))] },
  { id: "strip", name: "LED strip / cove light", group: "Linear", w: 1200, sz: 60, linear: true,
    draw: (s, w) => [L(-w / 2, 0, w / 2, 0, { linetype: "dashed" }), L(-w / 2, -s / 2, -w / 2, s / 2), L(w / 2, -s / 2, w / 2, s / 2)] },
  { id: "fan", name: "Ceiling fan", group: "Fans", sz: 1200, draw: (s) => fan(s / 2) },
  { id: "exhaust", name: "Exhaust fan", group: "Fans", sz: 300, draw: (s) => [R(-s / 2, -s / 2, s / 2, s / 2), C(0, 0, s * 0.4), ...fan(s * 0.38).slice(1)] },
];

// ------------------------------------------------------------------ electrical points (sz: the symbol's size)
const switchSym = (s, two) => { const r = s * 0.12, a = Math.PI / 4, p = G.polar({ x: 0, y: 0 }, s * 0.6, a), t = G.polar(p, s * 0.18, a + Math.PI / 2);
  const out = [FILL(circlePts(0, 0, r, 16)), L(0, 0, p.x, p.y), L(p.x, p.y, t.x, t.y)];
  if (two) { const q = G.polar({ x: 0, y: 0 }, s * 0.6, a + Math.PI), u = G.polar(q, s * 0.18, a + Math.PI / 2); out.push(L(0, 0, q.x, q.y), L(q.x, q.y, u.x, u.y)); }
  return out; };
const socketSym = (s, pins, power) => {
  const r = s / 2;
  const out = [L(-r, 0, r, 0), A(0, 0, r, 0, 180)];
  if (power) out.push(FILL([...circlePts(0, 0, r * 0.45, 12, 0, Math.PI)]));
  for (let i = 0; i < pins; i++) { const x = pins === 1 ? 0 : -r * 0.4 + (i * r * 0.8) / (pins - 1); out.push(L(x, r, x, r * 1.5)); }
  return out;
};
const ELECTRICAL = [
  { id: "switch", name: "Switch (one way)", group: "Switches", sz: 250, draw: (s) => switchSym(s, false) },
  { id: "switch-2way", name: "Switch (two way)", group: "Switches", sz: 250, draw: (s) => switchSym(s, true) },
  { id: "socket-6a", name: "Socket 6 A", group: "Sockets", sz: 250, draw: (s) => socketSym(s, 2, false) },
  { id: "socket-16a", name: "Power socket 16 A", group: "Sockets", sz: 250, draw: (s) => socketSym(s, 3, true) },
  { id: "tv-point", name: "TV point", group: "Points", sz: 250, draw: (s) => [R(-s / 2, -s / 2, s / 2, s / 2), R(-s * 0.3, -s * 0.2, s * 0.3, s * 0.25), L(-s * 0.15, -s * 0.3, s * 0.15, -s * 0.3)] },
  { id: "data-point", name: "Data / telephone point", group: "Points", sz: 250,
    draw: (s) => [{ type: "polyline", pts: [{ x: -s / 2, y: -s * 0.4 }, { x: s / 2, y: -s * 0.4 }, { x: 0, y: s * 0.45 }], closed: true }, L(-s * 0.2, -s * 0.1, s * 0.2, -s * 0.1)] },
  { id: "ac-point", name: "AC point", group: "Points", sz: 250, draw: (s) => [R(-s / 2, -s / 2, s / 2, s / 2), C(0, 0, s * 0.3), L(-s / 2, -s / 2, s / 2, s / 2)] },
  { id: "switchboard", name: "Switchboard", group: "Boards", sz: 250, draw: (s) => [R(-s, -s / 2, s, s / 2), L(-s, -s / 2, s, s / 2)] },
  { id: "db", name: "Distribution board", group: "Boards", sz: 300,
    draw: (s) => [R(-s, -s / 2, s, s / 2), FILL([{ x: -s, y: -s / 2 }, { x: s, y: -s / 2 }, { x: s, y: s / 2 }])] },
];

/** Every symbol: { id, cat, name, group, w?, d? (furniture, linear lights), sz? (lights, points), base, draw } */
export const SYMBOLS = [
  ...FURNITURE.map((s) => ({ ...s, cat: "furniture" })),
  ...LIGHTING.map((s) => ({ ...s, cat: "lighting", base: s.id === "wall-light" ? "back" : "centre" })),
  ...ELECTRICAL.map((s) => ({ ...s, cat: "electrical", base: "centre" })),
];
export const symbolById = (id) => SYMBOLS.find((s) => s.id === id) || null;

/**
 * Electrical loads (7f), in watts, as the usual Indian practice counts them for a load calculation (to be confirmed by the
 * Owner): LED downlight 12, spotlight 7, pendant 40, chandelier 100, wall light 20, LED strip 15 per metre, ceiling fan 75,
 * exhaust fan 40, 6 A socket 100, 16 A power socket 1000, AC point 1500; switches, TV / data points and boards none. kind:
 * light | fan | socket (6 A) | power (16 A, AC) | control (switches) | signal (TV, data) | board.
 */
export const LOADS = Object.freeze({
  downlight: { w: 12, kind: "light" }, spotlight: { w: 7, kind: "light" }, pendant: { w: 40, kind: "light" }, chandelier: { w: 100, kind: "light" },
  "wall-light": { w: 20, kind: "light" }, strip: { w: 15, perM: true, kind: "light" }, fan: { w: 75, kind: "fan" }, exhaust: { w: 40, kind: "fan" },
  switch: { w: 0, kind: "control" }, "switch-2way": { w: 0, kind: "control" }, "socket-6a": { w: 100, kind: "socket" }, "socket-16a": { w: 1000, kind: "power" },
  "tv-point": { w: 0, kind: "signal" }, "data-point": { w: 0, kind: "signal" }, "ac-point": { w: 1500, kind: "power" },
  switchboard: { w: 0, kind: "board" }, db: { w: 0, kind: "board" },
});
/** A symbol's usual load in watts at its size (an LED strip by its length), or 0 (furniture). */
export function symbolLoad(sym, params = {}) {
  const l = LOADS[sym?.id];
  if (!l) return 0;
  return l.perM ? Math.round(l.w * ((params.w ?? sym.w) / 1000) * 10) / 10 : l.w;
}
export const loadKind = (sym) => LOADS[sym?.id]?.kind || null;
/** Symbols wires connect to: light fittings and electrical points. */
export const isWiredSymbol = (sym) => !!sym && (sym.cat === "lighting" || sym.cat === "electrical");
/** A symbol by its id or its name (any case), or the only one whose name starts with what was typed. */
export function findSymbol(text) {
  const t = String(text || "").trim().toLowerCase();
  if (!t) return null;
  const exact = SYMBOLS.find((s) => s.id === t || s.name.toLowerCase() === t);
  if (exact) return exact;
  const some = SYMBOLS.filter((s) => s.name.toLowerCase().startsWith(t));
  return some.length === 1 ? some[0] : null;
}
export const categoryOf = (sym) => CATEGORIES.find((c) => c.id === sym.cat);

/** The sizes a symbol is drawn at: furniture { w, d }, linear lights { w, sz }, the rest { sz }. Bad values → the defaults. */
export function symbolParams(sym, p = {}) {
  const ok = (v, dflt) => (Number.isFinite(v) && v > 0 && v <= MAX_SIZE ? Math.round(v * 1000) / 1000 : dflt);
  if (sym.cat === "furniture") return { w: ok(p.w, sym.w), d: ok(p.d, sym.d) };
  if (sym.linear) return { w: ok(p.w, sym.w), sz: ok(p.sz, sym.sz) };
  return { sz: ok(p.sz, sym.sz) };
}
const fmt = (v) => String(Math.round(v * 1000) / 1000);
/** The block name: "Queen bed 1500x1950", "LED strip / cove light 1200", "Downlight 250". */
export function symbolBlockName(sym, params) {
  const base = sym.name.replace(/[<>/\\":;?*|=`]/g, "-");
  if (sym.cat === "furniture") return `${base} ${fmt(params.w)}x${fmt(params.d)}`;
  if (sym.linear) return `${base} ${fmt(params.w)}`;
  return `${base} ${fmt(params.sz)}`;
}
/**
 * What a symbol draws at a size, in its own coordinates (base point at 0,0): plain objects without id or layer. Furniture
 * standing at its back edge is drawn in front of the base point; a centred one round it.
 */
export function symbolParts(sym, params) {
  const p = symbolParams(sym, params);
  let parts;
  if (sym.cat === "furniture") parts = sym.draw(p.w, p.d);
  else if (sym.linear) parts = sym.draw(p.sz, p.w);
  else parts = sym.draw(p.sz);
  return parts;
}
/** The block definition for a symbol at a size: parts on layer `layer0` (the drawing's layer 0), ByLayer. */
export function symbolBlockDef(sym, params, id, name, layer0) {
  const p = symbolParams(sym, params);
  return { id, name, base: { x: 0, y: 0 }, rev: 1, sym: { id: sym.id, ...p },
    ents: symbolParts(sym, p).map((k, i) => ({ color: null, linetype: null, lineweight: null, ...k, layer: layer0, id: `k${i + 1}` })) };
}
/** The block definition already in the drawing for this symbol at this size, or null. */
export function findSymbolBlock(doc, sym, params) {
  const p = symbolParams(sym, params);
  return Object.values(doc.blocks || {}).find((b) => b?.sym?.id === sym.id && Object.keys(p).every((k) => Math.abs((b.sym[k] ?? NaN) - p[k]) < 1e-6)) || null;
}
/**
 * Inside a transaction: the block for this symbol at this size (made when the drawing does not have it yet). Returns its id.
 */
export function ensureSymbolBlock(tx, doc, newId, sym, params) {
  const have = findSymbolBlock(doc, sym, params);
  if (have) return have.id;
  const p = symbolParams(sym, params);
  let name = symbolBlockName(sym, p), n = 2;
  const taken = new Set(Object.values(doc.blocks || {}).filter(Boolean).map((b) => b.name.toLowerCase()));
  while (taken.has(name.toLowerCase())) name = `${symbolBlockName(sym, p)} (${n++})`;
  const layer0 = (doc.layers.find((l) => l.name === "0") || doc.layers[0]).id;
  const id = newId();
  tx.set(`blocks.${id}`, symbolBlockDef(sym, p, id, name, layer0));
  return id;
}
/** The layer a placed symbol goes on: the office's for its category (FURNITURE, LIGHTING / ELECTRICAL), else the current one. */
export function symbolLayer(doc, sym) {
  for (const name of categoryOf(sym).layers) {
    const l = doc.layers.find((x) => x.name.toLowerCase() === name.toLowerCase() && !x.frozen && !x.locked);
    if (l) return l.id;
  }
  return doc.currentLayer;
}
/** The placed copy (an insert): its block, point, rotation and the plan it is shown in. */
export const symbolInsert = (blockId, p, rotation, sym, layer) => ({
  type: "insert", block: blockId, p: { x: p.x, y: p.y }, s: 1, rot: G.normAngle(rotation || 0), attrs: {}, layer,
  ...(categoryOf(sym).plan ? { plan: categoryOf(sym).plan } : {}),
});

/** The symbol a placed copy is (from its block), with its size: { sym, params, def } or null. */
export function symbolOfInsert(e, getBlock) {
  const def = e?.type === "insert" ? getBlock(e.block) : null;
  const sym = def?.sym ? symbolById(def.sym.id) : null;
  return sym ? { sym, params: symbolParams(sym, def.sym), def } : null;
}

/**
 * Count the symbols among objects (the inserts given): [{ cat, name (its block's name), count }] in the library's order,
 * then by name.
 */
export function countSymbols(ents, getBlock) {
  const m = new Map();
  for (const e of ents) {
    const s = symbolOfInsert(e, getBlock);
    if (!s) continue;
    const key = s.def.name;
    const row = m.get(key) || { cat: s.sym.cat, sym: s.sym.id, name: key, count: 0 };
    row.count++; m.set(key, row);
  }
  const order = (r) => SYMBOLS.findIndex((s) => s.id === r.sym);
  return [...m.values()].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
}

/** A symbol's parts as an SVG drawing (for the library's previews): { viewBox, items: [{ kind, … }] } in y-up coordinates. */
export function previewOf(sym, params) {
  const parts = symbolParts(sym, params);
  let b = null;
  const grow = (p) => { b = G.bboxUnion(b, { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }); };
  const items = [];
  for (const k of parts) {
    if (k.type === "line") { grow(k.a); grow(k.b); items.push({ kind: "path", d: `M${k.a.x} ${-k.a.y}L${k.b.x} ${-k.b.y}`, dashed: k.linetype === "dashed" }); }
    else if (k.type === "circle") { grow({ x: k.c.x - k.r, y: k.c.y - k.r }); grow({ x: k.c.x + k.r, y: k.c.y + k.r }); items.push({ kind: "circle", cx: k.c.x, cy: -k.c.y, r: k.r }); }
    else if (k.type === "arc") {
      const p0 = G.polar(k.c, k.r, k.a0), p1 = G.polar(k.c, k.r, k.a1), sw = G.ccwSweep(k.a0, k.a1);
      grow(p0); grow(p1); grow({ x: k.c.x - k.r, y: k.c.y - k.r }); grow({ x: k.c.x + k.r, y: k.c.y + k.r });
      items.push({ kind: "path", d: `M${p0.x} ${-p0.y}A${k.r} ${k.r} 0 ${sw > Math.PI ? 1 : 0} 1 ${p1.x} ${-p1.y}` });
    } else if (k.type === "ellipse") {
      const rx = Math.hypot(k.ax.x, k.ax.y), ry = rx * k.ratio, ang = (Math.atan2(k.ax.y, k.ax.x) * 180) / Math.PI;
      grow({ x: k.c.x - rx, y: k.c.y - rx }); grow({ x: k.c.x + rx, y: k.c.y + rx });
      items.push({ kind: "ellipse", cx: k.c.x, cy: -k.c.y, rx, ry, rot: -ang });
    } else if (k.type === "polyline") {
      let d = "";
      k.pts.forEach((p, i) => {
        grow(p);
        if (i === 0) { d += `M${p.x} ${-p.y}`; return; }
        const bu = k.b?.[i - 1] || 0;
        if (Math.abs(bu) > 1e-12) { const q = k.pts[i - 1], r = G.dist(q, p) * (1 + bu * bu) / (4 * Math.abs(bu)); d += `A${r} ${r} 0 ${Math.abs(bu) > 1 ? 1 : 0} ${bu > 0 ? 1 : 0} ${p.x} ${-p.y}`; }
        else d += `L${p.x} ${-p.y}`;
      });
      if (k.closed) {
        const bu = k.b?.[k.pts.length - 1] || 0, p = k.pts[0], q = k.pts[k.pts.length - 1];
        if (Math.abs(bu) > 1e-12) { const r = G.dist(q, p) * (1 + bu * bu) / (4 * Math.abs(bu)); d += `A${r} ${r} 0 ${Math.abs(bu) > 1 ? 1 : 0} ${bu > 0 ? 1 : 0} ${p.x} ${-p.y}`; }
        d += "Z";
      }
      items.push({ kind: "path", d });
    } else if (k.type === "hatch") {
      for (const L0 of k.loops) for (const p of L0) grow(p);
      items.push({ kind: "path", d: k.loops.map((L0) => L0.map((p, i) => `${i ? "L" : "M"}${p.x} ${-p.y}`).join("") + "Z").join(""), fill: true });
    }
  }
  b = b || { minX: -1, minY: -1, maxX: 1, maxY: 1 };
  const pad = Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.06 || 1;
  return { viewBox: `${b.minX - pad} ${-b.maxY - pad} ${b.maxX - b.minX + 2 * pad} ${b.maxY - b.minY + 2 * pad}`, items, size: Math.max(b.maxX - b.minX, b.maxY - b.minY) };
}
