// Mood Design Studio — architectural objects (spec §18): walls, doors, windows, openings, rooms, columns, beams.
//
//   wall     { a, b (the drawn line), t (thickness), h (height), base (base elevation), just: center|left|right, material?,
//              fill? (pattern name for the wall's cut face) — and, worked out here: geom { body: [[pts]…], edges: [[p, q]…] } }
//            just: the drawn line is the wall's centre line, its left face or its right face (left / right looking from a
//            to b; "left" puts the wall on the right of the line, as AutoCAD Architecture's Justify).
//   opening  { kind: door|window|opening, wall (host wall id), at (centre, measured along the wall's drawn line from a), w, h,
//              sill, style (door: single|double|sliding; window: casement|sliding|fixed), hinge: start|end, side: 1|-1
//              (opens to the wall's left / right face), frame (jamb width) — worked out here: geom { o, u, n, ht, ok } }
//   room     { seed (a point inside), name, num?, p (label point), h (label height), geom { loops, area, perimeter } }
//   column   { p, w, d (rectangle) or r (round), rot, h, fill? }
//   beam     { a, b, w, depth, el (underside elevation) }
//
// Walls join as AutoCAD Architecture cleans them up: where walls meet (L, T, X, straight on, any angle), each wall is
// trimmed or extended to the meeting point and the corners are mitred, so the walls' bodies tile the junction exactly; an
// edge is drawn only where no other wall lies on its outer side. Openings cut the wall through its full thickness.
// All of it is worked out again inside the edit that changes a wall or an opening (one undo step, core/depend.js).
import * as G from "./geom.js";
import * as R from "./region.js";

export const ARCH_TYPES = ["wall", "opening", "room", "column", "beam"];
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
  column: ["COLUMN", "WALL"], beam: ["BEAM", "CEILING", "WALL"], room: ["ROOM", "TEXT"] };

const JOIN_TOL = 0.5;            // mm: a wall end this far beyond another wall's face still joins it
const NODE_TOL = 1;              // mm: meeting points closer than this are one node
const MITRE_LIMIT = 8;           // a mitre point further than this × the thickness from the node is squared off instead
const left = (u) => ({ x: -u.y, y: u.x });

/** The wall's centre line and frame: { a, b, u (unit direction), n (left normal), L, h (half thickness) }; null if no length. */
export function wallLine(e) {
  const d = G.sub(e.b, e.a), L = G.len(d);
  if (!(L > 1e-9) || !(e.t > 0)) return null;
  const u = G.mul(d, 1 / L), n = left(u);
  const off = e.just === "left" ? -e.t / 2 : e.just === "right" ? e.t / 2 : 0;
  return { a: G.add(e.a, G.mul(n, off)), b: G.add(e.b, G.mul(n, off)), u, n, L, h: e.t / 2 };
}
const at = (W, s) => G.add(W.a, G.mul(W.u, s));
function lineX(p, d, q, e) {
  const den = G.cross(d, e);
  if (Math.abs(den) < 1e-9) return null;
  const t = G.cross(G.sub(q, p), e) / den;
  return G.add(p, G.mul(d, t));
}

/**
 * Where walls meet. Returns { nodes: [{ p, arms: [{ id, dir (+1 / -1 along the wall), d (unit direction away from the node), h }] }],
 * stations: Map wall id → [{ s, node, kind: start|end|mid }] } (s: distance along the centre line from a).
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
    const arm = (dir) => { if (!nd.arms.some((x) => x.id === w.id && x.dir === dir)) nd.arms.push({ id: w.id, dir, d: G.mul(w.u, dir), h: w.h }); };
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
  const box = (w) => { const b = G.bboxOf([w.a, w.b]); const g = w.h + 2 * JOIN_TOL + 600; return { minX: b.minX - g, minY: b.minY - g, maxX: b.maxX + g, maxY: b.maxY + g }; };
  const boxes = W.map(box);
  for (let i = 0; i < W.length; i++) {
    for (let j = i + 1; j < W.length; j++) {
      if (!G.bboxOverlaps(boxes[i], boxes[j])) continue;
      const P = W[i], Q = W[j];
      const X = lineX(P.a, P.u, Q.a, Q.u);
      if (X) {
        const sP = G.dot(G.sub(X, P.a), P.u), sQ = G.dot(G.sub(X, Q.a), Q.u);
        const kP = classify(P, sP, Q.h + JOIN_TOL), kQ = classify(Q, sQ, P.h + JOIN_TOL);
        if (!kP || !kQ) continue;
        // an end must actually reach the other wall: within its half thickness of the meeting point
        if (kP !== "mid" && Math.abs(kP === "start" ? sP : sP - P.L) > Q.h + JOIN_TOL) continue;
        if (kQ !== "mid" && Math.abs(kQ === "start" ? sQ : sQ - Q.L) > P.h + JOIN_TOL) continue;
        const nd = nodeAt(X);
        station(P, kP === "start" ? sP : kP === "end" ? sP : sP, nd, kP);
        station(Q, sQ, nd, kQ);
      } else {
        // parallel: a straight continuation when an end of one is an end of the other, on the same line
        if (Math.abs(G.cross(G.sub(Q.a, P.a), P.u)) > 1e-3) continue;
        const ends = [[0, "start"], [P.L, "end"]];
        for (const [sp, kp] of ends) {
          const pp = at(P, sp);
          for (const [sq, kq] of [[0, "start"], [Q.L, "end"]]) {
            if (G.dist(pp, at(Q, sq)) > NODE_TOL) continue;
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
    const pa = G.add(nd.p, G.mul(left(A.d), A.h)), pb = G.add(nd.p, G.mul(left(B.d), -B.h));
    let X = n > 1 && A !== B ? lineX(pa, A.d, pb, B.d) : null;
    if (X && G.dist(X, nd.p) > MITRE_LIMIT * Math.max(A.h, B.h) + 1) X = null;
    out.get(A).left = X || pa;
    out.get(B).right = X || pb;
  }
  return { arms, corners: out };
}

/**
 * The walls' bodies and drawn edges, and where each opening sits.
 *   walls: wall entities; openings: opening entities. Returns { walls: Map id → { body: [[pts]], edges: [[p, q]] },
 *   openings: Map id → { o, u, n, ht, ok } }.
 */
export function computeWalls(walls, openings = []) {
  const W = walls.map((e) => { const l = wallLine(e); return l && { id: e.id, ...l }; }).filter(Boolean);
  const { nodes, stations } = wallNodes(W);
  const cornersAt = new Map();
  for (const nd of nodes) cornersAt.set(nd, nodeCorners(nd));
  const armOf = (nd, id, dir) => { const c = cornersAt.get(nd); const a = c.arms.find((x) => x.id === id && x.dir === dir); return a && c.corners.get(a); };
  const byWall = new Map();
  for (const o of openings) { if (!byWall.has(o.wall)) byWall.set(o.wall, []); byWall.get(o.wall).push(o); }
  const out = { walls: new Map(), openings: new Map() };
  const bodies = new Map();
  for (const w of W) {
    const st = stations.get(w.id);
    const start = st.find((x) => x.kind === "start"), end = st.find((x) => x.kind === "end");
    const s0 = start ? start.s : 0, s1 = end ? end.s : w.L;
    const mids = st.filter((x) => x.kind === "mid" && x.s > s0 + 1e-6 && x.s < s1 - 1e-6).sort((x, y) => x.s - y.s);
    const marks = [start ? { s: s0, node: start.node } : { s: s0 }, ...mids, end ? { s: s1, node: end.node } : { s: s1 }];
    const polys = [];
    for (let k = 0; k + 1 < marks.length; k++) {
      const m0 = marks[k], m1 = marks[k + 1];
      const c0 = m0.node ? armOf(m0.node, w.id, 1) : null, c1 = m1.node ? armOf(m1.node, w.id, -1) : null;
      const P0 = at(w, m0.s), P1 = at(w, m1.s);
      const Rs = c0 ? c0.right : G.add(P0, G.mul(w.n, -w.h)), Ls = c0 ? c0.left : G.add(P0, G.mul(w.n, w.h));
      // the arm at the far node points back along the wall: its left face is the wall's right face
      const Re = c1 ? c1.left : G.add(P1, G.mul(w.n, -w.h)), Le = c1 ? c1.right : G.add(P1, G.mul(w.n, w.h));
      const pts = [Rs, Re, ...(c1 ? [m1.node.p] : []), Le, Ls, ...(c0 ? [m0.node.p] : [])].map((p) => ({ x: p.x, y: p.y }));
      const clean = pts.filter((p, i) => G.dist(p, pts[(i + 1) % pts.length]) > 1e-9);
      if (clean.length >= 3 && G.signedArea(clean) > 1e-6) polys.push(clean);
    }
    // openings: a slab through the whole thickness (a little beyond both faces so the cut is clean)
    let loops = polys.map((pts) => ({ pts }));
    const wallEnt = walls.find((e) => e.id === w.id);
    const offset = G.dot(G.sub(w.a, wallEnt.a), w.u);          // 0: the centre line starts level with the drawn line
    for (const o of byWall.get(w.id) || []) {
      const c = o.at - offset;
      const lo = c - o.w / 2, hi = c + o.w / 2;
      const ok = lo >= -1e-6 && hi <= w.L + 1e-6;
      out.openings.set(o.id, { o: at(w, c), u: { ...w.u }, n: { ...w.n }, ht: w.h, ok });
      const g = w.h + 2;
      const slab = [G.add(at(w, lo), G.mul(w.n, -g)), G.add(at(w, hi), G.mul(w.n, -g)), G.add(at(w, hi), G.mul(w.n, g)), G.add(at(w, lo), G.mul(w.n, g))];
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
    out.walls.set(id, { body: polys, edges });
  }
  return out;
}

/** A wall's numbers: length of its drawn line, plan area (its body, openings cut), area of one face (length × height − openings). */
export function wallInfo(e, openings = []) {
  const L = G.dist(e.a, e.b);
  const plan = (e.geom?.body || []).reduce((s, pts) => s + G.polygonArea(pts), 0);
  const holes = openings.filter((o) => o.wall === e.id).reduce((s, o) => s + o.w * Math.min(o.h, Math.max(0, e.h - (o.sill || 0))), 0);
  return { length: L, plan, face: Math.max(0, L * e.h - holes), volume: plan * e.h };
}

/** Does an opening of width w fit at `at` on the wall (inside it, clear of the others)? Returns an error text or null. */
export function openingFits(wall, openings, at, w, except = null) {
  const L = G.dist(wall.a, wall.b);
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

/** A door, window or opening in plan, from where it sits on its wall (geom). */
export function openingParts(e) {
  const g = e.geom;
  if (!g) return [];
  const props = { layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null };
  const P = (s, t) => G.add(G.add(g.o, G.mul(g.u, s)), G.mul(g.n, t));       // s along the wall, t across (left face +ht)
  const half = e.w / 2, ht = g.ht, side = e.side === -1 ? -1 : 1;
  const out = [];
  if (e.kind === "window") {
    // the window in plan: its frame on both faces' lines, glass in the middle (two lines for a sliding window)
    out.push(seg(props, P(-half, ht), P(half, ht)), seg(props, P(-half, -ht), P(half, -ht)));
    if (e.style === "sliding") out.push(seg(props, P(-half, ht / 4), P(half * 0.1, ht / 4)), seg(props, P(-half * 0.1, -ht / 4), P(half, -ht / 4)));
    else if (e.style === "fixed") out.push(seg(props, P(-half, 0), P(half, 0)));
    else out.push(seg(props, P(-half, ht / 6), P(half, ht / 6)), seg(props, P(-half, -ht / 6), P(half, -ht / 6)));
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
  const leaf = (hingeS, toS, len) => {
    // a leaf open at 90° to the wall, and its swing arc from the open tip back to the closed position
    const hinge = P(hingeS, face), tip = G.add(hinge, G.mul(g.n, side * len));
    out.push(seg(props, hinge, tip));
    const a0 = G.angleOf(hinge, tip), a1 = G.angleOf(hinge, P(toS, face));
    const ccw = G.ccwSweep(a0, a1) <= Math.PI + 1e-9;
    out.push({ ...props, type: "arc", c: hinge, r: len, a0: ccw ? a0 : a1, a1: ccw ? a1 : a0 });
  };
  if (e.style === "sliding") {
    // two panels sliding inside the wall
    out.push(seg(props, P(-clear, ht / 5), P(clear * 0.15, ht / 5)), seg(props, P(-clear * 0.15, -ht / 5), P(clear, -ht / 5)));
  } else if (e.style === "double") {
    leaf(-clear, 0, clear); leaf(clear, 0, clear);
  } else {
    const hs = e.hinge === "end" ? clear : -clear;
    leaf(hs, -hs, 2 * clear);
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

/** A wall: its drawn edges, and its fill when it has one. */
export function wallParts(e) {
  const props = { layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null };
  const g = e.geom || { body: [], edges: [] };
  const fill = e.fill && e.fill !== "none" && g.body.length ? [{ ...props, type: "hatch", loops: g.body, pattern: e.fill, scale: e.fillScale || 1, angle: 0 }] : [];
  return [...fill, ...g.edges.map(([a, b]) => seg(props, a, b))];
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
