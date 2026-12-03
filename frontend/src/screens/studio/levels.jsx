// Mood Design Studio — the Levels dialog (LEVELS, as AutoCAD Architecture's levels in the Project Navigator) and the level box
// on the Architecture tab. A row per level (lowest first): its name, elevation and floor-to-floor height, how many objects are
// on it, the current one; Add level (above the top one), Delete (empty levels only); whether the other levels are shown
// faded. OK / Apply save it all in one undo step (core/levels.js saveLevels).
import React, { useState } from "react";
import * as LV from "../../studio/core/levels.js";
import { levelText } from "../../studio/core/archupdate.js";
import { defaultInputUnit, formatLength, parseLength } from "../../studio/core/units.js";
import { Modal } from "./panels.jsx";

const fmt = (mm, units) => formatLength(mm, units).replace(/ mm$/, "");

export function LevelsDialog({ ctl, onClose }) {
  const d = ctl.drawing;
  const units = d.doc.settings.units;
  const ro = !!ctl.readOnly;
  const start = () => LV.levelsForEdit(d.doc).map((l) => ({ ...l, elText: fmt(l.el, units), hText: fmt(l.h, units) }));
  const [rows, setRows] = useState(start);
  const [cur, setCur] = useState(() => LV.currentLevel(d.doc)?.id || rows[0]?.id);
  const [show, setShow] = useState(d.doc.levelShow || "current");
  const [err, setErr] = useState(null);
  const [dirty, setDirty] = useState(false);
  const use = LV.levelUse(d.doc);
  const one = !LV.levelsOn(d.doc);
  const log = (m) => ctl.engine?.log?.(m);
  const edit = (i, patch) => { setRows(rows.map((r, k) => (k === i ? { ...r, ...patch } : r))); setDirty(true); };
  /** The rows as numbers, or an error. */
  const parsed = () => {
    const out = [];
    for (const r of rows) {
      const el = parseLength(String(r.elText), defaultInputUnit(units.format)), h = parseLength(String(r.hText), defaultInputUnit(units.format));
      if (!el.ok) return { error: `${r.name || "A level"}: the elevation is not a length.` };
      if (!h.ok) return { error: `${r.name || "A level"}: the height is not a length.` };
      out.push({ id: r.id, name: r.name, el: el.mm, h: h.mm });
    }
    return { list: out };
  };
  const apply = () => {
    const p = parsed();
    if (p.error) { setErr(p.error); return false; }
    let e;
    try { e = LV.saveLevels(d, p.list, cur, show); } catch (x) { e = x.message; }
    if (e) { setErr(e); return false; }
    setErr(null); setDirty(false);
    const now = LV.levelsOf(d.doc);
    log(now.length >= 2 ? `${now.length} levels; current level ${LV.currentLevel(d.doc).name}.` : "One level.");
    setRows(start()); ctl.bump?.();
    return true;
  };
  const add = () => {
    const p = parsed();
    const base = p.list || rows.map((r) => ({ id: r.id, name: r.name, el: r.el, h: r.h }));
    const n = LV.nextLevel(base);
    setRows([...rows, { ...n, elText: fmt(n.el, units), hText: fmt(n.h, units) }]); setDirty(true); setErr(null);
  };
  const del = (i) => {
    const r = rows[i];
    if (use.get(r.id)) { setErr(`${r.name} has ${use.get(r.id)} object${use.get(r.id) === 1 ? "" : "s"} on it: move them to another level first (Properties › Level).`); return; }
    if (rows.length === 1) { setErr("A drawing keeps at least one level."); return; }
    const next = rows.filter((_, k) => k !== i);
    setRows(next); if (cur === r.id) setCur(next[0].id); setDirty(true); setErr(null);
  };
  return (
    <Modal title="Levels" size="wide" onClose={onClose}
      foot={<><span style={{ flex: 1 }} />
        {!ro && <button type="button" className="mds-btn primary" data-testid="lv-ok" onClick={() => { if (!dirty || apply()) onClose(); }}>OK</button>}
        {!ro && <button type="button" className="mds-btn" data-testid="lv-apply" disabled={!dirty} onClick={apply}>Apply</button>}
        <button type="button" className="mds-btn" data-testid="lv-close" onClick={onClose}>{dirty && !ro ? "Cancel" : "Close"}</button></>}>
      {err && <div className="mds-perr" data-testid="lv-error">{err}</div>}
      <p className="mds-note">Each level is a storey: its floor's elevation and its height to the next floor. Walls join, and rooms find
        their boundaries, only on their own level. {one ? "With a second level, what is drawn so far goes on the first." : ""}</p>
      <table className="mds-wstable" data-testid="lv-list">
        <thead><tr><th>Current</th><th>Name</th><th>Elevation</th><th>Height</th><th>Objects</th><th /></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id} data-testid={`lv-row-${i}`}>
              <td><input type="radio" name="lv-cur" aria-label={`Make ${r.name} current`} data-testid={`lv-cur-${i}`} checked={cur === r.id} disabled={ro} onChange={() => { setCur(r.id); setDirty(true); }} /></td>
              <td><input aria-label="Level name" data-testid={`lv-name-${i}`} value={r.name} maxLength={255} disabled={ro} onChange={(e) => edit(i, { name: e.target.value })} onKeyDown={(e) => e.stopPropagation()} style={{ width: 150 }} /></td>
              <td><input aria-label="Elevation" data-testid={`lv-el-${i}`} value={r.elText} disabled={ro} onChange={(e) => edit(i, { elText: e.target.value })} onKeyDown={(e) => e.stopPropagation()} style={{ width: 80 }} /></td>
              <td><input aria-label="Height" data-testid={`lv-h-${i}`} value={r.hText} disabled={ro} onChange={(e) => edit(i, { hText: e.target.value })} onKeyDown={(e) => e.stopPropagation()} style={{ width: 80 }} /></td>
              <td data-testid={`lv-count-${i}`}>{one ? d.doc.order.length : use.get(r.id) || 0}</td>
              <td><button type="button" className="mds-btn" aria-label={`Delete ${r.name}`} data-testid={`lv-del-${i}`} disabled={ro || rows.length === 1} onClick={() => del(i)}>✕</button></td>
            </tr>))}
        </tbody>
      </table>
      <div className="mds-wsbtns">
        <button type="button" className="mds-btn" data-testid="lv-add" disabled={ro} onClick={add}>Add level</button>
        <label style={{ marginLeft: 16 }}>Other levels:{" "}
          <select aria-label="Other levels" data-testid="lv-show" value={show} disabled={ro} onChange={(e) => { setShow(e.target.value); setDirty(true); }}>
            <option value="current">Hidden (only the current level is shown)</option>
            <option value="all">Shown faded (for reference)</option>
          </select></label>
      </div>
      <p className="mds-pnote">Elevations are written on plans as levels: {rows.slice(0, 3).map((r) => `${r.name} ${levelText(parseLength(String(r.elText), defaultInputUnit(units.format)).mm || 0, units)}`).join(", ")}.</p>
    </Modal>
  );
}

/** The current level box on the Architecture tab (shown when the drawing has levels). */
export function LevelSelect({ ctl, bump }) {
  const doc = ctl.drawing.doc;
  if (!LV.levelsOn(doc)) return <span className="mds-pnote" data-testid="level-select-none">One level</span>;
  const cur = LV.currentLevel(doc);
  return (
    <select aria-label="Current level" title="Current level (new objects go on it)" data-testid="level-select" disabled={!!ctl.readOnly} value={cur.id} className="mds-rselect"
      onChange={(e) => { try { LV.setCurrentLevel(ctl.drawing, e.target.value); } catch { /* the list is the drawing's */ } bump?.(); }}>
      {[...LV.levelsOf(doc)].reverse().map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
    </select>
  );
}
