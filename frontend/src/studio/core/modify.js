// Mood Design Studio — geometry of the Phase 3 editing commands (TRIM, EXTEND, OFFSET, FILLET, CHAMFER, BREAK, JOIN,
// EXPLODE, ARRAY, POLYGON). Pure functions: they take entities and return the entities to add / remove, or
// { error } in plain language. Units are mm (the canonical unit). Tested in tests/studio_modify.test.mjs.
import * as G from "./geom.js";
import * as E from "./entities.js";
import * as C from "./curves.js";
import * as H from "./hatch.js";

const EPS = 1e-7;
const props = (e) => ({ layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null });

// ------------------------------------------------------------------ curve parameters
// line: t in [0,1]; arc: ccw angle from a0 in [0, sweep]; circle: angle in [0, 2pi); polyline: segment index + t in [0, n]
const sweepOf = (e) => G.ccwSweep(e.a0, e.a1) || G.TAU;
const segCount = (e) => (e.closed && e.pts.length >= 2 ? e.pts.length : e.pts.length - 1);
const segAt = (e, i) => [e.pts[i % e.pts.length], e.pts[(i + 1) % e.pts.length]];
const bulgeAt = (e, i) => e.b?.[((i % e.pts.length) + e.pts.length) % e.pts.length] || 0;
/** Point at fraction f (0..1) along segment i (straight or arc). */
function segPoint(e, i, f) {
  const [a, b] = segAt(e, i), bu = bulgeAt(e, i);
  if (Math.abs(bu) < 1e-12 || G.dist(a, b) < 1e-12) return G.lerp(a, b, f);
  const arc = G.bulgeArc(a, b, bu), th = 4 * Math.atan(bu);
  return G.arcPoint(arc.c, arc.r, G.angleOf(arc.c, a) + th * f);
}
/** Closest point on segment i: { f (0..1), d (distance) }. */
function segClosest(e, i, p) {
  const [a, b] = segAt(e, i), bu = bulgeAt(e, i);
  if (Math.abs(bu) < 1e-12 || G.dist(a, b) < 1e-12) { const r = G.closestOnSegment(p, a, b); return { f: r.t, d: G.dist(p, r.point) }; }
  const arc = G.bulgeArc(a, b, bu), th = 4 * Math.atan(bu), sA = G.angleOf(arc.c, a);
  let f = th > 0 ? G.ccwSweep(sA, G.angleOf(arc.c, p)) / th : G.ccwSweep(G.angleOf(arc.c, p), sA) / -th;
  if (f > 1) f = f - 1 < (G.TAU / Math.abs(th)) - f ? 1 : 0;          // beyond the arc: the nearer end
  return { f, d: G.dist(p, segPoint(e, i, f)) };
}
/** Bulge of the part f0..f1 of segment i. */
const partBulge = (e, i, f0, f1) => { const bu = bulgeAt(e, i); if (Math.abs(bu) < 1e-12) return 0; const th = 4 * Math.atan(bu) * (f1 - f0); return Math.tan(th / 4); };

export function paramAt(e, p) {
  switch (e.type) {
    case "line": { const d = G.sub(e.b, e.a), L2 = G.dot(d, d); return L2 ? G.dot(G.sub(p, e.a), d) / L2 : 0; }
    case "arc": return G.ccwSweep(e.a0, G.angleOf(e.c, p));
    case "circle": return G.normAngle(G.angleOf(e.c, p));
    case "polyline": {
      let best = null;
      for (let i = 0; i < segCount(e); i++) {
        const r = segClosest(e, i, p);
        if (!best || r.d < best.d - 1e-12) best = { d: r.d, t: i + r.f };
      }
      return best ? best.t : 0;
    }
    default: return null;
  }
}
export function pointAt(e, t) {
  switch (e.type) {
    case "line": return G.lerp(e.a, e.b, t);
    case "arc": return G.arcPoint(e.c, e.r, e.a0 + t);
    case "circle": return G.arcPoint(e.c, e.r, t);
    case "polyline": {
      const n = segCount(e);
      const tt = Math.min(Math.max(t, 0), n);
      const i = Math.min(Math.floor(tt), n - 1);
      return segPoint(e, i, tt - i);
    }
    default: return null;
  }
}
const domain = (e) => (e.type === "line" ? 1 : e.type === "arc" ? sweepOf(e) : e.type === "circle" ? G.TAU : segCount(e));
const cyclic = (e) => e.type === "circle" || (e.type === "polyline" && e.closed && e.pts.length >= 2);

/** Parameters on `e` where the other entities cross it (sorted, unique, inside its extent). */
export function crossings(e, others) {
  const out = [];
  const D = domain(e);
  const box = E.bbox(e);
  for (const o of others) {
    if (o.id === e.id) continue;
    if (!G.bboxOverlaps(box, E.bbox(o))) continue;
    for (const p of E.intersections(e, o)) {
      const t = paramAt(e, p);
      if (t === null) continue;
      if (G.dist(pointAt(e, t), p) > 1e-6 * Math.max(1, G.len(p))) continue;   // not really on e
      if (t < -EPS || t > D + EPS) continue;
      out.push(Math.min(Math.max(t, 0), D));
    }
  }
  out.sort((a, b) => a - b);
  return out.filter((t, i) => i === 0 || t - out[i - 1] > 1e-9);
}

/** The part of e between parameters t0 < t1 (t1 may pass the end on cyclic curves). */
export function subCurve(e, t0, t1) {
  const p = props(e);
  switch (e.type) {
    case "line": return { type: "line", ...p, a: pointAt(e, t0), b: pointAt(e, t1) };
    case "arc": return { type: "arc", ...p, c: e.c, r: e.r, a0: G.normAngle(e.a0 + t0), a1: G.normAngle(e.a0 + t1) };
    case "circle": return { type: "arc", ...p, c: e.c, r: e.r, a0: G.normAngle(t0), a1: G.normAngle(t1) };
    case "polyline": {
      // walk from t0 to t1 segment by segment, keeping each piece's share of its arc
      const n = segCount(e), m = e.pts.length;
      const pts = [pointAt(e, ((t0 % n) + n) % n)], b = [];
      let t = t0;
      while (t < t1 - 1e-12) {
        const k = Math.floor(t + 1e-12), next = Math.min(k + 1, t1);
        const i = ((k % n) + n) % n;
        const f0 = t - k, f1 = next - k;
        const q = f1 >= 1 - 1e-12 ? e.pts[(i + 1) % m] : segPoint(e, i, f1);
        if (!G.samePoint(q, pts[pts.length - 1], 1e-9)) { b.push(partBulge(e, i, f0, f1)); pts.push(q); }
        t = next;
      }
      const out = { type: "polyline", ...p, pts, closed: false };
      if (b.some((x) => Math.abs(x) > 1e-12)) out.b = [...b, 0];
      return out;
    }
    default: return null;
  }
}
const usable = (e) => e && E.isValid({ id: "x", ...e });
const keep = (list) => list.filter(usable);

// ------------------------------------------------------------------ TRIM (quick mode: every other object is a cutting edge)
/**
 * Trim the piece of `e` under the pick point `pick`, bounded by the nearest crossings with `others`.
 * Returns { remove: true, add: [entities] } or { error }.
 */
/**
 * TRIM a construction line (XLINE) or a ray, as AutoCAD: an XLINE cut on one side becomes a ray, cut between two edges
 * becomes two rays; a ray keeps the part from its start as a line and / or the far part as a ray.
 */
function trimInfinite(e, pick, others) {
  const sAt = (q) => G.dot(G.sub(q, e.p), e.d), P = (s) => G.add(e.p, G.mul(e.d, s));
  const ts = [];
  for (const o of others) if (o.id !== e.id) for (const q of E.intersections(e, o)) { const s = sAt(q); if (e.type === "xline" || s > EPS) ts.push(s); }
  ts.sort((a, b) => a - b);
  const t = sAt(pick), pr = props(e);
  const lo = [...ts].reverse().find((x) => x < t - EPS), hi = ts.find((x) => x > t + EPS);
  if (lo === undefined && hi === undefined) return { remove: true, add: [] };                    // nothing crosses it: deleted
  const add = [];
  if (e.type === "xline") {
    if (lo !== undefined) add.push({ type: "ray", ...pr, p: P(lo), d: G.mul(e.d, -1) });
    if (hi !== undefined) add.push({ type: "ray", ...pr, p: P(hi), d: { ...e.d } });
  } else {
    if (lo !== undefined) add.push({ type: "line", ...pr, a: { ...e.p }, b: P(lo) });
    if (hi !== undefined) add.push({ type: "ray", ...pr, p: P(hi), d: { ...e.d } });
  }
  return { remove: true, add: keep(add) };
}

export function trim(e, pick, others) {
  if (E.isInfinite(e)) return trimInfinite(e, pick, others);
  if (!["line", "arc", "circle", "polyline"].includes(e.type)) return { error: "Only lines, arcs, circles, polylines, construction lines and rays can be trimmed." };
  const ts = crossings(e, others);
  const t = paramAt(e, pick), D = domain(e);
  if (!cyclic(e)) {
    const lo = [...ts].reverse().find((x) => x < t - EPS);
    const hi = ts.find((x) => x > t + EPS);
    if (lo === undefined && hi === undefined) return { remove: true, add: [] };                  // nothing crosses it: deleted, like AutoCAD
    const add = [];
    if (lo !== undefined && lo > EPS) add.push(subCurve(e, 0, lo));
    if (hi !== undefined && hi < D - EPS) add.push(subCurve(e, hi, D));
    return { remove: true, add: keep(add) };
  }
  if (!ts.length) return { remove: true, add: [] };
  if (ts.length < 2) return { error: "It needs to be crossed in two places to be trimmed." };
  const lo = [...ts].reverse().find((x) => x < t) ?? ts[ts.length - 1];
  const hi = ts.find((x) => x > t) ?? ts[0];
  // keep from hi forward (around) to lo
  const end = lo > hi ? lo : lo + D;
  return { remove: true, add: keep([subCurve(e, hi, end)]) };
}

// ------------------------------------------------------------------ BREAK
/** Remove the part between two points on e (same point = split in two). */
export function breakAt(e, p1, p2) {
  if (!["line", "arc", "circle", "polyline"].includes(e.type)) return { error: "Only lines, arcs, circles and polylines can be broken." };
  let t1 = paramAt(e, p1), t2 = paramAt(e, p2);
  const D = domain(e);
  if (e.type === "circle") {
    if (Math.abs(t1 - t2) < EPS) return { error: "A circle cannot be split at one point; pick two different points." };
    // AutoCAD removes counter-clockwise from the first point to the second
    const end = t1 > t2 ? t1 : t1 + D;
    return { remove: true, add: keep([subCurve(e, t2, end)]) };
  }
  if (cyclic(e)) {
    if (Math.abs(t1 - t2) < EPS) return { remove: true, add: keep([subCurve(e, t1, t1 + D)]) };   // opened at one point
    const end = t1 > t2 ? t1 : t1 + D;
    return { remove: true, add: keep([subCurve(e, t2, end)]) };
  }
  if (t1 > t2) [t1, t2] = [t2, t1];
  t1 = Math.max(0, Math.min(D, t1)); t2 = Math.max(0, Math.min(D, t2));
  const add = [];
  if (t1 > EPS) add.push(subCurve(e, 0, t1));
  if (t2 < D - EPS) add.push(subCurve(e, Math.abs(t2 - t1) < EPS ? t1 : t2, D));
  return { remove: true, add: keep(add) };
}

// ------------------------------------------------------------------ EXTEND
function rayHits(a, dir, others, selfId) {
  // distances s >= 0 along a + s*dir where the infinite line hits the other objects' pieces
  const b = G.add(a, dir);
  const out = [];
  for (const o of others) {
    if (o.id === selfId) continue;
    for (const pc of E.pieces(o)) {
      if (pc.k === "seg") {
        const r = G.segmentIntersection(a, b, pc.a, pc.b, { infiniteA: true });
        if (r.kind === "point") out.push(G.dot(G.sub(r.point, a), dir));
      } else {
        for (const h of G.segmentCircleIntersections(a, b, pc.c, pc.r, true)) {
          if (pc.k === "arc" && !G.angleInArc(G.angleOf(pc.c, h.point), pc.a0, pc.a1, 1e-9)) continue;
          out.push(G.dot(G.sub(h.point, a), dir));
        }
      }
    }
  }
  return out;
}
/** Extend the end of `e` nearest the pick point to the nearest object it would reach. */
export function extend(e, pick, others) {
  if (e.type === "line" || (e.type === "polyline" && !e.closed)) {
    const pts = e.type === "line" ? [e.a, e.b] : e.pts;
    const atStart = G.dist(pick, pts[0]) < G.dist(pick, pts[pts.length - 1]);
    if (e.type === "polyline" && Math.abs(bulgeAt(e, atStart ? 0 : pts.length - 2)) > 1e-12) return { error: "That end of the polyline is an arc; only straight ends can be extended." };
    const end = atStart ? pts[0] : pts[pts.length - 1];
    const prev = atStart ? pts[1] : pts[pts.length - 2];
    const dir = G.normalize(G.sub(end, prev));
    const s = rayHits(end, dir, others, e.id).filter((d) => d > 1e-6).sort((x, y) => x - y)[0];
    if (s === undefined) return { error: "There is nothing in that direction to extend to." };
    const np = G.add(end, G.mul(dir, s));
    if (e.type === "line") return { update: atStart ? { ...e, a: np } : { ...e, b: np } };
    const q = [...e.pts];
    q[atStart ? 0 : q.length - 1] = np;
    return { update: { ...e, pts: q } };
  }
  if (e.type === "arc") {
    const atEnd = G.dist(pick, G.arcPoint(e.c, e.r, e.a1)) < G.dist(pick, G.arcPoint(e.c, e.r, e.a0));
    const full = { type: "circle", c: e.c, r: e.r };
    const angs = [];
    for (const o of others) {
      if (o.id === e.id) continue;
      for (const p of E.intersections(full, o)) angs.push(G.angleOf(e.c, p));
    }
    const sw = sweepOf(e);
    const cands = angs.map((a) => (atEnd ? G.ccwSweep(e.a1, a) : G.ccwSweep(a, e.a0))).filter((d) => d > 1e-9 && d < G.TAU - sw - 1e-9);
    if (!cands.length) return { error: "There is nothing in that direction to extend to." };
    const d = Math.min(...cands);
    return { update: atEnd ? { ...e, a1: G.normAngle(e.a1 + d) } : { ...e, a0: G.normAngle(e.a0 - d) } };
  }
  return { error: "Only lines, arcs and open polylines can be extended." };
}

// ------------------------------------------------------------------ OFFSET
const leftNormal = (a, b) => { const d = G.normalize(G.sub(b, a)); return { x: -d.y, y: d.x }; };
function lineLineIntersection(a, b, c, d) {
  const r = G.segmentIntersection(a, b, c, d, { infiniteA: true, infiniteB: true });
  return r.kind === "point" ? r.point : null;
}
/** Offset copy of e at `dist`, on the side of `side` (a point). */
export function offset(e, dist, side) {
  if (!(dist > 0)) return { error: "The offset distance must be greater than zero." };
  const p = props(e);
  switch (e.type) {
    case "xline": case "ray": {
      const n = { x: -e.d.y, y: e.d.x }, s = G.dot(G.sub(side, e.p), n) >= 0 ? 1 : -1;
      return { add: { type: e.type, ...p, p: G.add(e.p, G.mul(n, dist * s)), d: { ...e.d } } };
    }
    case "line": {
      const n = leftNormal(e.a, e.b);
      const s = G.cross(G.sub(e.b, e.a), G.sub(side, e.a)) >= 0 ? 1 : -1;
      const d = G.mul(n, dist * s);
      return { add: { type: "line", ...p, a: G.add(e.a, d), b: G.add(e.b, d) } };
    }
    case "circle": case "arc": {
      const out = G.dist(side, e.c) > e.r;
      const r = out ? e.r + dist : e.r - dist;
      if (r <= G.TOL.zeroLength) return { error: "That offset would make the radius zero or negative." };
      return { add: { ...e, ...p, id: undefined, r } };
    }
    case "polyline": {
      if (E.hasBulge(e)) return offsetBulged(e, dist, side, p);
      const n = segCount(e), m = e.pts.length;
      // side: sign relative to the nearest segment
      const t = paramAt(e, side), i0 = Math.min(Math.floor(t), n - 1);
      const [a0, b0] = segAt(e, i0);
      const s = G.cross(G.sub(b0, a0), G.sub(side, a0)) >= 0 ? 1 : -1;
      const lines = [];
      for (let i = 0; i < n; i++) {
        const [a, b] = segAt(e, i);
        if (G.dist(a, b) < 1e-12) continue;
        const d = G.mul(leftNormal(a, b), dist * s);
        lines.push([G.add(a, d), G.add(b, d)]);
      }
      if (!lines.length) return { error: "That polyline has no length." };
      const pts = [];
      if (e.closed && m > 2) {
        for (let i = 0; i < lines.length; i++) {
          const prev = lines[(i - 1 + lines.length) % lines.length], cur = lines[i];
          pts.push(lineLineIntersection(prev[0], prev[1], cur[0], cur[1]) || cur[0]);
        }
      } else {
        pts.push(lines[0][0]);
        for (let i = 1; i < lines.length; i++) pts.push(lineLineIntersection(lines[i - 1][0], lines[i - 1][1], lines[i][0], lines[i][1]) || lines[i][0]);
        pts.push(lines[lines.length - 1][1]);
      }
      return { add: { type: "polyline", ...p, pts, closed: !!e.closed } };
    }
    default: return { error: "Only lines, arcs, circles and polylines can be offset." };
  }
}

/**
 * Offset of a polyline with arc segments: straight pieces move sideways, arcs grow or shrink about their centres
 * (same angles). Neighbouring straight pieces meet at their crossing; elsewhere the pieces are tangent, so they meet.
 */
function offsetBulged(e, dist, side, p) {
  const n = segCount(e), m = e.pts.length;
  const t = paramAt(e, side), i0 = Math.min(Math.floor(t), n - 1);
  const f = Math.min(1, Math.max(0, t - i0));
  const on = segPoint(e, i0, f), ahead = segPoint(e, i0, Math.min(1, f + 1e-4)), back = segPoint(e, i0, Math.max(0, f - 1e-4));
  const s = G.cross(G.sub(ahead, back), G.sub(side, on)) >= 0 ? 1 : -1;       // 1 = to the left of the travel direction
  const parts = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = segAt(e, i), bu = bulgeAt(e, i);
    if (G.dist(a, b) < 1e-12) continue;
    if (Math.abs(bu) < 1e-12) { const d = G.mul(leftNormal(a, b), dist * s); parts.push({ a: G.add(a, d), b: G.add(b, d), bu: 0 }); continue; }
    // arc: left of travel is toward the centre for a ccw (bu > 0) arc
    const arc = G.bulgeArc(a, b, bu);
    const r2 = arc.r + (bu > 0 ? -1 : 1) * s * dist;
    if (r2 <= G.TOL.zeroLength) return { error: "That offset is larger than an arc's radius." };
    const k = r2 / arc.r;
    parts.push({ a: G.add(arc.c, G.mul(G.sub(a, arc.c), k)), b: G.add(arc.c, G.mul(G.sub(b, arc.c), k)), bu });
  }
  const join = (prev, cur) => (prev.bu === 0 && cur.bu === 0 ? lineLineIntersection(prev.a, prev.b, cur.a, cur.b) || cur.a : cur.a);
  const closed = !!e.closed && m > 2;
  const pts = [], b = [];
  parts.forEach((cur, i) => {
    pts.push(i === 0 ? (closed ? join(parts[parts.length - 1], cur) : cur.a) : join(parts[i - 1], cur));
    b.push(cur.bu);                                   // the bulge from this point to the next
  });
  if (!closed) { pts.push(parts[parts.length - 1].b); b.push(0); }
  return { add: { type: "polyline", ...p, pts, closed, b } };
}

// ------------------------------------------------------------------ FILLET on every corner of a polyline
/** Round every corner between two straight segments with radius r (corners that are too tight are left). */
export function filletPolyline(e, r) {
  if (e.type !== "polyline") return { error: "Select a polyline." };
  if (!(r > 0)) return { error: "Set a fillet radius greater than zero first (R)." };
  const m = e.pts.length, closed = !!e.closed && m > 2;
  const pts = [], b = [];
  let done = 0, skipped = 0;
  for (let i = 0; i < m; i++) {
    const P = e.pts[i];
    const hasPrev = closed || i > 0, hasNext = closed || i < m - 1;
    const prevI = (i - 1 + m) % m;
    const straight = hasPrev && hasNext && Math.abs(bulgeAt(e, prevI)) < 1e-12 && Math.abs(bulgeAt(e, i)) < 1e-12;
    if (straight) {
      const A = e.pts[prevI], B = e.pts[(i + 1) % m];
      const u1 = G.normalize(G.sub(A, P)), u2 = G.normalize(G.sub(B, P));
      const theta = Math.acos(Math.max(-1, Math.min(1, G.dot(u1, u2))));
      if (theta > 1e-6 && Math.PI - theta > 1e-6) {
        const t = r / Math.tan(theta / 2);
        // each straight segment may give at most half of itself to a fillet at either end
        if (t <= G.dist(A, P) / 2 + 1e-9 && t <= G.dist(B, P) / 2 + 1e-9) {
          const T1 = G.add(P, G.mul(u1, t)), T2 = G.add(P, G.mul(u2, t));
          const turn = Math.PI - theta, sign = G.cross(G.sub(P, A), G.sub(B, P)) > 0 ? 1 : -1;
          pts.push(T1); b.push(sign * Math.tan(turn / 4));
          pts.push(T2); b.push(0);
          done++;
          continue;
        }
        skipped++;
      }
    }
    pts.push(P); b.push(bulgeAt(e, i));
  }
  if (!done) return { error: skipped ? "The radius is too large for these corners." : "There are no corners between straight segments to round." };
  return { update: { ...e, pts, b, closed: !!e.closed }, filleted: done, skipped };
}

/**
 * CHAMFER every corner between two straight segments of a polyline: d1 along the incoming segment, d2 along the
 * outgoing one. A segment gives at most half its length to the chamfer at either end.
 */
export function chamferPolyline(e, d1, d2) {
  if (e.type !== "polyline") return { error: "Select a polyline." };
  if (!(d1 >= 0 && d2 >= 0) || (d1 === 0 && d2 === 0)) return { error: "Set chamfer distances greater than zero first (D)." };
  const m = e.pts.length, closed = !!e.closed && m > 2;
  const pts = [], b = [];
  let done = 0, skipped = 0;
  for (let i = 0; i < m; i++) {
    const P = e.pts[i];
    const prevI = (i - 1 + m) % m;
    const straight = (closed || (i > 0 && i < m - 1)) && Math.abs(bulgeAt(e, prevI)) < 1e-12 && Math.abs(bulgeAt(e, i)) < 1e-12;
    if (straight) {
      const A = e.pts[prevI], B = e.pts[(i + 1) % m];
      const u1 = G.normalize(G.sub(A, P)), u2 = G.normalize(G.sub(B, P));
      if (Math.abs(G.cross(u1, u2)) > 1e-9) {
        if (d1 <= G.dist(A, P) / 2 + 1e-9 && d2 <= G.dist(B, P) / 2 + 1e-9) {
          pts.push(G.add(P, G.mul(u1, d1))); b.push(0);
          pts.push(G.add(P, G.mul(u2, d2))); b.push(0);
          done++;
          continue;
        }
        skipped++;
      }
    }
    pts.push(P); b.push(bulgeAt(e, i));
  }
  if (!done) return { error: skipped ? "The distances are too large for these corners." : "There are no corners between straight segments to chamfer." };
  const out = { ...e, pts, closed: !!e.closed };
  if (b.some((x) => Math.abs(x) > 1e-12)) out.b = b; else delete out.b;
  return { update: out, chamfered: done, skipped };
}

/** Second chamfer distance for the angle method: d along the first line, the cut at angle ang (radians) to it. */
export function chamferDistanceFromAngle(l1, p1, l2, p2, d, ang) {
  const c = corner(l1, p1, l2, p2);
  if (c.error) return c;
  const theta = Math.acos(Math.max(-1, Math.min(1, G.dot(c.s1.u, c.s2.u))));   // corner angle at X
  const third = Math.PI - theta - ang;                                          // angle at the second cut point
  if (!(ang > 0) || third <= 1e-9) return { error: "That angle never meets the second line." };
  return { d2: (d * Math.sin(ang)) / Math.sin(third) };                         // law of sines in triangle X, T1, T2
}

// ------------------------------------------------------------------ LENGTHEN
/** Length of a line, arc or open polyline (null for others). */
export function curveLength(e) {
  if (e.type === "line" || e.type === "arc" || (e.type === "polyline" && !e.closed)) return E.entityLength(e);
  return null;
}
/**
 * Change the length of a line, arc or open polyline at the end nearer to `pick`.
 * mode: "delta" (value = mm to add, negative shortens), "deltaAngle" (arcs: radians to add), "percent" (value = % of now),
 * "total" (value = new total length), "totalAngle" (arcs: new included angle), "dynamic" (value = a point: the end goes there).
 */
export function lengthen(e, pick, mode, value) {
  const L = curveLength(e);
  if (L === null) return { error: "Only lines, arcs and open polylines can be lengthened." };
  if (e.type !== "arc" && (mode === "deltaAngle" || mode === "totalAngle")) return { error: "An angle can only be given for arcs." };
  const atEnd = (s, t) => G.dist(pick, t) <= G.dist(pick, s);
  let newL;
  if (mode === "delta") newL = L + value;
  else if (mode === "percent") { if (!(value > 0)) return { error: "The percentage must be above zero." }; newL = (L * value) / 100; }
  else if (mode === "total") newL = value;
  else if (mode === "deltaAngle") newL = L + e.r * value;
  else if (mode === "totalAngle") newL = e.r * value;
  else if (mode !== "dynamic") return { error: "Unknown LENGTHEN method." };

  if (e.type === "line") {
    const end = atEnd(e.a, e.b), fixed = end ? e.a : e.b, moving = end ? e.b : e.a;
    const u = G.normalize(G.sub(moving, fixed));
    if (mode === "dynamic") newL = G.dot(G.sub(value, fixed), u);
    if (!(newL > G.TOL.zeroLength)) return { error: "That would shorten the line to nothing." };
    const p = G.add(fixed, G.mul(u, newL));
    return { update: end ? { ...e, b: p } : { ...e, a: p } };
  }
  if (e.type === "arc") {
    const s = G.arcPoint(e.c, e.r, e.a0), t = G.arcPoint(e.c, e.r, e.a1), end = atEnd(s, t);
    let sweep;
    if (mode === "dynamic") sweep = end ? G.ccwSweep(e.a0, G.angleOf(e.c, value)) : G.ccwSweep(G.angleOf(e.c, value), e.a1);
    else sweep = newL / e.r;
    if (!(sweep * e.r > G.TOL.zeroLength)) return { error: "That would shorten the arc to nothing." };
    if (sweep >= G.TAU - 1e-9) return { error: "That would make the arc a full circle or more." };
    return { update: end ? { ...e, a1: G.normAngle(e.a0 + sweep) } : { ...e, a0: G.normAngle(e.a1 - sweep) } };
  }
  // open polyline: the end segment changes (straight: longer / shorter; arc: same radius, new sweep)
  const n = e.pts.length;
  const end = atEnd(e.pts[0], e.pts[n - 1]);
  let pl = e;
  if (!end) pl = reversePolyline(e);                             // work on the last segment, then turn back
  const i = n - 2, A = pl.pts[i], B = pl.pts[n - 1], bu = bulgeAt(pl, i);
  const segL = Math.abs(bu) < 1e-12 ? G.dist(A, B) : Math.abs(4 * Math.atan(bu)) * G.bulgeArc(A, B, bu).r;
  let out;
  if (Math.abs(bu) < 1e-12) {
    const u = G.normalize(G.sub(B, A));
    const nl = mode === "dynamic" ? G.dot(G.sub(value, A), u) : segL + (newL - L);
    if (!(nl > G.TOL.zeroLength)) return { error: "That would shorten the end segment to nothing (use a smaller value or BREAK)." };
    out = { ...pl, pts: [...pl.pts.slice(0, -1), G.add(A, G.mul(u, nl))] };
  } else {
    const arc = G.bulgeArc(A, B, bu), ccw = bu > 0, sA = G.angleOf(arc.c, A);
    let th;
    if (mode === "dynamic") th = ccw ? G.ccwSweep(sA, G.angleOf(arc.c, value)) : G.ccwSweep(G.angleOf(arc.c, value), sA);
    else th = (segL + (newL - L)) / arc.r;
    if (!(th * arc.r > G.TOL.zeroLength)) return { error: "That would shorten the end segment to nothing." };
    if (th >= G.TAU - 1e-9) return { error: "That would turn the end arc into a full circle." };
    const nb = [...(pl.b || new Array(n).fill(0))];
    nb[i] = (ccw ? 1 : -1) * Math.tan(th / 4);
    out = { ...pl, pts: [...pl.pts.slice(0, -1), G.arcPoint(arc.c, arc.r, sA + (ccw ? th : -th))], b: nb };
  }
  return { update: end ? out : { ...reversePolyline(out), id: e.id } };
}
/** The same open polyline run the other way (bulges move one place and change sign). */
export function reversePolyline(e) {
  const n = e.pts.length, pts = [...e.pts].reverse();
  if (!e.b) return { ...e, pts };
  const b = new Array(n).fill(0);
  for (let k = 0; k < n - 1; k++) b[k] = -(e.b[n - 2 - k] || 0);
  if (e.closed) b[n - 1] = -(e.b[n - 1] || 0);
  return { ...e, pts, b };
}

// ------------------------------------------------------------------ FILLET / CHAMFER (two lines)
function corner(l1, p1, l2, p2) {
  if (l1.type !== "line" || l2.type !== "line") return { error: "Pick two lines (explode a polyline first with X)." };
  if (l1.id && l1.id === l2.id) return { error: "Pick two different lines." };
  const X = lineLineIntersection(l1.a, l1.b, l2.a, l2.b);
  if (!X) return { error: "The lines are parallel, so they never meet." };
  // each line keeps the side of X where it was picked
  const side = (l, p) => {
    const t = paramAt(l, p), tx = paramAt(l, X);
    const far = t >= tx ? l.b : l.a;
    const u = G.normalize(G.sub(far, X));
    const L = G.dist(far, X);
    return { far, u, L };
  };
  const s1 = side(l1, p1), s2 = side(l2, p2);
  if (s1.L < 1e-9 || s2.L < 1e-9) return { error: "A picked line ends exactly at the corner; pick nearer its other end." };
  return { X, s1, s2 };
}
export function fillet(l1, p1, l2, p2, radius) {
  const c = corner(l1, p1, l2, p2);
  if (c.error) return c;
  const { X, s1, s2 } = c;
  if (radius <= 0) {
    return { update: [{ ...l1, a: s1.far, b: X }, { ...l2, a: s2.far, b: X }], add: [] };
  }
  const cos = Math.max(-1, Math.min(1, G.dot(s1.u, s2.u)));
  const theta = Math.acos(cos);
  if (theta < 1e-6 || Math.PI - theta < 1e-6) return { error: "The lines are in a straight line; there is no corner to round." };
  const t = radius / Math.tan(theta / 2);
  if (t > s1.L + 1e-9 || t > s2.L + 1e-9) return { error: "That radius is too large for these lines." };
  const T1 = G.add(X, G.mul(s1.u, t)), T2 = G.add(X, G.mul(s2.u, t));
  const bis = G.normalize(G.add(s1.u, s2.u));
  const C = G.add(X, G.mul(bis, radius / Math.sin(theta / 2)));
  let a0 = G.angleOf(C, T1), a1 = G.angleOf(C, T2);
  if (G.ccwSweep(a0, a1) > Math.PI) [a0, a1] = [a1, a0];
  const arc = { type: "arc", ...props(l1), c: C, r: radius, a0: G.normAngle(a0), a1: G.normAngle(a1) };
  const upd = [];
  for (const [l, s, T] of [[l1, s1, T1], [l2, s2, T2]]) upd.push(G.dist(s.far, T) > G.TOL.zeroLength ? { ...l, a: s.far, b: T } : { ...l, _delete: true });
  return { update: upd.filter((x) => !x._delete), remove: upd.filter((x) => x._delete).map((x) => x.id), add: [arc] };
}
export function chamfer(l1, p1, l2, p2, d1, d2) {
  const c = corner(l1, p1, l2, p2);
  if (c.error) return c;
  const { X, s1, s2 } = c;
  if (d1 < 0 || d2 < 0) return { error: "Chamfer distances cannot be negative." };
  if (d1 > s1.L + 1e-9 || d2 > s2.L + 1e-9) return { error: "Those chamfer distances are longer than the lines." };
  if (d1 === 0 && d2 === 0) return fillet(l1, p1, l2, p2, 0);
  const T1 = G.add(X, G.mul(s1.u, d1)), T2 = G.add(X, G.mul(s2.u, d2));
  return { update: [{ ...l1, a: s1.far, b: T1 }, { ...l2, a: s2.far, b: T2 }], add: [{ type: "line", ...props(l1), a: T1, b: T2 }] };
}

// ------------------------------------------------------------------ JOIN / EXPLODE
/** Chain lines and open polylines that meet end to end into polylines. Returns { add, remove } or { error }. */
export function join(ents, tol = 1e-3) {
  const usableEnts = ents.filter((e) => e.type === "line" || e.type === "arc" || (e.type === "polyline" && !e.closed));
  if (usableEnts.length < 2) return { error: "Select at least two lines, arcs or open polylines that meet end to end." };
  // each chain: points + the bulge of each segment (bs[i] for pts[i] -> pts[i+1])
  const chainOf = (e) => {
    if (e.type === "line") return { pts: [e.a, e.b], bs: [0] };
    if (e.type === "arc") return { pts: [G.arcPoint(e.c, e.r, e.a0), G.arcPoint(e.c, e.r, e.a1)], bs: [Math.tan((G.ccwSweep(e.a0, e.a1) || G.TAU) / 4)] };
    return { pts: [...e.pts], bs: e.pts.slice(0, -1).map((_, i) => e.b?.[i] || 0) };
  };
  const rev = (c) => ({ pts: [...c.pts].reverse(), bs: [...c.bs].reverse().map((x) => -x) });
  let chains = usableEnts.map((e) => ({ ...chainOf(e), ids: [e.id], src: e }));
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < chains.length; i++) {
      for (let j = i + 1; j < chains.length; j++) {
        const CA = chains[i], CB = chains[j];
        const A = CA.pts, B = CB.pts;
        const aS = A[0], aE = A[A.length - 1], bS = B[0], bE = B[B.length - 1];
        let first = null, second = null;
        if (G.samePoint(aE, bS, tol)) { first = CA; second = CB; }
        else if (G.samePoint(aE, bE, tol)) { first = CA; second = rev(CB); }
        else if (G.samePoint(aS, bE, tol)) { first = CB; second = CA; }
        else if (G.samePoint(aS, bS, tol)) { first = rev(CB); second = CA; }
        if (first) {
          // ends within 0.001 meet; a wider gap (PEDIT's fuzz distance) is bridged by a straight segment (AutoCAD's "Add")
          const gap = G.dist(first.pts[first.pts.length - 1], second.pts[0]) > 1e-3;
          const pts = gap ? [...first.pts, ...second.pts] : [...first.pts, ...second.pts.slice(1)];
          const bs = gap ? [...first.bs, 0, ...second.bs] : [...first.bs, ...second.bs];
          chains[i] = { pts, bs, ids: [...CA.ids, ...CB.ids], src: CA.src };
          chains.splice(j, 1);
          merged = true;
          break outer;
        }
      }
    }
  }
  chains = chains.filter((c) => c.ids.length > 1);
  if (!chains.length) return { error: "None of the selected objects meet end to end." };
  const add = chains.map((c) => {
    let pts = c.pts;
    const closed = pts.length > 2 && G.samePoint(pts[0], pts[pts.length - 1], tol) && (pts.length > 3 || c.bs.some((x) => Math.abs(x) > 1e-12));
    if (closed) pts = pts.slice(0, -1);
    const bs = closed ? c.bs.slice(0, pts.length) : [...c.bs, 0];
    return { type: "polyline", ...props(c.src), pts, closed, ...(bs.some((x) => Math.abs(x) > 1e-12) ? { b: bs } : {}) };
  });
  return { add, chains: chains.map((c) => c.ids), remove: chains.flatMap((c) => c.ids), joined: chains.reduce((n, c) => n + c.ids.length, 0) };
}

/**
 * EXPLODE: polylines -> lines; dimensions and leaders -> lines (+ arcs) + text; multiline text -> one text per line;
 * hatches -> their pattern lines (solid -> filled polylines). Returns the parts, or null when e cannot be exploded.
 */
export const MAX_EXPLODE_PARTS = 20000;
export function explode(e, units) {
  const p = props(e);
  if (e.type === "insert") return E.insertChildren(e).map((c) => ({ ...c, id: undefined }));
  if (e.type === "table") return E.tableChildren(e).map((c) => ({ ...c, id: undefined }));                 // lines and text, as AutoCAD
  if (e.type === "region") return E.regionChildren(e).flatMap((k) => explode({ ...k, id: undefined }, units) || []);   // lines and arcs
  // walls, doors, windows, rooms, columns, beams: what they draw (lines, arcs, polylines, hatches, text), no longer architectural
  if (["wall", "opening", "room", "column", "beam", "floor", "ceiling", "wire", "tag"].includes(e.type)) return E.archParts(e).map((c) => ({ ...c, id: undefined }));
  // a 3D solid (8e): its profile back as regions (a box: its base as a closed polyline); AutoCAD breaks a solid into the
  // regions and surfaces of its faces, which a plan-only drawing cannot hold
  if (e.type === "solid") {
    if (e.kind === "box") return E.archParts(e).map((c) => ({ ...c, id: undefined }));
    return [{ type: "region", ...p, loops: e.loops.map((L) => ({ pts: L.pts.map((q) => ({ ...q })), ...(L.b ? { b: [...L.b] } : {}) })) }];
  }
  if (e.type === "polyline") {
    const out = [];
    for (let i = 0; i < segCount(e); i++) {
      const [a, b] = segAt(e, i), bu = bulgeAt(e, i);
      if (G.dist(a, b) <= G.TOL.zeroLength) continue;
      if (Math.abs(bu) > 1e-12) out.push({ type: "arc", ...p, ...G.bulgeArc(a, b, bu) });
      else out.push({ type: "line", ...p, a, b });
    }
    return out;
  }
  if (e.type === "dim") {
    // each part keeps the colour / linetype / lineweight it was drawn with (as AutoCAD's EXPLODE); filled arrowheads
    // become filled closed polylines, dots and round marks circles
    const g = E.dimGeometry(e, units);
    const look = (k) => { const ps = E.dimPartStyle(e, k); return { ...p, ...(ps.color ? { color: ps.color } : {}), ...(ps.linetype && ps.linetype !== "continuous" ? { linetype: ps.linetype } : {}), ...(ps.lineweight !== null ? { lineweight: ps.lineweight } : {}) }; };
    const out = [];
    for (const part of g.parts) {
      for (const [a, b] of part.segs) if (G.dist(a, b) > G.TOL.zeroLength) out.push({ type: "line", ...look(part.k), a, b });
      for (const x of part.arcs) out.push(Math.abs(x.a1 - x.a0 - G.TAU) < 1e-9 || x.a0 === x.a1 ? { type: "circle", ...look(part.k), c: x.c, r: x.r } : { type: "arc", ...look(part.k), c: x.c, r: x.r, a0: x.a0, a1: x.a1 });
    }
    for (const f of g.fills) out.push(f.c ? { type: "circle", ...look("mark"), c: f.c, r: f.r } : { type: "polyline", ...look("mark"), pts: f.pts, closed: true, fill: true });
    if (g.text) out.push({ type: "text", ...look("text"), ...g.text });                // stacked fractions stay stacked
    return out;
  }
  if (e.type === "leader") {
    const g = E.leaderGeometry(e);
    return [...g.segments.filter(([a, b]) => G.dist(a, b) > G.TOL.zeroLength).map(([a, b]) => ({ type: "line", ...p, a, b })), ...(g.text ? [{ type: "text", ...p, ...g.text }] : [])];
  }
  if (e.type === "text") {
    const lines = E.textLines(e);
    if (lines.length < 2 && !(e.width > 0)) return null;
    // one single-line text per line, each on its own baseline (same place as drawn)
    const box = E.textBox({ ...e, width: undefined, value: lines.join("\n") });
    const rot = e.rot || 0, down = { x: Math.sin(rot), y: -Math.cos(rot) };
    const along = { x: Math.cos(rot), y: Math.sin(rot) };
    const topLeft = box[3];
    const H_ALIGN = { left: 0, center: 0.5, right: 1 };
    const w = G.dist(box[0], box[1]);
    return lines.map((l, i) => {
      const base = G.add(topLeft, G.mul(down, e.h + i * e.h * E.TEXT_LINE_SPACING));
      return { type: "text", ...p, p: G.add(base, G.mul(along, w * (H_ALIGN[e.hAlign] ?? 0))), h: e.h, rot, value: l, hAlign: e.hAlign || "left", vAlign: "baseline", ...(e.wf ? { wf: e.wf } : {}) };
    }).filter((t) => t.value.trim());
  }
  if (e.type === "hatch") {
    if (e.pattern === "SOLID") return e.loops.map((L) => ({ type: "polyline", ...p, pts: L, closed: true, fill: true }));
    const r = H.hatchSegments(e);
    if (r.tooDense || r.segments.length > MAX_EXPLODE_PARTS) return { error: "That hatch has too many lines to explode. Increase its scale first." };
    return r.segments.filter(([a, b]) => G.dist(a, b) > G.TOL.zeroLength).map(([a, b]) => ({ type: "line", ...p, a, b }));
  }
  return null;
}

// ------------------------------------------------------------------ ARRAY / POLYGON
export function rectArray(ents, rows, cols, dy, dx) {
  const out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (!r && !c) continue;
    const m = G.mTranslate(c * dx, r * dy);
    for (const e of ents) out.push({ ...E.transform(e, m), id: undefined, assoc: undefined });
  }
  return out;
}
export function polarArray(ents, center, count, fillRad = G.TAU) {
  const full = Math.abs(Math.abs(fillRad) - G.TAU) < 1e-9;
  const step = full ? fillRad / count : fillRad / (count - 1);
  const out = [];
  for (let k = 1; k < count; k++) {
    const m = G.mRotate(step * k, center);
    for (const e of ents) out.push({ ...E.transform(e, m), id: undefined, assoc: undefined });
  }
  return out;
}
/** Regular polygon: `inscribed` = vertices on the circle; otherwise edges touch it. `start` = angle of the first vertex / edge middle. */
export function polygonPoints(center, sides, radius, inscribed = true, start = Math.PI / 2) {
  const R = inscribed ? radius : radius / Math.cos(Math.PI / sides);
  const a0 = inscribed ? start : start - Math.PI / sides;
  return Array.from({ length: sides }, (_, i) => G.arcPoint(center, R, a0 + (i * G.TAU) / sides));
}

// ------------------------------------------------------------------ STRETCH
/** Arc with the given end points and the same ccw sweep (keeps an arc's shape when one end is stretched). */
export function arcFromEndsSweep(s, e, sweep) {
  const L = G.dist(s, e);
  if (L < G.TOL.zeroLength || !(sweep > 1e-9) || sweep >= G.TAU - 1e-9) return null;
  const r = L / (2 * Math.sin(sweep / 2));
  const n = leftNormal(s, e);
  const c = G.add(G.mid(s, e), G.mul(n, r * Math.cos(sweep / 2)));
  return { c, r: Math.abs(r), a0: G.normAngle(G.angleOf(c, s)), a1: G.normAngle(G.angleOf(c, e)) };
}
/**
 * STRETCH one object: points inside the crossing window `rect` move by d; the rest stay. Returns the changed object,
 * or null when nothing of it is inside the window.
 */
export function stretch(e, rect, d) {
  const inside = (p) => G.bboxContainsPoint(rect, p);
  const mv = (p) => (inside(p) ? G.add(p, d) : p);
  const moved = (pts) => pts.some(inside);
  switch (e.type) {
    case "line": return moved([e.a, e.b]) ? { ...e, a: mv(e.a), b: mv(e.b) } : null;
    case "polyline": return moved(e.pts) ? { ...e, pts: e.pts.map(mv) } : null;
    case "leader": return moved(e.pts) ? { ...e, pts: e.pts.map(mv) } : null;
    case "hatch": return e.loops.some(moved) ? { ...e, loops: e.loops.map((L) => L.map(mv)) } : null;
    case "circle": case "ellipse": return inside(e.c) ? { ...e, c: G.add(e.c, d) } : null;
    case "text": case "attdef": case "insert": case "point": case "xline": case "ray": return inside(e.p) ? { ...e, p: G.add(e.p, d) } : null;
    case "wipeout": return moved(e.pts) ? { ...e, pts: e.pts.map(mv) } : null;
    case "dim": {
      if (!moved([e.p1, e.p2, e.at, ...(e.c ? [e.c] : [])])) return null;
      const out = { ...e, p1: mv(e.p1), p2: mv(e.p2), at: mv(e.at) };
      if (e.c) out.c = mv(e.c);
      return out;
    }
    case "arc": {
      const s = G.arcPoint(e.c, e.r, e.a0), t = G.arcPoint(e.c, e.r, e.a1);
      const si = inside(s), ti = inside(t);
      if (si && ti) return { ...e, c: G.add(e.c, d) };
      if (!si && !ti) return null;
      const a = arcFromEndsSweep(mv(s), mv(t), sweepOf(e));
      return a ? { ...e, ...a } : null;
    }
    case "spline": {
      if (e.fit) {
        if (!moved(e.fit)) return null;
        const s2 = C.splineThrough(e.fit.map(mv));
        return s2 ? { ...e, ...s2 } : null;
      }
      return moved(e.ctrl) ? { ...e, ctrl: e.ctrl.map(mv), fit: undefined } : null;
    }
    default: return null;
  }
}

// ------------------------------------------------------------------ DIVIDE / MEASURE: points along a curve
/**
 * Walk along a line, arc, circle, polyline (with arcs), ellipse or spline by distance. Returns
 * { length, closed, at(s) → { point, angle (tangent direction, radians) } }, or null for other objects.
 * Lines, arcs, circles and polylines are exact; ellipses and splines walk their drawn points (as fine as the screen shows them).
 */
export function curveWalker(e) {
  const segs = [];   // { kind: "seg", a, b, L } | { kind: "arc", c, r, s (start angle), th (signed sweep), L }
  let closed = false;
  if (e.type === "line") segs.push({ kind: "seg", a: e.a, b: e.b, L: G.dist(e.a, e.b) });
  else if (e.type === "arc") { const th = sweepOf(e); segs.push({ kind: "arc", c: e.c, r: e.r, s: e.a0, th, L: e.r * th }); }
  else if (e.type === "circle") { segs.push({ kind: "arc", c: e.c, r: e.r, s: 0, th: G.TAU, L: e.r * G.TAU }); closed = true; }
  else if (e.type === "polyline") {
    closed = !!e.closed && e.pts.length >= 2;
    for (let i = 0; i < segCount(e); i++) {
      const [a, b] = segAt(e, i), bu = bulgeAt(e, i);
      if (Math.abs(bu) > 1e-12 && G.dist(a, b) > 1e-12) { const arc = G.bulgeArc(a, b, bu), th = 4 * Math.atan(bu); segs.push({ kind: "arc", c: arc.c, r: arc.r, s: G.angleOf(arc.c, a), th, L: arc.r * Math.abs(th) }); }
      else segs.push({ kind: "seg", a, b, L: G.dist(a, b) });
    }
  } else if (e.type === "ellipse" || e.type === "spline") {
    const pts = E.curvePoints(e);
    closed = G.samePoint(pts[0], pts[pts.length - 1], 1e-6);
    for (let i = 1; i < pts.length; i++) segs.push({ kind: "seg", a: pts[i - 1], b: pts[i], L: G.dist(pts[i - 1], pts[i]) });
  } else return null;
  const length = segs.reduce((s, q) => s + q.L, 0);
  const at = (s) => {
    let rest = Math.min(Math.max(s, 0), length);
    for (let i = 0; i < segs.length; i++) {
      const q = segs[i];
      if (rest > q.L + 1e-12 && i < segs.length - 1) { rest -= q.L; continue; }
      const f = q.L > 0 ? Math.min(1, rest / q.L) : 0;
      if (q.kind === "seg") return { point: G.lerp(q.a, q.b, f), angle: G.angleOf(q.a, q.b) };
      const ang = q.s + q.th * f;
      return { point: G.arcPoint(q.c, q.r, ang), angle: G.normAngle(ang + (q.th > 0 ? Math.PI / 2 : -Math.PI / 2)) };
    }
    return { point: { ...(segs[0]?.a || e.p) }, angle: 0 };
  };
  return { length, closed, at };
}

// ------------------------------------------------------------------ ALIGN
/**
 * The move (+ turn, + scale) that takes source point s1 to d1 and, when a second pair is given, the direction s1→s2 onto
 * d1→d2. With `scale`, the length s1–s2 becomes d1–d2 (ALIGN's "Scale objects based on alignment points").
 */
export function alignMatrix(s1, d1, s2 = null, d2 = null, scale = false) {
  if (!s2 || !d2) return G.mTranslate(d1.x - s1.x, d1.y - s1.y);
  const ls = G.dist(s1, s2), ld = G.dist(d1, d2);
  if (ls < G.TOL.zeroLength || ld < G.TOL.zeroLength) return null;
  const k = scale ? ld / ls : 1;
  const ang = G.angleOf(d1, d2) - G.angleOf(s1, s2);
  // quarter turns are exact (cos 90° is not exactly 0 in floating point)
  const q = Math.round(ang / (Math.PI / 2));
  let rot = G.mRotate(ang, s1);
  if (Math.abs(ang - (q * Math.PI) / 2) < 1e-12) {
    const [co, si] = [[1, 0], [0, 1], [-1, 0], [0, -1]][((q % 4) + 4) % 4];
    rot = [co, si, -si, co, s1.x - co * s1.x + si * s1.y, s1.y - si * s1.x - co * s1.y];
  }
  return G.mMultiply(G.mTranslate(d1.x - s1.x, d1.y - s1.y), G.mMultiply(rot, G.mScale(k, s1)));
}

// ------------------------------------------------------------------ REVERSE
/** The same curve run the other way (lines, polylines, splines); null for anything else. */
export function reverseEntity(e) {
  if (e.type === "line") return { ...e, a: { ...e.b }, b: { ...e.a } };
  if (e.type === "polyline") {
    const r = reversePolyline(e);
    if (e.frame) r.frame = { ...e.frame, ...reversePolyline({ pts: e.frame.pts, b: e.frame.b, closed: e.frame.closed }) };
    if (r.frame && !r.frame.b) delete r.frame.b;
    return r;
  }
  if (e.type === "spline") {
    if (e.fit) { const s = C.splineThrough([...e.fit].reverse()); if (s) return { ...e, ...s }; }
    const a = e.knots[0], b = e.knots[e.knots.length - 1];
    const out = { ...e, ctrl: [...e.ctrl].reverse(), knots: [...e.knots].reverse().map((k) => a + b - k) };
    if (e.weights) out.weights = [...e.weights].reverse();
    delete out.fit;
    return out;
  }
  return null;
}

// ------------------------------------------------------------------ PEDIT: Fit, Spline, Decurve
const unit = (v) => { const L = Math.hypot(v.x, v.y); return L > 0 ? { x: v.x / L, y: v.y / L } : null; };
/** Polyline vertices with repeated points removed (and the closing point of a closed one). */
function frameVertices(e) {
  const pts = [];
  for (const p of e.pts) if (!pts.length || G.dist(p, pts[pts.length - 1]) > G.TOL.zeroLength) pts.push({ x: p.x, y: p.y });
  if (e.closed && pts.length > 2 && G.dist(pts[0], pts[pts.length - 1]) <= G.TOL.zeroLength) pts.pop();
  return pts;
}
/**
 * Two arcs from P0 (heading T0) to P1 (arriving along T1), meeting in a smooth point J (a biarc with equal arms).
 * Returns { J, b0, b1 }: J and the bulges of P0→J and J→P1.
 */
export function biarc(P0, T0, P1, T1) {
  const v = G.sub(P1, P0), t = G.add(T0, T1);
  const vt = G.dot(v, t), vv = G.dot(v, v), den = 2 * (1 - G.dot(T0, T1));
  let d;
  if (Math.abs(den) < 1e-12) { const vT = G.dot(v, T1); d = Math.abs(vT) < 1e-12 ? null : vv / (4 * vT); }
  else d = (-vt + Math.sqrt(vt * vt + den * vv)) / den;
  const J = d === null || !Number.isFinite(d) ? G.mid(P0, P1) : G.mid(G.add(P0, G.mul(T0, d)), G.sub(P1, G.mul(T1, d)));
  const b0 = G.bulgeFromTangent(P0, T0, J);
  const ch = G.sub(P1, J), phi = Math.atan2(G.cross(ch, T1), G.dot(ch, T1));
  return { J, b0, b1: Math.tan(phi / 2) };
}
/** Fit (PEDIT F): a smooth curve of arcs through every vertex, two arcs per segment (as AutoCAD's arc-fit polyline). */
export function fitPolyline(e) {
  e = fromFrame(e);
  const P = frameVertices(e), closed = !!e.closed && P.length > 2, n = P.length;
  if (n < 2) return { error: "The polyline has fewer than two separate points." };
  if (n === 2 && !closed) return { ...e, pts: P, closed: false, b: undefined, frame: frameOf(e, "fit") };
  const dirTo = (i, j) => unit(G.sub(P[j], P[i]));
  const T = new Array(n);
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) continue;
    const a = dirTo((i - 1 + n) % n, i), b = dirTo(i, (i + 1) % n);
    T[i] = unit(G.add(a, b)) || unit(G.sub(P[(i + 1) % n], P[(i - 1 + n) % n])) || b;
  }
  if (!closed) {
    // the end tangents make the first and last segment one arc (the circle through the end and the next tangent)
    const u0 = dirTo(0, 1), un = dirTo(n - 2, n - 1);
    T[0] = n > 2 ? G.sub(G.mul(u0, 2 * G.dot(T[1], u0)), T[1]) : u0;
    T[n - 1] = n > 2 ? G.sub(G.mul(un, 2 * G.dot(T[n - 2], un)), T[n - 2]) : un;
  }
  const pts = [], b = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % n, r = biarc(P[i], T[i], P[j], T[j]);
    pts.push(P[i], r.J); b.push(r.b0, r.b1);
  }
  if (!closed) { pts.push(P[n - 1]); b.push(0); }
  return { ...e, pts, b, closed, frame: frameOf(e, "fit") };
}
export const SPLINE_SEGS = 8;
/** Spline (PEDIT S): the vertices become the control frame of a cubic B-spline, drawn as SPLINE_SEGS straight pieces per segment. */
export function splinePolyline(e, segs = SPLINE_SEGS) {
  e = fromFrame(e);
  const P = frameVertices(e), closed = !!e.closed && P.length > 2, n = P.length;
  if (n < 3) return { error: "A spline-fit polyline needs at least three separate points." };
  const deg = Math.min(3, n - 1);
  let s, count;
  if (closed) {
    const ctrl = [...P, ...P.slice(0, deg)];
    s = { deg, ctrl, knots: Array.from({ length: ctrl.length + deg + 1 }, (_, i) => i) };
    count = n * segs;
  } else {
    const inner = n - deg - 1;
    s = { deg, ctrl: P, knots: [...new Array(deg + 1).fill(0), ...Array.from({ length: inner }, (_, i) => i + 1), ...new Array(deg + 1).fill(inner + 1)] };
    count = (n - 1) * segs;
  }
  const [a, z] = C.splineDomain(s);
  const pts = [];
  for (let k = 0; k <= count; k++) {
    if (closed && k === count) break;
    const p = C.splinePoint(s, a + ((z - a) * k) / count);
    if (!pts.length || G.dist(p, pts[pts.length - 1]) > G.TOL.zeroLength) pts.push(p);
  }
  if (!closed) pts[pts.length - 1] = { ...P[n - 1] };
  const out = { ...e, pts, closed, frame: frameOf(e, "spline") };
  delete out.b;
  return out;
}
/** A Fit / Spline curve that was not edited since is curved again from its frame (as AutoCAD does). */
function fromFrame(e) {
  if (!e.frame || !curvedFrom(e)) return e;
  const out = { ...e, pts: e.frame.pts, closed: e.frame.closed };
  if (e.frame.b) out.b = e.frame.b; else delete out.b;
  return out;
}
function frameOf(e, kind) {
  const f = e.frame && curvedFrom(e) ? e.frame : { pts: e.pts.map((p) => ({ x: p.x, y: p.y })), closed: !!e.closed, ...(e.b?.some((x) => x) ? { b: [...e.b] } : {}) };
  return { ...f, kind };
}
const samePts = (A, B, tol) => A.length === B.length && A.every((p, i) => G.dist(p, B[i]) <= tol);
/** True when e is still exactly the Fit / Spline curve of its stored frame (not edited since). */
export function curvedFrom(e) {
  const f = e.frame;
  if (!f || (f.kind !== "fit" && f.kind !== "spline")) return false;
  const base = { ...e, pts: f.pts, closed: f.closed, b: f.b, frame: undefined };
  const again = f.kind === "fit" ? fitPolyline(base) : splinePolyline(base);
  if (again.error) return false;
  const b = E.bbox({ ...e, w: 0 }), tol = 1e-7 * Math.max(1, b.maxX - b.minX, b.maxY - b.minY);
  if (!samePts(again.pts, e.pts, tol) || !!again.closed !== !!e.closed) return false;
  const bs = (x) => x.pts.map((_, i) => x.b?.[i] || 0);
  return bs(again).every((v, i) => Math.abs(v - bs(e)[i]) <= 1e-7);
}
/** Decurve (PEDIT D): back to the frame of a Fit / Spline curve; otherwise every arc segment becomes straight. */
export function decurve(e) {
  if (curvedFrom(e)) {
    const out = { ...e, pts: e.frame.pts.map((p) => ({ ...p })), closed: e.frame.closed };
    if (e.frame.kind === "fit" && e.frame.b) out.b = [...e.frame.b]; else delete out.b;
    delete out.frame;
    return { e: out, restored: true };
  }
  const out = { ...e };
  delete out.b; delete out.frame;
  return { e: out, restored: false };
}

// ------------------------------------------------------------------ OVERKILL
export const OVERKILL_PROPS = ["color", "layer", "linetype", "lineweight"];
/** Deep comparison with a numeric tolerance (ids and the ignored properties left out). */
function sameDeep(a, b, tol, skip) {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= tol;
  if (a === b) return true;
  if (a == null || b == null) return (a ?? null) === (b ?? null);
  if (typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => sameDeep(x, b[i], tol));
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (skip?.has(k)) continue;
    if (!sameDeep(a[k], b[k], tol)) return false;
  }
  return true;
}
const near = (p, q, tol) => Math.abs(p.x - q.x) <= tol && Math.abs(p.y - q.y) <= tol && G.dist(p, q) <= tol;
function sameGeometry(a, b, tol, skip) {
  if (a.type !== b.type) return false;
  if (a.type === "line") return (near(a.a, b.a, tol) && near(a.b, b.b, tol)) || (near(a.a, b.b, tol) && near(a.b, b.a, tol));
  if (a.type === "arc") {
    const pa = [G.arcPoint(a.c, a.r, a.a0), G.arcPoint(a.c, a.r, a.a1)], pb = [G.arcPoint(b.c, b.r, b.a0), G.arcPoint(b.c, b.r, b.a1)];
    return near(a.c, b.c, tol) && Math.abs(a.r - b.r) <= tol && near(pa[0], pb[0], tol) && near(pa[1], pb[1], tol);
  }
  if (a.type === "polyline") {
    if (!!a.closed !== !!b.closed || a.pts.length !== b.pts.length || Math.abs((a.w || 0) - (b.w || 0)) > tol || !!a.fill !== !!b.fill) return false;
    const n = a.pts.length, bs = (x) => x.pts.map((_, i) => x.b?.[i] || 0);
    const ab = bs(a);
    const match = (o) => {
      const ob = bs(o);
      const shifts = a.closed ? n : 1;
      for (let s = 0; s < shifts; s++) {
        let ok = true;
        for (let i = 0; i < n && ok; i++) ok = near(a.pts[i], o.pts[(i + s) % n], tol) && Math.abs(ab[i] - ob[(i + s) % n]) <= 1e-9 + tol * 1e-3;
        if (ok) return true;
      }
      return false;
    };
    return match(b) || match(reversePolyline(b));
  }
  return sameDeep(a, b, tol, skip);
}
const propKey = (e, ignore) => OVERKILL_PROPS.filter((k) => !ignore.includes(k)).map((k) => String(e[k] ?? "")).join("|");
/** Remove repeated vertices and the middle vertex of straight runs inside a polyline; null when nothing changes. */
export function optimizePolyline(e, tol) {
  let pts = e.pts.map((p) => ({ ...p })), b = e.pts.map((_, i) => e.b?.[i] || 0);
  const closed = !!e.closed;
  let changed = false;
  for (let guard = 0; guard < 4 * e.pts.length + 4; guard++) {
    const n = pts.length;
    let k = -1;
    for (let i = 0; i < n && k < 0; i++) {
      const j = (i + 1) % n;
      if (!closed && j === 0) break;
      if (near(pts[i], pts[j], tol) && n > (closed ? 3 : 2)) k = j;                          // zero-length segment: drop its end
    }
    if (k < 0) {
      for (let i = closed ? 0 : 1; i < (closed ? n : n - 1) && k < 0; i++) {
        const h = (i - 1 + n) % n, j = (i + 1) % n;
        if (Math.abs(b[h]) > 1e-12 || Math.abs(b[i]) > 1e-12 || n <= (closed ? 3 : 2)) continue;
        const u = G.sub(pts[i], pts[h]), v = G.sub(pts[j], pts[i]);
        if (G.dot(u, v) <= 0) continue;
        if (G.pointSegmentDistance(pts[i], pts[h], pts[j]) <= tol) k = i;                     // straight run: drop the middle vertex
      }
    } else {
      // keep the bulge of the segment that leaves the dropped point
      b[(k - 1 + n) % n] = b[k];
    }
    if (k < 0) break;
    pts.splice(k, 1); b.splice(k, 1);
    changed = true;
  }
  if (!changed) return null;
  const out = { ...e, pts };
  if (b.some((x) => Math.abs(x) > 1e-12)) out.b = b; else delete out.b;
  if (!closed) { if (out.b) out.b[out.b.length - 1] = 0; }
  delete out.frame;
  return out;
}
/**
 * OVERKILL: delete duplicate objects and merge overlapping ones.
 *   tol        – how close two points must be to count as the same (drawing units)
 *   ignore     – properties that may differ (color, layer, linetype, lineweight)
 *   overlap    – merge straight lines (and arcs of one circle) that partly overlap
 *   endToEnd   – also merge straight lines that only touch end to end
 *   polylines  – optimize segments inside polylines (repeated vertices, straight runs)
 * Returns { remove: [ids], update: [objects], stats: { duplicates, merged, vertices } }.
 */
export function overkill(ents, { tol = 1e-6, ignore = [], overlap = true, endToEnd = false, polylines = true } = {}) {
  const skip = new Set(["id", ...ignore]);
  const removed = new Set(), updated = new Map();
  const cur = (e) => updated.get(e.id) || e;
  const stats = { duplicates: 0, merged: 0, vertices: 0 };
  // 1 polylines: repeated vertices and straight runs
  if (polylines) for (const e of ents) {
    if (e.type !== "polyline") continue;
    const o = optimizePolyline(e, tol);
    if (o) { stats.vertices += e.pts.length - o.pts.length; updated.set(e.id, o); }
  }
  // 2 duplicates: same type, same (compared) properties, same geometry. The first drawn one stays.
  const list = ents.map((e, i) => ({ e: cur(e), i, b: E.bbox(cur(e)), key: `${e.type}|${propKey(e, ignore)}` }));
  list.sort((p, q) => (p.key < q.key ? -1 : p.key > q.key ? 1 : p.b.minX - q.b.minX || p.i - q.i));
  for (let i = 0; i < list.length; i++) {
    const A = list[i];
    if (removed.has(A.e.id)) continue;
    for (let j = i + 1; j < list.length && list[j].key === A.key && list[j].b.minX - A.b.minX <= tol; j++) {
      const B = list[j];
      if (removed.has(B.e.id)) continue;
      if (Math.abs(B.b.minY - A.b.minY) > tol || Math.abs(B.b.maxX - A.b.maxX) > tol || Math.abs(B.b.maxY - A.b.maxY) > tol) continue;
      if (!sameGeometry(A.e, B.e, tol, skip)) continue;
      const drop = A.i < B.i ? B : A;
      removed.add(drop.e.id); stats.duplicates++;
      if (drop === A) break;
    }
  }
  // 3 straight lines on one line: contained ones always go; partly overlapping (and touching, with endToEnd) ones merge
  const order = new Map(ents.map((e, i) => [e.id, i]));
  const lines = ents.filter((e) => e.type === "line" && !removed.has(e.id)).map((e) => {
    let u = G.normalize(G.sub(e.b, e.a));
    if (u.x < -1e-12 || (Math.abs(u.x) <= 1e-12 && u.y < 0)) u = { x: -u.x, y: -u.y };
    const ang = Math.atan2(u.y, u.x), c = G.cross(u, e.a);
    return { e, u, ang, c, key: propKey(e, ignore), L: G.dist(e.a, e.b) };
  });
  lines.sort((p, q) => (p.key < q.key ? -1 : p.key > q.key ? 1 : p.ang - q.ang || p.c - q.c));
  const clusters = [];
  for (const l of lines) {
    const last = clusters[clusters.length - 1], f = last?.[0];
    const angTol = tol / Math.max(l.L, f?.L || 1, 1);
    if (f && f.key === l.key && Math.abs(l.ang - f.ang) <= angTol + 1e-12 && Math.abs(l.c - f.c) <= tol
      && G.pointLineDistance(l.e.a, f.e.a, f.e.b) <= tol && G.pointLineDistance(l.e.b, f.e.a, f.e.b) <= tol) last.push(l);
    else clusters.push([l]);
  }
  for (const cl of clusters) {
    if (cl.length < 2) continue;
    const base = cl.reduce((m, l) => (order.get(l.e.id) < order.get(m.e.id) ? l : m)), O = base.e.a, u = base.u;
    const iv = cl.map((l) => { const s0 = G.dot(G.sub(l.e.a, O), u), s1 = G.dot(G.sub(l.e.b, O), u); return { l, s0: Math.min(s0, s1), s1: Math.max(s0, s1) }; })
      .sort((p, q) => p.s0 - q.s0 || q.s1 - p.s1);
    let run = null;
    const flush = () => {
      if (!run || run.items.length < 2) return;
      const keep = run.items.reduce((m, x) => (order.get(x.l.e.id) < order.get(m.l.e.id) ? x : m));
      const e = keep.l.e, ea = G.dot(G.sub(e.a, O), u) <= G.dot(G.sub(e.b, O), u);
      const pa = G.add(O, G.mul(u, run.s0)), pb = G.add(O, G.mul(u, run.s1));
      const merged = { ...e, a: ea ? pa : pb, b: ea ? pb : pa };
      if (!near(merged.a, e.a, 0) || !near(merged.b, e.b, 0)) updated.set(e.id, merged);
      for (const x of run.items) if (x !== keep) { removed.add(x.l.e.id); stats.merged++; }
    };
    for (const x of iv) {
      const contained = !!run && x.s1 <= run.s1 + tol;
      const partial = !!run && x.s0 < run.s1 - tol, touching = !!run && x.s0 <= run.s1 + tol;
      const joins = contained || (overlap && partial) || (endToEnd && touching && !partial);
      if (joins) { run.items.push(x); run.s1 = Math.max(run.s1, x.s1); }
      else { flush(); run = { s0: x.s0, s1: x.s1, items: [x] }; }
    }
    flush();
  }
  // 4 arcs of one circle: inside a circle or another arc they go; partly overlapping arcs merge (a full turn becomes a circle)
  const round = (e) => (e.type === "arc" || e.type === "circle") && !removed.has(e.id);
  const rounds = ents.filter(round);
  const groups = [];
  for (const e of rounds) {
    const key = propKey(e, ignore);
    const g = groups.find((x) => x.key === key && near(x.c, e.c, tol) && Math.abs(x.r - e.r) <= tol);
    if (g) g.items.push(e); else groups.push({ key, c: e.c, r: e.r, items: [e] });
  }
  const add = [];
  for (const g of groups) {
    if (g.items.length < 2) continue;
    const circle = g.items.find((e) => e.type === "circle");
    if (circle) { for (const e of g.items) if (e !== circle && e.type === "arc") { removed.add(e.id); stats.merged++; } continue; }
    const angTol = tol / Math.max(g.r, 1e-9);
    let arcs = g.items.map((e) => ({ e, a0: G.normAngle(e.a0), sw: G.ccwSweep(e.a0, e.a1) || G.TAU, ids: [e.id] }));
    const inArc = (A, t) => { const d = G.normAngle(t - A.a0); return d <= A.sw + angTol || d >= G.TAU - angTol; };
    for (let changed = true; changed;) {
      changed = false;
      for (let i = 0; i < arcs.length && !changed; i++) for (let j = i + 1; j < arcs.length && !changed; j++) {
        const A = arcs[i], B = arcs[j];
        const from = (X, t) => { const d = G.normAngle(t - X.a0); return d > G.TAU - angTol ? 0 : d; };
        const contains = (X, Y) => inArc(X, Y.a0) && from(X, Y.a0) + Y.sw <= X.sw + angTol;
        let U = null;
        if (contains(A, B)) U = { ...A };
        else if (contains(B, A)) U = { ...B };
        else if (overlap && inArc(A, B.a0) && G.normAngle(B.a0 - A.a0) < A.sw - angTol) U = { a0: A.a0, sw: G.normAngle(B.a0 - A.a0) + B.sw };
        else if (overlap && inArc(B, A.a0) && G.normAngle(A.a0 - B.a0) < B.sw - angTol) U = { a0: B.a0, sw: G.normAngle(A.a0 - B.a0) + A.sw };
        if (!U) continue;
        const keep = order.get(A.e.id) <= order.get(B.e.id) ? A.e : B.e;
        arcs.splice(j, 1);
        arcs[i] = { e: keep, a0: U.a0, sw: Math.min(U.sw, G.TAU), ids: [...A.ids, ...B.ids] };
        changed = true;
      }
    }
    for (const A of arcs) {
      if (A.ids.length < 2) continue;
      const others = A.ids.filter((id) => id !== A.e.id);
      others.forEach((id) => removed.add(id)); stats.merged += others.length;
      if (A.sw >= G.TAU - angTol) {
        removed.add(A.e.id);
        const c = { ...A.e, type: "circle" }; delete c.a0; delete c.a1; delete c.id;
        add.push(c);
      } else {
        const a0 = G.normAngle(A.a0), a1 = G.normAngle(A.a0 + A.sw);
        if (Math.abs(G.normAngle(A.e.a0) - a0) > 1e-12 || Math.abs(G.normAngle(A.e.a1) - a1) > 1e-12) updated.set(A.e.id, { ...A.e, a0, a1 });
      }
    }
  }
  for (const id of removed) updated.delete(id);
  return { remove: [...removed], update: [...updated.values()], add, stats };
}
