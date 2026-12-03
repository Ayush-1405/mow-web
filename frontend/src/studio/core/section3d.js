// Mood Design Studio — sections and elevations (Phase 8b): 2D drawings worked out from the 3D model (core/model3d.js), so
// they always agree with the plan when made, and are made again (SECTIONUPDATE) after the plan changes.
//
// A section mark (entity type "section", core/arch.js) is a line a → b in plan and a side to look towards; kind "section"
// draws the cut line in plan, kind "elevation" a marker (interior elevations: four marks from one point in a room). Its view:
//   1  the model's solids (walls, columns and beams joined as one, so joints between walls show no line; floors, ceilings;
//      each library symbol as one), turned so the viewer looks along the mark's side, then clipped to the view's box: the
//      mark's length across, its depth (or the whole model) away from the line, its heights if given;
//   2  what the line's plane cuts: the solids' cross-section on the plane (the cut, filled and outlined heavy);
//   3  what is seen beyond it: the solids' edges (a crease of more than SMOOTH_DEG, or the outline of a curved face), each
//      cut back where a face nearer the viewer hides it (exact hidden-line removal on the triangles, not a picture).
// View co-ordinates: X across (0 at the mark's left end as seen), Y = height (the model's z: 0 = the ground level's finished
// floor), Z = −distance in front of the line (the viewer looks towards −Z). Millimetres.
import * as G from "./geom.js";
import { build3d } from "./model3d.js";
import { levelById, levelKey, levelsOn } from "./levels.js";

export const CUT_EPS = 0.01;            // mm behind the plane where the cut is taken
const SMOOTH_DEG = 20;                  // faces meeting at less than this are one smooth surface (curved walls, round columns)
const COS_SMOOTH = Math.cos((SMOOTH_DEG * Math.PI) / 180);
const EDGE_ON = 1e-3;                   // a face whose normal is this close to square across the view is seen edge-on
const IN_TOL = 0.02;                    // mm: an edge on a face's outline counts as inside it (so the face's own edge wins)
const Z_TOL = 0.05;                     // mm: an edge hides behind a face only when it is this far behind it
const MIN_PIECE = 0.5;                  // mm: shorter visible pieces are dropped
const STRUCTURE = new Set(["wall", "column", "beam"]);
/** The kinds of lines and cuts a view holds, and the line weights (mm) its drawing gives them. */
export const VIEW_WEIGHTS = Object.freeze({ cut: 0.35, structure: 0.18, floor: 0.18, ceiling: 0.13, furniture: 0.13, light: 0.13, point: 0.13, solid: 0.18 });
export const POCHE_COLOUR = "#808080";
/** A mark's label and a drawing's title, as multiples of the drawing's text size (TEXTSIZE, 100 mm: 250 and 200 mm, 5 and 4 mm
 * on paper at 1:50). */
export const MARK_SIZE = 2.5, TITLE_SIZE = 2;

/** The view's frame: s (its left end as seen), r (rightwards), n (the direction looked in), L (its width). */
export function viewFrame(mark) {
  const d = G.sub(mark.b, mark.a), L = G.len(d);
  const u = { x: d.x / L, y: d.y / L };
  const left = mark.side !== -1;
  const n = left ? { x: -u.y, y: u.x } : { x: u.y, y: -u.x };
  return { s: left ? mark.a : mark.b, r: { x: n.y, y: -n.x }, n, L };
}
/** A plan point and height in view co-ordinates. */
export function toView(f, p, z = 0) {
  const d = G.sub(p, f.s);
  return { x: d.x * f.r.x + d.y * f.r.y, y: z, z: -(d.x * f.n.x + d.y * f.n.y) };
}
/** The Manifold matrix (column-major) that turns the model into view co-ordinates (a rotation: no mirror). */
function viewMatrix(f) {
  const rs = f.r.x * f.s.x + f.r.y * f.s.y, ns = f.n.x * f.s.x + f.n.y * f.s.y;
  return [f.r.x, 0, -f.n.x, 0, f.r.y, 0, -f.n.y, 0, 0, 1, 0, 0, -rs, 0, ns, 1];
}

/** Every solid of the model in the groups a view draws as one: structure, floors, ceilings, each library symbol, each solid drawn by hand. */
function groupSolids(M, parts) {
  const groups = new Map();
  for (const p of parts) {
    const key = STRUCTURE.has(p.type) ? "structure" : p.type === "floor" || p.type === "ceiling" ? p.type : `sym:${p.id.split("/")[0]}`;
    const kind = STRUCTURE.has(p.type) ? "structure" : p.type;
    if (!groups.has(key)) groups.set(key, { kind, list: [] });
    groups.get(key).list.push(p.solid);
  }
  const out = [];
  for (const g of groups.values()) {
    let m;
    if (g.list.length === 1) m = g.list[0];
    else { m = M.Manifold.union(g.list); for (const x of g.list) x.delete(); }
    out.push({ kind: g.kind, m });
  }
  return out;
}

/**
 * The 2D view of a section mark: { cut: [{ kind, loops: [[{x,y}…]…] }], lines: [{ kind, a, b }], box (the view's extent:
 * minX, maxX, minY, maxY, or null when nothing is in view), stats: { solids, cut, lines, triangles, ms } }.
 * opts.filter(entity): only these objects (an interior elevation shows its own level).
 */
export function sectionView(doc, M, mark, opts = {}) {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const f = viewFrame(mark);
  const { parts } = build3d(doc, M, { solids: true, ceilings: true, symbols: true, filter: opts.filter });
  const mat = viewMatrix(f);
  const groups = groupSolids(M, parts).map((g) => { const t = g.m.transform(mat); g.m.delete(); return { kind: g.kind, m: t }; });
  // the view's box: across 0 … L, from the line back to its depth (or the far side of the model), its heights (or the model's)
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const g of groups) { const b = g.m.boundingBox(); lo = lo.map((v, k) => Math.min(v, b.min[k])); hi = hi.map((v, k) => Math.max(v, b.max[k])); }
  const D = mark.depth > 0 ? mark.depth : -lo[2] + 1;
  const y0 = Number.isFinite(mark.z0) ? mark.z0 : lo[1] - 1, y1 = Number.isFinite(mark.z1) ? mark.z1 : hi[1] + 1;
  const cut = [], meshes = [];
  let solids = 0;
  if (groups.length && D > 0 && y1 > y0 && f.L > 0) {
    const box = M.Manifold.cube([f.L, y1 - y0, D]).translate([0, y0, -D]);
    for (const g of groups) {
      const c = g.m.intersect(box);
      g.m.delete();
      if (c.isEmpty()) { c.delete(); continue; }
      solids++;
      const cs = c.slice(-CUT_EPS);
      const loops = cs.toPolygons().map((pts) => cleanLoop(pts.map(([x, y]) => ({ x, y })))).filter((L) => L.length >= 3 && G.polygonArea(L) > 1);
      cs.delete();
      if (loops.length) cut.push({ kind: g.kind, loops });
      const mg = c.getMesh();
      meshes.push({ kind: g.kind, n: mg.numProp, P: mg.vertProperties, T: mg.triVerts });
      c.delete();
    }
    box.delete();
  } else for (const g of groups) g.m.delete();
  const { lines, triangles } = hiddenLines(meshes);
  let box = null;
  const grow = (p) => { box = box ? { minX: Math.min(box.minX, p.x), maxX: Math.max(box.maxX, p.x), minY: Math.min(box.minY, p.y), maxY: Math.max(box.maxY, p.y) } : { minX: p.x, maxX: p.x, minY: p.y, maxY: p.y }; };
  for (const c of cut) for (const L of c.loops) L.forEach(grow);
  for (const l of lines) { grow(l.a); grow(l.b); }
  const ms = Math.round(((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0) * 10) / 10;
  return { cut, lines, box, stats: { solids, cut: cut.reduce((n, c) => n + c.loops.length, 0), lines: lines.length, triangles, ms } };
}

/**
 * Hidden-line removal: the edges of the solids' meshes (view co-ordinates, the viewer looking towards −Z) that can be seen,
 * as 2D segments { kind, a, b }, collinear pieces joined. An edge counts where two faces meet at a crease, where a face
 * turns from facing the viewer to facing away (an outline), and is cut back wherever a face nearer the viewer covers it.
 */
export function hiddenLines(meshes) {
  // the faces turned towards the viewer hide what is behind them
  const occ = [];
  const edges = [];
  let triangles = 0;
  for (const m of meshes) {
    const { n, P, T } = m, nt = T.length / 3;
    triangles += nt;
    const vx = (i) => P[i * n], vy = (i) => P[i * n + 1], vz = (i) => P[i * n + 2];
    const N = new Float64Array(nt * 3), cls = new Int8Array(nt);
    for (let t = 0; t < nt; t++) {
      const a = T[3 * t], b = T[3 * t + 1], c = T[3 * t + 2];
      const ux = vx(b) - vx(a), uy = vy(b) - vy(a), uz = vz(b) - vz(a), wx = vx(c) - vx(a), wy = vy(c) - vy(a), wz = vz(c) - vz(a);
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      N[3 * t] = nx; N[3 * t + 1] = ny; N[3 * t + 2] = nz;
      cls[t] = nz > EDGE_ON ? 1 : nz < -EDGE_ON ? -1 : 0;
      if (cls[t] === 1) {
        const ax = vx(a), ay = vy(a), bx = vx(b), by = vy(b), cx = vx(c), cy = vy(c);
        // the face's plane: Z = pa·X + pb·Y + pc
        const pa = -nx / nz, pb = -ny / nz, pc = vz(a) - pa * ax - pb * ay;
        occ.push({ ax, ay, bx, by, cx, cy, pa, pb, pc, minX: Math.min(ax, bx, cx), maxX: Math.max(ax, bx, cx), minY: Math.min(ay, by, cy), maxY: Math.max(ay, by, cy) });
      }
    }
    // each edge and the faces either side of it
    const nv = P.length / n, side = new Map();
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
      const i = T[3 * t + k], j = T[3 * t + ((k + 1) % 3)];
      const key = i < j ? i * nv + j : j * nv + i;
      const s = side.get(key);
      if (s) s.push(t); else side.set(key, [t]);
    }
    for (const [key, ts] of side) {
      const i = Math.floor(key / nv), j = key - i * nv;
      if (ts.length === 2) {
        const [t1, t2] = ts, c1 = cls[t1], c2 = cls[t2];
        if (c1 === -1 && c2 === -1) continue;                                          // both faces turned away: hidden
        const dot = N[3 * t1] * N[3 * t2] + N[3 * t1 + 1] * N[3 * t2 + 1] + N[3 * t1 + 2] * N[3 * t2 + 2];
        if (c1 === c2 && dot > COS_SMOOTH) continue;                                   // one flat or smooth surface
      }
      const a = { x: vx(i), y: vy(i), z: vz(i) }, b = { x: vx(j), y: vy(j), z: vz(j) };
      if (a.z > -2 * CUT_EPS && b.z > -2 * CUT_EPS) continue;                          // on the cut plane: the cut's outline
      edges.push({ kind: m.kind, a, b });
    }
  }
  // a grid over the faces, so each edge meets only the faces near it
  let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity;
  for (const o of occ) { gx0 = Math.min(gx0, o.minX); gy0 = Math.min(gy0, o.minY); gx1 = Math.max(gx1, o.maxX); gy1 = Math.max(gy1, o.maxY); }
  const cells = Math.max(1, Math.min(256, Math.round(Math.sqrt(occ.length / 2))));
  const cw = Math.max((gx1 - gx0) / cells, 1e-6), ch = Math.max((gy1 - gy0) / cells, 1e-6);
  const grid = Array.from({ length: cells * cells }, () => []);
  const cellX = (x) => Math.max(0, Math.min(cells - 1, Math.floor((x - gx0) / cw))), cellY = (y) => Math.max(0, Math.min(cells - 1, Math.floor((y - gy0) / ch)));
  occ.forEach((o, k) => { for (let yy = cellY(o.minY); yy <= cellY(o.maxY); yy++) for (let xx = cellX(o.minX); xx <= cellX(o.maxX); xx++) grid[yy * cells + xx].push(k); });
  const seen = new Int32Array(occ.length).fill(-1);
  const pieces = [];
  edges.forEach((e, ei) => {
    const { a, b } = e;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < MIN_PIECE) return;
    const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x), minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
    const hidden = [];
    if (occ.length && maxX >= gx0 && minX <= gx1 && maxY >= gy0 && minY <= gy1) {
      for (let yy = cellY(minY); yy <= cellY(maxY); yy++) for (let xx = cellX(minX); xx <= cellX(maxX); xx++) for (const k of grid[yy * cells + xx]) {
        if (seen[k] === ei) continue;
        seen[k] = ei;
        const o = occ[k];
        if (o.maxX < minX - IN_TOL || o.minX > maxX + IN_TOL || o.maxY < minY - IN_TOL || o.minY > maxY + IN_TOL) continue;
        const iv = hiddenBy(o, a, b);
        if (iv) hidden.push(iv);
      }
    }
    for (const [t0, t1] of visibleParts(hidden)) {
      if ((t1 - t0) * len < MIN_PIECE) continue;
      pieces.push({ kind: e.kind, a: { x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 }, b: { x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 } });
    }
  });
  return { lines: joinCollinear(pieces), triangles };
}

/** The part [t0, t1] of the edge a → b that the face o hides (inside its outline and behind it), or null. */
function hiddenBy(o, a, b) {
  let lo = 0, hi = 1;
  const keep = (g0, g1) => {                     // g0 + t·g1 ≥ 0
    if (Math.abs(g1) < 1e-12) return g0 >= 0;
    const t = -g0 / g1;
    if (g1 > 0) lo = Math.max(lo, t); else hi = Math.min(hi, t);
    return lo < hi;
  };
  const vs = [[o.ax, o.ay], [o.bx, o.by], [o.cx, o.cy]];
  for (let k = 0; k < 3; k++) {
    const [px, py] = vs[k], [qx, qy] = vs[(k + 1) % 3];
    const ex = qx - px, ey = qy - py, el = Math.hypot(ex, ey);
    if (el < 1e-12) return null;
    const fa = ex * (a.y - py) - ey * (a.x - px), fb = ex * (b.y - py) - ey * (b.x - px);
    if (!keep(fa + IN_TOL * el, fb - fa)) return null;
  }
  // behind the face: its plane's Z at the point is more than Z_TOL nearer the viewer than the edge
  const da = o.pa * a.x + o.pb * a.y + o.pc - a.z, db = o.pa * b.x + o.pb * b.y + o.pc - b.z;
  if (!keep(da - Z_TOL, db - da)) return null;
  return hi - lo > 1e-9 ? [lo, hi] : null;
}

/** A loop without repeated corners or corners on a straight run (the kernel's outlines carry both). */
export function cleanLoop(pts, tol = 1e-6) {
  let L = pts.filter((p, i) => G.dist(p, pts[(i + 1) % pts.length]) > tol);
  for (let changed = true; changed && L.length > 3;) {
    changed = false;
    for (let i = 0; i < L.length && L.length > 3; i++) {
      const p = L[(i + L.length - 1) % L.length], q = L[i], r = L[(i + 1) % L.length];
      const cross = (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
      if (Math.abs(cross) <= tol * Math.max(G.dist(p, q), G.dist(q, r), 1)) { L.splice(i, 1); changed = true; i--; }
    }
  }
  return L;
}

/** [0, 1] less the hidden intervals. */
function visibleParts(hidden) {
  if (!hidden.length) return [[0, 1]];
  hidden.sort((p, q) => p[0] - q[0]);
  const out = [];
  let t = 0;
  for (const [h0, h1] of hidden) {
    if (h0 > t) out.push([t, h0]);
    t = Math.max(t, h1);
    if (t >= 1) break;
  }
  if (t < 1) out.push([t, 1]);
  return out;
}

/** Segments on one line that overlap or touch, joined (per kind). */
export function joinCollinear(segs, tol = 0.01) {
  const buckets = new Map();
  for (const s of segs) {
    let dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
    const l = Math.hypot(dx, dy);
    if (l < 1e-9) continue;
    dx /= l; dy /= l;
    if (dx < -1e-12 || (Math.abs(dx) <= 1e-12 && dy < 0)) { dx = -dx; dy = -dy; }
    const th = Math.atan2(dy, dx), rho = -dy * s.a.x + dx * s.a.y;
    const key = `${s.kind}|${Math.round(th * 1e5)}|${Math.round(rho / tol)}`;
    const s0 = dx * s.a.x + dy * s.a.y, s1 = dx * s.b.x + dy * s.b.y;
    if (!buckets.has(key)) buckets.set(key, { kind: s.kind, dx, dy, rho, iv: [] });
    buckets.get(key).iv.push([Math.min(s0, s1), Math.max(s0, s1)]);
  }
  const out = [];
  for (const b of buckets.values()) {
    b.iv.sort((p, q) => p[0] - q[0]);
    let [c0, c1] = b.iv[0];
    const emit = () => out.push({ kind: b.kind, a: { x: b.dx * c0 - b.dy * b.rho, y: b.dy * c0 + b.dx * b.rho }, b: { x: b.dx * c1 - b.dy * b.rho, y: b.dy * c1 + b.dx * b.rho } });
    for (let k = 1; k < b.iv.length; k++) {
      const [s0, s1] = b.iv[k];
      if (s0 <= c1 + tol) c1 = Math.max(c1, s1); else { emit(); [c0, c1] = [s0, s1]; }
    }
    emit();
  }
  return out;
}

/** The title a view's drawing carries (an interior elevation adds its room's name). */
export const viewTitle = (mark) => (mark.kind === "elevation" ? `ELEVATION ${mark.name}${mark.room ? ` — ${mark.room}` : ""}` : `SECTION ${mark.name}–${mark.name}`);

/**
 * The four interior elevations of a room seen from point c inside it: marks looking along the room's own axes (its longest
 * side's direction), each across the room's width plus `margin` either side (the walls cut at the ends) and as deep as the
 * room plus `margin` (the far wall seen whole). names: four names; h: the markers' size; lvl: the room's level (or undefined).
 */
export function interiorMarks(room, c, { names, h, margin = 230, lvl }) {
  const outer = room.geom?.loops?.[0];
  if (!outer || outer.length < 3) return [];
  let best = 0, th = 0;
  outer.forEach((p, i) => { const q = outer[(i + 1) % outer.length], l = G.dist(p, q); if (l > best) { best = l; th = Math.atan2(q.y - p.y, q.x - p.x); } });
  th = ((th % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
  const ex = { x: Math.cos(th), y: Math.sin(th) }, ey = { x: -ex.y, y: ex.x };
  const along = (d) => { const v = outer.map((p) => (p.x - c.x) * d.x + (p.y - c.y) * d.y); return [Math.min(...v), Math.max(...v)]; };
  const neg = (d) => ({ x: -d.x, y: -d.y });
  return [ey, ex, neg(ey), neg(ex)].map((n, i) => {
    const r = { x: n.y, y: -n.x }, [lo, hi] = along(r), far = along(n)[1];
    const at = (k) => ({ x: c.x + r.x * k, y: c.y + r.y * k });
    return { type: "section", kind: "elevation", a: at(lo - margin), b: at(hi + margin), side: 1, name: names[i], h, depth: far + margin,
      m: { x: c.x + n.x * h * 1.4, y: c.y + n.y * h * 1.4 }, ...(room.name ? { room: room.name } : {}), ...(lvl ? { lvl } : {}) };
  });
}

/** The name of a mark's drawing's block: its title (AutoCAD's block-name rules), made unique among the drawing's other blocks. */
export function viewBlockName(doc, mark, id) {
  const base = viewTitle(mark).replace("–", "-").replace(" — ", " - ").replace(/[<>/\\":;?*|=`]/g, "_").slice(0, 200);
  let name = base;
  for (let k = 2; Object.values(doc.blocks || {}).some((b) => b && b.id !== id && b.name.toLowerCase() === name.toLowerCase()); k++) name = `${base} (${k})`;
  return name;
}
/** Can a mark be called `name` (another mark has it, or it is empty or too long)? An error, or null. */
export function markNameError(doc, mark, name) {
  const n = String(name ?? "").trim();
  if (!n || n.length > 32) return "A name of 1 to 32 characters.";
  if (doc.order.some((id) => { const e = doc.entities[id]; return e?.type === "section" && e.id !== mark.id && e.name.trim().toUpperCase() === n.toUpperCase(); })) return `There is already a section or elevation called ${n}.`;
  return null;
}
/** A mark renamed: the mark, and its drawing's block with the new name and title (no need for the kernel). */
export function renameMark(doc, mark, name) {
  const next = { ...mark, name: String(name).trim() };
  const old = mark.blk && doc.blocks?.[mark.blk];
  if (!old) return { mark: next, def: null };
  const def = { ...old, name: viewBlockName(doc, next, old.id), rev: (old.rev || 0) + 1, ents: old.ents.map((k) => (k.title ? { ...k, value: viewTitle(next) } : k)) };
  return { mark: next, def };
}

/** Is the drawing of a mark out of date (made before the model or the mark last changed)? null when it has none. */
export function viewStale(doc, mark) {
  const def = mark.blk && doc.blocks?.[mark.blk];
  return def ? def.src !== viewSource(doc, mark) : null;
}

/**
 * The objects of a view's drawing (a block's contents; 0,0 = the mark's left end at the ground level's floor): the cut filled
 * grey (POCHE_COLOUR) and outlined heavy, the lines beyond, and the title under it. h = the title's height.
 */
export function viewEntities(view, mark, h, layer) {
  const out = [];
  const props = (lw) => ({ layer, color: null, linetype: null, lineweight: lw });
  for (const c of view.cut) {
    for (let i = 0; i < c.loops.length; i += 2000) out.push({ ...props(null), type: "hatch", color: POCHE_COLOUR, loops: c.loops.slice(i, i + 2000), pattern: "SOLID", scale: 1, angle: 0 });
  }
  for (const c of view.cut) for (const L of c.loops) out.push({ ...props(VIEW_WEIGHTS.cut), type: "polyline", pts: L, closed: true });
  for (const l of view.lines) out.push({ ...props(VIEW_WEIGHTS[l.kind] ?? 0.13), type: "line", a: l.a, b: l.b });
  const b = view.box || { minX: 0, maxX: viewFrame(mark).L, minY: 0, maxY: 0 };
  out.push({ ...props(null), type: "text", p: { x: (b.minX + b.maxX) / 2, y: b.minY - h * 1.5 }, h, rot: 0, value: viewTitle(mark), hAlign: "center", vAlign: "top", title: true });
  return out.map((e, i) => ({ ...e, id: `k${i + 1}` }));
}

/** The objects an interior elevation shows: those on its level (when the drawing has levels and that level still exists). */
export function viewFilter(doc, mark) {
  if (!mark.lvl || !levelsOn(doc) || !levelById(doc, mark.lvl)) return undefined;
  return (e) => levelKey(doc, e) === mark.lvl;
}

/** What a mark sees of the model now (an interior elevation: its level's objects only). */
export const viewOf = (doc, M, mark) => sectionView(doc, M, mark, { filter: viewFilter(doc, mark) });

/** A short fingerprint of everything a view is made from (the model and the mark): a view whose fingerprint differs is out of date. */
export function viewSource(doc, mark) {
  const MODEL = new Set(["wall", "opening", "floor", "ceiling", "column", "beam", "room", "solid"]);
  const parts = [JSON.stringify([mark.a, mark.b, mark.side, mark.depth ?? null, mark.z0 ?? null, mark.z1 ?? null, mark.lvl ?? null])];      // not the name: a new name changes only the title, at once
  for (const id of doc.order) {
    const e = doc.entities[id];
    if (!e) continue;
    if (MODEL.has(e.type) || (e.type === "insert" && doc.blocks?.[e.block]?.sym)) parts.push(JSON.stringify(e, (k, v) => (k === "geom" ? undefined : v)));
  }
  parts.push(JSON.stringify(doc.levels ?? null), JSON.stringify(doc.layers.map((l) => [l.id, l.visible, l.frozen])));
  parts.push(JSON.stringify(doc.wallStyles ?? null), JSON.stringify(doc.materials ?? null));
  let h = 0x811c9dc5;
  for (const s of parts) for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
