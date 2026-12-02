// Mood Design Studio — keeping architectural objects right inside every edit (called by core/depend.js afterEdit, so it is
// part of the same undo step): walls' joins and cuts worked out again, doors / windows placed on their walls, openings whose
// wall is gone removed, an opening moved together with its wall kept where it was on the wall, rooms' boundaries and areas
// found again from their point inside.
import * as G from "./geom.js";
import * as E from "./entities.js";
import * as H from "./hatch.js";
import * as A from "./arch.js";
import { wallComps } from "./archstyles.js";

const BOUNDS = ["line", "polyline", "circle", "arc", "ellipse", "spline"];
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const rp = (p) => ({ x: r6(p.x), y: r6(p.y) });
const typeIn = (tx, id) => { const c = tx.ent.get(id); return (c?.after || c?.before)?.type; };

/**
 * A room's boundary around its point: the walls' faces (closed across doors and windows), columns and drawn lines. Looked for
 * in a box round the point that grows (×4) until the boundary is well inside it, as HATCH does. startSize: the first box's half size.
 */
export function roomBoundary(doc, seed, wallFaces, startSize = 3000) {
  const objs = doc.order.map((id) => doc.entities[id]).filter((e) => e && !["wall", "opening", "room", "beam", "text", "dim", "leader", "hatch"].includes(e.type) && shown(doc, e));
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
const inWall = (doc, p) => doc.order.some((id) => { const e = doc.entities[id]; return e?.type === "wall" && (e.geom?.body || []).some((pts) => G.pointInPolygon(p, pts)); });
/**
 * The room's boundary from its point inside; when a wall has moved over that point (a wall made thicker or bent across it),
 * from the middle of its last boundary instead, which becomes its point. { geom, seed } or null (no closed boundary).
 */
export function roomFind(doc, room, wallFaces) {
  const old = room.geom?.loops?.[0];
  const ob = old && G.bboxOf(old);
  const seeds = [room.seed];
  if (old && old.length >= 3) { const c = G.polygonCentroid(old); if (c && G.pointInPolygon(c, old)) seeds.push(c); }
  for (const seed of seeds) {
    if (inWall(doc, seed)) continue;
    const r = roomBoundary(doc, seed, wallFaces, ob ? Math.max(1000, ob.maxX - ob.minX, ob.maxY - ob.minY) : 3000);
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

/** The faces rooms are bounded by: the walls' edges with nothing cut out (doors and windows close their gap). */
export function wallFaces(doc) {
  const walls = doc.order.map((id) => doc.entities[id]).filter((e) => e?.type === "wall" && shown(doc, e));
  const r = A.computeWalls(walls, []);
  return [...r.walls.values()].flatMap((g) => g.edges.flatMap(A.edgeSegments));
}
const shown = (doc, e) => { const l = doc.layers.find((x) => x.id === e.layer); return !l || (l.visible !== false && !l.frozen); };

/** Run inside an edit. changed / removed: ids the edit touched (they grow with what this changes). */
export function afterArchEdit(drawing, tx, changed, removed) {
  const ids = [...changed, ...removed];
  const touched = ids.some((id) => ["wall", "opening", "column"].includes(typeIn(tx, id)));
  const bounds = touched || ids.some((id) => BOUNDS.includes(typeIn(tx, id)) || typeIn(tx, id) === "room");
  if (!bounds) return;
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
    const walls = all().filter((e) => e.type === "wall");
    const openings = all().filter((e) => e.type === "opening");
    const r = A.computeWalls(walls, openings);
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
  if (!rooms.length) return;
  const faces = wallFaces(doc);
  for (const rm of rooms) {
    const found = roomFind(doc, rm, faces);
    if (!found) continue;                      // no longer closed: the room keeps its last boundary
    const { geom } = found, moved = found.seed.x !== r6(rm.seed.x) || found.seed.y !== r6(rm.seed.y);
    if (JSON.stringify(geom) !== JSON.stringify(rm.geom) || moved) { tx.update({ ...doc.entities[rm.id], geom, ...(moved ? { seed: found.seed } : {}) }); changed.add(rm.id); }
  }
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
