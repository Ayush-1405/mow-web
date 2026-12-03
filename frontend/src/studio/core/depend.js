// Mood Design Studio — things that follow other things, applied inside the same edit (one undo step):
//  • associative dimensions: a dimension point picked with an object snap stays on that point when the object changes
//    (dim.assoc = { p1: { id, i, type }, p2: … }; i = index into the object's snap points)
//  • geometric constraints between lines (doc.constraints): horizontal, vertical, parallel, perpendicular, equal,
//    coincident (end points), fix. The objects the user just changed lead; the others follow.
import * as G from "./geom.js";
import * as E from "./entities.js";
import { afterArchEdit } from "./archupdate.js";
import { schedulesFollow } from "./schedules.js";
import { wiresFollow } from "./wiring.js";
import { tagsFollow } from "./tags.js";

const ASSOC_TYPES = ["endpoint", "midpoint", "center", "quadrant", "insertion"];
export const CONSTRAINT_TYPES = ["horizontal", "vertical", "parallel", "perpendicular", "equal", "coincident", "fix"];
export const CONSTRAINT_LABEL = { horizontal: "H", vertical: "V", parallel: "//", perpendicular: "⊥", equal: "=", coincident: "•", fix: "F" };

/** Reference to an object snap point (for associative dimensions), or null when the snap cannot be followed. */
export function snapRef(drawing, snap) {
  if (!snap || !snap.entityId || !ASSOC_TYPES.includes(snap.type)) return null;
  const e = drawing.get(snap.entityId);
  if (!e) return null;
  const i = E.snapPoints(e).findIndex((s) => s.type === snap.type && G.samePoint(s.point, snap.point, 1e-9));
  return i < 0 ? null : { id: e.id, i, type: snap.type };
}
export function resolveRef(drawing, ref) {
  const e = ref && drawing.get(ref.id);
  if (!e) return null;
  const s = E.snapPoints(e)[ref.i];
  return s && s.type === ref.type ? s.point : null;
}

// ------------------------------------------------------------------ constraints (lines)
const lineOf = (drawing, id) => { const e = drawing.get(id); return e && e.type === "line" ? e : null; };
const rotateAboutMid = (l, ang) => {
  const m = G.mid(l.a, l.b), h = G.dist(l.a, l.b) / 2, d = { x: Math.cos(ang) * h, y: Math.sin(ang) * h };
  return { ...l, a: G.sub(m, d), b: G.add(m, d) };
};
/** Turn line l to direction ang (or ang + 180°, whichever is closer to how it lies now). */
function alignTo(l, ang) {
  const cur = G.angleOf(l.a, l.b);
  const diff = G.normAngle(ang - cur + Math.PI) - Math.PI;
  const target = Math.abs(diff) <= Math.PI / 2 ? ang : ang + Math.PI;
  return rotateAboutMid(l, target);
}
const endPt = (l, end) => (end === "b" ? l.b : l.a);
/**
 * One constraint: returns [{ id, entity }] changes needed (empty when already met). `lead(id)` says whether an object
 * leads (the user changed it, or it is fixed).
 */
function applyConstraint(drawing, c, lead) {
  const A = lineOf(drawing, c.a?.id), B = c.b ? lineOf(drawing, c.b.id) : null;
  if (!A || (c.b && !B)) return [];
  const eq = (p, q) => G.samePoint(p, q, 1e-7);
  switch (c.type) {
    case "horizontal": if (Math.abs(A.a.y - A.b.y) < 1e-9) return []; if (lead(A.id) === "fixed") return [];
      return [{ id: A.id, e: { ...A, b: { x: A.b.x, y: A.a.y } } }];
    case "vertical": if (Math.abs(A.a.x - A.b.x) < 1e-9) return []; if (lead(A.id) === "fixed") return [];
      return [{ id: A.id, e: { ...A, b: { x: A.a.x, y: A.b.y } } }];
    case "fix": return [];
  }
  // two objects: the follower is the one that does not lead (B by default)
  let L = A, F = B, fEnd = c.b?.end, lEnd = c.a?.end;
  if (lead(B.id) && !lead(A.id)) { L = B; F = A; fEnd = c.a?.end; lEnd = c.b?.end; }
  if (lead(F.id) === "fixed") return [];
  const angL = G.angleOf(L.a, L.b);
  switch (c.type) {
    case "parallel": case "perpendicular": {
      const want = angL + (c.type === "perpendicular" ? Math.PI / 2 : 0);
      const x = Math.abs(Math.sin(G.angleOf(F.a, F.b) - want));
      return x < 1e-9 ? [] : [{ id: F.id, e: alignTo(F, want) }];
    }
    case "equal": {
      const lenL = G.dist(L.a, L.b), lenF = G.dist(F.a, F.b);
      if (Math.abs(lenL - lenF) < 1e-9 || lenF < 1e-12) return [];
      return [{ id: F.id, e: { ...F, b: G.add(F.a, G.mul(G.sub(F.b, F.a), lenL / lenF)) } }];
    }
    case "coincident": {
      const target = endPt(L, lEnd), cur = endPt(F, fEnd);
      if (eq(target, cur)) return [];
      return [{ id: F.id, e: fEnd === "b" ? { ...F, b: { ...target } } : { ...F, a: { ...target } } }];
    }
    default: return [];
  }
}

/** Run after the user's changes in a transaction, before it is recorded. Throws (the edit is undone) when impossible. */
export function afterEdit(drawing, tx) {
  const changed = new Set();
  const removed = new Set();
  for (const [id, c] of tx.ent) { if (c.after) changed.add(id); else removed.add(id); }
  const doc = drawing.doc;
  // constraints: drop those whose objects are gone; protect fixed objects; let followers follow
  let cons = Array.isArray(doc.constraints) ? doc.constraints : [];
  if (cons.length) {
    const alive = cons.filter((c) => drawing.get(c.a?.id) && (!c.b || drawing.get(c.b.id)));
    if (alive.length !== cons.length) { tx.set("constraints", alive); cons = alive; }
    const fixed = new Set(cons.filter((c) => c.type === "fix").map((c) => c.a.id));
    for (const id of changed) if (fixed.has(id) && tx.ent.get(id)?.before) throw new Error("That object is fixed by a constraint. Remove the constraint (DELCON) to change it.");
    const leads = new Set(changed);
    const lead = (id) => (fixed.has(id) ? "fixed" : leads.has(id) ? "user" : null);
    for (let pass = 0; pass < 25; pass++) {
      let moved = 0;
      for (const c of cons) {
        for (const { id, e } of applyConstraint(drawing, c, lead)) { tx.update(e); leads.add(id); changed.add(id); moved++; }
      }
      if (!moved) break;
      if (pass === 24) throw new Error("Those constraints cannot all be met at once.");
    }
  }
  // walls, doors, windows and rooms worked out again (before dimensions: a dimension snapped to a wall corner follows it)
  if (changed.size || removed.size) afterArchEdit(drawing, tx, changed, removed);
  // wires' ends follow the light fittings and points they join (7f)
  wiresFollow(drawing, tx);
  // door and window tags: their marks and places follow their doors and windows; a tag whose door is gone goes too
  tagsFollow(drawing, tx);
  // schedules (room, door, window, symbol tables) filled in again from what the edit changed (the levels and units too)
  schedulesFollow(drawing, tx, tx.otherChanges.some((c) => c.path === "levels" || c.path === "settings.units"));
  // associative dimensions follow the objects they were snapped to
  if (!changed.size && !removed.size) return;
  for (const id of doc.order) {
    const d = doc.entities[id];
    if (!d || d.type !== "dim" || !d.assoc) continue;
    const refs = Object.entries(d.assoc);
    if (!refs.some(([, r]) => changed.has(r.id) || removed.has(r.id))) continue;
    const next = { ...d, assoc: { ...d.assoc } };
    const moves = [];
    for (const [k, r] of refs) {
      const p = resolveRef(drawing, r);
      if (!p) { delete next.assoc[k]; continue; }                 // the object is gone or changed shape: no longer attached
      if (!G.samePoint(p, d[k], 1e-12)) { moves.push(G.sub(p, d[k])); next[k] = { ...p }; }
    }
    if (!Object.keys(next.assoc).length) delete next.assoc;
    // the whole dimension moved with its object (both points by the same amount): its line moves too
    if (moves.length === 2 && G.samePoint(moves[0], moves[1], 1e-9)) next.at = G.add(d.at, moves[0]);
    if (!moves.length && next.assoc && Object.keys(next.assoc).length === refs.length) continue;
    try { tx.update(next); } catch { /* a dimension that would become invalid (zero length) is left as it was */ }
  }
}
