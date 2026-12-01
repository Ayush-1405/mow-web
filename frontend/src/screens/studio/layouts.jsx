// Mood Design Studio — paper layouts on the screen: the Model / layout tabs, the page setup panel (paper, plot style,
// title block, viewports and their scales) and the Plot / Publish dialogs that write the vector PDF.
import React, { useState } from "react";
import * as L from "../../studio/core/layout.js";
import { defaultInputUnit, formatLength, parseLength } from "../../studio/core/units.js";
import { preparePdfFonts } from "../../studio/render/plotfonts.js";
import { plotToPdf } from "../../studio/render/plot.js";
import { EditField, Modal, Row, RO } from "./panels.jsx";

const safeName = (s) => String(s || "drawing").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "drawing";
function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
const mm2 = (v) => String(Math.round(v * 100) / 100);   // paper millimetres shown to 0.01 mm
const sizeText = (n) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Model / layout tabs below the drawing. */
/** How each font of the drawing went into the PDF (embedded, standard PDF font, or Helvetica in its place and why). */
function FontReport({ fonts }) {
  if (!fonts?.length) return null;
  const label = (f) => (f.how === "embedded" ? "embedded" : f.how === "standard" ? "standard PDF font" : f.how === "Helvetica" ? `printed in Helvetica (${f.reason})` : `shown as ${f.how}`);
  return (
    <div className="mds-pnote" data-testid="pdf-fonts">Fonts: {fonts.map((f, i) => <span key={`${f.font}-${i}`}>{i ? "; " : ""}<strong>{f.font}</strong> — {label(f)}</span>)}</div>
  );
}

export function LayoutTabs({ ctl, bump }) {
  const layouts = ctl?.layouts || [];
  const go = (id) => { if (!ctl) return; if (ctl.engine.active) ctl.escape(); ctl.setSpace(id); bump(); };
  const add = () => {
    if (!ctl || ctl.readOnly) return;
    ctl.run("LAYOUT");
    if (ctl.engine.active) { ctl.engine.submitText("N"); if (ctl.engine.active) ctl.engine.submitEnter(); }
    bump();
  };
  return (
    <div className="mds-ltabs" role="tablist" aria-label="Model and layouts">
      <button type="button" role="tab" aria-selected={!ctl?.space} className={`mds-ltab ${!ctl?.space ? "active" : ""}`} onClick={() => go(null)}>Model</button>
      {layouts.map((l) => (
        <button key={l.id} type="button" role="tab" aria-selected={ctl.space === l.id} className={`mds-ltab ${ctl.space === l.id ? "active" : ""}`}
          title={`${l.name} — ${L.PAPER_SIZES[l.paper]?.label || l.paper}, ${l.orient}`} onClick={() => go(l.id)}>{l.name}</button>))}
      <button type="button" className="mds-ltab" disabled={!ctl || ctl.readOnly} title="New layout (a sheet to plot, with the whole drawing at a standard scale)" onClick={add} aria-label="New layout">+</button>
    </div>
  );
}

/** Right-hand panel while a layout tab is shown. */
export function LayoutPanel({ ctl, act, bump, ui, collapsed, onToggle }) {
  const [err, setErr] = useState(null);
  const lo = ctl.layout;
  if (!lo) return null;
  if (collapsed) return <aside className="mds-props collapsed"><button type="button" className="mds-ico" title="Show page setup" onClick={onToggle} style={{ margin: 3 }}>◀</button></aside>;
  const units = ctl.drawing.doc.settings.units, imperial = L.isImperial(units), ro = ctl.readOnly;
  const inUnit = defaultInputUnit(units.format);
  const fl = (mm) => formatLength(mm, units);
  const pl = (s) => { const r = parseLength(s, inUnit); return r.ok ? { ok: true, value: r.mm } : r; };
  const pmm = (s) => { const v = Number(String(s).replace(/mm$/i, "").trim()); return Number.isFinite(v) ? { ok: true, value: v } : { ok: false, error: "Type a number of millimetres." }; };
  const done = (e) => { setErr(e || null); bump(); return e; };
  const setLo = (patch, label) => done(ctl.updateLayout(lo.id, patch, label));
  const vp = lo.viewports.find((v) => v.id === ctl.paperSel) || null;
  const setVp = (patch, label = "Viewport") => done(ctl.updateViewport(lo.id, vp.id, patch, label));
  const ext = ctl.drawing.extents();
  const scales = imperial ? [...L.IMPERIAL_SCALES.map((s) => s.scale), ...L.METRIC_SCALES] : L.METRIC_SCALES;
  const fields = lo.titleBlock?.fields || {};
  const { w: pw, h: ph } = L.paperSize(lo);
  const outside = lo.viewports.filter((v) => v.x < 0 || v.y < 0 || v.x + v.w > pw || v.y + v.h > ph);
  const runCmd = (text) => { act(`cmd:${text}`); bump(); };
  return (
    <aside className="mds-props mds-pagesetup" aria-label="Page setup">
      <div className="mds-props-head"><span>Page setup — {lo.name}</span><button type="button" className="mds-ico" title="Hide" onClick={onToggle}>▶</button></div>
      <div className="mds-props-body">
        {err && <div className="mds-perr">{err}</div>}
        <div style={{ display: "flex", gap: 4, padding: 6, flexWrap: "wrap" }}>
          <button type="button" className="mds-btn primary" onClick={() => act("cmd:PLOT")}>Plot to PDF…</button>
          <button type="button" className="mds-btn" disabled={ro} onClick={() => ui.renameLayout(lo)}>Rename</button>
          <button type="button" className="mds-btn" disabled={ro} onClick={() => { ctl.run("LAYOUT"); ctl.engine.submitText("C"); ctl.engine.submitText(lo.name); ctl.engine.submitEnter(); bump(); }}>Copy</button>
          <button type="button" className="mds-btn" disabled={ro} onClick={() => ui.deleteLayout(lo)}>Delete</button>
        </div>
        <div className="mds-psec">Paper</div>
        <Row label="Paper size"><span className="v"><select aria-label="Paper size" disabled={ro} value={lo.paper} onChange={(e) => setLo({ paper: e.target.value }, "Paper size")}>
          {Object.entries(L.PAPER_SIZES).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}</select></span></Row>
        <Row label="Orientation"><span className="v"><select aria-label="Orientation" disabled={ro} value={lo.orient} onChange={(e) => setLo({ orient: e.target.value }, "Orientation")}>
          <option value="landscape">Landscape</option><option value="portrait">Portrait</option></select></span></Row>
        <Row label="Plot style"><span className="v"><select aria-label="Plot style" disabled={ro} value={lo.style} onChange={(e) => setLo({ style: e.target.value }, "Plot style")}>
          <option value="mono">Monochrome (all black)</option><option value="color">Colour (layer colours)</option></select></span></Row>
        <Row label="Border margin"><EditField readOnly={ro} text={`${lo.margin} mm`} parse={(s) => { const r = pmm(s); return r.ok && (r.value < 0 || r.value > 50) ? { ok: false } : r; }} onCommit={(v) => setLo({ margin: v }, "Border margin")} /></Row>
        <RO label="Sheet" text={`${pw} × ${ph} mm`} />
        {outside.length > 0 && <div className="mds-perr">{outside.map((v) => v.id).join(", ")} reach{outside.length === 1 ? "es" : ""} past the sheet edge. Use “Fit to free area” or change its size.</div>}

        <div className="mds-psec">Viewports</div>
        <div style={{ display: "flex", gap: 4, padding: 6, flexWrap: "wrap" }}>
          {lo.viewports.map((v) => <button key={v.id} type="button" className={`mds-btn ${v.id === ctl.paperSel ? "primary" : ""}`} onClick={() => { ctl.paperSel = v.id; ctl.redraw(); bump(); }}>{v.id} · {L.scaleLabel(v.scale, imperial)}</button>)}
          <button type="button" className="mds-btn" disabled={ro} title="Add a viewport: pick two corners on the sheet, or press Enter to fill the free area" onClick={() => runCmd("MVIEW")}>+ Viewport</button>
        </div>
        {!lo.viewports.length && <p className="mds-note" style={{ padding: "0 8px" }}>No viewport: the sheet plots only the border and title block. Add one to show the drawing.</p>}
        {vp && (
          <>
            <Row label="Scale"><span className="v"><select aria-label="Viewport scale" disabled={ro} value={scales.includes(vp.scale) ? String(vp.scale) : "custom"}
              onChange={(e) => { if (e.target.value === "custom") ui.customScale(lo, vp); else setVp({ scale: Number(e.target.value) }, "Viewport scale"); }}>
              {imperial && <optgroup label="Architectural">{L.IMPERIAL_SCALES.map((s) => <option key={s.label} value={String(s.scale)}>{s.label}</option>)}</optgroup>}
              <optgroup label="Metric">{L.METRIC_SCALES.map((s) => <option key={s} value={String(s)}>1:{s}</option>)}</optgroup>
              <option value="custom">{scales.includes(vp.scale) ? "Custom…" : `${L.scaleLabel(vp.scale, imperial)} (custom)`}</option>
            </select></span></Row>
            <Row label="Centre X"><EditField readOnly={ro} text={fl(vp.cx)} parse={pl} onCommit={(v) => setVp({ cx: v }, "Viewport centre")} /></Row>
            <Row label="Centre Y"><EditField readOnly={ro} text={fl(vp.cy)} parse={pl} onCommit={(v) => setVp({ cy: v }, "Viewport centre")} /></Row>
            <Row label="Position X (mm)"><EditField readOnly={ro} text={mm2(vp.x)} parse={pmm} onCommit={(v) => setVp({ x: v }, "Viewport position")} /></Row>
            <Row label="Position Y (mm)"><EditField readOnly={ro} text={mm2(vp.y)} parse={pmm} onCommit={(v) => setVp({ y: v }, "Viewport position")} /></Row>
            <Row label="Width (mm)"><EditField readOnly={ro} text={mm2(vp.w)} parse={pmm} onCommit={(v) => setVp({ w: v }, "Viewport size")} /></Row>
            <Row label="Height (mm)"><EditField readOnly={ro} text={mm2(vp.h)} parse={pmm} onCommit={(v) => setVp({ h: v }, "Viewport size")} /></Row>
            <RO label="Shows" text={`${fl(vp.w * vp.scale)} × ${fl(vp.h * vp.scale)} of the drawing`} />
            <Row label="Plot frame"><span className="v"><input type="checkbox" style={{ width: "auto" }} disabled={ro} checked={vp.border !== false} onChange={(e) => setVp({ border: e.target.checked }, "Viewport frame")} /></span></Row>
            <div style={{ display: "flex", gap: 4, padding: 6, flexWrap: "wrap" }}>
              <button type="button" className="mds-btn" disabled={ro || !ext} title="Best standard scale for the whole drawing, centred" onClick={() => { const f = L.fitViewport(vp, ext, units, vp.id); setVp({ scale: f.scale, cx: f.cx, cy: f.cy }, "Show whole drawing"); }}>Show whole drawing</button>
              <button type="button" className="mds-btn" disabled={ro || !ext} title="Keep the scale, centre the drawing" onClick={() => setVp({ cx: (ext.minX + ext.maxX) / 2, cy: (ext.minY + ext.maxY) / 2 }, "Centre viewport")}>Centre</button>
              <button type="button" className="mds-btn" disabled={ro} title="Resize to the free area of the sheet (inside the border, above the title block)" onClick={() => setVp({ ...L.drawingArea(lo) }, "Fit viewport to sheet")}>Fit to free area</button>
              <button type="button" className="mds-btn" disabled={ro} onClick={() => done(ctl.removeViewport(lo.id, vp.id))}>Delete viewport</button>
            </div>
            <p className="mds-note" style={{ padding: "0 8px" }}>Drag a viewport to move it on the sheet. Ctrl+drag pans the drawing inside it. The scale is exact: 1:{vp.scale >= 1 ? +vp.scale.toFixed(4) : vp.scale} means {fl(vp.scale * 100)} of the drawing is 100 mm on paper.</p>
          </>)}

        <div className="mds-psec">Title block</div>
        <Row label="Show title block"><span className="v"><input type="checkbox" aria-label="Show title block" style={{ width: "auto" }} disabled={ro} checked={!!lo.titleBlock?.show}
          onChange={(e) => setLo({ titleBlock: { ...lo.titleBlock, show: e.target.checked } }, "Title block")} /></span></Row>
        {lo.titleBlock?.show && L.TITLE_FIELDS.map(([k, label]) => (
          <Row key={k} label={label}><EditField readOnly={ro} text={fields[k] || ""} parse={(s) => ({ ok: true, value: String(s).slice(0, 200) })}
            onCommit={(v) => setLo({ titleBlock: { ...lo.titleBlock, fields: { ...fields, [k]: v } } }, `Title block: ${label}`)} /></Row>))}
        {lo.titleBlock?.show && <RO label="Scale" text={`${L.layoutScaleText(lo, units)} (from the viewports)`} />}
      </div>
    </aside>
  );
}

/** PLOT: the current layout, or model space on a chosen paper (extents, fit or a standard scale). */
export function PlotDialog({ ctl, onClose }) {
  const d = ctl.drawing, units = d.doc.settings.units, imperial = L.isImperial(units);
  const lo = ctl.layout;
  const [what, setWhat] = useState(lo ? "layout" : "model");
  const [paper, setPaper] = useState(imperial ? "TABLOID" : "A3");
  const [orient, setOrient] = useState("landscape");
  const [scale, setScale] = useState("fit");
  const [style, setStyle] = useState(lo?.style || "mono");
  const [tb, setTb] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [err, setErr] = useState(null);
  const ext = d.extents();
  const modelLayout = () => {
    const base = L.newLayout([], { extents: ext, units, name: "Model", paper, orient, fields: ctl.layoutDefaults() });
    base.titleBlock.show = tb;
    base.style = style;
    const area = L.drawingArea(base);
    const v = L.fitViewport(area, ext, units);
    if (scale === "fit") { if (ext) v.scale = Math.max((ext.maxX - ext.minX) / area.w, (ext.maxY - ext.minY) / area.h, 1e-6); }
    else v.scale = Number(scale);
    v.border = false;
    base.viewports = [v];
    return base;
  };
  const target = what === "layout" && lo ? { ...lo, style } : modelLayout();
  const fileName = `${safeName(ctl.meta.name)}${what === "layout" && lo ? ` - ${safeName(lo.name)}` : ""}.pdf`;
  const plot = async () => {
    setErr(null); setBusy(true);
    try {
      if (what === "model" && !ext) throw new Error("The drawing is empty: there is nothing to plot.");
      const { bytes, report } = await plotToPdf(d, [target], { title: `${ctl.meta.name || "Drawing"}${what === "layout" && lo ? ` — ${lo.name}` : ""}`, units, prepareFonts: preparePdfFonts });
      download(bytes, fileName);
      setDone({ name: fileName, size: bytes.length, report });
    } catch (e) { setErr(e.message || String(e)); }
    finally { setBusy(false); }
  };
  const scales = imperial ? L.IMPERIAL_SCALES.map((s) => s.scale) : L.METRIC_SCALES;
  const fitScale = target.viewports[0]?.scale;
  const lab = { display: "flex", gap: 8, padding: "4px 0", alignItems: "center" };
  return (
    <Modal title="Plot to PDF" size="narrow" onClose={onClose}
      foot={<><button type="button" className="mds-btn" onClick={onClose}>Close</button><button type="button" className="mds-btn primary" disabled={busy} onClick={plot}>{busy ? "Plotting…" : "Plot PDF"}</button></>}>
      {err && <div className="mds-perr">{err}</div>}
      <label style={lab}><span style={{ width: 130 }}>What to plot</span>
        <select aria-label="What to plot" value={what} onChange={(e) => { setWhat(e.target.value); setDone(null); }}>
          {lo && <option value="layout">Layout “{lo.name}” (as set up)</option>}
          <option value="model">Model space — the whole drawing</option>
        </select></label>
      {what === "model" && (<>
        <label style={lab}><span style={{ width: 130 }}>Paper</span><select aria-label="Plot paper" value={paper} onChange={(e) => { setPaper(e.target.value); setDone(null); }}>
          {Object.entries(L.PAPER_SIZES).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}</select></label>
        <label style={lab}><span style={{ width: 130 }}>Orientation</span><select aria-label="Plot orientation" value={orient} onChange={(e) => { setOrient(e.target.value); setDone(null); }}>
          <option value="landscape">Landscape</option><option value="portrait">Portrait</option></select></label>
        <label style={lab}><span style={{ width: 130 }}>Scale</span><select aria-label="Plot scale" value={scale} onChange={(e) => { setScale(e.target.value); setDone(null); }}>
          <option value="fit">Fit to paper{scale === "fit" && fitScale ? ` (${L.scaleLabel(+fitScale.toFixed(2), imperial)})` : ""}</option>
          {scales.map((s) => <option key={s} value={String(s)}>{L.scaleLabel(s, imperial)}</option>)}</select></label>
        <label style={lab}><span style={{ width: 130 }}>Title block</span><input type="checkbox" checked={tb} onChange={(e) => setTb(e.target.checked)} /></label>
      </>)}
      <label style={lab}><span style={{ width: 130 }}>Plot style</span><select aria-label="Plot style" value={style} onChange={(e) => { setStyle(e.target.value); setDone(null); }}>
        <option value="mono">Monochrome (all black)</option><option value="color">Colour (layer colours)</option></select></label>
      <p className="mds-note">Vector PDF at true scale: lines, arcs and text stay sharp at any zoom and measure exactly (at 1:50, 5 m of drawing is 100 mm on paper).
        Line weights come from the layers; only layers that are on and set to plot are printed. Print it at 100 % (“Actual size”), not “Fit to page”.</p>
      {what === "model" && scale !== "fit" && ext && (target.viewports[0].w * Number(scale) < ext.maxX - ext.minX || target.viewports[0].h * Number(scale) < ext.maxY - ext.minY) &&
        <div className="mds-perr">At {L.scaleLabel(Number(scale), imperial)} the drawing is larger than the paper: the edges will be cut off.</div>}
      {done && (
        <div className="mds-dxfdone">
          <div><strong>{done.name}</strong> — {sizeText(done.size)}, saved to your downloads.</div>
          {done.report.pages.map((p) => <div key={p.name} className="mds-note">{p.name}: {L.PAPER_SIZES[p.paper]?.label || p.paper} {p.orient}, {p.viewports.map((v) => v.label).join(", ") || "no viewport"}, {p.objects.toLocaleString()} objects</div>)}
          {done.report.hatchTint > 0 && <div className="mds-perr">{done.report.hatchTint} hatch{done.report.hatchTint === 1 ? " was" : "es were"} too dense to plot line by line and {done.report.hatchTint === 1 ? "was" : "were"} printed as a light tint.</div>}
          {done.report.missingChars > 0 && <div className="mds-perr">{done.report.missingChars} character{done.report.missingChars === 1 ? "" : "s"} in the text cannot be shown by the PDF font and printed as “?”.</div>}
          <FontReport fonts={done.report.fonts} />
        </div>)}
    </Modal>
  );
}

/** PUBLISH: several layouts into one multi-page PDF. */
export function PublishDialog({ ctl, onClose }) {
  const layouts = ctl.layouts;
  const [pick, setPick] = useState(() => new Set(layouts.map((l) => l.id)));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [err, setErr] = useState(null);
  const toggle = (id) => { const n = new Set(pick); if (n.has(id)) n.delete(id); else n.add(id); setPick(n); setDone(null); };
  const publish = async () => {
    setErr(null); setBusy(true);
    try {
      const list = layouts.filter((l) => pick.has(l.id));
      const { bytes, report } = await plotToPdf(ctl.drawing, list, { title: ctl.meta.name || "Drawing", units: ctl.drawing.doc.settings.units, prepareFonts: preparePdfFonts });
      const name = `${safeName(ctl.meta.name)} - ${list.length} sheet${list.length === 1 ? "" : "s"}.pdf`;
      download(bytes, name);
      setDone({ name, size: bytes.length, report });
    } catch (e) { setErr(e.message || String(e)); }
    finally { setBusy(false); }
  };
  return (
    <Modal title="Publish (batch plot)" size="narrow" onClose={onClose}
      foot={<><button type="button" className="mds-btn" onClick={onClose}>Close</button><button type="button" className="mds-btn primary" disabled={busy || !pick.size} onClick={publish}>{busy ? "Publishing…" : `Publish ${pick.size} sheet${pick.size === 1 ? "" : "s"} to one PDF`}</button></>}>
      {err && <div className="mds-perr">{err}</div>}
      {!layouts.length && <p className="mds-note">This drawing has no layouts yet. Click + next to the Model tab (or type LAYOUT N) to make one.</p>}
      {layouts.map((l) => (
        <label key={l.id} style={{ display: "flex", gap: 8, padding: "3px 0", alignItems: "center" }}>
          <input type="checkbox" checked={pick.has(l.id)} onChange={() => toggle(l.id)} />
          <span><strong>{l.name}</strong> — {L.PAPER_SIZES[l.paper]?.label || l.paper}, {l.orient}, {l.viewports.map((v) => L.scaleLabel(v.scale, L.isImperial(ctl.drawing.doc.settings.units))).join(", ") || "no viewport"}</span>
        </label>))}
      <p className="mds-note">One page per layout, in the order of the tabs, each at its own paper size and scale.</p>
      {done && (
        <div className="mds-dxfdone">
          <div><strong>{done.name}</strong> — {done.report.pages.length} page{done.report.pages.length === 1 ? "" : "s"}, {sizeText(done.size)}, saved to your downloads.</div>
          {done.report.hatchTint > 0 && <div className="mds-perr">{done.report.hatchTint} dense hatch(es) printed as a light tint.</div>}
          {done.report.missingChars > 0 && <div className="mds-perr">{done.report.missingChars} character(s) printed as “?”.</div>}
          <FontReport fonts={done.report.fonts} />
        </div>)}
    </Modal>
  );
}
