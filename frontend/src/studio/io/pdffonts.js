// Mood Design Studio — the fonts of a PDF. Every text is written with one of:
//   - a standard PDF font (Helvetica, Times, Courier: every PDF reader has them; nothing embedded) for Arial, Times New
//     Roman and Courier New and their bold / italic;
//   - an embedded TrueType font, only when the computer has the font file, the browser lets the page read it and the
//     font's licence allows embedding (io/ttf.js embeddable());
//   - otherwise Helvetica, stretched to the width the real font has on screen so the drawing keeps its layout, and named
//     in the plot report.
// Fonts are chosen from the canvas font string the plot engine sets (render/fonts.js resolveFont().css).
import { parseFont, embeddable } from "./ttf.js";

// Helvetica advance widths (1/1000 em) for WinAnsi 32..126 (Adobe AFM). Other characters use 556.
export const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
  278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722,
  667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556,
  333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
// WinAnsi codes 128..159 → Unicode (the rest of 32..255 is Latin-1)
const WIN_HIGH = { 0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02c6, 0x89: 0x2030,
  0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013,
  0x97: 0x2014, 0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178 };
export const winAnsiUnicode = (code) => (code >= 128 && code <= 159 ? WIN_HIGH[code] || 0 : code);

const STD = {
  helvetica: ["Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique"],
  times: ["Times-Roman", "Times-Bold", "Times-Italic", "Times-BoldItalic"],
  courier: ["Courier", "Courier-Bold", "Courier-Oblique", "Courier-BoldOblique"],
};
/** The standard PDF family that IS this font (metric-compatible): Arial → Helvetica, Times New Roman → Times. */
export function standardFamily(family) {
  const f = String(family || "").toLowerCase().trim();
  if (f === "arial" || f === "helvetica" || f === "arial mt" || f === "liberation sans") return "helvetica";
  if (f === "times new roman" || f === "times" || f === "times roman" || f === "liberation serif") return "times";
  if (f === "courier new" || f === "courier" || f === "liberation mono") return "courier";
  return null;
}
const variant = (bold, italic) => (bold ? 1 : 0) + (italic ? 2 : 0);

/** A canvas font string → { italic, weight, stretch, size, family } (the first family of the list, without quotes). */
export function parseCssFont(css) {
  const s = String(css || "");
  const m = s.match(/([\d.]+)px\s+(.*)$/);
  const pre = m ? s.slice(0, m.index) : "";
  const fam = m ? m[2].split(",")[0].trim().replace(/^["']|["']$/g, "") : "Helvetica";
  const wm = pre.match(/\b([1-9]00|350|bold|normal)\b/);
  const weight = wm ? (wm[1] === "bold" ? 700 : wm[1] === "normal" ? 400 : +wm[1]) : 400;
  return { italic: /\b(italic|oblique)\b/.test(pre), weight, stretch: (pre.match(/\b((?:ultra-|extra-|semi-)?(?:condensed|expanded))\b/) || [])[1] || "normal", size: m ? +m[1] : 10, family: fam };
}
export const fontKey = (p) => `${p.family.toLowerCase()}|${p.weight >= 600 ? "b" : ""}${p.italic ? "i" : ""}|${p.stretch}|${p.weight}`;

const PS_SAFE = (s) => String(s || "Font").replace(/[^!-~]|[()<>[\]{}/%#\s]/g, "").slice(0, 63) || "Font";

/**
 * The fonts of one PDF. pick(css) → entry { res, width(code) (1/1000 em), cap, desc, fit(text, size) → wanted width | null }.
 * define(key, spec) registers how a font is written (before drawing):
 *   { std: "times", bold, italic, widths?: number[224] (1/1000 em for codes 32..255, measured from the installed font) }
 *   { embed: Uint8Array (a TrueType file), info?: parseFont() result }
 *   { fallback: true, reason, realWidth?: (text, size) → width of the text in the real font }
 */
export class PdfFontSet {
  constructor() {
    this.entries = [];             // in resource order: F1, F2, …
    this.byKey = new Map();
    this.specs = new Map();
    this.notes = [];               // { font, how: "standard" | "embedded" | "Helvetica", reason }
    this.std("helvetica", 0);      // F1: Helvetica, always present
  }
  std(fam, v, widths = null) {
    const key = `std:${fam}:${v}`;
    if (this.byKey.has(key)) return this.byKey.get(key);
    const base = STD[fam][v];
    // widths for placing text: Courier is fixed; otherwise measured from the installed font, else Helvetica's own table
    const width = fam === "courier" ? () => 600 : widths ? (c) => (c >= 32 && c <= 255 ? widths[c - 32] : 556) : (c) => (c >= 32 && c <= 126 ? HELV[c - 32] : 556);
    const e = { res: `F${this.entries.length + 1}`, kind: "std", base, width, cap: fam === "times" ? 0.662 : fam === "courier" ? 0.571 : 0.718, desc: fam === "times" ? 0.217 : fam === "courier" ? 0.157 : 0.207, used: false };
    this.entries.push(e); this.byKey.set(key, e);
    return e;
  }
  define(key, spec) { this.specs.set(key, spec); }
  /** The entry that writes text set in this canvas font. */
  pick(css) {
    const p = parseCssFont(css), key = fontKey(p);
    if (this.byKey.has(key)) return this.mark(this.byKey.get(key));
    const spec = this.specs.get(key);
    let e;
    const bold = p.weight >= 600;
    if (spec?.embed) {
      const info = spec.info || parseFont(spec.embed);
      const w = [];
      for (let c = 32; c <= 255; c++) { const u = winAnsiUnicode(c), a = u ? info.advance(u) : null; w.push(Math.round(((a ?? info.advance(32) ?? 0) * 1000) / info.unitsPerEm)); }
      e = { res: `F${this.entries.length + 1}`, kind: "embed", bytes: spec.embed, info, widths: w, width: (c) => (c >= 32 && c <= 255 ? w[c - 32] : 0),
        cap: Math.abs(info.capHeight) / info.unitsPerEm, desc: Math.abs(info.descent) / info.unitsPerEm, used: false };
      this.entries.push(e);
      this.notes.push({ font: p.family, how: "embedded", reason: "" });
    } else {
      const fam = spec?.std || standardFamily(p.family);
      if (fam) e = this.std(fam, variant(spec?.bold ?? bold, spec?.italic ?? p.italic), spec?.widths || null);
      else {
        // not a standard font and not embedded: Helvetica, as wide as the real font would be
        e = { ...this.std("helvetica", variant(bold, p.italic)), fit: spec?.realWidth || null };
        this.notes.push({ font: p.family, how: "Helvetica", reason: spec?.reason || "the font could not be embedded" });
      }
      if (fam && !this.notes.some((n) => n.font === p.family)) this.notes.push({ font: p.family, how: "standard", reason: "" });
    }
    this.byKey.set(key, e);
    return this.mark(e);
  }
  mark(e) { const base = e.res && this.entries.find((x) => x.res === e.res); if (base) base.used = true; e.used = true; return e; }

  /** Write the used fonts. add(chunks) → object number; deflate(bytes) → Promise<bytes> or null. Returns "/F1 n 0 R …". */
  async write(add, deflate) {
    const refs = [];
    for (const e of this.entries) {
      if (!e.used && e.res !== "F1") continue;
      if (e.kind === "std") { refs.push(`/${e.res} ${add([`<< /Type /Font /Subtype /Type1 /BaseFont /${e.base} /Encoding /WinAnsiEncoding >>`])} 0 R`); continue; }
      const i = e.info, k = 1000 / i.unitsPerEm, name = PS_SAFE(i.psName || i.fullName || i.family);
      let body = e.bytes, filter = "";
      if (deflate) { body = await deflate(e.bytes); filter = " /Filter /FlateDecode"; }
      const file = add([`<< /Length ${body.length} /Length1 ${e.bytes.length}${filter} >>\nstream\n`, body, "\nendstream"]);
      const serif = /times|roman|serif|georgia|garamond|cambria|dutch/i.test(i.family);
      const flags = 32 + (i.fixedPitch ? 1 : 0) + (serif ? 2 : 0) + (i.italicAngle ? 64 : 0);
      const desc = add([`<< /Type /FontDescriptor /FontName /${name} /Flags ${flags} /FontBBox [${i.bbox.map((v) => Math.round(v * k)).join(" ")}] /ItalicAngle ${+i.italicAngle.toFixed(2)} /Ascent ${Math.round(i.ascent * k)} /Descent ${-Math.round(Math.abs(i.descent) * k)} /CapHeight ${Math.round(Math.abs(i.capHeight) * k)} /StemV ${i.weight >= 600 ? 140 : 80} /FontFile2 ${file} 0 R >>`]);
      refs.push(`/${e.res} ${add([`<< /Type /Font /Subtype /TrueType /BaseFont /${name} /FirstChar 32 /LastChar 255 /Widths [${e.widths.join(" ")}] /Encoding /WinAnsiEncoding /FontDescriptor ${desc} 0 R >>`])} 0 R`);
    }
    return refs.join(" ");
  }
}

/** Embed check of a font file: { ok, reason, info }. */
export function checkEmbed(bytes) {
  try { const info = parseFont(bytes); return { ...embeddable(info), info }; } catch (err) { return { ok: false, reason: `unreadable font file (${err.message})`, info: null }; }
}
