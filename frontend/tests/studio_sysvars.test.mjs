// Mood Design Studio — system variables (spec §24): the registry, SETVAR, typing a variable's name, and what each working
// variable changes (new objects, dimensions, text, units, DXF). Expected values are worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import { formatDimValue, validDimFormat } from "../src/studio/core/dimformat.js";
import { formatLength } from "../src/studio/core/units.js";
import { SCOPES, SPEC_24, SYSVARS, effectiveDimFormat, getVar, isSysvar, listVars, setVar } from "../src/studio/core/sysvars.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";
import { readDxf } from "../src/studio/io/dxf/read.js";
import { dxfToDocument } from "../src/studio/io/dxfImport.js";

// the 55 names of spec §24, in its order
const SPEC = {
  Precision: "OSMODE SNAPMODE SNAPUNIT GRIDMODE GRIDUNIT ORTHOMODE POLARMODE POLARANG AUTOSNAP DYNMODE DYNPROMPT",
  Units: "LUNITS LUPREC AUNITS AUPREC INSUNITS ANGBASE ANGDIR MEASUREMENT",
  Properties: "CLAYER CECOLOR CELTYPE CELTSCALE CELWEIGHT LTSCALE PSLTSCALE MSLTSCALE LWDISPLAY",
  Selection: "PICKBOX PICKFIRST PICKADD PICKAUTO GRIPS GRIPSIZE SELECTIONCYCLING APERTURE CURSORSIZE",
  Dimensions: "DIMSTYLE DIMSCALE DIMTXT DIMASZ DIMDEC DIMZIN DIMLFAC DIMEXE DIMEXO DIMRND DIMASSOC",
  Text: "TEXTSIZE TEXTSTYLE CANNOSCALE",
  Files: "SAVETIME ISAVEPERCENT FILEDIA INSBASE",
};

function setup({ readOnly = false } = {}) {
  const drawing = new Drawing(createDocument());
  let prefs = { osnapOn: true, osnap: { endpoint: true, midpoint: true, center: true, node: true, quadrant: true, intersection: true, insertion: true, perpendicular: false, tangent: false, nearest: false }, polar: false, ortho: false, otrack: false, grid: true, snap: false, polarInc: 45, cursorSize: 100 };
  let selection = [];
  const log = [];
  const env = { prefs: () => prefs, setPref: (k, v) => { prefs = { ...prefs, [k]: v }; }, drawing, readOnly };
  const eng = new CommandEngine({
    drawing, units: () => drawing.doc.settings.units,
    view: { pickTolerance: () => 2, pickPx: () => 6, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; },
    clipboard: { get: () => [], base: () => null, set() {} }, host: () => {}, onLog: (l) => log.push(l), sysvars: () => env,
  });
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const ents = () => drawing.doc.order.map((id) => drawing.get(id));
  return { drawing, env, eng, type, log, ents, prefs: () => prefs };
}

test("the registry holds the 55 variables of §24 (and the 16 that came with points, wipeouts, groups, PEDIT, SELECTSIMILAR, tolerances, alternate units and 3D solids), each typed, scoped and explained", () => {
  const names = Object.values(SPEC).join(" ").split(" ");
  assert.equal(names.length, 55);
  assert.deepEqual(SYSVARS.filter((v) => SPEC_24.has(v.name)).map((v) => v.name).sort(), [...names].sort());
  assert.deepEqual([...SPEC_24].sort(), [...names].sort());
  assert.deepEqual(SYSVARS.filter((v) => !SPEC_24.has(v.name)).map((v) => v.name), ["PICKSTYLE", "SELECTSIMILARMODE",
    "DIMTOL", "DIMLIM", "DIMTP", "DIMTM", "DIMTDEC", "DIMTFAC", "DIMALT", "DIMALTF", "DIMALTD", "PEDITACCEPT", "PDMODE", "PDSIZE", "WIPEOUTFRAME", "DELOBJ"]);
  for (const [group, list] of Object.entries(SPEC)) for (const n of list.split(" ")) assert.equal(SYSVARS.find((v) => v.name === n).group, group, n);
  for (const v of SYSVARS) {
    assert.ok(["working", "fixed", "readonly"].includes(v.status), v.name);
    assert.ok(v.status === "working" ? SCOPES[v.scope] : true, `${v.name} scope`);
    assert.ok(v.type && v.desc && v.def !== undefined, `${v.name} has type, description, default`);
    if (v.status === "working") assert.ok(v.parse && v.set && v.effect && v.range, `${v.name} can be parsed, set and explained`);
    else assert.ok(v.why, `${v.name} says why it is ${v.status}`);
  }
  const working = SYSVARS.filter((v) => v.status === "working").length;
  assert.equal(working, 51);                                       // 50 + DELOBJ (8e)
  assert.equal(SYSVARS.filter((v) => SPEC_24.has(v.name) && v.status === "working").length, 35, "35 of the §24 variables work");
  assert.equal(SYSVARS.filter((v) => v.status === "fixed").length, 19);
  assert.equal(SYSVARS.filter((v) => v.status === "readonly").length, 1);
});

test("every variable can be read on a new drawing, and its default is what a new drawing has", () => {
  const { env } = setup();
  for (const v of SYSVARS) {
    const g = getVar(env, v.name);
    assert.ok(g.ok, v.name);
    if (["working", "fixed"].includes(v.status) && v.type !== "point") assert.equal(String(g.value), String(v.def), `${v.name} default`);
  }
  assert.equal(getVar(env, "osmode").value, 127);   // names are not case-sensitive
  assert.equal(getVar(env, "OSMODE").text, "127 (END, MID, CEN, NOD, QUA, INT, INS)");
});

test("OSMODE: AutoCAD codes and names; snaps the Studio lacks are refused by name, with the value without them", () => {
  const { env, prefs } = setup();
  let r = setVar(env, "OSMODE", "4133");
  assert.equal(r.ok, false);
  assert.match(r.error, /EXT 4096 \(Extension\)/);
  assert.match(r.error, /Use 37/);
  assert.equal(getVar(env, "OSMODE").value, 127, "nothing changed");
  r = setVar(env, "OSMODE", "37");
  assert.equal(r.ok, true);
  assert.deepEqual(Object.entries(prefs().osnap).filter(([, on]) => on).map(([k]) => k), ["endpoint", "center", "intersection"]);
  assert.equal(setVar(env, "OSMODE", "end,mid").ok, true);
  assert.equal(getVar(env, "OSMODE").value, 3);
  assert.equal(setVar(env, "OSMODE", String(3 + 16384)).ok, true);
  assert.equal(prefs().osnapOn, false, "+16384 turns object snap off (F3)");
  assert.equal(setVar(env, "OSMODE", "3").ok, true);
  assert.equal(prefs().osnapOn, true);
  assert.equal(setVar(env, "OSMODE", "END,FOO").ok, false);
  assert.equal(setVar(env, "OSMODE", "40000").ok, false);
});

test("AUTOSNAP: bit 8 = polar tracking, 16 = object snap tracking; the magnet and hiding markers are refused", () => {
  const { env, prefs } = setup();
  assert.equal(getVar(env, "AUTOSNAP").value, 35);
  assert.match(setVar(env, "AUTOSNAP", "63").error, /magnet \(4\).*Use 59/);
  assert.match(setVar(env, "AUTOSNAP", "24").error, /always on.*Use 59/);
  assert.equal(setVar(env, "AUTOSNAP", "59").ok, true);
  assert.equal(prefs().polar && prefs().otrack, true);
  assert.equal(setVar(env, "AUTOSNAP", "51").ok, true);
  assert.equal(prefs().polar, false);
  assert.equal(prefs().otrack, true);
});

test("on / off and pixel variables: SNAPMODE, GRIDMODE, ORTHOMODE, LWDISPLAY, GRIPS, PICKBOX, APERTURE, GRIPSIZE, CURSORSIZE, POLARANG", () => {
  const { env, prefs } = setup();
  for (const [n, k] of [["SNAPMODE", "snap"], ["ORTHOMODE", "ortho"], ["LWDISPLAY", "lwt"]]) {
    assert.equal(setVar(env, n, "on").ok, true, n); assert.equal(prefs()[k], true, n);
    assert.equal(setVar(env, n, "0").ok, true, n); assert.equal(prefs()[k], false, n);
  }
  assert.equal(setVar(env, "GRIDMODE", "0").ok, true); assert.equal(prefs().grid, false);
  assert.equal(setVar(env, "GRIPS", "0").ok, true); assert.equal(prefs().grips, false);
  assert.match(setVar(env, "GRIPS", "2").error, /not built/);
  assert.equal(setVar(env, "SNAPMODE", "maybe").ok, false);
  assert.equal(setVar(env, "PICKBOX", "10").ok, true); assert.equal(prefs().pickbox, 10);
  assert.equal(setVar(env, "PICKBOX", "0").ok, false);
  assert.equal(setVar(env, "PICKBOX", "4.5").ok, false, "whole pixels only");
  assert.equal(setVar(env, "APERTURE", "20").ok, true); assert.equal(prefs().aperture, 20);
  assert.equal(setVar(env, "GRIPSIZE", "6").ok, true); assert.equal(prefs().gripSize, 6);
  assert.equal(setVar(env, "GRIPSIZE", "21").ok, false);
  assert.equal(setVar(env, "CURSORSIZE", "5").ok, true); assert.equal(prefs().cursorSize, 5);
  assert.equal(setVar(env, "CURSORSIZE", "101").ok, false);
  assert.equal(setVar(env, "POLARANG", "22.5").ok, true); assert.equal(prefs().polarInc, 22.5);
  assert.equal(setVar(env, "POLARANG", "7").ok, true, "any angle, not only the list in the dialog");
  assert.equal(setVar(env, "POLARANG", "0").ok, false);
  assert.equal(setVar(env, "POLARANG", "200").ok, false);
});

test("drawing variables are one undo step each; a value that does not change makes no undo step", () => {
  const { env, drawing } = setup();
  assert.equal(setVar(env, "GRIDUNIT", "2.5m").ok, true);
  assert.equal(drawing.doc.settings.grid, 2500, "a length with a unit");
  assert.equal(drawing.undoStack.at(-1).label, "SETVAR GRIDUNIT");
  const n = drawing.undoStack.length;
  assert.equal(setVar(env, "GRIDUNIT", "2500").unchanged, true);
  assert.equal(drawing.undoStack.length, n);
  drawing.undo();
  assert.equal(drawing.doc.settings.grid, 100);
  assert.equal(setVar(env, "GRIDUNIT", "0").ok, false);
  assert.equal(setVar(env, "SNAPUNIT", "25").ok, true);
  assert.equal(drawing.doc.settings.snapUnit, 25);
  assert.match(setVar(env, "SNAPUNIT", "10,20").error, /Different X and Y/);
  assert.equal(setVar(env, "SNAPUNIT", "30,30").ok, true);
  assert.equal(getVar(env, "SNAPUNIT").value, 30);
});

test("units: LUNITS 2 / 4, LUPREC (decimal places or the fraction), AUPREC; other formats refused", () => {
  const { env, drawing } = setup();
  assert.equal(setVar(env, "LUPREC", "3").ok, true);
  assert.equal(drawing.doc.settings.units.precision, 3);
  assert.equal(setVar(env, "LUPREC", "9").ok, false);
  assert.match(setVar(env, "LUNITS", "5").error, /Fractional units are not available/);
  assert.equal(setVar(env, "LUNITS", "4").ok, true);
  assert.equal(drawing.doc.settings.units.format, "ftin");
  assert.equal(getVar(env, "LUPREC").value, 4, "1/16\" = 2^4");
  assert.equal(setVar(env, "LUPREC", "5").ok, true);
  assert.equal(drawing.doc.settings.units.fraction, 32);
  assert.equal(setVar(env, "LUPREC", "7").ok, false, "1/128\" is not available");
  assert.equal(setVar(env, "LUNITS", "2").ok, true);
  assert.equal(drawing.doc.settings.units.format, "in", "architectural → decimal inches");
  assert.equal(setVar(env, "AUPREC", "0").ok, true);
  assert.equal(drawing.doc.settings.units.anglePrecision, 0);
});

test("fixed and read-only variables accept only the supported value, and say why", () => {
  const { env, drawing } = setup();
  const n = drawing.undoStack.length;
  assert.equal(setVar(env, "INSUNITS", "4").ok, true);
  const r = setVar(env, "INSUNITS", "1");
  assert.equal(r.ok, false);
  assert.match(r.error, /millimetres/);
  assert.match(setVar(env, "LTSCALE", "10").error, /fixed size/);
  assert.match(setVar(env, "DYNMODE", "3").error, /not built/);
  assert.equal(setVar(env, "CANNOSCALE", "1:1").ok, true);
  assert.equal(setVar(env, "CANNOSCALE", "1:50").ok, false);
  assert.match(setVar(env, "DIMSTYLE", "Office").error, /read-only/);
  assert.equal(drawing.undoStack.length, n, "nothing recorded");
  assert.match(setVar(env, "FOO", "1").error, /Unknown variable name "FOO"/);
  assert.match(setVar(env, "GRIDUNIT", "").error, /Give a value/);
});

test("CLAYER, CECOLOR, CELTYPE, CELWEIGHT: new objects get them; copies keep their own; BYLAYER clears", () => {
  const { env, drawing, type, ents } = setup();
  assert.equal(setVar(env, "CLAYER", "wall").ok, true);
  assert.equal(drawing.currentLayer.name, "WALL");
  assert.match(setVar(env, "CLAYER", "NOPE").error, /no layer "NOPE"/);
  assert.equal(setVar(env, "CECOLOR", "1").ok, true);
  assert.equal(drawing.doc.settings.cecolor, "#ff0000");
  assert.equal(setVar(env, "CELTYPE", "Dashed").ok, true);
  assert.equal(setVar(env, "CELWEIGHT", "25").ok, true, "AutoCAD's hundredths of a millimetre");
  assert.equal(getVar(env, "CELWEIGHT").text, "0.25 mm");
  type("LINE", "0,0", "1000,0", "");
  const line = ents()[0];
  assert.deepEqual([line.layer, line.color, line.linetype, line.lineweight], [drawing.layerByName("WALL").id, "#ff0000", "dashed", 0.25]);
  // a copy keeps the original's properties even after the current ones change
  assert.equal(setVar(env, "CECOLOR", "bylayer").ok, true);
  assert.equal(drawing.doc.settings.cecolor, null);
  type("COPY", "ALL", "", "", "0,0", "0,500", "");
  assert.equal(ents()[1].color, "#ff0000");
  type("CIRCLE", "0,0", "100");
  assert.equal(ents().at(-1).color, null, "BYLAYER again");
  assert.equal(ents().at(-1).linetype, "dashed", "CELTYPE still set");
  assert.equal(setVar(env, "CECOLOR", "255,128,0").ok, true);
  assert.equal(drawing.doc.settings.cecolor, "#ff8000");
  assert.equal(setVar(env, "CECOLOR", "#00FF00").ok, true);
  assert.equal(setVar(env, "CECOLOR", "white").ok, true);
  assert.equal(drawing.doc.settings.cecolor, "#000000", "7 is stored as black (prints on white paper)");
  assert.match(setVar(env, "CECOLOR", "BYBLOCK").error, /BYBLOCK is not available/);
  assert.equal(setVar(env, "CECOLOR", "256").ok, false);
  assert.match(setVar(env, "CELTYPE", "zigzag").error, /no linetype "zigzag"/);
  assert.equal(setVar(env, "CELWEIGHT", "0.3").ok, true);
  assert.equal(setVar(env, "CELWEIGHT", "0.33").ok, false);
  assert.match(setVar(env, "CELWEIGHT", "-2").error, /BYBLOCK and DEFAULT/);
  assert.equal(setVar(env, "CELWEIGHT", "-1").ok, true);
  assert.equal(drawing.doc.settings.celweight, null);
});

test("dimension variables: DIMSCALE × DIMTXT / DIMASZ / DIMEXE / DIMEXO on new dimensions", () => {
  const { env, type, ents } = setup();
  for (const [n, v] of [["DIMTXT", "2.5"], ["DIMASZ", "2"], ["DIMEXE", "1.25"], ["DIMEXO", "0.625"], ["DIMSCALE", "50"]]) assert.equal(setVar(env, n, v).ok, true, n);
  type("DIMLINEAR", "0,0", "2000,0", "1000,500");
  const d = ents()[0];
  assert.deepEqual([d.h, d.as, d.exe, d.exo], [125, 100, 62.5, 31.25]);
  const g = E.dimGeometry(d);
  // the first extension line starts 31.25 above the measured point and ends 62.5 past the dimension line (y = 500)
  const ext = g.segments.slice(0, g.lineCount).find(([a, b]) => Math.abs(a.x) < 1e-9 && Math.abs(b.x) < 1e-9);
  assert.ok(ext, "a vertical extension line at x = 0");
  assert.deepEqual([Math.min(ext[0].y, ext[1].y), Math.max(ext[0].y, ext[1].y)], [31.25, 562.5]);
  assert.equal(setVar(env, "DIMEXO", "AUTO").ok, true);
  assert.equal(getVar(env, "DIMEXO").text, "AUTO (a quarter of the text height)");
  assert.match(setVar(env, "DIMSCALE", "0").error, /paper viewport/);
  assert.equal(setVar(env, "DIMTXT", "0").ok, true, "0 = automatic");
  assert.equal(getVar(env, "DIMTXT").text, "0 (automatic)");
});

test("dimension value variables: DIMLFAC, DIMDEC, DIMZIN, DIMRND; DIMASSOC 1 makes dimensions that stay put", () => {
  const { env, type, ents, drawing } = setup();
  assert.equal(getVar(env, "DIMZIN").value, 8, "dimensions following mm units drop trailing zeros");
  assert.equal(setVar(env, "DIMLFAC", "2").ok, true);
  type("DIMLINEAR", "0,0", "1234.5,0", "600,300");
  assert.equal(E.dimGeometry(ents()[0], drawing.doc.settings.units).measure, "2469", "1234.5 × 2 = 2469 (2 places, zeros dropped)");
  assert.equal(setVar(env, "DIMDEC", "1").ok, true);
  assert.equal(setVar(env, "DIMZIN", "0").ok, true);
  type("DIMLINEAR", "0,0", "1000,0", "500,300");
  assert.equal(E.dimGeometry(ents()[1]).measure, "2000.0");
  assert.match(setVar(env, "DIMZIN", "4").error, /Leading-zero suppression/);
  assert.equal(setVar(env, "DIMLFAC", "1").ok, true);
  assert.equal(setVar(env, "DIMRND", "5").ok, true);
  type("DIMLINEAR", "0,0", "1002.4,0", "500,300");
  assert.equal(E.dimGeometry(ents()[2]).measure, "1000.0", "rounded to 5 mm");
  assert.equal(getVar(env, "DIMRND").value, 5);
  // associative (2): a dimension picked with snaps follows; with 1 it does not record what it measured
  assert.equal(getVar(env, "DIMASSOC").value, 2);
  assert.match(setVar(env, "DIMASSOC", "0").error, /Exploded/);
  assert.equal(setVar(env, "DIMASSOC", "1").ok, true);
  assert.equal(drawing.doc.settings.dimAssoc, 1);
  assert.equal(setVar(env, "DIMASSOC", "2").ok, true);
  assert.ok(drawing.doc.settings.dimAssoc == null);
});

test("feet-inch dimensions: DIMDEC is the fraction, DIMZIN 1 / 3 writes or drops 0'", () => {
  const { env } = setup();
  assert.equal(setVar(env, "LUNITS", "4").ok, true);
  assert.equal(getVar(env, "DIMDEC").value, 4);
  assert.equal(getVar(env, "DIMZIN").value, 1);
  assert.equal(setVar(env, "DIMZIN", "3").ok, true);
  assert.equal(setVar(env, "DIMDEC", "1").ok, true);
  const f = effectiveDimFormat(env.drawing.doc).fmt;
  assert.deepEqual([f.kind, f.den, f.zeroFt], ["arch", 2, false]);
  assert.equal(formatDimValue(152.4, f), "6\"");
  assert.equal(setVar(env, "DIMZIN", "0").ok, false);
});

test("the format that follows the drawing units writes exactly what dimensions wrote before (no change until a variable is set)", () => {
  for (const [format, precision] of [["mm", 0], ["mm", 2], ["cm", 1], ["m", 3], ["in", 2], ["ft", 2]]) {
    const units = { format, precision, fraction: 16, anglePrecision: 2 };
    const { fmt } = effectiveDimFormat({ settings: { units } });
    for (const mm of [0, 1, 12.5, 1234.567, 2590.8, 30480]) assert.equal(formatDimValue(mm, fmt), E.dimText(mm, units), `${format}/${precision} ${mm}`);
  }
  const units = { format: "ftin", precision: 2, fraction: 16 };
  const { fmt } = effectiveDimFormat({ settings: { units } });
  for (const mm of [2590.8, 3048, 2603.5]) assert.equal(formatDimValue(mm, fmt), E.dimText(mm, units), `ftin ${mm}`);
});

test("DIMLFAC in the number format: validated, multiplies lengths", () => {
  assert.equal(validDimFormat({ kind: "dec", unit: "mm", prec: 0, lfac: 0 }), false);
  assert.equal(validDimFormat({ kind: "dec", unit: "mm", prec: 0, lfac: -1 }), false);
  assert.equal(validDimFormat({ kind: "dec", unit: "mm", prec: 0, lfac: 0.5 }), true);
  assert.equal(formatDimValue(1000, { kind: "dec", unit: "mm", prec: 0, lfac: 0.5 }), "500");
});

test("TEXTSIZE: TEXT offers it, a typed height becomes it in the same undo step; a style's fixed height leaves it alone", () => {
  const { env, type, ents, drawing } = setup();
  assert.equal(setVar(env, "TEXTSIZE", "250").ok, true);
  type("TEXT", "0,0", "", "0", "HALL", "");
  assert.equal(ents()[0].h, 250, "Enter at the height prompt takes TEXTSIZE");
  type("TEXT", "0,1000", "300", "0", "BED", "");
  assert.equal(drawing.doc.settings.textSize, 300);
  drawing.undo();
  assert.equal(drawing.doc.settings.textSize, 250, "undoing the text undoes the size with it");
  assert.equal(ents().length, 1);
  type("MTEXT", "0,3000", "H", "180", "2000,2000", "NOTE", "");
  assert.equal(drawing.doc.settings.textSize, 180);
  assert.equal(setVar(env, "TEXTSIZE", "0").ok, false);
  assert.match(setVar(env, "TEXTSTYLE", "Missing").error, /no text style/);
  assert.equal(setVar(env, "TEXTSTYLE", "standard").ok, true);
});

test("SAVETIME and INSBASE; INSBASE goes to DXF ($INSBASE) and comes back on import", () => {
  const { env, prefs, drawing } = setup();
  assert.match(setVar(env, "SAVETIME", "0").error, /cannot be turned off/);
  assert.equal(setVar(env, "SAVETIME", "2").ok, true);
  assert.equal(prefs().saveTime, 2);
  assert.equal(getVar(env, "SAVETIME").text, "2 (2 minutes)");
  assert.equal(setVar(env, "SAVETIME", "61").ok, false);
  assert.equal(setVar(env, "INSBASE", "100,200").ok, true);
  assert.deepEqual(drawing.doc.settings.insBase, { x: 100, y: 200 });
  assert.equal(setVar(env, "INSBASE", "100").ok, false);
  drawing.transact("line", (tx) => tx.add({ type: "line", a: { x: 0, y: 0 }, b: { x: 1000, y: 0 } }));
  const { text } = documentToDxf(drawing.doc, { unit: "mm" });
  assert.match(text, /\$INSBASE\r\n10\r\n100\.0\r\n20\r\n200\.0\r\n/);
  const back = dxfToDocument(readDxf(text)).doc;
  assert.deepEqual(back.settings.insBase, { x: 100, y: 200 });
});

test("DXF: a dimension with DIMLFAC writes its scaled value as text (AutoCAD would re-measure without the factor)", () => {
  const { env, type, drawing } = setup();
  setVar(env, "DIMLFAC", "2");
  type("DIMLINEAR", "0,0", "1000,0", "500,300");
  const { text } = documentToDxf(drawing.doc, { unit: "mm" });
  assert.match(text, /AcDbDimension\r\n2\r\n\*D1[\s\S]*?\r\n70\r\n32\r\n1\r\n2000\r\n3\r\nStandard\r\n42\r\n1000\.0\r\n/, "group 1 holds 2000 while group 42 (measured) stays 1000");
});

test("read-only revision: your own settings change, drawing settings are refused", () => {
  const { env, drawing } = setup({ readOnly: true });
  assert.equal(setVar(env, "GRIDMODE", "0").ok, true);
  assert.match(setVar(env, "GRIDUNIT", "500").error, /read-only revision/);
  assert.equal(drawing.doc.settings.grid, 100);
  const nd = listVars({ prefs: () => ({}), setPref() {}, drawing: null }, "GRID*");
  assert.deepEqual(nd.map((r) => [r.name, r.text]), [["GRIDMODE", "0"], ["GRIDUNIT", "(no drawing open)"]]);
});

test("SETVAR on the command line: name then value, ? lists, a refused value asks again, Enter keeps the value", () => {
  const { eng, type, log, drawing, prefs } = setup();
  type("SETVAR", "LUPREC", "12");
  assert.ok(eng.active, "still asking after a refused value");
  assert.match(log.at(-1), /LUPREC: Give a whole number from 0 to 8/);
  type("1");
  assert.equal(eng.active, false);
  assert.equal(drawing.doc.settings.units.precision, 1);
  type("SETVAR", "", "");                            // Enter: the last variable again; Enter keeps its value
  assert.equal(eng.active, false);
  assert.equal(drawing.doc.settings.units.precision, 1);
  const n = log.length;
  type("SETVAR", "?", "DIM*");
  const listed = log.slice(n).filter((l) => /^DIM/.test(l));
  assert.equal(listed.length, 20);
  assert.ok(listed.some((l) => /^DIMSTYLE\s+Standard\s+\(read only\)$/.test(l)));
  assert.match(log.at(-1), /20 variables/);
  type("SETVAR", "PSLTSCALE", "0");
  assert.match(log.at(-1), /PSLTSCALE can only be 1/);
  type("");
  assert.equal(eng.active, false);
  type("SETVAR", "NOTAVAR");
  assert.match(log.at(-1), /Unknown variable name "NOTAVAR"/);
  type("SETVAR", "ORTHOMODE", "1");
  assert.equal(prefs().ortho, true);
});

test("typing a variable's name runs SETVAR for it; Enter repeats it; commands win over variables", () => {
  const { eng, type, log, drawing } = setup();
  assert.ok(isSysvar("gridunit"));
  type("GRIDUNIT");
  assert.equal(log.at(-1), "Command: GRIDUNIT");
  assert.match(eng.prompt, /Enter new value for GRIDUNIT <100\.00 mm>:/);
  type("300");
  assert.equal(drawing.doc.settings.grid, 300);
  type("");                                          // Enter on an empty line repeats GRIDUNIT
  assert.match(eng.prompt, /Enter new value for GRIDUNIT <300\.00 mm>:/);
  type("");
  assert.equal(eng.active, false);
  const hosts = [];
  eng.host.host = (n) => hosts.push(n);
  type("DIMSTYLE");
  assert.deepEqual(hosts, ["DIMSTYLE"], "DIMSTYLE is the command (the dialog), as in AutoCAD");
  type("DIMSTYLE".toLowerCase());
  assert.equal(hosts.length, 2);
});

test("values shown use the drawing's units", () => {
  const { env } = setup();
  setVar(env, "LUNITS", "4");
  assert.equal(getVar(env, "GRIDUNIT").text, formatLength(100, env.drawing.doc.settings.units));
  assert.match(getVar(env, "GRIDUNIT").text, /'/);
  assert.equal(setVar(env, "GRIDUNIT", "1'").ok, true);
  assert.equal(env.drawing.doc.settings.grid, 304.8);
});
