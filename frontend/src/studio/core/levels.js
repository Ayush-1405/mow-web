// Mood Design Studio — levels (storeys) and the floor / ceiling plan (Phase 7c; AutoCAD Architecture's levels and display).
//
//   doc.levels        [{ id, name, el (elevation of the level's floor, mm), h (floor-to-floor height, mm) }], lowest first
//   doc.currentLevel  the id of the level new objects go on
//   doc.levelShow     "current" (only the current level's objects are shown) | "all" (the other levels are shown faded, for
//                     reference: they cannot be selected or changed until their level is made current)
//   doc.planView      "floor" (floors shown, ceilings hidden) | "ceiling" (the reflected ceiling plan: ceilings shown, floors
//                     hidden)
//   entity.plan       "floor" | "ceiling": shown in that plan only (furniture, lighting fixtures; 7d); without it, in both.
//   entity.level      the id of the level it is on. Without one an object is on every level (a north arrow, a site
//                     boundary). With one level only, nothing needs a level.
//
// Levels come into play when a drawing has two or more. When the second is made, everything drawn so far is put on the
// first (in the same undo step), and from then on a new object goes on the current level. Walls join and rooms find their
// boundaries only on their own level. A level is deleted only when nothing is on it; when one level is left, objects lose
// their level again.

export const MAX_LEVELS = 200;
export const LEVEL_DEFAULT = Object.freeze({ name: "Ground", el: 0, h: 3000 });
const fin = (x) => typeof x === "number" && Number.isFinite(x);
const BAD_CHARS = /[<>/\\":;?*|,=`]/;
const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/** A level name: up to 255 characters, none of < > / \ " : ; ? * | , = `. Error or null. */
export function levelNameError(name) {
  const n = String(name ?? "").trim();
  if (!n) return "Give the level a name.";
  if (n.length > 255) return "A level name can have up to 255 characters.";
  if (BAD_CHARS.test(n)) return "A level name cannot contain < > / \\ \" : ; ? * | , = or `.";
  return null;
}
/** Why a list of levels cannot be saved as it is, or null. */
export function levelsError(list) {
  for (const [i, l] of list.entries()) {
    const e = levelNameError(l.name);
    if (e) return `Level ${i + 1}: ${e}`;
    if (!fin(l.el) || Math.abs(l.el) > 1e6) return `${l.name}: its elevation must be a number (up to 1 km).`;
    if (!fin(l.h) || !(l.h > 0) || l.h > 100000) return `${l.name}: its height must be greater than 0 (up to 100 m).`;
    if (list.some((x, j) => j !== i && same(x.name, l.name))) return `There are two levels named "${l.name}".`;
  }
  if (list.length > MAX_LEVELS) return `A drawing can have up to ${MAX_LEVELS} levels.`;
  return null;
}
/** The stored levels, repaired: bad entries dropped, ids and names unique, sorted by elevation. */
export function sanitizeLevels(list) {
  const out = [];
  for (const l of Array.isArray(list) ? list : []) {
    if (!l || typeof l.id !== "string" || !l.id || l.id.length > 64 || out.some((x) => x.id === l.id)) continue;
    const c = { id: l.id, name: String(l.name ?? "").trim().slice(0, 255), el: fin(l.el) ? l.el : 0, h: fin(l.h) && l.h > 0 ? l.h : LEVEL_DEFAULT.h };
    if (levelNameError(c.name) || out.some((x) => same(x.name, c.name)) || out.length >= MAX_LEVELS) continue;
    out.push(c);
  }
  return out.sort((a, b) => a.el - b.el);
}

export const levelsOf = (doc) => (Array.isArray(doc?.levels) ? doc.levels : []);
/** Levels are in play (two or more). */
export const levelsOn = (doc) => levelsOf(doc).length >= 2;
export const levelById = (doc, id) => levelsOf(doc).find((l) => l.id === id) || null;
export const levelByName = (doc, name) => levelsOf(doc).find((l) => same(l.name, name)) || null;
export const currentLevel = (doc) => (levelsOn(doc) ? levelById(doc, doc.currentLevel) || levelsOf(doc)[0] : null);
/** The level an object belongs to for joins and boundaries: its own when levels are in play, else "" (all one level). */
export const levelKey = (doc, e) => (levelsOn(doc) ? e?.level || "" : "");
/** The elevation an object's level starts at (0 when it has none). */
export const levelElevation = (doc, e) => (levelsOn(doc) && e?.level ? levelById(doc, e.level)?.el ?? 0 : 0);

/**
 * How an object is shown now: 0 hidden, 1 shown (and can be selected and changed), 2 faded (another level, shown for
 * reference only). Floors are hidden in the ceiling plan and ceilings in the floor plan.
 */
export function levelState(doc, e) {
  if (e.type === "floor" && doc.planView === "ceiling") return 0;
  if (e.type === "ceiling" && doc.planView !== "ceiling") return 0;
  // objects shown in one plan only (7d: furniture in the floor plan, lighting in the ceiling plan)
  if (e.plan === "floor" && doc.planView === "ceiling") return 0;
  if (e.plan === "ceiling" && doc.planView !== "ceiling") return 0;
  if (!e.level || !levelsOn(doc)) return 1;
  const cur = currentLevel(doc);
  if (!cur || e.level === cur.id) return 1;
  return doc.levelShow === "all" ? 2 : 0;
}

let seq = 0;
const newId = (list) => { let id; do { seq += 1; id = `lv${Date.now().toString(36)}${seq.toString(36)}`; } while (list.some((l) => l.id === id)); return id; };
/** A new level above the top one: its elevation is the top's plus its height. */
export function nextLevel(list) {
  const top = [...list].sort((a, b) => a.el - b.el).pop();
  const names = new Set(list.map((l) => l.name.toLowerCase()));
  let n = list.length, name;
  do { name = n === 0 ? LEVEL_DEFAULT.name : `Level ${n}`; n += 1; } while (names.has(name.toLowerCase()));
  return { id: newId(list), name, el: top ? top.el + top.h : 0, h: top ? top.h : LEVEL_DEFAULT.h };
}
/** The levels the Levels dialog starts from: the drawing's, or one Ground level when it has none. */
export function levelsForEdit(doc) {
  const list = levelsOf(doc).map((l) => ({ ...l }));
  return list.length ? list : [{ id: newId([]), ...LEVEL_DEFAULT }];
}
/** How many objects are on each level: Map(id → count). */
export function levelUse(doc) {
  const m = new Map();
  for (const id of doc.order) { const e = doc.entities[id]; if (e?.level) m.set(e.level, (m.get(e.level) || 0) + 1); }
  return m;
}

/**
 * Save the levels from the Levels dialog (one undo step). list: [{ id, name, el, h }]; current: the id to make current.
 * Going from one level to two puts everything without a level on the first; a level that is removed must be empty; with one
 * level left, objects lose their level. Error or null.
 */
export function saveLevels(drawing, list, current, show) {
  const doc = drawing.doc;
  const clean = list.map((l) => ({ id: String(l.id), name: String(l.name ?? "").trim(), el: Number(l.el), h: Number(l.h) }));
  const bad = levelsError(clean);
  if (bad) return bad;
  if (!clean.length) return "A drawing keeps at least one level.";
  const sorted = [...clean].sort((a, b) => a.el - b.el);
  const use = levelUse(doc);
  const gone = levelsOf(doc).filter((l) => !sorted.some((x) => x.id === l.id));
  for (const l of gone) if (use.get(l.id)) return `${l.name} has ${use.get(l.id)} object${use.get(l.id) === 1 ? "" : "s"} on it: move them to another level first.`;
  const cur = sorted.find((l) => l.id === current) || sorted[0];
  const wasOn = levelsOn(doc), nowOn = sorted.length >= 2;
  const first = sorted.find((l) => levelsOf(doc).some((x) => x.id === l.id)) || clean[0];
  const moved = new Set(sorted.filter((l) => { const o = levelById(doc, l.id); return o && o.el !== l.el; }).map((l) => l.id));
  drawing.transact("Levels", (tx) => {
    tx.set("levels", sorted);
    tx.set("currentLevel", cur.id);
    if (show && show !== (doc.levelShow || "current")) tx.set("levelShow", show);
    if (!wasOn && nowOn) {
      // the drawing gets its second level: what is drawn so far goes on the first (existing) level
      for (const id of [...doc.order]) { const e = doc.entities[id]; if (e && !e.level) tx.update({ ...e, level: first.id }); }
    } else if (wasOn && !nowOn) {
      // one level left: objects lose their level
      for (const id of [...doc.order]) { const e = doc.entities[id]; if (e?.level) { const { level: _l, ...rest } = e; tx.update(rest); } }
    }
    // floors whose level moved up or down show their new finished floor level
    if (moved.size) for (const id of [...doc.order]) { const e = doc.entities[id]; if (e?.type === "floor" && moved.has(e.level)) tx.update({ ...e }); }
  });
  return null;
}
/** Make a level current (by id). Error or null. */
export function setCurrentLevel(drawing, id) {
  const doc = drawing.doc;
  if (!levelById(doc, id)) return "There is no such level.";
  if (doc.currentLevel === id) return null;
  drawing.transact("Current level", (tx) => tx.set("currentLevel", id));
  return null;
}
/** Show only the current level's objects, or the others faded too. */
export function setLevelShow(drawing, show) {
  if (!["current", "all"].includes(show) || (drawing.doc.levelShow || "current") === show) return;
  drawing.transact("Show levels", (tx) => tx.set("levelShow", show));
}
/** The floor plan or the reflected ceiling plan. */
export function setPlanView(drawing, view) {
  if (!["floor", "ceiling"].includes(view) || (drawing.doc.planView || "floor") === view) return;
  drawing.transact(view === "ceiling" ? "Ceiling plan" : "Floor plan", (tx) => tx.set("planView", view));
}
