// Mood Design Studio — AutoCAD's Enhanced Attribute Editor (EATTEDIT; double-click a block with attributes) and Edit Attribute
// Definition (double-click an attribute definition, or TEXTEDIT on one).
// The editor: Block and Tag at the top, Select block; the tabs Attribute (Tag / Prompt / Value, the Value box), Text Options
// (Text Style, Justification, Height, Rotation, Width Factor) and Properties (Layer, Linetype, Color, Lineweight); Apply, OK,
// Cancel. Changes wait for Apply or OK and are one undo step. Text Options and Properties change this copy only (insert.ao).
import React, { useMemo, useState } from "react";
import * as A from "../../studio/core/attribs.js";
import * as E from "../../studio/core/entities.js";
import * as LY from "../../studio/core/layers.js";
import { defaultInputUnit, formatAngle, formatLength, parseAngle, parseLength, parseNumber } from "../../studio/core/units.js";
import { Modal } from "./panels.jsx";
import { SelectColorDialog } from "./layers.jsx";

const Row = ({ label, children, title }) => <label className="mds-dsrow" title={title}><span>{label}</span><span className="mds-dsctl">{children}</span></label>;
const NOT_BUILT = "Not built yet";
const BASIC = [["red", "#ff0000"], ["yellow", "#ffff00"], ["green", "#00ff00"], ["cyan", "#00ffff"], ["blue", "#0000ff"], ["magenta", "#ff00ff"], ["white", "#000000"]];

/** A text box that keeps what is typed until it leaves (Enter or Tab), then reads it; a wrong entry goes back. */
function Field({ text, read, onValue, testid, disabled, width = 120 }) {
  return (
    <input key={text} defaultValue={text} data-testid={testid} disabled={disabled} style={{ width }}
      onKeyDown={(ev) => { if (ev.key === "Enter") { ev.preventDefault(); ev.currentTarget.blur(); } }}
      onBlur={(ev) => { const r = read(ev.currentTarget.value); if (r === null) ev.currentTarget.value = text; else if (r !== undefined) onValue(r); }} />);
}

export function AttributeEditor({ ctl, id, onClose, onSelectBlock }) {
  const d = ctl.drawing;
  const ins = d.get(id);
  const units = d.doc.settings.units, unit = defaultInputUnit(units.format);
  const start = useMemo(() => (ins ? A.attribRows(ins) : []), [ins]);
  const [rows, setRows] = useState(start);
  const [sel, setSel] = useState(start[0]?.tag || null);
  const [tab, setTab] = useState("attribute");
  const [err, setErr] = useState("");
  const [ask, setAsk] = useState(false);
  const [picking, setPicking] = useState(false);
  if (!ins) return null;
  const def = E.getBlock(ins.block);
  const ro = ctl.readOnly || !d.isEditable(ins);
  const row = rows.find((r) => r.tag === sel) || rows[0];
  const dirty = JSON.stringify(rows) !== JSON.stringify(start);
  const set = (patch) => setRows(rows.map((r) => (r.tag === row.tag ? { ...r, ...patch } : r)));
  const apply = () => {
    if (!dirty) return true;
    try {
      const next = A.applyAttribRows(d.get(id), rows);
      d.transact("Edit attributes", (tx) => tx.update(next));
      ctl.redraw();
      setErr("");
      return true;
    } catch (e) { setErr(e.message); return false; }
  };
  const styles = [...new Set([row?.style || "Standard", ...(d.doc.textStyles || []).map((s) => s.name), "Standard"])];
  const lts = [...new Set([...E.LINETYPES, row?.linetype].filter((x) => typeof x === "string" && x))];
  const colorValue = row?.color === null || row?.color === undefined ? "bylayer" : row.color;
  if (ask) {
    return (
      <Modal title="Enhanced Attribute Editor" size="narrow" onClose={() => setAsk(false)}
        foot={<><span style={{ flex: 1 }} />
          <button type="button" className="mds-btn primary" data-testid="att-ask-yes" onClick={() => { setAsk(false); if (apply()) onSelectBlock(); }}>Yes</button>
          <button type="button" className="mds-btn" data-testid="att-ask-no" onClick={() => { setAsk(false); onSelectBlock(); }}>No</button>
          <button type="button" className="mds-btn" data-testid="att-ask-cancel" onClick={() => setAsk(false)}>Cancel</button></>}>
        <p data-testid="att-ask">The attributes of this block have been changed. Do you want to apply the changes?</p>
      </Modal>);
  }
  if (picking) {
    return <SelectColorDialog value={row.color || "#000000"} onCancel={() => setPicking(false)} onOk={(h) => { set({ color: h }); setPicking(false); }} />;
  }
  return (
    <Modal title="Enhanced Attribute Editor" onClose={onClose}
      foot={<><span style={{ flex: 1 }} />
        {!ro && <button type="button" className="mds-btn" data-testid="att-apply" disabled={!dirty} onClick={apply}>Apply</button>}
        {!ro && <button type="button" className="mds-btn primary" data-testid="att-ok" onClick={() => { if (apply()) onClose(); }}>OK</button>}
        <button type="button" className="mds-btn" data-testid="att-cancel" onClick={onClose}>{ro ? "Close" : "Cancel"}</button></>}>
      <div className="mds-atthead">
        <div><div>Block: <strong data-testid="att-block">{def?.name || "?"}</strong></div><div>Tag: <strong data-testid="att-tag">{row?.tag}</strong></div></div>
        <button type="button" className="mds-btn" data-testid="att-select" title="Select another block with attributes (the dialog closes while you pick)"
          onClick={() => { if (dirty && !ro) setAsk(true); else onSelectBlock(); }}>Select block</button>
      </div>
      {err && <div className="mds-perr" data-testid="att-error">{err}</div>}
      <div className="mds-dstabs" role="tablist">
        {[["attribute", "Attribute"], ["text", "Text Options"], ["props", "Properties"]].map(([k, n]) =>
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`mds-dstab${tab === k ? " on" : ""}`} data-testid={`att-tab-${k}`} onClick={() => setTab(k)}>{n}</button>)}
      </div>
      <div className="mds-attpage">
        {tab === "attribute" && (
          <>
            <div className="mds-attlist" role="listbox" aria-label="Attributes" data-testid="att-list">
              <table className="mds-ltable"><thead><tr><th>Tag</th><th>Prompt</th><th>Value</th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.tag} className={r.tag === row?.tag ? "sel" : ""} data-testid={`att-row-${r.tag}`} onClick={() => setSel(r.tag)}>
                    <td>{r.tag}</td><td>{r.prompt}</td><td>{r.value}{r.hidden ? <span className="mds-note"> (invisible)</span> : null}</td></tr>))}
                </tbody></table>
            </div>
            <Row label="Value:">
              <input key={row?.tag} aria-label="Value" data-testid="att-value" value={row?.value ?? ""} maxLength={1000} disabled={ro} style={{ width: 360 }}
                onChange={(ev) => set({ value: ev.target.value })}
                onKeyDown={(ev) => {
                  // Enter: on to the next attribute (as AutoCAD); the last one stays
                  if (ev.key !== "Enter") return;
                  ev.preventDefault();
                  const i = rows.findIndex((r) => r.tag === row.tag);
                  if (i < rows.length - 1) setSel(rows[i + 1].tag);
                }} />
            </Row>
          </>)}
        {tab === "text" && row && (
          <div className="mds-attgrid">
            <Row label="Text Style:">
              <select data-testid="att-style" value={row.style} disabled={ro} onChange={(ev) => set({ style: ev.target.value })}>
                {styles.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Row>
            <Row label="Justification:">
              <select data-testid="att-just" value={A.justName(row.hAlign, row.vAlign)} disabled={ro}
                onChange={(ev) => { const j = A.justOf(ev.target.value); set(A.reanchor({ ...row, value: row.value || row.tag }, j.hAlign, j.vAlign)); }}>
                {A.JUSTIFICATIONS.map(([n]) => <option key={n} value={n}>{n}</option>)}
              </select>
            </Row>
            <Row label="Height:">
              <Field testid="att-height" disabled={ro} text={formatLength(row.h, units)} onValue={(h) => set({ h })}
                read={(x) => { const r = parseLength(x, unit); return r.ok && r.mm > 0 ? r.mm : null; }} />
            </Row>
            <Row label="Width Factor:">
              <Field testid="att-wf" disabled={ro} text={String(+(row.wf || 1).toFixed(4))} onValue={(wf) => set({ wf })}
                read={(x) => { const r = parseNumber(x); return r.ok && r.value > 0 && r.value <= 100 ? r.value : null; }} />
            </Row>
            <Row label="Rotation:">
              <Field testid="att-rot" disabled={ro} text={formatAngle(row.rot, units)} onValue={(rot) => set({ rot })}
                read={(x) => { const r = parseAngle(x); return r.ok ? r.rad : null; }} />
            </Row>
            <Row label="Oblique Angle:" title={`${NOT_BUILT}: a slant of its own (the text style's oblique angle is used)`}><input disabled value="0" style={{ width: 120 }} readOnly /></Row>
            <div className="mds-dsrow"><span />
              <span className="mds-dsctl">
                <label className="mds-dscheck" title={`${NOT_BUILT}: backwards text`}><input type="checkbox" disabled /> Backwards</label>
                <label className="mds-dscheck" title={`${NOT_BUILT}: upside-down text`}><input type="checkbox" disabled /> Upside down</label>
                <label className="mds-dscheck" title={`${NOT_BUILT}: annotative scaling`}><input type="checkbox" disabled /> Annotative</label>
              </span></div>
          </div>)}
        {tab === "props" && row && (
          <div className="mds-attgrid">
            <Row label="Layer:">
              <select data-testid="att-layer" value={row.layer} disabled={ro} onChange={(ev) => set({ layer: ev.target.value })}>
                {d.doc.layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </Row>
            <Row label="Linetype:">
              <select data-testid="att-lt" value={row.linetype ?? ""} disabled={ro} onChange={(ev) => set({ linetype: ev.target.value || null })}>
                <option value="">ByLayer</option>
                {lts.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </Row>
            <Row label="Color:">
              <select data-testid="att-color" value={BASIC.some(([, h]) => h === colorValue) || colorValue === "bylayer" ? colorValue : "other"} disabled={ro}
                onChange={(ev) => { const v = ev.target.value; if (v === "pick") setPicking(true); else if (v === "bylayer") set({ color: null }); else if (v !== "other") set({ color: v }); }}>
                <option value="bylayer">ByLayer</option>
                {BASIC.map(([n, h]) => <option key={h} value={h}>{n}</option>)}
                {!(BASIC.some(([, h]) => h === colorValue) || colorValue === "bylayer") && <option value="other">{LY.colorLabel(colorValue)}</option>}
                <option value="pick">Select Color...</option>
              </select>
            </Row>
            <Row label="Lineweight:">
              <select data-testid="att-lw" value={row.lineweight ?? ""} disabled={ro} onChange={(ev) => set({ lineweight: ev.target.value === "" ? null : Number(ev.target.value) })}>
                <option value="">ByLayer</option>
                {E.LINEWEIGHTS.map((w) => <option key={w} value={w}>{w === 0 ? "0.00 mm" : `${w.toFixed(2)} mm`}</option>)}
              </select>
            </Row>
            <Row label="Plot style:" title={`${NOT_BUILT}: plot styles`}><select disabled><option>ByLayer</option></select></Row>
          </div>)}
      </div>
    </Modal>
  );
}

/** AutoCAD's Edit Attribute Definition: Tag, Prompt, Default. */
export function AttdefEditor({ ctl, id, onClose }) {
  const d = ctl.drawing;
  const e = d.get(id);
  const [f, setF] = useState(() => ({ tag: e?.tag || "", prompt: e?.prompt || "", value: e?.value || "" }));
  const [err, setErr] = useState("");
  if (!e) return null;
  const ro = ctl.readOnly || !d.isEditable(e);
  const ok = () => {
    const tag = f.tag.trim().toUpperCase();
    if (!/^[^\s]{1,100}$/.test(tag)) { setErr("A tag is one word (no spaces), up to 100 characters."); return; }
    const next = { ...e, tag, prompt: f.prompt.slice(0, 200), value: f.value.slice(0, 1000) };
    if (JSON.stringify(next) !== JSON.stringify(e)) {
      try { d.transact("Edit attribute definition", (tx) => tx.update(next)); ctl.redraw(); } catch (x) { setErr(x.message); return; }
    }
    onClose();
  };
  const field = (k, label, max) => (
    <Row label={label}>
      <input aria-label={label.replace(":", "")} data-testid={`ad-${k}`} value={f[k]} maxLength={max} disabled={ro} autoFocus={k === "tag"} style={{ width: 260 }}
        onChange={(ev) => setF({ ...f, [k]: ev.target.value })} onKeyDown={(ev) => { if (ev.key === "Enter") { ev.preventDefault(); ok(); } }} />
    </Row>);
  return (
    <Modal title="Edit Attribute Definition" size="narrow" onClose={onClose}
      foot={<><span style={{ flex: 1 }} />
        {!ro && <button type="button" className="mds-btn primary" data-testid="ad-ok" onClick={ok}>OK</button>}
        <button type="button" className="mds-btn" data-testid="ad-cancel" onClick={onClose}>{ro ? "Close" : "Cancel"}</button></>}>
      {err && <div className="mds-perr" data-testid="ad-error">{err}</div>}
      {field("tag", "Tag:", 100)}
      {field("prompt", "Prompt:", 200)}
      {field("value", "Default:", 1000)}
    </Modal>
  );
}
