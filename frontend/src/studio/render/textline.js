// Mood Design Studio — one line of text, with fractions optionally drawn stacked (AutoCAD's stacked fractions: 81½"
// shows a small 1 over a small 2 with a bar between). Used by the screen renderer and the plot engine (PDF), on any
// canvas-like context that has fillText, measureText, moveTo / lineTo / stroke.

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
export function fillTextLine(ctx, line, x, y, size, family, stack = false) {
  const runs = stack ? stackRuns(line) : null;
  if (!runs || !runs.some((r) => r.num)) { ctx.fillText(line, x, y); return; }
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
  const widths = runs.map((r) => {
    if (r.s !== undefined) { setFont(ctx, font(size)); return ctx.measureText(r.s).width; }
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
    else {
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
