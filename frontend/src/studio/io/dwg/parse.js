// Mood Design Studio — DWG object decoders for the R2010+ object layout (AutoCAD 2010 / 2013 / 2018 formats).
// Own implementation following the published DWG file-format specification. Each decoder reads:
//   r  = data stream, s = string stream (all text, UTF-16), h = handle stream (references to other objects).
// parseObject() checks that the data stream was consumed EXACTLY; anything else is reported as "misread" and the
// object is not imported (never guessed).
import { BitReader, DwgError } from "./bits.js";
import { OBJECT_TYPES, frameObject } from "./objects.js";

const EMPTY_STR = new Uint8Array(0);

// ------------------------------------------------------------------ common parts
/** Extended data blocks. With keep = true their raw bytes are returned (used for STYLE: the TrueType family name). */
function readEED(r, keep = false) {
  let n = 0;
  const out = keep ? [] : null;
  for (;;) {
    const size = r.BS();
    if (!size) break;
    r.Hraw();                        // application handle
    if (r.pos + size * 8 > r.end) throw new DwgError("EED overruns object");
    if (keep) { const b = new Uint8Array(size); for (let i = 0; i < size; i++) b[i] = r.RC(); out.push(b); }
    else r.pos += size * 8;          // raw EED bytes (not used)
    if (++n > 10000) throw new DwgError("too many EED blocks");
  }
  return out;
}

/**
 * The strings (group 1000) in R2007+ extended data: each item is a 1-byte code (group − 1000); a string is a 2-byte
 * length and that many UTF-16LE characters. Reading stops at the first item it does not know (never guessed past).
 */
export function eedStrings(blocks) { return eedValues(blocks).strings; }
/** Strings (1000) and longs (1071) of extended data, in order. */
export function eedValues(blocks) {
  const out = [], longs = [];
  // bytes after the code: 1002 brace 1, 1003 layer and 1005 handle 8, points 24, reals 8, 1070 2, 1071 4
  const SIZE = { 2: 1, 3: 8, 5: 8, 10: 24, 11: 24, 12: 24, 13: 24, 40: 8, 41: 8, 42: 8, 70: 2, 71: 4 };
  for (const b of blocks || []) {
    let i = 0;
    while (i < b.length) {
      const code = b[i++];
      if (code === 0) {
        if (i + 2 > b.length) break;
        const len = b[i] | (b[i + 1] << 8); i += 2;
        if (i + len * 2 > b.length) break;
        let s = "";
        for (let k = 0; k < len; k++) s += String.fromCharCode(b[i + 2 * k] | (b[i + 2 * k + 1] << 8));
        i += len * 2;
        out.push(s);
      } else if (code === 71) {
        if (i + 4 > b.length) break;
        longs.push((b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0); i += 4;
      } else if (code === 4) { if (i >= b.length) break; i += 1 + b[i]; }   // binary chunk: 1-byte length
      else if (SIZE[code] !== undefined) i += SIZE[code];
      else break;
    }
  }
  return { strings: out, longs };
}

function readENC(r) {
  const v = r.BS();
  const flags = v >> 8;
  const c = { index: v & 0x1ff, rgb: null, hasRef: false, transparency: null };
  // 0x40 = colour-book colour: the colour comes from the referenced DBCOLOR object and NO rgb is stored here
  // (verified bit-exact on AutoCAD 2018 hatches with book colours)
  if (flags & 0x40) c.hasRef = true;
  else if (flags & 0x80) c.rgb = r.BL() & 0xffffff;
  if (flags & 0x20) c.transparency = r.BL();
  return c;
}

function readCMC(r, s) {
  const index = r.BS();
  const rgbRaw = r.BL();
  const flag = r.RC();
  let name = null, book = null;
  if (flag & 1) name = s.TU();
  if (flag & 2) book = s.TU();
  return { index, rgb: (rgbRaw >>> 24) === 0xc2 ? rgbRaw & 0xffffff : null, raw: rgbRaw, name, book };
}

function commonEntity(r) {
  readEED(r);
  if (r.B()) { const n = r.BLL(); r.pos += n * 8; }             // embedded graphics (proxy preview) — skipped
  const e = {};
  e.entmode = r.BB();
  e.numReactors = r.BL();
  e.xdicMissing = r.B();
  e.hasDs = r.B();
  e.color = readENC(r);
  e.ltypeScale = r.BD();
  e.ltypeFlags = r.BB();
  e.plotFlags = r.BB();
  e.materialFlags = r.BB();
  e.shadow = r.RC();
  e.fullVs = r.B(); e.faceVs = r.B(); e.edgeVs = r.B();
  e.invisible = r.BS();
  e.lineweight = r.RC();
  return e;
}

function commonEntityHandles(h, e, self) {
  if (e.entmode === 0) e.owner = h.H(self);
  for (let i = 0; i < e.numReactors; i++) h.H(self);
  if (!e.xdicMissing) h.H(self);
  if (e.color.hasRef) h.H(self);
  e.layer = h.H(self);
  if (e.ltypeFlags === 3) e.ltype = h.H(self);
  if (e.materialFlags === 3) h.H(self);
  if (e.plotFlags === 3) h.H(self);
  if (e.fullVs) h.H(self);
  if (e.faceVs) h.H(self);
  if (e.edgeVs) h.H(self);
}

function commonObject(r, keepEed = false) {
  const eed = readEED(r, keepEed);
  return { numReactors: r.BL(), xdicMissing: r.B(), hasDs: r.B(), ...(eed?.length ? { eed } : {}) };
}
function commonObjectHandles(h, o, self) {
  o.owner = h.H(self);
  for (let i = 0; i < o.numReactors; i++) h.H(self);
  if (!o.xdicMissing) h.H(self);
}
// R2007+ table entry: name (string stream), 64-flag, xref-dependent. There is NO xref-index field in this layout —
// verified bit-exact on every LAYER / STYLE / LTYPE / BLOCK_HEADER of real AutoCAD 2018 drawings.
function tableEntry(r, s) {
  const name = s.TU();
  r.B();             // 64-flag
  r.B();             // xref dependent
  return name;
}

// ------------------------------------------------------------------ entity decoders (data part)
const ENT = {
  LINE(r) {
    const zZero = r.B();
    const sx = r.RD(), ex = r.DD(sx), sy = r.RD(), ey = r.DD(sy);
    let sz = 0, ez = 0;
    if (!zZero) { sz = r.RD(); ez = r.DD(sz); }
    const thickness = r.BT(), extrusion = r.BE();
    return { a: { x: sx, y: sy, z: sz }, b: { x: ex, y: ey, z: ez }, thickness, extrusion };
  },
  CIRCLE(r) { return { c: r.BD3(), r: r.BD(), thickness: r.BT(), extrusion: r.BE() }; },
  ARC(r) { return { c: r.BD3(), r: r.BD(), thickness: r.BT(), extrusion: r.BE(), a0: r.BD(), a1: r.BD() }; },
  POINT(r) { return { p: { x: r.BD(), y: r.BD(), z: r.BD() }, thickness: r.BT(), extrusion: r.BE(), xAng: r.BD() }; },
  ELLIPSE(r) { return { c: r.BD3(), major: r.BD3(), extrusion: r.BD3(), ratio: r.BD(), t0: r.BD(), t1: r.BD() }; },
  LWPOLYLINE(r) {
    const flag = r.BS();
    const o = { closed: !!(flag & 512), constWidth: 0, elevation: 0, thickness: 0, extrusion: { x: 0, y: 0, z: 1 } };
    if (flag & 4) o.constWidth = r.BD();
    if (flag & 8) o.elevation = r.BD();
    if (flag & 2) o.thickness = r.BD();
    if (flag & 1) o.extrusion = r.BD3();
    const nPts = r.BL();
    const nBulges = flag & 16 ? r.BL() : 0;
    const nIds = flag & 1024 ? r.BL() : 0;
    const nWidths = flag & 32 ? r.BL() : 0;
    if (nPts > 1e6 || nBulges > 1e6 || nWidths > 1e6 || nIds > 1e6) throw new DwgError("polyline too large");
    const pts = [];
    if (nPts) {
      let p = r.RD2(); pts.push(p);
      for (let i = 1; i < nPts; i++) { p = r.DD2(p); pts.push(p); }
    }
    o.bulges = []; for (let i = 0; i < nBulges; i++) o.bulges.push(r.BD());
    for (let i = 0; i < nIds; i++) r.BL();
    o.widths = []; for (let i = 0; i < nWidths; i++) o.widths.push([r.BD(), r.BD()]);
    o.pts = pts;
    return o;
  },
  POLYLINE_2D(r) {
    const o = { flags: r.BS(), curveType: r.BS(), w0: r.BD(), w1: r.BD(), thickness: r.BT(), elevation: r.BD(), extrusion: r.BE() };
    o.numOwned = r.BL();
    o.closed = !!(o.flags & 1);
    return o;
  },
  POLYLINE_3D(r) { const o = { curveFlags: r.RC(), closedFlags: r.RC() }; o.numOwned = r.BL(); o.closed = !!(o.closedFlags & 1); return o; },
  VERTEX_2D(r) {
    const flags = r.RC(), p = r.BD3();
    let w0 = r.BD(), w1;
    if (w0 < 0) { w0 = -w0; w1 = w0; } else w1 = r.BD();
    const bulge = r.BD();
    r.BL();               // vertex id (R2010+)
    const tangent = r.BD();
    return { flags, p, w0, w1, bulge, tangent };
  },
  VERTEX_3D(r) { return { flags: r.RC(), p: r.BD3() }; },
  SEQEND() { return {}; },
  ENDBLK() { return {}; },
  BLOCK(r, s) { return { name: s.TU() }; },
  SOLID(r) {
    const thickness = r.BT(), elevation = r.BD();
    const c = [r.RD2(), r.RD2(), r.RD2(), r.RD2()];
    return { thickness, elevation, corners: c, extrusion: r.BE() };
  },
  "3DFACE"(r) {
    const noFlags = r.B(), zZero = r.B();
    const x = r.RD(), y = r.RD(), z = zZero ? 0 : r.RD();
    const c1 = { x, y, z };
    const c2 = r.DD3(c1), c3 = r.DD3(c2), c4 = r.DD3(c3);
    const invis = noFlags ? 0 : r.BS();
    return { corners: [c1, c2, c3, c4], invis };
  },
  TEXT(r, s) { return textData(r, s); },
  ATTRIB(r, s) { return attribData(r, s, false); },
  ATTDEF(r, s) { return attribData(r, s, true); },
  MTEXT(r, s) {
    const o = { ins: r.BD3(), extrusion: r.BD3(), xdir: r.BD3(), rectWidth: r.BD(), rectHeight: r.BD(), height: r.BD(),
      attachment: r.BS(), flowDir: r.BS() };
    r.BD(); r.BD();                     // extents width / height
    o.text = s.TU();
    o.lineSpacingStyle = r.BS(); o.lineSpacingFactor = r.BD(); r.B();
    const bg = r.BL();
    if (bg & 1 || bg & 0x10) { r.BL(); readCMC(r, s); r.BL(); }
    o.notAnnotative = r.B();
    if (o.notAnnotative) {
      r.BS(); r.B();                                   // class version, default flag
      r.BL(); r.BD3(); r.BD3(); r.BD(); r.BD(); r.BD(); r.BD();   // repeated attachment, x dir, insertion, sizes
      const colType = r.BS();
      if (colType) {
        // column count, width, gutter, auto height, flow reversed; then (manual heights) one height PER COLUMN —
        // there is no separate height count (verified bit-exact on AutoCAD 2018 files)
        const nCols = r.BL(); r.BD(); r.BD();
        if (nCols > 10000) throw new DwgError("too many columns");
        const autoHeight = r.B(); r.B();
        if (!autoHeight && colType === 2) for (let i = 0; i < nCols; i++) r.BD();
      }
    }
    return o;
  },
  INSERT(r) { return insertData(r, false); },
  MINSERT(r) { return insertData(r, true); },
  HATCH(r, s) { return hatchData(r, s); },
  SPLINE(r) {
    let scenario = r.BL();
    const flags1 = r.BL(), knotParam = r.BL();
    if (flags1 & 1) scenario = 2;
    if (knotParam === 15) scenario = 1;
    const o = { degree: r.BL(), scenario, knots: [], ctrl: [], weights: [], fit: [] };
    let nKnots = 0, nCtrl = 0, weighted = 0, nFit = 0;
    if (scenario & 1) {
      o.rational = r.B(); o.closed = r.B(); o.periodic = r.B(); r.BD(); r.BD();
      nKnots = r.BL(); nCtrl = r.BL(); weighted = r.B();
    }
    if (scenario & 2) { r.BD(); o.begTan = r.BD3(); o.endTan = r.BD3(); nFit = r.BL(); }
    if (nKnots > 1e6 || nCtrl > 1e6 || nFit > 1e6) throw new DwgError("spline too large");
    for (let i = 0; i < nKnots; i++) o.knots.push(r.BD());
    for (let i = 0; i < nCtrl; i++) { o.ctrl.push(r.BD3()); if (weighted) o.weights.push(r.BD()); }
    for (let i = 0; i < nFit; i++) o.fit.push(r.BD3());
    return o;
  },
  // WIPEOUT and IMAGE share the image entity's layout (R2010+): class version, insertion point, the u and v pixel vectors,
  // the size in pixels, display flags, clipping, brightness / contrast / fade, clip mode, then the clip boundary (1: a
  // rectangle by two corners; 2: a polygon) in pixel co-ordinates. Handles: the image definition and its reactor.
  // RAY and XLINE: a point and a direction (3BD each). No sample drawing has one: decoded from the published layout only.
  RAY(r) { return { p: r.BD3(), d: r.BD3() }; },
  XLINE(r) { return { p: r.BD3(), d: r.BD3() }; },
  WIPEOUT(r) { return imageData(r); },
  IMAGE(r) { return imageData(r); },
  LEADER(r) { return leaderData(r); },
  MULTILEADER(r, s) { return mleaderData(r, s); },
  DIMENSION_LINEAR(r, s) { const o = dimCommon(r, s); o.p13 = r.BD3(); o.p14 = r.BD3(); o.p10 = r.BD3(); o.extRot = r.BD(); o.dimRot = r.BD(); return o; },
  DIMENSION_ALIGNED(r, s) { const o = dimCommon(r, s); o.p13 = r.BD3(); o.p14 = r.BD3(); o.p10 = r.BD3(); o.extRot = r.BD(); return o; },
  DIMENSION_RADIUS(r, s) { const o = dimCommon(r, s); o.p10 = r.BD3(); o.p15 = r.BD3(); o.leaderLen = r.BD(); return o; },
  DIMENSION_DIAMETER(r, s) { const o = dimCommon(r, s); o.p10 = r.BD3(); o.p15 = r.BD3(); o.leaderLen = r.BD(); return o; },
  DIMENSION_ANG3PT(r, s) { const o = dimCommon(r, s); o.p10 = r.BD3(); o.p13 = r.BD3(); o.p14 = r.BD3(); o.p15 = r.BD3(); return o; },
  DIMENSION_ANG2LN(r, s) { const o = dimCommon(r, s); o.p16 = r.RD2(); o.p13 = r.BD3(); o.p14 = r.BD3(); o.p15 = r.BD3(); o.p10 = r.BD3(); return o; },
  DIMENSION_ORDINATE(r, s) { const o = dimCommon(r, s); o.p10 = r.BD3(); o.p13 = r.BD3(); o.p14 = r.BD3(); o.flags2 = r.RC(); return o; },
};

// LEADER and MULTILEADER (R2010+ layout). Where published descriptions disagree, the layout below is the one that reads
// every real object bit-exactly (25 LEADERs, 17 MULTILEADERs in the company drawings; tests/studio_dwg_fidelity).
// VARIANT.trace: set to an array to log every value read (debugging only).
export const VARIANT = { trace: null };
/** Debug aid (tests only): log every value read, with its bit position. */
function traced(r) {
  if (!VARIANT.trace) return r;
  const log = VARIANT.trace;
  return new Proxy(r, { get(t, k) {
    const v = t[k];
    if (typeof v !== "function" || !/^(B|BB|BS|BL|BD|RC|RD|BD3|RD2|BLL)$/.test(k)) return typeof v === "function" ? v.bind(t) : v;
    return (...a) => { const at = t.pos; const out = v.apply(t, a); log.push(`${at}	${t.end - at}	${k}	${JSON.stringify(out)}`); return out; };
  } });
}
function imageData(r) {
  const o = { classVersion: r.BL(), ins: r.BD3(), u: r.BD3(), v: r.BD3(), size: r.RD2(), display: r.BS(), clipping: r.B(), brightness: r.RC(), contrast: r.RC(), fade: r.RC() };
  o.clipMode = r.B();                    // R2010+: outside (inverted) clipping
  o.clipType = r.BS();
  o.verts = [];
  if (o.clipType === 1) o.verts.push(r.RD2(), r.RD2());
  else {
    const n = r.BL();
    if (n > 100000) throw new DwgError("clip boundary too large");
    for (let i = 0; i < n; i++) o.verts.push(r.RD2());
  }
  return o;
}
function leaderData(r0) {
  if (VARIANT.trace) VARIANT.trace.push("=== LEADER");
  const r = traced(r0);
  const o = {};
  r.B();                                   // unknown
  o.annotType = r.BS(); o.pathType = r.BS();
  const n = r.BL();
  if (n > 10000) throw new DwgError("leader has too many points");
  o.pts = []; for (let i = 0; i < n; i++) o.pts.push(r.BD3());
  o.origin = r.BD3(); o.extrusion = r.BD3(); o.xdir = r.BD3(); o.insOffset = r.BD3();
  // R2010+: no "end point projection" here
  o.boxHeight = r.BD(); o.boxWidth = r.BD(); o.hookDir = r.B(); o.arrow = r.B();
  r.B(); r.B(); r.BS(); r.B(); r.B();      // hookline on, unknown, R2000+ unknown short and bits
  return o;
}
function mleaderData(r0, s) {
  if (VARIANT.trace) VARIANT.trace.push("=== MULTILEADER");
  const r = traced(r0);
  const o = { classVersion: r.BS(), leaders: [] };
  if (o.classVersion > 10) throw new DwgError("unexpected multileader version");
  const nL = r.BL();
  if (nL > 1000) throw new DwgError("too many leaders");
  for (let i = 0; i < nL; i++) {
    const L = { lines: [] };
    L.hasLast = r.B(); L.hasDogleg = r.B();
    L.last = r.BD3(); L.doglegDir = r.BD3();   // always present (the flags only say whether they are meaningful)
    const nb = r.BL(); if (nb > 1000) throw new DwgError("too many breaks");
    for (let k = 0; k < nb; k++) { r.BD3(); r.BD3(); }
    L.index = r.BL(); L.doglegLen = r.BD();
    const nLines = r.BL(); if (nLines > 1000) throw new DwgError("too many leader lines");
    for (let k = 0; k < nLines; k++) {
      const np = r.BL(); if (np > 100000) throw new DwgError("too many leader points");
      const pts = []; for (let q = 0; q < np; q++) pts.push(r.BD3());
      const nbr = r.BL(); if (nbr > 1000) throw new DwgError("too many breaks");
      for (let q = 0; q < nbr; q++) { r.BL(); r.BD3(); r.BD3(); }
      const line = { pts, index: r.BL(), type: r.BS(), color: readCMC(r, s), lineweight: r.BL(), arrowSize: r.BD(), flags: r.BL() };
      L.lines.push(line);
    }
    L.attachDir = r.BS();
    o.leaders.push(L);
  }
  o.scale = r.BD(); o.contentBase = r.BD3(); o.textHeight = r.BD(); o.arrowSize = r.BD(); o.landingGap = r.BD();
  o.textLeft = r.BS(); o.textRight = r.BS(); o.textAlign = r.BS(); o.attachType = r.BS();
  o.hasText = r.B();
  if (o.hasText) {
    const t = { text: s.TU(), normal: r.BD3(), location: r.BD3(), dir: r.BD3(), rotation: r.BD(), width: r.BD(), height: r.BD(),
      lineSpacing: r.BD(), lineSpacingStyle: r.BS(), color: readCMC(r, s), align: r.BS(), flow: r.BS(), bgColor: readCMC(r, s), bgScale: r.BD(),
      bgTransparency: r.BL(), bgFill: r.B(), bgMask: r.B(), colType: r.BS(), autoHeight: r.B(), colWidth: r.BD(), colGutter: r.BD(), colReversed: r.B() };
    const nc = r.BL(); if (nc > 1000) throw new DwgError("too many columns");
    for (let q = 0; q < nc; q++) r.BD();
    r.B(); r.B();                          // word break, unknown
    o.text = t;
  }
  if (!o.hasText) {                        // block content only when there is no text
    o.hasBlock = r.B();
    if (o.hasBlock) { o.block = { normal: r.BD3(), location: r.BD3(), scale: r.BD3(), rotation: r.BD(), color: readCMC(r, s) }; for (let q = 0; q < 16; q++) r.BD(); }
  }
  o.base = r.BD3(); o.baseDir = r.BD3(); o.baseVert = r.BD3(); o.normalReversed = r.B();
  o.textTop = r.BS(); o.textBottom = r.BS();
  // the multileader's own properties (after the context data)
  o.flags = r.BL(); o.leaderType = r.BS(); o.lineColor = readCMC(r, s); o.lineweight = r.BL(); o.hasLanding = r.B(); o.hasDogleg = r.B(); o.landingDist = r.BD();
  o.arrowSize2 = r.BD(); o.styleContent = r.BS(); o.textLeft2 = r.BS(); o.textRight2 = r.BS(); o.textAngleType = r.BS(); o.textAlign2 = r.BS();
  o.textColor = readCMC(r, s); o.textFrame = r.B(); o.blockColor = readCMC(r, s); o.blockScale = r.BD3(); o.blockRot = r.BD(); o.styleAttach = r.BS(); o.annotative = r.B();
  // R2018 files carry ONE count here (worked out bit by bit on real files); its entries are not decoded yet, so a
  // multileader that has any is reported as unreadable rather than guessed
  const nExtra = r.BL();
  if (nExtra) throw new DwgError("multileader with block attribute labels (not supported yet)");
  o.negTextDir = r.B(); o.ipeAlign = r.BS(); o.justify = r.BS(); o.scale2 = r.BD();
  o.attachDir = r.BS(); o.attachTop = r.BS(); o.attachBottom = r.BS();
  o.textExtended = r.B();
  return o;
}

function textData(r, s) {
  const df = r.RC();
  const o = {};
  o.elevation = df & 1 ? 0 : r.RD();
  o.ins = r.RD2();
  o.align = df & 2 ? null : r.DD2(o.ins);
  o.extrusion = r.BE();
  o.thickness = r.BT();
  o.oblique = df & 4 ? 0 : r.RD();
  o.rotation = df & 8 ? 0 : r.RD();
  o.height = r.RD();
  o.widthFactor = df & 0x10 ? 1 : r.RD();
  o.text = s.TU();
  o.generation = df & 0x20 ? 0 : r.BS();
  o.hAlign = df & 0x40 ? 0 : r.BS();
  o.vAlign = df & 0x80 ? 0 : r.BS();
  return o;
}

function attribData(r, s, isDef) {
  const o = textData(r, s);
  r.RC();                           // class version (R2010+)
  const type = r.RC();              // R2018+: 1 single line, 2/4 multi-line
  if (type > 1) throw new DwgError("multi-line attribute (not supported yet)");
  o.tag = s.TU();
  r.BS();                           // field length
  o.flags = r.RC();
  r.B();                            // lock position (R2007+)
  if (isDef) { r.RC(); o.prompt = s.TU(); }
  return o;
}

function insertData(r, multi) {
  const ins = r.BD3();
  let sx, sy, sz;
  switch (r.BB()) {
    case 3: sx = sy = sz = 1; break;
    case 1: sx = 1; sy = r.DD(1); sz = r.DD(1); break;
    case 2: sx = r.RD(); sy = sz = sx; break;
    default: sx = r.RD(); sy = r.DD(sx); sz = r.DD(sx);
  }
  const o = { ins, scale: { x: sx, y: sy, z: sz }, rotation: r.BD(), extrusion: r.BD3(), hasAttribs: r.B() };
  o.numOwned = o.hasAttribs ? r.BL() : 0;
  if (multi) { o.cols = r.BS(); o.rows = r.BS(); o.colSpacing = r.BD(); o.rowSpacing = r.BD(); }
  return o;
}

function dimCommon(r, s) {
  const o = {};
  r.RC();                          // class version
  o.extrusion = r.BD3();
  o.textMid = r.RD2();
  o.elevation = r.BD();
  o.flags1 = r.RC();
  o.userText = s.TU();
  o.textRot = r.BD();
  o.horizDir = r.BD();
  o.insScale = r.BD3();
  o.insRot = r.BD();
  o.attachment = r.BS(); r.BS(); r.BD();
  o.measurement = r.BD();
  r.B(); r.B(); r.B();
  o.p12 = r.RD2();
  return o;
}

function hatchData(r, s) {
  const o = {};
  o.gradient = r.BL(); r.BL(); r.BD(); r.BD(); r.BL(); r.BD();
  const nColors = r.BL();
  if (nColors > 1000) throw new DwgError("too many gradient colours");
  for (let i = 0; i < nColors; i++) { r.BD(); readCMC(r, s); }
  s.TU();                                   // gradient name
  o.elevation = r.BD();
  o.extrusion = r.BD3();
  o.pattern = s.TU();
  o.solid = r.B();
  o.associative = r.B();
  const nPaths = r.BL();
  if (nPaths > 100000) throw new DwgError("too many hatch boundaries");
  o.paths = [];
  let derived = false;
  for (let p = 0; p < nPaths; p++) {
    const flag = r.BL();
    if (flag & 4) derived = true;
    const path = { flag, edges: null, poly: null, bulges: null, closed: false };
    if (!(flag & 2)) {
      const nSeg = r.BL();
      if (nSeg > 1e6) throw new DwgError("hatch boundary too large");
      path.edges = [];
      for (let i = 0; i < nSeg; i++) {
        const t = r.RC();
        if (t === 1) path.edges.push({ t: "line", a: r.RD2(), b: r.RD2() });
        else if (t === 2) path.edges.push({ t: "arc", c: r.RD2(), r: r.BD(), a0: r.BD(), a1: r.BD(), ccw: r.B() });
        else if (t === 3) path.edges.push({ t: "ellipse", c: r.RD2(), major: r.RD2(), ratio: r.BD(), a0: r.BD(), a1: r.BD(), ccw: r.B() });
        else if (t === 4) {
          const sp = { t: "spline", degree: r.BL(), rational: r.B(), periodic: r.B(), knots: [], ctrl: [], weights: [], fit: [] };
          const nk = r.BL(), nc = r.BL();
          if (nk > 1e5 || nc > 1e5) throw new DwgError("hatch spline too large");
          for (let k = 0; k < nk; k++) sp.knots.push(r.BD());
          for (let k = 0; k < nc; k++) { sp.ctrl.push(r.RD2()); if (sp.rational) sp.weights.push(r.BD()); }
          const nf = r.BL();
          if (nf > 1e5) throw new DwgError("hatch spline too large");
          if (nf) { for (let k = 0; k < nf; k++) sp.fit.push(r.RD2()); r.RD2(); r.RD2(); }
          path.edges.push(sp);
        } else throw new DwgError(`unknown hatch edge type ${t}`);
      }
    } else {
      const hasBulges = r.B();
      path.closed = !!r.B();
      const n = r.BL();
      if (n > 1e6) throw new DwgError("hatch boundary too large");
      path.poly = []; path.bulges = [];
      for (let i = 0; i < n; i++) { path.poly.push(r.RD2()); path.bulges.push(hasBulges ? r.BD() : 0); }
    }
    path.numHandles = r.BL();
    o.paths.push(path);
  }
  o.style = r.BS();
  o.patternType = r.BS();
  if (!o.solid) {
    o.angle = r.BD(); o.scale = r.BD(); o.double = r.B();
    const nLines = r.BS();
    o.lines = [];
    for (let i = 0; i < nLines; i++) {
      const ln = { angle: r.BD(), base: r.BD2(), offset: r.BD2(), dashes: [] };
      const nd = r.BS();
      for (let k = 0; k < nd; k++) ln.dashes.push(r.BD());
      o.lines.push(ln);
    }
  }
  if (derived) r.BD();
  const nSeeds = r.BL();
  if (nSeeds > 1e5) throw new DwgError("too many hatch seed points");
  for (let i = 0; i < nSeeds; i++) r.RD2();
  return o;
}

// entity-specific handle references (after the common ones)
const ENT_HANDLES = {
  TEXT(h, o, self) { o.style = h.H(self); },
  ATTRIB(h, o, self) { o.style = h.H(self); },
  LEADER(h, o, self) { o.annotation = h.H(self); o.dimstyle = h.H(self); },
  ATTDEF(h, o, self) { o.style = h.H(self); },
  MTEXT(h, o, self) { o.style = h.H(self); },
  // per leader line: its line type and arrowhead; then the note's text style (or the block); then the multileader style,
  // leader line type, arrowhead, text style and block of the object itself (checked on real drawings: the text style
  // handles point to STYLE objects)
  MULTILEADER(h, o, self) {
    for (const L of o.leaders || []) for (let i = 0; i < L.lines.length; i++) { h.H(self); h.H(self); }
    if (o.hasText) o.textStyle = h.H(self); else o.blockContent = h.H(self);
    o.mleaderStyle = h.H(self); h.H(self); h.H(self);
    const ts = h.H(self);
    if (!o.textStyle) o.textStyle = ts;
  },
  INSERT(h, o, self) {
    o.block = h.H(self);
    if (o.hasAttribs) { o.owned = []; for (let i = 0; i < o.numOwned; i++) o.owned.push(h.H(self)); o.seqend = h.H(self); }
  },
  POLYLINE_2D(h, o, self) { o.owned = []; for (let i = 0; i < o.numOwned; i++) o.owned.push(h.H(self)); o.seqend = h.H(self); },
  POLYLINE_3D(h, o, self) { o.owned = []; for (let i = 0; i < o.numOwned; i++) o.owned.push(h.H(self)); o.seqend = h.H(self); },
};
ENT_HANDLES.MINSERT = ENT_HANDLES.INSERT;
ENT_HANDLES.WIPEOUT = (h, o, self) => { o.imageDef = h.H(self); o.reactor = h.H(self); };
ENT_HANDLES.IMAGE = ENT_HANDLES.WIPEOUT;
for (const k of ["DIMENSION_LINEAR", "DIMENSION_ALIGNED", "DIMENSION_RADIUS", "DIMENSION_DIAMETER", "DIMENSION_ANG3PT", "DIMENSION_ANG2LN", "DIMENSION_ORDINATE"]) {
  ENT_HANDLES[k] = (h, o, self) => { o.dimstyle = h.H(self); o.block = h.H(self); };
}

// ------------------------------------------------------------------ non-entity objects we need
const OBJ = {
  LAYER(r, s) {
    const o = { name: tableEntry(r, s) };
    const v = r.BS();
    o.frozen = !!(v & 1); o.off = !!(v & 2); o.locked = !!(v & 8); o.plot = !!(v & 16); o.lineweight = (v & 0x3e0) >> 5;
    o.color = readCMC(r, s);
    return o;
  },
  BLOCK_HEADER(r, s) {
    const o = { name: tableEntry(r, s) };
    o.anonymous = r.B(); o.hasAttribs = r.B(); o.isXref = r.B(); o.overlaid = r.B(); r.B();
    o.numOwned = o.isXref || o.overlaid ? 0 : r.BL();
    o.base = r.BD3();
    o.xrefPath = s.TU();
    let inserts = 0;
    while (r.RC()) { inserts++; if (inserts > 1e6) throw new DwgError("bad insert count"); }
    o.insertCount = inserts;
    o.description = s.TU();
    const prev = r.BL();
    if (prev > 50e6) throw new DwgError("bad preview size");
    r.pos += prev * 8;
    o.units = r.BS(); o.explodable = r.B(); o.scaling = r.RC();
    return o;
  },
  STYLE(r, s) {
    const o = { name: tableEntry(r, s) };
    o.isShape = r.B(); o.vertical = r.B(); o.fixedHeight = r.BD(); o.widthFactor = r.BD(); o.oblique = r.BD();
    o.gen = r.RC(); o.lastHeight = r.BD();
    o.font = s.TU(); o.bigFont = s.TU();
    return o;
  },
  LTYPE(r, s) {
    const o = { name: tableEntry(r, s) };
    o.description = s.TU();
    o.length = r.BD(); r.RC();
    const n = r.RC();
    o.dashes = [];
    let hasText = false;
    for (let i = 0; i < n; i++) {
      const d = { len: r.BD(), shape: r.BS(), x: r.RD(), y: r.RD(), scale: r.BD(), rot: r.BD(), flags: r.BS() };
      if (d.flags & 2) hasText = true;
      o.dashes.push(d);
    }
    if (hasText) r.pos += 512 * 8; // R2007+: 512-byte text area
    return o;
  },
};
const OBJ_HANDLES = {
  BLOCK_HEADER(h, o, self) {
    h.H(self);                                  // null
    o.blockEntity = h.H(self);
    o.owned = []; for (let i = 0; i < o.numOwned; i++) o.owned.push(h.H(self));
    o.endblk = h.H(self);
  },
  LAYER(h, o, self) { h.H(self); h.H(self); h.H(self); o.ltype = h.H(self); },
};

export const SUPPORTED_TYPES = new Set([...Object.keys(ENT), ...Object.keys(OBJ)]);

/**
 * Decode one object. Returns { handle, typeName, kind: "entity"|"object", data, common } or
 * { handle, typeName, error } when the object could not be read exactly.
 */
export function parseObject(buf, offset, classes) {
  const f = frameObject(buf, offset);
  const typeName = OBJECT_TYPES[f.type] || classes?.get(f.type)?.dxfName || `type ${f.type}`;
  const out = { handle: f.handle, type: f.type, typeName };
  const ent = ENT[typeName], obj = OBJ[typeName];
  if (!ent && !obj) { out.skipped = true; return out; }
  const r = f.r;
  const s = f.strStart !== null ? new BitReader(f.buf, f.strStart, f.strEnd) : new BitReader(EMPTY_STR, 0, 0);
  const h = new BitReader(f.buf, f.handleStart, f.end);
  try {
    if (ent) {
      out.kind = "entity";
      const common = commonEntity(r);
      out.data = ent(r, s);
      if (r.pos !== r.end) throw new DwgError(`data stream mismatch (${r.pos - r.end} bits)`);
      commonEntityHandles(h, common, f.handle);
      if (ENT_HANDLES[typeName]) ENT_HANDLES[typeName](h, out.data, f.handle);
      out.common = common;
    } else {
      out.kind = "object";
      const common = commonObject(r, typeName === "STYLE");
      out.data = obj(r, s);
      if (r.pos !== r.end) throw new DwgError(`data stream mismatch (${r.pos - r.end} bits)`);
      commonObjectHandles(h, common, f.handle);
      if (OBJ_HANDLES[typeName]) OBJ_HANDLES[typeName](h, out.data, f.handle);
      out.common = common;
    }
  } catch (e) {
    out.error = e.message;
  }
  return out;
}
