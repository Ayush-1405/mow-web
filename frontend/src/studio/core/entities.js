// Mood Design Studio — drawing entities. Each entity type implements one interface (see ENTITY below).
// Geometry is stored in millimetres, world coordinates, y up. Angles in radians; arcs run counter-clockwise a0 -> a1.
//   line      { a, b }
//   polyline  { pts: [..], closed }
//   circle    { c, r }
//   arc       { c, r, a0, a1 }
//   text      { p, h, rot, value, hAlign: left|center|right, vAlign: baseline|bottom|middle|top, wf } (value may hold \n lines)
// Optional:   polyline.fill = true -> drawn as a solid area (imported solid hatches / 2D solids)
// Common:     { id, type, layer, color: null|"#rrggbb" (null = ByLayer), linetype: null|name, lineweight: null|mm }
import * as G from "./geom.js";

export const ENTITY_TYPES = ["line", "polyline", "circle", "arc", "text"];
export const TEXT_LINE_SPACING = 1.6667;     // AutoCAD's default multi-line spacing (x text height)
const TEXT_CHAR_WIDTH = 0.62;                 // approximate advance per character (x height) for extents
export const LINETYPES = ["continuous", "dashed", "hidden", "center", "dot"];
export const LINEWEIGHTS = [0, 0.09, 0.13, 0.18, 0.25, 0.35, 0.5, 0.7, 1.0];

const fin = (n) => typeof n === "number" && Number.isFinite(n);
const finPt = (p) => p && fin(p.x) && fin(p.y);
const cp = (p) => ({ x: p.x, y: p.y });

// primitive pieces used for intersections / snapping
function pieces(e) {
  switch (e.type) {
    case "line": return [{ k: "seg", a: e.a, b: e.b }];
    case "polyline": {
      const out = [];
      for (let i = 1; i < e.pts.length; i++) out.push({ k: "seg", a: e.pts[i - 1], b: e.pts[i] });
      if (e.closed && e.pts.length > 2) out.push({ k: "seg", a: e.pts[e.pts.length - 1], b: e.pts[0] });
      return out;
    }
    case "circle": return [{ k: "circle", c: e.c, r: e.r }];
    case "arc": return [{ k: "arc", c: e.c, r: e.r, a0: e.a0, a1: e.a1 }];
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
  const out = [];
  for (const p of pieces(e1)) for (const q of pieces(e2)) out.push(...piecesIntersect(p, q));
  return out;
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
export function textLines(e) { return String(e.value).split("\n"); }
/** Corners of the text box in world coordinates (rotated about the insertion point). */
export function textBox(e) {
  const lines = textLines(e);
  const w = Math.max(...lines.map((l) => l.length), 1) * TEXT_CHAR_WIDTH * e.h * (e.wf || 1);
  const n = lines.length;
  const totalH = e.h + (n - 1) * e.h * TEXT_LINE_SPACING;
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
    bbox: (e) => G.bboxOf(e.pts),
    insideRect: (e, r) => e.pts.every((p) => G.bboxContainsPoint(r, p)),
    touchesRect: (e, r) => pieces(e).some((s) => G.segmentIntersectsRect(s.a, s.b, r)),
    snaps: (e) => [
      ...e.pts.map((p) => ({ type: "endpoint", point: p })),
      ...pieces(e).map((s) => ({ type: "midpoint", point: G.mid(s.a, s.b) })),
    ],
    grips: (e) => e.pts,
    moveGrip: (e, i, p) => ({ ...e, pts: e.pts.map((q, k) => (k === i ? cp(p) : q)) }),
    transform: (e, m) => ({ ...e, pts: e.pts.map((p) => G.mApply(m, p)) }),
    length: (e) => G.polylineLength(e.pts, e.closed),
    area: (e) => (e.closed && e.pts.length > 2 ? G.polygonArea(e.pts) : null),
    valid: (e) => Array.isArray(e.pts) && e.pts.length >= 2 && e.pts.length <= 100000 && e.pts.every(finPt) && G.polylineLength(e.pts) >= G.TOL.zeroLength
      && (e.fill === undefined || typeof e.fill === "boolean"),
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
    snaps: (e) => [{ type: "endpoint", point: e.p }],
    grips: (e) => [e.p],
    moveGrip: (e, i, p) => ({ ...e, p: cp(p) }),
    transform: (e, m) => {
      // text stays readable when mirrored (like AutoCAD's MIRRTEXT = 0): only its position and direction follow
      const dir = G.mApply(m, G.add(e.p, { x: Math.cos(e.rot || 0), y: Math.sin(e.rot || 0) }));
      const p = G.mApply(m, e.p);
      let rot = G.angleOf(p, dir);
      if (G.mDet(m) < 0) rot += Math.PI;
      return { ...e, p, rot: G.normAngle(rot), h: e.h * G.mUniformScale(m) };
    },
    length: () => 0,
    valid: (e) => finPt(e.p) && fin(e.h) && e.h > 0 && fin(e.rot ?? 0) && typeof e.value === "string" && e.value.length > 0 && e.value.length <= 20000
      && (e.wf === undefined || (fin(e.wf) && e.wf > 0)),
  },
};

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
  return T[e.type].valid(e);
}
export function hitDistance(e, p) {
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
