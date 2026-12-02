// Mood Design Studio — DWG reader and import. Run: npm test
// Low-level codecs are checked with hand-built inputs (expected values worked out by hand from the format rules).
// The converter is checked with a small synthetic drawing. Real company drawings are NOT stored in the repository:
// the last test reads every .dwg in DWG_SAMPLES (default D:\staff pilot\design-samples) when that folder exists.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { BitReader } from "../src/studio/io/dwg/bits.js";
import { decompress } from "../src/studio/io/dwg/container.js";
import { readDwg } from "../src/studio/io/dwg/index.js";
import { dwgToDocument, aciHex, mtextPlain, cleanText, guessUnits } from "../src/studio/io/dwgImport.js";
import * as E from "../src/studio/core/entities.js";
import { validateDocument } from "../src/studio/core/document.js";

const close = (a, b, eps = 1e-6, msg = "") => assert.ok(Math.abs(a - b) <= eps, `${msg} expected ${b}, got ${a}`);
/** bytes from a string of 0/1 (MSB first, as DWG bit streams are read) */
function bitsToBytes(bits) {
  const s = bits.replace(/\s+/g, "");
  const out = new Uint8Array(Math.ceil(s.length / 8));
  for (let i = 0; i < s.length; i++) if (s[i] === "1") out[i >> 3] |= 0x80 >> (i & 7);
  return { bytes: out, n: s.length };
}

// ------------------------------------------------------------------ decompression
test("DWG decompress: literal run then a near back-reference", () => {
  // 0x01 = 4 literal bytes; 0x5C = match of ((0x5C>>4)-1)=4 bytes, offset (0<<2)|((0x5C&0x0C)>>2)=3 -> from op-4; 0x11 = end
  const src = Uint8Array.from([0x01, 65, 66, 67, 68, 0x5c, 0x00, 0x11]);
  const out = decompress(src, 0, src.length, 8);
  assert.equal(new TextDecoder().decode(out), "ABCDABCD");
});

test("DWG decompress: long literal and a far back-reference with the 0x08 distance bit (0x1A)", () => {
  // long literal: 0x00, 128 zero bytes (+0xFF each), 114 -> 0x0F + 128*0xFF + 114 + 3 = 0x8004 bytes
  const L = 0x8004;
  const lit = new Uint8Array(L).map((_, i) => (i * 7 + 3) & 0xff);
  // 0x1A: length (0x1A & 7) + 2 = 4; distance = two-byte offset (1) + 0x3FFF + 0x4000 = 0x8000 -> copy from L - 0x8001 = 3
  const src = Uint8Array.from([0x00, ...new Array(128).fill(0), 114, ...lit, 0x1a, 0x04, 0x00, 0x11]);
  const out = decompress(src, 0, src.length, L + 4);
  assert.deepEqual([...out.subarray(0, L)], [...lit]);
  assert.deepEqual([...out.subarray(L)], [...lit.subarray(3, 7)]);
});

test("DWG decompress: corrupt data is refused, not guessed", () => {
  assert.throws(() => decompress(Uint8Array.from([0x01, 1, 2, 3, 4, 0x5c, 0x40, 0x11]), 0, 8, 8)); // offset beyond output
  assert.throws(() => decompress(Uint8Array.from([0x0f, 1, 2]), 0, 3, 64));                     // literal past input
});

// ------------------------------------------------------------------ bit codes
test("DWG bit codes: BS, BL, BD, DD, BT, BE", () => {
  const { bytes, n } = bitsToBytes(
    "10" +                          // BS = 0
    "11" +                          // BS = 256
    "01 00000101" +                 // BS = RC 5
    "00 00110100 00010010" +        // BS = RS 0x1234
    "10" +                          // BL = 0
    "01 11111111" +                 // BL = RC 255
    "01" + "10" +                   // BD = 1.0, BD = 0.0
    "00" +                          // DD: keep default
    "1" + "1");                     // BT = 0 (flag), BE = (0,0,1)
  const r = new BitReader(bytes, 0, n);
  assert.equal(r.BS(), 0); assert.equal(r.BS(), 256); assert.equal(r.BS(), 5); assert.equal(r.BS(), 0x1234);
  assert.equal(r.BL(), 0); assert.equal(r.BL(), 255);
  assert.equal(r.BD(), 1); assert.equal(r.BD(), 0);
  assert.equal(r.DD(42.5), 42.5);
  assert.equal(r.BT(), 0); assert.deepEqual(r.BE(), { x: 0, y: 0, z: 1 });
  assert.equal(r.pos, n);
});

test("DWG bit codes: modular char / short and handle references", () => {
  // MC 0x82 0x01 -> 2 + (1 << 7) = 130 ; MC 0x41 -> -1 ; UMC 0xE5 0x8E 0x26 -> 624485 ; MS 0x8001 0x0001 -> 1 + (1<<15)
  const b = Uint8Array.from([0x82, 0x01, 0x41, 0xe5, 0x8e, 0x26, 0x01, 0x80, 0x01, 0x00,
    0x51, 0x2a,         // H code 5, 1 byte: absolute 0x2a
    0x60,               // H code 6: ref + 1
    0xc1, 0x05]);       // H code C, 1 byte: ref - 5
  const r = new BitReader(b);
  assert.equal(r.MC(), 130); assert.equal(r.MC(), -1); assert.equal(r.UMC(), 624485); assert.equal(r.MS(), 1 + 32768);
  assert.equal(r.H(100), 0x2a); assert.equal(r.H(100), 101); assert.equal(r.H(100), 95);
});

test("DWG bit codes: reading past the end throws", () => {
  const r = new BitReader(Uint8Array.from([0xff]), 0, 6);
  assert.throws(() => r.RC());
});

// ------------------------------------------------------------------ text and colours
test("Import: AutoCAD colour index and text clean-up", () => {
  assert.equal(aciHex(1), "#ff0000"); assert.equal(aciHex(5), "#0000ff"); assert.equal(aciHex(7), "#000000");
  assert.equal(aciHex(8), "#808080"); assert.equal(aciHex(250), "#333333");
  assert.equal(cleanText("%%c50 %%d %%p1"), "Ø50 ° ±1");
  assert.equal(mtextPlain("{\\fArial|b1;LIVING}\\PROOM"), "LIVING\nROOM");
  assert.equal(mtextPlain("\\H2.5x;\\C1;72\"\\P\\S1/2;"), "72\"\n1/2");
  assert.equal(mtextPlain("a\\{b\\}c\\\\d"), "a{b}c\\d");
});

// ------------------------------------------------------------------ the converter on a synthetic drawing
const ent = (handle, typeName, data, extra = {}) => ({
  handle, typeName, kind: "entity", data,
  common: { entmode: 2, layer: 0x10, color: { index: 256, rgb: null, hasRef: false }, ltypeFlags: 0, lineweight: 29, invisible: 0, ...extra },
});
function synthetic() {
  const layers = new Map([
    [0x10, { name: "0", color: { index: 7, raw: 0xc3000007 }, off: false, frozen: false, locked: false, plot: true, lineweight: 31 }],
    [0x11, { name: "FURNITURE", color: { index: 30, raw: 0xc300001e }, off: false, frozen: false, locked: false, plot: true, lineweight: 31 }],
    [0x12, { name: "HIDDEN-LAYER", color: { index: 1, raw: 0xc2ff8000 }, off: true, frozen: false, locked: false, plot: true, lineweight: 31 }],
  ]);
  // block "CHAIR": a 10 x 20 rectangle line from its base point (5,5) and a ByBlock circle on layer 0
  const chair = { handle: 0x40, name: "CHAIR", base: { x: 5, y: 5, z: 0 }, entities: [
    { ...ent(0x41, "LINE", { a: { x: 5, y: 5, z: 0 }, b: { x: 15, y: 5, z: 0 } }), common: { ...ent(0, "", {}).common, entmode: 0, owner: 0x40 } },
    { ...ent(0x42, "CIRCLE", { c: { x: 5, y: 5, z: 0 }, r: 2, extrusion: { x: 0, y: 0, z: 1 } }), common: { ...ent(0, "", {}).common, entmode: 0, owner: 0x40, color: { index: 0, rgb: null, hasRef: false } } },
  ] };
  const dimBlock = { handle: 0x50, name: "*D1", base: { x: 0, y: 0, z: 0 }, entities: [
    { ...ent(0x51, "LINE", { a: { x: 0, y: -10, z: 0 }, b: { x: 100, y: -10, z: 0 } }), common: { ...ent(0, "", {}).common, entmode: 0, owner: 0x50 } },
    { ...ent(0x52, "MTEXT", { ins: { x: 50, y: -8, z: 0 }, xdir: { x: 1, y: 0, z: 0 }, height: 2.5, attachment: 8, text: "100\"" }), common: { ...ent(0, "", {}).common, entmode: 0, owner: 0x50 } },
  ] };
  const model = [
    ent(0x20, "LINE", { a: { x: 0, y: 0, z: 0 }, b: { x: 100, y: 0, z: 0 } }),
    // arc in a mirrored OCS (extrusion 0,0,-1): OCS centre (10,0) -> world (-10,0); OCS 0..90° -> world 90°..180°
    ent(0x21, "ARC", { c: { x: 10, y: 0, z: 0 }, r: 6, a0: 0, a1: Math.PI / 2, extrusion: { x: 0, y: 0, z: -1 } }),
    // chair rotated 90° and scaled 2x at (100,100) on FURNITURE, colour red
    ent(0x22, "INSERT", { block: 0x40, ins: { x: 100, y: 100, z: 0 }, scale: { x: 2, y: 2, z: 2 }, rotation: Math.PI / 2, extrusion: { x: 0, y: 0, z: 1 }, hasAttribs: 0, numOwned: 0 },
      { layer: 0x11, color: { index: 1, rgb: null, hasRef: false } }),
    // closed polyline with one semicircular bulge on the first segment
    ent(0x23, "LWPOLYLINE", { pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], bulges: [1, 0, 0], widths: [], closed: true, constWidth: 0, extrusion: { x: 0, y: 0, z: 1 } }),
    ent(0x24, "DIMENSION_ALIGNED", { block: 0x50 }),
    ent(0x25, "HATCH", { solid: 1, gradient: 0, extrusion: { x: 0, y: 0, z: 1 }, paths: [{ poly: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }], bulges: [0, 0, 0, 0] }] }),
    ent(0x26, "HATCH", { solid: 0, gradient: 0, extrusion: { x: 0, y: 0, z: 1 }, paths: [] }),
    ent(0x27, "TEXT", { ins: { x: 1, y: 2 }, align: null, hAlign: 0, vAlign: 0, height: 3, rotation: 0, widthFactor: 1, text: "%%c25", extrusion: { x: 0, y: 0, z: 1 } }),
    ent(0x28, "POINT", { p: { x: 0, y: 0, z: 0 } }),
  ];
  return {
    versionName: "AutoCAD 2018", units: 0, totalObjects: 30, objects: new Map([[0x24, model[4]]]),
    layers, ltypes: new Map(), styles: new Map(), blocks: new Map([[0x40, chair], [0x50, dimBlock]]),
    model, paper: [], orphans: 0, stats: [],
  };
}

test("Import: blocks kept as blocks with AutoCAD's layer-0 and ByBlock rules, mirrored OCS arcs, bulges, dimensions, hatches, units", () => {
  const { doc, report } = dwgToDocument(synthetic(), { unitsMm: 25.4 });
  const all = doc.order.map((id) => doc.entities[id]);
  const layerByName = Object.fromEntries(doc.layers.map((l) => [l.name, l]));
  assert.equal(layerByName["HIDDEN-LAYER"].visible, false);
  assert.equal(doc.settings.units.format, "in", "an inch drawing is shown in inches");
  assert.equal(layerByName["HIDDEN-LAYER"].color, "#ff8000");
  assert.equal(report.format, "DWG");

  // 1 inch = 25.4 mm
  const first = all[0];
  assert.equal(first.type, "line");
  close(first.b.x, 2540, 1e-9);

  const arc = all.find((e) => e.type === "arc" && Math.abs(e.r - 6 * 25.4) < 1e-9);
  close(arc.c.x, -254); close(arc.c.y, 0);
  close(arc.a0, Math.PI / 2); close(arc.a1, Math.PI);

  // the chair stays ONE block reference; what it draws: block (5,5)->(15,5), base (5,5) -> local (0,0)->(10,0), x2,
  // rotate 90° -> (0,0)->(0,20), + (100,100)
  const ins = all.find((e) => e.type === "insert");
  assert.ok(ins, "the chair is a block reference");
  assert.equal(ins.layer, layerByName.FURNITURE.id); assert.equal(ins.color, "#ff0000");
  assert.equal(E.getBlock(ins.block).name, "CHAIR");
  const kids = E.insertChildren(ins);
  const chairLine = kids.find((e) => e.type === "line");
  close(chairLine.a.x, 100 * 25.4); close(chairLine.a.y, 100 * 25.4);
  close(chairLine.b.x, 100 * 25.4); close(chairLine.b.y, 120 * 25.4);
  assert.equal(chairLine.layer, layerByName.FURNITURE.id, "layer 0 inside a block is drawn on the reference's layer");
  assert.equal(chairLine.color, null, "a ByLayer part keeps ByLayer (the reference's colour does not spill onto it)");
  const chairCircle = kids.find((e) => e.type === "circle");
  assert.equal(chairCircle.layer, layerByName.FURNITURE.id);
  assert.equal(chairCircle.color, "#ff0000", "ByBlock takes the reference's colour");
  close(chairCircle.r, 4 * 25.4);

  // bulge 1 = half circle on the chord (0,0)-(10,0), centre (5,0), radius 5. The polyline stays ONE object with an arc
  // segment: length = half circle 5π + 10 + 10√2 (inches -> mm)
  const poly = all.find((e) => e.type === "polyline" && e.b);
  assert.ok(poly, "polyline with an arc segment kept whole");
  const semi = E.pieces(poly).find((pc) => pc.k === "arc");
  close(semi.c.x, 5 * 25.4); close(semi.c.y, 0); close(semi.r, 5 * 25.4);
  close(E.entityLength(poly), (Math.PI * 5 + 10 + 10 * Math.SQRT2) * 25.4, 1e-6);

  // a dimension with no usable points: drawn from its own block (lines and the text AutoCAD wrote)
  const dimText = all.find((e) => e.type === "text" && e.value === "100\"");
  assert.ok(dimText, "dimension text comes from the dimension's drawn block");
  assert.equal(dimText.vAlign, "bottom"); assert.equal(dimText.hAlign, "center");
  assert.ok(all.some((e) => e.type === "text" && e.value === "Ø25"));

  const solid = all.filter((e) => e.type === "hatch" && e.pattern === "SOLID");
  assert.equal(solid.length, 1, "the solid hatch stays a hatch");
  assert.equal(report.skipped["hatches without a readable boundary"], 1);
  assert.equal(all.filter((e) => e.type === "point").length, 1, "the point is imported as a point object");
  assert.equal(report.skipped["points (no point objects in the Studio yet)"], undefined);
  assert.ok(report.approximated["ordinate / unusual dimensions (as lines and text)"] >= 1);
  assert.equal(validateDocument(JSON.parse(JSON.stringify(doc))).ok, true);
});

test("Import: unit guess reads inch marks from dimension text", () => {
  const dwg = synthetic();
  dwg.blocks.get(0x50).entities.push(
    { ...dwg.blocks.get(0x50).entities[1], data: { ...dwg.blocks.get(0x50).entities[1].data, text: "7'-6\"" } },
    { ...dwg.blocks.get(0x50).entities[1], data: { ...dwg.blocks.get(0x50).entities[1].data, text: "36\"" } });
  const g = guessUnits(dwg);
  assert.equal(g.mmPerUnit, 25.4);
  dwg.units = 4;
  assert.equal(guessUnits(dwg).mmPerUnit, 1, "units set in the file win");
});

test("Text entity: box, hit test, transform keeps it readable", () => {
  const t = { id: "t1", type: "text", layer: "L1", color: null, p: { x: 0, y: 0 }, h: 10, rot: 0, value: "AB", hAlign: "left", vAlign: "baseline" };
  assert.ok(E.isValid(t));
  const b = E.bbox(t);
  close(b.minY, 0); close(b.maxY, 10); assert.ok(b.maxX > 0);
  assert.equal(E.hitDistance(t, { x: 2, y: 5 }), 0);
  const mirrored = E.transform(t, [-1, 0, 0, 1, 0, 0]);
  close(mirrored.h, 10);
  close(Math.cos(mirrored.rot), 1, 1e-9, "mirrored text still reads left to right");
  assert.equal(E.isValid({ ...t, value: "" }), false);
});

// ------------------------------------------------------------------ real drawings (local only, never committed)
const SAMPLES = process.env.DWG_SAMPLES || "D:/staff pilot/design-samples";
test("Real company DWG files decode completely (local samples)", { skip: !existsSync(SAMPLES) && "no local sample folder" }, () => {
  const files = readdirSync(SAMPLES).filter((f) => /\.dwg$/i.test(f));
  assert.ok(files.length > 0, "no .dwg files in the sample folder");
  for (const f of files) {
    const dwg = readDwg(new Uint8Array(readFileSync(`${SAMPLES}/${f}`)));
    const failed = dwg.stats.filter((s) => s.failed);
    assert.deepEqual(failed.map((s) => `${s.type}: ${s.failed}`), [], `${f}: objects that could not be read`);
    for (const o of [...dwg.model, ...[...dwg.blocks.values()].flatMap((b) => b.entities)]) {
      assert.ok(dwg.layers.has(o.common.layer), `${f}: entity ${o.handle} points at a missing layer`);
    }
    const { doc, report } = dwgToDocument(dwg);
    assert.equal(validateDocument(JSON.parse(JSON.stringify(doc))).unreadableCount, 0, `${f}: converted objects fail validation`);
    assert.ok(report.entityCount > 1000, `${f}: suspiciously few objects`);
  }
});
