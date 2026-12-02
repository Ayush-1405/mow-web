// Mood Design Studio — AutoCAD's Text Style dialog (STYLE, ST): Current text style, the Styles list (All styles / Styles in
// use) with its preview, Font (Font Name, Font Style, Use Big Font), Size (Annotative, Height), Effects (Upside down,
// Backwards, Vertical, Width Factor, Oblique Angle), Set Current / New... / Delete, Apply / Close. Changes wait for Apply;
// leaving a changed style asks to save it, as AutoCAD does. Right-click a style: Set current, Rename, Delete (F2, Delete).
import React, { useState } from "react";
import * as TS from "../../studio/core/textstyle.js";
import { missingFonts, resolveFont } from "../../studio/render/fonts.js";
import { defaultInputUnit, formatLength, parseLength } from "../../studio/core/units.js";
import { Modal } from "./panels.jsx";

const COMMON_FONTS = ["Arial", "Arial Narrow", "Times New Roman", "Candara", "Century Gothic", "Bahnschrift", "Bahnschrift SemiLight Condensed", "Calibri",
  "Segoe UI", "Verdana", "Tahoma", "Trebuchet MS", "Courier New", "Swis721 BT", "Swis721 Cn BT", "BankGothic Lt BT",
  "txt.shx", "simplex.shx", "romans.shx", "romand.shx", "isocp.shx", "monotxt.shx"];
const FONT_STYLES = [["0", "Regular"], ["2", "Italic"], ["1", "Bold"], ["3", "Bold Italic"]];
const same = (a, b) => String(a).toUpperCase() === String(b).toUpperCase();
const NOT_BUILT = (what) => `Not built yet: ${what}.`;

/** The form of a style: text fields as typed. A font given as an .shx file name keeps it as AutoCAD's font file. */
const toForm = (s, units) => ({ font: TS.isShx(s.file) && (!s.font || same(s.font, String(s.file).replace(/\.shx$/i, ""))) ? s.file : s.font, fstyle: String((s.bold ? 1 : 0) + (s.italic ? 2 : 0)),
  wf: String(+s.wf.toFixed(4)), oblique: String(+((s.oblique * 180) / Math.PI).toFixed(2)), h: s.h > 0 ? formatLength(s.h, units) : "0" });

/** The style the form describes, or { error }. */
function fromForm(f, base, units) {
  const wf = Number(f.wf), ob = Number(f.oblique);
  let h = 0;
  if (String(f.h).trim() && Number(f.h) !== 0) { const r = parseLength(f.h, defaultInputUnit(units.format)); if (!r.ok || !(r.mm >= 0)) return { error: "Height must be a length (0 = given each time text is placed)." }; h = r.mm; }
  if (!(wf > 0 && wf <= 100)) return { error: "Width Factor must be greater than 0 (1 = normal width)." };
  if (!Number.isFinite(ob) || Math.abs(ob) > 85) return { error: "Oblique Angle must be between -85 and 85." };
  const typed = f.font.trim();
  if (!typed) return { error: "Choose a font." };
  const shx = TS.isShx(typed);
  // an SHX file is kept as AutoCAD's font file (shown with a substitute); a family name keeps the file only if it is the same font
  const font = shx ? typed.replace(/\.shx$/i, "") : typed, file = shx ? (/\.shx$/i.test(typed) ? typed : `${typed}.shx`) : same(base.font, typed) ? base.file : "";
  const k = Number(f.fstyle);
  return { style: { name: base.name, font, file, bold: !shx && !!(k & 1), italic: !shx && !!(k & 2), wf, oblique: (ob * Math.PI) / 180, h } };
}

export function TextStyleManager({ ctl, onClose }) {
  const d = ctl.drawing;
  const units = d.doc.settings.units;
  const ro = !!ctl.readOnly;
  const [, setRev] = useState(0);
  const refresh = () => { setRev((r) => r + 1); ctl.bump?.(); };
  const styles = TS.sanitizeTextStyles(d.doc.textStyles);
  const curName = TS.styleOf(styles, d.doc.settings.textStyle).name;
  const [listMode, setListMode] = useState("all");
  const [sel, setSel] = useState(curName);
  const saved = TS.styleOf(styles, sel);
  const [f, setF] = useState(() => toForm(saved, units));
  const [err, setErr] = useState(null);
  const [menu, setMenu] = useState(null);           // right-click: { x, y, name }
  const [renaming, setRenaming] = useState(null);   // { from, to }
  const [ask, setAsk] = useState(null);             // "save your changes?": { then }
  const [creating, setCreating] = useState(null);   // New Text Style: the name typed
  const log = (m) => ctl.engine?.log?.(m);
  const draft = fromForm(f, saved, units);
  const dirty = !draft.error ? JSON.stringify(TS.clean(draft.style)) !== JSON.stringify(TS.clean(saved)) : JSON.stringify(f) !== JSON.stringify(toForm(saved, units));
  const used = (s) => { const u = TS.styleUse(d.doc, s.name); return u.objects > 0 || u.settings > 0; };
  const shown = listMode === "used" ? styles.filter(used) : styles;
  const pick = (name) => { setSel(name); setF(toForm(TS.styleOf(TS.sanitizeTextStyles(d.doc.textStyles), name), units)); setErr(null); };
  /** Leaving the style (another style, New, Close): when it was changed, AutoCAD asks to save it first. */
  const leave = (then) => { if (dirty && !ro) setAsk({ then }); else then(); };
  const apply = () => {
    if (draft.error) { setErr(draft.error); return false; }
    const e = TS.saveTextStyle(d, sel, draft.style);
    if (e) { setErr(e); return false; }
    setErr(null); log(`Text style ${sel} changed.`); refresh(); return true;
  };
  const result = (e, okMsg) => { if (e) setErr(e); else { setErr(null); if (okMsg) log(okMsg); } refresh(); return !e; };
  const setCurrent = (name) => result(TS.setCurrentTextStyle(d, name, "text"), `Current text style: ${name}.`);
  const del = (name) => { if (result(TS.deleteTextStyle(d, name), `Text style ${name} deleted.`)) pick(TS.styleOf(TS.sanitizeTextStyles(d.doc.textStyles), d.doc.settings.textStyle).name); };
  const rename = (from, to) => {
    const s = TS.styleOf(TS.sanitizeTextStyles(d.doc.textStyles), from);
    const n = String(to).trim();
    if (/[<>/\\":;?*|,=`]/.test(n)) { setErr("A style name cannot contain < > / \\ \" : ; ? * | , = or `."); return; }
    if (result(TS.saveTextStyle(d, from, { ...s, name: n }), `Text style ${from} renamed ${n}.`)) { setSel(n); setRenaming(null); }
  };
  const create = (name) => {
    const n = String(name).trim();
    if (!n) { setErr("Give the style a name."); return; }
    if (/[<>/\\":;?*|,=`]/.test(n)) { setErr("A style name cannot contain < > / \\ \" : ; ? * | , = or `."); return; }
    // AutoCAD's New starts from the selected style's settings
    if (result(TS.saveTextStyle(d, null, { ...saved, name: n }), `Text style ${n} created.`)) { setCreating(null); pick(n); }
  };
  const font = resolveFont(draft.style ? TS.clean(draft.style) : saved);
  const shx = TS.isShx(f.font.trim());
  const missing = missingFonts(styles);
  const fontState = font.shx ? `AutoCAD SHX font: shown with ${font.family}` : font.missing ? `Not on this computer: shown with ${font.family}`
    : !same(font.family, draft.style?.font || saved.font) ? `Installed as ${font.family}, weight ${font.weight}${font.stretch !== "normal" ? `, ${font.stretch}` : ""}` : "Installed on this computer";
  const use = TS.styleUse(d.doc, sel);
  const s = d.doc.settings;
  const nameOf = (n) => TS.styleOf(styles, n).name;
  const wfShown = draft.style?.wf ?? saved.wf, obShown = draft.style?.oblique ?? saved.oblique;

  if (creating !== null) {
    return (
      <Modal title="New Text Style" size="narrow" onClose={() => setCreating(null)}
        foot={<><span style={{ flex: 1 }} /><button type="button" className="mds-btn primary" data-testid="ts-new-ok" onClick={() => create(creating)}>OK</button>
          <button type="button" className="mds-btn" onClick={() => { setCreating(null); setErr(null); }}>Cancel</button></>}>
        <label className="mds-dsrow"><span>Style Name:</span><span className="mds-dsctl">
          <input aria-label="Style Name" data-testid="ts-new-name" autoFocus value={creating} maxLength={255} onChange={(e) => setCreating(e.target.value)}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") create(creating); }} style={{ width: 220 }} /></span></label>
        {err && <div className="mds-perr" data-testid="ts-error">{err}</div>}
      </Modal>);
  }
  if (ask) {
    return (
      <Modal title="Text Style" size="narrow" onClose={() => setAsk(null)}
        foot={<><span style={{ flex: 1 }} />
          <button type="button" className="mds-btn primary" data-testid="ts-ask-yes" onClick={() => { const t = ask.then; setAsk(null); if (apply()) t(); }}>Yes</button>
          <button type="button" className="mds-btn" data-testid="ts-ask-no" onClick={() => { const t = ask.then; setAsk(null); setF(toForm(saved, units)); t(); }}>No</button>
          <button type="button" className="mds-btn" data-testid="ts-ask-cancel" onClick={() => setAsk(null)}>Cancel</button></>}>
        <p data-testid="ts-ask">The current style has been modified. Do you want to save your changes?</p>
      </Modal>);
  }
  const menuItems = (name) => [["Set current", () => setCurrent(name)], ["Rename", () => setRenaming({ from: name, to: name }), same(name, "Standard")], ["Delete", () => del(name), same(name, "Standard")]];
  return (
    <Modal title="Text Style" size="wide" onClose={() => leave(onClose)}
      foot={<><span style={{ flex: 1 }} />
        {!ro && <button type="button" className="mds-btn" data-testid="ts-apply" disabled={!dirty} onClick={apply}>Apply</button>}
        <button type="button" className="mds-btn primary" data-testid="ts-close" onClick={() => leave(onClose)}>{dirty && !ro ? "Cancel" : "Close"}</button></>}>
      <div className="mds-note" style={{ marginBottom: 6 }}>Current text style: <strong data-testid="ts-current">{curName}</strong></div>
      {err && <div className="mds-perr" data-testid="ts-error">{err}</div>}
      <div className="mds-tsm">
        <div>
          <div className="mds-note">Styles:</div>
          <div className="mds-dslist" role="listbox" aria-label="Styles" data-testid="ts-list" tabIndex={0} style={{ height: 210 }}
            onKeyDown={(e) => { if (ro) return; if (e.key === "Delete" && !same(sel, "Standard")) leave(() => del(sel)); if (e.key === "F2" && !same(sel, "Standard")) setRenaming({ from: sel, to: sel }); }}>
            {shown.map((st) => (renaming && same(renaming.from, st.name)
              ? <input key={st.name} autoFocus aria-label="Rename style" data-testid="ts-rename" value={renaming.to} maxLength={255} onChange={(e) => setRenaming({ ...renaming, to: e.target.value })}
                onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") rename(renaming.from, renaming.to); if (e.key === "Escape") setRenaming(null); }} onBlur={() => setRenaming(null)} />
              : <div key={st.name} role="option" aria-selected={same(sel, st.name)} data-testid={`ts-item-${st.name}`} className={`mds-dsitem${same(sel, st.name) ? " sel" : ""}`}
                title={resolveFont(st).missing ? `${st.font} is not on this computer` : undefined}
                onClick={() => { if (!same(sel, st.name)) leave(() => pick(st.name)); }}
                onDoubleClick={() => { if (!ro) leave(() => { pick(st.name); setCurrent(st.name); }); }}
                onContextMenu={(e) => { e.preventDefault(); if (!same(sel, st.name)) leave(() => pick(st.name)); if (!ro) setMenu({ x: e.clientX, y: e.clientY, name: st.name }); }}>
                {same(st.name, curName) ? "▸ " : ""}{st.name}{resolveFont(st).missing ? " ⚠" : ""}</div>))}
          </div>
          <select aria-label="List" data-testid="ts-listmode" value={listMode} onChange={(e) => setListMode(e.target.value)} style={{ width: "100%", marginTop: 6 }}>
            <option value="all">All styles</option><option value="used">Styles in use</option></select>
          <div data-testid="style-preview" className="mds-tspreview">
            <span style={{ font: font.css(34), display: "inline-block", transform: `scaleX(${wfShown}) skewX(${-obShown}rad)`, transformOrigin: "left" }}>AaBb123</span>
          </div>
        </div>
        <div>
          <fieldset className="mds-dsgroup"><legend>Font</legend>
            <label className="mds-dsrow"><span>Font Name:</span><span className="mds-dsctl">
              <input aria-label="Font Name" data-testid="ts-font" list="mds-ts-fonts" value={f.font} maxLength={128} disabled={ro} onChange={(e) => setF({ ...f, font: e.target.value })} style={{ width: 230 }} />
              <datalist id="mds-ts-fonts">{[...new Set([...COMMON_FONTS, ...styles.map((x) => x.font)])].map((x) => <option key={x} value={x} />)}</datalist></span></label>
            <label className="mds-dsrow"><span>Font Style:</span><span className="mds-dsctl">
              <select aria-label="Font Style" data-testid="ts-fstyle" value={shx ? "0" : f.fstyle} disabled={ro || shx} title={shx ? "SHX fonts have no font style (as AutoCAD)" : undefined} onChange={(e) => setF({ ...f, fstyle: e.target.value })}>
                {FONT_STYLES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></span></label>
            <label className="mds-dscheck" title={NOT_BUILT("big fonts for Asian characters")}><input type="checkbox" disabled checked={false} onChange={() => {}} /> Use Big Font</label>
            <div className="mds-pnote" data-testid="font-state">{fontState}{saved.file ? ` (AutoCAD font file: ${saved.file})` : ""}</div>
          </fieldset>
          <fieldset className="mds-dsgroup"><legend>Size</legend>
            <label className="mds-dscheck" title={NOT_BUILT("annotative scaling")}><input type="checkbox" disabled checked={false} onChange={() => {}} /> Annotative</label>
            <label className="mds-dscheck" title={NOT_BUILT("annotative scaling")}><input type="checkbox" disabled checked={false} onChange={() => {}} /> Match text orientation to layout</label>
            <label className="mds-dsrow" title="0 = the height is asked each time text is placed"><span>Height</span><span className="mds-dsctl">
              <input aria-label="Height" data-testid="ts-height" value={f.h} disabled={ro} onChange={(e) => setF({ ...f, h: e.target.value })} style={{ width: 110 }} /></span></label>
          </fieldset>
          <fieldset className="mds-dsgroup"><legend>Effects</legend>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px 16px" }}>
              <div>
                <label className="mds-dscheck" title={NOT_BUILT("upside-down text")}><input type="checkbox" disabled checked={false} onChange={() => {}} /> Upside down</label>
                <label className="mds-dscheck" title={NOT_BUILT("backwards text")}><input type="checkbox" disabled checked={false} onChange={() => {}} /> Backwards</label>
                <label className="mds-dscheck" title={NOT_BUILT("vertical text (SHX fonts only in AutoCAD)")}><input type="checkbox" disabled checked={false} onChange={() => {}} /> Vertical</label>
              </div>
              <div>
                <label className="mds-dsrow"><span>Width Factor:</span><span className="mds-dsctl"><input aria-label="Width Factor" data-testid="ts-wf" value={f.wf} disabled={ro} onChange={(e) => setF({ ...f, wf: e.target.value })} style={{ width: 80 }} /></span></label>
                <label className="mds-dsrow"><span>Oblique Angle:</span><span className="mds-dsctl"><input aria-label="Oblique Angle" data-testid="ts-oblique" value={f.oblique} disabled={ro} onChange={(e) => setF({ ...f, oblique: e.target.value })} style={{ width: 80 }} /></span></label>
              </div>
            </div>
          </fieldset>
          <div className="mds-pnote" data-testid="ts-use">Used by {use.objects} object{use.objects === 1 ? "" : "s"}{use.settings ? " and as a current or dimension style's text" : ""}.</div>
        </div>
        <div className="mds-dsm-right">
          <button type="button" className="mds-btn" data-testid="ts-setcurrent" disabled={ro || same(sel, curName)} onClick={() => leave(() => setCurrent(sel))}>Set Current</button>
          <button type="button" className="mds-btn" data-testid="ts-new" disabled={ro} onClick={() => leave(() => { let n = 1; while (styles.some((x) => same(x.name, `style${n}`))) n++; setErr(null); setCreating(`style${n}`); })}>New...</button>
          <button type="button" className="mds-btn" data-testid="ts-delete" disabled={ro || same(sel, "Standard")} onClick={() => leave(() => del(sel))}>Delete</button>
          {!ro && <>
            <div className="mds-note" style={{ marginTop: 14 }} title="Studio: AutoCAD sets these in the multileader and dimension styles">Also use for:</div>
            <button type="button" className="mds-btn" data-testid="ts-use-notes" onClick={() => leave(() => result(TS.setCurrentTextStyle(d, sel, "leader"), `${sel} is now the style for new notes.`))}>Notes</button>
            <button type="button" className="mds-btn" data-testid="ts-use-dims" title="The current dimension settings (shows as a style override in DIMSTYLE)" onClick={() => leave(() => result(TS.setCurrentTextStyle(d, sel, "dim"), `${sel} is now the style for new dimensions.`))}>Dimensions</button>
            <div className="mds-pnote">Notes: <strong>{nameOf(s.leaderTextStyle || s.textStyle)}</strong>, dimensions: <strong>{nameOf(s.dimStyle?.textStyle)}</strong></div>
          </>}
        </div>
      </div>
      {missing.length > 0 && <div className="mds-perr" data-testid="missing-fonts" style={{ marginTop: 8 }}>
        Fonts this computer does not have (shown with a substitute; install them to see the drawing as in AutoCAD): {missing.map((m) => `${m.font} → ${m.substitute} (${m.styles.join(", ")})`).join("; ")}.
      </div>}
      <p className="mds-note">Fonts come from this computer; nothing is downloaded. In PDFs, Arial / Times New Roman / Courier New use the PDF&apos;s own fonts; other fonts are embedded when their licence allows it, otherwise printed in Helvetica at the same width.</p>
      {menu && (
        <div className="mds-ctx" style={{ left: Math.min(menu.x, window.innerWidth - 210), top: Math.min(menu.y, window.innerHeight - 120) }} onMouseLeave={() => setMenu(null)} data-testid="ts-menu">
          {menuItems(menu.name).map(([label, fn, off]) => <button key={label} type="button" className="mds-mi" disabled={!!off} onClick={() => { setMenu(null); fn(); }}>{label}</button>)}
        </div>)}
    </Modal>
  );
}
