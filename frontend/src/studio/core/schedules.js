// Mood Design Studio — schedules (Phase 7e; AutoCAD Architecture's schedule tables): a table that lists the drawing's
// rooms, doors, windows or library symbols and keeps itself up to date. It is an ordinary table object with
//
//   table.schedule  { kind: rooms|doors|windows|symbols, cat?: furniture|lighting|electrical (symbols: one category),
//                     all?: true (every level; else the objects on the table's own level), follow?: false (kept as it is) }
//
// Its rows are worked out again inside every edit that changes a room, wall, door, window, floor, ceiling, symbol, the
// levels or the units (core/depend.js afterEdit), so they are part of the same undo step. Column widths grow to fit the
// text; a column made wider by hand stays wider. A schedule that is not kept up to date is a plain table whose cells can be
// edited (TABLEDIT); turned back on, it is filled in again.
//
//   rooms    No. | Room | Area | Perimeter | Floor (finish, FFL) | Ceiling (type, CH) — and a Total area row
//   doors    Mark | Type | Width | Height | Number     (the same mark, type and size counted together; marks: core/tags.js)
//   windows  Mark | Type | Width | Height | Sill | Number
//   symbols  Room | Symbol | Number                     (the room each symbol's insertion point is in)
//   circuits Circuit | Lights | Fans | Sockets | Power | Load | Wire | Check   (7f: core/wiring.js; the IS 732 checks)
// With every level, a Level column comes first.
import * as E from "./entities.js";
import * as TB from "./table.js";
import * as SY from "./symbols.js";
import { levelsOn, levelById, levelsOf } from "./levels.js";
import { roomAreaText, roomAt } from "./archupdate.js";
import { formatLength } from "./units.js";
import { CEILING_LABELS } from "./arch.js";
import { circuitsOf } from "./wiring.js";
import { byMark, openingMarks } from "./tags.js";

export const SCHEDULE_KINDS = E.SCHEDULE_KINDS;
export const SCHEDULE_TITLES = Object.freeze({ rooms: "Room schedule", doors: "Door schedule", windows: "Window schedule", symbols: "Symbol schedule", circuits: "Circuit schedule" });
export const SCHEDULE_CATS = E.SCHEDULE_CATS;
const DOOR_TYPES = { single: "Single door", double: "Double door", sliding: "Sliding door" };
const WINDOW_TYPES = { casement: "Casement window", sliding: "Sliding window", fixed: "Fixed window" };
/** Objects whose change can change a schedule. */
const WATCH = new Set(["room", "wall", "opening", "floor", "ceiling", "insert", "column", "table", "wire"]);
const NONE = "—";

export const validSchedule = E.validSchedule;

/** The schedule's objects: those on the table's level and those on every level; with all, every object. */
function scopeOf(doc, t) {
  const lv = levelsOn(doc) && !t.schedule.all ? t.level || null : null;
  return { lv, has: (e) => !lv || !e.level || e.level === lv };
}
const allOf = (doc, type, has) => doc.order.map((id) => doc.entities[id]).filter((e) => e?.type === type && has(e));
const levelName = (doc, e) => (e.level && levelById(doc, e.level)?.name) || "All levels";
const levelRank = (doc, e) => { const i = levelsOf(doc).findIndex((l) => l.id === e.level); return i < 0 ? -1 : i; };
/** Natural order: "2" before "10", then by name. */
const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
/** A size as it is written in a schedule: whole millimetres in a millimetre drawing, else the drawing's own format. */
function size(mm, units) {
  if (!units || units.format === "mm" || !units.format) return String(Math.round(mm * 10) / 10);
  return formatLength(mm, units);
}
function perimeterText(mm, units) {
  if (units && /ft|in/.test(String(units.format || ""))) return formatLength(mm, units);
  return `${(mm / 1000).toFixed(2)} m`;
}
const roomName = (r) => [r.name, r.num].filter(Boolean).join(" ") || "ROOM";

/** The rooms in schedule order: by level (lowest first), then number, then name. */
function roomsOf(doc, has) {
  return allOf(doc, "room", has).sort((a, b) => levelRank(doc, a) - levelRank(doc, b) || natural(a.num || "", b.num || "") || natural(a.name || "", b.name || ""));
}

/** { title, header: [..], rows: [[..]], foot?: [..] } — what the schedule shows now. */
export function scheduleContent(doc, t) {
  const s = t.schedule, units = doc.settings?.units, { lv, has } = scopeOf(doc, t);
  const withLevel = levelsOn(doc) && !lv;
  const cur = lv && levelById(doc, lv);
  const title = `${SCHEDULE_TITLES[s.kind]}${s.cat ? ` (${SY.CATEGORIES.find((c) => c.id === s.cat).label})` : ""}${cur ? ` — ${cur.name}` : withLevel ? " — all levels" : ""}`;
  const L = (e) => (withLevel ? [levelName(doc, e)] : []);
  const LH = withLevel ? ["Level"] : [];
  if (s.kind === "rooms") {
    const rooms = roomsOf(doc, has);
    const floors = allOf(doc, "floor", () => true), ceilings = allOf(doc, "ceiling", () => true);
    let total = 0;
    const rows = rooms.map((r) => {
      const area = r.geom?.area || 0;
      total += area;
      const fl = floors.filter((f) => f.room === r.id).map((f) => `${f.finish} (${f.geom?.text?.[1] || ""})`.replace(" ()", ""));
      const cl = ceilings.filter((c) => c.room === r.id).map((c) => `${CEILING_LABELS[c.kind] || "Ceiling"} (${c.geom?.text?.[1] || ""})`.replace(" ()", ""));
      return [...L(r), r.num || "", r.name || "ROOM", r.geom ? roomAreaText(area, units) : NONE, r.geom ? perimeterText(r.geom.perimeter, units) : NONE, fl.join("; ") || NONE, cl.join("; ") || NONE];
    });
    const header = [...LH, "No.", "Room", "Area", "Perimeter", "Floor", "Ceiling"];
    const foot = rooms.length ? [...(withLevel ? [""] : []), "", "Total", roomAreaText(total, units), "", "", ""] : null;
    return { title, header, rows, foot };
  }
  if (s.kind === "doors" || s.kind === "windows") {
    const door = s.kind === "doors", types = door ? DOOR_TYPES : WINDOW_TYPES;
    const marks = openingMarks(doc);
    const groups = new Map();
    for (const o of allOf(doc, "opening", has)) {
      if (o.kind !== (door ? "door" : "window")) continue;
      const mark = marks.get(o.id) || "";
      const key = [withLevel ? o.level || "" : "", mark, o.style, o.w, o.h, door ? "" : o.sill].join("|");
      const g = groups.get(key) || { o, mark, n: 0 };
      g.n++; groups.set(key, g);
    }
    const list = [...groups.values()].sort((a, b) => levelRank(doc, a.o) - levelRank(doc, b.o) || byMark(a.mark, b.mark) || b.o.w - a.o.w || b.o.h - a.o.h
      || Object.keys(types).indexOf(a.o.style) - Object.keys(types).indexOf(b.o.style) || (a.o.sill || 0) - (b.o.sill || 0));
    const rows = list.map(({ o, mark, n }) => [...L(o), mark, types[o.style] || o.style, size(o.w, units), size(o.h, units), ...(door ? [] : [size(o.sill || 0, units)]), String(n)]);
    const header = [...LH, "Mark", "Type", "Width", "Height", ...(door ? [] : ["Sill"]), "Number"];
    const totalN = list.reduce((x, g) => x + g.n, 0);
    const foot = list.length ? [...(withLevel ? [""] : []), "", "Total", "", "", ...(door ? [] : [""]), String(totalN)] : null;
    return { title, header, rows, foot };
  }
  if (s.kind === "circuits") {
    const list = circuitsOf(doc, has);
    const rows = list.map((c) => [...(withLevel ? [""] : []), c.name, String(c.lights), String(c.fans), String(c.sockets), String(c.power), `${c.load} W`, perimeterText(c.length, units), c.notes.join("; ")]);
    const sum = (k) => list.reduce((t, c) => t + c[k], 0);
    const foot = list.length ? [...(withLevel ? [""] : []), "Total", ...["lights", "fans", "sockets", "power"].map((k) => String(sum(k))), `${Math.round(sum("load") * 10) / 10} W`, perimeterText(sum("length"), units), ""] : null;
    return { title, header: [...LH, "Circuit", "Lights", "Fans", "Sockets", "Power", "Load", "Wire", "Check"], rows, foot };
  }
  // symbols, by the room they stand in
  const rooms = roomsOf(doc, has);
  const rank = new Map(rooms.map((r, i) => [r.id, i]));
  const groups = new Map();
  for (const e of allOf(doc, "insert", has)) {
    const sy = SY.symbolOfInsert(e, E.getBlock);
    if (!sy || (s.cat && sy.sym.cat !== s.cat)) continue;
    const key = levelsOn(doc) ? e.level || "" : "";
    const room = roomAt(doc, e.p, key);
    const k = `${withLevel ? e.level || "" : ""}|${room?.id || ""}|${sy.def.name}`;
    const g = groups.get(k) || { e, room, sym: sy.sym, name: sy.def.name, n: 0 };
    g.n++; groups.set(k, g);
  }
  const symRank = (g) => SY.SYMBOLS.findIndex((x) => x.id === g.sym.id);
  const list = [...groups.values()].sort((a, b) => levelRank(doc, a.e) - levelRank(doc, b.e)
    || (a.room ? rank.get(a.room.id) : 1e9) - (b.room ? rank.get(b.room.id) : 1e9) || symRank(a) - symRank(b) || natural(a.name, b.name));
  const rows = list.map((g) => [...L(g.e), g.room ? roomName(g.room) : "(not in a room)", g.name, String(g.n)]);
  const foot = list.length ? [...(withLevel ? [""] : []), "Total", "", String(list.reduce((x, g) => x + g.n, 0))] : null;
  return { title, header: [...LH, "Room", "Symbol", "Number"], rows, foot };
}

/** Width a column needs for its text (cell margins on both sides), rounded up to a whole text height. */
function needWidth(texts, h) {
  const n = Math.max(3, ...texts.map((x) => String(x).length));
  return Math.ceil(n * 0.72 + 1.6) * h;
}

/**
 * The table filled in from the drawing: its title, header, a row for each line (or one "(none)" row), the total row; the
 * table's place, text height, style, layer and the like kept; column widths at least what their text needs.
 */
export function scheduleTable(doc, t) {
  const c = scheduleContent(doc, t);
  const body = c.rows.length ? [...c.rows, ...(c.foot ? [c.foot] : [])] : [["(none)", ...c.header.slice(1).map(() => "")]];
  const n = c.header.length;
  let e = TB.newTable({ p: t.p, cols: n, rows: body.length, h: t.h, colW: t.h * 6, style: t.style });
  e = TB.setCell(e, 0, 0, c.title);
  c.header.forEach((x, i) => { e = TB.setCell(e, 1, i, x); });
  body.forEach((row, r) => row.forEach((x, i) => { e = TB.setCell(e, 2 + r, i, x); }));
  const same = Array.isArray(t.cols) && t.cols.length === n && Array.isArray(t.cells) && t.cells[1]?.every((x, i) => x === c.header[i]);
  const cols = c.header.map((hd, i) => {
    const need = needWidth([hd, ...body.map((r) => r[i])], t.h);
    return same ? Math.max(need, t.cols[i]) : need;
  });
  // the title (larger text) fits on one line: what is missing is shared out over the columns
  const titleNeed = needWidth([c.title], t.h * E.TABLE_TITLE_SCALE);
  const sum = cols.reduce((a, b) => a + b, 0);
  if (sum < titleNeed) { const add = Math.ceil((titleNeed - sum) / n / t.h) * t.h; for (let i = 0; i < n; i++) cols[i] += add; }
  const { aligns: _a, merges: _m, ...keep } = t;
  return { ...keep, rot: t.rot || 0, cols, rows: e.rows, cells: e.cells, ...(e.merges ? { merges: e.merges } : {}), title: true, header: true };
}

/** A new schedule table (not yet in the drawing): kind, cat, all; p its top-left corner, h its text height. */
export function newSchedule(doc, { kind, cat, all, p, h, style, level }) {
  const t = { type: "table", p, rot: 0, h, cols: [h], rows: [h], cells: [[""]], schedule: { kind, ...(cat ? { cat } : {}), ...(all ? { all: true } : {}) }, ...(style ? { style } : {}), ...(level ? { level } : {}) };
  return scheduleTable(doc, t);
}

const typeIn = (tx, id) => { const c = tx.ent.get(id); return (c?.after || c?.before)?.type; };
/**
 * Inside an edit: every schedule that follows the drawing is filled in again when the edit changed something it lists (or
 * the levels or units: force).
 */
export function schedulesFollow(drawing, tx, force = false) {
  const doc = drawing.doc;
  if (!force && ![...tx.ent.keys()].some((id) => WATCH.has(typeIn(tx, id)))) return;
  for (const id of doc.order) {
    const t = doc.entities[id];
    if (t?.type !== "table" || !t.schedule || t.schedule.follow === false) continue;
    const next = scheduleTable(doc, t);
    if (JSON.stringify(next) !== JSON.stringify(t)) tx.update(next);
  }
}
