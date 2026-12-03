// Mood Design Studio — 3D solids drawn by hand (Phase 8e): BOX, EXTRUDE and REVOLVE, as on AutoCAD's 3D Modeling tab.
// A solid is kept as what it was made from (its kind, sizes, profile, axis and angle), never as a mesh: it stays exact and
// small, it is edited by changing those numbers, and its 3D shape is built from them each time, like every other object's
// (core/model3d.js), so plan and 3D cannot disagree.
//
//   solid { kind: "box", p (a corner), w (length, along rot), d (width, square to it on the left), h (height), rot, z0 }
//         { kind: "extrude", loops (the profile, as a region's: outer loops counter-clockwise, holes clockwise, b = bulges), h, z0 }
//         { kind: "revolve", loops, a, b (the axis, a → b), ang (radians, not 0, at most a full turn either way; a positive
//           angle turns by the right-hand rule about a → b, as AutoCAD's), a0? (start angle, from the profile's plane), z0, up? }
//   z0   the solid's base above its level's floor (box, extrude: its underside; revolve: the plane its profile and axis are in)
//   up   (revolve; the Studio's own) the profile and axis drawn in plan are read as an elevation, and the solid stands upright
//        at the axis start: the axis is vertical, a at z0 and b above it; the profile's side in plan is where the start
//        angle points (a turned leg, a round column with mouldings, a vase). Without it the solid lies in plan, as AutoCAD's
//        does in the world XY plane (half above and half below the profile for a full turn).
//   mat? a material's name: its colour in 3D, its name in the glTF file
//
// In plan a solid is drawn as its wireframe seen from above (AutoCAD's 2D wireframe in plan view): a box's and an
// extrusion's outline; for a revolved solid the profile where the turn starts and ends (and where it faces straight up or
// down), and the path of each corner of the profile.
import * as G from "./geom.js";

export const SOLID_KINDS = ["box", "extrude", "revolve"];
/** mm: the largest gap between a curve and the straight pieces that stand for it in 3D (arcs in profiles, turned surfaces). */
export const SOLID_TOL = 0.5;
const PATHS_MAX = 64;                    // a revolved solid shows its corners' paths in plan when it has at most this many corners
const MAX_SEGMENTS = 512;
const cp = (p) => ({ x: p.x, y: p.y });

/** Straight pieces of a loop (bulges followed within tol): its points, the closing one not repeated. */
export function flatLoop(L, tol = SOLID_TOL) {
  const out = [], n = L.pts.length;
  for (let i = 0; i < n; i++) {
    const a = L.pts[i], b = L.pts[(i + 1) % n], bu = L.b?.[i] || 0;
    out.push(cp(a));
    if (Math.abs(bu) < 1e-12 || G.dist(a, b) < 1e-9) continue;
    const arc = G.bulgeArc(a, b, bu), sweep = 4 * Math.atan(bu), s0 = G.angleOf(arc.c, a);
    const step = 2 * Math.acos(Math.max(-1, 1 - Math.min(tol, arc.r) / arc.r));
    const k = Math.min(4096, Math.max(2, Math.ceil(Math.abs(sweep) / Math.max(step, 1e-9))));
    for (let j = 1; j < k; j++) out.push(G.arcPoint(arc.c, arc.r, s0 + (sweep * j) / k));
  }
  return out;
}

/** The box's corners in plan (counter-clockwise). */
export function boxCorners(e) {
  const c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0);
  return [[0, 0], [e.w, 0], [e.w, e.d], [0, e.d]].map(([x, y]) => ({ x: e.p.x + x * c - y * s, y: e.p.y + x * s + y * c }));
}

/**
 * A revolved solid's frame in plan: u along the axis, v square to it towards the profile, and each profile point's
 * co-ordinates in it (X: distance from the axis, Y: along the axis from a). null when the axis has no length; error when
 * the profile lies on both sides of the axis (or on it).
 */
export function revolveFrame(e) {
  const d = G.sub(e.b, e.a), L = G.len(d);
  if (!(L > 1e-9)) return { error: "The axis has no length." };
  const u = { x: d.x / L, y: d.y / L }, left = { x: -u.y, y: u.x };
  let pos = 0, neg = 0;
  for (const Lp of e.loops) for (const p of flatLoop(Lp, 0.01)) {
    const s = G.dot(G.sub(p, e.a), left);
    if (s > 1e-9) pos++; else if (s < -1e-9) neg++;
  }
  if (pos && neg) return { error: "The profile crosses the axis: it must lie on one side of it (touching it is fine)." };
  if (!pos && !neg) return { error: "The profile lies on the axis." };
  const v = pos ? left : { x: -left.x, y: -left.y };
  return { u, v, local: (p) => { const q = G.sub(p, e.a); return { X: Math.max(0, G.dot(q, v)), Y: G.dot(q, u) }; } };
}

/** The angles a revolution covers, lowest first (radians). */
const sweepOf = (e) => { const s = e.a0 || 0, t = s + e.ang; return [Math.min(s, t), Math.max(s, t)]; };
const fullTurn = (e) => Math.abs(Math.abs(e.ang) - G.TAU) < 1e-9;
/** Is some angle φ0 + 2πk inside [lo, hi]? */
const covers = (lo, hi, phi0) => { const k = Math.ceil((lo - phi0) / G.TAU - 1e-12); return phi0 + k * G.TAU <= hi + 1e-12; };

/** What a solid draws in plan: closed polylines, lines, circles and arcs on its layer and in its colour. */
export function solidParts(e) {
  const props = { layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null };
  const poly = (L) => ({ ...props, type: "polyline", pts: L.pts.map(cp), ...(L.b && L.b.some((x) => Math.abs(x) > 1e-12) ? { b: [...L.b] } : {}), closed: true });
  if (e.kind === "box") return [poly({ pts: boxCorners(e) })];
  if (e.kind === "extrude") return e.loops.map(poly);
  const f = revolveFrame(e);
  if (f.error) return e.loops.map(poly);
  const [lo, hi] = sweepOf(e), full = fullTurn(e);
  const flat = e.loops.map((L) => flatLoop(L).map(f.local));
  const corners = e.loops.flatMap((L) => L.pts.map(f.local));
  const out = [];
  if (e.up) {
    // seen from above: a circle (or arc) for each corner's path and the profile's nearest and farthest points; the profile's
    // trace (a radial line) where the turn starts and ends
    const xs = flat.flat().map((q) => q.X);
    const rMin = Math.min(...xs), rMax = Math.max(...xs);
    const radii = new Set([rMin, rMax, ...(corners.length <= PATHS_MAX ? corners.map((q) => q.X) : [])].map((r) => Math.round(r * 1e6) / 1e6));
    const th0 = Math.atan2(f.v.y, f.v.x);
    for (const r of radii) {
      if (!(r > 1e-6)) continue;
      out.push(full ? { ...props, type: "circle", c: cp(e.a), r } : { ...props, type: "arc", c: cp(e.a), r, a0: G.normAngle(th0 + lo), a1: G.normAngle(th0 + hi) });
    }
    if (!full) for (const phi of [lo, hi]) {
      const dir = { x: Math.cos(th0 + phi), y: Math.sin(th0 + phi) };
      if (rMax - rMin > 1e-9) out.push({ ...props, type: "line", a: G.add(e.a, G.mul(dir, rMin)), b: G.add(e.a, G.mul(dir, rMax)) });
    }
    return out;
  }
  // lying in plan: a point (X, Y) of the profile turned by φ is seen at a + Y u + X cos φ v
  const at = (q, c) => ({ x: e.a.x + q.Y * f.u.x + q.X * c * f.v.x, y: e.a.y + q.Y * f.u.y + q.X * c * f.v.y });
  const cosines = new Map();
  const addCos = (phi) => { const c = Math.cos(phi); cosines.set(Math.round(c * 1e9) / 1e9, c); };
  addCos(lo); addCos(hi);
  if (covers(lo, hi, 0)) addCos(0);
  if (covers(lo, hi, Math.PI)) addCos(Math.PI);
  for (const c of cosines.values()) {
    if (Math.abs(c - 1) < 1e-12) { out.push(...e.loops.map(poly)); continue; }      // the profile itself, arcs kept
    for (const L of flat) out.push({ ...props, type: "polyline", pts: L.map((q) => at(q, c)), closed: true });
  }
  const cMax = covers(lo, hi, 0) ? 1 : Math.max(Math.cos(lo), Math.cos(hi));
  const cMin = covers(lo, hi, Math.PI) ? -1 : Math.min(Math.cos(lo), Math.cos(hi));
  if (corners.length <= PATHS_MAX) {
    const seen = new Set();
    for (const q of corners) {
      if (q.X * (cMax - cMin) <= 1e-9) continue;
      const k = `${Math.round(q.X * 1e6)},${Math.round(q.Y * 1e6)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ ...props, type: "line", a: at(q, cMin), b: at(q, cMax) });
    }
  }
  return out;
}

/** A loop's area (positive counter-clockwise), arcs exact. */
function loopArea(L) {
  let a = G.signedArea(L.pts);
  const n = L.pts.length;
  for (let i = 0; i < n; i++) {
    const bu = L.b?.[i] || 0;
    if (Math.abs(bu) < 1e-12) continue;
    const p = L.pts[i], q = L.pts[(i + 1) % n];
    if (G.dist(p, q) < 1e-12) continue;
    const arc = G.bulgeArc(p, q, bu);
    a += Math.sign(bu) * G.segmentArea(arc.r, G.ccwSweep(arc.a0, arc.a1));
  }
  return a;
}
/** The profile's area (holes taken off). */
export const profileArea = (loops) => Math.abs(loops.reduce((s, L) => s + loopArea(L), 0));

/**
 * ∫∫ X dA of the profile (X: distance from a revolved solid's axis, square to it towards the profile), exact: each loop's
 * straight part by its polygon's area and centroid, each arc by its circular segment's (area r²(θ − sin θ)/2, centroid
 * 4 r sin³(θ/2) / (3(θ − sin θ)) from the centre), added or taken off as the loop's area is (loopArea).
 */
function firstMoment(e, f) {
  const X = (p) => G.dot(G.sub(p, e.a), f.v);
  let q = 0;
  for (const L of e.loops) {
    const P = L.pts, n = P.length;
    let S = 0, mx = 0, my = 0;
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n], c = a.x * b.y - b.x * a.y;
      S += c / 2; mx += ((a.x + b.x) * c) / 6; my += ((a.y + b.y) * c) / 6;
    }
    q += f.v.x * mx + f.v.y * my - G.dot(e.a, f.v) * S;          // ∫∫ (p − a)·v dA over the polygon
    for (let i = 0; i < n; i++) {
      const bu = L.b?.[i] || 0;
      const a = P[i], b = P[(i + 1) % n];
      if (Math.abs(bu) < 1e-12 || G.dist(a, b) < 1e-12) continue;
      const arc = G.bulgeArc(a, b, bu), th = G.ccwSweep(arc.a0, arc.a1);
      const area = (arc.r * arc.r * (th - Math.sin(th))) / 2;
      if (!(area > 0)) continue;
      const d = (4 * arc.r * Math.sin(th / 2) ** 3) / (3 * (th - Math.sin(th)));
      const c = G.arcPoint(arc.c, d, arc.a0 + th / 2);
      q += Math.sign(bu) * area * X(c);
    }
  }
  return Math.abs(q);
}

/** A solid's volume (mm³), worked out from what it is made of (Pappus for a revolved solid). */
export function solidVolume(e) {
  if (e.kind === "box") return Math.abs(e.w * e.d * e.h);
  if (e.kind === "extrude") return profileArea(e.loops) * Math.abs(e.h);
  const f = revolveFrame(e);
  return f.error ? 0 : firstMoment(e, f) * Math.abs(e.ang);
}

/** Its lowest and highest points above its level's floor: [z0, z1]. */
export function solidHeights(e) {
  if (e.kind !== "revolve") return [e.z0 || 0, (e.z0 || 0) + e.h];
  const f = revolveFrame(e);
  if (f.error) return [e.z0 || 0, e.z0 || 0];
  const pts = e.loops.flatMap((L) => flatLoop(L).map(f.local));
  if (e.up) { const ys = pts.map((q) => q.Y); return [(e.z0 || 0) + Math.min(...ys), (e.z0 || 0) + Math.max(...ys)]; }
  // lying: a point X from the axis, turned by φ, is X sin φ · w above the profile's plane (w = ±1: u × v)
  const [lo, hi] = sweepOf(e);
  const w = f.u.x * f.v.y - f.u.y * f.v.x;
  const sinMax = covers(lo, hi, Math.PI / 2) ? 1 : Math.max(Math.sin(lo), Math.sin(hi));
  const sinMin = covers(lo, hi, -Math.PI / 2) ? -1 : Math.min(Math.sin(lo), Math.sin(hi));
  const [kMin, kMax] = w > 0 ? [sinMin, sinMax] : [-sinMax, -sinMin];
  const xs = pts.map((q) => q.X), rMin = Math.min(...xs), rMax = Math.max(...xs);
  const top = kMax >= 0 ? rMax * kMax : rMin * kMax, bottom = kMin <= 0 ? rMax * kMin : rMin * kMin;
  return [(e.z0 || 0) + bottom, (e.z0 || 0) + top];
}

/** Segments for a turn of `ang` radians at radius r, the chord within SOLID_TOL (at least 3 a quarter turn). */
export function turnSegments(r, ang) {
  const step = r > SOLID_TOL ? 2 * Math.acos(1 - SOLID_TOL / r) : Math.PI / 2;
  const full = Math.max(12, Math.ceil(G.TAU / step));
  return Math.min(MAX_SEGMENTS, Math.max(3, Math.ceil((full * Math.abs(ang)) / G.TAU)));
}

/**
 * The solid as a Manifold solid in drawing co-ordinates (mm, z up), its base at `zBase` (its level's floor) + z0; null when
 * it cannot be made. M: the set-up manifold-3d module.
 */
export function solidManifold(M, e, zBase = 0) {
  const z0 = zBase + (e.z0 || 0);
  if (e.kind === "box") {
    const m = M.Manifold.cube([e.w, e.d, e.h]);
    const c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0);
    const t = m.transform([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, e.p.x, e.p.y, z0, 1]);
    m.delete();
    return t;
  }
  if (e.kind === "extrude") {
    const cs = new M.CrossSection(e.loops.map((L) => flatLoop(L).map((p) => [p.x, p.y])), "NonZero");
    const m = M.Manifold.extrude(cs, e.h).translate([0, 0, z0]);
    cs.delete();
    return m;
  }
  const f = revolveFrame(e);
  if (f.error) return null;
  const local = e.loops.map((L) => flatLoop(L).map(f.local));
  const rMax = Math.max(...local.flat().map((q) => q.X));
  const cs = new M.CrossSection(local.map((L) => L.map((q) => [q.X, q.Y])), "NonZero");
  const k = turnSegments(rMax, e.ang);
  const turned = cs.revolve(k, (Math.abs(e.ang) * 180) / Math.PI);
  cs.delete();
  // the turn always runs counter-clockwise about the local axis from 0; it is then turned to its first angle
  const start = e.ang > 0 ? e.a0 || 0 : (e.a0 || 0) + e.ang;
  const r = turned.rotate([0, 0, (start * 180) / Math.PI]);
  turned.delete();
  // local X → v (towards the profile), Z → the axis; Y → Z × X, so the frame is right-handed and a positive turn follows the
  // right-hand rule about a → b (lying), or turns counter-clockwise seen from above (upright)
  let X, Y, Z;
  if (e.up) { X = [f.v.x, f.v.y, 0]; Y = [-f.v.y, f.v.x, 0]; Z = [0, 0, 1]; }
  else { const w = f.u.x * f.v.y - f.u.y * f.v.x; X = [f.v.x, f.v.y, 0]; Y = [0, 0, w]; Z = [f.u.x, f.u.y, 0]; }
  const out = r.transform([...X, 0, ...Y, 0, ...Z, 0, e.a.x, e.a.y, z0, 1]);
  r.delete();
  return out;
}

/** A solid moved, turned, mirrored or scaled in plan (m: a 2D matrix, core/geom.js): heights scale with it. */
export function transformSolid(e, m, transformLoop) {
  const k = G.mUniformScale(m), mirrored = G.mDet(m) < 0;
  const scaled = { z0: (e.z0 || 0) * k };
  if (e.kind === "box") {
    const c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0);
    // a mirrored box keeps its width on the left of its length: its corner moves to the far side
    const corner = mirrored ? { x: e.p.x - s * e.d, y: e.p.y + c * e.d } : e.p;
    const p = G.mApply(m, corner), dir = G.sub(G.mApply(m, G.add(corner, { x: c, y: s })), p);
    return { ...e, ...scaled, p, rot: G.normAngle(Math.atan2(dir.y, dir.x)), w: e.w * k, d: e.d * k, h: e.h * k };
  }
  const loops = e.loops.map((L) => transformLoop(L, m));
  if (e.kind === "extrude") return { ...e, ...scaled, loops, h: e.h * k };
  const out = { ...e, ...scaled, loops, a: G.mApply(m, e.a), b: G.mApply(m, e.b) };
  if (mirrored) { out.ang = -e.ang; if (e.a0) out.a0 = -e.a0; }
  return out;
}

/** The solid moved by d (grips). */
export function moveSolid(e, d) {
  const mv = (p) => G.add(p, d);
  if (e.kind === "box") return { ...e, p: mv(e.p) };
  const loops = e.loops.map((L) => ({ ...L, pts: L.pts.map(mv) }));
  return e.kind === "extrude" ? { ...e, loops } : { ...e, loops, a: mv(e.a), b: mv(e.b) };
}
/** The point a solid's grip sits on: a box's corner, an extrusion's first profile corner, a revolved solid's axis start. */
export const solidGrip = (e) => (e.kind === "box" ? e.p : e.kind === "extrude" ? e.loops[0].pts[0] : e.a);

/** Is p inside a box's or an extrusion's outline (seen from above)? */
export function insideSolidPlan(e, p) {
  if (e.kind === "box") return G.pointInPolygon(p, boxCorners(e));
  if (e.kind === "extrude") { let r = false; for (const L of e.loops) if (G.pointInPolygon(p, flatLoop(L))) r = !r; return r; }
  if (e.up) { const f = revolveFrame(e); if (f.error) return false; const xs = e.loops.flatMap((L) => flatLoop(L).map(f.local)).map((q) => q.X); return fullTurn(e) && G.dist(p, e.a) <= Math.max(...xs); }
  return false;
}

const fin = (v) => typeof v === "number" && Number.isFinite(v);
const finPt = (p) => !!p && fin(p.x) && fin(p.y);
const validLoops = (loops) => Array.isArray(loops) && loops.length >= 1 && loops.length <= 1000
  && loops.reduce((n, L) => n + (Array.isArray(L?.pts) ? L.pts.length : 0), 0) <= 100000
  && loops.every((L) => L && Array.isArray(L.pts) && L.pts.length >= 2 && L.pts.every(finPt)
    && (L.b === undefined || (Array.isArray(L.b) && L.b.length === L.pts.length && L.b.every((x) => fin(x) && Math.abs(x) <= 1e6)))
    && Math.abs(loopArea(L)) > 1e-12);
/** Is this a solid the Studio can draw and build? */
export function validSolid(e) {
  if (!SOLID_KINDS.includes(e.kind) || !fin(e.z0 ?? 0)) return false;
  if (e.mat !== undefined && (typeof e.mat !== "string" || !e.mat || e.mat.length > 255)) return false;
  if (e.kind === "box") return finPt(e.p) && [e.w, e.d, e.h].every((v) => fin(v) && v > 0) && fin(e.rot ?? 0);
  if (e.kind === "extrude") return validLoops(e.loops) && fin(e.h) && e.h > 0;
  return validLoops(e.loops) && finPt(e.a) && finPt(e.b) && G.dist(e.a, e.b) > 1e-9 && fin(e.ang) && Math.abs(e.ang) > 1e-9
    && Math.abs(e.ang) <= G.TAU + 1e-9 && fin(e.a0 ?? 0) && (e.up === undefined || e.up === true) && !revolveFrame(e).error;
}

/** "Box", "Extrusion", "Revolved solid": what the Properties palette calls each kind. */
export const KIND_LABEL = { box: "Box", extrude: "Extrusion", revolve: "Revolved solid" };
