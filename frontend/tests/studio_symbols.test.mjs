// Mood Design Studio — Phase 7d: the symbol library (furniture, lighting, electrical points) placed as blocks drawn at their
// real size; a block per size, reused; on FURNITURE / LIGHTING / ELECTRICAL with their parts drawn on that layer; furniture in
// the floor plan, lighting in the ceiling plan, points in both; a size changed in Properties swaps the block; SYMCOUNT and its
// table (the current level only); DXF blocks named after them with their parts on layer 0; the drawing file; EXPLODE.
// Expected values worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as SY from "../src/studio/core/symbols.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";

const close = (a, b, eps = 1e-6, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; }, clipboard: { get: () => [], blocks: () => [], set() {} },
    host: () => {}, onLog: (l) => log.push(l),
  });
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const text = () => log.map((l) => (typeof l === "string" ? l : l.text)).join("\n");
  return { drawing, eng, type, text, sel: (ids) => { selection = ids; } };
}
const all = (d, t) => d.doc.order.map((id) => d.get(id)).filter((e) => !t || e.type === t);
const blocks = (d) => Object.values(d.doc.blocks).filter(Boolean);
const layerId = (d, n) => d.layerByName(n).id;

test("the library: every symbol is a valid block at its own size; names; finding by name", () => {
  assert.equal(SY.SYMBOLS.length, 38);
  for (const c of SY.CATEGORIES) assert.ok(SY.SYMBOLS.some((s) => s.cat === c.id), c.id);
  for (const s of SY.SYMBOLS) {
    const def = SY.symbolBlockDef(s, {}, "B1", SY.symbolBlockName(s, SY.symbolParams(s, {})), "L0");
    assert.ok(def.ents.length > 0, s.id);
    for (const k of def.ents) assert.ok(E.isValid(k), `${s.id}: ${k.type}`);
    assert.ok(!/[<>/\\":;?*|=`]/.test(def.name), `${def.name}: a block name AutoCAD accepts`);
  }
  assert.equal(SY.symbolBlockName(SY.symbolById("bed-queen"), { w: 1500, d: 1950 }), "Queen bed 1500x1950");
  assert.equal(SY.symbolBlockName(SY.symbolById("strip"), { w: 2400, sz: 60 }), "LED strip - cove light 2400");
  assert.equal(SY.symbolBlockName(SY.symbolById("downlight"), { sz: 250 }), "Downlight 250");
  assert.equal(SY.findSymbol("QUEEN BED").id, "bed-queen");
  assert.equal(SY.findSymbol("chand").id, "chandelier", "the only name starting so");
  assert.equal(SY.findSymbol("sofa"), null, "two sofas start so");
  assert.deepEqual(SY.symbolParams(SY.symbolById("wardrobe"), { w: -5, d: 700 }), { w: 1800, d: 700 }, "a bad size falls back");
});

test("SYMBOL: a Queen bed drawn at its size from the middle of its back edge; a block per size, reused; rotation", () => {
  const t = setup();
  const d = t.drawing;
  t.type("SYMBOL", "Queen bed", "1000,1000", "3000,1000", "");
  const [a, b] = all(d, "insert");
  assert.equal(blocks(d).length, 1, "the second bed uses the same block");
  assert.equal(a.block, b.block);
  const def = d.doc.blocks[a.block];
  assert.equal(def.name, "Queen bed 1500x1950");
  assert.deepEqual(def.sym, { id: "bed-queen", w: 1500, d: 1950 });
  assert.equal(a.layer, layerId(d, "FURNITURE"));
  assert.equal(a.plan, "floor");
  // its back edge centred on 1000,1000, the bed in front: x 250 … 1750, y 1000 … 2950
  let bb = E.bbox(a);
  close(bb.minX, 250); close(bb.maxX, 1750); close(bb.minY, 1000); close(bb.maxY, 2950);
  // its parts are drawn on the bed's layer (they are on layer 0 in the block)
  assert.ok(def.ents.every((k) => k.layer === layerId(d, "0")));
  assert.ok(E.insertChildren(a).every((k) => k.layer === a.layer));
  // 1800 wide, turned 90°: a new block; the bed now lies to the left of its base (x 1050 … 3000, y −900 … 900 round 3000,0)
  t.type("SYMBOL", "Queen bed", "W", "1800", "R", "90", "3000,0", "");
  assert.equal(blocks(d).length, 2);
  const c = all(d, "insert")[2];
  assert.equal(d.doc.blocks[c.block].name, "Queen bed 1800x1950");
  bb = E.bbox(c);
  close(bb.minX, 3000 - 1950); close(bb.maxX, 3000); close(bb.minY, -900); close(bb.maxY, 900);
  // the size is kept for the next one
  t.type("SYMBOL", "Queen bed", "8000,0", "");
  assert.equal(d.doc.blocks[all(d, "insert")[3].block].name, "Queen bed 1800x1950");
  t.type("SYMBOL", "Throne");
  assert.match(t.text(), /There is no symbol "Throne"/);
  t.type("", "");                         // after "Throne": Enter takes the last symbol (Queen bed), Enter again ends
  // undo of a placement that made a block takes the block away too (one step)
  t.type("SYMBOL", "Single bed", "W", "1000", "0,5000", "");
  assert.equal(blocks(d).length, 3);
  assert.equal(d.doc.blocks[all(d, "insert")[4].block].name, "Single bed 1000x1900");
  d.undo();
  assert.equal(blocks(d).length, 2, "the new size's block went with it");
  assert.equal(all(d, "insert").length, 4);
});

test("plans: furniture in the floor plan, lighting in the ceiling plan, electrical points in both; layers", () => {
  const t = setup();
  const d = t.drawing;
  t.type("SYMBOL", "Sofa (3 seater)", "0,0", "", "SYMBOL", "Downlight", "1000,1000", "", "SYMBOL", "Power socket 16 A", "2000,0", "");
  const [sofa, light, socket] = all(d, "insert");
  assert.equal(light.layer, layerId(d, "ELECTRICAL"), "no LIGHTING layer: lighting goes on ELECTRICAL");
  assert.equal(socket.layer, layerId(d, "ELECTRICAL"));
  assert.equal(light.plan, "ceiling"); assert.equal(socket.plan, undefined);
  const shown = () => [...d.visible()].map((e) => e.id);
  assert.deepEqual(shown(), [sofa.id, socket.id], "floor plan: the sofa and the socket");
  t.type("RCP", "C");
  assert.deepEqual(shown(), [light.id, socket.id], "ceiling plan: the light and the socket");
  assert.ok(d.isEditable(light) && !d.isEditable(sofa));
  // a downlight is a circle with a cross: 250 across
  const kids = E.insertChildren(light);
  assert.ok(kids.some((k) => k.type === "circle" && Math.abs(k.r - 125) < 1e-9));
  assert.equal(kids.filter((k) => k.type === "line").length, 2);
});

test("a size changed swaps the block (Properties); the file keeps symbols and plans; bad plan values are kept aside", () => {
  const t = setup();
  const d = t.drawing;
  t.type("SYMBOL", "Wardrobe", "0,0", "");
  const w = all(d, "insert")[0];
  const sy = SY.symbolOfInsert(w, E.getBlock);
  assert.deepEqual(sy.params, { w: 1800, d: 600 });
  // as Properties › Width 2400 does
  d.transact("Symbol size", (tx) => { const id = SY.ensureSymbolBlock(tx, d.doc, E.newBlockId, sy.sym, { ...sy.params, w: 2400 }); tx.update({ ...w, block: id }); });
  const w2 = all(d, "insert")[0];
  assert.equal(d.doc.blocks[w2.block].name, "Wardrobe 2400x600");
  close(E.bbox(w2).maxX - E.bbox(w2).minX, 2400);
  d.undo();
  assert.equal(d.doc.blocks[all(d, "insert")[0].block].name, "Wardrobe 1800x600");
  // the file
  d.redo();
  const r = validateDocument(JSON.parse(JSON.stringify(d.doc)));
  assert.ok(r.ok); assert.equal(r.unreadableCount, 0);
  const i = Object.values(r.doc.entities)[0];
  assert.equal(r.doc.blocks[i.block].sym.w, 2400);
  const bad = JSON.parse(JSON.stringify(d.doc));
  bad.entities[i.id].plan = "section";
  assert.equal(validateDocument(bad).unreadableCount, 1);
});

test("SYMCOUNT: the symbols on the current level by size, and a table of them", () => {
  const t = setup();
  const d = t.drawing;
  t.type("SYMBOL", "Downlight", "0,0", "1000,0", "2000,0", "", "SYMBOL", "Downlight", "S", "150", "0,1000", "", "SYMBOL", "Switch (one way)", "0,2000", "");
  t.type("LEVEL", "N", "First", "3000", "3000", "SYMBOL", "Downlight", "S", "250", "0,0", "");
  t.type("SYMCOUNT", "");
  assert.match(t.text(), /Lighting: Downlight 250 × 1 \(1\)/, "on First: one downlight");
  t.type("LEVEL", "Ground", "SYMCOUNT", "T", "10000,0");
  assert.match(t.text(), /Lighting: Downlight 150 × 1, Downlight 250 × 3 \(4\)/);
  assert.match(t.text(), /Electrical: Switch \(one way\) 250 × 1 \(1\)/);
  const tb = all(d, "table")[0];
  assert.equal(tb.cells[0][0], "Symbols — Ground");
  assert.deepEqual(tb.cells[1], ["Category", "Symbol", "Number"]);
  assert.deepEqual(tb.cells.slice(2), [["Lighting", "Downlight 150", "1"], ["Lighting", "Downlight 250", "3"], ["Electrical", "Switch (one way) 250", "1"]]);
});

test("DXF: blocks named after the symbol, parts on layer 0, inserts on their layers; EXPLODE gives the parts on the layer", () => {
  const t = setup();
  const d = t.drawing;
  t.type("SYMBOL", "WC", "500,0", "", "SYMBOL", "Ceiling fan", "2000,2000", "");
  const dxf = documentToDxf(d.doc).text;
  assert.match(dxf, /\nBLOCK\r?\n(?:.*\r?\n)*?2\r?\nWC 400x650\r?\n/);
  assert.match(dxf, /\nINSERT\r?\n(?:.*\r?\n)*?8\r?\nFURNITURE\r?\n/);
  assert.match(dxf, /\n2\r?\nCeiling fan 1200\r?\n/);
  const wc = all(d, "insert")[0];
  t.sel([wc.id]);
  t.type("EXPLODE");
  const parts = all(d).filter((e) => e.type !== "insert");
  assert.ok(parts.length >= 3 && parts.every((k) => k.layer === layerId(d, "FURNITURE")), "on FURNITURE");
  assert.ok(parts.some((k) => k.type === "ellipse"), "the bowl is an ellipse");
});
