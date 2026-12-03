// Mood Design Studio — door and window marks and tags (Phase 7; AutoCAD Architecture's door and window tags).
//
// Marks: every door type (style, width, height) and window type (style, width, height, sill) gets a mark, D1, D2 … and
// W1, W2 …, numbered in the order the door and window schedules list them (widest first). A door or window can be given
// its own mark (opening.mark, Properties); the automatic numbers then skip the marks given by hand. The schedules show the
// marks, so a tag on the plan reads against its schedule row.
//
// A tag  { kind: door|window, of (the door's or window's id), p (where the tag is drawn), d (p less the opening's centre),
//          value (its mark, as shown), h (text height) }
// is drawn as its mark in a circle (doors) or a hexagon (windows). Inside every edit (core/depend.js afterEdit) each tag is
// brought up to date: its mark; where it is (when its door moves, the tag moves with it, keeping its offset; when the tag
// itself is moved, the new offset is kept); a tag whose door or window is gone goes too. So all of it is one undo step.
import * as G from "./geom.js";
import { levelKey } from "./levels.js";
import { roomAt } from "./archupdate.js";

export const TAG_KINDS = ["door", "window"];
export const TAG_DEFAULTS = Object.freeze({ h: 150 });
const PREFIX = { door: "D", window: "W" };
const STYLE_ORDER = { door: ["single", "double", "sliding"], window: ["casement", "sliding", "fixed"] };
/** A mark given by hand: trimmed, at most 16 characters; "" = automatic. */
export const cleanMark = (s) => String(s ?? "").trim().slice(0, 16);
const typeKey = (o) => [o.style, o.w, o.h, o.kind === "window" ? o.sill || 0 : ""].join("|");
const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });

/** Every door's and window's mark: Map(id → mark). */
export function openingMarks(doc) {
  const out = new Map();
  for (const kind of TAG_KINDS) {
    const list = doc.order.map((id) => doc.entities[id]).filter((e) => e?.type === "opening" && e.kind === kind);
    const used = new Set(list.map((o) => cleanMark(o.mark).toUpperCase()).filter(Boolean));
    const types = new Map();
    for (const o of list) {
      const m = cleanMark(o.mark);
      if (m) { out.set(o.id, m); continue; }
      const k = typeKey(o);
      if (!types.has(k)) types.set(k, { o, ids: [] });
      types.get(k).ids.push(o.id);
    }
    const order = STYLE_ORDER[kind];
    const sorted = [...types.values()].sort((a, b) => b.o.w - a.o.w || b.o.h - a.o.h || order.indexOf(a.o.style) - order.indexOf(b.o.style) || (a.o.sill || 0) - (b.o.sill || 0));
    let n = 0;
    for (const t of sorted) {
      let m;
      do { n++; m = `${PREFIX[kind]}${n}`; } while (used.has(m.toUpperCase()));
      for (const id of t.ids) out.set(id, m);
    }
  }
  return out;
}
/** One opening's mark ("" for a plain opening). */
export const markOf = (doc, o) => (o && TAG_KINDS.includes(o.kind) ? openingMarks(doc).get(o.id) || "" : "");
/** Marks sorted as a schedule lists them (natural order: D2 before D10). */
export const byMark = (a, b) => natural(a, b);

/**
 * Where a new tag goes when none is picked: a door's in its swing, on the face it opens to, half its width out; a
 * window's on the side a room is (else the wall's left face), clear of the wall. The opening's centre if it has no geometry.
 */
export function autoSpot(doc, o, h = TAG_DEFAULTS.h) {
  const g = o.geom;
  if (!g) return null;
  if (o.kind === "door") {
    const side = o.side === -1 ? -1 : 1;
    const out = o.style === "sliding" ? g.ht + 2 * h : g.ht + Math.max(o.w * 0.45, 2 * h);
    return G.add(g.o, G.mul(g.n, side * out));
  }
  const out = g.ht + 2 * h;
  const key = levelKey(doc, o);
  const left = G.add(g.o, G.mul(g.n, out)), right = G.add(g.o, G.mul(g.n, -out));
  return roomAt(doc, left, key) || !roomAt(doc, right, key) ? left : right;
}

/** A new tag for an opening (not yet in the drawing), at p (or its automatic place). */
export function newTag(doc, o, { p, h = TAG_DEFAULTS.h } = {}) {
  const at = p || autoSpot(doc, o, h);
  if (!at || !o.geom) return null;
  return { type: "tag", kind: o.kind, of: o.id, p: { x: at.x, y: at.y }, d: G.sub(at, o.geom.o), value: markOf(doc, o) || "?", h, ...(o.level ? { level: o.level } : {}) };
}

/** Tags of an opening. */
export const tagsOf = (doc, id) => doc.order.map((k) => doc.entities[k]).filter((e) => e?.type === "tag" && e.of === id);

const WATCH = new Set(["opening", "wall", "tag"]);
const typeIn = (tx, id) => { const c = tx.ent.get(id); return (c?.after || c?.before)?.type; };
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const rp = (p) => ({ x: r6(p.x), y: r6(p.y) });
/**
 * Inside an edit: every tag brought up to date (mark, place), and tags whose door or window is gone removed. Runs when the
 * edit changed a door, window, wall or tag.
 */
export function tagsFollow(drawing, tx) {
  if (![...tx.ent.keys()].some((id) => WATCH.has(typeIn(tx, id)))) return;
  const doc = drawing.doc;
  const tags = doc.order.map((id) => doc.entities[id]).filter((e) => e?.type === "tag");
  if (!tags.length) return;
  const marks = openingMarks(doc);
  for (const t of tags) {
    const o = doc.entities[t.of];
    if (!o || o.type !== "opening" || o.kind !== t.kind || !o.geom) { tx.remove(t.id); continue; }
    const c = tx.ent.get(t.id);
    const moved = !!c?.after;                       // the tag itself was added or changed in this edit: keep where it is now
    const p = moved ? t.p : G.add(o.geom.o, t.d);
    const d = moved ? G.sub(t.p, o.geom.o) : t.d;
    const next = { ...t, p: rp(p), d: rp(d), value: marks.get(o.id) || "?", ...(o.level ? { level: o.level } : {}) };
    if (!o.level && next.level) delete next.level;
    if (JSON.stringify(next) !== JSON.stringify(t)) tx.update(next);
  }
}
