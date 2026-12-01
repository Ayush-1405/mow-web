// Mood Design Studio — a small vector PDF writer of our own (no library, nothing leaves the computer).
//
// PdfCanvas implements the part of the browser's CanvasRenderingContext2D that the plot engine uses (paths, arcs,
// ellipses, stroke / fill / clip, dashes, transforms, text), so the very same drawing code paints the paper view on the
// screen and writes the PDF. Its device space is PDF points with y pointing DOWN from the top-left corner of the page
// (like a canvas); the writer flips y when it writes. Everything is vector: lines stay lines, arcs become cubic
// Bézier curves (≤ 45° each: within 0.0005 % of the radius, 0.003 mm on a 600 mm circle), text is real text in the standard Helvetica font.
//
// PdfDocument collects pages and writes a PDF 1.4 file (one font, uncompressed or Flate-compressed content streams,
// a cross-reference table with exact byte offsets).

import { PdfFontSet } from "./pdffonts.js";

export const PT_PER_MM = 72 / 25.4;

// Helvetica advance widths (1/1000 em) for WinAnsi 32..126 (Adobe AFM). Other characters use 556.
const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722,
  667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556,
  333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
// Unicode -> WinAnsi for the characters above 126 that WinAnsi places outside Latin-1
const WIN_EXTRA = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89,
  0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96,
  0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f, 0x2300: 0xd8 /* ⌀ -> Ø */ };
// Helvetica: cap height 718, descender 207 (per 1000 em)
const CAP = 0.718, DESC = 0.207;

/** Text as WinAnsi codes; characters the standard font cannot show become "?" (counted). */
export function winAnsi(text) {
  const codes = [];
  let missing = 0;
  for (const ch of String(text)) {
    const u = ch.codePointAt(0);
    if (u >= 32 && u <= 126) codes.push(u);
    else if (u >= 160 && u <= 255) codes.push(u);
    else if (WIN_EXTRA[u]) codes.push(WIN_EXTRA[u]);
    else if (u === 9) codes.push(32);
    else { codes.push(63); missing++; }
  }
  return { codes, missing };
}
export function textWidth(codes, size) {
  let w = 0;
  for (const c of codes) w += c >= 32 && c <= 126 ? HELV[c - 32] : 556;
  return (w / 1000) * size;
}
const pdfString = (codes) => "(" + codes.map((c) => (c === 40 || c === 41 || c === 92 ? "\\" + String.fromCharCode(c) : c < 32 || c > 126 ? "\\" + c.toString(8).padStart(3, "0") : String.fromCharCode(c))).join("") + ")";

/** Number as PDF text: up to 4 decimals (0.0001 pt = 0.035 µm), no exponent, no "-0". */
export function num(x) {
  if (!Number.isFinite(x)) return "0";
  let s = (Math.round(x * 1e4) / 1e4).toFixed(4);
  s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s === "-0" ? "0" : s;
}

function parseColor(c) {
  const s = String(c || "#000").trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3})$/);
  if (m) return [...m[1]].map((h) => parseInt(h + h, 16) / 255);
  m = s.match(/^#([0-9a-f]{6})$/);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
  m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
  if (m) return [m[1], m[2], m[3]].map((v) => Math.min(255, +v) / 255);
  if (s === "white") return [1, 1, 1];
  return [0, 0, 0];
}
const colorOp = (c, op) => parseColor(c).map((v) => num(Math.round(v * 1000) / 1000)).join(" ") + " " + op;

// 2D affine matrices as [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f (same as canvas / PDF)
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Cubic Bézier pieces of a unit-circle arc from a0 sweeping by sw (radians, sign = direction), ≤ 45° each. */
function arcBeziers(a0, sw) {
  const n = Math.max(1, Math.ceil(Math.abs(sw) / (Math.PI / 4) - 1e-9));
  const d = sw / n, k = (4 / 3) * Math.tan(d / 4), out = [];
  for (let i = 0; i < n; i++) {
    const t0 = a0 + i * d, t1 = t0 + d;
    const c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
    out.push([c0 - k * s0, s0 + k * c0, c1 + k * s1, s1 - k * c1, c1, s1]);
  }
  return out;
}

export class PdfCanvas {
  /** wPt, hPt: page size in points. */
  constructor(wPt, hPt, fonts = new PdfFontSet()) {
    this.W = wPt; this.H = hPt;
    this.fonts = fonts;       // which PDF font writes each canvas font (io/pdffonts.js)
    this.ops = [];
    this.stack = [];
    this.m = [1, 0, 0, 1, 0, 0];
    this.path = [];           // device-space ops: ["m", x, y] ["l", x, y] ["c", x1, y1, x2, y2, x, y] ["h"]
    this.cur = null;          // current point (device) or null
    this.lineWidth = 1; this.strokeStyle = "#000000"; this.fillStyle = "#000000";
    this.lineCap = "butt"; this.lineJoin = "miter"; this.font = "10px Helvetica"; this.textAlign = "left"; this.textBaseline = "alphabetic";
    this.globalAlpha = 1;
    this.dash = [];
    this.emitted = {};        // graphics state already written at this q-level
    this.stats = { strokes: 0, fills: 0, texts: 0, missingChars: 0 };
  }
  get canvas() { return { width: this.W, height: this.H }; }
  // ---- state
  save() {
    this.stack.push({ m: this.m.slice(), lineWidth: this.lineWidth, strokeStyle: this.strokeStyle, fillStyle: this.fillStyle, lineCap: this.lineCap,
      lineJoin: this.lineJoin, font: this.font, textAlign: this.textAlign, textBaseline: this.textBaseline, globalAlpha: this.globalAlpha,
      dash: this.dash.slice(), emitted: { ...this.emitted } });
    this.ops.push("q");
  }
  restore() {
    const s = this.stack.pop();
    if (!s) return;
    this.ops.push("Q");
    Object.assign(this, { m: s.m, lineWidth: s.lineWidth, strokeStyle: s.strokeStyle, fillStyle: s.fillStyle, lineCap: s.lineCap, lineJoin: s.lineJoin,
      font: s.font, textAlign: s.textAlign, textBaseline: s.textBaseline, globalAlpha: s.globalAlpha, dash: s.dash, emitted: s.emitted });
  }
  setTransform(a, b, c, d, e, f) { this.m = [a, b, c, d, e, f]; }
  resetTransform() { this.m = [1, 0, 0, 1, 0, 0]; }
  transform(a, b, c, d, e, f) { this.m = mul(this.m, [a, b, c, d, e, f]); }
  translate(x, y) { this.m = mul(this.m, [1, 0, 0, 1, x, y]); }
  scale(x, y) { this.m = mul(this.m, [x, 0, 0, y, 0, 0]); }
  rotate(a) { const c = Math.cos(a), s = Math.sin(a); this.m = mul(this.m, [c, s, -s, c, 0, 0]); }
  setLineDash(d) { this.dash = Array.isArray(d) ? d.filter((v) => Number.isFinite(v) && v >= 0) : []; }
  getLineDash() { return this.dash.slice(); }
  // ---- paths (stored in device space)
  beginPath() { this.path = []; this.cur = null; }
  _dev(x, y) { return apply(this.m, x, y); }
  moveTo(x, y) { const [X, Y] = this._dev(x, y); this.path.push(["m", X, Y]); this.cur = [X, Y]; this.start = [X, Y]; }
  lineTo(x, y) {
    const [X, Y] = this._dev(x, y);
    if (!this.cur) { this.path.push(["m", X, Y]); this.start = [X, Y]; } else this.path.push(["l", X, Y]);
    this.cur = [X, Y];
  }
  bezierCurveTo(x1, y1, x2, y2, x, y) {
    if (!this.cur) this.moveTo(x1, y1);
    const a = this._dev(x1, y1), b = this._dev(x2, y2), c = this._dev(x, y);
    this.path.push(["c", ...a, ...b, ...c]); this.cur = c;
  }
  closePath() { if (this.cur) { this.path.push(["h"]); this.cur = this.start ? this.start.slice() : null; } }
  rect(x, y, w, h) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); }
  /** Canvas arc: angles in the user space (y down), anticlockwise flag as in the canvas API. */
  arc(cx, cy, r, a0, a1, ccw = false) { this.ellipse(cx, cy, r, r, 0, a0, a1, ccw); }
  ellipse(cx, cy, rx, ry, rot, a0, a1, ccw = false) {
    let sw = a1 - a0;
    const T = 2 * Math.PI;
    if (!ccw) { if (sw >= T) sw = T; else { sw %= T; if (sw < 0) sw += T; } }
    else { if (-sw >= T) sw = -T; else { sw %= T; if (sw > 0) sw -= T; } }
    // unit circle -> ellipse in user space -> device
    const c = Math.cos(rot), s = Math.sin(rot);
    const E = [rx * c, rx * s, -ry * s, ry * c, cx, cy];
    const toDev = (x, y) => { const [u, v] = apply(E, x, y); return this._dev(u, v); };
    const p0 = toDev(Math.cos(a0), Math.sin(a0));
    if (!this.cur) { this.path.push(["m", ...p0]); this.start = p0; }
    else if (Math.abs(this.cur[0] - p0[0]) > 1e-9 || Math.abs(this.cur[1] - p0[1]) > 1e-9) this.path.push(["l", ...p0]);
    this.cur = p0;
    if (Math.abs(sw) < 1e-12) return;
    for (const b of arcBeziers(a0, sw)) {
      const q1 = toDev(b[0], b[1]), q2 = toDev(b[2], b[3]), q3 = toDev(b[4], b[5]);
      this.path.push(["c", ...q1, ...q2, ...q3]); this.cur = q3;
    }
  }
  // ---- painting
  _flipY(y) { return this.H - y; }
  _pathOps() {
    const o = [];
    for (const p of this.path) {
      if (p[0] === "m") o.push(`${num(p[1])} ${num(this._flipY(p[2]))} m`);
      else if (p[0] === "l") o.push(`${num(p[1])} ${num(this._flipY(p[2]))} l`);
      else if (p[0] === "c") o.push(`${num(p[1])} ${num(this._flipY(p[2]))} ${num(p[3])} ${num(this._flipY(p[4]))} ${num(p[5])} ${num(this._flipY(p[6]))} c`);
      else o.push("h");
    }
    return o;
  }
  _scaleFactor() { return Math.sqrt(Math.abs(this.m[0] * this.m[3] - this.m[1] * this.m[2])) || 1; }
  _set(key, val, op) { if (this.emitted[key] !== val) { this.ops.push(op); this.emitted[key] = val; } }
  stroke() {
    if (!this.path.length) return;
    const k = this._scaleFactor();
    const w = Math.max(0, this.lineWidth * k);
    this._set("w", num(w), `${num(w)} w`);
    this._set("RG", this.strokeStyle, colorOp(this.strokeStyle, "RG"));
    const cap = { butt: 0, round: 1, square: 2 }[this.lineCap] ?? 0, join = { miter: 0, round: 1, bevel: 2 }[this.lineJoin] ?? 0;
    this._set("J", cap, `${cap} J`);
    this._set("j", join, `${join} j`);
    const d = this.dash.length && this.dash.some((v) => v > 0) ? `[${(this.dash.length % 2 ? [...this.dash, ...this.dash] : this.dash).map((v) => num(v * k)).join(" ")}] 0 d` : "[] 0 d";
    this._set("d", d, d);
    this.ops.push(...this._pathOps(), "S");
    this.stats.strokes++;
  }
  fill(rule = "nonzero") {
    if (!this.path.length) return;
    this._set("rg", this.fillStyle, colorOp(this.fillStyle, "rg"));
    this.ops.push(...this._pathOps(), rule === "evenodd" ? "f*" : "f");
    this.stats.fills++;
  }
  clip(rule = "nonzero") {
    if (!this.path.length) return;
    this.ops.push(...this._pathOps(), rule === "evenodd" ? "W* n" : "W n");
  }
  fillRect(x, y, w, h) { this.beginPath(); this.rect(x, y, w, h); this.fill(); this.beginPath(); }
  strokeRect(x, y, w, h) { this.beginPath(); this.rect(x, y, w, h); this.stroke(); this.beginPath(); }
  clearRect() { /* a new page is already blank */ }
  _fontSize() { const m = String(this.font).match(/([\d.]+)px/); return m ? +m[1] : 10; }
  /** Width of a text in the current font (a substitute font: the width the real font has). */
  measureText(t) {
    const f = this.fonts.pick(this.font), size = this._fontSize();
    const own = (winAnsi(t).codes.reduce((a, c) => a + f.width(c), 0) / 1000) * size;
    const want = f.fit ? f.fit(String(t), size) : null;
    return { width: want > 0 ? want : own };
  }
  /**
   * Real text in the PDF font chosen for the current canvas font (io/pdffonts.js). Alignment and baseline follow the
   * canvas rules (top = cap height, middle = half cap height).
   */
  fillText(text, x, y) {
    const { codes, missing } = winAnsi(text);
    if (!codes.length) return;
    this.stats.missingChars += missing;
    const size = this._fontSize();
    const f = this.fonts.pick(this.font);
    const own = (codes.reduce((a, c) => a + f.width(c), 0) / 1000) * size;
    // a substitute font is stretched to the width the real font has, so the drawing keeps its layout
    const want = f.fit ? f.fit(String(text), size) : null;
    const sx = want > 0 && own > 0 ? want / own : 1;
    const w = own * sx;
    const dx = this.textAlign === "center" ? -w / 2 : this.textAlign === "right" || this.textAlign === "end" ? -w : 0;
    const dy = { top: f.cap * size, hanging: f.cap * size, middle: (f.cap * size) / 2, bottom: -f.desc * size, ideographic: -f.desc * size }[this.textBaseline] ?? 0;
    // text space (y up) -> user space (y down) -> device (y down) -> PDF (y up)
    const M = mul([1, 0, 0, -1, 0, this.H], mul(this.m, [sx, 0, 0, -1, x + dx, y + dy]));
    this._set("rg", this.fillStyle, colorOp(this.fillStyle, "rg"));
    this.ops.push(`BT /${f.res} ${num(size)} Tf ${M.map((v) => num(v)).join(" ")} Tm ${pdfString(codes)} Tj ET`);
    this.stats.texts++;
  }
  content() { return this.ops.join("\n") + "\n"; }
}

const latin1 = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };
const pdfText = (s) => "(" + String(s).replace(/[\\()]/g, (c) => "\\" + c).replace(/[^\x20-\x7e]/g, "?") + ")";
const pdfDate = (d) => { const p = (n) => String(n).padStart(2, "0"); return `D:${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`; };

async function deflate(bytes) {
  // "deflate" in CompressionStream is the zlib format PDF's FlateDecode expects
  const cs = new CompressionStream("deflate");
  const out = new Response(new Blob([bytes]).stream().pipeThrough(cs));
  return new Uint8Array(await out.arrayBuffer());
}

export class PdfDocument {
  constructor({ title = "Drawing", author = "", subject = "" } = {}) { this.pages = []; this.info = { title, author, subject }; this.fonts = new PdfFontSet(); }
  /** Add a page of wMm × hMm; returns its PdfCanvas. */
  addPage(wMm, hMm) {
    const c = new PdfCanvas(wMm * PT_PER_MM, hMm * PT_PER_MM, this.fonts);
    this.pages.push(c);
    return c;
  }
  /** The whole file as bytes. compress: Flate-compress page contents (needs CompressionStream). */
  async toBytes({ compress = typeof CompressionStream !== "undefined", date = new Date() } = {}) {
    if (!this.pages.length) throw new Error("A PDF needs at least one page.");
    const objs = [];                       // index = object number - 1; each is an array of string | Uint8Array chunks
    const add = (chunks) => { objs.push(chunks); return objs.length; };
    const catalog = add(null), pages = add(null);
    const contents = [];
    for (const pg of this.pages) {
      let body = latin1(pg.content());
      let filter = "";
      if (compress) { body = await deflate(body); filter = " /Filter /FlateDecode"; }
      contents.push(add([`<< /Length ${body.length}${filter} >>\nstream\n`, body, "\nendstream"]));
    }
    const fontRes = await this.fonts.write(add, compress ? deflate : null);      // the fonts the pages used
    const kids = this.pages.map((pg, i) => add([`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${num(pg.W)} ${num(pg.H)}] /Resources << /Font << ${fontRes} >> >> /Contents ${contents[i]} 0 R >>`]));
    objs[catalog - 1] = [`<< /Type /Catalog /Pages ${pages} 0 R >>`];
    objs[pages - 1] = [`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`];
    const info = add([`<< /Title ${pdfText(this.info.title)} /Author ${pdfText(this.info.author)} /Subject ${pdfText(this.info.subject)} /Producer (Mood Design Studio) /CreationDate (${pdfDate(date)}) >>`]);
    const parts = [];
    let pos = 0;
    const put = (x) => { const b = typeof x === "string" ? latin1(x) : x; parts.push(b); pos += b.length; };
    put("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
    const offsets = [];
    objs.forEach((chunks, i) => { offsets.push(pos); put(`${i + 1} 0 obj\n`); for (const c of chunks) put(c); put("\nendobj\n"); });
    const xref = pos;
    put(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
    put(`trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(pos);
    let o = 0;
    for (const b of parts) { out.set(b, o); o += b.length; }
    return out;
  }
}
