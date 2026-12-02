// Mood Design Studio — named object groups (AutoCAD's GROUP).
// A group is a named set of objects kept in doc.groups: { [id]: { id, name, desc, unnamed, ids: [...] } }. With PICKSTYLE 1
// (the default), clicking or windowing any member selects the whole group. Groups only list object ids: erasing or exploding a
// member simply drops it (members are read through the drawing, so undo / redo never leave a group pointing at nothing).
export const MAX_GROUPS = 5000;
export const MAX_GROUP_NAME = 255;
const BAD = /[<>/\\":;?*|=`,]/;

export const groupsOf = (doc) => (doc.groups && typeof doc.groups === "object" ? Object.values(doc.groups).filter(Boolean) : []);
/** Members that still exist (in draw order). */
export function members(doc, g) {
  const want = new Set(g.ids || []);
  return doc.order.filter((id) => want.has(id) && doc.entities[id]);
}
/** Groups that still have at least one object. */
export const liveGroups = (doc) => groupsOf(doc).filter((g) => members(doc, g).length > 0);
export const groupByName = (doc, name) => liveGroups(doc).find((g) => g.name.toLowerCase() === String(name).trim().toLowerCase()) || null;
/** Every live group that object id belongs to. */
export const groupsWith = (doc, id) => liveGroups(doc).filter((g) => (g.ids || []).includes(id));

/** ids plus every member of the groups they belong to (PICKSTYLE 1). Keeps the order of `ids`, adds the rest after. */
export function expandGroups(doc, ids, editable = () => true) {
  if (!ids.length) return ids;
  const gs = liveGroups(doc);
  if (!gs.length) return ids;
  const out = [...ids], seen = new Set(ids);
  for (const g of gs) {
    if (!(g.ids || []).some((id) => seen.has(id))) continue;
    for (const id of members(doc, g)) if (!seen.has(id) && editable(doc.entities[id])) { seen.add(id); out.push(id); }
  }
  return out;
}

export function checkGroupName(doc, name, exceptId = null) {
  const n = String(name ?? "").trim();
  if (!n) return "A group needs a name.";
  if (n.length > MAX_GROUP_NAME) return `A group name can be up to ${MAX_GROUP_NAME} characters.`;
  if (BAD.test(n) || n.startsWith("*")) return `A group name cannot start with * or contain < > / \\ " : ; ? * | = \` or a comma.`;
  const other = groupByName(doc, n);
  if (other && other.id !== exceptId) return `A group named "${other.name}" already exists.`;
  return null;
}
/** Next free unnamed-group name: *A1, *A2 … (as AutoCAD names unnamed groups). */
export function anonymousName(doc) {
  const used = new Set(groupsOf(doc).map((g) => g.name.toUpperCase()));
  for (let i = 1; ; i++) if (!used.has(`*A${i}`)) return `*A${i}`;
}
export function newGroupId(doc) {
  const used = new Set(Object.keys(doc.groups || {}));
  for (let i = groupsOf(doc).length + 1; ; i++) if (!used.has(`G${i}`)) return `G${i}`;
}
/** A stored group is usable when it has an id, a name and a list of object ids. */
export function validGroup(g, id) {
  return !!g && typeof g === "object" && g.id === id && typeof g.name === "string" && g.name.trim().length > 0 && g.name.length <= MAX_GROUP_NAME
    && Array.isArray(g.ids) && g.ids.every((x) => typeof x === "string") && (g.desc === undefined || (typeof g.desc === "string" && g.desc.length <= 1000));
}
/** Repair doc.groups on load: bad entries are dropped (they hold no drawing data), members that no longer exist are removed. */
export function sanitizeGroups(groups, entities) {
  const out = {};
  if (!groups || typeof groups !== "object") return out;
  for (const [id, g] of Object.entries(groups)) {
    if (!validGroup(g, id)) continue;
    const ids = [...new Set(g.ids)].filter((x) => entities[x]);
    if (ids.length) out[id] = { ...g, ids };
  }
  return out;
}
