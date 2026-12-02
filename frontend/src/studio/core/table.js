// Mood Design Studio — editing tables (TABLE, TABLEDIT): pure functions that return a changed copy of a table object, or
// { error } when the change cannot be made. Geometry (sizes, drawing) is in entities.js (tableLayout, tableChildren).
import * as E from "./entities.js";

const clone = (x) => JSON.parse(JSON.stringify(x));
export const LINE_SPACING = E.TEXT_LINE_SPACING;
/** Least height of a row that holds `lines` lines of text of height h. */
export const rowHeightFor = (h, lines = 1) => 2 * (h / 3) + h + (Math.max(1, lines) - 1) * h * LINE_SPACING;
/** Column letters as AutoCAD names them: A … Z, AA … */
export function colName(c) { let s = "", n = c + 1; while (n > 0) { const k = (n - 1) % 26; s = String.fromCharCode(65 + k) + s; n = Math.floor((n - 1) / 26); } return s; }
export const cellName = (r, c) => `${colName(c)}${r + 1}`;
export const firstDataRow = (e) => (e.title ? 1 : 0) + (e.header ? 1 : 0);

/** A new table: `cols` columns of width colW, title and header rows (when asked) and `rows` data rows `lines` lines tall. */
export function newTable({ p, cols, rows, h, colW, lines = 1, title = true, header = true, style }) {
  const n = (title ? 1 : 0) + (header ? 1 : 0) + rows;
  const t = {
    type: "table", p: { x: p.x, y: p.y }, rot: 0, h, cols: new Array(cols).fill(colW), title, header,
    rows: Array.from({ length: n }, (_, r) => rowHeightFor(title && r === 0 ? h * E.TABLE_TITLE_SCALE : h, lines)),
    cells: Array.from({ length: n }, () => new Array(cols).fill("")),
    ...(title && cols > 1 ? { merges: [{ r: 0, c: 0, rs: 1, cs: cols }] } : {}),
    ...(style ? { style } : {}),
  };
  return t;
}
const anchor = (e, r, c) => { const m = E.tableMerge(e, r, c); return m ? { r: m.r, c: m.c } : { r, c }; };
export function setCell(e, r, c, text) {
  const a = anchor(e, r, c), out = clone(e);
  out.cells[a.r][a.c] = String(text).slice(0, E.TABLE_LIMITS.text);
  return out;
}
export function setAlign(e, r, c, code) {
  if (code !== null && !E.TABLE_ALIGNS.includes(code)) return { error: `Use one of ${E.TABLE_ALIGNS.join(", ")}.` };
  const a = anchor(e, r, c), out = clone(e);
  out.aligns ||= e.rows.map(() => new Array(e.cols.length).fill(null));
  out.aligns[a.r][a.c] = code;
  if (out.aligns.every((row) => row.every((x) => x === null))) delete out.aligns;
  return out;
}
const tidyMerges = (out) => { out.merges = (out.merges || []).filter((m) => m.rs >= 1 && m.cs >= 1 && m.rs * m.cs > 1); if (!out.merges.length) delete out.merges; return out; };

/** A new row before row `at` (at = rows.length adds one at the bottom); it copies the height of its neighbour. */
export function insertRow(e, at) {
  if (e.rows.length >= E.TABLE_LIMITS.rows) return { error: `A table can have up to ${E.TABLE_LIMITS.rows} rows.` };
  if (at < firstDataRow(e)) return { error: "New rows go below the title and header rows." };
  const out = clone(e), like = Math.min(Math.max(at - 1, firstDataRow(e)), e.rows.length - 1);
  out.rows.splice(at, 0, e.rows[like]);
  out.cells.splice(at, 0, new Array(e.cols.length).fill(""));
  if (out.aligns) out.aligns.splice(at, 0, new Array(e.cols.length).fill(null));
  for (const m of out.merges || []) { if (m.r >= at) m.r++; else if (m.r + m.rs > at) m.rs++; }
  return tidyMerges(out);
}
export function deleteRow(e, r) {
  if (e.rows.length <= 1) return { error: "A table needs at least one row." };
  const out = clone(e);
  out.rows.splice(r, 1); out.cells.splice(r, 1);
  if (out.aligns) out.aligns.splice(r, 1);
  if (e.title && r === 0) out.title = false;
  else if (e.header && r === (e.title ? 1 : 0)) out.header = false;
  for (const m of out.merges || []) { if (m.r > r) m.r--; else if (m.r + m.rs > r) m.rs--; }
  return tidyMerges(out);
}
/** A new column before column `at`, as wide as its neighbour; a title merged across the table grows with it. */
export function insertCol(e, at) {
  if (e.cols.length >= E.TABLE_LIMITS.cols) return { error: `A table can have up to ${E.TABLE_LIMITS.cols} columns.` };
  const out = clone(e);
  out.cols.splice(at, 0, e.cols[Math.min(Math.max(at - 1, 0), e.cols.length - 1)]);
  for (const row of out.cells) row.splice(at, 0, "");
  for (const row of out.aligns || []) row.splice(at, 0, null);
  for (const m of out.merges || []) {
    if (m.cs === e.cols.length) { m.cs++; continue; }          // a range across the whole table (the title) stays across it
    if (m.c >= at) m.c++; else if (m.c + m.cs > at) m.cs++;
  }
  return tidyMerges(out);
}
export function deleteCol(e, c) {
  if (e.cols.length <= 1) return { error: "A table needs at least one column." };
  const out = clone(e);
  out.cols.splice(c, 1);
  for (const row of out.cells) row.splice(c, 1);
  for (const row of out.aligns || []) row.splice(c, 1);
  for (const m of out.merges || []) { if (m.c > c) m.c--; else if (m.c + m.cs > c) m.cs--; }
  return tidyMerges(out);
}
/** Merge the cells of a rectangle (grown to take in merged ranges it cuts); their texts join in the top-left cell. */
export function mergeCells(e, r0, c0, r1, c1) {
  let a = { r0: Math.min(r0, r1), c0: Math.min(c0, c1), r1: Math.max(r0, r1), c1: Math.max(c0, c1) };
  for (let grow = true; grow;) {
    grow = false;
    for (const m of e.merges || []) {
      const cut = m.r <= a.r1 && m.r + m.rs - 1 >= a.r0 && m.c <= a.c1 && m.c + m.cs - 1 >= a.c0;
      if (!cut) continue;
      const b = { r0: Math.min(a.r0, m.r), c0: Math.min(a.c0, m.c), r1: Math.max(a.r1, m.r + m.rs - 1), c1: Math.max(a.c1, m.c + m.cs - 1) };
      if (b.r0 !== a.r0 || b.c0 !== a.c0 || b.r1 !== a.r1 || b.c1 !== a.c1) { a = b; grow = true; }
    }
  }
  if (a.r0 === a.r1 && a.c0 === a.c1) return { error: "Pick a second, different cell to merge with." };
  const out = clone(e), texts = [];
  for (let r = a.r0; r <= a.r1; r++) for (let c = a.c0; c <= a.c1; c++) { if (out.cells[r][c]) texts.push(out.cells[r][c]); out.cells[r][c] = ""; }
  out.cells[a.r0][a.c0] = texts.join(" ").slice(0, E.TABLE_LIMITS.text);
  out.merges = (out.merges || []).filter((m) => !(m.r >= a.r0 && m.r + m.rs - 1 <= a.r1 && m.c >= a.c0 && m.c + m.cs - 1 <= a.c1));
  out.merges.push({ r: a.r0, c: a.c0, rs: a.r1 - a.r0 + 1, cs: a.c1 - a.c0 + 1 });
  return out;
}
export function unmergeCell(e, r, c) {
  const m = E.tableMerge(e, r, c);
  if (!m) return { error: "That cell is not merged." };
  const out = clone(e);
  out.merges = out.merges.filter((x) => !(x.r === m.r && x.c === m.c));
  return tidyMerges(out);
}
export function setColWidth(e, c, w) {
  if (!(w > 0)) return { error: "The width must be greater than zero." };
  const out = clone(e); out.cols[c] = w; return out;
}
export function setRowHeight(e, r, h) {
  if (!(h > 0)) return { error: "The height must be greater than zero." };
  const out = clone(e); out.rows[r] = h; return out;
}
/** Change the text height: least row heights follow (rows keep the number of lines they were made for). */
export function setTextHeight(e, h) {
  if (!(h > 0)) return { error: "The text height must be greater than zero." };
  const k = h / e.h, out = clone(e);
  out.h = h; out.rows = e.rows.map((x) => x * k);
  return out;
}
