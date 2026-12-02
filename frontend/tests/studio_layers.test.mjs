// Mood Design Studio — AutoCAD's Layer Properties Manager and Text Style dialog, the rules underneath: colour names and
// numbers, filters / search / sort, New (a copy named LayerN), Delete (0, Defpoints, current, with objects refused),
// Rename (name rules, 0 keeps its name), Set Current, several layers at once, Freeze (hidden, not selectable, not plotted,
// never current), descriptions; DXF out and back; a text style used by a dimension style is in use. Values by hand.
import test from "node:test";
import assert from "node:assert/strict";
import * as LY from "../src/studio/core/layers.js";
import * as TS from "../src/studio/core/textstyle.js";
import * as DS from "../src/studio/core/dimstyles.js";
import { Drawing, createDocument, layerNameError, layerShown } from "../src/studio/core/document.js";
import { aciHex } from "../src/studio/io/acad.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";
import { readDxf } from "../src/studio/io/dxf/read.js";
import { dxfToDocument } from "../src/studio/io/dxfImport.js";

const fresh = () => new Drawing(createDocument());
const add = (d, layerName, e = {}) => { const l = d.layerByName(layerName); let id; d.transact("x", (tx) => { id = tx.add({ type: "line", a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, layer: l.id, ...e }).id; }); return id; };
const names = (rows) => rows.map((l) => l.name);

test("colours as AutoCAD names them, and as typed in Select Color", () => {
  assert.equal(LY.colorLabel(aciHex(1)), "red");
  assert.equal(LY.colorLabel("#000000"), "white", "colour 7 is kept black (it prints black), named white");
  assert.equal(LY.colorLabel(aciHex(8)), "8");
  assert.equal(LY.colorLabel(aciHex(253)), "253");
  assert.equal(LY.colorLabel("#ff8001"), "255,128,1", "a true colour as r,g,b");
  assert.equal(LY.parseColor("Red"), aciHex(1));
  assert.equal(LY.parseColor("8"), aciHex(8));
  assert.equal(LY.parseColor("255, 128, 1"), "#ff8001");
  assert.equal(LY.parseColor("#AABBCC"), "#aabbcc");
  for (const bad of ["0", "256", "pink", "300,0,0", ""]) assert.equal(LY.parseColor(bad), null, bad);
});

test("AutoCAD's layer name rules", () => {
  assert.equal(layerNameError("WALL-2 (new)"), null);
  for (const bad of ["a<b", "a>b", "a/b", "a\\b", "a\"b", "a:b", "a;b", "a?b", "a*b", "a|b", "a,b", "a=b", "a`b", "", "  "]) assert.ok(layerNameError(bad), JSON.stringify(bad));
  assert.ok(layerNameError("x".repeat(256)));
});

test("filters (All, All Used Layers, Invert), search with wildcards, sort by a column (0 first by name)", () => {
  const d = fresh();
  add(d, "WALL"); add(d, "DOOR");
  const all = LY.layerRows(d.doc);
  assert.equal(all.length, 15);
  assert.equal(all[0].name, "0", "0 comes first");
  assert.deepEqual(names(LY.layerRows(d.doc, { filter: "used" })), ["0", "DOOR", "WALL"], "used: objects on it, or current (0)");
  assert.equal(LY.layerRows(d.doc, { filter: "used", invert: true }).length, 12);
  assert.deepEqual(names(LY.layerRows(d.doc, { search: "wa" })), ["WALL"], "plain text: contains");
  assert.deepEqual(names(LY.layerRows(d.doc, { search: "*ING" })), ["CEILING", "FLOORING", "PLUMBING"], "wildcards over the whole name");
  assert.deepEqual(names(LY.layerRows(d.doc, { search: "D??R" })), ["DOOR"]);
  const byName = names(LY.layerRows(d.doc, { sort: { key: "name", desc: false } }));
  assert.deepEqual(byName.slice(0, 4), ["0", "CEILING", "DIM", "DOOR"]);
  const lw = LY.layerRows(d.doc, { sort: { key: "status", desc: false } });
  assert.equal(lw[0].name, "0", "status: current first, then layers with objects");
  assert.deepEqual(names(lw.slice(1, 3)), ["DOOR", "WALL"]);
  assert.deepEqual(LY.matchLayerName("A.B", "a.b"), true);
  assert.deepEqual(LY.matchLayerName("AXB", "A.B"), false, "a dot is a dot");
});

test("New Layer copies the selected layer as LayerN; Rename by AutoCAD's rules; Set Current; one undo each", () => {
  const d = fresh();
  const door = d.layerByName("DOOR");
  const id = LY.addLayer(d, door.id);
  const l = d.layer(id);
  assert.equal(l.name, "Layer1");
  assert.equal(l.color, door.color); assert.equal(l.linetype, door.linetype); assert.equal(l.lineweight, door.lineweight);
  assert.equal(d.layer(LY.addLayer(d, door.id)).name, "Layer2");
  LY.renameLayer(d, id, "  DOOR-NEW ");
  assert.equal(d.layer(id).name, "DOOR-NEW");
  assert.throws(() => LY.renameLayer(d, id, "door"), /already exists/);
  assert.throws(() => LY.renameLayer(d, id, "a/b"), /cannot contain/);
  assert.throws(() => LY.renameLayer(d, d.layerByName("0").id, "zero"), /Layer 0 cannot be renamed/);
  LY.setCurrentLayer(d, id);
  assert.equal(d.doc.currentLayer, id);
  d.undo();
  assert.equal(d.doc.currentLayer, d.layerByName("0").id, "one Ctrl+Z: the current layer back");
  d.undo();
  assert.equal(d.layer(id).name, "Layer1", "one Ctrl+Z: the old name back");
});

test("Delete Layer: what can go goes (one undo); 0, Defpoints, current and layers with objects (in blocks too) stay, with the reason", () => {
  const d = fresh();
  add(d, "WALL");
  d.transact("x", (tx) => tx.addLayer({ id: "LD", name: "Defpoints", color: "#000000", linetype: "continuous", lineweight: 0.25, visible: true, locked: false, plot: false }));
  d.transact("b", (tx) => tx.set("blocks.B1", { id: "B1", name: "B1", base: { x: 0, y: 0 }, ents: [{ id: "b1", type: "line", a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, layer: d.layerByName("HATCH").id }] }));
  const ids = ["0", "WALL", "Defpoints", "HATCH", "DOOR", "WINDOW"].map((n) => d.layerByName(n).id);
  const r = LY.deleteLayers(d, ids);
  assert.deepEqual(r.deleted, ["DOOR", "WINDOW"]);
  assert.deepEqual(r.kept.map((k) => k.name), ["0", "WALL", "Defpoints", "HATCH"]);
  assert.match(r.kept[1].why, /1 object/); assert.match(r.kept[3].why, /1 object/, "a layer used inside a block stays");
  assert.ok(!d.layerByName("DOOR") && !d.layerByName("WINDOW"));
  d.undo();
  assert.ok(d.layerByName("DOOR") && d.layerByName("WINDOW"), "one Ctrl+Z brings both back");
});

test("several layers at once; Freeze hides like Off, cannot select or plot, and the current layer is never frozen", () => {
  const d = fresh();
  const w = add(d, "WALL"), f = add(d, "FURNITURE");
  const ids = ["WALL", "FURNITURE", "0"].map((n) => d.layerByName(n).id);
  const r = LY.setLayerProps(d, ids, { frozen: true });
  assert.equal(r.changed, 2);
  assert.deepEqual(r.skipped.map((s) => s.name), ["0"], "the current layer is skipped");
  assert.ok(!layerShown(d.layerByName("WALL")) && layerShown(d.layerByName("0")));
  assert.deepEqual([...d.visible()].map((e) => e.id), [], "frozen layers' objects are not drawn");
  assert.ok(!d.isEditable(d.get(w)), "…nor selectable");
  assert.throws(() => LY.setCurrentLayer(d, d.layerByName("WALL").id), /frozen layer current/);
  assert.throws(() => d.transact("x", (tx) => tx.set("currentLayer", d.layerByName("WALL").id)), /frozen layer current/, "no way round it");
  assert.throws(() => d.transact("x", (tx) => tx.updateLayer({ ...d.layerByName("0"), frozen: true })), /Cannot freeze the current layer/);
  LY.setLayerProps(d, [d.layerByName("WALL").id], { frozen: false });
  assert.deepEqual([...d.visible()].map((e) => e.id), [w], "thawed: shown again");
  assert.equal(d.layerByName("WALL").frozen, undefined, "thawed leaves no flag behind");
  LY.setLayerProps(d, ids, { color: aciHex(3), lineweight: 0.5, linetype: "dashed" });
  for (const n of ["WALL", "FURNITURE", "0"]) { const l = d.layerByName(n); assert.equal(l.color, aciHex(3)); assert.equal(l.lineweight, 0.5); assert.equal(l.linetype, "dashed"); }
  d.undo();
  assert.notEqual(d.layerByName("WALL").color, aciHex(3), "one Ctrl+Z for the three");
  LY.setLayerProps(d, [d.layerByName("WALL").id], { desc: "Walls, 230 mm brick" });
  assert.equal(d.layerByName("WALL").desc, "Walls, 230 mm brick");
  LY.setLayerProps(d, [d.layerByName("WALL").id], { desc: "" });
  assert.equal(d.layerByName("WALL").desc, undefined);
  void f;
});

test("DXF: Freeze is flag 1, the description AutoCAD's AcAecLayerStandard data; both come back (frozen is no longer read as off)", () => {
  const d = fresh();
  add(d, "WALL"); add(d, "DOOR");
  LY.setLayerProps(d, [d.layerByName("DOOR").id], { frozen: true, desc: "Doors – shutters" });
  LY.setLayerProps(d, [d.layerByName("WALL").id], { visible: false });
  const dxf = documentToDxf(d.doc).text;
  assert.match(dxf, /\n2\r?\nDOOR\r?\n70\r?\n1\r?\n/, "DOOR: flag 1 (frozen)");
  assert.match(dxf, /\n1001\r?\nAcAecLayerStandard\r?\n1000\r?\n\r?\n1000\r?\nDoors \\U\+2013 shutters\r?\n/);
  assert.match(dxf, /AcDbRegAppTableRecord\r?\n2\r?\nAcAecLayerStandard\r?\n/, "its application is registered");
  const back = dxfToDocument(readDxf(dxf)).doc;
  const door = back.layers.find((l) => l.name === "DOOR"), wall = back.layers.find((l) => l.name === "WALL");
  assert.equal(door.frozen, true); assert.equal(door.visible, true, "frozen, but on");
  assert.equal(door.desc, "Doors – shutters");
  assert.equal(wall.visible, false); assert.equal(wall.frozen, undefined);
  // without descriptions, only ACAD is registered (the file is as before)
  const plain = documentToDxf(fresh().doc).text;
  assert.ok(!plain.includes("AcAecLayerStandard"));
});

test("a frozen layer 0 in a file: another layer is made current, as AutoCAD would never have it", () => {
  const d = fresh();
  add(d, "WALL");
  LY.setCurrentLayer(d, d.layerByName("WALL").id);
  LY.setLayerProps(d, [d.layerByName("0").id], { frozen: true });
  const back = dxfToDocument(readDxf(documentToDxf(d.doc).text)).doc;
  const cur = back.layers.find((l) => l.id === back.currentLayer);
  assert.ok(cur && !cur.frozen, cur?.name);
});

test("text styles: one that a dimension style writes in is in use (not deleted) and follows a rename", () => {
  const d = fresh();
  assert.equal(TS.saveTextStyle(d, null, { ...TS.STANDARD, name: "DimText", font: "Arial Narrow" }), null);
  DS.createStyle(d, "ARCH", "Standard", { textStyle: "DimText", textHeight: 100 });
  assert.equal(TS.styleUse(d.doc, "DimText").settings, 1);
  assert.match(TS.deleteTextStyle(d, "DimText"), /in use/);
  assert.equal(TS.saveTextStyle(d, "DimText", { ...TS.styleOf(d.doc.textStyles, "DimText"), name: "DIM-TXT" }), null);
  assert.equal(DS.findStyle(d.doc, "ARCH").textStyle, "DIM-TXT", "the dimension style follows the rename");
});
