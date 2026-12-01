// Mood Design Studio — before a PDF is written in the browser: decide, for every text style the drawing uses, which PDF
// font writes it (io/pdffonts.js). Standard fonts (Arial → Helvetica, Times New Roman → Times, Courier New → Courier)
// get their widths measured from the installed font. Other fonts are embedded only when the browser lets the page read
// the computer's font files (it asks the user once) and the font's licence allows embedding; otherwise Helvetica is used,
// stretched to the real font's width, and the plot report says so.
import { fontFor } from "./fonts.js";
import { setFont } from "./textline.js";
import { checkEmbed, fontKey, parseCssFont, standardFamily, winAnsiUnicode } from "../io/pdffonts.js";

/** The text style names a drawing's objects use (undefined = Standard), blocks included. */
export function usedTextStyles(doc) {
  const out = new Set();
  const visit = (e) => { if (e && ["text", "attdef", "leader", "dim"].includes(e.type)) out.add(e.style || ""); };
  for (const id of doc.order || []) visit(doc.entities[id]);
  for (const b of Object.values(doc.blocks || {})) for (const e of b?.ents || []) visit(e);   // an undone block leaves null
  return [...out];
}

let measurer = null;
const measureCtx = () => {
  if (!measurer) measurer = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  return measurer;
};

/** Widths (1/1000 em) of WinAnsi codes 32..255 in an installed font. */
export function measureWidths(css) {
  const c = measureCtx();
  if (!c) return null;
  setFont(c, css(1000));
  const w = [];
  for (let code = 32; code <= 255; code++) { const u = winAnsiUnicode(code); w.push(u ? Math.round(c.measureText(String.fromCharCode(u)).width) : 0); }
  return w;
}

let localFonts = null;
/** This computer's fonts, if the browser allows (Local Font Access; asks the user once). null when not available. */
async function listLocalFonts() {
  if (localFonts) return localFonts;
  if (typeof window === "undefined" || typeof window.queryLocalFonts !== "function") return { list: null, reason: "this browser cannot read the computer's font files" };
  try { localFonts = { list: await window.queryLocalFonts(), reason: "" }; } catch { return { list: null, reason: "the browser was not allowed to read this computer's font files" }; }
  return localFonts;
}

/** The font file face for a family / weight / italic, from the Local Font Access list. */
function findFace(list, family, weight, italic) {
  const fam = family.toLowerCase();
  const faces = list.filter((f) => String(f.family).toLowerCase() === fam);
  if (!faces.length) return null;
  const bold = weight >= 600;
  const score = (f) => {
    const st = String(f.style || "");
    let s = 0;
    if (/bold|black|heavy/i.test(st) === bold) s += 2;
    if (/italic|oblique/i.test(st) === italic) s += 2;
    if (!bold && !italic && /^(regular|normal|book|roman)$/i.test(st)) s += 1;
    return s;
  };
  return faces.sort((a, b) => score(b) - score(a))[0];
}

/**
 * Get the PDF font set ready for a drawing. options.localFonts = false never asks the browser for font files.
 * Returns notes: [{ font, how, reason }] (also kept in fontSet.notes by the writer).
 */
export async function preparePdfFonts(fontSet, drawing, { localFonts: allowLocal = true } = {}) {
  const styles = drawing.doc.textStyles;
  const done = new Set();
  const notes = [];
  for (const name of usedTextStyles(drawing.doc)) {
    const r = fontFor(styles, name || undefined);
    const p = parseCssFont(r.css(10)), key = fontKey(p);
    if (done.has(key)) continue;
    done.add(key);
    if (r.missing) notes.push({ font: r.missing, how: `${r.family} (not on this computer)`, reason: "font not installed" });
    const std = standardFamily(r.family);
    if (std) { fontSet.define(key, { std, bold: r.weight >= 600, italic: r.italic, widths: measureWidths(r.css) }); continue; }
    let reason = "";
    if (allowLocal) {
      const { list, reason: why } = await listLocalFonts();
      if (list) {
        const face = r.stretch === "normal" ? findFace(list, r.family, r.weight, r.italic) : null;
        if (face) {
          const bytes = new Uint8Array(await (await face.blob()).arrayBuffer());
          const chk = checkEmbed(bytes);
          if (chk.ok) { fontSet.define(key, { embed: bytes, info: chk.info }); continue; }
          reason = chk.reason;
        } else reason = r.stretch !== "normal" ? "a width of a variable font (not embedded)" : "the font file was not found";
      } else reason = why;
    } else reason = "reading font files was not allowed";
    const c = measureCtx();
    fontSet.define(key, { fallback: true, reason, realWidth: c ? (text, size) => { setFont(c, r.css(size)); return c.measureText(text).width; } : null });
  }
  return notes;
}
