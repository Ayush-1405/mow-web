// Mood Design Studio — the plot engine: draws a paper layout (sheet border, viewports showing model space at true scale,
// title block) into any canvas-like context. The same code paints the paper view on the screen (browser canvas) and
// writes the PDF (io/pdf.js PdfCanvas), so what you see on the layout tab is what plots.
//
// Device space: x right, y DOWN (canvas convention). `dev` = { k: device units per paper mm, ox, oy: device position of
// the sheet's bottom-left corner }. Paper space: mm, origin bottom-left of the sheet, y up.
// Plot rules: only layers that are on AND set to plot; true line weights (mm on paper); linetypes in paper mm;
// monochrome (everything black) or colour; exact circles / arcs / ellipses; text as text.
import * as G from "../core/geom.js";
import * as E from "../core/entities.js";
import * as C from "../core/curves.js";
import * as L from "../core/layout.js";
import { levelState } from "../core/levels.js";
import { hatchLines } from "./renderer.js";
import { fillTextLine, setFont } from "./textline.js";
import { fontFor } from "./fonts.js";
import { PdfDocument, textWidth, winAnsi } from "../io/pdf.js";

/** Linetype dash patterns on paper (mm). "dot" = zero-length dashes drawn with round caps. */
export const PLOT_DASH_MM = { continuous: [], dashed: [6, 3], hidden: [3, 1.5], center: [12, 2, 2, 2], dot: [0, 1.5] };
export const MIN_LW_MM = 0.05;
const FONT = "Helvetica, Arial, sans-serif";

const plotInk = (e, layer, style) => {
  if (style !== "color") return "#000000";
  const c = String(e.color || layer?.color || "#000000").toLowerCase();
  // white and near-white would vanish on paper: they plot black
  const m = c.match(/^#([0-9a-f]{6})$/);
  if (m) { const v = parseInt(m[1], 16); if (((v >> 16) & 255) > 235 && ((v >> 8) & 255) > 235 && (v & 255) > 235) return "#000000"; }
  return c;
};

/** A colour mixed 30 % with white paper (PDF pages here have no transparency). */
function tint(c) {
  const m = String(c).match(/^#([0-9a-f]{6})$/i);
  const v = m ? parseInt(m[1], 16) : 0;
  const mix = (x) => Math.round(255 - (255 - x) * 0.3).toString(16).padStart(2, "0");
  return `#${mix((v >> 16) & 255)}${mix((v >> 8) & 255)}${mix(v & 255)}`;
}

/** Model view through a viewport: model mm -> device. */
function vpView(vp, dev) {
  const s = dev.k / vp.scale;
  const ox = dev.ox + (vp.x + vp.w / 2) * dev.k, oy = dev.oy - (vp.y + vp.h / 2) * dev.k;
  // c / span: the model area the viewport shows (construction lines are cut to it; point sizes in % use its height)
  return { scale: s, c: { x: vp.cx, y: vp.cy }, span: { w: vp.w * vp.scale, h: vp.h * vp.scale }, toScreen: (p) => ({ x: ox + (p.x - vp.cx) * s, y: oy - (p.y - vp.cy) * s }) };
}
const paperPt = (dev, x, y) => ({ x: dev.ox + x * dev.k, y: dev.oy - y * dev.k });

// ---- paths (exact radii: no screen minimums)
function addPath(ctx, view, e) {
  const S = (p) => view.toScreen(p);
  if (e.type === "line") { const a = S(e.a), b = S(e.b); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); return; }
  if (e.type === "xline" || e.type === "ray") {
    const L = G.dist(e.p, view.c || e.p) + Math.hypot(view.span?.w || 1e5, view.span?.h || 1e5);
    const a = S(e.type === "ray" ? e.p : G.add(e.p, G.mul(e.d, -L))), b = S(G.add(e.p, G.mul(e.d, L)));
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); return;
  }
  if (e.type === "wipeout") { e.pts.forEach((p, i) => { const q = S(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.closePath(); return; }
  if (e.type === "polyline") {
    const n = e.pts.length;
    const seg = (i, a, b) => {
      const bu = e.b?.[i] || 0;
      if (Math.abs(bu) > 1e-12 && G.dist(a, b) > 1e-12) {
        const arc = G.bulgeArc(a, b, bu), c = S(arc.c), sA = G.angleOf(arc.c, a), th = 4 * Math.atan(bu);
        ctx.arc(c.x, c.y, arc.r * view.scale, -sA, -(sA + th), th > 0);
      } else { const s = S(b); ctx.lineTo(s.x, s.y); }
    };
    e.pts.forEach((p, i) => { if (!i) { const s = S(p); ctx.moveTo(s.x, s.y); } else seg(i - 1, e.pts[i - 1], p); });
    if (e.closed && n >= 2) { seg(n - 1, e.pts[n - 1], e.pts[0]); ctx.closePath(); }
    return;
  }
  if (e.type === "circle") { const c = S(e.c), r = e.r * view.scale; ctx.moveTo(c.x + r, c.y); ctx.arc(c.x, c.y, r, 0, G.TAU); return; }
  if (e.type === "arc") {
    const c = S(e.c), r = e.r * view.scale, sw = G.ccwSweep(e.a0, e.a1) || G.TAU;
    ctx.moveTo(c.x + r * Math.cos(-e.a0), c.y + r * Math.sin(-e.a0));
    ctx.arc(c.x, c.y, r, -e.a0, -(e.a0 + sw), true);
    return;
  }
  if (e.type === "ellipse") {
    const c = S(e.c), A = G.len(e.ax), rot = Math.atan2(e.ax.y, e.ax.x), sw = C.ellipseSweep(e), st = S(C.ellipsePoint(e, e.t0));
    ctx.moveTo(st.x, st.y);
    ctx.ellipse(c.x, c.y, A * view.scale, A * e.ratio * view.scale, -rot, -e.t0, -(e.t0 + sw), true);
    return;
  }
  if (e.type === "spline") { E.curvePoints(e).forEach((p, i) => { const q = S(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); return; }
  if (e.type === "hatch") { for (const lp of e.loops) { lp.forEach((p, i) => { const q = S(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.closePath(); } }
}
function polyPath(ctx, view, pts) {
  pts.forEach((p, i) => { const q = view.toScreen(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
  ctx.closePath();
}
function segsPath(ctx, view, segs) { for (const [a, b] of segs) { const p = view.toScreen(a), q = view.toScreen(b); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); } }
function arcsPath(ctx, view, arcs) {
  for (const a of arcs) {
    if (a.a0 === a.a1) continue;   // dot arrowheads are filled separately
    const c = view.toScreen(a.c), r = a.r * view.scale, sw = G.ccwSweep(a.a0, a.a1) || G.TAU;
    ctx.moveTo(c.x + r * Math.cos(-a.a0), c.y + r * Math.sin(-a.a0));
    ctx.arc(c.x, c.y, r, -a.a0, -(a.a0 + sw), true);
  }
}

const V_BASE = { top: "top", middle: "middle", bottom: "bottom", baseline: "alphabetic" };
/** The text styles of the drawing being plotted (set by drawSheet). */
let textStyles = null;
function drawText(ctx, view, t, ink) {
  const size = t.h * view.scale;
  if (!(size > 0)) return;
  const s = view.toScreen(t.p), lines = E.textLines(t), step = size * (t.ls > 0 ? t.ls : E.TEXT_LINE_SPACING), n = lines.length;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(-(t.rot || 0));
  // the text's style, as on screen: its font (the PDF writer picks the PDF font for it), width factor, oblique angle
  const f = fontFor(textStyles, t.style);
  const wf = t.wf > 0 ? t.wf : f.wf;
  if (wf !== 1) ctx.scale(wf, 1);
  if (f.oblique) ctx.transform(1, 0, -Math.tan(f.oblique), 1, 0, 0);
  ctx.fillStyle = ink;
  setFont(ctx, f.css(size));
  ctx.textAlign = t.hAlign === "center" ? "center" : t.hAlign === "right" ? "right" : "left";
  ctx.textBaseline = V_BASE[t.vAlign] || "alphabetic";
  const y0 = t.vAlign === "middle" ? -((n - 1) * step) / 2 : t.vAlign === "bottom" ? -(n - 1) * step : 0;
  ctx.setLineDash([]);
  lines.forEach((l, i) => fillTextLine(ctx, l, 0, y0 + i * step, size, f.css, t.stack || false, t.tol || null));
  ctx.restore();
}

/** Draw one model object (and the parts of blocks) through a viewport. */
function drawEntity(ctx, view, e, env, depth = 0) {
  const layer = env.layers.get(e.layer);
  if (depth && layer && (!layer.visible || layer.frozen || layer.plot === false)) return;
  const ink = plotInk(e, layer, env.style);
  const lw = Math.max(MIN_LW_MM, e.lineweight ?? layer?.lineweight ?? 0.25) * env.k;
  env.stats.objects += depth ? 0 : 1;
  { const parts = E.partsOf(e); if (parts) { if (depth < 16) for (const c of parts) drawEntity(ctx, view, c, env, depth + 1); return; } }
  if (e.type === "text") { drawText(ctx, view, e, ink); return; }
  if (e.type === "attdef") { drawText(ctx, view, E.asTag(e), ink); return; }
  ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineWidth = lw; ctx.lineCap = "round"; ctx.lineJoin = "round";
  if (e.type === "dim" || e.type === "leader") {
    const g = e.type === "dim" ? E.dimGeometry(e, env.units) : E.leaderGeometry(e);
    if (e.type === "dim") {
      // each part in its colour, linetype and lineweight (Dimension Style Manager); end marks, frames, centre marks solid
      const partInk = (k) => { const c = E.dimPartStyle(e, k).color; return c ? plotInk({ color: c }, null, env.style) : ink; };
      if (g.textFill) {
        ctx.fillStyle = g.textFill.mode === 2 && g.textFill.color ? plotInk({ color: g.textFill.color }, null, env.style) : "#ffffff";
        ctx.beginPath(); polyPath(ctx, view, g.textFill.pts); ctx.fill();
      }
      for (const part of g.parts) {
        const ps = E.dimPartStyle(e, part.k);
        const plt = ps.linetype || layer?.linetype || "continuous";
        ctx.lineWidth = Math.max(MIN_LW_MM, ps.lineweight ?? layer?.lineweight ?? 0.25) * env.k; ctx.strokeStyle = partInk(part.k);
        ctx.setLineDash((PLOT_DASH_MM[plt] || []).map((v) => v * env.k));
        ctx.beginPath(); segsPath(ctx, view, part.segs); arcsPath(ctx, view, part.arcs); ctx.stroke();
      }
      ctx.setLineDash([]); ctx.fillStyle = partInk("mark");
      for (const f of g.fills) { ctx.beginPath(); if (f.c) { const c = view.toScreen(f.c); ctx.arc(c.x, c.y, f.r * view.scale, 0, G.TAU); } else polyPath(ctx, view, f.pts); ctx.fill(); }
      if (g.text) drawText(ctx, view, g.text, partInk("text"));
      return;
    }
    ctx.setLineDash([]); ctx.beginPath(); segsPath(ctx, view, g.segments); if (g.arcs) arcsPath(ctx, view, g.arcs); ctx.stroke();
    if (g.text) drawText(ctx, view, g.text, ink);
    return;
  }
  if (e.type === "hatch") {
    ctx.setLineDash([]);
    if (e.pattern === "SOLID") { ctx.beginPath(); addPath(ctx, view, e); ctx.fill("evenodd"); return; }
    const r = hatchLines(e);
    if (r.tooDense) {
      // too many pattern lines to plot one by one: a light tint of the area (reported)
      env.stats.hatchTint++;
      ctx.fillStyle = tint(env.style === "color" ? ink : "#808080"); ctx.beginPath(); addPath(ctx, view, e); ctx.fill("evenodd");
      return;
    }
    ctx.beginPath();
    for (const [a, b] of r.segments) {
      const p = view.toScreen(a), q = view.toScreen(b);
      ctx.moveTo(p.x, p.y); ctx.lineTo(p.x === q.x && p.y === q.y ? q.x + 0.01 : q.x, q.y);   // dot patterns: a tiny dash with round caps
    }
    ctx.stroke();
    return;
  }
  if (e.type === "point") {
    const st = env.settings || {};
    if ((st.pdmode ?? 0) === 1) return;
    const ps = st.pdsize > 0 ? st.pdsize : ((st.pdsize < 0 ? -st.pdsize : 5) / 100) * (view.span?.h || 0);
    const g = E.pointGlyph(e.p, st.pdmode ?? 0, ps);
    ctx.setLineDash([]);
    if (g.dot) { const q = view.toScreen(e.p); ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(lw, 0.25 * env.k), 0, G.TAU); ctx.fill(); }
    ctx.beginPath(); segsPath(ctx, view, g.segs);
    if (g.circle) { const q = view.toScreen(e.p), r = g.circle * view.scale; ctx.moveTo(q.x + r, q.y); ctx.arc(q.x, q.y, r, 0, G.TAU); }
    ctx.stroke();
    return;
  }
  if (e.type === "wipeout") {
    // white paper fill hides what was plotted before it; the frame plots only with WIPEOUTFRAME 1
    ctx.setLineDash([]); ctx.beginPath(); addPath(ctx, view, e); ctx.fillStyle = "#ffffff"; ctx.fill();
    if ((env.settings?.wipeoutFrame ?? 1) === 1) ctx.stroke();
    return;
  }
  const lt = e.linetype || layer?.linetype || "continuous";
  ctx.setLineDash((PLOT_DASH_MM[lt] || []).map((v) => v * env.k));
  if (e.type === "polyline" && e.w > 0) { ctx.lineWidth = Math.max(lw, e.w * view.scale); ctx.lineCap = "butt"; }   // wide polyline: its real width
  ctx.beginPath();
  addPath(ctx, view, e);
  if (e.fill) ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Fit a value into a cell: shrink the text (down to minH) and cut it with "…" if it is still too long. Paper mm. */
export function fitText(value, maxW, h, minH = 1.8) {
  let s = String(value ?? "");
  const w = (t, hh) => textWidth(winAnsi(t).codes, hh);
  let hh = h;
  while (hh > minH && w(s, hh) > maxW) hh = Math.max(minH, hh - 0.1);
  if (w(s, hh) <= maxW) return { text: s, h: hh };
  while (s.length > 1 && w(s + "…", hh) > maxW) s = s.slice(0, -1);
  return { text: s + "…", h: hh };
}

/** Cells of the title block (paper mm, relative to its bottom-left corner): [x, y, w, h, field, label, textH]. */
export function titleBlockCells() {
  return [
    [0, 24, 60, 16, "company", "", 4.5], [0, 12, 60, 12, "project", "PROJECT", 3], [0, 0, 60, 12, "client", "CLIENT", 3],
    [60, 24, 120, 16, "title", "DRAWING TITLE", 4],
    [60, 12, 50, 12, "drawingNo", "DRAWING NO.", 3], [110, 12, 40, 12, "_scale", "SCALE", 3], [150, 12, 30, 12, "revision", "REV.", 3],
    [60, 0, 35, 12, "date", "DATE", 2.8], [95, 0, 30, 12, "drawnBy", "DRAWN", 2.8], [125, 0, 30, 12, "checkedBy", "CHECKED", 2.8], [155, 0, 25, 12, "sheet", "SHEET", 2.8],
  ];
}

function drawTitleBlock(ctx, layout, dev, units) {
  const r = L.titleBlockRect(layout);
  if (!r) return;
  const sx = r.w / L.TITLE_BLOCK.w, sy = r.h / L.TITLE_BLOCK.h;   // a small sheet shrinks the block
  const P = (x, y) => paperPt(dev, r.x + x * sx, r.y + y * sy);
  ctx.strokeStyle = "#000000"; ctx.fillStyle = "#000000"; ctx.setLineDash([]); ctx.lineCap = "butt"; ctx.lineJoin = "miter";
  const box = (x, y, w, h, lw) => { const a = P(x, y + h); ctx.lineWidth = lw * dev.k; ctx.strokeRect(a.x, a.y, w * sx * dev.k, h * sy * dev.k); };
  box(0, 0, L.TITLE_BLOCK.w, L.TITLE_BLOCK.h, 0.5);
  const fields = layout.titleBlock?.fields || {};
  for (const [x, y, w, h, key, label, th] of titleBlockCells()) {
    box(x, y, w, h, 0.18);
    const pad = 1.5;
    if (label) {
      const lt = fitText(label, (w - 2 * pad) * sx, 1.8 * Math.min(sx, sy), 1);
      const p = P(x + pad, y + h - pad);
      ctx.font = `${lt.h * dev.k}px ${FONT}`; ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillText(lt.text, p.x, p.y);
    }
    const value = key === "_scale" ? L.layoutScaleText(layout, units) : fields[key];
    if (value) {
      const vt = fitText(value, (w - 2 * pad) * sx, th * Math.min(sx, sy), 1.2);
      const p = P(x + pad, y + (label ? pad + 0.5 : h / 2 - (vt.h / sy) / 2 - 0.2));
      ctx.font = `${vt.h * dev.k}px ${FONT}`; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.fillText(vt.text, p.x, p.y);
    }
  }
}

/**
 * Draw a whole sheet. Returns stats { objects, hatchTint }.
 * opts: { units, style (overrides the layout's), viewportFrames: "plot" | "screen" }
 */
export function drawSheet(ctx, drawing, layout, dev, opts = {}) {
  textStyles = drawing.doc.textStyles;
  const env = { layers: new Map(drawing.doc.layers.map((l) => [l.id, l])), style: opts.style || layout.style || "mono", k: dev.k,
    units: opts.units || drawing.doc.settings.units, settings: drawing.doc.settings, stats: { objects: 0, hatchTint: 0 } };
  const plotLayers = new Set(drawing.doc.layers.filter((l) => l.visible && !l.frozen && l.plot !== false).map((l) => l.id));
  for (const vp of layout.viewports) {
    const tl = paperPt(dev, vp.x, vp.y + vp.h);
    ctx.save();
    ctx.beginPath(); ctx.rect(tl.x, tl.y, vp.w * dev.k, vp.h * dev.k); ctx.clip();
    const view = vpView(vp, dev), box = L.viewportModelRect(vp);
    for (const id of drawing.doc.order) {
      const e = drawing.doc.entities[id];
      // the levels shown: only the current level's objects (and those on every level) are plotted; floors in the floor
      // plan, ceilings in the ceiling plan
      if (!e || !plotLayers.has(e.layer) || levelState(drawing.doc, e) !== 1) continue;
      const b = drawing.bbox(id);
      if (!b || b.maxX < box.minX || b.minX > box.maxX || b.maxY < box.minY || b.minY > box.maxY) continue;
      drawEntity(ctx, view, e, env);
    }
    ctx.restore();
    if (vp.border !== false) {
      ctx.strokeStyle = "#000000"; ctx.lineWidth = 0.25 * dev.k; ctx.setLineDash([]); ctx.lineCap = "butt"; ctx.lineJoin = "miter";
      ctx.strokeRect(tl.x, tl.y, vp.w * dev.k, vp.h * dev.k);
    }
  }
  // sheet border and title block
  const b = L.borderRect(layout), tl = paperPt(dev, b.x, b.y + b.h);
  ctx.strokeStyle = "#000000"; ctx.lineWidth = 0.5 * dev.k; ctx.setLineDash([]); ctx.lineCap = "butt"; ctx.lineJoin = "miter";
  ctx.strokeRect(tl.x, tl.y, b.w * dev.k, b.h * dev.k);
  drawTitleBlock(ctx, layout, dev, env.units);
  return env.stats;
}

/**
 * The paper view on the screen. view: renderer View in paper mm. selected: viewport id to highlight.
 * The sheet is always white with plot colours (as it will print).
 */
export function drawPaperView(canvas, { drawing, layout, view, selected = null, themeName = "light" }) {
  const dpr = window.devicePixelRatio || 1;
  const W = Math.max(1, Math.round(view.w * dpr)), H = Math.max(1, Math.round(view.h * dpr));
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = themeName === "dark" ? "#14181d" : "#8b929b";
  ctx.fillRect(0, 0, view.w, view.h);
  const { w, h } = L.paperSize(layout);
  const o = view.toScreen({ x: 0, y: 0 }), k = view.scale;
  // the sheet with a shadow
  ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(o.x + 4, o.y - h * k + 4, w * k, h * k);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(o.x, o.y - h * k, w * k, h * k);
  ctx.save();
  ctx.beginPath(); ctx.rect(o.x, o.y - h * k, w * k, h * k); ctx.clip();
  const stats = drawSheet(ctx, drawing, layout, { k, ox: o.x, oy: o.y });
  ctx.restore();
  for (const vp of layout.viewports) {
    const a = view.toScreen({ x: vp.x, y: vp.y + vp.h });
    if (vp.id === selected) {
      ctx.strokeStyle = "#1a73e8"; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      ctx.strokeRect(a.x, a.y, vp.w * k, vp.h * k); ctx.setLineDash([]);
      ctx.fillStyle = "#1a73e8";
      for (const [gx, gy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) ctx.fillRect(a.x + gx * vp.w * k - 4, a.y + gy * vp.h * k - 4, 8, 8);
    } else if (vp.border === false) {
      ctx.strokeStyle = "rgba(26,115,232,0.5)"; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.strokeRect(a.x, a.y, vp.w * k, vp.h * k); ctx.setLineDash([]);
    }
  }
  return stats;
}

/** Viewport under a paper point (the topmost), or null. */
export function viewportAt(layout, p, tol = 0) {
  for (let i = layout.viewports.length - 1; i >= 0; i--) {
    const v = layout.viewports[i];
    if (p.x >= v.x - tol && p.x <= v.x + v.w + tol && p.y >= v.y - tol && p.y <= v.y + v.h + tol) return v;
  }
  return null;
}

/**
 * Plot layouts to one PDF (one page per layout, in the order given). Returns { bytes, report }.
 * report: { pages: [{ name, paper, size, viewports: [{scale}], objects }], hatchTint, missingChars, fonts: [{ font, how, reason }] }.
 * prepareFonts(fontSet, drawing) → Promise<notes>: chooses the PDF fonts first (render/plotfonts.js in the browser).
 */
export async function plotToPdf(drawing, layouts, { title = "Drawing", compress, style, units, prepareFonts } = {}) {
  if (!layouts.length) throw new Error("There is nothing to plot: choose at least one layout.");
  const doc = new PdfDocument({ title, subject: layouts.map((l) => l.name).join(", ") });
  const report = { pages: [], hatchTint: 0, missingChars: 0, fonts: [] };
  // which PDF font writes each text style (browser: measured / embedded fonts, render/plotfonts.js)
  const before = prepareFonts ? await prepareFonts(doc.fonts, drawing) : [];
  for (const lo of layouts) {
    const { w, h } = L.paperSize(lo);
    const ctx = doc.addPage(w, h);
    const k = ctx.W / w;
    const st = drawSheet(ctx, drawing, lo, { k, ox: 0, oy: ctx.H }, { style, units });
    report.pages.push({ name: lo.name, paper: lo.paper, orient: lo.orient, size: { w, h }, objects: st.objects,
      viewports: lo.viewports.map((v) => ({ scale: v.scale, label: L.scaleLabel(v.scale, L.isImperial(units || drawing.doc.settings.units)) })) });
    report.hatchTint += st.hatchTint;
    report.missingChars += ctx.stats.missingChars;
  }
  const bytes = await doc.toBytes(compress === undefined ? {} : { compress });
  // how each font of the drawing was written: standard PDF font, embedded, or Helvetica in its place (with the reason)
  const seen = new Set();
  for (const n of [...before, ...doc.fonts.notes]) { const k = `${n.font}|${n.how}`; if (!seen.has(k)) { seen.add(k); report.fonts.push(n); } }
  return { bytes, report };
}
