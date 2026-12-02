// Mood Design Studio — hatch patterns, pattern clipping and boundary detection ("pick an internal point").
//   hatch { loops: [[points]...], pattern, scale, angle }  — loops are filled with the even-odd rule
//   (an island inside a loop is left empty, an island inside that island is filled again: AutoCAD's "Normal" style).
// Patterns are line families in the usual CAD pattern-file form (sizes in mm at scale 1):
//   [angle°, x-origin, y-origin, shift along the line, spacing between lines, dash, gap(-), ...]
import * as G from "./geom.js";

export const PATTERNS = Object.freeze({
  SOLID: { label: "Solid fill", lines: [] },
  ANSI31: { label: "ANSI31 — 45° lines (general / brick in section)", lines: [[45, 0, 0, 0, 3.175]] },
  ANSI32: { label: "ANSI32 — steel", lines: [[45, 0, 0, 0, 9.525], [45, 4.49013, 0, 0, 9.525]] },
  ANSI37: { label: "ANSI37 — 45° cross-hatch", lines: [[45, 0, 0, 0, 3.175], [135, 0, 0, 0, 3.175]] },
  LINE: { label: "LINE — parallel lines", lines: [[0, 0, 0, 0, 3.175]] },
  NET: { label: "NET — square grid", lines: [[0, 0, 0, 0, 3.175], [90, 0, 0, 0, 3.175]] },
  DASH: { label: "DASH — dashed lines", lines: [[0, 0, 0, 3.175, 3.175, 3.175, -3.175]] },
  SQUARE: { label: "SQUARE — small squares", lines: [[0, 0, 0, 0, 3.175, 3.175, -3.175], [90, 0, 0, 0, 3.175, 3.175, -3.175]] },
  BRICK: { label: "BRICK — brick bond (elevation)", lines: [[0, 0, 0, 0, 6.35], [90, 0, 0, 6.35, 6.35, 6.35, -6.35]] },
  TILE: { label: "TILE — floor tiles 600 × 600 at scale 1", lines: [[0, 0, 0, 0, 600], [90, 0, 0, 0, 600]] },
  PLANK: { label: "PLANK — wood flooring 1200 × 150 at scale 1", lines: [[0, 0, 0, 0, 150], [90, 0, 0, 150, 600, 150, -150]] },
});
export const PATTERN_NAMES = Object.keys(PATTERNS);
/** Line families of a hatch: its own definition (patterns read from an AutoCAD file) or a built-in pattern. */
export const patternLines = (e) => (Array.isArray(e.def) ? e.def : PATTERNS[e.pattern]?.lines || []);
/** A pattern definition carried by a hatch: up to 64 families of [angle°, x, y, shift, spacing, dash…] (mm at scale 1). */
export function validPatternDef(def) {
  return Array.isArray(def) && def.length >= 1 && def.length <= 64
    && def.every((l) => Array.isArray(l) && l.length >= 5 && l.length <= 5 + 32 && l.every((v) => Number.isFinite(v)) && Math.abs(l[4]) > 1e-9);
}
export const MAX_HATCH_LINES = 20000;

const loopPieces = (loops) => loops.flatMap((L) => L.map((p, i) => [p, L[(i + 1) % L.length]]));

/** Even-odd area (each loop's area added or subtracted by how deeply it is nested). */
export function hatchArea(e) {
  let total = 0;
  e.loops.forEach((L, i) => {
    let depth = 0;
    e.loops.forEach((M, j) => { if (j !== i && G.pointInPolygon(L[0], M, 0) && G.polygonArea(M) > G.polygonArea(L)) depth++; });
    total += (depth % 2 ? -1 : 1) * G.polygonArea(L);
  });
  return Math.abs(total);
}
/** Inside the filled area (even-odd)? */
export function insideHatch(e, p) {
  let inside = false;
  for (const L of e.loops) if (G.pointInPolygon(p, L, 0)) inside = !inside;
  return inside;
}

/**
 * The pattern's line segments clipped to the boundary (even-odd). Returns { segments, tooDense }.
 * Segments of zero length are dots.
 */
export function hatchSegments(e) {
  if (e.pattern === "SOLID") return { segments: [], tooDense: false };
  const lines0 = patternLines(e);
  if (!lines0.length) return { segments: [], tooDense: false };
  const k = e.scale || 1;
  const edges = loopPieces(e.loops);
  const pts = e.loops.flat();
  const b = G.bboxOf(pts);
  const corners = G.bboxCorners(b);
  const segments = [];
  let lines = 0;
  const org = e.o || { x: 0, y: 0 };                    // pattern origin (moves with blocks; world 0,0 by default)
  for (const [angDeg, ox, oy, shift, spacing, ...dash] of lines0) {
    const ang = ((angDeg * Math.PI) / 180) + (e.angle || 0);
    const u = { x: Math.cos(ang), y: Math.sin(ang) }, n = { x: -u.y, y: u.x };
    // the family's origin rotates with the hatch angle
    const ca = Math.cos(e.angle || 0), sa = Math.sin(e.angle || 0);
    const O = { x: org.x + (ox * ca - oy * sa) * k, y: org.y + (ox * sa + oy * ca) * k };
    const dy = spacing * k, dx = shift * k;
    if (!(Math.abs(dy) > 1e-9)) continue;
    const ds = dash.map((v) => v * k);
    const period = ds.reduce((s, v) => s + Math.abs(v), 0);
    // range of line indices covering the boundary box
    const proj = corners.map((c) => G.dot(G.sub(c, O), n) / dy);
    const i0 = Math.floor(Math.min(...proj)) - 1, i1 = Math.ceil(Math.max(...proj)) + 1;
    lines += i1 - i0;
    if (lines > MAX_HATCH_LINES) return { segments: [], tooDense: true };
    for (let i = i0; i <= i1; i++) {
      const P = G.add(O, G.add(G.mul(u, dx * i), G.mul(n, dy * i)));
      // crossings of the infinite line P + s·u with every boundary edge
      const ss = [];
      for (const [a, c] of edges) {
        const da = G.dot(G.sub(a, P), n), dc = G.dot(G.sub(c, P), n);
        if ((da > 0) === (dc > 0)) continue;                 // half-open rule: a vertex on the line counts once
        const t = da / (da - dc);
        ss.push(G.dot(G.sub(G.lerp(a, c, t), P), u));
      }
      if (ss.length < 2) continue;
      ss.sort((x, y) => x - y);
      for (let j = 0; j + 1 < ss.length; j += 2) {
        const s0 = ss[j], s1 = ss[j + 1];
        if (s1 - s0 < 1e-9) continue;
        if (!ds.length || !(period > 0)) { segments.push([G.add(P, G.mul(u, s0)), G.add(P, G.mul(u, s1))]); continue; }
        // walk the dash pattern from the line's origin
        let s = Math.floor(s0 / period) * period, d = 0;
        while (s < s1 && segments.length < 400000) {
          const v = ds[d % ds.length], L = Math.abs(v);
          if (v >= 0) {
            const a0 = Math.max(s, s0), a1 = Math.min(s + L, s1);
            if (L === 0) { if (s >= s0 && s <= s1) segments.push([G.add(P, G.mul(u, s)), G.add(P, G.mul(u, s))]); }
            else if (a1 > a0) segments.push([G.add(P, G.mul(u, a0)), G.add(P, G.mul(u, a1))]);
          }
          s += L; d++;
          if (L === 0 && ds.every((x) => x === 0)) break;
        }
      }
    }
  }
  return { segments, tooDense: false };
}

// ------------------------------------------------------------------ boundary detection
/**
 * Straight pieces of the boundary candidates. Arcs and circles are split finely enough that the chord error stays
 * under 0.05 mm (capped at 256 pieces per curve). `curveSegments(e)` supplies ellipses / splines already as points.
 */
export function boundarySegments(e, curvePoints) {
  const segs = [];
  const arcSegs = (c, r, a0, sweep) => {
    const step = 2 * Math.acos(Math.max(-1, Math.min(1, 1 - 0.05 / Math.max(r, 0.05))));
    const n = Math.min(256, Math.max(4, Math.ceil(sweep / Math.max(step, 1e-3))));
    let prev = G.arcPoint(c, r, a0);
    for (let i = 1; i <= n; i++) { const q = G.arcPoint(c, r, a0 + (sweep * i) / n); segs.push([prev, q]); prev = q; }
  };
  switch (e.type) {
    case "line": segs.push([e.a, e.b]); break;
    case "polyline": {
      const n = e.pts.length, last = e.closed && n >= 2 ? n : n - 1;
      for (let i = 0; i < last; i++) {
        const a = e.pts[i], b = e.pts[(i + 1) % n], bu = e.b?.[i] || 0;
        if (Math.abs(bu) > 1e-12 && G.dist(a, b) > 1e-12) {
          // follow the arc from a to b (its stored ccw form may run the other way)
          const arc = G.bulgeArc(a, b, bu), sw = G.ccwSweep(arc.a0, arc.a1);
          const before = segs.length;
          arcSegs(arc.c, arc.r, arc.a0, sw);
          if (bu < 0) { const part = segs.splice(before).reverse().map(([p, q]) => [q, p]); segs.push(...part); }
        } else segs.push([a, b]);
      }
      break;
    }
    case "circle": arcSegs(e.c, e.r, 0, G.TAU); break;
    case "arc": arcSegs(e.c, e.r, e.a0, G.ccwSweep(e.a0, e.a1) || G.TAU); break;
    default: {
      const pts = curvePoints?.(e);
      if (pts) for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1], pts[i]]);
    }
  }
  return segs.filter(([a, b]) => G.dist(a, b) > 1e-9);
}

/** Split all segments where they cross (spatial grid so thousands of segments stay quick). */
function splitAll(segs) {
  const n = segs.length;
  const cuts = segs.map(() => []);
  const b = G.bboxOf(segs.flat());
  const size = Math.max(b.maxX - b.minX, b.maxY - b.minY, 1);
  const cells = Math.max(1, Math.min(256, Math.ceil(Math.sqrt(n))));
  const cs = size / cells;
  const grid = new Map();
  segs.forEach(([p, q], i) => {
    const x0 = Math.floor((Math.min(p.x, q.x) - b.minX) / cs), x1 = Math.floor((Math.max(p.x, q.x) - b.minX) / cs);
    const y0 = Math.floor((Math.min(p.y, q.y) - b.minY) / cs), y1 = Math.floor((Math.max(p.y, q.y) - b.minY) / cs);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x * 100003 + y; let c = grid.get(k); if (!c) grid.set(k, (c = [])); c.push(i); }
  });
  const tested = new Set();
  for (const list of grid.values()) {
    for (let a = 0; a < list.length; a++) for (let c = a + 1; c < list.length; c++) {
      const i = Math.min(list[a], list[c]), j = Math.max(list[a], list[c]);
      const key = i * n + j;
      if (tested.has(key)) continue;
      tested.add(key);
      const r = G.segmentIntersection(segs[i][0], segs[i][1], segs[j][0], segs[j][1]);
      const hits = r.kind === "point" ? [r.point] : r.kind === "overlap" ? r.points : [];
      for (const h of hits) { cuts[i].push(h); cuts[j].push(h); }
    }
  }
  const out = [];
  segs.forEach(([p, q], i) => {
    const d = G.sub(q, p), L2 = G.dot(d, d);
    const ts = [0, 1, ...cuts[i].map((h) => G.dot(G.sub(h, p), d) / L2)].filter((t) => t >= 0 && t <= 1).sort((x, y) => x - y);
    for (let k = 1; k < ts.length; k++) if (ts[k] - ts[k - 1] > 1e-12) out.push([G.lerp(p, q, ts[k - 1]), G.lerp(p, q, ts[k])]);
  });
  return out;
}

/**
 * The closed area around `p` formed by the segments, plus the islands inside it.
 * Returns { loops: [outer, ...islands] } or { error }.
 */
export function regionAt(segs, p, tol = 1e-4) {
  if (!segs.length) return { error: "There are no objects around that point." };
  const parts = splitAll(segs);
  // merge coincident end points (within tol)
  const verts = [], keyMap = new Map();
  const vid = (pt) => {
    const kx = Math.round(pt.x / tol), ky = Math.round(pt.y / tol);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const id = keyMap.get(`${kx + dx},${ky + dy}`);
      if (id !== undefined && G.dist(verts[id], pt) <= tol * 1.5) return id;
    }
    verts.push({ x: pt.x, y: pt.y });
    keyMap.set(`${kx},${ky}`, verts.length - 1);
    return verts.length - 1;
  };
  const edgeSet = new Set(), edges = [];
  for (const [a, b] of parts) {
    const u = vid(a), v = vid(b);
    if (u === v) continue;
    const k = u < v ? `${u}_${v}` : `${v}_${u}`;
    if (edgeSet.has(k)) continue;
    edgeSet.add(k); edges.push([u, v]);
  }
  // remove dangling edges (lines that stick out past a corner) repeatedly
  const adj = verts.map(() => new Set());
  edges.forEach(([u, v], i) => { adj[u].add(i); adj[v].add(i); });
  const alive = edges.map(() => true);
  const stack = verts.map((_, i) => i).filter((i) => adj[i].size === 1);
  while (stack.length) {
    const v = stack.pop();
    if (adj[v].size !== 1) continue;
    const ei = [...adj[v]][0];
    alive[ei] = false;
    const [a, b] = edges[ei];
    adj[a].delete(ei); adj[b].delete(ei);
    const o = a === v ? b : a;
    if (adj[o].size === 1) stack.push(o);
  }
  // half-edges, sorted by angle around each vertex
  const out = verts.map(() => []);
  const he = [];
  edges.forEach(([u, v], i) => {
    if (!alive[i]) return;
    const h1 = he.length, h2 = h1 + 1;
    he.push({ from: u, to: v, twin: h2, ang: G.angleOf(verts[u], verts[v]) }, { from: v, to: u, twin: h1, ang: G.angleOf(verts[v], verts[u]) });
    out[u].push(h1); out[v].push(h2);
  });
  if (!he.length) return { error: "No closed boundary was found around that point." };
  for (const list of out) list.sort((a, b) => he[a].ang - he[b].ang);
  const pos = new Map();
  out.forEach((list) => list.forEach((h, i) => pos.set(h, i)));
  // connected components (for islands)
  const comp = verts.map(() => -1);
  let nc = 0;
  for (let s = 0; s < verts.length; s++) {
    if (comp[s] !== -1 || !out[s].length) continue;
    const st = [s]; comp[s] = nc;
    while (st.length) { const v = st.pop(); for (const h of out[v]) { const w = he[h].to; if (comp[w] === -1) { comp[w] = nc; st.push(w); } } }
    nc++;
  }
  // trace faces: face on the left; at each vertex turn to the next edge clockwise from the way back
  const used = new Uint8Array(he.length);
  const faces = [];
  for (let h0 = 0; h0 < he.length; h0++) {
    if (used[h0]) continue;
    const cyc = [];
    let h = h0, guard = 0;
    while (!used[h] && guard++ < he.length + 5) {
      used[h] = 1;
      cyc.push(he[h].from);
      const v = he[h].to, list = out[v];
      const i = pos.get(he[h].twin);
      h = list[(i - 1 + list.length) % list.length];
    }
    if (cyc.length >= 3) {
      const pts = cyc.map((i) => verts[i]);
      faces.push({ pts, area: G.signedArea(pts), comp: comp[cyc[0]] });
    }
  }
  const containing = faces.filter((f) => f.area > 1e-9 && G.pointInPolygon(p, f.pts, 0)).sort((a, b) => a.area - b.area);
  if (!containing.length) return { error: "No closed boundary was found around that point. Close the gaps (or select closed objects instead)." };
  const F = containing[0];
  // islands: the outer outline (clockwise face) of every other connected group lying inside F. Groups nested inside
  // an island are included too; the even-odd rule then fills them again (AutoCAD's "Normal" island style).
  const islands = faces.filter((f) => f.area < -1e-9 && f.comp !== F.comp && G.pointInPolygon(f.pts[0], F.pts, 0) && !G.pointInPolygon(p, f.pts, 0));
  return { loops: [F.pts, ...islands.map((f) => [...f.pts].reverse())].map(simplify) };
}

/** Drop points that lie on a straight line between their neighbours. */
export function simplify(pts) {
  if (pts.length <= 3) return pts;
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
    const area2 = Math.abs(G.cross(G.sub(b, a), G.sub(c, a)));
    if (area2 > 1e-9 * Math.max(1, G.dist(a, c))) out.push(b);
  }
  return out.length >= 3 ? out : pts;
}
