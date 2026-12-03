// Mood Design Studio — selecting by polygon and fence (WPolygon, CPolygon, Fence at "Select objects"), SELECTSIMILAR and
// QSELECT. Pure functions over a Drawing; the command engine (commands.js) and the Quick Select dialog call them.
//
// The polygon and fence tests are exact: segments, arcs and circles are cut where they meet the polygon's sides, and each
// part between two cuts is tested on its own, so a line that leaves a concave polygon and comes back in is not "inside".
import * as G from "./geom.js";
import * as E from "./entities.js";
import { MM_PER, defaultInputUnit, parseAngle, parseLength, parseNumber } from "./units.js";

const TOL = G.TOL.coincident;

// ------------------------------------------------------------------ geometry of the pieces
// A piece (from E.selectShape) is { k: "seg", a, b } | { k: "arc", c, r, a0, a1 } | { k: "circle", c, r }. Along a segment the
// parameter runs 0 … 1; along an arc or circle it is the angle turned from its start (0 … sweep).
const span = (q) => (q.k === "seg" ? 1 : q.k === "circle" ? G.TAU : G.ccwSweep(q.a0, q.a1));
const startAngle = (q) => (q.k === "circle" ? 0 : q.a0);
const pointAt = (q, t) => (q.k === "seg" ? G.lerp(q.a, q.b, t) : G.arcPoint(q.c, q.r, startAngle(q) + t));
const isDot = (q) => q.k === "seg" && G.dist(q.a, q.b) < G.TOL.zeroLength;
const clamp01 = (t) => Math.min(1, Math.max(0, t));
/** Sides of a polygon (closed) or of a fence (open), without zero-length sides. */
function sides(pts, closed) {
  const out = [], n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) { const a = pts[i], b = pts[(i + 1) % n]; if (G.dist(a, b) >= G.TOL.zeroLength) out.push([a, b]); }
  return out;
}
/** Parameters along piece q where it meets the segment c-d. */
function cutsOn(q, c, d) {
  if (q.k === "seg") {
    const r = G.segmentIntersection(q.a, q.b, c, d);
    if (r.kind === "point") return [clamp01(r.t)];
    if (r.kind === "overlap") { const ab = G.sub(q.b, q.a), l2 = G.dot(ab, ab); return r.points.map((p) => clamp01(G.dot(G.sub(p, q.a), ab) / l2)); }
    return [];
  }
  const sw = span(q), out = [];
  for (const h of G.segmentCircleIntersections(c, d, q.c, q.r)) {
    const t = G.normAngle(G.angleOf(q.c, h.point) - startAngle(q));
    if (q.k === "circle" || t <= sw + 1e-9) out.push(Math.min(t, sw));
    else if (t >= G.TAU - 1e-9) out.push(0);            // just before the start, by rounding
  }
  return out;
}
const meets = (q, list) => list.some(([c, d]) => (isDot(q) ? G.pointSegmentDistance(q.a, c, d) <= TOL : cutsOn(q, c, d).length > 0));

/** Is the whole piece inside the polygon (its sides count as inside)? */
function pieceInside(q, poly, list) {
  if (isDot(q)) return G.pointInPolygon(q.a, poly);
  const ts = [0, span(q)];
  for (const [c, d] of list) ts.push(...cutsOn(q, c, d));
  ts.sort((x, y) => x - y);
  for (let i = 0; i < ts.length; i++) {
    if (!G.pointInPolygon(pointAt(q, ts[i]), poly)) return false;
    if (i && ts[i] - ts[i - 1] > 1e-12 && !G.pointInPolygon(pointAt(q, (ts[i] + ts[i - 1]) / 2), poly)) return false;
  }
  return true;
}
/** WPolygon: every part of the object inside the polygon. */
export function shapeInPolygon(shape, poly) {
  if (shape.endless || !shape.pieces.length) return false;
  const list = sides(poly, true);
  return shape.pieces.every((q) => pieceInside(q, poly, list));
}
/** CPolygon: some part of the object inside the polygon or crossing its sides (or the polygon lies inside a hatch, table or wipeout). */
export function shapeCrossesPolygon(shape, poly) {
  const list = sides(poly, true);
  if (shape.pieces.some((q) => G.pointInPolygon(pointAt(q, 0), poly) || meets(q, list))) return true;
  return !!shape.area && shape.area(poly[0]);
}
/** Fence: the object crosses or touches the fence line (or a fence point lies inside a hatch, table or wipeout). */
export function shapeOnFence(shape, pts) {
  const list = sides(pts, false);
  return shape.pieces.some((q) => meets(q, list)) || (!!shape.area && pts.some((p) => shape.area(p)));
}

// ------------------------------------------------------------------ selecting in a drawing
function candidates(drawing, box) {
  const out = [];
  for (const e of drawing.visible()) if (drawing.isEditable(e) && G.bboxOverlaps(drawing.bbox(e.id), box)) out.push(e);
  return out;
}
/** WPolygon (mode "window") or CPolygon (mode "crossing"): ids of the editable objects found. */
export function polygonSelect(drawing, poly, mode) {
  if (!Array.isArray(poly) || poly.length < 3) return [];
  const test = mode === "window" ? shapeInPolygon : shapeCrossesPolygon;
  return candidates(drawing, G.bboxOf(poly)).filter((e) => test(E.selectShape(e), poly)).map((e) => e.id);
}
/** Fence: ids of the editable objects the fence line crosses. */
export function fenceSelect(drawing, pts) {
  if (!Array.isArray(pts) || pts.length < 2) return [];
  return candidates(drawing, G.bboxOf(pts)).filter((e) => shapeOnFence(E.selectShape(e), pts)).map((e) => e.id);
}
/** Would the polygon pts + q have sides that cross each other (the closing side included)? AutoCAD refuses such a point. */
export const polygonWouldCross = (pts, q) => pts.length >= 3 && G.isSelfIntersecting([...pts, q]);

// ------------------------------------------------------------------ SELECTSIMILAR
// SELECTSIMILARMODE bits, as AutoCAD numbers them. Objects must also be of the same kind (see similarKind).
export const SIMILAR_PROPS = Object.freeze([
  { bit: 1, key: "C", label: "Color" }, { bit: 2, key: "LA", label: "Layer" }, { bit: 4, key: "LT", label: "Linetype" },
  { bit: 8, key: "LS", label: "Linetype scale" }, { bit: 16, key: "LW", label: "Lineweight" }, { bit: 32, key: "PS", label: "Plot style" },
  { bit: 64, key: "O", label: "Object style" }, { bit: 128, key: "N", label: "Name" },
]);
export const SIMILAR_DEFAULT = 130;         // AutoCAD's default: layer + name
/** The kind of object for SELECTSIMILAR: single-line and multiline text differ, and each kind of dimension is its own. */
export function similarKind(e) {
  if (e.type === "text") return e.width > 0 ? "mtext" : "text";
  if (e.type === "dim") return `dim:${e.kind}`;
  if (e.type === "polyline" && e.fill) return "polyline:fill";
  return e.type;
}
const STYLED = new Set(["text", "attdef", "leader", "dim", "table"]);
const styleKey = (e) => String(e.style || "Standard").toUpperCase();
export function isSimilar(e, ref, mode = SIMILAR_DEFAULT) {
  if (similarKind(e) !== similarKind(ref)) return false;
  if (mode & 1 && (e.color ?? null)?.toLowerCase?.() !== (ref.color ?? null)?.toLowerCase?.()) return false;
  if (mode & 2 && e.layer !== ref.layer) return false;
  if (mode & 4 && (e.linetype ?? null) !== (ref.linetype ?? null)) return false;
  if (mode & 16 && (e.lineweight ?? null) !== (ref.lineweight ?? null)) return false;
  // 8 (linetype scale) and 32 (plot style): objects here have neither, so every object matches on them
  if (mode & 64 && STYLED.has(e.type) && styleKey(e) !== styleKey(ref)) return false;
  if (mode & 128 && e.type === "insert" && e.block !== ref.block) return false;
  return true;
}
/** Every editable object (shown) that is similar to one of the reference objects. */
export function selectSimilar(drawing, refIds, mode = SIMILAR_DEFAULT) {
  const refs = refIds.map((id) => drawing.get(id)).filter(Boolean);
  if (!refs.length) return [];
  return [...drawing.visible()].filter((e) => drawing.isEditable(e) && refs.some((r) => isSimilar(e, r, mode))).map((e) => e.id);
}
export function similarModeText(mode) {
  const on = SIMILAR_PROPS.filter((p) => mode & p.bit).map((p) => p.label);
  return on.length ? on.join(", ") : "object type only";
}

// ------------------------------------------------------------------ QSELECT
export const QS_OPERATORS = Object.freeze([
  { key: "=", label: "= Equals" }, { key: "<>", label: "<> Not equal" }, { key: ">", label: "> Greater than" },
  { key: "<", label: "< Less than" }, { key: "*", label: "* Wildcard match" }, { key: "all", label: "Select all" },
]);
const QS_TYPE_LABELS = {
  line: "Line", polyline: "Polyline", circle: "Circle", arc: "Arc", text: "Text", mtext: "MText", dim: "Dimension", ellipse: "Ellipse",
  spline: "Spline", hatch: "Hatch", leader: "Leader", insert: "Block reference", attdef: "Attribute definition", point: "Point",
  xline: "Construction line", ray: "Ray", wipeout: "Wipeout", table: "Table", region: "Region",
  wall: "Wall", opening: "Door / window / opening", room: "Room", column: "Column", beam: "Beam", floor: "Floor", ceiling: "Ceiling",
};
/** The object type Quick Select lists an object under (single-line and multiline text are separate, as in AutoCAD). */
export const qsType = (e) => (e.type === "text" && e.width > 0 ? "mtext" : e.type);
export const qsTypeLabel = (t) => QS_TYPE_LABELS[t] || t;

const deg = (rad) => G.normAngle(rad);
const X = (key, label, f) => ({ key, label, kind: "length", get: f });
const A = (key, label, f) => ({ key, label, kind: "angle", get: f });
const N = (key, label, f) => ({ key, label, kind: "number", get: f });
const S = (key, label, f) => ({ key, label, kind: "text", get: f });
const B = (key, label, f) => ({ key, label, kind: "bool", get: f });
const AREA = (key, label, f) => ({ key, label, kind: "area", get: f });
const pos = (k, label, f) => [X(`${k}X`, `${label} X`, (e) => f(e).x), X(`${k}Y`, `${label} Y`, (e) => f(e).y)];
const textValue = (e) => String(e.value ?? "");
const blockName = (e, d) => d.doc.blocks?.[e.block]?.name ?? "";

/** Properties every object has (the only ones offered for "Multiple"). */
const COMMON = [
  { key: "color", label: "Color", kind: "choice", get: (e) => (e.color ? e.color.toLowerCase() : "bylayer"),
    options: (d, ents) => [{ value: "bylayer", label: "ByLayer" }, ...[...new Set(ents.map((e) => e.color?.toLowerCase()).filter(Boolean))].sort().map((c) => ({ value: c, label: c }))] },
  { key: "layer", label: "Layer", kind: "choice", get: (e, d) => d.layer(e.layer)?.name ?? "",
    options: (d) => d.doc.layers.map((l) => ({ value: l.name, label: l.name })) },
  { key: "linetype", label: "Linetype", kind: "choice", get: (e) => e.linetype ?? "bylayer",
    options: () => [{ value: "bylayer", label: "ByLayer" }, ...E.LINETYPES.map((t) => ({ value: t, label: t }))] },
  { key: "lineweight", label: "Lineweight", kind: "choice", norm: (t) => (/^bylayer$/i.test(t) ? "bylayer" : Number.isFinite(parseFloat(t)) ? String(parseFloat(t)) : t), get: (e) => (e.lineweight === null || e.lineweight === undefined ? "bylayer" : String(e.lineweight)),
    options: () => [{ value: "bylayer", label: "ByLayer" }, ...E.LINEWEIGHTS.map((w) => ({ value: String(w), label: `${w.toFixed(2)} mm` }))] },
];
const TYPE_PROPS = {
  line: [...pos("start", "Start", (e) => e.a), ...pos("end", "End", (e) => e.b), X("deltaX", "Delta X", (e) => e.b.x - e.a.x), X("deltaY", "Delta Y", (e) => e.b.y - e.a.y),
    X("length", "Length", (e) => G.dist(e.a, e.b)), A("angle", "Angle", (e) => deg(G.angleOf(e.a, e.b)))],
  polyline: [B("closed", "Closed", (e) => !!e.closed), N("vertices", "Vertices", (e) => e.pts.length), X("length", "Length", (e) => E.entityLength(e)),
    AREA("area", "Area", (e) => E.entityArea(e)), X("width", "Global width", (e) => e.w || 0)],
  circle: [...pos("center", "Center", (e) => e.c), X("radius", "Radius", (e) => e.r), X("diameter", "Diameter", (e) => 2 * e.r),
    X("circumference", "Circumference", (e) => G.TAU * e.r), AREA("area", "Area", (e) => Math.PI * e.r * e.r)],
  arc: [...pos("center", "Center", (e) => e.c), X("radius", "Radius", (e) => e.r), A("startAngle", "Start angle", (e) => deg(e.a0)),
    A("endAngle", "End angle", (e) => deg(e.a1)), A("totalAngle", "Total angle", (e) => G.ccwSweep(e.a0, e.a1)), X("arcLength", "Arc length", (e) => e.r * G.ccwSweep(e.a0, e.a1))],
  text: [S("contents", "Contents", textValue), S("style", "Text style", (e) => e.style || "Standard"), X("height", "Height", (e) => e.h), A("rotation", "Rotation", (e) => deg(e.rot || 0)),
    ...pos("position", "Position", (e) => e.p)],
  dim: [{ key: "dimType", label: "Dimension type", kind: "choice", get: (e) => e.kind,
    options: () => ["linear", "aligned", "radius", "diameter", "angular"].map((k) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) })) },
  X("measurement", "Measurement", (e) => (e.kind === "angular" ? null : e.kind === "radius" || e.kind === "diameter" ? G.dist(e.p1, e.p2) : E.dimGeometry(e).len)),
  S("textOverride", "Text override", (e) => e.text ?? ""), X("textHeight", "Text height", (e) => e.h)],
  ellipse: [...pos("center", "Center", (e) => e.c), X("major", "Major radius", (e) => G.len(e.ax)), X("minor", "Minor radius", (e) => G.len(e.ax) * e.ratio)],
  spline: [N("degree", "Degree", (e) => e.deg), N("controlPoints", "Control points", (e) => e.ctrl.length), X("length", "Length", (e) => E.entityLength(e))],
  hatch: [S("pattern", "Pattern name", (e) => e.pattern), N("scale", "Pattern scale", (e) => e.scale), A("angle", "Pattern angle", (e) => deg(e.angle || 0)), AREA("area", "Area", (e) => E.entityArea(e))],
  leader: [S("contents", "Contents", (e) => e.text ?? ""), X("height", "Text height", (e) => e.h)],
  insert: [{ key: "name", label: "Name", kind: "choice", get: blockName,
    options: (d) => Object.values(d.doc.blocks || {}).map((b) => b.name).sort().map((n) => ({ value: n, label: n })) },
  ...pos("position", "Position", (e) => e.p), N("scale", "Scale", (e) => e.s ?? 1), A("rotation", "Rotation", (e) => deg(e.rot || 0)), B("mirrored", "Mirrored", (e) => !!e.flip)],
  attdef: [S("tag", "Tag", (e) => e.tag), S("prompt", "Prompt", (e) => e.prompt ?? ""), S("value", "Default value", (e) => e.value ?? ""), X("height", "Height", (e) => e.h)],
  point: pos("position", "Position", (e) => e.p),
  xline: [...pos("base", "Base point", (e) => e.p), A("angle", "Angle", (e) => deg(Math.atan2(e.d.y, e.d.x)))],
  ray: [...pos("base", "Base point", (e) => e.p), A("angle", "Angle", (e) => deg(Math.atan2(e.d.y, e.d.x)))],
  wipeout: [N("vertices", "Vertices", (e) => e.pts.length), AREA("area", "Area", (e) => E.entityArea(e))],
  table: [N("rows", "Rows", (e) => e.rows.length), N("columns", "Columns", (e) => e.cols.length), X("textHeight", "Text height", (e) => e.h),
    X("width", "Table width", (e) => e.cols.reduce((s, w) => s + w, 0))],
  region: [N("loops", "Loops", (e) => e.loops.length), AREA("area", "Area", (e) => E.entityArea(e)), X("perimeter", "Perimeter", (e) => E.regionChildren(e).reduce((s, k) => s + E.entityLength(k), 0))],
};
TYPE_PROPS.mtext = [...TYPE_PROPS.text, X("width", "Width", (e) => e.width)];
/** Properties Quick Select offers for an object type (null = Multiple: the common ones). */
export const qsProps = (type) => [...COMMON, ...(type ? TYPE_PROPS[type] || [] : [])];

/** AutoCAD wildcards: * any text, ? one character, # a digit, @ a letter, . neither, [..] one of, [~..] none of,
 *  ~ at the start = not, ` escapes the next character, a comma separates alternatives. Upper and lower case match alike. */
export function wildcardRegex(pattern) {
  const alts = [];
  let cur = "";
  for (let i = 0; i < pattern.length; i++) { const ch = pattern[i]; if (ch === "`" && i + 1 < pattern.length) { cur += ch + pattern[++i]; continue; } if (ch === ",") { alts.push(cur); cur = ""; } else cur += ch; }
  alts.push(cur);
  const conv = (p) => {
    let neg = false, re = "";
    if (p.startsWith("~")) { neg = true; p = p.slice(1); }
    for (let i = 0; i < p.length; i++) {
      const ch = p[i];
      if (ch === "`" && i + 1 < p.length) { re += p[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); continue; }
      if (ch === "*") re += "[\\s\\S]*";
      else if (ch === "?") re += "[\\s\\S]";
      else if (ch === "#") re += "[0-9]";
      else if (ch === "@") re += "[A-Za-z]";
      else if (ch === ".") re += "[^A-Za-z0-9]";
      else if (ch === "[") {
        const end = p.indexOf("]", i + 1);
        if (end < 0) { re += "\\["; continue; }
        let body = p.slice(i + 1, end); const not = body.startsWith("~"); if (not) body = body.slice(1);
        re += `[${not ? "^" : ""}${body.replace(/[\\\]^]/g, "\\$&")}]`;
        i = end;
      } else re += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
    return { re: new RegExp(`^${re}$`, "i"), neg };
  };
  const list = alts.map(conv);
  return { test: (s) => list.some((x) => x.re.test(s) !== x.neg) };
}

const NUM_KINDS = new Set(["length", "angle", "number", "area"]);
/** Read the typed value for a property. Returns { ok, value } or { ok: false, error }. */
export function parseQsValue(prop, text, units) {
  const t = String(text ?? "").trim();
  const unit = defaultInputUnit(units?.format);
  switch (prop.kind) {
    case "length": { const r = parseLength(t, unit); return r.ok ? { ok: true, value: r.mm } : r; }
    case "angle": { const r = parseAngle(t); return r.ok ? { ok: true, value: G.normAngle(r.rad) } : r; }
    case "number": { const r = parseNumber(t); return r.ok ? { ok: true, value: r.value } : r; }
    case "area": { const r = parseNumber(t); return r.ok ? { ok: true, value: r.value * (MM_PER[unit] || 1) ** 2 } : r; }
    case "bool": {
      if (/^(yes|y|1|true)$/i.test(t)) return { ok: true, value: true };
      if (/^(no|n|0|false)$/i.test(t)) return { ok: true, value: false };
      return { ok: false, error: "Use Yes or No." };
    }
    default: return { ok: true, value: prop.norm ? prop.norm(t) : t };
  }
}
const close = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
const angleEq = (a, b) => close(a, b) || close(Math.abs(a - b), G.TAU);
/** Does an object's value pass the test? null values (a property the object does not have, such as an open polyline's area) never do. */
function passes(prop, v, op, want, wild) {
  if (op === "all") return true;
  if (v === null || v === undefined || (typeof v === "number" && !Number.isFinite(v))) return false;
  if (op === "*") return wild.test(String(v));
  if (NUM_KINDS.has(prop.kind)) {
    const eq = prop.kind === "angle" ? angleEq(v, want) : close(v, want);
    return op === "=" ? eq : op === "<>" ? !eq : op === ">" ? v > want && !eq : v < want && !eq;
  }
  const eq = prop.kind === "bool" ? v === want : String(v).toUpperCase() === String(want).toUpperCase();
  return op === "=" ? eq : !eq;
}
/**
 * Quick Select. opts: { from: ids | null (null = the whole drawing), type: qsType | null (Multiple), prop: key, op, value (text),
 * include: true (matching objects) | false (the objects that do not match), append, current: ids already selected }.
 * Returns { ids, found } (ids = the new selection; found = how many objects the test picked) or { error }.
 */
export function quickSelect(drawing, { from = null, type = null, prop = "color", op = "=", value = "", include = true, append = false, current = [] } = {}) {
  const pool = (from ? from.map((id) => drawing.get(id)).filter(Boolean) : [...drawing.visible()]).filter((e) => drawing.isEditable(e));
  const ents = type ? pool.filter((e) => qsType(e) === type) : pool;
  const p = qsProps(type).find((x) => x.key === prop);
  if (!p) return { error: "Choose a property." };
  if (!QS_OPERATORS.some((o) => o.key === op)) return { error: "Choose an operator." };
  if ((op === ">" || op === "<") && !NUM_KINDS.has(p.kind)) return { error: `${p.label} can only be compared with = or <>.` };
  if (op === "*" && p.kind !== "text") return { error: `The wildcard match works on text properties (contents, names, styles), not on ${p.label}.` };
  let want = null, wild = null;
  if (op === "*") wild = wildcardRegex(String(value ?? "").trim() || "*");
  else if (op !== "all") {
    if (p.kind === "choice" && String(value ?? "").trim() === "") return { error: "Choose a value." };
    if (NUM_KINDS.has(p.kind) && String(value ?? "").trim() === "") return { error: "Type a value." };
    const r = parseQsValue(p, value, drawing.doc.settings.units);
    if (!r.ok) return { error: r.error };
    want = r.value;
  }
  const hit = ents.filter((e) => { let v; try { v = p.get(e, drawing); } catch { v = null; } return passes(p, v, op, want, wild); });
  const hitSet = new Set(hit.map((e) => e.id));
  const picked = include ? hit.map((e) => e.id) : ents.filter((e) => !hitSet.has(e.id)).map((e) => e.id);
  const ids = append ? [...new Set([...current, ...picked])] : picked;
  return { ids, found: picked.length };
}
/** The object types present among the objects Quick Select would look at, with how many of each. */
export function qsTypesIn(ents) {
  const n = new Map();
  for (const e of ents) n.set(qsType(e), (n.get(qsType(e)) || 0) + 1);
  return [...n.entries()].map(([type, count]) => ({ type, label: qsTypeLabel(type), count })).sort((a, b) => a.label.localeCompare(b.label));
}
