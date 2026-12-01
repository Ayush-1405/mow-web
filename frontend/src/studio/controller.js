// Mood Design Studio — one open drawing tab: view, selection, command engine, mouse interaction and save state.
// Kept outside React so moving the mouse never re-renders the interface; React listens through `subscribe`.
import { Drawing } from "./core/document.js";
import { CommandEngine } from "./core/commands.js";
import * as G from "./core/geom.js";
import * as E from "./core/entities.js";
import { findSnap, gridSnap, orthoPoint, pickAt, rectSelect, trackPoint } from "./core/snap.js";
import { formatAngle, formatLength } from "./core/units.js";
import { View, drawBase, drawOverlay } from "./render/renderer.js";
import * as api from "./api.js";

const PICK_PX = 6;       // pick box half-size in screen pixels
const SNAP_PX = 12;      // object snap aperture in screen pixels
const DRAG_PX = 4;       // movement before a press becomes a drag
const GRIP_PX = 7;
const TRACK_PX = 8;      // how close the cursor must be to a tracking path
const DWELL_MS = 350;    // pause this long on a snap point to acquire it for object snap tracking
const MAX_ACQUIRED = 5;

let CLIPBOARD = [];      // shared by all tabs (copy in one drawing, paste in another)
let CLIP_BLOCKS = [];    // the block definitions the copied objects use

export class TabController {
  /**
   * meta: { key, drawingId, name, projectId, projectLabel, version, readOnly, revisionLabel }
   * env:  { prefs(): {osnap, ortho, grid, snap, lwt, theme}, setPref(k,v), ui: {openLayers, openUnits, openOsnap, openHelp, save, toast} }
   */
  constructor(meta, doc, env) {
    this.meta = { ...meta };
    this.env = env;
    this.drawing = new Drawing(doc);
    this.view = new View();
    this.selection = [];
    this.savedRev = this.drawing.rev;
    this.status = meta.readOnly ? "readonly" : "saved";   // saved | dirty | saving | offline | conflict | error | readonly
    this.statusText = "";
    this.listeners = new Set();
    this.cursor = null; this.cursorWorld = null; this.rawWorld = null; this.snap = null; this.hover = null;
    this.guides = null; this.acquired = []; this._dwell = null;
    this.press = null;   // { btn, start screen, startWorld, mode: "pending"|"rect"|"pan"|"grip", grip }
    this.fitted = false;
    this._raf = 0; this._needBase = true; this._needOverlay = true;
    this._recoveryTimer = 0;
    this.engine = new CommandEngine({
      drawing: this.drawing,
      selection: () => this.selection,
      setSelection: (ids) => this.setSelection(ids),
      units: () => this.drawing.doc.settings.units,
      clipboard: {
        get: () => CLIPBOARD, blocks: () => CLIP_BLOCKS,
        set: (items, blocks = []) => { CLIPBOARD = JSON.parse(JSON.stringify(items)); CLIP_BLOCKS = JSON.parse(JSON.stringify(blocks)); },
      },
      view: {
        zoomExtents: () => this.zoomExtents(),
        zoomBy: (k) => { this.view.zoomAt({ x: this.view.w / 2, y: this.view.h / 2 }, k); this.redraw(); },
        zoomWindow: (r) => { this.view.fit(r, 0.02); this.redraw(); },
        panBy: (dx, dy) => { this.view.cx -= dx; this.view.cy -= dy; this.redraw(); },
        /** world distance of the pick box (TRIM / EXTEND / FILLET pick objects by clicking them) */
        pickTolerance: () => PICK_PX / this.view.scale,
      },
      host: (name) => this.hostCommand(name),
      onLog: () => this.emit(),
      onPrompt: () => { this.emit(); this.redrawOverlay(); },
      onEnd: () => { this.acquired = []; this._dwell = null; this.guides = null; this.redraw(); },
      onSelectionEnter: () => this.engine.submitSelection(this.cmdSelection || []),
      onSelectAllForCommand: () => { this.cmdSelection = this.allEditable(); this.engine.submitSelection(this.cmdSelection); },
    });
    this.cmdSelection = null;
    this.drawing.onChange(() => this.onDrawingChange());
  }

  // ------------------------------------------------------------------ events to React
  subscribe(f) { this.listeners.add(f); return () => this.listeners.delete(f); }
  emit() { for (const f of this.listeners) f(); }

  get dirty() { return !this.meta.readOnly && this.drawing.rev !== this.savedRev; }
  get readOnly() { return !!this.meta.readOnly; }

  onDrawingChange() {
    // keep the selection valid
    this.selection = this.selection.filter((id) => this.drawing.get(id));
    if (this.hover) this.hover = this.drawing.get(this.hover.id) || null;   // the highlight shows the object as it is now
    if (this.readOnly) return;
    if (this.status === "saved" || this.status === "error") this.status = "dirty";
    clearTimeout(this._recoveryTimer);
    this._recoveryTimer = setTimeout(() => { if (this.dirty) api.writeRecovery(this.meta.drawingId, this.meta.version, this.drawing.toJSON()); }, 1500);
    this.redraw();
    this.emit();
  }

  // ------------------------------------------------------------------ host commands (one-step)
  hostCommand(name) {
    const ui = this.env.ui;
    switch (name) {
      case "UNDO": this.undo(); break;
      case "REDO": this.redo(); break;
      case "SAVE": ui.save(); break;
      case "LAYER": ui.openLayers(); break;
      case "UNITS": ui.openUnits(); break;
      case "OSNAP": ui.openOsnap(); break;
      case "DIMSTYLE": ui.openDimStyle?.(); break;
      case "REGEN": this.redraw(); break;
      case "ORTHO": case "GRID": case "SNAP": { const k = name.toLowerCase(); this.env.setPref(k, !this.env.prefs()[k]); this.engine.log(`${name} ${this.env.prefs()[k] ? "on" : "off"}`); this.redraw(); break; }
      case "SELECTALL": this.setSelection(this.allEditable()); break;
      case "HELP": ui.openHelp(); break;
      case "DXFOUT": ui.openDxfExport?.(); break;
      case "DXFIN": ui.importFile?.(); break;
      default: break;
    }
  }
  undo() {
    if (this.engine.active) this.engine.cancel(true);
    const l = this.drawing.undo();
    this.engine.log(l ? `Undo: ${l}` : "Nothing to undo.");
    this.emit();
  }
  redo() {
    if (this.engine.active) this.engine.cancel(true);
    const l = this.drawing.redo();
    this.engine.log(l ? `Redo: ${l}` : "Nothing to redo.");
    this.emit();
  }
  allEditable() { return [...this.drawing.visible()].filter((e) => this.drawing.isEditable(e)).map((e) => e.id); }

  // ------------------------------------------------------------------ selection
  setSelection(ids) {
    this.selection = [...new Set(ids)].filter((id) => this.drawing.get(id));
    this.redraw();
    this.emit();
  }
  /** Run a command; when the user has typed it, the engine logs it. */
  run(name) {
    if (this.readOnly && !["ZOOM", "PAN", "DIST", "AREA", "HELP", "REGEN", "SELECTALL", "COPYCLIP"].includes(this.engine.resolve(name))) {
      this.engine.log("This is a read-only revision. Use File > Save revision as copy to edit it.");
      this.emit();
      return;
    }
    this.cmdSelection = null;
    this.engine.start(name);
    this.emit();
  }

  // ------------------------------------------------------------------ canvases
  attach(base, overlay) { this.baseCanvas = base; this.overlayCanvas = overlay; this.redraw(); }
  detach() { this.baseCanvas = null; this.overlayCanvas = null; cancelAnimationFrame(this._raf); this._raf = 0; }
  /** The tab is closed: stop timers so nothing writes a recovery copy afterwards. */
  dispose() { this.detach(); clearTimeout(this._recoveryTimer); this.listeners.clear(); }
  resize(w, h) {
    const first = this.view.w <= 1;
    this.view.w = w; this.view.h = h;   // the view keeps its centre and scale when the window resizes
    if (!this.fitted || first) { this.zoomExtents(false); this.fitted = true; }
    this.redraw();
  }
  zoomExtents(redraw = true) {
    this.view.fit(this.drawing.extents());
    if (redraw) this.redraw();
  }
  redraw() { this._needBase = true; this._needOverlay = true; this._schedule(); }
  redrawOverlay() { this._needOverlay = true; this._schedule(); }
  _schedule() {
    if (this._raf || !this.baseCanvas) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      const p = this.env.prefs();
      if (this._needBase && this.baseCanvas) {
        drawBase(this.baseCanvas, { drawing: this.drawing, view: this.view, selection: this.selection, themeName: p.theme, grid: p.grid, lwt: p.lwt, gridBase: this.drawing.doc.settings.grid || 100 });
        this._needBase = false;
      }
      if (this._needOverlay && this.overlayCanvas) { drawOverlay(this.overlayCanvas, this.view, this.overlayState(), p.theme); this._needOverlay = false; }
    });
  }
  overlayState() {
    const req = this.engine.request;
    const gripEnt = this.press?.mode === "grip" ? this.press.preview : null;
    const preview = gripEnt ? [gripEnt] : req && this.cursorWorld ? this.engine.preview(this.cursorWorld) : [];
    const base = gripEnt ? this.press.grip.point : req?.base || null;
    let tip = null;
    const u = this.drawing.doc.settings.units;
    if (this.cursorWorld && this.guides?.length) {
      const g = this.guides[0];
      const name = g.kind === "polar" ? "Polar" : (g.type || "Point")[0].toUpperCase() + (g.type || "point").slice(1);
      tip = `${this.guides.length > 1 ? "Intersection" : name}: ${formatLength(G.dist(g.from, this.cursorWorld), u)}  <  ${formatAngle(G.normAngle(G.angleOf(g.from, this.cursorWorld)), u)}`;
    } else if (this.cursorWorld && base && (req?.want === "point" || req?.acceptPoint || gripEnt)) {
      tip = `${formatLength(G.dist(base, this.cursorWorld), u)}  <  ${formatAngle(G.angleOf(base, this.cursorWorld), u)}`;
    }
    const picking = !req || req.want === "selection" || !!req.pick;
    return {
      cursor: this.cursor, cursorWorld: this.cursorWorld, snap: this.snap, base, preview, tip,
      rect: this.press?.mode === "rect" ? { a: this.press.start, b: this.cursor } : null,
      hover: picking && !this.press ? this.hover : null, crosshair: true, picking, cursorSize: this.env.prefs().cursorSize ?? 100,
      guides: this.guides, acquired: this.wantsPoint() ? this.acquired : null,
    };
  }

  // ------------------------------------------------------------------ pointer input
  wantsPoint() { const r = this.engine.request; return !!r && (r.want === "point" || (r.want === "value" && r.acceptPoint)); }
  /** Snapped / constrained world point for screen point s. */
  resolvePoint(s, { exclude } = {}) {
    const p = this.env.prefs();
    const raw = this.view.toWorld(s);
    const req = this.engine.request;
    const base = this.press?.mode === "grip" ? this.press.grip.point : req?.base || null;
    // picking an object (TRIM, EXTEND, FILLET ...): the exact cursor position, no snap / ortho / grid
    if (req?.pick && this.press?.mode !== "grip") return { raw, point: raw, snap: null };
    let snap = null, guides = null;
    if (p.osnapOn) snap = findSnap(this.drawing, raw, { osnap: p.osnap, tol: SNAP_PX / this.view.scale, exclude, base });
    let pt = snap ? snap.point : raw;
    // polar tracking (not with ortho, which already locks the angle) and object snap tracking
    if (!snap && (p.polar || p.otrack)) {
      const polarOn = p.polar && !(p.ortho && !req?.noOrtho);
      const tr = trackPoint({ raw, base: polarOn ? base : null, polarInc: polarOn ? ((p.polarInc || 45) * Math.PI) / 180 : 0,
        acquired: p.otrack && p.osnapOn ? this.acquired : [], tol: TRACK_PX / this.view.scale });
      if (tr) { pt = tr.point; guides = tr.guides; }
    }
    if (!snap && !guides) {
      if (p.ortho && base && !req?.noOrtho) pt = orthoPoint(base, pt);
      if (p.snap) {
        const g = this.drawing.doc.settings.grid || 100;
        const q = gridSnap(pt, g);
        pt = p.ortho && base && !req?.noOrtho ? (pt.x === base.x ? { x: base.x, y: q.y } : { x: q.x, y: base.y }) : q;
        snap = { point: pt, type: "grid" };
      }
    }
    return { raw, point: pt, snap, guides };
  }
  /** Object snap tracking: pausing on a snap point acquires it (pausing on it again releases it). */
  _dwellOn(snap) {
    const p = this.env.prefs();
    if (!p.otrack || !snap || snap.type === "grid") { this._dwell = null; return; }
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!this._dwell || !G.samePoint(this._dwell.point, snap.point, 1e-9)) { this._dwell = { point: snap.point, type: snap.type, t: now, done: false }; return; }
    if (this._dwell.done || now - this._dwell.t < DWELL_MS) return;
    this._dwell.done = true;
    const i = this.acquired.findIndex((a) => G.samePoint(a.point, snap.point, 1e-9));
    if (i >= 0) this.acquired.splice(i, 1);
    else { this.acquired.push({ point: snap.point, type: snap.type }); if (this.acquired.length > MAX_ACQUIRED) this.acquired.shift(); }
  }
  pointerMove(s) {
    this.cursor = s;
    const press = this.press;
    if (press && press.mode === "pending" && Math.hypot(s.x - press.start.x, s.y - press.start.y) > DRAG_PX) {
      press.mode = press.grip ? "grip" : "rect";
    }
    if (press?.mode === "pan") {
      this.view.panPixels(s.x - press.last.x, s.y - press.last.y);
      press.last = s;
      this.redraw();
      return;
    }
    const exclude = press?.mode === "grip" ? new Set([press.grip.id]) : undefined;
    const r = this.resolvePoint(s, { exclude });
    this.rawWorld = r.raw;
    const showSnap = this.wantsPoint() || press?.mode === "grip";
    this.snap = showSnap ? r.snap : null;
    this.guides = showSnap ? r.guides : null;
    this.cursorWorld = showSnap ? r.point : r.raw;
    if (showSnap && press?.mode !== "grip") this._dwellOn(r.snap);
    if (press?.mode === "grip") {
      const e = this.drawing.get(press.grip.id);
      press.preview = e ? E.moveGrip(e, press.grip.index, r.point) : null;
    }
    if (!press && (!this.engine.request || this.engine.request.want === "selection" || this.engine.request.pick)) {
      const id = pickAt(this.drawing, r.raw, PICK_PX / this.view.scale);
      this.hover = id ? this.drawing.get(id) : null;
    } else this.hover = null;
    this.redrawOverlay();
    this.emit();
  }
  pointerLeave() { this.cursor = null; this.snap = null; this.hover = null; this.redrawOverlay(); }
  gripAt(s) {
    if (this.readOnly || this.engine.request || this.selection.length > 200) return null;
    for (const id of this.selection) {
      const e = this.drawing.get(id);
      if (!e || !this.drawing.isEditable(e)) continue;
      const gs = E.grips(e);
      for (let i = 0; i < gs.length; i++) {
        const q = this.view.toScreen(gs[i]);
        if (Math.abs(q.x - s.x) <= GRIP_PX && Math.abs(q.y - s.y) <= GRIP_PX) return { id, index: i, point: gs[i] };
      }
    }
    return null;
  }
  pointerDown(btn, s, { shift = false } = {}) {
    this.cursor = s;
    if (btn === 1) { this.press = { btn, start: s, last: s, mode: "pan" }; return; }
    if (btn !== 0) return;
    if (this.wantsPoint()) { this.press = { btn, start: s, mode: "point" }; return; }
    this.press = { btn, start: s, mode: "pending", shift, grip: this.gripAt(s) };
  }
  pointerUp(btn, s) {
    const press = this.press;
    this.press = null;
    if (!press) return;
    if (press.mode === "pan") { this.redraw(); return; }
    if (press.mode === "point") {
      const r = this.resolvePoint(s);
      this.engine.submitPoint(r.point, r.snap);
      this.emit();
      this.redraw();
      return;
    }
    if (press.mode === "grip") {
      const e = this.drawing.get(press.grip.id);
      const r = this.resolvePoint(s, { exclude: new Set([press.grip.id]) });
      if (e) {
        try { this.drawing.transact("Grip edit", (tx) => tx.update(E.moveGrip(e, press.grip.index, r.point))); }
        catch (err) { this.engine.log(err.message); }
      }
      this.redraw(); this.emit();
      return;
    }
    const inCommand = this.engine.request?.want === "selection";
    let ids;
    if (press.mode === "rect") {
      const a = this.view.toWorld(press.start), b = this.view.toWorld(s);
      ids = rectSelect(this.drawing, G.rectFromCorners(a, b), s.x >= press.start.x ? "window" : "crossing");
    } else {
      const id = pickAt(this.drawing, this.view.toWorld(s), PICK_PX / this.view.scale);
      ids = id ? [id] : [];
      if (!id && !press.shift && !inCommand) { this.setSelection([]); this.redrawOverlay(); return; }
    }
    const current = inCommand ? this.cmdSelection || [] : this.selection;
    const next = press.shift ? current.filter((id) => !ids.includes(id)) : [...current, ...ids];
    if (inCommand) {
      this.cmdSelection = [...new Set(next)];
      this.selection = this.cmdSelection;
      this.engine.log(`${ids.length} found, ${this.cmdSelection.length} total`);
      this.redraw(); this.emit();
    } else this.setSelection(next);
  }
  wheel(s, deltaY) {
    const k = Math.pow(1.0015, -deltaY);
    this.view.zoomAt(s, Math.min(4, Math.max(0.25, k)));
    this.redraw();
    if (this.cursor) this.pointerMove(this.cursor);
  }
  cancelPress() { if (this.press) { this.press = null; this.redraw(); } }
  /** Esc: cancel the command, then the grip drag, then the selection. */
  escape() {
    if (this.press) { this.cancelPress(); return; }
    if (this.engine.active) { this.engine.cancel(); this.cmdSelection = null; this.redraw(); this.emit(); return; }
    if (this.selection.length) this.setSelection([]);
  }
  /** Direction from the base point to the cursor (for direct distance entry). */
  cursorDirection() {
    const base = this.engine.request?.base || this.engine.lastPoint;
    if (!base || !this.cursorWorld || G.dist(base, this.cursorWorld) < 1e-9) return null;
    return G.angleOf(base, this.cursorWorld);
  }

  // ------------------------------------------------------------------ saving
  async save({ silent = false } = {}) {
    if (this.readOnly || !this.meta.drawingId) return false;
    if (this.status === "conflict") return false;
    if (!this.dirty) { if (!silent) this.engine.log("Already saved."); this.status = "saved"; this.emit(); return true; }
    if (this._saving) return this._saving;
    const rev = this.drawing.rev;
    const doc = JSON.parse(JSON.stringify(this.drawing.toJSON()));
    this.status = "saving"; this.emit();
    this._saving = (async () => {
      try {
        const r = await api.saveDrawing(this.meta.drawingId, this.meta.version, doc);
        this.meta.version = r.version;
        this.savedRev = rev;
        this.status = this.drawing.rev === rev ? "saved" : "dirty";
        this.statusText = "";
        if (this.status === "saved") api.clearRecovery(this.meta.drawingId);
        else api.writeRecovery(this.meta.drawingId, this.meta.version, this.drawing.toJSON());
        if (!silent) this.engine.log(`Saved (version ${r.version}).`);
        return true;
      } catch (err) {
        if (api.isConflict(err)) { this.status = "conflict"; this.statusText = api.cleanError(err); }
        else if (!navigator.onLine || /fetch|network|Failed to fetch/i.test(err?.message || "")) { this.status = "offline"; this.statusText = "No connection. Your changes are kept on this device and saved when you are back online."; }
        else { this.status = "error"; this.statusText = api.cleanError(err); }
        api.writeRecovery(this.meta.drawingId, this.meta.version, this.drawing.toJSON());
        this.engine.log(`Not saved: ${this.statusText}`);
        return false;
      } finally { this._saving = null; this.emit(); }
    })();
    return this._saving;
  }
}
