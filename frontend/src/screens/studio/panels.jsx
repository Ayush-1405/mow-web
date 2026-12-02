/* eslint-disable react-refresh/only-export-components -- small shared helpers live next to the dialogs */
// Mood Design Studio — Properties panel, Layer manager, Units, Object snaps, Help.
import React, { useEffect, useMemo, useState } from "react";
import * as G from "../../studio/core/geom.js";
import * as E from "../../studio/core/entities.js";
import * as C from "../../studio/core/curves.js";
import * as H from "../../studio/core/hatch.js";
import { newLayer } from "../../studio/core/document.js";
import { addOfficeLayers, applyOfficeStandard, OFFICE_LAYERS } from "../../studio/core/office.js";
import { formatDimValue } from "../../studio/core/dimformat.js";
import * as TS from "../../studio/core/textstyle.js";
import * as TB from "../../studio/core/table.js";
import { missingFonts, resolveFont } from "../../studio/render/fonts.js";
import { UNIT_FORMATS, defaultInputUnit, formatAngle, formatArea, formatLength, parseAngle, parseLength } from "../../studio/core/units.js";
import { SNAP_TYPES } from "../../studio/core/snap.js";
import { commandList, DEFAULT_ALIASES } from "../../studio/core/commands.js";
import { FEATURES, PHASE_NAMES } from "../../studio/features.js";
import { ShortcutReference } from "./shortcuts.jsx";
import { documentToDxf, EXPORT_UNITS } from "../../studio/io/dxfExport.js";

export const STD_COLORS = [["#ff0000", "Red"], ["#ffff00", "Yellow"], ["#00ff00", "Green"], ["#00ffff", "Cyan"], ["#0000ff", "Blue"], ["#ff00ff", "Magenta"], ["#000000", "Black / White"], ["#808080", "Grey"], ["#b45309", "Brown"]];
const VARIES = "*VARIES*";

export function Modal({ title, onClose, children, foot, size }) {
  useEffect(() => {
    // a key being recorded (Keyboard shortcuts › Add key) may be Esc: the recorder has it, not the dialog
    const k = (e) => { if (e.key === "Escape" && !e.target?.closest?.("[data-keycapture]")) { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);
  return (
    <div className="mds-modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`mds-modal ${size || ""}`} role="dialog" aria-label={title}>
        <div className="mds-modal-head"><span>{title}</span><button type="button" className="mds-ico" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="mds-modal-body">{children}</div>
        {foot && <div className="mds-modal-foot">{foot}</div>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ editable fields
export function EditField({ text, parse, onCommit, readOnly }) {
  const [v, setV] = useState(text);
  const [bad, setBad] = useState(false);
  useEffect(() => { setV(text); setBad(false); }, [text]);
  if (readOnly) return <span className="v ro" title={text}>{text}</span>;
  const commit = () => {
    if (v === text) return;
    const r = parse(v);
    if (!r.ok) { setBad(true); return; }
    const err = onCommit(r.value);
    if (err) { setBad(true); return; }
    setBad(false);
  };
  return (
    <span className="v">
      <input value={v} className={bad ? "bad" : ""} title={bad ? "Not a valid value — press Esc to restore" : text}
        onChange={(e) => { setV(e.target.value); setBad(false); }} onBlur={commit}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") { commit(); e.currentTarget.blur(); } if (e.key === "Escape") { setV(text); setBad(false); e.currentTarget.blur(); } }} />
    </span>
  );
}
export const Row = ({ label, children }) => <div className="mds-prow"><label title={label}>{label}</label>{children}</div>;
export const RO = ({ label, text }) => <Row label={label}><span className="v ro" title={text}>{text}</span></Row>;

export function PropertiesPanel({ ctl, collapsed, onToggle }) {
  const [err, setErr] = useState(null);
  const [vertex, setVertex] = useState(0);
  const d = ctl.drawing;
  const sel = ctl.selection.map((id) => d.get(id)).filter(Boolean);
  const units = d.doc.settings.units;
  const inUnit = defaultInputUnit(units.format);
  const fl = (mm) => formatLength(mm, units);
  const fa = (rad) => formatAngle(rad, units);
  const pl = (s) => { const r = parseLength(s, inUnit); return r.ok ? { ok: true, value: r.mm } : r; };
  const pa = (s) => { const r = parseAngle(s); return r.ok ? { ok: true, value: r.rad } : r; };
  const ro = ctl.readOnly;
  useEffect(() => { setErr(null); }, [ctl.selection]);
  const one = sel.length === 1 ? sel[0] : null;
  useEffect(() => { setVertex(0); }, [one?.id]);

  const apply = (label, build) => {
    try { d.transact(label, (tx) => { for (const e of build()) tx.update(e); }); setErr(null); return null; }
    catch (e) { setErr(e.message); return e.message; }
  };
  const upd = (patch) => apply("Properties", () => [{ ...one, ...patch }]);

  if (collapsed) return <aside className="mds-props collapsed"><button type="button" className="mds-ico" title="Show properties" onClick={onToggle} style={{ margin: 3 }}>◀</button></aside>;

  const common = (key) => { const vals = [...new Set(sel.map((e) => e[key] ?? null))]; return vals.length === 1 ? vals[0] : VARIES; };
  const bulk = (key, value) => apply("Properties", () => sel.map((e) => ({ ...e, [key]: value })));

  const general = sel.length ? (
    <>
      <div className="mds-psec">General</div>
      <RO label="Type" text={one ? E.entityLabel(one) : `${sel.length} objects (${[...new Set(sel.map(E.entityLabel))].join(", ")})`} />
      {one && <RO label="Object ID" text={one.id} />}
      <Row label="Layer">
        <span className="v"><select disabled={ro} value={common("layer")} onChange={(e) => bulk("layer", e.target.value)}>
          {common("layer") === VARIES && <option value={VARIES}>{VARIES}</option>}
          {d.doc.layers.map((l) => <option key={l.id} value={l.id}>{l.name}{l.locked ? " (locked)" : ""}</option>)}
        </select></span>
      </Row>
      <Row label="Colour">
        <span className="v" style={{ display: "flex", gap: 4 }}>
          <select disabled={ro} value={common("color") === null ? "" : common("color")} onChange={(e) => bulk("color", e.target.value || null)}>
            {common("color") === VARIES && <option value={VARIES}>{VARIES}</option>}
            <option value="">ByLayer</option>
            {STD_COLORS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
            {common("color") && common("color") !== VARIES && !STD_COLORS.some(([c]) => c === common("color")) && <option value={common("color")}>{common("color")}</option>}
          </select>
          {!ro && <input type="color" title="Custom colour" style={{ width: 28, padding: 0 }} value={common("color") && common("color") !== VARIES ? common("color") : "#000000"} onChange={(e) => bulk("color", e.target.value)} />}
        </span>
      </Row>
      <Row label="Linetype">
        <span className="v"><select disabled={ro} value={common("linetype") ?? ""} onChange={(e) => bulk("linetype", e.target.value || null)}>
          {common("linetype") === VARIES && <option value={VARIES}>{VARIES}</option>}
          <option value="">ByLayer</option>{E.LINETYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select></span>
      </Row>
      <Row label="Lineweight">
        <span className="v"><select disabled={ro} value={common("lineweight") === null ? "" : String(common("lineweight"))} onChange={(e) => bulk("lineweight", e.target.value === "" ? null : Number(e.target.value))}>
          {common("lineweight") === VARIES && <option value={VARIES}>{VARIES}</option>}
          <option value="">ByLayer</option>{E.LINEWEIGHTS.map((w) => <option key={w} value={String(w)}>{w.toFixed(2)} mm</option>)}
        </select></span>
      </Row>
      {sel.every((e) => ["text", "attdef", "leader", "dim", "table"].includes(e.type)) && (() => {
        // text style of texts, notes and dimensions (Standard = no style name stored)
        const st = sel.map((e) => TS.styleOf(d.doc.textStyles, e.style).name);
        const v = st.every((x) => x === st[0]) ? st[0] : VARIES;
        return (
          <Row label="Text style">
            <span className="v"><select aria-label="Object text style" disabled={ro} value={v} onChange={(e) => bulk("style", e.target.value.toUpperCase() === "STANDARD" ? undefined : e.target.value)}>
              {v === VARIES && <option value={VARIES}>{VARIES}</option>}
              {(d.doc.textStyles || []).map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
            </select></span>
          </Row>);
      })()}
    </>
  ) : null;

  // dimensions (one or many): text height and end marks edit them all together
  const dims = sel.length && sel.every((e) => e.type === "dim") ? sel : null;
  const dimSection = dims ? (
    <>
      <div className="mds-psec">{dims.length > 1 ? `Dimensions (${dims.length})` : "Dimension style"}</div>
      <Row label="Text height"><EditField readOnly={ro} text={common("h") === VARIES ? VARIES : fl(common("h"))} parse={pl}
        onCommit={(v) => (v > 0 ? bulk("h", v) : (setErr("The height must be greater than zero."), "x"))} /></Row>
      <Row label="Arrows"><span className="v"><select disabled={ro} value={common("arrow") === VARIES ? VARIES : common("arrow") || "arrow"}
        onChange={(ev) => apply("Properties", () => sel.map((e) => { const { arrow: _a, ...rest } = e; return ev.target.value === "arrow" ? rest : { ...rest, arrow: ev.target.value }; }))}>
        {common("arrow") === VARIES && <option value={VARIES}>{VARIES}</option>}
        <option value="arrow">Arrowheads</option><option value="tick">Architectural ticks</option><option value="dot">Dots</option>
      </select></span></Row>
      <Row label="Arrow size"><EditField readOnly={ro} text={common("as") === VARIES ? VARIES : common("as") ? fl(common("as")) : ""}
        parse={(t) => (String(t).trim() === "" ? { ok: true, value: 0 } : pl(t))}
        onCommit={(v) => apply("Properties", () => sel.map((e) => { const { as: _s, ...rest } = e; return v > 0 ? { ...rest, as: v } : rest; }))} /></Row>
      <div className="mds-pnote">Leave Arrow size empty to match the text height. Format &gt; Dimension style (D) sets these for the whole drawing.</div>
    </>
  ) : null;

  let geom = null;
  if (one) {
    const e = one;
    if (e.type === "line") {
      const L = G.dist(e.a, e.b), ang = G.angleOf(e.a, e.b);
      geom = (<>
        <Row label="Start X"><EditField readOnly={ro} text={fl(e.a.x)} parse={pl} onCommit={(v) => upd({ a: { ...e.a, x: v } })} /></Row>
        <Row label="Start Y"><EditField readOnly={ro} text={fl(e.a.y)} parse={pl} onCommit={(v) => upd({ a: { ...e.a, y: v } })} /></Row>
        <Row label="End X"><EditField readOnly={ro} text={fl(e.b.x)} parse={pl} onCommit={(v) => upd({ b: { ...e.b, x: v } })} /></Row>
        <Row label="End Y"><EditField readOnly={ro} text={fl(e.b.y)} parse={pl} onCommit={(v) => upd({ b: { ...e.b, y: v } })} /></Row>
        <RO label="Delta X" text={fl(e.b.x - e.a.x)} /><RO label="Delta Y" text={fl(e.b.y - e.a.y)} />
        <Row label="Length"><EditField readOnly={ro} text={fl(L)} parse={pl} onCommit={(v) => (v > 0 ? upd({ b: G.polar(e.a, v, ang) }) : (setErr("The length must be greater than zero."), "x"))} /></Row>
        <Row label="Angle"><EditField readOnly={ro} text={fa(ang)} parse={pa} onCommit={(v) => upd({ b: G.polar(e.a, L, v) })} /></Row>
      </>);
    } else if (e.type === "polyline") {
      const i = Math.min(vertex, e.pts.length - 1), p = e.pts[i];
      geom = (<>
        <Row label="Vertex"><span className="v" style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <button type="button" className="mds-ico" disabled={i <= 0} onClick={() => setVertex(i - 1)}>◀</button>
          {i + 1} of {e.pts.length}
          <button type="button" className="mds-ico" disabled={i >= e.pts.length - 1} onClick={() => setVertex(i + 1)}>▶</button>
        </span></Row>
        <Row label="Vertex X"><EditField readOnly={ro} text={fl(p.x)} parse={pl} onCommit={(v) => upd({ pts: e.pts.map((q, k) => (k === i ? { ...q, x: v } : q)) })} /></Row>
        <Row label="Vertex Y"><EditField readOnly={ro} text={fl(p.y)} parse={pl} onCommit={(v) => upd({ pts: e.pts.map((q, k) => (k === i ? { ...q, y: v } : q)) })} /></Row>
        <Row label="Closed"><span className="v"><select disabled={ro || e.pts.length < 3} value={e.closed ? "1" : "0"} onChange={(ev) => upd({ closed: ev.target.value === "1" })}><option value="0">No</option><option value="1">Yes</option></select></span></Row>
        <Row label="Width"><EditField readOnly={ro} text={e.w > 0 ? fl(e.w) : "0"} parse={(t) => (String(t).trim() === "0" ? { ok: true, value: 0 } : pl(t))}
          onCommit={(v) => (v >= 0 ? upd({ w: v > 0 ? v : undefined }) : (setErr("The width cannot be negative."), "x"))} /></Row>
        <RO label="Length" text={fl(E.entityLength(e))} />
        {e.closed && <RO label="Area" text={G.isSelfIntersecting(e.pts) ? "— (crosses itself)" : formatArea(E.entityArea(e), units)} />}
      </>);
    } else if (e.type === "circle") {
      geom = (<>
        <Row label="Center X"><EditField readOnly={ro} text={fl(e.c.x)} parse={pl} onCommit={(v) => upd({ c: { ...e.c, x: v } })} /></Row>
        <Row label="Center Y"><EditField readOnly={ro} text={fl(e.c.y)} parse={pl} onCommit={(v) => upd({ c: { ...e.c, y: v } })} /></Row>
        <Row label="Radius"><EditField readOnly={ro} text={fl(e.r)} parse={pl} onCommit={(v) => upd({ r: v })} /></Row>
        <Row label="Diameter"><EditField readOnly={ro} text={fl(e.r * 2)} parse={pl} onCommit={(v) => upd({ r: v / 2 })} /></Row>
        <Row label="Circumference"><EditField readOnly={ro} text={fl(E.entityLength(e))} parse={pl} onCommit={(v) => upd({ r: v / G.TAU })} /></Row>
        <RO label="Area" text={formatArea(E.entityArea(e), units)} />
      </>);
    } else if (e.type === "arc") {
      geom = (<>
        <Row label="Center X"><EditField readOnly={ro} text={fl(e.c.x)} parse={pl} onCommit={(v) => upd({ c: { ...e.c, x: v } })} /></Row>
        <Row label="Center Y"><EditField readOnly={ro} text={fl(e.c.y)} parse={pl} onCommit={(v) => upd({ c: { ...e.c, y: v } })} /></Row>
        <Row label="Radius"><EditField readOnly={ro} text={fl(e.r)} parse={pl} onCommit={(v) => upd({ r: v })} /></Row>
        <Row label="Start angle"><EditField readOnly={ro} text={fa(e.a0)} parse={pa} onCommit={(v) => upd({ a0: G.normAngle(v) })} /></Row>
        <Row label="End angle"><EditField readOnly={ro} text={fa(e.a1)} parse={pa} onCommit={(v) => upd({ a1: G.normAngle(v) })} /></Row>
        <RO label="Total angle" text={fa(G.ccwSweep(e.a0, e.a1) || G.TAU)} />
        <RO label="Arc length" text={fl(E.entityLength(e))} />
      </>);
    } else if (e.type === "text") {
      geom = (<>
        <Row label="Contents"><EditField readOnly={ro} text={e.value.replace(/\n/g, " ⏎ ")}
          parse={(t) => { const v = String(t).replace(/ ?⏎ ?/g, "\n").trim(); return v && v.length <= 20000 ? { ok: true, value: v } : { ok: false }; }}
          onCommit={(v) => upd({ value: v })} /></Row>
        <Row label="Height"><EditField readOnly={ro} text={fl(e.h)} parse={pl} onCommit={(v) => (v > 0 ? upd({ h: v }) : (setErr("The height must be greater than zero."), "x"))} /></Row>
        <Row label="Position X"><EditField readOnly={ro} text={fl(e.p.x)} parse={pl} onCommit={(v) => upd({ p: { ...e.p, x: v } })} /></Row>
        <Row label="Position Y"><EditField readOnly={ro} text={fl(e.p.y)} parse={pl} onCommit={(v) => upd({ p: { ...e.p, y: v } })} /></Row>
        <Row label="Rotation"><EditField readOnly={ro} text={fa(e.rot || 0)} parse={pa} onCommit={(v) => upd({ rot: G.normAngle(v) })} /></Row>
        <RO label="Alignment" text={`${e.hAlign || "left"} / ${e.vAlign || "baseline"}`} />
        <Row label="Box width"><EditField readOnly={ro} text={e.width > 0 ? fl(e.width) : ""} parse={(t) => (String(t).trim() === "" ? { ok: true, value: 0 } : pl(t))}
          onCommit={(v) => upd({ width: v > 0 ? v : undefined })} /></Row>
      </>);
    } else if (e.type === "dim") {
      const g = E.dimGeometry(e, units);
      geom = (<>
        <RO label="Type" text={({ aligned: "Aligned", radius: "Radius", diameter: "Diameter", angular: "Angular" })[e.kind] || (Math.abs(Math.sin(g.rot)) > 0.5 ? "Linear (vertical)" : "Linear (horizontal)")} />
        <RO label="Measurement" text={g.measure} />
        <Row label="Text override"><EditField readOnly={ro} text={e.text || ""}
          parse={(t) => (String(t).length <= 200 ? { ok: true, value: String(t).trim() } : { ok: false })}
          onCommit={(v) => upd({ text: v || undefined })} /></Row>
      </>);
    }
  }

  if (one && !geom) {
    const e = one;
    if (e.type === "point") {
      geom = (<>
        <Row label="Position X"><EditField readOnly={ro} text={fl(e.p.x)} parse={pl} onCommit={(v) => upd({ p: { ...e.p, x: v } })} /></Row>
        <Row label="Position Y"><EditField readOnly={ro} text={fl(e.p.y)} parse={pl} onCommit={(v) => upd({ p: { ...e.p, y: v } })} /></Row>
      </>);
    } else if (e.type === "xline" || e.type === "ray") {
      geom = (<>
        <Row label={e.type === "ray" ? "Start X" : "Root X"}><EditField readOnly={ro} text={fl(e.p.x)} parse={pl} onCommit={(v) => upd({ p: { ...e.p, x: v } })} /></Row>
        <Row label={e.type === "ray" ? "Start Y" : "Root Y"}><EditField readOnly={ro} text={fl(e.p.y)} parse={pl} onCommit={(v) => upd({ p: { ...e.p, y: v } })} /></Row>
        <Row label="Angle"><EditField readOnly={ro} text={fa(G.angleOf({ x: 0, y: 0 }, e.d))} parse={pa} onCommit={(v) => upd({ d: { x: Math.cos(v), y: Math.sin(v) } })} /></Row>
        <RO label="Length" text={e.type === "ray" ? "Infinite (one way)" : "Infinite"} />
      </>);
    } else if (e.type === "table") {
      const L = E.tableLayout(e);
      geom = (<>
        <Row label="Position X"><EditField readOnly={ro} text={fl(e.p.x)} parse={pl} onCommit={(v) => upd({ p: { ...e.p, x: v } })} /></Row>
        <Row label="Position Y"><EditField readOnly={ro} text={fl(e.p.y)} parse={pl} onCommit={(v) => upd({ p: { ...e.p, y: v } })} /></Row>
        <RO label="Rows" text={`${e.rows.length}${e.title ? " (title" : ""}${e.title && e.header ? ", header" : !e.title && e.header ? " (header" : ""}${e.title || e.header ? ")" : ""}`} />
        <RO label="Columns" text={String(e.cols.length)} />
        <Row label="Text height"><EditField readOnly={ro} text={fl(e.h)} parse={pl} onCommit={(v) => { const r = TB.setTextHeight(e, v); if (r.error) { setErr(r.error); return "x"; } return upd({ h: r.h, rows: r.rows }); }} /></Row>
        <RO label="Table width" text={fl(L.W)} />
        <RO label="Table height" text={fl(L.Ht)} />
        <RO label="Cells" text="TABLEDIT: click a cell to type, align, add or delete rows and columns, merge" />
      </>);
    } else if (e.type === "region") {
      const outer = e.loops.filter((L) => E.loopArea(L) > 0).length;
      geom = (<>
        <RO label="Loops" text={`${outer} outer, ${e.loops.length - outer} hole${e.loops.length - outer === 1 ? "" : "s"}`} />
        <RO label="Area" text={formatArea(E.entityArea(e), units)} />
        <RO label="Perimeter" text={fl(E.entityLength(e))} />
      </>);
    } else if (e.type === "wipeout") {
      geom = (<>
        <RO label="Corners" text={String(e.pts.length)} />
        <RO label="Area" text={formatArea(E.entityArea(e), units)} />
        <RO label="Frame" text={["Hidden (WIPEOUTFRAME 0)", "Shown and plotted", "Shown, not plotted"][d.doc.settings.wipeoutFrame ?? 1]} />
      </>);
    } else if (e.type === "ellipse") {
      const A = G.len(e.ax);
      geom = (<>
        <Row label="Center X"><EditField readOnly={ro} text={fl(e.c.x)} parse={pl} onCommit={(v) => upd({ c: { ...e.c, x: v } })} /></Row>
        <Row label="Center Y"><EditField readOnly={ro} text={fl(e.c.y)} parse={pl} onCommit={(v) => upd({ c: { ...e.c, y: v } })} /></Row>
        <Row label="Major radius"><EditField readOnly={ro} text={fl(A)} parse={pl} onCommit={(v) => (v >= A * e.ratio ? upd({ ax: G.mul(e.ax, v / A), ratio: (A * e.ratio) / v }) : (setErr("The major radius cannot be smaller than the minor radius."), "x"))} /></Row>
        <Row label="Minor radius"><EditField readOnly={ro} text={fl(A * e.ratio)} parse={pl} onCommit={(v) => (v > 0 && v <= A ? upd({ ratio: v / A }) : (setErr("The minor radius must be above zero and not more than the major radius."), "x"))} /></Row>
        <Row label="Rotation"><EditField readOnly={ro} text={fa(Math.atan2(e.ax.y, e.ax.x))} parse={pa} onCommit={(v) => upd({ ax: { x: A * Math.cos(v), y: A * Math.sin(v) } })} /></Row>
        <RO label="Length" text={fl(E.entityLength(e))} />
        {C.isFullEllipse(e) && <RO label="Area" text={formatArea(E.entityArea(e), units)} />}
      </>);
    } else if (e.type === "spline") {
      geom = (<>
        <RO label="Degree" text={String(e.deg)} />
        <RO label={e.fit ? "Fit points" : "Control points"} text={String((e.fit || e.ctrl).length)} />
        <RO label="Length" text={fl(E.entityLength(e))} />
      </>);
    } else if (e.type === "hatch") {
      geom = (<>
        <Row label="Pattern"><span className="v"><select disabled={ro} value={e.pattern} onChange={(ev) => upd({ pattern: ev.target.value })}>
          {H.PATTERN_NAMES.map((n) => <option key={n} value={n}>{H.PATTERNS[n].label}</option>)}
        </select></span></Row>
        <Row label="Scale"><EditField readOnly={ro} text={String(e.scale)} parse={(t) => { const v = Number(t); return v > 0 ? { ok: true, value: v } : { ok: false }; }}
          onCommit={(v) => (H.hatchSegments({ ...e, scale: v }).tooDense && e.pattern !== "SOLID" ? (setErr("That scale makes the pattern too dense."), "x") : upd({ scale: v }))} /></Row>
        <Row label="Angle"><EditField readOnly={ro} text={fa(e.angle || 0)} parse={pa} onCommit={(v) => upd({ angle: G.normAngle(v) })} /></Row>
        <RO label="Islands" text={String(e.loops.length - 1)} />
        <RO label="Area" text={formatArea(E.entityArea(e), units)} />
        <RO label="Perimeter" text={fl(E.entityLength(e))} />
      </>);
    } else if (e.type === "insert") {
      const def = E.getBlock(e.block);
      const tags = def ? def.ents.filter((k) => k.type === "attdef") : [];
      geom = (<>
        <RO label="Block name" text={def?.name || "(missing definition)"} />
        <Row label="Position X"><EditField readOnly={ro} text={fl(e.p.x)} parse={pl} onCommit={(v) => upd({ p: { ...e.p, x: v } })} /></Row>
        <Row label="Position Y"><EditField readOnly={ro} text={fl(e.p.y)} parse={pl} onCommit={(v) => upd({ p: { ...e.p, y: v } })} /></Row>
        <Row label="Scale"><EditField readOnly={ro} text={String(+(e.s ?? 1).toFixed(6))} parse={(t) => { const v = Number(t); return v > 0 ? { ok: true, value: v } : { ok: false }; }} onCommit={(v) => upd({ s: v })} /></Row>
        <Row label="Rotation"><EditField readOnly={ro} text={fa(e.rot || 0)} parse={pa} onCommit={(v) => upd({ rot: G.normAngle(v) })} /></Row>
        <RO label="Mirrored" text={e.flip ? "Yes" : "No"} />
        <RO label="Objects inside" text={String(def?.ents.length ?? 0)} />
        {tags.length > 0 && <div className="mds-psec">Attributes</div>}
        {tags.map((a) => (
          <Row key={a.tag} label={a.tag}><EditField readOnly={ro} text={e.attrs?.[a.tag] ?? a.value ?? ""}
            parse={(t) => (String(t).length <= 1000 ? { ok: true, value: String(t) } : { ok: false })}
            onCommit={(v) => upd({ attrs: { ...(e.attrs || {}), [a.tag]: v } })} /></Row>))}
      </>);
    } else if (e.type === "attdef") {
      geom = (<>
        <Row label="Tag"><EditField readOnly={ro} text={e.tag} parse={(t) => { const v = String(t).trim().toUpperCase(); return /^[^\s]{1,100}$/.test(v) ? { ok: true, value: v } : { ok: false }; }} onCommit={(v) => upd({ tag: v })} /></Row>
        <Row label="Prompt"><EditField readOnly={ro} text={e.prompt || ""} parse={(t) => ({ ok: String(t).length <= 200, value: String(t) })} onCommit={(v) => upd({ prompt: v })} /></Row>
        <Row label="Default"><EditField readOnly={ro} text={e.value || ""} parse={(t) => ({ ok: String(t).length <= 1000, value: String(t) })} onCommit={(v) => upd({ value: v })} /></Row>
        <Row label="Height"><EditField readOnly={ro} text={fl(e.h)} parse={pl} onCommit={(v) => (v > 0 ? upd({ h: v }) : (setErr("The height must be greater than zero."), "x"))} /></Row>
      </>);
    } else if (e.type === "leader") {
      geom = (<>
        <Row label="Note"><EditField readOnly={ro} text={e.text.replace(/\n/g, " ⏎ ")}
          parse={(t) => { const v = String(t).replace(/ ?⏎ ?/g, "\n").trim(); return v.length <= 2000 ? { ok: true, value: v } : { ok: false }; }}
          onCommit={(v) => upd({ text: v })} /></Row>
        <Row label="Text height"><EditField readOnly={ro} text={fl(e.h)} parse={pl} onCommit={(v) => (v > 0 ? upd({ h: v }) : (setErr("The height must be greater than zero."), "x"))} /></Row>
        <RO label="Points" text={String(e.pts.length)} />
      </>);
    }
  }

  const ext = sel.length ? null : d.extents();
  return (
    <aside className="mds-props">
      <div className="mds-props-head"><span>Properties</span><button type="button" className="mds-ico" title="Hide properties" onClick={onToggle}>▶</button></div>
      <div className="mds-props-body">
        {err && <div className="mds-perr">{err}</div>}
        {!sel.length && (
          <>
            <div className="mds-psec">Drawing</div>
            <RO label="Objects" text={String(d.count)} />
            <RO label="Layers" text={String(d.doc.layers.length)} />
            <RO label="Current layer" text={d.currentLayer?.name || "—"} />
            <RO label="Units" text={UNIT_FORMATS.find((u) => u.id === units.format)?.label || units.format} />
            {ext && <RO label="Extents" text={`${fl(ext.maxX - ext.minX)} × ${fl(ext.maxY - ext.minY)}`} />}
            {d.doc.unreadable?.length > 0 && <RO label="Unreadable" text={`${d.doc.unreadable.length} object(s) kept aside`} />}
            <div className="mds-pnote">Select an object to see and edit its exact properties. Values accept units (e.g. 2400, 2.4m, 8&apos;6&quot;).</div>
          </>
        )}
        {general}
        {one && <div className="mds-psec">Geometry</div>}
        {geom}
        {dimSection}
        {sel.length > 1 && <div className="mds-pnote">Select a single object to edit its geometry. Layer, colour, linetype and lineweight change for all {sel.length}.</div>}
      </div>
    </aside>
  );
}

// ------------------------------------------------------------------------------------------------ layers
export function LayerManager({ ctl, onClose }) {
  const d = ctl.drawing;
  const [, force] = useState(0);
  const [err, setErr] = useState(null);
  const ro = ctl.readOnly;
  const counts = useMemo(() => { const m = {}; for (const id of d.doc.order) { const e = d.get(id); m[e.layer] = (m[e.layer] || 0) + 1; } return m; }, [d, d.rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = (label, fn) => { try { d.transact(label, fn); setErr(null); } catch (e) { setErr(e.message); } force((x) => x + 1); };
  const upd = (l, patch) => run("Layer", (tx) => tx.updateLayer({ ...l, ...patch }));
  const add = () => {
    let n = 1; while (d.layerByName(`Layer${n}`)) n++;
    run("New layer", (tx) => tx.addLayer(newLayer(d.newLayerId(), `Layer${n}`, "#000000")));
  };
  const addOffice = () => {
    const missing = OFFICE_LAYERS.filter(([n]) => !d.layerByName(n));
    if (!missing.length) { setErr("This drawing already has every office layer."); return; }
    run("Office layers", (tx) => addOfficeLayers(d, tx));
  };
  return (
    <Modal title="Layer properties" onClose={onClose} size="wide" foot={<>
      {!ro && <button type="button" className="mds-btn" onClick={add}>New layer</button>}
      {!ro && <button type="button" className="mds-btn" title={`Adds the office layers this drawing does not have yet: ${OFFICE_LAYERS.map((x) => x[0]).join(", ")}`} onClick={addOffice}>Add office layers</button>}
      <span style={{ flex: 1 }} />
      <button type="button" className="mds-btn primary" onClick={onClose}>Close</button>
    </>}>
      {err && <div className="mds-err">{err}</div>}
      <table className="mds-table">
        <thead><tr><th>Current</th><th>Name</th><th>On</th><th>Lock</th><th>Plot</th><th>Colour</th><th>Linetype</th><th>Lineweight</th><th>Objects</th><th /></tr></thead>
        <tbody>{d.doc.layers.map((l) => (
          <tr key={l.id} className={d.doc.currentLayer === l.id ? "cur" : ""}>
            <td><input type="radio" disabled={ro} checked={d.doc.currentLayer === l.id} onChange={() => run("Set current layer", (tx) => tx.set("currentLayer", l.id))} aria-label={`Make ${l.name} current`} /></td>
            <td><input disabled={ro} defaultValue={l.name} key={l.name} maxLength={60} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== l.name) upd(l, { name: v }); else e.target.value = l.name; }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); }} /></td>
            <td><button type="button" disabled={ro} className="mds-ico" title={l.visible ? "Turn off" : "Turn on"} onClick={() => upd(l, { visible: !l.visible })}>{l.visible ? "💡" : "⚫"}</button></td>
            <td><button type="button" disabled={ro} className="mds-ico" title={l.locked ? "Unlock" : "Lock"} onClick={() => upd(l, { locked: !l.locked })}>{l.locked ? "🔒" : "🔓"}</button></td>
            <td><button type="button" disabled={ro} className="mds-ico" title={l.plot ? "Plots" : "Does not plot"} onClick={() => upd(l, { plot: !l.plot })}>{l.plot ? "🖨️" : "🚫"}</button></td>
            <td><input type="color" disabled={ro} value={l.color} onChange={(e) => upd(l, { color: e.target.value })} /></td>
            <td><select disabled={ro} value={l.linetype} onChange={(e) => upd(l, { linetype: e.target.value })}>{E.LINETYPES.map((t) => <option key={t}>{t}</option>)}</select></td>
            <td><select disabled={ro} value={String(l.lineweight)} onChange={(e) => upd(l, { lineweight: Number(e.target.value) })}>{E.LINEWEIGHTS.map((w) => <option key={w} value={String(w)}>{w.toFixed(2)}</option>)}</select></td>
            <td>{counts[l.id] || 0}</td>
            <td>{!ro && <button type="button" className="mds-ico" title="Delete (only empty layers)" disabled={!!counts[l.id] || d.doc.currentLayer === l.id} onClick={() => run("Delete layer", (tx) => tx.removeLayer(l.id))}>🗑️</button>}</td>
          </tr>))}</tbody>
      </table>
      <p className="mds-note">Off = hidden and not selectable. Locked = visible but cannot be selected or changed. Every change here can be undone (Ctrl+Z).</p>
    </Modal>
  );
}

// ------------------------------------------------------------------------------------------------ units
export function UnitsDialog({ ctl, onClose }) {
  const d = ctl.drawing;
  const u = d.doc.settings.units;
  const [f, setF] = useState({ ...u, grid: d.doc.settings.grid || 100 });
  const [err, setErr] = useState(null);
  const sample = 2590.8;
  const save = () => {
    const g = parseLength(String(f.grid), defaultInputUnit(f.format));
    if (!g.ok || !(g.mm > 0)) { setErr("Grid spacing must be a positive length."); return; }
    try {
      d.transact("Units", (tx) => { tx.set("settings.units", { format: f.format, precision: Number(f.precision), fraction: Number(f.fraction), anglePrecision: Number(f.anglePrecision) }); tx.set("settings.grid", g.mm); });
      onClose();
    } catch (e) { setErr(e.message); }
  };
  return (
    <Modal title="Drawing units" size="narrow" onClose={onClose} foot={<><button type="button" className="mds-btn" onClick={onClose}>Cancel</button>{!ctl.readOnly && <button type="button" className="mds-btn primary" onClick={save}>Apply</button>}</>}>
      <label className="mds-field"><span>Units (display, and the unit of plain numbers you type)</span>
        <select value={f.format} onChange={(e) => setF({ ...f, format: e.target.value })}>{UNIT_FORMATS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
      </label>
      {f.format === "ftin"
        ? <label className="mds-field"><span>Fraction precision</span><select value={f.fraction} onChange={(e) => setF({ ...f, fraction: Number(e.target.value) })}>{[2, 4, 8, 16, 32, 64].map((x) => <option key={x} value={x}>1/{x}&quot;</option>)}</select></label>
        : <label className="mds-field"><span>Decimal places shown</span><select value={f.precision} onChange={(e) => setF({ ...f, precision: Number(e.target.value) })}>{[0, 1, 2, 3, 4, 5, 6].map((x) => <option key={x}>{x}</option>)}</select></label>}
      <label className="mds-field"><span>Angle decimal places</span><select value={f.anglePrecision} onChange={(e) => setF({ ...f, anglePrecision: Number(e.target.value) })}>{[0, 1, 2, 3, 4].map((x) => <option key={x}>{x}</option>)}</select></label>
      <label className="mds-field"><span>Grid spacing (grid snap step)</span><input value={f.grid} onChange={(e) => setF({ ...f, grid: e.target.value })} onKeyDown={(e) => e.stopPropagation()} /></label>
      <p className="mds-note">Example: 2590.8 mm shows as <strong>{formatLength(sample, f)}</strong>. Geometry is always stored exactly in millimetres; changing units never changes the drawing.</p>
      {err && <div className="mds-err">{err}</div>}
    </Modal>
  );
}

// ------------------------------------------------------------------------------------------------ object snaps
// ------------------------------------------------------------------------------------------------ text styles (STYLE)
const COMMON_FONTS = ["Arial", "Arial Narrow", "Times New Roman", "Candara", "Century Gothic", "Bahnschrift", "Bahnschrift SemiLight Condensed", "Calibri",
  "Segoe UI", "Verdana", "Tahoma", "Trebuchet MS", "Courier New", "Swis721 BT", "Swis721 Cn BT", "BankGothic Lt BT"];
export function TextStyleDialog({ ctl, onClose }) {
  const d = ctl.drawing;
  const units = d.doc.settings.units;
  const inUnit = defaultInputUnit(units.format);
  const ro = ctl.readOnly;
  const [, force] = useState(0);
  const styles = d.doc.textStyles || [];
  const [sel, setSel] = useState(() => TS.styleOf(styles, d.doc.settings.textStyle).name);
  const cur = TS.styleOf(styles, sel);
  const toForm = (s) => ({ name: s.name, font: s.font, bold: s.bold, italic: s.italic, wf: String(s.wf), oblique: String(+((s.oblique * 180) / Math.PI).toFixed(2)), h: s.h > 0 ? formatLength(s.h, units) : "" });
  const [f, setF] = useState(() => toForm(cur));
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState(null);
  const pick = (name) => { setSel(name); setF(toForm(TS.styleOf(d.doc.textStyles, name))); setErr(null); setMsg(null); };
  const draft = () => {
    const wf = Number(f.wf), ob = Number(f.oblique);
    let h = 0;
    if (String(f.h).trim()) { const r = parseLength(f.h, inUnit); if (!r.ok || !(r.mm > 0)) return { error: "Fixed height must be a length greater than zero (or empty)." }; h = r.mm; }
    if (!(wf > 0)) return { error: "Width factor must be greater than zero (1 = normal width)." };
    if (!Number.isFinite(ob) || Math.abs(ob) > 85) return { error: "Oblique angle must be between -85° and 85°." };
    return { style: { name: f.name.trim(), font: f.font.trim(), file: cur.font === f.font.trim() ? cur.file : "", bold: !!f.bold, italic: !!f.italic, wf, oblique: (ob * Math.PI) / 180, h } };
  };
  const done = (e, okMsg) => { setErr(e); setMsg(e ? null : okMsg); force((x) => x + 1); };
  const save = () => { const r = draft(); if (r.error) { done(r.error); return; } const e = TS.saveTextStyle(d, sel, r.style); if (!e) setSel(r.style.name); done(e, "Saved."); };
  const add = () => {
    let n = 1; while (styles.some((s) => s.name.toUpperCase() === `STYLE${n}`)) n++;
    const e = TS.saveTextStyle(d, null, { ...cur, name: `Style${n}` });
    if (!e) pick(`Style${n}`); else done(e);
  };
  const del = () => { const e = TS.deleteTextStyle(d, sel); if (!e) pick("Standard"); done(e, `Deleted ${sel}.`); };
  const setCurrent = (which) => done(TS.setCurrentTextStyle(d, sel, which), `${sel} is now the style for new ${which === "dim" ? "dimensions" : which === "leader" ? "notes (leaders)" : "text"}.`);
  const r = draft();
  const font = resolveFont(r.style ? TS.clean(r.style) : cur);
  const use = TS.styleUse(d.doc, sel);
  const missing = missingFonts(styles);
  const s = d.doc.settings;
  const curName = (n) => TS.styleOf(styles, n).name;
  const row = { display: "flex", gap: 8, padding: "3px 0", alignItems: "center" };
  const lab = { width: 110 };
  const fontState = font.shx ? `AutoCAD SHX font: shown with ${font.family}` : font.missing ? `Not on this computer: shown with ${font.family}` : font.family !== (r.style?.font || cur.font) ? `Installed as ${font.family}, weight ${font.weight}${font.stretch !== "normal" ? `, ${font.stretch}` : ""}` : "Installed on this computer";
  return (
    <Modal title="Text style" size="wide" onClose={onClose}
      foot={<>{!ro && <><button type="button" className="mds-btn" onClick={add}>New</button><button type="button" className="mds-btn" onClick={del} disabled={sel.toUpperCase() === "STANDARD"}>Delete</button></>}
        <span style={{ flex: 1 }} />{!ro && <button type="button" className="mds-btn primary" onClick={save}>Save style</button>}<button type="button" className="mds-btn" onClick={onClose}>Close</button></>}>
      {err && <div className="mds-perr">{err}</div>}
      {msg && <div className="mds-pnote">{msg}</div>}
      <div style={{ display: "flex", gap: 14 }}>
        <div style={{ minWidth: 220 }}>
          <select aria-label="Text styles" size={14} style={{ width: "100%" }} value={sel} onChange={(e) => pick(e.target.value)}>
            {styles.map((x) => { const rf = resolveFont(x); return <option key={x.name} value={x.name}>{x.name}{rf.missing ? " ⚠" : ""}</option>; })}
          </select>
          <div className="mds-pnote">Current: text <strong>{curName(s.textStyle)}</strong>, notes <strong>{curName(s.leaderTextStyle || s.textStyle)}</strong>, dimensions <strong>{curName(s.dimStyle?.textStyle)}</strong>.</div>
        </div>
        <div style={{ flex: 1 }}>
          <label style={row}><span style={lab}>Name</span><input aria-label="Style name" value={f.name} maxLength={255} disabled={ro || sel.toUpperCase() === "STANDARD"} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label style={row}><span style={lab}>Font</span><input aria-label="Style font" list="mds-fonts" value={f.font} maxLength={128} disabled={ro} onChange={(e) => setF({ ...f, font: e.target.value })} />
            <datalist id="mds-fonts">{COMMON_FONTS.map((x) => <option key={x} value={x} />)}</datalist></label>
          <div className="mds-pnote" data-testid="font-state" style={{ marginLeft: 118 }}>{fontState}{cur.file ? ` (AutoCAD font file: ${cur.file})` : ""}</div>
          <label style={row}><span style={lab} /><input type="checkbox" aria-label="Bold" checked={!!f.bold} disabled={ro} onChange={(e) => setF({ ...f, bold: e.target.checked })} /> Bold
            <input type="checkbox" aria-label="Italic" checked={!!f.italic} disabled={ro} onChange={(e) => setF({ ...f, italic: e.target.checked })} /> Italic</label>
          <label style={row}><span style={lab}>Width factor</span><input aria-label="Width factor" value={f.wf} disabled={ro} onChange={(e) => setF({ ...f, wf: e.target.value })} style={{ width: 80 }} /></label>
          <label style={row}><span style={lab}>Oblique angle</span><input aria-label="Oblique angle" value={f.oblique} disabled={ro} onChange={(e) => setF({ ...f, oblique: e.target.value })} style={{ width: 80 }} /> °</label>
          <label style={row}><span style={lab}>Fixed height</span><input aria-label="Fixed height" value={f.h} placeholder="none (asked each time)" disabled={ro} onChange={(e) => setF({ ...f, h: e.target.value })} /></label>
          <div data-testid="style-preview" style={{ margin: "8px 0", padding: "8px 10px", background: "#fff", color: "#000", border: "1px solid #ccc", borderRadius: 4, overflow: "hidden", whiteSpace: "nowrap" }}>
            <span style={{ font: font.css(28), display: "inline-block", transform: `scaleX(${r.style?.wf || cur.wf}) skewX(${-(r.style?.oblique ?? cur.oblique)}rad)`, transformOrigin: "left" }}>light beige laminate frame 81 1/2" AaBb</span>
          </div>
          <div className="mds-pnote">Used by {use.objects} object{use.objects === 1 ? "" : "s"}{use.settings ? " and as a current style" : ""}.</div>
          {!ro && <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button type="button" className="mds-btn" onClick={() => setCurrent("text")}>Use for new text</button>
            <button type="button" className="mds-btn" onClick={() => setCurrent("leader")}>Use for notes</button>
            <button type="button" className="mds-btn" onClick={() => setCurrent("dim")}>Use for dimensions</button>
          </div>}
        </div>
      </div>
      {missing.length > 0 && <div className="mds-perr" data-testid="missing-fonts" style={{ marginTop: 8 }}>
        Fonts this computer does not have (shown with a substitute; install them to see the drawing as in AutoCAD): {missing.map((m) => `${m.font} → ${m.substitute} (${m.styles.join(", ")})`).join("; ")}.
      </div>}
      <p className="mds-note">Fonts come from this computer; nothing is downloaded. In PDFs, Arial / Times New Roman / Courier New use the PDF's own fonts; other fonts are embedded when their licence allows it, otherwise printed in Helvetica at the same width (the plot report lists them).</p>
    </Modal>
  );
}

export function DimStyleDialog({ ctl, onClose }) {
  const d = ctl.drawing;
  const units = d.doc.settings.units;
  const inUnit = defaultInputUnit(units.format);
  const st = d.doc.settings.dimStyle || {};
  const f0 = st.fmt || null;
  const [h, setH] = useState(st.textHeight > 0 ? formatLength(st.textHeight, units) : "");
  const [arrow, setArrow] = useState(st.arrow || "arrow");
  const [as, setAs] = useState(st.arrowSize > 0 ? formatLength(st.arrowSize, units) : "");
  // number format: "units" (follow Format > Units), dec, frac, arch
  const [kind, setKind] = useState(f0?.kind || "units");
  const [decUnit, setDecUnit] = useState(f0?.kind === "dec" ? f0.unit : "mm");
  const [prec, setPrec] = useState(f0?.kind === "dec" ? f0.prec : 0);
  const [den, setDen] = useState(f0 && f0.kind !== "dec" ? f0.den : 2);
  const [stack, setStack] = useState(!!f0?.stack);
  const [lt, setLt] = useState(st.linetype || "");
  const [lw, setLw] = useState(st.lineweight > 0 ? String(st.lineweight) : "");
  const [layer, setLayer] = useState(st.layer && d.layerByName(st.layer) ? d.layerByName(st.layer).name : "");
  const [tstyle, setTstyle] = useState(TS.styleOf(d.doc.textStyles, st.textStyle).name);
  const [applyAll, setApplyAll] = useState(true);
  const [err, setErr] = useState(null);
  const count = Object.values(d.doc.entities).filter((e) => e.type === "dim").length;
  const len = (t) => { if (!String(t).trim()) return { ok: true, value: 0 }; const r = parseLength(t, inUnit); return r.ok && r.mm > 0 ? { ok: true, value: r.mm } : { ok: false }; };
  const fmt = kind === "units" ? null
    : kind === "dec" ? { kind: "dec", unit: decUnit, prec: Number(prec), trim: true, rnd: 0, mark: decUnit === "in" ? "\"" : decUnit === "ft" ? "'" : "" }
      : kind === "frac" ? { kind: "frac", den: Number(den), rnd: 0, ...(stack ? { stack: true } : {}) }
        : { kind: "arch", den: Number(den), rnd: 0, sep: "-", zeroFt: false, ...(stack ? { stack: true } : {}) };
  const sample = 2070.1;   // 81.5"
  const save = () => {
    const th = len(h), az = len(as);
    if (!th.ok) { setErr("Text height must be a length greater than zero (or empty for automatic)."); return; }
    if (!az.ok) { setErr("Arrow size must be a length greater than zero (or empty)."); return; }
    const next = { ...(th.value ? { textHeight: th.value } : {}), arrow, ...(az.value ? { arrowSize: az.value } : {}), ...(fmt ? { fmt } : {}),
      ...(lt ? { linetype: lt } : {}), ...(lw ? { lineweight: Number(lw) } : {}), ...(layer ? { layer } : {}), ...(tstyle.toUpperCase() !== "STANDARD" ? { textStyle: tstyle } : {}) };
    try {
      d.transact("Dimension style", (tx) => {
        tx.set("settings.dimStyle", next);
        if (applyAll) for (const e of Object.values(d.doc.entities)) {
          if (e.type !== "dim") continue;
          const { arrow: _a, as: _s, fmt: oldFmt, style: _ts, ...rest } = e;
          const keepFmt = e.kind === "angular" ? {} : fmt ? { fmt } : {};
          tx.update({ ...rest, ...(th.value ? { h: th.value } : {}), ...(arrow !== "arrow" ? { arrow } : {}), ...(az.value ? { as: az.value } : {}), ...(e.kind === "angular" && oldFmt ? { fmt: oldFmt } : keepFmt),
            linetype: lt || null, lineweight: lw ? Number(lw) : null, ...(tstyle.toUpperCase() !== "STANDARD" ? { style: tstyle } : {}) });
        }
      });
      onClose();
    } catch (e) { setErr(e.message); }
  };
  const office = () => {
    try {
      const r = applyOfficeStandard(d, { restyleDims: applyAll });
      ctl.engine?.log?.(`Office standard: dimension style set${r.layersAdded.length ? `, layers added: ${r.layersAdded.join(", ")}` : ""}${r.stylesAdded.length ? `, text styles added: ${r.stylesAdded.join(", ")}` : ""}${r.dimsChanged ? `, ${r.dimsChanged} dimension${r.dimsChanged === 1 ? "" : "s"} restyled` : ""}.`);
      onClose();
    } catch (e) { setErr(e.message); }
  };
  const row = { display: "flex", gap: 8, padding: "4px 0", alignItems: "center" };
  const lab = { width: 130 };
  let preview = "";
  try { preview = fmt ? formatDimValue(sample, fmt) : E.dimText(sample, units); } catch { preview = ""; }
  return (
    <Modal title="Dimension style" size="narrow" onClose={onClose}
      foot={<>{!ctl.readOnly && <button type="button" className="mds-btn" title="Office layers (dim red, text magenta, walls grey…) and the office dimension look: dashed lines, dots, 3&quot; text, inches with stacked ½" onClick={office}>Use office standard</button>}
        <span style={{ flex: 1 }} /><button type="button" className="mds-btn" onClick={onClose}>Cancel</button><button type="button" className="mds-btn primary" onClick={save}>Save</button></>}>
      {err && <div className="mds-perr">{err}</div>}
      <label style={row}><span style={lab}>Text height</span>
        <input aria-label="Text height" value={h} placeholder="automatic" onChange={(e) => setH(e.target.value)} /></label>
      <p className="mds-note">Empty = automatic: new dimensions get text that is readable at the zoom you draw them at. For plans plotted at 1:50, 2.5 mm on paper = 125 mm.</p>
      <label style={row}><span style={lab}>Ends</span>
        <select aria-label="Ends" value={arrow} onChange={(e) => setArrow(e.target.value)}>
          <option value="arrow">Arrowheads</option><option value="tick">Architectural ticks</option><option value="dot">Dots</option>
        </select></label>
      <label style={row}><span style={lab}>Arrow size</span>
        <input aria-label="Arrow size" value={as} placeholder="same as text" onChange={(e) => setAs(e.target.value)} /></label>
      <label style={row}><span style={lab}>Text style</span>
        <select aria-label="Dimension text style" value={tstyle} onChange={(e) => setTstyle(e.target.value)}>{(d.doc.textStyles || []).map((x) => <option key={x.name} value={x.name}>{x.name} ({x.font})</option>)}</select></label>
      <div className="mds-psec" style={{ marginTop: 6 }}>Numbers</div>
      <label style={row}><span style={lab}>Format</span>
        <select aria-label="Number format" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="units">As the drawing units (Format &gt; Units)</option><option value="dec">Decimal</option>
          <option value="frac">Inches with fractions (81 1/2&quot;)</option><option value="arch">Feet and inches (6&apos;-9 1/2&quot;)</option>
        </select></label>
      {kind === "dec" && <>
        <label style={row}><span style={lab}>Unit</span>
          <select aria-label="Dimension unit" value={decUnit} onChange={(e) => setDecUnit(e.target.value)}>{["mm", "cm", "m", "in", "ft"].map((u) => <option key={u}>{u}</option>)}</select></label>
        <label style={row}><span style={lab}>Decimal places</span>
          <select aria-label="Decimal places" value={String(prec)} onChange={(e) => setPrec(Number(e.target.value))}>{[0, 1, 2, 3, 4].map((x) => <option key={x}>{x}</option>)}</select></label>
      </>}
      {(kind === "frac" || kind === "arch") && <>
        <label style={row}><span style={lab}>Round to</span>
          <select aria-label="Fraction" value={String(den)} onChange={(e) => setDen(Number(e.target.value))}>{[1, 2, 4, 8, 16, 32, 64].map((x) => <option key={x} value={String(x)}>{x === 1 ? "whole inches" : `1/${x}"`}</option>)}</select></label>
        <label style={row}><input type="checkbox" aria-label="Stacked fractions" checked={stack} onChange={(e) => setStack(e.target.checked)} /> Stacked fractions (½ drawn as a small 1 over 2, as AutoCAD)</label>
      </>}
      {preview && <p className="mds-note">Example: 81.5&quot; (2070.1 mm) reads <strong data-testid="dim-format-preview">{preview}</strong>.</p>}
      <div className="mds-psec" style={{ marginTop: 6 }}>Lines and layer</div>
      <label style={row}><span style={lab}>Dimension lines</span>
        <select aria-label="Dimension linetype" value={lt} onChange={(e) => setLt(e.target.value)}><option value="">By layer</option>{E.LINETYPES.map((t) => <option key={t}>{t}</option>)}</select>
        <select aria-label="Dimension lineweight" value={lw} onChange={(e) => setLw(e.target.value)}><option value="">By layer</option>{E.LINEWEIGHTS.map((w) => <option key={w} value={String(w)}>{w.toFixed(2)} mm</option>)}</select></label>
      <label style={row}><span style={lab}>New dimensions on</span>
        <select aria-label="Dimension layer" value={layer} onChange={(e) => setLayer(e.target.value)}><option value="">The current layer</option>{d.doc.layers.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}</select></label>
      <label style={{ display: "flex", gap: 8, padding: "6px 0" }}><input type="checkbox" checked={applyAll} onChange={(e) => setApplyAll(e.target.checked)} />
        Also change the {count} existing dimension{count === 1 ? "" : "s"} in this drawing</label>
      <p className="mds-note">The text and the end marks are always solid; the linetype is for the dimension and extension lines.</p>
    </Modal>
  );
}

export function OsnapDialog({ prefs, setPref, onClose }) {
  const o = prefs.osnap;
  return (
    <Modal title="Drafting settings — snaps, tracking, cursor" size="narrow" onClose={onClose} foot={<button type="button" className="mds-btn primary" onClick={onClose}>Done</button>}>
      <label style={{ display: "flex", gap: 8, marginBottom: 10 }}><input type="checkbox" checked={prefs.osnapOn} onChange={(e) => setPref("osnapOn", e.target.checked)} /> Object snap on (F3)</label>
      {SNAP_TYPES.map((t) => (
        <label key={t} style={{ display: "flex", gap: 8, padding: "3px 0" }}>
          <input type="checkbox" checked={!!o[t]} onChange={(e) => setPref("osnap", { ...o, [t]: e.target.checked })} /> {t[0].toUpperCase() + t.slice(1)}
        </label>))}
      <p className="mds-note">Perpendicular and tangent are measured from the last point you picked.</p>
      <div className="mds-psec" style={{ marginTop: 8 }}>Tracking</div>
      <label style={{ display: "flex", gap: 8, padding: "3px 0" }}><input type="checkbox" checked={!!prefs.polar} onChange={(e) => setPref("polar", e.target.checked)} /> Polar tracking on (F10)</label>
      <label style={{ display: "flex", gap: 8, padding: "3px 0", alignItems: "center" }}>Every
        <select value={String(prefs.polarInc || 45)} onChange={(e) => setPref("polarInc", Number(e.target.value))}>
          {[...new Set([90, 45, 30, 22.5, 15, 10, 5, prefs.polarInc || 45])].map((a) => <option key={a} value={String(a)}>{a}°</option>)}
        </select></label>
      <label style={{ display: "flex", gap: 8, padding: "3px 0" }}><input type="checkbox" checked={!!prefs.otrack} onChange={(e) => setPref("otrack", e.target.checked)} /> Object snap tracking on — pause on a snap point to use it</label>
      <div className="mds-psec" style={{ marginTop: 8 }}>Cursor</div>
      <label style={{ display: "flex", gap: 8, padding: "3px 0", alignItems: "center" }}>Crosshair size
        <input type="range" min="1" max="100" step="1" aria-label="Crosshair size" value={prefs.cursorSize ?? 100} onChange={(e) => setPref("cursorSize", Number(e.target.value))} />
        <span style={{ minWidth: 70 }}>{(prefs.cursorSize ?? 100) >= 100 ? "Full screen" : `${prefs.cursorSize}% of screen`}</span></label>
      <p className="mds-note">Any polar angle (POLARANG), the pick box (PICKBOX), snap distance (APERTURE) and grips (GRIPS, GRIPSIZE): Tools › System variables, or type the name.</p>
    </Modal>
  );
}

// ------------------------------------------------------------------------------------------------ help
export function HelpDialog({ tab = "commands", query = "", shortcuts, onClose }) {
  const [t, setT] = useState(tab);
  const [q, setQ] = useState(query);
  const ql = q.trim().toLowerCase();
  const aliases = Object.entries(DEFAULT_ALIASES).reduce((m, [a, c]) => ((m[c] = [...(m[c] || []), a]), m), {});
  return (
    <Modal title="Mood Design Studio — help" size="wide" onClose={onClose} foot={<button type="button" className="mds-btn primary" onClick={onClose}>Close</button>}>
      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        {[["commands", "Commands"], ["keys", "Keyboard & mouse"], ["guide", "Getting started"], ["features", "Feature status"]].map(([k, l]) => (
          <button key={k} type="button" className={`mds-btn ${t === k ? "primary" : ""}`} onClick={() => setT(k)}>{l}</button>))}
      </div>
      {t === "commands" && <input className="mds-search" aria-label="Search commands" placeholder="Search commands (name, alias or what it does)" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />}
      {t === "commands" && (
        <table className="mds-table"><thead><tr><th>Command</th><th>Aliases</th><th>What it does</th></tr></thead>
          <tbody>{commandList().map((c) => ({ c, r: !ql ? 1 : c.name.toLowerCase() === ql || (aliases[c.name] || []).some((a) => a.toLowerCase() === ql) ? 3 : c.name.toLowerCase().startsWith(ql) ? 2 : c.name.toLowerCase().includes(ql) || c.help.toLowerCase().includes(ql) ? 1 : 0 }))
            .filter((x) => x.r).sort((a, b) => b.r - a.r).map(({ c }) => <tr key={c.name}><td><span className="mds-kbd">{c.name}</span></td><td>{(aliases[c.name] || []).map((a) => <span key={a} className="mds-kbd" style={{ marginRight: 4 }}>{a}</span>)}</td><td>{c.help}</td></tr>)}</tbody></table>)}
      {t === "keys" && <ShortcutReference shortcuts={shortcuts} />}
      {t === "guide" && (
        <div style={{ lineHeight: 1.6, maxWidth: 760 }}>
          <p><strong>If you know AutoCAD, you already know most of this.</strong></p>
          <ol>
            <li>Just start typing: <span className="mds-kbd">L</span> Enter starts LINE. The prompt at the bottom tells you what to give next, with options in [brackets] — type the capital letter or click the option button.</li>
            <li>Give points by clicking (snaps show as a yellow marker) or by typing: <span className="mds-kbd">0,0</span>, <span className="mds-kbd">@4200,0</span>, <span className="mds-kbd">@1200&lt;45</span>, or just a distance like <span className="mds-kbd">600</span> along the cursor direction.</li>
            <li>Numbers are in the drawing&apos;s units (Format &gt; Units). You can always type a unit: <span className="mds-kbd">2.4m</span>, <span className="mds-kbd">96&quot;</span>, <span className="mds-kbd">8&apos;6&quot;</span>, <span className="mds-kbd">7&apos; 4 1/2&quot;</span>.</li>
            <li>Enter or Space on an empty line finishes the step or repeats the last command. Esc cancels.</li>
            <li>Select first, then the command (or the other way round). Drag left→right for a window, right→left for crossing. Shift removes.</li>
            <li>Change exact sizes in the Properties panel on the right — type a value and press Enter.</li>
            <li>The drawing saves to the server automatically; the header shows whether it is saved. Use File &gt; Save revision to freeze a version for approval or the client.</li>
          </ol>
          <p className="mds-note">This is the Phase 1–2 foundation: lines, polylines, rectangles, circles, arcs, editing, layers, snaps and units. Text, dimensions, trim/offset/fillet, DXF and printing are the next phases (see Feature status).</p>
        </div>)}
      {t === "features" && (
        <table className="mds-table"><thead><tr><th>Phase</th><th>Area</th><th>Feature</th><th>Status</th></tr></thead>
          <tbody>{FEATURES.map(([area, f, ph, st]) => <tr key={f}><td>{ph} · {PHASE_NAMES[ph]}</td><td>{area}</td><td>{f}</td><td><span className={`mds-tag ${st.replace(" ", "")}`}>{st}</span></td></tr>)}</tbody></table>)}
    </Modal>
  );
}

// ------------------------------------------------------------------ DXF export
const EXPORT_UNIT_LABEL = { mm: "Millimetres", cm: "Centimetres", m: "Metres", in: "Inches", ft: "Feet" };
export function DxfExportDialog({ ctl, onClose }) {
  const fmt = ctl.drawing.doc.settings.units.format;
  const [unit, setUnit] = useState(EXPORT_UNITS[fmt] ? fmt : fmt === "ftin" ? "in" : "mm");
  const [done, setDone] = useState(null);
  const [err, setErr] = useState(null);
  const save = () => {
    setErr(null);
    try {
      const { text, report } = documentToDxf(JSON.parse(JSON.stringify(ctl.drawing.toJSON())), { unit });
      const name = `${String(ctl.meta.name || "drawing").replace(/[\\/:*?"<>|]+/g, " ").trim() || "drawing"}.dxf`;
      const url = URL.createObjectURL(new Blob([text], { type: "application/dxf" }));
      const a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setDone({ name, size: text.length, report });
    } catch (e) { setErr(e.message || String(e)); }
  };
  const rows = (o) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]);
  return (
    <Modal title="Export DXF" size="narrow" onClose={onClose}
      foot={<><button type="button" className="mds-btn" onClick={onClose}>Close</button><button type="button" className="mds-btn primary" onClick={save}>Export</button></>}>
      {err && <div className="mds-perr">{err}</div>}
      <label style={{ display: "flex", gap: 8, padding: "4px 0", alignItems: "center" }}><span style={{ width: 120 }}>Units in the file</span>
        <select aria-label="DXF units" value={unit} onChange={(e) => { setUnit(e.target.value); setDone(null); }}>
          {Object.keys(EXPORT_UNITS).map((k) => <option key={k} value={k}>{EXPORT_UNIT_LABEL[k]}</option>)}
        </select></label>
      <p className="mds-note">AutoCAD 2000 DXF (opens in every AutoCAD since 2000 and most CAD programs). Lines, arcs, polylines with arcs, ellipses,
        splines, text, dimensions, leaders, hatches and blocks with attributes are written as the same AutoCAD objects. One drawing unit = one {EXPORT_UNIT_LABEL[unit].toLowerCase().replace(/s$/, "")}.</p>
      {done && (
        <div className="mds-dxfdone">
          <div><strong>{done.name}</strong> — {(done.size / 1024).toFixed(0)} KB, saved to your downloads.</div>
          <div className="mds-note">Written: {rows(done.report.written).map(([k, n]) => `${n.toLocaleString()} ${k}`).join(", ") || "nothing"}</div>
          {rows(done.report.skipped).length > 0 && <div className="mds-perr">Not written: {rows(done.report.skipped).map(([k, n]) => `${n} × ${k}`).join("; ")}</div>}
        </div>
      )}
    </Modal>
  );
}
