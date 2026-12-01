// Mood Design Studio — read a DWG file into plain structures (no Studio types here). Own implementation; nothing is
// sent anywhere. Every object is decoded bit-exactly or counted as failed — never guessed.
import { openDwg } from "./container.js";
import { readObjectMap } from "./objects.js";
import { readClasses } from "./classes.js";
import { eedValues, parseObject } from "./parse.js";
import { DwgError } from "./bits.js";

export { DwgError };

/** INSUNITS codes -> millimetres per unit (0 = unitless). */
export const UNIT_MM = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 3: 1609344, 7: 1e6, 8: 0.0000254, 9: 0.0254, 10: 914.4, 14: 100, 13: 0.001 };
export const UNIT_NAME = { 0: "unitless", 1: "inches", 2: "feet", 3: "miles", 4: "millimetres", 5: "centimetres", 6: "metres", 7: "kilometres", 10: "yards", 13: "microns", 14: "decimetres" };

/**
 * @param {Uint8Array} bytes
 * @param {{ onProgress?: (done:number, total:number) => void }} opts
 */
export function readDwg(bytes, { onProgress } = {}) {
  const file = openDwg(bytes);
  const handlesSec = file.sections.get("AcDb:Handles");
  const objSec = file.sections.get("AcDb:AcDbObjects");
  if (!handlesSec || !objSec) throw new DwgError("This drawing is password protected or damaged (object data missing).");
  const map = readObjectMap(handlesSec);
  const { classes, problems } = readClasses(file.sections.get("AcDb:Classes"));

  const objects = new Map();
  const stats = new Map();          // typeName -> { read, failed, skipped, errors: Map(msg -> n) }
  const stat = (t) => { let s = stats.get(t); if (!s) stats.set(t, (s = { read: 0, failed: 0, skipped: 0, errors: new Map() })); return s; };
  let done = 0;
  const total = map.size;
  for (const [handle, offset] of map) {
    let o;
    try { o = parseObject(objSec, offset, classes); }
    catch (e) { o = { handle, typeName: "(unreadable object)", error: e.message }; }
    const s = stat(o.typeName);
    if (o.skipped) s.skipped++;
    else if (o.error) { s.failed++; s.errors.set(o.error, (s.errors.get(o.error) || 0) + 1); }
    else { s.read++; objects.set(handle, o); }
    if (onProgress && ++done % 5000 === 0) onProgress(done, total);
  }
  onProgress?.(total, total);

  // tables
  const layers = new Map(), ltypes = new Map(), styles = new Map(), blocks = new Map();
  for (const o of objects.values()) {
    if (o.typeName === "LAYER") layers.set(o.handle, o.data);
    else if (o.typeName === "LTYPE") ltypes.set(o.handle, o.data);
    // a TrueType style may keep its font only as a family name in the ACAD extended data (the font file left empty)
    else if (o.typeName === "STYLE") {
      const x = eedValues(o.common?.eed), fam = x.strings.find((v) => v.trim());
      styles.set(o.handle, fam ? { ...o.data, family: fam.trim(), flags: x.longs[0] || 0 } : o.data);
    }
    else if (o.typeName === "BLOCK_HEADER") blocks.set(o.handle, { ...o.data, handle: o.handle, entities: [] });
  }
  let modelHandle = null, paperHandle = null;
  for (const b of blocks.values()) {
    const n = b.name.toUpperCase();
    if (n === "*MODEL_SPACE") modelHandle = b.handle;
    else if (n === "*PAPER_SPACE") paperHandle = b.handle;
  }

  // group entities by owner (model space, paper space, block definitions). Vertices / attributes / SEQEND belong to
  // their polyline or insert and are reached through those.
  const model = [], paper = [];
  const SUB = new Set(["VERTEX_2D", "VERTEX_3D", "VERTEX_MESH", "VERTEX_PFACE", "VERTEX_PFACE_FACE", "SEQEND", "ATTRIB", "BLOCK", "ENDBLK"]);
  let orphans = 0;
  for (const o of objects.values()) {
    if (o.kind !== "entity" || SUB.has(o.typeName)) continue;
    const c = o.common;
    if (c.entmode === 2) model.push(o);
    else if (c.entmode === 1) paper.push(o);
    else {
      const b = blocks.get(c.owner);
      if (!b) { orphans++; continue; }
      if (b.handle === modelHandle) model.push(o);
      else if (b.handle === paperHandle) paper.push(o);
      else b.entities.push(o);
    }
  }
  const byHandle = (a, b) => a.handle - b.handle;
  model.sort(byHandle); paper.sort(byHandle);
  for (const b of blocks.values()) b.entities.sort(byHandle);

  const modelBlock = blocks.get(modelHandle);
  return {
    version: file.version, versionName: file.versionName, codepage: file.codepage,
    units: modelBlock?.units ?? 0,
    objects, layers, ltypes, styles, blocks, model, paper, modelHandle, paperHandle, orphans,
    classProblems: problems,
    stats: [...stats.entries()].map(([type, s]) => ({ type, ...s, errors: [...s.errors.entries()] })),
    totalObjects: total,
  };
}
