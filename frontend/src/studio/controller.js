// Mood Design Studio — one open drawing tab: view, selection, command engine, mouse interaction and save state.
// Kept outside React so moving the mouse never re-renders the interface; React listens through `subscribe`.
import { Drawing } from "./core/document.js";
import { CommandEngine } from "./core/commands.js";
import * as G from "./core/geom.js";
import * as E from "./core/entities.js";
import { findSnap, gridSnap, orthoPoint, pickAt, rectSelect, trackPoint } from "./core/snap.js";
import { expandGroups } from "./core/groups.js";
import { TEXTEDIT_TYPES } from "./core/textedit.js";
import { formatAngle, formatLength } from "./core/units.js";
import { View, drawBase, drawOverlay } from "./render/renderer.js";
import { drawPaperView, viewportAt } from "./render/plot.js";
import * as L from "./core/layout.js";
import * as api from "./api.js";
import { VAR_PREF_DEFAULTS, isSysvar } from "./core/sysvars.js";
import { build3d, COLOURS } from "./core/model3d.js";
import { modelToGlb } from "./core/gltf.js";

// pick box (PICKBOX), object snap aperture (APERTURE) and grips (GRIPS, GRIPSIZE) are user preferences, in screen pixels
const DRAG_PX = 4;       // movement before a press becomes a drag
const TRACK_PX = 8;      // how close the cursor must be to a tracking path
const DWELL_MS = 350;    // pause this long on a snap point to acquire it for object snap tracking
const MAX_ACQUIRED = 5;

// commands that make sense while a paper layout is shown (everything else draws in model space: switch to Model first)
const PAPER_COMMANDS = new Set(["LAYOUT", "MVIEW", "PLOT", "PUBLISH", "PAGESETUP", "UNDO", "REDO", "SAVE", "HELP", "REGEN", "LAYER", "UNITS",
  "DXFOUT", "DXFIN", "DIMSTYLE", "STYLE", "OSNAP", "ORTHO", "GRID", "SNAP", "CAL", "DIST", "SETVAR", "SYSVDLG", "CUI"]);

// the 3D kernel (sections and elevations): loaded on first use, then shared by every tab (src/studio/kernel3d.js)
let KERNEL = null, KERNEL_P = null;
function loadKernel3d() {
  if (!KERNEL_P) KERNEL_P = import("./kernel3d.js").then((m) => m.loadKernel()).then((M) => { KERNEL = M; return M; }, (err) => { KERNEL_P = null; throw err; });
  return KERNEL_P;
}
/** Hand a file to the browser to save (downloads). */
function saveBytes(name, bytes, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
let CLIPBOARD = [];      // shared by all tabs (copy in one drawing, paste in another)
let CLIP_BLOCKS = [];    // the block definitions the copied objects use
let CLIP_BASE = null;    // the base point of COPYBASE (null: pasted by the objects' lower-left corner)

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
    // paper layouts: space = null (model) or the id of the layout shown; paperView in paper mm; paperSel = selected viewport
    this.space = null; this.paperView = new View(); this.paperFitted = new Set(); this.paperSel = null;
    this._raf = 0; this._needBase = true; this._needOverlay = true;
    this._recoveryTimer = 0;
    this.engine = new CommandEngine({
      drawing: this.drawing,
      selection: () => this.selection,
      setSelection: (ids) => this.setSelection(ids),
      units: () => this.drawing.doc.settings.units,
      clipboard: {
        get: () => CLIPBOARD, blocks: () => CLIP_BLOCKS, base: () => CLIP_BASE,
        set: (items, blocks = [], base = null) => { CLIPBOARD = JSON.parse(JSON.stringify(items)); CLIP_BLOCKS = JSON.parse(JSON.stringify(blocks)); CLIP_BASE = base ? { x: base.x, y: base.y } : null; },
      },
      view: {
        zoomExtents: () => this.zoomExtents(),
        zoomBy: (k) => { this.view.zoomAt({ x: this.view.w / 2, y: this.view.h / 2 }, k); this.redraw(); },
        zoomWindow: (r) => { this.view.fit(r, 0.02); this.redraw(); },
        panBy: (dx, dy) => { this.view.cx -= dx; this.view.cy -= dy; this.redraw(); },
        /** world distance of the pick box (TRIM / EXTEND / FILLET pick objects by clicking them) */
        pickTolerance: () => this.pickPx / this.view.scale,
        pickPx: () => this.pickPx,
      },
      sysvars: () => ({ prefs: () => this.env.prefs(), setPref: (k, v) => { this.env.setPref(k, v); this.redraw(); }, drawing: this.drawing, readOnly: this.readOnly }),
      host: (name, arg) => this.hostCommand(name, arg),
      kernel: () => KERNEL, loadKernel: () => loadKernel3d(),
      onLog: () => this.emit(),
      onPrompt: () => { this.emit(); this.redrawOverlay(); },
      onEnd: () => { this.acquired = []; this._dwell = null; this.guides = null; this.redraw(); },
      // the objects picked so far at "Select objects" are highlighted (the engine builds the set: core/commands.js)
      onPicked: (ids) => { this.selection = ids.filter((id) => this.drawing.get(id)); this.redraw(); this.emit(); },
      canStart: (name) => {
        if (!this.space || PAPER_COMMANDS.has(name)) return true;
        this.engine.log(`${name} works in model space. Click the Model tab below the drawing (or type LAYOUT, S, Model).`);
        return false;
      },
      space: {
        layout: () => this.layout, set: (id) => this.setSpace(id), select: (id) => { this.paperSel = id; this.redraw(); this.emit(); },
        defaults: () => this.layoutDefaults(),
      },
    });
    this.drawing.onChange(() => this.onDrawingChange());
  }

  // ------------------------------------------------------------------ events to React
  subscribe(f) { this.listeners.add(f); return () => this.listeners.delete(f); }
  emit() { for (const f of this.listeners) f(); }

  get dirty() { return !this.meta.readOnly && this.drawing.rev !== this.savedRev; }
  get readOnly() { return !!this.meta.readOnly; }
  /** PICKBOX: half-size of the pick box in screen pixels. */
  get pickPx() { return this.env.prefs().pickbox || VAR_PREF_DEFAULTS.pickbox; }

  onDrawingChange() {
    // a layout removed (undo, delete): back to model space; a removed viewport is no longer selected
    if (this.space && !this.layout) { this.space = null; this.paperSel = null; }
    if (this.paperSel && !this.layout?.viewports.some((v) => v.id === this.paperSel)) this.paperSel = null;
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
  hostCommand(name, arg) {
    const ui = this.env.ui;
    switch (name) {
      case "EATTEDIT": ui.openAttEditor?.(arg); break;
      case "ATTDEFEDIT": ui.openAttdefEditor?.(arg); break;
      case "UNDO": this.undo(); break;
      case "REDO": this.redo(); break;
      case "SAVE": ui.save(); break;
      case "LAYER": ui.openLayers(); break;
      case "UNITS": ui.openUnits(); break;
      case "OSNAP": ui.openOsnap(); break;
      case "DIMSTYLE": ui.openDimStyle?.(); break;
      case "STYLE": ui.openTextStyle?.(); break;
      case "WALLSTYLE": ui.openWallStyles?.(); break;
      case "MATERIALS": ui.openMaterials?.(); break;
      case "LEVELS": ui.openLevels?.(); break;
      case "3DORBIT": ui.open3d?.(); break;
      case "FURNITURE": ui.openSymbols?.("furniture"); break;
      case "LIGHTING": ui.openSymbols?.("lighting"); break;
      case "ELECTRICAL": ui.openSymbols?.("electrical"); break;
      case "REGEN": this.redraw(); break;
      case "ORTHO": case "GRID": case "SNAP": { const k = name.toLowerCase(); this.env.setPref(k, !this.env.prefs()[k]); this.engine.log(`${name} ${this.env.prefs()[k] ? "on" : "off"}`); this.redraw(); break; }
      case "SELECTALL": this.setSelection(this.allEditable()); break;
      case "HELP": ui.openHelp(); break;
      case "DXFOUT": ui.openDxfExport?.(); break;
      case "GLTFOUT": this.exportGltf(); break;
      case "DXFIN": ui.importFile?.(); break;
      case "PLOT": ui.openPlot?.(); break;
      case "PUBLISH": ui.openPublish?.(); break;
      case "PROPERTIES": ui.showProps?.(true); break;
      case "CLEANSCREENON": ui.cleanScreen?.(true); break;
      case "CLEANSCREENOFF": ui.cleanScreen?.(false); break;
      case "COMMANDLINE": ui.commandLine?.(true); break;
      case "COMMANDLINEHIDE": ui.commandLine?.(false); break;
      case "TEXTSCR": ui.history?.(); break;
      case "CUI": ui.shortcuts?.(); break;
      case "SYSVDLG": ui.openSysvars?.(); break;
      case "QSELECT": ui.openQuickSelect?.(); break;
      case "PAGESETUP":
        if (!this.layout) { const first = (this.drawing.doc.layouts || [])[0]; if (first) this.setSpace(first.id); else { this.engine.log("There is no layout yet. Type LAYOUT N to make one."); break; } }
        ui.openPageSetup?.(); break;
      default: break;
    }
  }
  /**
   * Export the 3D model for rendering (8c, core/gltf.js): a .glb named after the drawing, saved by the browser. opts: the 3D
   * view's choices ({ ceilings, symbols }; everything when not given). Returns the export's stats, or null.
   */
  async exportGltf(opts = {}) {
    const say = (m) => { this.engine.log(m); this.emit(); };
    try {
      if (!KERNEL) say("Loading the 3D kernel …");
      const M = await loadKernel3d();
      const { parts } = build3d(this.drawing.doc, M, { ceilings: opts.ceilings !== false, symbols: opts.symbols !== false });
      if (!parts.length) { say("There is nothing in 3D to export: draw walls, floors or ceilings (Architecture tab)."); return null; }
      const base = String(this.meta.name || "drawing").replace(/[\\/:*?"<>|]+/g, " ").trim() || "drawing";
      const r = modelToGlb(parts, { colours: COLOURS, name: base });
      saveBytes(`${base}.glb`, r.bytes, "model/gltf-binary");
      if (typeof window !== "undefined") window.__mdsGltf = { name: `${base}.glb`, stats: r.stats };
      say(`Exported ${base}.glb for rendering: ${r.stats.meshes} objects, ${r.stats.materials} materials, ${r.stats.triangles.toLocaleString()} triangles, ${Math.max(1, Math.round(r.stats.bytes / 1024))} KB (glTF binary, metres, Y up).`);
      return r.stats;
    } catch (err) { say(`The 3D export failed: ${err.message || err}`); return null; }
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
    // read-only revisions: viewing commands, and SETVAR (user settings change; drawing settings are refused by SETVAR itself)
    if (this.readOnly && !["ZOOM", "PAN", "DIST", "AREA", "HELP", "REGEN", "SELECTALL", "SELECT", "SELECTSIMILAR", "QSELECT", "COPYCLIP", "SETVAR", "SYSVDLG"].includes(this.engine.resolve(name)) && !isSysvar(name)) {
      this.engine.log("This is a read-only revision. Use File > Save revision as copy to edit it.");
      this.emit();
      return;
    }
    this.engine.start(name);
    this.emit();
  }

  // ------------------------------------------------------------------ paper layouts
  get layout() { return this.space ? (this.drawing.doc.layouts || []).find((l) => l.id === this.space) || null : null; }
  get layouts() { return this.drawing.doc.layouts || []; }
  /** The view the mouse works in: the sheet (paper mm) on a layout tab, model space otherwise. */
  get activeView() { return this.space ? this.paperView : this.view; }
  /** Title block values for a new layout: project, drawing name and today's date. */
  layoutDefaults() {
    const d = new Date(), p = (n) => String(n).padStart(2, "0");
    return { project: this.meta.projectLabel || "", title: (this.meta.name || "").replace(/ — R\d+.*$/, ""), date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` };
  }
  /** Show a layout (id) or model space (null). */
  setSpace(id) {
    if (id && !this.layouts.some((l) => l.id === id)) return false;
    if (id === this.space) return true;
    this.space = id || null;
    this.press = null; this.hover = null; this.snap = null; this.guides = null;
    if (this.selection.length) this.selection = [];
    const lo = this.layout;
    this.paperSel = lo?.viewports[0]?.id || null;
    if (lo && !this.paperFitted.has(lo.id) && this.paperView.w > 1) { this.fitPaper(); this.paperFitted.add(lo.id); }
    this.redraw(); this.emit();
    return true;
  }
  fitPaper() {
    const lo = this.layout;
    if (!lo) return;
    const { w, h } = L.paperSize(lo);
    this.paperView.fit({ minX: 0, minY: 0, maxX: w, maxY: h }, 0.04);
  }
  /** Change layouts in one undoable step. fn(list) returns the new list. Returns an error message or null. */
  changeLayouts(label, fn) {
    if (this.readOnly) return "This is a read-only revision.";
    try {
      const next = fn(JSON.parse(JSON.stringify(this.layouts)));
      this.drawing.transact(label, (tx) => tx.set("layouts", next));
      return null;
    } catch (err) { return err.message || String(err); }
  }
  updateLayout(id, patch, label = "Page setup") {
    return this.changeLayouts(label, (list) => list.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }
  updateViewport(layoutId, vpId, patch, label = "Viewport") {
    const lo = this.layouts.find((l) => l.id === layoutId), vp = lo?.viewports.find((v) => v.id === vpId);
    if (!vp) return "That viewport no longer exists.";
    const next = { ...vp, ...patch };
    const err = L.viewportError(next);
    if (err) return err;
    return this.changeLayouts(label, (list) => list.map((l) => (l.id === layoutId ? { ...l, viewports: l.viewports.map((v) => (v.id === vpId ? next : v)) } : l)));
  }
  removeViewport(layoutId, vpId) {
    return this.changeLayouts("Delete viewport", (list) => list.map((l) => (l.id === layoutId ? { ...l, viewports: l.viewports.filter((v) => v.id !== vpId) } : l)));
  }

  // ------------------------------------------------------------------ canvases
  attach(base, overlay) { this.baseCanvas = base; this.overlayCanvas = overlay; this.redraw(); }
  detach() { this.baseCanvas = null; this.overlayCanvas = null; cancelAnimationFrame(this._raf); this._raf = 0; }
  /** The tab is closed: stop timers so nothing writes a recovery copy afterwards. */
  dispose() { this.detach(); clearTimeout(this._recoveryTimer); this.listeners.clear(); }
  resize(w, h) {
    const first = this.view.w <= 1;
    this.view.w = w; this.view.h = h;   // the view keeps its centre and scale when the window resizes
    this.paperView.w = w; this.paperView.h = h;
    if (!this.fitted || first) { this.view.fit(this.drawing.extents()); this.fitted = true; }
    if (this.layout && !this.paperFitted.has(this.layout.id)) { this.fitPaper(); this.paperFitted.add(this.layout.id); }
    this.redraw();
  }
  zoomExtents(redraw = true) {
    if (this.layout) this.fitPaper(); else this.view.fit(this.drawing.extents());
    if (redraw) this.redraw();
  }
  redraw() { this._needBase = true; this._needOverlay = true; this._schedule(); }
  redrawOverlay() { this._needOverlay = true; this._schedule(); }
  _schedule() {
    if (this._raf || !this.baseCanvas) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      const p = this.env.prefs();
      let lo = this.layout;
      if (lo && this._panPreview) { const pp = this._panPreview; lo = { ...lo, viewports: lo.viewports.map((v) => (v.id === pp.id ? pp : v)) }; }
      if (lo) {
        if (this._needBase && this.baseCanvas) { drawPaperView(this.baseCanvas, { drawing: this.drawing, layout: lo, view: this.paperView, selected: this.paperSel, themeName: p.theme }); this._needBase = false; }
        if (this._needOverlay && this.overlayCanvas) { drawOverlay(this.overlayCanvas, this.paperView, this.paperOverlayState(), p.theme); this._needOverlay = false; }
        return;
      }
      if (this._needBase && this.baseCanvas) {
        drawBase(this.baseCanvas, { drawing: this.drawing, view: this.view, selection: this.selection, themeName: p.theme, grid: p.grid, lwt: p.lwt, gridBase: this.drawing.doc.settings.grid || 100, grips: p.grips !== false, gripSize: p.gripSize || VAR_PREF_DEFAULTS.gripSize, hidden: this.editingText() });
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

  paperOverlayState() {
    const req = this.engine.request, pr = this.press;
    let preview = req && this.cursorWorld ? this.engine.preview(this.cursorWorld) : [];
    if (pr?.mode === "vpmove" && pr.next) {
      const v = pr.next;
      preview = [{ type: "polyline", pts: [{ x: v.x, y: v.y }, { x: v.x + v.w, y: v.y }, { x: v.x + v.w, y: v.y + v.h }, { x: v.x, y: v.y + v.h }], closed: true }];
    }
    return { cursor: this.cursor, cursorWorld: this.cursorWorld, base: req?.base || null, preview, crosshair: true, picking: !req, cursorSize: this.env.prefs().cursorSize ?? 100,
      tip: pr?.mode === "vppan" ? "Panning the drawing inside the viewport" : pr?.mode === "vpmove" ? "Moving the viewport" : null };
  }
  // paper space mouse: pan / zoom the sheet, pick points for MVIEW, select a viewport, drag it (move) or Ctrl+drag (pan inside)
  paperMove(s) {
    this.cursor = s;
    const pr = this.press;
    this.cursorWorld = this.paperView.toWorld(s);
    if (pr?.mode === "pan") { this.paperView.panPixels(s.x - pr.last.x, s.y - pr.last.y); pr.last = s; this.redraw(); return; }
    if (pr && (pr.mode === "vp-pending" || pr.mode === "vpmove" || pr.mode === "vppan")) {
      if (pr.mode === "vp-pending" && Math.hypot(s.x - pr.start.x, s.y - pr.start.y) > DRAG_PX && !this.readOnly) pr.mode = pr.ctrl ? "vppan" : "vpmove";
      const dx = (s.x - pr.start.x) / this.paperView.scale, dy = -(s.y - pr.start.y) / this.paperView.scale;
      if (pr.mode === "vpmove") pr.next = { ...pr.vp, x: Math.round(pr.vp.x + dx), y: Math.round(pr.vp.y + dy) };
      if (pr.mode === "vppan") { pr.next = { ...pr.vp, cx: pr.vp.cx - dx * pr.vp.scale, cy: pr.vp.cy - dy * pr.vp.scale }; this._panPreview = pr.next; this.redraw(); }
    }
    this.redrawOverlay();
    this.emit();
  }
  paperDown(btn, s, { ctrl = false } = {}) {
    this.cursor = s;
    if (btn === 1) { this.press = { btn, start: s, last: s, mode: "pan" }; return; }
    if (btn !== 0) return;
    if (this.wantsPoint()) { this.press = { btn, start: s, mode: "point" }; return; }
    const lo = this.layout, vp = lo && viewportAt(lo, this.paperView.toWorld(s), 3 / this.paperView.scale);
    this.paperSel = vp ? vp.id : null;
    this.press = vp ? { btn, start: s, mode: "vp-pending", vp: { ...vp }, ctrl } : null;
    this.redraw(); this.emit();
  }
  paperUp(btn, s) {
    const pr = this.press;
    this.press = null;
    this._panPreview = null;
    if (!pr) return;
    if (pr.mode === "point") {
      // a point picked on the sheet: to 0.1 mm (paper sizes are typed and read in tenths of a millimetre)
      const p = this.paperView.toWorld(s), r = (v) => Math.round(v * 10) / 10;
      this.engine.submitPoint({ x: r(p.x), y: r(p.y) }, null); this.redraw(); this.emit(); return;
    }
    if ((pr.mode === "vpmove" || pr.mode === "vppan") && pr.next) {
      const lo = this.layout;
      const err = lo && this.updateViewport(lo.id, pr.vp.id, pr.mode === "vpmove" ? { x: pr.next.x, y: pr.next.y } : { cx: pr.next.cx, cy: pr.next.cy }, pr.mode === "vpmove" ? "Move viewport" : "Pan viewport");
      if (err) this.engine.log(err);
    }
    this.redraw(); this.emit();
  }

  // ------------------------------------------------------------------ pointer input
  /** Shift pressed / released: while a point is wanted, ortho is reversed (the cursor preview follows at once). */
  setTempOrtho(on) {
    if (!!this.tempOrtho === !!on) return;
    this.tempOrtho = !!on;
    if (this.cursor && this.wantsPoint()) this.pointerMove(this.cursor);
  }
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
    if (p.osnapOn) snap = findSnap(this.drawing, raw, { osnap: p.osnap, tol: (p.aperture || VAR_PREF_DEFAULTS.aperture) / this.view.scale, exclude, base });
    let pt = snap ? snap.point : raw;
    // Shift held while giving a point reverses ortho for as long as it is held (AutoCAD's temporary override)
    const ortho = !!p.ortho !== !!(this.tempOrtho && base && !req?.noOrtho);
    // polar tracking (not with ortho, which already locks the angle) and object snap tracking
    if (!snap && (p.polar || p.otrack)) {
      const polarOn = p.polar && !(ortho && !req?.noOrtho);
      const tr = trackPoint({ raw, base: polarOn ? base : null, polarInc: polarOn ? ((p.polarInc || 45) * Math.PI) / 180 : 0,
        acquired: p.otrack && p.osnapOn ? this.acquired : [], tol: TRACK_PX / this.view.scale });
      if (tr) { pt = tr.point; guides = tr.guides; }
    }
    if (!snap && !guides) {
      if (ortho && base && !req?.noOrtho) pt = orthoPoint(base, pt);
      if (p.snap) {
        const g = this.drawing.doc.settings.snapUnit || this.drawing.doc.settings.grid || 100;   // SNAPUNIT (0 = the grid)
        const q = gridSnap(pt, g);
        pt = ortho && base && !req?.noOrtho ? (pt.x === base.x ? { x: base.x, y: q.y } : { x: q.x, y: base.y }) : q;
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
    if (this.layout) { this.paperMove(s); return; }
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
      const id = pickAt(this.drawing, r.raw, this.pickPx / this.view.scale);
      this.hover = id ? this.drawing.get(id) : null;
    } else this.hover = null;
    this.redrawOverlay();
    this.emit();
  }
  pointerLeave() { this.cursor = null; this.snap = null; this.hover = null; this.redrawOverlay(); }
  gripAt(s) {
    const p = this.env.prefs();
    if (this.readOnly || this.engine.request || this.selection.length > 200 || p.grips === false) return null;
    const GRIP_PX = (p.gripSize || VAR_PREF_DEFAULTS.gripSize) + 3;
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
  pointerDown(btn, s, { shift = false, ctrl = false } = {}) {
    if (this.layout) { this.paperDown(btn, s, { ctrl }); return; }
    this.cursor = s;
    if (btn === 1) { this.press = { btn, start: s, last: s, mode: "pan" }; return; }
    if (btn !== 0) return;
    if (this.wantsPoint()) { this.press = { btn, start: s, mode: "point" }; return; }
    this.press = { btn, start: s, mode: "pending", shift, grip: this.gripAt(s) };
  }
  pointerUp(btn, s) {
    if (this.layout) { this.paperUp(btn, s); return; }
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
      const id = pickAt(this.drawing, this.view.toWorld(s), this.pickPx / this.view.scale);
      ids = id ? [id] : [];
      if (!id && !press.shift && !inCommand) { this.setSelection([]); this.redrawOverlay(); return; }
    }
    // in a command the engine builds the set (Shift or Remove mode takes objects out; groups: PICKSTYLE)
    if (inCommand) { this.engine.pickObjects(ids, { remove: press.shift, groups: true }); this.emit(); return; }
    // group selection (PICKSTYLE 1): one object of a group brings the whole group
    if (ids.length && (this.env.prefs().pickstyle ?? 1)) ids = expandGroups(this.drawing.doc, ids, (e) => this.drawing.isEditable(e));
    this.setSelection(press.shift ? this.selection.filter((id) => !ids.includes(id)) : [...this.selection, ...ids]);
  }
  wheel(s, deltaY) {
    const k = Math.pow(1.0015, -deltaY);
    this.activeView.zoomAt(s, Math.min(4, Math.max(0.25, k)));
    this.redraw();
    if (this.cursor) this.pointerMove(this.cursor);
  }
  /** The text object being edited in place (left out of the drawing: the editor shows it), as a set, or null. */
  editingText() {
    const r = this.engine.request;
    return r?.want === "textedit" && (r.target.kind === "text" || r.target.kind === "mtext") ? new Set([r.id]) : null;
  }
  /**
   * Double-click on an object (AutoCAD's DBLCLKEDIT): text, multiline text, dimensions, leaders and table cells are edited in
   * place (TEXTEDIT); a block with attributes opens the Enhanced Attribute Editor (EATTEDIT); an attribute definition the Edit
   * Attribute Definition dialog; a hatch is selected and the Hatch Editor tab shows (HATCHEDIT); a polyline starts PEDIT.
   * Other objects open the Properties panel with the object selected.
   */
  doubleClick(s) {
    if (this.layout || this.engine.active) return false;
    const p = this.view.toWorld(s);
    const id = pickAt(this.drawing, p, this.pickPx / this.view.scale);
    if (!id) return false;
    const e = this.drawing.get(id);
    const editable = !this.readOnly && this.drawing.isEditable(e);
    if (TEXTEDIT_TYPES.includes(e.type) && !this.readOnly) {
      this.press = null;
      this.engine.start("TEXTEDIT", { id, point: p });
      this.redraw(); this.emit();
      return true;
    }
    const withAttrs = e.type === "insert" && (E.getBlock(e.block)?.ents || []).some((k) => k.type === "attdef");
    if (editable && (withAttrs || e.type === "attdef" || e.type === "hatch" || e.type === "polyline")) {
      this.press = null;
      if (e.type === "insert") this.engine.start("EATTEDIT", { id });
      else if (e.type === "attdef") this.hostCommand("ATTDEFEDIT", id);
      else { this.setSelection([id]); this.engine.start(e.type === "hatch" ? "HATCHEDIT" : "PEDIT"); }
      this.redraw(); this.emit();
      return true;
    }
    this.setSelection([id]);
    this.env.ui.showProps?.(true);
    return true;
  }
  cancelPress() { if (this.press) { this.press = null; this.redraw(); } }
  /** Esc: cancel the command, then the grip drag, then the selection. */
  escape() {
    if (this.press) { this.cancelPress(); return; }
    if (this.engine.active) { this.engine.cancel(); this.redraw(); this.emit(); return; }
    if (this.layout && this.paperSel) { this.paperSel = null; this.redraw(); this.emit(); return; }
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
