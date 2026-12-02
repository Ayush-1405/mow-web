// Mood Design Studio — changing hatches that are already drawn (AutoCAD's Hatch Editor ribbon tab, HATCHEDIT, HATCHSETORIGIN,
// HATCHTOBACK). Every change is made to all the selected hatches at once and is one undo step.
import * as G from "./geom.js";
import * as H from "./hatch.js";

export const VARIES = "*VARIES*";
/** Where a pattern can start, as the Hatch Editor's Origin buttons (relative to each hatch's extents). */
export const ORIGINS = [["BL", "Bottom Left"], ["BR", "Bottom Right"], ["TL", "Top Left"], ["TR", "Top Right"], ["C", "Center"]];

/** The value shared by every hatch, or VARIES (the Hatch Editor shows *VARIES* when the selected hatches differ). */
export function common(hatches, get) {
  if (!hatches.length) return undefined;
  const first = get(hatches[0]);
  return hatches.every((h) => JSON.stringify(get(h)) === JSON.stringify(first)) ? first : VARIES;
}

/** The pattern's name as listed (a pattern read from an AutoCAD file keeps its own name). */
export const patternOf = (e) => e.pattern;
export const typeOf = (e) => (e.pattern === "SOLID" ? "Solid" : "Pattern");

/** A point of the hatch's extents for an Origin button (BL, BR, TL, TR, C). */
export function originPoint(e, where) {
  const b = G.bboxOf(e.loops.flat());
  switch (where) {
    case "BL": return { x: b.minX, y: b.minY };
    case "BR": return { x: b.maxX, y: b.minY };
    case "TL": return { x: b.minX, y: b.maxY };
    case "TR": return { x: b.maxX, y: b.maxY };
    default: return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  }
}

/**
 * One hatch with some of its settings changed: { pattern, scale, angle (radians), origin: point | "BL" … | null (the drawing's
 * 0,0, AutoCAD's "Use current origin"), color, layer }. Returns { entity } or { error }.
 */
export function changeHatch(e, patch) {
  const out = { ...e };
  if (patch.pattern !== undefined) {
    const name = String(patch.pattern).trim().toUpperCase();
    if (name !== e.pattern || (e.def && H.PATTERNS[name])) {
      if (!H.PATTERNS[name]) return { error: `There is no pattern called "${patch.pattern}".` };
      out.pattern = name;
      delete out.def;                         // a built-in pattern replaces one read from an AutoCAD file
    }
  }
  if (patch.scale !== undefined) {
    if (!(Number.isFinite(patch.scale) && patch.scale > 0)) return { error: "The scale must be greater than zero." };
    out.scale = patch.scale;
  }
  if (patch.angle !== undefined) {
    if (!Number.isFinite(patch.angle)) return { error: "Give the angle as a number." };
    out.angle = G.normAngle(patch.angle);
  }
  if (patch.origin !== undefined) {
    if (patch.origin === null) delete out.o;
    else if (typeof patch.origin === "string") out.o = originPoint(e, patch.origin);
    else if (patch.origin && Number.isFinite(patch.origin.x) && Number.isFinite(patch.origin.y)) out.o = { x: patch.origin.x, y: patch.origin.y };
    else return { error: "Specify the origin as a point." };
  }
  if (patch.color !== undefined) out.color = patch.color;
  if (patch.layer !== undefined) out.layer = patch.layer;
  return { entity: out };
}

/** Copy another hatch's pattern, scale and angle (the Hatch Editor's Match Properties; the origin stays). */
export function matchHatch(e, src) {
  const out = { ...e, pattern: src.pattern, scale: src.scale, angle: src.angle || 0 };
  if (src.def) out.def = src.def.map((l) => [...l]); else delete out.def;
  return out;
}

/** Closed polylines around a hatch (HATCHEDIT's recreate Boundary): one per loop, on the hatch's layer. */
export function boundaryOf(e) {
  return e.loops.map((L) => ({ type: "polyline", pts: L.map((p) => ({ x: p.x, y: p.y })), closed: true, layer: e.layer,
    ...(e.color ? { color: e.color } : {}) }));
}
