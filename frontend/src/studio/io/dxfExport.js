// Mood Design Studio — Studio drawing → AutoCAD 2000 DXF (AC1015, ASCII). Our own writer; runs in the browser.
// Objects are written as the same AutoCAD objects (no flattening): lines, arcs, circles, polylines with arc segments,
// ellipses, splines, text / multiline text, dimensions (with their drawn block, as AutoCAD expects), leaders, pattern
// and solid hatches (with their pattern lines), blocks with attributes. Geometry is written in the chosen unit
// ($INSUNITS set) exactly: every number is the shortest text that reads back to the same value. Text is ASCII with \U+XXXX for other characters.
import * as G from "../core/geom.js";
import * as E from "../core/entities.js";
import { currentLevel } from "../core/levels.js";
import * as H from "../core/hatch.js";
import { localAttdef, PROP_KEYS } from "../core/attribs.js";
import { aciHex } from "./acad.js";
import { isShx, sanitizeTextStyles } from "../core/textstyle.js";
import { liveGroups, members } from "../core/groups.js";
import * as DS from "../core/dimstyles.js";
import * as DF from "../core/dimformat.js";
import { arrowBlockFactor, arrowBlockName, arrowOfBlock } from "../core/dimstyles.js";

export const EXPORT_UNITS = { mm: { mm: 1, insunits: 4, metric: 1 }, cm: { mm: 10, insunits: 5, metric: 1 }, m: { mm: 1000, insunits: 6, metric: 1 }, in: { mm: 25.4, insunits: 1, metric: 0 }, ft: { mm: 304.8, insunits: 2, metric: 0 } };
const R2D = 180 / Math.PI;

// ------------------------------------------------------------------ colours
const ACI = []; for (let i = 1; i <= 255; i++) ACI.push([i, aciHex(i)]);
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
/** #rrggbb → { aci (nearest), true: 24-bit value or null when the ACI colour is exact }. */
export function colourCodes(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(String(hex || ""))) return { aci: 7, true: null };
  const [r, g, b] = rgb(hex.toLowerCase());
  let best = 7, bd = Infinity;
  for (const [i, h] of ACI) { const [R, G2, B] = rgb(h); const d = (R - r) ** 2 + (G2 - g) ** 2 + (B - b) ** 2; if (d < bd) { bd = d; best = i; } }
  return { aci: best, true: bd === 0 ? null : (r << 16) | (g << 8) | b };
}
const LTYPE_NAME = { continuous: "CONTINUOUS", dashed: "DASHED", hidden: "HIDDEN", center: "CENTER", dot: "DOT" };
// dash patterns (inches, as acad.lin); multiplied by 25.4 for metric files (acadiso.lin)
const LTYPE_DEF = { DASHED: ["Dashed __ __ __", [0.5, -0.25]], HIDDEN: ["Hidden __ __ __", [0.25, -0.125]], CENTER: ["Center ____ _ ____", [1.25, -0.25, 0.25, -0.25]], DOT: ["Dot . . . .", [0, -0.25]] };

// ------------------------------------------------------------------ text encoding
/** DXF string: one line, ASCII, other characters as \U+XXXX. */
export function dxfString(s) {
  let out = "";
  for (const ch of String(s ?? "").replace(/[\r\n]+/g, " ")) {
    const c = ch.codePointAt(0);
    if (c >= 32 && c < 127) out += ch;
    else if (c <= 0xffff) out += `\\U+${c.toString(16).toUpperCase().padStart(4, "0")}`;
    else out += "?";
  }
  return out;
}
/** MTEXT contents: escape \ { }, newlines as \P. */
const mtextString = (s) => dxfString(String(s ?? "").replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}").replace(/\r?\n/g, "\u0001")).replace(/\\U\+0001/g, "\\P");

const num = (x) => {
  if (!Number.isFinite(x)) return "0.0";
  if (Object.is(x, -0) || Math.abs(x) < 1e-300) return "0.0";
  const s = String(x);                                   // shortest text that reads back to exactly the same number
  return /[.eE]/.test(s) ? s : `${s}.0`;
};

/**
 * @param doc   Studio document (geometry in mm)
 * @param opts  { unit: "mm" | "cm" | "m" | "in" | "ft" (default: the drawing's display unit), title? }
 * @returns { text, report: { unit, written: {type→n}, approximated: {}, skipped: {} } }
 */
export function documentToDxf(doc, { unit = null } = {}) {
  const fmt = doc.settings?.units?.format;
  const U = EXPORT_UNITS[unit] || EXPORT_UNITS[fmt === "ftin" ? "in" : fmt] || EXPORT_UNITS.mm;
  const unitName = Object.keys(EXPORT_UNITS).find((k) => EXPORT_UNITS[k] === U);
  const S = G.mScale(1 / U.mm);
  const report = { unit: unitName, written: {}, approximated: {}, skipped: {} };
  const bump = (bucket, key, n = 1) => { report[bucket][key] = (report[bucket][key] || 0) + n; };
  E.registerBlocks(doc.blocks || {});

  let handle = 0x20;
  const h = () => (handle++).toString(16).toUpperCase();
  const out = [];
  const w = (code, value) => { out.push(String(code), typeof value === "number" ? num(value) : String(value)); };
  const wi = (code, value) => { out.push(String(code), String(Math.round(value))); };
  const xy = (base, p) => { w(base, p.x); w(base + 10, p.y); w(base + 20, 0); };

  // fixed handles
  const H_ = {};
  for (const k of ["vport", "ltype", "layer", "style", "view", "ucs", "appid", "dimstyle", "brec", "root", "groups", "layouts", "plotstyles", "placeholder", "layModel", "layPaper", "brModel", "brPaper"]) H_[k] = h();

  const layerById = new Map(doc.layers.map((l) => [l.id, l]));
  const layerName = (id) => dxfString(layerById.get(id)?.name ?? "0") || "0";
  const scaleEnt = (e) => (e.type === "insert" ? { ...e, p: G.mApply(S, e.p) } : E.transform(e, S));
  const LT = (lt) => (lt ? LTYPE_NAME[lt] || "CONTINUOUS" : null);

  // ------------------------------------------------------------------ entity writers
  // dimension text height (most common) for the Standard dimension style
  const dimH = new Map();
  for (const id of doc.order) { const e = doc.entities[id]; if (e?.type === "dim") dimH.set(e.h, (dimH.get(e.h) || 0) + 1); }
  const stdDimH = ([...dimH.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 2.5 * U.mm) / U.mm;
  const anon = [];                                   // anonymous dimension blocks to write: { name, ents (export units) }
  const arrowBlocks = new Set();                     // AutoCAD arrow blocks used by dimensions (_DOT, _ARCHTICK)
  const zeroLayerId = (doc.layers.find((l) => l.name === "0") || doc.layers[0])?.id;
  // text styles: every style of the drawing goes into the STYLE table; objects name theirs (group 7)
  const textStyles = sanitizeTextStyles(doc.textStyles);
  const styleOfName = (n) => (n ? textStyles.find((x) => x.name.toUpperCase() === String(n).toUpperCase())?.name : null) || "Standard";
  let dimBlockSeq = 0;

  // groups: the GROUP objects (written in OBJECTS) are known before the entities, which name them in their reactors
  const groupList = liveGroups(doc).map((g) => ({ g, hd: h(), ids: members(doc, g) }));
  const groupsOfEnt = new Map();
  for (const x of groupList) for (const id of x.ids) groupsOfEnt.set(id, [...(groupsOfEnt.get(id) || []), x.hd]);
  const entHandle = new Map();                       // top-level object id → its handle (group member lists)
  let top = null;                                    // the top-level object being written: { id, hd }
  function common(type, owner, e, sub, preset = null) {
    w(0, type); const hd = preset || h(); w(5, hd);
    if (top && !top.hd) {
      top.hd = hd;
      const gs = groupsOfEnt.get(top.id);
      if (gs) { w(102, "{ACAD_REACTORS"); gs.forEach((g) => w(330, g)); w(102, "}"); }
    }
    w(330, owner); w(100, "AcDbEntity");
    if (e.paper) wi(67, 1);
    w(8, layerName(e.layer));
    const lt = LT(e.linetype); if (lt) w(6, lt);
    if (e.color) { const c = colourCodes(e.color); wi(62, c.aci); if (c.true !== null) wi(420, c.true); }
    if (e.lineweight !== null && e.lineweight !== undefined) wi(370, Math.round(e.lineweight * 100));
    if (sub) w(100, sub);
    report.written[type] = (report.written[type] || 0) + 1;
    return hd;
  }
  function writeText(t, owner, base, preset = null) {
    // t in export units; single line → TEXT, several lines or a box width → MTEXT
    const multi = t.width > 0 || /\n/.test(t.value) || !!preset || !!t.stack || DF.hasStack(t.value);
    if (multi) {
      common("MTEXT", owner, base, "AcDbMText", preset);
      // several lines on the first one's baseline (a dimension's alternate value below): MTEXT's top, a text height above it
      const baseTop = t.vAlign === "baseline" && /\n/.test(t.value), r0 = t.rot || 0;
      xy(10, baseTop ? { x: t.p.x - Math.sin(r0) * t.h, y: t.p.y + Math.cos(r0) * t.h } : t.p); w(40, t.h); w(41, t.width > 0 ? t.width : 0);
      const v = baseTop ? 1 : { top: 1, middle: 4, bottom: 7, baseline: 7 }[t.vAlign || "top"] ?? 1;
      wi(71, v + ({ left: 0, center: 1, right: 2 }[t.hAlign || "left"] ?? 0)); wi(72, 1);
      let s = mtextString(t.value);
      // stacked fractions as AutoCAD writes them: 81\S1/2;" (no space between the whole number and the fraction)
      if (t.stack) s = s.replace(/(\d) (\d+)\/(\d+)/g, "$1\\S$2/$3;").replace(/(^|[^\dS])(\d+)\/(\d+)(?!;)/g, "$1\\S$2/$3;");
      // tolerances as AutoCAD writes them: \S+0.10^-0.05; (a tolerance stack), at DIMTFAC × the height (\H0.7x;)
      if (DF.hasStack(t.value)) {
        const f = t.tol?.f > 0 ? t.tol.f : 1, H = f !== 1 ? `\\H${num(f)}x;` : "";
        s = s.replace(/\\U\+E020(.*?)\\U\+E021(.*?)\\U\+E022/g, (m, a, b) => `{${H}\\S${a}^${b};}`)
          .replace(/\\U\+E020(.*?)\\U\+E022/g, (m, a) => (H ? `{${H}${a}}` : a));
      }
      for (let i = 0; i + 250 < s.length; i += 250) w(3, s.slice(i, i + 250));
      w(1, s.slice(Math.floor(Math.max(0, s.length - 1) / 250) * 250));
      w(7, dxfString(styleOfName(t.style))); w(11, Math.cos(t.rot || 0)); w(21, Math.sin(t.rot || 0)); w(31, 0);
      if (t.ls > 0) { wi(73, 2); w(44, t.ls / E.TEXT_LINE_SPACING); }      // line spacing exactly, × AutoCAD's 5/3 of the height
      return;
    }
    common("TEXT", owner, base, "AcDbText");
    xy(10, t.p); w(40, t.h); w(1, dxfString(t.value)); if (t.rot) w(50, (t.rot || 0) * R2D);
    if (t.wf && t.wf !== 1) w(41, t.wf);
    w(7, dxfString(styleOfName(t.style)));
    const hj = { left: 0, center: 1, right: 2 }[t.hAlign || "left"] ?? 0, vj = { baseline: 0, bottom: 1, middle: 2, top: 3 }[t.vAlign || "baseline"] ?? 0;
    if (hj) wi(72, hj);
    if (hj || vj) xy(11, t.p);
    w(100, "AcDbText"); if (vj) wi(73, vj);
  }
  function writeLw(owner, base, pts, closed, bulges, constWidth = 0) {
    common("LWPOLYLINE", owner, base, "AcDbPolyline");
    wi(90, pts.length); wi(70, closed ? 1 : 0); w(43, constWidth);
    pts.forEach((p, i) => { w(10, p.x); w(20, p.y); if (bulges && Math.abs(bulges[i] || 0) > 1e-12) w(42, bulges[i]); });
  }
  function writeHatch(owner, base, loops, pattern, scale, angle, bulgeLoops = null, ownDef = null) {
    const solid = pattern === "SOLID";
    common("HATCH", owner, base, "AcDbHatch");
    w(10, 0); w(20, 0); w(30, 0); w(210, 0); w(220, 0); w(230, 1);
    w(2, pattern); wi(70, solid ? 1 : 0); wi(71, 0); wi(91, loops.length);
    loops.forEach((L, i) => {
      const bul = bulgeLoops?.[i];
      wi(92, i === 0 ? 3 : 2); wi(72, bul ? 1 : 0); wi(73, 1); wi(93, L.length);
      L.forEach((p, k) => { w(10, p.x); w(20, p.y); if (bul) w(42, bul[k] || 0); });
      wi(97, 0);
    });
    wi(75, 0); wi(76, 1);
    if (!solid) {
      const def = ownDef || H.PATTERNS[pattern]?.lines || [];
      const ha = angle || 0;
      // 41: the scale AutoCAD would use with its own pattern file for this unit (acad.pat in inches, acadiso.pat in mm)
      w(52, ha * R2D); w(41, (scale.dxf * 3.175) / ((U.metric ? 3.175 : 0.125) * U.mm)); wi(77, 0); wi(78, def.length);
      for (const [a, x0, y0, dx, dy, ...dash] of def) {
        const la = a / R2D + ha;
        const o = G.mApply(G.mRotate(ha), { x: x0 * scale.len, y: y0 * scale.len });
        const off = G.mApply(G.mRotate(la), { x: dx * scale.len, y: dy * scale.len });
        w(53, la * R2D); w(43, o.x); w(44, o.y); w(45, off.x); w(46, off.y); wi(79, dash.length);
        for (const d of dash) w(49, d * scale.len);
      }
    }
    wi(98, 0);
  }

  function writeEntity(e0, owner) {
    const e = scaleEnt(e0);
    switch (e.type) {
      case "line": common("LINE", owner, e, "AcDbLine"); xy(10, e.a); xy(11, e.b); return;
      case "circle": common("CIRCLE", owner, e, "AcDbCircle"); xy(10, e.c); w(40, e.r); return;
      case "arc": common("ARC", owner, e, "AcDbCircle"); xy(10, e.c); w(40, e.r); w(100, "AcDbArc"); w(50, G.normAngle(e.a0) * R2D); w(51, G.normAngle(e.a1) * R2D); return;
      case "polyline":
        if (e.fill && e.pts.length <= 4 && !(e.b || []).some((x) => Math.abs(x) > 1e-12)) {
          // 3 or 4 straight corners: AutoCAD's 2D SOLID (corner order 1, 2, 4, 3)
          const [a, b, c, d = c] = e.pts;
          common("SOLID", owner, e, "AcDbTrace"); xy(10, a); xy(11, b); xy(12, d); xy(13, c);
          return;
        }
        if (e.fill) {
          // any other filled area: a solid hatch
          writeHatch(owner, e, [e.pts], "SOLID", { dxf: 1, len: 1 }, 0, e.b ? [e.pts.map((_, i) => e.b[i] || 0)] : null);
          return;
        }
        writeLw(owner, e, e.pts, !!e.closed, e.b, e.w > 0 ? e.w : 0);    // constant width (DONUT, wide polylines)
        return;
      case "point": common("POINT", owner, e, "AcDbPoint"); xy(10, e.p); return;
      case "xline": case "ray":
        common(e.type === "xline" ? "XLINE" : "RAY", owner, e, e.type === "xline" ? "AcDbXline" : "AcDbRay");
        xy(10, e.p); w(11, e.d.x); w(21, e.d.y); w(31, 0);
        return;
      case "table":
        // AutoCAD's ACAD_TABLE needs a table style object and its own cell records: the table goes out as what it draws
        for (const k of E.tableChildren(e0)) writeEntity(k, owner);
        bump("approximated", "tables (written as lines and text: AutoCAD opens them as lines and text, not as a table)");
        return;
      case "region":
        // an AutoCAD REGION holds ACIS solid-modelling data the Studio cannot write: each loop goes out as a closed polyline
        for (const k of E.regionChildren(e0)) writeEntity(k, owner);
        bump("approximated", "regions (written as closed polylines, one per loop: AutoCAD's REGION needs ACIS data)");
        return;
      case "wall": case "opening": case "room": case "column": case "beam":
        // AutoCAD Architecture objects need its own classes (AEC): each goes out as what it draws, on its layer
        for (const k of E.archParts(e0)) writeEntity(k, owner);
        bump("approximated", "walls, doors, windows, rooms, columns and beams (written as the lines, arcs, hatches and text they draw: AutoCAD opens them as plain drawing, not as AutoCAD Architecture objects)");
        return;
      case "floor": case "ceiling":
        // floors and ceilings: their pattern, outline and label, on their layers (both go out, whichever plan is shown)
        for (const k of E.archParts(e0)) writeEntity(k, owner);
        bump("approximated", "floors and ceilings (written as the hatch, outline and label they draw, on their layers: freeze FLOORING or CEILING in AutoCAD to see one plan)");
        return;
      case "wire":
        // wires: the arc or line they draw, on their layer (AutoCAD MEP's wires need its own classes)
        for (const k of E.archParts(e0)) writeEntity(k, owner);
        bump("approximated", "wires (written as the dashed arcs and lines they draw: AutoCAD opens them as plain drawing, not as AutoCAD MEP wires)");
        return;
      case "section":
        // section and elevation marks (8b): the line, arrows and names they draw (AutoCAD Architecture's section marks need
        // its own classes); their drawings are ordinary blocks and go out as such
        for (const k of E.archParts(e0)) writeEntity(k, owner);
        bump("approximated", "section and elevation marks (written as the lines, arrows and names they draw; their drawings go out as blocks)");
        return;
      case "tag":
        // door and window tags: the mark and its circle or hexagon (AutoCAD Architecture's tags need its own classes)
        for (const k of E.archParts(e0)) writeEntity(k, owner);
        bump("approximated", "door and window tags (written as the mark and the circle or hexagon they draw: AutoCAD opens them as plain drawing)");
        return;
      case "solid":
        // 3D solids (8e): AutoCAD's 3DSOLID holds ACIS solid-modelling data the Studio cannot write; each goes out as the
        // outline it draws in plan (the 3D model goes out as glTF, GLTFOUT)
        for (const k of E.archParts(e0)) writeEntity(k, owner);
        bump("approximated", "3D solids (written as the outline they draw in plan: AutoCAD's 3DSOLID needs ACIS data; export the 3D model with GLTFOUT)");
        return;
      case "wipeout":
        // AutoCAD's WIPEOUT needs its image classes; a white solid hatch (colour 255) covers the same area on paper
        writeHatch(owner, { ...e, color: "#ffffff" }, [e.pts], "SOLID", { dxf: 1, len: 1 }, 0);
        bump("approximated", "wipeouts (written as white solid hatches: they cover what is under them on paper; on AutoCAD's dark screen they show white)");
        return;
      case "ellipse":
        common("ELLIPSE", owner, e, "AcDbEllipse");
        xy(10, e.c); xy(11, e.ax); w(210, 0); w(220, 0); w(230, 1); w(40, e.ratio);
        { const full = Math.abs(e.t1 - e.t0) >= G.TAU - 1e-12 || (e.t0 === 0 && e.t1 === G.TAU); w(41, full ? 0 : G.normAngle(e.t0)); w(42, full ? G.TAU : G.normAngle(e.t1) || G.TAU); }
        return;
      case "spline": {
        common("SPLINE", owner, e, "AcDbSpline");
        w(210, 0); w(220, 0); w(230, 1);
        wi(70, 8); wi(71, e.deg); wi(72, e.knots.length); wi(73, e.ctrl.length); wi(74, e.fit?.length || 0);
        w(42, 1e-10); w(43, 1e-10); if (e.fit?.length) w(44, 1e-10);
        for (const k of e.knots) w(40, k);
        for (const p of e.ctrl) xy(10, p);
        for (const p of e.fit || []) xy(11, p);
        return;
      }
      case "text": writeText(e, owner, e); return;
      case "hatch": writeHatch(owner, e, e.loops, e.pattern, { dxf: e0.scale, len: e.scale }, e.angle || 0, null, e.def || null); return;
      case "leader": {
        const g = E.leaderGeometry(e);
        const withText = !!(g.text && e.text);
        const th = withText ? h() : null;
        common("LEADER", owner, e, "AcDbLeader");
        w(3, "Standard"); wi(71, 1); wi(72, e.spline ? 1 : 0); wi(73, withText ? 0 : 3); wi(74, 0); wi(75, 0); w(40, withText ? e.h : 0); w(41, 0);
        wi(76, e.pts.length); for (const p of e.pts) xy(10, p);
        if (withText) w(340, th);
        // the note: always written as MTEXT (the leader's annotation object)
        if (withText) writeText({ ...g.text, value: e.text, width: 0, value2: undefined }, owner, e, th);
        return;
      }
      case "dim": {
        const g = E.dimGeometry(e, doc.settings?.units);
        // the value is written from the drawing in millimetres: the copy in export units would be measured as if its
        // numbers were mm (a 102" dimension exported in inches must still read 8'-6", not 0'-4")
        if (g.text) g.text = { ...g.text, value: E.dimGeometry(e0, doc.settings?.units).text.value };
        const name = `*D${++dimBlockSeq}`;
        const ents = [];
        // each part with its own colour / linetype / lineweight (Dimension Style Manager); end marks as AutoCAD writes them:
        // inserts of its standard arrow blocks for dots and ticks (so AutoCAD and a re-import see which kind they are),
        // the drawn shape for the others (closed filled arrows as SOLIDs, as AutoCAD's own block holds them)
        const look = (k) => { const ps = E.dimPartStyle(e, k); return { color: ps.color, linetype: k === "mark" || k === "frame" ? null : ps.linetype, lineweight: k === "mark" || k === "frame" ? null : ps.lineweight }; };
        const put = (k, segs, arcs) => {
          for (const [a, b] of segs) ents.push({ type: "line", layer: e.layer, a, b, ...look(k) });
          for (const ar of arcs) {
            if (Math.abs(G.ccwSweep(ar.a0, ar.a1)) < 1e-12 || Math.abs(ar.a1 - ar.a0 - G.TAU) < 1e-9) ents.push({ type: "circle", layer: e.layer, c: ar.c, r: ar.r, ...look(k) });
            else ents.push({ type: "arc", layer: e.layer, c: ar.c, r: ar.r, a0: ar.a0, a1: ar.a1, ...look(k) });
          }
        };
        for (const part of g.parts) if (part.k !== "mark") put(part.k, part.segs, part.arcs);
        for (const m of g.marks) {
          const bn = arrowBlockName(m.type);
          if (bn) {
            // AutoCAD's arrow blocks point right with the tip at the origin: turned so their tail lies along dir
            arrowBlocks.add(bn);
            ents.push({ type: "_arrow", layer: e.layer, block: bn, p: m.tip, s: m.s / arrowBlockFactor(m.type), rot: Math.atan2(m.dir.y, m.dir.x) - Math.PI, color: look("mark").color });
            continue;
          }
          // closed filled (no block in AutoCAD either): a SOLID
          for (const f of E.endMarkGeometry(m.tip, m.dir, m.type, m.s).fills) ents.push({ type: "solid", layer: e.layer, pts: f.pts, ...look("mark") });
        }
        if (g.text) ents.push({ type: "text", layer: e.layer, ...g.text, color: look("text").color });
        anon.push({ name, ents });
        common("DIMENSION", owner, e, "AcDbDimension");
        w(2, name);
        const kinds = { linear: 0, aligned: 1, angular: 5, diameter: 3, radius: 4 };
        if (e.kind === "angular") xy(10, e.at);
        else if (e.kind === "radius") xy(10, e.p1);
        else if (e.kind === "diameter") xy(10, e.p2);
        else xy(10, g.d2);
        // text point: for radius / diameter the Studio's "at" (where the note goes); otherwise the drawn text position
        xy(11, e.kind === "radius" || e.kind === "diameter" ? e.at : g.text ? g.text.p : G.mid(g.d1, g.d2));
        wi(70, 32 + kinds[e.kind]);
        // DIMLFAC: AutoCAD would re-measure without the factor, so the scaled value is written as the dimension's text
        w(1, e.text ? dxfString(e.text) : e.fmt?.lfac > 0 && e.fmt.lfac !== 1 && g.text ? dxfString(g.text.value) : "");
        w(3, dxfString(DS.findStyle(doc, e.dstyle || "Standard")?.name || "Standard"));
        if (Number.isFinite(g.len)) w(42, e.kind === "angular" ? g.len : g.len);
        if (e.kind === "linear" || e.kind === "aligned") {
          w(100, "AcDbAlignedDimension"); xy(13, e.p1); xy(14, e.p2);
          if (e.kind === "linear") { w(50, (e.rot || 0) * R2D); w(100, "AcDbRotatedDimension"); }
        } else if (e.kind === "radius") { w(100, "AcDbRadialDimension"); xy(15, e.p2); w(40, 0); }
        else if (e.kind === "diameter") { w(100, "AcDbDiametricDimension"); xy(15, e.p1); w(40, 0); }
        else { w(100, "AcDb3PointAngularDimension"); xy(13, e.p1); xy(14, e.p2); xy(15, e.c); }
        return;
      }
      case "insert": {
        const def = E.getBlock(e.block);
        if (!def) { bump("skipped", "block references to missing blocks"); return; }
        const attdefs = def.ents.filter((x) => x.type === "attdef");
        const attrs = attdefs.filter((a) => (e.attrs?.[a.tag] ?? a.value ?? "") !== "");
        const hd = common("INSERT", owner, e, "AcDbBlockReference");
        if (attrs.length) wi(66, 1);
        w(2, dxfString(def.name)); xy(10, e.p);
        const s = e.s ?? 1;
        w(41, s); w(42, e.flip ? -s : s); w(43, s);
        if (e.rot) w(50, G.normAngle(e.rot) * R2D);
        if (attrs.length) {
          // attribute values sit where their definitions are, placed like the block (or where this copy moved them: ao)
          const M = G.mMultiply(S, E.insertMatrix(e0, def));
          for (const a0 of attrs) {
            const a = localAttdef(e, a0), o = e.ao?.[a0.tag] || {};
            const t = E.transform({ ...a, type: "text", value: e.attrs?.[a.tag] ?? a.value ?? "" }, M);
            const own = { ...e0 };
            for (const k of PROP_KEYS) if (o[k] !== undefined) own[k] = o[k];
            common("ATTRIB", hd, own, "AcDbText");
            xy(10, t.p); w(40, t.h); w(1, dxfString(t.value)); if (t.rot) w(50, t.rot * R2D); if (a.wf && a.wf !== 1) w(41, a.wf); w(7, dxfString(styleOfName(a.style)));
            const hj = { left: 0, center: 1, right: 2 }[t.hAlign || "left"] ?? 0, vj = { baseline: 0, bottom: 1, middle: 2, top: 3 }[t.vAlign || "baseline"] ?? 0;
            if (hj) wi(72, hj); if (hj || vj) xy(11, t.p);
            w(100, "AcDbAttribute"); w(2, dxfString(a.tag)); wi(70, 0); if (vj) wi(74, vj);
          }
          w(0, "SEQEND"); w(5, h()); w(330, hd); w(100, "AcDbEntity"); w(8, layerName(e.layer));
        }
        return;
      }
      case "attdef": {
        common("ATTDEF", owner, e, "AcDbText");
        xy(10, e.p); w(40, e.h); w(1, dxfString(e.value ?? "")); if (e.rot) w(50, e.rot * R2D); w(7, dxfString(styleOfName(e.style)));
        const hj = { left: 0, center: 1, right: 2 }[e.hAlign || "left"] ?? 0, vj = { baseline: 0, bottom: 1, middle: 2, top: 3 }[e.vAlign || "baseline"] ?? 0;
        if (hj) wi(72, hj); if (hj || vj) xy(11, e.p);
        w(100, "AcDbAttributeDefinition"); w(3, dxfString(e.prompt || e.tag)); w(2, dxfString(e.tag)); wi(70, 0); if (vj) wi(74, vj);
        return;
      }
      case "_dot": writeLw(owner, e, [{ x: e.c.x - e.r / 2, y: e.c.y }, { x: e.c.x + e.r / 2, y: e.c.y }], true, [1, 1], e.r); return;
      default: bump("skipped", `${e.type} objects`);
    }
  }

  // ------------------------------------------------------------------ body sections (written first: handles are known after)
  const blocks = Object.values(doc.blocks || {}).filter((b) => b && b.ents);
  const blockRec = new Map(blocks.map((b) => [b.id, h()]));
  // ENTITIES
  const entStart = out.length;
  w(0, "SECTION"); w(2, "ENTITIES");
  let ext = null;
  const cur = currentLevel(doc);
  for (const id of doc.order) {
    const e = doc.entities[id];
    if (!e) continue;
    // levels: the current level goes out (with what is on every level); a DXF holds one plan, so each level is exported
    // on its own by making it current
    if (cur && e.level && e.level !== cur.id) { bump("skipped", `objects on other levels than ${cur.name} (make a level current to export it)`); continue; }
    const before = out.length;
    top = { id, hd: null };
    try { writeEntity(e, H_.brModel); ext = G.bboxUnion(ext, E.bbox(e)); if (top.hd) entHandle.set(id, top.hd); }
    catch (err) { out.length = before; bump("skipped", `objects that could not be written (${err.message})`); }
  }
  top = null;
  w(0, "ENDSEC");
  const entities = out.splice(entStart);
  // BLOCKS
  w(0, "SECTION"); w(2, "BLOCKS");
  const blockHead = (name, br, flags, base, paper = false) => {
    w(0, "BLOCK"); w(5, h()); w(330, br); w(100, "AcDbEntity"); if (paper) wi(67, 1); w(8, "0"); w(100, "AcDbBlockBegin");
    w(2, name); wi(70, flags); xy(10, base); w(3, name); w(1, "");
  };
  const blockEnd = (br, paper = false) => { w(0, "ENDBLK"); w(5, h()); w(330, br); w(100, "AcDbEntity"); if (paper) wi(67, 1); w(8, "0"); w(100, "AcDbBlockEnd"); };
  blockHead("*Model_Space", H_.brModel, 0, { x: 0, y: 0 }); blockEnd(H_.brModel);
  blockHead("*Paper_Space", H_.brPaper, 0, { x: 0, y: 0 }, true); blockEnd(H_.brPaper, true);
  for (const b of blocks) {
    const br = blockRec.get(b.id);
    blockHead(dxfString(b.name), br, b.ents.some((x) => x.type === "attdef") ? 2 : 0, G.mApply(S, b.base));
    for (const be of b.ents) { const before = out.length; try { writeEntity(be, br); } catch (err) { out.length = before; bump("skipped", `objects in blocks that could not be written (${err.message})`); } }
    blockEnd(br);
  }
  // anonymous dimension blocks (their contents are already in export units)
  const dimRecs = [];
  for (const a of anon) {
    const br = h(); dimRecs.push([a.name, br]);
    blockHead(a.name, br, 1, { x: 0, y: 0 });
    for (const be of a.ents) {
      if (be.type === "_arrow") {
        common("INSERT", br, be, "AcDbBlockReference"); w(2, be.block); xy(10, be.p); w(41, be.s); w(42, be.s); w(43, be.s);
        if (be.rot) w(50, G.normAngle(be.rot) * R2D);
        continue;
      }
      if (be.type === "text") { writeText(be, br, be); continue; }
      if (be.type === "line") { common("LINE", br, be, "AcDbLine"); xy(10, be.a); xy(11, be.b); continue; }
      if (be.type === "arc") { common("ARC", br, be, "AcDbCircle"); xy(10, be.c); w(40, be.r); w(100, "AcDbArc"); w(50, G.normAngle(be.a0) * R2D); w(51, G.normAngle(be.a1) * R2D); continue; }
      if (be.type === "circle") { common("CIRCLE", br, be, "AcDbCircle"); xy(10, be.c); w(40, be.r); continue; }
      if (be.type === "solid") {
        // SOLID corners go 1, 2, 4, 3 around the shape; a triangle repeats its last corner
        const [p0, p1, p2, p3 = be.pts[2]] = be.pts;
        common("SOLID", br, be, "AcDbTrace"); xy(10, p0); xy(11, p1); xy(12, p3); xy(13, p2);
        continue;
      }
      if (be.type === "donut") { writeLw(br, be, [{ x: be.c.x - be.r / 2, y: be.c.y }, { x: be.c.x + be.r / 2, y: be.c.y }], true, [1, 1], be.r); continue; }
    }
    blockEnd(br);
  }
  // AutoCAD's standard arrow blocks, at unit size: _DOT = a filled dot of diameter 0.5; _ARCHTICK = a heavy 45° stroke;
  // the others drawn as the Studio draws them
  const arrowRecs = [];
  for (const nm of arrowBlocks) {
    const br = h(); arrowRecs.push([nm, br]);
    blockHead(nm, br, 0, { x: 0, y: 0 });
    const lay = { layer: zeroLayerId, color: null };
    if (nm === "_DOT") writeLw(br, lay, [{ x: -0.125, y: 0 }, { x: 0.125, y: 0 }], true, [1, 1], 0.25);
    else if (nm === "_ARCHTICK") writeLw(br, lay, [{ x: -0.5, y: -0.5 }, { x: 0.5, y: 0.5 }], false, null, 0.15);
    else {
      // the others as the Studio draws them, at AutoCAD's unit size: tip at the origin, pointing right (tail along -x)
      const k = arrowOfBlock(nm), mg = E.endMarkGeometry({ x: 0, y: 0 }, { x: -1, y: 0 }, k, arrowBlockFactor(k));
      for (const [a, b] of mg.segs) { common("LINE", br, lay, "AcDbLine"); xy(10, a); xy(11, b); }
      for (const ar of mg.arcs) {
        if (Math.abs(ar.a1 - ar.a0 - G.TAU) < 1e-9) { common("CIRCLE", br, lay, "AcDbCircle"); xy(10, ar.c); w(40, ar.r); }
        else { common("ARC", br, lay, "AcDbCircle"); xy(10, ar.c); w(40, ar.r); w(100, "AcDbArc"); w(50, G.normAngle(ar.a0) * R2D); w(51, G.normAngle(ar.a1) * R2D); }
      }
      for (const f of mg.fills) {
        if (f.c) writeLw(br, lay, [{ x: f.c.x - f.r / 2, y: f.c.y }, { x: f.c.x + f.r / 2, y: f.c.y }], true, [1, 1], f.r);
        else { const [p0, p1, p2, p3 = f.pts[2]] = f.pts; common("SOLID", br, lay, "AcDbTrace"); xy(10, p0); xy(11, p1); xy(12, p3); xy(13, p2); }
      }
    }
    blockEnd(br);
  }
  w(0, "ENDSEC");
  const blocksSec = out.splice(entStart);

  // ------------------------------------------------------------------ OBJECTS
  w(0, "SECTION"); w(2, "OBJECTS");
  w(0, "DICTIONARY"); w(5, H_.root); w(330, "0"); w(100, "AcDbDictionary"); wi(281, 1);
  w(3, "ACAD_GROUP"); w(350, H_.groups); w(3, "ACAD_LAYOUT"); w(350, H_.layouts); w(3, "ACAD_PLOTSTYLENAME"); w(350, H_.plotstyles);
  w(0, "DICTIONARY"); w(5, H_.groups); w(330, H_.root); w(100, "AcDbDictionary"); wi(281, 1);
  const groupsOut = groupList.map((x) => ({ ...x, hs: x.ids.map((id) => entHandle.get(id)).filter(Boolean) })).filter((x) => x.hs.length);
  for (const x of groupsOut) { w(3, dxfString(x.g.name) || x.g.name); w(350, x.hd); }
  for (const x of groupsOut) {
    w(0, "GROUP"); w(5, x.hd); w(102, "{ACAD_REACTORS"); w(330, H_.groups); w(102, "}"); w(330, H_.groups); w(100, "AcDbGroup");
    w(300, dxfString(x.g.desc || "")); wi(70, x.g.unnamed ? 1 : 0); wi(71, 1);
    x.hs.forEach((hd) => w(340, hd));
  }
  if (groupsOut.length) report.written.GROUP = groupsOut.length;
  w(0, "DICTIONARY"); w(5, H_.layouts); w(330, H_.root); w(100, "AcDbDictionary"); wi(281, 1); w(3, "Layout1"); w(350, H_.layPaper); w(3, "Model"); w(350, H_.layModel);
  w(0, "ACDBDICTIONARYWDFLT"); w(5, H_.plotstyles); w(330, H_.root); w(100, "AcDbDictionary"); wi(281, 1); w(3, "Normal"); w(350, H_.placeholder); w(100, "AcDbDictionaryWithDefault"); w(340, H_.placeholder);
  w(0, "ACDBPLACEHOLDER"); w(5, H_.placeholder); w(330, H_.plotstyles);
  const layout = (hd, name, order, br) => {
    w(0, "LAYOUT"); w(5, hd); w(330, H_.layouts);
    w(100, "AcDbPlotSettings"); w(1, ""); w(2, "none_device"); w(4, ""); w(6, "");
    for (const c of [40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 140, 141]) w(c, 0); w(142, 1); w(143, 1);
    wi(70, 688); wi(72, 0); wi(73, 0); wi(74, 5); w(7, ""); wi(75, 16); w(147, 1); w(148, 0); w(149, 0);
    w(100, "AcDbLayout"); w(1, name); wi(70, 1); wi(71, order);
    w(10, 0); w(20, 0); w(11, 420); w(21, 297); w(12, 0); w(22, 0); w(32, 0); w(14, 0); w(24, 0); w(34, 0); w(15, 0); w(25, 0); w(35, 0);
    w(146, 0); w(13, 0); w(23, 0); w(33, 0); w(16, 1); w(26, 0); w(36, 0); w(17, 0); w(27, 1); w(37, 0); wi(76, 0); w(330, br);
  };
  layout(H_.layModel, "Model", 0, H_.brModel);
  layout(H_.layPaper, "Layout1", 1, H_.brPaper);
  w(0, "ENDSEC");
  const objects = out.splice(entStart);

  // ------------------------------------------------------------------ TABLES
  const table = (name, hd, n, extra) => { w(0, "TABLE"); w(2, name); w(5, hd); w(330, "0"); w(100, "AcDbSymbolTable"); wi(70, n); if (extra) extra(); };
  const rec = (type, owner, sub, hcode = 5, hd = null) => { const id = hd || h(); w(0, type); w(hcode, id); w(330, owner); w(100, "AcDbSymbolTableRecord"); w(100, sub); return id; };
  w(0, "SECTION"); w(2, "TABLES");
  // VPORT
  const ex = ext ? G.bboxOf([G.mApply(S, { x: ext.minX, y: ext.minY }), G.mApply(S, { x: ext.maxX, y: ext.maxY })]) : { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  const cx = (ex.minX + ex.maxX) / 2, cy = (ex.minY + ex.maxY) / 2, vh = Math.max(ex.maxY - ex.minY, (ex.maxX - ex.minX) / 1.6, 1) * 1.1;
  table("VPORT", H_.vport, 1);
  rec("VPORT", H_.vport, "AcDbViewportTableRecord"); w(2, "*Active"); wi(70, 0);
  w(10, 0); w(20, 0); w(11, 1); w(21, 1); w(12, cx); w(22, cy); w(13, 0); w(23, 0); w(14, 10); w(24, 10); w(15, 10); w(25, 10);
  w(16, 0); w(26, 0); w(36, 1); w(17, 0); w(27, 0); w(37, 0); w(40, vh); w(41, 1.6); w(42, 50); w(43, 0); w(44, 0); w(50, 0); w(51, 0);
  wi(71, 0); wi(72, 1000); wi(73, 1); wi(74, 3); wi(75, 0); wi(76, 0); wi(77, 0); wi(78, 0);
  w(0, "ENDTAB");
  // LTYPE
  const ltScale = U.metric ? 25.4 : 1;
  table("LTYPE", H_.ltype, 3 + Object.keys(LTYPE_DEF).length);
  for (const [n, d] of [["ByBlock", ""], ["ByLayer", ""], ["CONTINUOUS", "Solid line"]]) { rec("LTYPE", H_.ltype, "AcDbLinetypeTableRecord"); w(2, n); wi(70, 0); w(3, d); wi(72, 65); wi(73, 0); w(40, 0); }
  for (const [n, [desc, pat]] of Object.entries(LTYPE_DEF)) {
    rec("LTYPE", H_.ltype, "AcDbLinetypeTableRecord"); w(2, n); wi(70, 0); w(3, desc); wi(72, 65); wi(73, pat.length);
    w(40, pat.reduce((s, x) => s + Math.abs(x), 0) * ltScale);
    for (const x of pat) { w(49, x * ltScale); wi(74, 0); }
  }
  w(0, "ENDTAB");
  // LAYER
  const layers = doc.layers.some((l) => l.name === "0") ? doc.layers : [{ id: "_0", name: "0", color: "#000000", linetype: "continuous", lineweight: 0.25, visible: true, locked: false, plot: true }, ...doc.layers];
  table("LAYER", H_.layer, layers.length);
  for (const L of layers) {
    rec("LAYER", H_.layer, "AcDbLayerTableRecord");
    w(2, dxfString(L.name) || "0"); wi(70, (L.locked ? 4 : 0) | (L.frozen ? 1 : 0));
    const c = colourCodes(L.color); wi(62, L.visible === false ? -c.aci : c.aci); if (c.true !== null) wi(420, c.true);
    w(6, LTYPE_NAME[L.linetype] || "CONTINUOUS");
    if (L.plot === false) wi(290, 0);
    wi(370, Math.round((L.lineweight ?? 0.25) * 100)); w(390, H_.placeholder);
    if (L.desc) { w(1001, "AcAecLayerStandard"); w(1000, ""); w(1000, dxfString(L.desc)); }     // the description, as AutoCAD keeps it
  }
  w(0, "ENDTAB");
  // STYLE
  // each style: fixed height (export units), width factor, oblique (degrees), the font file, and for a TrueType font the
  // family name and bold / italic flags in the ACAD extended data (as AutoCAD writes them)
  table("STYLE", H_.style, textStyles.length);
  const styleHandles = new Map();
  for (const ts of textStyles) {
    const hd = rec("STYLE", H_.style, "AcDbTextStyleTableRecord"); styleHandles.set(ts.name.toUpperCase(), hd);
    w(2, dxfString(ts.name)); wi(70, 0); w(40, ts.h > 0 ? ts.h / U.mm : 0); w(41, ts.wf); w(50, ts.oblique * R2D); wi(71, 0);
    w(42, ts.h > 0 ? ts.h / U.mm : stdDimH); w(3, dxfString(ts.file || "")); w(4, "");
    if (!isShx(ts.file)) { w(1001, "ACAD"); w(1000, dxfString(ts.font)); wi(1071, (ts.bold ? 0x02000000 : 0) | (ts.italic ? 0x01000000 : 0) | 0x22); }
  }
  const styleH = styleHandles.get(styleOfName(doc.settings?.dimStyle?.textStyle).toUpperCase()) || styleHandles.get("STANDARD");
  w(0, "ENDTAB");
  table("VIEW", H_.view, 0); w(0, "ENDTAB");
  table("UCS", H_.ucs, 0); w(0, "ENDTAB");
  const descs = doc.layers.some((l) => l.desc);                         // layer descriptions need their application name
  table("APPID", H_.appid, descs ? 2 : 1); rec("APPID", H_.appid, "AcDbRegAppTableRecord"); w(2, "ACAD"); wi(70, 0);
  if (descs) { rec("APPID", H_.appid, "AcDbRegAppTableRecord"); w(2, "AcAecLayerStandard"); wi(70, 0); }
  w(0, "ENDTAB");
  // DIMSTYLE: every named style (Dimension Style Manager) with its variables; each dimension names its style (group 3)
  const dimStylesOut = DS.stylesOf(doc);
  table("DIMSTYLE", H_.dimstyle, dimStylesOut.length, () => { w(100, "AcDbDimStyleTable"); wi(71, 0); });
  for (const st of dimStylesOut) {
    const L = (v) => v / U.mm, f = st.fmt || null, txt = st.textHeight > 0 ? L(st.textHeight) : stdDimH;
    const aci = (c) => (c && c !== "byblock" ? colourCodes(c).aci : 0);
    rec("DIMSTYLE", H_.dimstyle, "AcDbDimStyleTableRecord", 105); w(2, dxfString(st.name) || "Standard"); wi(70, 0);
    // DIMPOST (prefix<>suffix; \X = the alternate value below the line) and DIMAPOST (prefix[]suffix)
    const below = !!st.alt?.below && !st.alt.off;
    if (f?.prefix || f?.suffix || below) w(3, dxfString(`${f?.prefix || ""}<>${f?.suffix || ""}${below ? "\\X" : ""}`));
    if (st.alt?.fmt.prefix || st.alt?.fmt.suffix) w(4, dxfString(`${st.alt.fmt.prefix || ""}[]${st.alt.fmt.suffix || ""}`));
    w(40, st.scale > 0 ? st.scale : 1); w(41, st.arrowSize > 0 ? L(st.arrowSize) : txt); w(42, st.exo >= 0 ? L(st.exo) : txt * 0.25); w(43, 0);
    w(44, st.exe >= 0 ? L(st.exe) : txt * 0.5);
    if (f?.rnd > 0) w(45, L(f.rnd * (f.kind === "dec" || f.kind === "sci" ? DF.MM_PER_UNIT[f.unit] : 25.4)));
    if (st.dle > 0) w(46, L(st.dle));
    w(140, txt); w(141, L(st.cen || 0));
    w(142, st.arrow === "tick" || st.arrow === "oblique" ? (st.arrowSize > 0 ? L(st.arrowSize) : txt) : 0);       // DIMTSZ: ticks
    w(144, f?.lfac > 0 ? f.lfac : 1); w(146, st.tfac > 0 ? st.tfac : 1);
    w(147, (st.frame ? -1 : 1) * (st.gap >= 0 ? L(st.gap) : txt * 0.3));
    const ta = st.talign || "aligned";
    wi(73, ta === "horizontal" ? 1 : 0); wi(74, ta === "aligned" ? 0 : 1); wi(75, st.se1 ? 1 : 0); wi(76, st.se2 ? 1 : 0); wi(77, st.tad ?? 1);
    const vz = (name) => Number(DS.VARIABLES.find((x) => x[0] === name)[2](st)) || 0;
    wi(78, vz("DIMZIN")); wi(79, vz("DIMAZIN"));
    wi(172, st.tofl ? 1 : 0); wi(174, st.tix ? 1 : 0); wi(175, st.soxd ? 1 : 0);
    wi(176, aci(st.clrd)); wi(177, aci(st.clre)); wi(178, aci(st.clrt)); wi(179, st.afmt?.prec ?? 0);
    wi(271, f ? (f.kind === "frac" || f.kind === "arch" ? Math.round(Math.log2(f.den)) : f.prec) : Math.max(0, Math.min(8, (doc.settings?.units?.precision ?? 2) | 0)));
    wi(275, Math.max(0, ["deg", "dms", "grad", "rad"].indexOf(st.afmt?.kind ?? "deg"))); wi(276, f?.stack ? 0 : f?.diag ? 1 : 2);
    wi(277, f ? { sci: 1, dec: 2, eng: 3, arch: 4, frac: 5 }[f.kind] : doc.settings?.units?.format === "ftin" ? 4 : 2);
    wi(278, (f?.dsep ?? ".").charCodeAt(0)); wi(279, st.tmove ?? 0); wi(280, st.just ?? 0); wi(281, st.sd1 ? 1 : 0); wi(282, st.sd2 ? 1 : 0);
    wi(288, st.upt ? 1 : 0); wi(289, st.atfit ?? 3);
    // tolerances (DIMTP / DIMTM in drawing units) and alternate units (DIMALTF from drawing units to the alternate value)
    const shownMm = f ? (f.kind === "dec" || f.kind === "sci" ? DF.MM_PER_UNIT[f.unit] : 25.4) : (doc.settings?.units?.format === "ftin" ? 25.4 : DF.MM_PER_UNIT[doc.settings?.units?.format] || 1);
    const T = st.tol, A = st.alt;
    if (T) {
      w(47, L(T.up * shownMm)); w(48, L((T.m === "sym" ? T.up : T.lo) * shownMm));
      wi(71, !T.off && T.m !== "lim" ? 1 : 0); wi(72, !T.off && T.m === "lim" ? 1 : 0); wi(272, T.prec); wi(283, T.j ?? 1); wi(284, vz("DIMTZIN"));
      wi(274, T.altPrec ?? 2); wi(286, vz("DIMALTTZ"));
    }
    if (A) {
      wi(170, A.off ? 0 : 1); w(143, (A.f * U.mm) / shownMm); wi(171, vz("DIMALTD")); wi(273, vz("DIMALTU")); wi(285, vz("DIMALTZ"));
      if (A.fmt.rnd > 0) w(148, A.fmt.rnd);
    }
    w(340, styleHandles.get(styleOfName(st.textStyle).toUpperCase()) || styleH);
    wi(371, st.lineweight !== undefined ? Math.round(st.lineweight * 100) : -2); wi(372, (st.lwe ?? st.lineweight) !== undefined ? Math.round((st.lwe ?? st.lineweight) * 100) : -2);
  }
  w(0, "ENDTAB");
  table("BLOCK_RECORD", H_.brec, 2 + blocks.length + dimRecs.length + arrowRecs.length);
  rec("BLOCK_RECORD", H_.brec, "AcDbBlockTableRecord", 5, H_.brModel); w(2, "*Model_Space"); w(340, H_.layModel);
  rec("BLOCK_RECORD", H_.brec, "AcDbBlockTableRecord", 5, H_.brPaper); w(2, "*Paper_Space"); w(340, H_.layPaper);
  for (const b of blocks) { rec("BLOCK_RECORD", H_.brec, "AcDbBlockTableRecord", 5, blockRec.get(b.id)); w(2, dxfString(b.name)); }
  for (const [name, br] of dimRecs) { rec("BLOCK_RECORD", H_.brec, "AcDbBlockTableRecord", 5, br); w(2, name); }
  for (const [name, br] of arrowRecs) { rec("BLOCK_RECORD", H_.brec, "AcDbBlockTableRecord", 5, br); w(2, name); }
  w(0, "ENDTAB");
  w(0, "ENDSEC");
  const tables = out.splice(0);

  // ------------------------------------------------------------------ HEADER (last: needs the handle seed)
  w(0, "SECTION"); w(2, "HEADER");
  w(9, "$ACADVER"); w(1, "AC1015");
  w(9, "$DWGCODEPAGE"); w(3, "ANSI_1252");
  w(9, "$INSBASE"); xy(10, doc.settings?.insBase || { x: 0, y: 0 });   // INSBASE
  w(9, "$EXTMIN"); xy(10, { x: ex.minX, y: ex.minY });
  w(9, "$EXTMAX"); xy(10, { x: ex.maxX, y: ex.maxY });
  w(9, "$LUNITS"); wi(70, unitName === "in" || unitName === "ft" ? 4 : 2);
  w(9, "$LUPREC"); wi(70, 4);
  w(9, "$INSUNITS"); wi(70, U.insunits);
  w(9, "$MEASUREMENT"); wi(70, U.metric);
  w(9, "$LTSCALE"); w(40, 1);
  w(9, "$PDMODE"); wi(70, doc.settings?.pdmode ?? 0);                                                   // point style
  w(9, "$PDSIZE"); w(40, (doc.settings?.pdsize ?? 0) > 0 ? doc.settings.pdsize / U.mm : doc.settings?.pdsize ?? 0);
  w(9, "$DIMSCALE"); w(40, 1);
  w(9, "$DIMTXT"); w(40, stdDimH);
  w(9, "$DIMASZ"); w(40, stdDimH);
  w(9, "$DIMSTYLE"); w(2, dxfString(DS.currentName(doc)) || "Standard");
  w(9, "$HANDSEED"); w(5, (handle + 1).toString(16).toUpperCase());
  w(0, "ENDSEC");
  w(0, "SECTION"); w(2, "CLASSES"); w(0, "ENDSEC");
  const header = out.splice(0);

  const text = [...header, ...tables, ...blocksSec, ...entities, ...objects, "0", "EOF"].join("\r\n") + "\r\n";
  if ((doc.unreadable || []).length) bump("skipped", "objects the Studio could not read when the drawing was opened", doc.unreadable.length);
  return { text, report };
}
