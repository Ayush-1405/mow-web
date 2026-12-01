// Mood Design Studio — turn a decoded DWG (io/dwg) into a Studio drawing, with an honest import report.
// Exact where the Studio has the same object (lines, arcs, circles, polylines, text); curves the Studio cannot store
// yet (ellipses, splines, bulged hatch edges) become fine polylines and are COUNTED as approximated; anything not
// imported is counted with its reason. Nothing is dropped silently.
import * as G from "../core/geom.js";
import * as E from "../core/entities.js";
import { createDocument, newLayer, MAX_ENTITIES } from "../core/document.js";
import { UNIT_MM, UNIT_NAME } from "./dwg/index.js";

// ------------------------------------------------------------------ colours, line weights, line types
const ACI_BASE = { 1: [255, 0, 0], 2: [255, 255, 0], 3: [0, 255, 0], 4: [0, 255, 255], 5: [0, 0, 255], 6: [255, 0, 255], 7: [255, 255, 255], 8: [128, 128, 128], 9: [192, 192, 192] };
const GRAYS = [51, 91, 132, 173, 214, 255];
const hex = (r, g, b) => "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
function hsv(h, s, v) {
  const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5), f(3), f(1)];
}
/** AutoCAD Color Index -> #rrggbb (standard palette; 7 is stored as black so it prints on white paper). */
export function aciHex(i) {
  if (i === 7) return "#000000";
  if (ACI_BASE[i]) return hex(...ACI_BASE[i]);
  if (i >= 250 && i <= 255) { const g = GRAYS[i - 250]; return hex(g, g, g); }
  if (i >= 10 && i <= 249) {
    const k = i - 10, hue = Math.floor(k / 10) * 15, col = k % 10;
    const v = [255, 255, 165, 165, 127, 127, 76, 76, 38, 38][col] / 255;
    const s = col % 2 ? 0.5 : 1;
    return hex(...hsv(hue, s, v * 255));
  }
  return "#000000";
}
const rgbHex = (rgb) => hex((rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255);
function cmcHex(c) {
  if (!c) return "#000000";
  const method = c.raw >>> 24;
  if (method === 0xc2) return rgbHex(c.raw & 0xffffff);
  if (method === 0xc3) return aciHex(c.raw & 0xff);
  return aciHex(Math.abs(c.index) || 7);
}
const LW_TABLE = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];
function lineweightMm(code) {
  if (code < 0 || code >= LW_TABLE.length) return null;
  const mm = LW_TABLE[code] / 100;
  let best = E.LINEWEIGHTS[0];
  for (const w of E.LINEWEIGHTS) if (Math.abs(w - mm) < Math.abs(best - mm)) best = w;
  return best;
}
function studioLinetype(name) {
  const n = String(name || "").toUpperCase();
  if (!n || n === "CONTINUOUS" || n === "BYLAYER" || n === "BYBLOCK") return "continuous";
  if (n.includes("HIDDEN")) return "hidden";
  if (n.includes("CENTER") || n.includes("DASHDOT") || n.includes("PHANTOM")) return "center";
  if (n.includes("DOT")) return "dot";
  if (n.includes("DASH")) return "dashed";
  return null;
}

// ------------------------------------------------------------------ text clean-up
const SPECIAL = { c: "Ø", d: "°", p: "±" };
export function cleanText(s) {
  return String(s || "").replace(/%%([cdpCDP])/g, (_, k) => SPECIAL[k.toLowerCase()]).replace(/%%[uUoOkK]/g, "").replace(/%%(\d{3})/g, (_, n) => String.fromCharCode(+n));
}
/** Strip MTEXT formatting codes to plain text with line breaks. */
export function mtextPlain(s) {
  let t = String(s || "");
  t = t.replace(/\\[Pp]/g, "\n").replace(/\\~/g, " ");
  t = t.replace(/\\S([^;]*?)[#^/]([^;]*?);/g, "$1/$2");                 // stacked fractions
  t = t.replace(/\\[fFhHwWqQtTaAcCpP][^;\\]*;/g, "");                    // font, height, width, oblique, tracking, align, colour, paragraph
  t = t.replace(/\\[LlOoKkNnXx]/g, "");                                  // under/over-line, strike, column/break markers
  t = t.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  // keep escaped \\ \{ \} while dropping the grouping braces (private-use placeholders)
  t = t.replace(/\\\\/g, "").replace(/\\\{/g, "").replace(/\\\}/g, "").replace(/[{}]/g, "")
    .replace(//g, "{").replace(//g, "}").replace(//g, "\\");
  return cleanText(t).replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n+$/, "");
}

// ------------------------------------------------------------------ geometry helpers
const MIRROR_X = [-1, 0, 0, 1, 0, 0];
/** OCS -> WCS (2D) for an extrusion direction; null when the object is not parallel to the XY plane. */
function ocsMatrix(n) {
  if (!n) return G.M_IDENTITY;
  const len = Math.hypot(n.x, n.y, n.z) || 1;
  const z = n.z / len;
  if (Math.abs(n.x / len) < 1e-6 && Math.abs(n.y / len) < 1e-6) return z > 0 ? G.M_IDENTITY : MIRROR_X;
  return null;
}
/** Is m a similarity (uniform scale, rotation, maybe mirror)? Circles stay circles only then. */
function isSimilar(m) {
  const sx = Math.hypot(m[0], m[1]), sy = Math.hypot(m[2], m[3]);
  return Math.abs(sx - sy) <= 1e-9 * Math.max(sx, sy, 1) && Math.abs(m[0] * m[2] + m[1] * m[3]) <= 1e-9 * Math.max(sx * sy, 1);
}
const arcSegments = (r, sweep, scale) => Math.max(8, Math.min(512, Math.ceil((sweep / G.TAU) * Math.max(16, Math.sqrt(Math.max(r * scale, 1)) * 6))));

/** Bulge segment p -> q as an arc in the same (OCS) space. */
function bulgeArc(p, q, b) {
  const theta = 4 * Math.atan(b);
  const chord = G.dist(p, q);
  const r = chord / (2 * Math.sin(Math.abs(theta) / 2));
  const m = G.mid(p, q);
  const h = r * Math.cos(Math.abs(theta) / 2);         // centre distance from the chord midpoint
  const dir = G.normalize(G.sub(q, p));
  const left = { x: -dir.y, y: dir.x };
  // centre is on the left of p->q for ccw (b > 0) arcs smaller than half a circle, mirrored otherwise
  const sign = (b > 0 ? 1 : -1) * (Math.abs(theta) < Math.PI ? 1 : -1);
  const c = G.add(m, G.mul(left, h * sign));
  const ap = G.angleOf(c, p), aq = G.angleOf(c, q);
  return b > 0 ? { c, r, a0: ap, a1: aq } : { c, r, a0: aq, a1: ap };
}
function tessArc(c, r, a0, a1, ccw, scale) {
  let sweep = ccw ? G.ccwSweep(a0, a1) : -G.ccwSweep(a1, a0);
  if (Math.abs(sweep) < 1e-12) sweep = ccw ? G.TAU : -G.TAU;
  const n = arcSegments(r, Math.abs(sweep), scale);
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(G.arcPoint(c, r, a0 + (sweep * i) / n));
  return pts;
}
/** Points of a polyline with bulges, arcs tessellated (used for hatch boundaries and non-uniformly scaled blocks). */
function bulgePolyPoints(pts, bulges, closed, scale) {
  const out = [];
  const n = pts.length;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p = pts[i], q = pts[(i + 1) % n], b = bulges?.[i] || 0;
    if (!out.length) out.push(p);
    if (Math.abs(b) > 1e-9 && G.dist(p, q) > 1e-12) {
      const a = bulgeArc(p, q, b);
      const arcPts = tessArc(a.c, a.r, b > 0 ? a.a0 : a.a1, b > 0 ? a.a1 : a.a0, b > 0, scale);
      for (let k = 1; k < arcPts.length; k++) out.push(arcPts[k]);
    } else out.push(q);
  }
  if (closed && out.length > 1 && G.samePoint(out[0], out[out.length - 1], 1e-9)) out.pop();
  return out;
}
function ellipsePoints(c, major, ratio, t0, t1, flip, scale) {
  const minor = flip ? { x: major.y * ratio, y: -major.x * ratio } : { x: -major.y * ratio, y: major.x * ratio };
  let sweep = t1 - t0;
  while (sweep <= 0) sweep += G.TAU;
  if (sweep > G.TAU) sweep = G.TAU;
  const n = arcSegments(Math.hypot(major.x, major.y), sweep, scale);
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = t0 + (sweep * i) / n;
    pts.push({ x: c.x + major.x * Math.cos(t) + minor.x * Math.sin(t), y: c.y + major.y * Math.cos(t) + minor.y * Math.sin(t) });
  }
  return { pts, closed: Math.abs(sweep - G.TAU) < 1e-9 };
}
/** NURBS curve points by de Boor's algorithm. */
function splinePoints(degree, knots, ctrl, weights) {
  const n = ctrl.length;
  if (n < 2 || knots.length < n + degree + 1) return ctrl.map((p) => ({ x: p.x, y: p.y }));
  const w = weights?.length === n ? weights : null;
  const lo = knots[degree], hi = knots[n];
  const steps = Math.max(16, Math.min(1024, (n - degree) * 16));
  const pts = [];
  for (let s = 0; s <= steps; s++) {
    const t = s === steps ? hi : lo + ((hi - lo) * s) / steps;
    let k = degree;
    while (k < n - 1 && t >= knots[k + 1]) k++;
    const d = [];
    for (let j = 0; j <= degree; j++) {
      const P = ctrl[k - degree + j], ww = w ? w[k - degree + j] : 1;
      d.push({ x: P.x * ww, y: P.y * ww, w: ww });
    }
    for (let r = 1; r <= degree; r++) {
      for (let j = degree; j >= r; j--) {
        const i = k - degree + j;
        const den = knots[i + degree - r + 1] - knots[i];
        const a = den === 0 ? 0 : (t - knots[i]) / den;
        d[j] = { x: (1 - a) * d[j - 1].x + a * d[j].x, y: (1 - a) * d[j - 1].y + a * d[j].y, w: (1 - a) * d[j - 1].w + a * d[j].w };
      }
    }
    const q = d[degree];
    pts.push({ x: q.x / q.w, y: q.y / q.w });
  }
  return pts;
}

// ------------------------------------------------------------------ units
/**
 * Most company drawings have INSUNITS unset. Guess from what the dimensions actually print (inch marks like 222" or
 * 7'-6" mean the drawing unit is the inch). Returns { code, mmPerUnit, reason }. The user confirms before import.
 */
export function guessUnits(dwg) {
  if (UNIT_MM[dwg.units]) return { code: dwg.units, mmPerUnit: UNIT_MM[dwg.units], reason: "set in the drawing" };
  let inch = 0, plain = 0;
  const look = (s) => {
    const t = String(s || "");
    if (/\d\s*"|\d'\s*-?\s*\d|\d\s*'/.test(t)) inch++;
    else if (/^\s*\d+(\.\d+)?\s*$/.test(t)) plain++;
  };
  let seen = 0;
  for (const o of dwg.objects.values()) {
    if (!o.typeName.startsWith("DIMENSION_")) continue;
    const blk = dwg.blocks.get(o.data.block);
    for (const be of blk?.entities || []) if (be.typeName === "MTEXT" || be.typeName === "TEXT") look(mtextPlain(be.data.text));
    if (++seen >= 400) break;
  }
  if (inch > plain && inch >= 3) return { code: 1, mmPerUnit: 25.4, reason: `dimensions are written in inches (${inch} of ${inch + plain} checked)` };
  return { code: 4, mmPerUnit: 1, reason: seen ? "dimensions are plain numbers" : "no dimensions to check" };
}

// ------------------------------------------------------------------ the converter
/**
 * @param dwg result of readDwg()
 * @param opts { unitsMm?: number (mm per drawing unit; default from the file), maxEntities?: number }
 * @returns { doc, report }
 */
export function dwgToDocument(dwg, { unitsMm = null, maxEntities = MAX_ENTITIES } = {}) {
  const scale = unitsMm ?? (UNIT_MM[dwg.units] || 1);
  const doc = createDocument({ withTemplate: false });
  doc.layers = [];
  doc.entities = {};
  doc.order = [];
  // geometry is always stored in mm; show it in the drawing's own unit (e.g. inches for inch drawings)
  const DISPLAY = { 1: "mm", 10: "cm", 1000: "m", 25.4: "in", 304.8: "ft" };
  if (DISPLAY[scale]) doc.settings.units = { ...doc.settings.units, format: DISPLAY[scale] };
  const report = {
    version: dwg.versionName, units: UNIT_NAME[dwg.units] || `code ${dwg.units}`, unitsMm: scale,
    imported: {}, approximated: {}, skipped: {}, failedObjects: [], notes: [], truncated: false,
    totalObjects: dwg.totalObjects, layers: 0, blocksUsed: 0,
  };
  const bump = (bucket, key, n = 1) => { report[bucket][key] = (report[bucket][key] || 0) + n; };
  for (const s of dwg.stats) if (s.failed) report.failedObjects.push({ type: s.type, count: s.failed, reasons: s.errors.slice(0, 3).map(([m]) => m) });

  // layers
  const layerId = new Map();
  let zeroId = null;
  const ltypeName = (h) => dwg.ltypes.get(h)?.name;
  const sortedLayers = [...dwg.layers.entries()].sort((a, b) => (a[1].name === "0" ? -1 : b[1].name === "0" ? 1 : a[1].name.localeCompare(b[1].name)));
  sortedLayers.forEach(([h, L], i) => {
    const id = `L${i + 1}`;
    const ly = newLayer(id, L.name.slice(0, 120), cmcHex(L.color));
    ly.visible = !L.off && !L.frozen;
    ly.locked = !!L.locked;
    ly.plot = L.plot !== false;
    ly.linetype = studioLinetype(ltypeName(L.ltype)) || "continuous";
    const lw = L.lineweight >= 0 && L.lineweight < LW_TABLE.length ? lineweightMm(L.lineweight) : null;
    if (lw !== null) ly.lineweight = lw;
    doc.layers.push(ly);
    layerId.set(h, id);
    if (L.name === "0") zeroId = id;
  });
  if (!zeroId) { zeroId = `L${doc.layers.length + 1}`; doc.layers.unshift(newLayer(zeroId, "0")); }
  doc.layerSeq = doc.layers.length + 1;
  doc.currentLayer = zeroId;
  report.layers = doc.layers.length;
  const layerColor = new Map(doc.layers.map((l) => [l.id, l.color]));

  let seq = 0;
  const usedBlocks = new Set();
  const push = (ent, kind) => {
    if (doc.order.length >= maxEntities) { report.truncated = true; return false; }
    seq += 1;
    ent.id = `e${seq.toString(36)}`;
    if (!E.isValid(ent)) { bump("skipped", "invalid or zero-size geometry"); return false; }
    doc.entities[ent.id] = ent;
    doc.order.push(ent.id);
    bump("imported", kind);
    return true;
  };

  // properties of one DWG entity in the current block context
  function props(o, ctx) {
    const c = o.common;
    let layer = layerId.get(c.layer) || zeroId;
    if (layer === zeroId && ctx.layer) layer = ctx.layer;                  // layer 0 inside a block -> insert's layer
    let color = null;
    const ci = c.color;
    if (ci.rgb !== null && !ci.hasRef) color = rgbHex(ci.rgb);
    else if (ci.index === 0) color = ctx.color ?? layerColor.get(ctx.layer || layer) ?? null;   // ByBlock
    else if (ci.index >= 1 && ci.index <= 255) color = aciHex(ci.index);
    if (ci.hasRef) bump("approximated", "colour-book colours (shown as nearest standard colour)");
    let linetype = null;
    if (c.ltypeFlags === 1) linetype = ctx.linetype ?? null;
    else if (c.ltypeFlags === 2) linetype = "continuous";
    else if (c.ltypeFlags === 3) linetype = studioLinetype(ltypeName(c.ltype));
    let lineweight = null;
    if (c.lineweight === 30) lineweight = ctx.lineweight ?? null;
    else if (c.lineweight < LW_TABLE.length) lineweight = lineweightMm(c.lineweight);
    return { layer, color, linetype, lineweight };
  }

  const emitLine = (p, a, b) => push({ type: "line", ...p, a, b }, "line");
  const emitPoly = (p, pts, closed, kind = "polyline", fill = false) => {
    if (pts.length < 2) { bump("skipped", "degenerate polylines"); return; }
    const e = { type: "polyline", ...p, pts: pts.map((q) => ({ x: q.x, y: q.y })), closed: !!closed && pts.length > 2 };
    if (fill) e.fill = true;
    push(e, kind);
  };
  const emitArcLike = (p, m, c, r, a0, a1, full) => {
    if (isSimilar(m)) {
      if (full) return push({ type: "circle", ...p, c: G.mApply(m, c), r: r * G.mUniformScale(m) }, "circle");
      return push(E.transform({ type: "arc", ...p, c, r, a0, a1 }, m), "arc");
    }
    // non-uniformly scaled block: the circle/arc becomes an ellipse — drawn as a fine polyline
    const pts = full ? tessArc(c, r, 0, G.TAU, true, scale) : tessArc(c, r, a0, a1, true, scale);
    if (full) pts.pop();
    bump("approximated", "circles/arcs in stretched blocks (fine polylines)");
    emitPoly(p, pts.map((q) => G.mApply(m, q)), full);
  };

  function emitPolyBulged(o, p, m, pts, bulges, closed) {
    const hasBulge = bulges && bulges.some((b) => Math.abs(b) > 1e-9);
    if (!hasBulge) { emitPoly(p, pts.map((q) => G.mApply(m, q)), closed); return; }
    // kept as one polyline with arc segments when the placement only moves / rotates / scales evenly / mirrors
    const sx = Math.hypot(m[0], m[1]), sy = Math.hypot(m[2], m[3]);
    if (Math.abs(sx - sy) <= 1e-9 * Math.max(sx, sy) && Math.abs(m[0] * m[2] + m[1] * m[3]) <= 1e-9 * sx * sy && pts.length >= 2) {
      const flip = G.mDet(m) < 0;
      const ent = { type: "polyline", ...p, pts: pts.map((q) => G.mApply(m, q)), closed: !!closed && pts.length > 2, b: pts.map((_, i) => (flip ? -1 : 1) * (bulges[i] || 0)) };
      if (E.isValid({ id: "x", ...ent })) { push(ent, "polyline"); return; }
    }
    // stretched (non-uniform) placement: split into lines and arcs
    bump("approximated", "polylines with arc segments in stretched blocks (split into lines + arcs)");
    const n = pts.length, segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[(i + 1) % n], bu = bulges[i] || 0;
      if (G.dist(a, b) < 1e-12) continue;
      if (Math.abs(bu) > 1e-9) { const arc = bulgeArc(a, b, bu); emitArcLike(p, m, arc.c, arc.r, arc.a0, arc.a1, false); }
      else emitLine(p, G.mApply(m, a), G.mApply(m, b));
    }
  }

  function emitText(p, m, at, rot, h, value, hAlign, vAlign, wf, kind) {
    if (!value.trim()) { bump("skipped", "empty text"); return; }
    const base = { type: "text", ...p, p: at, h, rot, value: value.slice(0, 20000), hAlign, vAlign };
    if (wf && Math.abs(wf - 1) > 1e-6) base.wf = wf;
    push(E.transform(base, m), kind);
  }

  const H_ALIGN = ["left", "center", "right", "left", "center", "left"];
  const V_ALIGN = ["baseline", "bottom", "middle", "top"];
  const ATTACH = { 1: ["top", "left"], 2: ["top", "center"], 3: ["top", "right"], 4: ["middle", "left"], 5: ["middle", "center"], 6: ["middle", "right"], 7: ["bottom", "left"], 8: ["bottom", "center"], 9: ["bottom", "right"] };

  function textEntity(o, p, m, kind) {
    const d = o.data;
    const ocs = ocsMatrix(d.extrusion);
    if (!ocs) { bump("skipped", "3D-oriented text"); return; }
    const mm = G.mMultiply(m, ocs);
    let at = d.ins, hA = "left", vA = "baseline";
    if ((d.hAlign || d.vAlign) && d.align && d.hAlign !== 3 && d.hAlign !== 5) {
      at = d.align;
      hA = H_ALIGN[d.hAlign] || "left";
      vA = d.hAlign === 4 ? "middle" : V_ALIGN[d.vAlign] || "baseline";
    }
    if (d.hAlign === 3 || d.hAlign === 5) bump("approximated", "aligned/fit text (shown at its start point)");
    emitText(p, mm, at, d.rotation || 0, d.height, cleanText(d.text), hA, vA, d.widthFactor, kind);
  }

  // ---------------------------------------------------------------- one entity
  function convert(o, ctx, depth) {
    const t = o.typeName, d = o.data, c = o.common;
    if (c.invisible & 1) { bump("skipped", "invisible objects"); return; }
    const p = props(o, ctx);
    const m = ctx.m;
    switch (t) {
      case "LINE": {
        const a = G.mApply(m, d.a), b = G.mApply(m, d.b);
        if (G.dist(a, b) < 1e-9) { bump("skipped", "zero-length lines (3D or points)"); return; }
        emitLine(p, a, b); return;
      }
      case "CIRCLE": case "ARC": {
        const ocs = ocsMatrix(d.extrusion);
        if (!ocs) { bump("skipped", "3D-oriented circles/arcs"); return; }
        emitArcLike(p, G.mMultiply(m, ocs), d.c, d.r, d.a0 ?? 0, d.a1 ?? 0, t === "CIRCLE"); return;
      }
      case "LWPOLYLINE": {
        const ocs = ocsMatrix(d.extrusion);
        if (!ocs) { bump("skipped", "3D-oriented polylines"); return; }
        if (d.constWidth > 0 || d.widths.some(([a, b]) => a > 0 || b > 0)) bump("approximated", "wide polylines (shown as thin lines)");
        emitPolyBulged(o, p, G.mMultiply(m, ocs), d.pts, d.bulges, d.closed); return;
      }
      case "POLYLINE_2D": {
        const ocs = ocsMatrix(d.extrusion);
        if (!ocs) { bump("skipped", "3D-oriented polylines"); return; }
        const verts = (d.owned || []).map((h) => dwg.objects.get(h)).filter((v) => v && v.typeName === "VERTEX_2D" && !(v.data.flags & 16));
        emitPolyBulged(o, p, G.mMultiply(m, ocs), verts.map((v) => v.data.p), verts.map((v) => v.data.bulge), d.closed); return;
      }
      case "POLYLINE_3D": {
        const verts = (d.owned || []).map((h) => dwg.objects.get(h)).filter((v) => v && v.typeName === "VERTEX_3D" && !(v.data.flags & 16));
        bump("approximated", "3D polylines (flattened to plan)");
        emitPoly(p, verts.map((v) => G.mApply(m, v.data.p)), d.closed); return;
      }
      case "ELLIPSE": {
        const flip = d.extrusion && d.extrusion.z < 0;
        if (d.extrusion && (Math.abs(d.extrusion.x) > 1e-6 || Math.abs(d.extrusion.y) > 1e-6)) { bump("skipped", "3D-oriented ellipses"); return; }
        const { pts, closed } = ellipsePoints(d.c, d.major, d.ratio, d.t0, d.t1, flip, scale);
        if (closed) pts.pop();
        bump("approximated", "ellipses (fine polylines)");
        emitPoly(p, pts.map((q) => G.mApply(m, q)), closed); return;
      }
      case "SPLINE": {
        let pts;
        if (d.ctrl.length >= 2) pts = splinePoints(d.degree, d.knots, d.ctrl, d.weights);
        else if (d.fit.length >= 2) { pts = d.fit; bump("approximated", "splines drawn through fit points"); }
        else { bump("skipped", "empty splines"); return; }
        bump("approximated", "splines (fine polylines)");
        emitPoly(p, pts.map((q) => G.mApply(m, q)), false); return;
      }
      case "TEXT": textEntity(o, p, m, "text"); return;
      case "MTEXT": {
        const [vA, hA] = ATTACH[d.attachment] || ["top", "left"];
        const rot = Math.atan2(d.xdir.y, d.xdir.x);
        if (d.extrusion && d.extrusion.z < 0) bump("approximated", "mirrored text (kept readable)");
        emitText(p, m, d.ins, rot, d.height, mtextPlain(d.text), hA, vA, 1, "text");
        return;
      }
      case "SOLID": {
        const ocs = ocsMatrix(d.extrusion);
        if (!ocs) { bump("skipped", "3D-oriented solids"); return; }
        const mm = G.mMultiply(m, ocs);
        const [a, b, cc, dd] = d.corners;
        const pts = [a, b, dd, cc].filter((q, i, arr) => i === 0 || !G.samePoint(q, arr[i - 1], 1e-9));
        emitPoly(p, pts.map((q) => G.mApply(mm, q)), true, "filled area", true); return;
      }
      case "3DFACE": {
        bump("approximated", "3D faces (outline in plan)");
        const pts = d.corners.filter((q, i, arr) => i === 0 || !G.samePoint(q, arr[i - 1], 1e-9));
        emitPoly(p, pts.map((q) => G.mApply(m, q)), true); return;
      }
      case "HATCH": {
        const ocs = ocsMatrix(d.extrusion);
        if (!ocs) { bump("skipped", "3D-oriented hatches"); return; }
        if (!d.solid && !d.gradient) { bump("skipped", "pattern hatches (pattern fill comes with hatch support, Phase 3)"); return; }
        if (d.gradient) bump("approximated", "gradient hatches (shown as solid colour)");
        const mm = G.mMultiply(m, ocs);
        for (const path of d.paths) {
          let pts = [];
          if (path.poly) pts = bulgePolyPoints(path.poly, path.bulges, true, scale);
          else {
            for (const ed of path.edges) {
              let seg = [];
              if (ed.t === "line") seg = [ed.a, ed.b];
              else if (ed.t === "arc") seg = ed.ccw ? tessArc(ed.c, ed.r, ed.a0, ed.a1, true, scale) : tessArc(ed.c, ed.r, -ed.a0, -ed.a1, false, scale);
              else if (ed.t === "ellipse") {
                const e0 = ed.ccw ? ed.a0 : -ed.a0, e1 = ed.ccw ? ed.a1 : -ed.a1;
                seg = ellipsePoints(ed.c, ed.major, ed.ratio, Math.min(e0, e1), Math.max(e0, e1), false, scale).pts;
                if (!ed.ccw) seg.reverse();
              } else if (ed.t === "spline") seg = ed.ctrl.length >= 2 ? splinePoints(ed.degree, ed.knots, ed.ctrl, ed.weights) : ed.fit;
              if (pts.length && seg.length && G.samePoint(pts[pts.length - 1], seg[0], 1e-6)) seg = seg.slice(1);
              pts.push(...seg);
            }
          }
          if (pts.length >= 3) emitPoly(p, pts.map((q) => G.mApply(mm, q)), true, "filled area", true);
        }
        return;
      }
      case "INSERT": case "MINSERT": {
        const blk = dwg.blocks.get(d.block);
        if (!blk) { bump("skipped", "block references to missing blocks"); return; }
        if (blk.isXref || blk.overlaid) { bump("skipped", `external references (xref "${blk.name}")`); return; }
        if (depth >= 16 || ctx.stack.has(blk.handle)) { bump("skipped", "blocks nested too deeply or inside themselves"); return; }
        const ocs = ocsMatrix(d.extrusion);
        if (!ocs) { bump("skipped", "3D-oriented block references"); return; }
        usedBlocks.add(blk.handle);
        const cols = t === "MINSERT" ? Math.max(1, d.cols) : 1, rows = t === "MINSERT" ? Math.max(1, d.rows) : 1;
        const inner = { layer: p.layer, color: p.color, linetype: p.linetype, lineweight: p.lineweight, stack: new Set([...ctx.stack, blk.handle]) };
        for (let r = 0; r < rows; r++) {
          for (let k = 0; k < cols; k++) {
            let local = G.mTranslate(-blk.base.x, -blk.base.y);
            local = G.mMultiply([d.scale.x, 0, 0, d.scale.y, 0, 0], local);
            if (t === "MINSERT") local = G.mMultiply(G.mTranslate(k * d.colSpacing, r * d.rowSpacing), local);
            local = G.mMultiply(G.mRotate(d.rotation), local);
            local = G.mMultiply(G.mTranslate(d.ins.x, d.ins.y), local);
            const bm = G.mMultiply(m, G.mMultiply(ocs, local));
            for (const be of blk.entities) {
              if (be.typeName === "ATTDEF") continue;               // attribute templates are not drawn in references
              convert(be, { ...inner, m: bm }, depth + 1);
            }
          }
        }
        // attribute values belong to the reference itself (already placed in the parent's space)
        for (const ah of d.owned || []) {
          const a = dwg.objects.get(ah);
          if (!a || a.typeName !== "ATTRIB") continue;
          if (a.data.flags & 1) { bump("skipped", "hidden attributes"); continue; }
          textEntity(a, props(a, ctx), m, "attribute text");
        }
        return;
      }
      default:
        if (t.startsWith("DIMENSION_")) {
          const blk = dwg.blocks.get(d.block);
          if (!blk) { bump("skipped", "dimensions without their drawn geometry"); return; }
          // AutoCAD keeps every dimension's lines, arrows and text in an anonymous block in drawing coordinates
          const inner = { layer: p.layer, color: p.color, linetype: p.linetype, lineweight: p.lineweight, stack: new Set([...ctx.stack, blk.handle]) };
          for (const be of blk.entities) convert(be, { ...inner, m }, depth + 1);
          bump("approximated", "dimensions (as lines and text, not yet associative)");
          return;
        }
        if (t === "ATTDEF") { bump("skipped", "attribute definitions outside blocks"); return; }
        if (t === "POINT") { bump("skipped", "points"); return; }
        bump("skipped", `${t.toLowerCase().replace(/_/g, " ")} objects (not supported yet)`);
    }
  }

  const root = { m: G.mScale(scale), layer: null, color: null, linetype: null, lineweight: null, stack: new Set() };
  for (const o of dwg.model) {
    if (report.truncated) break;
    convert(o, root, 0);
  }
  if (dwg.paper.length) bump("skipped", "paper-space / layout objects (model space only for now)", dwg.paper.length);
  if (dwg.orphans) bump("skipped", "objects with no owner", dwg.orphans);
  for (const s of dwg.stats) {
    if (!s.skipped) continue;
    // non-graphical objects are expected to be skipped; graphical classes we cannot draw yet are reported above
  }
  report.blocksUsed = usedBlocks.size;
  report.entityCount = doc.order.length;
  doc.seq = seq;
  if (report.truncated) report.notes.push(`Stopped at ${maxEntities.toLocaleString()} objects (the Studio's current limit per drawing).`);
  if (!UNIT_MM[dwg.units] && unitsMm === null) report.notes.push("The drawing has no units set; it was read as millimetres.");
  report.notes.push("Blocks were exploded into plain geometry (block editing comes with Phase 3).");
  return { doc, report };
}
