// Mood Design Studio — the library symbols in 3D (Phase 8a): each furniture piece, light fitting and electrical point as a few
// simple solids at its real size, in the same local co-ordinates as its plan drawing (core/symbols.js: furniture from the middle
// of its back edge, x across −w/2 … w/2 and y from 0 at the back to d in front, or centred; lights and points centred).
//
//   { k: "box", x0, x1, y0, y1, z0, z1, c }   a box
//   { k: "cyl", x, y, r, z0, z1, c }          an upright cylinder
// z is measured up from the floor, or for light fittings (at: "ceiling") down from the ceiling (z0 / z1 below it). Heights are
// the usual Indian ones (beds 500 with a 1000 headboard, wardrobes 2100, tables 750, counters 850, switches at 1200, sockets
// at 300, AC points at 2100) — to be confirmed by the Owner. These are massing models for a 3D view, not manufacturing data.

export const C3 = Object.freeze({ wood: 0xa47551, fabric: 0x8c9aa8, mattress: 0xefebe2, white: 0xf5f5f2, steel: 0x9a9a9a, glass: 0xcfe8f3,
  light: 0xfff2c4, plate: 0xf7f7f4, board: 0xd9d9d9, dark: 0x4a4a4a });
const box = (x0, x1, y0, y1, z0, z1, c) => ({ k: "box", x0, x1, y0, y1, z0, z1, c });
const cyl = (x, y, r, z0, z1, c) => ({ k: "cyl", x, y, r, z0, z1, c });

/** Furniture against a wall (y 0 … d) */
const back = {
  bed: (w, d) => [box(-w / 2, w / 2, 0, d, 0, 300, C3.wood), box(-w / 2 + 30, w / 2 - 30, 60, d - 30, 300, 500, C3.mattress), box(-w / 2, w / 2, 0, 60, 0, 1000, C3.wood)],
  bedside: (w, d) => [box(-w / 2, w / 2, 0, d, 0, 550, C3.wood)],
  wardrobe: (w, d) => [box(-w / 2, w / 2, 0, d, 0, 2100, C3.wood)],
  dresser: (w, d) => [box(-w / 2, w / 2, 0, d, 0, 750, C3.wood), box(-w / 2 + 60, w / 2 - 60, 0, 30, 750, 1600, C3.glass)],
  sofa: (w, d) => { const arm = Math.min(180, w * 0.15), bk = Math.min(220, d * 0.25);
    return [box(-w / 2, w / 2, 0, d, 0, 420, C3.fabric), box(-w / 2, w / 2, 0, bk, 420, 800, C3.fabric), box(-w / 2, -w / 2 + arm, bk, d, 420, 600, C3.fabric), box(w / 2 - arm, w / 2, bk, d, 420, 600, C3.fabric)]; },
  tv: (w, d) => [box(-w / 2, w / 2, 0, d, 0, 450, C3.wood)],
  chair: (w, d) => [box(-w / 2, w / 2, 0, d, 0, 450, C3.wood), box(-w / 2, w / 2, 0, 60, 450, 900, C3.wood)],
  desk: (w, d) => [box(-w / 2, w / 2, 0, d, 720, 750, C3.wood), box(-w / 2, -w / 2 + 30, 0, d, 0, 720, C3.wood), box(w / 2 - 30, w / 2, 0, d, 0, 720, C3.wood)],
  counter: (w, d) => [box(-w / 2, w / 2, 0, d, 0, 850, C3.white), box(-w / 2, w / 2, 0, d, 850, 870, C3.dark)],
  fridge: (w, d) => [box(-w / 2, w / 2, 0, d, 0, 1700, C3.steel)],
  wc: (w, d) => { const c = Math.min(180, d * 0.3); return [box(-w / 2, w / 2, 0, c, 0, 800, C3.white), box(-w * 0.45, w * 0.45, c, d, 0, 400, C3.white)]; },
  basin: (w, d) => [box(-w / 2, w / 2, 0, d, 750, 850, C3.white), cyl(0, d * 0.4, 80, 0, 750, C3.white)],
  shower: (w, d) => [box(-w / 2, w / 2, 0, d, 0, 50, C3.white)],
};
/** Furniture placed by its centre (y −d/2 … d/2) */
const centre = {
  coffee: (w, d) => [box(-w / 2, w / 2, -d / 2, d / 2, 380, 420, C3.wood), box(-w / 2 + 40, w / 2 - 40, -d / 2 + 40, d / 2 - 40, 0, 380, C3.wood)],
  dining: (w, d) => [box(-w / 2, w / 2, -d / 2, d / 2, 720, 750, C3.wood), ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) =>
    box(sx * (w / 2 - 40) - 30, sx * (w / 2 - 40) + 30, sy * (d / 2 - 40) - 30, sy * (d / 2 - 40) + 30, 0, 720, C3.wood))],
};
const FURNITURE = {
  "bed-single": back.bed, "bed-queen": back.bed, "bed-king": back.bed, bedside: back.bedside, wardrobe: back.wardrobe, dresser: back.dresser,
  "sofa-3": back.sofa, "sofa-2": back.sofa, armchair: back.sofa, coffee: centre.coffee, "tv-unit": back.tv, "dining-4": centre.dining,
  "dining-6": centre.dining, chair: back.chair, desk: back.desk, hob: back.counter, sink: back.counter, fridge: back.fridge, wc: back.wc,
  basin: back.basin, shower: back.shower,
};
/** Light fittings: hanging from the ceiling (z down from it) or on a wall (wall light, exhaust fan: from the floor) */
const LIGHTS = {
  downlight: (s) => ({ at: "ceiling", parts: [cyl(0, 0, s / 2, 0, 30, C3.light)] }),
  spotlight: (s) => ({ at: "ceiling", parts: [cyl(0, 0, s / 2, 0, 80, C3.light)] }),
  pendant: (s) => ({ at: "ceiling", parts: [cyl(0, 0, 8, 0, 600, C3.dark), cyl(0, 0, s / 2, 600, 800, C3.light)] }),
  chandelier: (s) => ({ at: "ceiling", parts: [cyl(0, 0, 10, 0, 300, C3.dark), cyl(0, 0, s / 2, 300, 800, C3.light)] }),
  "wall-light": (s) => ({ at: "floor", parts: [box(-s / 2, s / 2, 0, 120, 2000, 2150, C3.light)] }),
  strip: (s, w) => ({ at: "ceiling", parts: [box(-w / 2, w / 2, -s / 2, s / 2, 0, 20, C3.light)] }),
  fan: (s) => ({ at: "ceiling", parts: [cyl(0, 0, 15, 0, 400, C3.dark), cyl(0, 0, s / 2, 400, 430, C3.board), cyl(0, 0, 90, 380, 460, C3.dark)] }),
  exhaust: (s) => ({ at: "floor", parts: [box(-s / 2, s / 2, -s / 2, s / 2, 2100, 2100 + s, C3.board)] }),
};
/** Electrical points: wall plates at their mounting height (a cube of the plate's size, as the plan does not say which wall) */
const plate = (z, size = 86, c = C3.plate) => () => [box(-size / 2, size / 2, -size / 2, size / 2, z, z + size, c)];
const POINTS = {
  switch: plate(1200), "switch-2way": plate(1200), "socket-6a": plate(300), "socket-16a": plate(300), "tv-point": plate(1200),
  "data-point": plate(300), "ac-point": plate(2100), switchboard: () => [box(-180, 180, -40, 40, 1100, 1300, C3.plate)],
  db: () => [box(-300, 300, -60, 60, 1500, 2100, C3.board)],
};

/**
 * A symbol's solids at its size: { at: "floor" | "ceiling", parts } (null for a symbol without one). params as
 * core/symbols.js symbolParams gives them.
 */
export function symbolSolids(sym, params) {
  if (!sym) return null;
  if (sym.cat === "furniture") { const f = FURNITURE[sym.id]; return f ? { at: "floor", parts: f(params.w ?? sym.w, params.d ?? sym.d) } : null; }
  if (sym.cat === "lighting") { const f = LIGHTS[sym.id]; return f ? f(params.sz ?? sym.sz, params.w ?? sym.w) : null; }
  const f = POINTS[sym.id];
  return f ? { at: "floor", parts: f(params.sz ?? sym.sz) } : null;
}
export const SOLID_IDS = Object.freeze({ furniture: Object.keys(FURNITURE), lighting: Object.keys(LIGHTS), electrical: Object.keys(POINTS) });
