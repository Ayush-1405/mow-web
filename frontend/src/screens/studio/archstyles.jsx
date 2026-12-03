// Mood Design Studio — the Wall Styles dialog (WALLSTYLE, as AutoCAD Architecture's Style Manager for walls) and the Materials
// dialog (MATERIALS). A style list on the left, the selected style's settings in the middle (name, use, its components from the
// left face to the right face, each a material and a thickness, with a drawing of the layers), New... / Delete on the right.
// Changes wait for Apply; leaving a changed style asks to save it first (as the Text Style dialog). Saving a style redraws
// its walls in the same undo step.
import React, { useState } from "react";
import * as S from "../../studio/core/archstyles.js";
import * as H from "../../studio/core/hatch.js";
import { defaultInputUnit, formatLength, parseLength } from "../../studio/core/units.js";
import { Modal } from "./panels.jsx";

const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const nextName = (list, base) => { let n = 1; while (list.some((x) => same(x.name, `${base}${n}`))) n++; return `${base}${n}`; };

/** "Leave this style?" when it was changed, and the New name box: shared by both dialogs. */
function useLeave(dirty, ro, apply) {
  const [ask, setAsk] = useState(null);
  const leave = (then) => { if (dirty && !ro) setAsk({ then }); else then(); };
  const askBox = ask && (
    <Modal title="Save changes" size="narrow" onClose={() => setAsk(null)}
      foot={<><span style={{ flex: 1 }} />
        <button type="button" className="mds-btn primary" data-testid="as-ask-yes" onClick={() => { const t = ask.then; setAsk(null); if (apply()) t(); }}>Yes</button>
        <button type="button" className="mds-btn" data-testid="as-ask-no" onClick={() => { const t = ask.then; setAsk(null); t(true); }}>No</button>
        <button type="button" className="mds-btn" data-testid="as-ask-cancel" onClick={() => setAsk(null)}>Cancel</button></>}>
      <p data-testid="as-ask">The current style has been modified. Do you want to save your changes?</p>
    </Modal>);
  return { leave, askBox };
}
function NewName({ title, value, onChange, onOk, onCancel, err }) {
  return (
    <Modal title={title} size="narrow" onClose={onCancel}
      foot={<><span style={{ flex: 1 }} /><button type="button" className="mds-btn primary" data-testid="as-new-ok" onClick={onOk}>OK</button>
        <button type="button" className="mds-btn" onClick={onCancel}>Cancel</button></>}>
      <label className="mds-dsrow"><span>Name:</span><span className="mds-dsctl">
        <input aria-label="New name" data-testid="as-new-name" autoFocus value={value} maxLength={255} onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") onOk(); }} style={{ width: 240 }} /></span></label>
      {err && <div className="mds-perr" data-testid="as-error">{err}</div>}
    </Modal>);
}

// ------------------------------------------------------------------------------------------------ Wall Styles
const styleForm = (s, units) => ({ name: s.name, use: s.use, comps: s.comps.map((c) => ({ material: c.material, t: formatLength(c.t, units) })) });
function styleFromForm(f, units) {
  const comps = [];
  for (const [i, c] of f.comps.entries()) {
    const r = parseLength(String(c.t), defaultInputUnit(units.format));
    if (!r.ok || !(r.mm > 0)) return { error: `Component ${i + 1}: give its thickness (greater than 0).` };
    comps.push({ material: c.material, t: Math.round(r.mm * 1e6) / 1e6 });
  }
  return { style: { name: f.name.trim(), use: f.use, comps } };
}

/** A drawing of a style's layers across the wall: each component as wide as it is thick, in its material's colour. */
export function StyleStrip({ style, materials, height = 46 }) {
  const T = style.comps.reduce((t, c) => t + (c.t > 0 ? c.t : 0), 0) || 1;
  let x = 0;
  return (
    <svg data-testid="ws-strip" width="100%" height={height} viewBox={`0 0 ${T} 100`} preserveAspectRatio="none" style={{ border: "1px solid var(--mds-line, #999)", background: "#fff" }}>
      {style.comps.map((c, i) => {
        const m = materials.find((k) => same(k.name, c.material));
        const w = c.t > 0 ? c.t : 0, x0 = x; x += w;
        return <rect key={i} x={x0} y={0} width={w} height={100} fill={m?.color || "#ccc"} stroke="#333" strokeWidth={T / 400} vectorEffect="non-scaling-stroke"><title>{`${c.material}: ${c.t} mm`}</title></rect>;
      })}
    </svg>);
}

export function WallStyleManager({ ctl, onClose }) {
  const d = ctl.drawing;
  const units = d.doc.settings.units;
  const ro = !!ctl.readOnly;
  const [, setRev] = useState(0);
  const refresh = () => { setRev((r) => r + 1); ctl.bump?.(); };
  const styles = S.wallStylesOf(d.doc), materials = S.materialsOf(d.doc);
  const [sel, setSel] = useState(styles[0]?.name || "");
  const saved = styles.find((s) => same(s.name, sel)) || styles[0];
  const [f, setF] = useState(() => (saved ? styleForm(saved, units) : { name: "", use: "internal", comps: [] }));
  const [err, setErr] = useState(null);
  const [creating, setCreating] = useState(null);
  const log = (m) => ctl.engine?.log?.(m);
  const draft = styleFromForm(f, units);
  const dirty = !!saved && (draft.error ? true : JSON.stringify(S.cleanWallStyle(draft.style)) !== JSON.stringify(S.cleanWallStyle(saved)));
  const pick = (name) => { const s = S.wallStylesOf(d.doc).find((x) => same(x.name, name)); if (!s) return; setSel(s.name); setF(styleForm(s, units)); setErr(null); };
  const apply = () => {
    if (!saved) return true;
    if (draft.error) { setErr(draft.error); return false; }
    let e;
    try { e = S.saveWallStyle(d, saved.name, draft.style); } catch (x) { e = x.message; }
    if (e) { setErr(e); return false; }
    const n = S.wallStyleUse(d.doc, draft.style.name).walls;
    setErr(null); setSel(draft.style.name); log(`Wall style ${draft.style.name} saved${n ? `; ${n} wall${n === 1 ? "" : "s"} redrawn` : ""}.`); refresh(); return true;
  };
  const { leave, askBox } = useLeave(dirty, ro, apply);
  const create = () => {
    const base = saved || { use: "internal", comps: [{ material: materials[0]?.name || "", t: 100 }] };
    let e;
    try { e = S.saveWallStyle(d, null, { name: String(creating).trim(), use: base.use, comps: base.comps }); } catch (x) { e = x.message; }
    if (e) { setErr(e); return; }
    log(`Wall style ${String(creating).trim()} created.`); setCreating(null); refresh(); pick(String(creating).trim());
  };
  const del = () => {
    const e = S.deleteWallStyle(d, sel);
    if (e) { setErr(e); return; }
    log(`Wall style ${sel} deleted.`); refresh();
    const rest = S.wallStylesOf(d.doc);
    if (rest[0]) pick(rest[0].name); else { setSel(""); setF({ name: "", use: "internal", comps: [] }); }
  };
  const setComp = (i, patch) => setF({ ...f, comps: f.comps.map((c, k) => (k === i ? { ...c, ...patch } : c)) });
  const move = (i, by) => { const c = [...f.comps]; const j = i + by; if (j < 0 || j >= c.length) return; [c[i], c[j]] = [c[j], c[i]]; setF({ ...f, comps: c }); };
  const total = draft.error ? null : S.styleThickness(draft.style);
  const use = saved ? S.wallStyleUse(d.doc, saved.name) : { walls: 0 };

  if (creating !== null) return <NewName title="New Wall Style" value={creating} onChange={setCreating} onOk={create} err={err} onCancel={() => { setCreating(null); setErr(null); }} />;
  if (askBox) return askBox;
  return (
    <Modal title="Wall Styles" size="wide" onClose={() => leave(onClose)}
      foot={<><span style={{ flex: 1 }} />
        {!ro && <button type="button" className="mds-btn" data-testid="ws-apply" disabled={!dirty} onClick={apply}>Apply</button>}
        <button type="button" className="mds-btn primary" data-testid="ws-close" onClick={() => leave(onClose)}>{dirty && !ro ? "Cancel" : "Close"}</button></>}>
      {err && <div className="mds-perr" data-testid="ws-error">{err}</div>}
      <div className="mds-tsm">
        <div>
          <div className="mds-note">Wall styles:</div>
          <div className="mds-dslist" role="listbox" aria-label="Wall styles" data-testid="ws-list" style={{ height: 260 }}>
            {styles.map((s) => (
              <div key={s.name} role="option" aria-selected={same(sel, s.name)} data-testid={`ws-item-${s.name}`} className={`mds-dsitem${same(sel, s.name) ? " sel" : ""}`}
                onClick={() => { if (!same(sel, s.name)) leave(() => pick(s.name)); }}>{s.name}</div>))}
          </div>
          <div className="mds-pnote">A wall with no style (Standard) has its own width.</div>
        </div>
        <div>
          {saved ? <>
            <fieldset className="mds-dsgroup"><legend>Style</legend>
              <label className="mds-dsrow"><span>Name:</span><span className="mds-dsctl">
                <input aria-label="Style name" data-testid="ws-name" value={f.name} maxLength={255} disabled={ro} onChange={(e) => setF({ ...f, name: e.target.value })} style={{ width: 230 }} /></span></label>
              <label className="mds-dsrow"><span>Use:</span><span className="mds-dsctl">
                <select aria-label="Use" data-testid="ws-use" value={f.use} disabled={ro} onChange={(e) => setF({ ...f, use: e.target.value })}>
                  <option value="external">External wall</option><option value="internal">Internal wall</option></select></span></label>
            </fieldset>
            <fieldset className="mds-dsgroup"><legend>Components (left face → right face)</legend>
              <table className="mds-wstable" data-testid="ws-comps"><thead><tr><th>#</th><th>Material</th><th>Thickness</th><th /></tr></thead><tbody>
                {f.comps.map((c, i) => (
                  <tr key={i} data-testid={`ws-comp-${i}`}>
                    <td>{i + 1}</td>
                    <td><select aria-label={`Material ${i + 1}`} data-testid={`ws-mat-${i}`} value={c.material} disabled={ro} onChange={(e) => setComp(i, { material: e.target.value })}>
                      {!materials.some((m) => same(m.name, c.material)) && <option value={c.material}>{c.material} (missing)</option>}
                      {materials.map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}</select></td>
                    <td><input aria-label={`Thickness ${i + 1}`} data-testid={`ws-t-${i}`} value={c.t} disabled={ro} onChange={(e) => setComp(i, { t: e.target.value })} onKeyDown={(e) => e.stopPropagation()} style={{ width: 80 }} /></td>
                    <td className="mds-wsbtns">
                      <button type="button" className="mds-ico" title="Move up" disabled={ro || i === 0} onClick={() => move(i, -1)}>▲</button>
                      <button type="button" className="mds-ico" title="Move down" disabled={ro || i === f.comps.length - 1} onClick={() => move(i, 1)}>▼</button>
                      <button type="button" className="mds-ico" title="Remove" data-testid={`ws-del-${i}`} disabled={ro || f.comps.length <= 1} onClick={() => setF({ ...f, comps: f.comps.filter((_, k) => k !== i) })}>✕</button>
                    </td>
                  </tr>))}
              </tbody></table>
              {!ro && <button type="button" className="mds-btn" data-testid="ws-add" disabled={f.comps.length >= S.MAX_COMPONENTS}
                onClick={() => setF({ ...f, comps: [...f.comps, { material: materials[0]?.name || "", t: formatLength(12, units) }] })}>Add component</button>}
              <div className="mds-pnote" data-testid="ws-total">Total thickness: {total == null ? "—" : formatLength(total, units)}</div>
              {!draft.error && <StyleStrip style={draft.style} materials={materials} />}
            </fieldset>
            <div className="mds-pnote" data-testid="ws-usecount">Used by {use.walls} wall{use.walls === 1 ? "" : "s"}. Saving changes their width to the total.</div>
          </> : <p className="mds-note">There are no wall styles. Press New... to make one.</p>}
        </div>
        <div className="mds-dsm-right">
          <button type="button" className="mds-btn" data-testid="ws-new" disabled={ro} onClick={() => leave(() => { setErr(null); setCreating(nextName(styles, "Wall style ")); })}>New...</button>
          <button type="button" className="mds-btn" data-testid="ws-delete" disabled={ro || !saved} onClick={() => leave(del)}>Delete</button>
          <button type="button" className="mds-btn" data-testid="ws-materials" onClick={() => leave(() => ctl.env?.ui?.openMaterials?.())}>Materials...</button>
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------------------------------------ Materials
const matForm = (m) => ({ name: m.name, cat: m.cat, pattern: m.pattern, scale: String(m.scale), color: m.color });
function matFromForm(f) {
  const scale = Number(f.scale);
  if (!(scale > 0)) return { error: "The hatch scale must be a number greater than 0." };
  return { material: { name: f.name.trim(), cat: f.cat, pattern: f.pattern, scale, color: f.color } };
}

export function MaterialsManager({ ctl, onClose }) {
  const d = ctl.drawing;
  const ro = !!ctl.readOnly;
  const [, setRev] = useState(0);
  const refresh = () => { setRev((r) => r + 1); ctl.bump?.(); };
  const materials = S.materialsOf(d.doc);
  const [cat, setCat] = useState("all");
  const [sel, setSel] = useState(materials[0]?.name || "");
  const saved = materials.find((m) => same(m.name, sel)) || materials[0];
  const [f, setF] = useState(() => (saved ? matForm(saved) : null));
  const [err, setErr] = useState(null);
  const [creating, setCreating] = useState(null);
  const log = (m) => ctl.engine?.log?.(m);
  const draft = f ? matFromForm(f) : { error: "none" };
  const dirty = !!saved && !!f && (draft.error ? true : JSON.stringify(S.cleanMaterial(draft.material)) !== JSON.stringify(S.cleanMaterial(saved)));
  const pick = (name) => { const m = S.materialsOf(d.doc).find((x) => same(x.name, name)); if (!m) return; setSel(m.name); setF(matForm(m)); setErr(null); };
  const apply = () => {
    if (!saved) return true;
    if (draft.error) { setErr(draft.error); return false; }
    let e;
    try { e = S.saveMaterial(d, saved.name, draft.material); } catch (x) { e = x.message; }
    if (e) { setErr(e); return false; }
    setErr(null); setSel(draft.material.name); log(`Material ${draft.material.name} saved.`); refresh(); return true;
  };
  const { leave, askBox } = useLeave(dirty, ro, apply);
  const create = () => {
    const base = saved || { cat: "Other", pattern: "none", scale: 1, color: "#c0c0c0" };
    let e;
    try { e = S.saveMaterial(d, null, { ...base, name: String(creating).trim() }); } catch (x) { e = x.message; }
    if (e) { setErr(e); return; }
    log(`Material ${String(creating).trim()} created.`); setCreating(null); refresh(); pick(String(creating).trim());
  };
  const del = () => {
    const e = S.deleteMaterial(d, sel);
    if (e) { setErr(e); return; }
    log(`Material ${sel} deleted.`); refresh();
    const rest = S.materialsOf(d.doc);
    if (rest[0]) pick(rest[0].name); else { setSel(""); setF(null); }
  };
  const shown = cat === "all" ? materials : materials.filter((m) => m.cat === cat);
  const use = saved ? S.materialUse(d.doc, saved.name) : { styles: [], walls: 0, floors: 0, ceilings: 0 };

  if (creating !== null) return <NewName title="New Material" value={creating} onChange={setCreating} onOk={create} err={err} onCancel={() => { setCreating(null); setErr(null); }} />;
  if (askBox) return askBox;
  return (
    <Modal title="Materials" size="wide" onClose={() => leave(onClose)}
      foot={<><span style={{ flex: 1 }} />
        {!ro && <button type="button" className="mds-btn" data-testid="mt-apply" disabled={!dirty} onClick={apply}>Apply</button>}
        <button type="button" className="mds-btn primary" data-testid="mt-close" onClick={() => leave(onClose)}>{dirty && !ro ? "Cancel" : "Close"}</button></>}>
      {err && <div className="mds-perr" data-testid="mt-error">{err}</div>}
      <div className="mds-tsm">
        <div>
          <select aria-label="Category" data-testid="mt-cat" value={cat} onChange={(e) => setCat(e.target.value)} style={{ width: "100%", marginBottom: 6 }}>
            <option value="all">All categories</option>{S.MATERIAL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
          <div className="mds-dslist" role="listbox" aria-label="Materials" data-testid="mt-list" style={{ height: 260 }}>
            {shown.map((m) => (
              <div key={m.name} role="option" aria-selected={same(sel, m.name)} data-testid={`mt-item-${m.name}`} className={`mds-dsitem${same(sel, m.name) ? " sel" : ""}`}
                onClick={() => { if (!same(sel, m.name)) leave(() => pick(m.name)); }}>
                <span className="mds-swatch" style={{ background: m.color }} /> {m.name}</div>))}
          </div>
        </div>
        <div>
          {saved && f ? <>
            <fieldset className="mds-dsgroup"><legend>Material</legend>
              <label className="mds-dsrow"><span>Name:</span><span className="mds-dsctl">
                <input aria-label="Material name" data-testid="mt-name" value={f.name} maxLength={255} disabled={ro} onChange={(e) => setF({ ...f, name: e.target.value })} style={{ width: 230 }} /></span></label>
              <label className="mds-dsrow"><span>Category:</span><span className="mds-dsctl">
                <select aria-label="Material category" data-testid="mt-category" value={f.cat} disabled={ro} onChange={(e) => setF({ ...f, cat: e.target.value })}>
                  {S.MATERIAL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></span></label>
              <label className="mds-dsrow"><span>Colour:</span><span className="mds-dsctl">
                <input type="color" aria-label="Colour" data-testid="mt-color" value={f.color} disabled={ro} onChange={(e) => setF({ ...f, color: e.target.value })} />
                <span className="mds-pnote" style={{ marginLeft: 8 }}>{f.color} (for 3D and rendering)</span></span></label>
            </fieldset>
            <fieldset className="mds-dsgroup"><legend>In plan, where it is cut</legend>
              <label className="mds-dsrow"><span>Hatch:</span><span className="mds-dsctl">
                <select aria-label="Hatch pattern" data-testid="mt-pattern" value={f.pattern} disabled={ro} onChange={(e) => setF({ ...f, pattern: e.target.value })}>
                  <option value="none">None</option>{H.PATTERN_NAMES.map((n) => <option key={n} value={n}>{H.PATTERNS[n].label}</option>)}</select></span></label>
              <label className="mds-dsrow"><span>Hatch scale:</span><span className="mds-dsctl">
                <input aria-label="Hatch scale" data-testid="mt-scale" value={f.scale} disabled={ro || f.pattern === "none"} onChange={(e) => setF({ ...f, scale: e.target.value })} onKeyDown={(e) => e.stopPropagation()} style={{ width: 80 }} /></span></label>
            </fieldset>
            <div className="mds-pnote" data-testid="mt-use">{use.styles.length ? `Used by the wall style${use.styles.length === 1 ? "" : "s"} ${use.styles.join(", ")}` : "Not used by a wall style"}{use.walls ? `, and as the material of ${use.walls} wall${use.walls === 1 ? "" : "s"}` : ""}{use.floors ? `; the finish of ${use.floors} floor${use.floors === 1 ? "" : "s"}` : ""}{use.ceilings ? `; the material of ${use.ceilings} ceiling${use.ceilings === 1 ? "" : "s"}` : ""}.</div>
          </> : <p className="mds-note">There are no materials. Press New... to make one.</p>}
        </div>
        <div className="mds-dsm-right">
          <button type="button" className="mds-btn" data-testid="mt-new" disabled={ro} onClick={() => leave(() => { setErr(null); setCreating(nextName(materials, "Material ")); })}>New...</button>
          <button type="button" className="mds-btn" data-testid="mt-delete" disabled={ro || !saved} onClick={() => leave(del)}>Delete</button>
        </div>
      </div>
    </Modal>
  );
}
