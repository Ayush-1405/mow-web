// Mood Design Studio — safe parsing of typed coordinates (no eval, no expressions).
//   1000,2000        absolute Cartesian
//   #1000,2000       absolute (explicit)
//   @500,0           relative to the last point
//   @1200<45         relative polar: distance < angle (degrees, counter-clockwise from +X)
//   1200<45          absolute polar (from the origin)
//   1000,2000,0      3D input: accepted only with Z = 0 until the 3D workspace exists
//   600              direct distance: 600 along the current cursor direction from the last point
// Every number may carry a unit: 2.4m, 96", 8'6", 7' 4 1/2".
import { parseAngle, parseLength } from "./units.js";
import { polar } from "./geom.js";

function len(s, unit) { const r = parseLength(s, unit); return r.ok ? r : { ok: false, error: r.error }; }

/**
 * @param text   what the user typed
 * @param ctx    { last: {x,y}|null, unit: default input unit, direction: radians|null (cursor direction for direct distance) }
 * @returns { ok:true, point } | { ok:false, error } | { ok:false, notPoint:true } (text is not coordinate-shaped)
 */
export function parsePoint(text, ctx = {}) {
  const unit = ctx.unit || "mm";
  let s = String(text ?? "").trim();
  if (!s) return { ok: false, notPoint: true };
  if (s.length > 80) return { ok: false, error: "That input is too long." };
  let rel = false;
  if (s[0] === "@") { rel = true; s = s.slice(1).trim(); if (!s) return ctx.last ? { ok: true, point: { ...ctx.last } } : { ok: false, error: "There is no previous point yet." }; }
  else if (s[0] === "#") s = s.slice(1).trim();
  if (rel && !ctx.last) return { ok: false, error: "There is no previous point to measure from yet." };
  const base = rel ? ctx.last : { x: 0, y: 0 };

  if (s.includes("<")) {
    const [ds, as, extra] = s.split("<");
    if (extra !== undefined) return { ok: false, error: `"${text}" has more than one "<".` };
    const d = len(ds, unit); if (!d.ok) return d;
    const a = parseAngle(as); if (!a.ok) return a;
    return { ok: true, point: polar(base, d.mm, a.rad) };
  }
  if (s.includes(",")) {
    const parts = s.split(",");
    if (parts.length > 3) return { ok: false, error: `"${text}" has too many values.` };
    const vals = [];
    for (const p of parts) { const r = len(p, unit); if (!r.ok) return r; vals.push(r.mm); }
    if (vals.length === 3 && Math.abs(vals[2]) > 1e-9) return { ok: false, error: "3D points (with a Z value) come with the 3D workspace. Use X,Y for now." };
    return { ok: true, point: { x: base.x + vals[0], y: base.y + vals[1] } };
  }
  // direct distance entry
  const d = parseLength(s, unit);
  if (!d.ok) return { ok: false, notPoint: true, error: d.error };
  if (!ctx.last) return { ok: false, error: "Type X,Y for the first point (for example 0,0)." };
  if (ctx.direction === null || ctx.direction === undefined) return { ok: false, error: "Move the cursor to show the direction, then type the distance." };
  return { ok: true, point: polar(ctx.last, d.mm, ctx.direction), direct: true };
}
