// Mood Design Studio — drawing entities. Each entity type implements one interface (see ENTITY below).
// Geometry is stored in millimetres, world coordinates, y up. Angles in radians; arcs run counter-clockwise a0 -> a1.
//   line      { a, b }
//   polyline  { pts: [..], closed, b?: [bulge per segment] } — b[i] curves the segment pts[i] -> pts[i+1] (the last one closes)
//   circle    { c, r }
//   arc       { c, r, a0, a1 }
//   text      { p, h, rot, value, hAlign: left|center|right, vAlign: baseline|bottom|middle|top, wf } (value may hold \n lines)
// Optional:   polyline.fill = true -> drawn as a solid area (imported solid hatches / 2D solids)
// Common:     { id, type, layer, color: null|"#rrggbb" (null = ByLayer), linetype: null|name, lineweight: null|mm }
//             text, attdef, leader, dim: style? (text style name, see core/textstyle.js)
//   dim       { kind: linear|aligned, p1, p2, at (a point on the dimension line), rot (direction; linear = 0 or 90°), h (text height), text? (override) }
//             kind radius: p1 = centre, p2 = a point on the curve; diameter: p1, p2 = the two ends; angular: c = vertex,
//             p1 / p2 on the two legs. at = where the dimension line / text goes.
//             Optional: arrow: "arrow" (default) | "tick" (architectural oblique stroke) | "dot"; as = arrow size (default = h);
//             exe = extension line overshoot (default h/2, DIMEXE), exo = gap at the measured point (default h/4, DIMEXO)
//   text.width (optional, > 0): multiline text wrapped to that width (MTEXT)
//   ellipse   { c, ax, ratio, t0, t1 }            (see curves.js)
//   spline    { deg, ctrl, knots, fit? }           (see curves.js)
//   hatch     { loops, pattern, scale, angle }     (see hatch.js)
//   leader    { pts: [arrow tip, ..., last], text, h }
//   insert    { block: block id, p, s (scale > 0), rot, flip (mirrored), attrs: { TAG: value } } — a copy of a block definition;
//             ao?: { TAG: { p, h, rot, hAlign, vAlign, style, wf, layer, color, linetype, lineweight } } this copy's own attribute settings (attribs.js)
//   attdef    { p, h, rot, tag, prompt, value (default), hAlign, vAlign } — an attribute field inside a block definition
//   wall, opening (door / window / opening), room, column, beam — architectural objects, see core/arch.js
//   solid     a 3D solid drawn by hand (BOX, EXTRUDE, REVOLVE), see core/solids.js
//   point     { p }                                   (drawn in the drawing's point style: settings.pdmode / pdsize)
//   xline     { p, d (unit direction) }              construction line, infinite both ways
//   ray       { p, d (unit direction) }              infinite from p in direction d
//   wipeout   { pts (closed polygon) }               hides what is drawn before it (frame: settings.wipeoutFrame)
//   polyline.w (optional, > 0): constant width (DONUT, wide polylines from AutoCAD)
// Block definitions live in doc.blocks[id] = { id, name, base, ents: [entities], rev }. Entity functions find them through the
// registry below (block ids are unique across drawings, so every open drawing can share it).
import { composeDimText, dimNumber, dimTextLength, formatDimAngle, formatDimValue, hasStack, shownNumber, tolReach, unitsFormat, validAltUnits,
  validAngleFormat, validDimFormat, validTolerance } from "./dimformat.js";
import * as G from "./geom.js";
import * as C from "./curves.js";
import * as H from "./hatch.js";
import { localAttdef, validAo } from "./attribs.js";
import * as AR from "./arch.js";
import * as SO from "./solids.js";
import { DEFAULT_UNIT_SETTINGS, MM_PER, formatLength } from "./units.js";

export const ENTITY_TYPES = ["line", "polyline", "circle", "arc", "text", "dim", "ellipse", "spline", "hatch", "leader", "insert", "attdef", "point", "xline", "ray", "wipeout", "table", "region", "wall", "opening", "room", "column", "beam", "floor", "ceiling", "wire", "solid", "tag"];
/** Half-length used for construction lines (XLINE / RAY) when they meet other objects: 100 km, far beyond any drawing. */
export const INFINITE = 1e8;
/** Objects with no end: zoom extents and drawing extents leave them out (as AutoCAD does). */
export const isInfinite = (e) => e?.type === "xline" || e?.type === "ray";
const farSeg = (e) => ({ k: "seg", a: e.type === "ray" ? e.p : G.add(e.p, G.mul(e.d, -INFINITE)), b: G.add(e.p, G.mul(e.d, INFINITE)) });
const wipeSegs = (e) => e.pts.map((a, i) => ({ k: "seg", a, b: e.pts[(i + 1) % e.pts.length] }));

// ---- point display (PDMODE / PDSIZE, as AutoCAD): base 0 dot, 1 nothing, 2 plus, 3 cross, 4 tick up; +32 circle, +64 square
export const PDMODES = [0, 1, 2, 3, 4, 32, 33, 34, 35, 36, 64, 65, 66, 67, 68, 96, 97, 98, 99, 100];
/** What a point looks like at a size (world units): { dot, segs: [[a, b]…], circle: r | null }. */
export function pointGlyph(p, mode = 0, size = 1) {
  const base = mode & 7, h = size / 2, segs = [];
  if (base === 2 || base === 3) {
    const k = base === 3 ? Math.SQRT1_2 : 1;
    const dirs = base === 2 ? [[1, 0], [0, 1]] : [[k, k], [k, -k]];
    for (const [x, y] of dirs) segs.push([{ x: p.x - x * h, y: p.y - y * h }, { x: p.x + x * h, y: p.y + y * h }]);
  }
  if (base === 4) segs.push([p, { x: p.x, y: p.y + h }]);
  if (mode & 64) { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({ x: p.x + x * h, y: p.y + y * h })); c.forEach((a, i) => segs.push([a, c[(i + 1) % 4]])); }
  return { dot: base === 0, segs, circle: mode & 32 ? h : null };
}

// ------------------------------------------------------------------ block registry
const BLOCKS = new Map();
export function registerBlock(def) { if (def && typeof def.id === "string") BLOCKS.set(def.id, def); }
export function registerBlocks(blocks) { for (const def of Object.values(blocks || {})) registerBlock(def); }
export const getBlock = (id) => BLOCKS.get(id);
export const newBlockId = () => `B${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
/** Local block coordinates -> world: move the base point to p, scale, mirror (flip), rotate. */
export function insertMatrix(e, def = getBlock(e.block)) {
  const b = def?.base || { x: 0, y: 0 };
  const k = e.s ?? 1;
  const scale = [k, 0, 0, e.flip ? -k : k, 0, 0];
  return G.mMultiply(G.mTranslate(e.p.x, e.p.y), G.mMultiply(G.mRotate(e.rot || 0), G.mMultiply(scale, G.mTranslate(-b.x, -b.y))));
}
const KIDS = new WeakMap();
/** What an insert draws: the definition's objects placed in the drawing (attribute fields become text with their values). */
export function insertChildren(e) {
  const def = getBlock(e.block);
  if (!def) return [];
  const c = KIDS.get(e);
  if (c && c.def === def) return c.list;
  const m = insertMatrix(e, def);
  const list = [];
  for (const k of def.ents) {
    if (!T[k.type]) continue;
    const own = k.type === "attdef" ? localAttdef(e, k) : k;            // an attribute changed in this copy only (EATTEDIT)
    let child = { ...T[k.type].transform(own, m), id: `${e.id}/${k.id}` };
    if (def.acad) {
      // blocks from AutoCAD follow AutoCAD's rules: parts on layer 0 are drawn on the reference's layer; ByBlock colour,
      // line type and line weight come from the reference; ByLayer parts keep their own layer's look
      if (k.layer0) child.layer = e.layer;
      if (k.bb?.color) child.color = e.color ?? null;
      if (k.bb?.linetype) child.linetype = e.linetype ?? null;
      if (k.bb?.lineweight) child.lineweight = e.lineweight ?? null;
      delete child.layer0; delete child.bb;
    } else {
      if (def.sym || def.secview) child.layer = e.layer;                    // library symbols (core/symbols.js), section / elevation drawings (8b): drawn on the copy's layer, as layer 0 in AutoCAD
      if (child.color == null && e.color) child.color = e.color;            // Studio blocks: uncoloured parts take the insert's colour
    }
    if (child.type === "attdef") {
      if (child.hidden) continue;
      const v = e.attrs?.[k.tag] ?? k.value ?? "";
      if (!String(v).trim()) continue;
      const { tag: _t, prompt: _p, hidden: _h, ...rest } = child;
      child = { ...rest, type: "text", value: String(v) };
      const o = e.ao?.[k.tag];
      if (o) for (const key of ["layer", "color", "linetype", "lineweight"]) if (o[key] !== undefined) child[key] = o[key];
    }
    list.push(child);
  }
  KIDS.set(e, { def, list });
  return list;
}
/** Every block id that a definition uses, directly or inside nested blocks. */
export function blocksUsedBy(defId, seen = new Set()) {
  const def = getBlock(defId);
  if (!def) return seen;
  for (const k of def.ents) if (k.type === "insert" && !seen.has(k.block)) { seen.add(k.block); blocksUsedBy(k.block, seen); }
  return seen;
}
export const TEXT_LINE_SPACING = 1.6667;     // AutoCAD's default multi-line spacing (x text height)
const TEXT_CHAR_WIDTH = 0.62;                 // approximate advance per character (x height) for extents
export const LINETYPES = ["continuous", "dashed", "hidden", "center", "dot"];
// AutoCAD's lineweights (mm): the office uses 0.13 (dimensions), 0.15, 0.20 (furniture), 0.30 (walls)
export const LINEWEIGHTS = [0, 0.05, 0.09, 0.13, 0.15, 0.18, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.53, 0.6, 0.7, 0.8, 0.9, 1.0, 1.06, 1.2, 1.4, 1.58, 2.0, 2.11];

const fin = (n) => typeof n === "number" && Number.isFinite(n);
const finPt = (p) => p && fin(p.x) && fin(p.y);
/** What every architectural object shares: found and boxed through its parts. */
function archShape() {
  return {
    bbox: (e) => archParts(e).reduce((b, k) => G.bboxUnion(b, T[k.type].bbox(k)), null) || { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    insideRect: (e, r) => { const k = archParts(e); return k.length > 0 && k.every((c) => T[c.type].insideRect(c, r)); },
    touchesRect: (e, r) => archParts(e).some((c) => T[c.type].touchesRect(c, r)),
  };
}
const validGeomLoops = (loops) => loops === undefined || (Array.isArray(loops) && loops.length <= 5000 && loops.every((pts) => Array.isArray(pts) && pts.length >= 3 && pts.length <= 20000 && pts.every(finPt)));
const validEdges = (edges) => edges === undefined || (Array.isArray(edges) && edges.length <= 50000 && edges.every((x) => Array.isArray(x) && (x.length === 2 || x.length === 3) && x.every(finPt)));
const validComps = (cs) => cs === undefined || (Array.isArray(cs) && cs.length <= 20 && cs.every((c) => c && fin(c.o0) && fin(c.o1) && typeof c.pattern === "string" && c.pattern.length <= 64 && fin(c.scale ?? 1) && (c.scale ?? 1) > 0));
const validArcGeom = (a) => a === undefined || (a && finPt(a.c) && fin(a.r) && a.r > 0 && fin(a.rd) && a.rd > 0 && (a.sg === 1 || a.sg === -1));
/**
 * A floor or a ceiling (7c): its outline (loops, the first the outside), its pattern and its label. Grips: the label, then
 * (when it does not follow a room) the outline's corners. A transform carries outline, label and pattern angle.
 */
function surfaceType(label, validMore) {
  return {
    label,
    ...archShape(),
    snaps: (e) => [...(e.p ? [{ type: "insertion", point: e.p }] : []), ...(e.loops || []).flatMap((pts) => pts.map((q) => ({ type: "endpoint", point: q })))],
    grips: (e) => [e.p, ...(e.room ? [] : e.loops?.[0] || [])],
    moveGrip: (e, i, p) => {
      if (i === 0) return { ...e, p: cp(p) };
      if (e.room || !e.loops?.[0]?.[i - 1]) return e;
      return { ...e, loops: e.loops.map((pts, k) => (k ? pts : pts.map((q, j) => (j === i - 1 ? cp(p) : q)))) };
    },
    transform: (e, m) => {
      const k = G.mUniformScale(m) || 1, o = G.mApply(m, { x: 0, y: 0 }), u = G.sub(G.mApply(m, { x: 1, y: 0 }), o);
      const flipped = G.mDet(m) < 0, turn = Math.atan2(u.y, u.x);
      const loops = (e.loops || []).map((pts) => { const q = pts.map((x) => G.mApply(m, x)); return flipped ? q.reverse() : q; });
      return { ...e, loops, ...(e.p ? { p: G.mApply(m, e.p) } : {}), h: (e.h || 150) * k, angle: G.normAngle((flipped ? -(e.angle || 0) : (e.angle || 0)) + turn) };
    },
    length: (e) => (e.loops || []).reduce((t, pts) => t + pts.reduce((s, q, i) => s + G.dist(q, pts[(i + 1) % pts.length]), 0), 0),
    area: (e) => AR.roomMeasure(e.loops || []).area,
    valid: (e) => Array.isArray(e.loops) && e.loops.length >= 1 && validGeomLoops(e.loops) && finPt(e.p) && fin(e.h ?? 150) && (e.h ?? 150) > 0
      && (e.room === undefined || (typeof e.room === "string" && e.room.length <= 64)) && fin(e.angle ?? 0) && AR.PATTERN_FROM.includes(e.from ?? "corner")
      && (e.label === undefined || typeof e.label === "boolean") && validSurfaceGeom(e.geom) && validMore(e),
  };
}
const validSurfaceGeom = (g) => g === undefined || (!!g && typeof g === "object" && typeof (g.pattern ?? "none") === "string" && (g.pattern ?? "").length <= 64
  && fin(g.scale ?? 1) && (g.scale ?? 1) > 0 && (g.def === undefined || H.validPatternDef(g.def)) && fin(g.area ?? 0)
  && (g.text === undefined || (Array.isArray(g.text) && g.text.length <= 10 && g.text.every((t) => typeof t === "string" && t.length <= 500))));
/** A curved wall's drawn line as an arc ({ c, r, a0, a1 } counter-clockwise), for its extents without worked-out geometry. */
const wallArcBBox = (e) => { const k = G.bulgeArc(e.a, e.b, e.bulge); return G.arcBBox(k.c, k.r, k.a0, k.a1); };
const cp = (p) => ({ x: p.x, y: p.y });
/** How far a door moves along its wall when its centre o is taken to p (round a curved wall: the angle × the drawn radius). */
function openingSlide(g, o, p) {
  if (!g.arc) return G.dot(G.sub(p, o), g.u);
  const d = G.angleOf(g.arc.c, p) - G.angleOf(g.arc.c, o);
  const da = Math.atan2(Math.sin(d), Math.cos(d));
  return g.arc.sg * da * g.arc.rd;
}

// primitive pieces used for intersections / snapping (text and dimensions have none: they never cut or bound geometry)
export const hasBulge = (e) => e.type === "polyline" && Array.isArray(e.b) && e.b.some((x) => Math.abs(x) > 1e-12);
const PTS_CACHE = new WeakMap();
/** Points along an ellipse or spline (cached per object; entities are never changed in place). */
export function curvePoints(e) {
  let p = PTS_CACHE.get(e);
  if (!p) { p = e.type === "ellipse" ? C.ellipsePoints(e) : e.type === "spline" ? C.splinePoints(e) : null; if (p) PTS_CACHE.set(e, p); }
  return p;
}
export function pieces(e) {
  switch (e.type) {
    case "line": return [{ k: "seg", a: e.a, b: e.b }];
    case "polyline": {
      const out = [], n = e.pts.length, segs = e.closed && n >= 2 ? n : n - 1;          // a closed polyline has as many segments as vertices (2 + arcs = a circle)
      for (let i = 0; i < segs; i++) {
        const a = e.pts[i], b = e.pts[(i + 1) % n], bu = e.b?.[i] || 0;
        if (Math.abs(bu) > 1e-12 && G.dist(a, b) > 1e-12) out.push({ k: "arc", ...G.bulgeArc(a, b, bu), bulge: bu, from: a, to: b });
        else out.push({ k: "seg", a, b });
      }
      return out;
    }
    case "circle": return [{ k: "circle", c: e.c, r: e.r }];
    case "arc": return [{ k: "arc", c: e.c, r: e.r, a0: e.a0, a1: e.a1 }];
    case "insert": return insertChildren(e).flatMap(pieces);
    case "table": return tableChildren(e).filter((k) => k.type === "line").flatMap(pieces);
    case "region": return regionChildren(e).flatMap(pieces);
    case "wall": case "opening": case "room": case "column": case "beam": case "floor": case "ceiling": case "wire": case "solid": case "tag": return archParts(e).flatMap(pieces);
    case "ellipse": case "spline": { const pts = curvePoints(e); const out = []; for (let i = 1; i < pts.length; i++) out.push({ k: "seg", a: pts[i - 1], b: pts[i] }); return out; }
    case "xline": case "ray": return [farSeg(e)];
    case "wipeout": return wipeSegs(e);
    default: return [];
  }
}

function piecesIntersect(p, q) {
  if (p.k === "seg" && q.k === "seg") {
    const r = G.segmentIntersection(p.a, p.b, q.a, q.b);
    return r.kind === "point" ? [r.point] : r.kind === "overlap" ? r.points : [];
  }
  if (p.k !== "seg" && q.k === "seg") return piecesIntersect(q, p);
  if (p.k === "seg") {
    return G.segmentCircleIntersections(p.a, p.b, q.c, q.r).map((h) => h.point)
      .filter((pt) => q.k === "circle" || G.angleInArc(G.angleOf(q.c, pt), q.a0, q.a1));
  }
  return G.circleCircleIntersections(p.c, p.r, q.c, q.r).filter((pt) =>
    (p.k === "circle" || G.angleInArc(G.angleOf(p.c, pt), p.a0, p.a1)) && (q.k === "circle" || G.angleInArc(G.angleOf(q.c, pt), q.a0, q.a1)));
}

/** All intersection points between two entities (or within one polyline's non-adjacent segments when a === b is not used). */
export function intersections(e1, e2) {
  // construction lines: cut to the other object's area first, so the crossing is exact (a 100 km segment would lose digits)
  const i1 = isInfinite(e1), i2 = isInfinite(e2);
  if (i1 && i2) {
    const r = G.segmentIntersection(e1.p, G.add(e1.p, e1.d), e2.p, G.add(e2.p, e2.d), { infiniteA: true, infiniteB: true });
    const onRay = (e, q) => e.type !== "ray" || G.dot(G.sub(q, e.p), e.d) >= -1e-9;
    return r.kind === "point" && onRay(e1, r.point) && onRay(e2, r.point) ? [r.point] : [];
  }
  if (i1 || i2) {
    const [inf, other] = i1 ? [e1, e2] : [e2, e1];
    const seg = clipInfinite(inf, bbox(other));
    if (!seg) return [];
    const out = [];
    for (const q of pieces(other)) out.push(...piecesIntersect(seg, q));
    return out;
  }
  const out = [];
  for (const p of pieces(e1)) for (const q of pieces(e2)) out.push(...piecesIntersect(p, q));
  return out;
}

/** The part of a construction line (XLINE / RAY) inside box b (grown a little), as a segment piece; null if it misses. */
function clipInfinite(e, b) {
  const m = 1 + 1e-6 * Math.max(b.maxX - b.minX, b.maxY - b.minY);
  let t0 = e.type === "ray" ? 0 : -Infinity, t1 = Infinity;
  for (const [p, d, lo, hi] of [[e.p.x, e.d.x, b.minX - m, b.maxX + m], [e.p.y, e.d.y, b.minY - m, b.maxY + m]]) {
    if (Math.abs(d) < 1e-15) { if (p < lo || p > hi) return null; continue; }
    let a = (lo - p) / d, c = (hi - p) / d;
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, c);
  }
  if (!(t1 >= t0)) return null;
  return { k: "seg", a: G.add(e.p, G.mul(e.d, t0)), b: G.add(e.p, G.mul(e.d, t1)) };
}

function closestOnPiece(p, pc) {
  if (pc.k === "seg") return G.closestOnSegment(p, pc.a, pc.b).point;
  const ang = G.angleOf(pc.c, p);
  const onCircle = G.dist(p, pc.c) < G.TOL.coincident ? G.arcPoint(pc.c, pc.r, pc.a0 ?? 0) : G.arcPoint(pc.c, pc.r, ang);
  if (pc.k === "circle" || G.angleInArc(ang, pc.a0, pc.a1)) return onCircle;
  const s = G.arcPoint(pc.c, pc.r, pc.a0), e = G.arcPoint(pc.c, pc.r, pc.a1);
  return G.dist(p, s) <= G.dist(p, e) ? s : e;
}

export function closestPoint(e, p) {
  let best = null, bd = Infinity;
  for (const pc of pieces(e)) { const q = closestOnPiece(p, pc); const d = G.dist(p, q); if (d < bd) { bd = d; best = q; } }
  return best ? { point: best, distance: bd } : null;
}

const arcMidAngle = (e) => e.a0 + (G.ccwSweep(e.a0, e.a1) || G.TAU) / 2;

// ---- text extents (approximate: width from character count; exact font metrics are not needed for selection)
const H_ALIGN = { left: 0, center: 0.5, right: 1 };
const charW = (e) => TEXT_CHAR_WIDTH * e.h * (e.wf || 1);
/** Lines as drawn: the stored lines, wrapped at word breaks when the text has a width (MTEXT). */
export function textLines(e) {
  const paras = String(e.value).split("\n");
  if (!(e.width > 0)) return paras;
  const max = Math.max(1, Math.floor(e.width / charW(e)));
  const out = [];
  for (const para of paras) {
    let line = "";
    for (const word of para.split(/ +/)) {
      let w = word;
      while (w.length > max) { if (line) { out.push(line); line = ""; } out.push(w.slice(0, max)); w = w.slice(max); }
      if (!line) line = w; else if (line.length + 1 + w.length <= max) line += " " + w; else { out.push(line); line = w; }
    }
    out.push(line);
  }
  return out;
}
/** Corners of the text box in world coordinates (rotated about the insertion point). */
export function textBox(e) {
  const lines = textLines(e);
  const w = e.width > 0 ? e.width : Math.max(...lines.map((l) => (e.tol ? dimTextLength(l, e.tol.f) : l.length)), 1) * charW(e);
  const n = lines.length;
  const totalH = e.h + (n - 1) * e.h * (e.ls > 0 ? e.ls : TEXT_LINE_SPACING);   // ls: a dimension text's own line spacing
  const x0 = -w * (H_ALIGN[e.hAlign] ?? 0);
  // y of the first line's baseline is 0; the box spans from the last baseline to the first cap height
  let top;
  switch (e.vAlign) {
    case "top": top = 0; break;
    case "middle": top = totalH / 2; break;
    case "bottom": top = totalH; break;
    default: top = e.h; // baseline
  }
  const c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0);
  const at = (x, y) => ({ x: e.p.x + x * c - y * s, y: e.p.y + x * s + y * c });
  return [at(x0, top - totalH), at(x0 + w, top - totalH), at(x0 + w, top), at(x0, top)];
}
const textPieces = (e) => { const b = textBox(e); return b.map((p, i) => ({ k: "seg", a: p, b: b[(i + 1) % 4] })); };

// ---- dimensions
/** Dimension value as shown: no unit mark for mm, inch / foot marks, trailing zeros removed. */
export function dimText(mm, units = DEFAULT_UNIT_SETTINGS) {
  const u = { ...DEFAULT_UNIT_SETTINGS, ...units };
  if (u.format === "ftin") return formatLength(mm, u);
  const f = MM_PER[u.format] ? u.format : "mm";
  const p = Math.max(0, Math.min(8, u.precision | 0));
  let s = (mm / MM_PER[f]).toFixed(p);
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  if (s === "-0") s = "0";
  return s + ({ mm: "", cm: " cm", m: " m", in: "\"", ft: "'" })[f];
}
/** A dimension's own format (fmt, see core/dimformat.js) when it has one, otherwise the drawing's units. */
/** The text a dimension shows: its override, where <> stands for the measured value (as AutoCAD), or the measured value. */
export const dimTextOf = (e, measure) => (e.text ? e.text.replace(/<>/g, measure) : measure);
const dimValue = (e, mm, units, symbol = "") => (e.fmt ? dimNumber(mm, e.fmt, symbol) : symbol + dimText(mm, units));
/**
 * A length's measured value as written (measure) and the whole text the dimension draws (value): its own text, the
 * tolerance and the alternate value (Tolerances and Alternate Units tabs; core/dimformat.js composeDimText).
 */
function dimTexts(e, V, mm, units, symbol = "") {
  const measure = dimValue(e, mm, units, symbol);
  if (!V.tol && !V.alt) return { measure, value: dimTextOf(e, measure) };
  const base = e.fmt || unitsFormat({ ...DEFAULT_UNIT_SETTINGS, ...units });
  const core = e.fmt ? formatDimValue(mm, e.fmt) : dimText(mm, units);
  const pre = e.fmt?.prefix ? e.fmt.prefix : symbol, suf = e.fmt?.suffix || "";
  return { measure, value: composeDimText({ n: shownNumber(mm, base), base, core, pre, suf, tol: V.tol, alt: V.alt, override: e.text || null }) };
}
/** Angle shown on angular dimensions: degrees, trailing zeros removed (90°, 22.5°). */
export function angleText(rad, units = DEFAULT_UNIT_SETTINGS) {
  const p = Math.max(0, Math.min(4, (units?.anglePrecision ?? 2) | 0));
  let s = ((rad * 180) / Math.PI).toFixed(p);
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s + "\u00b0";
}
const arrow = (segs, tip, dir, ah, aw) => {
  const w = { x: -dir.y, y: dir.x }, back = G.add(tip, G.mul(dir, ah));
  segs.push([tip, G.add(back, G.mul(w, aw))], [tip, G.add(back, G.mul(w, -aw))]);
};
// AutoCAD's arrowheads (DIMBLK names and labels: core/dimstyles.js ARROWHEADS); how each is drawn: endMark below.
export const ARROW_TYPES = ["arrow", "closedblank", "closed", "dot", "tick", "oblique", "open", "origin", "origin2", "open90", "open30",
  "dotsmall", "dotblank", "dotsmallblank", "boxblank", "boxfilled", "datumblank", "datumfilled", "integral", "none"];
/** End marks after which the dimension line may run on past the extension line (DIMDLE, "Extend beyond ticks"). */
export const TICK_MARKS = new Set(["tick", "oblique", "integral", "none"]);
/**
 * One end mark of size s, its tip at `tip`, `dir` pointing from the tip into the line it ends. Adds strokes (out.segs),
 * outlines (out.arcs) and filled shapes (out.fills: { pts } polygons, { c, r } dots).
 */
function endMark(out, tip, dir, type, s) {
  const w = { x: -dir.y, y: dir.x };
  const P = (a, b) => G.add(tip, G.add(G.mul(dir, a * s), G.mul(w, b * s)));          // a along, b across (× size)
  const poly = (pts) => pts.forEach((p, i) => out.segs.push([p, pts[(i + 1) % pts.length]]));
  const circle = (c, r) => out.arcs.push({ c, r, a0: 0, a1: G.TAU });
  const tri = [tip, P(1, 1 / 6), P(1, -1 / 6)];                                          // closed arrows: 1/3 as wide as long
  const box = [P(-0.25, -0.25), P(0.25, -0.25), P(0.25, 0.25), P(-0.25, 0.25)];
  const datum = [P(0, 0.5), P(0.866, 0), P(0, -0.5)];
  switch (type) {
    case "none": return;
    case "tick": case "oblique": {
      const t = G.normalize({ x: dir.x - dir.y, y: dir.y + dir.x });                   // dir turned 45°
      out.segs.push([G.add(tip, G.mul(t, -s / 2)), G.add(tip, G.mul(t, s / 2))]);
      return;
    }
    case "dot": out.fills.push({ c: tip, r: s * 0.2 }); return;
    case "dotsmall": out.fills.push({ c: tip, r: s * 0.125 }); return;
    case "dotblank": circle(tip, s * 0.2); return;
    case "dotsmallblank": circle(tip, s * 0.125); return;
    case "open": out.segs.push([tip, P(1, 1 / 6)], [tip, P(1, -1 / 6)]); return;
    case "open30": { const k = Math.tan(Math.PI / 12); out.segs.push([tip, P(1, k)], [tip, P(1, -k)]); return; }
    case "open90": out.segs.push([tip, P(0.5, 0.5)], [tip, P(0.5, -0.5)]); return;
    case "closedblank": poly(tri); return;
    case "closed": poly(tri); out.segs.push([tip, P(1, 0)]); return;
    case "origin": circle(tip, s / 2); return;
    case "origin2": circle(tip, s / 2); circle(tip, s / 4); return;
    case "boxblank": poly(box); return;
    case "boxfilled": poly(box); out.fills.push({ pts: box }); return;
    case "datumblank": poly(datum); return;
    case "datumfilled": poly(datum); out.fills.push({ pts: datum }); return;
    case "integral": {
      const aw = Math.atan2(w.y, w.x);
      out.arcs.push({ c: P(0, 0.5), r: s / 2, a0: G.normAngle(aw + Math.PI), a1: G.normAngle(aw + 1.5 * Math.PI) },
        { c: P(0, -0.5), r: s / 2, a0: G.normAngle(aw), a1: G.normAngle(aw + Math.PI / 2) });
      return;
    }
    default: poly(tri); out.fills.push({ pts: tri });                                    // closed filled
  }
}
/** The strokes, outlines and fills of one end mark (DXF export writes them into the dimension's block). */
export function endMarkGeometry(tip, dir, type, s) { const o = { segs: [], arcs: [], fills: [] }; endMark(o, tip, dir, type, s); return o; }
/** Text that reads left to right along direction rot, placed off x h above the point. */
function readable(p, rot, h, value, off = 0.3) {
  const trot = readableRot(rot);
  const up = { x: -Math.sin(trot), y: Math.cos(trot) };
  return { p: G.add(p, G.mul(up, h * off)), h, rot: trot, value, hAlign: "center", vAlign: "bottom" };
}
function readableRot(rot) {
  let t = G.normAngle(rot);
  if (t > Math.PI / 2 + 1e-9 && t <= (3 * Math.PI) / 2 + 1e-9) t -= Math.PI;
  return G.normAngle(t);
}
/** Horizontal landing + text at the end of a leader line coming from `from` to `at`. */
function landing(segs, from, at, h, value) {
  const right = at.x >= from.x - 1e-9;
  const end = { x: at.x + (right ? h : -h), y: at.y };
  segs.push([at, end]);
  return { p: { x: end.x + (right ? h * 0.3 : -h * 0.3), y: end.y }, h, rot: 0, value, hAlign: right ? "left" : "right", vAlign: "middle" };
}
/** A dimension's own variables (the Dimension Style Manager's), or how dimensions drawn before it look (no dv). */
const DV_DEFAULT = { tad: 1, just: 0, tdir: 0, talign: "aligned", atfit: 3, tmove: 0, tfac: 1, tfill: 0, cen: 0, dle: 0 };
const dimVars = (e) => (e.dv ? { ...DV_DEFAULT, ...e.dv, legacy: false } : { ...DV_DEFAULT, legacy: true });
/**
 * Colour, linetype and lineweight of one part of a dimension (k: dim | ext1 | ext2 | cen | mark | frame | text | leader).
 * color null = the dimension's own; linetype / lineweight null = the dimension's own (then its layer's).
 */
export function dimPartStyle(e, k) {
  const v = e.dv || {};
  const col = (c) => (c && c !== "byblock" ? c : null);
  const color = k === "ext1" || k === "ext2" ? col(v.clre) : k === "frame" || k === "text" ? col(v.clrt) : col(v.clrd);
  const linetype = k === "dim" ? e.linetype ?? null : k === "ext1" ? v.lte1 ?? e.linetype ?? null : k === "ext2" ? v.lte2 ?? e.linetype ?? null : "continuous";
  const lineweight = k === "ext1" || k === "ext2" ? v.lwe ?? e.lineweight ?? null : e.lineweight ?? null;
  return { color, linetype, lineweight };
}
/** Estimated width of one line of dimension text (stacked fractions count narrower). */
function dimTextWidth(value, h, stack, f = 1) {
  // the widest line (an alternate value below is a second line); a tolerance counts at its own height f
  return Math.max(...String(value).split("\n").map((l) => {
    const s = stack ? l.replace(/(\d+)\/(\d+)/g, (m, a, b) => "x".repeat(Math.ceil(Math.max(a.length, b.length) * 0.7))) : l;
    return Math.max(1, dimTextLength(s, f)) * TEXT_CHAR_WIDTH * h;
  }));
}
/** The four corners of a text's box grown by m on every side (frame, background). */
function textRect(t, m) {
  const ux = { x: Math.cos(t.rot), y: Math.sin(t.rot) }, uy = { x: -ux.y, y: ux.x };
  const pts = textBox(t);
  const xs = pts.map((p) => G.dot(G.sub(p, t.p), ux)), ys = pts.map((p) => G.dot(G.sub(p, t.p), uy));
  const [x0, x1, y0, y1] = [Math.min(...xs) - m, Math.max(...xs) + m, Math.min(...ys) - m, Math.max(...ys) + m];
  const at = (x, y) => G.add(t.p, G.add(G.mul(ux, x), G.mul(uy, y)));
  return [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
}
/** Pieces [t0, t1] of a line (parameters along it) less one gap [g0, g1]. */
function cut(intervals, g0, g1) {
  const out = [];
  for (const [a, b] of intervals) {
    if (g1 <= a || g0 >= b) { out.push([a, b]); continue; }
    if (g0 > a) out.push([a, g0]);
    if (g1 < b) out.push([g1, b]);
  }
  return out;
}

/** The lengths among a dimension's variables (scaled with it). */
const DV_LENGTH_KEYS = ["dle", "fxl", "cen", "gap"];
const DV_COLOR = (c) => c === null || c === "byblock" || (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c));
const DV_RULES = {
  arrow2: (v) => ARROW_TYPES.includes(v), clrd: DV_COLOR, clre: DV_COLOR, clrt: DV_COLOR, tfillc: DV_COLOR,
  dle: (v) => fin(v) && v >= 0, fxl: (v) => fin(v) && v >= 0, gap: (v) => fin(v) && v >= 0, cen: fin, tfac: (v) => fin(v) && v > 0 && v <= 10,
  lte1: (v) => LINETYPES.includes(v), lte2: (v) => LINETYPES.includes(v), lwe: (v) => LINEWEIGHTS.includes(v),
  tad: (v) => Number.isInteger(v) && v >= 0 && v <= 4, just: (v) => Number.isInteger(v) && v >= 0 && v <= 4, tdir: (v) => v === 0 || v === 1,
  atfit: (v) => Number.isInteger(v) && v >= 0 && v <= 3, tmove: (v) => Number.isInteger(v) && v >= 0 && v <= 2, tfill: (v) => Number.isInteger(v) && v >= 0 && v <= 2,
  talign: (v) => ["horizontal", "aligned", "iso"].includes(v), afmt: validAngleFormat, tol: validTolerance, alt: validAltUnits,
  sd1: (v) => typeof v === "boolean", sd2: (v) => typeof v === "boolean", se1: (v) => typeof v === "boolean", se2: (v) => typeof v === "boolean",
  frame: (v) => typeof v === "boolean", tix: (v) => typeof v === "boolean", soxd: (v) => typeof v === "boolean", tofl: (v) => typeof v === "boolean",
};
/** A dimension's own variables (dv): every key known and every value of its kind. */
export function validDimVars(dv) {
  if (!dv || typeof dv !== "object" || Array.isArray(dv)) return false;
  return Object.entries(dv).every(([k, v]) => DV_RULES[k] && DV_RULES[k](v));
}
/** Pieces [t0, t1] joined where they touch or overlap. */
function merge(intervals) {
  const out = [];
  for (const [a, b] of [...intervals].sort((x, y) => x[0] - y[0])) {
    if (out.length && a <= out[out.length - 1][1] + 1e-9) out[out.length - 1][1] = Math.max(out[out.length - 1][1], b);
    else out.push([a, b]);
  }
  return out;
}
/** Text on a dimension line from a to b (radius / diameter inside the circle), placed as the style says. */
function lineText(P, V, a, b, h, gapT, value) {
  const mid = G.mid(a, b), ang = G.angleOf(a, b);
  if (V.legacy) return readable(mid, ang, h, value);
  let rt = V.talign === "horizontal" ? 0 : readableRot(ang);
  if (V.tdir === 1) rt = G.normAngle(rt + Math.PI);
  const flat = Math.abs(Math.sin(ang)) < 1e-6;
  if (V.tad === 0 || (V.talign === "horizontal" && !flat)) {
    // centred on the line: the line stops either side of the text
    const tw = dimTextWidth(value, h, false, V.tfac), half = (Math.abs(tw * Math.cos(rt - ang)) + Math.abs(h * Math.sin(rt - ang))) / 2 + gapT;
    const u = G.normalize(G.sub(b, a)), L = G.dist(a, b);
    const i = P.dim.segs.findIndex(([p, q]) => p === a && q === b);
    if (i >= 0) {
      P.dim.segs.splice(i, 1);
      if (L / 2 - half > 1e-9) P.dim.segs.push([a, G.add(a, G.mul(u, L / 2 - half))], [G.add(a, G.mul(u, L / 2 + half)), b]);
    }
    return { p: mid, h, rot: rt, value, hAlign: "center", vAlign: "middle" };
  }
  const up = { x: -Math.sin(rt), y: Math.cos(rt) }, above = V.tad !== 4;
  return { p: G.add(mid, G.mul(up, above ? gapT : -gapT)), h, rot: rt, value, hAlign: "center", vAlign: above ? "bottom" : "top" };
}

/**
 * Everything drawn for a dimension. Linear: measured along `rot` (0 = horizontal, 90° = vertical). Aligned: along p1 -> p2.
 * Returns {
 *   parts: [{ k: dim | ext1 | ext2 | cen | leader | mark | frame, segs, arcs }]  (style per part: dimPartStyle)
 *   fills: [{ pts } | { c, r }]          filled end marks (in the dimension line's colour)
 *   text (stack: fractions stacked), textFill: null | { pts, mode: 1 background | 2 colour, color }
 *   marks: [{ tip, dir, type, s }]      the end marks (endMarkGeometry draws one)
 *   segments, lineCount, arcs            the same strokes in one list (lines first, then marks; filled dots as arcs a0 = a1)
 *   len (mm, or radians for angular), measure (the value as text), d1, d2, rot
 * }
 * Dimensions with dimension variables (dv) follow the style rules: arrowheads, text placement (DIMTAD, DIMJUST, DIMGAP,
 * alignment, view direction), fit (DIMATFIT, DIMTIX, DIMSOXD, DIMTMOVE, DIMTOFL), suppressed lines, DIMDLE, DIMFXL,
 * centre marks, frame and background. Without dv a dimension is drawn as before the Dimension Style Manager existed.
 */
export function dimGeometry(e, units) {
  const V = dimVars(e);
  const h = e.h, exo = e.exo >= 0 ? e.exo : h * 0.25, over = e.exe >= 0 ? e.exe : h * 0.5, ah = e.as > 0 ? e.as : h;   // DIMEXO / DIMEXE
  const gapT = V.gap >= 0 ? V.gap : h * 0.3;                                                                       // DIMGAP
  const a1t = e.arrow || "arrow", a2t = V.arrow2 || a1t;
  const P = { dim: { segs: [], arcs: [] }, ext1: { segs: [], arcs: [] }, ext2: { segs: [], arcs: [] }, cen: { segs: [], arcs: [] },
    leader: { segs: [], arcs: [] }, mark: { segs: [], arcs: [], fills: [] }, frame: { segs: [], arcs: [] } };
  const marks = [];                                                                   // { tip, dir, type, s } for DXF export
  const mark = (tip, dir, type) => { if (type !== "none") marks.push({ tip, dir, type, s: ah }); endMark(P.mark, tip, dir, type, ah); };
  const stack = e.fmt?.stack ? (V.tfac !== 1 ? { tfac: V.tfac } : true) : e.fmt?.diag ? { diag: true, ...(V.tfac !== 1 ? { tfac: V.tfac } : {}) } : null;
  const styleText = (t) => (t ? { ...t, ...(stack ? { stack } : {}), ...(e.style ? { style: e.style } : {}) } : t);
  const done = (g) => {
    const text = styleText(g.text);
    if (text && hasStack(text.value)) {
      // a tolerance: drawn at DIMTFAC × the height, placed by DIMTOLJ; text above / below the line moves off it by
      // what the stack reaches beyond the value (as AutoCAD measures the gap from the whole text)
      const f = V.tfac > 0 ? V.tfac : 1, j = V.tol?.j ?? 1;
      text.tol = { f, j, aln: V.tol?.aln ?? 0 };
      const r = tolReach(text.value, f, j), up = { x: -Math.sin(text.rot), y: Math.cos(text.rot) };
      if (text.vAlign === "bottom" && r.below > 0.2) text.p = G.add(text.p, G.mul(up, (r.below - 0.2) * text.h));
      if (text.vAlign === "top" && r.above > 0.2) text.p = G.add(text.p, G.mul(up, -(r.above - 0.2) * text.h));
    }
    let textFill = null;
    if (text && !V.legacy) {
      if (V.frame) { const r = textRect(text, gapT * 0.5); r.forEach((p, i) => P.frame.segs.push([p, r[(i + 1) % 4]])); }
      if (V.tfill === 1 || V.tfill === 2) textFill = { pts: textRect(text, gapT * 0.5), mode: V.tfill, color: V.tfill === 2 ? V.tfillc || null : null };
    }
    const parts = ["dim", "ext1", "ext2", "cen", "leader", "mark", "frame"].map((k) => ({ k, segs: P[k].segs, arcs: P[k].arcs })).filter((p) => p.segs.length || p.arcs.length);
    const lines = parts.filter((p) => p.k !== "mark" && p.k !== "frame");
    const solid = parts.filter((p) => p.k === "mark" || p.k === "frame");
    const segments = [...lines.flatMap((p) => p.segs), ...solid.flatMap((p) => p.segs)];
    const arcs = [...parts.flatMap((p) => p.arcs), ...P.mark.fills.filter((f) => f.c).map((f) => ({ c: f.c, r: f.r, a0: 0, a1: 0 }))];
    return { ...g, parts, fills: P.mark.fills, marks, text, textFill, segments, lineCount: lines.reduce((n, p) => n + p.segs.length, 0), arcs };
  };
  if (e.kind === "radius" || e.kind === "diameter") {
    const c = e.kind === "radius" ? e.p1 : G.mid(e.p1, e.p2);
    const r = e.kind === "radius" ? G.dist(e.p1, e.p2) : G.dist(e.p1, e.p2) / 2;
    const toward = G.dist(c, e.at) > 1e-9 ? e.at : e.p2;
    const u = G.normalize(G.sub(toward, c));
    const q = G.add(c, G.mul(u, r));
    const { measure, value } = dimTexts(e, V, e.kind === "radius" ? r : 2 * r, units, e.kind === "radius" ? "R" : "Ø");
    const outside = G.dist(c, e.at) > r + 1e-9;
    let text;
    const inside = (from, to) => lineText(P, V, from, to, h, gapT, value);
    if (e.kind === "diameter") {
      const q0 = G.add(c, G.mul(u, -r));
      P.dim.segs.push([q0, q]);
      mark(q0, u, a1t);
      mark(q, G.mul(u, -1), a2t);
      if (outside) { P.dim.segs.push([q, e.at]); text = landing(P.dim.segs, q, e.at, h, value); }
      else text = inside(q0, q);
    } else if (outside) {
      P.dim.segs.push([q, e.at]);
      mark(q, u, a1t);
      text = landing(P.dim.segs, q, e.at, h, value);
    } else {
      P.dim.segs.push([c, q]);
      mark(q, G.mul(u, -1), a1t);
      text = inside(c, q);
    }
    // centre mark (DIMCEN): drawn when the dimension line is outside the circle, as AutoCAD
    if (V.cen && outside) {
      const m = Math.abs(V.cen), X = { x: 1, y: 0 }, Y = { x: 0, y: 1 };
      for (const d of [X, Y]) P.cen.segs.push([G.add(c, G.mul(d, -m)), G.add(c, G.mul(d, m))]);
      if (V.cen < 0 && r > 2 * m) for (const d of [X, Y, G.mul(X, -1), G.mul(Y, -1)]) P.cen.segs.push([G.add(c, G.mul(d, 2 * m)), G.add(c, G.mul(d, r + m))]);
    }
    return done({ text, len: e.kind === "radius" ? r : 2 * r, measure, d1: c, d2: q, rot: G.angleOf(c, q) });
  }
  if (e.kind === "angular") {
    const a1 = G.angleOf(e.c, e.p1), a2 = G.angleOf(e.c, e.p2), aa = G.angleOf(e.c, e.at);
    const [s0, s1] = G.angleInArc(G.normAngle(aa), G.normAngle(a1), G.normAngle(a2)) ? [a1, a2] : [a2, a1];
    const R = Math.max(G.dist(e.c, e.at), 1e-9);
    const sweep = G.ccwSweep(s0, s1);
    [[s0 === a1 ? e.p1 : e.p2, s0], [s1 === a2 ? e.p2 : e.p1, s1]].forEach(([Pt, a], i) => {
      if (V[`se${i + 1}`]) return;
      const u = { x: Math.cos(a), y: Math.sin(a) }, dP = G.dist(e.c, Pt), part = i ? P.ext2 : P.ext1;
      if (dP < R - exo) part.segs.push([G.add(e.c, G.mul(u, dP + exo)), G.add(e.c, G.mul(u, R + over))]);
      else if (dP > R + exo) part.segs.push([G.add(e.c, G.mul(u, dP - exo)), G.add(e.c, G.mul(u, Math.max(0, R - over)))]);
    });
    P.dim.arcs.push({ c: e.c, r: R, a0: G.normAngle(s0), a1: G.normAngle(s1) });
    const A0 = G.arcPoint(e.c, R, s0), A1 = G.arcPoint(e.c, R, s1);
    if (R * sweep > 2.5 * ah) {
      mark(A0, { x: -Math.sin(s0), y: Math.cos(s0) }, a1t);
      mark(A1, { x: Math.sin(s1), y: -Math.cos(s1) }, a2t);
    }
    const m = s0 + sweep / 2;
    const measure = V.afmt ? formatDimAngle(sweep, V.afmt) : angleText(sweep, units);
    // a tolerance in degrees (AutoCAD writes no alternate value on angles)
    const value = V.tol ? composeDimText({ n: (sweep * 180) / Math.PI, core: measure, tol: V.tol, override: e.text || null,
      base: { kind: "dec", unit: "mm", prec: V.afmt?.prec ?? units?.anglePrecision ?? 2, trim: true, mark: "°" } }) : dimTextOf(e, measure);
    const t = readable(G.arcPoint(e.c, R, m), m - Math.PI / 2, h, value, 0);
    // keep the text outside the arc whichever way it reads
    const out = { x: Math.cos(m), y: Math.sin(m) };
    t.p = G.add(G.arcPoint(e.c, R, m), G.mul(out, h * 0.3));
    const up = { x: -Math.sin(t.rot), y: Math.cos(t.rot) };
    t.vAlign = G.dot(up, out) >= 0 ? "bottom" : "top";
    if (V.talign === "horizontal") t.rot = 0;
    if (V.tdir === 1) t.rot = G.normAngle(t.rot + Math.PI);
    return done({ text: t, len: sweep, measure, d1: A0, d2: A1, rot: m });
  }
  // ---------------------------------------------------------------- linear and aligned
  const rot = e.kind === "aligned" ? G.angleOf(e.p1, e.p2) : e.rot || 0;
  const d = { x: Math.cos(rot), y: Math.sin(rot) }, n = { x: -d.y, y: d.x };
  const d1 = G.add(e.p1, G.mul(n, G.dot(G.sub(e.at, e.p1), n)));
  const d2 = G.add(e.p2, G.mul(n, G.dot(G.sub(e.at, e.p2), n)));
  const len = Math.abs(G.dot(G.sub(e.p2, e.p1), d));
  // extension lines (DIMSE1/2 suppress them; DIMFXL gives them a fixed length from the dimension line)
  [[e.p1, d1], [e.p2, d2]].forEach(([p, q], i) => {
    if (V[`se${i + 1}`]) return;
    const v = G.sub(q, p), L = G.len(v);
    if (!(L > exo)) return;
    const u = G.mul(v, 1 / L), s0 = V.fxl >= 0 ? Math.max(exo, L - V.fxl) : exo;
    (i ? P.ext2 : P.ext1).segs.push([G.add(p, G.mul(u, s0)), G.add(q, G.mul(u, over))]);
  });
  const { measure, value } = dimTexts(e, V, len, units);
  const D = G.dist(d1, d2);
  const u = D > 1e-9 ? G.normalize(G.sub(d2, d1)) : d;
  const at = (t) => G.add(d1, G.mul(u, t));
  const ru = Math.atan2(u.y, u.x);
  const tw = dimTextWidth(value, h, !!stack, V.tfac);
  const flatDim = Math.abs(Math.sin(ru)) < 1e-6;
  // text direction: aligned with the dimension line, horizontal, or ISO (aligned inside, horizontal outside)
  const horizFor = (inside) => !V.legacy && (V.talign === "horizontal" || (V.talign === "iso" && !inside));
  const rotFor = (inside) => {
    const r0 = horizFor(inside) ? 0 : readableRot(ru);
    return V.tdir === 1 ? G.normAngle(r0 + Math.PI) : r0;
  };
  const along = (rt) => Math.abs(tw * Math.cos(rt - ru)) + Math.abs(h * Math.sin(rt - ru));       // the text's extent along the line
  // ticks (and no mark) sit on the extension lines and take no room: only arrowheads and dots ever move outside
  const space = (t) => (t === "none" || t === "tick" || t === "oblique" ? 0 : ah);
  const manual = !V.legacy && e.tp && finPt(e.tp);
  // fit (DIMATFIT, DIMTIX, DIMSOXD): what goes outside the extension lines when the text and the arrows do not both fit
  let textIn = true, arrowsIn = true;
  if (!V.legacy && !manual && V.just <= 2) {
    const need = along(rotFor(true)) + 2 * gapT, arrowsNeed = space(a1t) + space(a2t);
    const both = D >= need + arrowsNeed - 1e-9, textFits = D >= need - 1e-9, arrowsFit = D >= arrowsNeed - 1e-9;
    if (!both) {
      if (V.atfit === 0) { textIn = false; arrowsIn = false; }
      else if (V.atfit === 1) { arrowsIn = false; textIn = textFits; }
      else if (V.atfit === 2) { textIn = false; arrowsIn = arrowsFit; }
      else if (textFits) arrowsIn = false;
      else if (arrowsFit) textIn = false;
      else { textIn = false; arrowsIn = false; }
      if (V.tix) { textIn = true; arrowsIn = false; }
      if (!arrowsNeed) arrowsIn = true;
    }
  }
  if (manual) { const t = G.dot(G.sub(e.tp, d1), u); textIn = t >= 0 && t <= D; }
  const rotT = rotFor(textIn), alongT = along(rotT);
  const up = { x: -Math.sin(rotT), y: Math.cos(rotT) };
  // the dimension line, as pieces along it (t from d1)
  const stub = 2 * ah;
  let line = arrowsIn ? [[0, D]] : V.tofl ? [[-stub, D + stub]] : [[-stub, 0], [D, D + stub]];
  if (arrowsIn && V.dle > 0) line = [[TICK_MARKS.has(a1t) ? -V.dle : 0, TICK_MARKS.has(a2t) ? D + V.dle : D]];
  let text, brk = null;
  if (!V.legacy && (V.just === 3 || V.just === 4)) {
    // over an extension line: along it, past the dimension line
    const i = V.just - 2, p = i === 1 ? e.p1 : e.p2, q = i === 1 ? d1 : d2;
    const ue = G.dist(p, q) > 1e-9 ? G.normalize(G.sub(q, p)) : n;
    const re = readableRot(Math.atan2(ue.y, ue.x)), rt = V.tdir === 1 ? G.normAngle(re + Math.PI) : re;
    const upE = { x: -Math.sin(rt), y: Math.cos(rt) };
    const out = G.dot(upE, i === 1 ? G.mul(u, -1) : u) >= 0 ? 1 : -1;                       // on the outer side of that line
    const c = G.add(q, G.mul(ue, over + gapT + tw / 2));
    text = { p: G.add(c, G.mul(upE, out * gapT)), h, rot: rt, value, hAlign: "center", vAlign: out > 0 ? "bottom" : "top" };
  } else if (!V.legacy && !textIn && !manual && V.tmove > 0) {
    // over the dimension line (DIMTMOVE 1 with a leader, 2 without), past the second extension line
    const t = D + (arrowsIn ? 0 : stub) + gapT + alongT / 2;
    const base = G.add(at(t), G.mul(up, h * 1.2 + gapT));
    text = { p: base, h, rot: rotT, value, hAlign: "center", vAlign: "bottom" };
    if (V.tmove === 1) {
      const end = G.add(at(t - alongT / 2 - gapT), G.mul(up, h * 1.2 + gapT + h / 2));
      P.leader.segs.push([at(D / 2), end]);
    }
  } else {
    let t;
    if (manual) t = G.dot(G.sub(e.tp, d1), u);
    else if (!textIn) t = D + (arrowsIn ? 0 : stub) + gapT + alongT / 2;                  // beside the line, past ext line 2
    else if (V.just === 1) t = 2 * ah + gapT + alongT / 2;
    else if (V.just === 2) t = D - (2 * ah + gapT + alongT / 2);
    else t = D / 2;
    const B = at(t);
    // centred on the line (DIMTAD 0), and horizontal text on a sloping or vertical line, break the line around the text
    const centred = !V.legacy && (V.tad === 0 || (horizFor(textIn) && !flatDim));
    if (V.legacy) text = readable(B, rot, h, value);
    else if (value.includes("\n") && !centred) {
      // the alternate value below the primary one: the value over the line, the alternate value under it (as AutoCAD),
      // each clear of the line by the gap, tolerance stacks included: the two lines are spaced to fit (ls, × the height)
      const [l1, l2] = value.split("\n");
      const f = V.tfac > 0 ? V.tfac : 1, j = V.tol?.j ?? 1;
      const b1 = Math.max(0.2, tolReach(l1, f, j).below), a2 = tolReach(l2, f, j).above;
      text = { p: G.add(B, G.mul(up, gapT + b1 * h)), h, rot: rotT, value, hAlign: "center", vAlign: "baseline", ls: (2 * gapT) / h + b1 + a2 + 0.718 };
    } else if (centred) {
      text = { p: B, h, rot: rotT, value, hAlign: "center", vAlign: "middle" };
      brk = [t - alongT / 2 - gapT, t + alongT / 2 + gapT];
    } else {
      let above = V.tad !== 4;
      if (V.tad === 2) { const side = G.dot(G.sub(e.at, e.p1), n) >= 0 ? 1 : -1; above = G.dot(up, G.mul(n, side)) >= 0; }
      text = { p: G.add(B, G.mul(up, above ? gapT : -gapT)), h, rot: rotT, value, hAlign: "center", vAlign: above ? "bottom" : "top" };
    }
    // text outside the extension lines: the dimension line runs on to it (under it, or up to it when centred)
    if (!V.legacy && t > D) line.push([D, brk ? brk[0] : t + alongT / 2]);
    if (!V.legacy && t < 0) line.push([brk ? brk[1] : t - alongT / 2, 0]);
  }
  line = merge(line);
  if (brk) line = cut(line, brk[0], brk[1]);
  if (V.sd1) line = cut(line, -Infinity, D / 2);
  if (V.sd2) line = cut(line, D / 2, Infinity);
  for (const [a, b] of line) if (b - a > 1e-9) P.dim.segs.push([at(a), at(b)]);
  if (D > 1e-9 && !(V.soxd && !arrowsIn)) {
    if (!V.sd1) mark(d1, arrowsIn ? u : G.mul(u, -1), a1t);
    if (!V.sd2) mark(d2, arrowsIn ? G.mul(u, -1) : u, a2t);
  }
  return done({ rot, d1, d2, len, measure, text, fit: { textIn, arrowsIn } });
}
/** Arcs as short segments (for picking and window selection). */
export function arcSegs(a, n = 48) {
  const sw = G.ccwSweep(a.a0, a.a1) || G.TAU, out = [];
  let prev = G.arcPoint(a.c, a.r, a.a0);
  for (let i = 1; i <= n; i++) { const q = G.arcPoint(a.c, a.r, a.a0 + (sw * i) / n); out.push([prev, q]); prev = q; }
  return out;
}
const dimSegs = (g) => [...g.segments, ...g.arcs.flatMap((a) => arcSegs(a))];
const dimPieces = (e) => dimSegs(dimGeometry(e)).map(([a, b]) => ({ k: "seg", a, b }));

// ---- leaders
/**
 * A curved leader (AutoCAD's "spline" leader): a smooth curve through the points that leaves the arrow along the first
 * chord and arrives level with the landing (towards the text side), sampled finely. Cubic Hermite pieces.
 */
function leaderCurve(pts, hasText) {
  const n = pts.length, last = pts[n - 1], prev = pts[n - 2];
  const tan = pts.map((p, i) => {
    if (i === 0) return G.sub(pts[1], pts[0]);
    if (i < n - 1) return G.mul(G.sub(pts[i + 1], pts[i - 1]), 0.5);
    const L = G.dist(prev, last);
    return hasText ? { x: (last.x >= prev.x - 1e-9 ? 1 : -1) * L, y: 0 } : G.sub(last, prev);
  });
  const segs = [];
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1], b = pts[i], ta = tan[i - 1], tb = tan[i];
    let q = a;
    for (let k = 1; k <= 16; k++) {
      const t = k / 16, t2 = t * t, t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
      const p = { x: h00 * a.x + h10 * ta.x + h01 * b.x + h11 * tb.x, y: h00 * a.y + h10 * ta.y + h01 * b.y + h11 * tb.y };
      segs.push([q, p]); q = p;
    }
  }
  return { segs, start: tan[0] };
}
export function leaderGeometry(e) {
  const segs = [];
  if (e.spline && e.pts.length >= 2) segs.push(...leaderCurve(e.pts, !!e.text).segs);
  else for (let i = 1; i < e.pts.length; i++) segs.push([e.pts[i - 1], e.pts[i]]);
  const u = G.normalize(G.sub(e.pts[1], e.pts[0]));
  arrow(segs, e.pts[0], u, e.h, e.h * 0.35);
  const last = e.pts[e.pts.length - 1], prev = e.pts[e.pts.length - 2];
  const text = e.text ? landing(segs, prev, last, e.h, e.text) : null;
  return { segments: segs, text: text && e.style ? { ...text, style: e.style } : text };
}
const leaderPieces = (e) => leaderGeometry(e).segments.map(([a, b]) => ({ k: "seg", a, b }));
const segsTouchRect = (segs, r) => segs.some(([a, b]) => G.segmentIntersectsRect(a, b, r));
const ptsSegs = (pts) => { const o = []; for (let i = 1; i < pts.length; i++) o.push([pts[i - 1], pts[i]]); return o; };
const loopSegs = (loops) => loops.flatMap((L) => L.map((p, i) => [p, L[(i + 1) % L.length]]));
const hatchCenter = (e) => { const b = G.bboxOf(e.loops.flat()); return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }; };

const T = {
  line: {
    label: "Line",
    bbox: (e) => G.bboxOf([e.a, e.b]),
    insideRect: (e, r) => G.bboxContainsPoint(r, e.a) && G.bboxContainsPoint(r, e.b),
    touchesRect: (e, r) => G.segmentIntersectsRect(e.a, e.b, r),
    snaps: (e) => [{ type: "endpoint", point: e.a }, { type: "endpoint", point: e.b }, { type: "midpoint", point: G.mid(e.a, e.b) }],
    grips: (e) => [e.a, G.mid(e.a, e.b), e.b],
    moveGrip: (e, i, p) => {
      if (i === 0) return { ...e, a: cp(p) };
      if (i === 2) return { ...e, b: cp(p) };
      const m = G.mid(e.a, e.b), d = G.sub(p, m);
      return { ...e, a: G.add(e.a, d), b: G.add(e.b, d) };
    },
    transform: (e, m) => ({ ...e, a: G.mApply(m, e.a), b: G.mApply(m, e.b) }),
    length: (e) => G.dist(e.a, e.b),
    valid: (e) => finPt(e.a) && finPt(e.b) && G.dist(e.a, e.b) >= G.TOL.zeroLength,
  },
  polyline: {
    label: "Polyline",
    bbox: (e) => {
      const b = hasBulge(e) ? pieces(e).reduce((bb, s) => G.bboxUnion(bb, s.k === "seg" ? G.bboxOf([s.a, s.b]) : G.arcBBox(s.c, s.r, s.a0, s.a1)), null) : G.bboxOf(e.pts);
      const h = e.w > 0 ? e.w / 2 : 0;                                    // a wide polyline reaches half its width further
      return h ? { minX: b.minX - h, minY: b.minY - h, maxX: b.maxX + h, maxY: b.maxY + h } : b;
    },
    insideRect: (e, r) => G.bboxContains(r, T.polyline.bbox(e)),
    touchesRect: (e, r) => pieces(e).some((s) => (s.k === "seg" ? G.segmentIntersectsRect(s.a, s.b, r) : G.arcIntersectsRect(s.c, s.r, s.a0, s.a1, r))),
    snaps: (e) => [
      ...e.pts.map((p) => ({ type: "endpoint", point: p })),
      ...pieces(e).flatMap((s) => (s.k === "seg" ? [{ type: "midpoint", point: G.mid(s.a, s.b) }]
        : [{ type: "midpoint", point: G.arcPoint(s.c, s.r, s.a0 + G.ccwSweep(s.a0, s.a1) / 2) }, { type: "center", point: s.c }])),
    ],
    grips: (e) => e.pts,
    moveGrip: (e, i, p) => ({ ...e, pts: e.pts.map((q, k) => (k === i ? cp(p) : q)) }),
    // mirroring turns every arc segment the other way
    transform: (e, m) => ({ ...e, pts: e.pts.map((p) => G.mApply(m, p)), ...(e.b ? { b: G.mDet(m) < 0 ? e.b.map((x) => -x) : [...e.b] } : {}), ...(e.w > 0 ? { w: e.w * G.mUniformScale(m) } : {}),
      // the corners a Fit / Spline curve was made from (PEDIT Decurve) move with it
      ...(e.frame ? { frame: { ...e.frame, pts: e.frame.pts.map((p) => G.mApply(m, p)), ...(e.frame.b ? { b: G.mDet(m) < 0 ? e.frame.b.map((x) => -x) : [...e.frame.b] } : {}) } } : {}) }),
    length: (e) => (hasBulge(e) ? pieces(e).reduce((L, s) => L + (s.k === "seg" ? G.dist(s.a, s.b) : s.r * G.ccwSweep(s.a0, s.a1)), 0) : G.polylineLength(e.pts, e.closed)),
    area: (e) => {
      if (!e.closed || e.pts.length < 2 || (e.pts.length < 3 && !hasBulge(e))) return null;
      let a = G.signedArea(e.pts);
      for (const s of pieces(e)) if (s.k === "arc") a += Math.sign(s.bulge) * G.segmentArea(s.r, G.ccwSweep(s.a0, s.a1));
      return Math.abs(a);
    },
    valid: (e) => Array.isArray(e.pts) && e.pts.length >= 2 && e.pts.length <= 100000 && e.pts.every(finPt) && G.polylineLength(e.pts) >= G.TOL.zeroLength
      && (e.fill === undefined || typeof e.fill === "boolean") && (e.w === undefined || (fin(e.w) && e.w >= 0))
      && (e.b === undefined || (Array.isArray(e.b) && e.b.length === e.pts.length && e.b.every((x) => fin(x) && Math.abs(x) <= 1e6)))
      && (e.frame === undefined || validFrame(e.frame)),
  },
  circle: {
    label: "Circle",
    bbox: (e) => ({ minX: e.c.x - e.r, minY: e.c.y - e.r, maxX: e.c.x + e.r, maxY: e.c.y + e.r }),
    insideRect: (e, r) => G.bboxContains(r, T.circle.bbox(e)),
    touchesRect: (e, r) => G.arcIntersectsRect(e.c, e.r, null, null, r),
    snaps: (e) => [
      { type: "center", point: e.c },
      ...[0, 1, 2, 3].map((q) => ({ type: "quadrant", point: G.arcPoint(e.c, e.r, (q * Math.PI) / 2) })),
    ],
    grips: (e) => [e.c, ...[0, 1, 2, 3].map((q) => G.arcPoint(e.c, e.r, (q * Math.PI) / 2))],
    moveGrip: (e, i, p) => (i === 0 ? { ...e, c: cp(p) } : { ...e, r: Math.max(G.TOL.zeroLength, G.dist(e.c, p)) }),
    transform: (e, m) => ({ ...e, c: G.mApply(m, e.c), r: e.r * G.mUniformScale(m) }),
    length: (e) => G.circumference(e.r),
    area: (e) => G.circleArea(e.r),
    valid: (e) => finPt(e.c) && fin(e.r) && e.r >= G.TOL.zeroLength,
  },
  arc: {
    label: "Arc",
    bbox: (e) => G.arcBBox(e.c, e.r, e.a0, e.a1),
    insideRect: (e, r) => G.bboxContains(r, G.arcBBox(e.c, e.r, e.a0, e.a1)),
    touchesRect: (e, r) => G.arcIntersectsRect(e.c, e.r, e.a0, e.a1, r),
    snaps: (e) => {
      const out = [
        { type: "endpoint", point: G.arcPoint(e.c, e.r, e.a0) },
        { type: "endpoint", point: G.arcPoint(e.c, e.r, e.a1) },
        { type: "midpoint", point: G.arcPoint(e.c, e.r, arcMidAngle(e)) },
        { type: "center", point: e.c },
      ];
      for (let q = 0; q < 4; q++) { const a = (q * Math.PI) / 2; if (G.angleInArc(a, e.a0, e.a1)) out.push({ type: "quadrant", point: G.arcPoint(e.c, e.r, a) }); }
      return out;
    },
    grips: (e) => [G.arcPoint(e.c, e.r, e.a0), G.arcPoint(e.c, e.r, arcMidAngle(e)), G.arcPoint(e.c, e.r, e.a1), e.c],
    moveGrip: (e, i, p) => {
      if (i === 3) return { ...e, c: cp(p) };
      const pts = [G.arcPoint(e.c, e.r, e.a0), G.arcPoint(e.c, e.r, arcMidAngle(e)), G.arcPoint(e.c, e.r, e.a1)];
      pts[i] = cp(p);
      const a = G.arcFrom3(pts[0], pts[1], pts[2]);
      return a ? { ...e, ...a } : e;
    },
    transform: (e, m) => {
      const s = G.mApply(m, G.arcPoint(e.c, e.r, e.a0)), t = G.mApply(m, G.arcPoint(e.c, e.r, e.a1));
      const c = G.mApply(m, e.c);
      const flip = G.mDet(m) < 0;
      const a0 = G.normAngle(G.angleOf(c, flip ? t : s)), a1 = G.normAngle(G.angleOf(c, flip ? s : t));
      return { ...e, c, r: e.r * G.mUniformScale(m), a0, a1 };
    },
    length: (e) => G.arcLength(e.r, e.a0, e.a1),
    valid: (e) => finPt(e.c) && fin(e.r) && e.r >= G.TOL.zeroLength && fin(e.a0) && fin(e.a1),
  },
  text: {
    label: "Text",
    bbox: (e) => G.bboxOf(textBox(e)),
    insideRect: (e, r) => textBox(e).every((p) => G.bboxContainsPoint(r, p)),
    touchesRect: (e, r) => textBox(e).some((p) => G.bboxContainsPoint(r, p)) || textPieces(e).some((s) => G.segmentIntersectsRect(s.a, s.b, r)),
    snaps: (e) => [{ type: "insertion", point: e.p }],
    grips: (e) => [e.p],
    moveGrip: (e, i, p) => ({ ...e, p: cp(p) }),
    transform: (e, m) => {
      // text stays readable when mirrored (like AutoCAD's MIRRTEXT = 0): only its position and direction follow
      const dir = G.mApply(m, G.add(e.p, { x: Math.cos(e.rot || 0), y: Math.sin(e.rot || 0) }));
      const p = G.mApply(m, e.p);
      let rot = G.angleOf(p, dir);
      if (G.mDet(m) < 0) rot += Math.PI;
      const k = G.mUniformScale(m);
      return { ...e, p, rot: G.normAngle(rot), h: e.h * k, ...(e.width > 0 ? { width: e.width * k } : {}) };
    },
    length: () => 0,
    valid: (e) => finPt(e.p) && fin(e.h) && e.h > 0 && fin(e.rot ?? 0) && typeof e.value === "string" && e.value.length > 0 && e.value.length <= 20000
      && (e.wf === undefined || (fin(e.wf) && e.wf > 0)) && (e.width === undefined || (fin(e.width) && e.width > 0)),
  },
  dim: {
    label: "Dimension",
    bbox: (e) => { const g = dimGeometry(e); return G.bboxOf([...dimSegs(g).flat(), ...textBox(g.text)]); },
    insideRect: (e, r) => { const g = dimGeometry(e); return [...dimSegs(g).flat(), ...textBox(g.text)].every((p) => G.bboxContainsPoint(r, p)); },
    touchesRect: (e, r) => dimPieces(e).some((s) => G.segmentIntersectsRect(s.a, s.b, r)),
    snaps: (e) => { const g = dimGeometry(e); return [{ type: "endpoint", point: g.d1 }, { type: "endpoint", point: g.d2 }, ...(e.kind === "angular" ? [] : [{ type: "midpoint", point: G.mid(g.d1, g.d2) }])]; },
    // linear, aligned: the fourth grip is the text (AutoCAD's text grip): dragged, the text stays where it is put (tp)
    grips: (e) => (e.kind === "angular" ? [e.p1, e.p2, e.at, e.c] : e.kind === "radius" || e.kind === "diameter" ? [e.p1, e.p2, e.at]
      : [e.p1, e.p2, e.at, dimGeometry(e).text?.p || e.at]),
    // dragging a measured point detaches it from the object it followed
    moveGrip: (e, i, p) => {
      if (i === 3 && e.kind !== "angular") return { ...e, tp: cp(p), dv: e.dv || {} };
      const key = ["p1", "p2", "at", "c"][i];
      const out = { ...e, [key]: cp(p) };
      if (e.assoc?.[key]) { out.assoc = { ...e.assoc }; delete out.assoc[key]; if (!Object.keys(out.assoc).length) delete out.assoc; }
      return out;
    },
    transform: (e, m) => {
      const out = { ...e, p1: G.mApply(m, e.p1), p2: G.mApply(m, e.p2), at: G.mApply(m, e.at), h: e.h * G.mUniformScale(m) };
      if (e.as > 0) out.as = e.as * G.mUniformScale(m);
      if (e.exe >= 0) out.exe = e.exe * G.mUniformScale(m);
      if (e.exo >= 0) out.exo = e.exo * G.mUniformScale(m);
      if (e.c) out.c = G.mApply(m, e.c);
      if (e.tp) out.tp = G.mApply(m, e.tp);
      if (e.dv) { out.dv = { ...e.dv }; for (const k of DV_LENGTH_KEYS) if (Number.isFinite(e.dv[k])) out.dv[k] = e.dv[k] * G.mUniformScale(m); }
      if (e.kind === "linear") {
        const o = G.mApply(m, { x: 0, y: 0 }), dir = G.mApply(m, { x: Math.cos(e.rot || 0), y: Math.sin(e.rot || 0) });
        out.rot = G.normAngle(G.angleOf(o, dir));
      }
      return out;
    },
    length: (e) => (e.kind === "angular" ? 0 : dimGeometry(e).len),
    valid: (e) => DIM_KINDS.includes(e.kind) && finPt(e.p1) && finPt(e.p2) && finPt(e.at) && fin(e.h) && e.h > 0
      && fin(e.rot ?? 0) && (e.text === undefined || (typeof e.text === "string" && e.text.length <= 200))
      && (e.arrow === undefined || ARROW_TYPES.includes(e.arrow)) && (e.as === undefined || (fin(e.as) && e.as > 0))
      && (e.exe === undefined || (fin(e.exe) && e.exe >= 0)) && (e.exo === undefined || (fin(e.exo) && e.exo >= 0))
      && (e.fmt === undefined || validDimFormat(e.fmt)) && (e.dv === undefined || validDimVars(e.dv))
      && (e.dstyle === undefined || (typeof e.dstyle === "string" && e.dstyle.length > 0 && e.dstyle.length <= 255)) && (e.tp === undefined || finPt(e.tp))
      && (e.assoc === undefined || (e.assoc && typeof e.assoc === "object" && Object.values(e.assoc).every((r) => r && typeof r.id === "string" && Number.isInteger(r.i))))
      && (e.kind === "angular"
        ? finPt(e.c) && G.dist(e.c, e.p1) >= G.TOL.zeroLength && G.dist(e.c, e.p2) >= G.TOL.zeroLength
          && Math.abs(G.ccwSweep(G.angleOf(e.c, e.p1), G.angleOf(e.c, e.p2))) > 1e-9 && G.dist(e.c, e.at) >= G.TOL.zeroLength
        : G.dist(e.p1, e.p2) >= G.TOL.zeroLength),
  },
  ellipse: {
    label: "Ellipse",
    bbox: (e) => C.ellipseBBox(e),
    insideRect: (e, r) => G.bboxContains(r, C.ellipseBBox(e)),
    touchesRect: (e, r) => segsTouchRect(ptsSegs(curvePoints(e)), r),
    snaps: (e) => {
      const out = [{ type: "center", point: e.c }];
      if (!C.isFullEllipse(e)) out.push({ type: "endpoint", point: C.ellipsePoint(e, e.t0) }, { type: "endpoint", point: C.ellipsePoint(e, e.t1) });
      for (let q = 0; q < 4; q++) { const t = (q * Math.PI) / 2; if (C.isFullEllipse(e) || G.angleInArc(t, G.normAngle(e.t0), G.normAngle(e.t1))) out.push({ type: "quadrant", point: C.ellipsePoint(e, t) }); }
      return out;
    },
    grips: (e) => [e.c, ...[0, 1, 2, 3].map((q) => C.ellipsePoint(e, (q * Math.PI) / 2))],
    moveGrip: (e, i, p) => {
      if (i === 0) return { ...e, c: cp(p) };
      const A = G.len(e.ax), B = A * e.ratio, d = G.dist(e.c, p);
      if (d < G.TOL.zeroLength) return e;
      if (i === 1 || i === 3) {
        const dir = G.normalize(i === 1 ? G.sub(p, e.c) : G.sub(e.c, p));
        return { ...e, ax: G.mul(dir, d), ratio: Math.min(1, B / d) };
      }
      return { ...e, ratio: Math.max(1e-6, Math.min(1, d / A)) };
    },
    transform: (e, m) => C.ellipseTransform(e, m),
    length: (e) => C.ellipseLength(e),
    area: (e) => C.ellipseArea(e),
    valid: (e) => finPt(e.c) && finPt(e.ax) && G.len(e.ax) >= G.TOL.zeroLength && fin(e.ratio) && e.ratio > 0 && e.ratio <= 1 && fin(e.t0) && fin(e.t1),
  },
  spline: {
    label: "Spline",
    bbox: (e) => G.bboxOf(curvePoints(e)),
    insideRect: (e, r) => curvePoints(e).every((p) => G.bboxContainsPoint(r, p)),
    touchesRect: (e, r) => segsTouchRect(ptsSegs(curvePoints(e)), r),
    snaps: (e) => { const p = curvePoints(e); return [{ type: "endpoint", point: p[0] }, { type: "endpoint", point: p[p.length - 1] }]; },
    grips: (e) => e.fit || e.ctrl,
    moveGrip: (e, i, p) => {
      if (e.fit) { const fit = e.fit.map((q, k) => (k === i ? cp(p) : q)); const s2 = C.splineThrough(fit); return s2 ? { ...e, ...s2 } : e; }
      return { ...e, ctrl: e.ctrl.map((q, k) => (k === i ? cp(p) : q)) };
    },
    transform: (e, m) => C.splineTransform(e, m),
    length: (e) => G.polylineLength(curvePoints(e)),
    valid: (e) => C.validSpline(e),
  },
  hatch: {
    label: "Hatch",
    bbox: (e) => G.bboxOf(e.loops.flat()),
    insideRect: (e, r) => e.loops.every((L) => L.every((p) => G.bboxContainsPoint(r, p))),
    touchesRect: (e, r) => segsTouchRect(loopSegs(e.loops), r) || H.insideHatch(e, { x: (r.minX + r.maxX) / 2, y: (r.minY + r.maxY) / 2 }),
    snaps: () => [],
    grips: (e) => [hatchCenter(e)],
    moveGrip: (e, i, p) => { const c = hatchCenter(e), d = G.sub(p, c); return { ...e, loops: e.loops.map((L) => L.map((q) => G.add(q, d))) }; },
    transform: (e, m) => {
      const o = G.mApply(m, { x: 0, y: 0 }), dir = G.mApply(m, { x: Math.cos(e.angle || 0), y: Math.sin(e.angle || 0) });
      const out = { ...e, loops: e.loops.map((L) => L.map((p) => G.mApply(m, p))), angle: G.normAngle(G.angleOf(o, dir)), scale: e.scale * G.mUniformScale(m) };
      if (e.o) out.o = G.mApply(m, e.o);                  // a hatch with its own pattern origin carries it along
      return out;
    },
    length: (e) => e.loops.reduce((s, L) => s + G.polylineLength(L, true), 0),
    area: (e) => H.hatchArea(e),
    valid: (e) => Array.isArray(e.loops) && e.loops.length >= 1 && e.loops.length <= 2000
      && e.loops.every((L) => Array.isArray(L) && L.length >= 3 && L.every(finPt)) && e.loops.reduce((n, L) => n + L.length, 0) <= 200000
      && typeof e.pattern === "string" && e.pattern.length <= 64
      && (e.def === undefined ? Object.prototype.hasOwnProperty.call(H.PATTERNS, e.pattern) : e.pattern !== "SOLID" && H.validPatternDef(e.def))
      && (e.o === undefined || finPt(e.o)) && fin(e.scale) && e.scale > 0 && fin(e.angle ?? 0)
      && G.polygonArea(e.loops[0]) > 1e-9,
  },
  leader: {
    label: "Leader",
    bbox: (e) => { const g = leaderGeometry(e); return G.bboxOf([...g.segments.flat(), ...(g.text ? textBox(g.text) : [])]); },
    insideRect: (e, r) => { const g = leaderGeometry(e); return [...g.segments.flat(), ...(g.text ? textBox(g.text) : [])].every((p) => G.bboxContainsPoint(r, p)); },
    touchesRect: (e, r) => leaderPieces(e).some((s) => G.segmentIntersectsRect(s.a, s.b, r)),
    snaps: (e) => e.pts.map((p) => ({ type: "endpoint", point: p })),
    grips: (e) => e.pts,
    moveGrip: (e, i, p) => ({ ...e, pts: e.pts.map((q, k) => (k === i ? cp(p) : q)) }),
    transform: (e, m) => ({ ...e, pts: e.pts.map((p) => G.mApply(m, p)), h: e.h * G.mUniformScale(m) }),
    length: (e) => G.polylineLength(e.pts),
    valid: (e) => Array.isArray(e.pts) && e.pts.length >= 2 && e.pts.length <= 100 && e.pts.every(finPt) && G.dist(e.pts[0], e.pts[1]) >= G.TOL.zeroLength
      && fin(e.h) && e.h > 0 && typeof e.text === "string" && e.text.length <= 2000 && (e.spline === undefined || typeof e.spline === "boolean"),
  },
  insert: {
    label: "Block",
    bbox: (e) => { let b = null; for (const c of insertChildren(e)) b = G.bboxUnion(b, T[c.type].bbox(c)); return b || { minX: e.p.x, minY: e.p.y, maxX: e.p.x, maxY: e.p.y }; },
    insideRect: (e, r) => G.bboxContainsPoint(r, e.p) && insertChildren(e).every((c) => T[c.type].insideRect(c, r)),
    touchesRect: (e, r) => G.bboxContainsPoint(r, e.p) || insertChildren(e).some((c) => T[c.type].touchesRect(c, r)),
    snaps: (e) => [{ type: "insertion", point: e.p }, ...insertChildren(e).slice(0, 2000).flatMap((c) => T[c.type].snaps(c))],
    grips: (e) => [e.p],
    moveGrip: (e, i, p) => ({ ...e, p: cp(p) }),
    transform: (e, m) => {
      const dir = G.mApply(m, G.add(e.p, { x: Math.cos(e.rot || 0), y: Math.sin(e.rot || 0) }));
      const p = G.mApply(m, e.p);
      return { ...e, p, rot: G.normAngle(G.angleOf(p, dir)), s: (e.s ?? 1) * G.mUniformScale(m), flip: G.mDet(m) < 0 ? !e.flip : !!e.flip };
    },
    length: () => 0,
    valid: (e) => typeof e.block === "string" && !!getBlock(e.block) && finPt(e.p) && fin(e.s ?? 1) && (e.s ?? 1) > 0 && fin(e.rot ?? 0)
      && (e.flip === undefined || typeof e.flip === "boolean")
      && (e.attrs === undefined || (e.attrs && typeof e.attrs === "object" && Object.values(e.attrs).every((v) => typeof v === "string" && v.length <= 1000)))
      && validAo(e.ao) && (e.load === undefined || (fin(e.load) && e.load >= 0 && e.load <= 1e6)),
  },
  // ---- architectural objects (core/arch.js): drawn as their parts; geom is worked out by core/archupdate.js
  wall: {
    label: "Wall",
    ...archShape(),
    bbox: (e) => (e.geom?.body?.length ? G.bboxOf(e.geom.body.flat()) : e.bulge ? wallArcBBox(e) : G.bboxOf([e.a, e.b])),
    snaps: (e) => [{ type: "endpoint", point: e.a }, { type: "endpoint", point: e.b }, { type: "midpoint", point: AR.wallMid(e) },
      ...(e.geom?.edges || []).flatMap(([a, b]) => [{ type: "endpoint", point: a }, { type: "endpoint", point: b }])],
    // its ends, and its middle: a straight wall's middle grip moves it, a curved wall's bends it through the point (as ACA)
    grips: (e) => [e.a, e.b, AR.wallMid(e)],
    moveGrip: (e, i, p) => {
      if (i === 0) return { ...e, a: cp(p) };
      if (i === 1) return { ...e, b: cp(p) };
      if (e.bulge) { const k = AR.bulgeThrough(e.a, p, e.b); if (k === null) return e; const { bulge: _b, ...rest } = e; return k ? { ...e, bulge: k } : rest; }
      const d = G.sub(p, G.mid(e.a, e.b));
      return { ...e, a: G.add(e.a, d), b: G.add(e.b, d) };
    },
    transform: (e, m) => {
      const k = G.mUniformScale(m), flipped = G.mDet(m) < 0;
      const out = { ...e, a: G.mApply(m, e.a), b: G.mApply(m, e.b), t: e.t * k };
      // a mirror turns the drawn line round: a left-justified wall stays on the same side of its line, a curve bends the
      // other way, and a style's components stay on the same faces
      if (flipped && e.just !== "center" && e.just) out.just = e.just === "left" ? "right" : "left";
      if (flipped && e.bulge) out.bulge = -e.bulge;
      if (flipped && e.style) { if (e.flip) delete out.flip; else out.flip = true; }
      if (e.geom) {
        out.geom = { body: e.geom.body.map((pts) => pts.map((q) => G.mApply(m, q))), edges: e.geom.edges.map((x) => x.map((q) => G.mApply(m, q))) };
        if (e.geom.comps) out.geom.comps = (flipped ? [...e.geom.comps].reverse().map((c) => ({ ...c, o0: -c.o1 * k, o1: -c.o0 * k })) : e.geom.comps.map((c) => ({ ...c, o0: c.o0 * k, o1: c.o1 * k })));
      }
      return out;
    },
    length: (e) => AR.wallLength(e),
    area: (e) => (e.geom?.body || []).reduce((sum, pts) => sum + G.polygonArea(pts), 0),
    valid: (e) => finPt(e.a) && finPt(e.b) && G.dist(e.a, e.b) > 1e-6 && fin(e.t) && e.t > 0 && e.t <= 10000 && fin(e.h) && e.h > 0 && fin(e.base ?? 0)
      && AR.JUSTIFY.includes(e.just ?? "center") && (e.material === undefined || (typeof e.material === "string" && e.material.length <= 255))
      && (e.bulge === undefined || (fin(e.bulge) && Math.abs(e.bulge) <= AR.MAX_BULGE)) && (e.style === undefined || (typeof e.style === "string" && e.style.length > 0 && e.style.length <= 255))
      && (e.flip === undefined || typeof e.flip === "boolean")
      && (e.fill === undefined || (typeof e.fill === "string" && e.fill.length <= 64)) && validGeomLoops(e.geom?.body) && validEdges(e.geom?.edges) && validComps(e.geom?.comps),
  },
  opening: {
    label: "Opening",
    ...archShape(),
    bbox: (e) => { const k = archParts(e); return k.length ? k.reduce((b, c) => G.bboxUnion(b, T[c.type].bbox(c)), null) : (e.geom ? G.bboxOf([e.geom.o]) : { minX: 0, minY: 0, maxX: 0, maxY: 0 }); },
    snaps: (e) => (e.geom ? [{ type: "midpoint", point: e.geom.o }, ...archParts(e).flatMap((c) => T[c.type].snaps(c))] : []),
    grips: (e) => (e.geom ? [e.geom.o] : []),
    // the grip slides the door along its wall (round a curved one)
    moveGrip: (e, i, p) => (e.geom ? { ...e, at: e.at + openingSlide(e.geom, e.geom.o, p) } : e),
    // MOVE / COPY slide it along its wall (when the wall moves too, core/archupdate.js keeps it where it was on the wall)
    transform: (e, m) => {
      if (!e.geom) return { ...e };
      const o = G.mApply(m, e.geom.o), u = G.sub(G.mApply(m, G.add(e.geom.o, e.geom.u)), o), n = G.sub(G.mApply(m, G.add(e.geom.o, e.geom.n)), o);
      const k = G.mUniformScale(m) || 1;
      const arc = e.geom.arc && { c: G.mApply(m, e.geom.arc.c), r: e.geom.arc.r * k, rd: e.geom.arc.rd * k, sg: G.mDet(m) < 0 ? -e.geom.arc.sg : e.geom.arc.sg };
      return { ...e, at: e.at + openingSlide(e.geom, e.geom.o, o), geom: { ...e.geom, o, u: G.mul(u, 1 / k), n: G.mul(n, 1 / k), ht: e.geom.ht * k, ...(arc ? { arc } : {}) } };
    },
    length: () => 0,
    valid: (e) => ["door", "window", "opening"].includes(e.kind) && typeof e.wall === "string" && fin(e.at) && fin(e.w) && e.w > 0 && fin(e.h) && e.h > 0
      && fin(e.sill ?? 0) && (e.sill ?? 0) >= 0 && typeof (e.style ?? "") === "string" && ["start", "end", undefined].includes(e.hinge) && [1, -1, undefined].includes(e.side)
      && fin(e.frame ?? 0) && (e.frame ?? 0) >= 0 && (e.mark === undefined || (typeof e.mark === "string" && e.mark.trim().length > 0 && e.mark.length <= 16))
      && (e.geom === undefined || (finPt(e.geom.o) && finPt(e.geom.u) && finPt(e.geom.n) && fin(e.geom.ht) && validArcGeom(e.geom.arc))),
  },
  room: {
    label: "Room",
    ...archShape(),
    snaps: (e) => [{ type: "insertion", point: e.p }, ...(e.geom?.loops || []).flatMap((pts) => pts.map((q) => ({ type: "endpoint", point: q })))],
    grips: (e) => [e.p],
    moveGrip: (e, i, p) => ({ ...e, p: cp(p) }),
    transform: (e, m) => ({ ...e, seed: G.mApply(m, e.seed), p: G.mApply(m, e.p), h: e.h * G.mUniformScale(m),
      ...(e.geom ? { geom: { ...e.geom, loops: e.geom.loops.map((pts) => pts.map((q) => G.mApply(m, q))) } } : {}) }),
    length: (e) => e.geom?.perimeter || 0,
    area: (e) => e.geom?.area || 0,
    valid: (e) => finPt(e.seed) && finPt(e.p) && typeof (e.name ?? "") === "string" && (e.name ?? "").length <= 200 && typeof (e.num ?? "") === "string" && (e.num ?? "").length <= 50
      && fin(e.h) && e.h > 0 && (e.geom === undefined || (validGeomLoops(e.geom.loops) && fin(e.geom.area ?? 0) && typeof (e.geom.areaText ?? "") === "string")),
  },
  column: {
    label: "Column",
    ...archShape(),
    snaps: (e) => [{ type: "center", point: e.p }, ...archParts(e).flatMap((c) => T[c.type].snaps(c))],
    grips: (e) => [e.p],
    moveGrip: (e, i, p) => ({ ...e, p: cp(p) }),
    transform: (e, m) => { const k = G.mUniformScale(m); const p = G.mApply(m, e.p); const dir = G.sub(G.mApply(m, G.add(e.p, { x: Math.cos(e.rot || 0), y: Math.sin(e.rot || 0) })), p);
      return { ...e, p, rot: G.normAngle(Math.atan2(dir.y, dir.x)), ...(e.r > 0 ? { r: e.r * k } : { w: e.w * k, d: e.d * k }) }; },
    length: () => 0,
    area: (e) => (e.r > 0 ? Math.PI * e.r * e.r : e.w * e.d),
    valid: (e) => finPt(e.p) && fin(e.rot ?? 0) && fin(e.h ?? 3000) && (e.h ?? 3000) > 0 && (e.r > 0 ? fin(e.r) : fin(e.w) && fin(e.d) && e.w > 0 && e.d > 0)
      && (e.fill === undefined || (typeof e.fill === "string" && e.fill.length <= 64)),
  },
  beam: {
    label: "Beam",
    ...archShape(),
    snaps: (e) => [{ type: "endpoint", point: e.a }, { type: "endpoint", point: e.b }, { type: "midpoint", point: G.mid(e.a, e.b) }, ...archParts(e).flatMap((c) => T[c.type].snaps(c))],
    grips: (e) => [e.a, e.b],
    moveGrip: (e, i, p) => (i === 0 ? { ...e, a: cp(p) } : { ...e, b: cp(p) }),
    transform: (e, m) => ({ ...e, a: G.mApply(m, e.a), b: G.mApply(m, e.b), w: e.w * G.mUniformScale(m) }),
    length: (e) => G.dist(e.a, e.b),
    valid: (e) => finPt(e.a) && finPt(e.b) && G.dist(e.a, e.b) > 1e-6 && fin(e.w) && e.w > 0 && fin(e.depth ?? 450) && (e.depth ?? 450) > 0 && fin(e.el ?? 2700),
  },
  // a wire (7f): its ends (each dropped from the symbol it was joined to when dragged), the middle of its arc (its bulge)
  wire: {
    label: "Wire",
    ...archShape(),
    snaps: (e) => [{ type: "endpoint", point: e.a }, { type: "endpoint", point: e.b }, { type: "midpoint", point: AR.wireMid(e) }],
    grips: (e) => [e.a, AR.wireMid(e), e.b],
    moveGrip: (e, i, p) => {
      if (i === 1) { const k = AR.bulgeThrough(e.a, p, e.b); return k === null ? e : { ...e, bulge: Math.max(-1, Math.min(1, k)) }; }     // through p, up to a half circle
      const { from, to, ...rest } = e;
      return i === 0 ? { ...rest, ...(to ? { to } : {}), a: cp(p) } : { ...rest, ...(from ? { from } : {}), b: cp(p) };
    },
    transform: (e, m) => ({ ...e, a: G.mApply(m, e.a), b: G.mApply(m, e.b), ...(G.mDet(m) < 0 ? { bulge: -(e.bulge || 0) } : {}) }),
    length: (e) => AR.wireLength(e),
    valid: (e) => finPt(e.a) && finPt(e.b) && G.dist(e.a, e.b) > 1e-6 && fin(e.bulge ?? 0) && Math.abs(e.bulge ?? 0) <= 1
      && [e.from, e.to].every((x) => x === undefined || (typeof x === "string" && x.length > 0 && x.length <= 64))
      && (e.circuit === undefined || (typeof e.circuit === "string" && e.circuit.length > 0 && e.circuit.length <= 32)),
  },
  // a section or elevation mark (8b, core/section3d.js): a section's grips are its line's ends; an elevation's its marker, which
  // moves the whole mark
  section: {
    label: "Section mark",
    ...archShape(),
    snaps: (e) => (e.kind === "elevation" ? [{ type: "insertion", point: AR.sectionMarker(e) }] : [{ type: "endpoint", point: e.a }, { type: "endpoint", point: e.b }]),
    grips: (e) => (e.kind === "elevation" ? [AR.sectionMarker(e)] : [e.a, e.b]),
    moveGrip: (e, i, p) => {
      if (e.kind === "elevation") { const d = G.sub(p, AR.sectionMarker(e)); return { ...e, a: G.add(e.a, d), b: G.add(e.b, d), ...(e.m ? { m: cp(p) } : {}) }; }
      return i === 0 ? { ...e, a: cp(p) } : { ...e, b: cp(p) };
    },
    transform: (e, m) => {
      const k = G.mUniformScale(m);
      return { ...e, a: G.mApply(m, e.a), b: G.mApply(m, e.b), ...(e.m ? { m: G.mApply(m, e.m) } : {}), h: e.h * k, ...(e.depth ? { depth: e.depth * k } : {}),
        ...(G.mDet(m) < 0 ? { side: e.side === -1 ? 1 : -1 } : {}) };
    },
    length: (e) => G.dist(e.a, e.b),
    valid: (e) => (e.kind === "section" || e.kind === "elevation") && finPt(e.a) && finPt(e.b) && G.dist(e.a, e.b) > 1e-6 && (e.side === 1 || e.side === -1)
      && typeof e.name === "string" && e.name.trim().length > 0 && e.name.length <= 32 && fin(e.h) && e.h > 0
      && (e.depth === undefined || (fin(e.depth) && e.depth > 0)) && [e.z0, e.z1].every((z) => z === undefined || fin(z)) && (e.z0 === undefined || e.z1 === undefined || e.z1 > e.z0)
      && (e.m === undefined || finPt(e.m)) && [e.blk, e.lvl].every((x) => x === undefined || (typeof x === "string" && x.length <= 64))
      && (e.room === undefined || (typeof e.room === "string" && e.room.length <= 255)),
  },
  // a 3D solid (8e, core/solids.js): one grip that moves it; MOVE / ROTATE / MIRROR / SCALE carry its profile and axis, and
  // SCALE its heights too (as AutoCAD's SCALE of a solid)
  solid: {
    label: "3D solid",
    ...archShape(),
    snaps: (e) => archParts(e).flatMap((c) => T[c.type].snaps(c)),
    grips: (e) => [SO.solidGrip(e)],
    moveGrip: (e, i, p) => SO.moveSolid(e, G.sub(p, SO.solidGrip(e))),
    transform: (e, m) => SO.transformSolid(e, m, (L, mm) => {
      const t = T.polyline.transform({ type: "polyline", pts: L.pts, ...(L.b ? { b: L.b } : {}), closed: true }, mm);
      const out = { pts: t.pts, ...(t.b ? { b: t.b } : {}) };
      return G.mDet(mm) < 0 ? reverseLoop(out) : out;
    }),
    length: () => 0,
    valid: (e) => SO.validSolid(e),
  },
  // a door or window tag (core/tags.js): its grip moves it (it keeps its new offset from its door); its mark and place are
  // kept up to date by the edit itself
  tag: {
    label: "Tag",
    ...archShape(),
    snaps: (e) => [{ type: "insertion", point: e.p }],
    grips: (e) => [e.p],
    moveGrip: (e, i, p) => ({ ...e, p: cp(p) }),
    transform: (e, m) => ({ ...e, p: G.mApply(m, e.p), h: e.h * G.mUniformScale(m) }),
    length: () => 0,
    valid: (e) => (e.kind === "door" || e.kind === "window") && typeof e.of === "string" && e.of.length > 0 && e.of.length <= 64 && finPt(e.p) && finPt(e.d)
      && typeof e.value === "string" && e.value.length <= 32 && fin(e.h) && e.h > 0,
  },
  floor: surfaceType("Floor", (e) => typeof e.finish === "string" && e.finish.length <= 255 && fin(e.ft ?? 0) && (e.ft ?? 0) >= 0 && (e.ft ?? 0) <= 10000
    && fin(e.off ?? 0) && Math.abs(e.off ?? 0) <= 100000),
  ceiling: surfaceType("Ceiling", (e) => AR.CEILING_TYPES.includes(e.kind) && fin(e.ch) && e.ch > 0 && e.ch <= 100000
    && (e.material === undefined || (typeof e.material === "string" && e.material.length <= 255))
    && fin(e.gx ?? 600) && (e.gx ?? 600) >= 10 && fin(e.gy ?? 600) && (e.gy ?? 600) >= 10),
  attdef: {
    label: "Attribute definition",
    bbox: (e) => T.text.bbox(asTag(e)),
    insideRect: (e, r) => T.text.insideRect(asTag(e), r),
    touchesRect: (e, r) => T.text.touchesRect(asTag(e), r),
    snaps: (e) => [{ type: "insertion", point: e.p }],
    grips: (e) => [e.p],
    moveGrip: (e, i, p) => ({ ...e, p: cp(p) }),
    transform: (e, m) => ({ ...T.text.transform(e, m) }),
    length: () => 0,
    valid: (e) => typeof e.tag === "string" && /^[^\s]{1,100}$/.test(e.tag) && typeof (e.prompt ?? "") === "string" && (e.prompt ?? "").length <= 200
      && typeof (e.value ?? "") === "string" && (e.value ?? "").length <= 1000 && T.text.valid({ ...e, value: e.tag }),
  },
  point: {
    label: "Point",
    bbox: (e) => ({ minX: e.p.x, minY: e.p.y, maxX: e.p.x, maxY: e.p.y }),
    insideRect: (e, r) => G.bboxContainsPoint(r, e.p),
    touchesRect: (e, r) => G.bboxContainsPoint(r, e.p),
    snaps: (e) => [{ type: "node", point: e.p }],
    grips: (e) => [e.p],
    moveGrip: (e, i, p) => ({ ...e, p: cp(p) }),
    transform: (e, m) => ({ ...e, p: G.mApply(m, e.p) }),
    length: () => 0,
    valid: (e) => finPt(e.p),
  },
  xline: {
    label: "Construction line",
    bbox: (e) => { const s = farSeg(e); return G.bboxOf([s.a, s.b]); },
    insideRect: () => false,                                             // it never ends, so no window holds it
    touchesRect: (e, r) => { const s = farSeg(e); return G.segmentIntersectsRect(s.a, s.b, r); },
    snaps: (e) => [{ type: "midpoint", point: e.p }],                    // AutoCAD: the root point snaps as a midpoint
    grips: (e) => [e.p, G.add(e.p, e.d)],
    moveGrip: (e, i, p) => (i === 0 ? { ...e, p: cp(p) } : G.dist(e.p, p) > 1e-9 ? { ...e, d: G.normalize(G.sub(p, e.p)) } : e),
    transform: (e, m) => { const p = G.mApply(m, e.p); return { ...e, p, d: G.normalize(G.sub(G.mApply(m, G.add(e.p, e.d)), p)) }; },
    length: () => Infinity,
    valid: (e) => finPt(e.p) && finPt(e.d) && Math.abs(Math.hypot(e.d.x, e.d.y) - 1) < 1e-6,
  },
  ray: {
    label: "Ray",
    bbox: (e) => { const s = farSeg(e); return G.bboxOf([s.a, s.b]); },
    insideRect: () => false,
    touchesRect: (e, r) => { const s = farSeg(e); return G.segmentIntersectsRect(s.a, s.b, r); },
    snaps: (e) => [{ type: "endpoint", point: e.p }],
    grips: (e) => [e.p, G.add(e.p, e.d)],
    moveGrip: (e, i, p) => (i === 0 ? { ...e, p: cp(p) } : G.dist(e.p, p) > 1e-9 ? { ...e, d: G.normalize(G.sub(p, e.p)) } : e),
    transform: (e, m) => { const p = G.mApply(m, e.p); return { ...e, p, d: G.normalize(G.sub(G.mApply(m, G.add(e.p, e.d)), p)) }; },
    length: () => Infinity,
    valid: (e) => finPt(e.p) && finPt(e.d) && Math.abs(Math.hypot(e.d.x, e.d.y) - 1) < 1e-6,
  },
  table: {
    label: "Table",
    bbox: (e) => G.bboxOf(tableCorners(e)),
    insideRect: (e, r) => tableCorners(e).every((p) => G.bboxContainsPoint(r, p)),
    touchesRect: (e, r) => tableChildren(e).some((k) => T[k.type].touchesRect(k, r)) || G.pointInPolygon({ x: (r.minX + r.maxX) / 2, y: (r.minY + r.maxY) / 2 }, tableCorners(e)),
    snaps: (e) => {
      const seen = new Set(), out = [];
      for (const k of tableChildren(e)) if (k.type === "line") for (const q of [k.a, k.b]) { const key = `${q.x.toFixed(6)},${q.y.toFixed(6)}`; if (!seen.has(key) && out.length < 4000) { seen.add(key); out.push({ type: "endpoint", point: q }); } }
      return out;
    },
    // grips: the insertion point (moves the table), each column's right end on the top edge (its width), each row's bottom end on the left edge (its height)
    grips: (e) => { const L = tableLayout(e), M = tableMatrix(e); return [e.p, ...L.X.slice(1).map((x) => G.mApply(M, { x, y: 0 })), ...L.Y.slice(1).map((y) => G.mApply(M, { x: 0, y }))]; },
    moveGrip: (e, i, p) => {
      if (i === 0) return { ...e, p: cp(p) };
      const L = tableLayout(e), q = tableLocal(e, p), nc = e.cols.length;
      if (i <= nc) { const cols = [...e.cols]; cols[i - 1] = Math.max(e.h, q.x - L.X[i - 1]); return { ...e, cols }; }
      const r = i - nc - 1, rows = [...e.rows];
      rows[r] = Math.max(e.h, L.Y[r] - q.y);
      return { ...e, rows };
    },
    transform: (e, m) => {
      const k = G.mUniformScale(m);
      const out = { ...e, cols: e.cols.map((w) => w * k), rows: e.rows.map((h) => h * k), h: e.h * k };
      if (G.mDet(m) >= 0) {
        const p = G.mApply(m, e.p), dir = G.mApply(m, G.add(e.p, { x: Math.cos(e.rot || 0), y: Math.sin(e.rot || 0) }));
        return { ...out, p, rot: G.normAngle(G.angleOf(p, dir)) };
      }
      // mirrored: the table stays readable (like text, MIRRTEXT 0) and covers the mirrored area, columns in their order
      const [tl, tr, br, bl] = tableCorners(e).map((q) => G.mApply(m, q));
      const fa = G.angleOf(tr, tl), fb = G.angleOf(bl, br);
      const off = (a) => Math.abs(G.normAngle(a - (e.rot || 0) + Math.PI) - Math.PI);
      const nr = (x) => { const y = G.normAngle(x); return y > G.TAU - 1e-12 ? 0 : y; };
      return off(fa) <= off(fb) ? { ...out, p: tr, rot: nr(fa) } : { ...out, p: bl, rot: nr(fb) };
    },
    length: () => 0,
    valid: (e) => finPt(e.p) && fin(e.rot ?? 0) && fin(e.h) && e.h > 0
      && Array.isArray(e.cols) && e.cols.length >= 1 && e.cols.length <= TABLE_LIMITS.cols && e.cols.every((w) => fin(w) && w > 0)
      && Array.isArray(e.rows) && e.rows.length >= 1 && e.rows.length <= TABLE_LIMITS.rows && e.rows.every((h) => fin(h) && h > 0)
      && Array.isArray(e.cells) && e.cells.length === e.rows.length
      && e.cells.every((row) => Array.isArray(row) && row.length === e.cols.length && row.every((t) => typeof t === "string" && t.length <= TABLE_LIMITS.text))
      && (e.aligns === undefined || (Array.isArray(e.aligns) && e.aligns.length === e.rows.length
        && e.aligns.every((row) => Array.isArray(row) && row.length === e.cols.length && row.every((a) => a === null || TABLE_ALIGNS.includes(a)))))
      && (e.title === undefined || typeof e.title === "boolean") && (e.header === undefined || typeof e.header === "boolean")
      && (e.merges === undefined || validMerges(e)) && validSchedule(e.schedule),
  },
  region: {
    label: "Region",
    bbox: (e) => regionChildren(e).reduce((b, k) => G.bboxUnion(b, T.polyline.bbox(k)), null),
    insideRect: (e, r) => regionChildren(e).every((k) => T.polyline.insideRect(k, r)),
    touchesRect: (e, r) => regionChildren(e).some((k) => T.polyline.touchesRect(k, r)),
    snaps: (e) => regionChildren(e).flatMap((k) => T.polyline.snaps(k)),
    grips: (e) => e.loops.flatMap((L) => L.pts),
    moveGrip: (e, i, p) => {
      let k = i;
      return { ...e, loops: e.loops.map((L) => { const j = k; k -= L.pts.length; return j >= 0 && j < L.pts.length ? { ...L, pts: L.pts.map((q, n) => (n === j ? cp(p) : q)) } : L; }) };
    },
    // a mirror turns every loop the other way round: they are reversed so outer loops stay counter-clockwise
    transform: (e, m) => ({ ...e, loops: e.loops.map((L) => {
      const t = T.polyline.transform({ type: "polyline", pts: L.pts, ...(L.b ? { b: L.b } : {}), closed: true }, m);
      const out = { pts: t.pts, ...(t.b ? { b: t.b } : {}) };
      return G.mDet(m) < 0 ? reverseLoop(out) : out;
    }) }),
    length: (e) => regionChildren(e).reduce((s, k) => s + T.polyline.length(k), 0),
    area: (e) => Math.abs(e.loops.reduce((s, L) => s + loopArea(L), 0)),
    valid: (e) => Array.isArray(e.loops) && e.loops.length >= 1 && e.loops.length <= 10000
      && e.loops.reduce((n, L) => n + (Array.isArray(L?.pts) ? L.pts.length : 0), 0) <= 200000
      && e.loops.every((L) => L && Array.isArray(L.pts) && L.pts.length >= 2 && L.pts.every(finPt)
        && (L.b === undefined || (Array.isArray(L.b) && L.b.length === L.pts.length && L.b.every((x) => fin(x) && Math.abs(x) <= 1e6)))
        && Math.abs(loopArea(L)) > G.TOL.zeroLength ** 2),
  },
  wipeout: {
    label: "Wipeout",
    bbox: (e) => G.bboxOf(e.pts),
    insideRect: (e, r) => G.bboxContains(r, G.bboxOf(e.pts)),
    touchesRect: (e, r) => wipeSegs(e).some((q) => G.segmentIntersectsRect(q.a, q.b, r)) || G.pointInPolygon({ x: r.minX, y: r.minY }, e.pts),
    snaps: (e) => [...e.pts.map((p) => ({ type: "endpoint", point: p })), ...wipeSegs(e).map((q) => ({ type: "midpoint", point: G.mid(q.a, q.b) }))],
    grips: (e) => e.pts,
    moveGrip: (e, i, p) => ({ ...e, pts: e.pts.map((q, k) => (k === i ? cp(p) : q)) }),
    transform: (e, m) => ({ ...e, pts: e.pts.map((p) => G.mApply(m, p)) }),
    length: (e) => G.polylineLength(e.pts, true),
    area: (e) => Math.abs(G.signedArea(e.pts)),
    valid: (e) => Array.isArray(e.pts) && e.pts.length >= 3 && e.pts.length <= 10000 && e.pts.every(finPt) && Math.abs(G.signedArea(e.pts)) > G.TOL.zeroLength ** 2,
  },
};
// ------------------------------------------------------------------ tables (TABLE)
// { p: top-left corner, rot, h: text height, cols: [widths], rows: [least heights], cells: [[text]], title, header,
//   merges: [{ r, c, rs, cs }], aligns: [[code | null]], style }. Rows grow to fit their text (wrapped to the column width).
export const TABLE_LIMITS = { rows: 1000, cols: 100, text: 2000 };
/** Schedules (core/schedules.js, Phase 7e): a table may list the drawing's rooms, doors, windows or symbols. */
export const SCHEDULE_KINDS = ["rooms", "doors", "windows", "symbols", "circuits"];
export const SCHEDULE_CATS = ["furniture", "lighting", "electrical"];
/** table.schedule as it may be stored: { kind, cat? (symbols), all?: true, follow?: false } and nothing else. */
export function validSchedule(s) {
  if (s === undefined) return true;
  if (!s || typeof s !== "object" || Array.isArray(s) || !SCHEDULE_KINDS.includes(s.kind)) return false;
  if (s.cat !== undefined && (s.kind !== "symbols" || !SCHEDULE_CATS.includes(s.cat))) return false;
  if (s.all !== undefined && s.all !== true) return false;
  if (s.follow !== undefined && s.follow !== false) return false;
  return Object.keys(s).every((k) => ["kind", "cat", "all", "follow"].includes(k));
}
export const TABLE_ALIGNS = ["TL", "TC", "TR", "ML", "MC", "MR", "BL", "BC", "BR"];
export const TABLE_TITLE_SCALE = 1.4;                           // title text is 1.4 × the cell text (AutoCAD's Standard style: 0.25 / 0.18)
export const tableMargin = (e) => e.h / 3;                     // cell margin (AutoCAD's Standard style: 0.06 for 0.18 text)
export function tableRowKind(e, r) {
  if (e.title && r === 0) return "title";
  if (e.header && r === (e.title ? 1 : 0)) return "header";
  return "data";
}
const TABLE_DEFAULT_ALIGN = { title: "MC", header: "MC", data: "TC" };
export const tableAlign = (e, r, c) => e.aligns?.[r]?.[c] || TABLE_DEFAULT_ALIGN[tableRowKind(e, r)];
export const tableTextHeight = (e, r) => (tableRowKind(e, r) === "title" ? e.h * TABLE_TITLE_SCALE : e.h);
/** The merged range a cell belongs to (or null). */
export const tableMerge = (e, r, c) => (e.merges || []).find((m) => r >= m.r && r < m.r + m.rs && c >= m.c && c < m.c + m.cs) || null;
function validMerges(e) {
  if (!Array.isArray(e.merges) || e.merges.length > 10000) return false;
  const nr = e.rows.length, nc = e.cols.length;
  const ok = e.merges.every((m) => m && [m.r, m.c, m.rs, m.cs].every(Number.isInteger) && m.r >= 0 && m.c >= 0 && m.rs >= 1 && m.cs >= 1
    && m.rs * m.cs > 1 && m.r + m.rs <= nr && m.c + m.cs <= nc);
  if (!ok) return false;
  for (let i = 0; i < e.merges.length; i++) for (let j = i + 1; j < e.merges.length; j++) {
    const a = e.merges[i], b = e.merges[j];
    if (a.r < b.r + b.rs && b.r < a.r + a.rs && a.c < b.c + b.cs && b.c < a.c + a.cs) return false;
  }
  return true;
}
export const tableMatrix = (e) => G.mMultiply(G.mTranslate(e.p.x, e.p.y), G.mRotate(e.rot || 0));
/** World point → the table's own axes (x along the top edge, y up; rows go down to negative y). */
export function tableLocal(e, p) { const d = G.sub(p, e.p), c = Math.cos(-(e.rot || 0)), s = Math.sin(-(e.rot || 0)); return { x: d.x * c - d.y * s, y: d.x * s + d.y * c }; }
const TLAYOUT = new WeakMap();
/**
 * Column edges X (0 → width), row edges Y (0 → −height) and the cells drawn (merged ranges once), with each row as tall as
 * its least height or its text (wrapped to the cell width), whichever is more.
 */
export function tableLayout(e) {
  const hit = TLAYOUT.get(e);
  if (hit) return hit;
  const m = tableMargin(e), nr = e.rows.length, nc = e.cols.length;
  const X = [0];
  for (const w of e.cols) X.push(X[X.length - 1] + w);
  const cells = [];
  for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
    const mg = tableMerge(e, r, c);
    if (mg && (mg.r !== r || mg.c !== c)) continue;
    const rs = mg?.rs || 1, cs = mg?.cs || 1, h = tableTextHeight(e, r), text = e.cells[r][c] || "";
    const width = Math.max(h, X[c + cs] - X[c] - 2 * m);
    const lines = text ? textLines({ value: text, h, width }).length : 1;
    cells.push({ r, c, rs, cs, h, text, width, need: 2 * m + h + (lines - 1) * h * TEXT_LINE_SPACING });
  }
  const H = [...e.rows];
  for (const k of cells) if (k.rs === 1) H[k.r] = Math.max(H[k.r], k.need);
  for (const k of cells) if (k.rs > 1) { let s = 0; for (let i = 0; i < k.rs; i++) s += H[k.r + i]; if (k.need > s) H[k.r + k.rs - 1] += k.need - s; }
  const Y = [0];
  for (const h of H) Y.push(Y[Y.length - 1] - h);
  const out = { X, Y, H, cells, m, W: X[nc], Ht: -Y[nr] };
  TLAYOUT.set(e, out);
  return out;
}
/** Corners in the world: top-left, top-right, bottom-right, bottom-left. */
export function tableCorners(e) {
  const L = tableLayout(e), M = tableMatrix(e);
  return [{ x: 0, y: 0 }, { x: L.W, y: 0 }, { x: L.W, y: -L.Ht }, { x: 0, y: -L.Ht }].map((q) => G.mApply(M, q));
}
/** The cell under a world point ({ r, c } of the cell or of its merged range), or null outside the table. */
export function tableCellAt(e, p) {
  const L = tableLayout(e), q = tableLocal(e, p);
  if (q.x < 0 || q.x > L.W || q.y > 0 || q.y < -L.Ht) return null;
  let c = L.X.findIndex((x, i) => i > 0 && q.x <= x) - 1, r = L.Y.findIndex((y, i) => i > 0 && q.y >= y) - 1;
  if (c < 0) c = e.cols.length - 1;
  if (r < 0) r = e.rows.length - 1;
  const mg = tableMerge(e, r, c);
  return mg ? { r: mg.r, c: mg.c } : { r, c };
}
const TKIDS = new WeakMap();
/** What a table draws: its border lines (none inside a merged range) and the text of each cell, in the world. */
export function tableChildren(e) {
  const hit = TKIDS.get(e);
  if (hit) return hit;
  const L = tableLayout(e), M = tableMatrix(e), nr = e.rows.length, nc = e.cols.length;
  const props = { layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null };
  const out = [];
  let k = 0;
  const seg = (a, b) => out.push(T.line.transform({ ...props, id: `${e.id}/l${k++}`, type: "line", a, b }, M));
  const same = (r1, c1, r2, c2) => { const a = tableMerge(e, r1, c1); return !!a && a === tableMerge(e, r2, c2); };
  const runs = (flags, emit) => { let s = -1; for (let i = 0; i <= flags.length; i++) { if (i < flags.length && flags[i]) { if (s < 0) s = i; } else if (s >= 0) { emit(s, i); s = -1; } } };
  for (let j = 0; j <= nr; j++) runs(Array.from({ length: nc }, (_, c) => j === 0 || j === nr || !same(j - 1, c, j, c)), (s, t) => seg({ x: L.X[s], y: L.Y[j] }, { x: L.X[t], y: L.Y[j] }));
  for (let i = 0; i <= nc; i++) runs(Array.from({ length: nr }, (_, r) => i === 0 || i === nc || !same(r, i - 1, r, i)), (s, t) => seg({ x: L.X[i], y: L.Y[s] }, { x: L.X[i], y: L.Y[t] }));
  for (const cell of L.cells) {
    if (!cell.text) continue;
    const a = tableAlign(e, cell.r, cell.c), x0 = L.X[cell.c], x1 = L.X[cell.c + cell.cs], top = L.Y[cell.r], bottom = L.Y[cell.r + cell.rs];
    const x = a[1] === "L" ? x0 + L.m : a[1] === "R" ? x1 - L.m : (x0 + x1) / 2;
    const y = a[0] === "T" ? top - L.m : a[0] === "B" ? bottom + L.m : (top + bottom) / 2;
    const t = { ...props, id: `${e.id}/t${cell.r}_${cell.c}`, type: "text", p: { x, y }, h: cell.h, rot: 0, value: cell.text, width: cell.width,
      hAlign: a[1] === "L" ? "left" : a[1] === "R" ? "right" : "center", vAlign: a[0] === "T" ? "top" : a[0] === "B" ? "bottom" : "middle", ...(e.style ? { style: e.style } : {}) };
    out.push(T.text.transform(t, M));
  }
  TKIDS.set(e, out);
  return out;
}

// ------------------------------------------------------------------ regions (REGION, UNION, SUBTRACT, INTERSECT)
// { loops: [{ pts, b? }] }: closed loops; outer loops run counter-clockwise, holes clockwise. Several outer loops = one
// region made of separate areas (as AutoCAD's UNION of regions that do not touch).
/** Signed area of a closed loop with arc segments (positive = counter-clockwise). */
export function loopArea(L) {
  let a = G.signedArea(L.pts);
  const n = L.pts.length;
  for (let i = 0; i < n; i++) {
    const bu = L.b?.[i] || 0;
    if (Math.abs(bu) < 1e-12) continue;
    const p = L.pts[i], q = L.pts[(i + 1) % n];
    if (G.dist(p, q) < 1e-12) continue;
    const arc = G.bulgeArc(p, q, bu);
    a += Math.sign(bu) * G.segmentArea(arc.r, G.ccwSweep(arc.a0, arc.a1));
  }
  return a;
}
export function reverseLoop(L) {
  const n = L.pts.length, pts = [...L.pts].reverse();
  if (!L.b) return { pts };
  const b = new Array(n).fill(0);
  for (let k = 0; k < n; k++) b[k] = -(L.b[(2 * n - 2 - k) % n] || 0);
  return { pts, b };
}
const RKIDS = new WeakMap();
/** What a region draws: one closed polyline per loop. */
export function regionChildren(e) {
  const hit = RKIDS.get(e);
  if (hit) return hit;
  const props = { layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null };
  const out = e.loops.map((L, i) => ({ ...props, id: `${e.id}/k${i}`, type: "polyline", pts: L.pts, ...(L.b ? { b: L.b } : {}), closed: true }));
  RKIDS.set(e, out);
  return out;
}
/** Objects that are drawn as a set of other objects: block references, tables, regions (null for the rest). */
export function partsOf(e) {
  if (e.type === "insert") return insertChildren(e);
  if (e.type === "table") return tableChildren(e);
  if (e.type === "region") return regionChildren(e);
  if (AR.ARCH_TYPES.includes(e.type)) return archParts(e);
  return null;
}
const AKIDS = new WeakMap();
const ARCH_PARTS = { wall: AR.wallParts, opening: AR.openingParts, room: AR.roomParts, column: AR.columnParts, beam: AR.beamParts, floor: AR.floorParts, ceiling: AR.ceilingParts, wire: AR.wireParts, section: AR.sectionParts, solid: SO.solidParts, tag: AR.tagParts };
/** What an architectural object draws (walls: their joined edges; doors and windows: their plan symbol; rooms: boundary and label). */
export function archParts(e) {
  const hit = AKIDS.get(e);
  if (hit) return hit;
  const out = ARCH_PARTS[e.type](e).map((k, i) => ({ ...k, id: `${e.id}/a${i}` }));
  AKIDS.set(e, out);
  return out;
}

/**
 * What polygon and fence selection (WPolygon, CPolygon, Fence: core/select.js) see of an object:
 *   pieces  segments, arcs and circles (as pieces() gives them); a point is a zero-length segment, text is its box
 *   area(p) true when p is inside an object that counts as touched anywhere inside it (hatch, table, wipeout), as the
 *           rectangle crossing test does
 *   endless construction lines and rays: never inside a window.
 */
export function selectShape(e) {
  const dot = (p) => ({ k: "seg", a: p, b: p });
  switch (e.type) {
    case "text": return { pieces: textPieces(e) };
    case "attdef": return { pieces: textPieces(asTag(e)) };
    case "dim": { const g = dimGeometry(e); return { pieces: [...dimPieces(e), ...(g.text ? textPieces(g.text) : [])] }; }
    case "leader": { const g = leaderGeometry(e); return { pieces: [...leaderPieces(e), ...(g.text ? textPieces(g.text) : [])] }; }
    case "point": return { pieces: [dot(e.p)] };
    case "hatch": return { pieces: loopSegs(e.loops).map(([a, b]) => ({ k: "seg", a, b })), area: (p) => H.insideHatch(e, p) };
    case "wipeout": return { pieces: wipeSegs(e), area: (p) => G.pointInPolygon(p, e.pts) };
    case "table": { const c = tableCorners(e); return { pieces: tableChildren(e).flatMap((k) => selectShape(k).pieces), area: (p) => G.pointInPolygon(p, c) }; }
    case "insert": {
      // the insertion point counts, as in the rectangle tests (a block whose parts are all elsewhere is still found by it)
      const kids = insertChildren(e).map(selectShape), areas = kids.filter((s) => s.area);
      return { pieces: [dot(e.p), ...kids.flatMap((s) => s.pieces)], ...(areas.length ? { area: (p) => areas.some((s) => s.area(p)) } : {}) };
    }
    case "xline": case "ray": return { pieces: pieces(e), endless: true };
    case "wall": case "opening": case "room": case "column": case "beam": case "floor": case "ceiling": case "wire": case "tag": {
      const kids = archParts(e).map(selectShape), areas = kids.filter((k) => k.area);
      const body = e.type === "wall" ? (e.geom?.body || []) : [];
      return { pieces: kids.flatMap((k) => k.pieces), ...(areas.length || body.length ? { area: (p) => areas.some((k) => k.area(p)) || body.some((pts) => G.pointInPolygon(p, pts)) } : {}) };
    }
    // a box or an extrusion counts as touched anywhere inside its outline (it is solid there), as a hatch does
    case "solid": return { pieces: archParts(e).flatMap((k) => selectShape(k).pieces), ...(e.kind !== "revolve" ? { area: (p) => SO.insideSolidPlan(e, p) } : {}) };
    default: return { pieces: pieces(e) };
  }
}

/** An attribute definition is shown (outside a block) as its tag, like AutoCAD. */
export const asTag = (e) => ({ ...e, value: e.tag });
/** The stored corners of a PEDIT Fit / Spline polyline. */
const validFrame = (f) => !!f && typeof f === "object" && (f.kind === "fit" || f.kind === "spline") && typeof f.closed === "boolean"
  && Array.isArray(f.pts) && f.pts.length >= 2 && f.pts.length <= 100000 && f.pts.every(finPt)
  && (f.b === undefined || (Array.isArray(f.b) && f.b.length === f.pts.length && f.b.every((x) => fin(x) && Math.abs(x) <= 1e6)));
const DIM_KINDS = ["linear", "aligned", "radius", "diameter", "angular"];

export const typeOf = (e) => T[e?.type];
export const entityLabel = (e) => T[e.type]?.label || e.type;
export const bbox = (e) => T[e.type].bbox(e);
export const insideRect = (e, r) => T[e.type].insideRect(e, r);
export const touchesRect = (e, r) => T[e.type].touchesRect(e, r);
export const snapPoints = (e) => T[e.type].snaps(e);
export const grips = (e) => T[e.type].grips(e);
export const moveGrip = (e, i, p) => T[e.type].moveGrip(e, i, p);
export const transform = (e, m) => T[e.type].transform(e, m);
export const entityLength = (e) => T[e.type].length(e);
export const entityArea = (e) => (T[e.type].area ? T[e.type].area(e) : null);
export function isValid(e) {
  if (!e || typeof e !== "object" || typeof e.id !== "string" || !T[e.type] || typeof e.layer !== "string") return false;
  if (e.color !== null && e.color !== undefined && !/^#[0-9a-f]{6}$/i.test(e.color)) return false;
  if (e.style !== undefined && (typeof e.style !== "string" || e.style.length > 255)) return false;      // text style name
  if (e.level !== undefined && (typeof e.level !== "string" || !e.level || e.level.length > 64)) return false;   // its level (core/levels.js)
  if (e.plan !== undefined && e.plan !== "floor" && e.plan !== "ceiling") return false;                     // shown in one plan only (furniture, lighting)
  return T[e.type].valid(e);
}
/**
 * Distance from p to what is drawn (0 = directly on it). tol = the pick box in world units: a hatch counts as hit
 * anywhere inside it, but just less strongly than a line under the cursor, so clicking a wall still picks the wall.
 */
export function hitDistance(e, p, tol = 0) {
  const nearSegs = (segs) => Math.min(...segs.map(([a, b]) => G.pointSegmentDistance(p, a, b)));
  if (e.type === "dim") {
    const g = dimGeometry(e);
    if (G.pointInPolygon(p, textBox(g.text))) return 0;
    return nearSegs(dimSegs(g));
  }
  if (e.type === "leader") {
    const g = leaderGeometry(e);
    if (g.text && G.pointInPolygon(p, textBox(g.text))) return 0;
    return nearSegs(g.segments);
  }
  if (e.type === "hatch") return H.insideHatch(e, p) ? tol * 0.9 : Infinity;
  if (e.type === "point") return G.dist(p, e.p);
  if (e.type === "xline" || e.type === "ray") {                       // exact distance to the infinite line (no long segment)
    const s = G.dot(G.sub(p, e.p), e.d);
    return e.type === "ray" && s < 0 ? G.dist(p, e.p) : Math.abs(G.cross(e.d, G.sub(p, e.p)));
  }
  if (e.type === "wipeout") return G.pointInPolygon(p, e.pts) ? tol * 0.9 : closestPoint(e, p)?.distance ?? Infinity;
  if (e.type === "polyline" && e.w > 0) { const d = closestPoint(e, p)?.distance ?? Infinity; return Math.max(0, d - e.w / 2); }
  if (e.type === "attdef") return hitDistance({ ...asTag(e), type: "text" }, p, tol);   // as its tag text (was asTag alone: endless)
  if (e.type === "insert") { let d = Infinity; for (const c of insertChildren(e)) d = Math.min(d, hitDistance(c, p, tol)); return d; }
  if (e.type === "table") {
    // inside a cell counts as a hit, a little less strongly than a line under the cursor (like a hatch)
    if (G.pointInPolygon(p, tableCorners(e))) return Math.min(tol * 0.9, ...tableChildren(e).filter((k) => k.type === "line").map((k) => G.pointSegmentDistance(p, k.a, k.b)));
    return Math.min(...tableChildren(e).filter((k) => k.type === "line").map((k) => G.pointSegmentDistance(p, k.a, k.b)));
  }
  if (e.type === "region") { let d = Infinity; for (const k of regionChildren(e)) d = Math.min(d, hitDistance(k, p, tol)); return d; }
  if (AR.ARCH_TYPES.includes(e.type)) {
    // inside a wall's body: a near-direct hit (0.15 × the pick box), so a click in a wall picks the wall, not the edge of the
    // floor, ceiling or room along its face half a wall away (found on a full flat, 8d); a line drawn on the wall since still wins
    if (e.type === "wall" && (e.geom?.body || []).some((pts) => G.pointInPolygon(p, pts))) return tol * 0.15;
    // inside a solid's outline: hit, a little less strongly than a line under the cursor (as a hatch)
    if (e.type === "solid" && SO.insideSolidPlan(e, p)) return Math.min(tol * 0.9, ...archParts(e).map((k) => hitDistance(k, p, tol)));
    let d = Infinity;
    for (const k of archParts(e)) d = Math.min(d, hitDistance(k, p, tol));
    if (d === Infinity && e.type === "wall") d = G.dist(p, AR.wallStation(e, p).point || e.a);
    return d;
  }
  if (e.type === "text") {
    // inside the text box counts as a direct hit; otherwise the distance to its outline
    const box = textBox(e);
    if (G.pointInPolygon(p, box)) return 0;
    return Math.min(...textPieces(e).map((s) => G.pointSegmentDistance(p, s.a, s.b)));
  }
  return closestPoint(e, p)?.distance ?? Infinity;
}

/** Deep copy with a new id (for COPY / paste). */
export const cloneEntity = (e, id) => JSON.parse(JSON.stringify({ ...e, id }));
