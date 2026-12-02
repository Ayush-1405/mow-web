// Mood Design Studio — ASCII DXF reader (AutoCAD R12 … 2018+ DXF). Our own code; nothing leaves the browser.
// Produces a neutral structure (header, layers, line types, dimension styles, blocks, entities) in DRAWING units and
// DXF conventions (angles in degrees as written, OCS points as written). io/dxfImport.js turns it into a Studio drawing.
// The file is untrusted: sizes are limited, unknown sections and objects are skipped and counted, never executed.
//
// Reference: AutoCAD DXF Reference (group codes per entity). Every group is a pair of lines: an integer code, a value.

export const MAX_DXF_BYTES = 200 * 1024 * 1024;
export const MAX_DXF_ENTITIES = 2_000_000;

export class DxfError extends Error {}

/** Bytes → text. DXF 2007+ is UTF-8; older files use the Windows code page in $DWGCODEPAGE (almost always 1252). */
export function decodeDxf(bytes) {
  if (bytes.length > MAX_DXF_BYTES) throw new DxfError(`The file is larger than ${MAX_DXF_BYTES / 1024 / 1024} MB.`);
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 22));
  if (head.startsWith("AutoCAD Binary DXF")) throw new DxfError("This is a binary DXF. Save it from AutoCAD as an ASCII DXF (the default), then import it.");
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}

/** Group-code pairs. Returns { codes: Int32Array, values: string[] }. */
function pairs(text) {
  const lines = text.split(/\r\n|\n|\r/);
  const n = Math.floor(lines.length / 2);
  const codes = new Int32Array(n), values = new Array(n);
  let k = 0;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const c = lines[i].trim();
    if (c === "" && i + 1 >= lines.length - 1) break;              // trailing blank line
    const code = Number.parseInt(c, 10);
    if (!Number.isFinite(code) || !/^-?\d+$/.test(c)) throw new DxfError(`Line ${i + 1} should be a group code but reads "${c.slice(0, 30)}". The file is damaged or not a DXF.`);
    codes[k] = code;
    // text contents (1, 3) keep their spaces; names and numbers are trimmed (AutoCAD right-aligns numbers)
    values[k] = code === 1 || code === 3 ? lines[i + 1] : lines[i + 1].trim();
    k++;
  }
  return { codes: codes.subarray(0, k), values: values.slice(0, k), n: k };
}

const num = (v) => { const x = Number.parseFloat(v); return Number.isFinite(x) ? x : 0; };
const int = (v) => { const x = Number.parseInt(v, 10); return Number.isFinite(x) ? x : 0; };

/**
 * A raw record: { type, g: [[code, value]…] } for one object (everything up to the next group 0). Codes 102 { … } groups
 * (reactors / extension dictionaries) and extended data (codes >= 1000) are dropped: they never carry geometry. The
 * extended-data strings (1000) are kept aside in `xs` (a TrueType STYLE names its font family there).
 */
function records(P, from, to) {
  const out = [];
  let i = from;
  while (i < to) {
    if (P.codes[i] !== 0) { i++; continue; }
    const type = P.values[i];
    const g = [], xs = [], xl = [], xd = {};
    let app = null;
    i++;
    let inGroup = 0;
    while (i < to && P.codes[i] !== 0) {
      const c = P.codes[i], v = P.values[i];
      if (c === 102) { inGroup = v.startsWith("{") ? inGroup + 1 : Math.max(0, inGroup - 1); i++; continue; }
      if (!inGroup && c < 1000) g.push([c, v]);
      else if (c === 1001) { app = v; if (!xd[app]) xd[app] = []; }
      else if (c === 1000 && xs.length < 8) { xs.push(v); if (app && xd[app].length < 8) xd[app].push(v); }
      else if (c === 1071 && xl.length < 8) xl.push(Number(v) >>> 0);
      i++;
    }
    out.push({ type, g, xs, xl, xd });
  }
  return out;
}

// ------------------------------------------------------------------ common entity properties
function common(g) {
  const o = { layer: "0", color: 256, trueColor: null, linetype: null, lineweight: -1, paper: false, invisible: false, handle: null, extrusion: null };
  let ex = null;
  for (const [c, v] of g) {
    switch (c) {
      case 8: o.layer = v || "0"; break;
      case 62: o.color = int(v); break;
      case 420: o.trueColor = int(v) & 0xffffff; break;
      case 6: o.linetype = v; break;
      case 370: o.lineweight = int(v); break;
      case 67: o.paper = int(v) === 1; break;
      case 60: o.invisible = int(v) === 1; break;
      case 5: if (!o.handle) o.handle = v; break;
      case 210: (ex ||= { x: 0, y: 0, z: 1 }).x = num(v); break;
      case 220: (ex ||= { x: 0, y: 0, z: 1 }).y = num(v); break;
      case 230: (ex ||= { x: 0, y: 0, z: 1 }).z = num(v); break;
      default: break;
    }
  }
  if (ex && !(Math.abs(ex.x) < 1e-12 && Math.abs(ex.y) < 1e-12 && ex.z > 0)) o.extrusion = ex;
  return o;
}
/** First value of each code (codes that appear once). */
const firsts = (g) => { const m = new Map(); for (const [c, v] of g) if (!m.has(c)) m.set(c, v); return m; };
const pt = (m, cx, def = 0) => ({ x: m.has(cx) ? num(m.get(cx)) : def, y: m.has(cx + 10) ? num(m.get(cx + 10)) : def });

// ------------------------------------------------------------------ entity parsers (drawing units, DXF conventions)
const PARSE = {
  LINE: (g, f) => ({ a: pt(f, 10), b: pt(f, 11) }),
  POINT: (g, f) => ({ p: pt(f, 10) }),
  XLINE: (g, f) => ({ p: pt(f, 10), d: pt(f, 11) }),
  RAY: (g, f) => ({ p: pt(f, 10), d: pt(f, 11) }),
  // image-like: insertion, one pixel's U and V vectors, image size in pixels, clip boundary (71: 1 rectangle, 2 polygon) in pixels
  WIPEOUT(g, f) {
    const verts = [];
    for (const [c, v] of g) { if (c === 14) verts.push({ x: num(v), y: 0 }); else if (c === 24 && verts.length) verts[verts.length - 1].y = num(v); }
    return { ins: pt(f, 10), u: pt(f, 11), v: pt(f, 12), size: f.has(13) ? pt(f, 13) : { x: 1, y: 1 }, clipType: int(f.get(71)), verts };
  },
  CIRCLE: (g, f) => ({ c: pt(f, 10), r: num(f.get(40)) }),
  ARC: (g, f) => ({ c: pt(f, 10), r: num(f.get(40)), a0: num(f.get(50)), a1: num(f.get(51)) }),
  ELLIPSE: (g, f) => ({ c: pt(f, 10), major: pt(f, 11), ratio: f.has(40) ? num(f.get(40)) : 1, t0: f.has(41) ? num(f.get(41)) : 0, t1: f.has(42) ? num(f.get(42)) : 2 * Math.PI }),
  SOLID: (g, f) => ({ corners: [pt(f, 10), pt(f, 11), pt(f, 12), f.has(13) ? pt(f, 13) : pt(f, 12)] }),
  TRACE: (g, f) => PARSE.SOLID(g, f),
  "3DFACE": (g, f) => ({ corners: [pt(f, 10), pt(f, 11), pt(f, 12), f.has(13) ? pt(f, 13) : pt(f, 12)] }),
  LWPOLYLINE(g, f) {
    const verts = [];
    for (const [c, v] of g) {
      if (c === 10) verts.push({ x: num(v), y: 0, b: 0, w0: 0, w1: 0 });
      else if (!verts.length) continue;
      else if (c === 20) verts[verts.length - 1].y = num(v);
      else if (c === 42) verts[verts.length - 1].b = num(v);
      else if (c === 40) verts[verts.length - 1].w0 = num(v);
      else if (c === 41) verts[verts.length - 1].w1 = num(v);
    }
    return { verts, closed: (int(f.get(70)) & 1) === 1, constWidth: num(f.get(43)) };
  },
  POLYLINE: (g, f) => ({ flags: int(f.get(70)), verts: [] }),            // vertices follow as VERTEX records
  VERTEX: (g, f) => ({ p: pt(f, 10), b: num(f.get(42)), flags: int(f.get(70)) }),
  TEXT: (g, f) => ({
    ins: pt(f, 10), align: f.has(11) ? pt(f, 11) : null, h: num(f.get(40)), text: f.get(1) ?? "", rot: num(f.get(50)), wf: f.has(41) ? num(f.get(41)) : 1,
    gen: int(f.get(71)), hj: int(f.get(72)), vj: int(lastOf(g, 73)), style: f.get(7) || "",
  }),
  MTEXT(g, f) {
    let text = "";
    for (const [c, v] of g) if (c === 3) text += v;
    text += f.get(1) ?? "";
    return { ins: pt(f, 10), h: num(f.get(40)), width: num(f.get(41)), attach: int(f.get(71)) || 1, text, rotRad: f.has(50) ? num(f.get(50)) * (Math.PI / 180) : null,
      xdir: f.has(11) ? pt(f, 11) : null, style: f.get(7) || "" };
  },
  ATTRIB: (g, f) => ({ ...PARSE.TEXT(g, f), tag: f.get(2) || "", flags: int(f.get(70)), vj: int(lastOf(g, 74)) || int(lastOf(g, 73)) }),
  ATTDEF: (g, f) => ({ ...PARSE.TEXT(g, f), tag: f.get(2) || "", prompt: f.get(3) || "", flags: int(f.get(70)), vj: int(lastOf(g, 74)) || int(lastOf(g, 73)) }),
  INSERT: (g, f) => ({
    block: f.get(2) || "", ins: pt(f, 10), sx: f.has(41) ? num(f.get(41)) : 1, sy: f.has(42) ? num(f.get(42)) : 1, rot: num(f.get(50)),
    cols: Math.max(1, int(f.get(70)) || 1), rows: Math.max(1, int(f.get(71)) || 1), colSp: num(f.get(44)), rowSp: num(f.get(45)), hasAttribs: int(f.get(66)) === 1, attribs: [],
  }),
  SPLINE(g, f) {
    const knots = [], weights = [], ctrl = [], fit = [];
    for (const [c, v] of g) {
      if (c === 40) knots.push(num(v));
      else if (c === 41) weights.push(num(v));
      else if (c === 10) ctrl.push({ x: num(v), y: 0 });
      else if (c === 20 && ctrl.length) ctrl[ctrl.length - 1].y = num(v);
      else if (c === 11) fit.push({ x: num(v), y: 0 });
      else if (c === 21 && fit.length) fit[fit.length - 1].y = num(v);
    }
    return { flags: int(f.get(70)), degree: int(f.get(71)) || 3, knots, weights, ctrl, fit };
  },
  LEADER(g, f) {
    const pts = [];
    for (const [c, v] of g) { if (c === 10) pts.push({ x: num(v), y: 0 }); else if (c === 20 && pts.length) pts[pts.length - 1].y = num(v); }
    return { pts, arrow: f.has(71) ? int(f.get(71)) === 1 : true, style: f.get(3) || "", annotation: f.get(340) || null, textH: f.has(40) ? num(f.get(40)) : 0,
      spline: int(f.get(72)) === 1 };
  },
  DIMENSION(g, f) {
    return {
      block: f.get(2) || "", style: f.get(3) || "", dimType: int(f.get(70)) & 7, text: f.get(1) ?? "",
      p10: pt(f, 10), p11: pt(f, 11), p13: pt(f, 13), p14: pt(f, 14), p15: pt(f, 15), p16: pt(f, 16), rot: num(f.get(50)), measure: f.has(42) ? num(f.get(42)) : null,
    };
  },
  HATCH: parseHatch,
  ACAD_TABLE: (g, f) => ({ block: f.get(2) || "" }),
};
function lastOf(g, code) { let v; for (const [c, x] of g) if (c === code) v = x; return v; }

/** HATCH: boundary paths (polyline or edges), pattern, scale, angle. Read in order (codes repeat in different parts). */
function parseHatch(g) {
  let i = 0;
  const out = { pattern: "", solid: false, gradient: false, paths: [], angle: 0, scale: 1, style: 0, patternType: 1, patternLines: [] };
  const at = () => g[i];
  // header until the number of loops (91)
  for (; i < g.length && g[i][0] !== 91; i++) {
    const [c, v] = g[i];
    if (c === 2) out.pattern = v;
    else if (c === 70) out.solid = int(v) === 1;
  }
  if (i >= g.length) return out;
  const nLoops = int(g[i][1]); i++;
  const take = (code) => { while (i < g.length && g[i][0] !== code) i++; return i < g.length ? g[i++][1] : null; };
  for (let L = 0; L < nLoops && i < g.length; L++) {
    const flags = int(take(92));
    const path = { flags, external: (flags & 1) === 1, outermost: (flags & 16) === 16 };
    if (flags & 2) {
      const hasBulge = int(take(72)) === 1;
      const closed = int(take(73)) === 1;
      const n = int(take(93));
      const verts = [];
      for (let k = 0; k < n && i < g.length; k++) {
        const x = num(take(10)), y = num(take(20));
        let b = 0;
        if (hasBulge && at() && at()[0] === 42) b = num(g[i++][1]);
        verts.push({ x, y, b });
      }
      path.poly = verts; path.closed = closed || true;
    } else {
      const n = int(take(93));
      path.edges = [];
      for (let k = 0; k < n && i < g.length; k++) {
        const t = int(take(72));
        if (t === 1) path.edges.push({ t: "line", a: { x: num(take(10)), y: num(take(20)) }, b: { x: num(take(11)), y: num(take(21)) } });
        else if (t === 2) path.edges.push({ t: "arc", c: { x: num(take(10)), y: num(take(20)) }, r: num(take(40)), a0: num(take(50)), a1: num(take(51)), ccw: int(take(73)) === 1 });
        else if (t === 3) path.edges.push({ t: "ellipse", c: { x: num(take(10)), y: num(take(20)) }, major: { x: num(take(11)), y: num(take(21)) }, ratio: num(take(40)), a0: num(take(50)), a1: num(take(51)), ccw: int(take(73)) === 1 });
        else if (t === 4) {
          const degree = int(take(94)); take(73); take(74);
          const nk = int(take(95)), nc = int(take(96));
          const knots = [], ctrl = [], weights = [], fit = [];
          for (let q = 0; q < nk; q++) knots.push(num(take(40)));
          for (let q = 0; q < nc; q++) {
            ctrl.push({ x: num(take(10)), y: num(take(20)) });
            if (at() && at()[0] === 42) weights.push(num(g[i++][1]));
          }
          if (at() && at()[0] === 97) {
            const nf = int(g[i++][1]);
            for (let q = 0; q < nf; q++) fit.push({ x: num(take(11)), y: num(take(21)) });
          }
          path.edges.push({ t: "spline", degree, knots, ctrl, weights, fit });
        } else break;                                                  // unknown edge type: stop reading this path
      }
    }
    // source-object handles of this path
    if (at() && at()[0] === 97) { const ns = int(g[i++][1]); for (let q = 0; q < ns && at() && at()[0] === 330; q++) i++; }
    out.paths.push(path);
  }
  for (; i < g.length; i++) {
    const [c, v] = g[i];
    if (c === 75) out.style = int(v);
    else if (c === 76) out.patternType = int(v);
    else if (c === 52) out.angle = num(v);
    else if (c === 41) out.scale = num(v) || 1;
    else if (c === 450) out.gradient = int(v) === 1;
    else if (c === 53) out.patternLines.push([num(v)]);
    else if ((c === 43 || c === 44 || c === 45 || c === 46 || c === 49) && out.patternLines.length) out.patternLines[out.patternLines.length - 1].push(num(v));
  }
  return out;
}

// ------------------------------------------------------------------ the file
/**
 * @returns { version, header, layers: Map(name→layer), ltypes: Set, dimstyles: Map, blocks: Map(name→{name, base, flags,
 *            entities}), entities: [model + paper entities], counts: { type → n }, unknown: { type → n } }
 */
export function readDxf(input, { onProgress } = {}) {
  const text = typeof input === "string" ? input : decodeDxf(input);
  const P = pairs(text);
  if (!P.n || P.codes[0] !== 0) throw new DxfError("This file does not start like a DXF (group code 0 expected).");
  const out = { version: "", header: {}, layers: new Map(), ltypes: new Set(), dimstyles: new Map(), styles: new Map(), blocks: new Map(), entities: [], counts: {}, unknown: {}, total: 0 };
  // find sections
  let i = 0;
  const sections = [];
  while (i < P.n) {
    if (P.codes[i] === 0 && P.values[i] === "SECTION" && P.codes[i + 1] === 2) {
      const name = P.values[i + 1];
      let j = i + 2;
      while (j < P.n && !(P.codes[j] === 0 && P.values[j] === "ENDSEC")) j++;
      sections.push({ name, from: i + 2, to: j });
      i = j + 1;
    } else if (P.codes[i] === 0 && P.values[i] === "EOF") break;
    else i++;
  }
  if (!sections.length) throw new DxfError("No DXF sections were found in this file.");

  for (const s of sections) {
    if (s.name === "HEADER") readHeader(P, s, out);
    else if (s.name === "TABLES") readTables(P, s, out);
  }
  out.version = out.header.$ACADVER || "AC1009";
  const blk = sections.find((s) => s.name === "BLOCKS");
  if (blk) readBlocks(P, blk, out);
  const ent = sections.find((s) => s.name === "ENTITIES");
  if (!ent) throw new DxfError("This DXF has no ENTITIES section, so there is nothing to draw.");
  out.entities = entityList(records(P, ent.from, ent.to), out, onProgress);
  const obj = sections.find((s) => s.name === "OBJECTS");
  out.groups = obj ? readGroups(records(P, obj.from, obj.to)) : [];
  return out;
}

/**
 * Named groups: the ACAD_GROUP dictionary (name → GROUP handle) and the GROUP objects (description, unnamed flag, member
 * handles). Returns [{ name, desc, unnamed, handles }].
 */
export const MAX_DXF_GROUPS = 5000;
function readGroups(recs) {
  const dicts = new Map(), groups = new Map();
  let root = null;
  for (const r of recs) {
    const f = firsts(r.g);
    if (r.type === "DICTIONARY") {
      const entries = [];
      let name = null;
      for (const [code, v] of r.g) { if (code === 3) name = v; else if ((code === 350 || code === 360) && name !== null) { entries.push([name, v]); name = null; } }
      const d = { handle: f.get(5), owner: f.get(330), entries };
      dicts.set(d.handle, d);
      if (!root && (d.owner === "0" || d.owner === undefined)) root = d;
    } else if (r.type === "GROUP" && groups.size < MAX_DXF_GROUPS) {
      groups.set(f.get(5), { desc: String(f.get(300) ?? ""), unnamed: int(f.get(70) ?? 0) === 1, handles: r.g.filter(([code]) => code === 340).map(([, v]) => v) });
    }
  }
  const gd = root && dicts.get(root.entries.find(([n]) => n.toUpperCase() === "ACAD_GROUP")?.[1]);
  if (!gd) return [];
  return gd.entries.filter(([, hd]) => groups.has(hd)).map(([name, hd]) => ({ name, ...groups.get(hd) }));
}

function readHeader(P, s, out) {
  let name = null;
  for (let i = s.from; i < s.to; i++) {
    const c = P.codes[i], v = P.values[i];
    if (c === 9) { name = v; continue; }
    if (!name) continue;
    if (c === 10 || c === 20 || c === 30) {
      const o = (out.header[name] && typeof out.header[name] === "object") ? out.header[name] : (out.header[name] = { x: 0, y: 0, z: 0 });
      o["xyz"[c / 10 - 1]] = num(v);
    } else if (out.header[name] === undefined) out.header[name] = (c >= 10 && c < 60) || (c >= 140 && c < 150) ? num(v) : (c >= 60 && c < 100) || (c >= 270 && c < 290) || (c >= 370 && c < 390) ? int(v) : v;
  }
}

function readTables(P, s, out) {
  for (const r of records(P, s.from, s.to)) {
    const f = firsts(r.g);
    if (r.type === "LAYER") {
      const name = f.get(2);
      if (!name) continue;
      const color = int(f.get(62) ?? "7"), flags = int(f.get(70));
      out.layers.set(name, {
        name, color: Math.abs(color) || 7, off: color < 0, frozen: (flags & 1) === 1, locked: (flags & 4) === 4,
        trueColor: f.has(420) ? int(f.get(420)) & 0xffffff : null, linetype: f.get(6) || "Continuous",
        lineweight: f.has(370) ? int(f.get(370)) : -3, plot: f.has(290) ? int(f.get(290)) !== 0 : true,
        // the layer's description: AutoCAD keeps it in extended data of AcAecLayerStandard ("", then the text)
        desc: (r.xd?.AcAecLayerStandard || []).slice(1).find((x) => String(x).trim()) || "",
      });
    } else if (r.type === "LTYPE") { if (f.get(2)) out.ltypes.add(f.get(2)); }
    else if (r.type === "DIMSTYLE") {
      if (f.get(2)) out.dimstyles.set(f.get(2).toUpperCase(), { name: f.get(2), dimtxt: f.has(140) ? num(f.get(140)) : null, dimscale: f.has(40) ? num(f.get(40)) : null, dimasz: f.has(41) ? num(f.get(41)) : null, dimtsz: f.has(142) ? num(f.get(142)) : null, dimpost: f.has(3) ? String(f.get(3)) : null,
        // tolerances and alternate units (Tolerances / Alternate Units tabs); null = not in the file
        ...Object.fromEntries([["dimtol", 71], ["dimlim", 72], ["dimtdec", 272], ["dimtolj", 283], ["dimtzin", 284], ["dimalt", 170], ["dimaltd", 171],
          ["dimaltu", 273], ["dimaltz", 285], ["dimalttd", 274], ["dimalttz", 286]].map(([k, c]) => [k, f.has(c) ? int(f.get(c)) : null])),
        ...Object.fromEntries([["dimtp", 47], ["dimtm", 48], ["dimaltf", 143], ["dimaltrnd", 148], ["dimtfac", 146]].map(([k, c]) => [k, f.has(c) ? num(f.get(c)) : null])),
        dimapost: f.has(4) ? String(f.get(4)) : null });
    } else if (r.type === "STYLE") {
      if (f.get(2)) out.styles.set(f.get(2).toUpperCase(), { name: f.get(2), h: num(f.get(40)), wf: f.has(41) ? num(f.get(41)) : 1,
        font: f.get(3) || "", bigFont: f.get(4) || "", oblique: f.has(50) ? num(f.get(50)) * Math.PI / 180 : 0, family: (r.xs || []).find((x) => String(x).trim())?.trim() || "", flags: r.xl?.[0] || 0 });
    }
  }
}

function readBlocks(P, s, out) {
  const recs = records(P, s.from, s.to);
  let cur = null, body = [];
  for (const r of recs) {
    if (r.type === "BLOCK") {
      const f = firsts(r.g);
      cur = { name: f.get(2) || f.get(3) || "", base: pt(f, 10), flags: int(f.get(70)), entities: [] };
      body = [];
    } else if (r.type === "ENDBLK") {
      if (cur) {
        cur.entities = entityList(body, out);
        const key = cur.name.toUpperCase();
        if (cur.name && !out.blocks.has(key)) out.blocks.set(key, cur);
      }
      cur = null;
    } else if (cur) body.push(r);
  }
}

/** Records → entities. POLYLINE + VERTEX… + SEQEND and INSERT + ATTRIB… + SEQEND are gathered into one entity. */
function entityList(recs, out, onProgress) {
  const list = [];
  let owner = null;
  for (let k = 0; k < recs.length; k++) {
    const r = recs[k];
    if (onProgress && k % 20000 === 0) onProgress(k, recs.length);
    if (r.type === "VERTEX" && owner?.type === "POLYLINE") { owner.data.verts.push(PARSE.VERTEX(r.g, firsts(r.g))); continue; }
    if (r.type === "ATTRIB" && owner?.type === "INSERT") { owner.data.attribs.push({ ...common(r.g), data: PARSE.ATTRIB(r.g, firsts(r.g)) }); continue; }
    if (r.type === "SEQEND") { owner = null; continue; }
    owner = null;
    out.total++;
    if (out.total > MAX_DXF_ENTITIES) throw new DxfError(`The drawing has more than ${MAX_DXF_ENTITIES.toLocaleString()} objects.`);
    out.counts[r.type] = (out.counts[r.type] || 0) + 1;
    const parse = PARSE[r.type];
    const e = { type: r.type, ...common(r.g) };
    if (parse) {
      try { e.data = parse(r.g, firsts(r.g)); }
      catch (err) { e.type = "_BAD"; e.error = `${r.type}: ${err.message}`; }
    } else { out.unknown[r.type] = (out.unknown[r.type] || 0) + 1; e.data = null; }
    list.push(e);
    if (r.type === "POLYLINE" || (r.type === "INSERT" && e.data?.hasAttribs)) owner = e;
  }
  return list;
}
