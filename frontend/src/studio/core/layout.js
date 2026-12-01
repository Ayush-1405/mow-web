// Mood Design Studio — paper layouts (AutoCAD's paper space): sheets, viewports at true scale, title block.
//
// A layout is stored in doc.layouts (changed only through Drawing.transact → tx.set("layouts", …), so every change is undoable):
//   { id, name, paper: "A3", orient: "landscape" | "portrait", style: "mono" | "color", margin (mm),
//     titleBlock: { show, fields: { company, project, client, title, drawingNo, date, drawnBy, checkedBy, revision, sheet } },
//     viewports: [{ id, x, y, w, h (paper mm, origin = bottom-left corner of the sheet, y up), cx, cy (model point at the
//                   viewport centre, mm), scale (model mm per paper mm: 50 = 1:50), border (plot the frame) }] }
// Paper space is in millimetres whatever the drawing units. A viewport shows model space at exactly 1/scale:
// 5000 mm of model at 1:50 is 100 mm on the sheet.

export const PAPER_SIZES = {
  A4: { w: 210, h: 297, label: "ISO A4 (210 × 297 mm)" },
  A3: { w: 297, h: 420, label: "ISO A3 (297 × 420 mm)" },
  A2: { w: 420, h: 594, label: "ISO A2 (420 × 594 mm)" },
  A1: { w: 594, h: 841, label: "ISO A1 (594 × 841 mm)" },
  A0: { w: 841, h: 1189, label: "ISO A0 (841 × 1189 mm)" },
  LETTER: { w: 215.9, h: 279.4, label: "ANSI A / Letter (8.5 × 11 in)" },
  TABLOID: { w: 279.4, h: 431.8, label: "ANSI B / Tabloid (11 × 17 in)" },
  ARCH_C: { w: 457.2, h: 609.6, label: "ARCH C (18 × 24 in)" },
  ARCH_D: { w: 609.6, h: 914.4, label: "ARCH D (24 × 36 in)" },
};
export const METRIC_SCALES = [1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 500, 1000, 2000, 5000];
// architectural scales: x" = 1'-0"  ->  model mm per paper mm = 12 / x
export const IMPERIAL_SCALES = [
  [1.5, "1-1/2\" = 1'-0\""], [1, "1\" = 1'-0\""], [0.75, "3/4\" = 1'-0\""], [0.5, "1/2\" = 1'-0\""], [0.375, "3/8\" = 1'-0\""],
  [0.25, "1/4\" = 1'-0\""], [0.1875, "3/16\" = 1'-0\""], [0.125, "1/8\" = 1'-0\""], [0.0625, "1/16\" = 1'-0\""], [1 / 32, "1/32\" = 1'-0\""],
].map(([inch, label]) => ({ scale: 12 / inch, label }));

export const TITLE_FIELDS = [
  ["company", "Company"], ["project", "Project"], ["client", "Client"], ["title", "Drawing title"], ["drawingNo", "Drawing no."],
  ["date", "Date"], ["drawnBy", "Drawn by"], ["checkedBy", "Checked by"], ["revision", "Revision"], ["sheet", "Sheet"],
];
export const TITLE_BLOCK = { w: 180, h: 40 };   // mm, bottom-right inside the border
export const MAX_LAYOUTS = 64, MAX_VIEWPORTS = 16;
const MIN_VP = 5;                               // mm

/** Label of a scale (model mm per paper mm), e.g. 50 -> "1:50", 48 -> 1/4" = 1'-0" for imperial drawings. */
export function scaleLabel(scale, imperial = false) {
  if (imperial) { const s = IMPERIAL_SCALES.find((x) => Math.abs(x.scale - scale) < 1e-9); if (s) return s.label; }
  if (scale >= 1) return `1:${trim(scale)}`;
  return `${trim(1 / scale)}:1`;
}
const trim = (x) => String(Math.round(x * 1e4) / 1e4);
/** Read "1:50", "50", "1/4\"=1'-0\"", "2:1". Returns model mm per paper mm, or null. */
export function parseScale(text) {
  const t = String(text || "").trim().replace(/\s+/g, "");
  let m = t.match(/^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/);
  if (m && +m[1] > 0 && +m[2] > 0) return +m[2] / +m[1];
  m = t.match(/^(\d+(?:\.\d+)?)$/);
  if (m && +m[1] > 0) return +m[1];
  m = t.match(/^(?:(\d+)-)?(\d+)(?:\/(\d+))?"=1'(?:-0")?$/);
  if (m) { const inch = (m[1] ? +m[1] : 0) + (m[3] ? +m[2] / +m[3] : +m[2]); if (inch > 0) return 12 / inch; }
  return null;
}
export const isImperial = (units) => units?.format === "ftin" || units?.format === "in" || units?.format === "ft";

export function paperSize(layout) {
  const p = PAPER_SIZES[layout.paper] || PAPER_SIZES.A3;
  const land = layout.orient !== "portrait";
  return { w: land ? Math.max(p.w, p.h) : Math.min(p.w, p.h), h: land ? Math.min(p.w, p.h) : Math.max(p.w, p.h) };
}
/** The border (drawn frame) of the sheet. */
export function borderRect(layout) {
  const { w, h } = paperSize(layout), m = clampNum(layout.margin, 0, Math.min(w, h) / 4, 10);
  return { x: m, y: m, w: w - 2 * m, h: h - 2 * m };
}
export function titleBlockRect(layout) {
  if (!layout.titleBlock?.show) return null;
  const b = borderRect(layout), w = Math.min(TITLE_BLOCK.w, b.w), h = Math.min(TITLE_BLOCK.h, b.h / 3);
  return { x: b.x + b.w - w, y: b.y, w, h };
}
/** Area free for viewports: inside the border, above the title block. */
export function drawingArea(layout) {
  const b = borderRect(layout), t = titleBlockRect(layout), gap = 5;
  const y0 = t ? t.y + t.h + gap : b.y + gap;
  return { x: b.x + gap, y: y0, w: b.w - 2 * gap, h: b.y + b.h - gap - y0 };
}
const clampNum = (v, lo, hi, dflt) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);

/** Smallest standard scale at which the model box fits in the viewport (largest drawing that still fits). */
export function bestScale(box, vp, units) {
  if (!box || !Number.isFinite(box.minX)) return isImperial(units) ? 48 : 50;
  const need = Math.max((box.maxX - box.minX) / (vp.w * 0.95), (box.maxY - box.minY) / (vp.h * 0.95), 1e-9);
  const list = isImperial(units) ? IMPERIAL_SCALES.map((s) => s.scale).sort((a, b) => a - b) : METRIC_SCALES;
  for (const s of list) if (s >= need) return s;
  return Math.ceil(need);
}
/** Model rectangle seen through a viewport. */
export function viewportModelRect(vp) {
  const hw = (vp.w * vp.scale) / 2, hh = (vp.h * vp.scale) / 2;
  return { minX: vp.cx - hw, minY: vp.cy - hh, maxX: vp.cx + hw, maxY: vp.cy + hh };
}
/** Model point -> paper point through a viewport. */
export const modelToPaper = (vp, p) => ({ x: vp.x + vp.w / 2 + (p.x - vp.cx) / vp.scale, y: vp.y + vp.h / 2 + (p.y - vp.cy) / vp.scale });
export const paperToModel = (vp, p) => ({ x: vp.cx + (p.x - vp.x - vp.w / 2) * vp.scale, y: vp.cy + (p.y - vp.y - vp.h / 2) * vp.scale });

export function nextId(list, prefix) {
  let n = 1;
  const used = new Set(list.map((x) => x.id));
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}
export function nextLayoutName(layouts) {
  let n = layouts.length + 1;
  while (layouts.some((l) => l.name.toLowerCase() === `layout${n}`)) n++;
  return `Layout${n}`;
}

/** A viewport filling `area`, centred on the drawing, at the best standard scale. */
export function fitViewport(area, extents, units, id = "V1") {
  const vp = { id, x: area.x, y: area.y, w: area.w, h: area.h, cx: 0, cy: 0, scale: 50, border: true };
  vp.scale = bestScale(extents, vp, units);
  if (extents && Number.isFinite(extents.minX)) { vp.cx = (extents.minX + extents.maxX) / 2; vp.cy = (extents.minY + extents.maxY) / 2; }
  return vp;
}

/** A new layout (A3 landscape, title block, one viewport showing the whole drawing at a standard scale). */
export function newLayout(layouts, { extents = null, units = null, name, fields = {}, paper, orient } = {}) {
  const imperial = isImperial(units);
  const lo = {
    id: nextId(layouts, "LO"), name: name || nextLayoutName(layouts), paper: paper || (imperial ? "TABLOID" : "A3"), orient: orient || "landscape",
    style: "mono", margin: 10,
    titleBlock: { show: true, fields: Object.fromEntries(TITLE_FIELDS.map(([k]) => [k, String(fields[k] ?? "")])) },
    viewports: [],
  };
  lo.viewports.push(fitViewport(drawingArea(lo), extents, units));
  return lo;
}

/** Check and repair stored layouts (bad values are corrected, never left to break the plot). Returns a new array. */
export function sanitizeLayouts(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [], names = new Set();
  for (const l of raw.slice(0, MAX_LAYOUTS)) {
    if (!l || typeof l !== "object") continue;
    let name = String(l.name || "").trim().slice(0, 255) || nextLayoutName(out);
    while (names.has(name.toLowerCase())) name += " (2)";
    names.add(name.toLowerCase());
    const lo = {
      id: typeof l.id === "string" && l.id && !out.some((o) => o.id === l.id) ? l.id : nextId(out, "LO"),
      name, paper: PAPER_SIZES[l.paper] ? l.paper : "A3", orient: l.orient === "portrait" ? "portrait" : "landscape",
      style: l.style === "color" ? "color" : "mono", margin: clampNum(l.margin, 0, 50, 10),
      titleBlock: { show: l.titleBlock?.show !== false, fields: Object.fromEntries(TITLE_FIELDS.map(([k]) => [k, String(l.titleBlock?.fields?.[k] ?? "").slice(0, 200)])) },
      viewports: [],
    };
    const { w, h } = paperSize(lo);
    for (const v of Array.isArray(l.viewports) ? l.viewports.slice(0, MAX_VIEWPORTS) : []) {
      if (!v || ![v.x, v.y, v.w, v.h, v.cx, v.cy, v.scale].every(Number.isFinite) || !(v.scale > 0) || v.w < MIN_VP || v.h < MIN_VP) continue;
      lo.viewports.push({ id: typeof v.id === "string" && v.id && !lo.viewports.some((o) => o.id === v.id) ? v.id : nextId(lo.viewports, "V"),
        x: clampNum(v.x, -w, 2 * w, 0), y: clampNum(v.y, -h, 2 * h, 0), w: clampNum(v.w, MIN_VP, 2 * w, MIN_VP), h: clampNum(v.h, MIN_VP, 2 * h, MIN_VP),
        cx: v.cx, cy: v.cy, scale: v.scale, border: v.border !== false });
    }
    out.push(lo);
  }
  return out;
}

/** The checks a viewport change must pass (returns an error message or null). */
export function viewportError(v) {
  if (![v.x, v.y, v.w, v.h, v.cx, v.cy, v.scale].every(Number.isFinite)) return "Every viewport value must be a number.";
  if (!(v.scale > 0)) return "The scale must be greater than zero.";
  if (v.w < MIN_VP || v.h < MIN_VP) return `A viewport must be at least ${MIN_VP} mm wide and high.`;
  return null;
}

/** Text shown in the title block's scale cell: the viewports' scales. */
export function layoutScaleText(layout, units) {
  const s = [...new Set(layout.viewports.map((v) => scaleLabel(v.scale, isImperial(units))))];
  return s.length ? s.join(", ") : "—";
}
