// Mood Design Studio — one line of text, with fractions optionally drawn stacked (AutoCAD's stacked fractions: 81½"
// shows a small 1 over a small 2 with a bar between). Used by the screen renderer and the plot engine (PDF), on any
// canvas-like context that has fillText, measureText, moveTo / lineTo / stroke.
import { STK_RE, tolBaselines } from "../core/dimformat.js";

/**
 * Set a canvas font string. The canvas drops a width keyword ("condensed") from its font string, so the width is set on
 * its own (ctx.fontStretch) where the browser has it; PdfCanvas reads it from the string.
 */
export function setFont(ctx, css) {
  ctx.font = css;
  if ("fontStretch" in ctx) {
    // the width keyword comes before the size ("350 condensed 12px ..."); a family name is never read as one
    const m = String(css).split(/[\d.]+px/)[0].match(/\b((?:ultra-|extra-|semi-)?(?:condensed|expanded))\b/);
    ctx.fontStretch = m ? m[1] : "normal";
  }
}

/** Cap height and descent as fractions of the font size when the context cannot tell (PdfCanvas, Helvetica). */
const CAP = 0.718, DESC = 0.207;
/** A stacked part is this much of the text height; the gap between the bar and each part. */
export const STACK_PART = 0.6, STACK_GAP = 0.08;

/**
 * The runs of a line: plain text and fractions. A whole number followed by a space and a fraction ("81 1/2") loses the
 * space, as AutoCAD writes it. Returns [{ s }] | [{ num, den }].
 */
export function stackRuns(line) {
  const out = [];
  let last = 0;
  for (const m of String(line).matchAll(/(\d+)\/(\d+)/g)) {
    let pre = line.slice(last, m.index);
    if (/\d $/.test(pre)) pre = pre.slice(0, -1);
    if (pre) out.push({ s: pre });
    out.push({ num: m[1], den: m[2] });
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push({ s: line.slice(last) });
  return out;
}

/**
 * Draw `line` at (x, y) with the context's current textAlign / textBaseline, font size `size` (device units) and font
 * `family`: a family list ("Arial, sans-serif") or a function px → canvas font string (weight, width, family). Without
 * stacking (or without a fraction in the line) this is exactly ctx.fillText. stack: true (1 over 2, a horizontal bar) or
 * { diag: true (1/2 drawn diagonally, AutoCAD's DIMFRAC 1), tfac: size of the fraction's numbers (DIMTFAC, 1 = as usual) }.
 */
/**
 * The runs of a dimension text line: plain text, fractions (when `fractions`), and tolerances kept between the private
 * stack characters (core/dimformat.js): { up, dn } stacked, { one } a single line at the tolerance height.
 */
export function textRuns(line, fractions) {
  const out = [], s = String(line);
  let last = 0;
  const plain = (t) => { if (!t) return; if (fractions) out.push(...stackRuns(t)); else out.push({ s: t }); };
  for (const m of s.matchAll(STK_RE)) {
    plain(s.slice(last, m.index));
    out.push(m[2] === undefined ? { one: m[1] } : { up: m[1], dn: m[2] });
    last = m.index + m[0].length;
  }
  plain(s.slice(last));
  return out;
}
/** Width of the part of a tolerance line before its decimal separator (for lining up the separators, DIMTALN 0). */
const beforeSep = (ctx, t) => { const i = String(t).search(/[.,]/); return ctx.measureText(i < 0 ? t : t.slice(0, i)).width; };

export function fillTextLine(ctx, line, x, y, size, family, stack = false, tol = null) {
  const hasTol = //.test(line);
  const runs = stack || hasTol ? textRuns(line, !!stack) : null;
  if (!runs || !runs.some((r) => r.num || r.up !== undefined || r.one !== undefined)) { ctx.fillText(hasTol ? line.replace(/[-]/g, "") : line, x, y); return; }
  const align = ctx.textAlign, base = ctx.textBaseline;
  const font = typeof family === "function" ? family : (px) => `${px}px ${family}`;
  const opt = typeof stack === "object" ? stack : {};
  const part = size * STACK_PART * (opt.tfac > 0 ? opt.tfac : 1), diag = !!opt.diag;
  setFont(ctx, font(size));
  const mz = ctx.measureText("0");
  // the baseline of the line from the anchor y (browser canvas: em box; PdfCanvas: cap height, as its fillText)
  const asc = Number.isFinite(mz.fontBoundingBoxAscent) ? mz.fontBoundingBoxAscent : CAP * size;
  const desc = Number.isFinite(mz.fontBoundingBoxDescent) ? mz.fontBoundingBoxDescent : DESC * size;
  const pdfLike = !Number.isFinite(mz.fontBoundingBoxAscent);
  const baseY = y + ({ top: asc, hanging: asc, middle: pdfLike ? asc / 2 : (asc - desc) / 2, bottom: -desc, ideographic: -desc }[base] ?? 0);
  // tolerances: at DIMTFAC × the size, lined up by DIMTOLJ (vertically) and DIMTALN (decimal separators or signs)
  const tp = size * (tol?.f > 0 ? tol.f : 1), tj = tol?.j ?? 1, bySep = (tol?.aln ?? 0) === 0;
  const tolLay = (r) => {
    setFont(ctx, font(tp));
    const wu = ctx.measureText(r.up).width, wd = ctx.measureText(r.dn).width;
    const pu = bySep ? beforeSep(ctx, r.up) : 0, pd = bySep ? beforeSep(ctx, r.dn) : 0, m = Math.max(pu, pd);
    return { ou: m - pu, od: m - pd, w: Math.max(m - pu + wu, m - pd + wd) };
  };
  const widths = runs.map((r) => {
    if (r.s !== undefined) { setFont(ctx, font(size)); return ctx.measureText(r.s).width; }
    if (r.one !== undefined) { setFont(ctx, font(tp)); return size * 0.06 + ctx.measureText(r.one).width; }
    if (r.up !== undefined) return size * 0.12 + tolLay(r).w;
    setFont(ctx, font(part));
    if (diag) return ctx.measureText(r.num).width + ctx.measureText(r.den).width + size * 0.3;
    return Math.max(ctx.measureText(r.num).width, ctx.measureText(r.den).width) + size * 0.1;
  });
  const total = widths.reduce((a, b) => a + b, 0);
  let cx = x - (align === "center" ? total / 2 : align === "right" || align === "end" ? total : 0);
  const mid = baseY - (CAP * size) / 2;              // the middle of the digits: the bar goes here
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  runs.forEach((r, i) => {
    const w = widths[i];
    if (r.s !== undefined) { setFont(ctx, font(size)); ctx.fillText(r.s, cx, baseY); }
    else if (r.one !== undefined || r.up !== undefined) {
      const b = tolBaselines(tp / size, tj, CAP);
      setFont(ctx, font(tp));
      if (r.one !== undefined) ctx.fillText(r.one, cx + size * 0.06, baseY + b.one * size);
      else {
        const L = tolLay(r);
        setFont(ctx, font(tp));
        ctx.fillText(r.up, cx + size * 0.12 + L.ou, baseY + b.up * size);
        ctx.fillText(r.dn, cx + size * 0.12 + L.od, baseY + b.dn * size);
      }
    } else {
      setFont(ctx, font(part));
      const nw = ctx.measureText(r.num).width, dw = ctx.measureText(r.den).width;
      if (diag) {
        // diagonal: the numerator up on the left, a slash, the denominator down on the right
        ctx.fillText(r.num, cx + size * 0.05, baseY - CAP * size + CAP * part);
        ctx.fillText(r.den, cx + nw + size * 0.25, baseY);
        const lw = ctx.lineWidth, ss = ctx.strokeStyle;
        ctx.lineWidth = Math.max(size * 0.05, 0.1); ctx.strokeStyle = ctx.fillStyle;
        ctx.beginPath(); ctx.moveTo(cx + nw + size * 0.05, baseY); ctx.lineTo(cx + nw + size * 0.25, baseY - CAP * size); ctx.stroke();
        ctx.lineWidth = lw; ctx.strokeStyle = ss;
        cx += w;
        return;
      }
      ctx.fillText(r.num, cx + (w - nw) / 2, mid - size * STACK_GAP);
      ctx.fillText(r.den, cx + (w - dw) / 2, mid + size * STACK_GAP + CAP * part);
      const lw = ctx.lineWidth, ss = ctx.strokeStyle;
      ctx.lineWidth = Math.max(size * 0.05, 0.1); ctx.strokeStyle = ctx.fillStyle;
      ctx.beginPath(); ctx.moveTo(cx + size * 0.03, mid); ctx.lineTo(cx + w - size * 0.03, mid); ctx.stroke();
      ctx.lineWidth = lw; ctx.strokeStyle = ss;
    }
    cx += w;
  });
  setFont(ctx, font(size)); ctx.textAlign = align; ctx.textBaseline = base;
}
