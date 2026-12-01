// Mood Design Studio — which installed font draws a text style, on screen and in plots. Fonts are never downloaded or
// bundled: the computer's own fonts are used. A font the computer does not have is drawn with a substitute (Arial, or
// Times New Roman for serif names) and reported, as AutoCAD substitutes missing fonts. AutoCAD SHX (single-stroke)
// fonts are drawn with Arial at the style's width factor.
import { isShx, splitFamily, STANDARD, styleOf } from "../core/textstyle.js";

export const SUBSTITUTE = "Arial", SERIF_SUBSTITUTE = "Times New Roman";
const SERIF_HINT = /times|roman|serif|dutch|georgia|garamond|cambria|bodoni|century schoolbook|bookman/i;
const GENERIC = (family) => (SERIF_HINT.test(family) ? "serif" : "sans-serif");

const avail = new Map();
let probe = null;
/**
 * Is this font family installed (and usable by the browser)? Measured: a test string in "family, X" differs from plain X
 * for at least one generic X when the family exists. Outside a browser (tests, workers without canvas) → true.
 */
export function fontAvailable(family) {
  const k = String(family || "").toLowerCase();
  if (!k) return false;
  if (avail.has(k)) return avail.get(k);
  let ok = true;
  try {
    if (!probe) probe = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(8, 8).getContext("2d") : null;
    if (probe) {
      const t = "mmmmmmmmmmlli1WQ@#%&wy";
      ok = ["monospace", "serif", "sans-serif"].some((b) => {
        probe.font = `72px ${b}`; const w0 = probe.measureText(t).width;
        probe.font = `72px "${String(family).replace(/"/g, "")}", ${b}`; return probe.measureText(t).width !== w0;
      });
    }
  } catch { ok = true; }
  avail.set(k, ok);
  return ok;
}
/** Tests: forget what was measured / pretend which fonts exist. */
export function setFontAvailability(map) { avail.clear(); for (const [k, v] of Object.entries(map || {})) avail.set(k.toLowerCase(), !!v); }

/**
 * How a style is drawn: { family, weight, stretch, italic, wf, oblique, missing (the font asked for, when substituted),
 * shx, css(px) → canvas font string }.
 */
export function resolveFont(style) {
  const s = style || STANDARD;
  let family = s.font, weight = s.bold ? 700 : 400, stretch = "normal", missing = null, shx = false;
  if (isShx(s.file) && (!s.font || s.font.toLowerCase() === String(s.file).toLowerCase().replace(/\.shx$/i, ""))) { family = SUBSTITUTE; shx = true; }
  else if (!fontAvailable(family)) {
    const sp = splitFamily(family);
    if (sp && fontAvailable(sp.family)) { family = sp.family; weight = s.bold ? Math.max(700, sp.weight) : sp.weight; stretch = sp.stretch; }
    else { missing = s.font; family = SERIF_HINT.test(s.font) ? SERIF_SUBSTITUTE : SUBSTITUTE; }
  }
  const generic = GENERIC(family);
  const css = (px) => `${s.italic ? "italic " : ""}${weight} ${stretch !== "normal" ? `${stretch} ` : ""}${px}px "${family.replace(/"/g, "")}", ${generic}`;
  return { family, weight, stretch, italic: !!s.italic, wf: s.wf > 0 ? s.wf : 1, oblique: s.oblique || 0, missing, shx, css };
}

/** Resolved fonts of a drawing's styles, cached per style object (styles are replaced, never changed in place). */
const cache = new WeakMap();
export function fontFor(styles, name) {
  const st = styleOf(styles, name);
  let r = cache.get(st);
  if (!r) { r = resolveFont(st); cache.set(st, r); }
  return r;
}

/** Fonts of a drawing that this computer does not have: [{ font, substitute, styles: [names] }]. */
export function missingFonts(styles) {
  const m = new Map();
  for (const st of styles || []) {
    const r = resolveFont(st);
    if (!r.missing) continue;
    if (!m.has(r.missing)) m.set(r.missing, { font: r.missing, substitute: r.family, styles: [] });
    m.get(r.missing).styles.push(st.name);
  }
  return [...m.values()];
}
