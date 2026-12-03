// Mood Design Studio — the full-screen professional CAD workspace (Phase 1/2).
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import "./studio.css";
import { TabController } from "../../studio/controller.js";
import { createDocument, validateDocument } from "../../studio/core/document.js";
import { DEFAULT_OSNAPS } from "../../studio/core/snap.js";
import { commandList, DEFAULT_ALIASES } from "../../studio/core/commands.js";
import { formatLength } from "../../studio/core/units.js";
import * as api from "../../studio/api.js";
import { MENUS, RIBBON } from "./menus.js";
import { Icon } from "./icons.jsx";
import { DimStyleManager, DimStyleSelect } from "./dimstyle.jsx";
import { DxfExportDialog, HelpDialog, OsnapDialog, PropertiesPanel, UnitsDialog } from "./panels.jsx";
import { TextStyleManager } from "./textstyle.jsx";
import { MaterialsManager, WallStyleManager } from "./archstyles.jsx";
import { LevelSelect, LevelsDialog } from "./levels.jsx";
import { SymbolLibrary } from "./symbols.jsx";
// the 3D view (Phase 8): three.js and Manifold load only when it is opened
const View3D = React.lazy(() => import("./view3d.jsx"));
import { AttdefEditor, AttributeEditor } from "./attedit.jsx";
import { HatchEditorTab } from "./hatchedit.jsx";
import { LayerPalette } from "./layers.jsx";
import DwgImport from "./DwgImport.jsx";
import { Modal } from "./panels.jsx";
import { LayoutPanel, LayoutTabs, PlotDialog, PublishDialog } from "./layouts.jsx";
import { parseScale } from "../../studio/core/layout.js";
import { ConfirmDialog, NewDrawingDialog, OpenDrawingDialog, PromptDialog, RevisionsDialog, when } from "./dialogs.jsx";
import { ShortcutsDialog } from "./shortcuts.jsx";
import { SysvarsDialog } from "./sysvars.jsx";
import { QuickSelectDialog } from "./qselect.jsx";
import { InPlaceTextEditor, TextEditorTab } from "./textedit.jsx";
import { VAR_PREF_DEFAULTS } from "../../studio/core/sysvars.js";
import { ACTION_BY_ID, chordFromEvent, decide, exclusivePatch, isAltGrChar, keyLabelFor, keymap, sanitizeShortcutPrefs } from "../../studio/core/shortcuts.js";

const DEFAULT_PREFS = { osnapOn: true, osnap: { ...DEFAULT_OSNAPS }, ortho: false, polar: false, polarInc: 45, otrack: false, cursorSize: 100, grid: true, snap: false, lwt: false, theme: "light", ribbonCollapsed: false, propsCollapsed: false, clean: false, cmdHidden: false, cmdTall: false, ...VAR_PREF_DEFAULTS };
// autosave interval: SAVETIME (minutes, a preference; 0.25 = every 15 seconds)
const autosaveMs = (p) => Math.round(Math.max(0.25, Math.min(60, Number(p.saveTime) || VAR_PREF_DEFAULTS.saveTime)) * 60000);
const STATUS = {
  saved: ["Saved", "ok"], dirty: ["Unsaved changes", "warn"], saving: ["Saving…", "warn"], offline: ["Offline — kept on this device", "err"],
  conflict: ["Not saved — newer version exists", "err"], error: ["Not saved", "err"], readonly: ["Read-only revision", ""],
};
let keySeq = 0;

export default function StudioWorkspace() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tabsRef = useRef([]);
  const [activeKey, setActiveKey] = useState(null);
  const [, setTick] = useState(0);
  const bump = useCallback(() => setTick((t) => (t + 1) % 1e9), []);
  const [prefs, setPrefs] = useState(() => { const r = api.readPrefs(); return { ...DEFAULT_PREFS, ...r, osnap: { ...DEFAULT_OSNAPS, ...(r.osnap || {}) }, shortcuts: sanitizeShortcutPrefs(r.shortcuts) }; });
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const [dialog, setDialog] = useState(null);
  // the Layer Properties Manager: a palette that stays open while drawing (AutoCAD), at { x, y } on the screen
  const [layerPal, setLayerPal] = useState(null);
  const [notice, setNotice] = useState(null);
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [loading, setLoading] = useState(0);
  const tabs = tabsRef.current;
  const ctl = tabs.find((t) => t.meta.key === activeKey) || null;

  const setPref = useCallback((k, v) => {
    // ortho and polar tracking never run together: turning one on turns the other off
    const p = prefsRef.current;
    const n = { ...p, ...exclusivePatch(p, k, v), [k]: v };
    prefsRef.current = n; api.writePrefs(n); setPrefs(n);
    for (const t of tabsRef.current) t.redraw();
  }, []);
  // the keyboard map of the active shortcut profile (Tools › Keyboard shortcuts)
  const km = useMemo(() => keymap(prefs.shortcuts), [prefs.shortcuts]);
  const kmRef = useRef(km);
  kmRef.current = km;
  const keyFor = (a) => keyLabelFor(prefs.shortcuts, a);
  const togglePref = (k) => { if (k === "dark") setPref("theme", prefsRef.current.theme === "dark" ? "light" : "dark"); else setPref(k, !prefsRef.current[k]); };

  // ------------------------------------------------------------------ tabs & URL
  const syncUrl = useCallback((active) => {
    const ids = tabsRef.current.filter((t) => t.meta.drawingId && !t.readOnly).map((t) => t.meta.drawingId);
    const a = tabsRef.current.find((t) => t.meta.key === active)?.meta.drawingId;
    const n = new URLSearchParams();
    if (ids.length) n.set("d", ids.join(","));
    if (a) n.set("a", a);
    setParams(n, { replace: true });
  }, [setParams]);

  const env = useMemo(() => ({
    prefs: () => prefsRef.current,
    setPref: (k, v) => setPref(k, v),
    ui: {
      openLayers: () => setLayerPal((p) => p || (() => { const q = document.querySelector(".mds-canvaswrap")?.getBoundingClientRect(); return q ? { x: Math.round(q.left + 12), y: Math.round(q.top + 12) } : { x: 60, y: 140 }; })()), openUnits: () => setDialog({ type: "units" }), openOsnap: () => setDialog({ type: "osnap" }), openDimStyle: () => setDialog({ type: "dimstyle" }), openTextStyle: () => setDialog({ type: "textstyle" }), openWallStyles: () => setDialog({ type: "wallstyles" }), openMaterials: () => setDialog({ type: "materials" }), openLevels: () => setDialog({ type: "levels" }), openSymbols: (cat) => setDialog({ type: "symbols", cat }), open3d: () => setDialog({ type: "3d" }), openAttEditor: (id) => setDialog({ type: "attedit", id }), openAttdefEditor: (id) => setDialog({ type: "attdef", id }), openDxfExport: () => setDialog({ type: "dxfout" }), importFile: () => actRef.current?.("ui:importFile"),
      openPlot: () => setDialog({ type: "plot" }), openPublish: () => setDialog({ type: "publish" }), openPageSetup: () => setPref("propsCollapsed", false),
      openHelp: () => setDialog({ type: "help", tab: "commands" }), save: () => saveActiveRef.current?.(),
      showProps: (on) => uiRef.current?.showProps(on), cleanScreen: (on) => uiRef.current?.cleanScreen(on), commandLine: (on) => uiRef.current?.commandLine(on),
      history: () => uiRef.current?.history(), shortcuts: () => uiRef.current?.shortcuts(), openSysvars: () => uiRef.current?.sysvars(),
      openQuickSelect: () => setDialog({ type: "qselect" }),
    },
  }), [setPref]);

  const addTab = useCallback((meta, doc, { activate = true, dirty = false } = {}) => {
    const t = new TabController({ ...meta, key: meta.key || `t${++keySeq}` }, doc, env);
    if (dirty) { t.savedRev = -1; t.status = "dirty"; }
    t.subscribe(bump);
    tabsRef.current = [...tabsRef.current, t];
    if (activate) setActiveKey(t.meta.key);
    return t;
  }, [env, bump]);

  const openDrawing = useCallback(async (id, { activate = true } = {}) => {
    const existing = tabsRef.current.find((t) => t.meta.drawingId === id && !t.readOnly);
    if (existing) { if (activate) setActiveKey(existing.meta.key); return existing; }
    setLoading((n) => n + 1);
    try {
      const row = await api.loadDrawing(id);
      const v = validateDocument(row.data);
      if (!v.ok) throw new Error(v.error);
      const meta = { drawingId: row.id, name: row.name, projectId: row.project_id, projectLabel: row.projects ? `${row.projects.project_code} — ${row.projects.customer}` : null, version: row.version, readOnly: !!row.archived_at };
      const t = addTab(meta, v.doc, { activate });
      if (v.unreadableCount) setNotice({ kind: "err", text: `${v.unreadableCount} object(s) in "${row.name}" could not be read. They are kept aside (not deleted) and reported here.` });
      const rec = api.readRecovery(row.id);
      if (rec?.doc && !row.archived_at) setDialog({ type: "recovery", tab: t, rec, serverVersion: row.version });
      return t;
    } catch (e) {
      setNotice({ kind: "err", text: `Could not open the drawing: ${api.cleanError(e)}` });
      return null;
    } finally { setLoading((n) => n - 1); }
  }, [addTab]);

  // open the drawings named in the URL once
  const booted = useRef(false);
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const ids = (params.get("d") || "").split(",").filter(Boolean).slice(0, 12);
    const a = params.get("a");
    (async () => {
      for (const id of ids) await openDrawing(id, { activate: id === a || ids.length === 1 });
      if (!ids.length) setDialog({ type: "open" });
    })();
  }, [params, openDrawing]);

  useEffect(() => { if (booted.current) syncUrl(activeKey); }, [activeKey, syncUrl, tabs.length]);

  // ------------------------------------------------------------------ saving
  const saveTab = useCallback(async (t, silent = false) => { if (!t) return false; const ok = await t.save({ silent }); bump(); return ok; }, [bump]);
  const saveActiveRef = useRef(null);
  saveActiveRef.current = () => saveTab(ctl);

  const saveEvery = autosaveMs(prefs);
  useEffect(() => {
    const iv = setInterval(() => {
      for (const t of tabsRef.current) if (t.dirty && ["dirty", "offline", "error"].includes(t.status)) t.save({ silent: true }).then(bump);
    }, saveEvery);
    return () => clearInterval(iv);
  }, [bump, saveEvery]);
  useEffect(() => {
    const on = () => { setOnline(true); for (const t of tabsRef.current) if (t.dirty && t.status === "offline") t.save({ silent: true }).then(bump); };
    const off = () => setOnline(false);
    const before = (e) => { if (tabsRef.current.some((t) => t.dirty)) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("online", on); window.addEventListener("offline", off); window.addEventListener("beforeunload", before);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); window.removeEventListener("beforeunload", before); };
  }, [bump]);

  const closeTab = useCallback((t, force = false) => {
    if (!force && t.dirty) {
      setDialog({ type: "confirm", title: "Unsaved changes", message: `"${t.meta.name}" has changes that are not saved to the server yet.`, buttons: [
        { label: "Cancel", onClick: () => setDialog(null) },
        { label: "Close without saving", kind: "danger", onClick: () => { api.clearRecovery(t.meta.drawingId); setDialog(null); closeTab(t, true); } },
        ...(t.status !== "conflict" ? [{ label: "Save and close", kind: "primary", onClick: async () => { setDialog(null); if (await t.save()) closeTab(t, true); else bump(); } }] : []),
      ] });
      return;
    }
    t.dispose();
    const rest = tabsRef.current.filter((x) => x !== t);
    tabsRef.current = rest;
    if (activeKey === t.meta.key) setActiveKey(rest.length ? rest[rest.length - 1].meta.key : null);
    bump();
  }, [activeKey, bump]);

  const createAndOpen = useCallback(async (name, projectId, doc = createDocument()) => {
    const r = await api.createDrawing(name, projectId, doc);
    setDialog(null);
    const t = await openDrawing(r.id);
    return t;
  }, [openDrawing]);

  const openRevision = useCallback(async (revId) => {
    try {
      const r = await api.loadRevision(revId);
      const v = validateDocument(r.data);
      if (!v.ok) throw new Error(v.error);
      const src = ctl;
      addTab({ drawingId: null, sourceDrawingId: r.drawing_id, name: `${src?.meta.name || "Drawing"} — R${r.revision_no} ${r.label}`, projectId: src?.meta.projectId, projectLabel: src?.meta.projectLabel, version: r.drawing_version, readOnly: true, revisionLabel: `R${r.revision_no}` }, v.doc);
      setDialog(null);
    } catch (e) { setNotice({ kind: "err", text: api.cleanError(e) }); }
  }, [ctl, addTab]);

  const reloadLatest = useCallback(async (t) => {
    const id = t.meta.drawingId;
    api.clearRecovery(id);
    closeTab(t, true);
    await openDrawing(id);
  }, [closeTab, openDrawing]);

  // ------------------------------------------------------------------ actions
  const exit = useCallback(async () => {
    const dirty = tabsRef.current.filter((t) => t.dirty);
    for (const t of dirty) if (t.status !== "conflict") await t.save({ silent: true });
    if (tabsRef.current.some((t) => t.dirty)) {
      setDialog({ type: "confirm", title: "Some changes are not saved", message: "At least one drawing could not be saved to the server (see its tab). Leave anyway? A recovery copy stays on this device.", buttons: [
        { label: "Stay", kind: "primary", onClick: () => setDialog(null) }, { label: "Leave", kind: "danger", onClick: () => { tabsRef.current = []; navigate("/design-studio"); } },
      ] });
      return;
    }
    navigate("/design-studio");
  }, [navigate]);

  const ui = {
    new: () => setDialog({ type: "new" }), open: () => setDialog({ type: "open" }), save: () => saveTab(ctl),
    revision: () => { if (!ctl || ctl.readOnly) return; setDialog({ type: "prompt", title: "Save revision", label: "Revision name (e.g. R1 for client approval)", okLabel: "Save revision", note: "The drawing is saved first, then this exact version is frozen as a revision.", onSubmit: async (label) => {
      if (ctl.dirty && !(await ctl.save())) throw new Error(ctl.statusText || "The drawing could not be saved, so no revision was recorded.");
      const r = await api.createRevision(ctl.meta.drawingId, label, ctl.meta.version);
      ctl.engine.log(`Revision R${r.revision_no} "${r.label}" recorded from version ${r.drawing_version}.`); setDialog(null); bump();
    } }); },
    revisions: () => { const id = ctl?.meta.drawingId || ctl?.meta.sourceDrawingId; if (id) setDialog({ type: "revisions", drawingId: id }); },
    importFile: () => { api.myProjects().then((projects) => setDialog({ type: "import", projects })).catch(() => setDialog({ type: "import", projects: [] })); },
    saveCopy: () => { if (!ctl) return; setDialog({ type: "prompt", title: "Save as copy", label: "Name of the new drawing", initial: `${ctl.meta.name.replace(/ — R\d+.*$/, "")} (copy)`, okLabel: "Create copy", onSubmit: async (name) => {
      await createAndOpen(name, ctl.meta.projectId, JSON.parse(JSON.stringify(ctl.drawing.toJSON())));
    } }); },
    rename: () => { if (!ctl || ctl.readOnly) return; setDialog({ type: "prompt", title: "Rename drawing", label: "Drawing name", initial: ctl.meta.name, okLabel: "Rename", onSubmit: async (name) => { await api.renameDrawing(ctl.meta.drawingId, name); ctl.meta.name = name; setDialog(null); bump(); } }); },
    closeTab: () => ctl && closeTab(ctl), exit,
    undo: () => ctl?.undo(), redo: () => ctl?.redo(),
    fullscreen: () => { try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); } catch { /* not allowed */ } },
    guide: () => setDialog({ type: "help", tab: "guide" }), features: () => setDialog({ type: "help", tab: "features" }),
    renameLayout: (lo) => setDialog({ type: "prompt", title: "Rename layout", label: "Layout name", initial: lo.name, okLabel: "Rename", onSubmit: async (name) => {
      if (name.toLowerCase() === "model" || ctl.layouts.some((l) => l.id !== lo.id && l.name.toLowerCase() === name.toLowerCase())) throw new Error(`"${name}" is already used. Choose another name.`);
      const err = ctl.updateLayout(lo.id, { name }, "Rename layout");
      if (err) throw new Error(err);
      setDialog(null); bump();
    } }),
    deleteLayout: (lo) => setDialog({ type: "confirm", title: "Delete layout", message: `Delete the layout "${lo.name}"? The drawing itself is not touched, and Undo brings the layout back.`, buttons: [
      { label: "Cancel", onClick: () => setDialog(null) },
      { label: "Delete layout", kind: "danger", onClick: () => { const err = ctl.changeLayouts(`Delete layout ${lo.name}`, (list) => list.filter((l) => l.id !== lo.id)); if (err) setNotice({ kind: "err", text: err }); ctl.setSpace(null); setDialog(null); bump(); } },
    ] }),
    customScale: (lo, vp) => setDialog({ type: "prompt", title: "Viewport scale", label: "Scale (for example 1:30, 2:1 or 3/8\"=1'-0\")", initial: "", okLabel: "Set scale",
      note: "Paper : drawing. 1:30 means 30 mm of the drawing is 1 mm on paper.", onSubmit: async (text) => {
        const sc = parseScale(text);
        if (!sc) throw new Error(`"${text}" is not a scale. Type it like 1:30.`);
        const err = ctl.updateViewport(lo.id, vp.id, { scale: sc }, "Viewport scale");
        if (err) throw new Error(err);
        setDialog(null); bump();
      } }),
    tabsInfo: () => ctl?.engine.log(`${tabs.length} drawing(s) open. Click a tab above the canvas (or Ctrl+F6 / Ctrl+Shift+F6) to switch; each keeps its own undo history.`),
    // ---- keyboard-only screens (spec §6)
    contextHelp: () => setDialog({ type: "help", tab: "commands", query: ctl?.engine.name || "" }),
    keysRef: () => setDialog({ type: "help", tab: "keys" }),
    shortcuts: () => setDialog({ type: "shortcuts" }),
    sysvars: () => setDialog({ type: "sysvars" }),
    history: () => { if (prefsRef.current.cmdHidden) { setPref("cmdHidden", false); setPref("cmdTall", true); } else setPref("cmdTall", !prefsRef.current.cmdTall); },
    commandLine: (on) => setPref("cmdHidden", on === undefined ? !prefsRef.current.cmdHidden : !on),
    toggleCommandLine: () => setPref("cmdHidden", !prefsRef.current.cmdHidden),
    cleanScreen: (on) => setPref("clean", on === undefined ? !prefsRef.current.clean : !!on),
    showProps: (on = true) => { if (on && prefsRef.current.clean) setPref("clean", false); setPref("propsCollapsed", !on); },
    toggleProps: () => { if (prefsRef.current.clean) { setPref("clean", false); setPref("propsCollapsed", false); } else setPref("propsCollapsed", !prefsRef.current.propsCollapsed); },
    nextTab: () => cycleTab(1), prevTab: () => cycleTab(-1),
  };
  const uiRef = useRef(ui);
  uiRef.current = ui;
  function cycleTab(d) {
    const list = tabsRef.current;
    if (list.length < 2) { ctl?.engine.log("Only one drawing is open."); bump(); return; }
    const i = Math.max(0, list.findIndex((t) => t.meta.key === activeKey));
    setActiveKey(list[(i + d + list.length) % list.length].meta.key);
  }
  /** Run a shortcut's action; a key kept for a feature that is not built yet says so. */
  const runShortcut = (id, chord) => {
    const a = ACTION_BY_ID.get(id);
    if (!a) return;
    if (!a.a) {
      const msg = `${chord}: ${a.label} is not available yet (${a.note}).`;
      if (ctl) { ctl.engine.log(msg); bump(); } else setNotice({ kind: "info", text: msg });
      return;
    }
    if (a.a.startsWith("pref:")) {
      const k = a.a.slice(5), before = prefsRef.current, on = !before[k];
      const patch = exclusivePatch(before, k, on);
      togglePref(k);
      ctl?.engine.log(`${chord}: ${a.label.replace(/ on \/ off.*$/, "")} ${on ? "on" : "off"}${patch.polar === false ? " (polar tracking off)" : patch.ortho === false ? " (ortho off)" : ""}`);
      bump();
      return;
    }
    act(a.a);
  };
  const act = (a) => {
    if (!a) return;
    const [kind, rest] = [a.slice(0, a.indexOf(":")), a.slice(a.indexOf(":") + 1)];
    if (kind === "ui") return ui[rest]?.();
    if (kind === "pref") return togglePref(rest);
    if (kind === "cmd") {
      if (!ctl) { setNotice({ kind: "info", text: "Open or create a drawing first (File > New / Open)." }); return; }
      const [name, arg] = rest.split(" ");
      ctl.run(name);
      if (arg && ctl.engine.active) ctl.engine.submitText(arg);
      bump();
    }
  };
  const actRef = useRef(act);
  actRef.current = act;
  const runRef = useRef(runShortcut);
  runRef.current = runShortcut;

  // ------------------------------------------------------------------ keyboard
  // Every configurable key goes through the shortcut engine (studio/core/shortcuts.js): it decides by where the key was pressed,
  // so typing in a field or in the command line is never taken over. The fixed CAD keys (Esc, Enter, Space, Del, arrows,
  // typing goes to the command line) follow.
  const cmdInputRef = useRef(null);
  useEffect(() => {
    const active = () => tabsRef.current.find((x) => x.meta.key === activeKey);
    const onKey = (e) => {
      if (e.key === "Shift") active()?.setTempOrtho(true);
      if (dialog || e.defaultPrevented) return;
      const t = active();
      const tag = e.target?.tagName;
      const inCmd = e.target === cmdInputRef.current;
      const inField = !inCmd && (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || !!e.target?.isContentEditable);
      const chord = chordFromEvent(e);
      const where = inField ? "field" : inCmd ? (cmdInputRef.current.value ? "cmd-text" : "cmd-empty") : "canvas";
      const id = decide(kmRef.current, chord, where);
      if (id) { e.preventDefault(); runRef.current(id, chord); return; }
      if (inField) return;
      if ((e.ctrlKey || e.metaKey || e.altKey) && !isAltGrChar(e)) return; // a combination with no action: left to the browser
      if (!t || inCmd) return; // the command input handles Esc / Enter / Space / arrows / typing itself
      if (e.key === "Escape") { e.preventDefault(); t.escape(); bump(); return; }
      if (e.key === "Delete" && t.selection.length && !t.engine.active) { e.preventDefault(); actRef.current("cmd:ERASE"); return; }
      if (e.key === "Enter" || (e.key === " " && t.engine.request?.kind !== "text")) { e.preventDefault(); t.engine.submitEnter(); bump(); return; }
      if ((e.key === "ArrowUp" || e.key === "ArrowDown") && cmdInputRef.current) {
        // the command history from anywhere: the command line takes the key
        e.preventDefault();
        cmdInputRef.current.focus();
        cmdInputRef.current.dispatchEvent(new KeyboardEvent("keydown", { key: e.key, bubbles: true }));
        return;
      }
      if (e.key.length === 1 && cmdInputRef.current) {
        // AutoCAD-style: typing anywhere goes to the command line (AltGr characters such as @ included)
        e.preventDefault();
        const el = cmdInputRef.current;
        el.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, el.value + e.key);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
    };
    const onUp = (e) => { if (e.key === "Shift") active()?.setTempOrtho(false); };
    const onBlur = () => active()?.setTempOrtho(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onUp); window.removeEventListener("blur", onBlur); };
  }); // re-bound each render: reads the latest state through refs / closures

  // ------------------------------------------------------------------ render
  const status = ctl ? STATUS[ctl.status] || ["", ""] : null;
  return (
    <div className="mds-root" onContextMenu={(e) => e.preventDefault()}>
      <Header ctl={ctl} status={status} online={online} ui={ui} />
      <MenuBar prefs={prefs} act={act} keyFor={keyFor} />
      {prefs.clean ? <div className="mds-ribbon" data-testid="clean-screen" /> : <Ribbon ctl={ctl} prefs={prefs} act={act} setPref={setPref} keyFor={keyFor} bump={bump} />}
      <div className="mds-dtabs">
        {tabs.map((t) => (
          <div key={t.meta.key} role="tab" aria-selected={t === ctl} className={`mds-dtab ${t === ctl ? "active" : ""}`} onClick={() => setActiveKey(t.meta.key)} title={`${t.meta.projectLabel ? `${t.meta.projectLabel} · ` : ""}${t.meta.name}`}>
            <span className="nm">{t.readOnly ? "🔒 " : ""}{t.meta.name}</span>{t.dirty && <span className="dot" title="Unsaved changes">●</span>}
            <button type="button" className="x" aria-label={`Close ${t.meta.name}`} onClick={(e) => { e.stopPropagation(); closeTab(t); }}>✕</button>
          </div>))}
        <button type="button" className="mds-dtab-add" title="New drawing (Ctrl+N)" onClick={ui.new}>+</button>
        <button type="button" className="mds-dtab-add" title="Open drawing (Ctrl+O)" onClick={ui.open} style={{ fontSize: 12 }}>Open…</button>
      </div>
      <div className="mds-main">
        <div style={{ position: "relative", minWidth: 0, minHeight: 0, display: "flex" }}>
          {ctl ? <CadCanvas key={ctl.meta.key} ctl={ctl} prefs={prefs} act={act} bump={bump} /> : (
            <div className="mds-empty"><div style={{ textAlign: "center" }}>
              <p>{loading ? "Opening…" : "No drawing open."}</p>
              {!loading && <><button type="button" className="mds-btn primary" onClick={ui.new}>New drawing</button>{" "}<button type="button" className="mds-btn" onClick={ui.open}>Open drawing</button></>}
            </div></div>)}
          {ctl && (ctl.status === "conflict" || ctl.status === "error" || ctl.status === "offline") && (
            <div className={`mds-banner ${ctl.status === "offline" ? "" : "err"}`}>
              <span>{ctl.statusText}</span>
              {ctl.status === "conflict" && <><button type="button" onClick={ui.saveCopy}>Save my version as a copy</button><button type="button" onClick={() => reloadLatest(ctl)}>Load the latest version (discard mine)</button></>}
              {ctl.status === "error" && <button type="button" onClick={() => saveTab(ctl)}>Try again</button>}
            </div>)}
          {notice && <div className={`mds-banner ${notice.kind || "info"}`} style={{ top: ctl && ["conflict", "error", "offline"].includes(ctl.status) ? 52 : 8 }}><span>{notice.text}</span><button type="button" onClick={() => setNotice(null)}>OK</button></div>}
        </div>
        {ctl && !prefs.clean && (ctl.layout
          ? <LayoutPanel ctl={ctl} act={act} bump={bump} ui={ui} collapsed={prefs.propsCollapsed} onToggle={() => setPref("propsCollapsed", !prefs.propsCollapsed)} />
          : <PropertiesPanel ctl={ctl} collapsed={prefs.propsCollapsed} onToggle={() => setPref("propsCollapsed", !prefs.propsCollapsed)} />)}
      </div>
      <CommandLine ctl={ctl} inputRef={cmdInputRef} bump={bump} hidden={prefs.cmdHidden} tall={prefs.cmdTall} setTall={(v) => setPref("cmdTall", v)} />
      <LayoutTabs ctl={ctl} bump={bump} />
      <StatusBar ctl={ctl} prefs={prefs} togglePref={togglePref} keyFor={keyFor} ui={ui} />

      {layerPal && ctl && <LayerPalette key={ctl.meta.key} ctl={ctl} at={layerPal} onClose={() => { setLayerPal(null); bump(); }} />}
      {dialog?.type === "units" && ctl && <UnitsDialog ctl={ctl} onClose={() => { setDialog(null); bump(); }} />}
      {dialog?.type === "dimstyle" && ctl && <DimStyleManager ctl={ctl} onClose={() => { setDialog(null); bump(); }} />}
      {dialog?.type === "textstyle" && ctl && <TextStyleManager ctl={ctl} onClose={() => { setDialog(null); bump(); }} />}
      {dialog?.type === "wallstyles" && ctl && <WallStyleManager ctl={ctl} onClose={() => { setDialog(null); bump(); }} />}
      {dialog?.type === "levels" && ctl && <LevelsDialog ctl={ctl} onClose={() => { setDialog(null); bump(); }} />}
      {dialog?.type === "3d" && ctl && <React.Suspense fallback={null}><View3D ctl={ctl} onClose={() => { setDialog(null); bump(); }} /></React.Suspense>}
      {dialog?.type === "symbols" && ctl && <SymbolLibrary ctl={ctl} cat={dialog.cat} onClose={() => { setDialog(null); bump(); }}
        onPlace={({ sym, params, deg }) => {
          // Place: SYMBOL with the chosen symbol, its size and rotation typed in, then each click places one
          setDialog(null);
          ctl.run("SYMBOL");
          const say = (t) => { if (ctl.engine.active) ctl.engine.submitText(String(t)); };
          say(sym.name);
          if (params.w !== undefined) { say(sym.linear ? "L" : "W"); say(params.w); }
          if (params.d !== undefined) { say("D"); say(params.d); }
          if (params.sz !== undefined) { say("S"); say(params.sz); }
          say("R"); say(Math.round(deg * 1e6) / 1e6);
          bump();
        }} />}
      {dialog?.type === "materials" && ctl && <MaterialsManager ctl={ctl} onClose={() => { setDialog(null); bump(); }} />}
      {dialog?.type === "attedit" && ctl && <AttributeEditor key={dialog.id} ctl={ctl} id={dialog.id} onClose={() => { setDialog(null); bump(); }}
        onSelectBlock={() => { setDialog(null); ctl.engine.start("EATTEDIT"); ctl.redraw(); bump(); }} />}
      {dialog?.type === "attdef" && ctl && <AttdefEditor key={dialog.id} ctl={ctl} id={dialog.id} onClose={() => { setDialog(null); bump(); }} />}
      {dialog?.type === "dxfout" && ctl && <DxfExportDialog ctl={ctl} onClose={() => setDialog(null)} />}
      {dialog?.type === "plot" && ctl && <PlotDialog ctl={ctl} onClose={() => setDialog(null)} />}
      {dialog?.type === "publish" && ctl && <PublishDialog ctl={ctl} onClose={() => setDialog(null)} />}
      {dialog?.type === "import" && (
        <Modal title="Import DWG / DXF" onClose={() => setDialog(null)}>
          <DwgImport lang="en" projects={dialog.projects || []} onDone={(id) => { setDialog(null); openDrawing(id); }} onCancel={() => setDialog(null)} />
        </Modal>
      )}
      {dialog?.type === "osnap" && <OsnapDialog prefs={prefs} setPref={setPref} onClose={() => setDialog(null)} />}
      {dialog?.type === "help" && <HelpDialog tab={dialog.tab} query={dialog.query} shortcuts={prefs.shortcuts} onClose={() => setDialog(null)} />}
      {dialog?.type === "qselect" && ctl && <QuickSelectDialog ctl={ctl} onClose={() => { setDialog(null); bump(); }} />}
      {dialog?.type === "sysvars" && <SysvarsDialog env={ctl ? ctl.engine.sysvars() : { prefs: () => prefsRef.current, setPref, drawing: null, readOnly: false }} onClose={() => { setDialog(null); bump(); }} />}
      {dialog?.type === "shortcuts" && <ShortcutsDialog shortcuts={prefs.shortcuts} onChange={(sp) => setPref("shortcuts", sp)} onClose={() => setDialog(null)} />}
      {dialog?.type === "new" && <NewDrawingDialog defaultProjectId={ctl?.meta.projectId} onClose={() => setDialog(null)} onCreate={(n, p) => createAndOpen(n, p)} />}
      {dialog?.type === "open" && <OpenDrawingDialog openIds={tabs.map((t) => t.meta.drawingId).filter(Boolean)} onClose={() => setDialog(null)} onOpen={(id) => { setDialog(null); openDrawing(id); }} />}
      {dialog?.type === "revisions" && <RevisionsDialog drawingId={dialog.drawingId} onClose={() => setDialog(null)} onOpenRevision={openRevision} />}
      {dialog?.type === "prompt" && <PromptDialog {...dialog} onClose={() => setDialog(null)} />}
      {dialog?.type === "confirm" && <ConfirmDialog {...dialog} onClose={() => setDialog(null)} />}
      {dialog?.type === "recovery" && (
        <ConfirmDialog title="Unsaved changes found on this device" onClose={() => setDialog(null)}
          message={dialog.rec.baseVersion === dialog.serverVersion
            ? `"${dialog.tab.meta.name}" has changes from ${when(dialog.rec.at)} that never reached the server (the browser closed or went offline). Restore them?`
            : `"${dialog.tab.meta.name}" has unsaved changes from ${when(dialog.rec.at)} based on version ${dialog.rec.baseVersion}, but the server copy is now version ${dialog.serverVersion}. You can open your changes in a separate tab and save them as a copy; the server copy is not touched.`}
          buttons={[
            { label: "Discard them", kind: "danger", onClick: () => { api.clearRecovery(dialog.tab.meta.drawingId); setDialog(null); } },
            { label: dialog.rec.baseVersion === dialog.serverVersion ? "Restore my changes" : "Open my changes in a new tab", kind: "primary", onClick: () => {
              const v = validateDocument(dialog.rec.doc);
              if (!v.ok) { setNotice({ kind: "err", text: `The recovery copy is damaged: ${v.error}` }); setDialog(null); return; }
              const src = dialog.tab;
              if (dialog.rec.baseVersion === dialog.serverVersion) {
                tabsRef.current = tabsRef.current.filter((x) => x !== src); src.dispose();
                addTab({ ...src.meta, key: undefined }, v.doc, { dirty: true });
              } else {
                const t = addTab({ ...src.meta, key: undefined, name: `${src.meta.name} (my unsaved changes)`, version: dialog.rec.baseVersion }, v.doc, { dirty: true });
                t.status = "conflict"; t.statusText = `These changes were based on version ${dialog.rec.baseVersion}; the server has version ${dialog.serverVersion}. Save them as a copy, or discard them.`;
              }
              setDialog(null);
            } },
          ]} />)}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ header / menus / ribbon
function Header({ ctl, status, online, ui }) {
  return (
    <div className="mds-header">
      <span className="mds-brand">Mood <span>Design Studio</span></span>
      {ctl && <span className="mds-hinfo">{ctl.meta.projectLabel ? <>{ctl.meta.projectLabel} · </> : null}<strong>{ctl.meta.name}</strong>{ctl.meta.drawingId ? ` · v${ctl.meta.version}` : ""}{ctl.meta.revisionLabel ? ` · ${ctl.meta.revisionLabel}` : ""}</span>}
      <span className="mds-spacer" />
      {status && <span className={`mds-pill ${status[1]}`}>{status[0]}</span>}
      <span className={`mds-pill ${online ? "ok" : "err"}`}>{online ? "Online" : "Offline"}</span>
      <button type="button" className="mds-hbtn" onClick={ui.save} disabled={!ctl || ctl.readOnly} title="Save (Ctrl+S)">Save</button>
      <button type="button" className="mds-hbtn" onClick={ui.fullscreen} title="Full screen">⛶</button>
      <button type="button" className="mds-hbtn" onClick={ui.exit} title="Back to Staff Pilot">↩ Staff Pilot</button>
    </div>
  );
}

function MenuBar({ prefs, act, keyFor }) {
  const [open, setOpen] = useState(null);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(null);
    const t = setTimeout(() => window.addEventListener("mousedown", close), 0);
    return () => { clearTimeout(t); window.removeEventListener("mousedown", close); };
  }, [open]);
  const toggled = { grid: prefs.grid, lwt: prefs.lwt, dark: prefs.theme === "dark", ribbonCollapsed: prefs.ribbonCollapsed, clean: prefs.clean, cmdShown: !prefs.cmdHidden };
  return (
    <div className="mds-menubar">
      {MENUS.map((m) => (
        <div key={m.label} className={`mds-menu ${open?.label === m.label ? "open" : ""}`}>
          <button type="button" onMouseDown={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setOpen(open?.label === m.label ? null : { label: m.label, x: r.left, y: r.bottom }); }}
            onMouseEnter={(e) => { if (open && open.label !== m.label) { const r = e.currentTarget.getBoundingClientRect(); setOpen({ label: m.label, x: r.left, y: r.bottom }); } }}>{m.label}</button>
          {open?.label === m.label && (
            <div className="mds-dropdown" style={{ left: Math.min(open.x, window.innerWidth - 240), top: open.y }} onMouseDown={(e) => e.stopPropagation()}>
              {m.items.map((it, i) => it === "-" ? <div key={i} className="mds-sep" /> : (
                <button key={it.label} type="button" className="mds-mi" disabled={!it.a} title={it.phase ? `Planned — Phase ${it.phase}` : undefined}
                  onClick={() => { setOpen(null); act(it.a); }}>
                  {it.toggle && toggled[it.toggle] && <span className="chk">✓</span>}
                  <span>{it.label}</span><span className="k">{it.phase ? `Phase ${it.phase}` : keyFor(it.a) || it.key || ""}</span>
                </button>))}
            </div>)}
        </div>))}
    </div>
  );
}

function Ribbon({ ctl, prefs, act, setPref, keyFor, bump }) {
  const [tab, setTab] = useState("Home");
  // multiline text or a note being edited in place: AutoCAD's contextual Text Editor tab is shown (and picked) until it ends
  const treq = ctl?.engine.request;
  const textTab = treq?.want === "textedit" && (treq.target.kind === "mtext" || treq.target.kind === "leader");
  const sel = ctl?.selection || [];
  const hatchSel = !textTab && !ctl?.readOnly && !ctl?.layout && sel.length > 0 && sel.every((id) => ctl.drawing.get(id)?.type === "hatch");
  const selKey = hatchSel ? sel.join(",") : "";
  const [away, setAway] = useState("");        // the hatch selection for which another tab was picked
  const hatchTab = hatchSel && away !== selKey;
  const ctxTab = textTab || hatchTab;
  const def = RIBBON.find((r) => r.tab === tab) || RIBBON[0];
  const d = ctl?.drawing;
  const toggled = { grid: prefs.grid, lwt: prefs.lwt, dark: prefs.theme === "dark", rcp: d?.doc.planView === "ceiling", floorplan: !!d && d.doc.planView !== "ceiling", levelsAll: d?.doc.levelShow === "all" };
  // fitting the tab into the window: 0 = every label shown; 1 = the less-used groups show icons only; 2 = every small tool
  // shows its icon only (the name is in its tooltip). Beyond that the row scrolls sideways: groups never squeeze into each other.
  const bodyRef = useRef(null);
  const [winW, setWinW] = useState(() => window.innerWidth);
  useEffect(() => { const f = () => setWinW(window.innerWidth); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const fitKey = `${tab}|${winW}|${prefs.ribbonCollapsed ? 1 : 0}`;
  const [fit, setFit] = useState({ key: "", level: 0 });
  const level = fit.key === fitKey ? fit.level : 0;
  useLayoutEffect(() => {
    const b = bodyRef.current;
    if (!b) return;
    if (b.scrollWidth > b.clientWidth + 1 && level < 2) setFit({ key: fitKey, level: level + 1 });
    else if (fit.key !== fitKey) setFit({ key: fitKey, level });
  }, [level, fitKey, fit.key]);
  return (
    <div className="mds-ribbon">
      <div className="mds-rtabs">
        {RIBBON.map((r) => <button key={r.tab} type="button" className={`mds-rtab ${r.tab === tab && !ctxTab ? "active" : ""}`} onClick={() => { setTab(r.tab); if (hatchSel) setAway(selKey); if (prefs.ribbonCollapsed) setPref("ribbonCollapsed", false); }}>{r.tab}</button>)}
        {textTab && <button type="button" className="mds-rtab contextual active" data-testid="text-editor-tabbtn">Text Editor</button>}
        {hatchSel && <button type="button" className={`mds-rtab contextual ${hatchTab ? "active" : ""}`} data-testid="hatch-editor-tabbtn" onClick={() => setAway("")}>Hatch Editor</button>}
        <button type="button" className="mds-rtab mds-rcollapse" title={prefs.ribbonCollapsed ? "Show the ribbon" : "Collapse the ribbon (more drawing space)"} onClick={() => setPref("ribbonCollapsed", !prefs.ribbonCollapsed)}>{prefs.ribbonCollapsed ? "▾" : "▴"}</button>
      </div>
      {!prefs.ribbonCollapsed && textTab && <TextEditorTab ctl={ctl} bump={bump} />}
      {!prefs.ribbonCollapsed && hatchTab && <HatchEditorTab ctl={ctl} bump={bump} ids={sel} />}
      {!prefs.ribbonCollapsed && !ctxTab && (
        <div className={`mds-rbody fit${level}`} ref={bodyRef} data-fit={level}>
          {def.groups.map((g) => (
            <div key={g.name} className={`mds-rgroup ${g.compact ? "compactable" : ""}`}>
              {g.special === "layers" ? (
                <div className="mds-layerbox">
                  <select disabled={!d || ctl.readOnly} value={d?.doc.currentLayer || ""} title="Current layer (new objects go here)" onChange={(e) => { try { d.transact("Set current layer", (tx) => tx.set("currentLayer", e.target.value)); } catch { /* shown in history */ } }}>
                    {(d?.doc.layers || []).map((l) => <option key={l.id} value={l.id} disabled={!!l.frozen}>{l.frozen ? "❄ " : l.visible ? "" : "(off) "}{l.locked ? "🔒 " : ""}{l.name}</option>)}
                  </select>
                  <button type="button" className="mds-tool" disabled={!d} onClick={() => act("cmd:LAYER")}><Icon name="layers" size={16} /> Layer properties</button>
                </div>
              ) : (
                <div className="mds-rgroup-tools">
                  {g.tools.map((t) => {
                    const planned = !!t.phase;
                    const active = ctl?.engine.name && t.a === `cmd:${ctl.engine.name}`;
                    return (
                      <button key={t.label} type="button" disabled={planned} className={`mds-tool ${t.big ? "big" : ""} ${t.toggle && toggled[t.toggle] ? "on" : ""} ${active ? "active-cmd" : ""}`}
                        title={planned ? `${t.label} — planned for Phase ${t.phase}` : `${t.label}${keyFor(t.a) || t.key ? ` (${keyFor(t.a) || t.key})` : ""}`} onClick={() => act(t.a)}>
                        <Icon name={planned ? "planned" : t.icon} size={t.big ? 24 : 16} /><span>{t.label}</span>
                      </button>);
                  })}
                  {g.dimStyle && d && <DimStyleSelect ctl={ctl} bump={bump} />}
                  {g.levels && d && <LevelSelect ctl={ctl} bump={bump} />}
                </div>)}
              <div className="mds-rgroup-name">{g.name}</div>
            </div>))}
        </div>)}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ canvas
function CadCanvas({ ctl, prefs, act, bump }) {
  const wrapRef = useRef(null), baseRef = useRef(null), overRef = useRef(null);
  const [ctx, setCtx] = useState(null);
  const lastMiddle = useRef(0);
  useEffect(() => {
    ctl.attach(baseRef.current, overRef.current);
    const ro = new ResizeObserver(([en]) => { const r = en.contentRect; ctl.resize(r.width, r.height); });
    ro.observe(wrapRef.current);
    const wheel = (e) => { e.preventDefault(); const r = wrapRef.current.getBoundingClientRect(); ctl.wheel({ x: e.clientX - r.left, y: e.clientY - r.top }, e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY); };
    const el = wrapRef.current;
    el.addEventListener("wheel", wheel, { passive: false });
    return () => { ro.disconnect(); el.removeEventListener("wheel", wheel); ctl.detach(); };
  }, [ctl]);
  useEffect(() => { ctl.redraw(); }, [ctl, prefs]);
  const pt = (e) => { const r = wrapRef.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const req = ctl.engine.request;
  const ctxItems = req ? [
    { label: "Enter", run: () => ctl.engine.submitEnter() }, { label: "Cancel", run: () => ctl.escape() },
    ...(req.options || []).map((o) => ({ label: o.label, run: () => ctl.engine.submitText(o.key) })),
  ] : [
    ...(ctl.engine.lastCommand ? [{ label: `Repeat ${ctl.engine.lastCommand}`, run: () => ctl.engine.submitEnter() }] : []),
    ...(ctl.selection.length ? ["MOVE", "COPY", "ROTATE", "SCALE", "MIRROR", "ERASE"].map((c) => ({ label: c[0] + c.slice(1).toLowerCase(), run: () => act(`cmd:${c}`) })) : []),
    ...(ctl.selection.length ? [{ label: "Select similar", run: () => act("cmd:SELECTSIMILAR") }] : []),
    { label: "Select all", run: () => act("cmd:SELECTALL") }, { label: "Quick select…", run: () => act("cmd:QSELECT") }, { label: "Zoom extents", run: () => act("cmd:ZOOM E") },
    { label: "Undo", run: () => ctl.undo(), disabled: !ctl.drawing.canUndo() }, { label: "Redo", run: () => ctl.redo(), disabled: !ctl.drawing.canRedo() },
  ];
  return (
    <div ref={wrapRef} className="mds-canvaswrap" style={{ flex: 1 }}
      onPointerDown={(e) => {
        if (e.button === 2) return;
        setCtx(null);
        // a click outside the in-place text editor ends the edit and keeps it (as AutoCAD)
        if (req?.want === "textedit") { ctl.tedit?.commit?.(); return; }
        if (document.activeElement && document.activeElement !== document.body && document.activeElement.tagName !== "BUTTON") document.activeElement.blur();
        if (e.button === 1) {
          e.preventDefault();
          const now = Date.now();
          if (now - lastMiddle.current < 350) { ctl.zoomExtents(); lastMiddle.current = 0; return; }
          lastMiddle.current = now;
        }
        ctl.pointerDown(e.button, pt(e), { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey });
        // follow the press on the whole window, so a selection window or grip drag that ends over the toolbars still completes
        const btn = e.button;
        const move = (ev) => ctl.pointerMove(pt(ev));
        const up = (ev) => {
          if (ev.button !== btn) return;
          window.removeEventListener("pointermove", move, true);
          window.removeEventListener("pointerup", up, true);
          ctl.pointerUp(btn, pt(ev));
          bump();
        };
        window.addEventListener("pointermove", move, true);
        window.addEventListener("pointerup", up, true);
      }}
      onPointerMove={(e) => { if (!ctl.press) ctl.pointerMove(pt(e)); }}
      onPointerLeave={() => { if (!ctl.press) ctl.pointerLeave(); }}
      onDoubleClick={(e) => { if (e.button === 0 && ctl.doubleClick(pt(e))) bump(); }}
      onContextMenu={(e) => { e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY }); }}>
      <canvas ref={baseRef} />
      <canvas ref={overRef} />
      {req?.want === "textedit" && <InPlaceTextEditor key={`${req.id}|${req.target.kind}|${req.target.cell ? `${req.target.cell.r},${req.target.cell.c}` : ""}`} ctl={ctl} req={req} bump={bump} />}
      <div className="mds-viewcube" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" title="Zoom extents" onClick={() => ctl.zoomExtents()}><Icon name="zext" size={15} /></button>
        <button type="button" title="Zoom in" onClick={() => { const v = ctl.activeView; v.zoomAt({ x: v.w / 2, y: v.h / 2 }, 1.5); ctl.redraw(); }}><Icon name="zin" size={15} /></button>
        <button type="button" title="Zoom out" onClick={() => { const v = ctl.activeView; v.zoomAt({ x: v.w / 2, y: v.h / 2 }, 1 / 1.5); ctl.redraw(); }}><Icon name="zout" size={15} /></button>
      </div>
      {ctx && (
        <div className="mds-ctx" style={{ left: Math.min(ctx.x, window.innerWidth - 210), top: Math.min(ctx.y, window.innerHeight - 260) }} onPointerDown={(e) => e.stopPropagation()} onMouseLeave={() => setCtx(null)}>
          {ctxItems.map((it) => <button key={it.label} type="button" className="mds-mi" disabled={it.disabled} onClick={() => { setCtx(null); it.run(); bump(); }}>{it.label}</button>)}
        </div>)}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ command line
function CommandLine({ ctl, inputRef, bump, hidden, tall, setTall }) {
  const [value, setValue] = useState("");
  const [sug, setSug] = useState(0);
  const histRef = useRef(null);
  const typed = useRef([]);
  const typedIdx = useRef(-1);
  const lines = ctl?.engine.history || [];
  useEffect(() => { if (histRef.current) histRef.current.scrollTop = histRef.current.scrollHeight; }, [lines.length, ctl]);
  const req = ctl?.engine.request;
  const all = useMemo(() => [...commandList().map((c) => ({ k: c.name, help: c.help })), ...Object.entries(DEFAULT_ALIASES).map(([a, c]) => ({ k: a, help: `→ ${c}` }))], []);
  const suggestions = !req && value.trim() && !/\s/.test(value) ? all.filter((c) => c.k.startsWith(value.trim().toUpperCase())).slice(0, 10) : [];
  const submit = (text) => {
    if (!ctl) return;
    if (text.trim()) { typed.current.push(text.trim()); if (typed.current.length > 100) typed.current.shift(); }
    typedIdx.current = -1;
    ctl.engine.submitText(text, { direction: ctl.cursorDirection() });
    setValue(""); setSug(0);
    ctl.redraw(); bump();
  };
  return (
    // hidden (Ctrl+9): no history; the input line floats at the bottom of the drawing and shows only while a command runs or
    // something is typed (typing anywhere still goes to it)
    <div className={`mds-cmd ${hidden ? "hidden" : ""} ${hidden && !req && !value ? "idle" : ""}`} data-testid="command-line">
      {!hidden && <div ref={histRef} className={`mds-cmd-hist ${tall ? "tall" : ""}`} onDoubleClick={() => setTall(!tall)} title="Double-click (or F2) to make the history taller" data-testid="command-history">
        {lines.slice(tall ? -1000 : -200).join("\n") || "Type a command (for example LINE or L) and press Enter. Type HELP for the list."}
      </div>}
      <div className="mds-cmd-row">
        {suggestions.length > 0 && (
          <div className="mds-suggest">{suggestions.map((s, i) => <div key={s.k} className={i === sug ? "sel" : ""} onMouseDown={(e) => { e.preventDefault(); submit(s.k); }}><strong>{s.k}</strong><small>{s.help}</small></div>)}</div>)}
        <span className="mds-cmd-prompt">{ctl ? ctl.engine.prompt : "Command:"}</span>
        <input ref={inputRef} value={value} disabled={!ctl} spellCheck={false} autoComplete="off" aria-label="Command line"
          onChange={(e) => { setValue(e.target.value); setSug(0); }}
          onKeyDown={(e) => {
            // Space works like Enter (CAD habit), except inside a feet-inches value such as 7' 4 1/2"
            // ... and except while typing text contents (TEXT command), where a space is a space
            const freeText = ctl?.engine.request?.kind === "text";
            if (e.key === "Enter" || (e.key === " " && !freeText && !/['"]/.test(value))) {
              e.preventDefault();
              if (suggestions.length && sug > 0) submit(suggestions[sug].k); else submit(value);
            } else if (e.key === "Tab" && suggestions.length) { e.preventDefault(); setValue(suggestions[sug].k); }
            else if (e.key === "ArrowDown" && suggestions.length) { e.preventDefault(); setSug((sug + 1) % suggestions.length); }
            else if (e.key === "ArrowUp" && suggestions.length) { e.preventDefault(); setSug((sug - 1 + suggestions.length) % suggestions.length); }
            else if (e.key === "ArrowUp" && typed.current.length) { e.preventDefault(); typedIdx.current = typedIdx.current < 0 ? typed.current.length - 1 : Math.max(0, typedIdx.current - 1); setValue(typed.current[typedIdx.current]); }
            else if (e.key === "ArrowDown" && typedIdx.current >= 0) { e.preventDefault(); typedIdx.current = Math.min(typed.current.length - 1, typedIdx.current + 1); setValue(typed.current[typedIdx.current]); }
            else if (e.key === "Escape") { setValue(""); ctl?.escape(); bump(); e.currentTarget.blur(); }
          }} />
        {req?.options?.length > 0 && (
          <div className="mds-cmd-opts">{req.options.map((o) => <button key={o.key} type="button" onClick={() => submit(o.key)} title={`Type ${o.key}`}>{o.label}</button>)}</div>)}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ status bar
function StatusBar({ ctl, prefs, togglePref, keyFor, ui }) {
  const u = ctl?.drawing.doc.settings.units;
  const p = ctl?.cursorWorld;
  const T = ({ k, label, title, disabled }) => (
    <button type="button" className={`mds-stoggle ${!disabled && prefs[k] ? "on" : ""}`} disabled={disabled} title={title} onClick={() => togglePref(k)}>{label}</button>);
  return (
    <div className="mds-status">
      <span className="mds-scoords">{p && u ? (ctl.space ? `${p.x.toFixed(1)}, ${p.y.toFixed(1)} mm on paper` : `${formatLength(p.x, u)}, ${formatLength(p.y, u)}, ${formatLength(0, u)}`) : "—"}</span>
      <span className="mds-sitem" title={ctl?.space ? "Paper space: the sheet is in millimetres" : "Model space: the drawing at full size"}>{ctl?.space ? "PAPER" : "MODEL"}</span>
      <T k="grid" label="GRID" title={`Grid (${keyFor("pref:grid") || "no key"})`} />
      <T k="snap" label="SNAP" title={`Grid snap (${keyFor("pref:snap") || "no key"})`} />
      <T k="ortho" label="ORTHO" title={`Ortho (${keyFor("pref:ortho") || "no key"}; hold Shift for a moment of ortho) — turns polar tracking off`} />
      <T k="osnapOn" label="OSNAP" title={`Object snap (${keyFor("pref:osnapOn") || "no key"}) — right-click the canvas or type OS for settings`} />
      <T k="polar" label="POLAR" title={`Polar tracking (${keyFor("pref:polar") || "no key"}): every ${prefs.polarInc || 45}° from the last point — turns ortho off; change the angle in Object snap settings (OS)`} />
      <T k="otrack" label="OTRACK" title={`Object snap tracking (${keyFor("pref:otrack") || "no key"}): pause on a snap point to acquire it, then follow the dotted lines (needs OSNAP on)`} />
      <T k="lwt" label="LWT" title="Show lineweights" />
      <span className="mds-sitem">{u ? `Units: ${u.format === "ftin" ? "ft-in" : u.format}` : ""}</span>
      <span className="mds-sitem">{ctl ? `Layer: ${ctl.drawing.currentLayer?.name}` : ""}</span>
      <span className="mds-sitem">{ctl ? `${ctl.drawing.count} objects${ctl.selection.length ? ` · ${ctl.selection.length} selected` : ""}` : ""}</span>
      {ctl?.readOnly && <span className="mds-sitem">Read-only</span>}
      <span className="mds-spacer" />
      <button type="button" className={`mds-stoggle ${prefs.clean ? "on" : ""}`} title={`Clean screen (${keyFor("ui:cleanScreen") || "no key"}): hide the ribbon and the side panel`} aria-label="Clean screen" onClick={() => ui.cleanScreen()}>⛶</button>
    </div>
  );
}
