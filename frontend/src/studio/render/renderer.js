// Mood Design Studio — Canvas 2D renderer for model space.
// Two canvases: `base` (grid + drawing, redrawn only when the drawing, view or selection changes) and `overlay`
// (crosshair, previews, snap marker, selection rectangle — redrawn on every mouse move, cheap).
// View: world point (cx, cy) at the canvas centre, `scale` pixels per millimetre, world y axis up.
import * as G from "../core/geom.js";
import * as E from "../core/entities.js";
import * as C from "../core/curves.js";
import * as H from "../core/hatch.js";
import { CONSTRAINT_LABEL } from "../core/depend.js";
import { fillTextLine, setFont } from "./textline.js";
import { fontFor } from "./fonts.js";

export const THEMES = {
  light: { bg: "#ffffff", grid: "#eef0f3", gridMajor: "#d9dde3", axisX: "#e5484d", axisY: "#30a46c", ink: "#000000", sel: "#1a73e8", grip: "#1a73e8", gripHot: "#e5484d", preview: "#1a73e8", cross: "#3a3f47", snap: "#d97706", hover: "#1a73e8" },
  dark: { bg: "#212830", grid: "#2a323b", gridMajor: "#36404b", axisX: "#e5484d", axisY: "#30a46c", ink: "#ffffff", sel: "#6ea8fe", grip: "#6ea8fe", gripHot: "#ff6b6b", preview: "#6ea8fe", cross: "#c9d1d9", snap: "#fbbf24", hover: "#6ea8fe" },
};
const DASH = { continuous: [], dashed: [12, 6], hidden: [6, 4], center: [18, 4, 4, 4], dot: [2, 4] };
const PX_PER_MM_PAPER = 96 / 25.4; // lineweight display: 1 mm of lineweight at 96 dpi

export class View {
  constructor() { this.cx = 0; this.cy = 0; this.scale = 0.1; this.w = 1; this.h = 1; }
  toScreen(p) { return { x: (p.x - this.cx) * this.scale + this.w / 2, y: this.h / 2 - (p.y - this.cy) * this.scale }; }
  toWorld(s) { return { x: (s.x - this.w / 2) / this.scale + this.cx, y: (this.h / 2 - s.y) / this.scale + this.cy }; }
  worldRect() { const a = this.toWorld({ x: 0, y: this.h }), b = this.toWorld({ x: this.w, y: 0 }); return { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y }; }
  /** Zoom by factor k keeping the world point under screen point s fixed. */
  zoomAt(s, k) {
    const before = this.toWorld(s);
    this.scale = Math.min(1e4, Math.max(1e-6, this.scale * k));
    const after = this.toWorld(s);
    this.cx += before.x - after.x; this.cy += before.y - after.y;
  }
  panPixels(dx, dy) { this.cx -= dx / this.scale; this.cy += dy / this.scale; }
  fit(b, margin = 0.08) {
    if (!b || !Number.isFinite(b.minX)) { this.cx = 2500; this.cy = 2000; this.scale = Math.min(this.w / 6000, this.h / 5000) || 0.1; return; }
    const wW = Math.max(b.maxX - b.minX, 1), wH = Math.max(b.maxY - b.minY, 1);
    this.scale = Math.min((this.w * (1 - 2 * margin)) / wW, (this.h * (1 - 2 * margin)) / wH);
    this.scale = Math.min(1e4, Math.max(1e-6, this.scale));
    this.cx = (b.minX + b.maxX) / 2; this.cy = (b.minY + b.maxY) / 2;
  }
  toJSON() { return { cx: this.cx, cy: this.cy, scale: this.scale }; }
}

function setupCanvas(canvas, w, h) {
  const dpr = window.devicePixelRatio || 1;
  const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

/** Colour actually drawn: ByLayer resolves to the layer colour; black/white swap on the dark canvas (plot colour stays). */
function inkColor(e, layer, theme) {
  const c = (e.color || layer?.color || "#000000").toLowerCase();
  if (theme === THEMES.dark && c === "#000000") return "#ffffff";
  if (theme === THEMES.light && c === "#ffffff") return "#000000";
  return c;
}

/** A closed polygon (world points) added to the current path. */
function tracePoly(ctx, view, pts) {
  pts.forEach((p, i) => { const q = view.toScreen(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
  ctx.closePath();
}
export function tracePath(ctx, view, e) {
  ctx.beginPath();
  addPath(ctx, view, e);
}
function addPath(ctx, view, e) {
  { const parts = E.partsOf(e); if (parts) { for (const c of parts) addPath(ctx, view, c); return; } }
  if (e.type === "attdef") { addPath(ctx, view, E.asTag(e)); return; }
  // curves start a new sub-path (several objects of a block share one path; no stray joining line)
  if (e.type === "circle" || e.type === "arc" || e.type === "ellipse") {
    const start = view.toScreen(e.type === "ellipse" ? C.ellipsePoint(e, e.t0) : G.arcPoint(e.c, e.r, e.type === "arc" ? e.a0 : 0));
    ctx.moveTo(start.x, start.y);
  }
  if (e.type === "line") {
    const a = view.toScreen(e.a), b = view.toScreen(e.b);
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  } else if (e.type === "polyline") {
    const n = e.pts.length;
    e.pts.forEach((p, i) => {
      const s = view.toScreen(p);
      if (!i) { ctx.moveTo(s.x, s.y); return; }
      polySeg(ctx, view, e, i - 1, e.pts[i - 1], p);
    });
    if (e.closed && n >= 2) { polySeg(ctx, view, e, n - 1, e.pts[n - 1], e.pts[0]); ctx.closePath(); }
  } else if (e.type === "circle") {
    const c = view.toScreen(e.c);
    ctx.arc(c.x, c.y, Math.max(0.5, e.r * view.scale), 0, G.TAU);
  } else if (e.type === "arc") {
    const c = view.toScreen(e.c);
    const sweep = G.ccwSweep(e.a0, e.a1) || G.TAU;
    ctx.arc(c.x, c.y, Math.max(0.5, e.r * view.scale), -e.a0, -(e.a0 + sweep), true);
  } else if (e.type === "dim") {
    const g = E.dimGeometry(e);
    traceSegs(ctx, view, g.segments);
    traceArcs(ctx, view, g.arcs);
  } else if (e.type === "leader") {
    traceSegs(ctx, view, E.leaderGeometry(e).segments);
  } else if (e.type === "ellipse") {
    const c = view.toScreen(e.c), A = G.len(e.ax), rot = Math.atan2(e.ax.y, e.ax.x), sw = C.ellipseSweep(e);
    ctx.ellipse(c.x, c.y, Math.max(0.5, A * view.scale), Math.max(0.5, A * e.ratio * view.scale), -rot, -e.t0, -(e.t0 + sw), true);
  } else if (e.type === "spline") {
    E.curvePoints(e).forEach((p, i) => { const q = view.toScreen(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
  } else if (e.type === "hatch") {
    for (const L of e.loops) { L.forEach((p, i) => { const q = view.toScreen(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.closePath(); }
  } else if (e.type === "xline" || e.type === "ray") {
    // clipped to the view: far enough to leave the screen on both sides, never the 100 km used for intersections
    const wr = view.worldRect(), c = { x: (wr.minX + wr.maxX) / 2, y: (wr.minY + wr.maxY) / 2 };
    const L = G.dist(e.p, c) + Math.hypot(wr.maxX - wr.minX, wr.maxY - wr.minY);
    const a = view.toScreen(e.type === "ray" ? e.p : G.add(e.p, G.mul(e.d, -L))), b = view.toScreen(G.add(e.p, G.mul(e.d, L)));
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  } else if (e.type === "wipeout") {
    e.pts.forEach((p, i) => { const q = view.toScreen(p); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); });
    ctx.closePath();
  } else if (e.type === "point") {
    const q = view.toScreen(e.p); ctx.moveTo(q.x + 3, q.y); ctx.arc(q.x, q.y, 3, 0, G.TAU);
  } else if (e.type === "text") {
    // the outline of the text box (used for selection highlight / hover)
    E.textBox(e).forEach((p, i) => { const s = view.toScreen(p); if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y); });
    ctx.closePath();
  }
}

/** One polyline segment from a to b: straight, or the arc of its bulge (drawn in the a -> b direction). */
function polySeg(ctx, view, e, i, a, b) {
  const bu = e.b?.[i] || 0;
  if (Math.abs(bu) > 1e-12 && G.dist(a, b) > 1e-12) {
    const arc = G.bulgeArc(a, b, bu), c = view.toScreen(arc.c), sA = G.angleOf(arc.c, a), th = 4 * Math.atan(bu);
    ctx.arc(c.x, c.y, Math.max(0.5, arc.r * view.scale), -sA, -(sA + th), th > 0);
  } else { const s = view.toScreen(b); ctx.lineTo(s.x, s.y); }
}
function traceArcs(ctx, view, arcs) {
  for (const a of arcs) { const c = view.toScreen(a.c); const sw = G.ccwSweep(a.a0, a.a1) || G.TAU; ctx.moveTo(c.x + a.r * view.scale * Math.cos(-a.a0), c.y + a.r * view.scale * Math.sin(-a.a0)); ctx.arc(c.x, c.y, Math.max(0.5, a.r * view.scale), -a.a0, -(a.a0 + sw), true); }
}
function traceSegs(ctx, view, segs) {
  for (const [a, b] of segs) { const p = view.toScreen(a), q = view.toScreen(b); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); }
}
const HATCH_CACHE = new WeakMap();
/** Pattern lines of a hatch (computed once per object; objects are replaced, never changed in place). */
export function hatchLines(e) {
  let r = HATCH_CACHE.get(e);
  if (!r) { r = H.hatchSegments(e); HATCH_CACHE.set(e, r); }
  return r;
}
function drawHatch(ctx, view, e, ink) {
  if (e.pattern === "SOLID") { tracePath(ctx, view, e); ctx.fillStyle = ink; ctx.fill("evenodd"); return; }
  const r = hatchLines(e);
  // pattern spacing below ~1.5 px on screen (or too dense to compute) is shown as a light tint
  const fams = H.patternLines(e);
  const spacing = Math.min(...(fams.length ? fams : [[0, 0, 0, 0, 1]]).map((l) => Math.abs(l[4]))) * e.scale * view.scale;
  if (r.tooDense || spacing < 1.5) { tracePath(ctx, view, e); ctx.globalAlpha = 0.25 * baseAlpha; ctx.fillStyle = ink; ctx.fill("evenodd"); ctx.globalAlpha = baseAlpha; return; }
  ctx.beginPath();
  for (const [a, b] of r.segments) {
    const p = view.toScreen(a), q = view.toScreen(b);
    if (p.x === q.x && p.y === q.y) { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 0.8, p.y); } else { ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); }
  }
  ctx.stroke();
}
const V_BASE = { top: "top", middle: "middle", bottom: "bottom", baseline: "alphabetic" };
/** The opacity objects are drawn at: 1, or less for another level's objects shown for reference (core/levels.js). */
let baseAlpha = 1;
const FADED = 0.3;
/** The text styles of the drawing being drawn (set at the start of each redraw). */
let textStyles = null;
/** Draw a text entity. Very small text is drawn as a light bar (unreadable at that zoom anyway, and much faster). */
function drawText(ctx, view, e, color) {
  const px = e.h * view.scale;
  if (px < 1.2) return;
  ctx.fillStyle = color;
  const lines = E.textLines(e);
  if (px < 4) {
    ctx.globalAlpha = 0.35 * baseAlpha; tracePath(ctx, view, e); ctx.fill(); ctx.globalAlpha = baseAlpha;
    return;
  }
  const s = view.toScreen(e.p);
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(-(e.rot || 0));
  // the text's style: its font (installed on this computer, or a substitute), width factor and oblique angle
  const f = fontFor(textStyles, e.style);
  const wf = e.wf > 0 ? e.wf : f.wf;
  if (wf !== 1) ctx.scale(wf, 1);
  if (f.oblique) ctx.transform(1, 0, -Math.tan(f.oblique), 1, 0, 0);
  const family = f.css;
  setFont(ctx, family(+px.toFixed(1)));
  ctx.textAlign = e.hAlign === "center" ? "center" : e.hAlign === "right" ? "right" : "left";
  ctx.textBaseline = V_BASE[e.vAlign] || "alphabetic";
  const step = px * (e.ls > 0 ? e.ls : E.TEXT_LINE_SPACING);
  // multi-line text grows downwards from the anchor (top / baseline) or around it (middle / bottom)
  const n = lines.length;
  const y0 = e.vAlign === "middle" ? -((n - 1) * step) / 2 : e.vAlign === "bottom" ? -(n - 1) * step : 0;
  lines.forEach((l, i) => fillTextLine(ctx, l, 0, y0 + i * step, +px.toFixed(1), family, e.stack || false, e.tol || null));
  ctx.restore();
}

function niceGrid(base, scale) {
  // smallest spacing (base x 10^k, or x5) that is at least 14 px on screen
  let s = base > 0 ? base : 100;
  while (s * scale < 14) s *= s * scale * 2 < 14 ? 10 : 5;
  while (s * scale > 140) s /= 10;
  return s;
}

export function drawBase(canvas, { drawing, view, selection, themeName = "light", grid = true, lwt = false, gridBase = 100, grips = true, gripSize = 4, hidden = null, axes = true }) {
  const theme = THEMES[themeName] || THEMES.light;
  const ctx = setupCanvas(canvas, view.w, view.h);
  ctx.fillStyle = theme.bg; ctx.fillRect(0, 0, view.w, view.h);
  const wr = view.worldRect();
  if (grid) {
    const g = niceGrid(gridBase, view.scale);
    const major = g * 5;
    ctx.lineWidth = 1;
    for (const [step, col] of [[g, theme.grid], [major, theme.gridMajor]]) {
      ctx.strokeStyle = col; ctx.beginPath();
      for (let x = Math.ceil(wr.minX / step) * step; x <= wr.maxX; x += step) { const sx = Math.round(view.toScreen({ x, y: 0 }).x) + 0.5; ctx.moveTo(sx, 0); ctx.lineTo(sx, view.h); }
      for (let y = Math.ceil(wr.minY / step) * step; y <= wr.maxY; y += step) { const sy = Math.round(view.toScreen({ x: 0, y }).y) + 0.5; ctx.moveTo(0, sy); ctx.lineTo(view.w, sy); }
      ctx.stroke();
    }
  }
  // origin axes (UCS); none in previews (the Dimension Style Manager's)
  if (axes) {
    const o = view.toScreen({ x: 0, y: 0 });
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = theme.axisX; ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x + 40, o.y); ctx.stroke();
    ctx.strokeStyle = theme.axisY; ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x, o.y - 40); ctx.stroke();
  }

  const layers = new Map(drawing.doc.layers.map((l) => [l.id, l]));
  const sel = new Set(selection);
  const pad = 2 / view.scale;
  let drawn = 0;
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const units = drawing.doc.settings.units;
  const settings = drawing.doc.settings;
  textStyles = drawing.doc.textStyles;
  const drawEnt = (e, depth = 0) => {
    const layer = layers.get(e.layer);
    if (depth && layer && (!layer.visible || layer.frozen)) return;          // parts of a block on a hidden or frozen layer stay hidden
    const lt = e.linetype || layer?.linetype || "continuous";
    const lw = e.lineweight ?? layer?.lineweight ?? 0.25;
    const ink = inkColor(e, layer, theme);
    { const parts = E.partsOf(e); if (parts) { if (depth < 16) for (const c of parts) drawEnt(c, depth + 1); return; } }      // blocks, tables, regions
    if (e.type === "text") { drawText(ctx, view, e, ink); return; }
    if (e.type === "attdef") { drawText(ctx, view, E.asTag(e), ink); return; }
    if (e.type === "dim") {
      // each part in its own colour, linetype and lineweight (Dimension Style Manager: DIMCLRD/E/T, DIMLTYPE, DIMLTEX1/2,
      // DIMLWD/E); end marks, frames and centre marks solid
      const g = E.dimGeometry(e, units);
      const partInk = (k) => { const c = E.dimPartStyle(e, k).color; return c ? inkColor({ color: c }, null, theme) : ink; };
      if (g.textFill) { ctx.fillStyle = g.textFill.mode === 2 && g.textFill.color ? inkColor({ color: g.textFill.color }, null, theme) : theme.bg; ctx.beginPath(); tracePoly(ctx, view, g.textFill.pts); ctx.fill(); }
      for (const part of g.parts) {
        const ps = E.dimPartStyle(e, part.k);
        const plt = ps.linetype || layer?.linetype || "continuous", plw = ps.lineweight ?? layer?.lineweight ?? 0.25;
        ctx.lineWidth = lwt ? Math.max(1, plw * PX_PER_MM_PAPER) : 1; ctx.strokeStyle = partInk(part.k);
        ctx.setLineDash(DASH[plt] || []);
        ctx.beginPath(); traceSegs(ctx, view, part.segs); traceArcs(ctx, view, part.arcs); ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.fillStyle = partInk("mark");
      for (const f of g.fills) {
        ctx.beginPath();
        if (f.c) { const c = view.toScreen(f.c); ctx.arc(c.x, c.y, Math.max(1, f.r * view.scale), 0, G.TAU); } else tracePoly(ctx, view, f.pts);
        ctx.fill();
      }
      if (g.text) drawText(ctx, view, g.text, partInk("text"));
      return;
    }
    if (e.type === "leader") {
      ctx.setLineDash([]); ctx.lineWidth = 1; ctx.strokeStyle = ink;
      tracePath(ctx, view, e); ctx.stroke();
      const t = E.leaderGeometry(e).text;
      if (t) drawText(ctx, view, t, ink);
      return;
    }
    if (e.type === "hatch") {
      ctx.setLineDash([]); ctx.lineWidth = 1; ctx.strokeStyle = ink;
      drawHatch(ctx, view, e, ink);
      return;
    }
    if (e.type === "point") {
      // PDMODE / PDSIZE: 0 = 5% of the view height, < 0 = that % of it, > 0 = a real size
      const ps = settings.pdsize > 0 ? settings.pdsize : ((settings.pdsize < 0 ? -settings.pdsize : 5) / 100) * (view.h / view.scale);
      const g = E.pointGlyph(e.p, settings.pdmode ?? 0, ps);
      ctx.setLineDash([]); ctx.lineWidth = 1; ctx.strokeStyle = ink; ctx.fillStyle = ink;
      if (g.dot) { const q = view.toScreen(e.p); ctx.beginPath(); ctx.arc(q.x, q.y, 1.5, 0, G.TAU); ctx.fill(); }
      ctx.beginPath(); traceSegs(ctx, view, g.segs);
      if (g.circle) { const q = view.toScreen(e.p), r = Math.max(1, g.circle * view.scale); ctx.moveTo(q.x + r, q.y); ctx.arc(q.x, q.y, r, 0, G.TAU); }
      ctx.stroke();
      return;
    }
    if (e.type === "wipeout") {
      // hides what was drawn before it (draw order); the frame follows WIPEOUTFRAME
      tracePath(ctx, view, e); ctx.fillStyle = theme.bg; ctx.fill();
      if ((settings.wipeoutFrame ?? 1) !== 0) { ctx.setLineDash([]); ctx.lineWidth = 1; ctx.strokeStyle = ink; ctx.stroke(); }
      return;
    }
    ctx.setLineDash(DASH[lt] || []);
    ctx.lineWidth = e.type === "polyline" && e.w > 0 ? Math.max(1, e.w * view.scale) : lwt ? Math.max(1, lw * PX_PER_MM_PAPER) : 1;
    if (e.w > 0) ctx.lineCap = "butt";
    ctx.strokeStyle = ink;
    tracePath(ctx, view, e);
    if (e.fill) { ctx.fillStyle = ink; ctx.fill(); }
    ctx.stroke();
    if (e.w > 0) ctx.lineCap = "round";
  };
  for (const e of drawing.visible()) {
    if (hidden && hidden.has(e.id)) continue;            // text being edited in place: the editor shows it
    const b = drawing.bbox(e.id);
    if (b.maxX < wr.minX - pad || b.minX > wr.maxX + pad || b.maxY < wr.minY - pad || b.minY > wr.maxY + pad) continue;
    drawn++;
    // another level's objects (shown for reference) are drawn faded
    const fade = drawing.isFaded(e) ? FADED : 1;
    if (fade !== baseAlpha) { baseAlpha = fade; ctx.globalAlpha = fade; }
    drawEnt(e);
  }
  baseAlpha = 1; ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  // constraint marks: a small label beside each constrained line (H, V, //, ⊥, =, •, F)
  const cons = drawing.doc.constraints || [];
  if (cons.length && view.scale > 0) {
    const marks = new Map();
    for (const c of cons) for (const r of [c.a, c.b].filter(Boolean)) {
      const e = drawing.get(r.id);
      if (!e || e.type !== "line") continue;
      const list = marks.get(e.id) || []; list.push(CONSTRAINT_LABEL[c.type] || "?"); marks.set(e.id, list);
    }
    ctx.font = "11px Inter, Segoe UI, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const [id, list] of marks) {
      const e = drawing.get(id), m = view.toScreen(G.mid(e.a, e.b));
      const d = G.normalize(G.sub(view.toScreen(e.b), view.toScreen(e.a))), n = { x: -d.y, y: d.x };
      const label = list.join(" "), w = ctx.measureText(label).width + 8;
      const x = m.x + n.x * 14, y = m.y + n.y * 14;
      ctx.fillStyle = theme.bg; ctx.globalAlpha = 0.9; ctx.fillRect(x - w / 2, y - 8, w, 16); ctx.globalAlpha = 1;
      ctx.strokeStyle = theme.sel; ctx.lineWidth = 1; ctx.strokeRect(x - w / 2 + 0.5, y - 7.5, w - 1, 15);
      ctx.fillStyle = theme.sel; ctx.fillText(label, x, y + 0.5);
    }
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  }
  // selection highlight + grips
  if (sel.size) {
    ctx.strokeStyle = theme.sel; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    const gripsToDraw = grips && sel.size <= 200;            // GRIPS 0: no grips; GRIPSIZE: half-width in pixels
    const gs = Math.max(1, Math.min(20, gripSize | 0 || 4));
    for (const id of sel) { const e = drawing.get(id); if (e) { tracePath(ctx, view, e); ctx.stroke(); } }
    ctx.setLineDash([]);
    if (gripsToDraw) {
      ctx.fillStyle = theme.grip; ctx.strokeStyle = theme.bg; ctx.lineWidth = 1;
      for (const id of sel) {
        const e = drawing.get(id); if (!e) continue;
        for (const g of E.grips(e)) { const s = view.toScreen(g); ctx.fillRect(s.x - gs, s.y - gs, 2 * gs, 2 * gs); ctx.strokeRect(s.x - gs, s.y - gs, 2 * gs, 2 * gs); }
      }
    }
  }
  return { drawn };
}

function snapGlyph(ctx, s, type) {
  const r = 7;
  ctx.beginPath();
  if (type === "endpoint") ctx.rect(s.x - r, s.y - r, 2 * r, 2 * r);
  else if (type === "midpoint") { ctx.moveTo(s.x, s.y - r); ctx.lineTo(s.x + r, s.y + r * 0.8); ctx.lineTo(s.x - r, s.y + r * 0.8); ctx.closePath(); }
  else if (type === "center") ctx.arc(s.x, s.y, r, 0, G.TAU);
  else if (type === "node") { ctx.arc(s.x, s.y, r, 0, G.TAU); ctx.moveTo(s.x - r, s.y - r); ctx.lineTo(s.x + r, s.y + r); ctx.moveTo(s.x + r, s.y - r); ctx.lineTo(s.x - r, s.y + r); }
  else if (type === "quadrant") { ctx.moveTo(s.x, s.y - r); ctx.lineTo(s.x + r, s.y); ctx.lineTo(s.x, s.y + r); ctx.lineTo(s.x - r, s.y); ctx.closePath(); }
  else if (type === "intersection") { ctx.moveTo(s.x - r, s.y - r); ctx.lineTo(s.x + r, s.y + r); ctx.moveTo(s.x + r, s.y - r); ctx.lineTo(s.x - r, s.y + r); }
  else if (type === "nearest") { ctx.moveTo(s.x - r, s.y - r); ctx.lineTo(s.x + r, s.y - r); ctx.lineTo(s.x - r, s.y + r); ctx.lineTo(s.x + r, s.y + r); ctx.closePath(); }
  else if (type === "insertion") { ctx.rect(s.x - r, s.y - r, r, r); ctx.rect(s.x, s.y, r, r); }
  else if (type === "perpendicular") { ctx.moveTo(s.x - r, s.y - r); ctx.lineTo(s.x - r, s.y + r); ctx.lineTo(s.x + r, s.y + r); ctx.moveTo(s.x - r, s.y); ctx.lineTo(s.x, s.y); ctx.lineTo(s.x, s.y + r); }
  else if (type === "tangent") { ctx.arc(s.x, s.y, r * 0.7, 0, G.TAU); ctx.moveTo(s.x - r, s.y - r * 0.7); ctx.lineTo(s.x + r, s.y - r * 0.7); }
  else if (type === "grid") { ctx.moveTo(s.x - r, s.y); ctx.lineTo(s.x + r, s.y); ctx.moveTo(s.x, s.y - r); ctx.lineTo(s.x, s.y + r); }
  ctx.stroke();
}

/**
 * Overlay: { cursor: screen pt|null, snap: {point,type}|null, base: world pt|null, preview: [entities], rect: {a,b}|null,
 *            hover: entity|null, gripDrag: entity|null, crosshair: bool, tip: text|null, picking: bool }
 */
export function drawOverlay(canvas, view, o, themeName = "light") {
  const theme = THEMES[themeName] || THEMES.light;
  const ctx = setupCanvas(canvas, view.w, view.h);
  ctx.clearRect(0, 0, view.w, view.h);
  if (o.hover) { ctx.strokeStyle = theme.hover; ctx.lineWidth = 3; ctx.globalAlpha = 0.45; tracePath(ctx, view, o.hover); ctx.stroke(); ctx.globalAlpha = 1; }
  if (o.preview?.length) {
    ctx.strokeStyle = theme.preview; ctx.lineWidth = 1.2; ctx.setLineDash([]);
    for (const e of o.preview) { tracePath(ctx, view, e); ctx.stroke(); }
  }
  if (o.base && o.cursorWorld) {
    const a = view.toScreen(o.base), b = view.toScreen(o.cursorWorld);
    ctx.strokeStyle = theme.cross; ctx.globalAlpha = 0.5; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  if (o.rect) {
    const a = o.rect.a, b = o.rect.b;
    const crossing = b.x < a.x;
    ctx.fillStyle = crossing ? "rgba(48,164,108,0.12)" : "rgba(26,115,232,0.12)";
    ctx.strokeStyle = crossing ? "#30a46c" : "#1a73e8";
    ctx.setLineDash(crossing ? [6, 4] : []); ctx.lineWidth = 1;
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    ctx.fillRect(x, y, w, h); ctx.strokeRect(x + 0.5, y + 0.5, w, h); ctx.setLineDash([]);
  }
  if (o.guides?.length) {
    // dotted alignment paths across the screen, a small cross at each acquired point
    ctx.strokeStyle = theme.snap; ctx.lineWidth = 1; ctx.setLineDash([2, 4]); ctx.globalAlpha = 0.9;
    const far = (view.w + view.h) / view.scale;
    for (const g of o.guides) {
      const d = { x: Math.cos(g.angle), y: Math.sin(g.angle) };
      const a = view.toScreen(g.kind === "polar" ? g.from : G.add(g.from, G.mul(d, -far))), b = view.toScreen(G.add(g.from, G.mul(d, far)));
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  if (o.acquired?.length) {
    ctx.strokeStyle = theme.snap; ctx.lineWidth = 1.5;
    for (const a of o.acquired) { const s = view.toScreen(a.point); ctx.beginPath(); ctx.moveTo(s.x - 4, s.y); ctx.lineTo(s.x + 4, s.y); ctx.moveTo(s.x, s.y - 4); ctx.lineTo(s.x, s.y + 4); ctx.stroke(); }
  }
  if (o.snap) {
    ctx.strokeStyle = theme.snap; ctx.lineWidth = 2;
    snapGlyph(ctx, view.toScreen(o.snap.point), o.snap.type);
  }
  if (o.cursor && o.crosshair) {
    const s = o.cursor;
    ctx.strokeStyle = theme.cross; ctx.lineWidth = 1;
    // cursor size: percentage of the screen (100 = lines across the whole canvas, like AutoCAD's CURSORSIZE)
    const pct = Math.max(1, Math.min(100, o.cursorSize ?? 100));
    const half = pct >= 100 ? Infinity : (Math.max(view.w, view.h) * pct) / 200;
    const x0 = Math.max(0, s.x - half), x1 = Math.min(view.w, s.x + half), y0 = Math.max(0, s.y - half), y1 = Math.min(view.h, s.y + half);
    const gap = Math.min(6, half / 3);
    ctx.beginPath();
    ctx.moveTo(x0, Math.round(s.y) + 0.5); ctx.lineTo(s.x - gap, Math.round(s.y) + 0.5); ctx.moveTo(s.x + gap, Math.round(s.y) + 0.5); ctx.lineTo(x1, Math.round(s.y) + 0.5);
    ctx.moveTo(Math.round(s.x) + 0.5, y0); ctx.lineTo(Math.round(s.x) + 0.5, s.y - gap); ctx.moveTo(Math.round(s.x) + 0.5, s.y + gap); ctx.lineTo(Math.round(s.x) + 0.5, y1);
    ctx.stroke();
    if (o.picking) ctx.strokeRect(Math.round(s.x) - 4.5, Math.round(s.y) - 4.5, 9, 9);
  }
  if (o.tip && o.cursor) {
    ctx.font = "12px Inter, Segoe UI, sans-serif";
    const w = ctx.measureText(o.tip).width + 12;
    const x = Math.min(o.cursor.x + 16, view.w - w - 4), y = Math.min(o.cursor.y + 18, view.h - 24);
    ctx.fillStyle = themeName === "dark" ? "rgba(13,17,23,0.92)" : "rgba(255,255,255,0.95)";
    ctx.strokeStyle = theme.sel; ctx.lineWidth = 1;
    ctx.fillRect(x, y, w, 20); ctx.strokeRect(x + 0.5, y + 0.5, w, 20);
    ctx.fillStyle = themeName === "dark" ? "#e6edf3" : "#1f2328"; ctx.fillText(o.tip, x + 6, y + 14);
  }
}
