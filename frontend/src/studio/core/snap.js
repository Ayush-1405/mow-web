// Mood Design Studio — object snaps, ortho, grid snap, picking and window / crossing selection.
import * as E from "./entities.js";
import * as G from "./geom.js";

export const SNAP_TYPES = ["endpoint", "midpoint", "center", "quadrant", "intersection", "nearest"];
export const DEFAULT_OSNAPS = Object.freeze({ endpoint: true, midpoint: true, center: true, quadrant: true, intersection: true, nearest: false });
// lower = preferred when two candidates are equally close
const PRIORITY = { endpoint: 0, intersection: 1, midpoint: 2, center: 3, quadrant: 4, nearest: 9 };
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
export function findSnap(drawing, p, { osnap = DEFAULT_OSNAPS, tol, exclude } = {}) {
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
