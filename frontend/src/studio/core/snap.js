// Mood Design Studio — object snaps, ortho, grid snap, picking and window / crossing selection.
import * as E from "./entities.js";
import * as G from "./geom.js";

export const SNAP_TYPES = ["endpoint", "midpoint", "center", "node", "quadrant", "intersection", "insertion", "perpendicular", "tangent", "nearest"];
export const DEFAULT_OSNAPS = Object.freeze({ endpoint: true, midpoint: true, center: true, node: true, quadrant: true, intersection: true, insertion: true, perpendicular: false, tangent: false, nearest: false });
// lower = preferred when two candidates are equally close
const PRIORITY = { endpoint: 0, node: 0.5, intersection: 1, insertion: 2, midpoint: 3, center: 4, quadrant: 5, perpendicular: 6, tangent: 7, nearest: 9 };
const MAX_NEAR = 60;

/** Editable entities whose padded bounding box contains p (closest-first, capped). */
export function nearEntities(drawing, p, tol, opts = {}) {
  const { editableOnly = false, includeHidden = false, exclude } = opts;
  const out = [];
  const src = includeHidden ? Object.values(drawing.doc.entities) : drawing.visible();
  for (const e of src) {
    if (exclude && exclude.has(e.id)) continue;
    if (editableOnly && !drawing.isEditable(e)) continue;
    if (!G.bboxContainsPoint(drawing.bbox(e.id), p, tol)) continue;
    let d = E.hitDistance(e, p, tol);
    // circles and arcs are also "near" when the cursor is at their centre (centre snap without touching the curve)
    if (d > tol && opts.centers && (e.type === "circle" || e.type === "arc") && Math.hypot(e.c.x - p.x, e.c.y - p.y) <= tol / 1.5) d = tol;
    if (d <= tol) out.push({ e, d });
  }
  out.sort((a, b) => a.d - b.d);
  return out.slice(0, MAX_NEAR);
}

/**
 * Find the snap point for cursor p.
 * opts: { osnap: {endpoint,..}|null, tol (world units), exclude: Set<id> }
 * Returns { point, type, entityId } or null.
 */
export function findSnap(drawing, p, { osnap = DEFAULT_OSNAPS, tol, exclude, base = null } = {}) {
  if (!osnap || !tol) return null;
  const near = nearEntities(drawing, p, tol * 1.5, { exclude, centers: !!osnap.center });
  let best = null;
  const consider = (type, point, entityId) => {
    if (!osnap[type] || !G.isFinitePoint(point)) return;
    const d = G.dist(point, p);
    if (d > tol) return;
    if (!best || d < best.d - 1e-9 || (Math.abs(d - best.d) <= 1e-9 && PRIORITY[type] < PRIORITY[best.type])) best = { point: { ...point }, type, entityId, d };
  };
  for (const { e } of near) for (const s of E.snapPoints(e)) consider(s.type, s.point, e.id);
  if (osnap.intersection) {
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
      for (const q of E.intersections(near[i].e, near[j].e)) consider("intersection", q, near[i].e.id);
    }
  }
  // from the last point: perpendicular to a line / circle, tangent to a circle or arc
  if (base && (osnap.perpendicular || osnap.tangent)) {
    for (const { e } of near) for (const pc of E.pieces(e)) {
      if (pc.k === "seg") {
        if (!osnap.perpendicular) continue;
        const r = G.closestOnSegment(base, pc.a, pc.b);
        if (r.t > 1e-9 && r.t < 1 - 1e-9) consider("perpendicular", r.point, e.id);
        continue;
      }
      const dc = G.dist(base, pc.c);
      const onCurve = (q) => pc.k === "circle" || G.angleInArc(G.angleOf(pc.c, q), pc.a0, pc.a1);
      if (osnap.perpendicular && dc > 1e-9) for (const k of [1, -1]) { const q = G.add(pc.c, G.mul(G.normalize(G.sub(base, pc.c)), k * pc.r)); if (onCurve(q)) consider("perpendicular", q, e.id); }
      if (osnap.tangent && dc > pc.r + 1e-9) {
        const a = G.angleOf(pc.c, base), h = Math.acos(pc.r / dc);
        for (const q of [G.arcPoint(pc.c, pc.r, a + h), G.arcPoint(pc.c, pc.r, a - h)]) if (onCurve(q)) consider("tangent", q, e.id);
      }
    }
  }
  if (!best && osnap.nearest && near.length) {
    const c = E.closestPoint(near[0].e, p);
    if (c) best = { point: c.point, type: "nearest", entityId: near[0].e.id, d: c.distance };
  }
  return best ? { point: best.point, type: best.type, entityId: best.entityId } : null;
}

/** Ortho: constrain p to the horizontal or vertical through base (whichever is closer). */
export function orthoPoint(base, p) {
  if (!base) return p;
  return Math.abs(p.x - base.x) >= Math.abs(p.y - base.y) ? { x: p.x, y: base.y } : { x: base.x, y: p.y };
}

export const gridSnap = (p, size) => (size > 0 ? { x: Math.round(p.x / size) * size, y: Math.round(p.y / size) * size } : p);

/** Topmost editable entity under p within tol (later in draw order = on top). */
export function pickAt(drawing, p, tol) {
  let best = null;
  const order = drawing.doc.order;
  for (let i = order.length - 1; i >= 0; i--) {
    const e = drawing.doc.entities[order[i]];
    if (!e || !drawing.isEditable(e)) continue;
    if (!G.bboxContainsPoint(drawing.bbox(e.id), p, tol)) continue;
    const d = E.hitDistance(e, p, tol);
    if (d <= tol && (!best || d < best.d - tol * 0.25)) best = { id: e.id, d };
  }
  return best?.id ?? null;
}

/**
 * Rectangle selection. Window (dragged left-to-right): entities entirely inside.
 * Crossing (dragged right-to-left): entities inside or touching the rectangle — tested on the real geometry, not just boxes.
 */
export function rectSelect(drawing, rect, mode) {
  const ids = [];
  for (const e of drawing.visible()) {
    if (!drawing.isEditable(e)) continue;
    const b = drawing.bbox(e.id);
    if (!G.bboxOverlaps(b, rect)) continue;
    if (mode === "window" ? E.insideRect(e, rect) : (G.bboxContains(rect, b) || E.touchesRect(e, rect))) ids.push(e.id);
  }
  return ids;
}

// ------------------------------------------------------------------ polar tracking and object snap tracking
/**
 * Alignment guides near the cursor. Polar: rays from the base point at multiples of `polarInc` (radians).
 * Object snap tracking: horizontal and vertical lines through the `acquired` snap points (points the cursor paused on).
 * When two guides cross near the cursor the point snaps to the crossing; otherwise it moves onto the nearest guide.
 * tol is in world units. Returns { point, guides: [{ from, angle, kind: "polar"|"track", type? }] } or null.
 */
export function trackPoint({ raw, base = null, polarInc = 0, acquired = [], tol }) {
  if (!raw || !(tol > 0)) return null;
  const lines = [];
  if (base && polarInc > 0 && G.dist(base, raw) > tol) {
    const ang = Math.round(G.angleOf(base, raw) / polarInc) * polarInc;
    lines.push({ from: base, angle: ang, kind: "polar" });
  }
  for (const a of acquired) {
    if (base && G.samePoint(a.point, base, 1e-9) && polarInc > 0) continue;   // polar already covers the base point
    lines.push({ from: a.point, angle: 0, kind: "track", type: a.type }, { from: a.point, angle: Math.PI / 2, kind: "track", type: a.type });
  }
  const near = [];
  for (const l of lines) {
    const d = { x: Math.cos(l.angle), y: Math.sin(l.angle) };
    const v = G.sub(raw, l.from);
    const off = Math.abs(G.cross(d, v));
    if (off > tol) continue;
    if (l.kind === "polar" && G.dot(v, d) <= 0) continue;   // a polar guide is a ray, not a whole line
    near.push({ ...l, d, off });
  }
  if (!near.length) return null;
  near.sort((p, q) => p.off - q.off);
  // two guides that cross near the cursor: use the crossing
  for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
    const p = near[i], q = near[j];
    if (Math.abs(G.cross(p.d, q.d)) < 1e-9) continue;
    const r = G.segmentIntersection(p.from, G.add(p.from, p.d), q.from, G.add(q.from, q.d), { infiniteA: true, infiniteB: true });
    if (r.kind === "point" && G.dist(r.point, raw) <= tol * 1.5) return { point: r.point, guides: [p, q].map(({ from, angle, kind, type }) => ({ from, angle, kind, type })) };
  }
  const g = near[0];
  const t = G.dot(G.sub(raw, g.from), g.d);
  return { point: G.add(g.from, G.mul(g.d, t)), guides: [{ from: g.from, angle: g.angle, kind: g.kind, type: g.type }] };
}
