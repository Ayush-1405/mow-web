// Mood Design Studio — wall styles and materials (Phase 7b; AutoCAD Architecture's WALLSTYLE and MATERIALS).
//
//   material   { name, cat (category), pattern ("none" or a hatch pattern for its cut face in plan), scale (that pattern's
//                scale), color (#rrggbb: its colour, used for 3D and rendering) }
//   wall style { name, use: external | internal, comps: [{ material, t (thickness mm) }] (from the wall's left face to its
//                right face, looking from its start to its end) }
// The drawing keeps its lists in doc.materials and doc.wallStyles; a drawing that has none uses the defaults below until one
// is changed. A wall with a style takes its thickness from it (the components' total) and draws each component with its
// material's hatch and a line between components. Renaming a style or a material renames it wherever it is used; one in
// use cannot be deleted.
import { PATTERNS } from "./hatch.js";

export const MAX_MATERIALS = 1000;
export const MAX_WALL_STYLES = 500;
export const MAX_COMPONENTS = 20;
export const MATERIAL_CATEGORIES = ["Masonry", "Concrete", "Plaster", "Board", "Insulation", "Stone", "Flooring", "Ceiling", "Wood", "Glass", "Metal", "Finish", "Other"];
export const WALL_USES = ["external", "internal"];

/** The materials a new drawing starts with: common Indian interior and building materials (the office can change them). */
export const DEFAULT_MATERIALS = Object.freeze([
  { name: "Brick", cat: "Masonry", pattern: "ANSI31", scale: 20, color: "#b5651d" },
  { name: "AAC block", cat: "Masonry", pattern: "ANSI37", scale: 20, color: "#d8d6cf" },
  { name: "Concrete (RCC)", cat: "Concrete", pattern: "ANSI32", scale: 20, color: "#9e9e9e" },
  { name: "Cement plaster", cat: "Plaster", pattern: "none", scale: 1, color: "#cfc8b8" },
  { name: "Gypsum plaster", cat: "Plaster", pattern: "none", scale: 1, color: "#efece4" },
  { name: "Gypsum board", cat: "Board", pattern: "none", scale: 1, color: "#f3f2ee" },
  { name: "Plywood", cat: "Wood", pattern: "LINE", scale: 5, color: "#c49a6c" },
  { name: "Mineral wool", cat: "Insulation", pattern: "ANSI37", scale: 10, color: "#e6d8a6" },
  { name: "Stone", cat: "Stone", pattern: "ANSI32", scale: 30, color: "#a39e93" },
  { name: "Vitrified tile 600 × 600", cat: "Flooring", pattern: "TILE", scale: 1, color: "#e7e2d9" },
  { name: "Marble", cat: "Flooring", pattern: "none", scale: 1, color: "#f1eee8" },
  { name: "Wooden flooring", cat: "Flooring", pattern: "PLANK", scale: 1, color: "#a0703c" },
  { name: "Gypsum false ceiling", cat: "Ceiling", pattern: "none", scale: 1, color: "#fafafa" },
  { name: "Glass", cat: "Glass", pattern: "none", scale: 1, color: "#cfe8f3" },
  { name: "Mild steel", cat: "Metal", pattern: "ANSI32", scale: 5, color: "#6e7074" },
  { name: "Paint (emulsion)", cat: "Finish", pattern: "none", scale: 1, color: "#f5f3ee" },
]);
/** The wall styles a new drawing starts with: walls as built here, plaster both sides (the office can change them). */
export const DEFAULT_WALL_STYLES = Object.freeze([
  { name: "Brick 230 plastered", use: "external", comps: [{ material: "Cement plaster", t: 12 }, { material: "Brick", t: 230 }, { material: "Cement plaster", t: 12 }] },
  { name: "Brick 115 plastered", use: "internal", comps: [{ material: "Cement plaster", t: 12 }, { material: "Brick", t: 115 }, { material: "Cement plaster", t: 12 }] },
  { name: "AAC 200 plastered", use: "external", comps: [{ material: "Cement plaster", t: 12 }, { material: "AAC block", t: 200 }, { material: "Gypsum plaster", t: 12 }] },
  { name: "AAC 100 partition", use: "internal", comps: [{ material: "Gypsum plaster", t: 12 }, { material: "AAC block", t: 100 }, { material: "Gypsum plaster", t: 12 }] },
  { name: "Gypsum partition 100", use: "internal", comps: [{ material: "Gypsum board", t: 12.5 }, { material: "Mineral wool", t: 75 }, { material: "Gypsum board", t: 12.5 }] },
  { name: "RCC 150", use: "external", comps: [{ material: "Concrete (RCC)", t: 150 }] },
]);

const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
const fin = (x) => typeof x === "number" && Number.isFinite(x);
const BAD_CHARS = /[<>/\\":;?*|,=`]/;
/** A style or material name: as AutoCAD's names, up to 255 characters, none of < > / \ " : ; ? * | , = `. Error or null. */
export function nameError(name, what = "name") {
  const n = String(name ?? "").trim();
  if (!n) return `Give it a ${what}.`;
  if (n.length > 255) return `A ${what} can have up to 255 characters.`;
  if (BAD_CHARS.test(n)) return `A ${what} cannot contain < > / \\ " : ; ? * | , = or \`.`;
  return null;
}
const isColor = (c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);
const patternOk = (p) => p === "none" || Object.prototype.hasOwnProperty.call(PATTERNS, p);

export function cleanMaterial(m) {
  return { name: String(m?.name ?? "").trim().slice(0, 255), cat: MATERIAL_CATEGORIES.includes(m?.cat) ? m.cat : "Other",
    pattern: patternOk(m?.pattern) ? m.pattern : "none", scale: fin(m?.scale) && m.scale > 0 && m.scale <= 10000 ? m.scale : 1,
    color: isColor(m?.color) ? m.color.toLowerCase() : "#c0c0c0" };
}
export function cleanWallStyle(s) {
  const comps = (Array.isArray(s?.comps) ? s.comps : []).slice(0, MAX_COMPONENTS)
    .map((c) => ({ material: String(c?.material ?? "").trim().slice(0, 255), t: fin(c?.t) ? c.t : 0 }));
  return { name: String(s?.name ?? "").trim().slice(0, 255), use: WALL_USES.includes(s?.use) ? s.use : "internal", comps };
}
/** Why a material cannot be saved as it is, or null. */
export function materialError(m) {
  return nameError(m.name, "material name") || (!(m.scale > 0 && m.scale <= 10000) ? "The hatch scale must be greater than 0." : null);
}
/** Why a wall style cannot be saved as it is, or null. */
export function wallStyleError(s, materials) {
  const e = nameError(s.name, "style name");
  if (e) return e;
  if (!s.comps.length) return "A wall style needs at least one component.";
  for (const [i, c] of s.comps.entries()) {
    if (!(c.t > 0 && c.t <= 5000)) return `Component ${i + 1}: its thickness must be greater than 0 (up to 5000 mm).`;
    if (!materials.some((m) => same(m.name, c.material))) return `Component ${i + 1}: there is no material "${c.material}".`;
  }
  const T = styleThickness(s);
  if (!(T > 0 && T <= 10000)) return "The wall would be more than 10 m thick.";
  return null;
}

/** The drawing's materials (the defaults when it has none of its own); bad entries dropped, names unique. */
export function sanitizeMaterials(list) {
  const out = [];
  for (const m of Array.isArray(list) ? list : []) {
    const c = cleanMaterial(m);
    if (!nameError(c.name) && !out.some((x) => same(x.name, c.name)) && out.length < MAX_MATERIALS) out.push(c);
  }
  return out;
}
export function sanitizeWallStyles(list) {
  const out = [];
  for (const s of Array.isArray(list) ? list : []) {
    const c = cleanWallStyle(s);
    if (!nameError(c.name) && c.comps.length && c.comps.every((k) => k.t > 0 && k.t <= 5000 && k.material) && !out.some((x) => same(x.name, c.name)) && out.length < MAX_WALL_STYLES) out.push(c);
  }
  return out;
}
export const materialsOf = (doc) => (Array.isArray(doc?.materials) ? doc.materials : DEFAULT_MATERIALS.map((m) => ({ ...m })));
export const wallStylesOf = (doc) => (Array.isArray(doc?.wallStyles) ? doc.wallStyles : DEFAULT_WALL_STYLES.map((s) => ({ ...s, comps: s.comps.map((c) => ({ ...c })) })));
export const materialOf = (doc, name) => materialsOf(doc).find((m) => same(m.name, name)) || null;
export const wallStyleOf = (doc, name) => (name ? wallStylesOf(doc).find((s) => same(s.name, name)) || null : null);
export const styleThickness = (s) => Math.round(s.comps.reduce((t, c) => t + c.t, 0) * 1e6) / 1e6;

const walls = (doc) => doc.order.map((id) => doc.entities[id]).filter((e) => e?.type === "wall");
/** Where a wall style is used: { walls } (a count). */
export const wallStyleUse = (doc, name) => ({ walls: walls(doc).filter((w) => same(w.style, name)).length });
const surfaces = (doc) => doc.order.map((id) => doc.entities[id]).filter((e) => e?.type === "floor" || e?.type === "ceiling");
/** A floor's finish or a ceiling's material. */
const surfaceMaterial = (e) => (e.type === "floor" ? e.finish : e.material);
/**
 * Where a material is used: { styles: [names], walls: count (walls with no style that name it), floors: count (their finish),
 * ceilings: count }.
 */
export function materialUse(doc, name) {
  const sf = surfaces(doc).filter((e) => same(surfaceMaterial(e), name));
  return { styles: wallStylesOf(doc).filter((s) => s.comps.some((c) => same(c.material, name))).map((s) => s.name),
    walls: walls(doc).filter((w) => !w.style && same(w.material, name)).length,
    floors: sf.filter((e) => e.type === "floor").length, ceilings: sf.filter((e) => e.type === "ceiling").length };
}

/**
 * The components a wall draws: [{ o0, o1, material, pattern, scale }] from its left face to its right face (offsets from its
 * centre line, + to the left), or null when it has no style (or its style is gone). A wall whose thickness differs from its
 * style's (scaled with SCALE) has its components scaled to fit.
 */
export function wallComps(doc, wall) {
  const st = wallStyleOf(doc, wall.style);
  if (!st || !st.comps.length) return null;
  const T = styleThickness(st);
  if (!(T > 0)) return null;
  const k = wall.t / T, list = wall.flip ? [...st.comps].reverse() : st.comps;
  let o = wall.t / 2;
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  return list.map((c) => {
    const m = materialOf(doc, c.material);
    const o0 = o; o -= c.t * k;
    return { o0: r6(o0), o1: r6(o), material: c.material, pattern: m?.pattern || "none", scale: m?.scale || 1 };
  });
}

/** Walls drawn again in this edit (their style or a material they draw changed): an unchanged update, so they are worked out again. */
function touchWalls(tx, doc, pick) {
  for (const w of walls(doc)) if (pick(w)) tx.update({ ...doc.entities[w.id] });
}

/** Save a material (new when oldName is null). Renaming renames it in the styles and walls that use it. Error or null. */
export function saveMaterial(drawing, oldName, material) {
  const doc = drawing.doc;
  const m = cleanMaterial(material);
  const bad = materialError(m);
  if (bad) return bad;
  const list = materialsOf(doc).map((x) => ({ ...x }));
  const at = oldName ? list.findIndex((x) => same(x.name, oldName)) : -1;
  if (oldName && at < 0) return `There is no material "${oldName}".`;
  if (list.some((x, i) => i !== at && same(x.name, m.name))) return `A material named "${m.name}" already exists.`;
  if (!oldName && list.length >= MAX_MATERIALS) return `A drawing can hold up to ${MAX_MATERIALS} materials.`;
  const renamed = oldName && oldName !== m.name;
  drawing.transact(oldName ? (renamed ? "Rename material" : "Material") : "New material", (tx) => {
    if (at >= 0) list[at] = m; else list.push(m);
    tx.set("materials", list);
    const styles = wallStylesOf(doc);
    const usedBy = new Set(styles.filter((s) => s.comps.some((c) => same(c.material, oldName))).map((s) => s.name.toLowerCase()));
    if (renamed) {
      tx.set("wallStyles", styles.map((s) => ({ ...s, comps: s.comps.map((c) => (same(c.material, oldName) ? { ...c, material: m.name } : c)) })));
      for (const w of walls(doc)) if (!w.style && same(w.material, oldName)) tx.update({ ...w, material: m.name });
    }
    if (oldName) touchWalls(tx, doc, (w) => w.style && usedBy.has(String(w.style).toLowerCase()));
    // floors and ceilings in this material: renamed, and drawn again with its pattern
    if (oldName) for (const e of surfaces(doc)) if (same(surfaceMaterial(e), oldName)) tx.update(e.type === "floor" ? { ...e, finish: m.name } : { ...e, material: m.name });
  });
  return null;
}
export function deleteMaterial(drawing, name) {
  const doc = drawing.doc;
  const list = materialsOf(doc);
  if (!list.some((x) => same(x.name, name))) return `There is no material "${name}".`;
  const u = materialUse(doc, name);
  if (u.styles.length) return `"${name}" is used by the wall style${u.styles.length === 1 ? "" : "s"} ${u.styles.join(", ")}.`;
  if (u.walls) return `"${name}" is the material of ${u.walls} wall${u.walls === 1 ? "" : "s"}.`;
  if (u.floors) return `"${name}" is the finish of ${u.floors} floor${u.floors === 1 ? "" : "s"}.`;
  if (u.ceilings) return `"${name}" is the material of ${u.ceilings} ceiling${u.ceilings === 1 ? "" : "s"}.`;
  drawing.transact("Delete material", (tx) => tx.set("materials", list.filter((x) => !same(x.name, name)).map((x) => ({ ...x }))));
  return null;
}

/** Save a wall style (new when oldName is null). Its walls take its new thickness; renaming renames it on them. Error or null. */
export function saveWallStyle(drawing, oldName, style) {
  const doc = drawing.doc;
  const s = cleanWallStyle(style);
  const bad = wallStyleError(s, materialsOf(doc));
  if (bad) return bad;
  const list = wallStylesOf(doc).map((x) => ({ ...x }));
  const at = oldName ? list.findIndex((x) => same(x.name, oldName)) : -1;
  if (oldName && at < 0) return `There is no wall style "${oldName}".`;
  if (list.some((x, i) => i !== at && same(x.name, s.name))) return `A wall style named "${s.name}" already exists.`;
  if (!oldName && list.length >= MAX_WALL_STYLES) return `A drawing can hold up to ${MAX_WALL_STYLES} wall styles.`;
  const T = styleThickness(s);
  drawing.transact(oldName ? (oldName !== s.name ? "Rename wall style" : "Wall style") : "New wall style", (tx) => {
    if (at >= 0) list[at] = s; else list.push(s);
    tx.set("wallStyles", list);
    if (oldName) for (const w of walls(doc)) if (same(w.style, oldName)) tx.update({ ...w, style: s.name, t: T });
  });
  return null;
}
export function deleteWallStyle(drawing, name) {
  const doc = drawing.doc;
  const list = wallStylesOf(doc);
  if (!list.some((x) => same(x.name, name))) return `There is no wall style "${name}".`;
  const u = wallStyleUse(doc, name);
  if (u.walls) return `"${name}" is used by ${u.walls} wall${u.walls === 1 ? "" : "s"}.`;
  drawing.transact("Delete wall style", (tx) => tx.set("wallStyles", list.filter((x) => !same(x.name, name)).map((x) => ({ ...x }))));
  return null;
}
/** A wall given a style takes its thickness; "" (Standard) keeps its thickness and drops the style. */
export function styledWall(doc, wall, name) {
  if (!name) { const { style: _s, flip: _f, ...rest } = wall; return rest; }
  const st = wallStyleOf(doc, name);
  if (!st) return null;
  return { ...wall, style: st.name, t: styleThickness(st) };
}
