// Mood Design Studio — Quick Select (QSELECT): pick objects by type and property, as AutoCAD's Quick Select dialog.
// The filtering itself is in core/select.js (quickSelect), which the node tests check.
import React, { useMemo, useState } from "react";
import { Modal } from "./panels.jsx";
import * as SL from "../../studio/core/select.js";
import { defaultInputUnit } from "../../studio/core/units.js";

const UNIT_WORD = { mm: "mm", cm: "cm", m: "m", in: "inches", ft: "feet" };
/** What the value box expects, in words (lengths in the drawing's unit unless a unit is typed). */
function valueHint(prop, units) {
  const u = UNIT_WORD[defaultInputUnit(units?.format)] || "mm";
  switch (prop?.kind) {
    case "length": return `a length (${u}, or type a unit: 250cm)`;
    case "area": return `an area in square ${u}`;
    case "angle": return "an angle in degrees";
    case "number": return "a number";
    case "text": return "text";
    default: return "";
  }
}

export function QuickSelectDialog({ ctl, onClose }) {
  const d = ctl.drawing;
  const current = ctl.selection.filter((id) => { const e = d.get(id); return e && d.isEditable(e); });
  const [scope, setScope] = useState(current.length ? "selection" : "drawing");
  const pool = useMemo(() => (scope === "selection" ? current.map((id) => d.get(id)) : [...d.visible()].filter((e) => d.isEditable(e))), [scope]); // eslint-disable-line react-hooks/exhaustive-deps
  const types = SL.qsTypesIn(pool);
  const [type, setType] = useState("");                    // "" = Multiple
  const props = SL.qsProps(type || null);
  const [propKey, setPropKey] = useState("color");
  const prop = props.find((p) => p.key === propKey) || props[0];
  const [op, setOp] = useState("=");
  const [value, setValue] = useState("");
  const [include, setInclude] = useState(true);
  const [append, setAppend] = useState(false);
  const [err, setErr] = useState(null);
  const ents = type ? pool.filter((e) => SL.qsType(e) === type) : pool;
  const options = prop.kind === "choice" ? prop.options(d, ents) : prop.kind === "bool" ? [{ value: "Yes", label: "Yes" }, { value: "No", label: "No" }] : null;
  const ops = SL.QS_OPERATORS.filter((o) => (o.key === ">" || o.key === "<" ? ["length", "angle", "number", "area"].includes(prop.kind) : o.key === "*" ? prop.kind === "text" : true));
  const pickType = (t) => { setType(t); setPropKey("color"); setOp("="); setValue(""); setErr(null); };
  const pickProp = (k) => { setPropKey(k); setOp("="); setValue(""); setErr(null); };
  const ok = () => {
    const r = SL.quickSelect(d, { from: scope === "selection" ? current : null, type: type || null, prop: prop.key, op, value: options && !value ? options[0]?.value ?? "" : value, include, append, current: ctl.selection });
    if (r.error) { setErr(r.error); return; }
    ctl.setSelection(r.ids);
    ctl.engine.log(`Quick select: ${r.found} object(s) ${include ? "match" : "do not match"}; ${r.ids.length} selected.`);
    onClose();
  };
  const stop = (e) => { e.stopPropagation(); if (e.key === "Enter") ok(); };
  return (
    <Modal title="Quick select" size="narrow" onClose={onClose}
      foot={<><button type="button" className="mds-btn" onClick={onClose}>Cancel</button><button type="button" className="mds-btn primary" onClick={ok} data-testid="qselect-ok">OK</button></>}>
      <div data-testid="qselect">
        <label className="mds-field"><span>Apply to</span>
          <select value={scope} onChange={(e) => { setScope(e.target.value); pickType(""); }} data-testid="qselect-scope">
            <option value="drawing">Entire drawing</option>
            {current.length > 0 && <option value="selection">Current selection ({current.length})</option>}
          </select>
        </label>
        <label className="mds-field"><span>Object type</span>
          <select value={type} onChange={(e) => pickType(e.target.value)} data-testid="qselect-type">
            <option value="">Multiple ({pool.length})</option>
            {types.map((t) => <option key={t.type} value={t.type}>{t.label} ({t.count})</option>)}
          </select>
        </label>
        <label className="mds-field"><span>Properties</span>
          <select value={prop.key} onChange={(e) => pickProp(e.target.value)} size={Math.min(8, props.length)} data-testid="qselect-prop">
            {props.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
        </label>
        <label className="mds-field"><span>Operator</span>
          <select value={op} onChange={(e) => { setOp(e.target.value); setErr(null); }} data-testid="qselect-op">
            {ops.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </label>
        {op !== "all" && (
          <label className="mds-field"><span>Value{valueHint(prop, d.doc.settings.units) ? `: ${valueHint(prop, d.doc.settings.units)}` : ""}</span>
            {options && op !== "*"
              ? <select value={value || options[0]?.value || ""} onChange={(e) => { setValue(e.target.value); setErr(null); }} data-testid="qselect-value">
                {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              : <input value={value} onChange={(e) => { setValue(e.target.value); setErr(null); }} onKeyDown={stop} data-testid="qselect-value"
                placeholder={op === "*" ? "* any text, ? one character, # a digit" : ""} />}
          </label>
        )}
        <div className="mds-field"><span>How to apply</span>
          <label><input type="radio" name="qs-how" checked={include} onChange={() => setInclude(true)} /> Include in new selection set</label>
          <label><input type="radio" name="qs-how" checked={!include} onChange={() => setInclude(false)} data-testid="qselect-exclude" /> Exclude from new selection set</label>
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={append} onChange={(e) => setAppend(e.target.checked)} data-testid="qselect-append" /> Append to current selection set</label>
        {err && <div className="mds-err" data-testid="qselect-error">{err}</div>}
      </div>
    </Modal>
  );
}
