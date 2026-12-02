// Mood Design Studio — DXF (read by io/dxf/read.js) → Studio drawing, with an honest import report.
// Unlike the DWG import (written before the Studio had blocks, ellipses, splines and pattern hatches) this keeps
// AutoCAD objects as the same Studio objects: blocks stay blocks (with attributes), ellipses, splines, multiline text,
// leaders, pattern hatches and dimensions stay editable. Anything approximated or left out is counted with its reason.
import * as G from "../core/geom.js";
import * as E from "../core/entities.js";
import * as C from "../core/curves.js";
import * as H from "../core/hatch.js";
import { createDocument, newLayer, MAX_ENTITIES, MAX_BLOCK_OBJECTS } from "../core/document.js";
import { MAX_GROUP_NAME, anonymousName, checkGroupName, newGroupId } from "../core/groups.js";
import { aciHex, cleanText, mtextPlain } from "./acad.js";
import { MM_PER_UNIT, formatDimValue, inferDimFormats } from "../core/dimformat.js";
import * as DS from "../core/dimstyles.js";
import { arrowBlockFactor, arrowOfBlock } from "../core/dimstyles.js";
import { isShx, sanitizeTextStyles, styleFromAcad } from "../core/textstyle.js";
import { ownSettings } from "../core/attribs.js";

export const DXF_VERSIONS = { AC1009: "R12", AC1012: "R13", AC1014: "R14", AC1015: "2000", AC1018: "2004", AC1021: "2007", AC1024: "2010", AC1027: "2013", AC1032: "2018" };
/** $INSUNITS → mm per drawing unit. */
export const INSUNITS_MM = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 8: 0.0000254, 9: 0.0254, 10: 914.4, 14: 100 };
const INSUNITS_NAME = { 0: "not set", 1: "inches", 2: "feet", 4: "millimetres", 5: "centimetres", 6: "metres", 8: "microinches", 9: "mils", 10: "yards", 14: "decimetres" };
const D2R = Math.PI / 180;
const LW = [...E.LINEWEIGHTS];

/** Units: from $INSUNITS when set, otherwise from the dimension texts (inch marks → inches). The person confirms. */
export function guessDxfUnits(dxf) {
  const code = dxf.header.$INSUNITS;
  if (INSUNITS_MM[code]) return { code, mmPerUnit: INSUNITS_MM[code], reason: "set in the drawing" };
  let inch = 0, plain = 0, seen = 0;
  const look = (s) => {
    const t = String(s || "");
    if (/\d\s*"|\d'\s*-?\s*\d|\d\s*'/.test(t)) inch++;
    else if (/^\s*\d+(\.\d+)?\s*$/.test(t)) plain++;
  };
  const scan = (list) => {
    for (const e of list) {
      if (e.type !== "DIMENSION" || !e.data) continue;
      if (e.data.text && e.data.text !== "<>") look(mtextPlain(e.data.text));
      const b = dxf.blocks.get(e.data.block.toUpperCase());
      for (const be of b?.entities || []) if (be.type === "MTEXT" || be.type === "TEXT") look(mtextPlain(be.data?.text));
      if (++seen >= 400) return;
    }
  };
  scan(dxf.entities);
  if (inch > plain && inch >= 3) return { code: 1, mmPerUnit: 25.4, reason: `dimensions are written in inches (${inch} of ${inch + plain} checked)` };
  return { code: 4, mmPerUnit: 1, reason: seen ? "dimensions are plain numbers" : "no dimensions to check" };
}

// ------------------------------------------------------------------ properties
function lineweightMm(hundredths) {
  if (!(hundredths >= 0)) return null;
  const mm = hundredths / 100;
  let best = LW[0];
  for (const w of LW) if (Math.abs(w - mm) < Math.abs(best - mm)) best = w;
  return best;
}
export function studioLinetype(name) {
  const n = String(name || "").toUpperCase();
  if (!n || n === "CONTINUOUS" || n === "BYLAYER" || n === "BYBLOCK") return null;
  if (n.includes("HIDDEN")) return "hidden";
  if (n.includes("CENTER") || n.includes("DASHDOT") || n.includes("PHANTOM")) return "center";
  if (n.includes("DOT")) return "dot";
  if (n.includes("DASH")) return "dashed";
  return "dashed";
}
const hex6 = (rgb) => "#" + (rgb & 0xffffff).toString(16).padStart(6, "0");
const decodeU = (s) => String(s || "").replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

// ------------------------------------------------------------------ geometry helpers
const MIRROR_X = [-1, 0, 0, 1, 0, 0];
/** OCS → WCS in plan: identity, or a mirror for objects drawn upside down (extrusion 0,0,-1); null when tilted (3D). */
function ocsMatrix(n) {
  if (!n) return G.M_IDENTITY || [1, 0, 0, 1, 0, 0];
  const len = Math.hypot(n.x, n.y, n.z) || 1;
  if (Math.abs(n.x / len) < 1e-6 && Math.abs(n.y / len) < 1e-6) return n.z > 0 ? [1, 0, 0, 1, 0, 0] : MIRROR_X;
  return null;
}
function isSimilar(m) {
  const sx = Math.hypot(m[0], m[1]), sy = Math.hypot(m[2], m[3]);
  return Math.abs(sx - sy) <= 1e-9 * Math.max(sx, sy, 1) && Math.abs(m[0] * m[2] + m[1] * m[3]) <= 1e-9 * Math.max(sx * sy, 1);
}
const lin = (m, v) => ({ x: m[0] * v.x + m[2] * v.y, y: m[1] * v.x + m[3] * v.y });           // linear part only
/**
 * Ellipse (or circle / arc) c + u·cos t + v·sin t, t in [t0, t1], after an affine map: the Studio ellipse
 * { c, ax, ratio, t0, t1 } (principal axes found from the conjugate diameters).
 */
export function affineEllipse(m, c, u, v, t0, t1) {
  const U = lin(m, u), V = lin(m, v);
  // rotate the parameter so the two conjugate diameters become perpendicular: tan 2s = 2 U·V / (U·U − V·V)
  const s = 0.5 * Math.atan2(2 * G.dot(U, V), G.dot(U, U) - G.dot(V, V));
  let A = G.add(G.mul(U, Math.cos(s)), G.mul(V, Math.sin(s)));
  let B = G.add(G.mul(U, -Math.sin(s)), G.mul(V, Math.cos(s)));
  let shift = s;                                                       // new t = old t − shift
  if (G.len(B) > G.len(A)) { const tmp = A; A = B; B = G.mul(tmp, -1); shift += Math.PI / 2; }
  const ratio = G.len(A) > 0 ? G.len(B) / G.len(A) : 1;
  // the Studio ellipse runs counter-clockwise: minor axis = A turned +90°
  const ccw = G.cross(A, B) >= 0;
  let a0 = t0 - shift, a1 = t1 - shift;
  if (!ccw) { [a0, a1] = [-a1, -a0]; }
  const full = Math.abs(t1 - t0) >= G.TAU - 1e-9;
  return { c: G.mApply(m, c), ax: A, ratio: Math.min(1, ratio), t0: full ? 0 : G.normAngle(a0), t1: full ? G.TAU : G.normAngle(a1) };
}
/** Points along an arc for hatch boundaries (about every 5°, at least 4). */
function arcPts(c, r, a0, a1, ccw) {
  const sweep = ccw ? G.ccwSweep(a0, a1) || G.TAU : -(G.ccwSweep(a1, a0) || G.TAU);
  const n = Math.max(4, Math.min(256, Math.ceil(Math.abs(sweep) / (5 * D2R))));
  const out = [];
  for (let i = 0; i <= n; i++) out.push(G.arcPoint(c, r, a0 + (sweep * i) / n));
  return out;
}
function bulgePts(verts, closed) {
  const out = [];
  const n = verts.length, segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = verts[i], b = verts[(i + 1) % n], bu = a.b || 0;
    if (!out.length) out.push({ x: a.x, y: a.y });
    if (Math.abs(bu) > 1e-9 && G.dist(a, b) > 1e-12) {
      const arc = G.bulgeArc(a, b, bu);
      const pts = bu > 0 ? arcPts(arc.c, arc.r, arc.a0, arc.a1, true) : arcPts(arc.c, arc.r, arc.a1, arc.a0, true).reverse();
      out.push(...pts.slice(1));
    } else out.push({ x: b.x, y: b.y });
  }
  if (closed && out.length > 1 && G.samePoint(out[0], out[out.length - 1], 1e-9)) out.pop();
  return out;
}
/** Rational / high-degree NURBS sampled to points (homogeneous de Boor). */
function nurbsPoints(deg, knots, ctrl, weights, n = 200) {
  const w = (i) => (weights.length === ctrl.length ? weights[i] : 1);
  const a = knots[deg], b = knots[knots.length - deg - 1];
  const out = [];
  for (let k = 0; k <= n; k++) {
    const t = Math.min(a + ((b - a) * k) / n, b - 1e-12 * Math.max(1, Math.abs(b)));
    let s = deg; while (s < knots.length - deg - 2 && t >= knots[s + 1]) s++;
    const d = [];
    for (let j = 0; j <= deg; j++) { const i = s - deg + j, P = ctrl[Math.max(0, Math.min(ctrl.length - 1, i))], wi = w(Math.max(0, Math.min(ctrl.length - 1, i))); d.push({ x: P.x * wi, y: P.y * wi, w: wi }); }
    for (let r = 1; r <= deg; r++) {
      for (let j = deg; j >= r; j--) {
        const i = s - deg + j, den = knots[i + deg - r + 1] - knots[i];
        const al = den ? (t - knots[i]) / den : 0;
        d[j] = { x: (1 - al) * d[j - 1].x + al * d[j].x, y: (1 - al) * d[j - 1].y + al * d[j].y, w: (1 - al) * d[j - 1].w + al * d[j].w };
      }
    }
    const q = d[deg];
    if (q.w) out.push({ x: q.x / q.w, y: q.y / q.w });
  }
  return out;
}

const H_ALIGN = ["left", "center", "right", "left", "center", "left"];
const V_ALIGN = ["baseline", "bottom", "middle", "top"];
const ATTACH = { 1: ["top", "left"], 2: ["top", "center"], 3: ["top", "right"], 4: ["middle", "left"], 5: ["middle", "center"], 6: ["middle", "right"], 7: ["bottom", "left"], 8: ["bottom", "center"], 9: ["bottom", "right"] };
const UNSUPPORTED = {
  IMAGE: "raster images", VIEWPORT: "layout viewports",
  MLINE: "multilines", REGION: "regions", "3DSOLID": "3D solids", BODY: "3D bodies", SURFACE: "surfaces", MESH: "meshes", MULTILEADER: "multileaders",
  MLEADER: "multileaders", TOLERANCE: "geometric tolerances", OLE2FRAME: "embedded OLE objects", OLEFRAME: "embedded OLE objects", ARC_DIMENSION: "arc-length dimensions",
  LIGHT: "lights", SECTIONOBJECT: "section planes", UNDERLAY: "PDF / DWF underlays", PDFUNDERLAY: "PDF underlays", DWFUNDERLAY: "DWF underlays", DGNUNDERLAY: "DGN underlays",
  SHAPE: "shapes", HELIX: "helixes",
};

/**
 * @param dxf result of readDxf()
 * @param opts { unitsMm?: mm per drawing unit (default from the file, else 1), maxEntities? }
 * @returns { doc, report }
 */
export function dxfToDocument(dxf, { unitsMm = null, maxEntities = MAX_ENTITIES } = {}) {
  const k = unitsMm ?? (INSUNITS_MM[dxf.header.$INSUNITS] || 1);
  const ROOT = G.mScale(k);
  const doc = createDocument({ withTemplate: false });
  doc.layers = []; doc.entities = {}; doc.order = []; doc.blocks = {};
  // text styles: AutoCAD's names, the font each one names (family from the style's extended data, else its font file)
  doc.textStyles = sanitizeTextStyles([...(dxf.styles?.values() || [])].filter((s) => String(s.name || "").trim()).map((s) => styleFromAcad(s, k)));
  const styleByName = new Map(doc.textStyles.map((s) => [s.name.toUpperCase(), s]));
  const shxStyles = new Set(doc.textStyles.filter((s) => isShx(s.file)).map((s) => s.name.toUpperCase()));
  /** The Studio style name for an AutoCAD style reference (undefined = Standard); SHX fonts are counted (shown as TrueType). */
  const styleName = (n) => {
    const s = n ? styleByName.get(String(n).toUpperCase()) : null;
    if (!s) return undefined;
    if (shxStyles.has(s.name.toUpperCase())) bump("approximated", "texts in AutoCAD SHX (single-stroke) fonts (shown with a TrueType font)");
    return s.name.toUpperCase() === "STANDARD" ? undefined : s.name;
  };
  const DISPLAY = { 1: "mm", 10: "cm", 1000: "m", 25.4: "in", 304.8: "ft" };
  if (DISPLAY[k]) doc.settings.units = { ...doc.settings.units, format: DISPLAY[k] };
  const ib = dxf.header.$INSBASE;                                   // INSBASE: the drawing's base point, kept for DXF export
  if (ib && typeof ib === "object" && Number.isFinite(ib.x) && Number.isFinite(ib.y) && (ib.x || ib.y)) doc.settings.insBase = { x: ib.x * k, y: ib.y * k };
  // point style (PDMODE / PDSIZE): a positive size is a length in the file's unit
  if (E.PDMODES.includes(dxf.header.$PDMODE)) doc.settings.pdmode = dxf.header.$PDMODE;
  if (Number.isFinite(dxf.header.$PDSIZE) && dxf.header.$PDSIZE !== 0) doc.settings.pdsize = dxf.header.$PDSIZE > 0 ? dxf.header.$PDSIZE * k : Math.max(-100, dxf.header.$PDSIZE);
  const report = {
    format: "DXF", version: DXF_VERSIONS[dxf.version] ? `AutoCAD ${DXF_VERSIONS[dxf.version]} DXF (${dxf.version})` : `DXF ${dxf.version}`,
    units: INSUNITS_NAME[dxf.header.$INSUNITS] ?? `code ${dxf.header.$INSUNITS}`, unitsMm: k,
    imported: {}, approximated: {}, skipped: {}, failedObjects: [], notes: [], truncated: false,
    totalObjects: dxf.total, layers: 0, blocksUsed: 0,
  };
  const bump = (bucket, key, n = 1) => { report[bucket][key] = (report[bucket][key] || 0) + n; };

  // ---------------------------------------------------------------- layers
  const layerIds = new Map();
  const layerColor = new Map();
  const addLayer = (name, L) => {
    const key = name.toUpperCase();
    if (layerIds.has(key)) return layerIds.get(key);
    const id = `L${doc.layers.length + 1}`;
    const ly = newLayer(id, name.slice(0, 120), L ? (L.trueColor !== null ? hex6(L.trueColor) : aciHex(L.color)) : "#000000");
    if (L) {
      ly.visible = !L.off;
      if (L.frozen) ly.frozen = true;                     // AutoCAD's Freeze (hidden like Off; cannot be current)
      if (L.desc) ly.desc = decodeU(L.desc).slice(0, 255);
      ly.locked = !!L.locked;
      ly.plot = L.plot !== false;
      ly.linetype = studioLinetype(L.linetype) || "continuous";
      const lw = lineweightMm(L.lineweight);
      if (lw !== null) ly.lineweight = lw;
    }
    doc.layers.push(ly);
    layerIds.set(key, id);
    layerColor.set(id, ly.color);
    return id;
  };
  addLayer("0", dxf.layers.get("0") || null);
  const zeroIdOf = () => layerIds.get("0");
  for (const [name, L] of [...dxf.layers.entries()].sort((a, b) => a[0].localeCompare(b[0]))) addLayer(name, L);
  const zeroId = layerIds.get("0");

  function props(e) {
    const layer = addLayer(e.layer || "0", dxf.layers.get(e.layer) || null);
    let color = null;
    if (e.trueColor !== null) color = hex6(e.trueColor);
    else if (e.color >= 1 && e.color <= 255) color = aciHex(e.color);
    const linetype = e.linetype ? studioLinetype(e.linetype) ?? (/^continuous$/i.test(e.linetype) ? "continuous" : null) : null;
    const lineweight = lineweightMm(e.lineweight);
    // AutoCAD's block rules, kept on block parts (see E.insertChildren): layer 0 → the reference's layer; ByBlock colour,
    // line type, line weight → the reference's. Removed again for objects placed directly in the drawing.
    const bb = {};
    if (e.color === 0) bb.color = true;
    if (/^byblock$/i.test(e.linetype || "")) bb.linetype = true;
    if (e.lineweight === -2) bb.lineweight = true;
    return { layer, color, linetype, lineweight, _l0: layer === zeroIdOf(), _bb: Object.keys(bb).length ? bb : null };
  }

  // ---------------------------------------------------------------- dimension style sizes (drawing units)
  const HDR = dxf.header;
  const dimStyle = (name) => {
    const s = dxf.dimstyles.get(String(name || "STANDARD").toUpperCase()) || dxf.dimstyles.get("STANDARD") || {};
    const scale = (s.dimscale ?? HDR.$DIMSCALE ?? 1) || 1;
    const txt = (s.dimtxt ?? HDR.$DIMTXT ?? (HDR.$MEASUREMENT === 0 ? 0.18 : 2.5)) * scale;
    const asz = (s.dimasz ?? HDR.$DIMASZ ?? (HDR.$MEASUREMENT === 0 ? 0.18 : 2.5)) * scale;
    const tick = (s.dimtsz ?? HDR.$DIMTSZ ?? 0) > 0;
    return { h: txt > 0 ? txt : 2.5, as: asz > 0 ? asz : undefined, arrow: tick ? "tick" : "arrow" };
  };

  // ---------------------------------------------------------------- output sinks
  let seq = 0;
  /** Block part: keep the AutoCAD block rules as layer0 / bb; anything else: drop the markers. */
  function blockPart(ent) {
    if (ent._l0) ent.layer0 = true;
    if (ent._bb) ent.bb = ent._bb;
    delete ent._l0; delete ent._bb;
    return ent;
  }
  function placed(ent) {
    if (ent._bb?.color) bump("approximated", "ByBlock colours outside blocks (shown in the layer colour)");
    delete ent._l0; delete ent._bb;
    return ent;
  }
  function sinkDoc(kind) {
    return (ent) => {
      placed(ent);
      if (doc.order.length >= maxEntities) { report.truncated = true; return false; }
      seq += 1;
      ent.id = `e${seq.toString(36)}`;
      if (!E.isValid(ent)) { bump("skipped", "invalid or zero-size geometry"); return false; }
      doc.entities[ent.id] = ent; doc.order.push(ent.id);
      bump("imported", kind(ent));
      return true;
    };
  }
  const KIND = { line: "lines", polyline: "polylines", circle: "circles", arc: "arcs", text: "texts", dim: "dimensions", ellipse: "ellipses", spline: "splines",
    hatch: "hatches", leader: "leaders", insert: "block references", attdef: "attribute definitions" };
  const docSink = sinkDoc((e) => (e.type === "polyline" && e.fill ? "filled areas" : KIND[e.type] || e.type));

  // ---------------------------------------------------------------- blocks (kept as blocks)
  const blockIds = new Map();               // NAME → block id ("" while being built: cycle guard)
  let blockSeq = 0;
  function blockId(name) {
    const key = String(name || "").toUpperCase();
    if (blockIds.has(key)) return blockIds.get(key) || null;
    const b = dxf.blocks.get(key);
    if (!b) return null;
    if (b.flags & 4) return null;                                        // external reference
    blockIds.set(key, "");
    const ents = [];
    let n = 0;
    const sink = (ent) => {
      blockPart(ent);
      if (ents.length >= MAX_BLOCK_OBJECTS) { bump("skipped", "objects beyond the per-block limit"); return false; }
      ent.id = `k${++n}`;
      if (!E.isValid(ent)) { bump("skipped", "invalid or zero-size geometry (in blocks)"); return false; }
      ents.push(ent);
      return true;
    };
    for (const e of b.entities) convert(e, ROOT, sink, 1, new Set([key]));
    const id = `B${(++blockSeq).toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const def = { id, name: b.name.slice(0, 255), base: G.mApply(ROOT, b.base), rev: 1, ents, acad: true };
    doc.blocks[id] = def;
    E.registerBlock(def);
    blockIds.set(key, id);
    return id;
  }

  // ---------------------------------------------------------------- one entity
  function textOf(d, p, M, isAttr = false) {
    let at = d.ins, hA = "left", vA = "baseline";
    if ((d.hj || d.vj) && d.align && d.hj !== 3 && d.hj !== 5) {
      at = d.align;
      hA = H_ALIGN[d.hj] || "left";
      vA = d.hj === 4 ? "middle" : V_ALIGN[d.vj] || "baseline";
    }
    if (d.hj === 3 || d.hj === 5) bump("approximated", `${isAttr ? "attributes" : "texts"} aligned / fitted between two points (shown at the start point)`);
    if (d.gen & 6) bump("approximated", "mirrored / upside-down texts (kept readable)");
    const value = cleanText(decodeU(d.text));
    if (!value.trim()) return null;
    const t = { type: "text", ...p, p: at, h: d.h > 0 ? d.h : 1, rot: (d.rot || 0) * D2R, value: value.slice(0, 20000), hAlign: hA, vAlign: vA };
    if (d.wf && Math.abs(d.wf - 1) > 1e-6) t.wf = d.wf;
    const sn = styleName(d.style); if (sn) t.style = sn;
    return E.transform(t, M);
  }

  function convert(e, M, sink, depth, stack) {
    if (e.type === "_BAD") { bump("skipped", "damaged objects"); report.failedObjects.length < 20 && report.failedObjects.push({ type: e.error, count: 1, reasons: [] }); return; }
    if (e.paper && depth === 0) { bump("skipped", "paper-space / layout objects (model space only for now)"); return; }
    if (e.invisible) { bump("skipped", "invisible objects"); return; }
    const d = e.data;
    if (!d) { bump("skipped", `${UNSUPPORTED[e.type] || `${e.type} objects`} (not supported yet)`); return; }
    const p = props(e);
    const ocs = ocsMatrix(e.extrusion);
    const sim = isSimilar(M);
    const put = (ent) => sink(ent);
    switch (e.type) {
      case "LINE": {
        if (G.dist(d.a, d.b) < 1e-12) { bump("skipped", "zero-length lines"); return; }
        put(E.transform({ type: "line", ...p, a: d.a, b: d.b }, M)); return;
      }
      case "CIRCLE": case "ARC": {
        if (!ocs) { bump("skipped", "3D-oriented circles / arcs"); return; }
        const MM = G.mMultiply(M, ocs);
        const full = e.type === "CIRCLE";
        const a0 = full ? 0 : d.a0 * D2R, a1 = full ? G.TAU : d.a1 * D2R;
        if (isSimilar(MM)) {
          put(E.transform(full ? { type: "circle", ...p, c: d.c, r: d.r } : { type: "arc", ...p, c: d.c, r: d.r, a0: G.normAngle(a0), a1: G.normAngle(a1) }, MM));
          return;
        }
        let t1 = a1; if (!full && t1 <= a0) t1 += G.TAU;
        put({ type: "ellipse", ...p, ...affineEllipse(MM, d.c, { x: d.r, y: 0 }, { x: 0, y: d.r }, a0, t1) });
        bump("approximated", "circles / arcs in unevenly scaled blocks (became ellipses — exact)");
        return;
      }
      case "ELLIPSE": {
        const ex = e.extrusion;
        if (ex && (Math.abs(ex.x) > 1e-6 || Math.abs(ex.y) > 1e-6)) { bump("skipped", "3D-oriented ellipses"); return; }
        const flip = !!ex && ex.z < 0;
        const ratio = Math.min(1, Math.max(1e-9, d.ratio));
        const u = d.major, v = G.mul({ x: -u.y, y: u.x }, ratio * (flip ? -1 : 1));      // minor = N × major · ratio
        let t0 = d.t0, t1 = d.t1;
        if (t1 <= t0) t1 += G.TAU;
        put({ type: "ellipse", ...p, ...affineEllipse(M, d.c, u, v, t0, t1) });
        return;
      }
      case "SPLINE": {
        const deg = d.degree;
        const rational = d.weights.length === d.ctrl.length && d.weights.some((w) => Math.abs(w - d.weights[0]) > 1e-12);
        const ok = deg >= 1 && deg <= 3 && !rational && d.ctrl.length >= deg + 1 && d.knots.length === d.ctrl.length + deg + 1;
        if (ok) {
          const s = { type: "spline", ...p, deg, ctrl: d.ctrl.map((q) => G.mApply(M, q)), knots: [...d.knots] };
          if (d.fit.length >= 2 && d.fit.length <= 400) s.fit = d.fit.map((q) => G.mApply(M, q));
          if (C.validSpline(s)) { put(s); return; }
        }
        if (d.ctrl.length >= 2 && d.knots.length === d.ctrl.length + deg + 1) {
          bump("approximated", rational ? "rational splines (fine polylines)" : "splines of degree above 3 (fine polylines)");
          put({ type: "polyline", ...p, pts: nurbsPoints(deg, d.knots, d.ctrl, d.weights).map((q) => G.mApply(M, q)), closed: false });
          return;
        }
        if (d.fit.length >= 2) {
          const s = C.splineThrough(d.fit.map((q) => G.mApply(M, q)));
          if (s) { put({ type: "spline", ...p, ...s }); bump("approximated", "splines given only by fit points (refitted)"); return; }
        }
        bump("skipped", "empty or damaged splines"); return;
      }
      case "LWPOLYLINE": case "POLYLINE": {
        if (!ocs && e.type === "LWPOLYLINE") { bump("skipped", "3D-oriented polylines"); return; }
        let verts, closed, constW = 0;
        if (e.type === "LWPOLYLINE") {
          verts = d.verts; closed = d.closed;
          // one width everywhere (group 43, or the same start / end width on every vertex) is kept; tapering widths are not
          const w0 = verts[0]?.w0 || 0;
          const even = verts.every((v, i) => (v.w0 || 0) === w0 && ((v.w1 || 0) === w0 || (!closed && i === verts.length - 1)));
          if (d.constWidth > 0) constW = d.constWidth;
          else if (w0 > 0 && even) constW = w0;
          else if (verts.some((v) => v.w0 > 0 || v.w1 > 0)) bump("approximated", "polylines with changing widths (shown with no width)");
        } else {
          if (d.flags & (16 | 64)) { bump("skipped", "3D polygon meshes / polyface meshes"); return; }
          verts = d.verts.filter((v) => !(v.flags & 16)).map((v) => ({ x: v.p.x, y: v.p.y, b: v.b }));
          closed = (d.flags & 1) === 1;
          if (d.flags & 8) bump("approximated", "3D polylines (flattened to plan)");
          if (!ocs) { bump("skipped", "3D-oriented polylines"); return; }
        }
        const pts = verts.map((v) => ({ x: v.x, y: v.y }));
        if (pts.length < 2) { bump("skipped", "polylines with fewer than 2 points"); return; }
        const MM = G.mMultiply(M, ocs);
        const bulged = verts.some((v) => Math.abs(v.b || 0) > 1e-9);
        const wide = constW > 0 && isSimilar(MM) ? { w: constW } : {};
        if (constW > 0 && !wide.w) bump("approximated", "wide polylines in unevenly scaled blocks (shown with no width)");
        if (!bulged) { put(E.transform({ type: "polyline", ...p, pts, closed: closed && pts.length > 2, ...wide }, MM)); return; }
        if (isSimilar(MM)) { put(E.transform({ type: "polyline", ...p, pts, closed: closed && pts.length >= 2, b: verts.map((v) => v.b || 0), ...wide }, MM)); return; }
        bump("approximated", "polylines with arcs in unevenly scaled blocks (fine polylines)");
        put({ type: "polyline", ...p, pts: bulgePts(verts, closed).map((q) => G.mApply(MM, q)), closed });
        return;
      }
      case "TEXT": {
        if (!ocs) { bump("skipped", "3D-oriented texts"); return; }
        const t = textOf(d, p, G.mMultiply(M, ocs));
        if (t) put(t); else bump("skipped", "empty texts");
        if (!sim) bump("approximated", "texts in unevenly scaled blocks");
        return;
      }
      case "MTEXT": {
        if (e.handle && usedNotes.has(e.handle)) return;                     // shown as its leader's text
        const [vA, hA] = ATTACH[d.attach] || ["top", "left"];
        const rot = d.xdir && (d.xdir.x || d.xdir.y) ? Math.atan2(d.xdir.y, d.xdir.x) : d.rotRad || 0;
        const value = mtextPlain(decodeU(d.text));
        if (!value.trim()) { bump("skipped", "empty texts"); return; }
        if (/\\[fFhHcC]/.test(d.text)) bump("approximated", "multiline text formatting (fonts / sizes / colours inside the text are shown plain)");
        const t = { type: "text", ...p, p: d.ins, h: d.h > 0 ? d.h : 1, rot, value: value.slice(0, 20000), hAlign: hA, vAlign: vA };
        if (d.width > 0) t.width = d.width;
        const sn = styleName(d.style); if (sn) t.style = sn;
        put(E.transform(t, M));
        return;
      }
      case "ATTDEF": {
        if (d.flags & 1) { bump("skipped", "hidden attribute definitions"); return; }
        const t = textOf({ ...d, text: d.text || d.tag || "?" }, p, G.mMultiply(M, ocs || [1, 0, 0, 1, 0, 0]), true);
        if (!t) return;
        const tag = String(d.tag || "TAG").replace(/\s+/g, "_").slice(0, 100);
        const { value: _v, ...rest } = t;
        put({ ...rest, type: "attdef", tag, prompt: String(d.prompt || "").slice(0, 200), value: cleanText(decodeU(d.text)).slice(0, 1000) });
        return;
      }
      case "INSERT": {
        if (depth > 16 || stack.has(d.block.toUpperCase())) { bump("skipped", "blocks nested too deeply or inside themselves"); return; }
        const b = dxf.blocks.get(d.block.toUpperCase());
        if (!b) { bump("skipped", "references to missing blocks"); return; }
        if (b.flags & 4) { bump("skipped", `external references (xref "${b.name}")`); return; }
        if (!ocs) { bump("skipped", "3D-oriented block references"); return; }
        const MM = G.mMultiply(M, ocs);
        const even = Math.abs(Math.abs(d.sx) - Math.abs(d.sy)) <= 1e-9 * Math.max(Math.abs(d.sx), 1) && Math.abs(d.sx) > 1e-12;
        const grid = [];
        for (let r = 0; r < d.rows; r++) for (let c = 0; c < d.cols; c++) grid.push(G.add(d.ins, G.mApply(G.mRotate(d.rot * D2R), { x: c * d.colSp, y: r * d.rowSp })));
        if (grid.length > 1) bump("approximated", "MINSERT arrays (became separate block copies)", grid.length);
        for (const ins of grid) {
          if (even && isSimilar(MM)) {
            const id = blockId(d.block);
            if (!id) { bump("skipped", "blocks that could not be read"); continue; }
            // DXF scale (sx, sy) with one negative = a mirror: Studio flips about the block's X axis (sy < 0)
            let rot = d.rot * D2R, flip = false;
            if (d.sx < 0 && d.sy > 0) { flip = true; rot += Math.PI; }
            else if (d.sx > 0 && d.sy < 0) flip = true;
            else if (d.sx < 0 && d.sy < 0) rot += Math.PI;
            const raw = { type: "insert", ...p, block: id, p: ins, s: Math.abs(d.sx), rot: G.normAngle(rot), flip };
            const placed = E.transform(raw, MM);
            placed.s /= k;                                                // the definition is already in mm
            if (!placed.flip) delete placed.flip;
            const attrs = {}, ao = {};
            const attdefs = E.getBlock(id).ents.filter((x) => x.type === "attdef");
            for (const a of d.attribs) {
              if (a.data.flags & 1) { bump("skipped", "hidden attributes"); continue; }
              const tag = String(a.data.tag || "").replace(/\s+/g, "_").toUpperCase();
              const def = attdefs.find((x) => x.tag.toUpperCase() === tag);
              if (def) {
                attrs[def.tag] = cleanText(decodeU(a.data.text)).slice(0, 1000);
                // an attribute AutoCAD moved, turned or resized in this copy only keeps its place (its layer and colour follow the block)
                const t = textOf({ ...a.data, text: a.data.text || "x" }, props(a), G.mMultiply(M, ocsMatrix(a.extrusion) || [1, 0, 0, 1, 0, 0]), true);
                const o = t && ownSettings(placed, def, { ...t, style: t.style || "Standard", wf: t.wf || 1, layer: placed.layer, color: placed.color ?? null, linetype: placed.linetype ?? null, lineweight: placed.lineweight ?? null });
                if (o) ao[def.tag] = o;
              }
              else { const t = textOf(a.data, props(a), G.mMultiply(M, ocsMatrix(a.extrusion) || [1, 0, 0, 1, 0, 0]), true); if (t) put(t); bump("approximated", "attributes without a definition in their block (imported as text)"); }
            }
            if (Object.keys(attrs).length) placed.attrs = attrs;
            if (Object.keys(ao).length) placed.ao = ao;
            put(placed);
          } else {
            // uneven X/Y scale: the Studio's blocks scale evenly, so this copy is exploded (exact geometry)
            bump("approximated", "block copies with uneven X / Y scale (exploded into their objects)");
            const L = G.mMultiply(G.mTranslate(ins.x, ins.y), G.mMultiply(G.mRotate(d.rot * D2R), G.mMultiply([d.sx, 0, 0, d.sy, 0, 0], G.mTranslate(-b.base.x, -b.base.y))));
            const BM = G.mMultiply(MM, L);
            const st = new Set([...stack, d.block.toUpperCase()]);
            for (const be of b.entities) if (be.type !== "ATTDEF") convert(be, BM, sink, depth + 1, st);
            for (const a of d.attribs) { if (a.data.flags & 1) continue; const t = textOf(a.data, props(a), MM, true); if (t) put(t); }
          }
        }
        return;
      }
      case "DIMENSION": {
        const drawn = drawnDim(d);
        const st = drawn ? { ...dimStyle(d.style), ...drawn } : dimStyle(d.style);
        const native = dimEntity(d, p, st);
        if (native) {
          const fixed = native._fixedText;
          delete native._fixedText;
          const ent = E.transform(native, M);
          if (E.isValid({ id: "x", ...ent })) {
            put(ent);
            if (fixed === "words") bump("approximated", "dimension texts with added words (kept as written; they no longer update)");
            else if (fixed === "drawn") bump("approximated", "dimension texts no format reproduces (kept as AutoCAD wrote them; they no longer update)");
            return;
          }
        }
        // ordinate dimensions and anything else: the drawn lines, arrows and text from the dimension's block
        const b = dxf.blocks.get(String(d.block).toUpperCase());
        if (!b) { bump("skipped", "dimensions without their drawn geometry"); return; }
        bump("approximated", "ordinate / unusual dimensions (as lines and text)");
        for (const be of b.entities) convert(be, M, sink, depth + 1, new Set([...stack, String(d.block).toUpperCase()]));
        return;
      }
      case "LEADER": {
        if (d.pts.length < 2) { bump("skipped", "leaders with fewer than 2 points"); return; }
        const st = dimStyle(d.style);
        const pts = d.pts.slice(0, 100);
        // the leader's note is a separate MTEXT that the leader points to (group 340): it becomes the leader's text
        const note = d.annotation ? annotations.get(d.annotation) : null;
        const l = { type: "leader", ...p, pts, text: note ? mtextPlain(decodeU(note.data.text)).slice(0, 2000) : "", h: note?.data.h > 0 ? note.data.h : d.textH > 0 ? d.textH : st.h };
        const lsn = note ? styleName(note.data.style) : undefined; if (lsn) l.style = lsn;
        if (d.spline) { l.spline = true; bump("approximated", "curved (spline) leaders (the Studio draws its own smooth curve through the same points)"); }
        if (d.fromMultileader && note) bump("approximated", "multileaders (leader + note; the note sits at the end of the landing)");
        put(E.transform(l, M));
        return;
      }
      case "HATCH": {
        if (!ocs) { bump("skipped", "3D-oriented hatches"); return; }
        const MM = G.mMultiply(M, ocs);
        const loops = [];
        const paths = [...d.paths].sort((a, b) => Number(b.external || b.outermost) - Number(a.external || a.outermost));
        let curved = false;
        for (const path of paths) {
          let pts = [];
          if (path.poly) { if (path.poly.some((v) => Math.abs(v.b) > 1e-9)) curved = true; pts = bulgePts(path.poly, true); }
          else {
            for (const ed of path.edges) {
              let seg = [];
              if (ed.t === "line") seg = [ed.a, ed.b];
              else if (ed.t === "arc") { curved = true; seg = ed.ccw ? arcPts(ed.c, ed.r, ed.a0 * D2R, ed.a1 * D2R, true) : arcPts(ed.c, ed.r, -ed.a0 * D2R, -ed.a1 * D2R, false); }
              else if (ed.t === "ellipse") {
                curved = true;
                const v = G.mul({ x: -ed.major.y, y: ed.major.x }, ed.ratio);
                let s0 = ed.a0 * D2R, s1 = ed.a1 * D2R;
                if (!ed.ccw) { s0 = -s0; s1 = -s1; }
                const lo = Math.min(s0, s1); let hi = Math.max(s0, s1); if (hi - lo < 1e-9) hi = lo + G.TAU;
                const n = Math.max(8, Math.ceil((hi - lo) / (5 * D2R)));
                for (let q = 0; q <= n; q++) { const t = lo + ((hi - lo) * q) / n; seg.push(G.add(ed.c, G.add(G.mul(ed.major, Math.cos(t)), G.mul(v, Math.sin(t))))); }
                if (!ed.ccw) seg.reverse();
              } else if (ed.t === "spline") {
                curved = true;
                seg = ed.ctrl.length >= 2 && ed.knots.length === ed.ctrl.length + ed.degree + 1 ? nurbsPoints(ed.degree, ed.knots, ed.ctrl, ed.weights, 64) : ed.fit;
              }
              if (pts.length && seg.length && G.samePoint(pts[pts.length - 1], seg[0], 1e-6)) seg = seg.slice(1);
              pts.push(...seg);
            }
            if (pts.length > 1 && G.samePoint(pts[0], pts[pts.length - 1], 1e-6)) pts.pop();
          }
          if (pts.length >= 3) loops.push(pts.map((q) => G.mApply(MM, q)));
        }
        if (!loops.length) { bump("skipped", "hatches without a readable boundary"); return; }
        if (curved) bump("approximated", "curved hatch boundaries (follow the curve in short straight steps)");
        let pattern = String(d.pattern || "").toUpperCase();
        if (d.solid || d.gradient) pattern = "SOLID";
        if (d.gradient) bump("approximated", "gradient hatches (shown as solid colour)");
        // the outer boundary must come first and enclose an area
        loops.sort((a, b) => G.polygonArea(b) - G.polygonArea(a));
        let h;
        const own = pattern !== "SOLID" && !Object.prototype.hasOwnProperty.call(H.PATTERNS, pattern) ? ownPattern(d) : null;
        if (own) {
          // a pattern the Studio does not have: drawn from the line families written in the file (exactly as AutoCAD)
          const sc = G.mUniformScale(MM), rot = Math.atan2(MM[1], MM[0]);
          h = { type: "hatch", ...p, loops, pattern: (pattern || "CUSTOM").slice(0, 64), def: own, scale: sc, angle: G.normAngle(rot), o: G.mApply(MM, { x: 0, y: 0 }) };
          bump("imported", "hatch patterns kept from the file (not in the Studio's list)");
        } else {
          if (pattern !== "SOLID" && !Object.prototype.hasOwnProperty.call(H.PATTERNS, pattern)) { bump("approximated", `hatch pattern ${pattern || "(none)"} (shown as ANSI31)`); pattern = "ANSI31"; }
          h = { type: "hatch", ...p, loops, pattern, scale: hatchScale(d, pattern, MM), angle: G.normAngle((d.angle || 0) * D2R) };
          if (depth > 0 && pattern !== "SOLID") h.o = G.mApply(MM, { x: 0, y: 0 });   // inside a block: the pattern moves with the block
        }
        if (!E.isValid({ id: "x", ...h }) && pattern === "SOLID") {
          // a sliver too thin to be a hatch: kept as filled outlines instead of being dropped
          bump("approximated", "very thin solid hatches (kept as filled outlines)");
          for (const L of loops) put({ type: "polyline", ...p, pts: L, closed: true, fill: true });
          return;
        }
        put(h);
        return;
      }
      case "SOLID": case "TRACE": {
        if (!ocs) { bump("skipped", "3D-oriented solids"); return; }
        const [a, b, c, dd] = d.corners;
        const pts = [a, b, dd, c].filter((q, i, arr) => i === 0 || !G.samePoint(q, arr[i - 1], 1e-9));
        if (pts.length < 3) { bump("skipped", "degenerate filled areas"); return; }
        put({ type: "polyline", ...p, pts: pts.map((q) => G.mApply(G.mMultiply(M, ocs), q)), closed: true, fill: true });
        return;
      }
      case "3DFACE": {
        bump("approximated", "3D faces (outline in plan)");
        const pts = d.corners.filter((q, i, arr) => i === 0 || !G.samePoint(q, arr[i - 1], 1e-9));
        if (pts.length >= 3) put({ type: "polyline", ...p, pts: pts.map((q) => G.mApply(M, q)), closed: true });
        return;
      }
      case "ACAD_TABLE": {
        const b = dxf.blocks.get(String(d.block).toUpperCase());
        if (!b) { bump("skipped", "tables without their drawn geometry"); return; }
        bump("approximated", "tables (as lines and text)");
        for (const be of b.entities) convert(be, M, sink, depth + 1, stack);
        return;
      }
      case "POINT": put(E.transform({ type: "point", ...p, p: d.p }, M)); return;
      case "XLINE": case "RAY": {
        const L = Math.hypot(d.d.x, d.d.y);
        if (!(L > 1e-12)) { bump("skipped", "construction lines without a direction"); return; }
        put(E.transform({ type: e.type.toLowerCase(), ...p, p: d.p, d: { x: d.d.x / L, y: d.d.y / L } }, M));
        return;
      }
      case "WIPEOUT": {
        // clip boundary in pixels, origin at the image's upper-left corner (rectangle: 2 corners)
        let v = d.verts;
        if (d.clipType === 1 && v.length === 2) v = [v[0], { x: v[1].x, y: v[0].y }, v[1], { x: v[0].x, y: v[1].y }];
        const Hpx = d.size.y || 1;
        let pts = v.map((q) => ({ x: d.ins.x + d.u.x * (q.x + 0.5) + d.v.x * (Hpx - q.y - 0.5), y: d.ins.y + d.u.y * (q.x + 0.5) + d.v.y * (Hpx - q.y - 0.5) }));
        if (pts.length > 1 && G.samePoint(pts[0], pts[pts.length - 1], 1e-9)) pts = pts.slice(0, -1);
        const w = { type: "wipeout", ...p, pts };
        if (pts.length < 3 || !E.isValid({ id: "x", ...E.transform(w, M) })) { bump("skipped", "wipeouts without an area"); return; }
        put(E.transform(w, M));
        return;
      }
      default:
        bump("skipped", `${UNSUPPORTED[e.type] || `${e.type} objects`} (not supported yet)`);
    }
  }

  /**
   * The file's own pattern lines as a Studio definition: [angle°, x, y, shift along, spacing across, dashes…] in drawing
   * units at hatch angle 0 (the file's lines are already scaled and turned). null when the file has none.
   */
  function ownPattern(d) {
    const L = (d.patternLines || []).filter((l) => l.length >= 5);
    if (!L.length || L.length > 64) return null;
    const def = [];
    for (const [a, bx, by, ox, oy, ...dash] of L) {
      const r = a * D2R, u = { x: Math.cos(r), y: Math.sin(r) }, n = { x: -u.y, y: u.x };
      const shift = ox * u.x + oy * u.y, spacing = ox * n.x + oy * n.y;
      if (!(Math.abs(spacing) > 1e-9)) continue;
      def.push([a, bx, by, shift, spacing, ...dash.slice(0, 32)]);
    }
    return def.length ? def : null;
  }

  /**
   * Studio pattern scale (pattern numbers × scale = mm). Exact from the pattern lines written in the file (the spacing of
   * the first line family); otherwise from AutoCAD's own pattern files: acad.pat (inch numbers) when $MEASUREMENT = 0,
   * acadiso.pat (mm numbers, the same as the Studio's) when 1.
   */
  function hatchScale(d, pattern, MM) {
    const def = H.PATTERNS[pattern]?.lines?.[0];
    const L = d.patternLines?.[0];
    const sc = G.mUniformScale(MM);
    if (def && L && L.length >= 5 && Math.abs(def[4]) > 1e-12) {
      const a = L[0] * D2R, spacing = Math.abs(Math.cos(a) * L[4] - Math.sin(a) * L[3]);
      if (spacing > 1e-12) return (spacing * sc) / Math.abs(def[4]);
    }
    const imperial = (HDR.$MEASUREMENT ?? (INSUNITS_MM[HDR.$INSUNITS] === 25.4 || INSUNITS_MM[HDR.$INSUNITS] === 304.8 ? 0 : 1)) === 0;
    const base = imperial ? 0.125 : 3.175;
    return ((d.scale || 1) * base * sc) / 3.175;
  }

  // ---------------------------------------------------------------- dimension formats (what AutoCAD printed)
  // Each dimension's block holds the text AutoCAD drew. Per dimension style, the format that reproduces the most of those
  // texts is found (core/dimformat.js); dimensions it reproduces stay live, the others keep AutoCAD's text as written.
  const PREFIX = /^(?:R|\u00d8|%%[cC])\s*/;
  // the style's prefix / suffix (DIMPOST "prefix<>suffix"): taken off the drawn text before its number format is worked out
  const postOf = (style) => {
    const p = dxf.dimstyles.get(String(style || "STANDARD").toUpperCase())?.dimpost?.replace(/\\X/g, "");
    if (!p || !p.includes("<>")) return null;
    const [prefix, suffix] = p.split("<>");
    return prefix || suffix ? { prefix, suffix } : null;
  };
  /** The style's tolerance / alternate units (DIMTOL, DIMLIM, DIMALT …) for a dimension whose value is written in shownMm. */
  const rec = (style) => dxf.dimstyles.get(String(style || "STANDARD").toUpperCase()) || null;
  const hasTolAlt = (style) => { const r = rec(style); return !!r && (r.dimtol === 1 || r.dimlim === 1 || r.dimalt === 1); };
  const zeros = (z, kind) => {
    const v = Number.isInteger(z) ? z : 0, lo = v & 3, out = {};
    if (v & 4) out.zLead = true;
    if (v & 8) out.trim = true;
    if (kind === "arch" || kind === "eng") { if (lo === 1 || lo === 2) out.zeroFt = true; if (lo === 0 || lo === 2) out.z0in = true; }
    return out;
  };
  const prec8 = (v, d) => (Number.isInteger(v) && v >= 0 && v <= 8 ? v : d);
  const fine = (v) => +(+v).toFixed(9);
  const tolAltOf = (style, shownMm, kind) => {
    const r = rec(style), out = {};
    if (!r) return out;
    if (r.dimtol === 1 || r.dimlim === 1) {
      const tp = fine(((r.dimtp ?? 0) * k) / shownMm), tm = fine(((r.dimtm ?? 0) * k) / shownMm);
      const tz = zeros(r.dimalttz, "dec");
      out.tol = { m: r.dimlim === 1 ? "lim" : Math.abs(tp - tm) < 1e-9 ? "sym" : "dev", up: tp, lo: tm, prec: prec8(r.dimtdec, 2), j: [0, 1, 2].includes(r.dimtolj) ? r.dimtolj : 1,
        ...zeros(r.dimtzin, kind), altPrec: prec8(r.dimalttd, 2), ...(tz.zLead ? { altZLead: true } : {}), ...(tz.trim ? { altTrim: true } : {}) };
      if (r.dimtfac > 0 && r.dimtfac <= 10 && r.dimtfac !== 1) out.tfac = r.dimtfac;
    }
    if (r.dimalt === 1) {
      const kindA = { 1: "sci", 2: "dec", 3: "eng", 4: "arch", 5: "frac", 6: "arch", 7: "frac", 8: "dec" }[r.dimaltu ?? 2] || "dec";
      const precA = prec8(r.dimaltd, 2);
      const [prefix, suffix] = String(r.dimapost || "").includes("[]") ? String(r.dimapost).split("[]") : ["", ""];
      const fmt = { kind: kindA, prec: precA, ...(kindA === "arch" || kindA === "frac" ? { den: 2 ** Math.min(6, precA) } : {}),
        ...(r.dimaltrnd > 0 ? { rnd: r.dimaltrnd } : {}), ...zeros(r.dimaltz, kindA), ...(prefix ? { prefix: prefix.slice(0, 40) } : {}), ...(suffix ? { suffix: suffix.slice(0, 40) } : {}) };
      out.alt = { f: fine(((r.dimaltf > 0 ? r.dimaltf : 25.4) * shownMm) / k), fmt, ...(/\\X/.test(r.dimpost || "") ? { below: true } : {}) };
    }
    return out;
  };
  /**
   * What AutoCAD wrote in a dimension's block: { value: the measured value alone (its prefix / suffix and R / Ø taken
   * off), rest: a tolerance (stacked or ±) and an alternate value [ … ] that followed it }. AutoCAD's tolerance stacks
   * (\S+0.1^-0.05;) become the Studio's own (core/dimformat.js), so they are drawn stacked.
   */
  const drawnParts = (d) => {
    const b = dxf.blocks.get(String(d.block || "").toUpperCase());
    const t = b?.entities.find((x) => (x.type === "MTEXT" || x.type === "TEXT") && x.data);
    if (!t) return null;
    const src = decodeU(t.data.text);
    let v = (t.type === "MTEXT" ? mtextPlain(src.replace(/\\S([^;^]*)\^([^;]*);/g, "$1$2")) : cleanText(src)).replace(/\n/g, " ").trim();
    let rest = "";
    const alt = v.match(/\s*\[[^\]]*\]$/);
    if (alt) { rest = alt[0]; v = v.slice(0, alt.index); }
    const tol = v.match(/(?:[^]*|\s*±[^\s[]+)$/);
    if (tol) { rest = tol[0] + rest; v = v.slice(0, tol.index); }
    const post = postOf(d.style);
    if (post && v.startsWith(post.prefix) && v.endsWith(post.suffix) && v.length > post.prefix.length + post.suffix.length) v = v.slice(post.prefix.length, v.length - post.suffix.length);
    return { value: v.replace(PREFIX, "").trim(), rest };
  };
  const drawnText = (d) => drawnParts(d)?.value || null;
  const overridden = (d) => !!d.text && d.text !== "<>" && d.text !== " ";
  /** AutoCAD drew this dimension's fraction stacked (an MTEXT \S1/2; in its block). */
  const drawnStacked = (d) => {
    const b = dxf.blocks.get(String(d.block || "").toUpperCase());
    return !!b?.entities.some((x) => x.type === "MTEXT" && /\\S[^;^]*[/#][^;]*;/.test(String(x.data?.text || "")));
  };
  /** Text height and end marks exactly as drawn in a dimension's block (AutoCAD's arrow blocks or a filled SOLID). */
  const drawnDim = (d) => {
    const b = dxf.blocks.get(String(d.block || "").toUpperCase());
    if (!b) return null;
    let h = 0, arrow = null, as = 0, lt = null, lw = null, ts = null;
    for (const x of b.entities) {
      if (!h && (x.type === "MTEXT" || x.type === "TEXT") && x.data?.h > 0) { h = x.data.h; ts = x.data.style || null; }
      // the dimension and extension lines: their own linetype and lineweight (the office dashes them, 0.13 mm)
      if (x.type === "LINE" && lt === null) { lt = studioLinetype(x.linetype) || ""; lw = x.lineweight >= 0 ? x.lineweight / 100 : null; }
      if (!arrow && x.type === "INSERT" && x.data) {
        // AutoCAD's arrow blocks (_DOT, _ARCHTICK, _OPEN …): the kind by name, the size from the insert's scale
        const kind = arrowOfBlock(x.data.block);
        const s = Math.abs(x.data.sx || 1);
        if (kind) { arrow = kind; as = s * arrowBlockFactor(kind); }
      }
      if (!arrow && x.type === "SOLID") arrow = "arrow";
    }
    return h > 0 || arrow || lt ? { ...(h > 0 ? { h } : {}), ...(arrow ? { arrow } : {}), ...(as > 0 ? { as } : {}), ...(lt ? { lt } : {}), ...(lw > 0 ? { lw } : {}), ...(ts ? { ts } : {}) } : null;
  };
  const dimSamples = new Map();
  const stackStyles = new Set();                   // styles whose fractions AutoCAD drew stacked (DIMFRAC)
  const collect = (ents) => { for (const e of ents) if (e.type === "DIMENSION" && e.data && [0, 1, 3, 4].includes(e.data.dimType) && !overridden(e.data) && Number.isFinite(e.data.measure)) {
    const text = drawnText(e.data);
    if (!text) continue;
    const key = String(e.data.style || "");
    if (drawnStacked(e.data)) stackStyles.add(key);
    if (!dimSamples.has(key)) dimSamples.set(key, []);
    if (dimSamples.get(key).length < 2000) dimSamples.get(key).push({ mm: e.data.measure * k, text });
  } };
  collect(dxf.entities);
  for (const b of dxf.blocks.values()) collect(b.entities);
  const dimFormats = new Map();                     // style → [{ fmt, matched }] (most used first)
  report.dimensionFormats = [];
  for (const [key, samples] of dimSamples) {
    const list = inferDimFormats(samples, k);
    if (list.length) dimFormats.set(key, list);
    report.dimensionFormats.push({ style: key, total: samples.length, formats: list });
  }

  /** DXF DIMENSION → Studio dimension (drawing units), or null when the Studio has no such kind. */
  function dimEntity(d, p, st) {
    let text;
    const raw = d.text;
    if (raw && raw !== "<>" && raw !== " ") {
      const plain = mtextPlain(decodeU(raw));
      if (plain.includes("<>")) text = plain.replace("<>", d.measure !== null ? String(Number(d.measure.toFixed(4))) : "");
      else text = plain;
    }
    const base = { type: "dim", ...p, h: st.h, ...(st.as ? { as: st.as } : {}), ...(st.arrow !== "arrow" ? { arrow: st.arrow } : {}), ...(text ? { text: text.slice(0, 200) } : {}) };
    const dsn = styleName(st.ts); if (dsn) base.style = dsn;        // the text style AutoCAD drew the number in
    // the dimension style it belongs to (as the DIMSTYLE table spells it)
    const dst = String(dxf.dimstyles.get(String(d.style || "").toUpperCase())?.name || d.style || "").trim();
    if (dst && dst.toUpperCase() !== "STANDARD" && !DS.styleNameError(dst)) base.dstyle = dst;
    // the lines AutoCAD drew carry their own linetype / lineweight when the dimension itself is ByLayer
    if (st.lt && !base.linetype) base.linetype = st.lt;
    if (st.lw > 0 && (base.lineweight === null || base.lineweight === undefined) && E.LINEWEIGHTS.includes(st.lw)) base.lineweight = st.lw;
    let fixed = !!text && raw.includes("<>") ? "words" : false;
    if (!text && d.dimType !== 2 && d.dimType !== 5) {
      const list = dimFormats.get(String(d.style || "")) || [];
      const drawn = drawnText(d);
      const same = (f) => formatDimValue(d.measure * k, f.fmt).replace(/\s+/g, " ") === drawn.replace(/\s+/g, " ");
      const f = !drawn || !Number.isFinite(d.measure) ? list[0] : list.find(same);
      const post = postOf(d.style);
      if (f) base.fmt = { ...(stackStyles.has(String(d.style || "")) && f.fmt.kind !== "dec" ? { ...f.fmt, stack: true } : f.fmt), ...(post?.prefix ? { prefix: post.prefix } : {}), ...(post?.suffix ? { suffix: post.suffix } : {}) };
      else if (drawn && list.length) {
        base.text = (d.dimType === 4 ? "R" : d.dimType === 3 ? "\u00d8" : "") + drawn.slice(0, 190);
        fixed = "drawn";
      }
      // a tolerance or alternate value AutoCAD drew that the style does not give (a DWG, whose styles are not read):
      // kept as written after the live value (<>), or as the whole text for limits (no value of their own)
      const rest = drawnParts(d)?.rest;
      if (rest && !hasTolAlt(d.style)) {
        if (fixed === "drawn") base.text = (base.text + rest).slice(0, 200);
        else if (drawn) base.text = `<>${rest}`.slice(0, 200);
        else { base.text = rest.trim().slice(0, 200); fixed = "drawn"; }
      }
    }
    if (hasTolAlt(d.style)) {
      const f = base.fmt, shownMm = f ? (f.kind === "dec" || f.kind === "sci" ? MM_PER_UNIT[f.unit] : 25.4) : k;
      const ta = tolAltOf(d.style, d.dimType === 2 || d.dimType === 5 ? k : shownMm, f?.kind);
      if (d.dimType === 2 || d.dimType === 5) delete ta.alt;                     // no alternate value on angles
      if (ta.tol || ta.alt) base.dv = ta;
    }
    switch (d.dimType) {
      case 0: return { ...base, kind: "linear", p1: d.p13, p2: d.p14, at: d.p10, rot: G.normAngle((d.rot || 0) * D2R), _fixedText: fixed };
      case 1: return { ...base, kind: "aligned", p1: d.p13, p2: d.p14, at: d.p10, _fixedText: fixed };
      case 4: return { ...base, kind: "radius", p1: d.p10, p2: d.p15, at: d.p11, _fixedText: fixed };
      case 3: return { ...base, kind: "diameter", p1: d.p15, p2: d.p10, at: d.p11, _fixedText: fixed };
      case 5: return { ...base, kind: "angular", c: d.p15, p1: d.p13, p2: d.p14, at: d.p10, _fixedText: fixed };
      case 2: {
        // two lines: 13–14 and 10–15; the arc goes through 16
        const X = G.segmentIntersection(d.p13, d.p14, d.p15, d.p10, { infiniteA: true, infiniteB: true });
        if (X.kind !== "point") return null;
        const far = (a, b) => (G.dist(X.point, a) >= G.dist(X.point, b) ? a : b);
        return { ...base, kind: "angular", c: X.point, p1: far(d.p13, d.p14), p2: far(d.p10, d.p15), at: d.p16, _fixedText: fixed };
      }
      default: return null;
    }
  }

  // ---------------------------------------------------------------- model space
  const stack = new Set();
  // leader notes: MTEXT objects a LEADER points to
  const annotations = new Map(), usedNotes = new Set();
  // (in the drawing and inside blocks: a block's leader shows its note the same way)
  const everywhere = [...dxf.entities, ...[...dxf.blocks.values()].flatMap((b) => b.entities)];
  for (const e of everywhere) if (e.type === "MTEXT" && e.handle) annotations.set(e.handle, e);
  for (const e of everywhere) if (e.type === "LEADER" && e.data?.annotation && annotations.has(e.data.annotation)) usedNotes.add(e.data.annotation);
  const byHandle = new Map();                       // source handle → the Studio objects made from it (groups)
  for (const e of dxf.entities) {
    if (report.truncated) break;
    const n0 = doc.order.length;
    convert(e, ROOT, docSink, 0, stack);
    if (e.handle && doc.order.length > n0) byHandle.set(e.handle, doc.order.slice(n0));
  }
  // named groups (GROUP objects): members found by their handles; unnamed ones (*A…) stay unnamed
  for (const g of dxf.groups || []) {
    const ids = [...new Set(g.handles.flatMap((hd) => byHandle.get(hd) || []))];
    if (!ids.length) continue;
    doc.groups ||= {};
    let name = String(g.name || "").trim(), unnamed = g.unnamed || name.startsWith("*") || !name;
    if (!unnamed) {
      name = name.replace(/[<>/\\":;?*|=`,]/g, "_").slice(0, MAX_GROUP_NAME);
      if (checkGroupName(doc, name)) { let k = 2; while (checkGroupName(doc, `${name}_${k}`)) k++; name = `${name}_${k}`; }
    }
    const id = newGroupId(doc);
    doc.groups[id] = { id, name: unnamed ? anonymousName(doc) : name, desc: g.desc.slice(0, 1000), unnamed, ids };
    bump("imported", "groups");
  }
  // named dimension styles (AutoCAD's DIMSTYLE table): each style used by dimensions comes in with the look of its most
  // common dimension (text height, ends, number format, dashed lines, layer), so dimensions drawn in the Studio match the
  // ones that came from AutoCAD. The current style is the file's $DIMSTYLE when dimensions use it, else the most used.
  {
    const per = new Map();                         // style name → Map(look → count)
    for (const e of Object.values(doc.entities)) {
      if (e.type !== "dim" || e.kind === "angular") continue;
      const st = { textHeight: e.h, arrow: e.arrow || "arrow", ...(e.as > 0 ? { arrowSize: e.as } : {}), ...(e.fmt ? { fmt: e.fmt } : {}),
        ...(e.linetype ? { linetype: e.linetype } : {}), ...(e.lineweight > 0 ? { lineweight: e.lineweight } : {}), ...(e.style ? { textStyle: e.style } : {}),
        ...(e.dv?.tol ? { tol: e.dv.tol } : {}), ...(e.dv?.alt ? { alt: e.dv.alt } : {}), ...(e.dv?.tfac ? { tfac: e.dv.tfac } : {}),
        layer: doc.layers.find((l) => l.id === e.layer)?.name };
      const name = e.dstyle || "Standard", key = JSON.stringify(st);
      if (!per.has(name)) per.set(name, new Map());
      per.get(name).set(key, (per.get(name).get(key) || 0) + 1);
    }
    const styles = [], used = new Map();
    for (const [name, tally] of per) {
      const best = [...tally].sort((a, b) => b[1] - a[1])[0];
      const st = JSON.parse(best[0]); if (!st.layer) delete st.layer;
      styles.push({ name, ...st });
      used.set(name, [...tally.values()].reduce((a, b) => a + b, 0));
    }
    if (styles.length) {
      const list = DS.sanitizeDimStyles(styles.sort((a, b) => (a.name === "Standard" ? -1 : b.name === "Standard" ? 1 : 0)), null);
      const hdr = String(dxf.header.$DIMSTYLE || "");
      const cur = list.find((x) => used.has(x.name) && x.name.toUpperCase() === hdr.toUpperCase())
        || list.filter((x) => used.has(x.name)).sort((a, b) => used.get(b.name) - used.get(a.name))[0] || list[0];
      doc.dimStyles = list;
      doc.settings.dimStyle = { ...cur };
      const { name: _n, ...look } = cur;
      report.dimStyle = { ...look, name: cur.name, used: used.get(cur.name) || 0, styles: list.length };
    }
  }
  report.layers = doc.layers.length;
  report.blocksUsed = Object.keys(doc.blocks).length;
  report.entityCount = doc.order.length;
  doc.layerSeq = doc.layers.length + 1;
  doc.currentLayer = zeroId;
  // a frozen layer cannot be current (AutoCAD): the first layer that is not frozen
  if (doc.layers.find((l) => l.id === zeroId)?.frozen) doc.currentLayer = (doc.layers.find((l) => !l.frozen) || doc.layers[0]).id;
  if (doc.layers.every((l) => l.frozen)) delete doc.layers.find((l) => l.id === doc.currentLayer).frozen;
  doc.seq = seq;
  if (report.truncated) report.notes.push(`Stopped at ${maxEntities.toLocaleString()} objects (the Studio's current limit per drawing).`);
  if (!INSUNITS_MM[dxf.header.$INSUNITS] && unitsMm === null) report.notes.push("The drawing has no units set; it was read as millimetres.");
  report.notes.push("Blocks are kept as blocks (with their attributes); dimensions are kept as dimensions that update when their points move.");
  return { doc, report };
}
