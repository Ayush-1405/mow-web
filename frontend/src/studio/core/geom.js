// Mood Design Studio — computational geometry (2D, millimetres, y axis up).
// Pure functions, no rendering. Every tolerance is explicit and named for the operation it serves.

export const TOL = Object.freeze({
  coincident: 1e-6,     // mm: two points are the same point
  parallel: 1e-12,      // |cross| of unit directions below this = parallel
  zeroLength: 1e-6,     // mm: a segment shorter than this is degenerate
  angle: 1e-12,         // rad
  onSegment: 1e-7,      // parameter slack when testing t in [0,1]
});

export const TAU = Math.PI * 2;

// ---------------------------------------------------------------- vectors
export const v = (x, y) => ({ x, y });
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a, k) => ({ x: a.x * k, y: a.y * k });
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const cross = (a, b) => a.x * b.y - a.y * b.x;
export const len = (a) => Math.hypot(a.x, a.y);
export const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
export const dist3 = (a, b) => Math.hypot(b.x - a.x, b.y - a.y, (b.z || 0) - (a.z || 0));
export const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const samePoint = (a, b, tol = TOL.coincident) => Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol;
export function normalize(a) {
  const l = len(a);
  if (l < TOL.zeroLength) return null;
  return { x: a.x / l, y: a.y / l };
}
export const isFinitePoint = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);

/** Direction of b seen from a, radians in (-π, π], atan2 keeps the quadrant. */
export const angleOf = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
/** Normalise an angle to [0, 2π). */
export function normAngle(t) { t %= TAU; return t < 0 ? t + TAU : t; }
export const polar = (base, d, ang) => ({ x: base.x + d * Math.cos(ang), y: base.y + d * Math.sin(ang) });
/** CCW sweep from a0 to a1, in [0, 2π). */
export const ccwSweep = (a0, a1) => normAngle(a1 - a0);
/** Is angle t inside the CCW arc a0 -> a1 (inclusive, with tolerance)? */
export function angleInArc(t, a0, a1, tol = 1e-9) {
  const sweep = ccwSweep(a0, a1) || TAU;
  const d = normAngle(t - a0);
  return d <= sweep + tol || d >= TAU - tol;
}

// ---------------------------------------------------------------- points & segments
export function projectOnLine(p, a, b) {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  if (l2 < TOL.zeroLength * TOL.zeroLength) return { point: { ...a }, t: 0 };
  const t = dot(sub(p, a), ab) / l2;
  return { point: add(a, mul(ab, t)), t };
}
export function closestOnSegment(p, a, b) {
  const { t } = projectOnLine(p, a, b);
  const tc = Math.max(0, Math.min(1, t));
  return { point: lerp(a, b, tc), t: tc };
}
export const pointSegmentDistance = (p, a, b) => dist(p, closestOnSegment(p, a, b).point);
export function pointLineDistance(p, a, b) {
  const l = dist(a, b);
  if (l < TOL.zeroLength) return dist(p, a);
  return Math.abs(cross(sub(b, a), sub(p, a))) / l;
}

/**
 * Intersection of segments ab and cd.
 * Returns { kind: "point", point, t, u } | { kind: "overlap", points:[p,q] } | { kind: "none" } | { kind: "parallel" }.
 * Never returns NaN coordinates.
 */
export function segmentIntersection(a, b, c, d, { infiniteA = false, infiniteB = false } = {}) {
  const r = sub(b, a), s = sub(d, c);
  const rl = len(r), sl = len(s);
  if (rl < TOL.zeroLength || sl < TOL.zeroLength) return { kind: "none" };
  const denom = cross(r, s);
  const qp = sub(c, a);
  if (Math.abs(denom) <= TOL.parallel * rl * sl) {
    // parallel: collinear?
    if (Math.abs(cross(qp, r)) > TOL.coincident * rl) return { kind: "parallel" };
    if (infiniteA || infiniteB) return { kind: "overlap", points: [] };
    const rr = dot(r, r);
    let t0 = dot(qp, r) / rr, t1 = t0 + dot(s, r) / rr;
    if (t0 > t1) [t0, t1] = [t1, t0];
    const lo = Math.max(0, t0), hi = Math.min(1, t1);
    if (lo > hi + TOL.onSegment) return { kind: "none" };
    if (Math.abs(hi - lo) * rl <= TOL.coincident) return { kind: "point", point: lerp(a, b, lo), t: lo, u: null };
    return { kind: "overlap", points: [lerp(a, b, lo), lerp(a, b, hi)] };
  }
  const t = cross(qp, s) / denom;
  const u = cross(qp, r) / denom;
  const e = TOL.onSegment;
  if ((!infiniteA && (t < -e || t > 1 + e)) || (!infiniteB && (u < -e || u > 1 + e))) return { kind: "none" };
  return { kind: "point", point: add(a, mul(r, t)), t, u };
}

/** Intersections of segment ab (or the infinite line if `infinite`) with circle (c, r). */
export function segmentCircleIntersections(a, b, c, r, infinite = false) {
  const d = sub(b, a);
  const f = sub(a, c);
  const A = dot(d, d);
  if (A < TOL.zeroLength * TOL.zeroLength || !(r > 0)) return [];
  const B = 2 * dot(f, d);
  const C = dot(f, f) - r * r;
  let disc = B * B - 4 * A * C;
  const scale = Math.max(1, B * B, Math.abs(4 * A * C));
  if (disc < 0) { if (disc > -1e-12 * scale) disc = 0; else return []; }
  const sq = Math.sqrt(disc);
  const ts = disc === 0 ? [-B / (2 * A)] : [(-B - sq) / (2 * A), (-B + sq) / (2 * A)];
  return ts.filter((t) => infinite || (t >= -TOL.onSegment && t <= 1 + TOL.onSegment)).map((t) => ({ point: add(a, mul(d, t)), t }));
}

/** Intersections of two circles. Coincident circles return []. */
export function circleCircleIntersections(c1, r1, c2, r2) {
  const d = dist(c1, c2);
  if (d < TOL.coincident) return [];
  if (d > r1 + r2 + TOL.coincident || d < Math.abs(r1 - r2) - TOL.coincident) return [];
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h2 = r1 * r1 - a * a;
  const h = h2 > 0 ? Math.sqrt(h2) : 0;
  const pm = add(c1, mul(sub(c2, c1), a / d));
  if (h < TOL.coincident) return [pm];
  const ox = (-(c2.y - c1.y) * h) / d, oy = ((c2.x - c1.x) * h) / d;
  return [{ x: pm.x + ox, y: pm.y + oy }, { x: pm.x - ox, y: pm.y - oy }];
}

// ---------------------------------------------------------------- circles & arcs
/** Circle through three points (circumcircle). null if collinear. */
export function circleFrom3(p1, p2, p3) {
  const d = 2 * (p1.x * (p2.y - p3.y) + p2.x * (p3.y - p1.y) + p3.x * (p1.y - p2.y));
  const scale = Math.max(dist(p1, p2), dist(p2, p3), dist(p1, p3));
  if (Math.abs(d) < 1e-12 * scale * scale || scale < TOL.zeroLength) return null;
  const s1 = p1.x * p1.x + p1.y * p1.y, s2 = p2.x * p2.x + p2.y * p2.y, s3 = p3.x * p3.x + p3.y * p3.y;
  const c = {
    x: (s1 * (p2.y - p3.y) + s2 * (p3.y - p1.y) + s3 * (p1.y - p2.y)) / d,
    y: (s1 * (p3.x - p2.x) + s2 * (p1.x - p3.x) + s3 * (p2.x - p1.x)) / d,
  };
  return { c, r: dist(c, p1) };
}

/** Arc through start, a point on the arc, and end. Returns { c, r, a0, a1 } with CCW a0 -> a1, or null. */
export function arcFrom3(s, m, e) {
  const circ = circleFrom3(s, m, e);
  if (!circ) return null;
  const { c, r } = circ;
  const as = angleOf(c, s), am = angleOf(c, m), ae = angleOf(c, e);
  // if the middle point lies on the CCW path s -> e, the arc is CCW from s; otherwise CCW from e to s
  return angleInArc(am, as, ae) ? { c, r, a0: normAngle(as), a1: normAngle(ae) } : { c, r, a0: normAngle(ae), a1: normAngle(as) };
}

export const arcPoint = (c, r, a) => ({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
export const arcLength = (r, a0, a1) => r * (ccwSweep(a0, a1) || TAU);
export const circumference = (r) => TAU * r;
export const circleArea = (r) => Math.PI * r * r;

/** Exact bounding box of a CCW arc (includes the quadrant points it passes). */
export function arcBBox(c, r, a0, a1) {
  const pts = [arcPoint(c, r, a0), arcPoint(c, r, a1)];
  for (const q of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) if (angleInArc(q, a0, a1)) pts.push(arcPoint(c, r, q));
  return bboxOf(pts);
}

/**
 * The arc of a polyline segment a -> b with bulge = tan(sweep / 4) (positive = counter-clockwise from a to b), as a
 * counter-clockwise arc { c, r, a0, a1 } (for a negative bulge it runs from b back to a). Same rule as AutoCAD.
 */
export function bulgeArc(a, b, bulge) {
  const theta = 4 * Math.atan(bulge);
  const chord = dist(a, b);
  const r = chord / (2 * Math.sin(Math.abs(theta) / 2));
  const m = mid(a, b);
  const h = r * Math.cos(Math.abs(theta) / 2);
  const d = normalize(sub(b, a));
  const left = { x: -d.y, y: d.x };
  const c = add(m, mul(left, h * (bulge > 0 ? 1 : -1)));
  const aa = angleOf(c, a), ab = angleOf(c, b);
  return bulge > 0 ? { c, r, a0: normAngle(aa), a1: normAngle(ab) } : { c, r, a0: normAngle(ab), a1: normAngle(aa) };
}
/** Bulge of the arc that leaves a in direction `tangent` and ends at b (PLINE arc mode). */
export function bulgeFromTangent(a, tangent, b) {
  const ch = sub(b, a);
  const phi = Math.atan2(cross(tangent, ch), dot(tangent, ch));     // angle from the tangent to the chord
  return Math.tan(phi / 2);                                          // sweep = 2·phi, bulge = tan(sweep / 4)
}
/** Area between an arc and its chord (the circular segment). */
export const segmentArea = (r, sweep) => (r * r * (sweep - Math.sin(sweep))) / 2;

// ---------------------------------------------------------------- polygons
/** Signed area (shoelace). Positive = counter-clockwise. */
export function signedArea(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a += p.x * q.y - q.x * p.y; }
  return a / 2;
}
export const polygonArea = (pts) => Math.abs(signedArea(pts));
export function polylineLength(pts, closed = false) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  if (closed && pts.length >= 2) l += dist(pts[pts.length - 1], pts[0]);
  return l;
}
export function polygonCentroid(pts) {
  const A = signedArea(pts);
  if (Math.abs(A) < 1e-12) return null;
  let cx = 0, cy = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n], k = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * k; cy += (p.y + q.y) * k;
  }
  return { x: cx / (6 * A), y: cy / (6 * A) };
}
/** Point in polygon (even-odd ray cast). Points on the boundary count as inside. */
export function pointInPolygon(p, pts, tol = TOL.coincident) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[j], b = pts[i];
    if (pointSegmentDistance(p, a, b) <= tol) return true;
    if ((b.y > p.y) !== (a.y > p.y) && p.x < ((a.x - b.x) * (p.y - b.y)) / (a.y - b.y) + b.x) inside = !inside;
  }
  return inside;
}
/** True if the closed polygon's edges cross each other (non-adjacent edges). */
export function isSelfIntersecting(pts) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      if (j === i || (j + 1) % n === i || (i + 1) % n === j) continue;
      const r = segmentIntersection(a, b, pts[j], pts[(j + 1) % n]);
      if (r.kind === "point" || r.kind === "overlap") return true;
    }
  }
  return false;
}
/** Net area of an outer boundary minus holes (each must be a valid simple polygon inside it). */
export function areaWithHoles(outer, holes = []) {
  if (outer.length < 3 || isSelfIntersecting(outer)) return { ok: false, error: "The outer boundary is not a valid closed shape." };
  let a = polygonArea(outer);
  for (const h of holes) {
    if (h.length < 3 || isSelfIntersecting(h)) return { ok: false, error: "A hole is not a valid closed shape." };
    if (!h.every((p) => pointInPolygon(p, outer))) return { ok: false, error: "A hole lies outside the boundary." };
    a -= polygonArea(h);
  }
  return { ok: true, area: a };
}

// ---------------------------------------------------------------- bounding boxes
export function bboxOf(pts) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) { if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y; if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y; }
  return { minX, minY, maxX, maxY };
}
export function bboxUnion(a, b) {
  if (!a) return b; if (!b) return a;
  return { minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) };
}
export const bboxContains = (outer, inner) => inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minY >= outer.minY && inner.maxY <= outer.maxY;
export const bboxOverlaps = (a, b) => a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
export const bboxContainsPoint = (b, p, pad = 0) => p.x >= b.minX - pad && p.x <= b.maxX + pad && p.y >= b.minY - pad && p.y <= b.maxY + pad;
export const rectFromCorners = (p, q) => ({ minX: Math.min(p.x, q.x), minY: Math.min(p.y, q.y), maxX: Math.max(p.x, q.x), maxY: Math.max(p.y, q.y) });
export const bboxCorners = (b) => [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.minY }, { x: b.maxX, y: b.maxY }, { x: b.minX, y: b.maxY }];

/** Does segment ab touch the axis-aligned rectangle? (inside, or crossing an edge) */
export function segmentIntersectsRect(a, b, r) {
  if (bboxContainsPoint(r, a) || bboxContainsPoint(r, b)) return true;
  if (!bboxOverlaps(rectFromCorners(a, b), r)) return false;
  const c = bboxCorners(r);
  for (let i = 0; i < 4; i++) { const k = segmentIntersection(a, b, c[i], c[(i + 1) % 4]).kind; if (k === "point" || k === "overlap") return true; }
  return false;
}
/** Does the CCW arc (or full circle when a0==null) touch the rectangle? */
export function arcIntersectsRect(c, r, a0, a1, rect) {
  const full = a0 === null || a0 === undefined;
  if (full) {
    // circle touches rect if nearest rect point is within r and farthest corner is beyond r (or circle inside)
    const nx = Math.max(rect.minX, Math.min(c.x, rect.maxX)), ny = Math.max(rect.minY, Math.min(c.y, rect.maxY));
    if (Math.hypot(nx - c.x, ny - c.y) > r) return false;
    const far = Math.max(...bboxCorners(rect).map((p) => dist(p, c)));
    return far >= r;
  }
  if (bboxContainsPoint(rect, arcPoint(c, r, a0)) || bboxContainsPoint(rect, arcPoint(c, r, a1))) return true;
  const cs = bboxCorners(rect);
  for (let i = 0; i < 4; i++) {
    for (const h of segmentCircleIntersections(cs[i], cs[(i + 1) % 4], c, r)) if (angleInArc(angleOf(c, h.point), a0, a1)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- affine transforms
// 2D affine matrix [a, b, c, d, e, f]:  x' = a x + c y + e ;  y' = b x + d y + f
export const M_IDENTITY = Object.freeze([1, 0, 0, 1, 0, 0]);
export const mTranslate = (dx, dy) => [1, 0, 0, 1, dx, dy];
export function mRotate(rad, about = { x: 0, y: 0 }) {
  const c = Math.cos(rad), s = Math.sin(rad);
  return [c, s, -s, c, about.x - c * about.x + s * about.y, about.y - s * about.x - c * about.y];
}
export const mScale = (k, about = { x: 0, y: 0 }) => [k, 0, 0, k, about.x * (1 - k), about.y * (1 - k)];
/** Mirror about the line through p and q. */
export function mMirror(p, q) {
  const ang = angleOf(p, q), c = Math.cos(2 * ang), s = Math.sin(2 * ang);
  // reflection about a line through origin at angle ang, conjugated by translation to p
  return mMultiply(mTranslate(p.x, p.y), mMultiply([c, s, s, -c, 0, 0], mTranslate(-p.x, -p.y)));
}
/** m1 ∘ m2 (apply m2 first, then m1). */
export function mMultiply(m1, m2) {
  const [a1, b1, c1, d1, e1, f1] = m1, [a2, b2, c2, d2, e2, f2] = m2;
  return [a1 * a2 + c1 * b2, b1 * a2 + d1 * b2, a1 * c2 + c1 * d2, b1 * c2 + d1 * d2, a1 * e2 + c1 * f2 + e1, b1 * e2 + d1 * f2 + f1];
}
export const mApply = (m, p) => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });
/** Determinant sign < 0 means the transform mirrors (flips orientation). */
export const mDet = (m) => m[0] * m[3] - m[1] * m[2];
/** Uniform scale factor of a similarity transform (rotation/uniform scale/mirror). */
export const mUniformScale = (m) => Math.sqrt(Math.abs(mDet(m)));
/** Rotation angle of a similarity transform. */
export const mRotation = (m) => Math.atan2(m[1], m[0]);
