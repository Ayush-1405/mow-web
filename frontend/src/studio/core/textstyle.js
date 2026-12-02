// Mood Design Studio — text styles (AutoCAD's STYLE): a named font with width factor, oblique angle and optional fixed
// height. Texts, notes, attributes and dimensions refer to a style by name; the drawing keeps the list in
// doc.textStyles and the current one in doc.settings.textStyle.
//
// style = { name, font: family name ("Arial", "Bahnschrift SemiLight Condensed", "SSParis"), file: AutoCAD's font file
//           ("arial.ttf", "romans.shx" or ""), bold, italic, wf: width factor, oblique: radians, h: fixed height mm (0 = none) }
// The font itself is whatever the computer has installed (nothing is downloaded or bundled); a missing font is drawn with
// a substitute and reported, as AutoCAD does (see render/fonts.js).

export const MAX_TEXT_STYLES = 512;
export const STANDARD = Object.freeze({ name: "Standard", font: "Arial", file: "arial.ttf", bold: false, italic: false, wf: 1, oblique: 0, h: 0 });

/** AutoCAD font files → family names (when a style gives only the file). Bold / italic files set the flags. */
const FILES = {
  arial: ["Arial"], arialbd: ["Arial", 1], ariali: ["Arial", 0, 1], arialbi: ["Arial", 1, 1], arialn: ["Arial Narrow"], arialnb: ["Arial Narrow", 1],
  arialuni: ["Arial Unicode MS"], arlrdbd: ["Arial Rounded MT Bold"], times: ["Times New Roman"], timesbd: ["Times New Roman", 1],
  timesi: ["Times New Roman", 0, 1], timesbi: ["Times New Roman", 1, 1], cour: ["Courier New"], courbd: ["Courier New", 1],
  gothic: ["Century Gothic"], gothicb: ["Century Gothic", 1], gothici: ["Century Gothic", 0, 1], gothicbi: ["Century Gothic", 1, 1],
  candara: ["Candara"], candarab: ["Candara", 1], candarai: ["Candara", 0, 1], candaraz: ["Candara", 1, 1], verdana: ["Verdana"],
  verdanab: ["Verdana", 1], trebuc: ["Trebuchet MS"], trebucbd: ["Trebuchet MS", 1], trebucit: ["Trebuchet MS", 0, 1], tahoma: ["Tahoma"],
  calibri: ["Calibri"], cambria: ["Cambria"], segoeui: ["Segoe UI"], bahnschrift: ["Bahnschrift"], symbol: ["Symbol"],
  swiss: ["Swis721 BT"], swissb: ["Swis721 BT", 1], swissc: ["Swis721 Cn BT"], swisscb: ["Swis721 Cn BT", 1], swisscl: ["Swis721 LtCn BT"],
  swissl: ["Swis721 Lt BT"], swisse: ["Swis721 Ex BT"], swissk: ["Swis721 Blk BT"], bgothl: ["BankGothic Lt BT"], bgothm: ["BankGothic Md BT"],
  dutch: ["Dutch801 Rm BT"], dutcheb: ["Dutch801 XBd BT"], vinet: ["Vineta BT"], sanss___: ["SansSerif"], isocpeur: ["ISOCPEUR"],
};

/** Is this an AutoCAD SHX (single-stroke) font file? The Studio shows those with a TrueType substitute. */
export const isShx = (file) => /\.shx$/i.test(String(file || "").trim()) || /^(txt|simplex|romans|romand|romant|monotxt|complex|italic|isocp|gothice|gothicg|gothici|gdt|ltypeshp)$/i.test(String(file || "").trim());

/** Family (and bold / italic) from AutoCAD's style data: the family stored in the style wins, else the font file. */
export function familyOf({ family = "", file = "", flags = 0 } = {}) {
  const fam = String(family || "").trim();
  // a family stored as a bare number ("48") is not a font name: the file decides
  if (fam && !/^\d+$/.test(fam)) return { font: fam, bold: !!(flags & 0x02000000), italic: !!(flags & 0x01000000) };
  const base = String(file || "").split(/[\\/]/).pop().replace(/\.(ttf|ttc|otf|shx)$/i, "").toLowerCase();
  if (!base) return { font: STANDARD.font, bold: false, italic: false, unknown: true };
  if (isShx(file)) return { font: base, bold: false, italic: false, shx: true };
  const k = FILES[base];
  if (k) return { font: k[0], bold: !!k[1], italic: !!k[2] };
  return { font: base, bold: false, italic: false };
}

/** A Studio text style from an AutoCAD STYLE (DWG or DXF reader output, oblique in radians, lengths in mm). */
export function styleFromAcad(s, mm = 1) {
  const f = familyOf({ family: s.family, file: s.font, flags: s.flags || 0 });
  return clean({ name: s.name, font: f.font, file: String(s.font || "").split(/[\\/]/).pop(), bold: f.bold, italic: f.italic,
    wf: s.wf > 0 ? s.wf : 1, oblique: Number.isFinite(s.oblique) ? s.oblique : 0, h: s.h > 0 ? s.h * mm : 0 });
}

const fin = (x) => typeof x === "number" && Number.isFinite(x);
export function validTextStyle(s) {
  return !!s && typeof s.name === "string" && s.name.trim().length > 0 && s.name.length <= 255 && typeof s.font === "string" && s.font.trim().length > 0
    && s.font.length <= 128 && (s.file === undefined || (typeof s.file === "string" && s.file.length <= 260)) && fin(s.wf) && s.wf > 0 && s.wf <= 100
    && fin(s.oblique) && Math.abs(s.oblique) <= (85 * Math.PI) / 180 && fin(s.h) && s.h >= 0 && typeof s.bold === "boolean" && typeof s.italic === "boolean";
}
/** A style with every field present and in range (unknown fields dropped). */
export function clean(s) {
  return {
    name: String(s.name ?? "").trim().slice(0, 255) || "Standard", font: String(s.font ?? "").trim().slice(0, 128) || STANDARD.font,
    file: String(s.file ?? "").slice(0, 260), bold: !!s.bold, italic: !!s.italic,
    wf: fin(s.wf) && s.wf > 0 ? Math.min(100, s.wf) : 1, oblique: fin(s.oblique) ? Math.max(-1.48, Math.min(1.48, s.oblique)) : 0, h: fin(s.h) && s.h > 0 ? s.h : 0,
  };
}
/** The drawing's style list, repaired: always a Standard style, names unique (any letter case), at most MAX_TEXT_STYLES. */
export function sanitizeTextStyles(list) {
  const out = [], seen = new Set();
  for (const s of Array.isArray(list) ? list : []) {
    if (!s || typeof s !== "object") continue;
    const c = clean(s);
    const k = c.name.toUpperCase();
    if (seen.has(k) || out.length >= MAX_TEXT_STYLES) continue;
    seen.add(k); out.push(c);
  }
  if (!seen.has("STANDARD")) out.unshift({ ...STANDARD });
  return out;
}
/** The style an object uses (by name, any letter case), else Standard. */
export function styleOf(styles, name) {
  if (name) { const k = String(name).toUpperCase(); const s = styles?.find((x) => x.name.toUpperCase() === k); if (s) return s; }
  return styles?.find((x) => x.name.toUpperCase() === "STANDARD") || STANDARD;
}

// ---- family names with weight / width words ("Bahnschrift SemiLight Condensed" is family Bahnschrift, weight 350, condensed)
const WEIGHTS = [["extralight", 200], ["ultralight", 200], ["semilight", 350], ["demilight", 350], ["semibold", 600], ["demibold", 600],
  ["extrabold", 800], ["ultrabold", 800], ["thin", 100], ["hairline", 100], ["light", 300], ["regular", 400], ["normal", 400], ["book", 400],
  ["medium", 500], ["bold", 700], ["black", 900], ["heavy", 900]];
const STRETCHES = [["ultracondensed", "ultra-condensed"], ["extracondensed", "extra-condensed"], ["semicondensed", "semi-condensed"],
  ["condensed", "condensed"], ["semiexpanded", "semi-expanded"], ["extraexpanded", "extra-expanded"], ["ultraexpanded", "ultra-expanded"], ["expanded", "expanded"]];
/**
 * Split trailing weight / width words off a family name. Returns { family, weight, stretch } or null when there are none.
 * "Bahnschrift SemiLight Condensed" → { family: "Bahnschrift", weight: 350, stretch: "condensed" }.
 */
export function splitFamily(name) {
  const words = String(name || "").trim().split(/\s+/);
  let weight = null, stretch = null;
  while (words.length > 1) {
    const w = words[words.length - 1].toLowerCase().replace(/-/g, "");
    const st = STRETCHES.find(([k]) => k === w), wt = WEIGHTS.find(([k]) => k === w);
    if (st && !stretch) { stretch = st[1]; words.pop(); continue; }
    if (wt && weight === null) { weight = wt[1]; words.pop(); continue; }
    break;
  }
  return weight === null && !stretch ? null : { family: words.join(" "), weight: weight ?? 400, stretch: stretch ?? "normal" };
}

// ---- editing a drawing's styles (each change is one undo step)
const same = (a, b) => String(a || "STANDARD").toUpperCase() === String(b || "STANDARD").toUpperCase();
const STYLED = ["text", "attdef", "leader", "dim"];

/** How many objects (blocks included) and settings use a style. */
export function styleUse(doc, name) {
  let n = 0;
  for (const id of doc.order || []) { const e = doc.entities[id]; if (e && STYLED.includes(e.type) && same(e.style, name)) n++; }
  for (const b of Object.values(doc.blocks || {})) for (const e of b?.ents || []) if (STYLED.includes(e.type) && same(e.style, name)) n++;   // an undone block leaves null
  const s = doc.settings || {};
  // the current settings, and the saved dimension styles (Dimension Style Manager) that write their text in it
  const settings = [s.textStyle, s.leaderTextStyle, s.dimStyle?.textStyle, ...(Array.isArray(doc.dimStyles) ? doc.dimStyles.map((d) => d?.textStyle) : [])]
    .filter((x) => x && same(x, name)).length;
  return { objects: n, settings };
}

/**
 * Add or change a style (oldName = null adds). A new name must not be taken (any letter case); Standard keeps its name.
 * Renaming updates every object, block and setting that used the old name. Returns an error message or null.
 */
export function saveTextStyle(drawing, oldName, style) {
  const doc = drawing.doc;
  const st = clean(style);
  if (!validTextStyle(st)) return "Give the style a name and a font; width factor above 0; oblique angle within ±85°.";
  const list = sanitizeTextStyles(doc.textStyles);
  const at = oldName ? list.findIndex((s) => same(s.name, oldName)) : -1;
  if (oldName && at < 0) return `There is no style "${oldName}".`;
  if (list.some((s, i) => i !== at && same(s.name, st.name))) return `A style named "${st.name}" already exists.`;
  if (oldName && same(oldName, "Standard") && !same(st.name, "Standard")) return "The Standard style cannot be renamed.";
  if (!oldName && list.length >= MAX_TEXT_STYLES) return `A drawing can hold up to ${MAX_TEXT_STYLES} text styles.`;
  const renamed = oldName && oldName !== st.name;
  drawing.transact(oldName ? (renamed ? "Rename text style" : "Text style") : "New text style", (tx) => {
    const next = [...list];
    if (at >= 0) next[at] = st; else next.push(st);
    tx.set("textStyles", next);
    if (!renamed) return;
    const to = same(st.name, "Standard") ? undefined : st.name;
    const re = (e) => { const { style: _s, ...rest } = e; return to ? { ...rest, style: to } : rest; };
    for (const id of doc.order) { const e = doc.entities[id]; if (e && STYLED.includes(e.type) && e.style && same(e.style, oldName)) tx.update(re(e)); }
    for (const [id, b] of Object.entries(doc.blocks || {})) {
      if (!b?.ents?.some((e) => STYLED.includes(e.type) && e.style && same(e.style, oldName))) continue;
      tx.set(`blocks.${id}`, { ...b, ents: b.ents.map((e) => (STYLED.includes(e.type) && e.style && same(e.style, oldName) ? re(e) : e)) });
    }
    const s = doc.settings;
    if (s.textStyle && same(s.textStyle, oldName)) tx.set("settings.textStyle", st.name);
    if (s.leaderTextStyle && same(s.leaderTextStyle, oldName)) tx.set("settings.leaderTextStyle", st.name);
    if (s.dimStyle?.textStyle && same(s.dimStyle.textStyle, oldName)) tx.set("settings.dimStyle", { ...s.dimStyle, textStyle: st.name });
    if (Array.isArray(doc.dimStyles) && doc.dimStyles.some((d) => d?.textStyle && same(d.textStyle, oldName))) {
      tx.set("dimStyles", doc.dimStyles.map((d) => (d?.textStyle && same(d.textStyle, oldName) ? { ...d, textStyle: st.name } : d)));
    }
  });
  return null;
}

/** Delete a style nothing uses (never Standard). Returns an error message or null. */
export function deleteTextStyle(drawing, name) {
  if (same(name, "Standard")) return "The Standard style cannot be deleted.";
  const u = styleUse(drawing.doc, name);
  if (u.objects || u.settings) return `"${name}" is in use (${u.objects} object${u.objects === 1 ? "" : "s"}${u.settings ? ", and as a current style" : ""}).`;
  const list = sanitizeTextStyles(drawing.doc.textStyles);
  if (!list.some((s) => same(s.name, name))) return `There is no style "${name}".`;
  drawing.transact("Delete text style", (tx) => tx.set("textStyles", list.filter((s) => !same(s.name, name))));
  return null;
}

/** The style for new text (TEXT / MTEXT), notes (LEADER) or dimensions. which: "text" | "leader" | "dim". */
export function setCurrentTextStyle(drawing, name, which = "text") {
  const st = styleOf(drawing.doc.textStyles, name);
  if (!same(st.name, name)) return `There is no style "${name}".`;
  drawing.transact("Current text style", (tx) => {
    if (which === "dim") tx.set("settings.dimStyle", { ...(drawing.doc.settings.dimStyle || {}), textStyle: st.name });
    else tx.set(which === "leader" ? "settings.leaderTextStyle" : "settings.textStyle", st.name);
  });
  return null;
}

/** Properties a new text / note gets from the current style: { style?, h? (the style's fixed height) }. */
export function newTextProps(doc, which = "text") {
  const name = which === "leader" ? doc.settings?.leaderTextStyle || doc.settings?.textStyle : which === "dim" ? doc.settings?.dimStyle?.textStyle : doc.settings?.textStyle;
  const st = styleOf(doc.textStyles, name);
  return { ...(same(st.name, "Standard") ? {} : { style: st.name }), ...(st.h > 0 ? { h: st.h } : {}) };
}
