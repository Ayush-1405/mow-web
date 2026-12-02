// Mood Design Studio — in-place text editing (TEXTEDIT, double-click), as AutoCAD: the text is edited where it is drawn, in its
// font, size and angle. Single-line text and dimension text end on Enter; multiline text, notes and table cells take Enter as a
// new line and end on Ctrl+Enter, a click outside, or Close Text Editor. Esc leaves the text as it was. Table cells: Tab / Shift+Tab
// go to the next / previous cell. Multiline text and notes get the Text Editor ribbon tab (style, height, justification, width,
// width factor, symbols). The edit itself is core/textedit.js; the command is TEXTEDIT in core/commands.js.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import * as E from "../../studio/core/entities.js";
import * as G from "../../studio/core/geom.js";
import * as TE from "../../studio/core/textedit.js";
import * as TS from "../../studio/core/textstyle.js";
import { THEMES } from "../../studio/render/renderer.js";
import { fontFor } from "../../studio/render/fonts.js";
import { defaultInputUnit, formatLength, parseLength, parseNumber } from "../../studio/core/units.js";
import { Icon } from "./icons.jsx";

const MIN_PX = 11;            // text smaller than this on screen is edited enlarged (it would be unreadable)
const VA_CSS = { top: "top", middle: "middle", bottom: "bottom", baseline: "bottom" };

/** The text-like object the editor stands for (what is drawn), with the edit and the tab's settings applied for the preview. */
function previewOf(ctl, req, e, value, props) {
  const t = req.target, units = ctl.drawing.doc.settings.units;
  const shown = value || " ";
  if (t.kind === "text" || t.kind === "mtext") {
    const r = TE.applyEdit(e, t, shown, props);
    return { now: r.entity || e, was: e };
  }
  if (t.kind === "dim") { const g = E.dimGeometry(e, units).text; return { now: { ...g, value: shown, width: 0 }, was: g }; }
  if (t.kind === "leader") {
    const g = E.leaderGeometry(e).text;
    const base = g || { p: e.pts[e.pts.length - 1], h: e.h, rot: 0, value: "", hAlign: "left", vAlign: "middle", style: e.style };
    return { now: { ...base, value: shown, h: props.h ?? base.h, style: props.style ?? base.style, width: 0 }, was: g };
  }
  return null;
}
/** Screen box of a world rectangle given by its top-left corner, along-direction angle, width and height (world units). */
function screenBox(view, tl, rot, w, h) {
  const s = view.toScreen(tl);
  return { x: s.x, y: s.y, rot, w: w * view.scale, h: h * view.scale };
}
function textBoxOnScreen(view, t) {
  const c = E.textBox(t);                         // [bottom-left, bottom-right, top-right, top-left]
  return screenBox(view, c[3], t.rot || 0, G.dist(c[3], c[2]), G.dist(c[3], c[0]));
}

export function InPlaceTextEditor({ ctl, req, bump }) {
  const t = req.target;
  const ref = useRef(null);
  const [value, setValue] = useState(t.value);
  // the state the Text Editor tab reads and changes (props), and what it calls (insert a symbol, close)
  if (!ctl.tedit || ctl.tedit.req !== req) ctl.tedit = { req, props: {}, value: t.value };
  ctl.tedit.value = value;
  const props = ctl.tedit.props;
  const commit = (move = null) => { const tv = ctl.tedit; ctl.tedit = null; ctl.engine.submitTextEdit(tv.value, tv.props, move); ctl.redraw(); bump(); };
  const cancel = () => { ctl.tedit = null; ctl.engine.submitTextEdit(null); ctl.redraw(); bump(); };
  ctl.tedit.commit = commit;
  ctl.tedit.insert = (sym) => {
    const el = ref.current; if (!el) return;
    const a = el.selectionStart ?? value.length, b = el.selectionEnd ?? a;
    const next = value.slice(0, a) + sym + value.slice(b);
    setValue(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + sym.length, a + sym.length); });
  };
  // AutoCAD opens the editor with the whole text selected
  useLayoutEffect(() => { const el = ref.current; if (el) { el.focus(); el.select(); } }, [req]);
  // the ribbon draws before this editor exists: draw it again now that the Text Editor tab has something to show
  useEffect(() => { bump(); return () => { if (ctl.tedit?.req === req) ctl.tedit = null; }; }, [ctl, req]); // eslint-disable-line react-hooks/exhaustive-deps

  const e = ctl.drawing.get(req.id);
  if (!e) return null;
  const view = ctl.view, theme = THEMES[ctl.env.prefs().theme] || THEMES.light;
  const styles = ctl.drawing.doc.textStyles;
  let box, cover, fontPx, family, wf = 1, align = "left", lines = t.multiline, wrap = false, pad = 0, valign = "top";
  if (t.kind === "cell") {
    const L = E.tableLayout(e), M = E.tableMatrix(e), m = E.tableMerge(e, t.cell.r, t.cell.c);
    const r = t.cell.r, c = t.cell.c, rs = m?.rs || 1, cs = m?.cs || 1;
    const tl = G.mApply(M, { x: L.X[c], y: L.Y[r] });
    box = screenBox(view, tl, e.rot || 0, L.X[c + cs] - L.X[c], L.Y[r] - L.Y[r + rs]);
    cover = null;
    fontPx = E.tableTextHeight(e, r) * view.scale;
    family = fontFor(styles, e.style);
    const code = E.tableAlign(e, r, c);
    align = code[1] === "L" ? "left" : code[1] === "R" ? "right" : "center";
    valign = code[0] === "T" ? "top" : code[0] === "B" ? "bottom" : "middle";
    pad = E.tableMargin(e) * view.scale; wrap = true;
  } else {
    const pv = previewOf(ctl, req, e, value, props);
    box = textBoxOnScreen(view, pv.now);
    // text and multiline text are left out of the drawing while edited; a dimension's or note's text is covered instead
    cover = pv.was && (t.kind === "dim" || t.kind === "leader") ? textBoxOnScreen(view, pv.was) : null;
    fontPx = pv.now.h * view.scale;
    family = fontFor(styles, pv.now.style);
    wf = pv.now.wf > 0 ? pv.now.wf : family.wf || 1;
    align = pv.now.hAlign === "center" ? "center" : pv.now.hAlign === "right" ? "right" : "left";
    valign = VA_CSS[pv.now.vAlign] || "top";
    wrap = t.kind === "mtext" && pv.now.width > 0;
  }
  // too small to read: edit it enlarged (from the same corner)
  const k = fontPx < MIN_PX ? MIN_PX / fontPx : 1;
  const px = fontPx * k;
  const spill = t.kind === "cell" || wrap ? 0 : 2 * px;        // single-line text grows as you type: a little room ahead of the caret
  const place = (b, extra = {}) => ({
    position: "absolute", left: b.x, top: b.y, width: (b.w * k) / wf + spill, height: Math.max(b.h * k, px * 1.3),
    transform: `rotate(${-b.rot}rad) scaleX(${wf})`, transformOrigin: "0 0", ...extra,
  });
  const ink = theme.ink;
  return (
    <div className="mds-tedit" onPointerDown={(ev) => ev.stopPropagation()} onDoubleClick={(ev) => ev.stopPropagation()} data-testid="textedit">
      {cover && <div className="mds-tedit-cover" style={place(cover, { background: theme.bg, width: (cover.w * k) / wf + 4, height: cover.h * k + 4, marginLeft: -2, marginTop: -2 })} />}
      <textarea ref={ref} value={value} spellCheck={false} aria-label="Edit text" data-testid="textedit-input"
        wrap={wrap ? "soft" : "off"} rows={Math.max(1, value.split("\n").length)}
        style={place(box, {
          font: family.css(+px.toFixed(1)), lineHeight: `${px * E.TEXT_LINE_SPACING}px`, color: ink, background: theme.bg, textAlign: align,
          padding: pad ? `${pad * k}px` : 0, verticalAlign: valign, whiteSpace: wrap ? "pre-wrap" : "pre", outline: "none",
          border: `1px dashed ${theme.sel}`, resize: "none", overflow: "hidden", boxSizing: t.kind === "cell" ? "border-box" : "content-box",
        })}
        onChange={(ev) => { setValue(ev.target.value); }}
        onKeyDown={(ev) => {
          ev.stopPropagation();
          if (ev.key === "Escape") { ev.preventDefault(); cancel(); return; }
          if (ev.key === "Enter" && (!lines || ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); commit(); return; }
          if (ev.key === "Tab" && t.kind === "cell") { ev.preventDefault(); commit(ev.shiftKey ? "prev" : "next"); }
        }} />
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ the Text Editor ribbon tab
/** Shown while multiline text or a note is edited (AutoCAD's contextual Text Editor tab). The settings apply to the whole text. */
export function TextEditorTab({ ctl, bump }) {
  const req = ctl.engine.request, tv = ctl.tedit;
  const e = req && ctl.drawing.get(req.id);
  if (!e || !tv) return <div className="mds-rbody" />;
  const units = ctl.drawing.doc.settings.units, unit = defaultInputUnit(units.format);
  const props = tv.props;
  const set = (k, v) => { tv.props = { ...tv.props, [k]: v }; ctl.redraw(); bump(); };
  const styles = (ctl.drawing.doc.textStyles?.length ? ctl.drawing.doc.textStyles : [TS.STANDARD]).map((s) => s.name);
  const style = props.style ?? e.style ?? "Standard";
  const h = props.h ?? e.h;
  const isText = req.target.kind === "mtext";
  const just = props.justify ?? TE.justifyOf(e);
  const wf = props.wf ?? (e.wf || 1);
  const field = (label, text, parse, apply, testid) => (
    <label className="mds-tefield">{label}
      <input key={`${label}|${text}`} defaultValue={text} data-testid={testid}
        onKeyDown={(ev) => { ev.stopPropagation(); if (ev.key === "Enter") ev.currentTarget.blur(); }}
        onBlur={(ev) => { const r = parse(ev.currentTarget.value); if (r.ok) apply(r.value); else ev.currentTarget.value = text; }} />
    </label>);
  return (
    <div className="mds-rbody mds-texteditor" data-testid="text-editor-tab">
      <div className="mds-rgroup">
        <div className="mds-rgroup-tools mds-tecol">
          <label className="mds-tefield">Style
            <select value={style} onChange={(ev) => set("style", ev.target.value)} data-testid="te-style">
              {[...new Set([style, ...styles])].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          {field("Height", formatLength(h, units), (x) => { const r = parseLength(x, unit); return r.ok && r.mm > 0 ? { ok: true, value: r.mm } : { ok: false }; }, (v) => set("h", v), "te-height")}
        </div>
        <div className="mds-rgroup-name">Style</div>
      </div>
      {isText && (   /* leader notes have no width factor */
        <div className="mds-rgroup">
          <div className="mds-rgroup-tools mds-tecol">
            {field("Width factor", String(+wf.toFixed(3)), (x) => { const r = parseNumber(x); return r.ok && r.value > 0 ? r : { ok: false }; }, (v) => set("wf", v), "te-wf")}
          </div>
          <div className="mds-rgroup-name">Formatting</div>
        </div>
      )}
      {isText && (
        <div className="mds-rgroup">
          <div className="mds-rgroup-tools mds-tecol">
            <label className="mds-tefield">Justification
              <select value={just} onChange={(ev) => set("justify", ev.target.value)} data-testid="te-justify">
                {TE.JUSTIFY.map((j) => <option key={j} value={j}>{JUST_LABEL[j]} ({j})</option>)}
              </select>
            </label>
            {field("Width", formatLength(props.width ?? e.width, units), (x) => { const r = parseLength(x, unit); return r.ok && r.mm > 0 ? { ok: true, value: r.mm } : { ok: false }; }, (v) => set("width", v), "te-width")}
          </div>
          <div className="mds-rgroup-name">Paragraph</div>
        </div>)}
      <div className="mds-rgroup">
        <div className="mds-rgroup-tools mds-tecol">
          <label className="mds-tefield">Symbol
            <select value="" onChange={(ev) => { if (ev.target.value) tv.insert?.(ev.target.value); }} data-testid="te-symbol">
              <option value="">Insert…</option>
              {TE.SYMBOLS.map(([n, s]) => <option key={n} value={s}>{s}  {n}</option>)}
            </select>
          </label>
        </div>
        <div className="mds-rgroup-name">Insert</div>
      </div>
      <div className="mds-rgroup">
        <div className="mds-rgroup-tools">
          <button type="button" className="mds-tool big" onClick={() => tv.commit?.()} data-testid="te-close"><Icon name="close-editor" size={24} /><span>Close Text Editor</span></button>
        </div>
        <div className="mds-rgroup-name">Close</div>
      </div>
    </div>
  );
}
const JUST_LABEL = { TL: "Top Left", TC: "Top Center", TR: "Top Right", ML: "Middle Left", MC: "Middle Center", MR: "Middle Right", BL: "Bottom Left", BC: "Bottom Center", BR: "Bottom Right" };
