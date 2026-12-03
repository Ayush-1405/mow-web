// Mood Design Studio — the symbol library (FURNITURE, LIGHTING, ELECTRICAL; Phase 7d), as AutoCAD's tool palettes and
// DesignCenter: Furniture / Lighting / Electrical, each symbol with a drawing of it; the chosen one's size (width × depth,
// length, or symbol size) and rotation; Place closes the library and starts SYMBOL with them, so each click places one.
import React, { useMemo, useState } from "react";
import * as SY from "../../studio/core/symbols.js";
import { defaultInputUnit, formatLength, parseLength, parseAngle } from "../../studio/core/units.js";
import { Modal } from "./panels.jsx";

/** A symbol drawn as SVG (y up), in the current text colour. */
export function SymbolPreview({ sym, params, size = 64 }) {
  const v = useMemo(() => SY.previewOf(sym, params), [sym, params]);
  const sw = v.size / 60;
  return (
    <svg width={size} height={size} viewBox={v.viewBox} data-testid={`sy-preview-${sym.id}`} style={{ display: "block" }} aria-hidden="true">
      {v.items.map((it, i) => {
        if (it.kind === "circle") return <circle key={i} cx={it.cx} cy={it.cy} r={it.r} fill="none" stroke="currentColor" strokeWidth={sw} />;
        if (it.kind === "ellipse") return <ellipse key={i} cx={it.cx} cy={it.cy} rx={it.rx} ry={it.ry} transform={`rotate(${it.rot} ${it.cx} ${it.cy})`} fill="none" stroke="currentColor" strokeWidth={sw} />;
        return <path key={i} d={it.d} fill={it.fill ? "currentColor" : "none"} stroke={it.fill ? "none" : "currentColor"} strokeWidth={sw} strokeDasharray={it.dashed ? `${sw * 6} ${sw * 4}` : undefined} />;
      })}
    </svg>);
}

export function SymbolLibrary({ ctl, cat: startCat = "furniture", onClose, onPlace }) {
  const units = ctl.drawing.doc.settings.units;
  const [cat, setCat] = useState(startCat);
  const list = SY.SYMBOLS.filter((s) => s.cat === cat);
  const [sel, setSel] = useState(list[0]?.id);
  const sym = SY.symbolById(sel) || list[0];
  const def = SY.symbolParams(sym, {});
  const fmt = (v) => formatLength(v, units).replace(/ mm$/, "");
  const [f, setF] = useState(() => ({ w: fmt(def.w ?? 0), d: fmt(def.d ?? 0), sz: fmt(def.sz ?? 0), rot: "0" }));
  const [err, setErr] = useState(null);
  const pick = (s) => { const p = SY.symbolParams(s, {}); setSel(s.id); setF({ w: fmt(p.w ?? 0), d: fmt(p.d ?? 0), sz: fmt(p.sz ?? 0), rot: f.rot }); setErr(null); };
  const groups = [...new Set(list.map((s) => s.group))];
  const len = (t) => { const r = parseLength(String(t), defaultInputUnit(units.format)); return r.ok && r.mm > 0 && r.mm <= SY.MAX_SIZE ? r.mm : null; };
  const place = () => {
    const out = {};
    if (sym.cat === "furniture" || sym.linear) { out.w = len(f.w); if (out.w === null) { setErr(`${sym.linear ? "Length" : "Width"}: a length greater than 0 (up to ${SY.MAX_SIZE} mm).`); return; } }
    if (sym.cat === "furniture") { out.d = len(f.d); if (out.d === null) { setErr(`Depth: a length greater than 0 (up to ${SY.MAX_SIZE} mm).`); return; } }
    if (sym.cat !== "furniture" && !sym.linear) { out.sz = len(f.sz); if (out.sz === null) { setErr(`Size: a length greater than 0 (up to ${SY.MAX_SIZE} mm).`); return; } }
    const a = parseAngle(String(f.rot));
    if (!a.ok) { setErr("Rotation: an angle in degrees."); return; }
    onPlace({ sym, params: out, deg: a.deg });
  };
  const shown = SY.symbolParams(sym, { w: len(f.w) ?? undefined, d: len(f.d) ?? undefined, sz: len(f.sz) ?? undefined });
  return (
    <Modal title="Symbol library" size="wide" onClose={onClose}
      foot={<><span style={{ flex: 1 }} />
        <button type="button" className="mds-btn primary" data-testid="sy-place" disabled={!!ctl.readOnly} onClick={place}>Place</button>
        <button type="button" className="mds-btn" data-testid="sy-close" onClick={onClose}>Close</button></>}>
      <div className="mds-sytabs" role="tablist">
        {SY.CATEGORIES.map((c) => <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} data-testid={`sy-cat-${c.id}`} className={`mds-btn${cat === c.id ? " primary" : ""}`}
          onClick={() => { setCat(c.id); pick(SY.SYMBOLS.find((s) => s.cat === c.id)); }}>{c.label}</button>)}
      </div>
      {err && <div className="mds-perr" data-testid="sy-error">{err}</div>}
      <div className="mds-sylib">
        <div className="mds-sylist" data-testid="sy-list">
          {groups.map((g) => (
            <div key={g}>
              <div className="mds-psec">{g}</div>
              <div className="mds-sygrid">
                {list.filter((s) => s.group === g).map((s) => (
                  <button key={s.id} type="button" title={s.name} data-testid={`sy-item-${s.id}`} className={`mds-syitem${s.id === sym.id ? " sel" : ""}`} onClick={() => pick(s)}>
                    <SymbolPreview sym={s} params={{}} size={56} /><span>{s.name}</span>
                  </button>))}
              </div>
            </div>))}
        </div>
        <div className="mds-syside">
          <div className="mds-sybig"><SymbolPreview sym={sym} params={shown} size={150} /></div>
          <div data-testid="sy-name" style={{ fontWeight: 600, margin: "6px 0" }}>{sym.name}</div>
          {(sym.cat === "furniture" || sym.linear) && <label className="mds-dsrow"><span>{sym.linear ? "Length:" : "Width:"}</span><span className="mds-dsctl">
            <input aria-label={sym.linear ? "Length" : "Width"} data-testid="sy-w" value={f.w} onChange={(e) => setF({ ...f, w: e.target.value })} onKeyDown={(e) => e.stopPropagation()} style={{ width: 90 }} /></span></label>}
          {sym.cat === "furniture" && <label className="mds-dsrow"><span>Depth:</span><span className="mds-dsctl">
            <input aria-label="Depth" data-testid="sy-d" value={f.d} onChange={(e) => setF({ ...f, d: e.target.value })} onKeyDown={(e) => e.stopPropagation()} style={{ width: 90 }} /></span></label>}
          {sym.cat !== "furniture" && !sym.linear && <label className="mds-dsrow"><span>Size:</span><span className="mds-dsctl">
            <input aria-label="Size" data-testid="sy-sz" value={f.sz} onChange={(e) => setF({ ...f, sz: e.target.value })} onKeyDown={(e) => e.stopPropagation()} style={{ width: 90 }} /></span></label>}
          <label className="mds-dsrow"><span>Rotation:</span><span className="mds-dsctl">
            <input aria-label="Rotation" data-testid="sy-rot" value={f.rot} onChange={(e) => setF({ ...f, rot: e.target.value })} onKeyDown={(e) => e.stopPropagation()} style={{ width: 90 }} /> °</span></label>
          <p className="mds-pnote" data-testid="sy-note">{sym.cat === "furniture" ? (sym.base === "centre" ? "Placed by its centre." : "Placed by the middle of its back edge (against the wall).") + " Shown in the floor plan." : sym.cat === "lighting" ? "Placed by its centre" + (sym.base === "back" ? " (a wall light by the wall)" : "") + ". Shown in the ceiling plan." : "Placed by its centre. Shown in both plans."}
            {" "}Block: <span data-testid="sy-block">{SY.symbolBlockName(sym, shown)}</span>.</p>
        </div>
      </div>
    </Modal>
  );
}
