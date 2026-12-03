// Mood Design Studio — keeping architectural objects right inside every edit (called by core/depend.js afterEdit, so it is
// part of the same undo step): walls' joins and cuts worked out again, doors / windows placed on their walls, openings whose
// wall is gone removed, an opening moved together with its wall kept where it was on the wall, rooms' boundaries and areas
// found again from their point inside, floors and ceilings following their rooms (7c). Walls join, and rooms find their
// boundaries, only among the objects on their own level (core/levels.js).
import * as G from "./geom.js";
import * as E from "./entities.js";
import * as H from "./hatch.js";
import * as A from "./arch.js";
import { wallComps, materialOf } from "./archstyles.js";
import { levelKey, levelsOn, levelElevation } from "./levels.js";
import { formatLength } from "./units.js";

const BOUNDS = ["line", "polyline", "circle", "arc", "ellipse", "spline"];
const NOT_BOUNDS = ["wall", "opening", "room", "beam", "text", "dim", "leader", "hatch", "floor", "ceiling", "table", "wire", "section", "solid", "tag"];
/** Furniture, light fittings and electrical points (library symbols, 7d) stand in a room: they never bound it. */
// library symbols, and section / elevation drawings (8b), never bound a room
const isSymbol = (doc, e) => e.type === "insert" && (!!doc.blocks?.[e.block]?.sym || !!doc.blocks?.[e.block]?.secview);
/** On the level key (or on every level). */
const onLevel = (doc, e, key) => !levelsOn(doc) || !e.level || e.level === key;
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const rp = (p) => ({ x: r6(p.x), y: r6(p.y) });
const typeIn = (tx, id) => { const c = tx.ent.get(id); return (c?.after || c?.before)?.type; };

/**
 * A room's boundary around its point: the walls' faces (closed across doors and windows), columns and drawn lines. Looked for
 * in a box round the point that grows (×4) until the boundary is well inside it, as HATCH does. startSize: the first box's half size.
 */
export function roomBoundary(doc, seed, wallFaces, startSize = 3000, key = "") {
  const objs = doc.order.map((id) => doc.entities[id]).filter((e) => e && !NOT_BOUNDS.includes(e.type) && !isSymbol(doc, e) && shown(doc, e) && onLevel(doc, e, key));
  const boxes = new Map(objs.map((e) => [e, E.bbox(e)]));
  const all = G.bboxOf([...wallFaces.flat(), ...objs.flatMap((e) => { const b = boxes.get(e); return b ? [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }] : []; })].concat([seed]));
  let last = { error: "No closed boundary was found around that point." };
  for (let size = startSize; ; size *= 4) {
    const box = { minX: seed.x - size, minY: seed.y - size, maxX: seed.x + size, maxY: seed.y + size };
    const segs = wallFaces.filter(([a, b]) => G.bboxOverlaps(box, G.bboxOf([a, b])));
    for (const e of objs) {
      if (!G.bboxOverlaps(box, boxes.get(e))) continue;
      for (const x of E.partsOf(e) || [e]) if (BOUNDS.includes(x.type)) segs.push(...H.boundarySegments(x, E.curvePoints));
      if (segs.length > 60000) return { error: "There are too many objects around that point." };
    }
    const whole = G.bboxContains(box, all);
    const r = segs.length ? H.regionAt(segs, seed) : last;
    if (r.loops) {
      const b = G.bboxOf(r.loops[0]);
      if (whole || (b.minX > box.minX && b.maxX < box.maxX && b.minY > box.minY && b.maxY < box.maxY)) return r;
    } else last = r;
    if (whole) return r.loops ? r : last;
  }
}

/** The room's geom: loops (outline first, then islands), area, perimeter and the area as its label shows it. */
export function roomGeom(doc, room, wallFaces) { return roomFind(doc, room, wallFaces)?.geom || null; }
const inWall = (doc, p, key) => doc.order.some((id) => { const e = doc.entities[id]; return e?.type === "wall" && levelKey(doc, e) === key && (e.geom?.body || []).some((pts) => G.pointInPolygon(p, pts)); });
/**
 * The room's boundary from its point inside; when a wall has moved over that point (a wall made thicker or bent across it),
 * from the middle of its last boundary instead, which becomes its point. { geom, seed } or null (no closed boundary).
 */
export function roomFind(doc, room, wallFaces) {
  const old = room.geom?.loops?.[0];
  const ob = old && G.bboxOf(old);
  const seeds = [room.seed];
  if (old && old.length >= 3) { const c = G.polygonCentroid(old); if (c && G.pointInPolygon(c, old)) seeds.push(c); }
  const key = levelKey(doc, room);
  for (const seed of seeds) {
    if (inWall(doc, seed, key)) continue;
    const r = roomBoundary(doc, seed, wallFaces, ob ? Math.max(1000, ob.maxX - ob.minX, ob.maxY - ob.minY) : 3000, key);
    if (!r.loops) continue;
    const loops = r.loops.map((L) => L.map(rp));
    const m = A.roomMeasure(loops);
    return { geom: { loops, area: r6(m.area), perimeter: r6(m.perimeter), areaText: roomAreaText(m.area, doc.settings?.units) }, seed: rp(seed) };
  }
  return null;
}
/** "12.34 m²" (metric drawings) or "132.8 sq ft" (feet and inches). */
export function roomAreaText(area, units) {
  if (units && /arch|eng|frac|inch|feet|ft|in/i.test(String(units.format || ""))) return `${(area / (304.8 * 304.8)).toFixed(1)} sq ft`;
  return `${(area / 1e6).toFixed(2)} m²`;
}

/**
 * The faces rooms are bounded by: the walls' edges with nothing cut out (doors and windows close their gap). key: the level
 * (levelKey; "" when the drawing has one level).
 */
export function wallFaces(doc, key = "") {
  const walls = doc.order.map((id) => doc.entities[id]).filter((e) => e?.type === "wall" && shown(doc, e) && levelKey(doc, e) === key);
  const r = A.computeWalls(walls, []);
  return [...r.walls.values()].flatMap((g) => g.edges.flatMap(A.edgeSegments));
}
const shown = (doc, e) => { const l = doc.layers.find((x) => x.id === e.layer); return !l || (l.visible !== false && !l.frozen); };

/** Run inside an edit. changed / removed: ids the edit touched (they grow with what this changes). */
export function afterArchEdit(drawing, tx, changed, removed) {
  const ids = [...changed, ...removed];
  const touched = ids.some((id) => ["wall", "opening", "column"].includes(typeIn(tx, id)));
  const bounds = touched || ids.some((id) => BOUNDS.includes(typeIn(tx, id)) || typeIn(tx, id) === "room");
  if (!bounds) { if (ids.some((id) => SURFACES.includes(typeIn(tx, id)))) surfacesFollow(drawing, tx, changed, removed); return; }
  const doc = drawing.doc;
  const all = () => doc.order.map((id) => doc.entities[id]).filter(Boolean);
  if (touched) {
    // openings go with their wall
    for (const e of all()) if (e.type === "opening" && !doc.entities[e.wall]) { tx.remove(e.id); removed.add(e.id); changed.delete(e.id); }
    // an opening moved together with its wall stays where it was on the wall
    for (const id of [...changed]) {
      const c = tx.ent.get(id);
      if (c?.before?.type !== "opening" || !c.after || c.after.at === c.before.at) continue;
      const w = tx.ent.get(c.after.wall);
      if (w?.before && w.after) tx.update({ ...doc.entities[id], at: c.before.at });
    }
    // a door or window is on its wall's level
    for (const o of all()) {
      if (o.type !== "opening") continue;
      const w = doc.entities[o.wall];
      if (w && (w.level || undefined) !== (o.level || undefined)) {
        const { level: _l, ...rest } = o;
        tx.update(w.level ? { ...rest, level: w.level } : rest); changed.add(o.id);
      }
    }
    const walls = all().filter((e) => e.type === "wall");
    const openings = all().filter((e) => e.type === "opening");
    // walls join only on their own level
    const groups = new Map();
    for (const w of walls) { const k = levelKey(doc, w); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(w); }
    const r = { walls: new Map(), openings: new Map() };
    for (const ws of groups.values()) {
      const ids = new Set(ws.map((w) => w.id));
      const g = A.computeWalls(ws, openings.filter((o) => ids.has(o.wall)));
      for (const [id, v] of g.walls) r.walls.set(id, v);
      for (const [id, v] of g.openings) r.openings.set(id, v);
    }
    for (const w of walls) {
      const g = r.walls.get(w.id) || { body: [], edges: [] };
      const comps = wallComps(doc, w);
      const geom = { body: g.body.map((pts) => pts.map(rp)), edges: g.edges.map((x) => x.map(rp)), ...(comps ? { comps } : {}) };
      if (JSON.stringify(geom) !== JSON.stringify(w.geom)) { tx.update({ ...doc.entities[w.id], geom }); changed.add(w.id); }
    }
    for (const o of openings) {
      const g = r.openings.get(o.id);
      if (!g) continue;
      const geom = { o: rp(g.o), u: { x: r6(g.u.x), y: r6(g.u.y) }, n: { x: r6(g.n.x), y: r6(g.n.y) }, ht: r6(g.ht), ok: g.ok,
        ...(g.arc ? { arc: { c: rp(g.arc.c), r: r6(g.arc.r), rd: r6(g.arc.rd), sg: g.arc.sg } } : {}) };
      if (JSON.stringify(geom) !== JSON.stringify(o.geom)) { tx.update({ ...doc.entities[o.id], geom }); changed.add(o.id); }
    }
  }
  // rooms follow their walls (and the lines around them): those near what changed are looked at again
  let near = null;
  for (const id of new Set([...changed, ...removed])) {
    const c = tx.ent.get(id);
    for (const e of [c?.before, c?.after]) if (e && e.type !== "room") { try { near = G.bboxUnion(near, E.bbox(e)); } catch { /* not measurable */ } }
  }
  const grow = (b, g) => b && { minX: b.minX - g, minY: b.minY - g, maxX: b.maxX + g, maxY: b.maxY + g };
  const rooms = all().filter((e) => e.type === "room" && (changed.has(e.id) || !e.geom || (near && G.bboxOverlaps(grow(near, 10), grow(G.bboxOf(e.geom.loops.flat()), 10)))));
  const faces = new Map();
  const facesOf = (k) => { if (!faces.has(k)) faces.set(k, wallFaces(doc, k)); return faces.get(k); };
  for (const rm of rooms) {
    const found = roomFind(doc, rm, facesOf(levelKey(doc, rm)));
    if (!found) continue;                      // no longer closed: the room keeps its last boundary
    const { geom } = found, moved = found.seed.x !== r6(rm.seed.x) || found.seed.y !== r6(rm.seed.y);
    if (JSON.stringify(geom) !== JSON.stringify(rm.geom) || moved) { tx.update({ ...doc.entities[rm.id], geom, ...(moved ? { seed: found.seed } : {}) }); changed.add(rm.id); }
  }
  surfacesFollow(drawing, tx, changed, removed);
}

const SURFACES = ["floor", "ceiling"];
/** A level as it is written on a plan: metres to 3 places with a sign (±0.000, +3.150, -0.020), or feet and inches. */
export function levelText(mm, units) {
  if (units && /ftin|ft|in/.test(String(units.format || ""))) return `${mm < 0 ? "-" : "+"}${formatLength(Math.abs(mm), units)}`;
  const v = Math.round(mm) / 1000;
  return Math.abs(v) < 5e-4 ? "±0.000" : `${v < 0 ? "-" : "+"}${Math.abs(v).toFixed(3)}`;
}
/**
 * What a floor or ceiling draws, worked out from the drawing: its pattern (a floor's finish material, a grid ceiling's grid,
 * another ceiling's material), its net area, and its label (a floor: finish, finished floor level FFL above the ground: its
 * level's elevation plus its own offset; a ceiling: its type and its height CH above its level's floor).
 */
export function surfaceGeom(doc, e) {
  const units = doc.settings?.units;
  const area = r6(A.roomMeasure(e.loops || []).area);
  if (e.type === "floor") {
    const m = materialOf(doc, e.finish);
    return { pattern: m?.pattern || "none", scale: m?.scale || 1, area, text: [e.finish, `FFL ${levelText(levelElevation(doc, e) + (e.off || 0), units)}`] };
  }
  const m = materialOf(doc, e.material);
  const pat = e.kind === "grid" ? { pattern: "_USER", scale: 1, def: A.gridDef(e.gx || 600, e.gy || 600) } : { pattern: m?.pattern || "none", scale: m?.scale || 1 };
  return { ...pat, area, text: [A.CEILING_LABELS[e.kind] || "Ceiling", `CH ${levelText(e.ch, units)}`] };
}
/**
 * Floors and ceilings follow their room: its boundary (outline and islands) and its level; a room that is erased lets them
 * go (they keep their outline). Each one's pattern, area and label are worked out again when it or its room changed.
 */
function surfacesFollow(drawing, tx, changed, removed) {
  const doc = drawing.doc;
  for (const id of [...doc.order]) {
    const e = doc.entities[id];
    if (!e || !SURFACES.includes(e.type)) continue;
    const roomChanged = e.room && (changed.has(e.room) || removed.has(e.room));
    if (!changed.has(id) && !roomChanged) continue;
    let next = { ...e };
    if (e.room) {
      const rm = doc.entities[e.room];
      if (!rm || rm.type !== "room") { const { room: _r, ...rest } = next; next = rest; }
      else {
        if (rm.geom?.loops?.length) next.loops = rm.geom.loops.map((pts) => pts.map(rp));
        if (rm.level) next.level = rm.level; else delete next.level;
      }
    }
    next.geom = surfaceGeom(doc, next);
    if (JSON.stringify(next) !== JSON.stringify(e)) { tx.update(next); changed.add(id); }
  }
}
/** The room around a point on a level (the smallest whose outline holds it, not in one of its islands), or null. */
export function roomAt(doc, p, key, editable = () => true) {
  let best = null;
  for (const id of doc.order) {
    const e = doc.entities[id];
    if (e?.type !== "room" || !e.geom?.loops?.length || levelKey(doc, e) !== key || !editable(e)) continue;
    const [outer, ...holes] = e.geom.loops;
    if (!G.pointInPolygon(p, outer) || holes.some((h) => G.pointInPolygon(p, h))) continue;
    if (!best || e.geom.area < best.geom.area) best = e;
  }
  return best;
}

/** The layer a new architectural object goes on (the office's, else the current one). */
export function archLayer(doc, kind) {
  for (const name of A.LAYER_FOR[kind] || []) {
    const l = doc.layers.find((x) => x.name.toLowerCase() === name.toLowerCase() && !x.frozen && !x.locked);
    if (l) return l.id;
  }
  return doc.currentLayer;
}
export const roundPoint = rp;
