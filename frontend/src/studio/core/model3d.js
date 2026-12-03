// Mood Design Studio — the 3D model (Phase 8 prototype): worked out from the 2D drawing, never edited on its own, so it
// cannot disagree with the plan. Solids are built with Manifold (manifold-3d, Apache-2.0; passed in as `M`, its set-up
// module), whose booleans always give closed, valid solids.
//
//   walls      their plan bodies (the joined outlines, without the openings) extruded from base to base + height, on their
//              level's elevation; each door, window and opening cut out of its wall: the same footprint the plan cuts
//              (core/arch.js, curved walls too), from sill to sill + height
//   floors     the finish build-up: from FFL − finish thickness to FFL (level elevation + offset), holes kept
//   ceilings   at the ceiling height above their level: a false ceiling 12.5 mm thick, a slab soffit 150 mm (the slab)
//   columns    extruded from 0 to their height; beams: boxes under their underside elevation
//   symbols    furniture, light fittings and electrical points as simple solids at their real size (core/symbols3d.js),
//              placed, turned and mirrored as their block is; lights hang from the ceiling of the room they are in (its CH),
//              else from 2700 (8a)
//   solids     drawn by hand (BOX, EXTRUDE, REVOLVE: core/solids.js), on their level (8e)
// Colours: a wall's outer component's material (or its material), a floor's finish, a ceiling's material (8a); a solid's
// material, else its own colour, else its layer's (white and black layers: the plain solid colour) (8e).
// Units: millimetres, z up. Everything is in drawing co-ordinates, so a 3D size equals the 2D model's.
import * as G from "./geom.js";
import * as A from "./arch.js";
import * as E from "./entities.js";
import * as SY from "./symbols.js";
import { symbolSolids } from "./symbols3d.js";
import { materialOf, wallComps } from "./archstyles.js";
import { roomAt } from "./archupdate.js";
import { levelElevation, levelKey, levelsOn } from "./levels.js";
import { KIND_LABEL as SOLID_LABEL, solidManifold } from "./solids.js";

export const CEILING_THICKNESS = Object.freeze({ slab: 150, gypsum: 12.5, pop: 12.5, grid: 12.5 });
const CUT_MARGIN = 2;                     // mm: an opening's cut reaches past the wall's base and top only when it touches them
/** Colours (sRGB hex) the viewer gives each kind of solid. */
export const COLOURS = Object.freeze({ wall: 0xe8e2d6, floor: 0xc9b48a, ceiling: 0xf4f4f0, column: 0xb8b8b8, beam: 0xb0b0b0, furniture: 0xa47551, light: 0xfff2c4, point: 0xf7f7f4, solid: 0xc9c3b8 });

const shownLayer = (doc, e) => { const l = doc.layers.find((x) => x.id === e.layer); return !l || (l.visible !== false && !l.frozen); };
const ccw = (pts) => (G.signedArea(pts) < 0 ? [...pts].reverse() : pts);
const v2 = (pts) => pts.map((p) => [p.x, p.y]);

/** A solid's mesh as typed arrays (positions x, y, z; triangles as index triples) and its measures. */
function meshOf(m) {
  const mesh = m.getMesh();
  const n = mesh.numProp, P = mesh.vertProperties, nv = P.length / n;
  const pos = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) { pos[3 * i] = P[i * n]; pos[3 * i + 1] = P[i * n + 1]; pos[3 * i + 2] = P[i * n + 2]; }
  const b = m.boundingBox();
  return { pos, idx: new Uint32Array(mesh.triVerts), volume: m.volume(), tris: m.numTri(), bbox: { min: [...b.min], max: [...b.max] } };
}

/** Polygons (each a list of points; the outside counter-clockwise, holes clockwise) extruded from z0 to z1. */
function prism(M, loops, z0, z1) {
  const cs = new M.CrossSection(loops.map(v2), "NonZero");
  const m = M.Manifold.extrude(cs, z1 - z0).translate([0, 0, z0]);
  cs.delete();
  return m;
}

/**
 * The 3D model of a drawing: { parts: [{ id, type, pos, idx, volume, tris, bbox }], stats: { walls, openings, floors,
 * ceilings, columns, beams, triangles, ms } }. opts.ceilings false leaves the ceilings out (a view from above); opts.symbols
 * false the library symbols; opts.filter(entity) keeps only the objects it passes; opts.solids gives each part's Manifold solid
 * (part.solid, for the caller to delete) instead of its mesh.
 */
export function build3d(doc, M, opts = {}) {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const ents = doc.order.map((id) => doc.entities[id]).filter((e) => e && shownLayer(doc, e) && (!opts.filter || opts.filter(e)));
  const parts = [];
  const stats = { walls: 0, openings: 0, floors: 0, ceilings: 0, columns: 0, beams: 0, furniture: 0, lights: 0, points: 0, solids: 0, triangles: 0, ms: 0 };
  /** A material's colour as a number (0xrrggbb), or undefined. */
  const colourOf = (name) => { const c = name && materialOf(doc, name)?.color; return /^#[0-9a-f]{6}$/i.test(c || "") ? parseInt(c.slice(1), 16) : undefined; };
  // meta: { mat (the material's name), name (what it is: a symbol's name) } — for export to rendering (core/gltf.js)
  const keep = (id, type, m, color, meta = {}) => {
    if (m.status() !== "NoError") { m.delete(); return; }
    if (m.isEmpty()) { m.delete(); return; }
    // the solids themselves (sections and elevations, core/section3d.js): the caller deletes them
    const extra = { ...(color !== undefined ? { color } : {}), ...(meta.mat ? { mat: meta.mat } : {}), ...(meta.name ? { name: meta.name } : {}) };
    if (opts.solids) { parts.push({ id, type, solid: m, ...extra }); stats.triangles += m.numTri(); return; }
    const r = meshOf(m); m.delete();
    parts.push({ id, type, ...r, ...extra }); stats.triangles += r.tris;
  };
  // walls by level: their joined bodies without openings, and each opening's footprint
  const walls = ents.filter((e) => e.type === "wall");
  const openings = ents.filter((e) => e.type === "opening");
  const groups = new Map();
  for (const w of walls) { const k = levelsOn(doc) ? w.level || "" : ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(w); }
  for (const ws of groups.values()) {
    const ids = new Set(ws.map((w) => w.id));
    const mine = openings.filter((o) => ids.has(o.wall));
    const plain = A.computeWalls(ws, []);
    const cut = A.computeWalls(ws, mine, { slabs: true });
    for (const w of ws) {
      const body = plain.walls.get(w.id)?.body || [];
      if (!body.length) continue;
      const z0 = levelElevation(doc, w) + (w.base || 0), z1 = z0 + (w.h || A.WALL_DEFAULTS.h);
      let m = null;
      for (const pts of body) { const p = prism(M, [ccw(pts)], z0, z1); m = m ? (() => { const u = m.add(p); m.delete(); p.delete(); return u; })() : p; }
      for (const o of mine.filter((x) => x.wall === w.id)) {
        const slab = cut.slabs.get(o.id);
        if (!slab || slab.length < 3) continue;
        const s0 = z0 + (o.sill || 0), s1 = s0 + o.h;
        const box = prism(M, [ccw(slab)], s0 <= z0 + 1e-9 ? s0 - CUT_MARGIN : s0, s1 >= z1 - 1e-9 ? s1 + CUT_MARGIN : s1);
        const next = m.subtract(box); m.delete(); box.delete(); m = next;
        stats.openings++;
      }
      const comps = wallComps(doc, w);
      const wm = comps?.[0]?.material || w.material;
      keep(w.id, "wall", m, colourOf(wm), { mat: wm }); stats.walls++;
    }
  }
  for (const e of ents) {
    const el = levelElevation(doc, e);
    if (e.type === "floor" && e.loops?.length) {
      const top = el + (e.off || 0), ft = e.ft ?? A.FLOOR_DEFAULTS.ft;
      if (!(ft > 0)) continue;
      const [outer, ...holes] = e.loops;
      keep(e.id, "floor", prism(M, [ccw(outer), ...holes.map((h) => ccw(h).reverse())], top - ft, top), colourOf(e.finish), { mat: e.finish }); stats.floors++;
    } else if (e.type === "ceiling" && e.loops?.length && opts.ceilings !== false) {
      const z = el + e.ch, th = CEILING_THICKNESS[e.kind] || 12.5;
      const [outer, ...holes] = e.loops;
      keep(e.id, "ceiling", prism(M, [ccw(outer), ...holes.map((h) => ccw(h).reverse())], z, z + th), colourOf(e.material), { mat: e.material }); stats.ceilings++;
    } else if (e.type === "column") {
      const h = e.h || 3000;
      let pts;
      if (e.r > 0) pts = Array.from({ length: 48 }, (_, i) => G.polar(e.p, e.r, (i * G.TAU) / 48));
      else { const c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0), hw = e.w / 2, hd = e.d / 2;
        pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => ({ x: e.p.x + x * c - y * s, y: e.p.y + x * s + y * c })); }
      keep(e.id, "column", prism(M, [ccw(pts)], el, el + h)); stats.columns++;
    } else if (e.type === "beam") {
      const d = G.sub(e.b, e.a), L = G.len(d);
      if (!(L > 0)) continue;
      const n = G.mul({ x: -d.y / L, y: d.x / L }, e.w / 2);
      const pts = [G.add(e.a, n), G.add(e.b, n), G.sub(e.b, n), G.sub(e.a, n)];
      const under = el + (e.el ?? 2550);
      keep(e.id, "beam", prism(M, [ccw(pts)], under, under + (e.depth ?? 450))); stats.beams++;
    } else if (e.type === "solid") {
      const m = solidManifold(M, e, el);
      if (!m) continue;
      const own = e.color || doc.layers.find((l) => l.id === e.layer)?.color;
      const plain = !/^#[0-9a-f]{6}$/i.test(own || "") || /^#(ffffff|000000)$/i.test(own);
      keep(e.id, "solid", m, colourOf(e.mat) ?? (plain ? undefined : parseInt(own.slice(1), 16)), { mat: e.mat, name: SOLID_LABEL[e.kind] }); stats.solids++;
    }
  }
  // library symbols (8a): each solid placed as its block is (base point, turn, mirror, scale in plan)
  if (opts.symbols !== false) {
    const ceilingOf = new Map();
    for (const c of ents) if (c.type === "ceiling" && c.room) ceilingOf.set(c.room, c);
    for (const e of ents) {
      if (e.type !== "insert") continue;
      const s = SY.symbolOfInsert(e, E.getBlock);
      const solid = s && symbolSolids(s.sym, s.params);
      if (!solid) continue;
      const mx = E.insertMatrix(e, s.def);
      const el = levelElevation(doc, e);
      let ref = el;
      if (solid.at === "ceiling") {
        const room = roomAt(doc, e.p, levelsOn(doc) ? levelKey(doc, e) : "");
        const cl = room && ceilingOf.get(room.id);
        ref = el + (cl ? cl.ch : A.CEILING_DEFAULTS.ch);
      }
      const type = s.sym.cat === "furniture" ? "furniture" : s.sym.cat === "lighting" ? "light" : "point";
      solid.parts.forEach((q, i) => {
        const local = q.k === "box" ? [[q.x0, q.y0], [q.x1, q.y0], [q.x1, q.y1], [q.x0, q.y1]].map(([x, y]) => ({ x, y }))
          : Array.from({ length: 24 }, (_, j) => G.polar({ x: q.x, y: q.y }, q.r, (j * G.TAU) / 24));
        const pts = local.map((p) => G.mApply(mx, p));
        const z0 = solid.at === "ceiling" ? ref - q.z1 : ref + q.z0, z1 = solid.at === "ceiling" ? ref - q.z0 : ref + q.z1;
        if (!(z1 > z0)) return;
        keep(`${e.id}/${i}`, type, prism(M, [ccw(pts)], z0, z1), q.c, { name: s.def?.name || s.sym.name });
      });
      stats[type === "furniture" ? "furniture" : type === "light" ? "lights" : "points"]++;
    }
  }
  stats.ms = Math.round(((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0) * 10) / 10;
  return { parts, stats };
}
