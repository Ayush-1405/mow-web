// Mood Design Studio — reads what a PDF needs from a TrueType / OpenType font file the computer already has: names,
// metrics, character widths, and whether the font's licence allows embedding (OS/2 fsType). Nothing here downloads or
// stores fonts; the PDF writer embeds a font only when embeddable() says yes.

const tag = (dv, o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));

/**
 * Parse a font file. Returns { kind: "truetype" | "cff" | "collection", tables, unitsPerEm, bbox, ascent, descent,
 * capHeight, italicAngle, fixedPitch, weight, fsType, variable, psName, family, advance(unicode) → font units | null }.
 * Throws on a file that is not a font.
 */
export function parseFont(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length < 12) throw new Error("not a font file");
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const magic = tag(dv, 0);
  if (magic === "ttcf") return { kind: "collection" };
  const ver = dv.getUint32(0);
  if (ver !== 0x00010000 && magic !== "OTTO" && magic !== "true") throw new Error("not a font file");
  const n = dv.getUint16(4);
  const tables = {};
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    if (o + 16 > u8.length) throw new Error("damaged font table directory");
    const off = dv.getUint32(o + 8), len = dv.getUint32(o + 12);
    if (off + len > u8.length) throw new Error("damaged font table");
    tables[tag(dv, o)] = { off, len };
  }
  for (const t of ["head", "hhea", "hmtx", "cmap", "maxp"]) if (!tables[t]) throw new Error(`font has no ${t} table`);
  const head = tables.head.off, hhea = tables.hhea.off;
  const unitsPerEm = dv.getUint16(head + 18);
  const bbox = [dv.getInt16(head + 36), dv.getInt16(head + 38), dv.getInt16(head + 40), dv.getInt16(head + 42)];
  let ascent = dv.getInt16(hhea + 4), descent = dv.getInt16(hhea + 6);
  const nHMetrics = dv.getUint16(hhea + 34);
  let fsType = 0, capHeight = Math.round(ascent * 0.7), weight = 400;
  if (tables["OS/2"]) {
    const os2 = tables["OS/2"].off, v = dv.getUint16(os2);
    weight = dv.getUint16(os2 + 4); fsType = dv.getUint16(os2 + 8);
    if (tables["OS/2"].len >= 74) { ascent = dv.getInt16(os2 + 68); descent = dv.getInt16(os2 + 70); }
    if (v >= 2 && tables["OS/2"].len >= 90) capHeight = dv.getInt16(os2 + 88);
  }
  let italicAngle = 0, fixedPitch = false;
  if (tables.post) { italicAngle = dv.getInt32(tables.post.off + 4) / 65536; fixedPitch = dv.getUint32(tables.post.off + 12) !== 0; }
  // character → glyph (Windows Unicode cmap: format 4, or format 12)
  const cmapOff = tables.cmap.off;
  let sub = null;
  for (let i = 0, nt = dv.getUint16(cmapOff + 2); i < nt; i++) {
    const p = dv.getUint16(cmapOff + 4 + i * 8), e = dv.getUint16(cmapOff + 6 + i * 8), off = cmapOff + dv.getUint32(cmapOff + 8 + i * 8);
    const fmt = dv.getUint16(off);
    if (p === 3 && e === 10 && fmt === 12) { sub = { fmt, off }; break; }
    if (p === 3 && e === 1 && fmt === 4) sub = { fmt, off };
    if (!sub && p === 0 && fmt === 4) sub = { fmt, off };
  }
  const glyph = (u) => {
    if (!sub) return 0;
    if (sub.fmt === 4) {
      const segX2 = dv.getUint16(sub.off + 6), ends = sub.off + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
      for (let i = 0; i < segX2 / 2; i++) {
        const end = dv.getUint16(ends + 2 * i);
        if (u > end) continue;
        const start = dv.getUint16(starts + 2 * i);
        if (u < start) return 0;
        const delta = dv.getInt16(deltas + 2 * i), ro = dv.getUint16(ranges + 2 * i);
        if (!ro) return (u + delta) & 0xffff;
        const g = dv.getUint16(ranges + 2 * i + ro + 2 * (u - start));
        return g ? (g + delta) & 0xffff : 0;
      }
      return 0;
    }
    const ng = dv.getUint32(sub.off + 12);
    for (let i = 0; i < ng; i++) {
      const o = sub.off + 16 + i * 12, s0 = dv.getUint32(o), s1 = dv.getUint32(o + 4);
      if (u >= s0 && u <= s1) return dv.getUint32(o + 8) + (u - s0);
    }
    return 0;
  };
  const hmtx = tables.hmtx.off;
  const advance = (u) => {
    const g = glyph(u);
    if (!g && u !== 32) return null;
    const i = Math.min(g, nHMetrics - 1);
    return dv.getUint16(hmtx + 4 * i);
  };
  const names = readNames(dv, tables.name);
  return {
    kind: tables.glyf ? "truetype" : tables["CFF "] || tables.CFF2 ? "cff" : "other", tables, unitsPerEm, bbox, ascent, descent, capHeight,
    italicAngle, fixedPitch, weight, fsType, variable: !!tables.fvar, psName: names[6] || "", family: names[1] || "", fullName: names[4] || "", advance,
  };
}

function readNames(dv, t) {
  const out = {};
  if (!t) return out;
  const base = t.off, count = dv.getUint16(base + 2), strOff = base + dv.getUint16(base + 4);
  for (let i = 0; i < count; i++) {
    const r = base + 6 + i * 12;
    const p = dv.getUint16(r), e = dv.getUint16(r + 2), lang = dv.getUint16(r + 4), id = dv.getUint16(r + 6), len = dv.getUint16(r + 8), off = dv.getUint16(r + 10);
    if (![1, 4, 6].includes(id) || out[id]) continue;
    let s = "";
    if (p === 3 && (e === 1 || e === 0) && (lang === 0x409 || !out[id])) for (let k = 0; k + 1 < len; k += 2) s += String.fromCharCode(dv.getUint16(strOff + off + k));
    else if (p === 1 && e === 0) for (let k = 0; k < len; k++) s += String.fromCharCode(dv.getUint8(strOff + off + k));
    if (s) out[id] = s;
  }
  return out;
}

/**
 * May this font be embedded in a PDF? The font maker's OS/2 fsType says: 0 installable, 4 print & preview, 8 editable
 * → yes; 2 restricted licence → no; bitmap-only (0x200) → no. A variable font (one file for many weights / widths) and a
 * collection are not embedded here: the PDF would show the wrong weight. Returns { ok, reason }.
 */
export function embeddable(info) {
  if (info.kind === "collection") return { ok: false, reason: "font collection file (.ttc)" };
  if (info.kind !== "truetype") return { ok: false, reason: "not a TrueType-outline font" };
  if (info.variable) return { ok: false, reason: "variable font (one file for many weights / widths)" };
  if ((info.fsType & 0x000f) === 0x0002) return { ok: false, reason: "the font's licence does not allow embedding" };
  if (info.fsType & 0x0200) return { ok: false, reason: "the font's licence allows only bitmap embedding" };
  return { ok: true, reason: "" };
}
