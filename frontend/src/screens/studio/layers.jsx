// Mood Design Studio — AutoCAD's Layer Properties Manager (LAYER, LA): a palette that stays open while you draw. Toolbar
// (New Layer Alt+N, Delete Layer Alt+D, Set Current Alt+C), the filter tree (All, All Used Layers, Invert filter), search,
// the columns Status, Name, On, Freeze, Lock, Plot, Color, Linetype, Lineweight, Description (click a header to sort),
// several rows selected with Ctrl / Shift (a click on a selected row's setting changes them all), F2 / double-click to
// rename, the right-click menu, and AutoCAD's Select Color, Select Linetype and Lineweight dialogs.
import React, { useEffect, useMemo, useRef, useState } from "react";
import * as E from "../../studio/core/entities.js";
import * as LY from "../../studio/core/layers.js";
import { aciHex } from "../../studio/io/acad.js";
import { addOfficeLayers, OFFICE_LAYERS } from "../../studio/core/office.js";
import { Modal } from "./panels.jsx";

const DASH = { continuous: "", dashed: "12 6", hidden: "6 4", center: "18 4 4 4", dot: "2 4" };
const LT_DESC = { continuous: "Solid line", dashed: "Dashed __ __ __ __", hidden: "Hidden _ _ _ _ _ _", center: "Center ____ _ ____ _", dot: "Dot . . . . . . ." };
const ltLabel = (t) => (t ? t[0].toUpperCase() + t.slice(1) : "Continuous");

// ------------------------------------------------------------------------------------------------ Select Color
/** AutoCAD's index colours 10–249: 24 hues across, the shades in two bands (even shades above, odd below), as its palette. */
const GRID_ROWS = [0, 2, 4, 6, 8, 1, 3, 5, 7, 9];
export function SelectColorDialog({ title = "Select Color", value, onOk, onCancel }) {
  const [tab, setTab] = useState("index");
  const [hex, setHex] = useState(value || "#000000");
  const [text, setText] = useState(LY.colorLabel(value || "#000000"));
  const [bad, setBad] = useState(false);
  const choose = (h) => { setHex(h); setText(LY.colorLabel(h)); setBad(false); };
  const typed = (t) => { setText(t); const h = LY.parseColor(t); setBad(!h); if (h) setHex(h); };
  const swatch = (i) => <button key={i} type="button" className={`mds-aci${aciHex(i) === hex ? " on" : ""}`}
    style={{ background: i === 7 ? "#ffffff" : aciHex(i) }} title={`Index color: ${i}`} data-testid={`aci-${i}`} onClick={() => choose(aciHex(i))} onDoubleClick={() => onOk(aciHex(i))} />;
  const rgb = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));
  return (
    <Modal title={title} size="narrow" onClose={onCancel}
      foot={<><span style={{ flex: 1 }} /><button type="button" className="mds-btn primary" data-testid="color-ok" disabled={bad} onClick={() => onOk(hex)}>OK</button>
        <button type="button" className="mds-btn" onClick={onCancel}>Cancel</button></>}>
      <div className="mds-dstabs" role="tablist">
        <button type="button" className={`mds-dstab${tab === "index" ? " on" : ""}`} onClick={() => setTab("index")} data-testid="color-tab-index">Index Color</button>
        <button type="button" className={`mds-dstab${tab === "true" ? " on" : ""}`} onClick={() => setTab("true")} data-testid="color-tab-true">True Color</button>
        <button type="button" className="mds-dstab" disabled title="Not built yet: color books">Color Books</button>
      </div>
      {tab === "index" ? (
        <div>
          <div className="mds-note">AutoCAD Color Index (ACI):</div>
          <div className="mds-acigrid">{GRID_ROWS.map((s) => Array.from({ length: 24 }, (_, h) => swatch(10 + h * 10 + s)))}</div>
          <div className="mds-acirow" style={{ marginTop: 8 }}>{[1, 2, 3, 4, 5, 6, 7, 8, 9].map(swatch)}</div>
          <div className="mds-acirow" style={{ marginTop: 6 }}>{[250, 251, 252, 253, 254, 255].map(swatch)}</div>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button type="button" className="mds-btn" disabled title="A layer cannot be ByLayer">ByLayer</button>
            <button type="button" className="mds-btn" disabled title="A layer cannot be ByBlock">ByBlock</button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <input type="color" aria-label="True color" data-testid="color-true" value={hex} onChange={(e) => choose(e.target.value)} style={{ width: 90, height: 60 }} />
          <div className="mds-note">Red, Green, Blue: <strong>{rgb.join(",")}</strong></div>
        </div>
      )}
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 10 }}>
        <span>Color:</span>
        <input aria-label="Color" data-testid="color-text" value={text} onChange={(e) => typed(e.target.value)} className={bad ? "bad" : ""}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && !bad) onOk(hex); }} style={{ width: 140 }} />
        <span className="mds-aci big" style={{ background: hex === "#000000" ? "#ffffff" : hex }} data-testid="color-new" />
      </div>
      {bad && <div className="mds-perr">Type a colour name (red … white), a number 1 to 255, or r,g,b.</div>}
      <p className="mds-note">Colour 7 (white) shows white on a dark screen and prints black, as in AutoCAD.</p>
    </Modal>
  );
}

// ------------------------------------------------------------------------------------------------ Select Linetype, Lineweight
export function SelectLinetypeDialog({ value, onOk, onCancel }) {
  const [v, setV] = useState(value || "continuous");
  return (
    <Modal title="Select Linetype" size="narrow" onClose={onCancel}
      foot={<><span style={{ flex: 1 }} /><button type="button" className="mds-btn primary" data-testid="lt-ok" onClick={() => onOk(v)}>OK</button>
        <button type="button" className="mds-btn" onClick={onCancel}>Cancel</button>
        <button type="button" className="mds-btn" disabled title="Not built yet: loading linetypes from a .lin file">Load...</button></>}>
      <div className="mds-note">Loaded linetypes</div>
      <table className="mds-table mds-pick"><thead><tr><th>Linetype</th><th>Appearance</th><th>Description</th></tr></thead>
        <tbody>{E.LINETYPES.map((t) => (
          <tr key={t} className={v === t ? "sel" : ""} data-testid={`lt-${t}`} onClick={() => setV(t)} onDoubleClick={() => onOk(t)}>
            <td>{ltLabel(t)}</td><td><svg width="120" height="10"><line x1="2" y1="5" x2="118" y2="5" stroke="currentColor" strokeWidth="1.5" strokeDasharray={DASH[t]} /></svg></td><td>{LT_DESC[t] || ""}</td>
          </tr>))}</tbody></table>
    </Modal>
  );
}
export function LineweightDialog({ value, onOk, onCancel }) {
  const [v, setV] = useState(value ?? 0.25);
  return (
    <Modal title="Lineweight" size="narrow" onClose={onCancel}
      foot={<><span style={{ flex: 1 }} /><button type="button" className="mds-btn primary" data-testid="lw-ok" onClick={() => onOk(v)}>OK</button>
        <button type="button" className="mds-btn" onClick={onCancel}>Cancel</button></>}>
      <div className="mds-note">Lineweights:</div>
      <div className="mds-dslist" style={{ height: 260 }}>
        {E.LINEWEIGHTS.map((w) => (
          <div key={w} role="option" aria-selected={v === w} className={`mds-dsitem${v === w ? " sel" : ""}`} data-testid={`lw-${w}`} onClick={() => setV(w)} onDoubleClick={() => onOk(w)}
            style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ display: "inline-block", width: 70, height: Math.max(1, Math.round(w * 4)), background: "currentColor" }} />{w.toFixed(2)} mm</div>))}
      </div>
      <div className="mds-note" style={{ marginTop: 6 }}>Original: {(value ?? 0.25).toFixed(2)} mm &nbsp; New: <strong data-testid="lw-new">{v.toFixed(2)} mm</strong></div>
    </Modal>
  );
}

// ------------------------------------------------------------------------------------------------ the palette
const COLS = [["status", "S."], ["name", "Name"], ["on", "On"], ["freeze", "Freeze"], ["lock", "Lock"], ["plot", "Plot"], ["color", "Color"],
  ["linetype", "Linetype"], ["lineweight", "Lineweight"], ["desc", "Description"]];

export function LayerPalette({ ctl, onClose, at }) {
  const d = ctl.drawing;
  const doc = d.doc;
  const ro = !!ctl.readOnly;
  const [, setRev] = useState(0);
  const refresh = () => { setRev((r) => r + 1); ctl.bump?.(); };
  const [filter, setFilter] = useState("all");
  const [invert, setInvert] = useState(false);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState({ key: "name", desc: false });
  const [sel, setSel] = useState(() => new Set([doc.currentLayer]));
  const [anchor, setAnchor] = useState(doc.currentLayer);
  const [editing, setEditing] = useState(null);     // { id, field: "name" | "desc", value }
  const [menu, setMenu] = useState(null);
  const [sub, setSub] = useState(null);             // { kind: "color" | "linetype" | "lineweight", ids, value }
  const [msg, setMsg] = useState(null);             // { err?, text }
  const [pos, setPos] = useState(at || { x: 60, y: 140 });
  const drag = useRef(null);
  const tableRef = useRef(null);
  const rows = LY.layerRows(doc, { filter, invert, search, sort });
  const use = useMemo(() => LY.layerUse(doc), [doc, d.rev]); // eslint-disable-line react-hooks/exhaustive-deps
  // the selection keeps only layers that still exist (undo, another drawing)
  useEffect(() => { setSel((s) => { const n = new Set([...s].filter((id) => d.layer(id))); return n.size === s.size ? s : n; }); }, [d, d.rev, doc.layers.length]);
  const log = (m) => ctl.engine?.log?.(m);
  const run = (f) => { try { const r = f(); setMsg(null); refresh(); return r; } catch (e) { setMsg({ err: true, text: e.message }); refresh(); return null; } };
  const report = (skipped) => setMsg(skipped.length ? { err: true, text: skipped.map((s) => `${s.name}: ${s.why}`).join("; ") } : null);
  /** The layers a click on a row's setting changes: every selected layer when the row is selected, else that row. */
  const targets = (id) => (sel.has(id) ? [...sel] : [id]);
  const setProp = (id, patch) => { if (ro) return; if (!sel.has(id)) { setSel(new Set([id])); setAnchor(id); } const r = run(() => LY.setLayerProps(d, targets(id), patch)); if (r) report(r.skipped); };
  const click = (e, id) => {
    if (e.shiftKey && anchor) {
      const ids = rows.map((l) => l.id), a = ids.indexOf(anchor), b = ids.indexOf(id);
      if (a >= 0 && b >= 0) { setSel(new Set(ids.slice(Math.min(a, b), Math.max(a, b) + 1))); return; }
    }
    if (e.ctrlKey || e.metaKey) { const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); setSel(n); setAnchor(id); return; }
    setSel(new Set([id])); setAnchor(id);
  };
  const first = () => rows.find((l) => sel.has(l.id))?.id || doc.currentLayer;
  const newLayer = () => { if (ro) return; const id = run(() => LY.addLayer(d, first())); if (id) { setSel(new Set([id])); setAnchor(id); setEditing({ id, field: "name", value: d.layer(id).name }); log(`Layer ${d.layer(id).name} created.`); } };
  const delLayers = () => {
    if (ro || !sel.size) return;
    const r = run(() => LY.deleteLayers(d, [...sel]));
    if (!r) return;
    if (r.deleted.length) log(`Layer${r.deleted.length === 1 ? "" : "s"} deleted: ${r.deleted.join(", ")}.`);
    setSel(new Set([doc.currentLayer]));
    setMsg(r.kept.length ? { err: true, text: `Not deleted: ${r.kept.map((k) => `${k.name} (${k.why})`).join("; ")}.` } : null);
  };
  const setCurrent = (id = first()) => { if (ro) return; if (run(() => LY.setCurrentLayer(d, id)) !== null) log(`Current layer: ${d.layer(id)?.name}.`); };
  const commitEdit = () => {
    if (!editing) return;
    const ed = editing;
    setEditing(null);
    if (ed.field === "name") run(() => LY.renameLayer(d, ed.id, ed.value));
    else { const r = run(() => LY.setLayerProps(d, [ed.id], { desc: String(ed.value).slice(0, 255) })); if (r) report(r.skipped); }
  };
  const onKey = (e) => {
    if (sub || editing || e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.closest?.(".mds-modal")) return;
    const k = e.key.toLowerCase();
    const take = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.altKey && k === "n") { take(); newLayer(); }
    else if (e.altKey && k === "d") { take(); delLayers(); }
    else if (e.altKey && k === "c") { take(); setCurrent(); }
    else if (e.key === "Delete") { take(); delLayers(); }
    else if (e.key === "F2" && sel.size === 1 && !ro) { take(); const id = [...sel][0]; setEditing({ id, field: "name", value: d.layer(id).name }); }
    else if ((e.ctrlKey || e.metaKey) && k === "a") { take(); setSel(new Set(rows.map((l) => l.id))); }
  };
  const menuItems = () => {
    const one = sel.size === 1 ? [...sel][0] : null;
    return [
      ["Set current", () => setCurrent(), !one],
      ["New Layer", newLayer],
      ["Rename Layer", () => one && setEditing({ id: one, field: "name", value: d.layer(one).name }), !one || d.layer(one)?.name === "0"],
      ["Delete Layer", delLayers, !sel.size],
      ["Change Description", () => one && setEditing({ id: one, field: "desc", value: d.layer(one).desc || "" }), !one],
      ["Select All", () => setSel(new Set(rows.map((l) => l.id)))],
      ["Clear All", () => setSel(new Set())],
      ["Select all but Current", () => setSel(new Set(rows.filter((l) => l.id !== doc.currentLayer).map((l) => l.id)))],
      ["Invert Selection", () => setSel(new Set(rows.filter((l) => !sel.has(l.id)).map((l) => l.id)))],
    ];
  };
  const startDrag = (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    drag.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
    const move = (ev) => setPos({ x: Math.max(0, Math.min(window.innerWidth - 120, ev.clientX - drag.current.x)), y: Math.max(0, Math.min(window.innerHeight - 40, ev.clientY - drag.current.y)) });
    const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
    window.addEventListener("mousemove", move); window.addEventListener("mouseup", up);
  };
  const sortBy = (key) => setSort((s) => ({ key, desc: s.key === key ? !s.desc : false }));
  const ico = (on, a, b, title, testid, onClick) => <button type="button" className={`mds-lico${on ? "" : " off"}`} disabled={ro} title={title} data-testid={testid} onClick={onClick}>{on ? a : b}</button>;
  const total = doc.layers.length;
  const filterName = `${filter === "used" ? "All Used Layers" : "All"}${invert ? " (inverted)" : ""}`;

  return (
    <div className="mds-lpal" style={{ left: pos.x, top: pos.y }} data-testid="layer-palette" onKeyDown={onKey}>
      <div className="mds-lpal-head" onMouseDown={startDrag}>
        <span>Layer Properties Manager</span><span style={{ flex: 1 }} />
        <button type="button" className="mds-ico" title="Close" data-testid="lp-close" onClick={onClose}>✕</button>
      </div>
      <div className="mds-lpal-bar">
        <button type="button" className="mds-btn" data-testid="lp-new" disabled={ro} title="New Layer (Alt+N)" onClick={newLayer}>New Layer</button>
        <button type="button" className="mds-btn" data-testid="lp-delete" disabled={ro || !sel.size} title="Delete Layer (Alt+D)" onClick={delLayers}>Delete Layer</button>
        <button type="button" className="mds-btn" data-testid="lp-current" disabled={ro || !sel.size} title="Set Current (Alt+C)" onClick={() => setCurrent()}>Set Current</button>
        {!ro && <button type="button" className="mds-btn" data-testid="lp-office" title={`Adds the office layers this drawing does not have yet: ${OFFICE_LAYERS.map((x) => x[0]).join(", ")}`}
          onClick={() => { if (!OFFICE_LAYERS.some(([n]) => !d.layerByName(n))) { setMsg({ err: true, text: "This drawing already has every office layer." }); return; } run(() => d.transact("Office layers", (tx) => addOfficeLayers(d, tx))); }}>Add office layers</button>}
        <span style={{ flex: 1 }} />
        <span className="mds-note">Current layer: <strong data-testid="lp-curname">{d.currentLayer?.name}</strong></span>
        <input aria-label="Search for layer" data-testid="lp-search" placeholder="Search for layer" value={search} onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") setSearch(""); }} style={{ width: 160 }} />
      </div>
      {msg && <div className={msg.err ? "mds-perr" : "mds-pnote"} data-testid="lp-msg">{msg.text}</div>}
      <div className="mds-lpal-body">
        <div className="mds-lpal-tree">
          <div className="mds-note">Filters</div>
          <div className={`mds-dsitem${filter === "all" ? " sel" : ""}`} data-testid="lp-filter-all" onClick={() => setFilter("all")}>▾ All</div>
          <div className={`mds-dsitem child${filter === "used" ? " sel" : ""}`} style={{ fontStyle: "normal" }} data-testid="lp-filter-used" onClick={() => setFilter("used")}>All Used Layers</div>
          <label className="mds-dscheck" style={{ marginTop: "auto" }}><input type="checkbox" data-testid="lp-invert" checked={invert} onChange={(e) => setInvert(e.target.checked)} /> Invert filter</label>
        </div>
        <div className="mds-lpal-list" ref={tableRef} tabIndex={0} data-testid="lp-list">
          <table className="mds-table mds-ltable">
            <thead><tr>{COLS.map(([k, n]) => <th key={k} data-testid={`lp-sort-${k}`} onClick={() => sortBy(k)} title="Sort">{n}{sort.key === k ? (sort.desc ? " ▾" : " ▴") : ""}</th>)}</tr></thead>
            <tbody>{rows.map((l) => {
              const cur = doc.currentLayer === l.id, n = use.get(l.id) || 0;
              return (
                <tr key={l.id} data-testid={`lp-row-${l.name}`} className={`${sel.has(l.id) ? "sel" : ""}${cur ? " cur" : ""}`}
                  onMouseDown={(e) => { if (e.button === 0 && !e.target.closest("button,input")) click(e, l.id); }}
                  onContextMenu={(e) => { e.preventDefault(); if (!sel.has(l.id)) { setSel(new Set([l.id])); setAnchor(l.id); } if (!ro) setMenu({ x: e.clientX, y: e.clientY }); }}>
                  <td className="st" title={cur ? "Current layer" : n ? `${n} object${n === 1 ? "" : "s"}` : "No objects"} onDoubleClick={() => setCurrent(l.id)}>{cur ? "✔" : n ? "▰" : "▱"}</td>
                  <td className="nm" onDoubleClick={() => { if (!ro && l.name !== "0") setEditing({ id: l.id, field: "name", value: l.name }); }}>
                    {editing?.id === l.id && editing.field === "name"
                      ? <input autoFocus aria-label="Layer name" data-testid="lp-rename" value={editing.value} maxLength={255} onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                        onFocus={(e) => e.target.select()} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") commitEdit(); if (e.key === "Escape") setEditing(null); }} onBlur={commitEdit} />
                      : l.name}</td>
                  <td>{ico(l.visible !== false, "💡", "⚫", l.visible !== false ? "On (click: off)" : "Off (click: on)", `lp-on-${l.name}`, () => setProp(l.id, { visible: l.visible === false }))}</td>
                  <td>{ico(!l.frozen, "☀️", "❄️", l.frozen ? "Frozen (click: thaw)" : "Thawed (click: freeze)", `lp-freeze-${l.name}`, () => setProp(l.id, { frozen: !l.frozen }))}</td>
                  <td>{ico(!l.locked, "🔓", "🔒", l.locked ? "Locked (click: unlock)" : "Unlocked (click: lock)", `lp-lock-${l.name}`, () => setProp(l.id, { locked: !l.locked }))}</td>
                  <td>{ico(l.plot !== false, "🖨️", "🚫", l.plot !== false ? "Plots (click: no plot)" : "Does not plot (click: plot)", `lp-plot-${l.name}`, () => setProp(l.id, { plot: l.plot === false }))}</td>
                  <td><button type="button" className="mds-lcell" disabled={ro} data-testid={`lp-color-${l.name}`} onClick={() => { if (!sel.has(l.id)) { setSel(new Set([l.id])); setAnchor(l.id); } setSub({ kind: "color", ids: targets(l.id), value: l.color }); }}>
                    <span className="mds-aci" style={{ background: l.color === "#000000" ? "#ffffff" : l.color }} />{LY.colorLabel(l.color)}</button></td>
                  <td><button type="button" className="mds-lcell" disabled={ro} data-testid={`lp-lt-${l.name}`} onClick={() => { if (!sel.has(l.id)) { setSel(new Set([l.id])); setAnchor(l.id); } setSub({ kind: "linetype", ids: targets(l.id), value: l.linetype }); }}>{ltLabel(l.linetype)}</button></td>
                  <td><button type="button" className="mds-lcell" disabled={ro} data-testid={`lp-lw-${l.name}`} onClick={() => { if (!sel.has(l.id)) { setSel(new Set([l.id])); setAnchor(l.id); } setSub({ kind: "lineweight", ids: targets(l.id), value: l.lineweight }); }}>
                    <span style={{ display: "inline-block", width: 26, height: Math.max(1, Math.round((l.lineweight ?? 0.25) * 4)), background: "currentColor", marginRight: 6, verticalAlign: "middle" }} />{(l.lineweight ?? 0.25).toFixed(2)} mm</button></td>
                  <td className="ds" onDoubleClick={() => { if (!ro) setEditing({ id: l.id, field: "desc", value: l.desc || "" }); }}>
                    {editing?.id === l.id && editing.field === "desc"
                      ? <input autoFocus aria-label="Description" data-testid="lp-desc" value={editing.value} maxLength={255} onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                        onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") commitEdit(); if (e.key === "Escape") setEditing(null); }} onBlur={commitEdit} />
                      : l.desc || ""}</td>
                </tr>);
            })}</tbody>
          </table>
        </div>
      </div>
      <div className="mds-lpal-status" data-testid="lp-status">{filterName}: {rows.length} layer{rows.length === 1 ? "" : "s"} displayed of {total} total layer{total === 1 ? "" : "s"}</div>
      {menu && (
        <div className="mds-ctx" style={{ left: Math.min(menu.x, window.innerWidth - 230), top: Math.min(menu.y, window.innerHeight - 300) }} onMouseLeave={() => setMenu(null)} data-testid="lp-menu">
          {menuItems().map(([label, fn, off]) => <button key={label} type="button" className="mds-mi" disabled={!!off} onClick={() => { setMenu(null); fn(); }}>{label}</button>)}
        </div>)}
      {sub?.kind === "color" && <SelectColorDialog value={sub.value} onCancel={() => setSub(null)} onOk={(hex) => { const ids = sub.ids; setSub(null); run(() => LY.setLayerProps(d, ids, { color: hex })); }} />}
      {sub?.kind === "linetype" && <SelectLinetypeDialog value={sub.value} onCancel={() => setSub(null)} onOk={(t) => { const ids = sub.ids; setSub(null); run(() => LY.setLayerProps(d, ids, { linetype: t })); }} />}
      {sub?.kind === "lineweight" && <LineweightDialog value={sub.value} onCancel={() => setSub(null)} onOk={(w) => { const ids = sub.ids; setSub(null); run(() => LY.setLayerProps(d, ids, { lineweight: w })); }} />}
    </div>
  );
}
