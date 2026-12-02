// Mood Design Studio — what AutoCAD's Layer Properties Manager does to a drawing's layers: AutoCAD colour names and
// numbers, the filters (All, All Used Layers, Invert filter), the search (wildcards), sorting by a column, New Layer (a
// copy of the selected one, named Layer1, Layer2…), Delete Layer (never 0, Defpoints, the current layer or a layer with
// objects), Rename (AutoCAD's name rules; 0 keeps its name), Set Current (never a frozen layer), and one property changed on
// several layers at once (never freezing the current layer). Each change is one transaction (one Ctrl+Z).
import { aciHex } from "../io/acad.js";
import { colourCodes } from "../io/dxfExport.js";
import { layerNameError } from "./document.js";

export const ACI_NAMES = Object.freeze({ 1: "red", 2: "yellow", 3: "green", 4: "cyan", 5: "blue", 6: "magenta", 7: "white" });
const same = (a, b) => String(a).toUpperCase() === String(b).toUpperCase();

/** How AutoCAD names a colour: red … white, an index number (8, 253), or r,g,b for a true colour. */
export function colorLabel(hex) {
  const c = colourCodes(hex);
  if (c.true !== null) return `${(c.true >> 16) & 255},${(c.true >> 8) & 255},${c.true & 255}`;
  return ACI_NAMES[c.aci] || String(c.aci);
}
/** A colour as typed in the Select Color dialog: a name, an index 1 to 255, r,g,b or #rrggbb. Returns #rrggbb or null. */
export function parseColor(text) {
  const t = String(text ?? "").trim().toLowerCase();
  const byName = Object.entries(ACI_NAMES).find(([, n]) => n === t);
  if (byName) return aciHex(Number(byName[0]));
  if (/^\d{1,3}$/.test(t) && +t >= 1 && +t <= 255) return aciHex(+t);
  const rgb = /^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/.exec(t);
  if (rgb && rgb.slice(1).every((x) => +x <= 255)) return `#${rgb.slice(1).map((x) => (+x).toString(16).padStart(2, "0")).join("")}`;
  if (/^#[0-9a-f]{6}$/.test(t)) return t;
  return null;
}

/** Objects on each layer (layer id → count), the drawing's and those inside block definitions. */
export function layerUse(doc) {
  const m = new Map();
  for (const id of doc.order || []) { const e = doc.entities[id]; if (e) m.set(e.layer, (m.get(e.layer) || 0) + 1); }
  for (const b of Object.values(doc.blocks || {})) for (const e of b?.ents || []) if (e?.layer) m.set(e.layer, (m.get(e.layer) || 0) + 1);
  return m;
}
/** AutoCAD's search: * and ? as wildcards over the whole name; plain text finds names that contain it. Any letter case. */
export function matchLayerName(name, pattern) {
  const p = String(pattern ?? "").trim();
  if (!p) return true;
  if (!/[*?]/.test(p)) return String(name).toLowerCase().includes(p.toLowerCase());
  const re = new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i");
  return re.test(name);
}
const naturalCmp = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
/** The value a column sorts by. */
const sortValue = {
  status: (l, doc, use) => (doc.currentLayer === l.id ? 0 : use.get(l.id) ? 1 : 2), name: (l) => l.name, on: (l) => (l.visible ? 0 : 1),
  freeze: (l) => (l.frozen ? 1 : 0), lock: (l) => (l.locked ? 1 : 0), plot: (l) => (l.plot === false ? 1 : 0), color: (l) => colorLabel(l.color),
  linetype: (l) => l.linetype, lineweight: (l) => l.lineweight ?? 0.25, desc: (l) => l.desc || "",
};
/**
 * The layers the list shows: filter "all" | "used" (objects on it, or current), invert, search; sorted by a column
 * (sort = { key, desc }). Layer 0 comes first when sorting by name, as AutoCAD.
 */
export function layerRows(doc, { filter = "all", invert = false, search = "", sort = { key: "name", desc: false } } = {}) {
  const use = layerUse(doc);
  const inFilter = (l) => (filter === "used" ? (use.get(l.id) || 0) > 0 || doc.currentLayer === l.id : true);
  const rows = doc.layers.filter((l) => (invert ? !inFilter(l) : inFilter(l)) && matchLayerName(l.name, search));
  const val = sortValue[sort?.key] || sortValue.name;
  rows.sort((a, b) => {
    if (sort?.key === "name" || !sort?.key) { if (a.name === "0") return -1; if (b.name === "0") return 1; }
    return naturalCmp(val(a, doc, use), val(b, doc, use)) || naturalCmp(a.name, b.name);
  });
  return sort?.desc ? rows.reverse() : rows;                 // descending: the whole order turned round (0 last)
}

/** The next free "LayerN" name. */
export function newLayerName(doc) {
  let n = 1;
  while (doc.layers.some((l) => same(l.name, `Layer${n}`))) n++;
  return `Layer${n}`;
}
/** New Layer: a copy of `fromId`'s properties (the selected layer; else the current one) under the next LayerN name. Returns its id. */
export function addLayer(drawing, fromId = null, name = null) {
  const doc = drawing.doc;
  const from = drawing.layer(fromId) || drawing.layer(doc.currentLayer) || doc.layers[0];
  const nn = name ?? newLayerName(doc);
  const err = layerNameError(nn);
  if (err) throw new Error(err);
  const id = drawing.newLayerId();
  const { id: _i, name: _n, desc: _d, ...props } = from;
  drawing.transact("New layer", (tx) => tx.addLayer({ ...props, id, name: nn.trim() }));
  return id;
}
/** Why a layer cannot be deleted (AutoCAD's rules), or null. */
export function deleteBlocker(drawing, id, use = layerUse(drawing.doc)) {
  const l = drawing.layer(id);
  if (!l) return "it no longer exists";
  if (l.name === "0") return "layer 0 cannot be deleted";
  if (same(l.name, "Defpoints")) return "Defpoints cannot be deleted";
  if (drawing.doc.currentLayer === id) return "it is the current layer";
  if (use.get(id)) return `it has ${use.get(id)} object${use.get(id) === 1 ? "" : "s"}`;
  return null;
}
/** Delete Layer: the layers that can go are deleted (one undo step); the others are kept with the reason. */
export function deleteLayers(drawing, ids) {
  const use = layerUse(drawing.doc);
  const kept = [], gone = [];
  for (const id of ids) { const why = deleteBlocker(drawing, id, use); if (why) kept.push({ name: drawing.layer(id)?.name ?? id, why }); else gone.push(id); }
  const names = gone.map((id) => drawing.layer(id).name);
  if (gone.length) drawing.transact(gone.length === 1 ? "Delete layer" : "Delete layers", (tx) => { for (const id of gone) tx.removeLayer(id); });
  return { deleted: names, kept };
}
/** Rename a layer (AutoCAD's name rules; layer 0 keeps its name; names are unique in any letter case). */
export function renameLayer(drawing, id, name) {
  const l = drawing.layer(id);
  if (!l) throw new Error("That layer no longer exists.");
  const nn = String(name ?? "").trim();
  if (nn === l.name) return;
  if (l.name === "0") throw new Error("Layer 0 cannot be renamed.");
  const err = layerNameError(nn);
  if (err) throw new Error(err);
  const other = drawing.layerByName(nn);
  if (other && other.id !== id) throw new Error(`A layer named "${other.name}" already exists.`);
  drawing.transact("Rename layer", (tx) => tx.updateLayer({ ...l, name: nn }));
}
/** Set Current (never a frozen layer: AutoCAD says it cannot be current). */
export function setCurrentLayer(drawing, id) {
  const l = drawing.layer(id);
  if (!l) throw new Error("That layer no longer exists.");
  if (l.frozen) throw new Error(`Cannot set a frozen layer current (${l.name}).`);
  if (drawing.doc.currentLayer === id) return;
  drawing.transact("Set current layer", (tx) => tx.set("currentLayer", id));
}
/**
 * One property for several layers (a click on a selected row changes every selected layer, as AutoCAD): patch of
 * visible, frozen, locked, plot, color, linetype, lineweight, desc. The current layer is never frozen (it is skipped and
 * reported). Returns { changed, skipped: [{ name, why }] }.
 */
export function setLayerProps(drawing, ids, patch) {
  const skipped = [], todo = [];
  for (const id of ids) {
    const l = drawing.layer(id);
    if (!l) continue;
    if (patch.frozen && drawing.doc.currentLayer === id) { skipped.push({ name: l.name, why: "the current layer cannot be frozen" }); continue; }
    const next = { ...l, ...patch };
    if (next.desc === "" || next.desc === undefined) delete next.desc;
    if (!next.frozen) delete next.frozen;
    if (JSON.stringify(next) !== JSON.stringify(l)) todo.push(next);
  }
  if (todo.length) drawing.transact(todo.length === 1 ? "Layer" : "Layers", (tx) => { for (const l of todo) tx.updateLayer(l); });
  return { changed: todo.length, skipped };
}
