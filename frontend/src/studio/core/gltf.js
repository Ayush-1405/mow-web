// Mood Design Studio — the 3D model exported for rendering (Phase 8c): glTF 2.0 binary (.glb), which Blender, D5 Render,
// Twinmotion, Enscape, Unreal and three.js open. Written here (no library): the parts core/model3d.js builds, as they are
// shown in the 3D view.
//
//   axes and units  glTF is metres with Y up: (x, y, z) mm in the drawing → (x / 1000, z / 1000, −y / 1000) m, a rotation
//                   (no mirror). The model is moved so the middle of its plan is at 0, 0 and the ground floor's finished
//                   level stays at height 0; the move is kept in the scene's extras (originMm) so it can be put back.
//   objects         one node per object, under a node for each kind (Walls, Floors, Ceilings, Columns, Beams, Furniture,
//                   Light fittings, Electrical points); a symbol's solids are one mesh with a primitive per solid. Names:
//                   "Wall e12", a symbol's block name ("Queen bed 1500 × 1950").
//   materials       one per material name and colour: named after the drawing's material (Cement plaster, Vitrified tile …)
//                   so a renderer's own materials can be put on by name; the colour as base colour (sRGB → linear, as glTF
//                   wants); not metal, rough 0.85; light fittings glow.
//   faces           flat: each triangle has its own three corners and the face's normal, so walls look flat-faced.
const MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
export const GENERATOR = "Mood Design Studio";
/** The kinds of part and the node each goes under, in this order. */
export const KIND_NODES = Object.freeze([["wall", "Walls"], ["floor", "Floors"], ["ceiling", "Ceilings"], ["column", "Columns"], ["beam", "Beams"],
  ["furniture", "Furniture"], ["light", "Light fittings"], ["point", "Electrical points"], ["solid", "Solids"]]);
const KIND_LABEL = { wall: "Wall", floor: "Floor", ceiling: "Ceiling", column: "Column", beam: "Beam", furniture: "Furniture", light: "Light fitting", point: "Electrical point", solid: "Solid" };

/** An sRGB channel (0 … 1) in linear light, as glTF's colours are. */
export const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** 0xrrggbb → [r, g, b] linear. */
export const linearColour = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => Math.round(srgbToLinear(v / 255) * 1e6) / 1e6);

/**
 * The parts of build3d (each { id, type, pos, idx, color?, mat?, name? }) as a .glb file: { bytes (Uint8Array), json (the
 * glTF document written), stats: { nodes, meshes, primitives, materials, triangles, bytes } }. opts.colours: a colour per
 * kind for parts without their own (the 3D view's); opts.name: the scene's name (the drawing's).
 */
export function modelToGlb(parts, { colours = {}, name = "Drawing" } = {}) {
  // where the model is: its plan's middle goes to 0, 0
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of parts) for (let i = 0; i < p.pos.length; i += 3) { x0 = Math.min(x0, p.pos[i]); x1 = Math.max(x1, p.pos[i]); y0 = Math.min(y0, p.pos[i + 1]); y1 = Math.max(y1, p.pos[i + 1]); }
  const cx = parts.length ? (x0 + x1) / 2 : 0, cy = parts.length ? (y0 + y1) / 2 : 0;
  const json = {
    asset: { version: "2.0", generator: GENERATOR },
    scene: 0, scenes: [{ name, nodes: [], extras: { units: "metres", up: "Y", originMm: [cx, cy, 0], from: "drawing x → x, drawing z (height) → y, drawing y → −z" } }],
    nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [],
  };
  const chunks = [];
  let offset = 0;
  const addView = (arr) => {
    const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (offset % 4)) % 4;
    if (pad) { chunks.push(new Uint8Array(pad)); offset += pad; }
    json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, target: 34962 });
    chunks.push(bytes); offset += bytes.byteLength;
    return json.bufferViews.length - 1;
  };
  const matIndex = new Map();
  const materialOf = (p) => {
    const hex = p.color ?? colours[p.type] ?? 0xdddddd;
    const label = p.mat || (p.type === "furniture" || p.type === "light" || p.type === "point" || p.type === "solid" ? `${KIND_LABEL[p.type]} ${hex.toString(16).padStart(6, "0")}` : KIND_LABEL[p.type] || p.type);
    const key = `${label}|${hex}|${p.type === "light"}`;
    if (!matIndex.has(key)) {
      const m = { name: label, pbrMetallicRoughness: { baseColorFactor: [...linearColour(hex), 1], metallicFactor: 0, roughnessFactor: 0.85 } };
      if (p.type === "light") m.emissiveFactor = linearColour(hex);
      json.materials.push(m);
      matIndex.set(key, json.materials.length - 1);
    }
    return matIndex.get(key);
  };
  let triangles = 0, primitives = 0;
  /** One solid as a primitive: flat triangles in metres, Y up, with face normals. */
  const primitiveOf = (p) => {
    const nt = p.idx.length / 3;
    const P = new Float32Array(nt * 9), N = new Float32Array(nt * 9);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const v = (i) => [(p.pos[3 * i] - cx) / 1000, p.pos[3 * i + 2] / 1000, -(p.pos[3 * i + 1] - cy) / 1000];
    for (let t = 0; t < nt; t++) {
      const a = v(p.idx[3 * t]), b = v(p.idx[3 * t + 1]), c = v(p.idx[3 * t + 2]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(...n) || 1;
      n = n.map((k) => k / l);
      [a, b, c].forEach((q, k) => {
        for (let j = 0; j < 3; j++) { P[t * 9 + k * 3 + j] = q[j]; N[t * 9 + k * 3 + j] = n[j]; }
      });
    }
    // the accessor's bounds from the stored (float32) values, as validators check them
    for (let i = 0; i < P.length; i += 3) for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], P[i + j]); hi[j] = Math.max(hi[j], P[i + j]); }
    json.accessors.push({ bufferView: addView(P), componentType: 5126, count: nt * 3, type: "VEC3", min: lo, max: hi });
    const pa = json.accessors.length - 1;
    json.accessors.push({ bufferView: addView(N), componentType: 5126, count: nt * 3, type: "VEC3" });
    triangles += nt; primitives++;
    return { attributes: { POSITION: pa, NORMAL: pa + 1 }, material: materialOf(p), mode: 4 };
  };
  // objects: a wall, floor … is one part; a symbol's parts share its id before the "/"
  const objects = new Map();
  for (const p of parts) {
    if (!p.idx?.length) continue;
    const id = String(p.id).split("/")[0];
    if (!objects.has(id)) objects.set(id, { id, type: p.type, name: p.name, parts: [] });
    objects.get(id).parts.push(p);
  }
  for (const [type, label] of KIND_NODES) {
    const mine = [...objects.values()].filter((o) => o.type === type);
    if (!mine.length) continue;
    const children = mine.map((o) => {
      json.meshes.push({ name: o.name || `${KIND_LABEL[type]} ${o.id}`, primitives: o.parts.map(primitiveOf) });
      json.nodes.push({ name: o.name ? `${o.name} ${o.id}` : `${KIND_LABEL[type]} ${o.id}`, mesh: json.meshes.length - 1, extras: { id: o.id, kind: type } });
      return json.nodes.length - 1;
    });
    json.nodes.push({ name: label, children });
    json.scenes[0].nodes.push(json.nodes.length - 1);
  }
  json.buffers.push({ byteLength: offset });
  if (!json.meshes.length) { delete json.meshes; delete json.accessors; delete json.bufferViews; delete json.buffers; delete json.materials; }
  // the file: header, JSON chunk (padded with spaces), BIN chunk (padded with zeros)
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonLen = text.length + ((4 - (text.length % 4)) % 4), binLen = offset + ((4 - (offset % 4)) % 4);
  const total = 12 + 8 + jsonLen + (offset ? 8 + binLen : 0);
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLen, true); dv.setUint32(16, JSON_CHUNK, true);
  out.set(text, 20); out.fill(0x20, 20 + text.length, 20 + jsonLen);
  if (offset) {
    let at = 20 + jsonLen;
    dv.setUint32(at, binLen, true); dv.setUint32(at + 4, BIN_CHUNK, true); at += 8;
    for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  }
  return { bytes: out, json, stats: { nodes: json.nodes.length, meshes: json.meshes?.length || 0, primitives, materials: json.materials?.length || 0, triangles, bytes: total } };
}

/** A .glb file read back: { json, bin (Uint8Array) } — for checking what was written. Throws on a malformed file. */
export function readGlb(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== MAGIC || dv.getUint32(4, true) !== 2) throw new Error("Not a glTF 2.0 binary file.");
  if (dv.getUint32(8, true) !== bytes.byteLength) throw new Error("The file's length is wrong.");
  const jl = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== JSON_CHUNK) throw new Error("The first chunk is not JSON.");
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jl)));
  let bin = null;
  if (20 + jl < bytes.byteLength) {
    const bl = dv.getUint32(20 + jl, true);
    if (dv.getUint32(24 + jl, true) !== BIN_CHUNK) throw new Error("The second chunk is not BIN.");
    bin = bytes.subarray(28 + jl, 28 + jl + bl);
  }
  return { json, bin };
}
