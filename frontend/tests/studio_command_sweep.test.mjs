// Mood Design Studio — runs the command sweep (tests/fixtures/command_sweep.mjs) against the engine: every built
// command typed by its full name on a fresh drawing. The same scenarios run in the browser in dev/e2e_command_sweep.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine, commandList } from "../src/studio/core/commands.js";
import { SWEEP } from "./fixtures/command_sweep.mjs";

function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  let clip = [], clipBase = null;
  const log = [], view = [], host = [];
  let space = null;   // like the screen: the layout shown (LAYOUT / MVIEW)
  const eng = new CommandEngine({
    space: { layout: () => (drawing.doc.layouts || []).find((l) => l.id === space) || null, set: (id) => { space = id; }, select: () => {}, defaults: () => ({}) },
    drawing, units: () => ({ format: "mm", precision: 2 }),
    view: { pickTolerance: () => 2, zoomExtents: () => view.push("zoomExtents"), zoomBy: () => view.push("zoomBy"), zoomWindow: () => view.push("zoomWindow"), panBy: () => view.push("panBy") },
    selection: () => selection, setSelection: (ids) => { selection = ids; },
    clipboard: { get: () => clip, base: () => clipBase, set: (c, _b, base = null) => { clip = c; clipBase = base; } },
    host: (n) => host.push(n), onLog: (l) => log.push(l),
    onSelectAllForCommand: () => eng.submitSelection(drawing.doc.order.filter((id) => drawing.isEditable(drawing.get(id)))),
  });
  // like the screen: ALL at a selection prompt selects every editable object
  eng.host.onSelectAllForCommand = () => eng.submitSelection(drawing.doc.order.filter((id) => drawing.isEditable(drawing.get(id))));
  const type = (inputs) => { for (const t of inputs) eng.submitText(t); };
  return { drawing, eng, type, log, view, host };
}

test("every built command has a sweep scenario", () => {
  const have = new Set(SWEEP.map((s) => s.cmd));
  const missing = commandList().map((c) => c.name).filter((n) => !have.has(n));
  assert.deepEqual(missing, [], `commands without a sweep scenario: ${missing.join(", ")}`);
});

for (const s of SWEEP) {
  test(`sweep: ${s.cmd}`, () => {
    const t = setup();
    for (const seed of s.seed || []) t.type(seed);
    // seeds that are screen commands (UNDO before REDO) are done here the way the screen does them
    for (const seed of s.seed || []) if (seed[0] === "UNDO") t.drawing.undo();
    const before = t.log.length;
    t.type(s.run);
    assert.equal(t.eng.active, false, `${s.cmd} is still waiting for input: ${t.eng.prompt}`);
    const log = t.log.slice(before).join("\n");
    if (s.host) { assert.ok(t.host.includes(s.cmd), `${s.cmd} was not handed to the screen`); return; }
    const ents = t.drawing.doc.order.map((id) => t.drawing.get(id));
    if (s.check) { const r = s.check({ ents, log, doc: t.drawing.doc }); assert.equal(r, true, `${s.cmd}: expected ${r}\n${log}`); }
    if (s.unit) { const r = s.unit({ view: t.view, host: t.host }); assert.equal(r, true, `${s.cmd}: expected ${r}`); }
  });
}
