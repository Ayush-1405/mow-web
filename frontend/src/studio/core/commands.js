// Mood Design Studio — the CAD command engine.
// Every way of drawing or editing (ribbon, menus, keyboard, command line, and later AI) runs one of these commands.
// A command is a generator that yields input requests; the engine answers them from clicks or typed input:
//   { want: "point",     prompt, options, base, preview(p) -> [entities], allowNone }
//   { want: "selection", prompt }
//   { want: "value",     prompt, kind: "length"|"angle"|"number", base?, acceptPoint?, options, preview(p), allowNone }
//   { want: "wait",      prompt, promise }   — waits for the promise (the 3D kernel loading); answered { value } or { error }
// The generator receives { point } | { option } | { value } | { ids } | { none: true }.
import * as G from "./geom.js";
import * as E from "./entities.js";
import * as M from "./modify.js";
import * as C from "./curves.js";
import * as H from "./hatch.js";
import { snapRef } from "./depend.js";
import { evaluate } from "./expr.js";
import * as LO from "./layout.js";
import { parsePoint } from "./coords.js";
import { defaultInputUnit, formatAngle, formatArea, formatLength, parseAngle, parseLength, parseNumber } from "./units.js";
import * as DS from "./dimstyles.js";
import { newTextProps, setCurrentTextStyle, styleOf } from "./textstyle.js";
import { getVar, isSysvar, listVars, setVar, sysvarDef, textSizeOf } from "./sysvars.js";
import * as GR from "./groups.js";
import * as RG from "./region.js";
import * as TB from "./table.js";
import * as SL from "./select.js";
import * as TE from "./textedit.js";
import * as HE from "./hatchedit.js";
import * as AR from "./arch.js";
import { archLayer, roomGeom, wallFaces, roomAt, surfaceGeom, levelText } from "./archupdate.js";
import * as LV from "./levels.js";
import * as SY from "./symbols.js";
import * as SC from "./schedules.js";
import * as WR from "./wiring.js";
import * as S3 from "./section3d.js";
import * as AS from "./archstyles.js";
import * as TG from "./tags.js";
import * as SO from "./solids.js";
import { rectSelect } from "./snap.js";

export const DEFAULT_ALIASES = Object.freeze({
  L: "LINE", PL: "PLINE", REC: "RECTANG", C: "CIRCLE", A: "ARC", M: "MOVE", CO: "COPY", CP: "COPY", RO: "ROTATE",
  SC: "SCALE", MI: "MIRROR", E: "ERASE", DEL: "ERASE", U: "UNDO", LA: "LAYER", DI: "DIST", AA: "AREA", Z: "ZOOM", P: "PAN",
  RE: "REGEN", UN: "UNITS", OS: "OSNAP", QSAVE: "SAVE", "?": "HELP", RECTANGLE: "RECTANG", POLYLINE: "PLINE", DELETE: "ERASE",
  TR: "TRIM", EX: "EXTEND", O: "OFFSET", F: "FILLET", CHA: "CHAMFER", BR: "BREAK", J: "JOIN", X: "EXPLODE", AR: "ARRAY",
  POL: "POLYGON", DT: "TEXT", T: "MTEXT", DLI: "DIMLINEAR", DAL: "DIMALIGNED", DIM: "DIMLINEAR",
  EL: "ELLIPSE", SPL: "SPLINE", H: "HATCH", BH: "HATCH", MT: "MTEXT", DRA: "DIMRADIUS", DDI: "DIMDIAMETER", DAN: "DIMANGULAR",
  LE: "LEADER", QLEADER: "LEADER", MLD: "LEADER", MLEADER: "LEADER", S: "STRETCH",
  GCH: "GCHORIZONTAL", GCV: "GCVERTICAL", GCPA: "GCPARALLEL", GCPE: "GCPERPENDICULAR", GCE: "GCEQUAL", GCC: "GCCOINCIDENT", GCF: "GCFIX",
  QC: "CAL", QUICKCALC: "CAL", LEN: "LENGTHEN",
  B: "BLOCK", I: "INSERT", ATT: "ATTDEF", ATE: "ATTEDIT", D: "DIMSTYLE", DST: "DIMSTYLE", DDIM: "DIMSTYLE", ST: "STYLE",
  LO: "LAYOUT", MV: "MVIEW", PRINT: "PLOT", PR: "PROPERTIES", MO: "PROPERTIES", PROPS: "PROPERTIES", SET: "SETVAR",
  PO: "POINT", DIV: "DIVIDE", ME: "MEASURE", XL: "XLINE", DO: "DONUT", BO: "BOUNDARY", DR: "DRAWORDER",
  G: "GROUP", MA: "MATCHPROP", PAINTER: "MATCHPROP", AL: "ALIGN", PE: "PEDIT", HE: "HATCHEDIT", WALLADD: "WALL", SLABADD: "FLOOR", FLOORADD: "FLOOR", CEILINGADD: "CEILING", LEVELSET: "LEVEL", SCHEDULEADD: "SCHEDULE", "3DO": "3DORBIT", VIEW3D: "3DORBIT", WIREADD: "WIRE", CIRCUITMANAGER: "CIRCUITS", SECTIONPLANE: "SECTION", BLDGSECTIONLINEADD: "SECTION", BLDGELEVATIONLINEADD: "ELEVATION", INTERIORELEVATION: "ELEVATION", SECUP: "SECTIONUPDATE", EXPORTGLTF: "GLTFOUT", GLBOUT: "GLTFOUT", MAT: "MATERIALS", MATBROWSEROPEN: "MATERIALS", DOORADD: "DOOR", WINDOWADD: "WINDOW", OPENINGADD: "OPENING", SPACEADD: "ROOM", COLUMNADD: "COLUMN", BEAMADD: "BEAM", TB: "TABLE", REG: "REGION", TAGDOOR: "DOORTAG", TAGWINDOW: "WINDOWTAG", EXT: "EXTRUDE", REV: "REVOLVE", UNI: "UNION", SU: "SUBTRACT", IN: "INTERSECT",
  ED: "TEXTEDIT", DDEDIT: "TEXTEDIT",
});

// ------------------------------------------------------------------------------------------------ helpers
const opt = (key, label) => ({ key, label });
function promptText(req) {
  const o = (req.options || []).filter((x) => !x.hidden);
  return `${req.prompt}${o.length ? ` or [${o.map((x) => x.label).join("/")}]` : ""}${req.defaultText ? ` <${req.defaultText}>` : ""}:`;
}
function matchOption(req, text) {
  const t = text.trim().toUpperCase();
  if (!t) return null;
  return (req.options || []).find((o) => o.key.toUpperCase() === t || o.label.toUpperCase() === t) || null;
}
const transformAll = (drawing, ids, m) => ids.map((id) => drawing.get(id)).filter(Boolean).map((e) => E.transform(e, m));
const ghost = (e) => ({ ...e, id: `~${e.id || "preview"}`, layer: e.layer || "" });

function* selectObjects(ctx, prompt = "Select objects") {
  const pre = ctx.selection().filter((id) => { const e = ctx.drawing.get(id); return e && ctx.drawing.isEditable(e); });
  if (pre.length) { ctx.setPrevious?.(pre); return pre; }   // objects selected before the command become the Previous set too
  const r = yield { want: "selection", prompt };
  if (!r.ids?.length) { ctx.message("Nothing selected."); return null; }
  return r.ids;
}

function addEntity(ctx, label, e, also = null) {
  try { return ctx.drawing.transact(label, (tx) => { const r = tx.add(e); also?.(tx); return r; }); }
  catch (err) { ctx.message(err.message); return null; }
}

// ------------------------------------------------------------------------------------------------ commands
const COMMANDS = {};
function def(name, help, run) { COMMANDS[name] = { name, help, run }; }

def("LINE", "Draw straight line segments.", function* (ctx) {
  const first = yield { want: "point", prompt: "Specify first point" };
  if (!first.point) return;
  let last = first.point;
  const made = [];
  for (;;) {
    const options = [...(made.length >= 2 ? [opt("C", "Close")] : []), ...(made.length ? [opt("U", "Undo")] : [])];
    const r = yield { want: "point", prompt: "Specify next point", options, base: last, allowNone: true, preview: (p) => [{ type: "line", a: last, b: p }] };
    if (r.none) return;
    if (r.option?.key === "U") {
      const id = made.pop();
      if (id) { ctx.drawing.transact("Undo line segment", (tx) => tx.remove(id)); last = made.length ? ctx.drawing.get(made[made.length - 1])?.b || first.point : first.point; }
      if (!made.length) last = first.point;
      continue;
    }
    const to = r.option?.key === "C" ? first.point : r.point;
    const e = addEntity(ctx, "Line", { type: "line", a: last, b: to });
    if (e) { made.push(e.id); last = to; }
    if (r.option?.key === "C") return;
  }
});

/** Direction a polyline is heading at its last point (for tangent arcs). */
function endTangent(pts, bs) {
  const n = pts.length;
  if (n < 2) return { x: 1, y: 0 };
  const P = pts[n - 2], Q = pts[n - 1], th = 4 * Math.atan(bs[n - 2] || 0);
  const d = G.normalize(G.sub(Q, P)), c = Math.cos(th / 2), sn = Math.sin(th / 2);
  return { x: d.x * c - d.y * sn, y: d.x * sn + d.y * c };            // chord direction turned by half the sweep
}
def("PLINE", "Draw a connected polyline (one object). A = arc segments (tangent), L = back to lines.", function* (ctx) {
  const first = yield { want: "point", prompt: "Specify start point" };
  if (!first.point) return;
  const pts = [first.point], bs = [];
  let arcMode = false;
  const make = (list, bulges, closed) => {
    const out = { type: "polyline", pts: list, closed };
    const b = closed ? [...bulges] : [...bulges, 0];
    if (b.some((x) => Math.abs(x) > 1e-12)) out.b = b.slice(0, list.length);
    return out;
  };
  const bulgeTo = (p) => (arcMode ? G.bulgeFromTangent(pts[pts.length - 1], endTangent(pts, bs), p) : 0);
  for (;;) {
    const options = [
      arcMode ? opt("L", "Line") : opt("A", "Arc"),
      ...(pts.length >= 2 ? [opt("C", "Close")] : []), ...(pts.length >= 2 ? [opt("U", "Undo")] : []),
    ];
    const r = yield { want: "point", prompt: arcMode ? "Specify endpoint of arc" : "Specify next point", options, base: pts[pts.length - 1], allowNone: true,
      preview: (p) => [make([...pts, p], [...bs, bulgeTo(p)], false)] };
    if (r.option?.key === "A") { arcMode = true; continue; }
    if (r.option?.key === "L") { arcMode = false; continue; }
    if (r.option?.key === "U") { pts.pop(); bs.pop(); continue; }
    if (r.none || r.option?.key === "C") {
      const closing = r.option?.key === "C";
      if (pts.length < 2) { ctx.message("A polyline needs at least two points."); return; }
      if (closing && pts.length < 3 && !arcMode && !bs.some((x) => Math.abs(x) > 1e-12)) { ctx.message("A closed polyline needs at least three points."); return; }
      addEntity(ctx, "Polyline", make(pts, closing ? [...bs, bulgeTo(pts[0])] : bs, closing));
      return;
    }
    if (G.samePoint(r.point, pts[pts.length - 1])) { ctx.message("That point is the same as the previous one."); continue; }
    bs.push(bulgeTo(r.point));
    pts.push(r.point);
  }
});

def("RECTANG", "Draw a rectangle from two corners (type @width,height for the second).", function* (ctx) {
  const a = yield { want: "point", prompt: "Specify first corner point" };
  if (!a.point) return;
  for (;;) {
    const rectPts = (p) => [a.point, { x: p.x, y: a.point.y }, p, { x: a.point.x, y: p.y }];
    const r = yield { want: "point", prompt: "Specify other corner point", base: a.point, noOrtho: true, preview: (p) => [{ type: "polyline", pts: rectPts(p), closed: true }] };
    if (!r.point) return;
    if (Math.abs(r.point.x - a.point.x) < G.TOL.zeroLength || Math.abs(r.point.y - a.point.y) < G.TOL.zeroLength) { ctx.message("A rectangle needs a width and a height."); continue; }
    addEntity(ctx, "Rectangle", { type: "polyline", pts: rectPts(r.point), closed: true });
    return;
  }
});

def("CIRCLE", "Draw a circle: centre and radius, or 2P / 3P.", function* (ctx) {
  const r0 = yield { want: "point", prompt: "Specify center point for circle", options: [opt("3P", "3P"), opt("2P", "2P")] };
  if (r0.option?.key === "3P") {
    const p1 = yield { want: "point", prompt: "Specify first point on circle" }; if (!p1.point) return;
    const p2 = yield { want: "point", prompt: "Specify second point on circle", base: p1.point }; if (!p2.point) return;
    const p3 = yield { want: "point", prompt: "Specify third point on circle", preview: (p) => { const c = G.circleFrom3(p1.point, p2.point, p); return c ? [{ type: "circle", c: c.c, r: c.r }] : []; } };
    if (!p3.point) return;
    const c = G.circleFrom3(p1.point, p2.point, p3.point);
    if (!c) { ctx.message("Those three points are in a straight line; no circle passes through them."); return; }
    addEntity(ctx, "Circle", { type: "circle", c: c.c, r: c.r });
    return;
  }
  if (r0.option?.key === "2P") {
    const p1 = yield { want: "point", prompt: "Specify first end point of circle's diameter" }; if (!p1.point) return;
    const p2 = yield { want: "point", prompt: "Specify second end point of circle's diameter", base: p1.point, preview: (p) => [{ type: "circle", c: G.mid(p1.point, p), r: G.dist(p1.point, p) / 2 }] };
    if (!p2.point) return;
    addEntity(ctx, "Circle", { type: "circle", c: G.mid(p1.point, p2.point), r: G.dist(p1.point, p2.point) / 2 });
    return;
  }
  if (!r0.point) return;
  const c = r0.point;
  let diameter = false;
  for (;;) {
    const r = yield {
      want: "value", kind: "length", acceptPoint: true, base: c, prompt: diameter ? "Specify diameter of circle" : "Specify radius of circle",
      options: diameter ? [] : [opt("D", "Diameter")], noOrtho: true,
      preview: (p) => [{ type: "circle", c, r: G.dist(c, p) / (diameter ? 2 : 1) }],
    };
    if (r.option?.key === "D") { diameter = true; continue; }
    if (r.none) return;
    const v = r.point ? G.dist(c, r.point) : r.value;
    const radius = diameter && !r.point ? v / 2 : diameter ? v / 2 : v;
    if (!(radius > 0)) { ctx.message("The radius must be greater than zero."); continue; }
    addEntity(ctx, "Circle", { type: "circle", c, r: radius });
    return;
  }
});

def("ARC", "Draw an arc through three points, or Center / start / end (counter-clockwise).", function* (ctx) {
  const r0 = yield { want: "point", prompt: "Specify start point of arc", options: [opt("C", "Center")] };
  if (r0.option?.key === "C") {
    const c = yield { want: "point", prompt: "Specify center point of arc" }; if (!c.point) return;
    const s = yield { want: "point", prompt: "Specify start point of arc", base: c.point }; if (!s.point) return;
    const r = G.dist(c.point, s.point);
    if (r < G.TOL.zeroLength) { ctx.message("The start point cannot be the centre."); return; }
    const a0 = G.normAngle(G.angleOf(c.point, s.point));
    const e = yield { want: "point", prompt: "Specify end point of arc (counter-clockwise)", base: c.point, noOrtho: true, preview: (p) => [{ type: "arc", c: c.point, r, a0, a1: G.normAngle(G.angleOf(c.point, p)) }] };
    if (!e.point) return;
    const a1 = G.normAngle(G.angleOf(c.point, e.point));
    if (Math.abs(G.ccwSweep(a0, a1)) < 1e-9) { ctx.message("The end must differ from the start."); return; }
    addEntity(ctx, "Arc", { type: "arc", c: c.point, r, a0, a1 });
    return;
  }
  if (!r0.point) return;
  const m = yield { want: "point", prompt: "Specify second point of arc", base: r0.point }; if (!m.point) return;
  const e = yield { want: "point", prompt: "Specify end point of arc", noOrtho: true, preview: (p) => { const a = G.arcFrom3(r0.point, m.point, p); return a ? [{ type: "arc", ...a }] : [{ type: "line", a: r0.point, b: p }]; } };
  if (!e.point) return;
  const a = G.arcFrom3(r0.point, m.point, e.point);
  if (!a) { ctx.message("Those three points are in a straight line; no arc passes through them."); return; }
  addEntity(ctx, "Arc", { type: "arc", ...a });
});

function* basePointAnd(ctx, verb) {
  const ids = yield* selectObjects(ctx);
  if (!ids) return null;
  ctx.setSelection(ids);
  const b = yield { want: "point", prompt: "Specify base point" };
  if (!b.point) return null;
  return { ids, base: b.point, verb };
}

def("MOVE", "Move objects by a base point and a second point.", function* (ctx) {
  const s = yield* basePointAnd(ctx); if (!s) return;
  const r = yield { want: "point", prompt: "Specify second point", base: s.base, preview: (p) => transformAll(ctx.drawing, s.ids, G.mTranslate(p.x - s.base.x, p.y - s.base.y)).map(ghost) };
  if (!r.point) return;
  const m = G.mTranslate(r.point.x - s.base.x, r.point.y - s.base.y);
  ctx.drawing.transact("Move", (tx) => transformAll(ctx.drawing, s.ids, m).forEach((e) => tx.update(e)));
  ctx.setSelection([]);                                 // as AutoCAD: the objects are no longer selected (P gives them back)
  ctx.message(`Moved ${s.ids.length} object(s).`);
});

def("COPY", "Copy objects (repeat second points; Enter to finish).", function* (ctx) {
  const s = yield* basePointAnd(ctx); if (!s) return;
  let n = 0;
  for (;;) {
    const r = yield { want: "point", prompt: "Specify second point", base: s.base, allowNone: true, preview: (p) => transformAll(ctx.drawing, s.ids, G.mTranslate(p.x - s.base.x, p.y - s.base.y)).map(ghost) };
    if (!r.point) break;
    const m = G.mTranslate(r.point.x - s.base.x, r.point.y - s.base.y);
    ctx.drawing.transact("Copy", (tx) => {
      const made = new Map();
      const pairs = transformAll(ctx.drawing, s.ids, m).map((e) => { const add = tx.add({ ...e, id: undefined, assoc: undefined }); made.set(e.id, add.id); return [ctx.drawing.get(e.id), add]; });
      rehost(tx, pairs);
      copyGroups(ctx.drawing, tx, made);
    });
    n += 1;
  }
  ctx.setSelection([]);
  if (n) ctx.message(`Made ${n} cop${n === 1 ? "y" : "ies"} of ${s.ids.length} object(s).`);
});

def("ROTATE", "Rotate objects about a base point (angle in degrees, counter-clockwise).", function* (ctx) {
  const s = yield* basePointAnd(ctx); if (!s) return;
  const r = yield { want: "value", kind: "angle", acceptPoint: true, base: s.base, noOrtho: false, prompt: "Specify rotation angle",
    preview: (p) => transformAll(ctx.drawing, s.ids, G.mRotate(G.angleOf(s.base, p), s.base)).map(ghost) };
  if (r.none) return;
  const ang = r.point ? G.angleOf(s.base, r.point) : r.value;
  ctx.drawing.transact("Rotate", (tx) => transformAll(ctx.drawing, s.ids, G.mRotate(ang, s.base)).forEach((e) => tx.update(e)));
  ctx.setSelection([]);
  ctx.message(`Rotated ${s.ids.length} object(s) by ${formatAngle(ang, ctx.units())}.`);
});

def("SCALE", "Scale objects about a base point by a factor (or Reference length).", function* (ctx) {
  const s = yield* basePointAnd(ctx); if (!s) return;
  let factor = null;
  for (;;) {
    const r = yield { want: "value", kind: "number", prompt: "Specify scale factor", options: [opt("R", "Reference")] };
    if (r.none) return;
    if (r.option?.key === "R") {
      const ref = yield { want: "value", kind: "length", acceptPoint: true, base: s.base, prompt: "Specify reference length" };
      if (ref.none) return;
      const refLen = ref.point ? G.dist(s.base, ref.point) : ref.value;
      const nl = yield { want: "value", kind: "length", acceptPoint: true, base: s.base, prompt: "Specify new length" };
      if (nl.none) return;
      const newLen = nl.point ? G.dist(s.base, nl.point) : nl.value;
      if (!(refLen > 0) || !(newLen > 0)) { ctx.message("Both lengths must be greater than zero."); continue; }
      factor = newLen / refLen;
    } else factor = r.value;
    if (!(factor > 0)) { ctx.message("The scale factor must be greater than zero."); continue; }
    break;
  }
  ctx.drawing.transact("Scale", (tx) => transformAll(ctx.drawing, s.ids, G.mScale(factor, s.base)).forEach((e) => tx.update(e)));
  ctx.setSelection([]);
  ctx.message(`Scaled ${s.ids.length} object(s) by ${factor}.`);
});

def("MIRROR", "Mirror objects about a line (keep or erase the source).", function* (ctx) {
  const ids = yield* selectObjects(ctx); if (!ids) return;
  ctx.setSelection(ids);
  const p1 = yield { want: "point", prompt: "Specify first point of mirror line" }; if (!p1.point) return;
  const p2 = yield { want: "point", prompt: "Specify second point of mirror line", base: p1.point,
    preview: (p) => (G.samePoint(p, p1.point) ? [] : transformAll(ctx.drawing, ids, G.mMirror(p1.point, p)).map(ghost)) };
  if (!p2.point) return;
  if (G.samePoint(p1.point, p2.point)) { ctx.message("The mirror line needs two different points."); return; }
  const k = yield { want: "value", kind: "option", prompt: "Erase source objects?", options: [opt("Y", "Yes"), opt("N", "No")], allowNone: true, defaultText: "N" };
  const m = G.mMirror(p1.point, p2.point);
  ctx.drawing.transact("Mirror", (tx) => {
    const pairs = [];
    for (const e of transformAll(ctx.drawing, ids, m)) {
      if (k.option?.key === "Y") tx.update(e); else pairs.push([ctx.drawing.get(e.id), tx.add({ ...e, id: undefined, assoc: undefined })]);
    }
    rehost(tx, pairs);
  });
  ctx.setSelection([]);
});

def("ERASE", "Delete objects.", function* (ctx) {
  const ids = yield* selectObjects(ctx); if (!ids) return;
  ctx.drawing.transact("Erase", (tx) => ids.forEach((id) => tx.remove(id)));
  ctx.setSelection([]);
  ctx.message(`Erased ${ids.length} object(s).`);
});

// ------------------------------------------------------------------------------------------------ Phase 3: editing tools
const CURVES = ["line", "arc", "circle", "polyline"];
/** A round text height near `h` (1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 × 10^k). */
export function niceHeight(h) {
  if (!(h > 0)) return 100;
  const k = Math.pow(10, Math.floor(Math.log10(h)));
  const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  return steps.map((s) => s * k).reduce((best, v) => (Math.abs(Math.log(v / h)) < Math.abs(Math.log(best / h)) ? v : best), k);
}
/**
 * Size and marks for a new dimension / leader. The drawing's dimension style wins; without one the text is made readable
 * at the current zoom (about 14 px tall), so a dimension never shows as lines only. The style can also give the number
 * format (fmt), the linetype and lineweight of the dimension lines and the layer new dimensions go on.
 */
export function dimProps(ctx) {
  const doc = ctx.drawing.doc;
  const st = DS.currentVars(doc);                                         // the current style with its overrides
  const worldPerPx = (ctx.view.pickTolerance?.() ?? 6) / ((ctx.view.pickPx?.() ?? 6) || 6);
  const layer = st.layer ? ctx.drawing.layerByName(st.layer) : null;      // like AutoCAD's DIMLAYER
  const look = DS.dimLook(st, niceHeight(14 * worldPerPx), DS.currentName(doc));
  const ts = newTextProps(doc, "dim").style;
  if (ts) look.style = ts; else delete look.style;
  return { ...look, ...(layer ? { layer: layer.id } : {}) };
}
const LAST = { offset: null, filletR: 0, chamferA: 0, chamferB: 0, chamferMethod: "D", chamferAngle: Math.PI / 4, lengthen: { mode: "delta", value: 0 }, polygonSides: 4, donut: { inner: 50, outer: 100 }, revcloud: { mode: "R", arc: 200 }, boundaryType: "polyline", table: { cols: 5, rows: 1, colW: null, lines: 1 }, overkill: { tol: 1e-6, ignore: [], overlap: true, endToEnd: false, polylines: true }, pedit: { fuzz: 0 }, hatch: { pattern: "ANSI31", scale: 20, angle: 0 } };

function nearestEditable(ctx, p, types) {
  const tol = ctx.view.pickTolerance?.() ?? 1;
  let best = null;
  for (const e of ctx.drawing.visible()) {
    if (types && !types.includes(e.type)) continue;
    if (!ctx.drawing.isEditable(e)) continue;
    if (!G.bboxContainsPoint(ctx.drawing.bbox(e.id), p, tol)) continue;
    const d = E.hitDistance(e, p, tol);
    if (d <= tol && (!best || d < best.d)) best = { id: e.id, d };
  }
  return best ? ctx.drawing.get(best.id) : null;
}
/** Click an object (no snapping). Returns { e, point } or the raw answer for Enter / an option. */
function* pickObject(ctx, prompt, { types = CURVES, options = [], allowNone = true, what = "a line, arc, circle or polyline" } = {}) {
  for (;;) {
    const r = yield { want: "point", pick: true, prompt, options, allowNone };
    if (r.none || r.option) return r;
    const e = nearestEditable(ctx, r.point, types);
    if (!e) { ctx.message(`Nothing to pick there — click on ${what}.`); continue; }
    return { e, point: r.point };
  }
}
/** Every visible object near e (the cutting / boundary edges for TRIM and EXTEND). */
function edgesNear(ctx, e, grow = 0) {
  const b = E.bbox(e);
  const box = { minX: b.minX - grow, minY: b.minY - grow, maxX: b.maxX + grow, maxY: b.maxY + grow };
  const out = [];
  for (const o of ctx.drawing.visible()) if (o.id !== e.id && G.bboxOverlaps(box, ctx.drawing.bbox(o.id))) out.push(o);
  return out;
}
function applyResult(ctx, label, res, removeId) {
  if (res.error) { ctx.message(res.error); return false; }
  try {
    ctx.drawing.transact(label, (tx) => {
      if (res.remove === true && removeId) tx.remove(removeId);
      else if (Array.isArray(res.remove)) res.remove.forEach((id) => tx.remove(id));
      for (const u of [].concat(res.update || [])) tx.update(u);
      for (const a of [].concat(res.add || [])) tx.add({ ...a, id: undefined });
    });
    return true;
  } catch (err) { ctx.message(err.message); return false; }
}

def("TRIM", "Trim objects back to where other objects cross them (click the part to remove; every object is a cutting edge).", function* (ctx) {
  ctx.message("Click the parts to trim away. Press Enter when done.");
  for (;;) {
    const r = yield* pickObject(ctx, "Select object to trim", { types: [...CURVES, "xline", "ray"], what: "a line, arc, circle, polyline, construction line or ray" });
    if (!r.e) return;
    applyResult(ctx, "Trim", M.trim(r.e, r.point, edgesNear(ctx, r.e)), r.e.id);
  }
});

def("EXTEND", "Extend lines, arcs and open polylines to the nearest object (click near the end to extend).", function* (ctx) {
  ctx.message("Click near the end you want to extend. Press Enter when done.");
  for (;;) {
    const r = yield* pickObject(ctx, "Select object to extend", { types: ["line", "arc", "polyline"], what: "a line, arc or open polyline" });
    if (!r.e) return;
    applyResult(ctx, "Extend", M.extend(r.e, r.point, [...ctx.drawing.visible()]));
  }
});

def("OFFSET", "Make a parallel copy at a distance (lines, arcs, circles, polylines).", function* (ctx) {
  let dist = LAST.offset;
  for (;;) {
    const r = yield { want: "value", kind: "length", acceptPoint: true, prompt: "Specify offset distance", defaultText: dist ? formatLength(dist, ctx.units()) : undefined, allowNone: true };
    if (r.none) { if (dist) break; return; }
    if (r.point) {
      const r2 = yield { want: "point", prompt: "Specify second point", base: r.point };
      if (!r2.point) return;
      dist = G.dist(r.point, r2.point);
    } else dist = r.value;
    if (dist > 0) break;
    ctx.message("The offset distance must be greater than zero.");
  }
  LAST.offset = dist;
  for (;;) {
    const s = yield* pickObject(ctx, "Select object to offset");
    if (!s.e) return;
    const side = yield { want: "point", prompt: "Specify point on side to offset", noOrtho: true,
      preview: (p) => { const o = M.offset(s.e, dist, p); return o.add ? [o.add] : []; } };
    if (!side.point) return;
    applyResult(ctx, "Offset", M.offset(s.e, dist, side.point));
  }
});

def("FILLET", "Round (or square up, radius 0) the corner between two lines; P = every corner of a polyline.", function* (ctx) {
  for (;;) {
    ctx.message(`Fillet radius = ${formatLength(LAST.filletR, ctx.units())}`);
    const a = yield* pickObject(ctx, "Select first line", { types: ["line"], options: [opt("R", "Radius"), opt("P", "Polyline")], allowNone: true, what: "a line" });
    if (a.option?.key === "P") {
      const s2 = yield* pickObject(ctx, "Select 2D polyline", { types: ["polyline"], allowNone: false, what: "a polyline" });
      if (!s2.e) return;
      const res = M.filletPolyline(s2.e, LAST.filletR);
      if (applyResult(ctx, "Fillet polyline", res)) ctx.message(`${res.filleted} corner${res.filleted === 1 ? " was" : "s were"} filleted${res.skipped ? `; ${res.skipped} too short for this radius` : ""}.`);
      return;
    }
    if (a.option?.key === "R") {
      const v = yield { want: "value", kind: "length", prompt: "Specify fillet radius", defaultText: formatLength(LAST.filletR, ctx.units()), allowNone: true };
      if (!v.none) { if (v.value >= 0) LAST.filletR = v.value; else ctx.message("The radius cannot be negative."); }
      continue;
    }
    if (!a.e) return;
    ctx.setSelection([a.e.id]);
    const b = yield* pickObject(ctx, "Select second line", { types: ["line"], what: "a line" });
    ctx.setSelection([]);
    if (!b.e) return;
    applyResult(ctx, "Fillet", M.fillet(a.e, a.point, b.e, b.point, LAST.filletR));
    return;
  }
});

def("CHAMFER", "Cut the corner between two lines at two distances (D) or a distance and an angle (A); P = every corner of a polyline.", function* (ctx) {
  for (;;) {
    const u = ctx.units();
    ctx.message(LAST.chamferMethod === "A"
      ? `Chamfer length = ${formatLength(LAST.chamferA, u)}, angle = ${formatAngle(LAST.chamferAngle, u)}`
      : `Chamfer distances = ${formatLength(LAST.chamferA, u)}, ${formatLength(LAST.chamferB, u)}`);
    const a = yield* pickObject(ctx, "Select first line", { types: ["line"], options: [opt("D", "Distance"), opt("A", "Angle"), opt("P", "Polyline")], what: "a line" });
    if (a.option?.key === "D") {
      const v1 = yield { want: "value", kind: "length", prompt: "Specify first chamfer distance", defaultText: formatLength(LAST.chamferA, u), allowNone: true };
      if (!v1.none) LAST.chamferA = Math.max(0, v1.value);
      const v2 = yield { want: "value", kind: "length", prompt: "Specify second chamfer distance", defaultText: formatLength(LAST.chamferA, u), allowNone: true };
      LAST.chamferB = v2.none ? LAST.chamferA : Math.max(0, v2.value);
      LAST.chamferMethod = "D";
      continue;
    }
    if (a.option?.key === "A") {
      const v1 = yield { want: "value", kind: "length", prompt: "Specify chamfer length on the first line", defaultText: formatLength(LAST.chamferA, u), allowNone: true };
      if (!v1.none) LAST.chamferA = Math.max(0, v1.value);
      const v2 = yield { want: "value", kind: "angle", prompt: "Specify chamfer angle from the first line", defaultText: formatAngle(LAST.chamferAngle, u), allowNone: true };
      if (!v2.none) { if (v2.value > 0 && v2.value < Math.PI) LAST.chamferAngle = v2.value; else ctx.message("The angle must be between 0° and 180°."); }
      LAST.chamferMethod = "A";
      continue;
    }
    if (a.option?.key === "P") {
      if (LAST.chamferMethod === "A") { ctx.message("Polyline chamfers use two distances: set them with D first."); continue; }
      const s2 = yield* pickObject(ctx, "Select 2D polyline", { types: ["polyline"], allowNone: false, what: "a polyline" });
      if (!s2.e) return;
      const res = M.chamferPolyline(s2.e, LAST.chamferA, LAST.chamferB);
      if (applyResult(ctx, "Chamfer polyline", res)) ctx.message(`${res.chamfered} corner${res.chamfered === 1 ? " was" : "s were"} chamfered${res.skipped ? `; ${res.skipped} too short for these distances` : ""}.`);
      return;
    }
    if (!a.e) return;
    ctx.setSelection([a.e.id]);
    const b = yield* pickObject(ctx, "Select second line", { types: ["line"], what: "a line" });
    ctx.setSelection([]);
    if (!b.e) return;
    let d2 = LAST.chamferB;
    if (LAST.chamferMethod === "A") {
      const r = M.chamferDistanceFromAngle(a.e, a.point, b.e, b.point, LAST.chamferA, LAST.chamferAngle);
      if (r.error) { ctx.message(r.error); return; }
      d2 = r.d2;
    }
    applyResult(ctx, "Chamfer", M.chamfer(a.e, a.point, b.e, b.point, LAST.chamferA, d2));
    return;
  }
});

def("LENGTHEN", "Change the length of lines, arcs and open polylines: DElta (add / remove), Percent, Total (new length) or DYnamic (drag the end).", function* (ctx) {
  const u = () => ctx.units();
  const L = LAST.lengthen;
  const OPTS = [opt("DE", "DElta"), opt("P", "Percent"), opt("T", "Total"), opt("DY", "DYnamic")];
  const describe = () => (L.mode === "delta" ? `Delta = ${formatLength(L.value, u())}` : L.mode === "deltaAngle" ? `Delta angle = ${formatAngle(L.value, u())}`
    : L.mode === "percent" ? `Percent = ${L.value}%` : L.mode === "total" ? `Total length = ${formatLength(L.value, u())}`
    : L.mode === "totalAngle" ? `Total angle = ${formatAngle(L.value, u())}` : "Dynamic");
  for (;;) {
    const r = yield* pickObject(ctx, "Select an object to measure", { options: OPTS, types: ["line", "arc", "polyline"], what: "a line, arc or polyline" });
    if (r.none) return;
    if (r.e) {
      const len = M.curveLength(r.e);
      if (len === null) { ctx.message("A closed polyline has no ends to lengthen."); continue; }
      ctx.message(`Current length: ${formatLength(len, u())}${r.e.type === "arc" ? `, included angle: ${formatAngle(G.ccwSweep(r.e.a0, r.e.a1), u())}` : ""}`);
      continue;
    }
    const k = r.option.key;
    if (k === "DE") {
      const v = yield { want: "value", kind: "length", prompt: "Enter delta length (negative shortens)", options: [opt("A", "Angle")], defaultText: L.mode === "delta" ? formatLength(L.value, u()) : undefined, allowNone: true };
      if (v.option?.key === "A") {
        const a = yield { want: "value", kind: "angle", prompt: "Enter delta angle", allowNone: false };
        if (a.none) continue; L.mode = "deltaAngle"; L.value = a.value;
      } else if (!v.none) { L.mode = "delta"; L.value = v.value; }
      else if (L.mode !== "delta") continue;
    } else if (k === "P") {
      const v = yield { want: "value", kind: "number", prompt: "Enter percentage length", allowNone: true };
      if (v.none) continue;
      if (!(v.value > 0)) { ctx.message("The percentage must be above zero."); continue; }
      L.mode = "percent"; L.value = v.value;
    } else if (k === "T") {
      const v = yield { want: "value", kind: "length", prompt: "Specify total length", options: [opt("A", "Angle")], allowNone: true };
      if (v.option?.key === "A") {
        const a = yield { want: "value", kind: "angle", prompt: "Specify total angle", allowNone: false };
        if (a.none) continue; L.mode = "totalAngle"; L.value = a.value;
      } else if (v.none) continue;
      else { if (!(v.value > 0)) { ctx.message("The total length must be above zero."); continue; } L.mode = "total"; L.value = v.value; }
    } else if (k === "DY") L.mode = "dynamic";
    ctx.message(describe());
    // change objects until Enter
    for (;;) {
      const t = yield* pickObject(ctx, "Select an object to change (click near the end to change)", { types: ["line", "arc", "polyline"], what: "a line, arc or polyline" });
      if (t.none || !t.e) return;
      if (L.mode === "dynamic") {
        const e = t.e;
        ctx.setSelection([e.id]);
        const p = yield { want: "point", prompt: "Specify new end point", preview: (c) => { const x = M.lengthen(e, t.point, "dynamic", c); return x.error ? [] : [ghost(x.update)]; } };
        ctx.setSelection([]);
        if (!p.point) return;
        applyResult(ctx, "Lengthen", M.lengthen(e, t.point, "dynamic", p.point));
      } else applyResult(ctx, "Lengthen", M.lengthen(t.e, t.point, L.mode, L.value));
    }
  }
});

def("BREAK", "Remove the part of an object between two points (Enter at the second point splits it there).", function* (ctx) {
  const a = yield* pickObject(ctx, "Select object (the click is the first break point)", { allowNone: false });
  if (!a.e) return;
  const b = yield { want: "point", prompt: "Specify second break point (Enter = break at the first point)", allowNone: true };
  applyResult(ctx, "Break", M.breakAt(a.e, a.point, b.point || a.point), a.e.id);
});

def("JOIN", "Join lines and open polylines that meet end to end into polylines.", function* (ctx) {
  const ids = yield* selectObjects(ctx); if (!ids) return;
  const res = M.join(ids.map((id) => ctx.drawing.get(id)).filter(Boolean));
  if (applyResult(ctx, "Join", res)) { ctx.setSelection([]); ctx.message(`Joined ${res.joined} objects into ${res.add.length} polyline(s).`); }
});

def("EXPLODE", "Break polylines into lines and dimensions into lines and text.", function* (ctx) {
  const ids = yield* selectObjects(ctx); if (!ids) return;
  let n = 0;
  try {
    ctx.drawing.transact("Explode", (tx) => {
      for (const id of ids) {
        const e = ctx.drawing.get(id);
        const parts = e && M.explode(e, ctx.units());
        if (!parts) continue;
        if (parts.error) throw new Error(parts.error);
        tx.remove(id); parts.forEach((p) => tx.add({ ...p, id: undefined })); n++;
      }
    });
  } catch (err) { ctx.message(err.message); return; }
  ctx.setSelection([]);
  ctx.message(n ? `Exploded ${n} object(s).` : "Nothing to explode (blocks, polylines, dimensions, leaders, multiline text and hatches can be exploded).");
});

def("ARRAY", "Copy objects in rows and columns, or around a centre (Polar).", function* (ctx) {
  const ids = yield* selectObjects(ctx); if (!ids) return;
  const ents = ids.map((id) => ctx.drawing.get(id)).filter(Boolean);
  const t = yield { want: "value", kind: "option", prompt: "Enter array type", options: [opt("R", "Rectangular"), opt("P", "Polar")], allowNone: true, defaultText: "R" };
  let out;
  if (t.option?.key === "P") {
    const c = yield { want: "point", prompt: "Specify center point of array" }; if (!c.point) return;
    const n = yield { want: "value", kind: "number", prompt: "Enter number of items (including the original)", defaultText: "6", allowNone: true };
    const count = n.none ? 6 : Math.round(n.value);
    if (!(count >= 2 && count <= 1000)) { ctx.message("Use between 2 and 1000 items."); return; }
    const f = yield { want: "value", kind: "angle", prompt: "Specify the angle to fill (+ = counter-clockwise)", defaultText: "360", allowNone: true };
    const fill = f.none ? G.TAU : f.value;
    if (Math.abs(fill) < 1e-9) { ctx.message("The fill angle cannot be zero."); return; }
    out = M.polarArray(ents, c.point, count, fill);
  } else {
    const r = yield { want: "value", kind: "number", prompt: "Enter the number of rows", defaultText: "1", allowNone: true };
    const c = yield { want: "value", kind: "number", prompt: "Enter the number of columns", defaultText: "1", allowNone: true };
    const rows = r.none ? 1 : Math.round(r.value), cols = c.none ? 1 : Math.round(c.value);
    if (!(rows >= 1 && cols >= 1 && rows * cols >= 2 && rows * cols <= 10000)) { ctx.message("Use at least 2 and at most 10,000 items."); return; }
    let dy = 0, dx = 0;
    if (rows > 1) { const v = yield { want: "value", kind: "length", prompt: "Specify the distance between rows" }; if (v.none) return; dy = v.value; }
    if (cols > 1) { const v = yield { want: "value", kind: "length", prompt: "Specify the distance between columns" }; if (v.none) return; dx = v.value; }
    out = M.rectArray(ents, rows, cols, dy, dx);
  }
  if (ctx.drawing.count + out.length > 200000) { ctx.message("That array would pass the 200,000-object limit."); return; }
  try {
    ctx.drawing.transact("Array", (tx) => {
      const added = out.map((e) => tx.add(e));
      for (let k = 0; k < added.length; k += ents.length) rehost(tx, ents.map((src, i) => [src, added[k + i]]));
    });
  }
  catch (err) { ctx.message(err.message); return; }
  ctx.message(`Made ${out.length} copies (they are separate objects, not a linked array).`);
});

def("POLYGON", "Draw a regular polygon (Inscribed in / Circumscribed about a circle).", function* (ctx) {
  const n = yield { want: "value", kind: "number", prompt: "Enter number of sides", defaultText: String(LAST.polygonSides), allowNone: true };
  const sides = n.none ? LAST.polygonSides : Math.round(n.value);
  if (!(sides >= 3 && sides <= 1024)) { ctx.message("A polygon needs 3 to 1024 sides."); return; }
  LAST.polygonSides = sides;
  const c = yield { want: "point", prompt: "Specify center of polygon" }; if (!c.point) return;
  const k = yield { want: "value", kind: "option", prompt: "Enter an option", options: [opt("I", "Inscribed in circle"), opt("C", "Circumscribed about circle")], allowNone: true, defaultText: "I" };
  const inscribed = k.option?.key !== "C";
  const make = (rad, ang) => ({ type: "polyline", pts: M.polygonPoints(c.point, sides, rad, inscribed, ang), closed: true });
  const r = yield { want: "value", kind: "length", acceptPoint: true, base: c.point, prompt: "Specify radius of circle", noOrtho: true,
    preview: (p) => (G.dist(c.point, p) > 0 ? [make(G.dist(c.point, p), G.angleOf(c.point, p))] : []) };
  if (r.none) return;
  const rad = r.point ? G.dist(c.point, r.point) : r.value;
  if (!(rad > 0)) { ctx.message("The radius must be greater than zero."); return; }
  addEntity(ctx, "Polygon", make(rad, r.point ? G.angleOf(c.point, r.point) : Math.PI / 2));
});

/** Ask for a text style name and make it current (the Style option of TEXT). Returns true when it changed. */
function* chooseTextStyle(ctx, which = "text") {
  const doc = ctx.drawing.doc;
  const cur = styleOf(doc.textStyles, which === "leader" ? doc.settings.leaderTextStyle || doc.settings.textStyle : doc.settings.textStyle).name;
  const v = yield { want: "value", kind: "text", prompt: `Enter style name (${doc.textStyles.map((x) => x.name).slice(0, 12).join(", ")}${doc.textStyles.length > 12 ? ", …" : ""})`, defaultText: cur, allowNone: true };
  if (v.none || !String(v.value || "").trim()) return false;
  const err = setCurrentTextStyle(ctx.drawing, String(v.value).trim(), which);
  ctx.message(err || `Current text style: ${styleOf(doc.textStyles, String(v.value).trim()).name}.`);
  return !err;
}

def("TEXT", "Write a line of text (start point, height, rotation, then type the text). Style option: choose the text style.", function* (ctx) {
  let s;
  for (;;) {
    s = yield { want: "point", prompt: `Specify start point of text (style ${styleOf(ctx.drawing.doc.textStyles, ctx.drawing.doc.settings.textStyle).name})`, options: [opt("S", "Style")] };
    if (s.option?.key === "S") { yield* chooseTextStyle(ctx); continue; }
    break;
  }
  if (!s.point) return;
  const tp = newTextProps(ctx.drawing.doc);
  // a style with a fixed height gives the height (AutoCAD does not ask for it then)
  const textSize = textSizeOf(ctx.drawing.doc);
  const h = tp.h > 0 ? { value: tp.h } : yield { want: "value", kind: "length", acceptPoint: true, base: s.point, prompt: "Specify height", defaultText: formatLength(textSize, ctx.units()), allowNone: true };
  const height = h.none ? textSize : h.point ? G.dist(s.point, h.point) : h.value;
  if (!(height > 0)) { ctx.message("The text height must be greater than zero."); return; }
  let newSize = !(tp.h > 0) && height !== textSize ? height : null;      // a typed height becomes TEXTSIZE (with the first line)
  const a = yield { want: "value", kind: "angle", acceptPoint: true, base: s.point, prompt: "Specify rotation angle of text", defaultText: "0", allowNone: true };
  const rot = a.none ? 0 : a.point ? G.angleOf(s.point, a.point) : a.value;
  let at = s.point;
  for (;;) {
    const t = yield { want: "value", kind: "text", prompt: "Enter text (Enter on an empty line to finish)", allowNone: true };
    if (t.none || !t.value) return;
    const size = newSize; newSize = null;
    addEntity(ctx, "Text", { type: "text", p: at, h: height, rot: G.normAngle(rot), value: t.value.slice(0, 20000), hAlign: "left", vAlign: "baseline", ...(tp.style ? { style: tp.style } : {}) },
      size ? (tx) => tx.set("settings.textSize", size) : null);
    at = G.add(at, G.mul({ x: Math.sin(rot), y: -Math.cos(rot) }, height * E.TEXT_LINE_SPACING));   // next line below
  }
});

function* dimCommand(ctx, kind) {
  const p1 = yield { want: "point", prompt: "Specify first extension line origin" }; if (!p1.point) return;
  const assocOn = ctx.drawing.doc.settings.dimAssoc !== 1;                 // DIMASSOC 1: new dimensions do not follow objects
  const r1 = assocOn ? snapRef(ctx.drawing, p1.snap) : null;
  const p2 = yield { want: "point", prompt: "Specify second extension line origin", base: p1.point }; if (!p2.point) return;
  const r2 = assocOn ? snapRef(ctx.drawing, p2.snap) : null;
  const assoc = r1 || r2 ? { ...(r1 ? { p1: r1 } : {}), ...(r2 ? { p2: r2 } : {}) } : null;
  if (G.samePoint(p1.point, p2.point)) { ctx.message("The two points are the same."); return; }
  let force = null;
  const linearRot = (at) => {
    if (force !== null) return force;
    const minX = Math.min(p1.point.x, p2.point.x), maxX = Math.max(p1.point.x, p2.point.x);
    const minY = Math.min(p1.point.y, p2.point.y), maxY = Math.max(p1.point.y, p2.point.y);
    if (at.x >= minX && at.x <= maxX) return 0;                    // above / below -> horizontal
    if (at.y >= minY && at.y <= maxY) return Math.PI / 2;          // left / right -> vertical
    const m = G.mid(p1.point, p2.point);
    return Math.abs(at.y - m.y) >= Math.abs(at.x - m.x) ? 0 : Math.PI / 2;
  };
  // DIMUPT (Fit tab, "Place text manually"): the click that places the dimension line also places the text along it
  const upt = !!DS.currentVars(ctx.drawing.doc).upt;
  const make = (at) => ({ type: "dim", kind, p1: p1.point, p2: p2.point, at, rot: kind === "linear" ? linearRot(at) : 0, ...dimProps(ctx), ...(upt ? { tp: at } : {}) });
  for (;;) {
    const options = [...(kind === "linear" ? [opt("H", "Horizontal"), opt("V", "Vertical")] : []), opt("T", "Text height")];
    const r = yield { want: "point", prompt: "Specify dimension line location", options, noOrtho: true, preview: (p) => [make(p)] };
    if (r.option?.key === "H") { force = 0; continue; }
    if (r.option?.key === "V") { force = Math.PI / 2; continue; }
    if (r.option?.key === "T") {
      const v = yield { want: "value", kind: "length", prompt: "Specify dimension text height (for this drawing)", defaultText: formatLength(dimProps(ctx).h, ctx.units()), allowNone: true };
      const ds = ctx.drawing.doc.settings.dimStyle || {};
      if (!v.none && v.value > 0) ctx.drawing.transact("Dimension style", (tx) => tx.set("settings.dimStyle", { ...ds, textHeight: v.value / (ds.scale > 0 ? ds.scale : 1) }));
      continue;
    }
    if (!r.point) return;
    const e = addEntity(ctx, "Dimension", { ...make(r.point), ...(assoc ? { assoc } : {}) });
    if (e) ctx.message(`Dimension = ${E.dimGeometry(e, ctx.units()).measure}${assoc ? " (follows the objects it measures)" : ""}`);
    return;
  }
}
// -DIMSTYLE: AutoCAD's command-line dimension styles (the dialog is DIMSTYLE / D)
def("-DIMSTYLE", "Dimension styles on the command line: Save the current settings as a style, Restore one, STatus, Variables, Apply to dimensions, ? to list.", function* (ctx) {
  const doc = () => ctx.drawing.doc;
  const say = (rows) => rows.forEach((r) => ctx.message(`${r.variable.padEnd(16)} ${String(r.a).padEnd(18)} ${r.description}`));
  ctx.message(`Current dimension style: ${DS.currentName(doc())}${DS.hasOverrides(doc()) ? " (with overrides)" : ""}`);
  const o = yield { want: "value", kind: "option", prompt: "Enter a dimension style option", options: [opt("S", "Save"), opt("R", "Restore"), opt("ST", "STatus"), opt("V", "Variables"), opt("A", "Apply"), opt("?", "?")], allowNone: true, defaultText: "Restore" };
  const key = o.none ? "R" : o.option?.key;
  if (key === "?") { ctx.message(`Dimension styles: ${DS.stylesOf(doc()).map((x) => x.name).join(", ")}`); return; }
  if (key === "ST") { ctx.message(`Dimension variables now (${DS.currentName(doc())}${DS.hasOverrides(doc()) ? " with overrides" : ""}):`); say(DS.compareStyles(DS.currentVars(doc()))); return; }
  if (key === "A") {
    const r = yield { want: "selection", prompt: "Select objects" };
    const ids = (r.ids || []).filter((id) => ctx.drawing.get(id)?.type === "dim" && ctx.drawing.isEditable(ctx.drawing.get(id)));
    if (!ids.length) { ctx.message("No dimensions selected."); return; }
    const n = DS.applyStyleToDims(ctx.drawing, ids, DS.currentName(doc()));
    ctx.message(`${n} dimension(s) now in style ${DS.currentName(doc())}.`);
    return;
  }
  if (key === "S") {
    for (;;) {
      const t = yield { want: "value", kind: "text", prompt: "Enter name for new dimension style or [?]", allowNone: true };
      if (t.none || !t.value?.trim()) return;
      const name = t.value.trim();
      if (name === "?") { ctx.message(`Dimension styles: ${DS.stylesOf(doc()).map((x) => x.name).join(", ")}`); continue; }
      const existing = DS.findStyle(doc(), name);
      try {
        if (existing) {
          const k = yield { want: "value", kind: "option", prompt: "That name is already in use, redefine it?", options: [opt("Y", "Yes"), opt("N", "No")], allowNone: true, defaultText: "N" };
          if (k.option?.key !== "Y") return;
          const n = DS.modifyStyle(ctx.drawing, existing.name, DS.currentVars(doc()));
          DS.setCurrent(ctx.drawing, existing.name);
          ctx.message(`Dimension style ${existing.name} redefined${n ? `: ${n} dimension(s) updated` : ""}.`);
        } else {
          const err = DS.styleNameError(name, DS.stylesOf(doc()));
          if (err) { ctx.message(err); continue; }
          DS.createStyle(ctx.drawing, name, null, DS.currentVars(doc()));
          DS.setCurrent(ctx.drawing, name);
          ctx.message(`Dimension style ${name} saved and made current.`);
        }
      } catch (e) { ctx.message(e.message); }
      return;
    }
  }
  // Restore / Variables: a style by name, or Enter and pick a dimension (its style)
  for (;;) {
    const t = yield { want: "value", kind: "text", prompt: "Enter a dimension style name, [?] or <select dimension>", allowNone: true };
    let name;
    if (t.none || !t.value?.trim()) {
      const r = yield* pickObject(ctx, "Select dimension", { types: ["dim"], what: "a dimension" });
      if (!r.e) return;
      name = r.e.dstyle || DS.STANDARD;
    } else name = t.value.trim();
    if (name === "?") { ctx.message(`Dimension styles: ${DS.stylesOf(doc()).map((x) => x.name).join(", ")}`); continue; }
    const st = DS.findStyle(doc(), name);
    if (!st) { ctx.message(`No dimension style named ${name}.`); continue; }
    if (key === "V") { ctx.message(`Dimension style ${st.name}:`); say(DS.compareStyles(DS.savedVars(doc(), st.name))); return; }
    try { DS.setCurrent(ctx.drawing, st.name); ctx.message(`Current dimension style: ${st.name}.`); } catch (e) { ctx.message(e.message); }
    return;
  }
});
def("DIMLINEAR", "Horizontal or vertical dimension between two points.", function* (ctx) { yield* dimCommand(ctx, "linear"); });
def("DIMALIGNED", "Dimension parallel to the two points.", function* (ctx) { yield* dimCommand(ctx, "aligned"); });


// ------------------------------------------------------------------ Phase 3 batch 2: curves, hatch, annotation, stretch
def("ELLIPSE", "Draw an ellipse by its axes (or Center), or an elliptical Arc.", function* (ctx) {
  let isArc = false;
  let r0 = yield { want: "point", prompt: "Specify axis endpoint of ellipse", options: [opt("A", "Arc"), opt("C", "Center")] };
  if (r0.option?.key === "A") { isArc = true; r0 = yield { want: "point", prompt: "Specify axis endpoint of elliptical arc", options: [opt("C", "Center")] }; }
  let c, ax;
  if (r0.option?.key === "C") {
    const rc = yield { want: "point", prompt: "Specify center of ellipse" }; if (!rc.point) return;
    const re = yield { want: "point", prompt: "Specify endpoint of axis", base: rc.point, preview: (p) => [{ type: "line", a: rc.point, b: p }] }; if (!re.point) return;
    c = rc.point; ax = G.sub(re.point, c);
  } else {
    if (!r0.point) return;
    const r1 = yield { want: "point", prompt: "Specify other endpoint of axis", base: r0.point, preview: (p) => [{ type: "line", a: r0.point, b: p }] }; if (!r1.point) return;
    c = G.mid(r0.point, r1.point); ax = G.sub(r1.point, c);
  }
  const A = G.len(ax);
  if (A < G.TOL.zeroLength) { ctx.message("The axis needs two different points."); return; }
  const shape = (b) => {
    if (!(b > G.TOL.zeroLength)) return null;
    if (b <= A) return { type: "ellipse", c, ax, ratio: b / A, t0: 0, t1: G.TAU };
    return { type: "ellipse", c, ax: G.mul({ x: -ax.y, y: ax.x }, b / A), ratio: A / b, t0: 0, t1: G.TAU };   // the other axis is the longer one
  };
  const rb = yield { want: "value", kind: "length", acceptPoint: true, base: c, noOrtho: true, prompt: "Specify distance to other axis",
    preview: (p) => { const e = shape(G.dist(c, p)); return e ? [e] : []; } };
  if (rb.none) return;
  const full = shape(rb.point ? G.dist(c, rb.point) : rb.value);
  if (!full) { ctx.message("The other axis must be longer than zero."); return; }
  if (!isArc) { addEntity(ctx, "Ellipse", full); return; }
  // angles are measured from the major axis, counter-clockwise (as in AutoCAD)
  const rot = Math.atan2(full.ax.y, full.ax.x);
  const param = (theta) => Math.atan2(Math.sin(theta), full.ratio * Math.cos(theta));
  const angleOfPoint = (p) => G.angleOf(c, p) - rot;
  const s0 = yield { want: "value", kind: "angle", acceptPoint: true, base: c, noOrtho: true, prompt: "Specify start angle", preview: (p) => [{ type: "line", a: c, b: p }] };
  if (s0.none) return;
  const t0 = param(s0.point ? angleOfPoint(s0.point) : s0.value);
  const s1 = yield { want: "value", kind: "angle", acceptPoint: true, base: c, noOrtho: true, prompt: "Specify end angle",
    preview: (p) => [{ ...full, t0: G.normAngle(t0), t1: G.normAngle(param(angleOfPoint(p))) }] };
  if (s1.none) return;
  const t1 = param(s1.point ? angleOfPoint(s1.point) : s1.value);
  if (Math.abs(G.ccwSweep(t0, t1)) < 1e-9) { ctx.message("The end angle must differ from the start angle."); return; }
  addEntity(ctx, "Elliptical arc", { ...full, t0: G.normAngle(t0), t1: G.normAngle(t1) });
});

def("SPLINE", "Draw a smooth curve through the points you pick (fit points).", function* (ctx) {
  const first = yield { want: "point", prompt: "Specify first point" };
  if (!first.point) return;
  const pts = [first.point];
  const curve = (list) => { const s2 = C.splineThrough(list); return s2 ? { type: "spline", ...s2 } : null; };
  for (;;) {
    const options = pts.length >= 2 ? [opt("U", "Undo")] : [];
    const r = yield { want: "point", prompt: pts.length >= 2 ? "Enter next point (Enter to finish)" : "Enter next point", options, base: pts[pts.length - 1], allowNone: true,
      preview: (p) => { const c = curve([...pts, p]); return c ? [c] : [{ type: "line", a: pts[pts.length - 1], b: p }]; } };
    if (r.option?.key === "U") { if (pts.length > 1) pts.pop(); continue; }
    if (r.none) break;
    if (G.samePoint(r.point, pts[pts.length - 1])) { ctx.message("That point is the same as the previous one."); continue; }
    if (pts.length >= C.MAX_FIT_POINTS) { ctx.message(`A spline can pass through up to ${C.MAX_FIT_POINTS} points.`); break; }
    pts.push(r.point);
  }
  if (pts.length < 2) { ctx.message("A spline needs at least two points."); return; }
  const e = curve(pts);
  if (!e) { ctx.message("Those points do not make a curve."); return; }
  addEntity(ctx, "Spline", e);
});

const BOUNDARY_TYPES = ["line", "polyline", "circle", "arc", "ellipse", "spline"];
/** Closed area around p from the visible objects (searching outwards until the area is found whole). */
export function findBoundary(drawing, p, startSize = 3000) {
  const ext = drawing.extents();
  if (!ext) return { error: "There are no objects around that point." };
  let last = { error: "No closed boundary was found around that point." };
  for (let size = startSize; ; size *= 4) {
    const box = { minX: p.x - size, minY: p.y - size, maxX: p.x + size, maxY: p.y + size };
    const segs = [];
    for (const e of drawing.visible()) {
      if (!G.bboxOverlaps(box, drawing.bbox(e.id))) continue;
      const flat = (x, depth = 0) => { const parts = depth < 16 && E.partsOf(x); return parts ? parts.flatMap((c) => flat(c, depth + 1)) : [x]; };
      for (const x of flat(e)) if (BOUNDARY_TYPES.includes(x.type)) segs.push(...H.boundarySegments(x, E.curvePoints));
      if (segs.length > 60000) return { error: "There are too many objects around that point. Zoom in or use Select objects." };
    }
    const r = H.regionAt(segs, p);
    const whole = G.bboxContains(box, ext);
    if (r.loops) {
      const b = G.bboxOf(r.loops[0]);
      if (whole || (b.minX > box.minX && b.maxX < box.maxX && b.minY > box.minY && b.maxY < box.maxY)) return r;
    } else last = r;
    if (whole) return r.loops ? r : last;
  }
}
/** Closed outlines of selected closed objects (closed polylines, circles, full ellipses, closed splines). */
function loopsOf(e) {
  if (e.type === "polyline" && e.closed && e.pts.length >= 3) return [e.pts];
  if (e.type === "circle") return [H.boundarySegments(e).map(([a]) => a)];
  if (e.type === "ellipse" && C.isFullEllipse(e)) return [E.curvePoints(e).slice(0, -1)];
  if (e.type === "spline") { const p = E.curvePoints(e); if (G.samePoint(p[0], p[p.length - 1], 1e-6)) return [p.slice(0, -1)]; }
  if (e.type === "hatch") return e.loops;
  if (e.type === "region") return E.regionChildren(e).map((k) => H.boundarySegments(k, E.curvePoints).map(([a]) => a));
  return null;
}
def("HATCH", "Fill an area with a pattern: click inside a closed area (islands are found too), or Select closed objects.", function* (ctx) {
  const st = LAST.hatch;
  for (;;) {
    ctx.message(`Pattern = ${st.pattern}, Scale = ${st.scale}, Angle = ${formatAngle(st.angle, ctx.units())}`);
    const r = yield { want: "point", pick: true, prompt: "Pick internal point", options: [opt("S", "Select objects"), opt("P", "Pattern"), opt("SC", "Scale"), opt("A", "Angle")], allowNone: true };
    if (r.none) return;
    if (r.option?.key === "P") {
      ctx.message(`Patterns: ${H.PATTERN_NAMES.join(", ")}`);
      const v = yield { want: "value", kind: "text", prompt: "Enter a pattern name", defaultText: st.pattern, allowNone: true };
      const name = String(v.value || "").trim().toUpperCase();
      if (name && H.PATTERNS[name]) st.pattern = name; else if (name) ctx.message(`There is no pattern called "${name}".`);
      continue;
    }
    if (r.option?.key === "SC") {
      const v = yield { want: "value", kind: "number", prompt: "Specify a scale for the pattern", defaultText: String(st.scale), allowNone: true };
      if (!v.none) { if (v.value > 0) st.scale = v.value; else ctx.message("The scale must be greater than zero."); }
      continue;
    }
    if (r.option?.key === "A") {
      const v = yield { want: "value", kind: "angle", prompt: "Specify an angle for the pattern", defaultText: "0", allowNone: true };
      if (!v.none) st.angle = G.normAngle(v.value);
      continue;
    }
    let loops;
    if (r.option?.key === "S") {
      const sel = yield { want: "selection", prompt: "Select closed objects" };
      const ents = (sel.ids || []).map((id) => ctx.drawing.get(id)).filter(Boolean);
      loops = ents.flatMap((e) => loopsOf(e) || []);
      if (!loops.length) { ctx.message("Select closed polylines, circles, ellipses or closed splines."); continue; }
      loops.sort((a, b) => G.polygonArea(b) - G.polygonArea(a));
    } else {
      const found = findBoundary(ctx.drawing, r.point);
      if (found.error) { ctx.message(found.error); continue; }
      loops = found.loops;
    }
    const e = { type: "hatch", loops, pattern: st.pattern, scale: st.scale, angle: st.angle };
    if (e.pattern !== "SOLID" && H.hatchSegments(e).tooDense) { ctx.message("The pattern is too dense for that area. Use a larger scale (SC)."); continue; }
    const made = addEntity(ctx, "Hatch", e);
    if (made) ctx.message(`Hatched. Area = ${formatArea(E.entityArea(made), ctx.units())}${loops.length > 1 ? ` (${loops.length - 1} island${loops.length > 2 ? "s" : ""} left out)` : ""}.`);
  }
});

def("MTEXT", "Write a paragraph of text inside a box (the box width wraps the lines).", function* (ctx) {
  const a = yield { want: "point", prompt: "Specify first corner" }; if (!a.point) return;
  const tp = newTextProps(ctx.drawing.doc);
  let height = tp.h > 0 ? tp.h : textSizeOf(ctx.drawing.doc);
  let typed = false;
  for (;;) {
    const r = yield { want: "point", prompt: "Specify opposite corner", options: [opt("H", "Height")], base: a.point, noOrtho: true,
      preview: (p) => [{ type: "polyline", pts: G.bboxCorners(G.rectFromCorners(a.point, p)), closed: true }] };
    if (r.option?.key === "H") {
      const v = yield { want: "value", kind: "length", prompt: "Specify height", defaultText: formatLength(height, ctx.units()), allowNone: true };
      if (!v.none) { if (v.value > 0) { height = v.value; typed = true; } else ctx.message("The height must be greater than zero."); }
      continue;
    }
    if (!r.point) return;
    const w = Math.abs(r.point.x - a.point.x);
    if (w < height) { ctx.message("Make the box at least as wide as the text height."); continue; }
    const lines = [];
    for (;;) {
      const t = yield { want: "value", kind: "text", prompt: lines.length ? "Enter next line (Enter on an empty line to finish)" : "Enter text", allowNone: true };
      if (t.none || !t.value) break;
      lines.push(t.value);
    }
    if (!lines.length) return;
    addEntity(ctx, "Multiline text", { type: "text", p: { x: Math.min(a.point.x, r.point.x), y: Math.max(a.point.y, r.point.y) }, h: height, rot: 0,
      value: lines.join("\n").slice(0, 20000), width: w, hAlign: "left", vAlign: "top", ...(tp.style ? { style: tp.style } : {}) },
      typed && height !== textSizeOf(ctx.drawing.doc) ? (tx) => tx.set("settings.textSize", height) : null);
    return;
  }
});

function* radialDim(ctx, kind) {
  const s = yield* pickObject(ctx, `Select arc or circle`, { types: ["arc", "circle"], allowNone: false, what: "an arc or a circle" });
  if (!s.e) return;
  const e = s.e, u = G.normalize(G.sub(s.point, e.c));
  const p1 = kind === "radius" ? e.c : G.add(e.c, G.mul(u, -e.r)), p2 = G.add(e.c, G.mul(u, e.r));
  const make = (at) => ({ type: "dim", kind, p1, p2, at, rot: 0, ...dimProps(ctx) });
  const r = yield { want: "point", prompt: "Specify dimension line location", noOrtho: true, preview: (p) => [make(p)] };
  if (!r.point) return;
  const d = addEntity(ctx, "Dimension", make(r.point));
  if (d) ctx.message(`Dimension = ${E.dimGeometry(d, ctx.units()).measure}`);
}
def("DIMRADIUS", "Radius dimension of an arc or circle.", function* (ctx) { yield* radialDim(ctx, "radius"); });
def("DIMDIAMETER", "Diameter dimension of an arc or circle.", function* (ctx) { yield* radialDim(ctx, "diameter"); });

def("DIMANGULAR", "Angle between two lines, of an arc, or between three points (Enter for the vertex).", function* (ctx) {
  const s = yield* pickObject(ctx, "Select arc, circle, line, or Enter to specify vertex", { types: ["line", "arc"], what: "a line or an arc" });
  let make;
  if (s.e?.type === "arc") {
    // the arc's own angle: the dimension stays inside the arc's sector whichever side the cursor is on
    const a = s.e, mid = a.a0 + (G.ccwSweep(a.a0, a.a1) || G.TAU) / 2;
    make = (at) => {
      const R = Math.max(G.dist(a.c, at), 1e-6);
      const inSector = G.angleInArc(G.normAngle(G.angleOf(a.c, at)), a.a0, a.a1);
      return { type: "dim", kind: "angular", c: a.c, p1: G.arcPoint(a.c, a.r, a.a0), p2: G.arcPoint(a.c, a.r, a.a1), at: inSector ? at : G.arcPoint(a.c, R, mid), rot: 0, ...dimProps(ctx) };
    };
  } else if (s.e?.type === "line") {
    const l1 = s.e;
    ctx.setSelection([l1.id]);
    const t = yield* pickObject(ctx, "Select second line", { types: ["line"], allowNone: false, what: "a line" });
    ctx.setSelection([]);
    if (!t.e) return;
    if (t.e.id === l1.id) { ctx.message("Pick two different lines."); return; }
    const l2 = t.e;
    const hit = G.segmentIntersection(l1.a, l1.b, l2.a, l2.b, { infiniteA: true, infiniteB: true });
    if (hit.kind !== "point") { ctx.message("The lines are parallel, so there is no angle between them."); return; }
    const X = hit.point;
    const rays = [];
    for (const l of [l1, l2]) {
      const u = G.normalize(G.sub(l.b, l.a));
      for (const dir of [u, G.mul(u, -1)]) {
        const reach = Math.max(G.dot(G.sub(l.a, X), dir), G.dot(G.sub(l.b, X), dir));
        rays.push({ dir, ang: G.normAngle(Math.atan2(dir.y, dir.x)), reach });
      }
    }
    rays.sort((p, q) => p.ang - q.ang);
    make = (at) => {
      const ang = G.normAngle(G.angleOf(X, at)), R = G.dist(X, at);
      let i = rays.findIndex((r, k) => G.angleInArc(ang, r.ang, rays[(k + 1) % 4].ang));
      if (i < 0) i = 0;
      const ra = rays[i], rb = rays[(i + 1) % 4];
      const leg = (r) => G.add(X, G.mul(r.dir, r.reach > 1e-6 ? r.reach : Math.max(R, 1)));
      return { type: "dim", kind: "angular", c: X, p1: leg(ra), p2: leg(rb), at, rot: 0, ...dimProps(ctx) };
    };
  } else if (s.none) {
    const v = yield { want: "point", prompt: "Specify angle vertex" }; if (!v.point) return;
    const a = yield { want: "point", prompt: "Specify first angle endpoint", base: v.point }; if (!a.point) return;
    const b = yield { want: "point", prompt: "Specify second angle endpoint", base: v.point }; if (!b.point) return;
    make = (at) => ({ type: "dim", kind: "angular", c: v.point, p1: a.point, p2: b.point, at, rot: 0, ...dimProps(ctx) });
  } else return;
  const r = yield { want: "point", prompt: "Specify dimension arc line location", noOrtho: true, preview: (p) => [make(p)] };
  if (!r.point) return;
  const d = addEntity(ctx, "Dimension", make(r.point));
  if (d) ctx.message(`Dimension = ${E.dimGeometry(d, ctx.units()).measure}`);
});

def("LEADER", "Arrow with a note: pick the arrow point, then the bend points, then type the note.", function* (ctx) {
  const first = yield { want: "point", prompt: "Specify leader arrowhead location" }; if (!first.point) return;
  const pts = [first.point];
  for (;;) {
    const r = yield { want: "point", prompt: pts.length >= 2 ? "Specify next point (Enter to type the note)" : "Specify next point", base: pts[pts.length - 1], allowNone: pts.length >= 2,
      preview: (p) => (G.dist(p, pts[0]) > 0 ? [{ type: "leader", pts: [...pts, p], text: "", h: dimProps(ctx).h }] : []) };
    if (r.none) break;
    if (!r.point) return;
    if (G.samePoint(r.point, pts[pts.length - 1])) { ctx.message("That point is the same as the previous one."); continue; }
    pts.push(r.point);
    if (pts.length >= 3) break;   // arrow + one bend + landing, like a quick leader
  }
  const lines = [];
  for (;;) {
    const t = yield { want: "value", kind: "text", prompt: lines.length ? "Enter next line of the note (Enter to finish)" : "Enter the note (Enter for none)", allowNone: true };
    if (t.none || !t.value) break;
    lines.push(t.value);
  }
  const lp = newTextProps(ctx.drawing.doc, "leader");
  addEntity(ctx, "Leader", { type: "leader", pts, text: lines.join("\n").slice(0, 2000), h: dimProps(ctx).h, ...(lp.style ? { style: lp.style } : {}) });
});

def("STRETCH", "Stretch: drag a crossing window over the points to move, then give the base and second points.", function* (ctx) {
  const a = yield { want: "point", pick: true, prompt: "Specify first corner of the crossing window" }; if (!a.point) return;
  const b = yield { want: "point", pick: true, prompt: "Specify opposite corner", preview: (p) => [{ type: "polyline", pts: G.bboxCorners(G.rectFromCorners(a.point, p)), closed: true }] };
  if (!b.point) return;
  const rect = G.rectFromCorners(a.point, b.point);
  const ents = [];
  for (const e of ctx.drawing.visible()) {
    if (!ctx.drawing.isEditable(e) || !G.bboxOverlaps(ctx.drawing.bbox(e.id), rect)) continue;
    if (M.stretch(e, rect, { x: 1, y: 0 })) ents.push(e);
  }
  if (!ents.length) { ctx.message("No points of any object are inside that window."); return; }
  ctx.setSelection(ents.map((e) => e.id));
  ctx.message(`${ents.length} object(s) found.`);
  const base = yield { want: "point", prompt: "Specify base point" }; if (!base.point) { ctx.setSelection([]); return; }
  const moved = (p) => ents.map((e) => M.stretch(e, rect, G.sub(p, base.point))).filter(Boolean);
  const r = yield { want: "point", prompt: "Specify second point", base: base.point, preview: (p) => moved(p).map(ghost) };
  ctx.setSelection([]);
  if (!r.point) return;
  try { ctx.drawing.transact("Stretch", (tx) => moved(r.point).forEach((e) => tx.update(e))); }
  catch (err) { ctx.message(err.message); return; }
  ctx.message(`Stretched ${ents.length} object(s).`);
});

// ------------------------------------------------------------------ Phase 3 batch 3: blocks and attributes
const BAD_NAME = /[<>/\\":;?*|=`]/;
export const blockByName = (drawing, name) => Object.values(drawing.doc.blocks || {}).find((b) => b && b.name.toLowerCase() === String(name).trim().toLowerCase());
/** Definitions needed by these objects, nested ones included (for the clipboard). */
export function blockDefsFor(items) {
  const ids = new Set();
  for (const e of items) if (e.type === "insert") { ids.add(e.block); E.blocksUsedBy(e.block, ids); }
  return [...ids].map((id) => E.getBlock(id)).filter(Boolean);
}
const attdefsOf = (def) => def.ents.filter((k) => k.type === "attdef");
function* askName(ctx, prompt) {
  const names = Object.values(ctx.drawing.doc.blocks || {}).filter(Boolean).map((b) => b.name).sort();
  if (names.length) ctx.message(`Blocks in this drawing: ${names.join(", ")}`);
  const r = yield { want: "value", kind: "text", prompt, allowNone: true };
  return r.none ? null : String(r.value || "").trim();
}

def("BLOCK", "Make the selected objects into a named block (one object; edit the definition and every copy changes). Using an existing name redefines it.", function* (ctx) {
  const name = yield* askName(ctx, "Enter block name");
  if (!name) return;
  if (name.length > 100 || BAD_NAME.test(name)) { ctx.message("Use a name of up to 100 characters without < > / \\ \" : ; ? * | = `."); return; }
  const existing = blockByName(ctx.drawing, name);
  if (existing) {
    const k = yield { want: "value", kind: "option", prompt: `Block "${existing.name}" already exists. Redefine it (every copy changes)?`, options: [opt("Y", "Yes"), opt("N", "No")], allowNone: true, defaultText: "N" };
    if (k.option?.key !== "Y") return;
  }
  const b = yield { want: "point", prompt: "Specify insertion base point" }; if (!b.point) return;
  const ids = yield* selectObjects(ctx); if (!ids) return;
  const ents = ids.map((id) => ctx.drawing.get(id)).filter(Boolean);
  const id = existing ? existing.id : E.newBlockId();
  // a block may not contain itself, directly or through another block
  for (const e of ents) if (e.type === "insert" && (e.block === id || E.blocksUsedBy(e.block).has(id))) { ctx.message("A block cannot contain itself."); return; }
  const def = { id, name: existing ? existing.name : name, base: b.point, rev: (existing?.rev || 0) + 1,
    ents: ents.map((e, i) => { const { id: _drop, ...rest } = e; return { ...rest, id: `k${i + 1}` }; }) };
  const attrs = {};
  for (const a of attdefsOf(def)) attrs[a.tag] = a.value || "";
  const copies = existing ? [...ctx.drawing.visible()].filter((e) => e.type === "insert" && e.block === id && !ids.includes(e.id)).length : 0;
  try {
    ctx.drawing.transact(existing ? "Redefine block" : "Block", (tx) => {
      tx.set(`blocks.${id}`, def);
      ids.forEach((x) => tx.remove(x));
      tx.add({ type: "insert", block: id, p: b.point, s: 1, rot: 0, attrs, layer: ents[0].layer });
    });
  } catch (err) { ctx.message(err.message); return; }
  ctx.setSelection([]);
  ctx.message(existing ? `Block "${def.name}" redefined (${ents.length} objects); ${copies} other cop${copies === 1 ? "y" : "ies"} updated.` : `Block "${name}" created from ${ents.length} object(s).`);
});

def("INSERT", "Place a copy of a block: name, point, scale, rotation, then its attribute values.", function* (ctx) {
  const name = yield* askName(ctx, "Enter block name");
  if (!name) return;
  const def = blockByName(ctx.drawing, name);
  if (!def) { ctx.message(`There is no block called "${name}" in this drawing.`); return; }
  const at = (p, s = 1, rot = 0) => ({ type: "insert", block: def.id, p, s, rot, attrs: {} });
  const p = yield { want: "point", prompt: "Specify insertion point", preview: (q) => [at(q)] }; if (!p.point) return;
  const k = yield { want: "value", kind: "number", prompt: "Specify scale factor", defaultText: "1", allowNone: true };
  const s = k.none ? 1 : k.value;
  if (!(s > 0)) { ctx.message("The scale must be greater than zero."); return; }
  const r = yield { want: "value", kind: "angle", acceptPoint: true, base: p.point, prompt: "Specify rotation angle", defaultText: "0", allowNone: true,
    preview: (q) => [at(p.point, s, G.angleOf(p.point, q))] };
  const rot = r.none ? 0 : r.point ? G.angleOf(p.point, r.point) : r.value;
  const attrs = {};
  for (const a of attdefsOf(def)) {
    const v = yield { want: "value", kind: "text", prompt: `${a.prompt || a.tag}`, defaultText: a.value || undefined, allowNone: true };
    attrs[a.tag] = v.none || !v.value ? a.value || "" : v.value.slice(0, 1000);
  }
  addEntity(ctx, "Insert block", { ...at(p.point, s, G.normAngle(rot)), attrs });
});

def("ATTDEF", "Define an attribute field (tag, prompt, default) to include in a block — e.g. a room name or a cabinet code.", function* (ctx) {
  const t = yield { want: "value", kind: "text", prompt: "Enter attribute tag (no spaces)", allowNone: true };
  const tag = String(t.value || "").trim().toUpperCase();
  if (!tag) return;
  if (!/^[^\s]{1,100}$/.test(tag)) { ctx.message("A tag is one word (no spaces), up to 100 characters."); return; }
  const pr = yield { want: "value", kind: "text", prompt: "Enter attribute prompt", defaultText: tag, allowNone: true };
  const dv = yield { want: "value", kind: "text", prompt: "Enter default value", allowNone: true };
  const s = yield { want: "point", prompt: "Specify start point" }; if (!s.point) return;
  const textSize = textSizeOf(ctx.drawing.doc);
  const h = yield { want: "value", kind: "length", acceptPoint: true, base: s.point, prompt: "Specify height", defaultText: formatLength(textSize, ctx.units()), allowNone: true };
  const height = h.none ? textSize : h.point ? G.dist(s.point, h.point) : h.value;
  if (!(height > 0)) { ctx.message("The height must be greater than zero."); return; }
  addEntity(ctx, "Attribute definition", { type: "attdef", p: s.point, h: height, rot: 0, tag, prompt: pr.none || !pr.value ? tag : pr.value.slice(0, 200),
    value: dv.none ? "" : String(dv.value || "").slice(0, 1000), hAlign: "left", vAlign: "baseline", ...(newTextProps(ctx.drawing.doc).style ? { style: newTextProps(ctx.drawing.doc).style } : {}) },
    height !== textSize ? (tx) => tx.set("settings.textSize", height) : null);
});

def("ATTEDIT", "Change the attribute values of a block copy.", function* (ctx) {
  const s = yield* pickObject(ctx, "Select block", { types: ["insert"], allowNone: false, what: "a block" });
  if (!s.e) return;
  const def = E.getBlock(s.e.block);
  const ads = def ? attdefsOf(def) : [];
  if (!ads.length) { ctx.message("That block has no attributes."); return; }
  const attrs = { ...(s.e.attrs || {}) };
  for (const a of ads) {
    const v = yield { want: "value", kind: "text", prompt: `${a.prompt || a.tag}`, defaultText: attrs[a.tag] ?? a.value ?? undefined, allowNone: true };
    if (!v.none && v.value) attrs[a.tag] = v.value.slice(0, 1000);
  }
  try { ctx.drawing.transact("Edit attributes", (tx) => tx.update({ ...s.e, attrs })); } catch (err) { ctx.message(err.message); }
});

// ------------------------------------------------------------------ Phase 3 batch 4: geometric constraints (lines)
function addConstraint(ctx, c, label) {
  const list = [...(ctx.drawing.doc.constraints || [])];
  const same = (x) => x.type === c.type && x.a.id === c.a.id && x.a.end === c.a.end && (x.b?.id ?? null) === (c.b?.id ?? null) && x.b?.end === c.b?.end;
  if (list.some(same)) { ctx.message("That constraint is already there."); return false; }
  try {
    ctx.drawing.transact(label, (tx) => {
      tx.set("constraints", [...list, { id: `C${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, ...c }]);
    });
    return true;
  } catch (err) { ctx.message(err.message); return false; }
}
const endNear = (l, p) => (G.dist(p, l.a) <= G.dist(p, l.b) ? "a" : "b");
for (const [name, type, two, help] of [
  ["GCHORIZONTAL", "horizontal", false, "Keep a line horizontal."], ["GCVERTICAL", "vertical", false, "Keep a line vertical."],
  ["GCPARALLEL", "parallel", true, "Keep the second line parallel to the first."], ["GCPERPENDICULAR", "perpendicular", true, "Keep the second line at 90° to the first."],
  ["GCEQUAL", "equal", true, "Keep the second line as long as the first."], ["GCCOINCIDENT", "coincident", true, "Keep an end of the second line on an end of the first (click near the ends)."],
  ["GCFIX", "fix", false, "Fix a line where it is: it cannot be changed until the constraint is removed (DELCON)."],
]) {
  def(name, help + " The constraint stays: change one line and the other follows.", function* (ctx) {
    const a = yield* pickObject(ctx, two ? "Select first line" : "Select line", { types: ["line"], allowNone: false, what: "a line" });
    if (!a.e) return;
    const c = { type, a: { id: a.e.id, ...(type === "coincident" ? { end: endNear(a.e, a.point) } : {}) } };
    if (two) {
      ctx.setSelection([a.e.id]);
      const b = yield* pickObject(ctx, "Select second line", { types: ["line"], allowNone: false, what: "a line" });
      ctx.setSelection([]);
      if (!b.e) return;
      if (b.e.id === a.e.id) { ctx.message("Pick two different lines."); return; }
      c.b = { id: b.e.id, ...(type === "coincident" ? { end: endNear(b.e, b.point) } : {}) };
    }
    if (addConstraint(ctx, c, `Constraint: ${type}`)) ctx.message(`${type[0].toUpperCase() + type.slice(1)} constraint added.`);
  });
}
def("DELCON", "Remove all constraints from the selected objects.", function* (ctx) {
  const ids = yield* selectObjects(ctx); if (!ids) return;
  const set = new Set(ids);
  const list = ctx.drawing.doc.constraints || [];
  const keep = list.filter((c) => !set.has(c.a.id) && !(c.b && set.has(c.b.id)));
  if (keep.length === list.length) { ctx.message("Those objects have no constraints."); return; }
  ctx.drawing.transact("Delete constraints", (tx) => tx.set("constraints", keep));
  ctx.setSelection([]);
  ctx.message(`Removed ${list.length - keep.length} constraint(s).`);
});

// ------------------------------------------------------------------ calculator
/** Text for a calculator result: plain number, length, area or volume, in the drawing's units and in mm. */
export function calcResultText(r, units) {
  const n = (v) => String(Number(v.toPrecision(12)));
  if (r.dim === 0) return n(r.value);
  if (r.dim === 1) return `${formatLength(r.value, units)}  (${n(r.value)} mm)`;
  if (r.dim === 2) return `${formatArea(r.value, units)}  (${n(r.value)} mm²)`;
  if (r.dim === 3) return `${n(r.value / 1e9)} m³  (${n(r.value)} mm³)`;
  return `${n(r.value)} mm^${r.dim}`;
}
def("CAL", "Calculator: + - * / ^ ( ), sqrt, sin/cos/tan (degrees), pi, and units (8 ft + 6 in). The same calculations can be typed wherever a length or number is asked for.", function* (ctx) {
  for (;;) {
    const t = yield { want: "value", kind: "text", prompt: "Calculation (Enter to finish)", allowNone: true };
    if (!t || t.none || !String(t.value || "").trim()) return;
    const r = evaluate(t.value);
    ctx.message(r.ok ? `= ${calcResultText(r, ctx.units())}` : r.error);
  }
});

def("DIST", "Measure the distance and angle between two points.", function* (ctx) {
  const a = yield { want: "point", prompt: "Specify first point" }; if (!a.point) return;
  const b = yield { want: "point", prompt: "Specify second point", base: a.point, preview: (p) => [{ type: "line", a: a.point, b: p }] }; if (!b.point) return;
  const u = ctx.units();
  ctx.message(`Distance = ${formatLength(G.dist(a.point, b.point), u)},  Angle = ${formatAngle(G.angleOf(a.point, b.point), u)},  Delta X = ${formatLength(b.point.x - a.point.x, u)},  Delta Y = ${formatLength(b.point.y - a.point.y, u)}`);
});

def("AREA", "Measure the area and perimeter of points you pick, or of a closed Object.", function* (ctx) {
  const u = ctx.units();
  const r0 = yield { want: "point", prompt: "Specify first corner point", options: [opt("O", "Object")] };
  if (r0.option?.key === "O") {
    const s = yield { want: "selection", prompt: "Select a closed polyline or circle" };
    const e = s.ids?.length ? ctx.drawing.get(s.ids[0]) : null;
    const a = e ? E.entityArea(e) : null;
    if (a === null) { ctx.message("Select a closed polyline or a circle."); return; }
    if (e.type === "polyline" && G.isSelfIntersecting(e.pts)) { ctx.message("That polyline crosses itself, so its area is not defined."); return; }
    ctx.message(`Area = ${formatArea(a, u)},  ${e.type === "circle" ? "Circumference" : "Perimeter"} = ${formatLength(E.entityLength(e), u)}`);
    return;
  }
  if (!r0.point) return;
  const pts = [r0.point];
  for (;;) {
    const r = yield { want: "point", prompt: "Specify next point", base: pts[pts.length - 1], allowNone: true, preview: (p) => [{ type: "polyline", pts: [...pts, p], closed: true }] };
    if (r.none) break;
    pts.push(r.point);
  }
  if (pts.length < 3) { ctx.message("Pick at least three points."); return; }
  if (G.isSelfIntersecting(pts)) { ctx.message("Those points make a shape that crosses itself, so its area is not defined."); return; }
  ctx.message(`Area = ${formatArea(G.polygonArea(pts), u)},  Perimeter = ${formatLength(G.polylineLength(pts, true), u)}`);
});

def("ZOOM", "Zoom: window corners, or Extents / In / Out.", function* (ctx) {
  const r = yield { want: "point", prompt: "Specify first corner of window", options: [opt("E", "Extents"), opt("I", "In"), opt("O", "Out")], allowNone: true };
  if (r.option?.key === "E" || r.none) return ctx.view.zoomExtents();
  if (r.option?.key === "I") return ctx.view.zoomBy(2);
  if (r.option?.key === "O") return ctx.view.zoomBy(0.5);
  const b = yield { want: "point", prompt: "Specify opposite corner", noOrtho: true, preview: (p) => [{ type: "polyline", pts: G.bboxCorners(G.rectFromCorners(r.point, p)), closed: true }] };
  if (!b.point) return;
  ctx.view.zoomWindow(G.rectFromCorners(r.point, b.point));
});

def("PAN", "Pan by two points (or hold the mouse wheel and drag at any time).", function* (ctx) {
  const a = yield { want: "point", prompt: "Specify base point (tip: drag with the mouse wheel to pan any time)" }; if (!a.point) return;
  const b = yield { want: "point", prompt: "Specify second point", base: a.point, preview: (p) => [{ type: "line", a: a.point, b: p }] }; if (!b.point) return;
  ctx.view.panBy(b.point.x - a.point.x, b.point.y - a.point.y);
});

def("COPYCLIP", "Copy the selection to the clipboard (Ctrl+C).", function* (ctx) {
  const ids = yield* selectObjects(ctx); if (!ids) return;
  const items = ids.map((id) => ctx.drawing.get(id)).filter(Boolean);
  ctx.clipboard.set(items, blockDefsFor(items));
  ctx.message(`Copied ${ids.length} object(s).`);
});

def("CUTCLIP", "Cut the selection to the clipboard (Ctrl+X): copied, then erased in one undo step.", function* (ctx) {
  const ids = yield* selectObjects(ctx); if (!ids) return;
  const items = ids.map((id) => ctx.drawing.get(id)).filter(Boolean);
  try { ctx.drawing.transact("Cut", (tx) => ids.forEach((id) => tx.remove(id))); }
  catch (err) { ctx.message(err.message); return; }
  ctx.clipboard.set(items, blockDefsFor(items));
  ctx.setSelection([]);
  ctx.message(`Cut ${ids.length} object(s) to the clipboard.`);
});

def("COPYBASE", "Copy the selection to the clipboard with a base point (Ctrl+Shift+C): pasting places that point.", function* (ctx) {
  const b = yield { want: "point", prompt: "Specify base point" }; if (!b.point) return;
  const ids = yield* selectObjects(ctx); if (!ids) return;
  const items = ids.map((id) => ctx.drawing.get(id)).filter(Boolean);
  ctx.clipboard.set(items, blockDefsFor(items), b.point);
  ctx.message(`Copied ${ids.length} object(s) with a base point.`);
});

/** The clipboard's objects and the point they are placed by (the base point of COPYBASE, else their lower-left corner). */
function clipContents(ctx) {
  const items = ctx.clipboard.get();
  if (!items?.length) { ctx.message("The clipboard is empty."); return null; }
  let base = ctx.clipboard.base?.() || null;
  if (!base) {
    let b = null;
    for (const e of items) b = G.bboxUnion(b, E.bbox(e));
    base = { x: b.minX, y: b.minY };
  }
  return { items, base };
}
/** Bring the clipboard's block definitions into this drawing (a different block of the same name is kept apart). */
function pasteBlockDefs(ctx, tx, layerOk) {
  for (const def of ctx.clipboard.blocks?.() || []) {
    if (ctx.drawing.doc.blocks[def.id]) continue;
    const taken = blockByName(ctx.drawing, def.name);
    tx.set(`blocks.${def.id}`, { ...def, name: taken ? `${def.name} (${def.id.slice(-4)})` : def.name, ents: def.ents.map((k) => ({ ...k, layer: layerOk(k) })) });
  }
}

def("PASTECLIP", "Paste the clipboard at an insertion point (Ctrl+V).", function* (ctx) {
  const c = clipContents(ctx); if (!c) return;
  const { items, base } = c;
  const moved = (p) => items.map((e) => E.transform(e, G.mTranslate(p.x - base.x, p.y - base.y)));
  const r = yield { want: "point", prompt: "Specify insertion point", preview: (p) => moved(p).map(ghost) };
  if (!r.point) return;
  const layerOk = (e) => (ctx.drawing.layer(e.layer) ? e.layer : ctx.drawing.doc.currentLayer);
  const added = ctx.drawing.transact("Paste", (tx) => {
    pasteBlockDefs(ctx, tx, layerOk);
    const pairs = moved(r.point).map((e, i) => [items[i], tx.add({ ...e, id: undefined, assoc: undefined, layer: layerOk(e) })]);
    rehost(tx, pairs);
    return pairs.map(([, add]) => add);
  });
  ctx.setSelection(added.map((e) => e.id));
});

def("PASTEBLOCK", "Paste the clipboard as one block (Ctrl+Shift+V): a new block named A$C…, placed by its base point.", function* (ctx) {
  const c = clipContents(ctx); if (!c) return;
  const { items, base } = c;
  const layerOk = (e) => (ctx.drawing.layer(e.layer) ? e.layer : ctx.drawing.doc.currentLayer);
  const id = E.newBlockId();
  let name = `A$C${id.slice(-8).toUpperCase()}`;
  while (blockByName(ctx.drawing, name)) name = `A$C${E.newBlockId().slice(-8).toUpperCase()}`;
  const def = { id, name, base, rev: 1, ents: items.map((e, i) => { const { id: _drop, assoc: _a, ...rest } = e; return { ...rest, id: `k${i + 1}`, layer: layerOk(e) }; }) };
  const attrs = {};
  for (const a of attdefsOf(def)) attrs[a.tag] = a.value || "";
  // preview: the objects themselves (the block is made only when the point is given)
  const r = yield { want: "point", prompt: "Specify insertion point", preview: (p) => items.map((e) => ghost(E.transform(e, G.mTranslate(p.x - base.x, p.y - base.y)))) };
  if (!r.point) return;
  let ins;
  try {
    ins = ctx.drawing.transact("Paste as block", (tx) => {
      pasteBlockDefs(ctx, tx, layerOk);
      tx.set(`blocks.${id}`, def);
      return tx.add({ type: "insert", block: id, p: r.point, s: 1, rot: 0, attrs });   // current layer and CECOLOR / CELTYPE / CELWEIGHT
    });
  } catch (err) { ctx.message(err.message); return; }
  ctx.setSelection([ins.id]);
  ctx.message(`Pasted ${items.length} object(s) as block "${name}".`);
});

// ------------------------------------------------------------------------------------------------ paper layouts
// Layouts live in doc.layouts and change only through tx.set("layouts", …) (one undo step each).
// ctx.space (given by the screen): { layout() → the layout shown or null (model), set(id | null), defaults() → title fields }.
const layoutsOf = (d) => d.doc.layouts || [];
const layoutNamed = (d, name) => layoutsOf(d).find((l) => l.name.toLowerCase() === String(name).trim().toLowerCase());
const setLayouts = (ctx, label, list) => ctx.drawing.transact(label, (tx) => tx.set("layouts", list));
function* askLayoutName(ctx, prompt, dflt) {
  const r = yield { want: "value", kind: "text", prompt, defaultText: dflt || "", allowNone: true };
  return r.none || !r.value ? dflt || "" : r.value.trim();
}
def("LAYOUT", "Paper layouts (sheets to plot): New, Copy, Rename, Delete, Set (show a layout or Model), ? (list).", function* (ctx) {
  const d = ctx.drawing, cur = ctx.space?.layout?.();
  const o = yield { want: "value", kind: "option", prompt: "Enter layout option", options: [opt("N", "New"), opt("C", "Copy"), opt("R", "Rename"), opt("D", "Delete"), opt("S", "Set"), opt("?", "?")], allowNone: true, defaultText: "Set" };
  const key = o.none ? "S" : o.option?.key;
  const list = layoutsOf(d);
  const nameFree = (n, except) => !layoutNamed(d, n) || layoutNamed(d, n).id === except;
  if (key === "?") {
    ctx.message(list.length ? `Layouts: ${list.map((l) => `${l.name} (${l.paper} ${l.orient}, ${l.viewports.length} viewport${l.viewports.length === 1 ? "" : "s"})`).join("; ")}` : "No layouts yet. Type LAYOUT N to make one.");
    return;
  }
  if (key === "N") {
    if (list.length >= LO.MAX_LAYOUTS) { ctx.message(`A drawing can have up to ${LO.MAX_LAYOUTS} layouts.`); return; }
    const name = yield* askLayoutName(ctx, "Enter name of new layout", LO.nextLayoutName(list));
    if (!name || name.toLowerCase() === "model" || !nameFree(name)) { ctx.message(`"${name}" is already used. Choose another name.`); return; }
    const lo = LO.newLayout(list, { extents: d.extents(), units: ctx.units(), name, fields: ctx.space?.defaults?.() || {} });
    setLayouts(ctx, `New layout ${name}`, [...list, lo]);
    ctx.message(`Layout "${name}" created: ${lo.paper} ${lo.orient}, the whole drawing at ${LO.scaleLabel(lo.viewports[0].scale, LO.isImperial(ctx.units()))}.`);
    ctx.space?.set?.(lo.id);
    return;
  }
  const pick = yield* askLayoutName(ctx, key === "S" ? "Enter layout to make current (or Model)" : key === "C" ? "Enter name of layout to copy" : key === "R" ? "Enter layout to rename" : "Enter name of layout to delete", cur?.name || (key === "S" ? "Model" : ""));
  if (key === "S" && pick.toLowerCase() === "model") { ctx.space?.set?.(null); return; }
  const src = layoutNamed(d, pick);
  if (!src) { ctx.message(`There is no layout named "${pick}".${list.length ? ` Layouts: ${list.map((l) => l.name).join(", ")}.` : ""}`); return; }
  if (key === "S") { ctx.space?.set?.(src.id); return; }
  if (key === "D") {
    setLayouts(ctx, `Delete layout ${src.name}`, list.filter((l) => l.id !== src.id));
    if (cur?.id === src.id) ctx.space?.set?.(null);
    ctx.message(`Layout "${src.name}" deleted (Undo brings it back).`);
    return;
  }
  if (key === "R") {
    const name = yield* askLayoutName(ctx, "Enter new layout name", "");
    if (!name || name.length > 255 || name.toLowerCase() === "model" || !nameFree(name, src.id)) { ctx.message(name ? `"${name}" cannot be used: it is taken or reserved.` : "A layout needs a name."); return; }
    setLayouts(ctx, "Rename layout", list.map((l) => (l.id === src.id ? { ...l, name } : l)));
    ctx.message(`Layout "${src.name}" renamed to "${name}".`);
    return;
  }
  if (key === "C") {
    if (list.length >= LO.MAX_LAYOUTS) { ctx.message(`A drawing can have up to ${LO.MAX_LAYOUTS} layouts.`); return; }
    let dflt = `${src.name} (2)`;
    for (let i = 3; !nameFree(dflt); i++) dflt = `${src.name} (${i})`;
    const name = yield* askLayoutName(ctx, "Enter layout name for copy", dflt);
    if (!name || name.toLowerCase() === "model" || !nameFree(name)) { ctx.message(`"${name}" is already used. Choose another name.`); return; }
    const copy = { ...JSON.parse(JSON.stringify(src)), id: LO.nextId(list, "LO"), name };
    setLayouts(ctx, `Copy layout ${src.name}`, [...list, copy]);
    ctx.message(`Layout "${src.name}" copied as "${name}".`);
    ctx.space?.set?.(copy.id);
  }
});
def("MVIEW", "Add a viewport to the current layout: pick two corners on the sheet (or Fit = the free area). It shows the whole drawing at a standard scale.", function* (ctx) {
  const lo = ctx.space?.layout?.();
  if (!lo) { ctx.message("MVIEW works on a layout tab. Click a layout tab (or type LAYOUT N) first."); return; }
  if (lo.viewports.length >= LO.MAX_VIEWPORTS) { ctx.message(`A layout can have up to ${LO.MAX_VIEWPORTS} viewports.`); return; }
  const a = yield { want: "point", prompt: "Specify corner of viewport", options: [opt("F", "Fit")], allowNone: true, defaultText: "Fit", noOrtho: true };
  let area;
  if (a.none || a.option?.key === "F") area = LO.drawingArea(lo);
  else if (a.point) {
    const b = yield { want: "point", prompt: "Specify opposite corner", base: a.point, noOrtho: true,
      preview: (p) => [{ type: "polyline", pts: [a.point, { x: p.x, y: a.point.y }, p, { x: a.point.x, y: p.y }], closed: true }] };
    if (!b.point) return;
    area = { x: Math.min(a.point.x, b.point.x), y: Math.min(a.point.y, b.point.y), w: Math.abs(b.point.x - a.point.x), h: Math.abs(b.point.y - a.point.y) };
  } else return;
  const vp = LO.fitViewport(area, ctx.drawing.extents(), ctx.units(), LO.nextId(lo.viewports, "V"));
  const err = LO.viewportError(vp);
  if (err) { ctx.message(err); return; }
  const cur = layoutsOf(ctx.drawing).find((l) => l.id === lo.id);
  setLayouts(ctx, "Add viewport", layoutsOf(ctx.drawing).map((l) => (l.id === lo.id ? { ...cur, viewports: [...cur.viewports, vp] } : l)));
  ctx.message(`Viewport ${vp.w.toFixed(0)} × ${vp.h.toFixed(0)} mm at ${LO.scaleLabel(vp.scale, LO.isImperial(ctx.units()))}.`);
  ctx.space?.select?.(vp.id);
});

// ------------------------------------------------------------------ draw commands: points, construction lines, donuts, clouds, boundaries, wipeouts, draw order
const WALKABLE = ["line", "arc", "circle", "polyline", "ellipse", "spline"];
const pointHint = (ctx) => { if ((ctx.drawing.doc.settings.pdmode ?? 0) === 0) ctx.message("Points show as small dots (PDMODE 0). For a bigger mark type PDMODE 3 (×) or 35 (× in a circle)."); };

def("POINT", "Place point objects where you click (Enter to finish). Their look is the drawing's point style (PDMODE, PDSIZE).", function* (ctx) {
  let n = 0;
  for (;;) {
    const r = yield { want: "point", prompt: n ? "Specify a point (Enter to finish)" : "Specify a point", allowNone: true };
    if (!r.point) break;
    if (addEntity(ctx, "Point", { type: "point", p: r.point }) && !n++) pointHint(ctx);
  }
});

/** The block option of DIVIDE / MEASURE: { def, align } or null. */
function* askAlongBlock(ctx) {
  const v = yield { want: "value", kind: "text", prompt: "Enter name of block to insert" };
  const def = blockByName(ctx.drawing, String(v.value || "").trim());
  if (!def) { ctx.message(`There is no block "${String(v.value || "").trim()}" in this drawing.`); return null; }
  const a = yield { want: "value", kind: "option", prompt: "Align block with object?", options: [opt("Y", "Yes"), opt("N", "No")], defaultText: "Yes", allowNone: true };
  return { def, align: a.none || a.option?.key !== "N" };
}
/** DIVIDE and MEASURE: points (or block copies) along an object, added as one undo step. */
function* placeAlong(ctx, kind) {
  const s = yield* pickObject(ctx, `Select object to ${kind}`, { types: WALKABLE, allowNone: false, what: "a line, arc, circle, polyline, ellipse or spline" });
  if (!s?.e) return;
  const w = M.curveWalker(s.e);
  if (!w || !(w.length > G.TOL.zeroLength)) { ctx.message("That object has no length."); return; }
  let blk = null, count = null, step = null;
  for (;;) {
    const v = kind === "divide"
      ? yield { want: "value", kind: "number", prompt: "Enter the number of segments", options: blk ? [] : [opt("B", "Block")] }
      : yield { want: "value", kind: "length", prompt: "Specify length of segment", options: blk ? [] : [opt("B", "Block")] };
    if (v.option?.key === "B") { blk = yield* askAlongBlock(ctx); if (!blk) return; continue; }
    if (v.none) return;
    if (kind === "divide") {
      if (!Number.isInteger(v.value) || v.value < 2 || v.value > 32767) { ctx.message("Give a whole number of segments from 2 to 32767."); continue; }
      count = v.value;
    } else {
      if (!(v.value > 0)) { ctx.message("The segment length must be greater than zero."); continue; }
      if (w.length / v.value > 32767) { ctx.message("That would place more than 32767 marks. Use a longer segment."); continue; }
      step = v.value;
    }
    break;
  }
  // stations along the object (distance from its start)
  const at = [];
  if (kind === "divide") { const L = w.length / count; for (let k = w.closed ? 0 : 1; k < count; k++) at.push(k * L); }
  else for (let k = 1; k * step < w.length - 1e-9; k++) at.push(k * step);
  if (!at.length) { ctx.message(`The object is shorter than ${formatLength(step, ctx.units())}: nothing to place.`); return; }
  // MEASURE starts from the end nearer to where the object was picked (open objects), as AutoCAD does
  const fromEnd = kind === "measure" && !w.closed && G.dist(s.point, w.at(w.length).point) < G.dist(s.point, w.at(0).point);
  const marks = at.map((d) => { const q = w.at(fromEnd ? w.length - d : d); return fromEnd ? { point: q.point, angle: G.normAngle(q.angle + Math.PI) } : q; });
  const attrs = blk ? Object.fromEntries(blk.def.ents.filter((k) => k.type === "attdef").map((k) => [k.tag, k.value || ""])) : null;
  try {
    ctx.drawing.transact(kind === "divide" ? "Divide" : "Measure", (tx) => {
      for (const m of marks) tx.add(blk ? { type: "insert", block: blk.def.id, p: m.point, s: 1, rot: blk.align ? m.angle : 0, attrs: { ...attrs } } : { type: "point", p: m.point });
    });
  } catch (err) { ctx.message(err.message); return; }
  ctx.message(`${marks.length} ${blk ? `copies of "${blk.def.name}"` : "points"} placed${kind === "divide" ? ` (${count} equal parts of ${formatLength(w.length / count, ctx.units())})` : ` every ${formatLength(step, ctx.units())}${fromEnd ? ", from the end nearer your pick" : ""}`}.`);
  if (!blk) pointHint(ctx);
}
def("DIVIDE", "Mark an object in equal parts with points (or a block): select it, give the number of segments.", function* (ctx) { yield* placeAlong(ctx, "divide"); });
def("MEASURE", "Mark an object every given length with points (or a block), from the end nearer to where you pick it.", function* (ctx) { yield* placeAlong(ctx, "measure"); });

const xl = (p, d) => ({ type: "xline", p: { ...p }, d: G.normalize(d) });
/** Through points for XLINE / RAY in a fixed direction (Hor / Ver / Ang): one construction line per click. */
function* xlinesThrough(ctx, d) {
  for (;;) {
    const r = yield { want: "point", prompt: "Specify through point", allowNone: true, preview: (p) => [xl(p, d)] };
    if (!r.point) return;
    addEntity(ctx, "Construction line", xl(r.point, d));
  }
}
def("XLINE", "Construction lines, infinite both ways: through two points, Hor, Ver, Ang, Bisect an angle, or Offset from a line. Zoom extents leaves them out.", function* (ctx) {
  const r = yield { want: "point", prompt: "Specify a point", options: [opt("H", "Hor"), opt("V", "Ver"), opt("A", "Ang"), opt("B", "Bisect"), opt("O", "Offset")] };
  const k = r.option?.key;
  if (k === "H") { yield* xlinesThrough(ctx, { x: 1, y: 0 }); return; }
  if (k === "V") { yield* xlinesThrough(ctx, { x: 0, y: 1 }); return; }
  if (k === "A") {
    const a = yield { want: "value", kind: "angle", prompt: "Enter angle of xline", defaultText: "0" };
    yield* xlinesThrough(ctx, { x: Math.cos(a.none ? 0 : a.value), y: Math.sin(a.none ? 0 : a.value) });
    return;
  }
  if (k === "B") {
    const v = yield { want: "point", prompt: "Specify angle vertex point" }; if (!v.point) return;
    const s = yield { want: "point", prompt: "Specify angle start point", base: v.point }; if (!s.point) return;
    const u = G.normalize(G.sub(s.point, v.point));
    for (;;) {
      const bis = (p) => { const w2 = G.normalize(G.sub(p, v.point)), m = G.add(u, w2); return G.len(m) > 1e-9 ? m : { x: -u.y, y: u.x }; };
      const e = yield { want: "point", prompt: "Specify angle end point", base: v.point, allowNone: true, preview: (p) => (G.dist(p, v.point) > 1e-9 ? [xl(v.point, bis(p))] : []) };
      if (!e.point) return;
      if (G.dist(e.point, v.point) < 1e-9) { ctx.message("The end point is the vertex."); continue; }
      addEntity(ctx, "Construction line", xl(v.point, bis(e.point)));
    }
  }
  if (k === "O") {
    const v = yield { want: "value", kind: "length", prompt: "Specify offset distance", options: [opt("T", "Through")], defaultText: LAST.offset ? formatLength(LAST.offset, ctx.units()) : undefined };
    const through = v.option?.key === "T";
    const dist = through ? null : v.none ? LAST.offset : v.value;
    if (!through && !(dist > 0)) { ctx.message("The offset distance must be greater than zero."); return; }
    if (!through) LAST.offset = dist;
    for (;;) {
      const s = yield* pickObject(ctx, "Select a line object", { types: ["line", "xline", "ray", "polyline"], what: "a line, construction line, ray or straight polyline segment" });
      if (!s?.e) return;
      const e = s.e;
      let a, d;
      if (e.type === "line") { a = e.a; d = G.sub(e.b, e.a); }
      else if (e.type === "polyline") { const c = E.closestPoint({ ...e, b: undefined }, s.point); const i = e.pts.findIndex((q, j) => j < e.pts.length - 1 && G.pointSegmentDistance(c.point, q, e.pts[j + 1]) < 1e-6); if (i < 0) { ctx.message("Pick a straight segment."); continue; } a = e.pts[i]; d = G.sub(e.pts[i + 1], e.pts[i]); }
      else { a = e.p; d = e.d; }
      const n = G.normalize({ x: -d.y, y: d.x });
      const side = yield { want: "point", prompt: through ? "Specify through point" : "Specify side to offset" };
      if (!side.point) return;
      const p = through ? side.point : G.add(a, G.mul(n, dist * (G.dot(G.sub(side.point, a), n) >= 0 ? 1 : -1)));
      addEntity(ctx, "Construction line", xl(p, d));
    }
  }
  if (!r.point) return;
  for (;;) {
    const q = yield { want: "point", prompt: "Specify through point", base: r.point, allowNone: true, preview: (p) => (G.dist(p, r.point) > 1e-9 ? [xl(r.point, G.sub(p, r.point))] : []) };
    if (!q.point) return;
    if (G.dist(q.point, r.point) < 1e-9) { ctx.message("The through point is the first point."); continue; }
    addEntity(ctx, "Construction line", xl(r.point, G.sub(q.point, r.point)));
  }
});
def("RAY", "Rays: infinite in one direction from a start point, through each point you click.", function* (ctx) {
  const r = yield { want: "point", prompt: "Specify start point" }; if (!r.point) return;
  const ray = (p) => ({ type: "ray", p: { ...r.point }, d: G.normalize(G.sub(p, r.point)) });
  for (;;) {
    const q = yield { want: "point", prompt: "Specify through point", base: r.point, allowNone: true, preview: (p) => (G.dist(p, r.point) > 1e-9 ? [ray(p)] : []) };
    if (!q.point) return;
    if (G.dist(q.point, r.point) < 1e-9) { ctx.message("The through point is the start point."); continue; }
    addEntity(ctx, "Ray", ray(q.point));
  }
});

/** A donut: a closed wide polyline of four quarter arcs (inside diameter 0 = a filled disc). */
export function donut(c, inner, outer) {
  const rm = (inner + outer) / 4, w = (outer - inner) / 2, b = Math.tan(Math.PI / 8);
  return { type: "polyline", pts: [0, 1, 2, 3].map((q) => G.arcPoint(c, rm, (q * Math.PI) / 2)), closed: true, b: [b, b, b, b], w };
}
def("DONUT", "Filled rings or discs: inside and outside diameters, then the centres (Enter to finish). Inside diameter 0 makes a filled disc.", function* (ctx) {
  const st = LAST.donut;
  const i = yield { want: "value", kind: "length", prompt: "Specify inside diameter of donut", defaultText: formatLength(st.inner, ctx.units()), allowNone: true };
  const inner = i.none ? st.inner : i.value;
  if (!(inner >= 0)) { ctx.message("The inside diameter cannot be negative."); return; }
  const outerDefault = st.outer > inner ? st.outer : Math.max(inner * 2, 1);
  const o = yield { want: "value", kind: "length", prompt: "Specify outside diameter of donut", defaultText: formatLength(outerDefault, ctx.units()), allowNone: true };
  const outer = o.none ? outerDefault : o.value;
  if (!(outer > inner)) { ctx.message("The outside diameter must be bigger than the inside diameter."); return; }
  LAST.donut = { inner, outer };
  for (;;) {
    const c = yield { want: "point", prompt: "Specify center of donut", allowNone: true, preview: (p) => [donut(p, inner, outer)] };
    if (!c.point) return;
    addEntity(ctx, "Donut", donut(c.point, inner, outer));
  }
});

/**
 * Revision cloud along a closed outline: every edge split into arcs about `arcLen` long, bulging outwards (120° arcs).
 * `outline` = corner points (straight edges kept, corners kept), or `walk` = a curveWalker for round objects.
 */
export function cloudPolyline(outline, arcLen, walk = null) {
  let pts = [];
  if (walk) {
    const n = Math.max(3, Math.round(walk.length / arcLen));
    for (let k = 0; k < n; k++) pts.push(walk.at((k * walk.length) / n).point);
  } else {
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], c = outline[(i + 1) % outline.length], n = Math.max(1, Math.round(G.dist(a, c) / arcLen));
      for (let k = 0; k < n; k++) pts.push(G.lerp(a, c, k / n));
    }
  }
  pts = pts.filter((q, i) => !G.samePoint(q, pts[(i + 1) % pts.length], 1e-9));
  if (pts.length < 3) return { error: "The outline is too small for that arc length." };
  if (pts.length > 20000) return { error: "That would make more than 20000 arcs. Use a longer arc length (A)." };
  const bu = Math.tan(Math.PI / 6) * (G.signedArea(pts) > 0 ? 1 : -1);          // positive bulge = to the right of the edge = outwards on a CCW outline
  return { type: "polyline", pts, closed: true, b: pts.map(() => bu) };
}
def("REVCLOUD", "Revision cloud: Rectangular (two corners), Polygonal (corners, Enter to close), or Object (turns a closed polyline, circle, ellipse or spline into a cloud). Arc length sets the size of the arcs.", function* (ctx) {
  for (;;) {
    const mode = LAST.revcloud.mode;
    const r = yield { want: "point", prompt: `Specify ${mode === "R" ? "first corner" : "start point"} (arc length ${formatLength(LAST.revcloud.arc, ctx.units())})`,
      options: [opt("A", "Arc length"), opt("O", "Object"), opt("R", "Rectangular"), opt("P", "Polygonal"), opt("F", "Freehand")] };
    const k = r.option?.key;
    if (k === "A") {
      const v = yield { want: "value", kind: "length", prompt: "Specify arc length", defaultText: formatLength(LAST.revcloud.arc, ctx.units()), allowNone: true };
      if (!v.none) { if (v.value > 0) LAST.revcloud.arc = v.value; else ctx.message("The arc length must be greater than zero."); }
      continue;
    }
    if (k === "R" || k === "P") { LAST.revcloud.mode = k; continue; }
    if (k === "F") { ctx.message("Freehand clouds are not available: use Polygonal (click the corners) or Object."); continue; }
    const arc = LAST.revcloud.arc;
    if (k === "O") {
      const s = yield* pickObject(ctx, "Select object", { types: ["polyline", "circle", "ellipse", "spline"], allowNone: false, what: "a closed polyline, circle, ellipse or closed spline" });
      if (!s?.e) return;
      const e = s.e, w = M.curveWalker(e);
      if (!w?.closed) { ctx.message("Select a closed object (closed polyline, circle, full ellipse or closed spline)."); continue; }
      const straight = e.type === "polyline" && !E.hasBulge(e);
      const c = cloudPolyline(straight ? e.pts : null, arc, straight ? null : w);
      if (c.error) { ctx.message(c.error); continue; }
      try { ctx.drawing.transact("Revision cloud", (tx) => { tx.remove(e.id); tx.add({ ...c, layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null }); }); }
      catch (err) { ctx.message(err.message); return; }
      ctx.message(`The ${E.entityLabel(e).toLowerCase()} is now a revision cloud of ${c.pts.length} arcs.`);
      return;
    }
    if (!r.point) return;
    let outline;
    if (mode === "R") {
      const q = yield { want: "point", prompt: "Specify opposite corner", base: r.point, noOrtho: true, preview: (p) => [{ type: "polyline", pts: G.bboxCorners(G.rectFromCorners(r.point, p)), closed: true }] };
      if (!q.point) return;
      outline = G.bboxCorners(G.rectFromCorners(r.point, q.point));
    } else {
      outline = [r.point];
      for (;;) {
        const q = yield { want: "point", prompt: outline.length < 3 ? "Specify next point" : "Specify next point (Enter to close)", base: outline[outline.length - 1], allowNone: outline.length >= 3,
          preview: (p) => [{ type: "polyline", pts: [...outline, p], closed: outline.length >= 2 }] };
        if (!q.point) break;
        outline.push(q.point);
      }
    }
    const c = cloudPolyline(outline, arc);
    if (c.error) { ctx.message(c.error); continue; }
    if (addEntity(ctx, "Revision cloud", c)) ctx.message(`Revision cloud of ${c.pts.length} arcs.`);
    return;
  }
});

def("BOUNDARY", "Closed polylines (or regions: Object type) around the areas you click inside (islands too); the objects themselves stay. Arcs in the outline become short straight pieces (within 0.05 mm).", function* (ctx) {
  let made = 0;
  const kind = () => LAST.boundaryType;
  for (;;) {
    const r = yield { want: "point", pick: true, prompt: `Pick internal point (making ${kind() === "region" ? "regions" : "polylines"})`, options: [opt("O", "Object type")], allowNone: true };
    if (r.option?.key === "O") {
      const k = yield { want: "value", kind: "option", prompt: "Enter type of boundary object", options: [opt("R", "Region"), opt("P", "Polyline")], defaultText: kind() === "region" ? "Region" : "Polyline", allowNone: true };
      if (k.option) LAST.boundaryType = k.option.key === "R" ? "region" : "polyline";
      continue;
    }
    if (!r.point) break;
    const found = findBoundary(ctx.drawing, r.point);
    if (found.error) { ctx.message(found.error); continue; }
    try {
      ctx.drawing.transact("Boundary", (tx) => {
        for (const L of found.loops) {
          if (kind() === "region") { const loop = RG.cleanLoop({ pts: L }); if (loop) tx.add({ type: "region", loops: [loop] }); }
          else tx.add({ type: "polyline", pts: L.map((q) => ({ ...q })), closed: true });
        }
      });
    } catch (err) { ctx.message(err.message); continue; }
    made += found.loops.length;
    ctx.message(`${found.loops.length} boundar${found.loops.length === 1 ? "y" : "ies"} made${found.loops.length > 1 ? " (with islands)" : ""}.`);
  }
  if (made) ctx.message(`BOUNDARY made ${made} ${kind() === "region" ? "region" : "polyline"}${made === 1 ? "" : "s"}.`);
});

def("WIPEOUT", "Wipeout: an area that hides what was drawn before it (corners, Enter to close), or from a closed Polyline. Frames shows or hides the outlines (WIPEOUTFRAME).", function* (ctx) {
  const r = yield { want: "point", prompt: "Specify first point", options: [opt("F", "Frames"), opt("P", "Polyline")] };
  if (r.option?.key === "F") {
    const cur = ctx.drawing.doc.settings.wipeoutFrame ?? 1;
    const v = yield { want: "value", kind: "option", prompt: "Enter mode", options: [opt("ON", "ON"), opt("OFF", "OFF"), opt("D", "Display but not plot")], defaultText: ["OFF", "ON", "Display but not plot"][cur], allowNone: true };
    if (v.none) return;
    const val = { ON: 1, OFF: 0, D: 2 }[v.option.key];
    if (val !== cur) ctx.drawing.transact("Wipeout frames", (tx) => tx.set("settings.wipeoutFrame", val));
    ctx.message(`Wipeout frames: ${["hidden", "shown and plotted", "shown, not plotted"][val]}.`);
    return;
  }
  if (r.option?.key === "P") {
    const s = yield* pickObject(ctx, "Select a closed polyline", { types: ["polyline"], allowNone: false, what: "a closed polyline" });
    if (!s?.e) return;
    const e = s.e;
    if (!e.closed || e.pts.length < 3) { ctx.message("The polyline must be closed."); return; }
    if (E.hasBulge(e)) { ctx.message("Only polylines with straight segments can make a wipeout (as in AutoCAD)."); return; }
    const er = yield { want: "value", kind: "option", prompt: "Erase polyline?", options: [opt("Y", "Yes"), opt("N", "No")], defaultText: "No", allowNone: true };
    try { ctx.drawing.transact("Wipeout", (tx) => { tx.add({ type: "wipeout", pts: e.pts.map((q) => ({ ...q })) }); if (er.option?.key === "Y") tx.remove(e.id); }); }
    catch (err) { ctx.message(err.message); }
    return;
  }
  if (!r.point) return;
  const pts = [r.point];
  for (;;) {
    const q = yield { want: "point", prompt: pts.length < 3 ? "Specify next point" : "Specify next point (Enter to close)", base: pts[pts.length - 1], allowNone: pts.length >= 3,
      preview: (p) => [{ type: "polyline", pts: [...pts, p], closed: pts.length >= 2 }] };
    if (!q.point) break;
    pts.push(q.point);
  }
  addEntity(ctx, "Wipeout", { type: "wipeout", pts });
});

/** New draw order: `ids` moved to the front / back, or just above / under the reference objects (their own order kept). */
export function reorder(order, ids, mode, refIds = []) {
  const mv = new Set(ids), moving = order.filter((id) => mv.has(id)), rest = order.filter((id) => !mv.has(id));
  if (mode === "front") return [...rest, ...moving];
  if (mode === "back") return [...moving, ...rest];
  const refs = new Set(refIds.filter((id) => !mv.has(id)));
  const idx = rest.map((id, i) => (refs.has(id) ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return order;
  const at = mode === "above" ? Math.max(...idx) + 1 : Math.min(...idx);
  return [...rest.slice(0, at), ...moving, ...rest.slice(at)];
}
def("DRAWORDER", "Change which objects are drawn on top: Above or Under other objects, to the Front or the Back (wipeouts hide what is under them).", function* (ctx) {
  const ids = yield* selectObjects(ctx);
  if (!ids) return;
  const v = yield { want: "value", kind: "option", prompt: "Enter object ordering option", options: [opt("A", "Above objects"), opt("U", "Under objects"), opt("F", "Front"), opt("B", "Back")], defaultText: "Back", allowNone: true };
  const mode = v.none ? "back" : { A: "above", U: "under", F: "front", B: "back" }[v.option.key];
  let refs = [];
  if (mode === "above" || mode === "under") {
    const r = yield { want: "selection", prompt: "Select reference objects" };
    refs = r.ids || [];
    if (!refs.length) { ctx.message("Nothing selected."); return; }
  }
  const next = reorder(ctx.drawing.doc.order, ids, mode, refs);
  if (next.every((id, i) => id === ctx.drawing.doc.order[i])) { ctx.message("The order did not change."); return; }
  ctx.drawing.transact("Draw order", (tx) => tx.set("order", next));
  ctx.message(`${ids.length} object${ids.length === 1 ? "" : "s"} moved ${mode === "front" ? "to the front" : mode === "back" ? "to the back" : `${mode} the reference objects`}.`);
});
def("TEXTTOFRONT", "Bring text, dimensions and / or leaders in front of everything else (for example above a hatch or a wipeout).", function* (ctx) {
  const v = yield { want: "value", kind: "option", prompt: "Bring to front", options: [opt("T", "Text"), opt("D", "Dimensions"), opt("L", "Leaders"), opt("A", "All")], defaultText: "All", allowNone: true };
  const k = v.none ? "A" : v.option.key;
  const types = { T: ["text", "attdef"], D: ["dim"], L: ["leader"], A: ["text", "attdef", "dim", "leader"] }[k];
  const ids = ctx.drawing.doc.order.filter((id) => types.includes(ctx.drawing.get(id)?.type));
  if (!ids.length) { ctx.message("There is nothing of that kind in the drawing."); return; }
  const next = reorder(ctx.drawing.doc.order, ids, "front");
  if (next.every((id, i) => id === ctx.drawing.doc.order[i])) { ctx.message(`${ids.length} object${ids.length === 1 ? " is" : "s are"} already in front.`); return; }
  ctx.drawing.transact("Text to front", (tx) => tx.set("order", next));
  ctx.message(`${ids.length} object${ids.length === 1 ? "" : "s"} brought to the front.`);
});

// ------------------------------------------------------------------ architecture (Phase 7): walls, doors, windows, rooms
const ARCH = { wall: { ...AR.WALL_DEFAULTS }, door: { ...AR.OPENING_DEFAULTS.door }, window: { ...AR.OPENING_DEFAULTS.window },
  opening: { ...AR.OPENING_DEFAULTS.opening }, column: { w: 230, d: 450, r: 0 }, beam: { w: 230, depth: 450 }, room: { h: 150 } };
/** A wall's outline for the preview (no joins yet). */
function wallPreview(w) {
  const g = AR.computeWalls([{ id: "preview", ...w }]).walls.get("preview");
  return (g?.body || []).map((pts) => ({ type: "polyline", pts, closed: true }));
}
function* askLength(ctx, prompt, value, { min = 0 } = {}) {
  const r = yield { want: "value", kind: "length", prompt, defaultText: formatLength(value, ctx.units()), allowNone: true };
  if (r.none) return value;
  if (!(r.value > min)) { ctx.message(`It must be greater than ${min}.`); return value; }
  return r.value;
}

def("WALL", "Draw walls (AutoCAD Architecture's WALLADD): a start point, then each next point; the walls join at their ends and where they meet others. Arc: a curved wall through a middle point. Width, Height, Justify (Center / Left / Right), Style (a wall style: its components and width); Close, Undo.", function* (ctx) {
  const st = ARCH.wall;
  const doc = ctx.drawing.doc;
  if (st.style && !AS.wallStyleOf(doc, st.style)) st.style = null;          // a style deleted since: back to Standard
  let first = null;
  for (;;) {
    ctx.message(`${st.style ? `Style = ${st.style}, ` : ""}Width = ${formatLength(st.t, ctx.units())}, Height = ${formatLength(st.h, ctx.units())}, Justify = ${st.just}`);
    const r = yield { want: "point", prompt: "Specify start point", options: [opt("W", "Width"), opt("H", "Height"), opt("J", "Justify"), opt("S", "Style")], allowNone: true };
    if (r.none) return;
    if (r.option?.key === "W") { const t = yield* askLength(ctx, "Wall width", st.t); if (t !== st.t || st.style) { st.t = t; st.style = null; } continue; }
    if (r.option?.key === "H") { st.h = yield* askLength(ctx, "Wall height", st.h); continue; }
    if (r.option?.key === "J") {
      const j = yield { want: "value", kind: "option", prompt: "Justify", options: [opt("C", "Center"), opt("L", "Left"), opt("R", "Right")], defaultText: st.just[0].toUpperCase(), allowNone: true };
      if (!j.none) st.just = { C: "center", L: "left", R: "right" }[j.option.key];
      continue;
    }
    if (r.option?.key === "S") {
      const v = yield { want: "value", kind: "text", prompt: "Wall style name (Standard for none) or [?]", defaultText: st.style || "Standard", allowNone: true };
      const name = v.none ? "" : String(v.value || "").trim();
      if (!name) continue;
      if (name === "?") { ctx.message(`Wall styles: ${AS.wallStylesOf(doc).map((x) => `${x.name} (${formatLength(AS.styleThickness(x), ctx.units())})`).join(", ") || "none"}.`); continue; }
      if (/^(standard|\.)$/i.test(name)) { st.style = null; continue; }
      const ws = AS.wallStyleOf(doc, name);
      if (!ws) { ctx.message(`There is no wall style "${name}". Type ? to list them.`); continue; }
      st.style = ws.name; st.t = AS.styleThickness(ws);
      continue;
    }
    first = r.point;
    break;
  }
  const layer = archLayer(doc, "wall");
  const made = [];
  let last = first;
  const shape = (p, bulge = 0) => ({ type: "wall", layer, a: last, b: p, t: st.t, h: st.h, base: 0, just: st.just, ...(bulge ? { bulge } : {}), ...(st.style ? { style: st.style } : {}) });
  for (;;) {
    const options = [opt("A", "Arc"), ...(made.length ? [opt("U", "Undo")] : []), ...(made.length >= 2 ? [opt("C", "Close")] : [])];
    const r = yield { want: "point", prompt: "Specify end point", options, base: last, allowNone: true, preview: (p) => (G.dist(last, p) > 1e-6 ? wallPreview(shape(p)) : []) };
    if (r.none) return;
    if (r.option?.key === "U") { ctx.drawing.undo(); made.pop(); last = made.length ? ctx.drawing.get(made[made.length - 1])?.b || first : first; continue; }
    let p, bulge = 0;
    if (r.option?.key === "A") {
      // a curved wall: a point on it, then its end
      const m = yield { want: "point", prompt: "Specify mid point", base: last, allowNone: true };
      if (!m.point) continue;
      const e = yield { want: "point", prompt: "Specify end point", allowNone: true,
        preview: (q) => { const k = AR.bulgeThrough(last, m.point, q); return k === null || G.dist(last, q) < 1e-6 ? [] : wallPreview(shape(q, k)); } };
      if (!e.point) continue;
      const k = AR.bulgeThrough(last, m.point, e.point);
      if (k === null || G.dist(last, e.point) < 1e-6) { ctx.message("The three points must be different."); continue; }
      p = e.point; bulge = k;
    } else p = r.option?.key === "C" ? first : r.point;
    if (G.dist(last, p) < 1e-6) { ctx.message("The end point is the start point."); continue; }
    if (bulge && !AR.wallFrame(shape(p, bulge))) { ctx.message("That curve is too tight for the wall's width."); continue; }
    const w = addEntity(ctx, "Wall", shape(p, bulge));
    if (w) made.push(w.id);
    if (r.option?.key === "C") return;
    last = p;
  }
});

/** DOOR, WINDOW, OPENING: click on a wall where it goes; for a door, then the side it opens to and its hinge. */
function* placeOpening(ctx, kind) {
  const st = ARCH[kind];
  const name = { door: "door", window: "window", opening: "opening" }[kind];
  const styles = kind === "door" ? AR.DOOR_STYLES : kind === "window" ? AR.WINDOW_STYLES : null;
  const layer = archLayer(ctx.drawing.doc, kind);
  for (;;) {
    ctx.message(`Width = ${formatLength(st.w, ctx.units())}, Height = ${formatLength(st.h, ctx.units())}${kind === "window" ? `, Sill = ${formatLength(st.sill, ctx.units())}` : ""}${styles ? `, Style = ${st.style}` : ""}`);
    const options = [opt("W", "Width"), opt("H", "Height"), ...(kind === "window" ? [opt("SI", "Sill")] : []), ...(styles ? [opt("S", "Style")] : [])];
    const r = yield { want: "point", pick: true, prompt: `Select a wall where the ${name} goes`, options, allowNone: true };
    if (r.none) return;
    const k = r.option?.key;
    if (k === "W") { st.w = yield* askLength(ctx, `${name[0].toUpperCase()}${name.slice(1)} width`, st.w); continue; }
    if (k === "H") { st.h = yield* askLength(ctx, `${name[0].toUpperCase()}${name.slice(1)} height`, st.h); continue; }
    if (k === "SI") { st.sill = yield* askLength(ctx, "Sill height", st.sill, { min: -1 }); continue; }
    if (k === "S") {
      const v = yield { want: "value", kind: "option", prompt: "Style", options: styles.map((s) => opt(s.slice(0, 2).toUpperCase(), s[0].toUpperCase() + s.slice(1))), defaultText: st.style.slice(0, 2).toUpperCase(), allowNone: true };
      if (!v.none) st.style = styles.find((s) => s.slice(0, 2).toUpperCase() === v.option.key) || st.style;
      continue;
    }
    const wall = nearestEditable(ctx, r.point, ["wall"]);
    if (!wall) { ctx.message("Click on a wall."); continue; }
    const L = AR.wallLength(wall);
    // where along the wall: the point clicked, moved in just enough to fit
    let at = AR.wallStation(wall, r.point).at;
    at = Math.min(Math.max(at, st.w / 2), L - st.w / 2);
    const openings = Object.values(ctx.drawing.doc.entities).filter((e) => e?.type === "opening");
    const bad = AR.openingFits(wall, openings, at, st.w);
    if (bad) { ctx.message(bad); continue; }
    const side = AR.wallStation(wall, r.point).side;
    const ent = { type: "opening", layer, kind, wall: wall.id, at, w: st.w, h: st.h, sill: kind === "window" ? st.sill : 0, style: st.style, hinge: "start", side, frame: st.frame };
    const made = addEntity(ctx, name[0].toUpperCase() + name.slice(1), ent);
    if (!made) continue;
    if (kind === "door" && st.style !== "sliding") {
      // the side it opens to, and (single doors) the hinge: the jamb nearer the point
      const q = yield { want: "point", prompt: "Specify the side the door opens to <keep>", allowNone: true, base: ctx.drawing.get(made.id)?.geom?.o };
      if (q.point) {
        const where = AR.wallStation(wall, q.point);
        const sd = where.side;
        const hinge = where.at < at ? "start" : "end";
        const now = ctx.drawing.get(made.id);
        if (now && (now.side !== sd || now.hinge !== hinge)) {
          try { ctx.drawing.transact("Door swing", (tx) => tx.update({ ...now, side: sd, hinge })); } catch (err) { ctx.message(err.message); }
        }
      }
    }
  }
}
def("DOOR", "Put a door in a wall (AutoCAD Architecture's DOORADD): click on the wall where it goes, then the side it opens to (the hinge is on the jamb nearer that point). Width, Height, Style (Single / Double / Sliding).", function* (ctx) { yield* placeOpening(ctx, "door"); });
def("WINDOW", "Put a window in a wall (WINDOWADD): click on the wall where it goes. Width, Height, Sill, Style (Casement / Sliding / Fixed).", function* (ctx) { yield* placeOpening(ctx, "window"); });
def("OPENING", "Put a plain opening in a wall (OPENINGADD): click on the wall where it goes. Width, Height.", function* (ctx) { yield* placeOpening(ctx, "opening"); });

def("ROOM", "Mark a room (AutoCAD Architecture's SPACEADD): its name, then a point inside it; the room finds its boundary (walls, doors and windows closed, columns left out) and shows its area. It follows its walls.", function* (ctx) {
  const n = yield { want: "value", kind: "text", prompt: "Room name", defaultText: "ROOM", allowNone: true };
  const name = n.none || !String(n.value || "").trim() ? "ROOM" : String(n.value).trim().slice(0, 200);
  const layer = archLayer(ctx.drawing.doc, "room");
  for (;;) {
    const r = yield { want: "point", prompt: `Pick a point inside ${name}`, options: [opt("H", "label Height")], allowNone: true };
    if (r.none) return;
    if (r.option?.key === "H") { ARCH.room.h = yield* askLength(ctx, "Label height", ARCH.room.h); continue; }
    const doc = ctx.drawing.doc;
    const key = curLevelKey(doc);
    const ent = { type: "room", layer, seed: r.point, p: r.point, name, h: ARCH.room.h, ...(key ? { level: key } : {}) };
    const geom = roomGeom(doc, ent, wallFaces(doc, key));
    if (!geom) { ctx.message("No closed room was found around that point (walls, doors and windows, lines and polylines bound a room)."); continue; }
    const made = addEntity(ctx, "Room", { ...ent, geom });
    if (made) ctx.message(`${name}: ${geom.areaText}, perimeter ${formatLength(geom.perimeter, ctx.units())}.`);
    return;
  }
});

def("COLUMN", "Place columns (COLUMNADD): their centre; Width, Depth, Round (a diameter), Rotation. Filled solid.", function* (ctx) {
  const st = ARCH.column;
  const layer = archLayer(ctx.drawing.doc, "column");
  let rot = 0;
  for (;;) {
    ctx.message(st.r > 0 ? `Round, diameter ${formatLength(2 * st.r, ctx.units())}` : `${formatLength(st.w, ctx.units())} × ${formatLength(st.d, ctx.units())}`);
    const shape = (p) => (st.r > 0 ? { type: "column", layer, p, r: st.r, rot: 0, h: 3000 } : { type: "column", layer, p, w: st.w, d: st.d, rot, h: 3000 });
    const r = yield { want: "point", prompt: "Specify column centre", options: [opt("W", "Width"), opt("D", "Depth"), opt("R", "Round"), opt("RO", "Rotation")], allowNone: true,
      preview: (p) => AR.columnParts({ ...shape(p), fill: "none" }) };
    if (r.none) return;
    const k = r.option?.key;
    if (k === "W") { st.w = yield* askLength(ctx, "Column width", st.w); st.r = 0; continue; }
    if (k === "D") { st.d = yield* askLength(ctx, "Column depth", st.d); st.r = 0; continue; }
    if (k === "R") { const dia = yield* askLength(ctx, "Column diameter", st.r > 0 ? 2 * st.r : 450); st.r = dia / 2; continue; }
    if (k === "RO") { const a = yield { want: "value", kind: "angle", prompt: "Rotation", defaultText: formatAngle(rot, ctx.units()), allowNone: true }; if (!a.none) rot = a.value; continue; }
    addEntity(ctx, "Column", shape(r.point));
  }
});

def("BEAM", "Draw a beam in plan (BEAMADD): its start and end; Width, Depth. Drawn dashed (it is above the cut).", function* (ctx) {
  const st = ARCH.beam;
  const layer = archLayer(ctx.drawing.doc, "beam");
  for (;;) {
    ctx.message(`Width = ${formatLength(st.w, ctx.units())}, Depth = ${formatLength(st.depth, ctx.units())}`);
    const r = yield { want: "point", prompt: "Specify start point", options: [opt("W", "Width"), opt("D", "Depth")], allowNone: true };
    if (r.none) return;
    if (r.option?.key === "W") { st.w = yield* askLength(ctx, "Beam width", st.w); continue; }
    if (r.option?.key === "D") { st.depth = yield* askLength(ctx, "Beam depth", st.depth); continue; }
    const a = r.point;
    const b = yield { want: "point", prompt: "Specify end point", base: a, allowNone: true, preview: (p) => (G.dist(a, p) > 1e-6 ? AR.beamParts({ a, b: p, w: st.w }) : []) };
    if (!b.point || G.dist(a, b.point) < 1e-6) return;
    addEntity(ctx, "Beam", { type: "beam", layer, a, b: b.point, w: st.w, depth: st.depth, el: 3000 - st.depth });
  }
});

// ------------------------------------------------------------------ door and window tags (Phase 7, core/tags.js)
/** DOORTAG / WINDOWTAG: pick a door (or window), then where its tag goes (Enter: its automatic place); All: every one not yet tagged. */
function* tagCommand(ctx, kind) {
  const doc = () => ctx.drawing.doc;
  const word = kind === "door" ? "door" : "window";
  const h = TG.TAG_DEFAULTS.h;
  const layer = archLayer(doc(), `${kind}tag`);
  for (;;) {
    const r = yield { want: "point", pick: true, prompt: `Select a ${word}`, options: [opt("A", "All")], allowNone: true };
    if (r.none) return;
    if (r.option?.key === "A") {
      const list = doc().order.map((id) => doc().entities[id]).filter((e) => e?.type === "opening" && e.kind === kind && e.geom && ctx.drawing.isEditable(e) && !TG.tagsOf(doc(), e.id).length);
      if (!list.length) { ctx.message(`Every ${word} already has a tag.`); continue; }
      try { ctx.drawing.transact(`${kind === "door" ? "Door" : "Window"} tags`, (tx) => { for (const o of list) { const t = TG.newTag(doc(), o, { h }); if (t) tx.add({ ...t, layer }); } }); }
      catch (err) { ctx.message(err.message); return; }
      ctx.message(`${list.length} ${word}${list.length === 1 ? "" : "s"} tagged.`);
      continue;
    }
    // the door or window under the click: a line of it, or anywhere inside its footprint in the wall
    const inside = (e) => { const g = e.geom; if (!g) return false; const q = G.sub(r.point, g.o); return Math.abs(G.dot(q, g.u)) <= e.w / 2 && Math.abs(G.dot(q, g.n)) <= g.ht + 1e-9; };
    const near = nearestEditable(ctx, r.point, ["opening"]);
    const o = near?.kind === kind ? near : doc().order.map((id) => doc().entities[id]).find((e) => e?.type === "opening" && e.kind === kind && ctx.drawing.isEditable(e) && inside(e));
    if (!o || o.kind !== kind) { ctx.message(`Nothing to tag there — click on a ${word}.`); continue; }
    const had = TG.tagsOf(doc(), o.id)[0];
    if (had) { ctx.message(`That ${word} is already tagged (${had.value}). Move its tag, or delete it to tag it again.`); continue; }
    const auto = TG.newTag(doc(), o, { h });
    if (!auto) { ctx.message(`That ${word} has no place on its wall yet.`); continue; }
    const q = yield { want: "point", prompt: "Specify tag location", base: o.geom.o, allowNone: true, defaultText: "beside it",
      preview: (p) => AR.tagParts({ ...auto, p, layer }) };
    const t = q.point ? TG.newTag(doc(), o, { h, p: q.point }) : auto;
    addEntity(ctx, `${kind === "door" ? "Door" : "Window"} tag`, { ...t, layer });
  }
}
def("DOORTAG", "Tag doors with their marks (D1, D2 …: one mark for each type and size, as the door schedule lists them): pick a door, then where its tag goes (Enter: in its swing); All tags every door not yet tagged. A tag follows its door: moved, resized, renumbered or deleted with it.", function* (ctx) { yield* tagCommand(ctx, "door"); });
def("WINDOWTAG", "Tag windows with their marks (W1, W2 …: one mark for each type, size and sill, as the window schedule lists them): pick a window, then where its tag goes (Enter: on the room side); All tags every window not yet tagged. A tag follows its window.", function* (ctx) { yield* tagCommand(ctx, "window"); });

// ------------------------------------------------------------------ floors, ceilings, levels (Phase 7c)
/** The level new objects go on now ("" when the drawing has one level). */
const curLevelKey = (doc) => (LV.levelsOn(doc) ? LV.currentLevel(doc).id : "");
const SURF = { floor: { ...AR.FLOOR_DEFAULTS }, ceiling: { ...AR.CEILING_DEFAULTS, material: AR.CEILING_MATERIAL[AR.CEILING_DEFAULTS.kind] } };
/** A closed outline from points picked one by one (Enter or Close after three). */
function* pickOutline(ctx) {
  const first = yield { want: "point", prompt: "Specify first point", allowNone: true };
  if (!first.point) return null;
  const pts = [first.point];
  for (;;) {
    const last = pts[pts.length - 1];
    const r = yield { want: "point", prompt: "Specify next point", base: last, allowNone: true, options: pts.length >= 3 ? [opt("C", "Close")] : [],
      preview: (p) => [{ type: "polyline", pts: [...pts, p], closed: pts.length >= 2 }] };
    if (r.none || r.option?.key === "C") break;
    if (r.point && G.dist(r.point, last) > 1e-6) pts.push(r.point);
  }
  if (pts.length < 3 || !(Math.abs(G.signedArea(pts)) > 1e-6)) { ctx.message("An outline needs at least three points round an area."); return null; }
  return G.signedArea(pts) < 0 ? pts.reverse() : pts;
}
/** A closed polyline's or a circle's outline as points (arcs in short straight pieces), or null. */
function outlineOf(e) {
  if (!(e.type === "circle" || (e.type === "polyline" && (e.closed || (e.pts.length > 3 && G.samePoint(e.pts[0], e.pts[e.pts.length - 1], 1e-9)))))) return null;
  const pts = H.boundarySegments(e, E.curvePoints).map(([a]) => ({ x: a.x, y: a.y }));
  if (pts.length >= 2 && G.samePoint(pts[0], pts[pts.length - 1], 1e-9)) pts.pop();
  if (pts.length < 3 || !(Math.abs(G.signedArea(pts)) > 1e-6)) return null;
  return G.signedArea(pts) < 0 ? pts.reverse() : pts;
}
/** FLOOR and CEILING: click inside a room (it follows the room), on a closed polyline or circle, or pick its outline. */
function* placeSurface(ctx, type) {
  const st = SURF[type];
  const doc = ctx.drawing.doc;
  const u = () => ctx.units();
  const layer = archLayer(doc, type);
  const Name = type === "floor" ? "Floor" : "Ceiling";
  for (;;) {
    if (st.material !== undefined && type === "ceiling" && !AS.materialOf(doc, st.material)) st.material = AR.CEILING_MATERIAL[st.kind];
    if (type === "floor" && !AS.materialOf(doc, st.finish)) st.finish = AS.materialsOf(doc).find((m) => m.cat === "Flooring")?.name || AS.materialsOf(doc)[0]?.name || "";
    ctx.message(type === "floor" ? `Finish = ${st.finish}, ${formatLength(st.ft, u())} thick, finished floor ${levelText(st.off, u())} from its level`
      : `Type = ${AR.CEILING_LABELS[st.kind]}, Height = ${formatLength(st.ch, u())} above the floor${st.kind === "grid" ? `, Grid = ${formatLength(st.gx, u())} × ${formatLength(st.gy, u())}` : ""}`);
    const options = type === "floor" ? [opt("P", "Points"), opt("F", "Finish"), opt("T", "Thickness"), opt("O", "Offset")]
      : [opt("P", "Points"), opt("T", "Type"), opt("H", "Height"), opt("M", "Material"), ...(st.kind === "grid" ? [opt("G", "Grid")] : [])];
    const r = yield { want: "point", pick: true, prompt: `Click inside a room, or on a closed polyline or circle, for the ${type}`, options, allowNone: true };
    if (r.none) return;
    const k = r.option?.key;
    if (k === "F" || k === "M") {
      const what = k === "F" ? "Floor finish (a material)" : "Ceiling material";
      const v = yield { want: "value", kind: "text", prompt: `${what} or [?]`, defaultText: k === "F" ? st.finish : st.material, allowNone: true };
      const name = v.none ? "" : String(v.value || "").trim();
      if (name === "?") { ctx.message(AS.materialsOf(doc).map((m) => `${m.name} (${m.cat})`).join(", ")); continue; }
      if (!name) continue;
      const m = AS.materialOf(doc, name);
      if (!m) { ctx.message(`There is no material "${name}". Type ? to list them, or add it in Materials.`); continue; }
      if (k === "F") st.finish = m.name; else st.material = m.name;
      continue;
    }
    if (k === "T" && type === "floor") { st.ft = yield* askLength(ctx, "Finish thickness", st.ft, { min: -1e-9 }); continue; }
    if (k === "O") {
      const v = yield { want: "value", kind: "length", prompt: "Finished floor level above the level (negative: below, as in a toilet)", defaultText: formatLength(st.off, u()), allowNone: true };
      if (!v.none && Number.isFinite(v.value)) st.off = v.value;
      continue;
    }
    if (k === "T") {
      const v = yield { want: "value", kind: "option", prompt: "Ceiling type", options: [opt("S", "Slab"), opt("G", "Gypsum"), opt("P", "POP"), opt("R", "gRid")],
        defaultText: { slab: "S", gypsum: "G", pop: "P", grid: "R" }[st.kind], allowNone: true };
      if (!v.none) { st.kind = { S: "slab", G: "gypsum", P: "pop", R: "grid" }[v.option.key]; st.material = AR.CEILING_MATERIAL[st.kind]; }
      continue;
    }
    if (k === "H") { st.ch = yield* askLength(ctx, "Ceiling height above the floor", st.ch); continue; }
    if (k === "G") { st.gx = yield* askLength(ctx, "Grid along X", st.gx, { min: 9.999 }); st.gy = yield* askLength(ctx, "Grid along Y", st.gy, { min: 9.999 }); continue; }
    const key = curLevelKey(doc);
    let loops = null, room = null, p = null, h = st.h;
    if (k === "P") {
      const pts = yield* pickOutline(ctx);
      if (!pts) continue;
      loops = [pts.map((q) => ({ x: q.x, y: q.y }))];
    } else {
      const rm = roomAt(doc, r.point, key, (e) => ctx.drawing.isEditable(e));
      if (rm) {
        const has = doc.order.map((id) => doc.entities[id]).find((e) => e?.type === type && e.room === rm.id);
        if (has) { ctx.message(`${rm.name || "That room"} already has a ${type}.`); continue; }
        room = rm.id; loops = rm.geom.loops; h = rm.h;
        p = { x: rm.p.x, y: rm.p.y - 3.2 * rm.h };            // under the room's name and area (two lines)
      } else {
        const o = nearestEditable(ctx, r.point, ["polyline", "circle"]);
        const pts = o && outlineOf(o);
        if (!pts) { ctx.message(`Click inside a room (ROOM), on a closed polyline or circle, or type P to pick the ${type}'s outline.`); continue; }
        loops = [pts];
      }
    }
    if (!p) { const c = G.polygonCentroid(loops[0]); p = c && G.pointInPolygon(c, loops[0]) ? c : loops[0][0]; }
    const base = { type, layer, loops, ...(room ? { room } : {}), ...(key ? { level: key } : {}), p: { x: p.x, y: p.y }, h, angle: st.angle || 0, from: st.from || "corner" };
    const ent = type === "floor" ? { ...base, finish: st.finish, ft: st.ft, off: st.off } : { ...base, kind: st.kind, ch: st.ch, material: st.material, gx: st.gx, gy: st.gy };
    const geom = surfaceGeom(doc, ent);
    const made = addEntity(ctx, Name, { ...ent, geom });
    if (made) ctx.message(`${Name}: ${geom.text.join(", ")}, ${formatArea(geom.area, u())}${room ? " (it follows its room)" : ""}.`);
  }
}
def("FLOOR", "Floors (AutoCAD Architecture's SLABADD, as a finish): click inside a room (the floor follows the room), on a closed polyline or circle, or Points; Finish (a material: its pattern is drawn), Thickness, Offset (finished floor level above the level). Shown in the floor plan.", function* (ctx) { yield* placeSurface(ctx, "floor"); });
def("CEILING", "Ceilings: click inside a room (the ceiling follows it), on a closed polyline or circle, or Points; Type (Slab, Gypsum, POP false ceiling, gRid 600 × 600), Height above the floor, Material, Grid size. Shown in the ceiling plan (RCP).", function* (ctx) { yield* placeSurface(ctx, "ceiling"); });

def("LEVEL", "Levels at the command line: type a level's name to make it current; New makes a level (name, elevation, height) and makes it current; ? lists them; All shows the other levels faded for reference, Current shows only the current one. The Levels dialog is LEVELS.", function* (ctx) {
  const doc = ctx.drawing.doc;
  const u = () => ctx.units();
  /** New: a level above the top one (or at the elevation typed), made current. */
  function* newLevel() {
    const base = LV.levelsForEdit(doc);
    const n = LV.nextLevel(base);
    const v = yield { want: "value", kind: "text", prompt: "New level name", defaultText: n.name, allowNone: true };
    const name = v.none || !String(v.value || "").trim() ? n.name : String(v.value).trim();
    const el = yield { want: "value", kind: "length", prompt: "Elevation of its floor", defaultText: formatLength(n.el, u()), allowNone: true };
    const h = yield* askLength(ctx, "Height to the next floor", n.h);
    const lv = { ...n, name, el: el.none || !Number.isFinite(el.value) ? n.el : el.value, h };
    const first = !LV.levelsOn(doc);
    const err = LV.saveLevels(ctx.drawing, [...base, lv], lv.id);
    ctx.message(err || `Level ${name} at ${levelText(lv.el, u())}, ${formatLength(h, u())} high: it is current.${first ? ` What was drawn so far is on ${base[0].name}.` : ""}`);
  }
  if (!LV.levelsOn(doc)) {
    const r = yield { want: "value", kind: "option", prompt: "The drawing has one level. Make a new one", options: [opt("N", "New")], defaultText: "N", allowNone: true };
    if (!r.none && r.option?.key === "N") yield* newLevel();
    return;
  }
  const list = () => LV.levelsOf(doc).map((l) => `${l.id === LV.currentLevel(doc).id ? "* " : ""}${l.name} (${levelText(l.el, ctx.units())}, ${formatLength(l.h, ctx.units())} high)`).join("; ");
  for (;;) {
    const r = yield { want: "value", kind: "text", prompt: `Current level <${LV.currentLevel(doc).name}>: enter a level name, or [?/New/All shown/Current only]`, allowNone: true };
    if (r.none || !String(r.value || "").trim()) return;
    const text = String(r.value).trim();
    const lv = LV.levelByName(doc, text);
    if (lv) { const err = LV.setCurrentLevel(ctx.drawing, lv.id); ctx.message(err || `Current level: ${lv.name}.`); return; }
    if (/^n(ew)?$/i.test(text)) { yield* newLevel(); return; }
    if (text === "?") { ctx.message(list()); continue; }
    if (/^a(ll( shown)?)?$/i.test(text)) { LV.setLevelShow(ctx.drawing, "all"); ctx.message("The other levels are shown faded (for reference; make a level current to change it)."); return; }
    if (/^c(urrent( only)?)?$/i.test(text)) { LV.setLevelShow(ctx.drawing, "current"); ctx.message("Only the current level is shown."); return; }
    ctx.message(`There is no level "${text}". Type ? to list them.`);
  }
});
def("RCP", "The reflected ceiling plan (ceilings shown, floors hidden) or the floor plan (floors shown, ceilings hidden): Floor or Ceiling; Enter switches between them.", function* (ctx) {
  const now = ctx.drawing.doc.planView === "ceiling" ? "ceiling" : "floor";
  const r = yield { want: "value", kind: "option", prompt: "Show", options: [opt("F", "Floor plan"), opt("C", "Ceiling plan")], defaultText: now === "ceiling" ? "F" : "C", allowNone: true };
  const key = r.none ? (now === "ceiling" ? "F" : "C") : r.option.key;
  const view = key === "C" ? "ceiling" : "floor";
  LV.setPlanView(ctx.drawing, view);
  ctx.message(view === "ceiling" ? "Ceiling plan: ceilings are shown, floors hidden." : "Floor plan: floors are shown, ceilings hidden.");
});

// ------------------------------------------------------------------ furniture, lighting, electrical symbols (Phase 7d)
const SYM = { last: null, sizes: {}, rot: {} };
/** The symbol's parts placed at p, turned by rot (for the preview). */
function symbolPreview(sym, params, p, rot) {
  const m = G.mMultiply(G.mTranslate(p.x, p.y), G.mRotate(rot));
  return SY.symbolParts(sym, params).map((k) => E.transform(k, m));
}
const sizeText = (sym, p, u) => (sym.cat === "furniture" ? `${formatLength(p.w, u)} × ${formatLength(p.d, u)}` : sym.linear ? `${formatLength(p.w, u)} long` : `size ${formatLength(p.sz, u)}`);
def("SYMBOL", "Place furniture, a light fitting or an electrical point from the library: its name (? lists them), then each insertion point; Width / Depth (furniture), Length (strip lights), Size (symbols), Rotation. Each size is a block named after it.", function* (ctx) {
  const doc = ctx.drawing.doc, u = () => ctx.units();
  let sym = null;
  while (!sym) {
    const v = yield { want: "value", kind: "text", prompt: "Symbol name or [?]", defaultText: SYM.last ? SY.symbolById(SYM.last).name : undefined, allowNone: true };
    const text = v.none || !String(v.value || "").trim() ? (SYM.last ? SY.symbolById(SYM.last).name : "") : String(v.value).trim();
    if (!text) return;
    if (text === "?") { for (const c of SY.CATEGORIES) ctx.message(`${c.label}: ${SY.SYMBOLS.filter((s) => s.cat === c.id).map((s) => s.name).join(", ")}`); continue; }
    sym = SY.findSymbol(text);
    if (!sym) ctx.message(`There is no symbol "${text}" (or more than one starts so). Type ? to list them.`);
  }
  SYM.last = sym.id;
  const layer = SY.symbolLayer(doc, sym);
  let made = 0;
  for (;;) {
    const params = SY.symbolParams(sym, SYM.sizes[sym.id]);
    const rot = SYM.rot[sym.id] || 0;
    ctx.message(`${sym.name}: ${sizeText(sym, params, u())}, rotation ${formatAngle(rot, u())}`);
    const options = [...(sym.cat === "furniture" ? [opt("W", "Width"), opt("D", "Depth")] : sym.linear ? [opt("L", "Length")] : [opt("S", "Size")]), opt("R", "Rotation")];
    const r = yield { want: "point", prompt: "Specify insertion point", options, allowNone: true, preview: (p) => symbolPreview(sym, params, p, rot) };
    if (r.none) break;
    const k = r.option?.key;
    if (k === "W" || k === "L") { SYM.sizes[sym.id] = { ...params, w: yield* askLength(ctx, k === "W" ? "Width" : "Length", params.w) }; continue; }
    if (k === "D") { SYM.sizes[sym.id] = { ...params, d: yield* askLength(ctx, "Depth", params.d) }; continue; }
    if (k === "S") { SYM.sizes[sym.id] = { ...params, sz: yield* askLength(ctx, "Symbol size", params.sz) }; continue; }
    if (k === "R") {
      const a = yield { want: "value", kind: "angle", prompt: "Rotation", defaultText: formatAngle(rot, u()), allowNone: true };
      if (!a.none) SYM.rot[sym.id] = G.normAngle(a.value);
      continue;
    }
    if (!r.point) break;
    const p = SY.symbolParams(sym, SYM.sizes[sym.id]);
    if (Object.values(p).some((v) => !(v > 0 && v <= SY.MAX_SIZE))) { ctx.message(`Sizes go from more than 0 to ${SY.MAX_SIZE} mm.`); continue; }
    try {
      ctx.drawing.transact(sym.name, (tx) => { const id = SY.ensureSymbolBlock(tx, ctx.drawing.doc, E.newBlockId, sym, p); tx.add(SY.symbolInsert(id, r.point, rot, sym, layer)); });
      made++;
    } catch (err) { ctx.message(err.message); }
  }
  if (made) ctx.message(`${made} × ${sym.name} placed.`);
});

/** The symbols on the current level (and on every level), whichever plan is shown. */
function symbolsHere(doc) {
  const cur = LV.currentLevel(doc);
  return doc.order.map((id) => doc.entities[id]).filter((e) => e?.type === "insert" && (!cur || !e.level || e.level === cur.id));
}
def("SYMCOUNT", "Count the furniture, light fittings and electrical points on the current level (as AutoCAD's COUNT): listed by symbol and size; Table places the list as a table (category, symbol, number).", function* (ctx) {
  const doc = ctx.drawing.doc;
  const rows = SY.countSymbols(symbolsHere(doc), E.getBlock);
  const cur = LV.currentLevel(doc);
  if (!rows.length) { ctx.message(`There are no library symbols${cur ? ` on ${cur.name}` : ""}.`); return; }
  for (const c of SY.CATEGORIES) {
    const list = rows.filter((r) => r.cat === c.id);
    if (list.length) ctx.message(`${c.label}: ${list.map((r) => `${r.name} × ${r.count}`).join(", ")} (${list.reduce((t, r) => t + r.count, 0)})`);
  }
  const t = yield { want: "value", kind: "option", prompt: "Place them as a table", options: [opt("T", "Table")], allowNone: true };
  if (t.none || t.option?.key !== "T") return;
  const tp = newTextProps(doc), h = tp.h > 0 ? tp.h : textSizeOf(doc);
  const make = (p) => {
    let e = TB.newTable({ p, cols: 3, rows: rows.length, h, colW: niceHeight(14 * h), style: tp.style });
    e = TB.setColWidth(e, 1, niceHeight(28 * h));
    e = TB.setCell(e, 0, 0, `Symbols${cur ? ` — ${cur.name}` : ""}`);
    ["Category", "Symbol", "Number"].forEach((x, c) => { e = TB.setCell(e, 1, c, x); });
    rows.forEach((r, i) => { e = TB.setCell(e, 2 + i, 0, SY.CATEGORIES.find((c) => c.id === r.cat).label); e = TB.setCell(e, 2 + i, 1, r.name); e = TB.setCell(e, 2 + i, 2, String(r.count)); });
    return e;
  };
  const p = yield { want: "point", prompt: "Specify insertion point (top-left corner)", allowNone: true, preview: (q) => [make(q)] };
  if (!p.point) return;
  addEntity(ctx, "Symbol table", make(p.point));
});

const SCHED = { kind: "rooms", cat: null };
def("SCHEDULE", "Place a schedule (as AutoCAD Architecture's SCHEDULEADD): a table of the Rooms (area, perimeter, floor, ceiling), Doors, Windows (type and size, counted), Symbols (in each room) or Circuits (load, wiring, checks) on the current level, or on every level; it keeps itself up to date as the drawing changes.", function* (ctx) {
  const doc = ctx.drawing.doc;
  const KINDS = { R: "rooms", D: "doors", W: "windows", S: "symbols", C: "circuits" };
  const k = yield { want: "value", kind: "option", prompt: "Schedule of", defaultText: { rooms: "Rooms", doors: "Doors", windows: "Windows", symbols: "Symbols", circuits: "Circuits" }[SCHED.kind], allowNone: true,
    options: [opt("R", "Rooms"), opt("D", "Doors"), opt("W", "Windows"), opt("S", "Symbols"), opt("C", "Circuits")] };
  const kind = k.none ? SCHED.kind : KINDS[k.option?.key];
  if (!kind) return;
  SCHED.kind = kind;
  let cat = null;
  if (kind === "symbols") {
    const c = yield { want: "value", kind: "option", prompt: "Which symbols", defaultText: "All", allowNone: true,
      options: [opt("A", "All"), opt("F", "Furniture"), opt("L", "Lighting"), opt("E", "Electrical")] };
    cat = { F: "furniture", L: "lighting", E: "electrical" }[c.option?.key] || null;
  }
  let all = false;
  if (LV.levelsOn(doc)) {
    const l = yield { want: "value", kind: "option", prompt: `Levels`, defaultText: "Current", allowNone: true, options: [opt("C", "Current"), opt("A", "All")] };
    all = l.option?.key === "A";
  }
  const tp = newTextProps(doc), h = tp.h > 0 ? tp.h : textSizeOf(doc);
  const level = LV.currentLevel(doc)?.id;
  const make = (p) => SC.newSchedule(ctx.drawing.doc, { kind, cat, all, p, h, style: tp.style, level });
  const p = yield { want: "point", prompt: "Specify insertion point (top-left corner)", allowNone: true, preview: (q) => [make(q)] };
  if (!p.point) return;
  const t = addEntity(ctx, SC.SCHEDULE_TITLES[kind], make(p.point));
  if (t) { const e = ctx.drawing.get(typeof t === "string" ? t : t.id); if (e) ctx.message(`${e.cells[0][0]}: ${Math.max(0, e.rows.length - 2)} row(s). It keeps itself up to date; Properties › Keep up to date turns that off.`); }
});

/** WIRE's settings, kept for the next time: the circuit new wires are on, arcs or straight. */
const WIRE = { circuit: null, straight: false };
export const WIRE_BULGE = 0.3;
def("WIRE", "Draw wiring (as AutoCAD MEP's WIRE): click a switch, light fitting or point, then each one the wiring goes on to; a wire joined to a symbol follows it. Circuit names the circuit (C1, C2 …; a circuit schedule adds them up); Arc or Straight; Undo.", function* (ctx) {
  const tol = ctx.view.pickTolerance?.() ?? 1;
  const at = (p) => WR.symbolAt(ctx.drawing.doc, p, tol, (e) => ctx.drawing.isEditable(e));
  const layer = archLayer(ctx.drawing.doc, "wire");
  const made = [];
  let prev = null;
  // a wire to a light fitting is shown where the light is: in the ceiling plan (between points, in both plans)
  const inCeiling = (id) => !!id && ctx.drawing.get(id)?.plan === "ceiling";
  const wire = (a, b, from, to) => ({ type: "wire", layer, a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, bulge: WIRE.straight ? 0 : WIRE_BULGE,
    ...(from ? { from } : {}), ...(to ? { to } : {}), ...(WIRE.circuit ? { circuit: WIRE.circuit } : {}), ...(inCeiling(from) || inCeiling(to) ? { plan: "ceiling" } : {}) });
  ctx.message(`Circuit: ${WIRE.circuit || "none"}; ${WIRE.straight ? "straight" : "arcs"}.`);
  for (;;) {
    const options = [opt("C", "Circuit"), opt(WIRE.straight ? "A" : "S", WIRE.straight ? "Arc" : "Straight"), ...(made.length ? [opt("U", "Undo")] : [])];
    const r = yield { want: "point", prompt: prev ? "Next light, switch or point" : "Start at a switch, light or point", options, allowNone: true,
      ...(prev ? { base: prev.p, preview: (q) => { const s = at(q), b = s ? s.p : q; return G.dist(prev.p, b) > 1e-6 ? [wire(prev.p, b)] : []; } } : {}) };
    if (r.none) break;
    const k = r.option?.key;
    if (k === "C") {
      const v = yield { want: "value", kind: "text", prompt: "Circuit name (. for none)", defaultText: WIRE.circuit || "C1", allowNone: true };
      if (v.none) continue;
      const t = String(v.value ?? "").trim();
      if (t === ".") { WIRE.circuit = null; ctx.message("New wires are on no circuit."); continue; }
      const err = WR.circuitNameError(t);
      if (err) { ctx.message(err); continue; }
      WIRE.circuit = t; ctx.message(`New wires are on circuit ${t}.`);
      continue;
    }
    if (k === "A" || k === "S") { WIRE.straight = k === "S"; continue; }
    if (k === "U") {
      const id = made.pop();
      const w = ctx.drawing.get(id);
      try { ctx.drawing.transact("Undo wire", (tx) => tx.remove(id)); } catch (err) { ctx.message(err.message); }
      prev = w ? { p: w.a, id: w.from } : null;
      continue;
    }
    if (!r.point) break;
    const s = at(r.point);
    const p = s ? { x: s.p.x, y: s.p.y } : r.point;
    if (!prev) {
      prev = { p, id: s?.id };
      ctx.message(s ? `From ${WR.wiredSymbol(s).def.name}.` : "That is not on a light or a point: the wiring starts at the point clicked.");
      continue;
    }
    if (G.dist(prev.p, p) <= 1e-6) { ctx.message("That is where the wire starts."); continue; }
    const made1 = addEntity(ctx, "Wire", wire(prev.p, p, prev.id, s?.id));
    if (!made1) continue;
    made.push(made1.id);
    prev = { p, id: s?.id };
  }
  if (made.length) ctx.message(`${made.length} wire${made.length === 1 ? "" : "s"}${WIRE.circuit ? ` on circuit ${WIRE.circuit}` : ""}.`);
});
def("CIRCUITS", "List the circuits (as AutoCAD MEP's circuit report): for each, its lights, fans, sockets and power points, its load and the length of its wiring, with the IS 732 checks (a lighting circuit up to 10 points and 800 W; a power circuit up to 2 power points); Table places a circuit schedule.", function* (ctx) {
  const doc = ctx.drawing.doc, cur = LV.currentLevel(doc);
  const list = WR.circuitsOf(doc, (e) => !cur || !e.level || e.level === cur.id);
  if (!list.length) { ctx.message(`There are no wires${cur ? ` on ${cur.name}` : ""}. Draw them with WIRE.`); return; }
  for (const c of list) {
    ctx.message(`${c.name}: ${c.lights} light${c.lights === 1 ? "" : "s"}, ${c.fans} fan${c.fans === 1 ? "" : "s"}, ${c.sockets} socket${c.sockets === 1 ? "" : "s"}, ${c.power} power point${c.power === 1 ? "" : "s"}; ${c.load} W; wiring ${formatLength(c.length, ctx.units())}${c.notes.length ? ` — check: ${c.notes.join("; ")}` : ""}.`);
  }
  const t = yield { want: "value", kind: "option", prompt: "Place them as a table", options: [opt("T", "Table")], allowNone: true };
  if (t.none || t.option?.key !== "T") return;
  const tp = newTextProps(doc), h = tp.h > 0 ? tp.h : textSizeOf(doc);
  const make = (p) => SC.newSchedule(ctx.drawing.doc, { kind: "circuits", p, h, style: tp.style, level: cur?.id });
  const p = yield { want: "point", prompt: "Specify insertion point (top-left corner)", allowNone: true, preview: (q) => [make(q)] };
  if (!p.point) return;
  addEntity(ctx, SC.SCHEDULE_TITLES.circuits, make(p.point));
});

// ------------------------------------------------------------------ sections and elevations (8b, core/section3d.js)
/** The 3D kernel: at once when the host has it loaded, else when it has loaded (the command waits; Esc cancels). */
function* kernelOf(ctx) {
  const K = ctx.kernel();
  if (K) return K;
  const p = ctx.loadKernel();
  if (!p) { ctx.message("Sections and elevations need the 3D kernel, which is not available here."); return null; }
  const r = yield { want: "wait", prompt: "Loading the 3D kernel", promise: p };
  if (r.error || !r.value) { ctx.message(`The 3D kernel could not be loaded${r.error?.message ? `: ${r.error.message}` : ""}.`); return null; }
  return r.value;
}
const markLetters = (i) => (i < 26 ? String.fromCharCode(65 + i) : markLetters(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));
const marksOf = (doc) => doc.order.map((id) => doc.entities[id]).filter((e) => e?.type === "section");
/** The next free names: sections A, B … Z, AA …; elevations 1, 2, 3 … */
function nextMarkNames(doc, kind, count = 1) {
  const used = new Set(marksOf(doc).map((e) => e.name.trim().toUpperCase()));
  const out = [];
  for (let i = 0; out.length < count; i++) { const n = kind === "elevation" ? String(i + 1) : markLetters(i); if (!used.has(n)) out.push(n); }
  return out;
}
/** A view's block: its drawing (the view worked out from the 3D model now), its name made unique among the other blocks. */
function viewBlockDef(doc, mark, view, id, rev) {
  return { id, name: S3.viewBlockName(doc, mark, id), base: { x: 0, y: 0 }, rev, secview: true, src: S3.viewSource(doc, mark), ents: S3.viewEntities(view, mark, S3.TITLE_SIZE * textSizeOf(doc), mark.layer) };
}
/** The drawings' outline while they are being placed (each from its mark's left end, `gap` apart): their lines when the
 * kernel has worked them out already, else a box as wide as the mark and 3000 high. */
function viewGhosts(views, at, gap) {
  const out = [];
  let x = at.x;
  for (const { mark, view } of views) {
    const L = S3.viewFrame(mark).L, b = view?.box || { minX: 0, maxX: L, minY: 0, maxY: 3000 };
    const c = (px, py) => ({ x: x + px, y: at.y + py });
    out.push({ type: "polyline", pts: [c(b.minX, b.minY), c(b.maxX, b.minY), c(b.maxX, b.maxY), c(b.minX, b.maxY)], closed: true, layer: mark.layer });
    if (view) for (const l of view.lines.slice(0, 400)) out.push({ type: "line", a: c(l.a.x, l.a.y), b: c(l.b.x, l.b.y), layer: mark.layer });
    x += L + gap;
  }
  return out;
}
/** Make the marks, their drawings' blocks and the drawings (each with its mark's left end at the point, in a row `gap`
 * apart), as one undo step. */
function placeViews(ctx, label, views, at, gap) {
  let x = at.x;
  try {
    return ctx.drawing.transact(label, (tx) => {
      const made = [];
      for (const { mark, view } of views) {
        const id = E.newBlockId();
        const def = viewBlockDef(ctx.drawing.doc, mark, view, id, 1);
        tx.set(`blocks.${id}`, def);
        const m = tx.add({ ...mark, blk: id });
        tx.add({ type: "insert", block: id, p: { x, y: at.y }, s: 1, rot: 0, attrs: {}, layer: mark.layer });
        x += S3.viewFrame(mark).L + gap;
        made.push({ mark: m, def, view });
      }
      return made;
    });
  } catch (err) { ctx.message(err.message); return null; }
}
/** Ask where the drawings go (with their lines shown when the kernel is loaded already), then work them out and place them. */
function* placeMarks(ctx, label, marks, prompt, gap) {
  const K0 = ctx.kernel();
  const first = marks.map((mark) => ({ mark, view: K0 ? S3.viewOf(ctx.drawing.doc, K0, mark) : null }));
  const at = yield { want: "point", prompt, preview: (q) => viewGhosts(first, q, gap) };
  if (!at.point) return null;
  const K = K0 || (yield* kernelOf(ctx));
  if (!K) return null;
  const views = K0 ? first : marks.map((mark) => ({ mark, view: S3.viewOf(ctx.drawing.doc, K, mark) }));
  return placeViews(ctx, label, views, at.point, gap);
}
const viewSummary = (made) => made.map(({ def, view }) => `${def.name}: ${view.stats.cut} cut outline${view.stats.cut === 1 ? "" : "s"}, ${view.stats.lines} line${view.stats.lines === 1 ? "" : "s"} (${view.stats.ms} ms)`).join("; ");

/** SECTION, and ELEVATION's Line option: a line, the side it looks to, a name, a depth, then where the drawing goes. */
function* lineView(ctx, kind) {
  const doc = ctx.drawing.doc;
  ctx.loadKernel();                                        // starts loading while the points are picked
  const h = S3.MARK_SIZE * textSizeOf(doc), layer = archLayer(doc, kind);
  const [name0] = nextMarkNames(doc, kind);
  const mk = (a, b, side = 1, name = name0) => ({ type: "section", kind, a, b, side, name, h, layer, ...(kind === "elevation" ? { m: G.mid(a, b) } : {}) });
  const what = kind === "elevation" ? "elevation line" : "section line";
  const p1 = yield { want: "point", prompt: `Specify the ${what}'s start point` };
  if (!p1.point) return;
  const p2 = yield { want: "point", prompt: "Specify its end point", base: p1.point, preview: (q) => (G.dist(p1.point, q) > 1e-6 ? [mk(p1.point, q)] : []) };
  if (!p2.point) return;
  const a = p1.point, b = p2.point;
  if (!(G.dist(a, b) >= 1)) { ctx.message("The line needs two different points."); return; }
  const sideOf = (q) => (G.cross(G.sub(b, a), G.sub(q, a)) >= 0 ? 1 : -1);
  const sd = yield { want: "point", prompt: "Specify the side to look towards", allowNone: true, defaultText: "left of the line", preview: (q) => [mk(a, b, sideOf(q))] };
  const side = sd.point ? sideOf(sd.point) : 1;
  const nm = yield { want: "value", kind: "text", prompt: "Name", defaultText: name0, allowNone: true };
  const name = nm.none || !nm.value?.trim() ? name0 : nm.value.trim().slice(0, 32);
  const nameErr = S3.markNameError(doc, {}, name);
  if (nameErr) { ctx.message(nameErr); return; }
  const dp = yield { want: "value", kind: "length", prompt: "Depth (how far it sees)", defaultText: "All", allowNone: true, options: [opt("A", "All")] };
  if (dp.value !== undefined && !(dp.value > 0)) { ctx.message("The depth must be more than zero (or All)."); return; }
  const mark = { ...mk(a, b, side, name), ...(dp.value > 0 ? { depth: dp.value } : {}) };
  const made = yield* placeMarks(ctx, kind === "elevation" ? "Elevation" : "Section", [mark], "Specify where the drawing goes (the line's left end as seen, at floor level)", 0);
  if (made) ctx.message(`${viewSummary(made)}. When the plan changes, SECTIONUPDATE makes it again.`);
}
def("SECTION", "Cut a section (as AutoCAD Architecture's building section line): draw the line in plan and pick the side it looks to; its drawing, worked out from the 3D model (walls, floors, ceilings, columns, beams, furniture and fittings: what is cut filled and outlined heavy, what is seen beyond it with the hidden lines removed), is placed where you click. SECTIONUPDATE makes it again after the plan changes.", function* (ctx) {
  yield* lineView(ctx, "section");
});
def("ELEVATION", "Interior elevations (as AutoCAD Architecture's): click inside a room for its four walls' elevations, seen from that point along the room's sides, placed in a row; or Line: one elevation from a line and a side (an outside elevation, say). Worked out from the 3D model; SECTIONUPDATE makes them again after the plan changes.", function* (ctx) {
  const doc = ctx.drawing.doc;
  ctx.loadKernel();
  const r = yield { want: "point", prompt: "Click inside a room for its interior elevations", options: [opt("L", "Line")] };
  if (r.option?.key === "L") { yield* lineView(ctx, "elevation"); return; }
  if (!r.point) return;
  const key = LV.levelsOn(doc) ? LV.currentLevel(doc)?.id || "" : "";
  const room = roomAt(doc, r.point, key);
  if (!room) { ctx.message("There is no room there. Rooms are made with ROOM (click inside the walls)."); return; }
  const walls = doc.order.map((id) => doc.entities[id]).filter((e) => e?.type === "wall" && LV.levelKey(doc, e) === key);
  const margin = Math.max(0, ...walls.map((w) => w.t || 0)) || AR.WALL_DEFAULTS.t;
  const h = S3.MARK_SIZE * textSizeOf(doc), layer = archLayer(doc, "elevation");
  const marks = S3.interiorMarks(room, r.point, { names: nextMarkNames(doc, "elevation", 4), h, margin, lvl: LV.levelsOn(doc) ? key : undefined }).map((m) => ({ ...m, layer }));
  if (!marks.length) { ctx.message("That room has no outline yet."); return; }
  const made = yield* placeMarks(ctx, "Interior elevations", marks, "Specify where the drawings go (the first one's left end, at floor level; the others follow to its right)", Math.max(1000, 6 * h));
  if (made) ctx.message(`${room.name || "Room"}: ${viewSummary(made)}. When the plan changes, SECTIONUPDATE makes them again.`);
});
def("SECTIONUPDATE", "Make section and elevation drawings again from the 3D model as it is now (after the plan has changed): the selected marks or drawings, or All. Properties shows whether a drawing is out of date.", function* (ctx) {
  const doc = ctx.drawing.doc;
  const fromIds = (ids) => {
    const out = new Set();
    for (const id of ids) {
      const e = ctx.drawing.get(id);
      if (e?.type === "section") out.add(e.id);
      else if (e?.type === "insert" && doc.blocks?.[e.block]?.secview) for (const m of marksOf(doc)) if (m.blk === e.block) out.add(m.id);
    }
    return [...out];
  };
  let ids = fromIds(ctx.selection());
  if (!ids.length) {
    const r = yield { want: "selection", prompt: "Select section or elevation marks or drawings (Enter: all of them)" };
    ids = r.ids?.length ? fromIds(r.ids) : marksOf(doc).map((e) => e.id);
  }
  const marks = ids.map((id) => ctx.drawing.get(id)).filter((m) => m && m.blk && doc.blocks?.[m.blk]);
  if (!marks.length) { ctx.message("There are no section or elevation drawings to update. SECTION and ELEVATION make them."); return; }
  const K = yield* kernelOf(ctx);
  if (!K) return;
  const out = [];
  try {
    ctx.drawing.transact("Update sections", (tx) => {
      for (const m of marks) {
        const mark = ctx.drawing.get(m.id), old = ctx.drawing.doc.blocks[mark.blk];
        const view = S3.viewOf(ctx.drawing.doc, K, mark);
        const def = viewBlockDef(ctx.drawing.doc, mark, view, old.id, (old.rev || 0) + 1);
        tx.set(`blocks.${old.id}`, def);
        out.push({ def, view });
      }
    });
  } catch (err) { ctx.message(err.message); return; }
  ctx.message(`Updated ${out.length} drawing${out.length === 1 ? "" : "s"}: ${viewSummary(out)}.`);
});

// ------------------------------------------------------------------ 3D solids drawn by hand (Phase 8e): BOX, EXTRUDE, REVOLVE
// They are made in plan, as AutoCAD makes them in the world XY plane seen from above, and appear in the 3D view, sections and
// glTF export with everything else. Profiles are used up as AutoCAD's DELOBJ says (3, its default: they are deleted).
const SOLID = { h: 1000 };
/** DELOBJ: 0 keeps the objects a solid is made from; 1 to 3 delete them (in the same undo step). */
const delobj = (doc) => { const v = doc.settings?.delobj; return [0, 1, 2, 3].includes(v) ? v : 3; };
/** A height from a typed value (negative: downwards) or from two points (2Point). null when given none. */
function* askHeight(ctx, prompt) {
  for (;;) {
    const r = yield { want: "value", kind: "length", prompt, defaultText: formatLength(SOLID.h, ctx.units()), options: [opt("2P", "2Point")], allowNone: true };
    if (r.option?.key === "2P") {
      const a = yield { want: "point", prompt: "Specify first point" }; if (!a.point) return null;
      const b = yield { want: "point", prompt: "Specify second point", base: a.point }; if (!b.point) return null;
      const h = G.dist(a.point, b.point);
      if (!(h > 1e-9)) { ctx.message("The two points are the same: the height must not be zero."); continue; }
      SOLID.h = h; return h;
    }
    if (r.none) return SOLID.h;
    if (!(Math.abs(r.value) > 1e-9)) { ctx.message("The height must not be zero."); continue; }
    SOLID.h = Math.abs(r.value);
    return r.value;
  }
}
/** z0 and h (> 0) from a height that may point down. */
const upright = (h) => (h < 0 ? { z0: h, h: -h } : { z0: 0, h });

def("BOX", "Draw a box, a 3D solid: its first corner and the opposite corner in plan, then its height. Center: from its middle; Cube: all sides one length; Length: its length (a point also gives its direction), then width. 2Point: the height as the distance between two points. A negative height goes down.", function* (ctx) {
  const rect = (a, b) => ({ type: "polyline", pts: [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }], closed: true });
  let first = yield { want: "point", prompt: "Specify first corner", options: [opt("C", "Center")], allowNone: true };
  if (first.none) return;
  let centre = null;
  if (first.option?.key === "C") {
    const c = yield { want: "point", prompt: "Specify center", allowNone: true };
    if (!c.point) return;
    centre = c.point;
  } else if (!first.point) return;
  const base = centre || first.point;
  let box = null;                                                 // { p, w, d, rot }
  while (!box) {
    const r = yield { want: "point", prompt: centre ? "Specify corner" : "Specify other corner", base, options: [opt("C", "Cube"), opt("L", "Length")], allowNone: true,
      preview: (q) => { const a = centre ? G.sub(G.mul(centre, 2), q) : base; return G.dist(a, q) > 1e-9 ? [rect(a, q)] : []; } };
    if (r.none) return;
    const k = r.option?.key;
    if (k === "C" || k === "L") {
      const L = yield { want: "value", kind: "length", acceptPoint: true, base, prompt: "Specify length", preview: (q) => [{ type: "line", a: base, b: q }] };
      if (L.none || L.option) return;
      const len = L.point ? G.dist(base, L.point) : Math.abs(L.value);
      if (!(len > 1e-9)) { ctx.message("The length must be greater than zero."); continue; }
      const rot = L.point ? G.angleOf(base, L.point) : 0;
      const u = { x: Math.cos(rot), y: Math.sin(rot) }, v = { x: -u.y, y: u.x };
      if (k === "C") {
        const p = centre ? G.sub(centre, G.add(G.mul(u, len / 2), G.mul(v, len / 2))) : base;
        addEntity(ctx, "Box", { type: "solid", kind: "box", p, w: len, d: len, h: len, rot: G.normAngle(rot), z0: centre ? -len / 2 : 0 });
        return;
      }
      const W = yield { want: "value", kind: "length", acceptPoint: true, base, prompt: "Specify width", preview: (q) => {
        const t = G.dot(G.sub(q, base), v); return Math.abs(t) > 1e-9 ? [{ type: "polyline", pts: [base, G.add(base, G.mul(u, len)), G.add(G.add(base, G.mul(u, len)), G.mul(v, t)), G.add(base, G.mul(v, t))], closed: true }] : [];
      } };
      if (W.none || W.option) return;
      const wid = W.point ? G.dot(G.sub(W.point, base), v) : W.value;      // a point on the right gives a box on the right
      if (!(Math.abs(wid) > 1e-9)) { ctx.message("The width must not be zero."); continue; }
      let p = wid > 0 ? base : G.add(base, G.mul(v, wid));
      if (centre) p = G.sub(centre, G.add(G.mul(u, len / 2), G.mul(v, Math.abs(wid) / 2)));
      box = { p, w: len, d: Math.abs(wid), rot: G.normAngle(rot) };
      break;
    }
    const q = r.point, a = centre ? G.sub(G.mul(centre, 2), q) : base;
    if (Math.abs(q.x - a.x) < 1e-9 || Math.abs(q.y - a.y) < 1e-9) { ctx.message("The corners must not be in line: a box needs a length and a width."); continue; }
    box = { p: { x: Math.min(a.x, q.x), y: Math.min(a.y, q.y) }, w: Math.abs(q.x - a.x), d: Math.abs(q.y - a.y), rot: 0 };
  }
  const h = yield* askHeight(ctx, "Specify height");
  if (h === null) return;
  // from its centre, the box is centred on the plane too (AutoCAD's Center: the centre is the middle of the solid)
  const z = centre ? { z0: -Math.abs(h) / 2, h: Math.abs(h) } : upright(h);
  addEntity(ctx, "Box", { type: "solid", kind: "box", ...box, ...z });
  ctx.message(`Box ${formatLength(box.w, ctx.units())} × ${formatLength(box.d, ctx.units())} × ${formatLength(z.h, ctx.units())}.`);
});

/**
 * The profiles in a selection (EXTRUDE, REVOLVE), as REGION finds them: closed polylines, circles, full ellipses, closed
 * splines, regions (one profile with its holes), and lines and arcs that close a loop. { profiles: [{ loops, src, used }],
 * open, crossing }.
 */
function solidProfiles(ctx, ids) {
  const ents = ids.map((id) => ctx.drawing.get(id)).filter(Boolean);
  const profiles = [], used = new Set();
  let crossing = 0, other = 0;
  for (const e of ents) {
    if (e.type === "region") { profiles.push({ loops: e.loops.map((L) => ({ pts: L.pts.map((p) => ({ ...p })), ...(L.b ? { b: [...L.b] } : {}) })), src: e, used: [e.id] }); used.add(e.id); continue; }
    const L = e.type === "polyline" && !e.closed && e.pts.length > 2 && G.samePoint(e.pts[0], e.pts[e.pts.length - 1], 1e-6)
      ? RG.loopOf({ ...e, closed: true, pts: e.pts.slice(0, -1), ...(e.b ? { b: e.b.slice(0, -1) } : {}) }) : RG.loopOf(e);
    if (!L) continue;
    if (RG.loopSelfIntersects(L)) { crossing++; used.add(e.id); continue; }
    profiles.push({ loops: [L], src: e, used: [e.id] }); used.add(e.id);
  }
  const loose = ents.filter((e) => !used.has(e.id) && (e.type === "line" || e.type === "arc" || (e.type === "polyline" && !e.closed)));
  if (loose.length >= 2) {
    const j = M.join(loose);
    if (!j.error) j.add.forEach((p, i) => {
      if (!p.closed) return;
      const L = RG.cleanLoop(p);
      if (!L) return;
      const from = j.chains[i];
      if (RG.loopSelfIntersects(L)) { crossing++; from.forEach((id) => used.add(id)); return; }
      profiles.push({ loops: [L], src: ctx.drawing.get(from[0]), used: from }); from.forEach((id) => used.add(id));
    });
  }
  for (const e of ents) if (!used.has(e.id)) other++;
  return { profiles, other, crossing };
}
/** What was left out of a selection, said once. */
function profileNotes(r) {
  return [r.other ? `${r.other} object(s) left out: only closed objects (or lines and arcs that close a loop) and regions make solids.` : "",
    r.crossing ? `${r.crossing} loop(s) cross themselves and were left out.` : ""].filter(Boolean).join(" ");
}
/** The new solids added and their profiles used up (DELOBJ), in one undo step. */
function addSolids(ctx, label, made) {
  const gone = delobj(ctx.drawing.doc) ? [...new Set(made.flatMap((m) => m.used))] : [];
  const props = (e) => ({ layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null, ...(e.level ? { level: e.level } : {}) });
  try {
    ctx.drawing.transact(label, (tx) => {
      for (const id of gone) tx.remove(id);
      for (const m of made) tx.add({ ...props(m.src), type: "solid", ...m.solid });
    });
  } catch (err) { ctx.message(err.message); return false; }
  ctx.setSelection([]);
  return true;
}

def("EXTRUDE", "Make 3D solids by extruding closed objects up (a negative height: down): closed polylines, circles, ellipses, closed splines, regions (with their holes), or lines and arcs that close a loop; each becomes one solid. 2Point: the height as the distance between two points. The objects are used up (DELOBJ).", function* (ctx) {
  const ids = yield* selectObjects(ctx, "Select objects to extrude"); if (!ids) return;
  const r = solidProfiles(ctx, ids);
  const note = profileNotes(r);
  if (!r.profiles.length) { ctx.message(note || "Nothing to extrude. Select closed objects or regions."); return; }
  const h = yield* askHeight(ctx, "Specify height of extrusion");
  if (h === null) return;
  const made = r.profiles.map((p) => ({ ...p, solid: { kind: "extrude", loops: p.loops, ...upright(h) } }));
  if (!addSolids(ctx, "Extrude", made)) return;
  ctx.message(`${made.length} solid(s) made, ${formatLength(Math.abs(h), ctx.units())} ${h < 0 ? "down" : "high"}.${note ? ` ${note}` : ""}`);
});

def("REVOLVE", "Make 3D solids by turning closed objects about an axis: pick the axis's two points (or Object: a line; X / Y: the drawing's axes), then the angle (360 for a full turn; a positive angle turns by the right-hand rule about the axis). STart angle, Reverse; Upright (the Studio's own): the profile and axis are read as an elevation and the solid stands at the axis start (a turned leg, a vase). The objects are used up (DELOBJ).", function* (ctx) {
  const ids = yield* selectObjects(ctx, "Select objects to revolve"); if (!ids) return;
  const r = solidProfiles(ctx, ids);
  const note = profileNotes(r);
  if (!r.profiles.length) { ctx.message(note || "Nothing to revolve. Select closed objects or regions."); return; }
  let axis = null;
  const ax = yield { want: "point", prompt: "Specify axis start point or define axis by", options: [opt("O", "Object"), opt("X", "X"), opt("Y", "Y")], allowNone: true };
  const k = ax.option?.key || (ax.none ? "O" : null);
  if (k === "X") axis = { a: { x: 0, y: 0 }, b: { x: 1, y: 0 } };
  else if (k === "Y") axis = { a: { x: 0, y: 0 }, b: { x: 0, y: 1 } };
  else if (k === "O") {
    const s = yield* pickObject(ctx, "Select an object", { types: ["line", "polyline"], what: "a line (or a straight polyline segment)" });
    if (!s.e) return;
    if (s.e.type === "line") axis = { a: s.e.a, b: s.e.b };
    else {
      const segs = E.pieces(s.e).filter((q) => q.k === "seg");
      const near = segs.sort((p, q) => G.pointSegmentDistance(s.point, p.a, p.b) - G.pointSegmentDistance(s.point, q.a, q.b))[0];
      if (!near) { ctx.message("That polyline has no straight segment to use as the axis."); return; }
      axis = { a: near.a, b: near.b };
    }
    // the axis line itself is not a profile: it stays
  } else {
    const b = yield { want: "point", prompt: "Specify axis endpoint", base: ax.point, allowNone: true, preview: (q) => [{ type: "line", a: ax.point, b: q }] };
    if (!b.point) return;
    if (G.dist(ax.point, b.point) < 1e-9) { ctx.message("The axis needs two different points."); return; }
    axis = { a: ax.point, b: b.point };
  }
  if (G.dist(axis.a, axis.b) < 1e-9) { ctx.message("The axis has no length."); return; }
  let a0 = 0, rev = false, up = false, ang = null;
  while (ang === null) {
    const v = yield { want: "value", kind: "angle", prompt: `Specify angle of revolution${up ? " (upright)" : ""}`, defaultText: "360",
      options: [opt("ST", "STart angle"), opt("R", "Reverse"), opt("U", "Upright")], allowNone: true };
    const o = v.option?.key;
    if (o === "ST") { const s = yield { want: "value", kind: "angle", prompt: "Specify start angle", defaultText: "0", allowNone: true }; if (!s.none) a0 = s.value; continue; }
    if (o === "R") { rev = !rev; ctx.message(rev ? "The turn is reversed." : "The turn goes the right-hand way about the axis again."); continue; }
    if (o === "U") { up = !up; ctx.message(up ? "Upright: the solid will stand at the axis start, the axis vertical." : "The solid will lie in plan, about the axis as drawn."); continue; }
    const t = v.none ? G.TAU : v.value;
    if (!(Math.abs(t) > 1e-9)) { ctx.message("The angle must not be zero."); continue; }
    if (Math.abs(t) > G.TAU + 1e-9) { ctx.message("The angle can be at most 360 degrees either way."); continue; }
    ang = rev ? -t : t;
  }
  const made = [], bad = [];
  for (const p of r.profiles) {
    const solid = { kind: "revolve", loops: p.loops, a: { ...axis.a }, b: { ...axis.b }, ang, ...(a0 ? { a0 } : {}), z0: 0, ...(up ? { up: true } : {}) };
    const f = SO.revolveFrame(solid);
    if (f.error) { bad.push(f.error); continue; }
    made.push({ ...p, solid });
  }
  if (!made.length) { ctx.message(`Nothing was revolved: ${bad[0]}`); return; }
  if (!addSolids(ctx, "Revolve", made)) return;
  ctx.message(`${made.length} solid(s) made.${bad.length ? ` ${bad.length} profile(s) left: ${bad[0]}` : ""}${note ? ` ${note}` : ""}`);
});

// ------------------------------------------------------------------ double-click editors (batch D): hatches and attributes
const hatchesIn = (ctx, ids) => ids.filter((id) => { const e = ctx.drawing.get(id); return e?.type === "hatch" && ctx.drawing.isEditable(e); });
/** The hatches to change: the selected ones, or one picked. */
function* pickHatches(ctx, prompt = "Select hatch object") {
  const pre = hatchesIn(ctx, editableIds(ctx));
  if (pre.length) return pre;
  const s = yield* pickObject(ctx, prompt, { types: ["hatch"], what: "a hatch" });
  return s.e ? [s.e.id] : null;
}
/** Change every hatch in ids the same way (one undo step). */
function changeHatches(ctx, ids, patch, label = "Hatch edit") {
  const out = [];
  for (const id of ids) {
    const r = HE.changeHatch(ctx.drawing.get(id), patch);
    if (r.error) { ctx.message(r.error); return false; }
    out.push(r.entity);
  }
  try { ctx.drawing.transact(label, (tx) => out.forEach((e) => tx.update(e))); return true; } catch (err) { ctx.message(err.message); return false; }
}
function hatchOrder(ctx, ids, mode) {
  const next = reorder(ctx.drawing.doc.order, ids, mode);
  if (next.every((id, i) => id === ctx.drawing.doc.order[i])) return 0;
  ctx.drawing.transact("Draw order", (tx) => tx.set("order", next));
  return ids.length;
}

def("HATCHEDIT", "Change hatches: pattern, scale, angle, colour, origin, draw order. Double-click a hatch (or select one): the Hatch Editor ribbon tab shows while hatches are selected.", function* (ctx) {
  const o = ctx.opts || {};
  if (o.match) {
    // the Hatch Editor's Match Properties: the hatches being edited take the pattern, scale and angle of the one picked
    const ids = hatchesIn(ctx, o.match);
    if (!ids.length) return;
    const s = yield* pickObject(ctx, "Select hatch object", { types: ["hatch"], what: "a hatch" });
    if (!s.e) { ctx.setSelection(ids); return; }
    try { ctx.drawing.transact("Hatch edit", (tx) => ids.forEach((id) => tx.update(HE.matchHatch(ctx.drawing.get(id), s.e)))); }
    catch (err) { ctx.message(err.message); }
    ctx.setSelection(ids);
    ctx.message(`Pattern ${s.e.pattern}, scale ${+s.e.scale.toFixed(4)}, angle ${formatAngle(s.e.angle || 0, ctx.units())} copied to ${ids.length} hatch${ids.length === 1 ? "" : "es"}.`);
    return;
  }
  const ids = yield* pickHatches(ctx);
  if (!ids) return;
  ctx.setSelection(ids);
  ctx.message("Change the hatch in the Hatch Editor tab. Close Hatch Editor (or Esc) ends. -HATCHEDIT does it at the command line.");
});

def("-HATCHEDIT", "Change hatches at the command line: Properties (pattern, scale, angle), recreate Boundary, Origin, DRaw order.", function* (ctx) {
  const ids = yield* pickHatches(ctx);
  if (!ids) return;
  ctx.setSelection(ids);
  const first = () => ctx.drawing.get(ids[0]);
  for (;;) {
    const r = yield { want: "value", kind: "option", prompt: "Enter hatch option", options: [opt("P", "Properties"), opt("B", "recreate Boundary"), opt("O", "Origin"), opt("DR", "DRaw order")], allowNone: true };
    if (r.none) { ctx.setSelection([]); return; }
    const k = r.option.key;
    if (k === "P") {
      ctx.message(`Patterns: ${H.PATTERN_NAMES.join(", ")}`);
      const n = yield { want: "value", kind: "text", prompt: "Enter a pattern name", defaultText: first().pattern, allowNone: true };
      const name = n.none || !String(n.value || "").trim() ? first().pattern : String(n.value).trim().toUpperCase();
      if (!H.PATTERNS[name] && name !== first().pattern) { ctx.message(`There is no pattern called "${name}".`); continue; }
      const patch = name === first().pattern ? {} : { pattern: name };
      if (name !== "SOLID") {
        const s = yield { want: "value", kind: "number", prompt: "Specify a scale for the pattern", defaultText: String(+first().scale.toFixed(4)), allowNone: true };
        if (!s.none) patch.scale = s.value;
        const a = yield { want: "value", kind: "angle", prompt: "Specify an angle for the pattern", defaultText: formatAngle(first().angle || 0, ctx.units()), allowNone: true };
        if (!a.none) patch.angle = a.value;
      }
      if (Object.keys(patch).length && changeHatches(ctx, ids, patch)) ctx.message(`${ids.length} hatch${ids.length === 1 ? "" : "es"} changed.`);
    } else if (k === "B") {
      const polys = ids.flatMap((id) => HE.boundaryOf(ctx.drawing.get(id)));
      try { ctx.drawing.transact("Recreate boundary", (tx) => polys.forEach((p) => tx.add(p))); ctx.message(`${polys.length} boundary polyline${polys.length === 1 ? "" : "s"} drawn.`); }
      catch (err) { ctx.message(err.message); }
    } else if (k === "O") {
      const u = yield { want: "value", kind: "option", prompt: "Origin", options: [opt("U", "Use current origin"), opt("S", "Set new origin")], defaultText: "S", allowNone: true };
      if (u.none) continue;
      if (u.option.key === "U") { if (changeHatches(ctx, ids, { origin: null })) ctx.message("The pattern starts at the drawing's 0,0 again."); continue; }
      const p = yield { want: "point", prompt: "Specify origin point", options: HE.ORIGINS.map(([key, label]) => opt(key, label)), allowNone: true };
      if (p.none) continue;
      if (changeHatches(ctx, ids, { origin: p.point || p.option.key })) ctx.message("The pattern now starts at the new origin.");
    } else if (k === "DR") {
      const d = yield { want: "value", kind: "option", prompt: "Enter draw order", options: [opt("F", "Bring to front"), opt("B", "Send to back")], defaultText: "B", allowNone: true };
      const mode = d.none || d.option.key === "B" ? "back" : "front";
      ctx.message(hatchOrder(ctx, ids, mode) ? `Sent ${mode === "back" ? "to the back" : "to the front"}.` : "The order did not change.");
    }
  }
});

def("HATCHSETORIGIN", "Move where the pattern of hatches starts: a point, or a corner / the centre of each hatch.", function* (ctx) {
  let ids = hatchesIn(ctx, editableIds(ctx));
  if (!ids.length) {
    const s = yield { want: "selection", prompt: "Select hatch objects" };
    ids = hatchesIn(ctx, s.ids || []);
    if (!ids.length) { ctx.message("No hatches were selected."); return; }
  }
  const p = yield { want: "point", prompt: "Set new origin", options: HE.ORIGINS.map(([key, label]) => opt(key, label)), allowNone: true };
  if (p.none) return;
  if (changeHatches(ctx, ids, { origin: p.point || p.option.key }, "Hatch origin")) ctx.message(`${ids.length} hatch${ids.length === 1 ? "" : "es"} changed.`);
});

def("HATCHTOBACK", "Send every hatch in the drawing behind the other objects.", function* (ctx) { // eslint-disable-line require-yield
  const ids = ctx.drawing.doc.order.filter((id) => ctx.drawing.get(id)?.type === "hatch");
  if (!ids.length) { ctx.message("There are no hatches in the drawing."); return; }
  const n = hatchOrder(ctx, ids, "back");
  ctx.message(n ? `${n} hatch object${n === 1 ? "" : "s"} sent to back.` : `${ids.length} hatch object${ids.length === 1 ? " is" : "s are"} already at the back.`);
});

def("EATTEDIT", "Edit the attributes of a block copy in the Enhanced Attribute Editor: values, text options and properties. Double-click a block with attributes.", function* (ctx) {
  let id = ctx.opts?.id;
  if (!id) {
    const s = yield* pickObject(ctx, "Select a block", { types: ["insert"], what: "a block with attributes" });
    if (!s.e) return;
    id = s.e.id;
  }
  const e = ctx.drawing.get(id);
  if (!e || !attdefsOf(E.getBlock(e.block) || { ents: [] }).length) { ctx.message("The selected block has no editable attributes."); return; }
  if (!ctx.drawing.isEditable(e)) { ctx.message("That block is on a locked or hidden layer."); return; }
  ctx.host("EATTEDIT", id);
});

// ------------------------------------------------------------------ system variables (§24)
def("SETVAR", "Show or change a system variable (OSMODE, GRIDUNIT, LUPREC, DIMTXT, TEXTSIZE …); ? lists them. Typing a variable's name at the command line does the same.", function* (ctx) {
  const env = ctx.sysvars();
  let name = ctx.arg;
  if (!name) {
    const r = yield { want: "value", kind: "text", prompt: "Enter variable name or [?]", defaultText: LAST.setvar || undefined, allowNone: true };
    if (r.none || !String(r.value || "").trim()) { if (!LAST.setvar) return; name = LAST.setvar; } else name = String(r.value).trim();
  }
  if (name === "?") {
    const p = yield { want: "value", kind: "text", prompt: "Enter variable(s) to list", defaultText: "*", allowNone: true };
    const rows = listVars(env, p.none || !String(p.value || "").trim() ? "*" : String(p.value).trim());
    for (const v of rows) ctx.message(`${v.name.padEnd(17)}${v.text}${v.status === "fixed" ? "   (fixed)" : v.status === "readonly" ? "   (read only)" : ""}`);
    ctx.message(rows.length ? `${rows.length} variable${rows.length === 1 ? "" : "s"}. Tools › System variables shows what each one does.` : "No variable matches that name.");
    return;
  }
  const g = getVar(env, name);
  if (!g.ok) { ctx.message(g.error); return; }
  LAST.setvar = g.def.name;
  if (g.def.status === "readonly") { ctx.message(`${g.def.name} = ${g.text} (read only). ${g.def.why}`); return; }
  for (;;) {
    const v = yield { want: "value", kind: "text", prompt: `Enter new value for ${g.def.name}`, defaultText: getVar(env, g.def.name).text, allowNone: true };
    if (v.none || !String(v.value || "").trim()) return;
    const r = setVar(env, g.def.name, v.value);
    if (r.ok) { ctx.message(r.message); return; }
    ctx.message(r.error);   // a refused value asks again, as AutoCAD does
  }
});

// one-step commands handled by the host UI
for (const [name, help] of [
  ["UNDO", "Undo the last change."], ["REDO", "Redo the last undone change."], ["SAVE", "Save the drawing to the server."],
  ["LAYER", "Open the layer manager."], ["UNITS", "Drawing units and precision."], ["OSNAP", "Object snap, tracking and cursor settings."],
  ["DIMSTYLE", "Dimension Style Manager: named styles (Set Current, New, Modify, Override, Compare) with AutoCAD's tabs: Lines, Symbols and Arrows, Text, Fit, Primary Units."],
  ["WALLSTYLE", "Wall styles: named walls made of components (for example plaster, brick, plaster), each a material and a thickness; a wall with a style takes its width from it and draws each component."],
  ["MATERIALS", "Materials: name, category, the hatch they show where cut in plan, and colour (for 3D); wall styles are made of them."],
  ["FURNITURE", "The symbol library at Furniture: beds, wardrobes, sofas, tables, kitchen and bath fittings, each at the size you give, with a drawing of it; Place starts SYMBOL."],
  ["LIGHTING", "The symbol library at Lighting: downlights, spotlights, pendants, chandeliers, wall lights, strip / cove lights, fans; shown in the ceiling plan."],
  ["ELECTRICAL", "The symbol library at Electrical: switches, sockets (6 A, 16 A), TV, data and AC points, switchboards, distribution boards."],
  ["3DORBIT", "The 3D view: the drawing's walls (doors and windows cut out), floors, ceilings, columns and beams as solids worked out from the plan, on their levels; orbit with the mouse. It follows the drawing as you edit."],
  ["LEVELS", "Levels (storeys): name, elevation and floor-to-floor height; set the current level and whether the other levels are shown faded. Walls join, and rooms find their boundaries, on their own level."],
  ["STYLE", "Text styles: font, bold / italic, width factor, oblique angle, fixed height; the current style for new text and notes; fonts this computer lacks are listed."],
  ["REGEN", "Redraw the drawing."], ["ORTHO", "Toggle ortho mode (F8)."], ["GRID", "Toggle the grid (F7)."], ["SNAP", "Toggle grid snap (F9)."],
  ["SELECTALL", "Select all editable objects (Ctrl+A)."], ["HELP", "List the commands."],
  ["DXFOUT", "Export the drawing as an AutoCAD DXF file (choose the unit; a report lists what was written)."],
  ["DXFIN", "Import a DXF (or DWG) file as a new drawing: units are checked and a report lists what was imported."],
  ["GLTFOUT", "Export the 3D model for rendering (Blender, D5 Render, Twinmotion, Enscape …): a glTF binary file (.glb) of the walls with their openings, floors, ceilings, columns, beams, furniture and fittings, each a named object, with materials named as the drawing's; in metres, Y up."],
  ["PLOT", "Plot to a vector PDF at true scale: the current layout, or model space (extents) on a chosen paper size."],
  ["PUBLISH", "Batch plot: several layouts into one multi-page PDF."],
  ["PAGESETUP", "Page setup of the current layout: paper size, orientation, plot style, title block and viewports."],
  ["PROPERTIES", "Open the Properties panel (Ctrl+1 shows / hides it)."],
  ["CLEANSCREENON", "Clean screen: hide the ribbon and the side panel for more drawing space (Ctrl+0)."],
  ["CLEANSCREENOFF", "Bring back the ribbon and the side panel after clean screen (Ctrl+0)."],
  ["COMMANDLINE", "Show the command line (Ctrl+9)."],
  ["COMMANDLINEHIDE", "Hide the command line: typing still works in a small line at the bottom of the drawing (Ctrl+9)."],
  ["TEXTSCR", "Expanded command history on / off (F2)."],
  ["CUI", "Keyboard shortcuts: change keys, keep profiles, see conflicts, reset to defaults."],
  ["SYSVDLG", "System variables: every variable with its value, scope and what it does; search and change them."],
  ["QSELECT", "Quick select: pick objects by type and property (layer, colour, length, radius, text, block name …) with =, <>, >, < or a wildcard."],
]) def(name, help, function* (ctx) { ctx.host(name); }); // eslint-disable-line require-yield

// ------------------------------------------------------------------------------------------------ editing commands, second set
// GROUP / UNGROUP / GROUPEDIT, MATCHPROP, ALIGN, PEDIT, OVERKILL, REVERSE
const editableIds = (ctx) => ctx.selection().filter((id) => { const e = ctx.drawing.get(id); return e && ctx.drawing.isEditable(e); });
/** COPY of every member of a group: the copies form a new unnamed group (as AutoCAD does). `made`: old id → new id. */
/**
 * Doors, windows and openings copied together with their wall (COPY, MIRROR, ARRAY, paste) go in the copy of the wall, at the
 * same place along it. pairs: [source object, its copy as added], one batch of copies at a time.
 */
function rehost(tx, pairs) {
  const made = new Map(pairs.map(([src, add]) => [src.id, add]));
  for (const [src, add] of pairs) {
    // floors and ceilings (7c) copied with their room follow the copy; copied alone, they keep the outline they were given
    if ((src.type === "floor" || src.type === "ceiling") && src.room) {
      if (made.has(src.room)) tx.update({ ...add, room: made.get(src.room).id });
      else { const { room: _r, ...rest } = add; tx.update(rest); }
      continue;
    }
    // wires (7f) copied with their lights and points join the copies; an end whose symbol was not copied lets go
    if (src.type === "wire" && (src.from || src.to)) {
      const { from: _f, to: _t, ...rest } = add;
      const f = src.from && made.get(src.from), t = src.to && made.get(src.to);
      tx.update({ ...rest, ...(f ? { from: f.id } : {}), ...(t ? { to: t.id } : {}) });
      continue;
    }
    if (src.type !== "opening" || !made.has(src.wall)) continue;
    tx.update({ ...add, wall: made.get(src.wall).id, at: src.at });
  }
}
function copyGroups(drawing, tx, made) {
  for (const g of GR.liveGroups(drawing.doc)) {
    const mem = GR.members(drawing.doc, g);
    if (!mem.length || !mem.every((id) => made.has(id))) continue;
    const id = GR.newGroupId(drawing.doc);
    tx.set(`groups.${id}`, { id, name: GR.anonymousName(drawing.doc), desc: g.desc || "", unnamed: true, ids: mem.map((x) => made.get(x)) });
  }
}
function* askGroupName(ctx, prompt = "Enter a group name", exceptId = null) {
  for (;;) {
    const v = yield { want: "value", kind: "text", prompt, allowNone: true };
    const t = String(v.value ?? "").trim();
    if (!t) return null;
    const bad = GR.checkGroupName(ctx.drawing.doc, t, exceptId);
    if (bad) { ctx.message(bad); continue; }
    return t;
  }
}
const groupList = (doc) => GR.liveGroups(doc).filter((g) => !g.unnamed).map((g) => g.name).slice(0, 12).join(", ");
/** Click a member of a group, or type N and its name. */
function* pickGroup(ctx, prompt = "Select group") {
  const doc = ctx.drawing.doc;
  for (;;) {
    const r = yield { want: "point", pick: true, prompt, options: [opt("N", "Name")], allowNone: true };
    if (r.none) return null;
    if (r.option?.key === "N") {
      const v = yield { want: "value", kind: "text", prompt: `Enter a group name${groupList(doc) ? ` (${groupList(doc)})` : ""}`, allowNone: true };
      if (!String(v.value ?? "").trim()) continue;
      const g = GR.groupByName(doc, v.value);
      if (!g) { ctx.message(`There is no group named "${String(v.value).trim()}".`); continue; }
      return g;
    }
    const e = nearestEditable(ctx, r.point, null);
    if (!e) { ctx.message("Nothing to pick there — click an object of the group."); continue; }
    const gs = GR.groupsWith(doc, e.id);
    if (!gs.length) { ctx.message(`That ${E.entityLabel(e).toLowerCase()} is not in a group.`); continue; }
    if (gs.length > 1) ctx.message(`That object is in ${gs.length} groups (${gs.map((g) => g.name).join(", ")}); using ${gs[0].name}. Type N to choose another by name.`);
    return gs[0];
  }
}

def("GROUP", "Make a named group: with group selection on (PICKSTYLE 1, Ctrl+Shift+A), clicking one object picks the whole group.", function* (ctx) {
  const doc = ctx.drawing.doc;
  let name = null, desc = "", ids = editableIds(ctx);
  while (!ids.length) {
    const r = yield { want: "selection", prompt: "Select objects", options: [opt("N", "Name"), opt("D", "Description")] };
    if (r.option?.key === "N") { const v = yield* askGroupName(ctx); if (v) name = v; continue; }
    if (r.option?.key === "D") { const v = yield { want: "value", kind: "text", prompt: "Enter group description", allowNone: true }; desc = String(v.value ?? "").trim().slice(0, 1000); continue; }
    if (!r.ids?.length) { ctx.message("Nothing selected."); return; }
    ids = r.ids;
  }
  if (GR.liveGroups(doc).length >= GR.MAX_GROUPS) { ctx.message(`A drawing can hold up to ${GR.MAX_GROUPS} groups.`); return; }
  const id = GR.newGroupId(doc), g = { id, name: name || GR.anonymousName(doc), desc, unnamed: !name, ids: [...new Set(ids)] };
  ctx.drawing.transact("Group", (tx) => tx.set(`groups.${id}`, g));
  ctx.setSelection([]);
  ctx.message(name ? `Group "${name}" made of ${g.ids.length} object(s).` : `Unnamed group made of ${g.ids.length} object(s) (${g.name}).`);
});

def("UNGROUP", "Dissolve groups (the objects stay).", function* (ctx) {
  const doc = ctx.drawing.doc;
  let gs = [];
  const pre = editableIds(ctx);
  if (pre.length) gs = GR.liveGroups(doc).filter((g) => g.ids.some((id) => pre.includes(id)));
  else { const g = yield* pickGroup(ctx, "Select group"); if (!g) return; gs = [g]; }
  if (!gs.length) { ctx.message("None of the selected objects is in a group."); return; }
  ctx.drawing.transact("Ungroup", (tx) => gs.forEach((g) => tx.set(`groups.${g.id}`, null)));
  ctx.setSelection([]);
  ctx.message(gs.length === 1 ? `Group ${gs[0].name} ungrouped.` : `${gs.length} groups ungrouped.`);
});

def("GROUPEDIT", "Add objects to a group, remove objects from it, or rename it.", function* (ctx) {
  const doc = ctx.drawing.doc;
  const g = yield* pickGroup(ctx, "Select group");
  if (!g) return;
  ctx.setSelection(GR.members(doc, g));
  const k = yield { want: "value", kind: "option", prompt: `Group ${g.name}: enter an option`, options: [opt("A", "Add objects"), opt("R", "Remove objects"), opt("REN", "REName")], allowNone: true };
  if (!k.option) { ctx.setSelection([]); return; }
  if (k.option.key === "REN") {
    const name = yield* askGroupName(ctx, `Enter a new name for group ${g.name}`, g.id);
    if (!name) return;
    ctx.drawing.transact("Rename group", (tx) => tx.set(`groups.${g.id}`, { ...g, name, unnamed: false }));
    ctx.message(`Group renamed to "${name}".`);
    return;
  }
  ctx.setSelection([]);
  const r = yield { want: "selection", prompt: k.option.key === "A" ? "Select objects to add to the group" : "Select objects to remove from the group", noGroups: true };
  const picked = r.ids || [];
  if (!picked.length) { ctx.message("Nothing selected."); return; }
  const now = GR.members(doc, g);
  const ids = k.option.key === "A" ? [...new Set([...now, ...picked])] : now.filter((id) => !picked.includes(id));
  const changed = Math.abs(ids.length - now.length);
  if (!changed) { ctx.message(k.option.key === "A" ? "Those objects are already in the group." : "None of those objects is in the group."); return; }
  ctx.drawing.transact("Edit group", (tx) => tx.set(`groups.${g.id}`, ids.length ? { ...g, ids } : null));
  ctx.setSelection([]);
  ctx.message(!ids.length ? `Every object was removed, so group ${g.name} was deleted.` : `${changed} object(s) ${k.option.key === "A" ? "added to" : "removed from"} group ${g.name} (${ids.length} now).`);
});

// ---- MATCHPROP
const MATCH_SETTINGS = [
  ["C", "Color", "color"], ["LA", "LAyer", "layer"], ["LT", "Ltype", "linetype"], ["LW", "LWeight", "lineweight"],
  ["T", "Text", "text"], ["D", "Dim", "dim"], ["H", "Hatch", "hatch"], ["P", "Polyline", "polyline"], ["LE", "LEader", "leader"],
];
const MATCH = Object.fromEntries(MATCH_SETTINGS.map(([, , k]) => [k, true]));
const setOrDrop = (o, k, v) => { if (v === undefined || v === null) delete o[k]; else o[k] = typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v; };
/**
 * What `dst` becomes when it takes the properties of `src` that are switched on in `s` (AutoCAD's MATCHPROP settings).
 * General: layer, colour, linetype, lineweight. Special (same kind of object only): text style / height / width factor;
 * dimension look (text height, arrows, extension lines, number format, text style); hatch pattern / scale / angle;
 * polyline width; leader text height and style.
 */
export function matchProps(src, dst, s = MATCH) {
  const out = { ...dst };
  if (s.layer) out.layer = src.layer;
  if (s.color) out.color = src.color ?? null;
  if (s.linetype) out.linetype = src.linetype ?? null;
  if (s.lineweight) out.lineweight = src.lineweight ?? null;
  const textLike = (e) => e.type === "text" || e.type === "attdef";
  if (s.text && textLike(src) && textLike(dst)) { out.h = src.h; setOrDrop(out, "style", src.style); setOrDrop(out, "wf", src.wf); }
  if (s.dim && src.type === "dim" && dst.type === "dim") { out.h = src.h; for (const k of ["arrow", "as", "exe", "exo", "fmt", "style"]) setOrDrop(out, k, src[k]); }
  if (s.hatch && src.type === "hatch" && dst.type === "hatch") { out.pattern = src.pattern; out.scale = src.scale; out.angle = src.angle ?? 0; setOrDrop(out, "def", src.def); }
  if (s.polyline && src.type === "polyline" && dst.type === "polyline") setOrDrop(out, "w", src.w > 0 ? src.w : undefined);
  if (s.leader && src.type === "leader" && dst.type === "leader") { out.h = src.h; setOrDrop(out, "style", src.style); setOrDrop(out, "arrow", src.arrow); }
  return out;
}
const matchOn = () => MATCH_SETTINGS.filter(([, , k]) => MATCH[k]).map(([, l]) => l.toLowerCase().replace(/^./, (c) => c.toUpperCase())).join(", ") || "none";

def("MATCHPROP", "Copy properties from one object to others: layer, colour, linetype, lineweight, and text, dimension, hatch, polyline and leader settings.", function* (ctx) {
  const pre = editableIds(ctx);
  let src = pre.length === 1 ? ctx.drawing.get(pre[0]) : null;
  if (!src) {
    const r = yield* pickObject(ctx, "Select source object", { types: null, what: "an object" });
    if (!r.e) return;
    src = r.e;
  }
  ctx.setSelection([]);
  ctx.message(`Current active settings: ${matchOn()}.`);
  let total = 0;
  for (;;) {
    const r = yield { want: "selection", prompt: "Select destination object(s)", options: [opt("S", "Settings")] };
    if (r.option?.key === "S") {
      for (;;) {
        const k = yield { want: "value", kind: "option", prompt: `Switch a setting on or off (on: ${matchOn()})`, options: MATCH_SETTINGS.map(([key, label]) => opt(key, label)), allowNone: true, defaultText: "done" };
        if (!k.option) break;
        const key = MATCH_SETTINGS.find(([x]) => x === k.option.key)[2];
        MATCH[key] = !MATCH[key];
      }
      ctx.message(`Current active settings: ${matchOn()}.`);
      continue;
    }
    const ids = (r.ids || []).filter((id) => id !== src.id);
    if (!ids.length) break;
    src = ctx.drawing.get(src.id) || src;
    let n = 0;
    try {
      ctx.drawing.transact("Match properties", (tx) => {
        for (const id of ids) {
          const e = ctx.drawing.get(id);
          if (!e) continue;
          const out = matchProps(src, e, MATCH);
          if (JSON.stringify(out) !== JSON.stringify(e)) { tx.update(out); n++; }
        }
      });
    } catch (err) { ctx.message(err.message); continue; }
    total += n;
    ctx.setSelection([]);
    ctx.message(n ? `Properties copied to ${n} object(s).` : "Those objects already have these properties.");
  }
  if (total) ctx.message(`MATCHPROP changed ${total} object(s).`);
});

// ---- ALIGN
def("ALIGN", "Move and turn objects so one or two source points land on destination points (optionally scaling them).", function* (ctx) {
  const ids = yield* selectObjects(ctx); if (!ids) return;
  ctx.setSelection(ids);
  const ghosts = (m) => (m ? transformAll(ctx.drawing, ids, m).map(ghost) : []);
  const s1 = yield { want: "point", prompt: "Specify first source point" }; if (!s1.point) return;
  const d1 = yield { want: "point", prompt: "Specify first destination point", base: s1.point,
    preview: (p) => [{ type: "line", a: s1.point, b: p }, ...ghosts(M.alignMatrix(s1.point, p))] };
  if (!d1.point) return;
  const link1 = { type: "line", a: s1.point, b: d1.point };
  const s2 = yield { want: "point", prompt: "Specify second source point or <continue>", allowNone: true, preview: (p) => (G.samePoint(p, s1.point) ? [link1] : [link1, { type: "line", a: s1.point, b: p }]) };
  let m;
  if (!s2.point) m = M.alignMatrix(s1.point, d1.point);
  else {
    if (G.samePoint(s1.point, s2.point)) { ctx.message("The two source points must be different."); return; }
    const d2 = yield { want: "point", prompt: "Specify second destination point", base: s2.point,
      preview: (p) => [link1, { type: "line", a: s2.point, b: p }, ...ghosts(M.alignMatrix(s1.point, d1.point, s2.point, p))] };
    if (!d2.point) return;
    if (G.samePoint(d1.point, d2.point)) { ctx.message("The two destination points must be different."); return; }
    const s3 = yield { want: "point", prompt: "Specify third source point or <continue>", allowNone: true };
    if (s3.point) ctx.message("A third pair of points only matters in 3D; the drawing is 2D, so it is not used.");
    const k = yield { want: "value", kind: "option", prompt: "Scale objects based on alignment points?", options: [opt("Y", "Yes"), opt("N", "No")], allowNone: true, defaultText: "N" };
    m = M.alignMatrix(s1.point, d1.point, s2.point, d2.point, k.option?.key === "Y");
  }
  if (!m) { ctx.message("Those points cannot be aligned."); return; }
  try { ctx.drawing.transact("Align", (tx) => transformAll(ctx.drawing, ids, m).forEach((e) => tx.update(e))); }
  catch (err) { ctx.message(err.message); return; }
  ctx.setSelection([]);
  const k = G.mUniformScale(m);
  ctx.message(`Aligned ${ids.length} object(s)${Math.abs(k - 1) > 1e-12 ? `, scaled by ${+k.toPrecision(8)}` : ""}.`);
});

// ---- REVERSE
def("REVERSE", "Run lines, polylines and splines the other way (their start becomes their end).", function* (ctx) {
  const ids = yield* selectObjects(ctx); if (!ids) return;
  let n = 0;
  try {
    ctx.drawing.transact("Reverse", (tx) => {
      for (const id of ids) { const e = ctx.drawing.get(id), r = e && M.reverseEntity(e); if (r) { tx.update(r); n++; } }
    });
  } catch (err) { ctx.message(err.message); return; }
  ctx.setSelection([]);
  ctx.message(n ? `Reversed ${n} object(s).${n < ids.length ? ` ${ids.length - n} other object(s) have no direction to reverse (only lines, polylines and splines do).` : ""}` : "Only lines, polylines and splines can be reversed.");
});

// ---- OVERKILL
const OK_PROPS = [["C", "Color", "color"], ["LA", "LAyer", "layer"], ["LT", "Ltype", "linetype"], ["LW", "LWeight", "lineweight"]];
def("OVERKILL", "Delete duplicate objects and merge overlapping lines and arcs (one undo step).", function* (ctx) {
  const ids = yield* selectObjects(ctx); if (!ids) return;
  ctx.setSelection(ids);
  const st = LAST.overkill;
  const yn = (b) => (b ? "yes" : "no");
  for (;;) {
    const ign = st.ignore.length ? st.ignore.join(", ") : "none";
    const r = yield { want: "value", kind: "option", allowNone: true, defaultText: "done",
      prompt: `Tolerance ${+st.tol.toPrecision(4)} mm, ignore ${ign}, optimize polylines ${yn(st.polylines)}, merge partial overlaps ${yn(st.overlap)}, merge end to end ${yn(st.endToEnd)}. Enter an option`,
      options: [opt("D", "Done"), opt("O", "tOlerance"), opt("I", "Ignore"), opt("P", "optimize Plines"), opt("C", "combine partial overlap"), opt("E", "combine End to end")] };
    if (!r.option || r.option.key === "D") break;
    if (r.option.key === "O") {
      const v = yield { want: "value", kind: "length", prompt: "Specify tolerance", allowNone: true };
      if (v.none) continue;
      if (!(v.value >= 0) || v.value > 1000) { ctx.message("The tolerance must be between 0 and 1000 mm."); continue; }
      st.tol = v.value;
    } else if (r.option.key === "I") {
      const k = yield { want: "value", kind: "option", prompt: `Property to ignore or compare again (ignored: ${ign})`, options: [...OK_PROPS.map(([key, l]) => opt(key, l)), opt("N", "None")], allowNone: true };
      if (k.option?.key === "N") st.ignore = [];
      else if (k.option) { const p = OK_PROPS.find(([x]) => x === k.option.key)[2]; st.ignore = st.ignore.includes(p) ? st.ignore.filter((x) => x !== p) : [...st.ignore, p]; }
    } else if (r.option.key === "P") st.polylines = !st.polylines;
    else if (r.option.key === "C") st.overlap = !st.overlap;
    else if (r.option.key === "E") st.endToEnd = !st.endToEnd;
  }
  const ents = ids.map((id) => ctx.drawing.get(id)).filter(Boolean);
  const res = M.overkill(ents, st);
  ctx.setSelection([]);
  const { duplicates, merged, vertices } = res.stats;
  if (!res.remove.length && !res.update.length && !res.add.length) { ctx.message("No duplicates or overlaps found."); return; }
  if (!applyResult(ctx, "Overkill", res)) return;
  ctx.message(`${duplicates} duplicate(s) deleted, ${merged} overlapping object(s) merged${vertices ? `, ${vertices} polyline vertex/vertices removed` : ""}.`);
});

// ---- PEDIT
const polylineOf = (e) => {
  const base = { id: e.id, type: "polyline", layer: e.layer, color: e.color ?? null, linetype: e.linetype ?? null, lineweight: e.lineweight ?? null, closed: false };
  if (e.type === "line") return { ...base, pts: [{ ...e.a }, { ...e.b }] };
  if (e.type === "arc") return { ...base, pts: [G.arcPoint(e.c, e.r, e.a0), G.arcPoint(e.c, e.r, e.a1)], b: [Math.tan((G.ccwSweep(e.a0, e.a1) || G.TAU) / 4), 0] };
  return e;
};
/** Close or open a polyline (a Fit / Spline curve closes or opens its frame and is curved again). */
function setClosed(e, closed) {
  if (M.curvedFrom(e)) {
    const f = { ...e, pts: e.frame.pts, closed, b: e.frame.b, frame: undefined };
    if (closed && f.b) f.b = [...f.b];
    if (!closed && f.b) { f.b = [...f.b]; f.b[f.b.length - 1] = 0; }
    const r = e.frame.kind === "fit" ? M.fitPolyline(f) : M.splinePolyline(f);
    return r;
  }
  const out = { ...e, closed };
  if (out.b) { out.b = [...out.b]; if (!closed) out.b[out.b.length - 1] = 0; if (!out.b.some((x) => x)) delete out.b; }
  if (closed && e.pts.length < 3 && !(out.b?.some((x) => x))) return { error: "A polyline needs three points (or an arc) to be closed." };
  return out;
}
const vMarker = (ctx, p) => { const k = (ctx.view.pickTolerance?.() ?? 5) * 2.5; return [{ type: "line", a: { x: p.x - k, y: p.y - k }, b: { x: p.x + k, y: p.y + k } }, { type: "line", a: { x: p.x - k, y: p.y + k }, b: { x: p.x + k, y: p.y - k } }]; };
const bulges = (e) => e.pts.map((_, i) => e.b?.[i] || 0);
const withBulges = (e, pts, b) => { const out = { ...e, pts }; delete out.frame; if (b.some((x) => Math.abs(x) > 1e-12)) out.b = b; else delete out.b; return out; };
/** PEDIT Edit vertex: Next / Previous / Break / Insert / Move / Straighten / eXit. Returns the number of changes made. */
function* editVertices(ctx, id) {
  let i = 0, steps = 0;
  const upd = (label, e) => { try { ctx.drawing.transact(label, (tx) => tx.update(e)); steps++; return true; } catch (err) { ctx.message(err.message); return false; } };
  for (;;) {
    const e = ctx.drawing.get(id);
    if (!e) return steps;
    i = Math.max(0, Math.min(i, e.pts.length - 1));
    const r = yield { want: "value", kind: "option", prompt: `Vertex ${i + 1} of ${e.pts.length}: enter a vertex editing option`, defaultText: "N", allowNone: true,
      options: [opt("N", "Next"), opt("P", "Previous"), opt("B", "Break"), opt("I", "Insert"), opt("M", "Move"), opt("S", "Straighten"), opt("X", "eXit")],
      preview: () => vMarker(ctx, e.pts[i]) };
    const key = r.option?.key || "N";
    if (key === "X") return steps;
    if (key === "N") { if (i < e.pts.length - 1) i++; else ctx.message("That is the last vertex."); continue; }
    if (key === "P") { if (i > 0) i--; else ctx.message("That is the first vertex."); continue; }
    if (key === "I") {
      const p = yield { want: "point", prompt: "Specify location for new vertex", base: e.pts[i],
        preview: (q) => [{ type: "line", a: e.pts[i], b: q }, ...(i + 1 < e.pts.length || e.closed ? [{ type: "line", a: q, b: e.pts[(i + 1) % e.pts.length] }] : [])] };
      if (!p.point) continue;
      const pts = [...e.pts], b = bulges(e);
      pts.splice(i + 1, 0, p.point); b[i] = 0; b.splice(i + 1, 0, 0);
      if (upd("Insert vertex", withBulges(e, pts, b))) i++;
      continue;
    }
    if (key === "M") {
      const p = yield { want: "point", prompt: "Specify new location for marked vertex", base: e.pts[i], preview: (q) => [{ ...withBulges(e, e.pts.map((x, k) => (k === i ? q : x)), bulges(e)), id: "~pv" }] };
      if (!p.point) continue;
      upd("Move vertex", withBulges(e, e.pts.map((x, k) => (k === i ? p.point : x)), bulges(e)));
      continue;
    }
    // Break / Straighten: mark this vertex, move to another (or stay), then Go
    const first = i;
    let j = i;
    for (;;) {
      const q = yield { want: "value", kind: "option", prompt: `${key === "B" ? "Break" : "Straighten"} from vertex ${first + 1} to vertex ${j + 1}: enter an option`, defaultText: "N", allowNone: true,
        options: [opt("N", "Next"), opt("P", "Previous"), opt("G", "Go"), opt("X", "eXit")], preview: () => [...vMarker(ctx, e.pts[first]), ...vMarker(ctx, e.pts[j])] };
      const k2 = q.option?.key || "N";
      if (k2 === "X") break;
      if (k2 === "N") { if (j < e.pts.length - 1) j++; continue; }
      if (k2 === "P") { if (j > 0) j--; continue; }
      const lo = Math.min(first, j), hi = Math.max(first, j), n = e.pts.length, b = bulges(e);
      if (key === "S") {
        if (hi === lo && !e.closed && lo === n - 1) { ctx.message("There is no segment after the last vertex."); break; }
        const pts = [...e.pts.slice(0, lo + 1), ...e.pts.slice(hi)], bb = [...b.slice(0, lo + 1), ...b.slice(hi)];
        bb[lo] = 0;
        if (pts.length < 2 || (e.closed && pts.length < 3)) { ctx.message("That would leave fewer than the points a polyline needs."); break; }
        upd("Straighten", withBulges(e, pts, bb));
        i = lo;
        break;
      }
      // Break
      let parts;
      if (e.closed) {
        const order = [];
        for (let k = 0; k <= n; k++) order.push((hi + k) % n);
        const end = hi === lo ? n : (lo - hi + n) % n;
        const idx = order.slice(0, end + 1);
        parts = [withBulges({ ...e, closed: false }, idx.map((k) => e.pts[k]), [...idx.slice(0, -1).map((k) => b[k]), 0])];
      } else {
        if (hi === lo && (lo === 0 || lo === n - 1)) { ctx.message("Breaking at an end vertex leaves the polyline as it is; pick a vertex inside it or move to a second vertex."); break; }
        const A = e.pts.slice(0, lo + 1), B = e.pts.slice(hi);
        parts = [];
        if (A.length >= 2) parts.push(withBulges(e, A, [...b.slice(0, lo), 0]));
        if (B.length >= 2) parts.push(withBulges({ ...e, id: parts.length ? undefined : e.id }, B, [...b.slice(hi, n - 1), 0]));
      }
      if (!parts.length) { ctx.message("Nothing would be left of the polyline."); break; }
      const keep = parts[0].id === e.id;
      try {
        ctx.drawing.transact("Break polyline", (tx) => {
          if (!keep) tx.remove(e.id);
          parts.forEach((x) => (x.id === e.id ? tx.update(x) : tx.add({ ...x, id: undefined })));
        });
        steps++;
      } catch (err) { ctx.message(err.message); break; }
      if (!keep) { ctx.message("The polyline was broken; Edit vertex ends."); return steps; }
      i = Math.min(lo, ctx.drawing.get(id).pts.length - 1);
      break;
    }
  }
}

def("PEDIT", "Edit polylines: Close / Open, Join, Width, Edit vertex, Fit, Spline, Decurve, Reverse, Undo. M edits several at once; lines and arcs can be turned into polylines.", function* (ctx) {
  const d = ctx.drawing;
  let ids = editableIds(ctx).filter((id) => ["polyline", "line", "arc"].includes(d.get(id)?.type));
  let multiple = ids.length > 1;
  if (!ids.length) {
    const r = yield* pickObject(ctx, "Select polyline", { types: ["polyline", "line", "arc"], options: [opt("M", "Multiple")], what: "a polyline, line or arc" });
    if (r.none) return;
    if (r.option?.key === "M") {
      const s = yield { want: "selection", prompt: "Select objects" };
      ids = (s.ids || []).filter((id) => ["polyline", "line", "arc"].includes(d.get(id)?.type));
      multiple = true;
      if (!ids.length) { ctx.message("No polylines, lines or arcs were selected."); return; }
    } else ids = [r.e.id];
  }
  let steps = 0;
  const conv = ids.filter((id) => d.get(id).type !== "polyline");
  if (conv.length) {
    let yes = !!ctx.sysvars?.().prefs?.().peditAccept;
    if (!yes) {
      const k = yield { want: "value", kind: "option", prompt: !multiple ? "Object selected is not a polyline. Do you want to turn it into one?" : `Convert ${conv.length} line(s) and arc(s) to polylines?`, options: [opt("Y", "Yes"), opt("N", "No")], allowNone: true, defaultText: "Y" };
      yes = k.option?.key !== "N";
    }
    if (yes) {
      try { d.transact("Convert to polyline", (tx) => conv.forEach((id) => tx.update(polylineOf(d.get(id))))); steps++; }
      catch (err) { ctx.message(err.message); return; }
    } else ids = ids.filter((id) => !conv.includes(id));
  }
  ctx.setSelection(ids);
  for (;;) {
    ids = ids.filter((id) => d.get(id)?.type === "polyline");
    if (!ids.length) { ctx.setSelection([]); return; }
    const one = !multiple && ids.length === 1 ? d.get(ids[0]) : null;
    const options = [
      ...(one ? [one.closed ? opt("O", "Open") : opt("C", "Close")] : [opt("C", "Close"), opt("O", "Open")]),
      opt("J", "Join"), opt("W", "Width"), ...(one ? [opt("E", "Edit vertex")] : []), opt("F", "Fit"), opt("S", "Spline"), opt("D", "Decurve"), opt("R", "Reverse"), opt("U", "Undo"),
    ];
    const r = yield { want: "value", kind: "option", prompt: "Enter an option", options, allowNone: true };
    if (!r.option) { ctx.setSelection([]); return; }
    const key = r.option.key;
    const each = (label, f) => {
      const outs = [];
      for (const id of ids) {
        const res = f(d.get(id));
        if (res?.error) { ctx.message(res.error); continue; }
        if (res) outs.push(res);
      }
      if (!outs.length) return 0;
      try { d.transact(label, (tx) => outs.forEach((x) => tx.update(x))); steps++; return outs.length; }
      catch (err) { ctx.message(err.message); return 0; }
    };
    if (key === "U") {
      if (!steps) { ctx.message("Nothing to undo in this PEDIT."); continue; }
      ctx.message(`Undone: ${d.undo()}.`); steps--;
      continue;
    }
    if (key === "C" || key === "O") { const n = each(key === "C" ? "Close polyline" : "Open polyline", (e) => (!!e.closed === (key === "C") ? null : setClosed(e, key === "C"))); if (n) ctx.message(`${n} polyline(s) ${key === "C" ? "closed" : "opened"}.`); continue; }
    if (key === "W") {
      const v = yield { want: "value", kind: "length", prompt: "Specify new width for all segments", allowNone: true };
      if (v.none) continue;
      if (!(v.value >= 0)) { ctx.message("The width cannot be negative."); continue; }
      each("Polyline width", (e) => { const out = { ...e }; if (v.value > 0) out.w = v.value; else delete out.w; return out; });
      continue;
    }
    if (key === "F" || key === "S") {
      const n = each(key === "F" ? "Fit polyline" : "Spline polyline", (e) => (key === "F" ? M.fitPolyline(e) : M.splinePolyline(e)));
      if (n) ctx.message(key === "F" ? `${n} polyline(s) fitted with arcs through every vertex. Decurve (D) brings the corners back.` : `${n} polyline(s) turned into a spline curve (${M.SPLINE_SEGS} straight pieces per segment). Decurve (D) brings the corners back.`);
      continue;
    }
    if (key === "D") {
      let restored = 0, straightened = 0;
      each("Decurve polyline", (e) => {
        if (!e.b && !e.frame) return null;
        const res = M.decurve(e);
        if (res.restored) restored++; else straightened++;
        return res.e;
      });
      if (restored || straightened) ctx.message(`${restored ? `${restored} curve(s) returned to their corners` : ""}${restored && straightened ? "; " : ""}${straightened ? `${straightened} polyline(s) with arcs made straight` : ""}.`);
      else ctx.message("Nothing to decurve: the polylines are already straight.");
      continue;
    }
    if (key === "R") { const n = each("Reverse polyline", (e) => M.reverseEntity(e)); if (n) ctx.message(`${n} polyline(s) reversed.`); continue; }
    if (key === "E") { steps += yield* editVertices(ctx, ids[0]); continue; }
    if (key === "J") {
      let fuzz = 0;
      if (multiple) {
        const f = yield { want: "value", kind: "length", prompt: "Enter fuzz distance (ends this far apart are joined by a straight segment)", allowNone: true, defaultText: formatLength(LAST.pedit.fuzz, ctx.units()) };
        if (!f.none) { if (!(f.value >= 0)) { ctx.message("The fuzz distance cannot be negative."); continue; } LAST.pedit.fuzz = f.value; }
        fuzz = LAST.pedit.fuzz;
      }
      const s = multiple ? { ids: [] } : yield { want: "selection", prompt: "Select objects to join" };
      const pool = [...new Set([...ids, ...(s.ids || [])])].map((id) => d.get(id)).filter(Boolean);
      const res = M.join(pool, Math.max(1e-3, fuzz));
      if (res.error) { ctx.message(res.error); continue; }
      const removed = new Set(res.remove), made = [];
      try {
        d.transact("Join", (tx) => {
          removed.forEach((id) => tx.remove(id));
          res.add.forEach((p) => made.push(tx.add({ ...p, id: undefined }).id));
        });
        steps++;
      } catch (err) { ctx.message(err.message); continue; }
      ids = [...ids.filter((id) => !removed.has(id)), ...made];
      const out = made;
      ctx.setSelection(ids);
      ctx.message(`${res.joined} objects joined into ${out.length} polyline(s).`);
      continue;
    }
  }
});

// ------------------------------------------------------------------------------------------------ TABLE, REGION and booleans
const short = (s) => (s.length > 30 ? `${s.slice(0, 30)}…` : s).replace(/\n/g, " ");
function* askCount(ctx, prompt, dflt, max) {
  for (;;) {
    const v = yield { want: "value", kind: "number", prompt, defaultText: String(dflt), allowNone: true };
    if (v.none) return dflt;
    if (Number.isInteger(v.value) && v.value >= 1 && v.value <= max) return v.value;
    ctx.message(`Type a whole number from 1 to ${max}.`);
  }
}
def("TABLE", "Insert a table: number of columns and data rows, then its top-left corner (a title row and a header row come with it); then type the cells.", function* (ctx) {
  const doc = ctx.drawing.doc, st = LAST.table, tp = newTextProps(doc);
  const h = tp.h > 0 ? tp.h : textSizeOf(doc);
  let colW = st.colW > 0 ? st.colW : niceHeight(14 * h);
  ctx.message(`Text height ${formatLength(h, ctx.units())} (TEXTSIZE), column width ${formatLength(colW, ctx.units())}, data rows ${st.lines} line(s) tall.`);
  const cols = yield* askCount(ctx, "Enter number of columns", st.cols, E.TABLE_LIMITS.cols);
  const rows = yield* askCount(ctx, "Enter number of data rows", st.rows, E.TABLE_LIMITS.rows - 2);
  const make = (p) => TB.newTable({ p, cols, rows, h, colW, lines: st.lines, style: tp.style });
  let at;
  for (;;) {
    const r = yield { want: "point", prompt: "Specify insertion point (top-left corner)", options: [opt("W", "Width"), opt("H", "Height")], preview: (p) => [make(p)] };
    if (r.option?.key === "W") {
      const v = yield { want: "value", kind: "length", prompt: "Specify column width", defaultText: formatLength(colW, ctx.units()), allowNone: true };
      if (!v.none) { if (v.value > 0) colW = v.value; else ctx.message("The width must be greater than zero."); }
      continue;
    }
    if (r.option?.key === "H") {
      const v = yield { want: "value", kind: "number", prompt: "Enter row height in lines", defaultText: String(st.lines), allowNone: true };
      if (!v.none) { if (Number.isInteger(v.value) && v.value >= 1 && v.value <= 50) st.lines = v.value; else ctx.message("Type a whole number of lines from 1 to 50."); }
      continue;
    }
    if (!r.point) return;
    at = r.point;
    break;
  }
  Object.assign(st, { cols, rows, colW });
  const made = addEntity(ctx, "Table", make(at));
  if (!made) return;
  ctx.setSelection([]);
  // type the cells in reading order: title, header, data (one undo step with the table; Esc keeps what is typed)
  const order = [];
  for (let r = 0; r < made.rows.length; r++) for (let c = 0; c < cols; c++) { const m = E.tableMerge(made, r, c); if (!m || (m.r === r && m.c === c)) order.push([r, c]); }
  let typed = 0;
  for (const [r, c] of order) {
    const kind = E.tableRowKind(made, r);
    const v = yield { want: "value", kind: "text", prompt: `Text for ${kind === "data" ? "cell" : `the ${kind}${kind === "header" ? " cell" : ""}`} ${TB.cellName(r, c)} (Enter: leave it empty; . : stop typing)`, allowNone: true };
    const t = String(v.value ?? "");
    if (t.trim() === ".") break;
    if (!t) continue;
    const cur = ctx.drawing.get(made.id);
    if (!cur) return;
    try { ctx.drawing.transact("Table", (tx) => tx.update(TB.setCell(cur, r, c, t.replace(/\\P/g, "\n"))), { join: true }); typed++; }
    catch (err) { ctx.message(err.message); }
  }
  ctx.message(`Table of ${cols} column(s) and ${made.rows.length} row(s) made${typed ? `, ${typed} cell(s) filled` : ""}. TABLEDIT edits cells, rows and columns.`);
});

function* pickTableCell(ctx, prompt, onlyId = null) {
  for (;;) {
    const r = yield { want: "point", pick: true, prompt, allowNone: true };
    if (!r.point) return null;
    const t = nearestEditable(ctx, r.point, ["table"]);
    const cell = t && (!onlyId || t.id === onlyId) ? E.tableCellAt(t, r.point) : null;
    if (!cell) { ctx.message(onlyId ? "Click a cell of the same table." : "Click inside a table cell."); continue; }
    return { t, ...cell };
  }
}
def("TABLEDIT", "Edit a table: click a cell, then type its text (Enter) or choose an option — alignment, rows and columns, merging, column width, row height.", function* (ctx) {
  for (;;) {
    const s = yield* pickTableCell(ctx, "Pick a table cell");
    if (!s) return;
    if (s.t.schedule && s.t.schedule.follow !== false) { ctx.message("That table is a schedule: its cells are filled in from the drawing. To edit them, turn off Keep up to date in Properties."); continue; }
    const id = s.t.id, { r, c } = s, cur = () => ctx.drawing.get(id), name = TB.cellName(r, c);
    const span = E.tableMerge(s.t, r, c) || { rs: 1, cs: 1 };
    const k = yield { want: "value", kind: "option", prompt: `Cell ${name}: enter an option`, defaultText: "Text", allowNone: true, options: [
      opt("T", "Text"), opt("E", "Empty"), opt("A", "Align"), opt("RA", "Row Above"), opt("RB", "Row Below"), opt("DR", "Delete Row"),
      opt("CL", "Column Left"), opt("CR", "Column Right"), opt("DC", "Delete Column"), opt("M", "Merge"), opt("U", "Unmerge"), opt("W", "Width"), opt("H", "Height")] };
    const key = k.option?.key || "T";
    let next = null, said = "";
    if (key === "T") {
      const now = cur().cells[r][c];
      const v = yield { want: "value", kind: "text", prompt: `Text for cell ${name}${now ? ` (now "${short(now)}"; Enter keeps it)` : ""}`, allowNone: true };
      if (v.none || !v.value) continue;
      next = TB.setCell(cur(), r, c, v.value.replace(/\\P/g, "\n")); said = `Cell ${name} written.`;
    } else if (key === "E") { next = TB.setCell(cur(), r, c, ""); said = `Cell ${name} emptied.`; }
    else if (key === "A") {
      const a = yield { want: "value", kind: "option", prompt: `Alignment of cell ${name} (now ${E.tableAlign(cur(), r, c)})`, allowNone: true,
        options: [...E.TABLE_ALIGNS.map((x) => opt(x, x)), opt("D", "Default")] };
      if (!a.option) continue;
      next = TB.setAlign(cur(), r, c, a.option.key === "D" ? null : a.option.key); said = `Cell ${name} aligned ${a.option.key === "D" ? "as its row" : a.option.key}.`;
    }
    else if (key === "RA") { next = TB.insertRow(cur(), r); said = "Row inserted above."; }
    else if (key === "RB") { next = TB.insertRow(cur(), r + span.rs); said = "Row inserted below."; }
    else if (key === "DR") { next = TB.deleteRow(cur(), r); said = `Row ${r + 1} deleted.`; }
    else if (key === "CL") { next = TB.insertCol(cur(), c); said = "Column inserted on the left."; }
    else if (key === "CR") { next = TB.insertCol(cur(), c + span.cs); said = "Column inserted on the right."; }
    else if (key === "DC") { next = TB.deleteCol(cur(), c); said = `Column ${TB.colName(c)} deleted.`; }
    else if (key === "M") {
      const o = yield* pickTableCell(ctx, "Pick the cell at the other corner of the range", id);
      if (!o) continue;
      next = TB.mergeCells(cur(), r, c, o.r, o.c); said = "Cells merged.";
    }
    else if (key === "U") { next = TB.unmergeCell(cur(), r, c); said = "Cells unmerged."; }
    else if (key === "W") {
      const v = yield { want: "value", kind: "length", prompt: `Specify the width of column ${TB.colName(c)}`, defaultText: formatLength(cur().cols[c], ctx.units()), allowNone: true };
      if (v.none) continue;
      next = TB.setColWidth(cur(), c, v.value); said = `Column ${TB.colName(c)} is ${formatLength(v.value, ctx.units())} wide.`;
    } else if (key === "H") {
      const v = yield { want: "value", kind: "length", prompt: `Specify the least height of row ${r + 1} (it grows to fit its text)`, defaultText: formatLength(cur().rows[r], ctx.units()), allowNone: true };
      if (v.none) continue;
      next = TB.setRowHeight(cur(), r, v.value); said = `Row ${r + 1} is at least ${formatLength(v.value, ctx.units())} tall.`;
    }
    if (!next) continue;
    if (next.error) { ctx.message(next.error); continue; }
    try { ctx.drawing.transact("Edit table", (tx) => tx.update(next)); ctx.message(said); }
    catch (err) { ctx.message(err.message); }
  }
});

// ---- regions
def("REGION", "Turn closed objects into regions: closed polylines, circles, full ellipses, closed splines, or lines and arcs that close a loop. The objects are replaced (one undo step).", function* (ctx) {
  const ids = yield* selectObjects(ctx); if (!ids) return;
  const ents = ids.map((id) => ctx.drawing.get(id)).filter(Boolean);
  const made = [], used = new Set();
  let crossing = 0;
  const take = (L, from) => { if (!L) return; if (RG.loopSelfIntersects(L)) { crossing++; return; } made.push({ L, src: from[0] }); from.forEach((e) => used.add(e.id)); };
  for (const e of ents) {
    if (e.type === "polyline" && !e.closed && e.pts.length > 2 && G.samePoint(e.pts[0], e.pts[e.pts.length - 1], 1e-6)) take(RG.loopOf({ ...e, closed: true, pts: e.pts.slice(0, -1), ...(e.b ? { b: e.b.slice(0, -1) } : {}) }), [e]);
    else take(RG.loopOf(e), [e]);
  }
  const loose = ents.filter((e) => !used.has(e.id) && (e.type === "line" || e.type === "arc" || (e.type === "polyline" && !e.closed)));
  if (loose.length >= 2) {
    const j = M.join(loose);
    if (!j.error) j.add.forEach((p, i) => { if (p.closed) take(RG.cleanLoop(p), j.chains[i].map((id) => ctx.drawing.get(id))); });
  }
  if (!made.length) { ctx.message(crossing ? `${crossing} loop(s) cross themselves, so no region was made.` : "0 loops extracted. Select closed objects, or lines and arcs that close a loop."); return; }
  try {
    ctx.drawing.transact("Region", (tx) => {
      used.forEach((id) => tx.remove(id));
      for (const m of made) tx.add({ type: "region", layer: m.src.layer, color: m.src.color ?? null, linetype: m.src.linetype ?? null, lineweight: m.src.lineweight ?? null, loops: [m.L] });
    });
  } catch (err) { ctx.message(err.message); return; }
  ctx.setSelection([]);
  ctx.message(`${made.length} loop(s) extracted. ${made.length} region(s) created.${crossing ? ` ${crossing} loop(s) cross themselves and were left as they are.` : ""}`);
});
const regionsIn = (ctx, ids) => (ids || []).map((id) => ctx.drawing.get(id)).filter((e) => e?.type === "region");
function* regionSet(ctx, prompt, pre = true) {
  const ids = pre ? yield* selectObjects(ctx, prompt) : (yield { want: "selection", prompt }).ids;
  const regs = regionsIn(ctx, ids);
  if (ids?.length && regs.length < ids.length) ctx.message(`${ids.length - regs.length} object(s) that are not regions were left out (REGION makes regions from closed objects).`);
  return regs;
}
/** Replace the regions `gone` by one region with `loops` on the first one's place (or delete them all when nothing is left). */
function applyBoolean(ctx, label, keep, gone, loops) {
  if (loops.error) { ctx.message(loops.error); return; }
  try {
    ctx.drawing.transact(label, (tx) => {
      for (const e of gone) if (e.id !== keep.id) tx.remove(e.id);
      if (loops.length) tx.update({ ...keep, loops }); else tx.remove(keep.id);
    });
  } catch (err) { ctx.message(err.message); return; }
  ctx.setSelection([]);
  const area = loops.length ? Math.abs(loops.reduce((s, L) => s + E.loopArea(L), 0)) : 0;
  ctx.message(loops.length ? `${label}: one region of ${loops.length} loop(s), area ${formatArea(area, ctx.units())}.` : `${label}: nothing is left, so the region was deleted (AutoCAD: null region – deleted).`);
}
def("UNION", "Join regions into one region (areas that do not touch stay separate parts of it).", function* (ctx) {
  const regs = yield* regionSet(ctx, "Select regions");
  if (regs.length < 2) { ctx.message("Select at least two regions."); return; }
  applyBoolean(ctx, "Union", regs[0], regs, RG.unionAll(regs.map((e) => e.loops)));
});
def("SUBTRACT", "Cut regions out of others: first the regions to subtract from, then the regions to subtract.", function* (ctx) {
  const from = yield* regionSet(ctx, "Select regions to subtract from");
  if (!from.length) { ctx.message("Select at least one region to subtract from."); return; }
  ctx.setSelection(from.map((e) => e.id));
  const cut = (yield* regionSet(ctx, "Select regions to subtract", false)).filter((e) => !from.some((f) => f.id === e.id));
  if (!cut.length) { ctx.message("Select at least one region to subtract."); ctx.setSelection([]); return; }
  const A = RG.unionAll(from.map((e) => e.loops));
  const B = A.error ? A : RG.unionAll(cut.map((e) => e.loops));
  applyBoolean(ctx, "Subtract", from[0], [...from, ...cut], A.error ? A : B.error ? B : RG.combine("subtract", A, B));
});
def("INTERSECT", "Keep only the area that all the selected regions share.", function* (ctx) {
  const regs = yield* regionSet(ctx, "Select regions");
  if (regs.length < 2) { ctx.message("Select at least two regions."); return; }
  let acc = regs[0].loops;
  for (let i = 1; i < regs.length && acc.length && !acc.error; i++) acc = RG.combine("intersect", acc, regs[i].loops);
  applyBoolean(ctx, "Intersect", regs[0], regs, acc);
});

// ------------------------------------------------------------------------------------------------ TEXTEDIT (double-click editing)
// Started by a double-click (ctx.opts = { id, point }): that one object, then the command ends. Typed: it keeps asking for
// objects (AutoCAD's TEXTEDITMODE Multiple) until Enter. The screen shows an in-place editor for the request
// { want: "textedit" }; it answers { value, props } (or { none } = leave it). Typed at the command line, \P starts a new line.
def("TEXTEDIT", "Edit text in place: single-line and multiline text, dimension text, leader notes and table cells (double-click one).", function* (ctx) {
  const single = !!ctx.opts?.id;
  let first = ctx.opts, edits = 0;
  for (;;) {
    let e, point = null, cell = null;
    if (first) { e = ctx.drawing.get(first.id); point = first.point || null; cell = first.cell || null; first = null; }
    else {
      const r = yield* pickObject(ctx, "Select an annotation object", { types: [...TE.TEXTEDIT_TYPES, "attdef"], what: "text, a dimension, a leader or a table", options: edits ? [opt("U", "Undo")] : [] });
      if (r.option?.key === "U") { ctx.drawing.undo(); edits--; ctx.message("The last text edit was undone."); continue; }
      if (!r.e) return;
      e = r.e; point = r.point;
    }
    if (e?.type === "attdef") {
      // an attribute definition: AutoCAD's Edit Attribute Definition dialog (Tag, Prompt, Default); the command ends with it
      if (!ctx.drawing.isEditable(e)) { ctx.message("That object is on a locked or hidden layer."); return; }
      ctx.host("ATTDEFEDIT", e.id);
      return;
    }
    if (!e || !ctx.drawing.isEditable(e)) { ctx.message("That object is on a locked or hidden layer."); if (single) return; continue; }
    const target = cell ? { kind: "cell", cell, value: e.cells[cell.r][cell.c], multiline: true } : TE.editTarget(e, { point, units: ctx.units() });
    if (target.error) { ctx.message(target.error); if (single) return; continue; }
    ctx.setSelection([]);
    const a = yield { want: "textedit", prompt: target.multiline ? "Edit text (\\P = new line)" : "Edit text", id: e.id, target, allowNone: true };
    if (a.value !== undefined) {
      const now = ctx.drawing.get(e.id) || e;
      const res = TE.applyEdit(now, target, a.value, a.props || {});
      if (res.error) ctx.message(res.error);
      else if (res.remove) { ctx.drawing.transact("Edit text", (tx) => tx.remove(e.id)); edits++; ctx.message("The text was emptied, so it was deleted."); }
      else if (TE.changed(now, res.entity)) {
        try { ctx.drawing.transact("Edit text", (tx) => tx.update(res.entity)); edits++; } catch (err) { ctx.message(err.message); }
      }
      // Tab / Shift+Tab in a table cell: on to the next / previous cell of the same table
      if (a.move && target.kind === "cell") {
        const next = TE.nextCell(ctx.drawing.get(e.id), target.cell, a.move);
        if (next) { first = { id: e.id, cell: next }; continue; }
      }
    }
    if (single) return;
  }
});

// ------------------------------------------------------------------------------------------------ selection (SELECT, SELECTSIMILAR)
def("SELECT", "Pick objects with any selection method (window, crossing, fence, polygons, previous …) and leave them selected.", function* (ctx) {
  const r = yield { want: "selection", prompt: "Select objects" };
  if (!r.ids?.length) { ctx.message("Nothing selected."); return; }
  ctx.setSelection(r.ids);
  ctx.message(`${r.ids.length} object(s) selected. Type P at the next "Select objects" to use them again.`);
});
def("SELECTSIMILAR", "Select every object like the ones you pick: same kind, and (as set by SEttings / SELECTSIMILARMODE) the same layer, block name and so on.", function* (ctx) {
  const env = ctx.sysvars();
  const mode = () => getVar(env, "SELECTSIMILARMODE").value;
  let ids = editableIds(ctx);
  if (ids.length) ctx.setPrevious(ids);
  while (!ids.length) {
    const r = yield { want: "selection", prompt: "Select objects", options: [opt("SE", "SEttings")] };
    if (r.option?.key === "SE") {
      for (;;) {
        const m = mode();
        const k = yield { want: "value", kind: "option", prompt: `Switch a property on or off (compared now: ${SL.similarModeText(m)})`,
          options: SL.SIMILAR_PROPS.map((p) => opt(p.key, `${p.label} ${m & p.bit ? "on" : "off"}`)), allowNone: true, defaultText: "done" };
        if (!k.option) break;
        const bit = SL.SIMILAR_PROPS.find((p) => p.key === k.option.key).bit;
        const s = setVar(env, "SELECTSIMILARMODE", String(m ^ bit));
        if (!s.ok) ctx.message(s.error);
      }
      continue;
    }
    if (!r.ids?.length) { ctx.message("Nothing selected."); return; }
    ids = r.ids;
  }
  const found = SL.selectSimilar(ctx.drawing, ids, mode());
  ctx.setSelection(found);
  ctx.message(`${found.length} object(s) selected: the same kind as the picked one(s)${mode() ? `, compared on ${SL.similarModeText(mode())}` : ""}.`);
});

// sub-prompts of "Select objects" (the engine runs them in the middle of a command's selection; they return { ids, groups })
const rubberRect = (a, b, crossing) => ({ type: "polyline", pts: [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }], closed: true, ...(crossing ? { linetype: "dashed" } : {}) });
function* selWindow(ctx, crossing) {
  const a = yield { want: "point", prompt: "Specify first corner" };
  if (!a.point) return null;
  const b = yield { want: "point", prompt: "Specify opposite corner", noOrtho: true, preview: (p) => (G.dist(a.point, p) > 1e-9 ? [rubberRect(a.point, p, crossing)] : []) };
  if (!b.point) return null;
  return { ids: rectSelect(ctx.drawing, G.rectFromCorners(a.point, b.point), crossing ? "crossing" : "window"), groups: true };
}
/** Fence (polygon = null) or WPolygon / CPolygon (polygon = "window" | "crossing"). */
function* selPoints(ctx, polygon) {
  const what = polygon ? "polygon" : "fence";
  const first = yield { want: "point", prompt: `First ${what} point` };
  if (!first.point) return null;
  const pts = [first.point];
  const look = (list) => (list.length < 2 ? [] : [{ type: "polyline", pts: list, closed: !!polygon && list.length > 2, ...(polygon !== "window" ? { linetype: "dashed" } : {}) }]);
  for (;;) {
    const r = yield { want: "point", prompt: "Specify endpoint of line", options: pts.length > 1 ? [opt("U", "Undo")] : [], allowNone: true, noOrtho: true, base: pts[pts.length - 1],
      preview: (p) => look([...pts, p]) };
    if (r.option?.key === "U") { pts.pop(); continue; }
    if (!r.point) break;
    if (G.samePoint(r.point, pts[pts.length - 1])) { ctx.message("That point is the same as the previous one."); continue; }
    if (polygon && SL.polygonWouldCross(pts, r.point)) { ctx.message("Invalid point: the sides of the polygon cannot cross each other."); continue; }
    pts.push(r.point);
  }
  if (polygon && pts.length < 3) { ctx.message("A polygon needs at least three points."); return null; }
  if (!polygon && pts.length < 2) { ctx.message("A fence needs at least two points."); return null; }
  return { ids: polygon ? SL.polygonSelect(ctx.drawing, pts, polygon) : SL.fenceSelect(ctx.drawing, pts), groups: true };
}
function* selGroup(ctx) {
  const v = yield { want: "value", kind: "text", prompt: "Enter group name", allowNone: true };
  const name = String(v.value ?? "").trim();
  if (!name) return null;
  const g = GR.groupByName(ctx.drawing.doc, name);
  if (!g) { ctx.message(`There is no group named "${name}".`); return null; }
  return { ids: GR.members(ctx.drawing.doc, g).filter((id) => ctx.drawing.isEditable(ctx.drawing.get(id))), groups: false };
}
// the keywords "Select objects" understands (as AutoCAD: they are not listed in the prompt; ? lists them)
const SEL_KEYWORDS = {
  W: "W", WINDOW: "W", C: "C", CROSSING: "C", F: "F", FENCE: "F", WP: "WP", WPOLYGON: "WP", CP: "CP", CPOLYGON: "CP",
  P: "P", PREVIOUS: "P", L: "L", LAST: "L", ALL: "ALL", G: "G", GROUP: "G", A: "A", ADD: "A", R: "R", REMOVE: "R",
  U: "U", UNDO: "U", SI: "SI", SINGLE: "SI", "?": "?",
};
const SEL_HELP = "Click objects or drag a window (left to right) / crossing (right to left), or type: Window (W), Crossing (C), Fence (F), "
  + "WPolygon (WP), CPolygon (CP), Previous (P), Last (L), ALL, Group (G), Add (A), Remove (R), Undo (U), SIngle (SI). Press Enter when done.";

export const commandList = () => Object.values(COMMANDS).map(({ name, help }) => ({ name, help }));
export const hasCommand = (name) => !!COMMANDS[name];

// ------------------------------------------------------------------------------------------------ engine
/**
 * host: { drawing, selection(), setSelection(ids), units(), message(text), view: {zoomExtents, zoomBy, zoomWindow, panBy},
 *         clipboard: {get, set}, host(name), aliases? }
 */
export class CommandEngine {
  constructor(host) {
    this.host = host;
    this.gen = null;
    this.req = null;
    this.name = null;
    this.lastCommand = null;
    this.lastPoint = null;
    this.sel = null;       // the selection being built at "Select objects": { ids, undo: [earlier ids], remove, single }
    this.sub = null;       // a selection method asking for points (Fence, WPolygon …): { gen, parent request }
    this.previous = [];    // the last selection set a command used (P at "Select objects")
    this._prefs = {};    // user preferences when the host has none (tests): SETVAR still works on them
    this.history = [];   // lines shown in the command history
    this.aliases = { ...DEFAULT_ALIASES, ...(host.aliases || {}) };
  }
  log(line) { this.history.push(line); if (this.history.length > 500) this.history.shift(); this.host.onLog?.(line); }
  get active() { return !!this.gen; }
  get prompt() {
    if (this.req?.want === "selection" && this.sel?.remove) return "Remove objects:";
    return this.req ? promptText(this.req) : "Command:";
  }
  resolve(text) {
    const t = String(text || "").trim().toUpperCase();
    if (!t) return null;
    if (COMMANDS[t]) return t;
    if (this.aliases[t] && COMMANDS[this.aliases[t]]) return this.aliases[t];
    return null;
  }
  /** The system-variable environment: the host's (preferences, read-only state), or a local one. */
  sysvars() {
    const h = this.host;
    if (h.sysvars) return h.sysvars();
    return { prefs: () => this._prefs, setPref: (k, v) => { this._prefs = { ...this._prefs, [k]: v }; }, drawing: h.drawing, readOnly: false };
  }
  /** Start a command. `opts` is handed to it as ctx.opts (a double-click passes the object to TEXTEDIT this way). */
  start(nameOrAlias, opts = null) {
    let name = this.resolve(nameOrAlias), arg;
    // a system variable's name typed as a command (OSMODE, GRIDUNIT …) runs SETVAR for it; commands win (DIMSTYLE)
    if (!name && isSysvar(nameOrAlias)) { name = "SETVAR"; arg = sysvarDef(nameOrAlias).name; }
    if (!name) { this.log(`Unknown command "${String(nameOrAlias).trim()}". Type HELP to see the commands.`); return false; }
    if (this.host.canStart && !this.host.canStart(name)) return false;
    if (this.gen) this.cancel(true);
    this.name = name;
    this.lastCommand = arg || name;
    this.log(`Command: ${arg || name}`);
    const h = this.host;
    const ctx = {
      drawing: h.drawing, selection: h.selection, setSelection: h.setSelection, units: h.units, view: h.view, clipboard: h.clipboard,
      message: (m) => this.log(m), host: (n, a) => h.host(n, a), space: h.space, sysvars: () => this.sysvars(), arg,
      setPrevious: (ids) => { if (ids?.length) this.previous = [...ids]; },
      opts,
      // the 3D kernel (Manifold) when the host has it loaded, and a promise of it (sections and elevations, 8b)
      kernel: () => h.kernel?.() || null, loadKernel: () => h.loadKernel?.() || null,
    };
    this.gen = COMMANDS[name].run(ctx);
    this._step(undefined);
    return true;
  }
  _step(answer) {
    if (this.sub) { this._subStep(answer); return; }
    // the set a command is handed at "Select objects" becomes the Previous selection
    if (this.req?.want === "selection" && answer?.ids?.length) this.previous = [...answer.ids];
    let r;
    try { r = this.gen.next(answer); }
    catch (err) { this.log(err.message || String(err)); this._end(); return; }
    if (r.done) { this._end(); return; }
    this.req = r.value;
    if (this.req.want === "selection") this.sel = { ids: [], undo: [], remove: false, single: false };   // each "Select objects" starts empty
    if (this.req.want === "wait") {
      // the answer comes when the promise settles, unless the command was cancelled (or moved on) meanwhile
      const req = this.req, gen = this.gen;
      Promise.resolve(req.promise).then((v) => ({ value: v }), (err) => ({ error: err })).then((ans) => { if (this.gen === gen && this.req === req) this._step(ans); });
    }
    this.host.onPrompt?.(this.prompt);
  }
  _end() { this.gen = null; this.req = null; this.name = null; this.sel = null; this.sub = null; this.host.onPrompt?.(this.prompt); this.host.onEnd?.(); }
  cancel(silent = false) {
    if (!this.gen) return;
    this.sub = null;
    try { this.gen.return(); } catch { /* ignore */ }
    if (!silent) this.log("*Cancel*");
    this._end();
  }
  /** Request currently waiting for input (or null). */
  get request() { return this.req; }
  unit() { return defaultInputUnit(this.host.units().format); }

  /** A point picked on the canvas (already snapped). */
  submitPoint(p, snap = null) {
    const q = this.req;
    if (!q) return false;
    if (q.want === "point") { this.lastPoint = p; this._step({ point: p, snap }); return true; }
    if (q.want === "value" && q.acceptPoint) { this._step({ point: p, snap }); return true; }
    return false;
  }
  submitSelection(ids) { if (this.req?.want === "selection") { this._step({ ids }); return true; } return false; }
  /** The in-place editor's answer: the new text and the Text Editor tab's settings (null = leave the text as it was). */
  submitTextEdit(value, props = {}, move = null) {
    if (this.req?.want !== "textedit") return false;
    this._step(value === null ? { none: true } : { value, props, move });
    return true;
  }

  // ---- building the selection at "Select objects" (as AutoCAD: each click, window or keyword adds to it; Enter hands it over)
  /** The objects picked so far at the current "Select objects" prompt. */
  get picked() { return this.req?.want === "selection" && this.sel ? this.sel.ids : []; }
  /**
   * Add objects to the selection being built (or take them out: `remove`, Shift+click, or Remove mode). `groups`: with group
   * selection on (PICKSTYLE 1) one member brings its whole group. Logs "n found, m total" as AutoCAD does.
   */
  pickObjects(ids, { remove = false, groups = false } = {}) {
    const s = this.sel, q = this.req;
    if (!s || q?.want !== "selection") return false;
    const d = this.host.drawing;
    let found = [...new Set(ids)].filter((id) => d.get(id));
    if (groups && found.length && !q.noGroups && (this.sysvars().prefs().pickstyle ?? 1)) found = GR.expandGroups(d.doc, found, (e) => d.isEditable(e));
    const before = s.ids, take = !!remove !== !!s.remove;
    const next = take ? before.filter((id) => !found.includes(id)) : [...new Set([...before, ...found])];
    s.undo.push(before);
    s.ids = next;
    if (take) this.log(`${found.length} found, ${before.length - next.length} removed, ${next.length} total`);
    else { const dup = before.length + found.length - next.length; this.log(`${found.length} found${dup ? ` (${dup} duplicate)` : ""}, ${next.length} total`); }
    this.host.onPicked?.(next);
    if (s.single && found.length) this.submitSelection(next);
    return true;
  }
  /** Run a selection method that asks for its own points or name (W, C, F, WP, CP, G), then add what it found. */
  _startSub(gen) { this.sub = { gen, parent: this.req }; this._subStep(undefined); }
  _subStep(answer) {
    const sub = this.sub;
    let r;
    try { r = sub.gen.next(answer); }
    catch (err) { this.log(err.message || String(err)); r = { done: true, value: null }; }
    if (!r.done) { this.req = r.value; this.host.onPrompt?.(this.prompt); return; }
    this.sub = null;
    this.req = sub.parent;
    if (r.value) this.pickObjects(r.value.ids, { groups: r.value.groups });
    if (this.req === sub.parent) this.host.onPrompt?.(this.prompt);
  }
  /** A selection keyword typed at "Select objects". Returns true when it was one. */
  _selectionKeyword(t) {
    const k = SEL_KEYWORDS[t.toUpperCase()];
    if (!k) return false;
    const d = this.host.drawing, s = this.sel;
    const editable = (id) => { const e = d.get(id); return !!e && d.isEditable(e); };
    const ctx = { drawing: d, message: (m) => this.log(m) };
    switch (k) {
      case "ALL": this.pickObjects([...d.visible()].filter((e) => d.isEditable(e)).map((e) => e.id)); break;
      case "L": {
        // the newest object that can be edited (AutoCAD's Last); with group selection on it brings its group
        const id = [...d.doc.order].reverse().find(editable);
        if (!id) this.log("There is no object to select."); else this.pickObjects([id], { groups: true });
        break;
      }
      case "P": {
        const ids = this.previous.filter(editable);
        if (!ids.length) this.log("There is no previous selection set."); else this.pickObjects(ids);
        break;
      }
      case "A": s.remove = false; this.host.onPrompt?.(this.prompt); break;
      case "R": s.remove = true; this.host.onPrompt?.(this.prompt); break;
      case "U": {
        if (!s.undo.length) { this.log("Nothing to undo in this selection."); break; }
        s.ids = s.undo.pop();
        this.log(`${s.ids.length} total`);
        this.host.onPicked?.(s.ids);
        break;
      }
      case "SI": s.single = true; break;
      case "?": this.log(SEL_HELP); break;
      case "W": case "C": this._startSub(selWindow(ctx, k === "C")); break;
      case "F": this._startSub(selPoints(ctx, null)); break;
      case "WP": case "CP": this._startSub(selPoints(ctx, k === "WP" ? "window" : "crossing")); break;
      case "G": this._startSub(selGroup(ctx)); break;
      default: return false;
    }
    return true;
  }
  /** Enter / Space with an empty input. */
  submitEnter() {
    const q = this.req;
    if (!q) { if (this.lastCommand) return this.start(this.lastCommand); return false; }
    if (q.want === "wait") return false;
    if (q.want === "selection") { this._step({ ids: [...(this.sel?.ids || [])] }); return true; }
    if (q.allowNone || q.want === "value") { this._step({ none: true }); return true; }
    return false;
  }
  /**
   * Typed input. With no active command: a command name or alias. Otherwise: an option, coordinates, or a value.
   * `direction` = current cursor direction from the base point (for direct distance entry).
   */
  submitText(text, { direction = null } = {}) {
    const t = String(text ?? "").trim();
    if (!this.req) { if (!t) return this.submitEnter(); return this.start(t); }
    if (!t) return this.submitEnter();
    const q = this.req;
    if (q.want === "wait") { this.log("Please wait, or press Esc to cancel."); return false; }
    this.log(`${this.prompt} ${t}`);
    // an in-place text edit answered from the command line: the text as typed (\P = a new line)
    if (q.want === "textedit") { this._step({ value: String(text ?? "").replace(/\\P/g, "\n") }); return true; }
    // free text (TEXT contents): taken as typed, never read as an option
    if (q.want === "value" && q.kind === "text") { this._step({ value: String(text ?? "").replace(/^\s+|\s+$/g, "") }); return true; }
    const o = matchOption(q, t);
    if (o) { this._step({ option: o }); return true; }
    if (q.want === "selection") {
      if (this._selectionKeyword(t)) return true;
      this.log(`"${t}" is not a selection method. ${SEL_HELP}`);
      return false;
    }
    if (q.want === "point") {
      const r = parsePoint(t, { last: q.base || this.lastPoint, unit: this.unit(), direction });
      if (!r.ok) { this.log(r.error || `"${t}" is not a point. Type X,Y (for example 1000,2000), @dx,dy or @distance<angle.`); return false; }
      this.lastPoint = r.point;
      this._step({ point: r.point });
      return true;
    }
    if (q.want === "value") {
      if (q.kind === "option") { this.log(`Type one of: ${(q.options || []).map((x) => x.key).join(", ")}.`); return false; }
      const r = q.kind === "angle" ? parseAngle(t) : q.kind === "number" ? parseNumber(t) : parseLength(t, this.unit());
      if (!r.ok) {
        if (q.acceptPoint) {
          const p = parsePoint(t, { last: q.base || this.lastPoint, unit: this.unit(), direction });
          if (p.ok && t.match(/[,<@]/)) { this._step({ point: p.point }); return true; }
        }
        this.log(r.error); return false;
      }
      this._step({ value: q.kind === "angle" ? r.rad : q.kind === "number" ? r.value : r.mm });
      return true;
    }
    return false;
  }
  preview(cursor) {
    const q = this.req;
    if (!q?.preview || !cursor) return [];
    try { return (q.preview(cursor) || []).filter((e) => { try { return E.isValid({ id: "p", layer: "p", color: null, ...e }); } catch { return false; } }); }
    catch { return []; }
  }
}
