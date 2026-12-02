// Mood Design Studio — regions: closed loops made from objects, and UNION / SUBTRACT / INTERSECT of regions.
//
// A loop is { pts, b? } (closed; b = bulges, as polylines). A region's outer loops run counter-clockwise and its holes
// clockwise, so the area is always on the left of every loop.
//
// Combining works on an overlay of both outlines: arcs are followed by short straight pieces (within ARC_TOL), every piece
// is cut where it meets the other outline, each piece is kept or dropped by which side of it lies inside the result, the kept
// pieces are linked back into loops (area on the left), and the pieces that came from one arc are fitted back into that arc
// (same radius; meeting points within ARC_TOL).
import * as G from "./geom.js";
import * as E from "./entities.js";
import * as C from "./curves.js";

export const ARC_TOL = 0.002;          // mm: largest gap between an arc and the straight pieces that follow it while combining
const EPS = 1e-6;                       // mm: points closer than this are one point
export const MAX_REGION_PIECES = 200000;

const cp = (p) => ({ x: p.x, y: p.y });

/** Repeated points removed, turned counter-clockwise; null when nothing is left. */
export function cleanLoop(L) {
  const kept = [];
  L.pts.forEach((p, i) => {
    const bu = L.b?.[i] || 0;
    if (kept.length && G.dist(p, kept[kept.length - 1].p) <= EPS) { kept[kept.length - 1].b = bu; return; }   // a zero-length segment goes
    kept.push({ p: cp(p), b: bu });
  });
  while (kept.length > 1 && G.dist(kept[0].p, kept[kept.length - 1].p) <= EPS) kept.pop();                  // the closing point repeated
  if (kept.length < 2) return null;
  const pts = kept.map((k) => k.p), b = kept.map((k) => k.b);
  let out = { pts, ...(b.some((x) => Math.abs(x) > 1e-12) ? { b } : {}) };
  const a = E.loopArea(out);
  if (Math.abs(a) <= 1e-9) return null;
  if (a < 0) out = E.reverseLoop(out);
  return out;
}

/** The loop of a closed object (closed polyline, circle, full ellipse, closed spline), or null. */
export function loopOf(e) {
  if (e.type === "polyline" && e.closed && e.pts.length >= 2) return cleanLoop({ pts: e.pts, b: e.b });
  if (e.type === "circle") return { pts: [{ x: e.c.x + e.r, y: e.c.y }, { x: e.c.x - e.r, y: e.c.y }], b: [1, 1] };
  if (e.type === "ellipse" && C.isFullEllipse(e)) return cleanLoop({ pts: E.curvePoints(e).slice(0, -1) });
  if (e.type === "spline") { const p = E.curvePoints(e); if (G.samePoint(p[0], p[p.length - 1], 1e-6)) return cleanLoop({ pts: p.slice(0, -1) }); }
  return null;
}

let ARC_SEQ = 0;
/** Straight pieces of a loop: { pts, src } — src[i] is null for a straight segment, or the arc { id, c, r } it follows. */
export function flattenLoop(L, tol = ARC_TOL) {
  const pts = [], src = [], n = L.pts.length;
  for (let i = 0; i < n; i++) {
    const a = L.pts[i], b = L.pts[(i + 1) % n], bu = L.b?.[i] || 0;
    if (Math.abs(bu) < 1e-12 || G.dist(a, b) < EPS) { pts.push(cp(a)); src.push(null); continue; }
    const arc = G.bulgeArc(a, b, bu), sweep = 4 * Math.atan(bu), s0 = G.angleOf(arc.c, a);
    const step = 2 * Math.acos(Math.max(-1, 1 - Math.min(tol, arc.r) / arc.r));
    const k = Math.min(4096, Math.max(2, Math.ceil(Math.abs(sweep) / Math.max(step, 1e-6))));
    const k6 = (v) => (Math.round(v * 1e6) / 1e6 + 0).toFixed(6);               // (+ 0: no "-0.000000")
    const id = ++ARC_SEQ, circle = `${k6(arc.c.x)},${k6(arc.c.y)},${k6(arc.r)}`;   // arcs of one circle fit back as one arc
    for (let j = 0; j < k; j++) { pts.push(j ? G.arcPoint(arc.c, arc.r, s0 + (sweep * j) / k) : cp(a)); src.push({ id, circle, c: arc.c, r: arc.r }); }
  }
  return { pts, src };
}
/** Does a loop cross itself? (followed through its straight pieces) */
export function loopSelfIntersects(L) {
  const f = flattenLoop(L, 0.01);
  return f.pts.length <= 20000 && G.isSelfIntersecting(f.pts);
}

// ------------------------------------------------------------------ overlay
function makePool() {
  const P = [], grid = new Map();
  const key = (i, j) => `${i},${j}`;
  return {
    P,
    id(p) {
      const i = Math.floor(p.x / EPS), j = Math.floor(p.y / EPS);
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const list = grid.get(key(i + di, j + dj));
        if (list) for (const k of list) if (Math.abs(P[k].x - p.x) <= EPS && Math.abs(P[k].y - p.y) <= EPS) return k;
      }
      P.push(cp(p));
      const k = P.length - 1, kk = key(i, j);
      if (grid.has(kk)) grid.get(kk).push(k); else grid.set(kk, [k]);
      return k;
    },
  };
}
const inside = (p, polys) => {
  let r = false;
  for (const q of polys) if (p.x >= q.box.minX && p.x <= q.box.maxX && p.y >= q.box.minY && p.y <= q.box.maxY && G.pointInPolygon(p, q.pts, 0)) r = !r;
  return r;
};
const OPS = { union: (a, b) => a || b, intersect: (a, b) => a && b, subtract: (a, b) => a && !b };

/**
 * Combine two sets of loops (each set: outer loops counter-clockwise, holes clockwise). op: union | subtract | intersect.
 * Returns the loops of the result (possibly none), or { error } when the shapes are too detailed.
 */
export function combine(op, A, B) {
  const flat = (loops) => loops.map((L) => flattenLoop(L)).map((f) => ({ ...f, box: G.bboxOf(f.pts) }));
  const FA = flat(A), FB = flat(B);
  const segs = [];
  for (const [set, F] of [[0, FA], [1, FB]]) for (const f of F) {
    const n = f.pts.length;
    for (let i = 0; i < n; i++) { const a = f.pts[i], b = f.pts[(i + 1) % n]; if (G.dist(a, b) > EPS) segs.push({ a, b, src: f.src[i], set }); }
  }
  if (segs.length > MAX_REGION_PIECES) return { error: "The regions are too detailed to combine." };
  // 1 cut every piece where another one meets it (crossings, overlaps, an end touching it)
  const cuts = segs.map(() => []);
  const box = (s) => ({ minX: Math.min(s.a.x, s.b.x), maxX: Math.max(s.a.x, s.b.x), minY: Math.min(s.a.y, s.b.y), maxY: Math.max(s.a.y, s.b.y) });
  const boxes = segs.map(box);
  const order = segs.map((_, i) => i).sort((i, j) => boxes[i].minX - boxes[j].minX);
  const active = [];
  for (const i of order) {
    const bi = boxes[i];
    for (let k = active.length - 1; k >= 0; k--) if (boxes[active[k]].maxX < bi.minX - EPS) active.splice(k, 1);
    for (const j of active) {
      const bj = boxes[j];
      if (bj.minY > bi.maxY + EPS || bi.minY > bj.maxY + EPS) continue;
      const s = segs[i], t = segs[j];
      const r = G.segmentIntersection(s.a, s.b, t.a, t.b);
      if (r.kind === "point") { cuts[i].push(r.point); cuts[j].push(r.point); }
      else if (r.kind === "overlap") for (const q of r.points) { cuts[i].push(q); cuts[j].push(q); }
      for (const q of [t.a, t.b]) if (G.pointSegmentDistance(q, s.a, s.b) <= EPS) cuts[i].push(q);
      for (const q of [s.a, s.b]) if (G.pointSegmentDistance(q, t.a, t.b) <= EPS) cuts[j].push(q);
    }
    active.push(i);
  }
  // 2 the pieces between cuts, on shared points; the same piece from both outlines counted once
  const pool = makePool(), P = pool.P;
  const edges = new Map();
  segs.forEach((s, i) => {
    const d = G.sub(s.b, s.a), dd = G.dot(d, d);
    const pts = [s.a, ...cuts[i], s.b].map((p) => ({ p, t: G.dot(G.sub(p, s.a), d) / dd })).filter((q) => q.t > -1e-9 && q.t < 1 + 1e-9).sort((x, y) => x.t - y.t);
    const ids = [];
    for (const q of pts) { const k = pool.id(q.p); if (ids[ids.length - 1] !== k) ids.push(k); }
    for (let k = 1; k < ids.length; k++) {
      const u = ids[k - 1], v = ids[k];
      if (u === v) continue;
      const key = u < v ? `${u}_${v}` : `${v}_${u}`;
      const old = edges.get(key);
      if (!old) edges.set(key, { u, v, src: s.src, set: s.set, shared: null });
      else if (old.set !== s.set && old.shared === null) old.shared = old.u === u ? "same" : "opposite";
    }
  });
  // 3 keep the pieces with the result on one side only, turned so the result is on their left
  const F = OPS[op], polysA = FA, polysB = FB;
  const kept = [];
  for (const e of edges.values()) {
    const mid = G.mid(P[e.u], P[e.v]);
    let L, R;
    if (e.shared === "same") { L = [true, true]; R = [false, false]; }
    else if (e.shared === "opposite") { L = e.set === 0 ? [true, false] : [false, true]; R = e.set === 0 ? [false, true] : [true, false]; }
    else if (e.set === 0) { const b = inside(mid, polysB); L = [true, b]; R = [false, b]; }
    else { const a = inside(mid, polysA); L = [a, true]; R = [a, false]; }
    const fl = F(L[0], L[1]), fr = F(R[0], R[1]);
    if (fl === fr) continue;
    kept.push(fl ? { u: e.u, v: e.v, src: e.src } : { u: e.v, v: e.u, src: e.src });
  }
  return traceLoops(kept, P);
}

/** Link directed pieces into loops (at a shared point, the sharpest left turn: touching areas stay separate loops). */
function traceLoops(kept, P) {
  const out = new Map();
  kept.forEach((e, i) => { if (out.has(e.u)) out.get(e.u).push(i); else out.set(e.u, [i]); });
  const used = new Array(kept.length).fill(false);
  const dir = (e) => G.sub(P[e.v], P[e.u]);
  const loops = [];
  for (let s = 0; s < kept.length; s++) {
    if (used[s]) continue;
    used[s] = true;
    const path = [s];
    let cur = s, ok = false;
    for (let guard = 0; guard < kept.length + 1; guard++) {
      if (kept[cur].v === kept[s].u) { ok = true; break; }
      const din = dir(kept[cur]);
      let best = -1, bestTurn = -Infinity;
      for (const k of out.get(kept[cur].v) || []) {
        if (used[k]) continue;
        const d = dir(kept[k]), turn = Math.atan2(G.cross(din, d), G.dot(din, d));
        if (turn > bestTurn) { bestTurn = turn; best = k; }
      }
      if (best < 0) break;
      used[best] = true; path.push(best); cur = best;
    }
    if (!ok) continue;
    const L = fitLoop(path.map((k) => kept[k]), P);
    if (L) loops.push(L);
  }
  return loops;
}

/** Pieces of one loop → { pts, b }: pieces from one arc become that arc again; straight runs lose their middle points. */
function fitLoop(edges, P) {
  const n = edges.length;
  const keyOf = (e) => (e.src ? e.src.circle : 0);
  // start at the beginning of a run
  let k0 = 0;
  for (let k = 0; k < n; k++) if (keyOf(edges[k]) !== keyOf(edges[(k - 1 + n) % n]) || !edges[k].src) { k0 = k; break; }
  const seq = [...edges.slice(k0), ...edges.slice(0, k0)];
  const pts = [], b = [];
  if (seq.every((e) => e.src && e.src.circle === seq[0].src.circle)) {
    // a whole circle: two half arcs
    const c = seq[0].src.c, half = Math.floor(n / 2);
    const sw = (from, to) => { let s = 0; for (let k = from; k < to; k++) s += G.normAngle(G.angleOf(c, P[seq[k].v]) - G.angleOf(c, P[seq[k].u]) + Math.PI) - Math.PI; return s; };
    pts.push(cp(P[seq[0].u]), cp(P[seq[half].u]));
    b.push(Math.tan(sw(0, half) / 4), Math.tan(sw(half, n) / 4));
  } else {
    for (let k = 0; k < n;) {
      const e = seq[k];
      if (e.src) {
        let j = k, sweep = 0;
        while (j < n && seq[j].src && seq[j].src.circle === e.src.circle) { sweep += G.normAngle(G.angleOf(e.src.c, P[seq[j].v]) - G.angleOf(e.src.c, P[seq[j].u]) + Math.PI) - Math.PI; j++; }
        pts.push(cp(P[e.u])); b.push(Math.abs(sweep) < 1e-12 ? 0 : Math.tan(sweep / 4));
        k = j;
      } else { pts.push(cp(P[e.u])); b.push(0); k++; }
    }
  }
  // straight runs: drop points in the middle of a straight line
  for (let changed = true; changed && pts.length > 2;) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const m = pts.length, h = (i - 1 + m) % m, j = (i + 1) % m;
      if (b[h] || b[i]) continue;
      const u = G.sub(pts[i], pts[h]), v = G.sub(pts[j], pts[i]);
      if (G.dot(u, v) > 0 && G.pointSegmentDistance(pts[i], pts[h], pts[j]) <= EPS * 10) { pts.splice(i, 1); b.splice(i, 1); changed = true; break; }
    }
  }
  const L = { pts, ...(b.some((x) => Math.abs(x) > 1e-12) ? { b } : {}) };
  return Math.abs(E.loopArea(L)) > 1e-9 ? L : null;
}

/** UNION of several regions' loops (fold). */
export function unionAll(sets) {
  let acc = sets[0];
  for (let i = 1; i < sets.length; i++) { const r = combine("union", acc, sets[i]); if (r.error) return r; acc = r; }
  return acc;
}
