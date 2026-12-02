// Mood Design Studio — AutoCAD's Hatch Editor ribbon tab: shown while only hatches are selected (a double-click on a hatch selects
// it). Boundaries (Recreate), Pattern (the gallery), Properties (type, colour, angle, scale, layer), Origin (Set Origin, the
// corners, the centre, Use Current Origin), Options (Match Properties, draw order), Close Hatch Editor. Every change applies at once
// to every selected hatch and is one undo step.
import React, { useEffect, useRef, useState } from "react";
import * as H from "../../studio/core/hatch.js";
import * as HE from "../../studio/core/hatchedit.js";
import * as LY from "../../studio/core/layers.js";
import { reorder } from "../../studio/core/commands.js";
import { formatAngle, parseAngle, parseNumber } from "../../studio/core/units.js";
import { Icon } from "./icons.jsx";
import { SelectColorDialog } from "./layers.jsx";

const BASIC = [["red", "#ff0000"], ["yellow", "#ffff00"], ["green", "#00ff00"], ["cyan", "#00ffff"], ["blue", "#0000ff"], ["magenta", "#ff00ff"], ["white", "#000000"]];
const NOT_BUILT = "Not built yet";

/** A small picture of a pattern (drawn by the same code that hatches the drawing). */
function Swatch({ name, size = 30 }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext("2d");
    g.clearRect(0, 0, size, size);
    g.fillStyle = "#1d2127"; g.fillRect(0, 0, size, size);
    g.strokeStyle = "#d8dde4"; g.fillStyle = "#d8dde4"; g.lineWidth = 1;
    if (name === "SOLID") { g.fillRect(3, 3, size - 6, size - 6); return; }
    const lines = H.PATTERNS[name]?.lines || [];
    const sp = Math.max(...lines.map((l) => Math.abs(l[4]) || 1), 1);
    const W = sp * 6;                                     // six pattern rows across the swatch
    const sq = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: W }, { x: 0, y: W }];
    const { segments } = H.hatchSegments({ loops: [sq], pattern: name, scale: 1, angle: 0 });
    const k = (size - 2) / W, px = (p) => [1 + p.x * k, size - 1 - p.y * k];
    g.beginPath();
    for (const s of segments.slice(0, 4000)) { const [ax, ay] = px(s[0] || s.a), [bx, by] = px(s[1] || s.b); g.moveTo(ax, ay); g.lineTo(bx === ax && by === ay ? bx + 0.5 : bx, by); }
    g.stroke();
  }, [name, size]);
  return <canvas ref={ref} width={size} height={size} aria-hidden="true" />;
}

function Field({ label, text, read, onValue, testid, disabled }) {
  return (
    <label className="mds-tefield">{label}
      <input key={text} defaultValue={text} data-testid={testid} disabled={disabled}
        onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === "Enter") ev.currentTarget.blur(); }}
        onBlur={(ev) => { const r = read(ev.currentTarget.value); if (r === null) ev.currentTarget.value = text; else if (text !== ev.currentTarget.value) onValue(r); }} />
    </label>);
}

export function HatchEditorTab({ ctl, bump, ids }) {
  const d = ctl.drawing;
  const hatches = ids.map((id) => d.get(id)).filter((e) => e?.type === "hatch");
  const [picking, setPicking] = useState(false);
  if (!hatches.length) return <div className="mds-rbody" />;
  const units = d.doc.settings.units;
  const val = (get) => HE.common(hatches, get);
  const pattern = val((e) => e.pattern), color = val((e) => e.color ?? null), layer = val((e) => e.layer);
  const angle = val((e) => +(e.angle || 0).toFixed(9)), scale = val((e) => e.scale);
  const solid = pattern === "SOLID";
  const change = (patch, label = "Hatch edit") => {
    const out = [];
    for (const e of hatches) {
      const r = HE.changeHatch(e, patch);
      if (r.error) { ctl.engine.log(r.error); bump(); return; }
      out.push(r.entity);
    }
    try { d.transact(label, (tx) => out.forEach((e) => tx.update(e))); } catch (err) { ctl.engine.log(err.message); }
    ctl.redraw(); bump();
  };
  const order = (mode) => {
    const next = reorder(d.doc.order, ids, mode);
    if (next.every((id, i) => id === d.doc.order[i])) { ctl.engine.log("The order did not change."); bump(); return; }
    d.transact("Draw order", (tx) => tx.set("order", next));
    ctl.redraw(); bump();
  };
  const recreate = () => {
    const polys = hatches.flatMap((e) => HE.boundaryOf(e));
    try { d.transact("Recreate boundary", (tx) => polys.forEach((p) => tx.add(p))); ctl.engine.log(`${polys.length} boundary polyline${polys.length === 1 ? "" : "s"} drawn.`); }
    catch (err) { ctl.engine.log(err.message); }
    ctl.redraw(); bump();
  };
  const startCmd = (name, opts) => { ctl.engine.start(name, opts); ctl.redraw(); bump(); };
  const names = [...new Set([...H.PATTERN_NAMES, ...hatches.map((e) => e.pattern)])];
  const colorValue = color === HE.VARIES ? HE.VARIES : color === null ? "bylayer" : color;
  return (
    <div className="mds-rbody mds-texteditor mds-hatchtab" data-testid="hatch-editor-tab">
      {picking && <SelectColorDialog value={color && color !== HE.VARIES ? color : "#000000"} onCancel={() => setPicking(false)} onOk={(h) => { setPicking(false); change({ color: h }); }} />}
      <div className="mds-rgroup">
        <div className="mds-rgroup-tools">
          <button type="button" className="mds-tool big" data-testid="he-recreate" title="Draw closed polylines around the hatch (AutoCAD's Recreate boundary)" onClick={recreate}><Icon name="pline" size={24} /><span>Recreate</span></button>
        </div>
        <div className="mds-rgroup-name">Boundaries</div>
      </div>
      <div className="mds-rgroup">
        <div className="mds-hgallery" role="listbox" aria-label="Pattern" data-testid="he-gallery">
          {names.map((n) => (
            <button key={n} type="button" role="option" aria-selected={pattern === n} className={`mds-hswatch${pattern === n ? " on" : ""}`} data-testid={`he-pat-${n}`}
              title={H.PATTERNS[n]?.label || `${n} (from the AutoCAD file)`} disabled={!H.PATTERNS[n]} onClick={() => change({ pattern: n })}>
              {H.PATTERNS[n] ? <Swatch name={n} /> : <span className="mds-hcustom">{n}</span>}
              <span>{n}</span>
            </button>))}
        </div>
        <div className="mds-rgroup-name">Pattern</div>
      </div>
      <div className="mds-rgroup">
        <div className="mds-hrow">
        <div className="mds-rgroup-tools mds-tecol">
          <label className="mds-tefield" title="Hatch Type">Type
            <select data-testid="he-type" value={pattern === HE.VARIES ? HE.VARIES : solid ? "Solid" : "Pattern"}
              onChange={(ev) => { if (ev.target.value === "Solid") change({ pattern: "SOLID" }); else if (ev.target.value === "Pattern" && solid) change({ pattern: "ANSI31" }); }}>
              {pattern === HE.VARIES && <option value={HE.VARIES}>{HE.VARIES}</option>}
              <option value="Solid">Solid</option><option value="Pattern">Pattern</option>
              <option value="Gradient" disabled>Gradient ({NOT_BUILT.toLowerCase()})</option><option value="User defined" disabled>User defined ({NOT_BUILT.toLowerCase()})</option>
            </select>
          </label>
          <label className="mds-tefield" title="Hatch Color">Color
            <select data-testid="he-color" value={BASIC.some(([, h]) => h === colorValue) || colorValue === "bylayer" || colorValue === HE.VARIES ? colorValue : "other"}
              onChange={(ev) => { const v = ev.target.value; if (v === "pick") setPicking(true); else if (v === "bylayer") change({ color: null }); else if (v !== "other" && v !== HE.VARIES) change({ color: v }); }}>
              {colorValue === HE.VARIES && <option value={HE.VARIES}>{HE.VARIES}</option>}
              <option value="bylayer">ByLayer</option>
              {BASIC.map(([n, h]) => <option key={h} value={h}>{n}</option>)}
              {!(BASIC.some(([, h]) => h === colorValue) || colorValue === "bylayer" || colorValue === HE.VARIES) && <option value="other">{LY.colorLabel(colorValue)}</option>}
              <option value="pick">Select Colors...</option>
            </select>
          </label>
        </div>
        <div className="mds-rgroup-tools mds-tecol">
          <Field label="Angle" testid="he-angle" disabled={solid} text={angle === HE.VARIES ? HE.VARIES : formatAngle(angle, units)}
            read={(x) => { const r = parseAngle(x); return r.ok ? r.rad : null; }} onValue={(a) => change({ angle: a })} />
          <Field label="Scale" testid="he-scale" disabled={solid} text={scale === HE.VARIES ? HE.VARIES : String(+scale.toFixed(4))}
            read={(x) => { const r = parseNumber(x); return r.ok && r.value > 0 ? r.value : null; }} onValue={(s) => change({ scale: s })} />
        </div>
        <div className="mds-rgroup-tools mds-tecol">
          <label className="mds-tefield">Layer
            <select data-testid="he-layer" value={layer} onChange={(ev) => change({ layer: ev.target.value })}>
              {layer === HE.VARIES && <option value={HE.VARIES}>{HE.VARIES}</option>}
              {d.doc.layers.map((l) => <option key={l.id} value={l.id} disabled={!!l.locked}>{l.name}</option>)}
            </select>
          </label>
          <label className="mds-tefield" title={`${NOT_BUILT}: a background colour behind the pattern, and transparency`}>Backgr.<select disabled><option>None</option></select></label>
        </div>
        </div>
        <div className="mds-rgroup-name">Properties</div>
      </div>
      <div className="mds-rgroup">
        <div className="mds-hrow">
        <div className="mds-rgroup-tools">
          <button type="button" className="mds-tool big" data-testid="he-setorigin" title="Click where the pattern starts (HATCHSETORIGIN)" disabled={solid}
            onClick={() => startCmd("HATCHSETORIGIN")}><Icon name="move" size={24} /><span>Set Origin</span></button>
        </div>
        <div className="mds-rgroup-tools mds-tecol">
          <label className="mds-tefield">Origin
            <select data-testid="he-origin" value="" disabled={solid} onChange={(ev) => { const v = ev.target.value; if (v === "U") change({ origin: null }); else if (v) change({ origin: v }); }}>
              <option value="">Choose…</option>
              {HE.ORIGINS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
              <option value="U">Use Current Origin</option>
            </select>
          </label>
        </div>
        </div>
        <div className="mds-rgroup-name">Origin</div>
      </div>
      <div className="mds-rgroup">
        <div className="mds-hrow">
        <div className="mds-rgroup-tools mds-tecol">
          <button type="button" className="mds-tool" data-testid="he-match" title="Pick a hatch to copy its pattern, scale and angle" onClick={() => startCmd("HATCHEDIT", { match: ids })}><Icon name="matchprop" size={16} /><span>Match Properties</span></button>
          <label className="mds-tefield">Draw order
            <select data-testid="he-order" value="" onChange={(ev) => { if (ev.target.value) order(ev.target.value); }}>
              <option value="">Choose…</option><option value="back">Send to Back</option><option value="front">Bring to Front</option>
            </select>
          </label>
        </div>
        <div className="mds-rgroup-tools mds-tecol">
          <label className="mds-dscheck" title={`${NOT_BUILT}: hatches that follow their boundary when it changes`}><input type="checkbox" disabled /> Associative</label>
          <label className="mds-dscheck" title={`${NOT_BUILT}: annotative scaling`}><input type="checkbox" disabled /> Annotative</label>
        </div>
        </div>
        <div className="mds-rgroup-name">Options</div>
      </div>
      <div className="mds-rgroup">
        <div className="mds-rgroup-tools">
          <button type="button" className="mds-tool big" data-testid="he-close" onClick={() => { ctl.setSelection([]); bump(); }}><Icon name="close-editor" size={24} /><span>Close Hatch Editor</span></button>
        </div>
        <div className="mds-rgroup-name">Close</div>
      </div>
    </div>
  );
}
