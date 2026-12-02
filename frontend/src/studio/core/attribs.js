// Mood Design Studio — the attributes of one block copy, as AutoCAD's Enhanced Attribute Editor (EATTEDIT) shows and changes them.
// A copy keeps its values in insert.attrs { TAG: value } and, when one of its attributes was changed apart from the block
// (Text Options, Properties), that attribute's own settings in insert.ao { TAG: { ... } }:
//   p, h, rot, hAlign, vAlign, style, wf    — in the block's own coordinates (they move, turn and scale with the copy)
//   layer, color, linetype, lineweight      — as on any object (null colour etc. = ByLayer)
// Only what differs from the attribute definition is kept, so redefining the block still changes the rest.
import * as G from "./geom.js";
import * as E from "./entities.js";

export const GEOM_KEYS = ["p", "h", "rot", "hAlign", "vAlign", "style", "wf"];
export const PROP_KEYS = ["layer", "color", "linetype", "lineweight"];
const H_ALIGNS = ["left", "center", "right"], V_ALIGNS = ["baseline", "bottom", "middle", "top"];

/** AutoCAD's justifications for attributes and single-line text (Aligned and Fit are not built). */
export const JUSTIFICATIONS = [
  ["Left", "left", "baseline"], ["Center", "center", "baseline"], ["Right", "right", "baseline"],
  ["Top left", "left", "top"], ["Top center", "center", "top"], ["Top right", "right", "top"],
  ["Middle left", "left", "middle"], ["Middle center", "center", "middle"], ["Middle right", "right", "middle"],
  ["Bottom left", "left", "bottom"], ["Bottom center", "center", "bottom"], ["Bottom right", "right", "bottom"],
];
export const justName = (hAlign = "left", vAlign = "baseline") =>
  (JUSTIFICATIONS.find(([, h, v]) => h === hAlign && v === vAlign) || JUSTIFICATIONS[0])[0];
export const justOf = (name) => { const j = JUSTIFICATIONS.find(([n]) => n === name) || JUSTIFICATIONS[0]; return { hAlign: j[1], vAlign: j[2] }; };

/** The inverse of an affine matrix (null when it cannot be turned round). */
export function mInvert(m) {
  const [a, b, c, d, e, f] = m, det = a * d - b * c;
  if (Math.abs(det) < 1e-12) return null;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/**
 * The same text with another justification, left where it is (AutoCAD keeps the text in place when its justification
 * changes in the attribute editor and in Properties): the new alignment point is that place on the text's box.
 */
export function reanchor(t, hAlign, vAlign) {
  const one = { ...t, type: "text", value: String(t.value || t.tag || " ") };
  const [bl, br, , tl] = E.textBox(one);
  const lines = E.textLines(one).length;
  const totalH = t.h + (lines - 1) * t.h * (t.ls > 0 ? t.ls : E.TEXT_LINE_SPACING);
  const fx = { left: 0, center: 0.5, right: 1 }[hAlign] ?? 0;
  const fy = vAlign === "top" ? 1 : vAlign === "middle" ? 0.5 : vAlign === "bottom" ? 0 : 1 - t.h / totalH;
  const p = G.add(bl, G.add(G.mul(G.sub(br, bl), fx), G.mul(G.sub(tl, bl), fy)));
  return { ...t, p, hAlign, vAlign };
}

const attdefsOf = (def) => (def?.ents || []).filter((k) => k.type === "attdef");
const near = (a, b) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b)) : a === b);
const samePt = (a, b) => !!a && !!b && near(a.x, b.x) && near(a.y, b.y);

/** An attribute definition with this copy's own settings, in the block's coordinates. */
export function localAttdef(insert, k) {
  const o = insert.ao?.[k.tag];
  if (!o) return k;
  const out = { ...k };
  for (const key of GEOM_KEYS) if (o[key] !== undefined) out[key] = o[key];
  return out;
}

/** One attribute of a copy as it is drawn: text in the drawing's coordinates, and its layer, colour, linetype and lineweight. */
export function attribWorld(insert, k, def = E.getBlock(insert.block)) {
  const M = E.insertMatrix(insert, def);
  const t = E.transform({ ...localAttdef(insert, k), type: "text", value: String(insert.attrs?.[k.tag] ?? k.value ?? "") || " " }, M);
  const o = insert.ao?.[k.tag] || {};
  return {
    tag: k.tag, prompt: k.prompt || k.tag, value: insert.attrs?.[k.tag] ?? k.value ?? "", hidden: !!k.hidden,
    p: t.p, h: t.h, rot: t.rot, hAlign: t.hAlign || "left", vAlign: t.vAlign || "baseline", style: t.style || "Standard", wf: t.wf || 1,
    layer: o.layer ?? insert.layer, color: o.color !== undefined ? o.color : insert.color ?? null,
    linetype: o.linetype !== undefined ? o.linetype : insert.linetype ?? null, lineweight: o.lineweight !== undefined ? o.lineweight : insert.lineweight ?? null,
  };
}

/** Every attribute of a copy, in the block's order (the Enhanced Attribute Editor's list). */
export function attribRows(insert) {
  const def = E.getBlock(insert.block);
  return attdefsOf(def).map((k) => attribWorld(insert, k, def));
}

/**
 * The copy with the editor's rows saved: values into attrs; text and property settings that differ from the definition into ao.
 * rows: the attribRows() list as changed by the editor (drawing coordinates).
 */
export function applyAttribRows(insert, rows) {
  const def = E.getBlock(insert.block);
  const inv = mInvert(E.insertMatrix(insert, def));
  if (!inv) return insert;
  const attrs = { ...(insert.attrs || {}) };
  const ao = {};
  for (const k of attdefsOf(def)) {
    const r = rows.find((x) => x.tag === k.tag);
    const old = insert.ao?.[k.tag];
    if (!r) { if (old) ao[k.tag] = old; continue; }
    attrs[k.tag] = String(r.value ?? "").slice(0, 1000);
    const o = ownSettings(insert, k, r, inv);
    if (o) ao[k.tag] = o;
  }
  const out = { ...insert, attrs };
  if (Object.keys(ao).length) out.ao = ao; else delete out.ao;
  return out;
}

/**
 * What one attribute of a copy has of its own: the settings of r (text in drawing coordinates with its style, width factor,
 * layer, colour, linetype, lineweight) that differ from the definition k as the copy places it. null when nothing differs.
 */
export function ownSettings(insert, k, r, inv = mInvert(E.insertMatrix(insert))) {
  if (!inv) return null;
  // the text in the block's coordinates (the inverse of how the copy places it)
  const local = E.transform({ type: "text", value: "x", p: r.p, h: r.h, rot: r.rot, hAlign: r.hAlign, vAlign: r.vAlign }, inv);
  const o = {};
  if (!samePt(local.p, k.p)) o.p = { x: local.p.x, y: local.p.y };
  if (!near(local.h, k.h)) o.h = local.h;
  const da = G.normAngle(local.rot - (k.rot || 0));
  if (da > 1e-6 && 2 * Math.PI - da > 1e-6) o.rot = G.normAngle(local.rot);
  if ((r.hAlign || "left") !== (k.hAlign || "left")) o.hAlign = r.hAlign;
  if ((r.vAlign || "baseline") !== (k.vAlign || "baseline")) o.vAlign = r.vAlign;
  if ((r.style || "Standard") !== (k.style || "Standard")) o.style = r.style;
  if (!near(r.wf || 1, k.wf || 1)) o.wf = r.wf;
  if (r.layer !== insert.layer) o.layer = r.layer;
  for (const key of ["color", "linetype", "lineweight"]) if ((r[key] ?? null) !== (insert[key] ?? null)) o[key] = r[key] ?? null;
  return Object.keys(o).length ? o : null;
}

/** Whether an insert's ao is well formed (checked by the entity's valid()). */
export function validAo(ao) {
  if (ao === undefined) return true;
  if (!ao || typeof ao !== "object" || Array.isArray(ao) || Object.keys(ao).length > 500) return false;
  const fin = (n) => typeof n === "number" && Number.isFinite(n);
  return Object.entries(ao).every(([tag, o]) => /^[^\s]{1,100}$/.test(tag) && o && typeof o === "object" && Object.entries(o).every(([k, v]) => {
    switch (k) {
      case "p": return v && fin(v.x) && fin(v.y);
      case "h": return fin(v) && v > 0;
      case "rot": return fin(v);
      case "wf": return fin(v) && v > 0 && v <= 100;
      case "hAlign": return H_ALIGNS.includes(v);
      case "vAlign": return V_ALIGNS.includes(v);
      case "style": case "layer": return typeof v === "string" && v.length > 0 && v.length <= 255;
      case "color": return v === null || /^#[0-9a-f]{6}$/i.test(v);
      case "linetype": return v === null || (typeof v === "string" && v.length <= 255);
      case "lineweight": return v === null || (fin(v) && v >= 0 && v <= 2.11);
      default: return false;
    }
  }));
}
