// Mood Design Studio — the CAD command engine.
// Every way of drawing or editing (ribbon, menus, keyboard, command line, and later AI) runs one of these commands.
// A command is a generator that yields input requests; the engine answers them from clicks or typed input:
//   { want: "point",     prompt, options, base, preview(p) -> [entities], allowNone }
//   { want: "selection", prompt }
//   { want: "value",     prompt, kind: "length"|"angle"|"number", base?, acceptPoint?, options, preview(p), allowNone }
// The generator receives { point } | { option } | { value } | { ids } | { none: true }.
import * as G from "./geom.js";
import * as E from "./entities.js";
import { parsePoint } from "./coords.js";
import { defaultInputUnit, formatAngle, formatArea, formatLength, parseAngle, parseLength, parseNumber } from "./units.js";

export const DEFAULT_ALIASES = Object.freeze({
  L: "LINE", PL: "PLINE", REC: "RECTANG", C: "CIRCLE", A: "ARC", M: "MOVE", CO: "COPY", CP: "COPY", RO: "ROTATE",
  SC: "SCALE", MI: "MIRROR", E: "ERASE", DEL: "ERASE", U: "UNDO", LA: "LAYER", DI: "DIST", AA: "AREA", Z: "ZOOM", P: "PAN",
  RE: "REGEN", UN: "UNITS", OS: "OSNAP", QSAVE: "SAVE", "?": "HELP", RECTANGLE: "RECTANG", POLYLINE: "PLINE", DELETE: "ERASE",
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
  if (pre.length) return pre;
  const r = yield { want: "selection", prompt };
  if (!r.ids?.length) { ctx.message("Nothing selected."); return null; }
  return r.ids;
}

function addEntity(ctx, label, e) {
  try { return ctx.drawing.transact(label, (tx) => tx.add(e)); }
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

def("PLINE", "Draw a connected polyline (one object).", function* (ctx) {
  const first = yield { want: "point", prompt: "Specify start point" };
  if (!first.point) return;
  const pts = [first.point];
  for (;;) {
    const options = [...(pts.length >= 3 ? [opt("C", "Close")] : []), ...(pts.length >= 2 ? [opt("U", "Undo")] : [])];
    const r = yield { want: "point", prompt: "Specify next point", options, base: pts[pts.length - 1], allowNone: true, preview: (p) => [{ type: "polyline", pts: [...pts, p], closed: false }] };
    if (r.option?.key === "U") { pts.pop(); continue; }
    if (r.none || r.option?.key === "C") {
      if (pts.length >= 2) addEntity(ctx, "Polyline", { type: "polyline", pts, closed: r.option?.key === "C" });
      else ctx.message("A polyline needs at least two points.");
      return;
    }
    if (G.samePoint(r.point, pts[pts.length - 1])) { ctx.message("That point is the same as the previous one."); continue; }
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
  ctx.message(`Moved ${s.ids.length} object(s).`);
});

def("COPY", "Copy objects (repeat second points; Enter to finish).", function* (ctx) {
  const s = yield* basePointAnd(ctx); if (!s) return;
  let n = 0;
  for (;;) {
    const r = yield { want: "point", prompt: "Specify second point", base: s.base, allowNone: true, preview: (p) => transformAll(ctx.drawing, s.ids, G.mTranslate(p.x - s.base.x, p.y - s.base.y)).map(ghost) };
    if (!r.point) break;
    const m = G.mTranslate(r.point.x - s.base.x, r.point.y - s.base.y);
    ctx.drawing.transact("Copy", (tx) => transformAll(ctx.drawing, s.ids, m).forEach((e) => tx.add({ ...e, id: undefined })));
    n += 1;
  }
  if (n) ctx.message(`Made ${n} cop${n === 1 ? "y" : "ies"} of ${s.ids.length} object(s).`);
});

def("ROTATE", "Rotate objects about a base point (angle in degrees, counter-clockwise).", function* (ctx) {
  const s = yield* basePointAnd(ctx); if (!s) return;
  const r = yield { want: "value", kind: "angle", acceptPoint: true, base: s.base, noOrtho: false, prompt: "Specify rotation angle",
    preview: (p) => transformAll(ctx.drawing, s.ids, G.mRotate(G.angleOf(s.base, p), s.base)).map(ghost) };
  if (r.none) return;
  const ang = r.point ? G.angleOf(s.base, r.point) : r.value;
  ctx.drawing.transact("Rotate", (tx) => transformAll(ctx.drawing, s.ids, G.mRotate(ang, s.base)).forEach((e) => tx.update(e)));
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
    for (const e of transformAll(ctx.drawing, ids, m)) {
      if (k.option?.key === "Y") tx.update(e); else tx.add({ ...e, id: undefined });
    }
  });
});

def("ERASE", "Delete objects.", function* (ctx) {
  const ids = yield* selectObjects(ctx); if (!ids) return;
  ctx.drawing.transact("Erase", (tx) => ids.forEach((id) => tx.remove(id)));
  ctx.setSelection([]);
  ctx.message(`Erased ${ids.length} object(s).`);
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

def("COPYCLIP", "Copy the selection to the clipboard.", function* (ctx) {
  const ids = yield* selectObjects(ctx); if (!ids) return;
  ctx.clipboard.set(ids.map((id) => ctx.drawing.get(id)).filter(Boolean));
  ctx.message(`Copied ${ids.length} object(s).`);
});

def("PASTECLIP", "Paste the clipboard at an insertion point.", function* (ctx) {
  const items = ctx.clipboard.get();
  if (!items?.length) { ctx.message("The clipboard is empty."); return; }
  let b = null;
  for (const e of items) b = G.bboxUnion(b, E.bbox(e));
  const base = { x: b.minX, y: b.minY };
  const moved = (p) => items.map((e) => E.transform(e, G.mTranslate(p.x - base.x, p.y - base.y)));
  const r = yield { want: "point", prompt: "Specify insertion point", preview: (p) => moved(p).map(ghost) };
  if (!r.point) return;
  const layerOk = (e) => (ctx.drawing.layer(e.layer) ? e.layer : ctx.drawing.doc.currentLayer);
  const added = ctx.drawing.transact("Paste", (tx) => moved(r.point).map((e) => tx.add({ ...e, id: undefined, layer: layerOk(e) })));
  ctx.setSelection(added.map((e) => e.id));
});

// one-step commands handled by the host UI
for (const [name, help] of [
  ["UNDO", "Undo the last change."], ["REDO", "Redo the last undone change."], ["SAVE", "Save the drawing to the server."],
  ["LAYER", "Open the layer manager."], ["UNITS", "Drawing units and precision."], ["OSNAP", "Object snap settings."],
  ["REGEN", "Redraw the drawing."], ["ORTHO", "Toggle ortho mode (F8)."], ["GRID", "Toggle the grid (F7)."], ["SNAP", "Toggle grid snap (F9)."],
  ["SELECTALL", "Select all editable objects (Ctrl+A)."], ["HELP", "List the commands."],
]) def(name, help, function* (ctx) { ctx.host(name); }); // eslint-disable-line require-yield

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
    this.history = [];   // lines shown in the command history
    this.aliases = { ...DEFAULT_ALIASES, ...(host.aliases || {}) };
  }
  log(line) { this.history.push(line); if (this.history.length > 500) this.history.shift(); this.host.onLog?.(line); }
  get active() { return !!this.gen; }
  get prompt() { return this.req ? promptText(this.req) : "Command:"; }
  resolve(text) {
    const t = String(text || "").trim().toUpperCase();
    if (!t) return null;
    if (COMMANDS[t]) return t;
    if (this.aliases[t] && COMMANDS[this.aliases[t]]) return this.aliases[t];
    return null;
  }
  start(nameOrAlias) {
    const name = this.resolve(nameOrAlias);
    if (!name) { this.log(`Unknown command "${String(nameOrAlias).trim()}". Type HELP to see the commands.`); return false; }
    if (this.gen) this.cancel(true);
    this.name = name;
    this.lastCommand = name;
    this.log(`Command: ${name}`);
    const h = this.host;
    const ctx = {
      drawing: h.drawing, selection: h.selection, setSelection: h.setSelection, units: h.units, view: h.view, clipboard: h.clipboard,
      message: (m) => this.log(m), host: (n) => h.host(n),
    };
    this.gen = COMMANDS[name].run(ctx);
    this._step(undefined);
    return true;
  }
  _step(answer) {
    let r;
    try { r = this.gen.next(answer); }
    catch (err) { this.log(err.message || String(err)); this._end(); return; }
    if (r.done) { this._end(); return; }
    this.req = r.value;
    this.host.onPrompt?.(this.prompt);
  }
  _end() { this.gen = null; this.req = null; this.name = null; this.host.onPrompt?.(this.prompt); this.host.onEnd?.(); }
  cancel(silent = false) {
    if (!this.gen) return;
    try { this.gen.return(); } catch { /* ignore */ }
    if (!silent) this.log("*Cancel*");
    this._end();
  }
  /** Request currently waiting for input (or null). */
  get request() { return this.req; }
  unit() { return defaultInputUnit(this.host.units().format); }

  /** A point picked on the canvas (already snapped). */
  submitPoint(p) {
    const q = this.req;
    if (!q) return false;
    if (q.want === "point") { this.lastPoint = p; this._step({ point: p }); return true; }
    if (q.want === "value" && q.acceptPoint) { this._step({ point: p }); return true; }
    return false;
  }
  submitSelection(ids) { if (this.req?.want === "selection") { this._step({ ids }); return true; } return false; }
  /** Enter / Space with an empty input. */
  submitEnter() {
    const q = this.req;
    if (!q) { if (this.lastCommand) return this.start(this.lastCommand); return false; }
    if (q.want === "selection") { this.host.onSelectionEnter?.(); return true; }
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
    this.log(`${this.prompt} ${t}`);
    const o = matchOption(q, t);
    if (o) { this._step({ option: o }); return true; }
    if (q.want === "selection") {
      if (t.toUpperCase() === "ALL") { this.host.onSelectAllForCommand?.(); return true; }
      this.log("Click objects, drag a window, or type ALL. Press Enter when done.");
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
