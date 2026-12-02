// Mood Design Studio — editing text in place (TEXTEDIT, or a double-click): what can be edited on an object, and how the edit
// is applied. The command (commands.js) and the in-place editor (screens/studio/textedit.jsx) use these pure functions.
import * as E from "./entities.js";
import * as TB from "./table.js";

/** MText justifications, as AutoCAD names them (top-left … bottom-right). */
export const JUSTIFY = ["TL", "TC", "TR", "ML", "MC", "MR", "BL", "BC", "BR"];
const HA = { L: "left", C: "center", R: "right" }, VA = { T: "top", M: "middle", B: "bottom" };
export const justifyOf = (e) => `${e.vAlign === "top" ? "T" : e.vAlign === "middle" ? "M" : "B"}${e.hAlign === "center" ? "C" : e.hAlign === "right" ? "R" : "L"}`;
/** Symbols the Text Editor tab inserts (AutoCAD's Symbol menu: degree, plus/minus, diameter …). */
export const SYMBOLS = [["Degree", "°"], ["Plus/Minus", "±"], ["Diameter", "Ø"], ["Almost equal", "≈"], ["Square", "²"], ["Cubed", "³"], ["Centre line", "℄"], ["Not equal", "≠"]];
export const TEXTEDIT_TYPES = ["text", "dim", "leader", "table"];
const MAX = { text: 10000, dim: 200, leader: 2000 };

/**
 * What TEXTEDIT edits on an object: { kind: "text" | "mtext" | "dim" | "leader" | "cell", value, multiline, measure?, cell? }
 * or { error }. `point` picks the cell of a table; `units` formats a dimension's measured value.
 */
export function editTarget(e, { point = null, units } = {}) {
  switch (e?.type) {
    case "text": return e.width > 0 ? { kind: "mtext", value: e.value, multiline: true } : { kind: "text", value: e.value, multiline: false };
    case "dim": {
      const g = E.dimGeometry(e, units);
      return { kind: "dim", value: e.text ? e.text : g.measure, measure: g.measure, multiline: false };
    }
    case "leader": return { kind: "leader", value: e.text || "", multiline: true };
    case "table": {
      const cell = point ? E.tableCellAt(e, point) : null;
      if (!cell) return { error: "Double-click inside a cell of the table to edit it." };
      return { kind: "cell", cell, value: e.cells[cell.r][cell.c], multiline: true };
    }
    default: return { error: "TEXTEDIT edits text, multiline text, dimension text, leader notes and table cells." };
  }
}

/**
 * Apply an edit: the new `value` and, for multiline text and notes, the Text Editor tab's `props`
 * ({ style, h, justify, width, wf }, each optional). Returns { entity } (the changed object), { remove: true } (text emptied:
 * the object goes, as an emptied MText does in AutoCAD) or { error }.
 */
export function applyEdit(e, target, value, props = {}) {
  const v = String(value ?? "").replace(/\r\n?/g, "\n");
  const style = (out) => {
    if (props.style !== undefined) { if (props.style && props.style.toUpperCase() !== "STANDARD") out.style = props.style; else delete out.style; }
    if (props.h !== undefined) { if (!(props.h > 0)) return "The text height must be greater than zero."; out.h = props.h; }
    return null;
  };
  switch (target.kind) {
    case "text": case "mtext": {
      if (!v.trim()) return { remove: true };
      if (v.length > MAX.text) return { error: `Text can hold up to ${MAX.text} characters.` };
      const out = { ...e, value: target.kind === "text" ? v.replace(/\n+/g, " ") : v };
      const err = style(out);
      if (err) return { error: err };
      if (props.justify !== undefined) {
        if (!JUSTIFY.includes(props.justify)) return { error: `Use one of ${JUSTIFY.join(", ")}.` };
        out.vAlign = VA[props.justify[0]]; out.hAlign = HA[props.justify[1]];
      }
      if (props.width !== undefined && target.kind === "mtext") { if (!(props.width > 0)) return { error: "The width must be greater than zero." }; out.width = props.width; }
      if (props.wf !== undefined) { if (!(props.wf > 0)) return { error: "The width factor must be greater than zero." }; if (props.wf === 1) delete out.wf; else out.wf = props.wf; }
      return { entity: out };
    }
    case "dim": {
      const t = v.replace(/\n+/g, " ").trim();
      const out = { ...e };
      // empty, <> or the measured value itself: the dimension shows its measurement again (no override)
      if (!t || t === "<>" || t === target.measure) delete out.text;
      else { if (t.length > MAX.dim) return { error: `Dimension text can hold up to ${MAX.dim} characters.` }; out.text = t; }
      return { entity: out };
    }
    case "leader": {
      if (v.length > MAX.leader) return { error: `A note can hold up to ${MAX.leader} characters.` };
      const out = { ...e, text: v.replace(/\s+$/, "") };
      const err = style(out);
      return err ? { error: err } : { entity: out };
    }
    case "cell": return { entity: TB.setCell(e, target.cell.r, target.cell.c, v.replace(/\s+$/, "")) };
    default: return { error: "Nothing to edit." };
  }
}
/** The next (or previous: dir "prev") cell of a table in reading order, merged ranges once; null at the end. */
export function nextCell(e, cell, dir = "next") {
  if (!e || e.type !== "table") return null;
  const list = [];
  for (let r = 0; r < e.rows.length; r++) for (let c = 0; c < e.cols.length; c++) { const m = E.tableMerge(e, r, c); if (!m || (m.r === r && m.c === c)) list.push({ r, c }); }
  const i = list.findIndex((x) => x.r === cell.r && x.c === cell.c);
  return list[i + (dir === "prev" ? -1 : 1)] || null;
}
/** Did the edit change anything? */
export const changed = (e, out) => JSON.stringify(e) !== JSON.stringify(out);
