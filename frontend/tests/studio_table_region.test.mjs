// Mood Design Studio — TABLE / TABLEDIT and REGION / UNION / SUBTRACT / INTERSECT (spec §8), and what they need elsewhere:
// drawing, picking, grips, moving, DXF out, PDF, EXPLODE, HATCH and BOUNDARY. Expected values are worked out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";
import * as G from "../src/studio/core/geom.js";
import * as M from "../src/studio/core/modify.js";
import * as TB from "../src/studio/core/table.js";
import * as RG from "../src/studio/core/region.js";
import { documentToDxf } from "../src/studio/io/dxfExport.js";
import { readDxf } from "../src/studio/io/dxf/read.js";
import { dxfToDocument } from "../src/studio/io/dxfImport.js";
import { plotToPdf } from "../src/studio/render/plot.js";

const close = (a, b, eps = 1e-9, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} expected ${b}, got ${a}`);
const at = (p, x, y, eps = 1e-9, m = "") => { close(p.x, x, eps, `${m} x`); close(p.y, y, eps, `${m} y`); };

function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => drawing.doc.settings.units,
    view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => selection, setSelection: (ids) => { selection = ids; },
    clipboard: { get: () => [], base: () => null, set() {} }, host: () => {}, onLog: (l) => log.push(l),
  });
  eng.host.onSelectAllForCommand = () => eng.submitSelection(drawing.doc.order.filter((id) => drawing.isEditable(drawing.get(id))));
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const ents = () => drawing.doc.order.map((id) => drawing.get(id));
  const of = (t) => ents().filter((e) => e.type === t);
  return { drawing, eng, type, log, ents, of, select: (ids) => { selection = ids; } };
}
const full = (e) => ({ id: "t1", layer: "L0", color: null, linetype: null, lineweight: null, ...e });
/** 3 columns of 1000, title + header + 2 data rows, text 100 (margin 100/3), at 0,0. */
const T3 = () => full(TB.newTable({ p: { x: 0, y: 0 }, cols: 3, rows: 2, h: 100, colW: 1000 }));
const area = (loops) => loops.reduce((s, L) => s + E.loopArea(L), 0);
const sq = (x, y, s) => ({ pts: [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }] });
const circ = (x, y, r) => RG.loopOf({ type: "circle", c: { x, y }, r });
/** Plot a 200 × 150 mm viewport centred on (cx, cy) at 1:scale; returns the page's drawing operators. */
async function plotOps(drawing, cx, cy, scale) {
  const lo = { id: "LO1", name: "Layout1", paper: "A3", orient: "landscape", style: "mono", margin: 10, titleBlock: { show: false, fields: {} },
    viewports: [{ id: "V1", border: false, x: 20, y: 60, w: 200, h: 150, cx, cy, scale }] };
  const { bytes } = await plotToPdf(drawing, [lo], { compress: false });
  return Buffer.from(bytes).toString("latin1");
}

// ------------------------------------------------------------------ tables: object
test("a new table: title merged across, header, data rows; least row heights from the text height; names A1 … AA", () => {
  const t = T3();
  assert.ok(E.isValid(t));
  assert.equal(t.rows.length, 4);
  assert.deepEqual(t.merges, [{ r: 0, c: 0, rs: 1, cs: 3 }]);
  close(TB.rowHeightFor(100), 100 + 200 / 3);                          // h + 2 margins (h / 3)
  close(t.rows[0], 140 + 280 / 3, 1e-9, "title row: 1.4 × the text");
  close(t.rows[2], 100 + 200 / 3);
  close(TB.rowHeightFor(100, 3), 100 + 200 / 3 + 2 * 166.67, 0.01, "3 lines");
  assert.deepEqual(["A", "Z", "AA", "AB", "BA"].map((x, i) => x === TB.colName([0, 25, 26, 27, 52][i])), [true, true, true, true, true]);
  assert.equal(TB.cellName(2, 1), "B3");
  assert.deepEqual([0, 1, 2].map((r) => E.tableRowKind(t, r)), ["title", "header", "data"]);
  assert.equal(E.tableAlign(t, 0, 0), "MC"); assert.equal(E.tableAlign(t, 2, 1), "TC");
  // invalid tables
  assert.ok(!E.isValid({ ...t, cells: t.cells.slice(1) }), "a row of cells missing");
  assert.ok(!E.isValid({ ...t, merges: [{ r: 0, c: 0, rs: 1, cs: 2 }, { r: 0, c: 1, rs: 2, cs: 1 }] }), "overlapping merges");
  assert.ok(!E.isValid({ ...t, merges: [{ r: 3, c: 0, rs: 2, cs: 1 }] }), "a merge out of the table");
  assert.ok(!E.isValid({ ...t, aligns: t.rows.map(() => ["XX", null, null]) }));
});

test("layout and drawing: borders (none inside a merge), text placed by alignment, rows grow for wrapped text", () => {
  const t = full({ ...T3(), cells: [["SCHEDULE", "", ""], ["ROOM", "AREA", "FINISH"], ["Kitchen", "", ""], ["", "", ""]] });
  const L = E.tableLayout(t), m = 100 / 3;
  assert.deepEqual(L.X, [0, 1000, 2000, 3000]);
  close(L.Ht, t.rows.reduce((s, h) => s + h, 0));
  const kids = E.tableChildren(t), lines = kids.filter((k) => k.type === "line"), texts = kids.filter((k) => k.type === "text");
  assert.equal(lines.length, 5 + 4, "5 horizontal lines, 4 vertical (the inner ones start below the title)");
  const inner = lines.find((k) => k.a.x === 1000 && k.b.x === 1000);
  close(inner.a.y, L.Y[1]); close(inner.b.y, L.Y[4]);
  assert.equal(texts.length, 5);
  const title = texts.find((k) => k.value === "SCHEDULE");
  at(title.p, 1500, L.Y[1] / 2); assert.equal(title.hAlign, "center"); assert.equal(title.vAlign, "middle"); close(title.h, 140);
  const kit = texts.find((k) => k.value === "Kitchen");
  at(kit.p, 500, L.Y[2] - m); assert.equal(kit.vAlign, "top"); close(kit.width, 1000 - 2 * m);
  // a long text wraps inside its column and its row grows; the others keep their least height
  const long = full({ ...t, cells: t.cells.map((row, r) => (r === 3 ? ["one two three four five six seven eight nine ten eleven twelve", "", ""] : row)) });
  const L2 = E.tableLayout(long), n = E.textLines({ value: long.cells[3][0], h: 100, width: 1000 - 2 * m }).length;
  assert.ok(n >= 3);
  close(L2.H[3], 2 * m + 100 + (n - 1) * 100 * E.TEXT_LINE_SPACING);
  close(L2.H[2], t.rows[2]);
  // a row taller than its text keeps its height
  close(E.tableLayout(full({ ...t, rows: t.rows.map((h, i) => (i === 2 ? 900 : h)) })).H[2], 900);
});

test("cells under a point, grips (move, column width, row height), picking inside, moving / turning / scaling / mirroring", () => {
  const t = T3(), L = E.tableLayout(t);
  assert.deepEqual(E.tableCellAt(t, { x: 2500, y: -10 }), { r: 0, c: 0 }, "the merged title answers for its whole width");
  assert.deepEqual(E.tableCellAt(t, { x: 1500, y: L.Y[2] - 5 }), { r: 2, c: 1 });
  assert.equal(E.tableCellAt(t, { x: 3001, y: -10 }), null);
  assert.equal(E.hitDistance(t, { x: 1500, y: L.Y[2] - 50 }, 10), 9, "inside a cell: just weaker than a line");
  close(E.hitDistance(t, { x: 1000, y: L.Y[2] - 50 }, 10), 0);
  const g = E.grips(t);
  assert.equal(g.length, 1 + 3 + 4);
  at(g[2], 2000, 0); at(g[4], 0, L.Y[1]);
  const wider = E.moveGrip(t, 2, { x: 2600, y: 30 });
  assert.deepEqual(wider.cols, [1000, 1600, 1000]);
  const taller = E.moveGrip(t, 5, { x: 0, y: L.Y[2] - 400 });
  close(taller.rows[1], L.H[1] + 400);
  at(E.moveGrip(t, 0, { x: 50, y: 60 }).p, 50, 60);
  const turned = E.transform(t, G.mRotate(Math.PI / 2));
  close(turned.rot, Math.PI / 2); at(E.tableCorners(turned)[1], 0, 3000, 1e-9, "top-right corner turned");
  const big = E.transform(t, G.mScale(2));
  assert.deepEqual(big.cols, [2000, 2000, 2000]); close(big.h, 200); close(E.tableLayout(big).Ht, 2 * L.Ht);
  // mirror about x = 5000: same size, readable (rot 0), now from 7000 to 10000
  const mv = E.transform(t, G.mMirror({ x: 5000, y: 0 }, { x: 5000, y: 1 }));
  close(mv.rot, 0); at(mv.p, 7000, 0);
  // mirror about y = 1000: readable, now hanging from y = 2000 + its height
  const mh = E.transform(t, G.mMirror({ x: 0, y: 1000 }, { x: 1, y: 1000 }));
  close(mh.rot, 0); at(mh.p, 0, 2000 + L.Ht, 1e-9);
  assert.ok(E.isValid(mv) && E.isValid(mh));
});

test("table edits: rows and columns in and out (merges follow), merge / unmerge, alignment, sizes, text height", () => {
  const t = T3();
  const r = TB.insertRow(t, 3);
  assert.equal(r.rows.length, 5); assert.deepEqual(r.cells[3], ["", "", ""]);
  assert.match(TB.insertRow(t, 0).error, /below the title/);
  const c = TB.insertCol(t, 0);
  assert.deepEqual(c.merges, [{ r: 0, c: 0, rs: 1, cs: 4 }], "the title stays across the table");
  assert.equal(c.cols.length, 4);
  assert.deepEqual(TB.insertCol(t, 3).merges, [{ r: 0, c: 0, rs: 1, cs: 4 }]);
  const d = TB.deleteCol(t, 1);
  assert.deepEqual(d.merges, [{ r: 0, c: 0, rs: 1, cs: 2 }]);
  const noTitle = TB.deleteRow(t, 0);
  assert.equal(noTitle.title, false); assert.equal(noTitle.merges, undefined); assert.equal(E.tableRowKind(noTitle, 0), "header");
  let x = TB.setCell(t, 2, 0, "a"); x = TB.setCell(x, 3, 1, "b");
  const mg = TB.mergeCells(x, 2, 0, 3, 1);
  assert.deepEqual(mg.merges.at(-1), { r: 2, c: 0, rs: 2, cs: 2 });
  assert.equal(mg.cells[2][0], "a b"); assert.equal(mg.cells[3][1], "");
  assert.ok(E.isValid(mg));
  const grow = TB.mergeCells(mg, 3, 2, 3, 1);                            // cuts the 2 × 2 range: grows to take it in
  assert.deepEqual(grow.merges.at(-1), { r: 2, c: 0, rs: 2, cs: 3 });
  assert.equal(TB.mergeCells(t, 2, 2, 2, 2).error !== undefined, true);
  const inRow = TB.insertRow(mg, 3);                                    // a row inside the merged range: it grows
  assert.deepEqual(inRow.merges.at(-1), { r: 2, c: 0, rs: 3, cs: 2 });
  assert.equal(TB.unmergeCell(mg, 3, 1).merges.length, 1);
  assert.match(TB.unmergeCell(t, 2, 2).error, /not merged/);
  const al = TB.setAlign(t, 2, 2, "BR");
  assert.equal(E.tableAlign(al, 2, 2), "BR"); assert.equal(TB.setAlign(al, 2, 2, null).aligns, undefined);
  assert.deepEqual(TB.setColWidth(t, 1, 250).cols, [1000, 250, 1000]);
  const th = TB.setTextHeight(t, 50);
  close(th.h, 50); close(th.rows[2], t.rows[2] / 2);
  assert.ok([r, c, d, noTitle, grow, inRow, al, th].every((y) => E.isValid({ ...y, id: "z", layer: "L0" })));
});

// ------------------------------------------------------------------ tables: commands
test("TABLE: columns, data rows, corner; cells typed in reading order; one undo removes the table and its text", () => {
  const t = setup();
  t.type("TABLE", "3", "2", "W", "1200", "0,0", "ROOM SCHEDULE", "ROOM", "", "FINISH", "Kitchen\\PNorth", ".");
  const [tab] = t.of("table");
  assert.ok(tab);
  assert.deepEqual(tab.cols, [1200, 1200, 1200]);
  assert.deepEqual(tab.cells, [["ROOM SCHEDULE", "", ""], ["ROOM", "", "FINISH"], ["Kitchen\nNorth", "", ""], ["", "", ""]]);
  assert.match(t.log.at(-1), /3 column\(s\) and 4 row\(s\) made, 4 cell\(s\) filled/);
  assert.equal(t.eng.active, false);
  assert.equal(t.drawing.undoStack.length, 1, "typing the cells joined the table's undo step");
  t.drawing.undo();
  assert.equal(t.of("table").length, 0);
  t.drawing.redo();
  assert.equal(t.of("table")[0].cells[0][0], "ROOM SCHEDULE");
  // settings are remembered; Esc while typing keeps the table
  t.type("TABLE", "", "", "H", "2", "0,-5000", "TITLE");
  t.eng.cancel();
  const second = t.of("table")[1];
  assert.equal(second.cols.length, 3); assert.equal(second.cols[0], 1200); assert.equal(second.cells[0][0], "TITLE");
  close(second.rows[2], TB.rowHeightFor(second.h, 2), 1e-9, "data rows two lines tall");
  t.type("TABLE", "0");
  assert.match(t.log.at(-1), /whole number from 1 to 100/);
});

test("TABLEDIT: text, empty, align, rows and columns, merge / unmerge, width, height — each one undo step", () => {
  const t = setup();
  t.type("TABLE", "3", "2", "W", "1000", "0,0", ".");
  const id = t.of("table")[0].id, get = () => t.drawing.get(id);
  // the middle of a cell, from the table as it is now (columns move as they are added, removed or widened)
  const cell = (r, c) => { const L = E.tableLayout(get()); return `${(L.X[c] + L.X[c + 1]) / 2},${(L.Y[r] + L.Y[r + 1]) / 2}`; };
  const cell2 = cell;
  t.type("TABLEDIT", cell(2, 1), "", "Oak floor");                    // Enter = Text
  assert.equal(get().cells[2][1], "Oak floor");
  t.type(cell(2, 1), "A", "ML");
  assert.equal(E.tableAlign(get(), 2, 1), "ML");
  t.type(cell(2, 1), "RB");
  assert.equal(get().rows.length, 5); assert.equal(get().cells[3][1], "");
  t.type(cell(2, 0), "CR");
  assert.equal(get().cols.length, 4); assert.equal(get().cells[2][2], "Oak floor");
  t.type(cell(2, 1), "DC");
  assert.equal(get().cols.length, 3);
  t.type(cell2(2, 1), "M", cell2(3, 2));
  assert.deepEqual(get().merges.at(-1), { r: 2, c: 1, rs: 2, cs: 2 });
  t.type(cell2(3, 2), "U");
  assert.equal(get().merges.length, 1);
  t.type(cell2(2, 0), "W", "1500", cell2(2, 0), "H", "800");
  assert.equal(get().cols[0], 1500); assert.equal(get().rows[2], 800);
  t.type(cell2(2, 1), "E");
  assert.equal(get().cells[2][1], "");
  t.type(cell2(0, 0), "DR");
  assert.equal(get().title, false);
  t.type("");
  assert.equal(t.eng.active, false);
  const steps = t.drawing.undoStack.map((s) => s.label);
  assert.equal(steps.filter((s) => s === "Edit table").length, 11);
  t.type("TABLEDIT", "99999,99999");
  assert.match(t.log.at(-1), /Click inside a table cell/);
});

test("tables in DXF (lines and text, reported), in a PDF plot, EXPLODE into lines and text, a hatch inside a cell", async () => {
  const t = setup();
  t.type("TABLE", "2", "1", "W", "1000", "0,0", "PLAN", "A", "B", "x", "y");
  const tab = t.of("table")[0], kids = E.tableChildren(tab);
  const { text, report } = documentToDxf(t.drawing.doc, { unit: "mm" });
  assert.equal(report.approximated["tables (written as lines and text: AutoCAD opens them as lines and text, not as a table)"], 1);
  const back = dxfToDocument(readDxf(text)).doc;
  const types = Object.values(back.entities).map((e) => e.type);
  assert.equal(types.filter((x) => x === "line").length, kids.filter((k) => k.type === "line").length);
  assert.deepEqual(Object.values(back.entities).filter((e) => e.type === "text").map((e) => e.value).sort(), ["A", "B", "PLAN", "x", "y"]);
  const pdf = await plotOps(t.drawing, 1000, -300, 20);
  assert.ok((pdf.match(/ l\n/g) || []).length >= kids.filter((k) => k.type === "line").length, "every border line is plotted");
  assert.ok(/Tj|TJ/.test(pdf), "and the cell text");
  t.type("HATCH", "500,-300", "");
  assert.equal(t.of("hatch").length, 1, "a cell is a closed area for HATCH");
  t.drawing.undo();
  t.select([tab.id]); t.type("EXPLODE");
  assert.equal(t.of("table").length, 0);
  assert.equal(t.of("line").length, kids.filter((k) => k.type === "line").length);
  assert.equal(t.of("text").length, 5);
});

test("joining undo steps: only the same label, only with nothing undone since", () => {
  const d = new Drawing(createDocument());
  d.transact("A", (tx) => tx.add({ type: "line", a: { x: 0, y: 0 }, b: { x: 1, y: 0 } }));
  const id = d.doc.order[0];
  d.transact("A", (tx) => tx.update({ ...d.get(id), b: { x: 2, y: 0 } }), { join: true });
  d.transact("B", (tx) => tx.update({ ...d.get(id), b: { x: 3, y: 0 } }), { join: true });
  assert.deepEqual(d.undoStack.map((s) => s.label), ["A", "B"]);
  d.undo();
  assert.equal(d.get(id).b.x, 2);
  d.undo();
  assert.equal(d.get(id), undefined, "the add and the joined change go together");
  d.redo();
  assert.equal(d.get(id).b.x, 2);
  d.transact("A", (tx) => tx.update({ ...d.get(id), b: { x: 5, y: 0 } }), { join: true });
  assert.equal(d.undoStack.length, 2, "a redo was pending: a new step");
});

// ------------------------------------------------------------------ regions: geometry
test("loops of closed objects: polyline (turned counter-clockwise, repeated points dropped), circle, ellipse; crossing loops found", () => {
  const cw = RG.loopOf({ type: "polyline", closed: true, pts: [{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 0 }] });
  assert.equal(cw.pts.length, 4); close(E.loopArea(cw), 100);
  const c = RG.loopOf({ type: "circle", c: { x: 5, y: 5 }, r: 10 });
  assert.deepEqual(c.b, [1, 1]); close(E.loopArea(c), Math.PI * 100, 1e-9);
  const el = RG.loopOf({ type: "ellipse", c: { x: 0, y: 0 }, ax: { x: 20, y: 0 }, ratio: 0.5, t0: 0, t1: G.TAU });
  close(E.loopArea(el), Math.PI * 20 * 10, 2);
  assert.equal(RG.loopOf({ type: "line", a: { x: 0, y: 0 }, b: { x: 1, y: 0 } }), null);
  assert.equal(RG.loopSelfIntersects({ pts: [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }] }), true, "a bow tie");
  assert.equal(RG.loopSelfIntersects(cw), false);
  const back = E.reverseLoop({ pts: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], b: [0.5, 0, -0.2] });
  assert.deepEqual(back.b.map((x) => x + 0), [0, -0.5, 0.2]);
  close(E.loopArea(back), -E.loopArea({ pts: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], b: [0.5, 0, -0.2] }), 1e-12);
});

test("UNION / SUBTRACT / INTERSECT of loops: overlaps, shared edges, touching corners, holes, the same shape twice", () => {
  const cases = [
    ["union", [sq(0, 0, 10)], [sq(5, 5, 10)], 175, 1],
    ["union", [sq(0, 0, 10)], [sq(10, 0, 10)], 200, 1],
    ["union", [sq(0, 0, 10)], [sq(10, 10, 10)], 200, 2],
    ["union", [sq(0, 0, 10)], [sq(20, 0, 10)], 200, 2],
    ["subtract", [sq(0, 0, 10)], [sq(3, 3, 4)], 84, 2],
    ["subtract", [sq(0, 0, 10)], [sq(5, -5, 10)], 75, 1],
    ["subtract", [sq(0, 0, 10)], [sq(0, 0, 10)], 0, 0],
    ["subtract", [sq(0, 0, 10)], [sq(0, 0, 5)], 75, 1],                  // shares two edges: an L shape
    ["intersect", [sq(0, 0, 10)], [sq(5, 5, 10)], 25, 1],
    ["intersect", [sq(0, 0, 10)], [sq(20, 20, 10)], 0, 0],
    ["union", [sq(0, 0, 10)], [sq(0, 0, 10)], 100, 1],
  ];
  for (const [op, A, B, a, n] of cases) {
    const r = RG.combine(op, A, B);
    close(area(r), a, 1e-9, `${op} area`);
    assert.equal(r.length, n, `${op} → ${n} loops (got ${r.length})`);
    for (const L of r) assert.ok(E.isValid(full({ type: "region", loops: [E.loopArea(L) > 0 ? L : E.reverseLoop(L)] })));
  }
  const shared = RG.combine("union", [sq(0, 0, 10)], [sq(10, 0, 10)]);
  assert.equal(shared[0].pts.length, 4, "the shared edge disappears and no point is left in the middle of a side");
  const L = RG.combine("subtract", [sq(0, 0, 10)], [sq(0, 0, 5)]);
  assert.equal(L[0].pts.length, 6);
  const hole = RG.combine("subtract", [sq(0, 0, 10)], [sq(3, 3, 4)]);
  assert.deepEqual(hole.map((x) => Math.sign(E.loopArea(x))).sort(), [-1, 1], "outer counter-clockwise, hole clockwise");
  // a 3 × 3 grid of touching squares is one square
  let acc = [sq(0, 0, 10)];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i || j) acc = RG.combine("union", acc, [sq(10 * i, 10 * j, 10)]);
  assert.equal(acc.length, 1); assert.equal(acc[0].pts.length, 4); close(area(acc), 900);
  // turned squares (not on the axes)
  const turn = (s) => ({ pts: s.pts.map((p) => G.mApply(G.mRotate(0.3), p)) });
  close(area(RG.combine("union", [turn(sq(0, 0, 10))], [turn(sq(5, 5, 10))])), 175, 1e-9);
});

test("arcs come back as arcs: two circles (exact areas, radius kept), a circle with a hole, a slot", () => {
  const r = 1000, lens = 2 * r * r * Math.acos(0.5) - 500 * Math.sqrt(3) * 1000;
  const u = RG.combine("union", [circ(0, 0, r)], [circ(1000, 0, r)]);
  assert.equal(u.length, 1); assert.equal(u[0].pts.length, 2, "two arcs of 240°, meeting where the circles cross");
  close(area(u), 2 * Math.PI * r * r - lens, 1e-3);
  for (let i = 0; i < 2; i++) {
    const a = u[0].pts[i], b = u[0].pts[(i + 1) % 2], arc = G.bulgeArc(a, b, u[0].b[i]);
    close(arc.r, 1000, 0.01, "each arc keeps the circle's radius");
    close(u[0].b[i], Math.tan((4 * Math.PI) / 3 / 4), 1e-6, "240°");
  }
  at(u[0].pts.find((p) => p.y > 0), 500, 500 * Math.sqrt(3), 0.01, "a crossing point");
  for (const p of u[0].pts) assert.ok(Math.abs(Math.hypot(p.x, p.y) - r) < 0.01 || Math.abs(Math.hypot(p.x - 1000, p.y) - r) < 0.01);
  const cut = RG.combine("subtract", [circ(0, 0, r)], [circ(1000, 0, r)]);
  close(area(cut), Math.PI * r * r - lens, 1e-3);
  const ring = RG.combine("subtract", [circ(0, 0, r)], [circ(0, 0, 500)]);
  assert.equal(ring.length, 2); close(area(ring), Math.PI * (r * r - 250000), 1e-3);
  assert.deepEqual(ring.map((L) => L.pts.length), [2, 2]);
  // slot: rectangle + two end circles
  const slot = RG.unionAll([[sq(0, -50, 200)].map((s) => ({ pts: [{ x: 0, y: -50 }, { x: 200, y: -50 }, { x: 200, y: 50 }, { x: 0, y: 50 }] })), [circ(0, 0, 50)], [circ(200, 0, 50)]]);
  assert.equal(slot.length, 1);
  close(area(slot), 200 * 100 + Math.PI * 2500, 1e-3);
  assert.equal(slot[0].pts.length, 4, "two straight sides and two half circles");
});

// ------------------------------------------------------------------ regions: object and commands
test("region object: valid, area and perimeter, picked on its edge, mirrored stays counter-clockwise, exploded into lines and arcs", () => {
  const reg = full({ type: "region", loops: [sq(0, 0, 100), E.reverseLoop(sq(25, 25, 50))] });
  assert.ok(E.isValid(reg));
  close(E.entityArea(reg), 7500); close(E.entityLength(reg), 600);
  close(E.hitDistance(reg, { x: 50, y: 2 }, 5), 2); close(E.hitDistance(reg, { x: 10, y: 50 }, 5), 10, 1e-9, "inside is not a hit");
  const m = E.transform(reg, G.mMirror({ x: 0, y: 0 }, { x: 0, y: 1 }));
  close(E.loopArea(m.loops[0]), 10000, 1e-9, "outer loop still counter-clockwise after a mirror");
  close(E.entityArea(m), 7500);
  const circle = full({ type: "region", loops: [circ(0, 0, 10)] });
  assert.equal(E.pieces(circle).length, 2, "a closed two-point loop has two arcs");
  close(E.entityLength(circle), 20 * Math.PI, 1e-9);
  const parts = M.explode(reg);
  assert.equal(parts.length, 8); assert.ok(parts.every((p) => p.type === "line"));
  assert.deepEqual(M.explode(circle).map((p) => p.type), ["arc", "arc"]);
  assert.ok(!E.isValid(full({ type: "region", loops: [{ pts: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }] })), "no area");
});

test("REGION from closed objects and from lines that close a loop; crossing loops refused; one undo step", () => {
  const t = setup();
  t.type("RECTANG", "0,0", "2000,1000", "CIRCLE", "5000,0", "500", "LINE", "0,3000", "1000,3000", "500,4000", "C", "PLINE", "0,6000", "30,6010", "30,6000", "0,6020", "C");
  t.type("REGION", "ALL");
  const regs = t.of("region");
  assert.equal(regs.length, 3);
  assert.match(t.log.at(-1), /3 loop\(s\) extracted\. 3 region\(s\) created\. 1 loop\(s\) cross themselves/);
  assert.deepEqual(regs.map((r) => +E.entityArea(r).toFixed(3)).sort((a, b) => a - b), [500000, +(Math.PI * 250000).toFixed(3), 2000000].sort((a, b) => a - b));
  assert.equal(t.of("line").length, 0); assert.equal(t.of("polyline").length, 1, "the bow tie stays");
  t.drawing.undo();
  assert.equal(t.of("region").length, 0); assert.equal(t.of("line").length, 3);
  t.type("REGION", "L");
  assert.match(t.log.at(-1), /cross themselves, so no region was made/);
});

test("UNION, SUBTRACT, INTERSECT commands: one region on the first one's place; non-regions left out; nothing left = deleted", () => {
  const t = setup();
  t.type("RECTANG", "0,0", "1000,1000", "RECTANG", "500,0", "1500,1000", "CIRCLE", "500,500", "200", "LINE", "0,-100", "100,-100", "");
  t.type("REGION", "ALL");
  assert.equal(t.of("region").length, 3);
  const [a, b, c] = t.of("region");
  t.select([a.id, b.id, t.of("line")[0].id]); t.type("UNION");
  assert.match(t.log.join("\n"), /1 object\(s\) that are not regions were left out/);
  assert.equal(t.of("region").length, 2);
  close(E.entityArea(t.drawing.get(a.id)), 1500000, 1e-6);
  t.select([]); t.eng.host.onSelectIdsForCommand = (ids) => t.eng.submitSelection(ids);
  t.type("SUBTRACT"); t.eng.submitSelection([a.id]); t.eng.submitSelection([c.id]);
  const holed = t.drawing.get(a.id);
  assert.equal(holed.loops.length, 2); close(E.entityArea(holed), 1500000 - Math.PI * 40000, 1e-3);
  assert.equal(t.drawing.get(c.id), undefined, "the subtracted region is used up");
  t.drawing.undo();
  assert.ok(t.drawing.get(c.id)); assert.equal(t.drawing.get(a.id).loops.length, 1);
  t.type("INTERSECT"); t.eng.submitSelection([a.id, c.id]);
  close(E.entityArea(t.drawing.get(a.id)), Math.PI * 40000, 1e-3);
  assert.equal(t.of("region").length, 1);
  t.type("RECTANG", "5000,5000", "5100,5100", "REGION", "L");
  const far = t.of("region").at(-1);
  t.type("INTERSECT"); t.eng.submitSelection([a.id, far.id]);
  assert.equal(t.of("region").length, 0, "no shared area: both deleted");
  assert.match(t.log.at(-1), /nothing is left/);
  t.type("UNION"); t.eng.submitSelection([]);
  assert.match(t.log.join("\n"), /Select at least two regions/);
});

test("regions elsewhere: BOUNDARY Object type Region, HATCH Select of a region with a hole, DXF out as polylines, PDF", async () => {
  const t = setup();
  t.type("RECTANG", "0,0", "1000,1000", "BOUNDARY", "O", "R", "500,500", "");
  const r = t.of("region")[0];
  assert.ok(r); close(E.entityArea(r), 1e6, 1e-6);
  assert.match(t.log.at(-1), /BOUNDARY made 1 region/);
  t.type("CIRCLE", "500,500", "100", "REGION", "L");
  const c = t.of("region").at(-1);
  t.type("SUBTRACT"); t.eng.submitSelection([r.id]); t.eng.submitSelection([c.id]);
  t.type("HATCH", "S"); t.eng.submitSelection([r.id]); t.type("");
  const h = t.of("hatch")[0];
  assert.ok(h); close(E.entityArea(h), 1e6 - Math.PI * 1e4, 50, "the hole is left out of the hatch");
  const { text, report } = documentToDxf(t.drawing.doc, { unit: "mm" });
  assert.equal(report.approximated["regions (written as closed polylines, one per loop: AutoCAD's REGION needs ACIS data)"], 1);
  const back = Object.values(dxfToDocument(readDxf(text)).doc.entities).filter((e) => e.type === "polyline");
  assert.equal(back.length, 3, "rectangle, the region's two loops");
  const hole = back.find((p) => p.pts.length === 2);
  assert.ok(hole && hole.closed); close(E.entityLength(hole), 200 * Math.PI, 1e-6);
  const pdf = await plotOps(t.drawing, 500, 500, 10);
  assert.ok(/ c\n/.test(pdf), "the region's circular hole is plotted as curves");
});

test("a closed polyline of two points with arcs (AutoCAD's circle / donut polyline) is drawn whole and imported whole", () => {
  const p = full({ type: "polyline", pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }], b: [1, 1], closed: true });
  assert.equal(E.pieces(p).length, 2);
  close(E.entityLength(p), 100 * Math.PI, 1e-9);
  close(E.entityArea(p), Math.PI * 2500, 1e-9);
  const dxf = ["0", "SECTION", "2", "ENTITIES", "0", "LWPOLYLINE", "8", "0", "90", "2", "70", "1", "10", "0", "20", "0", "42", "1", "10", "100", "20", "0", "42", "1", "0", "ENDSEC", "0", "EOF"].join("\n");
  const doc = dxfToDocument(readDxf(dxf)).doc;
  const q = Object.values(doc.entities)[0];
  assert.equal(q.closed, true, "AutoCAD's two-vertex closed polyline stays closed");
  close(E.entityLength(q), 100 * Math.PI, 1e-9);
});
