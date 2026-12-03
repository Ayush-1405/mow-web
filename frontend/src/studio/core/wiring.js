// Mood Design Studio — wiring and circuits (Phase 7f; as AutoCAD MEP's wires and circuits, drawn the way an Indian electrical
// layout is: dashed arcs from a switch to its lights and points).
//
//   wire { a, b, bulge, from?, to?, circuit? }   (core/arch.js draws it)
//
// A wire's end that was clicked on a light fitting or an electrical point is joined to it (from / to: its id): inside every
// edit (core/depend.js afterEdit, the same undo step) the end is put back on the symbol's insertion point, so a wire follows
// a light that is moved, rotated or copied with it; a symbol erased lets the wire's end go (it stays where it was). Dragging
// a wire's end grip lets it go too.
//
// A circuit is the wires that carry its name and the symbols they join. Its load is the symbols' loads (each counted once:
// the Properties value, or the library's usual load, core/symbols.js LOADS). The checks are those of IS 732 / the CPWD
// specification for final sub-circuits: a lighting circuit has at most 10 points and 800 W; a power circuit at most two
// power points (16 A sockets, AC points).
import * as G from "./geom.js";
import * as E from "./entities.js";
import * as SY from "./symbols.js";
import * as AR from "./arch.js";

export const CIRCUIT_MAX = 32;
export const LIGHTING_MAX_POINTS = 10;
export const LIGHTING_MAX_W = 800;
export const POWER_MAX_POINTS = 2;
const NO_CIRCUIT = "(no circuit)";

/** A circuit name: up to 32 characters, letters, digits, spaces and - _ . / Error or null. */
export function circuitNameError(name) {
  const n = String(name ?? "").trim();
  if (!n) return "Give the circuit a name (for example C1).";
  if (n.length > CIRCUIT_MAX) return `A circuit name can have up to ${CIRCUIT_MAX} characters.`;
  if (!/^[\p{L}\p{N} _.\-/]+$/u.test(n)) return "A circuit name can have letters, digits, spaces and - _ . / only.";
  return null;
}

/** The light fitting or electrical point an insert is, or null. */
export function wiredSymbol(e) {
  const s = SY.symbolOfInsert(e, E.getBlock);
  return s && SY.isWiredSymbol(s.sym) ? s : null;
}
/** A symbol's load in watts: its own (Properties) or the library's usual one at its size. */
export function loadOf(e) {
  if (Number.isFinite(e?.load)) return e.load;
  const s = wiredSymbol(e);
  return s ? SY.symbolLoad(s.sym, s.params) : 0;
}

/**
 * The light fitting or electrical point at p (inside its extents grown by tol; the one whose insertion point is nearest), among
 * those `ok` allows (shown, on the current level), or null.
 */
export function symbolAt(doc, p, tol, ok = () => true) {
  let best = null, bd = Infinity;
  for (const id of doc.order) {
    const e = doc.entities[id];
    if (e?.type !== "insert" || !ok(e) || !wiredSymbol(e)) continue;
    const b = E.bbox(e);
    if (!b || p.x < b.minX - tol || p.x > b.maxX + tol || p.y < b.minY - tol || p.y > b.maxY + tol) continue;
    const d = G.dist(p, e.p);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

const typeIn = (tx, id) => { const c = tx.ent.get(id); return (c?.after || c?.before)?.type; };
const same = (p, q) => Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.y - q.y) < 1e-9;
/** Inside an edit: wires' joined ends put back on their symbols; ends whose symbol is gone let go. */
export function wiresFollow(drawing, tx) {
  if (![...tx.ent.keys()].some((id) => { const t = typeIn(tx, id); return t === "insert" || t === "wire"; })) return;
  const doc = drawing.doc;
  for (const id of doc.order) {
    const w = doc.entities[id];
    if (w?.type !== "wire" || (!w.from && !w.to)) continue;
    let next = w;
    for (const [end, key] of [["a", "from"], ["b", "to"]]) {
      const sid = next[key];
      if (!sid) continue;
      const s = doc.entities[sid];
      if (!s || s.type !== "insert") { const { [key]: _drop, ...rest } = next; next = rest; continue; }
      if (!same(next[end], s.p)) next = { ...next, [end]: { x: s.p.x, y: s.p.y } };
    }
    if (next !== w) {
      // both ends on one point: the wire cannot be drawn; it lets go of its far end instead
      if (G.dist(next.a, next.b) <= 1e-6) { const { to: _t, ...rest } = next; next = { ...rest, b: w.b }; }
      tx.update(next);
    }
  }
}

/**
 * The circuits among the wires `has` allows: [{ name, wires, points: [insert], lights, fans, sockets, power, others,
 * load (W), length (mm, along the wires), kind: lighting|power, notes: [..] }], by name (C2 before C10); the wires without a
 * circuit last as "(no circuit)".
 */
export function circuitsOf(doc, has = () => true) {
  const m = new Map();
  for (const id of doc.order) {
    const w = doc.entities[id];
    if (w?.type !== "wire" || !has(w)) continue;
    const name = w.circuit || NO_CIRCUIT;
    if (!m.has(name)) m.set(name, { name, wires: [], ids: new Set() });
    const c = m.get(name);
    c.wires.push(w);
    for (const sid of [w.from, w.to]) if (sid && doc.entities[sid]?.type === "insert") c.ids.add(sid);
  }
  const out = [];
  for (const c of m.values()) {
    const points = [...c.ids].map((id) => doc.entities[id]).filter((e) => wiredSymbol(e));
    const kinds = points.map((e) => SY.loadKind(wiredSymbol(e).sym));
    const count = (k) => kinds.filter((x) => x === k).length;
    const r = {
      name: c.name, wires: c.wires, points, lights: count("light"), fans: count("fan"), sockets: count("socket"), power: count("power"),
      others: kinds.filter((k) => !["light", "fan", "socket", "power"].includes(k)).length,
      load: Math.round(points.reduce((t, e) => t + loadOf(e), 0) * 10) / 10,
      length: c.wires.reduce((t, w) => t + AR.wireLength(w), 0),
    };
    r.kind = r.power ? "power" : "lighting";
    r.notes = [];
    if (c.name !== NO_CIRCUIT) {
      if (r.kind === "lighting") {
        const n = r.lights + r.fans + r.sockets;
        if (n > LIGHTING_MAX_POINTS) r.notes.push(`${n} points (a lighting circuit: up to ${LIGHTING_MAX_POINTS})`);
        if (r.load > LIGHTING_MAX_W) r.notes.push(`${r.load} W (a lighting circuit: up to ${LIGHTING_MAX_W} W)`);
      } else if (r.power > POWER_MAX_POINTS) r.notes.push(`${r.power} power points (a power circuit: up to ${POWER_MAX_POINTS})`);
    }
    out.push(r);
  }
  const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  return out.sort((a, b) => (a.name === NO_CIRCUIT) - (b.name === NO_CIRCUIT) || natural(a.name, b.name));
}
/** The circuit names in use (for the WIRE prompt and Properties), in order. */
export const circuitNames = (doc) => circuitsOf(doc).map((c) => c.name).filter((n) => n !== NO_CIRCUIT);
/** The circuit a symbol is on (the first wire joined to it that has one), or null. */
export function circuitOfSymbol(doc, id) {
  for (const k of doc.order) { const w = doc.entities[k]; if (w?.type === "wire" && w.circuit && (w.from === id || w.to === id)) return w.circuit; }
  return null;
}
export { NO_CIRCUIT };
