// Mood Design Studio — the canonical drawing document, transactions and undo/redo.
// Every change (from a ribbon button, the command line, a grip drag or the properties panel) goes through
// Drawing.transact(), which records exact before/after copies so undo/redo restore precisely what was there.
import * as E from "./entities.js";
import { afterEdit } from "./depend.js";
import { bboxUnion } from "./geom.js";
import { DEFAULT_UNIT_SETTINGS } from "./units.js";
import { sanitizeLayouts } from "./layout.js";
import { STANDARD, sanitizeTextStyles } from "./textstyle.js";
import { currentProps } from "./sysvars.js";
import { sanitizeGroups } from "./groups.js";
import { sanitizeDimStyles } from "./dimstyles.js";
import { sanitizeMaterials, sanitizeWallStyles } from "./archstyles.js";
import { sanitizeLevels, levelState, levelsOn, currentLevel, levelById } from "./levels.js";

export const SCHEMA = "mds-1";
export const MAX_ENTITIES = 200000;
const MAX_HISTORY = 300;

// Company layer template (editable per drawing). Colours are plot-friendly on white and dark canvases.
export const LAYER_TEMPLATE = [
  ["0", "#000000"], ["WALL", "#000000"], ["DOOR", "#b45309"], ["WINDOW", "#0284c7"], ["FURNITURE", "#7c3aed"],
  ["DIM", "#dc2626"], ["TEXT", "#000000"], ["ELECTRICAL", "#ca8a04"], ["CEILING", "#0891b2"], ["PLUMBING", "#2563eb"],
  ["FLOORING", "#65a30d"], ["ELEVATION", "#000000"], ["SECTION", "#be185d"], ["HATCH", "#6b7280"], ["TITLE_BLOCK", "#000000"],
];

/** A layer is shown (drawn, selectable, snapped to, plotted when it plots) when it is on and not frozen. */
export const layerShown = (l) => !!l && l.visible !== false && !l.frozen;
/** AutoCAD's layer name rules: up to 255 characters, none of < > / \ " : ; ? * | , = `. Returns an error or null. */
export function layerNameError(name) {
  const n = String(name ?? "").trim();
  if (!n) return "A layer needs a name.";
  if (n.length > 255) return "A layer name can have up to 255 characters.";
  if (/[<>/\\":;?*|,=`]/.test(n)) return "A layer name cannot contain < > / \\ \" : ; ? * | , = or `.";
  return null;
}
/**
 * A layer: { id, name, color, linetype, lineweight, visible (On), locked, plot, frozen?, desc? }. Frozen (AutoCAD's Freeze)
 * hides like Off and the layer cannot be current; desc is AutoCAD's layer description.
 */
export function newLayer(id, name, color = "#000000") {
  return { id, name, color, linetype: "continuous", lineweight: 0.25, visible: true, locked: false, plot: true };
}

export function createDocument({ withTemplate = true } = {}) {
  const layers = (withTemplate ? LAYER_TEMPLATE : LAYER_TEMPLATE.slice(0, 1)).map(([n, c], i) => newLayer(`L${i}`, n, c));
  return {
    schema: SCHEMA,
    seq: 0,
    layerSeq: layers.length,
    settings: { units: { ...DEFAULT_UNIT_SETTINGS }, grid: 100 },
    layers,
    currentLayer: "L0",
    entities: {},
    order: [],
    views: [],
    blocks: {},
    constraints: [],
    unreadable: [],
    textStyles: [{ ...STANDARD }],
  };
}
export const MAX_BLOCK_OBJECTS = 50000;
/** A block definition is usable when it has a name, a base point and only valid objects. */
export function validBlockDef(def) {
  return !!def && typeof def.id === "string" && typeof def.name === "string" && def.name.trim().length > 0 && def.name.length <= 255
    && def.base && Number.isFinite(def.base.x) && Number.isFinite(def.base.y) && Array.isArray(def.ents) && def.ents.length <= MAX_BLOCK_OBJECTS;
}

const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

/** Check a stored document. Never drops data silently: unreadable entities are kept in doc.unreadable and reported. */
export function validateDocument(raw) {
  if (!raw || typeof raw !== "object") return { ok: false, error: "The drawing file is empty or damaged." };
  if (raw.schema !== SCHEMA) return { ok: false, error: `Unsupported drawing format (${raw.schema || "unknown"}).` };
  if (!Array.isArray(raw.layers) || !raw.layers.length) return { ok: false, error: "The drawing has no layers." };
  const doc = { ...createDocument({ withTemplate: false }), ...clone(raw) };
  doc.unreadable = Array.isArray(doc.unreadable) ? doc.unreadable : [];
  // block definitions first (inserts are checked against them); unreadable parts are kept aside, never dropped
  const blocks = {};
  for (const [id, def] of Object.entries(doc.blocks && typeof doc.blocks === "object" ? doc.blocks : {})) {
    if (def == null) continue;                     // an undone block creation leaves an empty slot
    if (!validBlockDef(def) || def.id !== id) { doc.unreadable.push({ block: def }); continue; }
    blocks[id] = def;
  }
  doc.blocks = blocks;
  E.registerBlocks(blocks);
  for (const def of Object.values(blocks)) {
    const ok = def.ents.filter((k) => E.isValid(k));
    if (ok.length !== def.ents.length) { doc.unreadable.push(...def.ents.filter((k) => !E.isValid(k)).map((k) => ({ inBlock: def.name, ...k }))); def.ents = ok; }
  }
  const layerIds = new Set(doc.layers.map((l) => l.id));
  if (!layerIds.has(doc.currentLayer)) doc.currentLayer = doc.layers[0].id;
  const entities = {}, order = [];
  const seen = new Set();
  for (const id of Array.isArray(doc.order) ? doc.order : []) {
    const e = doc.entities?.[id];
    if (seen.has(id) || !e) continue;
    seen.add(id);
    if (E.isValid(e) && layerIds.has(e.layer) && e.id === id) { entities[id] = e; order.push(id); }
    else doc.unreadable.push(e);
  }
  for (const [id, e] of Object.entries(doc.entities || {})) if (!seen.has(id)) doc.unreadable.push(e);
  doc.entities = entities;
  doc.order = order;
  if (doc.layouts !== undefined) doc.layouts = sanitizeLayouts(doc.layouts);     // paper layouts: bad values repaired
  doc.textStyles = sanitizeTextStyles(doc.textStyles);                          // text styles: always a Standard one
  if (doc.dimStyles !== undefined) doc.dimStyles = sanitizeDimStyles(doc.dimStyles, doc.settings?.dimStyle);   // dimension styles: always Standard
  if (doc.materials !== undefined) doc.materials = sanitizeMaterials(doc.materials);           // materials: bad ones dropped, names unique
  if (doc.wallStyles !== undefined) doc.wallStyles = sanitizeWallStyles(doc.wallStyles);      // wall styles: the same
  if (doc.levels !== undefined) {
    // levels (storeys): bad ones dropped; an object whose level is gone is on every level again
    doc.levels = sanitizeLevels(doc.levels);
    if (!doc.levels.some((l) => l.id === doc.currentLevel)) { if (doc.levels.length) doc.currentLevel = doc.levels[0].id; else delete doc.currentLevel; }
    const ids = new Set(doc.levels.map((l) => l.id));
    for (const e of Object.values(entities)) if (e.level !== undefined && (!ids.has(e.level) || doc.levels.length < 2)) delete e.level;
  } else for (const e of Object.values(entities)) delete e.level;
  if (doc.levelShow !== undefined && !["current", "all"].includes(doc.levelShow)) doc.levelShow = "current";
  if (doc.planView !== undefined && !["floor", "ceiling"].includes(doc.planView)) doc.planView = "floor";
  if (doc.groups !== undefined) doc.groups = sanitizeGroups(doc.groups, entities);          // named groups: members that exist
  doc.constraints = Array.isArray(doc.constraints) ? doc.constraints.filter((c) => c && typeof c.type === "string" && c.a && entities[c.a.id] && (!c.b || entities[c.b.id])) : [];
  return { ok: true, doc, unreadableCount: doc.unreadable.length };
}

export class Drawing {
  constructor(doc = createDocument()) {
    this.doc = doc;
    this.undoStack = [];
    this.redoStack = [];
    this.rev = 0;               // increments on every change (renderers / autosave watch this)
    this._bbox = new Map();     // id -> bbox cache
    this._tx = null;
    this.listeners = new Set();
    if (!this.doc.blocks) this.doc.blocks = {};
    E.registerBlocks(this.doc.blocks);
  }
  /** Blocks changed (created / redefined / undone): every insert's cached extents are stale. */
  _blocksChanged(def) { if (def) E.registerBlock(def); this._bbox.clear(); }

  // ------------------------------------------------------------ reading
  get(id) { return this.doc.entities[id]; }
  get count() { return this.doc.order.length; }
  layer(id) { return this.doc.layers.find((l) => l.id === id); }
  layerByName(name) { return this.doc.layers.find((l) => l.name.toLowerCase() === String(name).toLowerCase()); }
  get currentLayer() { return this.layer(this.doc.currentLayer); }
  bbox(id) {
    let b = this._bbox.get(id);
    if (!b) { const e = this.doc.entities[id]; if (!e) return null; b = E.bbox(e); this._bbox.set(id, b); }
    return b;
  }
  /**
   * Entities on visible layers (on and not frozen), in draw order: on the current level (or every level), and the other
   * levels' when they are shown faded; floors in the floor plan, ceilings in the ceiling plan (core/levels.js).
   */
  *visible() {
    const vis = new Set(this.doc.layers.filter((l) => layerShown(l)).map((l) => l.id));
    for (const id of this.doc.order) { const e = this.doc.entities[id]; if (e && vis.has(e.layer) && levelState(this.doc, e)) yield e; }
  }
  /** Entities that can be selected / edited (visible and unlocked layers, on the current level or every level). */
  isEditable(e) { const l = this.layer(e.layer); return !!l && layerShown(l) && !l.locked && levelState(this.doc, e) === 1; }
  /** Shown faded: on another level, shown for reference (core/levels.js). */
  isFaded(e) { return levelState(this.doc, e) === 2; }
  extents({ visibleOnly = true } = {}) {
    let b = null;
    // construction lines (XLINE / RAY) never end: left out, as in AutoCAD's ZOOM Extents
    for (const e of visibleOnly ? this.visible() : Object.values(this.doc.entities)) if (!E.isInfinite(e)) b = bboxUnion(b, this.bbox(e.id));
    return b;
  }
  newId() { this.doc.seq += 1; return `e${this.doc.seq.toString(36)}`; }
  newLayerId() { this.doc.layerSeq = (this.doc.layerSeq || this.doc.layers.length) + 1; return `L${this.doc.layerSeq}`; }

  // ------------------------------------------------------------ writing (only inside transact)
  /**
   * Run fn(tx) as one undo step. { join: true } adds the changes to the previous step when it has the same label and nothing
   * was undone since (TABLE: typing each cell belongs to the step that made the table).
   */
  transact(label, fn, { join = false } = {}) {
    if (this._tx) return fn(this._tx);           // nested: join the outer transaction
    const tx = new Tx(this);
    this._tx = tx;
    let result;
    try {
      result = fn(tx);
      if (tx.ent.size || tx.otherChanges.some((c) => ["constraints", "levels", "settings.units"].includes(c.path))) afterEdit(this, tx);        // associative dimensions and constraints follow, in the same undo step
    } catch (err) { tx.rollback(); this._tx = null; throw err; }
    tx.flush();
    this._tx = null;
    const top = this.undoStack[this.undoStack.length - 1];
    if (tx.changes.length && join && top && top.label === label && !this.redoStack.length) {
      for (const ch of tx.changes) {
        const old = ch.kind === "entity" ? top.changes.find((x) => x.kind === "entity" && x.id === ch.id) : null;
        if (!old) { top.changes.push(ch); continue; }
        old.after = ch.after;
        if (old.before === null && old.after === null) top.changes.splice(top.changes.indexOf(old), 1);
      }
      top.seq[1] = this.doc.seq;
      this._changed();
    } else if (tx.changes.length) {
      this.undoStack.push({ label, changes: tx.changes, seq: [tx.seqBefore, this.doc.seq] });
      if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
      this.redoStack = [];
      this._changed();
    }
    return result;
  }
  canUndo() { return this.undoStack.length > 0; }
  canRedo() { return this.redoStack.length > 0; }
  undo() {
    const step = this.undoStack.pop();
    if (!step) return null;
    this._applyStep(step, "before");
    this.redoStack.push(step);
    this._changed();
    return step.label;
  }
  redo() {
    const step = this.redoStack.pop();
    if (!step) return null;
    this._applyStep(step, "after");
    this.undoStack.push(step);
    this._changed();
    return step.label;
  }
  // Apply a whole undo step in one pass (O(n + k log k)), so undoing 50,000 objects is as quick as undoing one.
  // Entity changes are netted per object at commit. Within a step, new objects were appended to the end of the draw
  // order and removed objects carry their position in the order as it was before the step.
  _applyStep(step, side) {
    const ents = this.doc.entities;
    const entityChanges = step.changes.filter((c) => c.kind === "entity");
    const other = step.changes.filter((c) => c.kind !== "entity");
    if (side === "before") for (let i = other.length - 1; i >= 0; i--) this._applyOther(other[i], "before");
    const drop = new Set();
    const restore = [];
    const append = [];
    for (const c of entityChanges) {
      this._bbox.delete(c.id);
      const val = clone(c[side]);
      if (side === "before") {
        if (!c.before) { delete ents[c.id]; drop.add(c.id); }
        else { ents[c.id] = val; if (!c.after) restore.push(c); }
      } else {
        if (!c.after) { delete ents[c.id]; drop.add(c.id); }
        else { ents[c.id] = val; if (!c.before) append.push(c.id); }
      }
    }
    let order = drop.size ? this.doc.order.filter((id) => !drop.has(id)) : this.doc.order;
    if (restore.length) {
      restore.sort((a, b) => a.index - b.index);
      const merged = new Array(order.length + restore.length);
      let i = 0, j = 0;
      for (let p = 0; p < merged.length; p++) merged[p] = j < restore.length && restore[j].index <= p ? restore[j++].id : order[i++];
      order = merged;
    }
    if (append.length) { if (order === this.doc.order) order = order.slice(); order.push(...append); }
    this.doc.order = order;
    if (side === "after") for (const c of other) this._applyOther(c, "after");
  }
  _applyOther(c, side) {
    const val = clone(c[side]);
    if (c.kind === "layer") {
      const i = this.doc.layers.findIndex((l) => l.id === c.id);
      if (val && i >= 0) this.doc.layers[i] = val;
      else if (val) this.doc.layers.splice(Math.min(c.index ?? this.doc.layers.length, this.doc.layers.length), 0, val);
      else if (i >= 0) this.doc.layers.splice(i, 1);
    } else if (c.kind === "setting") {
      setPath(this.doc, c.path, val);
      if (c.path.startsWith("blocks.")) this._blocksChanged(val);
    }
  }
  _changed() { this.rev += 1; for (const f of this.listeners) f(this.rev); }
  onChange(f) { this.listeners.add(f); return () => this.listeners.delete(f); }

  toJSON() { return this.doc; }
}

function setPath(obj, path, val) {
  const keys = path.split(".");
  let o = obj;
  for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]] ??= {};
  o[keys[keys.length - 1]] = val;
}
function getPath(obj, path) { return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj); }

class Tx {
  constructor(drawing) {
    this.d = drawing; this.changes = []; this.seqBefore = drawing.doc.seq;
    this.ent = new Map();          // id -> { id, before, after } netted per object
    this.added = new Set();        // ids appended to the order in this transaction
    this.pendingRemove = new Set(); // ids removed from the entity map, still to be removed from the order
    this.otherChanges = [];
  }
  _record(c) {
    if (c.kind !== "entity") { this.otherChanges.push(c); this.changes.push(c); return; }
    const prev = this.ent.get(c.id);
    if (prev) prev.after = c.after; else this.ent.set(c.id, { kind: "entity", id: c.id, before: c.before, after: c.after });
  }
  /** Remove deferred ids from the order in one pass and record each one's position (for exact undo). */
  flush() {
    const d = this.d;
    if (this.pendingRemove.size) {
      const pos = new Map();
      d.doc.order.forEach((id, i) => { if (this.pendingRemove.has(id)) pos.set(id, i); });
      // positions relative to the order before this step: objects added in this step sit after all older ones
      for (const [id, i] of pos) { const c = this.ent.get(id); if (c) c.index = i; }
      d.doc.order = d.doc.order.filter((id) => !this.pendingRemove.has(id));
      this.pendingRemove.clear();
    }
    const nets = [...this.ent.values()].filter((c) => !(c.before === null && c.after === null));
    this.changes = [...nets, ...this.otherChanges];
  }
  add(e) {
    const d = this.d;
    if (d.doc.order.length >= MAX_ENTITIES) throw new Error(`A drawing can hold up to ${MAX_ENTITIES.toLocaleString()} objects.`);
    // a new object (no layer given) takes the current layer and CECOLOR / CELTYPE / CELWEIGHT; copies keep their own
    const ent = { color: null, linetype: null, lineweight: null, ...(e.layer ? {} : currentProps(d.doc.settings)), ...clone(e) };
    if (!ent.id) ent.id = d.newId();
    if (!ent.layer) ent.layer = d.doc.currentLayer;
    // levels: a new object goes on the current level (a copy keeps its own when that level exists)
    if (levelsOn(d.doc)) { if (!ent.level || !levelById(d.doc, ent.level)) ent.level = currentLevel(d.doc).id; }
    else delete ent.level;
    if (d.doc.entities[ent.id]) throw new Error("Duplicate object id.");
    if (!d.layer(ent.layer)) throw new Error("That layer does not exist.");
    if (!E.isValid(ent)) throw new Error(`That ${E.entityLabel(ent).toLowerCase()} has invalid or zero-size geometry.`);
    d.doc.entities[ent.id] = ent;
    d.doc.order.push(ent.id);
    this.added.add(ent.id);
    this._record({ kind: "entity", id: ent.id, before: null, after: clone(ent) });
    return ent;
  }
  update(e) {
    const d = this.d, old = d.doc.entities[e.id];
    if (!old) throw new Error("That object no longer exists.");
    if (!d.layer(e.layer)) throw new Error("That layer does not exist.");
    if (!E.isValid(e)) throw new Error(`That change would make the ${E.entityLabel(e).toLowerCase()} invalid (zero size or not a number).`);
    const after = clone(e);
    d.doc.entities[e.id] = after;
    d._bbox.delete(e.id);
    this._record({ kind: "entity", id: e.id, before: clone(old), after: clone(after) });
    return after;
  }
  remove(id) {
    const d = this.d, old = d.doc.entities[id];
    if (!old) return;
    delete d.doc.entities[id];
    this.pendingRemove.add(id);
    d._bbox.delete(id);
    this._record({ kind: "entity", id, before: clone(old), after: null });
  }
  addLayer(layer) {
    const d = this.d;
    if (d.layerByName(layer.name)) throw new Error(`A layer named "${layer.name}" already exists.`);
    d.doc.layers.push(clone(layer));
    this._record({ kind: "layer", id: layer.id, before: null, after: clone(layer), index: d.doc.layers.length - 1 });
  }
  updateLayer(layer) {
    const d = this.d, i = d.doc.layers.findIndex((l) => l.id === layer.id);
    if (i < 0) throw new Error("That layer no longer exists.");
    if (layer.frozen && d.doc.currentLayer === layer.id) throw new Error("Cannot freeze the current layer.");
    const other = d.layerByName(layer.name);
    if (other && other.id !== layer.id) throw new Error(`A layer named "${layer.name}" already exists.`);
    if (!String(layer.name || "").trim()) throw new Error("A layer needs a name.");
    const before = clone(d.doc.layers[i]);
    d.doc.layers[i] = clone(layer);
    this._record({ kind: "layer", id: layer.id, before, after: clone(layer), index: i });
  }
  removeLayer(id) {
    const d = this.d, i = d.doc.layers.findIndex((l) => l.id === id);
    if (i < 0) return;
    if (d.doc.layers.length === 1) throw new Error("A drawing needs at least one layer.");
    if (d.doc.currentLayer === id) throw new Error("You cannot delete the current layer.");
    if (Object.values(d.doc.entities).some((e) => e.layer === id)) throw new Error("Only empty layers can be deleted.");
    const before = clone(d.doc.layers[i]);
    d.doc.layers.splice(i, 1);
    this._record({ kind: "layer", id, before, after: null, index: i });
  }
  set(path, value) {
    if (path === "currentLayer" && this.d.layer(value)?.frozen) throw new Error(`Cannot set a frozen layer current (${this.d.layer(value).name}).`);
    const before = clone(getPath(this.d.doc, path));
    setPath(this.d.doc, path, clone(value));
    if (path.startsWith("blocks.")) this.d._blocksChanged(getPath(this.d.doc, path));
    this._record({ kind: "setting", path, before, after: clone(value) });
  }
  rollback() {
    const d = this.d;
    for (const c of this.ent.values()) { d._bbox.delete(c.id); if (c.before) d.doc.entities[c.id] = clone(c.before); else delete d.doc.entities[c.id]; }
    if (this.added.size) d.doc.order = d.doc.order.filter((id) => !this.added.has(id));
    for (let i = this.otherChanges.length - 1; i >= 0; i--) d._applyOther(this.otherChanges[i], "before");
    this.pendingRemove.clear();
    d.doc.seq = this.seqBefore;
    this.changes = []; this.ent.clear(); this.otherChanges = [];
  }
}
