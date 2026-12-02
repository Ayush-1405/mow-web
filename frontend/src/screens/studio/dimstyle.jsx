// Mood Design Studio — AutoCAD's Dimension Style Manager (DIMSTYLE): the styles list with a preview, Set Current, New,
// Modify, Override, Compare; the New / Modify / Override dialog with its tabs (Lines, Symbols and Arrows, Text, Fit,
// Primary Units, Alternate Units, Tolerances) and a live preview drawn by the Studio's own renderer, so the preview is
// exactly what the drawing shows.
import React, { useEffect, useRef, useState } from "react";
import * as E from "../../studio/core/entities.js";
import * as DS from "../../studio/core/dimstyles.js";
import { MM_PER_UNIT } from "../../studio/core/dimformat.js";
import { Drawing, createDocument } from "../../studio/core/document.js";
import { defaultInputUnit, formatLength, parseLength, parseNumber } from "../../studio/core/units.js";
import { drawBase } from "../../studio/render/renderer.js";
import { Modal } from "./panels.jsx";
import { applyOfficeStandard } from "../../studio/core/office.js";

const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const same = (a, b) => String(a).toUpperCase() === String(b).toUpperCase();
const OVERRIDES = "<style overrides>";

// ------------------------------------------------------------------------------------------------ preview
/** The sample AutoCAD's preview shows: a shape with a horizontal, a vertical, an angular and a radius dimension. */
function previewDrawing(vars, units, textStyles) {
  const doc = createDocument({ withTemplate: false });
  doc.settings.units = clone(units);
  doc.textStyles = clone(textStyles);
  const H = vars.textHeight > 0 ? vars.textHeight * (vars.scale > 0 ? vars.scale : 1) : 100;
  const u = H;                                   // the sample is drawn in text heights, so every style reads at its size
  const look = DS.dimLook(vars, H);
  let n = 0;
  const add = (e) => { const id = `p${++n}`; doc.entities[id] = { id, layer: doc.layers[0].id, color: null, ...e }; doc.order.push(id); };
  const A = { x: 0, y: 0 }, B = { x: 10 * u, y: 0 }, C = { x: 10 * u, y: 6 * u }, D = { x: 4 * u, y: 6 * u };
  add({ type: "polyline", pts: [A, B, C, D], closed: true });
  add({ type: "circle", c: { x: 6.6 * u, y: 2.6 * u }, r: 1.4 * u });
  add({ type: "dim", kind: "linear", p1: D, p2: C, at: { x: 7 * u, y: 8.4 * u }, rot: 0, ...look });
  add({ type: "dim", kind: "linear", p1: B, p2: C, at: { x: 12.4 * u, y: 3 * u }, rot: Math.PI / 2, ...look });
  add({ type: "dim", kind: "angular", c: A, p1: B, p2: D, at: { x: 2.6 * u * Math.cos(0.5), y: 2.6 * u * Math.sin(0.5) }, rot: 0, ...look });
  add({ type: "dim", kind: "radius", p1: { x: 6.6 * u, y: 2.6 * u }, p2: { x: 6.6 * u + 1.4 * u * Math.SQRT1_2, y: 2.6 * u - 1.4 * u * Math.SQRT1_2 }, at: { x: 9.2 * u, y: -1.6 * u }, rot: 0, ...look });
  return new Drawing(doc);
}
export function DimPreview({ vars, units, textStyles, width = 300, height = 230, testid = "dim-preview" }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let drawing;
    try { drawing = previewDrawing(vars, units, textStyles); } catch { return; }
    let b = null;
    for (const id of drawing.doc.order) { const q = drawing.bbox(id); b = b ? { minX: Math.min(b.minX, q.minX), minY: Math.min(b.minY, q.minY), maxX: Math.max(b.maxX, q.maxX), maxY: Math.max(b.maxY, q.maxY) } : { ...q }; }
    const scale = Math.min((width - 24) / Math.max(1e-9, b.maxX - b.minX), (height - 24) / Math.max(1e-9, b.maxY - b.minY));
    const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
    const view = {
      w: width, h: height, scale,
      toScreen: (p) => ({ x: width / 2 + (p.x - cx) * scale, y: height / 2 - (p.y - cy) * scale }),
      worldRect: () => ({ minX: cx - width / 2 / scale, maxX: cx + width / 2 / scale, minY: cy - height / 2 / scale, maxY: cy + height / 2 / scale }),
    };
    drawBase(canvas, { drawing, view, selection: [], themeName: "light", grid: false, grips: false, axes: false });
  }, [vars, units, textStyles, width, height]);
  return <canvas ref={ref} width={width} height={height} style={{ width, height, border: "1px solid var(--c-border)", background: "#fff", display: "block" }} data-testid={testid} />;
}

// ------------------------------------------------------------------------------------------------ small controls
const COLORS = [["", "ByBlock"], ["#ff0000", "Red"], ["#ffff00", "Yellow"], ["#00ff00", "Green"], ["#00ffff", "Cyan"], ["#0000ff", "Blue"], ["#ff00ff", "Magenta"], ["#ffffff", "White"]];
function ColorSelect({ value, onChange, label, testid, disabled }) {
  const v = value && value !== "byblock" ? value.toLowerCase() : "";
  const known = COLORS.some(([c]) => c === v);
  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
      <select aria-label={label} data-testid={testid} disabled={disabled} value={known ? v : "custom"} onChange={(e) => { if (e.target.value !== "custom") onChange(e.target.value || null); }}>
        {COLORS.map(([c, n]) => <option key={n} value={c}>{n}</option>)}
        {!known && <option value="custom">{v}</option>}
        <option value="custom" disabled={known}>Select Color…</option>
      </select>
      <input type="color" aria-label={`${label}: select colour`} disabled={disabled} value={v || "#000000"} onChange={(e) => onChange(e.target.value)} style={{ width: 26, height: 22, padding: 0, border: 0, background: "none" }} />
    </span>
  );
}
/** A length field: shows the value in the drawing's unit; empty = `emptyText` (automatic). */
function LengthField({ value, onChange, units, label, testid, emptyText, disabled, allowEmpty = true, signed = false }) {
  const inUnit = defaultInputUnit(units.format);
  const text = value === undefined || value === null ? "" : formatLength(signed ? Math.abs(value) : value, units);
  const [t, setT] = useState(text);
  const [bad, setBad] = useState(false);
  useEffect(() => { setT(text); setBad(false); }, [text]);
  const commit = () => {
    if (!String(t).trim()) { if (allowEmpty) { onChange(undefined); setBad(false); } else { setT(text); } return; }
    const r = parseLength(t, inUnit);
    if (r.ok && r.mm >= 0) { onChange(r.mm); setBad(false); } else setBad(true);
  };
  return <input aria-label={label} data-testid={testid} disabled={disabled} value={t} placeholder={emptyText || ""} onChange={(e) => setT(e.target.value)} onBlur={commit}
    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } }} style={{ width: 110, ...(bad ? { borderColor: "var(--c-err)" } : {}) }} title={bad ? "Give a length (for example 2.5, 3\", 1/8\")" : undefined} />;
}
function NumberField({ value, onChange, label, testid, disabled, min = 0, minExclusive = false, max = Infinity }) {
  const text = value === undefined ? "" : String(+(+value).toFixed(6));
  const [t, setT] = useState(text);
  const [bad, setBad] = useState(false);
  useEffect(() => { setT(text); setBad(false); }, [text]);
  const commit = () => { const r = parseNumber(t); if (r.ok && (minExclusive ? r.value > min : r.value >= min) && r.value <= max) { onChange(r.value); setBad(false); } else setBad(true); };
  return <input aria-label={label} data-testid={testid} disabled={disabled} value={t} onChange={(e) => setT(e.target.value)} onBlur={commit}
    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } }} style={{ width: 90, ...(bad ? { borderColor: "var(--c-err)" } : {}) }} />;
}
const Row = ({ label, children, title }) => <label className="mds-dsrow" title={title}><span>{label}</span><span className="mds-dsctl">{children}</span></label>;
const Group = ({ title, children }) => <fieldset className="mds-dsgroup"><legend>{title}</legend>{children}</fieldset>;
const Check = ({ checked, onChange, label, testid, disabled, title }) => (
  <label className="mds-dscheck" title={title}><input type="checkbox" checked={!!checked} disabled={disabled} data-testid={testid} onChange={(e) => onChange(e.target.checked)} /> {label}</label>);
const Radio = ({ name, checked, onChange, label, testid, disabled, title }) => (
  <label className="mds-dscheck" title={title}><input type="radio" name={name} checked={!!checked} disabled={disabled} data-testid={testid} onChange={() => onChange()} /> {label}</label>);
const NOT_BUILT = (what) => `Not built yet: ${what}.`;

// ------------------------------------------------------------------------------------------------ the tabs
function LinesTab({ v, set, units }) {
  const tickish = E.TICK_MARKS.has(v.arrow || "arrow") || E.TICK_MARKS.has(v.arrow2 || v.arrow || "arrow");
  const lt = (k, label, testid, fallback) => (
    <select aria-label={label} data-testid={testid} value={v[k] ?? fallback ?? ""} onChange={(e) => set(k, e.target.value || undefined)}>
      <option value="">ByBlock</option>{E.LINETYPES.map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}
    </select>);
  const lw = (k, label, testid, fallback) => (
    <select aria-label={label} data-testid={testid} value={String(v[k] ?? fallback ?? "")} onChange={(e) => set(k, e.target.value === "" ? undefined : Number(e.target.value))}>
      <option value="">ByBlock</option>{E.LINEWEIGHTS.map((x) => <option key={x} value={String(x)}>{x.toFixed(2)} mm</option>)}
    </select>);
  return <>
    <Group title="Dimension lines">
      <Row label="Color"><ColorSelect value={v.clrd} onChange={(c) => set("clrd", c)} label="Dimension line color" testid="ds-clrd" /></Row>
      <Row label="Linetype">{lt("linetype", "Dimension linetype", "ds-ltype")}</Row>
      <Row label="Lineweight">{lw("lineweight", "Dimension lineweight", "ds-lwd")}</Row>
      <Row label="Extend beyond ticks" title={tickish ? "" : "Only with tick, oblique, integral or no arrowheads, as AutoCAD"}>
        <LengthField value={v.dle ?? 0} onChange={(x) => set("dle", x || undefined)} units={units} label="Extend beyond ticks" testid="ds-dle" disabled={!tickish} /></Row>
      <Row label="Baseline spacing" title={NOT_BUILT("DIMBASELINE")}><input disabled aria-label="Baseline spacing" placeholder="(DIMBASELINE)" style={{ width: 110 }} /></Row>
      <Row label="Suppress"><Check checked={v.sd1} onChange={(c) => set("sd1", c || undefined)} label="Dim line 1" testid="ds-sd1" /> <Check checked={v.sd2} onChange={(c) => set("sd2", c || undefined)} label="Dim line 2" testid="ds-sd2" /></Row>
    </Group>
    <Group title="Extension lines">
      <Row label="Color"><ColorSelect value={v.clre} onChange={(c) => set("clre", c)} label="Extension line color" testid="ds-clre" /></Row>
      <Row label="Linetype ext line 1">{lt("lte1", "Linetype extension line 1", "ds-lte1", v.linetype)}</Row>
      <Row label="Linetype ext line 2">{lt("lte2", "Linetype extension line 2", "ds-lte2", v.linetype)}</Row>
      <Row label="Lineweight">{lw("lwe", "Extension line lineweight", "ds-lwe", v.lineweight)}</Row>
      <Row label="Suppress"><Check checked={v.se1} onChange={(c) => set("se1", c || undefined)} label="Ext line 1" testid="ds-se1" /> <Check checked={v.se2} onChange={(c) => set("se2", c || undefined)} label="Ext line 2" testid="ds-se2" /></Row>
      <Row label="Extend beyond dim lines"><LengthField value={v.exe} onChange={(x) => set("exe", x)} units={units} label="Extend beyond dim lines" testid="ds-exe" emptyText="half the text height" /></Row>
      <Row label="Offset from origin"><LengthField value={v.exo} onChange={(x) => set("exo", x)} units={units} label="Offset from origin" testid="ds-exo" emptyText="a quarter of the text height" /></Row>
      <Row label=""><Check checked={v.fxl !== undefined} onChange={(c) => set("fxl", c ? (v.textHeight > 0 ? v.textHeight : 100) : undefined)} label="Fixed length extension lines" testid="ds-fxlon" /></Row>
      <Row label="Length"><LengthField value={v.fxl} onChange={(x) => set("fxl", x === undefined ? 0 : x)} units={units} label="Fixed length" testid="ds-fxl" disabled={v.fxl === undefined} allowEmpty={false} /></Row>
    </Group>
  </>;
}
function SymbolsTab({ v, set, units }) {
  const arrows = (value, onChange, label, testid) => (
    <select aria-label={label} data-testid={testid} value={value} onChange={(e) => onChange(e.target.value)}>
      {DS.ARROWHEADS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
    </select>);
  const cen = v.cen ?? 0, cenKind = cen > 0 ? "mark" : cen < 0 ? "line" : "none", cenSize = Math.abs(cen) || (v.textHeight > 0 ? v.textHeight : 100) / 2;
  return <>
    <Group title="Arrowheads">
      {/* as AutoCAD: choosing the first arrowhead sets the second to the same */}
      <Row label="First">{arrows(v.arrow || "arrow", (k) => { set("arrow", k === "arrow" ? undefined : k); set("arrow2", undefined); }, "First arrowhead", "ds-blk1")}</Row>
      <Row label="Second">{arrows(v.arrow2 || v.arrow || "arrow", (k) => set("arrow2", k === (v.arrow || "arrow") ? undefined : k), "Second arrowhead", "ds-blk2")}</Row>
      <Row label="Leader" title="New LEADERs keep the Studio's open arrow for now">{arrows(v.ldrArrow || "arrow", (k) => set("ldrArrow", k === "arrow" ? undefined : k), "Leader arrowhead", "ds-ldrblk")}</Row>
      <Row label="Arrow size"><LengthField value={v.arrowSize} onChange={(x) => set("arrowSize", x || undefined)} units={units} label="Arrow size" testid="ds-asz" emptyText="same as the text height" /></Row>
    </Group>
    <Group title="Center marks">
      <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <Radio name="cen" checked={cenKind === "none"} onChange={() => set("cen", undefined)} label="None" testid="ds-cen-none" />
        <Radio name="cen" checked={cenKind === "mark"} onChange={() => set("cen", cenSize)} label="Mark" testid="ds-cen-mark" />
        <Radio name="cen" checked={cenKind === "line"} onChange={() => set("cen", -cenSize)} label="Line" testid="ds-cen-line" />
        <LengthField value={cenKind === "none" ? undefined : Math.abs(cen)} onChange={(x) => set("cen", x ? (cenKind === "line" ? -x : x) : undefined)} units={units} label="Center mark size" testid="ds-cen" disabled={cenKind === "none"} allowEmpty={false} />
      </div>
      <p className="mds-note" style={{ margin: "4px 0 0" }}>Drawn on radius and diameter dimensions whose line is outside the circle, as AutoCAD.</p>
    </Group>
    <Group title="Dimension Break"><Row label="Break size" title={NOT_BUILT("DIMBREAK")}><input disabled aria-label="Break size" placeholder="(DIMBREAK)" style={{ width: 110 }} /></Row></Group>
    <Group title="Arc length symbol"><span className="mds-note" title={NOT_BUILT("DIMARC")}>Arc length dimensions (DIMARC) are not built yet.</span></Group>
    <Group title="Radius jog dimension"><Row label="Jog angle" title={NOT_BUILT("DIMJOGGED")}><input disabled aria-label="Jog angle" placeholder="(DIMJOGGED)" style={{ width: 110 }} /></Row></Group>
    <Group title="Linear jog dimension"><Row label="Jog height factor" title={NOT_BUILT("DIMJOGLINE")}><input disabled aria-label="Jog height factor" placeholder="(DIMJOGLINE)" style={{ width: 110 }} /></Row></Group>
  </>;
}
function TextTab({ v, set, units, textStyles }) {
  const fracOn = v.fmt && (v.fmt.kind === "arch" || v.fmt.kind === "frac");
  const ts = v.textStyle && textStyles.some((s) => same(s.name, v.textStyle)) ? textStyles.find((s) => same(s.name, v.textStyle)).name : "Standard";
  return <>
    <Group title="Text appearance">
      <Row label="Text style"><select aria-label="Dimension text style" data-testid="ds-txsty" value={ts} onChange={(e) => set("textStyle", same(e.target.value, "Standard") ? undefined : e.target.value)}>
        {textStyles.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}</select></Row>
      <Row label="Text color"><ColorSelect value={v.clrt} onChange={(c) => set("clrt", c)} label="Text color" testid="ds-clrt" /></Row>
      <Row label="Fill color">
        <select aria-label="Fill color" data-testid="ds-tfill" value={String(v.tfill ?? 0)} onChange={(e) => set("tfill", Number(e.target.value) || undefined)}>
          <option value="0">None</option><option value="1">Background</option><option value="2">Color…</option></select>
        {v.tfill === 2 && <ColorSelect value={v.tfillc} onChange={(c) => set("tfillc", c)} label="Fill colour" testid="ds-tfillc" />}
      </Row>
      <Row label="Text height"><LengthField value={v.textHeight} onChange={(x) => set("textHeight", x || undefined)} units={units} label="Text height" testid="ds-txt" emptyText="automatic" /></Row>
      <Row label="Fraction height scale" title={fracOn ? "" : "For architectural and fractional units"}><NumberField value={v.tfac ?? 1} onChange={(x) => set("tfac", x === 1 ? undefined : x)} label="Fraction height scale" testid="ds-tfac" disabled={!fracOn} minExclusive max={10} /></Row>
      <Row label=""><Check checked={v.frame} onChange={(c) => set("frame", c || undefined)} label="Draw frame around text" testid="ds-frame" /></Row>
    </Group>
    <Group title="Text placement">
      <Row label="Vertical"><select aria-label="Vertical" data-testid="ds-tad" value={String(v.tad ?? 1)} onChange={(e) => set("tad", Number(e.target.value) === 1 ? undefined : Number(e.target.value))}>
        {DS.TAD.map((n, i) => <option key={n} value={String(i)}>{n}</option>)}</select></Row>
      <Row label="Horizontal"><select aria-label="Horizontal" data-testid="ds-just" value={String(v.just ?? 0)} onChange={(e) => set("just", Number(e.target.value) || undefined)}>
        {DS.JUST.map((n, i) => <option key={n} value={String(i)}>{n}</option>)}</select></Row>
      <Row label="View Direction"><select aria-label="View Direction" data-testid="ds-tdir" value={String(v.tdir ?? 0)} onChange={(e) => set("tdir", Number(e.target.value) || undefined)}>
        <option value="0">Left-to-Right</option><option value="1">Right-to-Left</option></select></Row>
      <Row label="Offset from dim line"><LengthField value={v.gap} onChange={(x) => set("gap", x)} units={units} label="Offset from dim line" testid="ds-gap" emptyText="0.3 × text height" /></Row>
    </Group>
    <Group title="Text alignment">
      {DS.TALIGN.map(([k, n]) => <Radio key={k} name="talign" checked={(v.talign || "aligned") === k} onChange={() => set("talign", k === "aligned" ? undefined : k)} label={n} testid={`ds-talign-${k}`} />)}
    </Group>
  </>;
}
function FitTab({ v, set }) {
  const fit = v.tix ? "tix" : String(v.atfit ?? 3);
  const pick = (k) => { if (k === "tix") { set("tix", true); } else { set("tix", undefined); set("atfit", Number(k) === 3 ? undefined : Number(k)); } };
  return <>
    <Group title="Fit options">
      <p className="mds-note" style={{ margin: "0 0 4px" }}>If there isn&apos;t enough room to place both text and arrows inside extension lines, the first thing to move outside the extension lines is:</p>
      {[["3", "Either text or arrows (best fit)"], ["1", "Arrows"], ["2", "Text"], ["0", "Both text and arrows"], ["tix", "Always keep text between ext lines"]].map(([k, n]) =>
        <Radio key={k} name="fit" checked={fit === k} onChange={() => pick(k)} label={n} testid={`ds-fit-${k}`} />)}
      <Check checked={v.soxd} onChange={(c) => set("soxd", c || undefined)} label="Suppress arrows if they don't fit inside extension lines" testid="ds-soxd" />
    </Group>
    <Group title="Text placement">
      <p className="mds-note" style={{ margin: "0 0 4px" }}>When text is not in the default position, place it:</p>
      {DS.TMOVE.map((n, i) => <Radio key={n} name="tmove" checked={(v.tmove ?? 0) === i} onChange={() => set("tmove", i || undefined)} label={n} testid={`ds-tmove-${i}`} />)}
    </Group>
    <Group title="Scale for dimension features">
      <Check checked={false} disabled onChange={() => {}} label="Annotative" title={NOT_BUILT("annotative scaling")} />
      <Radio name="dimscale" checked={false} disabled onChange={() => {}} label="Scale dimensions to layout" title={NOT_BUILT("scaling dimensions to the paper viewport (DIMSCALE 0)")} />
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <Radio name="dimscale" checked onChange={() => {}} label="Use overall scale of:" />
        <NumberField value={v.scale ?? 1} onChange={(x) => set("scale", x === 1 ? undefined : x)} label="Use overall scale of" testid="ds-dimscale" minExclusive />
      </div>
    </Group>
    <Group title="Fine tuning">
      <Check checked={v.upt} onChange={(c) => set("upt", c || undefined)} label="Place text manually" testid="ds-upt" />
      <Check checked={v.tofl} onChange={(c) => set("tofl", c || undefined)} label="Draw dim line between ext lines" testid="ds-tofl" />
    </Group>
  </>;
}
const DEC_UNIT = (units) => (MM_PER_UNIT[units.format] ? units.format : "mm");
const MARK = { mm: "", cm: " cm", m: " m", in: "\"", ft: "'" };
function newFmt(kind, units, old) {
  const unit = old?.unit || DEC_UNIT(units), keep = { ...(old?.lfac ? { lfac: old.lfac } : {}), ...(old?.prefix ? { prefix: old.prefix } : {}), ...(old?.suffix ? { suffix: old.suffix } : {}), ...(old?.dsep ? { dsep: old.dsep } : {}) };
  if (kind === "dec") return { kind, unit, prec: Math.max(0, Math.min(8, units.precision | 0)), trim: true, rnd: 0, mark: MARK[unit], ...keep };
  if (kind === "sci") return { kind, unit, prec: 2, trim: false, rnd: 0, ...keep };
  if (kind === "eng") return { kind, prec: 2, rnd: 0, sep: "-", zeroFt: false, ...keep };
  if (kind === "arch") return { kind, den: old?.den || 16, rnd: 0, sep: "-", zeroFt: false, ...(old?.stack ? { stack: true } : {}), ...keep };
  return { kind: "frac", den: old?.den || 16, rnd: 0, ...(old?.stack ? { stack: true } : {}), ...keep };
}
function UnitsTab({ v, set, units }) {
  const f = v.fmt || null;
  const setF = (patch) => {
    const next = { ...f, ...patch };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    set("fmt", next);
  };
  const decLike = f && (f.kind === "dec" || f.kind === "sci" || f.kind === "eng"), fracLike = f && (f.kind === "arch" || f.kind === "frac");
  const roundUnit = f ? (f.kind === "dec" || f.kind === "sci" ? MM_PER_UNIT[f.unit] : 25.4) : 1;
  const af = v.afmt || null;
  const setA = (patch) => { const next = { ...(af || { kind: "deg", prec: 0 }), ...patch }; for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k]; set("afmt", next); };
  return <>
    <Group title="Linear dimensions">
      <Row label="Unit format"><select aria-label="Unit format" data-testid="ds-lunit" value={f ? f.kind : ""} onChange={(e) => set("fmt", e.target.value ? newFmt(e.target.value, units, f) : undefined)}>
        <option value="">As the drawing units (Format › Units)</option>
        <option value="sci">Scientific</option><option value="dec">Decimal</option><option value="eng">Engineering</option>
        <option value="arch">Architectural</option><option value="frac">Fractional</option></select></Row>
      {f && (f.kind === "dec" || f.kind === "sci") && <Row label="Measured in" title="The Studio stores millimetres; the value is written in this unit">
        <select aria-label="Dimension unit" data-testid="ds-dunit" value={f.unit} onChange={(e) => setF({ unit: e.target.value, ...(f.kind === "dec" ? { mark: MARK[e.target.value] } : {}) })}>
          {Object.keys(MM_PER_UNIT).map((x) => <option key={x}>{x}</option>)}</select></Row>}
      <Row label="Precision"><select aria-label="Precision" data-testid="ds-dec" disabled={!f} value={f ? String(fracLike ? f.den : f.prec) : ""} onChange={(e) => setF(fracLike ? { den: Number(e.target.value) } : { prec: Number(e.target.value) })}>
        {!f && <option value="">as the drawing units</option>}
        {fracLike ? [1, 2, 4, 8, 16, 32, 64].map((d) => <option key={d} value={String(d)}>{d === 1 ? (f.kind === "arch" ? "0'-0\"" : "0\"") : (f.kind === "arch" ? `0'-0 1/${d}"` : `0 1/${d}"`)}</option>)
          : [0, 1, 2, 3, 4, 5, 6, 7, 8].map((p) => <option key={p} value={String(p)}>{p ? `0.${"0".repeat(p)}` : "0"}</option>)}</select></Row>
      <Row label="Fraction format"><select aria-label="Fraction format" data-testid="ds-frac" disabled={!fracLike} value={f?.stack ? "0" : f?.diag ? "1" : "2"} onChange={(e) => setF({ stack: e.target.value === "0" ? true : undefined, diag: e.target.value === "1" ? true : undefined })}>
        <option value="0">Horizontal</option><option value="1">Diagonal</option><option value="2">Not Stacked</option></select></Row>
      <Row label="Decimal separator"><select aria-label="Decimal separator" data-testid="ds-dsep" disabled={!decLike} value={f?.dsep ?? "."} onChange={(e) => setF({ dsep: e.target.value === "." ? undefined : e.target.value })}>
        <option value=".">&apos;.&apos; (Period)</option><option value=",">&apos;,&apos; (Comma)</option><option value=" ">&apos; &apos; (Space)</option></select></Row>
      <Row label="Round off"><LengthField value={f ? (f.rnd || 0) * roundUnit : undefined} onChange={(x) => setF({ rnd: (x || 0) / roundUnit })} units={units} label="Round off" testid="ds-rnd" disabled={!f} emptyText="0" /></Row>
      <Row label="Prefix"><input aria-label="Prefix" data-testid="ds-prefix" disabled={!f} value={f?.prefix || ""} maxLength={40} onChange={(e) => setF({ prefix: e.target.value || undefined })} style={{ width: 110 }} /></Row>
      <Row label="Suffix"><input aria-label="Suffix" data-testid="ds-suffix" disabled={!f} value={f?.suffix || ""} maxLength={40} onChange={(e) => setF({ suffix: e.target.value || undefined })} style={{ width: 110 }} /></Row>
      <div className="mds-dssub">Measurement scale</div>
      <Row label="Scale factor"><NumberField value={f?.lfac ?? 1} onChange={(x) => setF({ lfac: x === 1 ? undefined : x })} label="Scale factor" testid="ds-lfac" disabled={!f} minExclusive /></Row>
      <Row label=""><Check checked={false} disabled onChange={() => {}} label="Apply to layout dimensions only" title={NOT_BUILT("layout-only measurement scale")} /></Row>
      <div className="mds-dssub">Zero suppression</div>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        <Check checked={f?.zLead} disabled={!decLike} onChange={(c) => setF({ zLead: c || undefined })} label="Leading" testid="ds-zlead" />
        <Check checked={f?.trim} disabled={!f || !(f.kind === "dec" || f.kind === "sci" || f.kind === "eng")} onChange={(c) => setF({ trim: c || undefined })} label="Trailing" testid="ds-ztrail" />
        <Check checked={f && (f.kind === "arch" || f.kind === "eng") && !f.zeroFt} disabled={!f || !(f.kind === "arch" || f.kind === "eng")} onChange={(c) => setF({ zeroFt: c ? undefined : true })} label="0 feet" testid="ds-z0ft" />
        <Check checked={f?.z0in} disabled={!f || !(f.kind === "arch" || f.kind === "eng")} onChange={(c) => setF({ z0in: c || undefined })} label="0 inches" testid="ds-z0in" />
      </div>
    </Group>
    <Group title="Angular dimensions">
      <Row label="Units format"><select aria-label="Angular units format" data-testid="ds-aunit" value={af ? af.kind : ""} onChange={(e) => set("afmt", e.target.value ? { kind: e.target.value, prec: af?.prec ?? 0 } : undefined)}>
        <option value="">As the drawing units</option><option value="deg">Decimal Degrees</option><option value="dms">Degrees Minutes Seconds</option>
        <option value="grad">Gradians</option><option value="rad">Radians</option></select></Row>
      <Row label="Precision"><select aria-label="Angular precision" data-testid="ds-adec" disabled={!af} value={String(af?.prec ?? 0)} onChange={(e) => setA({ prec: Number(e.target.value) })}>
        {(af?.kind === "dms" ? [[0, "0d"], [1, "0d00'"], [2, "0d00'00\""], [3, "0d00'00.0\""], [4, "0d00'00.00\""]] : [0, 1, 2, 3, 4, 5, 6, 7, 8].map((p) => [p, p ? `0.${"0".repeat(p)}` : "0"])).map(([p, n]) => <option key={p} value={String(p)}>{n}</option>)}</select></Row>
      <div style={{ display: "flex", gap: 14 }}>
        <Check checked={af?.zLead} disabled={!af} onChange={(c) => setA({ zLead: c || undefined })} label="Leading" testid="ds-azlead" />
        <Check checked={af?.zTrail} disabled={!af} onChange={(c) => setA({ zTrail: c || undefined })} label="Trailing" testid="ds-aztrail" />
      </div>
    </Group>
  </>;
}
/** mm per unit the primary value is written in (a decimal unit, or inches for feet-inches, engineering and fractions). */
const shownMmOf = (v, units) => (v.fmt ? (v.fmt.kind === "dec" || v.fmt.kind === "sci" ? MM_PER_UNIT[v.fmt.unit] : 25.4)
  : units.format === "ftin" ? 25.4 : MM_PER_UNIT[units.format] || 1);
const DECIMALS = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((p) => [p, p ? `0.${"0".repeat(p)}` : "0"]);
const ALT_KINDS = [["sci", "Scientific"], ["dec", "Decimal"], ["eng", "Engineering"], ["archs", "Architectural Stacked"], ["fracs", "Fractional Stacked"],
  ["arch", "Architectural"], ["frac", "Fractional"]];
/** The alternate units AutoCAD starts with: inches beside a metric drawing, millimetres beside an imperial one. */
function defaultAlt(v, units) {
  const mm = shownMmOf(v, units), metric = !(mm === 25.4 || mm === 304.8);
  return metric ? { f: mm / 25.4, fmt: { kind: "dec", prec: 2 } } : { f: mm, fmt: { kind: "dec", prec: 0 } };
}
function AltTab({ v, set, units }) {
  const a = v.alt || null;             // switched off: kept (off: true) with its settings, as AutoCAD keeps DIMALTF … with DIMALT 0
  const f = a?.fmt || null;
  const setA = (patch) => { const next = { ...a, ...patch }; for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k]; set("alt", next); };
  const setF = (patch) => { const next = { ...f, ...patch }; for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k]; setA({ fmt: next }); };
  const kindKey = f ? (f.stack && (f.kind === "arch" || f.kind === "frac") ? `${f.kind}s` : f.kind) : "dec";
  const pickKind = (k) => {
    const stackedKind = k === "archs" || k === "fracs", kind = stackedKind ? k.slice(0, -1) : k;
    const fracKind = kind === "arch" || kind === "frac";
    setF({ kind, ...(fracKind ? { den: f?.den || 16, prec: undefined, stack: stackedKind || undefined } : { prec: f?.prec ?? 2, den: undefined, stack: undefined }),
      sep: kind === "arch" || kind === "eng" ? "-" : undefined });
  };
  const fracLike = f && (f.kind === "arch" || f.kind === "frac"), feet = f && (f.kind === "arch" || f.kind === "eng");
  const off = !a || !!a.off;
  return <>
    <Check checked={!off} onChange={(c) => set("alt", a ? { ...a, off: c ? undefined : true } : c ? defaultAlt(v, units) : undefined)} label="Display alternate units" testid="ds-alt" />
    <Group title="Alternate units">
      <Row label="Unit format"><select aria-label="Alternate unit format" data-testid="ds-altu" disabled={off} value={kindKey} onChange={(e) => pickKind(e.target.value)}>
        {ALT_KINDS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Row>
      <Row label="Precision"><select aria-label="Alternate precision" data-testid="ds-altd" disabled={off} value={String(fracLike ? f.den : f?.prec ?? 2)} onChange={(e) => setF(fracLike ? { den: Number(e.target.value) } : { prec: Number(e.target.value) })}>
        {fracLike ? [1, 2, 4, 8, 16, 32, 64].map((d) => <option key={d} value={String(d)}>{d === 1 ? "0\"" : `0 1/${d}"`}</option>)
          : DECIMALS.map(([p, n]) => <option key={p} value={String(p)}>{n}</option>)}</select></Row>
      <Row label="Multiplier for alt units" title="The alternate value is the primary value times this (DIMALTF)">
        <NumberField value={a?.f ?? defaultAlt(v, units).f} onChange={(x) => setA({ f: x })} label="Multiplier for alt units" testid="ds-altf" disabled={off} minExclusive /></Row>
      <Row label="Round distances to"><NumberField value={f?.rnd ?? 0} onChange={(x) => setF({ rnd: x || undefined })} label="Round distances to" testid="ds-altrnd" disabled={off} /></Row>
      <Row label="Prefix"><input aria-label="Alternate prefix" data-testid="ds-altprefix" disabled={off} value={f?.prefix || ""} maxLength={40} onChange={(e) => setF({ prefix: e.target.value || undefined })} style={{ width: 110 }} /></Row>
      <Row label="Suffix"><input aria-label="Alternate suffix" data-testid="ds-altsuffix" disabled={off} value={f?.suffix || ""} maxLength={40} onChange={(e) => setF({ suffix: e.target.value || undefined })} style={{ width: 110 }} /></Row>
    </Group>
    <Group title="Zero suppression">
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        <Check checked={f?.zLead} disabled={off || fracLike} onChange={(c) => setF({ zLead: c || undefined })} label="Leading" testid="ds-altzlead" />
        <Check checked={f?.trim} disabled={off || fracLike} onChange={(c) => setF({ trim: c || undefined })} label="Trailing" testid="ds-altztrail" />
        <Check checked={feet && !f.zeroFt} disabled={off || !feet} onChange={(c) => setF({ zeroFt: c ? undefined : true })} label="0 feet" testid="ds-altz0ft" />
        <Check checked={f?.z0in} disabled={off || !feet} onChange={(c) => setF({ z0in: c || undefined })} label="0 inches" testid="ds-altz0in" />
      </div>
    </Group>
    <Group title="Placement">
      <Radio name="altpos" checked={!a?.below} disabled={off} onChange={() => setA({ below: undefined })} label="After primary value" testid="ds-alt-after" />
      <Radio name="altpos" checked={!!a?.below} disabled={off} onChange={() => setA({ below: true })} label="Below primary value" testid="ds-alt-below" />
    </Group>
  </>;
}
const TOL_METHOD_LIST = [["", "None"], ["sym", "Symmetrical"], ["dev", "Deviation"], ["lim", "Limits"], ["basic", "Basic"]];
function TolTab({ v, set, units }) {
  const t = v.tol || null;             // None / Basic keep the values (off: true), as AutoCAD keeps DIMTP / DIMTM
  const method = t && !t.off ? t.m : v.frame ? "basic" : "";
  const kind = v.fmt?.kind || (units.format === "ftin" ? "arch" : "dec");
  const fracLike = kind === "arch" || kind === "frac", feet = kind === "arch" || kind === "eng";
  const setT = (patch) => { const next = { ...t, ...patch }; for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k]; set("tol", next); };
  const pick = (m) => {
    if (!m || m === "basic") { if (t) set("tol", { ...t, off: true }); set("frame", m === "basic" ? true : undefined); return; }
    const prec = t?.prec ?? (fracLike ? 4 : Math.max(0, Math.min(8, v.fmt?.prec ?? units.precision ?? 2)));
    const { m: _m, off: _o, ...rest } = t || {};
    set("tol", { ...rest, m, up: t?.up ?? 0, lo: m === "sym" ? t?.up ?? 0 : t?.lo ?? 0, prec });
    if (method === "basic") set("frame", undefined);
  };
  const off = !t || !!t.off;
  const altOn = !!v.alt && !v.alt.off;
  const precList = fracLike ? [0, 1, 2, 3, 4, 5, 6].map((p) => [p, p ? `1/${2 ** p}` : "0\""]) : DECIMALS;
  return <>
    <Group title="Tolerance format">
      <Row label="Method"><select aria-label="Tolerance method" data-testid="ds-tolm" value={method} onChange={(e) => pick(e.target.value)}>
        {TOL_METHOD_LIST.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Row>
      <Row label="Precision"><select aria-label="Tolerance precision" data-testid="ds-tdec" disabled={off} value={String(t?.prec ?? 2)} onChange={(e) => setT({ prec: Number(e.target.value) })}>
        {precList.map(([p, n]) => <option key={p} value={String(p)}>{n}</option>)}</select></Row>
      <Row label="Upper value" title="DIMTP, in the unit the value is written in">
        <NumberField value={t?.up ?? 0} onChange={(x) => setT({ up: x, ...(t?.m === "sym" ? { lo: x } : {}) })} label="Upper value" testid="ds-tp" disabled={off} min={-1e9} /></Row>
      <Row label="Lower value" title="DIMTM: written with a minus sign (a negative value is written with a plus)">
        <NumberField value={t?.m === "sym" ? t.up : t?.lo ?? 0} onChange={(x) => setT({ lo: x })} label="Lower value" testid="ds-tm" disabled={off || t?.m === "sym"} min={-1e9} /></Row>
      <Row label="Scaling for height" title="DIMTFAC: the height of the tolerance against the value (the same setting as the fraction height scale)">
        <NumberField value={v.tfac ?? 1} onChange={(x) => set("tfac", x === 1 ? undefined : x)} label="Scaling for height" testid="ds-tfac2" disabled={off} minExclusive max={10} /></Row>
      <Row label="Vertical position"><select aria-label="Vertical position" data-testid="ds-tolj" disabled={off} value={String(t?.j ?? 1)} onChange={(e) => setT({ j: Number(e.target.value) === 1 ? undefined : Number(e.target.value) })}>
        <option value="2">Top</option><option value="1">Middle</option><option value="0">Bottom</option></select></Row>
    </Group>
    <Group title="Tolerance alignment">
      <Radio name="taln" checked={(t?.aln ?? 0) === 0} disabled={off} onChange={() => setT({ aln: undefined })} label="Align decimal separators" testid="ds-taln-0" />
      <Radio name="taln" checked={t?.aln === 1} disabled={off} onChange={() => setT({ aln: 1 })} label="Align operational symbols" testid="ds-taln-1" />
    </Group>
    <Group title="Zero suppression">
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        <Check checked={t?.zLead} disabled={off || fracLike} onChange={(c) => setT({ zLead: c || undefined })} label="Leading" testid="ds-tzlead" />
        <Check checked={t?.trim} disabled={off || fracLike} onChange={(c) => setT({ trim: c || undefined })} label="Trailing" testid="ds-tztrail" />
        <Check checked={t && feet && !t.zeroFt} disabled={off || !feet} onChange={(c) => setT({ zeroFt: c ? undefined : true })} label="0 feet" testid="ds-tz0ft" />
        <Check checked={t?.z0in} disabled={off || !feet} onChange={(c) => setT({ z0in: c || undefined })} label="0 inches" testid="ds-tz0in" />
      </div>
    </Group>
    <Group title="Alternate unit tolerance">
      <Row label="Precision"><select aria-label="Alternate tolerance precision" data-testid="ds-alttd" disabled={off || !altOn} value={String(t?.altPrec ?? 2)} onChange={(e) => setT({ altPrec: Number(e.target.value) })}>
        {DECIMALS.map(([p, n]) => <option key={p} value={String(p)}>{n}</option>)}</select></Row>
      <div style={{ display: "flex", gap: 14 }}>
        <Check checked={t?.altZLead} disabled={off || !altOn} onChange={(c) => setT({ altZLead: c || undefined })} label="Leading" testid="ds-alttzlead" />
        <Check checked={t?.altTrim} disabled={off || !altOn} onChange={(c) => setT({ altTrim: c || undefined })} label="Trailing" testid="ds-alttztrail" />
      </div>
    </Group>
  </>;
}
const TABS = [["lines", "Lines"], ["symbols", "Symbols and Arrows"], ["text", "Text"], ["fit", "Fit"], ["units", "Primary Units"], ["alt", "Alternate Units"], ["tol", "Tolerances"]];

/** New / Modify / Override (AutoCAD's dialog of the same names). onOk(vars). */
export function DimStyleEditor({ title, initial, units, textStyles, onOk, onCancel, tab0 = "lines" }) {
  const [v, setV] = useState(() => clone(initial));
  const [tab, setTab] = useState(tab0);
  const set = (k, x) => setV((o) => { const n = { ...o }; if (x === undefined || x === null && !["clrd", "clre", "clrt", "tfillc"].includes(k)) delete n[k]; else n[k] = x; return DS.cleanVars(n); });
  const props = { v, set, units, textStyles };
  return (
    <Modal title={title} size="wide" onClose={onCancel}
      foot={<><span style={{ flex: 1 }} /><button type="button" className="mds-btn" onClick={onCancel}>Cancel</button><button type="button" className="mds-btn primary" data-testid="ds-ok" onClick={() => onOk(DS.cleanVars(v))}>OK</button></>}>
      <div className="mds-dstabs" role="tablist">
        {TABS.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`mds-dstab${tab === k ? " on" : ""}`} data-testid={`ds-tab-${k}`} onClick={() => setTab(k)}>{n}</button>)}
      </div>
      <div className="mds-dsbody">
        <div className="mds-dspage" data-testid={`ds-page-${tab}`}>
          {tab === "lines" && <LinesTab {...props} />}
          {tab === "symbols" && <SymbolsTab {...props} />}
          {tab === "text" && <TextTab {...props} />}
          {tab === "fit" && <FitTab {...props} />}
          {tab === "units" && <UnitsTab {...props} />}
          {tab === "alt" && <AltTab {...props} />}
          {tab === "tol" && <TolTab {...props} />}
        </div>
        <div><DimPreview vars={v} units={units} textStyles={textStyles} /></div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------------------------------------ Create New Dimension Style
function CreateNew({ doc, from0, onContinue, onCancel }) {
  const list = DS.stylesOf(doc);
  const [from, setFrom] = useState(from0);
  const [name, setName] = useState(() => { let n = `Copy of ${from0}`, i = 2; while (list.some((s) => same(s.name, n))) n = `Copy (${i++}) of ${from0}`; return n; });
  const err = DS.styleNameError(name, list);
  return (
    <Modal title="Create New Dimension Style" size="narrow" onClose={onCancel}
      foot={<><span style={{ flex: 1 }} /><button type="button" className="mds-btn" onClick={onCancel}>Cancel</button>
        <button type="button" className="mds-btn primary" data-testid="ds-continue" disabled={!!err} onClick={() => onContinue(name.trim(), from)}>Continue</button></>}>
      <Row label="New Style Name:"><input aria-label="New Style Name" data-testid="ds-newname" value={name} autoFocus onChange={(e) => setName(e.target.value)} style={{ width: 220 }} /></Row>
      <Row label="Start With:"><select aria-label="Start With" data-testid="ds-startwith" value={from} onChange={(e) => setFrom(e.target.value)}>{list.map((s) => <option key={s.name}>{s.name}</option>)}</select></Row>
      <Row label=""><Check checked={false} disabled onChange={() => {}} label="Annotative" title={NOT_BUILT("annotative scaling")} /></Row>
      <Row label="Use for:" title={NOT_BUILT("sub-styles for one kind of dimension")}><select aria-label="Use for" disabled value="all"><option value="all">All dimensions</option></select></Row>
      {err && name.trim() && <div className="mds-perr">{err}</div>}
    </Modal>
  );
}

// ------------------------------------------------------------------------------------------------ Compare
function Compare({ doc, a0, onClose }) {
  const list = DS.stylesOf(doc);
  const [a, setA] = useState(a0);
  const [b, setB] = useState("");
  const vars = (n) => (n === OVERRIDES ? DS.currentVars(doc) : DS.savedVars(doc, n));
  const rows = DS.compareStyles(vars(a) || {}, b ? vars(b) || {} : null);
  const names = [...list.map((s) => s.name), ...(DS.hasOverrides(doc) ? [OVERRIDES] : [])];
  const copy = () => { try { navigator.clipboard?.writeText(rows.map((r) => [r.description, r.variable, r.a, ...(b ? [r.b] : [])].join("\t")).join("\n")); } catch { /* no clipboard */ } };
  return (
    <Modal title="Compare Dimension Styles" onClose={onClose} foot={<><button type="button" className="mds-btn" onClick={copy}>Copy to clipboard</button><span style={{ flex: 1 }} /><button type="button" className="mds-btn primary" onClick={onClose}>Close</button></>}>
      <Row label="Compare:"><select aria-label="Compare" data-testid="ds-cmp-a" value={a} onChange={(e) => setA(e.target.value)}>{names.map((n) => <option key={n}>{n}</option>)}</select></Row>
      <Row label="With:"><select aria-label="With" data-testid="ds-cmp-b" value={b} onChange={(e) => setB(e.target.value)}><option value="">&lt;none&gt;</option>{names.map((n) => <option key={n}>{n}</option>)}</select></Row>
      <p className="mds-note" data-testid="ds-cmp-count">{b ? (rows.length ? `The Studio found ${rows.length} difference${rows.length === 1 ? "" : "s"}:` : "The Studio found no differences.") : `All properties of ${a}:`}</p>
      <div style={{ maxHeight: 320, overflow: "auto" }}>
        <table className="mds-table" data-testid="ds-cmp-table"><thead><tr><th>Description</th><th>Variable</th><th>{a}</th>{b && <th>{b}</th>}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.variable}><td>{r.description}</td><td>{r.variable}</td><td>{r.a}</td>{b && <td>{r.b}</td>}</tr>)}</tbody></table>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------------------------------------ the manager
export function DimStyleManager({ ctl, onClose }) {
  const d = ctl.drawing;
  const [, setRev] = useState(0);
  const refresh = () => setRev((r) => r + 1);
  const doc = d.doc;
  const units = doc.settings.units;
  const textStyles = doc.textStyles || [];
  const cur = DS.currentName(doc);
  const ov = DS.hasOverrides(doc);
  const [listMode, setListMode] = useState("all");
  const [sel, setSel] = useState(cur);
  const [sub, setSub] = useState(null);           // { kind: "new" | "modify" | "override" | "compare" | "create", ... }
  const [menu, setMenu] = useState(null);         // right-click: { x, y, name }
  const [renaming, setRenaming] = useState(null);
  const [err, setErr] = useState(null);
  const ro = !!ctl.readOnly;
  const styles = listMode === "used" ? DS.stylesInUse(doc) : DS.stylesOf(doc);
  const selName = sel === OVERRIDES ? cur : (DS.findStyle(doc, sel)?.name || cur);
  const selVars = sel === OVERRIDES ? DS.currentVars(doc) : DS.savedVars(doc, selName) || {};
  const run = (f) => { try { setErr(null); f(); refresh(); ctl.bump?.(); } catch (e) { setErr(e.message); } };
  const log = (m) => ctl.engine?.log?.(m);
  const description = sel === OVERRIDES ? `${cur} + ${DS.describeOverrides(doc).join(", ")}` : selName;

  if (sub?.kind === "create") {
    return <CreateNew doc={doc} from0={selName} onCancel={() => setSub(null)}
      onContinue={(name, from) => setSub({ kind: "new", name, vars: same(from, cur) ? DS.currentVars(doc) : DS.savedVars(doc, from) })} />;
  }
  if (sub?.kind === "new" || sub?.kind === "modify" || sub?.kind === "override") {
    const title = sub.kind === "new" ? `New Dimension Style: ${sub.name}` : sub.kind === "modify" ? `Modify Dimension Style: ${sub.name}` : `Override Current Style: ${cur}`;
    return <DimStyleEditor title={title} initial={sub.vars} units={units} textStyles={textStyles} onCancel={() => setSub(null)}
      onOk={(vars) => run(() => {
        if (sub.kind === "new") { DS.createStyle(d, sub.name, null, vars); setSel(sub.name); log(`Dimension style ${sub.name} created.`); }
        else if (sub.kind === "modify") { const n = DS.modifyStyle(d, sub.name, vars); log(`Dimension style ${sub.name} modified${n ? `: ${n} dimension${n === 1 ? "" : "s"} updated` : ""}.`); }
        else { DS.setOverrides(d, vars); setSel(DS.hasOverrides(d.doc) ? OVERRIDES : cur); log(`Dimension style overrides set on ${cur}.`); }
        setSub(null);
      })} />;
  }
  if (sub?.kind === "compare") return <Compare doc={doc} a0={sel} onClose={() => setSub(null)} />;

  const items = [];
  for (const s of styles) {
    items.push({ name: s.name, label: s.name, current: same(s.name, cur) });
    if (same(s.name, cur) && ov) items.push({ name: OVERRIDES, label: OVERRIDES, child: true });
  }
  const menuFor = (name) => (name === OVERRIDES
    ? [["Save to current style", () => run(() => { DS.saveOverrides(d); setSel(cur); log(`Overrides saved into ${cur}.`); })],
      ["Delete", () => run(() => { DS.setCurrent(d, cur); setSel(cur); })]]
    : [["Set current", () => run(() => { DS.setCurrent(d, name); log(`Current dimension style: ${name}.`); })],
      ["Rename", () => setRenaming({ from: name, to: name })],
      ["Delete", () => run(() => { DS.deleteStyle(d, name); setSel(cur); log(`Dimension style ${name} deleted.`); })]]);
  return (
    <Modal title="Dimension Style Manager" size="wide" onClose={onClose}
      foot={<>{!ro && <button type="button" className="mds-btn" data-testid="ds-office" title="The office look (dashed 0.13 mm lines, dots, 3&quot; text, inches with stacked ½) for the current style, its layers and text styles; every dimension takes it"
        onClick={() => run(() => {
          const r = applyOfficeStandard(d, { restyleDims: true });
          log(`Office standard: dimension style set${r.layersAdded.length ? `, layers added: ${r.layersAdded.join(", ")}` : ""}${r.stylesAdded.length ? `, text styles added: ${r.stylesAdded.join(", ")}` : ""}${r.dimsChanged ? `, ${r.dimsChanged} dimension${r.dimsChanged === 1 ? "" : "s"} restyled` : ""}.`);
        })}>Use office standard</button>}
        <span style={{ flex: 1 }} /><button type="button" className="mds-btn primary" data-testid="ds-close" onClick={onClose}>Close</button></>}>
      <div className="mds-note" style={{ marginBottom: 6 }}>Current dimstyle: <strong data-testid="ds-current">{cur}</strong></div>
      {err && <div className="mds-perr" data-testid="ds-error">{err}</div>}
      <div className="mds-dsm">
        <div className="mds-dsm-left">
          <div className="mds-note">Styles:</div>
          <div className="mds-dslist" role="listbox" aria-label="Styles" data-testid="ds-list" tabIndex={0}
            onKeyDown={(e) => { if (e.key === "Delete" && sel !== OVERRIDES && !ro) run(() => { DS.deleteStyle(d, sel); setSel(cur); }); if (e.key === "F2" && sel !== OVERRIDES && !ro) setRenaming({ from: sel, to: sel }); }}>
            {items.map((it) => (renaming && renaming.from === it.name
              ? <input key={it.name} autoFocus aria-label="Rename style" data-testid="ds-rename" value={renaming.to} onChange={(e) => setRenaming({ ...renaming, to: e.target.value })}
                onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") run(() => { DS.renameStyle(d, renaming.from, renaming.to); setSel(renaming.to.trim()); setRenaming(null); }); if (e.key === "Escape") setRenaming(null); }}
                onBlur={() => setRenaming(null)} />
              : <div key={it.name} role="option" aria-selected={sel === it.name} data-testid={`ds-item-${it.name}`}
                className={`mds-dsitem${sel === it.name ? " sel" : ""}${it.child ? " child" : ""}`}
                onClick={() => setSel(it.name)} onDoubleClick={() => { if (!ro && !it.child) run(() => DS.setCurrent(d, it.name)); }}
                onContextMenu={(e) => { e.preventDefault(); setSel(it.name); if (!ro) setMenu({ x: e.clientX, y: e.clientY, name: it.name }); }}>
                {it.current ? "▸ " : ""}{it.label}</div>))}
          </div>
          <div className="mds-note" style={{ marginTop: 8 }}>List:</div>
          <select aria-label="List" data-testid="ds-listmode" value={listMode} onChange={(e) => setListMode(e.target.value)} style={{ width: "100%" }}>
            <option value="all">All styles</option><option value="used">Styles in use</option></select>
        </div>
        <div className="mds-dsm-mid">
          <div className="mds-note">Preview of: <strong data-testid="ds-preview-of">{sel === OVERRIDES ? OVERRIDES : selName}</strong></div>
          <DimPreview vars={selVars} units={units} textStyles={textStyles} width={340} height={250} />
          <div className="mds-note" style={{ marginTop: 6 }}>Description</div>
          <div className="mds-dsdesc" data-testid="ds-desc">{description}</div>
        </div>
        <div className="mds-dsm-right">
          <button type="button" className="mds-btn" data-testid="ds-setcurrent" disabled={ro || sel === OVERRIDES || same(selName, cur) && !ov} onClick={() => run(() => { DS.setCurrent(d, selName); log(`Current dimension style: ${selName}.`); })}>Set Current</button>
          <button type="button" className="mds-btn" data-testid="ds-new" disabled={ro} onClick={() => setSub({ kind: "create" })}>New...</button>
          <button type="button" className="mds-btn" data-testid="ds-modify" disabled={ro || sel === OVERRIDES} onClick={() => setSub({ kind: "modify", name: selName, vars: DS.savedVars(doc, selName) })}>Modify...</button>
          <button type="button" className="mds-btn" data-testid="ds-override" disabled={ro || !same(selName, cur)} title="Changes the current settings only; the saved style stays" onClick={() => setSub({ kind: "override", vars: DS.currentVars(doc) })}>Override...</button>
          <button type="button" className="mds-btn" data-testid="ds-compare" onClick={() => setSub({ kind: "compare" })}>Compare...</button>
        </div>
      </div>
      {menu && (
        <div className="mds-ctx" style={{ left: Math.min(menu.x, window.innerWidth - 210), top: Math.min(menu.y, window.innerHeight - 120) }} onMouseLeave={() => setMenu(null)} data-testid="ds-menu">
          {menuFor(menu.name).map(([label, f]) => <button key={label} type="button" className="mds-mi" onClick={() => { setMenu(null); f(); }}>{label}</button>)}
        </div>)}
    </Modal>
  );
}

/** The current dimension style as a ribbon / toolbar drop-down (AutoCAD's Annotate › Dimensions panel). */
export function DimStyleSelect({ ctl, bump, testid = "dimstyle-select" }) {
  const doc = ctl.drawing.doc;
  const list = DS.stylesOf(doc);
  const cur = DS.currentName(doc);
  return (
    <select aria-label="Dimension style" title="Dimension style" data-testid={testid} disabled={!!ctl.readOnly} value={cur} className="mds-rselect"
      onChange={(e) => { try { DS.setCurrent(ctl.drawing, e.target.value); } catch { /* the list is the drawing's */ } bump?.(); }}>
      {list.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
    </select>
  );
}
