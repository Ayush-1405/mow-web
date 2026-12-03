// Mood Design Studio — a decoded DWG (io/dwg) presented in the same shape as a read DXF (io/dxf/read.js), so that DWG
// and DXF go through ONE converter (io/dxfImport.js): blocks stay blocks, dimensions stay dimensions, pattern hatches,
// ellipses, splines, leaders and multileaders stay editable.
//
// DWG and DXF store the same objects with a few differences that are translated here:
//   - angles: DWG radians → DXF degrees (arcs, text and block rotation, dimension rotation, hatch and pattern angles);
//   - colours: DWG colour records → AutoCAD Color Index (256 ByLayer, 0 ByBlock) or a true colour;
//   - line weights: DWG index codes → hundredths of a millimetre (-1 ByLayer, -2 ByBlock, -3 default);
//   - references: DWG handles → names (blocks, layers, line types, text styles);
//   - a MULTILEADER becomes a LEADER per leader line plus the MTEXT note the first one points to (as AutoCAD's older
//     LEADER + MTEXT pair), which the converter already turns into a Studio leader with its text.
// Dimension text height, end marks and number format are read by the converter from what AutoCAD drew in each
// dimension's block (DWG dimension styles are not decoded), which is exactly how the drawing looks in AutoCAD.

const R2D = 180 / Math.PI;
const LW_TABLE = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211];
const lwCode = (code) => (code === 29 ? -1 : code === 30 ? -2 : code === 31 || code < 0 || code >= LW_TABLE.length ? -3 : LW_TABLE[code]);
const p2 = (p) => ({ x: p?.x ?? 0, y: p?.y ?? 0 });
const extr = (n) => (n && !(Math.abs(n.x) < 1e-12 && Math.abs(n.y) < 1e-12 && n.z > 0) ? { x: n.x, y: n.y, z: n.z } : null);

/** DWG entity colour → DXF colour number + true colour. */
function colourOf(c) {
  if (!c) return { color: 256, trueColor: null };
  const method = (c.raw ?? 0) >>> 24;
  if (c.rgb !== null && c.rgb !== undefined && !c.hasRef) return { color: 256, trueColor: c.rgb & 0xffffff };
  if (method === 0xc2) return { color: 256, trueColor: c.raw & 0xffffff };
  if (method === 0xc0) return { color: 256, trueColor: null };
  if (method === 0xc1) return { color: 0, trueColor: null };
  if (method === 0xc3) return { color: (c.raw & 0xff) || 7, trueColor: null };
  const i = c.index;
  return { color: i === 256 || i === 0 || (i >= 1 && i <= 255) ? i : 256, trueColor: null };
}
/** DWG layer colour → ACI (always 1..255) + true colour. */
function layerColour(c) {
  const method = (c?.raw ?? 0) >>> 24;
  if (method === 0xc2) return { color: 7, trueColor: c.raw & 0xffffff };
  if (method === 0xc3) return { color: (c.raw & 0xff) || 7, trueColor: null };
  return { color: Math.abs(c?.index) || 7, trueColor: c?.rgb ?? null };
}

/**
 * @param dwg result of readDwg()
 * @returns an object shaped like readDxf()'s result (see io/dxf/read.js), plus { fromDwg: true, dwgSkipped }
 */
export function dwgAsDxf(dwg) {
  const obj = (h) => dwg.objects.get(h);
  const nameOf = (h) => obj(h)?.data?.name;
  const ltypeName = (h) => dwg.ltypes.get(h)?.name;
  // DWG stores anonymous blocks (*D dimension drawings, *U dynamic-block variants, *X hatches…) under the bare name; AutoCAD
  // numbers them when it writes a DXF. Here the handle makes each one unique, so every reference finds its own block.
  const blockName = (h) => {
    const b = dwg.blocks.get(h);
    if (!b) return undefined;
    const n = String(b.name);
    return n.startsWith("*") && !/^\*(MODEL|PAPER)_SPACE/i.test(n) ? `${n}${h}` : n;
  };
  const out = {
    version: "AC1032", fromDwg: true, header: {}, layers: new Map(), ltypes: new Set(), dimstyles: new Map(), styles: new Map(),
    blocks: new Map(), entities: [], counts: {}, unknown: {}, total: 0, dwgSkipped: {},
  };
  if (dwg.units) out.header.$INSUNITS = dwg.units;
  if (dwg.units === 1 || dwg.units === 2) out.header.$MEASUREMENT = 0;
  else if (dwg.units === 4 || dwg.units === 5 || dwg.units === 6) out.header.$MEASUREMENT = 1;

  for (const [, L] of dwg.layers) {
    const { color, trueColor } = layerColour(L.color);
    out.layers.set(L.name, { name: L.name, color, off: !!L.off, frozen: !!L.frozen, locked: !!L.locked, trueColor,
      linetype: ltypeName(L.ltype) || "Continuous", lineweight: lwCode(L.lineweight), plot: L.plot !== false });
  }
  for (const [, l] of dwg.ltypes) out.ltypes.add(l.name);
  for (const [, s] of dwg.styles) out.styles.set(String(s.name).toUpperCase(), { name: s.name, h: s.fixedHeight || 0, wf: s.widthFactor || 1, font: s.font || "", family: s.family || "", flags: s.flags || 0, oblique: s.oblique || 0, bigFont: s.bigFont || "" });

  /** Common DXF-style properties of a DWG entity. */
  function common(o, paper = false) {
    const c = o.common || {};
    const { color, trueColor } = colourOf(c.color);
    let linetype = null;
    if (c.ltypeFlags === 1) linetype = "ByBlock";
    else if (c.ltypeFlags === 2) linetype = "Continuous";
    else if (c.ltypeFlags === 3) linetype = ltypeName(c.ltype) || null;
    return { layer: dwg.layers.get(c.layer)?.name || nameOf(c.layer) || "0", color, trueColor, linetype, lineweight: lwCode(c.lineweight), paper, invisible: !!(c.invisible & 1),
      handle: String(o.handle), extrusion: null };
  }
  const textData = (d) => ({
    ins: p2(d.ins), align: d.align ? p2(d.align) : null, h: d.height, text: d.text ?? "", rot: (d.rotation || 0) * R2D, wf: d.widthFactor || 1,
    gen: d.generation || 0, hj: d.hAlign || 0, vj: d.vAlign || 0, style: nameOf(d.style) || "",
  });
  const DIM_TYPE = { DIMENSION_LINEAR: 0, DIMENSION_ALIGNED: 1, DIMENSION_ANG2LN: 2, DIMENSION_DIAMETER: 3, DIMENSION_RADIUS: 4, DIMENSION_ANG3PT: 5, DIMENSION_ORDINATE: 6 };

  /** One DWG entity → DXF-style records (usually one; a multileader gives several). */
  function convert(o, paper) {
    const d = o.data, t = o.typeName;
    const e = { type: t, ...common(o, paper) };
    const rec = (type, data, extra = {}) => ({ ...e, type, data, ...extra });
    switch (t) {
      case "LINE": return [rec("LINE", { a: p2(d.a), b: p2(d.b) }, { extrusion: extr(d.extrusion) })];
      case "POINT": return [rec("POINT", { p: p2(d.p) })];
      case "RAY": case "XLINE": return [rec(t, { p: p2(d.p), d: p2(d.d) })];
      // a wipeout as the DXF reader gives it (dxfImport turns its pixel boundary into drawing co-ordinates)
      case "WIPEOUT": return [rec("WIPEOUT", { ins: p2(d.ins), u: p2(d.u), v: p2(d.v), size: { x: d.size.x, y: d.size.y }, clipType: d.clipType, verts: d.verts.map((q) => ({ x: q.x, y: q.y })) })];
      case "CIRCLE": return [rec("CIRCLE", { c: p2(d.c), r: d.r }, { extrusion: extr(d.extrusion) })];
      case "ARC": return [rec("ARC", { c: p2(d.c), r: d.r, a0: d.a0 * R2D, a1: d.a1 * R2D }, { extrusion: extr(d.extrusion) })];
      case "ELLIPSE": return [rec("ELLIPSE", { c: p2(d.c), major: p2(d.major), ratio: d.ratio, t0: d.t0, t1: d.t1 }, { extrusion: extr(d.extrusion) })];
      case "SOLID": case "TRACE": return [rec(t, { corners: d.corners.map(p2) }, { extrusion: extr(d.extrusion) })];
      case "3DFACE": return [rec("3DFACE", { corners: d.corners.map(p2) })];
      case "LWPOLYLINE": {
        const verts = d.pts.map((p, i) => ({ x: p.x, y: p.y, b: d.bulges[i] || 0, w0: d.widths[i]?.[0] || 0, w1: d.widths[i]?.[1] || 0 }));
        return [rec("LWPOLYLINE", { verts, closed: !!d.closed, constWidth: d.constWidth || 0 }, { extrusion: extr(d.extrusion) })];
      }
      case "POLYLINE_2D": case "POLYLINE_3D": {
        const vt = t === "POLYLINE_2D" ? "VERTEX_2D" : "VERTEX_3D";
        const verts = (d.owned || []).map(obj).filter((v) => v && v.typeName === vt).map((v) => ({ p: p2(v.data.p), b: v.data.bulge || 0, flags: v.data.flags || 0 }));
        const flags = (d.closed ? 1 : 0) | (t === "POLYLINE_3D" ? 8 : 0);
        return [rec("POLYLINE", { flags, verts }, { extrusion: t === "POLYLINE_2D" ? extr(d.extrusion) : null })];
      }
      case "TEXT": return [rec("TEXT", textData(d), { extrusion: extr(d.extrusion) })];
      case "ATTDEF": return [rec("ATTDEF", { ...textData(d), tag: d.tag || "", prompt: d.prompt || "", flags: d.flags || 0 }, { extrusion: extr(d.extrusion) })];
      case "MTEXT":
        return [rec("MTEXT", { ins: p2(d.ins), h: d.height, width: d.rectWidth || 0, attach: d.attachment || 1, text: d.text || "", rotRad: null, xdir: p2(d.xdir), style: nameOf(d.style) || "" },
          { extrusion: extr(d.extrusion) })];
      case "INSERT": case "MINSERT": {
        const attribs = [];
        for (const h of d.owned || []) {
          const a = obj(h);
          if (a?.typeName === "ATTRIB") attribs.push({ ...common(a, paper), extrusion: extr(a.data.extrusion), data: { ...textData(a.data), tag: a.data.tag || "", flags: a.data.flags || 0 } });
        }
        return [rec("INSERT", {
          block: blockName(d.block) || "", ins: p2(d.ins), sx: d.scale.x, sy: d.scale.y, rot: (d.rotation || 0) * R2D,
          cols: Math.max(1, d.cols || 1), rows: Math.max(1, d.rows || 1), colSp: d.colSpacing || 0, rowSp: d.rowSpacing || 0, hasAttribs: !!attribs.length, attribs,
        }, { extrusion: extr(d.extrusion) })];
      }
      case "SPLINE": {
        const flags = (d.closed ? 1 : 0) | (d.periodic ? 2 : 0) | (d.rational ? 4 : 0);
        return [rec("SPLINE", { flags, degree: d.degree || 3, knots: [...d.knots], weights: [...d.weights], ctrl: d.ctrl.map(p2), fit: d.fit.map(p2) })];
      }
      case "HATCH": {
        const paths = d.paths.map((pa) => {
          const path = { flags: pa.flag, external: (pa.flag & 1) === 1, outermost: (pa.flag & 16) === 16 };
          if (pa.poly) { path.poly = pa.poly.map((q, i) => ({ x: q.x, y: q.y, b: pa.bulges?.[i] || 0 })); path.closed = true; }
          else {
            path.edges = pa.edges.map((ed) => {
              if (ed.t === "line") return { t: "line", a: p2(ed.a), b: p2(ed.b) };
              if (ed.t === "arc") return { t: "arc", c: p2(ed.c), r: ed.r, a0: ed.a0 * R2D, a1: ed.a1 * R2D, ccw: !!ed.ccw };
              if (ed.t === "ellipse") return { t: "ellipse", c: p2(ed.c), major: p2(ed.major), ratio: ed.ratio, a0: ed.a0 * R2D, a1: ed.a1 * R2D, ccw: !!ed.ccw };
              return { t: "spline", degree: ed.degree, knots: [...ed.knots], ctrl: ed.ctrl.map(p2), weights: [...ed.weights], fit: ed.fit.map(p2) };
            });
          }
          return path;
        });
        const patternLines = (d.lines || []).map((l) => [l.angle * R2D, l.base.x, l.base.y, l.offset.x, l.offset.y, ...l.dashes]);
        return [rec("HATCH", { pattern: d.pattern || "", solid: !!d.solid, gradient: !!d.gradient, paths, angle: (d.angle || 0) * R2D, scale: d.scale || 1,
          style: d.style || 0, patternType: d.patternType ?? 1, patternLines }, { extrusion: extr(d.extrusion) })];
      }
      case "LEADER":
        return [rec("LEADER", { pts: d.pts.map(p2), arrow: !!d.arrow, style: "", annotation: d.annotation ? String(d.annotation) : null, textH: 0, spline: d.pathType === 1 })];
      case "MULTILEADER": {
        const recs = [];
        const noteHandle = d.text ? `ML${o.handle}` : null;
        if (d.text) {
          recs.push(rec("MTEXT", { ins: p2(d.text.location), h: d.textHeight > 0 ? d.textHeight : d.text.height || 1, width: d.text.width || 0, attach: 1,
            text: d.text.text || "", rotRad: null, xdir: p2(d.text.dir), style: nameOf(d.textStyle) || "" }, { handle: noteHandle }));
        }
        let first = true;
        for (const L of d.leaders) for (const line of L.lines) {
          const pts = [...line.pts.map(p2), p2(L.last)];
          if (pts.length < 2) continue;
          recs.push(rec("LEADER", { pts, arrow: true, style: "", annotation: first ? noteHandle : null, textH: d.textHeight || 0, spline: d.leaderType === 2, fromMultileader: true },
            { handle: `${o.handle}.${recs.length}` }));
          first = false;
        }
        return recs;
      }
      default:
        if (DIM_TYPE[t] !== undefined) {
          const dd = { block: blockName(d.block) || "", style: nameOf(d.dimstyle) || (d.dimstyle ? `#${d.dimstyle}` : ""), dimType: DIM_TYPE[t], text: d.userText ?? "",
            p10: p2(d.p10), p11: p2(d.textMid), p13: p2(d.p13), p14: p2(d.p14), p15: p2(d.p15), p16: p2(d.p16), rot: (d.dimRot || 0) * R2D,
            measure: Number.isFinite(d.measurement) ? d.measurement : null };
          return [rec("DIMENSION", dd, { extrusion: extr(d.extrusion) })];
        }
        return [rec(t, null)];
    }
  }
  const count = (type) => { out.counts[type] = (out.counts[type] || 0) + 1; out.total++; };
  const list = (objs, paper) => {
    const res = [];
    for (const o of objs) {
      if (o.typeName === "ATTRIB") continue;
      count(o.typeName);
      try { res.push(...convert(o, paper)); }
      catch (err) { res.push({ type: "_BAD", error: `${o.typeName}: ${err.message}`, layer: "0", color: 256, trueColor: null, linetype: null, lineweight: -1, paper, invisible: false, handle: String(o.handle), extrusion: null, data: null }); }
    }
    return res;
  };
  for (const [h, b] of dwg.blocks) {
    const name = blockName(h);
    const key = String(name).toUpperCase();
    if (key === "*MODEL_SPACE" || key.startsWith("*PAPER_SPACE") || out.blocks.has(key)) continue;
    out.blocks.set(key, { name, base: p2(b.base), flags: b.isXref || b.overlaid ? 4 : 0, entities: list(b.entities, false) });
  }
  out.entities = [...list(dwg.model, false), ...list(dwg.paper, true)];
  // graphical objects the DWG reader does not decode yet are listed so the import report counts them
  const GRAPHIC = new Set(["IMAGE", "WIPEOUT", "OLE2FRAME", "OLEFRAME", "MLINE", "REGION", "3DSOLID", "BODY", "RAY", "XLINE", "TOLERANCE", "SHAPE", "POLYLINE_PFACE", "POLYLINE_MESH", "VIEWPORT",
    "ARC_DIMENSION", "SURFACE", "MESH", "PDFUNDERLAY", "DWFUNDERLAY", "DGNUNDERLAY", "LIGHT", "SECTIONOBJECT", "HELIX", "ACAD_TABLE", "MULTILEADER", "LEADER"]);
  for (const s of dwg.stats) if (GRAPHIC.has(s.type) && (s.skipped || s.failed)) out.dwgSkipped[s.type] = (s.skipped || 0) + (s.failed || 0);
  return out;
}
