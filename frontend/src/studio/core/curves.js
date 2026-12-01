// Mood Design Studio — ellipse and spline geometry (pure functions, mm, radians, y up).
//   ellipse { c, ax: major-axis vector from the centre, ratio: minor / major (0 < ratio <= 1), t0, t1: parameters (ccw) }
//           point(t) = c + ax·cos t + bx·sin t, with bx = ratio · ax rotated +90°. A full ellipse has t0 = 0, t1 = 2π.
//   spline  { deg: 1..3, ctrl: [points], knots: [non-decreasing, ctrl.length + deg + 1], fit?: [points it passes through] }
import * as G from "./geom.js";

// ------------------------------------------------------------------ ellipse
export const ellipseB = (e) => ({ x: -e.ax.y * e.ratio, y: e.ax.x * e.ratio });
export const ellipseSweep = (e) => G.ccwSweep(e.t0, e.t1) || G.TAU;
export const isFullEllipse = (e) => Math.abs(ellipseSweep(e) - G.TAU) < 1e-9;
export function ellipsePoint(e, t) {
  const b = ellipseB(e), c = Math.cos(t), s = Math.sin(t);
  return { x: e.c.x + e.ax.x * c + b.x * s, y: e.c.y + e.ax.y * c + b.y * s };
}
/** Points along the ellipse (enough that the chord error stays tiny at drawing scale). */
export function ellipsePoints(e, n) {
  const sw = ellipseSweep(e);
  const m = n || Math.max(8, Math.ceil((256 * sw) / G.TAU));
  const out = [];
  for (let i = 0; i <= m; i++) out.push(ellipsePoint(e, e.t0 + (sw * i) / m));
  return out;
}
export function ellipseBBox(e) {
  const b = ellipseB(e);
  const pts = isFullEllipse(e) ? [] : [ellipsePoint(e, e.t0), ellipsePoint(e, e.t1)];
  // x(t) is extreme where tan t = b.x / ax.x; y(t) where tan t = b.y / ax.y
  for (const t of [Math.atan2(b.x, e.ax.x), Math.atan2(b.y, e.ax.y)]) {
    for (const tt of [t, t + Math.PI]) if (isFullEllipse(e) || G.angleInArc(G.normAngle(tt), G.normAngle(e.t0), G.normAngle(e.t1))) pts.push(ellipsePoint(e, tt));
  }
  return G.bboxOf(pts);
}
/** Ramanujan's second approximation for the full perimeter; partial ellipses are summed numerically. */
export function ellipseLength(e) {
  const a = G.len(e.ax), b = a * e.ratio;
  if (isFullEllipse(e)) { const h = ((a - b) / (a + b)) ** 2; return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h))); }
  return G.polylineLength(ellipsePoints(e, 2048));
}
export const ellipseArea = (e) => (isFullEllipse(e) ? Math.PI * G.len(e.ax) * G.len(e.ax) * e.ratio : null);
/** Apply an affine similarity (move / rotate / uniform scale / mirror). */
export function ellipseTransform(e, m) {
  const c = G.mApply(m, e.c);
  const tip = G.mApply(m, G.add(e.c, e.ax));
  const out = { ...e, c, ax: G.sub(tip, c) };
  if (G.mDet(m) < 0 && !isFullEllipse(e)) { out.t0 = G.normAngle(-e.t1); out.t1 = G.normAngle(-e.t0); }
  return out;
}
/** Parameter of the point on the ellipse nearest p (sampled then refined by Newton steps). */
export function ellipseParamAt(e, p) {
  const sw = ellipseSweep(e);
  let best = e.t0, bd = Infinity;
  for (let i = 0; i <= 360; i++) { const t = e.t0 + (sw * i) / 360; const d = G.dist(ellipsePoint(e, t), p); if (d < bd) { bd = d; best = t; } }
  const b = ellipseB(e);
  for (let k = 0; k < 8; k++) {
    const c = Math.cos(best), s = Math.sin(best);
    const P = ellipsePoint(e, best);
    const d1 = { x: -e.ax.x * s + b.x * c, y: -e.ax.y * s + b.y * c };
    const d2 = { x: -e.ax.x * c - b.x * s, y: -e.ax.y * c - b.y * s };
    const r = G.sub(P, p);
    const f = G.dot(r, d1), df = G.dot(d1, d1) + G.dot(r, d2);
    if (Math.abs(df) < 1e-12) break;
    const nt = best - f / df;
    if (!isFullEllipse(e) && !G.angleInArc(G.normAngle(nt), G.normAngle(e.t0), G.normAngle(e.t1))) break;
    if (Math.abs(nt - best) < 1e-13) { best = nt; break; }
    best = nt;
  }
  return best;
}

// ------------------------------------------------------------------ B-spline
function findSpan(knots, deg, n, t) {
  // n = number of control points - 1
  if (t >= knots[n + 1]) return n;
  if (t <= knots[deg]) return deg;
  let lo = deg, hi = n + 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t < knots[mid]) hi = mid; else lo = mid; }
  return lo;
}
function basis(knots, deg, span, t) {
  const N = [1], left = [], right = [];
  for (let j = 1; j <= deg; j++) {
    left[j] = t - knots[span + 1 - j]; right[j] = knots[span + j] - t;
    let saved = 0;
    for (let r = 0; r < j; r++) {
      const den = right[r + 1] + left[j - r];
      const tmp = den === 0 ? 0 : N[r] / den;
      N[r] = saved + right[r + 1] * tmp;
      saved = left[j - r] * tmp;
    }
    N[j] = saved;
  }
  return N;
}
export const splineDomain = (s) => [s.knots[s.deg], s.knots[s.ctrl.length]];
export function splinePoint(s, t) {
  const n = s.ctrl.length - 1;
  const span = findSpan(s.knots, s.deg, n, t);
  const N = basis(s.knots, s.deg, span, t);
  let x = 0, y = 0;
  for (let i = 0; i <= s.deg; i++) { const P = s.ctrl[span - s.deg + i]; x += N[i] * P.x; y += N[i] * P.y; }
  return { x, y };
}
/** Points along the spline, `per` samples per knot span (capped so huge splines stay fast). */
export function splinePoints(s, per = 16) {
  const [a, b] = splineDomain(s);
  const spans = [];
  for (let i = s.deg; i < s.ctrl.length; i++) if (s.knots[i + 1] > s.knots[i]) spans.push([s.knots[i], s.knots[i + 1]]);
  const k = Math.max(2, Math.min(per, Math.floor(6000 / Math.max(1, spans.length))));
  const out = [splinePoint(s, a)];
  for (const [u0, u1] of spans) for (let j = 1; j <= k; j++) out.push(splinePoint(s, u0 + ((u1 - u0) * j) / k));
  if (!spans.length) out.push(splinePoint(s, b));
  return out;
}
/** Solve A x = B (dense, partial pivoting). Rows of B are {x, y}. */
function solve(A, B) {
  const n = A.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-14) return null;
    [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      B[r] = { x: B[r].x - f * B[c].x, y: B[r].y - f * B[c].y };
    }
  }
  const X = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let x = B[r].x, y = B[r].y;
    for (let k = r + 1; k < n; k++) { x -= A[r][k] * X[k].x; y -= A[r][k] * X[k].y; }
    X[r] = { x: x / A[r][r], y: y / A[r][r] };
  }
  return X;
}
export const MAX_FIT_POINTS = 400;
/**
 * Spline through the fit points (global interpolation, chord-length parameters, averaged knots — the usual
 * CAD "fit" method). Degree 3 when there are 4+ points. Returns null when the points do not define a curve.
 */
export function splineThrough(fit) {
  const pts = [];
  for (const p of fit) if (!pts.length || G.dist(p, pts[pts.length - 1]) > 1e-9) pts.push({ x: p.x, y: p.y });
  if (pts.length < 2 || pts.length > MAX_FIT_POINTS) return null;
  const n = pts.length - 1, deg = Math.min(3, n);
  const d = []; let total = 0;
  for (let i = 1; i <= n; i++) { d.push(G.dist(pts[i - 1], pts[i])); total += d[i - 1]; }
  if (!(total > 0)) return null;
  const u = [0];
  for (let i = 1; i < n; i++) u.push(u[i - 1] + d[i - 1] / total);
  u.push(1);
  const knots = [];
  for (let i = 0; i <= deg; i++) knots.push(0);
  for (let j = 1; j <= n - deg; j++) { let s = 0; for (let i = j; i < j + deg; i++) s += u[i]; knots.push(s / deg); }
  for (let i = 0; i <= deg; i++) knots.push(1);
  const A = [];
  for (let i = 0; i <= n; i++) {
    const row = new Array(n + 1).fill(0);
    const span = findSpan(knots, deg, n, u[i]);
    const N = basis(knots, deg, span, u[i]);
    for (let k = 0; k <= deg; k++) row[span - deg + k] = N[k];
    A.push(row);
  }
  const ctrl = solve(A, pts.map((p) => ({ ...p })));
  if (!ctrl || !ctrl.every(G.isFinitePoint)) return null;
  return { deg, ctrl, knots, fit: pts };
}
export function splineTransform(s, m) {
  const out = { ...s, ctrl: s.ctrl.map((p) => G.mApply(m, p)) };
  if (s.fit) out.fit = s.fit.map((p) => G.mApply(m, p));
  return out;
}
export function validSpline(s) {
  if (!Number.isInteger(s.deg) || s.deg < 1 || s.deg > 3) return false;
  if (!Array.isArray(s.ctrl) || s.ctrl.length < s.deg + 1 || s.ctrl.length > 20000 || !s.ctrl.every(G.isFinitePoint)) return false;
  if (!Array.isArray(s.knots) || s.knots.length !== s.ctrl.length + s.deg + 1) return false;
  for (let i = 0; i < s.knots.length; i++) if (!Number.isFinite(s.knots[i]) || (i && s.knots[i] < s.knots[i - 1])) return false;
  const [a, b] = splineDomain(s);
  if (!(b > a)) return false;
  if (s.fit !== undefined && (!Array.isArray(s.fit) || !s.fit.every(G.isFinitePoint))) return false;
  return true;
}
