/* eslint-disable react-refresh/only-export-components -- small shared helpers live next to the dialogs */
// Mood Design Studio — Properties panel, Layer manager, Units, Object snaps, Help.
import React, { useEffect, useRef, useState } from "react";
import * as G from "../../studio/core/geom.js";
import * as E from "../../studio/core/entities.js";
import * as C from "../../studio/core/curves.js";
import * as H from "../../studio/core/hatch.js";
import * as AR from "../../studio/core/arch.js";
import * as AS from "../../studio/core/archstyles.js";
import * as LV from "../../studio/core/levels.js";
import * as SY from "../../studio/core/symbols.js";
import * as SC from "../../studio/core/schedules.js";
import * as WR from "../../studio/core/wiring.js";
import * as S3 from "../../studio/core/section3d.js";
import * as TG from "../../studio/core/tags.js";
import * as SO from "../../studio/core/solids.js";
import { levelText } from "../../studio/core/archupdate.js";
import * as TS from "../../studio/core/textstyle.js";
import * as DS from "../../studio/core/dimstyles.js";
import { MM_PER_UNIT } from "../../studio/core/dimformat.js";
import * as TB from "../../studio/core/table.js";
import { UNIT_FORMATS, defaultInputUnit, formatAngle, formatArea, formatLength, formatVolume, parseAngle, parseLength } from "../../studio/core/units.js";
import { SNAP_TYPES } from "../../studio/core/snap.js";
import { commandList, DEFAULT_ALIASES } from "../../studio/core/commands.js";
import { FEATURES, PHASE_NAMES } from "../../studio/features.js";
import { ShortcutReference } from "./shortcuts.jsx";
import { documentToDxf, EXPORT_UNITS } from "../../studio/io/dxfExport.js";

export const STD_COLORS = [["#ff0000", "Red"], ["#ffff00", "Yellow"], ["#00ff00", "Green"], ["#00ffff", "Cyan"], ["#0000ff", "Blue"], ["#ff00ff", "Magenta"], ["#000000", "Black / White"], ["#808080", "Grey"], ["#b45309", "Brown"]];
const VARIES = "*VARIES*";

export function Modal({ title, onClose, children, foot, size }) {
  const backRef = useRef(null);
  useEffect(() => {
    // a key being recorded (Keyboard shortcuts › Add key) may be Esc: the recorder has it, not the dialog. With a dialog
    // opened from another (Dimension Style Manager › Modify) only the top one closes.
    const k = (e) => {
      if (e.key !== "Escape" || e.target?.closest?.("[data-keycapture]")) return;
      const all = document.querySelectorAll(".mds-modal-back");
      if (backRef.current && all.length && all[all.length - 1] !== backRef.current) return;
      e.stopPropagation(); onClose();
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);
  return (
    <div ref={backRef} className="mds-modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`mds-modal ${size || ""}`} role="dialog" aria-label={title}>
        <div className="mds-modal-head"><span>{title}</span><button type="button" className="mds-ico" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="mds-modal-body">{children}</div>
        {foot && <div className="mds-modal-foot">{foot}</div>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ editable fields
export function EditField({ text, parse, onCommit, readOnly, testid }) {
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
      <input value={v} className={bad ? "bad" : ""} data-testid={testid} title={bad ? "Not a valid value — press Esc to restore" : text}
        onChange={(e) => { setV(e.target.value); setBad(false); }} onBlur={commit}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") { commit(); e.currentTarget.blur(); } if (e.key === "Escape") { setV(text); setBad(false); e.currentTarget.blur(); } }} />
    </span>
  );
}
export const Row = ({ label, children }) => <div className="mds-prow"><label title={label}>{label}</label>{children}</div>;
export const RO = ({ label, text, testid }) => <Row label={label}><span className="v ro" title={text} data-testid={testid}>{text}</span></Row>;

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
  /** Change the one selected object: patch merged in, or (whole) the object as given (to drop a setting). */
  const upd = (patch, whole = false) => apply("Properties", () => [whole ? { ...patch } : { ...one, ...patch }]);

  if (collapsed) return <aside className="mds-props collapsed"><button type="button" className="mds-ico" title="Show properties" onClick={onToggle} style={{ margin: 3 }}>◀</button></aside>;

  const common = (key) => { const vals = [...new Set(sel.map((e) => e[key] ?? null))]; return vals.length === 1 ? vals[0] : VARIES; };
  const bulk = (key, value) => apply("Properties", () => sel.map((e) => ({ ...e, [key]: value })));
  // levels (7c): the selection's level; "" = every level (not for architectural objects, which stand on one level)
  const levelsOn = LV.levelsOn(d.doc);
  const anyArch = sel.some((e) => AR.ARCH_TYPES.includes(e.type));
  const setLevel = (id) => apply("Level", () => sel.map((e) => { const { level: _l, ...rest } = e; return id ? { ...rest, level: id } : rest; }));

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
      {levelsOn && <Row label="Level">
        <span className="v"><select disabled={ro} data-testid="pr-level" value={common("level") === null ? "" : common("level")} onChange={(e) => setLevel(e.target.value)}>
          {common("level") === VARIES && <option value={VARIES}>{VARIES}</option>}
          {(!anyArch || common("level") === null) && <option value="" disabled={anyArch}>All levels</option>}
          {[...LV.levelsOf(d.doc)].reverse().map((l) => <option key={l.id} value={l.id}>{l.name} ({levelText(l.el, units)})</option>)}
        </select></span>
      </Row>}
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
      {(() => {
        // the named style (Dimension Style Manager): choosing one gives the dimensions that style's look, as AutoCAD
        const names = sel.map((e) => DS.findStyle(d.doc, e.dstyle || DS.STANDARD)?.name || DS.STANDARD);
        const v = names.every((n) => n === names[0]) ? names[0] : VARIES;
        return (
          <Row label="Dim style"><span className="v"><select aria-label="Dim style" data-testid="prop-dimstyle" disabled={ro} value={v}
            onChange={(ev) => { if (ev.target.value === VARIES) return; try { DS.applyStyleToDims(d, sel.map((e) => e.id), ev.target.value); setErr(null); } catch (x) { setErr(x.message); } }}>
            {v === VARIES && <option value={VARIES}>{VARIES}</option>}
            {DS.stylesOf(d.doc).map((st) => <option key={st.name} value={st.name}>{st.name}</option>)}
          </select></span></Row>);
      })()}
      <Row label="Text height"><EditField readOnly={ro} text={common("h") === VARIES ? VARIES : fl(common("h"))} parse={pl}
        onCommit={(v) => (v > 0 ? bulk("h", v) : (setErr("The height must be greater than zero."), "x"))} /></Row>
      <Row label="Arrows"><span className="v"><select disabled={ro} value={common("arrow") === VARIES ? VARIES : common("arrow") || "arrow"}
        onChange={(ev) => apply("Properties", () => sel.map((e) => { const { arrow: _a, ...rest } = e; return ev.target.value === "arrow" ? rest : { ...rest, arrow: ev.target.value }; }))}>
        {common("arrow") === VARIES && <option value={VARIES}>{VARIES}</option>}
        {DS.ARROWHEADS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
      </select></span></Row>
      <Row label="Arrow size"><EditField readOnly={ro} text={common("as") === VARIES ? VARIES : common("as") ? fl(common("as")) : ""}
        parse={(t) => (String(t).trim() === "" ? { ok: true, value: 0 } : pl(t))}
        onCommit={(v) => apply("Properties", () => sel.map((e) => { const { as: _s, ...rest } = e; return v > 0 ? { ...rest, as: v } : rest; }))} /></Row>
      {(() => {
        // tolerances and alternate units of these dimensions (their own, as AutoCAD's Properties > Tolerances / Alternate Units)
        const tolOf = (e) => (e.dv?.tol && !e.dv.tol.off ? e.dv.tol : null);
        const altOn = (e) => !!e.dv?.alt && !e.dv.alt.off;
        const same = (f) => { const vals = [...new Set(sel.map(f))]; return vals.length === 1 ? vals[0] : VARIES; };
        const method = same((e) => tolOf(e)?.m || "");
        const withDv = (e, key, val) => { const dv = { ...(e.dv || {}) }; if (val === undefined) delete dv[key]; else dv[key] = val; return { ...e, dv }; };
        const setMethod = (m) => apply("Properties", () => sel.map((e) => {
          if (!m) return e.dv?.tol ? withDv(e, "tol", undefined) : e;
          const t = tolOf(e) || { up: 0, lo: 0, prec: e.fmt && (e.fmt.kind === "dec" || e.fmt.kind === "sci" || e.fmt.kind === "eng") ? e.fmt.prec : 2 };
          return withDv(e, "tol", { ...t, m, ...(m === "sym" ? { lo: t.up } : {}) });
        }));
        const allTol = sel.every((e) => tolOf(e));
        const num = (key) => { const v = same((e) => tolOf(e)?.[key] ?? null); return v === VARIES ? VARIES : v === null ? "" : String(+(+v).toFixed(8)); };
        const parseNum = (t) => { const v = Number(String(t).trim()); return String(t).trim() !== "" && Number.isFinite(v) && Math.abs(v) < 1e9 ? { ok: true, value: v } : { ok: false, error: "Type a number." }; };
        const setNum = (key) => (v) => apply("Properties", () => sel.map((e) => { const t = tolOf(e); if (!t) return e; return withDv(e, "tol", { ...t, [key]: v, ...(t.m === "sym" && key === "up" ? { lo: v } : {}) }); }));
        const alt = same((e) => (altOn(e) ? "1" : "0"));
        const setAlt = (on) => apply("Properties", () => sel.map((e) => {
          if (!on) return e.dv?.alt ? withDv(e, "alt", undefined) : e;
          if (altOn(e)) return e;
          // the style's alternate units, or inches beside millimetres / millimetres beside inches
          const st = DS.findStyle(d.doc, e.dstyle || DS.STANDARD)?.alt;
          const mm = e.fmt ? (e.fmt.kind === "dec" || e.fmt.kind === "sci" ? MM_PER_UNIT[e.fmt.unit] : 25.4) : units.format === "ftin" ? 25.4 : MM_PER_UNIT[units.format] || 1;
          const a = st ? { ...st, off: undefined } : mm === 25.4 || mm === 304.8 ? { f: mm, fmt: { kind: "dec", prec: 0 } } : { f: mm / 25.4, fmt: { kind: "dec", prec: 2 } };
          delete a.off;
          return withDv(e, "alt", a);
        }));
        return <>
          <Row label="Tolerance"><span className="v"><select aria-label="Tolerance" data-testid="prop-tol" disabled={ro} value={method}
            onChange={(ev) => { if (ev.target.value !== VARIES) setMethod(ev.target.value); }}>
            {method === VARIES && <option value={VARIES}>{VARIES}</option>}
            <option value="">None</option><option value="sym">Symmetrical</option><option value="dev">Deviation</option><option value="lim">Limits</option>
          </select></span></Row>
          {allTol && <Row label="Tolerance upper"><EditField readOnly={ro} text={num("up")} parse={parseNum} onCommit={setNum("up")} testid="prop-tp" /></Row>}
          {allTol && method !== "sym" && <Row label="Tolerance lower"><EditField readOnly={ro} text={num("lo")} parse={parseNum} onCommit={setNum("lo")} testid="prop-tm" /></Row>}
          <Row label="Alt units"><span className="v"><select aria-label="Alternate units" data-testid="prop-alt" disabled={ro} value={alt}
            onChange={(ev) => { if (ev.target.value !== VARIES) setAlt(ev.target.value === "1"); }}>
            {alt === VARIES && <option value={VARIES}>{VARIES}</option>}<option value="0">Off</option><option value="1">On</option>
          </select></span></Row>
        </>;
      })()}
      <div className="mds-pnote">Leave Arrow size empty to match the text height. Changes here are this dimension&apos;s own (AutoCAD&apos;s overrides); Format &gt; Dimension style (D) changes a whole style.</div>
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
        {!e.schedule || e.schedule.follow === false
          ? <RO label="Cells" text="TABLEDIT: click a cell to type, align, add or delete rows and columns, merge" />
          : <RO label="Cells" testid="pr-sched-cells" text="Filled in from the drawing (untick Keep up to date to edit them)" />}
        {e.schedule && (() => {
          const s = e.schedule;
          const setS = (next) => upd({ ...e, schedule: next }, true);
          return (<>
            <div className="mds-psec">Schedule</div>
            <RO label="Lists" testid="pr-sched" text={`${SC.SCHEDULE_TITLES[s.kind]}${s.cat ? ` (${SY.CATEGORIES.find((c) => c.id === s.cat).label})` : ""}`} />
            {s.kind === "symbols" && <Row label="Symbols"><span className="v"><select disabled={ro} data-testid="pr-sched-cat" value={s.cat || ""}
              onChange={(ev) => { const { cat: _c, ...rest } = s; setS(ev.target.value ? { ...rest, cat: ev.target.value } : rest); }}>
              <option value="">All</option>{SY.CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></span></Row>}
            {LV.levelsOn(d.doc) && <Row label="Levels"><span className="v"><select disabled={ro} data-testid="pr-sched-levels" value={s.all ? "all" : "own"}
              onChange={(ev) => { const { all: _a, ...rest } = s; setS(ev.target.value === "all" ? { ...rest, all: true } : rest); }}>
              <option value="own">Its own level</option><option value="all">All levels</option></select></span></Row>}
            <Row label="Keep up to date"><span className="v"><input type="checkbox" disabled={ro} data-testid="pr-sched-follow" checked={s.follow !== false}
              title="Ticked: the schedule is filled in again whenever the drawing changes. Unticked: it stays as it is and its cells can be edited."
              onChange={(ev) => { const { follow: _f, ...rest } = s; setS(ev.target.checked ? rest : { ...rest, follow: false }); }} /></span></Row>
          </>);
        })()}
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
      // a library symbol (7d): its size changes by swapping to the block of that size (made when the drawing lacks it)
      const sy = SY.symbolOfInsert(e, E.getBlock);
      const resize = (patch) => {
        const p = SY.symbolParams(sy.sym, { ...sy.params, ...patch });
        if (Object.keys(patch).some((k) => Math.abs(p[k] - patch[k]) > 1e-6)) { setErr(`A size from more than 0 to ${SY.MAX_SIZE} mm.`); return "x"; }
        try { d.transact("Symbol size", (tx) => { const id = SY.ensureSymbolBlock(tx, d.doc, E.newBlockId, sy.sym, p); tx.update({ ...e, block: id }); }); setErr(null); return null; }
        catch (x) { setErr(x.message); return "x"; }
      };
      // a section or elevation drawing (8b): which mark it belongs to, and whether it is up to date
      const mark = def?.secview ? d.doc.order.map((id) => d.doc.entities[id]).find((m) => m?.type === "section" && m.blk === def.id) : null;
      const vstale = mark ? S3.viewStale(d.doc, mark) : null;
      geom = (<>
        <RO label="Block name" testid="pr-block-name" text={def?.name || "(missing definition)"} />
        {def?.secview && <Row label="Drawing"><span className="v" style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span className="ro" data-testid="pr-view-state">{!mark ? "Its mark was erased" : vstale ? "Out of date" : "Up to date"}</span>
          {!ro && mark && <button type="button" className="mds-btn" data-testid="pr-view-update" onClick={() => { ctl.setSelection([e.id]); ctl.run("SECTIONUPDATE"); }}>Update</button>}</span></Row>}
        {sy && <>
          <RO label="Symbol" testid="pr-sym" text={`${sy.sym.name} (${SY.categoryOf(sy.sym).label})`} />
          {(sy.sym.cat === "furniture" || sy.sym.linear) && <Row label={sy.sym.linear ? "Length" : "Width"}><EditField readOnly={ro} testid="pr-sym-w" text={fl(sy.params.w)} parse={pl} onCommit={(v) => resize({ w: v })} /></Row>}
          {sy.sym.cat === "furniture" && <Row label="Depth"><EditField readOnly={ro} testid="pr-sym-d" text={fl(sy.params.d)} parse={pl} onCommit={(v) => resize({ d: v })} /></Row>}
          {sy.sym.cat !== "furniture" && !sy.sym.linear && <Row label="Symbol size"><EditField readOnly={ro} testid="pr-sym-sz" text={fl(sy.params.sz)} parse={pl} onCommit={(v) => resize({ sz: v })} /></Row>}
          {SY.isWiredSymbol(sy.sym) && <>
            <Row label="Load (W)"><EditField readOnly={ro} testid="pr-sym-load" text={String(WR.loadOf(e))}
              parse={(t) => { const v = Number(String(t).replace(/\s*w$/i, "")); return Number.isFinite(v) && v >= 0 && v <= 1e6 ? { ok: true, value: v } : { ok: false }; }}
              onCommit={(v) => { const { load: _l, ...rest } = e; return upd(v === SY.symbolLoad(sy.sym, sy.params) ? rest : { ...rest, load: v }, true); }} /></Row>
            <RO label="Circuit" testid="pr-sym-circuit" text={WR.circuitOfSymbol(d.doc, e.id) || "Not wired"} />
          </>}
        </>}
        <Row label="Shown in"><span className="v"><select disabled={ro} data-testid="pr-plan" value={e.plan || ""} onChange={(ev) => { const { plan: _p, ...rest } = e; upd(ev.target.value ? { ...rest, plan: ev.target.value } : rest, true); }}>
          <option value="">Both plans</option><option value="floor">Floor plan</option><option value="ceiling">Ceiling plan</option></select></span></Row>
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
    } else if (e.type === "wall") {
      const chord = G.dist(e.a, e.b), u = G.mul(G.sub(e.b, e.a), 1 / chord);
      const L = AR.wallLength(e);
      const info = AR.wallInfo(e, Object.values(d.doc.entities).filter((x) => x?.type === "opening"));
      const posLen = (v) => (v > 0 ? { ok: true, value: v } : { ok: false });
      const styles = AS.wallStylesOf(d.doc), wst = AS.wallStyleOf(d.doc, e.style);
      const mats = AS.materialsOf(d.doc);
      const curved = !!e.bulge;
      const radius = curved ? chord / (2 * Math.sin((4 * Math.atan(Math.abs(e.bulge))) / 2)) : 0;
      const setStyle = (name) => { const n = AS.styledWall(d.doc, e, name); return n ? upd(n, true) : "x"; };
      geom = (<>
        <Row label="Style"><span className="v"><select disabled={ro} data-testid="pr-wall-style" value={wst ? wst.name : ""} onChange={(ev) => setStyle(ev.target.value)}>
          <option value="">Standard (no style)</option>{e.style && !wst && <option value={e.style}>{e.style} (missing)</option>}
          {styles.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}</select></span></Row>
        {wst
          ? <>
            <RO label="Width" testid="pr-wall-width" text={`${fl(e.t)} (from its style)`} />
            <RO label="Use" text={wst.use === "external" ? "External wall" : "Internal wall"} />
            <RO label="Components" testid="pr-wall-comps" text={(e.flip ? [...wst.comps].reverse() : wst.comps).map((c) => `${c.material} ${fl(c.t)}`).join(" | ")} />
            <Row label="Flip components"><span className="v"><input type="checkbox" disabled={ro} data-testid="pr-wall-flip" checked={!!e.flip}
              onChange={(ev) => { const { flip: _f, ...rest } = e; upd(ev.target.checked ? { ...rest, flip: true } : rest, true); }} /></span></Row>
          </>
          : <Row label="Width"><EditField readOnly={ro} testid="pr-wall-width" text={fl(e.t)} parse={pl} onCommit={(v) => (v > 0 ? upd({ t: v }) : (setErr("The width must be greater than zero."), "x"))} /></Row>}
        <Row label="Height"><EditField readOnly={ro} testid="pr-wall-height" text={fl(e.h)} parse={pl} onCommit={(v) => (v > 0 ? upd({ h: v }) : (setErr("The height must be greater than zero."), "x"))} /></Row>
        <Row label="Base elevation"><EditField readOnly={ro} text={fl(e.base || 0)} parse={pl} onCommit={(v) => upd({ base: v })} /></Row>
        <Row label="Justify"><span className="v"><select disabled={ro} data-testid="pr-wall-just" value={e.just || "center"} onChange={(ev) => upd({ just: ev.target.value })}>
          {AR.JUSTIFY.map((j) => <option key={j} value={j}>{j[0].toUpperCase() + j.slice(1)}</option>)}</select></span></Row>
        <Row label="Shape"><span className="v"><select disabled={ro} data-testid="pr-wall-shape" value={curved ? "curved" : "straight"}
          onChange={(ev) => { if (ev.target.value === "straight") { const { bulge: _b, ...rest } = e; upd(rest, true); } else upd({ bulge: AR.bulgeForRadius(e.a, e.b, chord, 1) }); }}>
          <option value="straight">Straight</option><option value="curved">Curved</option></select></span></Row>
        {curved && <Row label="Radius"><EditField readOnly={ro} testid="pr-wall-radius" text={fl(radius)} parse={pl}
          onCommit={(v) => { const k = AR.bulgeForRadius(e.a, e.b, v, Math.sign(e.bulge)); return k === null ? (setErr(`The radius must be at least half the distance between the ends (${fl(chord / 2)}).`), "x") : upd({ bulge: k }); }} /></Row>}
        {curved
          ? <RO label="Length" testid="pr-wall-length" text={fl(L)} />
          : <Row label="Length"><EditField readOnly={ro} testid="pr-wall-length" text={fl(L)} parse={(t) => { const r = pl(t); return r.ok ? posLen(r.value) : r; }} onCommit={(v) => upd({ b: G.add(e.a, G.mul(u, v)) })} /></Row>}
        {!curved && <RO label="Angle" text={fa(G.angleOf(e.a, e.b))} />}
        {!wst && <Row label="Material"><span className="v"><select disabled={ro} data-testid="pr-wall-material" value={e.material || ""} onChange={(ev) => { const { material: _m, ...rest } = e; upd(ev.target.value ? { ...rest, material: ev.target.value } : rest, true); }}>
          <option value="">(none)</option>{e.material && !mats.some((m) => m.name.toLowerCase() === e.material.toLowerCase()) && <option value={e.material}>{e.material}</option>}
          {mats.map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}</select></span></Row>}
        {!wst && <Row label="Fill"><span className="v"><select disabled={ro} value={e.fill || "none"} onChange={(ev) => upd({ fill: ev.target.value === "none" ? undefined : ev.target.value })}>
          <option value="none">None</option>{H.PATTERN_NAMES.map((n) => <option key={n} value={n}>{H.PATTERNS[n].label}</option>)}</select></span></Row>}
        <RO label="Plan area" text={formatArea(info.plan, units)} />
        <RO label="Face area (net)" text={formatArea(info.face, units)} />
        <RO label="Openings" text={String(Object.values(d.doc.entities).filter((x) => x?.type === "opening" && x.wall === e.id).length)} />
      </>);
    } else if (e.type === "opening") {
      const wall = d.get(e.wall);
      const others = Object.values(d.doc.entities).filter((x) => x?.type === "opening");
      const fit = (patch) => { const n = { ...e, ...patch }; const bad = wall ? AR.openingFits(wall, others, n.at, n.w, e.id) : "Its wall is gone."; return bad ? (setErr(bad), "x") : upd(patch); };
      const styles = e.kind === "door" ? AR.DOOR_STYLES : e.kind === "window" ? AR.WINDOW_STYLES : null;
      geom = (<>
        <RO label="Kind" text={{ door: "Door", window: "Window", opening: "Opening" }[e.kind]} />
        {e.kind !== "opening" && <Row label="Mark"><EditField readOnly={ro} testid="pr-op-mark" text={TG.markOf(d.doc, e)}
          parse={(t) => ({ ok: true, value: TG.cleanMark(t) })}
          onCommit={(v) => { const { mark: _m, ...rest } = e; const auto = TG.markOf(d.doc, rest); return upd(v && v !== auto ? { ...rest, mark: v } : rest, true); }} /></Row>}
        {e.kind !== "opening" && <RO label="Mark given" text={e.mark ? "By hand (clear it for the automatic mark)" : "Automatic (one for each type and size)"} />}
        {styles && <Row label="Style"><span className="v"><select disabled={ro} data-testid="pr-op-style" value={e.style} onChange={(ev) => upd({ style: ev.target.value })}>
          {styles.map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}</select></span></Row>}
        <Row label="Width"><EditField readOnly={ro} testid="pr-op-width" text={fl(e.w)} parse={pl} onCommit={(v) => (v > 0 ? fit({ w: v }) : (setErr("The width must be greater than zero."), "x"))} /></Row>
        <Row label="Height"><EditField readOnly={ro} text={fl(e.h)} parse={pl} onCommit={(v) => (v > 0 ? upd({ h: v }) : (setErr("The height must be greater than zero."), "x"))} /></Row>
        {e.kind !== "door" && <Row label="Sill height"><EditField readOnly={ro} testid="pr-op-sill" text={fl(e.sill || 0)} parse={pl} onCommit={(v) => (v >= 0 ? upd({ sill: v }) : (setErr("The sill cannot be below the floor."), "x"))} /></Row>}
        <Row label="Position along wall"><EditField readOnly={ro} testid="pr-op-at" text={fl(e.at)} parse={pl} onCommit={(v) => fit({ at: v })} /></Row>
        {e.kind === "door" && e.style === "single" && <Row label="Hinge"><span className="v"><select disabled={ro} data-testid="pr-op-hinge" value={e.hinge || "start"} onChange={(ev) => upd({ hinge: ev.target.value })}>
          <option value="start">Wall start side</option><option value="end">Wall end side</option></select></span></Row>}
        {e.kind === "door" && e.style !== "sliding" && <Row label="Opens to"><span className="v"><select disabled={ro} data-testid="pr-op-side" value={String(e.side === -1 ? -1 : 1)} onChange={(ev) => upd({ side: Number(ev.target.value) })}>
          <option value="1">Left face</option><option value="-1">Right face</option></select></span></Row>}
        {e.kind === "door" && <Row label="Frame width"><EditField readOnly={ro} text={fl(e.frame || 0)} parse={pl} onCommit={(v) => (v >= 0 ? upd({ frame: v }) : "x")} /></Row>}
        <RO label="Wall" text={wall ? `${fl(AR.wallLength(wall))} long, ${fl(wall.t)} wide${wall.bulge ? ", curved" : ""}` : "(gone)"} />
      </>);
    } else if (e.type === "room") {
      geom = (<>
        <Row label="Name"><EditField readOnly={ro} testid="pr-room-name" text={e.name || ""} parse={(t) => ({ ok: String(t).length <= 200, value: String(t).trim() })} onCommit={(v) => upd({ name: v })} /></Row>
        <Row label="Number"><EditField readOnly={ro} text={e.num || ""} parse={(t) => ({ ok: String(t).length <= 50, value: String(t).trim() })} onCommit={(v) => upd({ num: v || undefined })} /></Row>
        <Row label="Text height"><EditField readOnly={ro} text={fl(e.h)} parse={pl} onCommit={(v) => (v > 0 ? upd({ h: v }) : "x")} /></Row>
        <RO label="Area" text={formatArea(e.geom?.area || 0, units)} />
        <RO label="Perimeter" text={fl(e.geom?.perimeter || 0)} />
        <RO label="Islands" text={String(Math.max(0, (e.geom?.loops?.length || 1) - 1))} />
      </>);
    } else if (e.type === "column") {
      geom = (<>
        {e.r > 0
          ? <Row label="Diameter"><EditField readOnly={ro} text={fl(2 * e.r)} parse={pl} onCommit={(v) => (v > 0 ? upd({ r: v / 2 }) : "x")} /></Row>
          : <>
            <Row label="Width"><EditField readOnly={ro} text={fl(e.w)} parse={pl} onCommit={(v) => (v > 0 ? upd({ w: v }) : "x")} /></Row>
            <Row label="Depth"><EditField readOnly={ro} text={fl(e.d)} parse={pl} onCommit={(v) => (v > 0 ? upd({ d: v }) : "x")} /></Row>
            <Row label="Rotation"><EditField readOnly={ro} text={fa(e.rot || 0)} parse={pa} onCommit={(v) => upd({ rot: G.normAngle(v) })} /></Row>
          </>}
        <Row label="Height"><EditField readOnly={ro} text={fl(e.h ?? 3000)} parse={pl} onCommit={(v) => (v > 0 ? upd({ h: v }) : "x")} /></Row>
        <Row label="Fill"><span className="v"><select disabled={ro} value={e.fill || "SOLID"} onChange={(ev) => upd({ fill: ev.target.value })}>
          <option value="none">None</option>{H.PATTERN_NAMES.map((n) => <option key={n} value={n}>{H.PATTERNS[n].label}</option>)}</select></span></Row>
        <RO label="Area" text={formatArea(E.entityArea(e), units)} />
      </>);
    } else if (e.type === "beam") {
      geom = (<>
        <Row label="Width"><EditField readOnly={ro} text={fl(e.w)} parse={pl} onCommit={(v) => (v > 0 ? upd({ w: v }) : "x")} /></Row>
        <Row label="Depth"><EditField readOnly={ro} text={fl(e.depth ?? 450)} parse={pl} onCommit={(v) => (v > 0 ? upd({ depth: v }) : "x")} /></Row>
        <Row label="Underside elevation"><EditField readOnly={ro} text={fl(e.el ?? 2550)} parse={pl} onCommit={(v) => upd({ el: v })} /></Row>
        <RO label="Length" text={fl(G.dist(e.a, e.b))} />
      </>);
    } else if (e.type === "wire") {
      const nameOf = (id) => { const s = id && d.get(id); const w = s && WR.wiredSymbol(s); return w ? w.def.name : "Not joined"; };
      geom = (<>
        <Row label="Circuit"><EditField readOnly={ro} testid="pr-wire-circuit" text={e.circuit || ""}
          parse={(t) => { const v = String(t).trim(); if (!v) return { ok: true, value: "" }; const er = WR.circuitNameError(v); if (er) { setErr(er); return { ok: false }; } return { ok: true, value: v }; }}
          onCommit={(v) => { const { circuit: _c, ...rest } = e; return upd(v ? { ...rest, circuit: v } : rest, true); }} /></Row>
        <Row label="Shape"><span className="v"><select disabled={ro} data-testid="pr-wire-shape" value={Math.abs(e.bulge || 0) > 1e-9 ? "arc" : "straight"}
          onChange={(ev) => upd({ bulge: ev.target.value === "arc" ? 0.3 : 0 })}><option value="arc">Arc</option><option value="straight">Straight</option></select></span></Row>
        <RO label="From" testid="pr-wire-from" text={nameOf(e.from)} />
        <RO label="To" testid="pr-wire-to" text={nameOf(e.to)} />
        <RO label="Length" testid="pr-wire-length" text={fl(AR.wireLength(e))} />
      </>);
    } else if (e.type === "solid") {
      // a 3D solid (8e): the numbers it is made from; its volume worked out from them
      const mats = AS.materialsOf(d.doc);
      const pos = (msg) => (v) => (v > 0 ? upd({ [msg[0]]: v }) : (setErr(msg[1]), "x"));
      const deg = (rad) => `${Number(((rad * 180) / Math.PI).toFixed(4))}°`;
      const [zLo, zHi] = SO.solidHeights(e);
      geom = (<>
        <RO label="Kind" testid="pr-solid-kind" text={SO.KIND_LABEL[e.kind]} />
        {e.kind === "box" && <>
          <Row label="Length"><EditField readOnly={ro} testid="pr-solid-length" text={fl(e.w)} parse={pl} onCommit={pos(["w", "The length must be greater than zero."])} /></Row>
          <Row label="Width"><EditField readOnly={ro} testid="pr-solid-width" text={fl(e.d)} parse={pl} onCommit={pos(["d", "The width must be greater than zero."])} /></Row>
          <Row label="Rotation"><EditField readOnly={ro} text={fa(e.rot || 0)} parse={pa} onCommit={(v) => upd({ rot: G.normAngle(v) })} /></Row>
        </>}
        {e.kind !== "revolve" && <Row label="Height"><EditField readOnly={ro} testid="pr-solid-height" text={fl(e.h)} parse={pl} onCommit={pos(["h", "The height must be greater than zero."])} /></Row>}
        {e.kind === "revolve" && <>
          <Row label="Angle"><EditField readOnly={ro} testid="pr-solid-angle" text={deg(e.ang)} parse={pa}
            onCommit={(v) => (Math.abs(v) > 1e-9 && Math.abs(v) <= 2 * Math.PI + 1e-9 ? upd({ ang: v }) : (setErr("The angle must not be zero, and at most 360° either way."), "x"))} /></Row>
          <Row label="Start angle"><EditField readOnly={ro} text={deg(e.a0 || 0)} parse={pa} onCommit={(v) => { const { a0: _a, ...rest } = e; return upd(Math.abs(v) > 1e-12 ? { ...rest, a0: v } : rest, true); }} /></Row>
          <Row label="Upright"><span className="v"><input type="checkbox" disabled={ro} data-testid="pr-solid-up" checked={!!e.up}
            onChange={(ev) => { const { up: _u, ...rest } = e; upd(ev.target.checked ? { ...rest, up: true } : rest, true); }} /></span></Row>
          <RO label="Axis" text={`${fl(G.dist(e.a, e.b))} long, at ${fa(G.angleOf(e.a, e.b))}`} />
        </>}
        <Row label={e.kind === "revolve" && !e.up ? "Profile elevation" : "Base elevation"}><EditField readOnly={ro} testid="pr-solid-z0" text={fl(e.z0 || 0)} parse={pl} onCommit={(v) => upd({ z0: v })} /></Row>
        <Row label="Material"><span className="v"><select disabled={ro} data-testid="pr-solid-material" value={e.mat || ""} onChange={(ev) => { const { mat: _m, ...rest } = e; upd(ev.target.value ? { ...rest, mat: ev.target.value } : rest, true); }}>
          <option value="">(its colour)</option>{e.mat && !mats.some((m) => m.name.toLowerCase() === e.mat.toLowerCase()) && <option value={e.mat}>{e.mat}</option>}
          {mats.map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}</select></span></Row>
        {e.kind !== "box" && <RO label="Profile area" text={formatArea(SO.profileArea(e.loops), units)} />}
        <RO label="Bottom / top" testid="pr-solid-heights" text={`${fl(zLo)} / ${fl(zHi)}`} />
        <RO label="Volume" testid="pr-solid-volume" text={formatVolume(SO.solidVolume(e), units)} />
      </>);
    } else if (e.type === "tag") {
      // a door or window tag: its mark comes from its door or window (change it there); it follows them
      const o = d.get(e.of);
      geom = (<>
        <RO label="Mark" testid="pr-tag-mark" text={e.value} />
        <RO label="Tags" text={o ? `${o.kind === "door" ? "Door" : "Window"} ${fl(o.w)} × ${fl(o.h)}` : "(gone)"} />
        <Row label="Text height"><EditField readOnly={ro} testid="pr-tag-h" text={fl(e.h)} parse={pl} onCommit={(v) => (v > 0 ? upd({ h: v }) : (setErr("The height must be greater than zero."), "x"))} /></Row>
      </>);
    } else if (e.type === "section") {
      // a section or elevation mark (8b): its drawing is made from the 3D model; a change to the mark or the model makes it
      // out of date until it is made again (Update, or SECTIONUPDATE)
      const stale = S3.viewStale(d.doc, e);
      const rename = (v) => {
        const er = S3.markNameError(d.doc, e, v);
        if (er) { setErr(er); return "x"; }
        const r = S3.renameMark(d.doc, e, v);
        try { d.transact("Rename section", (tx) => { tx.update(r.mark); if (r.def) tx.set(`blocks.${r.def.id}`, r.def); }); setErr(null); return null; }
        catch (x) { setErr(x.message); return "x"; }
      };
      geom = (<>
        <RO label="Kind" testid="pr-sec-kind" text={e.kind === "elevation" ? `Elevation${e.room ? ` (${e.room})` : ""}` : "Section"} />
        <Row label="Name"><EditField readOnly={ro} testid="pr-sec-name" text={e.name} parse={(t) => ({ ok: true, value: String(t) })} onCommit={rename} /></Row>
        <Row label="Looks"><span className="v" style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span className="ro" data-testid="pr-sec-side">{e.side === -1 ? "Right of its line" : "Left of its line"}</span>
          {!ro && <button type="button" className="mds-btn" data-testid="pr-sec-flip" onClick={() => upd({ side: e.side === -1 ? 1 : -1 })}>Flip</button>}</span></Row>
        <Row label="Depth"><EditField readOnly={ro} testid="pr-sec-depth" text={e.depth ? fl(e.depth) : "All"}
          parse={(t) => (/^\s*all\s*$/i.test(String(t)) ? { ok: true, value: 0 } : pl(t))}
          onCommit={(v) => { if (v < 0) return "x"; const { depth: _d, ...rest } = e; return upd(v > 0 ? { ...rest, depth: v } : rest, true); }} /></Row>
        <RO label="Length" text={fl(G.dist(e.a, e.b))} />
        <Row label="Drawing"><span className="v" style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span className="ro" data-testid="pr-sec-state">{stale === null ? "None" : stale ? "Out of date" : "Up to date"}</span>
          {!ro && stale !== null && <button type="button" className="mds-btn" data-testid="pr-sec-update" onClick={() => { ctl.setSelection([e.id]); ctl.run("SECTIONUPDATE"); }}>Update</button>}</span></Row>
      </>);
    } else if (e.type === "floor" || e.type === "ceiling") {
      const isFloor = e.type === "floor";
      const mats = AS.materialsOf(d.doc);
      const room = e.room ? d.get(e.room) : null;
      const matName = isFloor ? e.finish : e.material || "";
      const matSel = (testid, onPick) => (
        <span className="v"><select disabled={ro} data-testid={testid} value={matName} onChange={(ev) => onPick(ev.target.value)}>
          {!isFloor && <option value="">(none)</option>}
          {matName && !mats.some((m) => m.name.toLowerCase() === matName.toLowerCase()) && <option value={matName}>{matName} (missing)</option>}
          {[...mats].sort((a, b) => ((b.cat === (isFloor ? "Flooring" : "Ceiling")) - (a.cat === (isFloor ? "Flooring" : "Ceiling")))).map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}</select></span>);
      geom = (<>
        <Row label="Follows room"><span className="v" style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input type="checkbox" disabled={ro || !e.room} data-testid="pr-surf-room" checked={!!e.room} title={e.room ? "Untick to keep this outline and stop following the room" : "Made from its own outline"}
            onChange={() => { const { room: _r, ...rest } = e; upd(rest, true); }} />
          <span className="ro" data-testid="pr-surf-roomname">{room ? [room.name, room.num].filter(Boolean).join(" ") || "Room" : "(its own outline)"}</span></span></Row>
        {isFloor
          ? <>
            <Row label="Finish">{matSel("pr-floor-finish", (v) => upd({ finish: v }))}</Row>
            <Row label="Finish thickness"><EditField readOnly={ro} testid="pr-floor-ft" text={fl(e.ft ?? 0)} parse={pl} onCommit={(v) => (v >= 0 ? upd({ ft: v }) : (setErr("The thickness cannot be negative."), "x"))} /></Row>
            <Row label="Floor level offset"><EditField readOnly={ro} testid="pr-floor-off" text={fl(e.off || 0)} parse={pl} onCommit={(v) => upd({ off: v })} /></Row>
            <RO label="Finished floor level" testid="pr-floor-ffl" text={e.geom?.text?.[1]?.replace(/^FFL /, "") || "—"} />
          </>
          : <>
            <Row label="Type"><span className="v"><select disabled={ro} data-testid="pr-ceil-kind" value={e.kind} onChange={(ev) => { const k = ev.target.value; const m = AR.CEILING_MATERIAL[k]; upd({ kind: k, ...(AS.materialOf(d.doc, m) ? { material: m } : {}) }); }}>
              {AR.CEILING_TYPES.map((k) => <option key={k} value={k}>{AR.CEILING_LABELS[k]}</option>)}</select></span></Row>
            <Row label="Height above floor"><EditField readOnly={ro} testid="pr-ceil-ch" text={fl(e.ch)} parse={pl} onCommit={(v) => (v > 0 ? upd({ ch: v }) : (setErr("The ceiling height must be greater than zero."), "x"))} /></Row>
            <Row label="Material">{matSel("pr-ceil-material", (v) => { const { material: _m, ...rest } = e; upd(v ? { ...rest, material: v } : rest, true); })}</Row>
            {e.kind === "grid" && <>
              <Row label="Grid X"><EditField readOnly={ro} testid="pr-ceil-gx" text={fl(e.gx ?? 600)} parse={pl} onCommit={(v) => (v >= 10 ? upd({ gx: v }) : (setErr("The grid must be at least 10 mm."), "x"))} /></Row>
              <Row label="Grid Y"><EditField readOnly={ro} testid="pr-ceil-gy" text={fl(e.gy ?? 600)} parse={pl} onCommit={(v) => (v >= 10 ? upd({ gy: v }) : (setErr("The grid must be at least 10 mm."), "x"))} /></Row>
            </>}
          </>}
        <Row label="Pattern angle"><EditField readOnly={ro} testid="pr-surf-angle" text={fa(e.angle || 0)} parse={pa} onCommit={(v) => upd({ angle: G.normAngle(v) })} /></Row>
        <Row label="Pattern from"><span className="v"><select disabled={ro} data-testid="pr-surf-from" value={e.from || "corner"} onChange={(ev) => upd({ from: ev.target.value })}>
          <option value="corner">Lower left corner</option><option value="centre">Centre</option></select></span></Row>
        <Row label="Label"><span className="v"><input type="checkbox" disabled={ro} data-testid="pr-surf-label" checked={e.label !== false}
          onChange={(ev) => { const { label: _l, ...rest } = e; upd(ev.target.checked ? rest : { ...rest, label: false }, true); }} /></span></Row>
        <Row label="Text height"><EditField readOnly={ro} text={fl(e.h || 150)} parse={pl} onCommit={(v) => (v > 0 ? upd({ h: v }) : "x")} /></Row>
        <RO label="Area" testid="pr-surf-area" text={formatArea(e.geom?.area ?? E.entityArea(e), units)} />
        {isFloor && e.ft > 0 && <RO label="Finish volume" text={`${((e.geom?.area ?? 0) * e.ft / 1e9).toFixed(3)} m³`} />}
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
