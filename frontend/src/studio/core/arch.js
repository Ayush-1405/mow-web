// Mood Design Studio — architectural objects (spec §18): walls, doors, windows, openings, rooms, columns, beams.
//
//   wall     { a, b (the drawn line), bulge? (a curved wall: as a polyline's bulge, tan(sweep / 4), + = counter-clockwise from
//              a to b), t (thickness), h (height), base (base elevation), just: center|left|right, style? (wall style name:
//              its components, core/archstyles.js), flip? (components in the other order), material?, fill? (pattern for
//              the wall's cut face when it has no style) — and, worked out here: geom { body: [[pts]…], edges: [[p, q] or
//              [p, q, m] (an arc through m)…], comps?: [{ o0, o1, material, pattern, scale }] (offsets from the centre line) } }
//            just: the drawn line is the wall's centre line, its left face or its right face (left / right looking from a
//            to b; "left" puts the wall on the right of the line, as AutoCAD Architecture's Justify).
//   opening  { kind: door|window|opening, wall (host wall id), at (centre, measured along the wall's drawn line from a), w, h,
//              sill, style (door: single|double|sliding; window: casement|sliding|fixed), hinge: start|end, side: 1|-1
//              (opens to the wall's left / right face), frame (jamb width) — worked out here: geom { o, u, n, ht, ok, arc? } }
//   room     { seed (a point inside), name, num?, p (label point), h (label height), geom { loops, area, perimeter } }
//   column   { p, w, d (rectangle) or r (round), rot, h, fill? }
//   beam     { a, b, w, depth, el (underside elevation) }
//   floor    { loops (outline first, then holes), room? (the room it follows), finish (material name), ft (finish thickness),
//              off (finished floor level above its level), angle (pattern angle), from: corner|centre (where the pattern
//              starts), p (label point), h (label height), label (false: no label) — worked out (core/archupdate.js):
//              geom { pattern, scale, def?, area, text: [label lines] } }  (7c)
//   wire     { a, b, bulge (an arc: as a polyline's; 0 straight), from?, to? (the light fittings / electrical points it joins:
//              their ids; its ends follow them), circuit? (its circuit's name, e.g. "C1") }  (7f, core/wiring.js)
//   ceiling  { loops, room?, kind: slab|gypsum|pop|grid, ch (ceiling height above its level), material, gx, gy (grid size),
//              angle, from, p, h, label — geom as a floor's }  (7c)
//   section  { kind: section|elevation, a, b (the view's line), side: 1|-1 (looks to the left / right of a → b), name ("A"),
//              h (label height), depth? (how far the view sees; none: the whole model), z0?, z1? (heights it shows), m? (an
//              elevation marker's point), blk? (the block holding its drawing), lvl? (an interior elevation's level: its
//              view shows that level's objects only), room? (an interior elevation's room name, for its title) }
//              (8b, core/section3d.js)
// Any of them may be on a level (entity.level, core/levels.js): walls join, and rooms find their boundaries, on their own
// level only.
//
// Walls join as AutoCAD Architecture cleans them up: where walls meet (L, T, X, straight on, any angle, straight or curved),
// each wall is trimmed or extended to the meeting point and the corners are mitred where the faces cross, so the walls'
// bodies tile the junction exactly; an edge is drawn only where no other wall lies on its outer side. Openings cut the wall
// through its full thickness. All of it is worked out again inside the edit that changes a wall or an opening (one undo
// step, core/depend.js). A curved wall's faces are worked with as short straight pieces no more than SAG from the true
// arc, and drawn as true arcs.
import * as G from "./geom.js";
import * as R from "./region.js";

export const ARCH_TYPES = ["wall", "opening", "room", "column", "beam", "floor", "ceiling", "wire", "section", "solid", "tag"];
export const WALL_DEFAULTS = Object.freeze({ t: 230, h: 3000, base: 0, just: "center" });     // a 9-inch brick wall, 3 m high
export const OPENING_DEFAULTS = Object.freeze({
  door: { w: 900, h: 2100, sill: 0, style: "single", frame: 40 },
  window: { w: 1200, h: 1200, sill: 900, style: "casement", frame: 40 },
  opening: { w: 900, h: 2100, sill: 0, style: "plain", frame: 0 },
});
export const DOOR_STYLES = ["single", "double", "sliding"];
export const WINDOW_STYLES = ["casement", "sliding", "fixed"];
export const JUSTIFY = ["center", "left", "right"];
/** Layers new objects go on: the first of these the drawing has (office standard, then the default set), else the current one. */
export const LAYER_FOR = { wall: ["WALL"], door: ["DOOR", "DOOR WINDOW"], window: ["WINDOW", "DOOR WINDOW"], opening: ["WALL"],
  column: ["COLUMN", "WALL"], beam: ["BEAM", "CEILING", "WALL"], room: ["ROOM", "TEXT"], floor: ["FLOORING", "FLOOR"], ceiling: ["CEILING"], wire: ["ELECTRICAL"],
  section: ["SECTION"], elevation: ["ELEVATION", "SECTION"], doortag: ["DOOR", "DOOR WINDOW"], windowtag: ["WINDOW", "DOOR WINDOW"] };
/** A new floor: vitrified tiles 600 × 600 on a 50 mm build-up (tile and bedding), at its level's floor. */
export const FLOOR_DEFAULTS = Object.freeze({ finish: "Vitrified tile 600 × 600", ft: 50, off: 0, angle: 0, from: "corner", h: 150 });
/** Ceiling types: the bare slab, false ceilings (gypsum board or plaster of Paris), and a lay-in grid. */
export const CEILING_TYPES = ["slab", "gypsum", "pop", "grid"];
export const CEILING_LABELS = Object.freeze({ slab: "Slab soffit", gypsum: "Gypsum false ceiling", pop: "POP false ceiling", grid: "Grid ceiling" });
/** The material each type starts with (from the drawing's materials). */
export const CEILING_MATERIAL = Object.freeze({ slab: "Concrete (RCC)", gypsum: "Gypsum false ceiling", pop: "Gypsum plaster", grid: "Gypsum false ceiling" });
export const CEILING_DEFAULTS = Object.freeze({ kind: "gypsum", ch: 2700, gx: 600, gy: 600, angle: 0, from: "corner", h: 150 });
export const PATTERN_FROM = ["corner", "centre"];
/** A curved wall turns at most this much (a polyline bulge of 10: 337°); more would close on itself. */
export const MAX_BULGE = 10;

const JOIN_TOL = 0.5;            // mm: a wall end this far beyond another wall's face still joins it
const NODE_TOL = 1;              // mm: meeting points closer than this are one node
const MITRE_LIMIT = 8;           // a mitre point further than this × the thickness from the node is squared off instead
export const SAG = 0.05;         // mm: the most a curved face's straight pieces stand off the true arc
const left = (u) => ({ x: -u.y, y: u.x });
/** The angle each straight piece of an arc of radius R spans (so it stands off the arc by SAG at most). */
const arcStep = (R) => (R > SAG ? Math.min(Math.PI / 16, 2 * Math.acos(1 - SAG / R)) : Math.PI / 16);

/**
 * A wall's centre line as a frame to work along: s = distance along the centre line from its start, o = offset across it
 * (+ to the left). { kind: line|arc, L, h (half thickness), a, b (ends of the centre line), u, n (direction and left normal at
 * the start), pt(s, o), tan(s), nrm(s), station(p) (s of the point square across from p), face(o) (that offset's line or
 * circle), drawnToS(at) / sToDrawn(s) (distances along the drawn line ↔ along the centre line), and for arcs c, r, sg, th0 }.
 * null when the wall has no length or no thickness, or a curved wall is so tight its inner face would pass its centre.
 */
export function wallFrame(e) {
  if (!(e.t > 0)) return null;
  const h = e.t / 2;
  const off = e.just === "left" ? -h : e.just === "right" ? h : 0;
  const bulge = e.bulge || 0;
  if (Math.abs(bulge) < 1e-9) {
    const d = G.sub(e.b, e.a), L = G.len(d);
    if (!(L > 1e-9)) return null;
    const u = G.mul(d, 1 / L), n = left(u);
    const a = G.add(e.a, G.mul(n, off)), b = G.add(e.b, G.mul(n, off));
    const pt = (s, o) => ({ x: a.x + u.x * s + n.x * o, y: a.y + u.y * s + n.y * o });
    return { kind: "line", a, b, u, n, L, h, off, drawnL: L, pt, tan: () => u, nrm: () => n,
      station: (p) => G.dot(G.sub(p, a), u), face: (o) => ({ kind: "line", p: G.add(a, G.mul(n, o)), d: u }),
      drawnToS: (t) => t, sToDrawn: (s) => s };
  }
  if (!(G.dist(e.a, e.b) > 1e-9)) return null;
  const arc = G.bulgeArc(e.a, e.b, bulge);
  const sg = bulge > 0 ? 1 : -1, c = arc.c, rd = arc.r;
  const r = rd - sg * off;                                           // the centre line's radius
  if (!(r - h > 1e-6)) return null;
  const th0 = G.angleOf(c, e.a), sweep = 4 * Math.atan(Math.abs(bulge)), L = r * sweep;
  const ang = (s) => th0 + (sg * s) / r;
  const pt = (s, o) => G.arcPoint(c, r - sg * o, ang(s));
  const tan = (s) => { const t = ang(s); return { x: -sg * Math.sin(t), y: sg * Math.cos(t) }; };
  const nrm = (s) => { const t = ang(s); return { x: -sg * Math.cos(t), y: -sg * Math.sin(t) }; };
  const full = G.TAU * r;
  const station = (p) => { let d = G.normAngle(sg * (G.angleOf(c, p) - th0)) * r; if (d > L && d - L > full - d) d -= full; return d; };
  return { kind: "arc", c, r, rd, sg, th0, sweep, L, h, off, drawnL: rd * sweep, a: pt(0, 0), b: pt(L, 0), u: tan(0), n: nrm(0),
    pt, tan, nrm, station, face: (o) => ({ kind: "circle", c, r: r - sg * o }),
    drawnToS: (t) => (t * r) / rd, sToDrawn: (s) => (s * rd) / r };
}
/** Kept for callers of the first version: the frame of a wall (straight or curved). */
export const wallLine = wallFrame;

/** A wall's length along its drawn line (an arc's length for a curved wall). */
export function wallLength(e) {
  if (!e.bulge || Math.abs(e.bulge) < 1e-9) return G.dist(e.a, e.b);
  const c = G.dist(e.a, e.b), sweep = 4 * Math.atan(Math.abs(e.bulge));
  return (c / (2 * Math.sin(sweep / 2))) * sweep;
}
/** The drawn line as a frame (justification ignored): where a point is along it, which side, the point at a distance. */
export const drawnFrame = (e) => wallFrame({ ...e, just: "center", t: Math.max(e.t || 0, 1e-3) });
/** How far along the wall's drawn line the point square across from p is (clamped to the wall), and on which side (+1 left). */
export function wallStation(e, p) {
  const f = drawnFrame(e);
  if (!f) return { at: 0, side: 1 };
  const at = Math.min(Math.max(f.station(p), 0), f.L);
  return { at, side: G.dot(G.sub(p, f.pt(at, 0)), f.nrm(at)) >= 0 ? 1 : -1, point: f.pt(at, 0) };
}
/** The middle of the drawn line (an arc's midpoint for a curved wall). */
export function wallMid(e) { const f = drawnFrame(e); return f ? f.pt(f.L / 2, 0) : G.mid(e.a, e.b); }
/** The bulge of the wall through a, p, b (0 when p is on the straight line), within MAX_BULGE; null if p is at an end. */
export function bulgeThrough(a, p, b) {
  if (G.dist(a, p) < 1e-6 || G.dist(b, p) < 1e-6) return null;
  const arc = G.arcFrom3(a, p, b);
  if (!arc) return 0;
  const S = G.ccwSweep(G.angleOf(arc.c, a), G.angleOf(arc.c, b));
  const ccw = G.angleInArc(G.angleOf(arc.c, p), G.angleOf(arc.c, a), G.angleOf(arc.c, b));
  const v = ccw ? Math.tan(S / 4) : -Math.tan((G.TAU - S) / 4);
  return Math.max(-MAX_BULGE, Math.min(MAX_BULGE, v));
}
/** The bulge of an arc of radius R on the chord a→b (the shorter arc), bending to the left when sign = 1; null if R is too small. */
export function bulgeForRadius(a, b, R, sign = 1) {
  const c = G.dist(a, b);
  if (!(R >= c / 2 - 1e-9)) return null;
  const sweep = 2 * Math.asin(Math.min(1, c / (2 * R)));
  return sign * Math.tan(sweep / 4);
}

/** Points along a frame at offset o from s0 to s1 (both included), at most SAG off a curve; extra stations kept exactly. */
function run(F, s0, s1, o, extra = []) {
  if (F.kind === "line") return [F.pt(s0, o), F.pt(s1, o)];
  const R = Math.abs(F.r - F.sg * o);
  const step = arcStep(R) * F.r;
  const n = Math.max(1, Math.ceil(Math.abs(s1 - s0) / step));
  const st = [];
  for (let i = 0; i <= n; i++) st.push(s0 + ((s1 - s0) * i) / n);
  const lo = Math.min(s0, s1), hi = Math.max(s0, s1);
  for (const x of extra) if (x > lo + 1e-7 && x < hi - 1e-7) st.push(x);
  st.sort((x, y) => (s1 >= s0 ? x - y : y - x));
  return st.filter((x, i) => i === 0 || Math.abs(x - st[i - 1]) > 1e-7).map((s) => F.pt(s, o));
}
/** The points strictly between two points P and Q on a curved face at offset o (none for a straight wall). */
function between(F, P, Q, o, extra) {
  if (F.kind === "line") return [];
  const pts = run(F, F.station(P), F.station(Q), o, extra);
  return pts.slice(1, -1);
}

function lineX(p, d, q, e) {
  const den = G.cross(d, e);
  if (Math.abs(den) < 1e-9) return null;
  const t = G.cross(G.sub(q, p), e) / den;
  return G.add(p, G.mul(d, t));
}
/** Where two centre lines (extended: lines endless, arcs as whole circles) cross; null when they are parallel or the same circle. */
function centreCrossings(P, Q) {
  if (P.kind === "line" && Q.kind === "line") { const X = lineX(P.a, P.u, Q.a, Q.u); return X ? [X] : null; }
  if (P.kind === "line") return G.segmentCircleIntersections(P.a, G.add(P.a, P.u), Q.c, Q.r, true).map((x) => x.point);
  if (Q.kind === "line") return G.segmentCircleIntersections(Q.a, G.add(Q.a, Q.u), P.c, P.r, true).map((x) => x.point);
  if (G.dist(P.c, Q.c) < 1e-6 && Math.abs(P.r - Q.r) < 1e-6) return null;
  return G.circleCircleIntersections(P.c, P.r, Q.c, Q.r);
}
/** Where two faces (lines or circles) cross, nearest to p; null if they do not. */
function faceCross(f, g, p) {
  let xs;
  if (f.kind === "line" && g.kind === "line") { const X = lineX(f.p, f.d, g.p, g.d); xs = X ? [X] : []; }
  else if (f.kind === "line") xs = G.segmentCircleIntersections(f.p, G.add(f.p, f.d), g.c, g.r, true).map((x) => x.point);
  else if (g.kind === "line") xs = G.segmentCircleIntersections(g.p, G.add(g.p, g.d), f.c, f.r, true).map((x) => x.point);
  else xs = G.circleCircleIntersections(f.c, f.r, g.c, g.r);
  let best = null;
  for (const x of xs) if (!best || G.dist(x, p) < G.dist(best, p)) best = x;
  return best;
}

/**
 * Where walls meet. W: frames with ids. Returns { nodes: [{ p, arms: [{ id, W, dir (+1 / -1 along the wall), s (station),
 * d (unit direction away from the node), h }] }], stations: Map wall id → [{ s, node, kind: start|end|mid }] }.
 */
export function wallNodes(W) {
  const nodes = [];
  const stations = new Map(W.map((w) => [w.id, []]));
  const nodeAt = (p) => {
    for (const nd of nodes) if (G.dist(nd.p, p) <= NODE_TOL) return nd;
    const nd = { p: { x: p.x, y: p.y }, arms: [] };
    nodes.push(nd);
    return nd;
  };
  const station = (w, s, nd, kind) => {
    const list = stations.get(w.id);
    if (list.some((x) => x.node === nd)) return;
    list.push({ s, node: nd, kind });
    const arm = (dir) => { if (!nd.arms.some((x) => x.id === w.id && x.dir === dir)) nd.arms.push({ id: w.id, W: w, dir, s, d: G.mul(w.tan(s), dir), h: w.h }); };
    if (kind === "start") arm(1); else if (kind === "end") arm(-1); else { arm(1); arm(-1); }
  };
  // where along a wall a meeting point falls: its start, its end, in between, or nowhere near
  const classify = (w, s, reach) => {
    const dS = Math.abs(s), dE = Math.abs(s - w.L);
    if (dS <= reach || dE <= reach) {
      if (s > reach && s < w.L - reach) return "mid";
      return dS <= dE ? "start" : "end";
    }
    return s > 0 && s < w.L ? "mid" : null;
  };
  const box = (w) => {
    const ends = w.kind === "arc" ? (() => { const a0 = w.sg > 0 ? w.th0 : w.th0 - w.sweep; return G.arcBBox(w.c, w.r, G.normAngle(a0), G.normAngle(a0 + w.sweep)); })() : G.bboxOf([w.a, w.b]);
    const g = w.h + 2 * JOIN_TOL + 600;
    return { minX: ends.minX - g, minY: ends.minY - g, maxX: ends.maxX + g, maxY: ends.maxY + g };
  };
  const boxes = W.map(box);
  for (let i = 0; i < W.length; i++) {
    for (let j = i + 1; j < W.length; j++) {
      if (!G.bboxOverlaps(boxes[i], boxes[j])) continue;
      const P = W[i], Q = W[j];
      const xs = centreCrossings(P, Q);
      if (xs) {
        for (const X of xs) {
          const sP = P.station(X), sQ = Q.station(X);
          const kP = classify(P, sP, Q.h + JOIN_TOL), kQ = classify(Q, sQ, P.h + JOIN_TOL);
          if (!kP || !kQ) continue;
          // an end must actually reach the other wall: within its half thickness of the meeting point
          if (kP !== "mid" && Math.abs(kP === "start" ? sP : sP - P.L) > Q.h + JOIN_TOL) continue;
          if (kQ !== "mid" && Math.abs(kQ === "start" ? sQ : sQ - Q.L) > P.h + JOIN_TOL) continue;
          const nd = nodeAt(X);
          station(P, sP, nd, kP);
          station(Q, sQ, nd, kQ);
        }
      } else {
        // parallel lines, or arcs on one circle: a straight continuation when an end of one is an end of the other
        for (const [sp, kp] of [[0, "start"], [P.L, "end"]]) {
          const pp = P.pt(sp, 0);
          for (const [sq, kq] of [[0, "start"], [Q.L, "end"]]) {
            if (G.dist(pp, Q.pt(sq, 0)) > NODE_TOL) continue;
            const nd = nodeAt(pp);
            station(P, sp, nd, kp); station(Q, sq, nd, kq);
          }
        }
      }
    }
  }
  return { nodes, stations };
}

/** Mitre corners at a node: for each arm, where its left and right faces end ({ left, right } per arm, in the node's arm order). */
export function nodeCorners(nd) {
  const arms = [...nd.arms].sort((x, y) => Math.atan2(x.d.y, x.d.x) - Math.atan2(y.d.y, y.d.x));
  const n = arms.length;
  const out = new Map();
  for (const a of arms) out.set(a, { left: null, right: null });
  for (let i = 0; i < n; i++) {
    const A = arms[i], B = arms[(i + 1) % n];
    // A's left face and B's right face bound the sector between them
    const oA = A.dir * A.h, oB = -B.dir * B.h;
    const pa = A.W ? A.W.pt(A.s, oA) : G.add(nd.p, G.mul(left(A.d), A.h));
    const pb = B.W ? B.W.pt(B.s, oB) : G.add(nd.p, G.mul(left(B.d), -B.h));
    let X = null;
    if (n > 1 && A !== B && Math.abs(G.cross(A.d, B.d)) > 1e-9) {
      X = A.W && B.W ? faceCross(A.W.face(oA), B.W.face(oB), nd.p) : lineX(pa, A.d, pb, B.d);
      if (X && G.dist(X, nd.p) > MITRE_LIMIT * Math.max(A.h, B.h) + 1) X = null;
    }
    out.get(A).left = X || pa;
    out.get(B).right = X || pb;
  }
  return { arms, corners: out };
}

/**
 * The walls' bodies and drawn edges, and where each opening sits.
 *   walls: wall entities; openings: opening entities. Returns { walls: Map id → { body: [[pts]], edges: [[p, q] | [p, q, m]] },
 *   openings: Map id → { o, u, n, ht, ok, arc? } }.
 */
export function computeWalls(walls, openings = [], { slabs = false } = {}) {
  const W = walls.map((e) => { const f = wallFrame(e); return f && Object.assign(f, { id: e.id }); }).filter(Boolean);
  const { nodes, stations } = wallNodes(W);
  const cornersAt = new Map();
  for (const nd of nodes) cornersAt.set(nd, nodeCorners(nd));
  const armOf = (nd, id, dir) => { const c = cornersAt.get(nd); const a = c.arms.find((x) => x.id === id && x.dir === dir); return a && c.corners.get(a); };
  const byWall = new Map();
  for (const o of openings) { if (!byWall.has(o.wall)) byWall.set(o.wall, []); byWall.get(o.wall).push(o); }
  const out = { walls: new Map(), openings: new Map(), ...(slabs ? { slabs: new Map() } : {}) };     // slabs (3D, Phase 8): each opening's cut in plan
  const bodies = new Map();
  for (const w of W) {
    // the openings in it: centre line stations of their jambs (curved faces are divided there so the cuts fall on points)
    const ops = (byWall.get(w.id) || []).map((o) => { const c = w.drawnToS(o.at); return { o, c, lo: c - o.w / 2, hi: c + o.w / 2 }; });
    const jambs = ops.flatMap((x) => [x.lo, x.hi]);
    const st = stations.get(w.id);
    const start = st.find((x) => x.kind === "start"), end = st.find((x) => x.kind === "end");
    const s0 = start ? start.s : 0, s1 = end ? end.s : w.L;
    const mids = st.filter((x) => x.kind === "mid" && x.s > s0 + 1e-6 && x.s < s1 - 1e-6).sort((x, y) => x.s - y.s);
    const marks = [start ? { s: s0, node: start.node } : { s: s0 }, ...mids, end ? { s: s1, node: end.node } : { s: s1 }];
    const polys = [];
    for (let k = 0; k + 1 < marks.length; k++) {
      const m0 = marks[k], m1 = marks[k + 1];
      const c0 = m0.node ? armOf(m0.node, w.id, 1) : null, c1 = m1.node ? armOf(m1.node, w.id, -1) : null;
      const Rs = c0 ? c0.right : w.pt(m0.s, -w.h), Ls = c0 ? c0.left : w.pt(m0.s, w.h);
      // the arm at the far node points back along the wall: its left face is the wall's right face
      const Re = c1 ? c1.left : w.pt(m1.s, -w.h), Le = c1 ? c1.right : w.pt(m1.s, w.h);
      const pts = [Rs, ...between(w, Rs, Re, -w.h, jambs), Re, ...(c1 ? [m1.node.p] : []), Le, ...between(w, Le, Ls, w.h, jambs), Ls, ...(c0 ? [m0.node.p] : [])]
        .map((p) => ({ x: p.x, y: p.y }));
      const clean = pts.filter((p, i) => G.dist(p, pts[(i + 1) % pts.length]) > 1e-9);
      if (clean.length >= 3 && G.signedArea(clean) > 1e-6) polys.push(clean);
    }
    // openings: a slab through the whole thickness (a little beyond both faces so the cut is clean)
    let loops = polys.map((pts) => ({ pts }));
    for (const { o, c, lo, hi } of ops) {
      const ok = lo >= -1e-6 && hi <= w.L + 1e-6;
      out.openings.set(o.id, { o: w.pt(c, 0), u: { ...w.tan(c) }, n: { ...w.nrm(c) }, ht: w.h, ok,
        ...(w.kind === "arc" ? { arc: { c: { ...w.c }, r: w.r, rd: w.rd, sg: w.sg } } : {}) });
      const g = w.h + 2;
      const slab = [...run(w, lo, hi, -g, jambs), ...run(w, hi, lo, g, jambs)];
      if (slabs) out.slabs.set(o.id, slab.map((p) => ({ x: p.x, y: p.y })));
      const sb = G.bboxOf(slab);
      // each piece of the wall on its own (pieces touching at a T would be merged and spoilt if cut together)
      loops = loops.flatMap((L) => {
        if (!G.bboxOverlaps(sb, G.bboxOf(L.pts))) return [L];
        const r = R.combine("subtract", [L], [{ pts: slab }]);
        return r.error ? [L] : r;
      });
    }
    bodies.set(w.id, loops.map((L) => L.pts));
  }
  // edges: a body edge is drawn where no other wall's body lies just outside it
  // (every polygon is compared with every other one, the same wall's other pieces included: a wall split by a T or a cross
  // has a seam between its pieces that is not drawn either)
  const all = [...bodies.entries()].flatMap(([id, polys]) => polys.map((pts) => ({ id, polys: [pts], box: G.bboxOf(pts) })));
  for (const [id, polys] of bodies) {
    const edges = [];
    for (const pts of polys) {
      const mine = all.find((x) => x.polys[0] === pts);
      const ccw = G.signedArea(pts) > 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        const L = G.dist(p, q);
        if (L < 1e-6) continue;
        // outward normal (the body is on the left of a counter-clockwise loop)
        const d = G.mul(G.sub(q, p), 1 / L), out = ccw ? { x: d.y, y: -d.x } : { x: -d.y, y: d.x };
        // cut the edge where other bodies' edges cross it, then keep the pieces with nothing outside them
        const cuts = [0, 1];
        const eb = G.bboxOf([p, q]);
        for (const other of all) {
          if (other === mine || !G.bboxOverlaps(eb, other.box)) continue;
          for (const op of other.polys) for (let k = 0; k < op.length; k++) {
            const x = G.segmentIntersection(p, q, op[k], op[(k + 1) % op.length]);
            if (x.kind === "point" && x.t > 1e-9 && x.t < 1 - 1e-9) cuts.push(x.t);
            if (x.kind === "overlap") for (const pt of x.points) { const t = G.dot(G.sub(pt, p), d) / L; if (t > 1e-9 && t < 1 - 1e-9) cuts.push(t); }
          }
        }
        cuts.sort((x, y) => x - y);
        for (let k = 0; k + 1 < cuts.length; k++) {
          if (cuts[k + 1] - cuts[k] < 1e-9) continue;
          const a = G.lerp(p, q, cuts[k]), b = G.lerp(p, q, cuts[k + 1]);
          const probe = G.add(G.lerp(a, b, 0.5), G.mul(out, 0.01));
          const hidden = all.some((other) => other !== mine && G.bboxContainsPoint(other.box, probe) && G.pointInPolygon(probe, other.polys[0], 0));
          if (hidden) continue;
          const last = edges[edges.length - 1];
          if (last && G.dist(last[1], a) < 1e-9 && Math.abs(G.cross(G.sub(last[1], last[0]), G.sub(b, a))) < 1e-9 * G.dist(last[0], last[1]) * G.dist(a, b)) last[1] = b;
          else edges.push([a, b]);
        }
      }
    }
    const F = W.find((x) => x.id === id);
    out.walls.set(id, { body: polys, edges: F.kind === "arc" ? arcEdges(edges, F) : edges });
  }
  return out;
}

/** The runs of short pieces lying on a curved wall's faces, joined into arcs [a, b, m] (m: a point on the arc between them). */
function arcEdges(edges, F) {
  const radii = [F.r + F.sg * F.h, F.r - F.sg * F.h];
  const on = (p, R) => Math.abs(G.dist(p, F.c) - R) <= SAG * 1.5 + 1e-3;
  const faceOf = ([a, b]) => {
    for (let k = 0; k < 2; k++) {
      const R = radii[k];
      if (on(a, R) && on(b, R) && G.dist(a, b) <= 2 * R * Math.sin(arcStep(R) / 2) * 1.05 + 1e-6) return k;
    }
    return -1;
  };
  const items = [];
  for (const e of edges) {
    const k = faceOf(e), last = items[items.length - 1];
    if (k >= 0 && last?.k === k && G.dist(last.pts[last.pts.length - 1], e[0]) < 1e-6) last.pts.push(e[1]);
    else items.push(k >= 0 ? { k, pts: [e[0], e[1]] } : { k: -1, e });
  }
  // a run may go on round the start of its loop
  if (items.length > 1) {
    const f = items[0], l = items[items.length - 1];
    if (f.k >= 0 && l.k === f.k && G.dist(l.pts[l.pts.length - 1], f.pts[0]) < 1e-6 && G.dist(f.pts[f.pts.length - 1], l.pts[0]) > 1e-6) { l.pts.push(...f.pts.slice(1)); items.shift(); }
  }
  const proj = (p, R) => G.add(F.c, G.mul(G.normalize(G.sub(p, F.c)), R));
  return items.map((it) => {
    if (it.k < 0) return it.e;
    const R = radii[it.k], P = it.pts;
    const m = P.length >= 3 ? P[Math.floor(P.length / 2)] : G.mid(P[0], P[1]);
    return [proj(P[0], R), proj(P[P.length - 1], R), proj(m, R)];
  });
}

/** A wall's numbers: length of its drawn line, plan area (its body, openings cut), area of one face (length × height − openings). */
export function wallInfo(e, openings = []) {
  const L = wallLength(e);
  const plan = (e.geom?.body || []).reduce((s, pts) => s + G.polygonArea(pts), 0);
  const holes = openings.filter((o) => o.wall === e.id).reduce((s, o) => s + o.w * Math.min(o.h, Math.max(0, e.h - (o.sill || 0))), 0);
  return { length: L, plan, face: Math.max(0, L * e.h - holes), volume: plan * e.h };
}

/** Does an opening of width w fit at `at` on the wall (inside it, clear of the others)? Returns an error text or null. */
export function openingFits(wall, openings, at, w, except = null) {
  const L = wallLength(wall);
  if (!(w > 0)) return "The width must be greater than zero.";
  if (at - w / 2 < -1e-6 || at + w / 2 > L + 1e-6) return `It does not fit in that wall: the wall is ${+L.toFixed(1)} mm long.`;
  for (const o of openings) {
    if (o.wall !== wall.id || o.id === except) continue;
    if (Math.abs(o.at - at) < (o.w + w) / 2 - 1e-6) return "It would overlap another door, window or opening in that wall.";
  }
  return null;
}

// --------------------------------------------------------------------------------- what each object draws (its parts)
const seg = (props, a, b, extra = {}) => ({ ...props, type: "line", a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, ...extra });
/** A line a→b, or the arc from a through m to b. */
const edgePart = (props, [a, b, m]) => {
  if (!m) return seg(props, a, b);
  const arc = G.arcFrom3(a, m, b);
  return arc ? { ...props, type: "arc", c: arc.c, r: arc.r, a0: arc.a0, a1: arc.a1 } : seg(props, a, b);
};

/** A door, window or opening in plan, from where it sits on its wall (geom). On a curved wall its lines follow the wall. */
export function openingParts(e) {
  const g = e.geom;
  if (!g) return [];
  const props = { layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null };
  // s along the wall from the opening's centre, t across (left face +ht)
  const A = g.arc;
  const th = A ? G.angleOf(A.c, g.o) : 0;
  const P = A ? (s, t) => G.arcPoint(A.c, A.r - A.sg * t, th + (A.sg * s) / A.r) : (s, t) => G.add(G.add(g.o, G.mul(g.u, s)), G.mul(g.n, t));
  const N = A ? (s) => { const a = th + (A.sg * s) / A.r; return { x: -A.sg * Math.cos(a), y: -A.sg * Math.sin(a) }; } : () => g.n;
  const along = (s0, s1, t) => (A ? edgePart(props, [P(s0, t), P(s1, t), P((s0 + s1) / 2, t)]) : seg(props, P(s0, t), P(s1, t)));
  const half = e.w / 2, ht = g.ht, side = e.side === -1 ? -1 : 1;
  const out = [];
  if (e.kind === "window") {
    // the window in plan: its frame on both faces' lines, glass in the middle (two lines for a sliding window)
    out.push(along(-half, half, ht), along(-half, half, -ht));
    if (e.style === "sliding") out.push(along(-half, half * 0.1, ht / 4), along(-half * 0.1, half, -ht / 4));
    else if (e.style === "fixed") out.push(along(-half, half, 0));
    else out.push(along(-half, half, ht / 6), along(-half, half, -ht / 6));
    return out;
  }
  if (e.kind !== "door") return out;
  const f = Math.max(0, Math.min(e.frame || 0, half / 2));
  if (f > 0) {
    // jamb frames: a rectangle at each side, through the wall
    for (const s of [-half, half - f]) out.push({ ...props, type: "polyline", pts: [P(s, -ht), P(s + f, -ht), P(s + f, ht), P(s, ht)], closed: true });
  }
  const clear = half - f;                                       // the leaf swings in the clear opening
  const face = side * ht;                                       // the leaf is hinged on the face it opens to
  const leaf = (hingeS, toS) => {
    // a leaf open at 90° to the wall, and its swing arc from the open tip back to the closed position
    const hinge = P(hingeS, face), shut = P(toS, face), len = G.dist(hinge, shut);
    const tip = G.add(hinge, G.mul(N(hingeS), side * len));
    out.push(seg(props, hinge, tip));
    const a0 = G.angleOf(hinge, tip), a1 = G.angleOf(hinge, shut);
    const ccw = G.ccwSweep(a0, a1) <= Math.PI + 1e-9;
    out.push({ ...props, type: "arc", c: hinge, r: len, a0: ccw ? a0 : a1, a1: ccw ? a1 : a0 });
  };
  if (e.style === "sliding") {
    // two panels sliding inside the wall
    out.push(along(-clear, clear * 0.15, ht / 5), along(-clear * 0.15, clear, -ht / 5));
  } else if (e.style === "double") {
    leaf(-clear, 0); leaf(clear, 0);
  } else {
    const hs = e.hinge === "end" ? clear : -clear;
    leaf(hs, -hs);
  }
  return out;
}

/** A column: its outline and its fill (solid unless another pattern is set). */
export function columnParts(e) {
  const props = { layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null };
  let loop;
  if (e.r > 0) {
    const n = 48;
    loop = Array.from({ length: n }, (_, i) => G.polar(e.p, e.r, (i / n) * G.TAU));
  } else {
    const c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0), hw = e.w / 2, hd = e.d / 2;
    loop = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => ({ x: e.p.x + x * c - y * s, y: e.p.y + x * s + y * c }));
  }
  const outline = e.r > 0 ? { ...props, type: "circle", c: { ...e.p }, r: e.r } : { ...props, type: "polyline", pts: loop, closed: true };
  const fill = e.fill === "none" ? [] : [{ ...props, type: "hatch", loops: [loop], pattern: e.fill || "SOLID", scale: 1, angle: 0 }];
  return [...fill, outline];
}

/** A beam in plan: its two sides, dashed (it is above the cut), unless the beam has its own linetype. */
export function beamParts(e) {
  const props = { layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? "dashed", lineweight: e.lineweight ?? null };
  const d = G.sub(e.b, e.a), L = G.len(d);
  if (!(L > 0)) return [];
  const n = G.mul(left(G.mul(d, 1 / L)), e.w / 2);
  return [seg(props, G.add(e.a, n), G.add(e.b, n)), seg(props, G.sub(e.a, n), G.sub(e.b, n))];
}

/** A wire (7f): an arc (dashed, as concealed wiring is drawn) or a straight line between its ends. */
export function wireParts(e) {
  const props = { layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? "dashed", lineweight: e.lineweight ?? null };
  if (!(G.dist(e.a, e.b) > 1e-9)) return [];
  const b = e.bulge || 0;
  if (Math.abs(b) < 1e-9) return [seg(props, e.a, e.b)];
  const k = G.bulgeArc(e.a, e.b, b);
  return [{ ...props, type: "arc", c: k.c, r: k.r, a0: k.a0, a1: k.a1 }];
}
/**
 * A door or window tag (core/tags.js): its mark, centred at p, in a circle (a door) or a hexagon (a window) sized to the mark.
 */
export function tagParts(e) {
  const props = { layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null };
  const h = e.h, text = String(e.value ?? "");
  if (!(h > 0)) return [];
  const half = Math.max(1, text.length) * 0.36 * h;              // half the mark's width (about 0.72 h a character)
  const label = { ...props, type: "text", p: { ...e.p }, h, rot: 0, value: text, hAlign: "center", vAlign: "middle" };
  if (e.kind === "window") {
    // a hexagon with flat top and bottom, its points left and right
    const hw = Math.max(1.15 * h, half + 0.7 * h), hh = 0.9 * h, k = hh * 0.6;
    const pts = [[-hw, 0], [-hw + k, -hh], [hw - k, -hh], [hw, 0], [hw - k, hh], [-hw + k, hh]].map(([x, y]) => ({ x: e.p.x + x, y: e.p.y + y }));
    return [{ ...props, type: "polyline", pts, closed: true }, label];
  }
  return [{ ...props, type: "circle", c: { ...e.p }, r: Math.max(0.95 * h, half + 0.45 * h) }, label];
}

/** A section mark's look direction (unit), square to its line on its side. */
export function sectionLook(e) {
  const d = G.sub(e.b, e.a), L = G.len(d) || 1, u = { x: d.x / L, y: d.y / L };
  return e.side === -1 ? { x: u.y, y: -u.x } : { x: -u.y, y: u.x };
}
/** An elevation marker's point (or the middle of its line). */
export const sectionMarker = (e) => e.m || G.mid(e.a, e.b);
/**
 * A section mark in plan (8b). Section: the cut line (centre line), a heavy stroke and a filled arrow at each end pointing
 * the way it looks, the name beyond each end. Elevation: a circle with the name, and a filled arrow pointing the way it looks.
 */
export function sectionParts(e) {
  const props = { layer: e.layer, color: e.color ?? null, linetype: null, lineweight: e.lineweight ?? null };
  const d = G.sub(e.b, e.a), L = G.len(d);
  if (!(L > 0) || !(e.h > 0)) return [];
  const u = { x: d.x / L, y: d.y / L }, n = sectionLook(e), h = e.h;
  const at = (p, du, dn) => ({ x: p.x + u.x * du + n.x * dn, y: p.y + u.y * du + n.y * dn });
  const arrow = (pts) => ({ ...props, type: "hatch", loops: [pts], pattern: "SOLID", scale: 1, angle: 0 });
  const label = (p, size) => ({ ...props, type: "text", p, h: size, rot: 0, value: e.name, hAlign: "center", vAlign: "middle" });
  if (e.kind === "elevation") {
    const m = sectionMarker(e), r = { x: n.y, y: -n.x };
    const p = (a, b) => ({ x: m.x + n.x * a + r.x * b, y: m.y + n.y * a + r.y * b });
    const tri = [p(h * 1.8, 0), p(h * 0.6, h * 0.8), p(h * 0.6, -h * 0.8)];
    return [arrow(G.signedArea(tri) < 0 ? tri.reverse() : tri), { ...props, type: "circle", c: { ...m }, r: h }, label(m, h * 0.8)];
  }
  const s = Math.min(2 * h, L / 3);
  const out = [{ ...props, type: "line", a: { ...e.a }, b: { ...e.b }, linetype: e.linetype ?? "center", lineweight: e.lineweight ?? 0.13 },
    { ...props, type: "line", a: { ...e.a }, b: at(e.a, s, 0), lineweight: 0.5 }, { ...props, type: "line", a: at(e.b, -s, 0), b: { ...e.b }, lineweight: 0.5 }];
  for (const [p, k] of [[e.a, 1], [e.b, -1]]) {
    const tri = [{ ...p }, at(p, k * h * 0.8, 0), at(p, k * h * 0.4, h * 1.2)];
    out.push(arrow(G.signedArea(tri) < 0 ? tri.reverse() : tri), label(at(p, -k * h * 0.9, 0), h));
  }
  return out;
}

/** A wire's length along its arc (or line). */
export function wireLength(e) {
  const c = G.dist(e.a, e.b), b = e.bulge || 0;
  if (Math.abs(b) < 1e-9) return c;
  const th = 4 * Math.atan(Math.abs(b));
  return (c / (2 * Math.sin(th / 2))) * th;
}
/** The middle of a wire's arc (its grip). */
export function wireMid(e) {
  const m = G.mid(e.a, e.b), d = G.sub(e.b, e.a), L = G.len(d);
  if (!(L > 0)) return m;
  const s = (L / 2) * (e.bulge || 0);            // sagitta: + on the right of a → b
  return { x: m.x + (d.y / L) * s, y: m.y - (d.x / L) * s };
}

/** The part of a line through points (a polyline) inside any of the polygons: the runs inside, as point lists. */
export function clipToPolygons(line, polys) {
  const boxes = polys.map((p) => G.bboxOf(p));
  const runs = [];
  let cur = null;
  for (let i = 0; i + 1 < line.length; i++) {
    const p = line[i], q = line[i + 1];
    const eb = G.bboxOf([p, q]);
    const ts = [0, 1];
    polys.forEach((poly, j) => {
      if (!G.bboxOverlaps(eb, boxes[j])) return;
      for (let k = 0; k < poly.length; k++) {
        const x = G.segmentIntersection(p, q, poly[k], poly[(k + 1) % poly.length]);
        if (x.kind === "point" && x.t > 1e-9 && x.t < 1 - 1e-9) ts.push(x.t);
      }
    });
    ts.sort((x, y) => x - y);
    for (let k = 0; k + 1 < ts.length; k++) {
      if (ts[k + 1] - ts[k] < 1e-9) continue;
      const a = G.lerp(p, q, ts[k]), b = G.lerp(p, q, ts[k + 1]), m = G.lerp(a, b, 0.5);
      const inside = polys.some((poly, j) => G.bboxContainsPoint(boxes[j], m) && G.pointInPolygon(m, poly, 0));
      if (!inside) { cur = null; continue; }
      if (cur && G.dist(cur[cur.length - 1], a) < 1e-9) cur.push(b);
      else { cur = [a, b]; runs.push(cur); }
    }
  }
  return runs;
}

/**
 * A wall's components in plan (a wall with a style): the lines between them, clipped to the wall's body (so they stop at
 * its joins and at its doors and windows), and each one's hatch (its material's pattern). comps: geom.comps.
 */
export function componentParts(e, F, body, comps, props) {
  if (!F || !comps?.length || !body.length) return [];
  const ext = Math.min(MITRE_LIMIT * F.h * 2 + 100, F.kind === "arc" ? Math.max(0, ((G.TAU * F.r - F.L) / 2) * 0.9) : Infinity);
  const out = [];
  const asEdge = (pts) => (F.kind === "arc" && pts.length >= 3 ? [pts[0], pts[pts.length - 1], pts[Math.floor(pts.length / 2)]] : [pts[0], pts[pts.length - 1]]);
  comps.forEach((c, i) => {
    if (c.pattern && c.pattern !== "none") {
      const band = [...run(F, -ext, F.L + ext, c.o0), ...run(F, F.L + ext, -ext, c.o1)];
      if (G.signedArea(band) < 0) band.reverse();
      const loops = [];
      for (const pts of body) {
        const r = R.combine("intersect", [{ pts: G.signedArea(pts) < 0 ? [...pts].reverse() : pts }], [{ pts: band }]);
        if (!r.error) for (const L of r) loops.push(L.pts);
      }
      if (loops.length) out.push({ ...props, type: "hatch", loops, pattern: c.pattern, scale: c.scale || 1, angle: 0 });
    }
    if (i < comps.length - 1) {
      // the line between this component and the next: straight runs merged, curved ones drawn as arcs
      for (const pts of clipToPolygons(run(F, -ext, F.L + ext, c.o1), body)) {
        if (F.kind === "line") out.push(seg(props, pts[0], pts[pts.length - 1]));
        else out.push(edgePart(props, asEdge(pts)));
      }
    }
  });
  return out;
}

/** A wall: its components (when it has a style) or its fill, then its drawn edges. */
export function wallParts(e) {
  const props = { layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null };
  const g = e.geom || { body: [], edges: [] };
  const thin = { ...props, lineweight: e.lineweight ?? null };
  if (g.comps?.length && g.body.length) return [...componentParts(e, wallFrame(e), g.body, g.comps, thin), ...g.edges.map((x) => edgePart(props, x))];
  const fill = e.fill && e.fill !== "none" && g.body.length ? [{ ...props, type: "hatch", loops: g.body, pattern: e.fill, scale: e.fillScale || 1, angle: 0 }] : [];
  return [...fill, ...g.edges.map((x) => edgePart(props, x))];
}

/** Straight pieces along an edge (an arc edge [a, b, m] is divided at most SAG off the arc): for boundaries and areas. */
export function edgeSegments(x) {
  const [a, b, m] = x;
  if (!m) return [[a, b]];
  const arc = G.arcFrom3(a, m, b);
  if (!arc) return [[a, b]];
  const sweep = G.ccwSweep(arc.a0, arc.a1);
  const n = Math.max(1, Math.ceil(sweep / arcStep(arc.r)));
  const pts = Array.from({ length: n + 1 }, (_, i) => G.arcPoint(arc.c, arc.r, arc.a0 + (sweep * i) / n));
  pts[0] = G.dist(pts[0], a) < G.dist(pts[0], b) ? a : b;
  pts[n] = pts[0] === a ? b : a;
  return pts.slice(0, -1).map((p, i) => [p, pts[i + 1]]);
}

/** A room: its boundary (thin) and its label: name (number) and area. */
export function roomParts(e) {
  const props = { layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null };
  const g = e.geom || { loops: [] };
  const out = (e.showBoundary === false ? [] : g.loops.map((pts) => ({ ...props, type: "polyline", pts, closed: true })));
  const lines = [[e.name, e.num].filter(Boolean).join(" "), g.areaText].filter(Boolean);
  if (lines.length && e.p) out.push({ ...props, type: "text", p: { ...e.p }, h: e.h, rot: 0, value: lines.join("\n"), hAlign: "center", vAlign: "middle", ...(e.style ? { style: e.style } : {}) });
  return out;
}

/** Room numbers: the boundary's net area (the first loop is the outline, the others holes taken out) and perimeter (all loops). */
export function roomMeasure(loops) {
  let area = 0, perimeter = 0;
  loops.forEach((pts, i) => {
    area += (i === 0 ? 1 : -1) * G.polygonArea(pts);
    for (let k = 0; k < pts.length; k++) perimeter += G.dist(pts[k], pts[(k + 1) % pts.length]);
  });
  return { area: Math.max(0, area), perimeter };
}

/**
 * Where a floor's or ceiling's pattern starts: the lower left corner of its outline's box, or its centre (so the tiles or the
 * grid are set out from the middle of the room).
 */
export function patternOrigin(e) {
  const b = G.bboxOf(e.loops?.[0] || []);
  if (!b) return { x: 0, y: 0 };
  return e.from === "centre" ? { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 } : { x: b.minX, y: b.minY };
}
/** A floor or ceiling: its pattern (a floor's finish, a ceiling's grid or material), its outline and its label. */
function surfaceParts(e) {
  const props = { layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null };
  const loops = e.loops || [], g = e.geom || {};
  const out = [];
  const pattern = g.def ? "_USER" : g.pattern;
  if (loops.length && pattern && pattern !== "none") {
    out.push({ ...props, type: "hatch", loops, pattern, ...(g.def ? { def: g.def } : {}), scale: g.scale || 1, angle: e.angle || 0, o: patternOrigin(e) });
  }
  for (const pts of loops) out.push({ ...props, type: "polyline", pts, closed: true });
  if (e.label !== false && e.p && g.text?.length) out.push({ ...props, type: "text", p: { ...e.p }, h: e.h, rot: 0, value: g.text.join("\n"), hAlign: "center", vAlign: "middle", ...(e.style ? { style: e.style } : {}) });
  return out;
}
export const floorParts = surfaceParts;
export const ceilingParts = surfaceParts;
/** The lines a grid ceiling draws: gx along x, gy along y (a hatch pattern of its own, mm at scale 1). */
export const gridDef = (gx, gy) => [[0, 0, 0, 0, gy], [90, 0, 0, 0, gx]];
