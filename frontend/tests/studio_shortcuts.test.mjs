// Mood Design Studio — keyboard shortcut engine (spec §6) and the clipboard commands it adds: chords from keyboard events
// (Mac Cmd, AltGr characters, Shift+digits), the §6 default table, browser-kept keys and their substitutes, decisions by
// where the key is pressed (typing never taken over), profiles (assign, conflicts, replace, reset, delete, stored data cleaned),
// ortho / polar exclusive, and CUTCLIP / COPYBASE / PASTEBLOCK (one undo step each).
import test from "node:test";
import assert from "node:assert/strict";
import * as K from "../src/studio/core/shortcuts.js";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine, commandList, DEFAULT_ALIASES } from "../src/studio/core/commands.js";
import * as E from "../src/studio/core/entities.js";

const ev = (key, o = {}) => ({ key, code: o.code || "", ctrlKey: !!o.ctrl, altKey: !!o.alt, shiftKey: !!o.shift, metaKey: !!o.meta, getModifierState: (m) => m === "AltGraph" && !!o.altGraph });
const fresh = () => K.sanitizeShortcutPrefs(null);

test("chords from keyboard events: modifiers in a fixed order, Cmd = Ctrl, letters by position, AltGr characters are typing", () => {
  assert.equal(K.chordFromEvent(ev("s", { ctrl: true, code: "KeyS" })), "Ctrl+S");
  assert.equal(K.chordFromEvent(ev("S", { ctrl: true, shift: true, code: "KeyS" })), "Ctrl+Shift+S");
  assert.equal(K.chordFromEvent(ev("s", { meta: true, code: "KeyS" })), "Ctrl+S");                 // Mac Cmd+S
  assert.equal(K.chordFromEvent(ev("F8", { code: "F8" })), "F8");
  assert.equal(K.chordFromEvent(ev("F11", { alt: true, code: "F11" })), "Alt+F11");
  assert.equal(K.chordFromEvent(ev("!", { ctrl: true, shift: true, code: "Digit1" })), "Ctrl+Shift+1"); // Shift changes the character, not the key
  assert.equal(K.chordFromEvent(ev("0", { ctrl: true, code: "Digit0" })), "Ctrl+0");
  assert.equal(K.chordFromEvent(ev("˜", { alt: true, code: "KeyN" })), "Alt+N");                   // Option+N on a Mac
  assert.equal(K.chordFromEvent(ev("Tab", { ctrl: true, shift: true, code: "Tab" })), "Ctrl+Shift+Tab");
  assert.equal(K.chordFromEvent(ev(" ", { code: "Space" })), "Space");
  assert.equal(K.chordFromEvent(ev("ArrowUp", { code: "ArrowUp" })), "Up");
  assert.equal(K.chordFromEvent(ev("Control", { ctrl: true, code: "ControlLeft" })), null);       // a bare modifier
  // AltGr (Ctrl+Alt on Windows) types characters on many layouts: @ on German Q, € on E
  assert.equal(K.chordFromEvent(ev("@", { ctrl: true, alt: true, code: "KeyQ" })), null);
  assert.equal(K.chordFromEvent(ev("€", { ctrl: true, alt: true, code: "KeyE", altGraph: true })), null);
  assert.ok(K.isAltGrChar(ev("@", { ctrl: true, alt: true, code: "KeyQ" })));
  assert.ok(!K.isAltGrChar(ev("n", { ctrl: true, alt: true, code: "KeyN" })));
});

test("typed chords are normalised; nonsense is refused", () => {
  assert.equal(K.normalizeChord("ctrl + shift + s"), "Ctrl+Shift+S");
  assert.equal(K.normalizeChord("Shift+Cmd+p"), "Ctrl+Shift+P");
  assert.equal(K.normalizeChord("esc"), "Esc");
  assert.equal(K.normalizeChord("Alt+Delete"), "Alt+Del");
  assert.equal(K.normalizeChord("f12"), "F12");
  for (const bad of ["", "Ctrl+", "Ctrl+Shift", "Ctrl+S+T", "Hyper+Q", "F25", 42, null, "x".repeat(50)]) assert.equal(K.normalizeChord(bad), null, String(bad));
});

test("the default profile holds the spec §6 table; every key kept by the browser has a second key that is not", () => {
  const sp = fresh();
  const map = K.keymap(sp);
  const spec = {
    F1: "help", F2: "history", F3: "osnap", F4: "osnap3d", F5: "isoplane", F6: "dynucs", F7: "grid", F8: "ortho", F9: "snap", F10: "polar", F11: "otrack", F12: "dyn",
    "Ctrl+N": "new", "Ctrl+O": "open", "Ctrl+S": "save", "Ctrl+Shift+S": "saveAs", "Ctrl+P": "plot", "Ctrl+Z": "undo", "Ctrl+Y": "redo", "Ctrl+A": "selectAll",
    "Ctrl+C": "copy", "Ctrl+X": "cut", "Ctrl+V": "paste", "Ctrl+Shift+C": "copyBase", "Ctrl+Shift+V": "pasteBlock", "Ctrl+Tab": "nextDrawing", "Ctrl+Shift+Tab": "prevDrawing",
    "Ctrl+0": "cleanScreen", "Ctrl+1": "properties", "Ctrl+2": "designCenter", "Ctrl+3": "toolPalettes", "Ctrl+4": "sheetSet", "Ctrl+8": "calculator", "Ctrl+9": "commandLine",
  };
  for (const [chord, id] of Object.entries(spec)) assert.equal(map.byChord.get(chord), id, chord);
  assert.equal(Object.keys(spec).length, 34);                    // the 30 rows of §6, with the paired rows (Ctrl+Z / Y, C / X / V, Tab) counted per key
  assert.deepEqual(map.conflicts, []);
  for (const a of K.ACTIONS) {
    const keys = K.keysFor(sp, a.id);
    if (keys.some((k) => K.RESERVED[k])) assert.ok(keys.some((k) => !K.RESERVED[k]), `${a.id} needs a key the browser does not keep`);
  }
  assert.equal(map.byChord.get("Alt+N"), "new");
  assert.equal(map.byChord.get("Ctrl+F6"), "nextDrawing");
  assert.equal(map.byChord.get("Alt+F11"), "otrack");
  // every working action runs something real: a command that exists, a preference or a screen action
  const cmds = new Set(commandList().map((c) => c.name));
  for (const a of K.ACTIONS.filter((x) => x.status === "working")) {
    assert.match(a.a, /^(cmd|ui|pref):/, a.id);
    if (a.a.startsWith("cmd:")) assert.ok(cmds.has(a.a.slice(4)), a.a);
  }
  for (const a of K.ACTIONS.filter((x) => x.status === "planned")) assert.ok(a.a === null && a.note, a.id);
  // the menus show the profile's keys: Plot is Ctrl+P, New shows the key that works in a browser tab
  assert.equal(K.keyLabelFor(sp, "cmd:PLOT"), "Ctrl+P");
  assert.equal(K.keyLabelFor(sp, "ui:new"), "Alt+N");
  assert.equal(K.keyLabelFor(sp, "cmd:LINE"), null);
});

test("where the key is pressed decides: typing and text editing are never taken over", () => {
  const km = K.keymap(fresh());
  // on the drawing every configured key works
  assert.equal(K.decide(km, "Ctrl+V", "canvas"), "paste");
  assert.equal(K.decide(km, "F8", "canvas"), "ortho");
  // empty command line: Ctrl+V pastes objects; with text in it Ctrl+V pastes text
  assert.equal(K.decide(km, "Ctrl+V", "cmd-empty"), "paste");
  assert.equal(K.decide(km, "Ctrl+V", "cmd-text"), null);
  assert.equal(K.decide(km, "Ctrl+A", "cmd-text"), null);
  assert.equal(K.decide(km, "Ctrl+Z", "field"), null);
  assert.equal(K.decide(km, "Ctrl+Shift+V", "field"), null);       // paste as plain text in a field
  // non-editing keys still work from a field: save, plot, function keys
  assert.equal(K.decide(km, "Ctrl+S", "field"), "save");
  assert.equal(K.decide(km, "Ctrl+P", "cmd-text"), "plot");
  assert.equal(K.decide(km, "F3", "field"), "osnap");
  // a dialog keeps its own keys; an unknown chord is left to the browser
  assert.equal(K.decide(km, "Ctrl+S", "dialog"), null);
  assert.equal(K.decide(km, "Ctrl+Q", "canvas"), null);
  assert.equal(K.decide(km, null, "canvas"), null);
  assert.ok(K.isTypingChord("L") && K.isTypingChord("Shift+L") && K.isTypingChord("Space") && !K.isTypingChord("F5") && !K.isTypingChord("Alt+L"));
});

test("assigning keys: typing keys, fixed keys and browser-kept keys are refused; a conflict needs Replace", () => {
  let sp = fresh();
  assert.match(K.checkAssign(sp, "plot", "L").error, /types into the command line/);
  assert.match(K.checkAssign(sp, "plot", "Shift+L").error, /types/);
  assert.match(K.checkAssign(sp, "plot", "Enter").error, /types|fixed/);
  assert.match(K.checkAssign(sp, "plot", "Ctrl+T").error, /new tab/);
  assert.match(K.checkAssign(sp, "plot", "Ctrl+W").error, /closes the tab/);
  assert.match(K.checkAssign(sp, "plot", "Ctrl+P").error, /already a key of this action/);
  assert.match(K.checkAssign(sp, "nope", "Ctrl+Q").error, /Unknown action/);
  assert.match(K.checkAssign(sp, "plot", "Ctrl+Banana").error, /not a key combination/);
  // a free key
  const ok = K.checkAssign(sp, "plot", "Ctrl+Alt+P");
  assert.deepEqual([ok.ok, ok.chord, ok.conflict], [true, "Ctrl+Alt+P", null]);
  sp = K.assignKey(sp, "plot", "ctrl+alt+p");
  assert.deepEqual(K.keysFor(sp, "plot"), ["Ctrl+P", "Ctrl+Alt+P"]);
  assert.ok(K.isChanged(sp, "plot"));
  // a key used by another action: refused unless Replace, which takes it away from the other action
  const c = K.checkAssign(sp, "save", "Ctrl+P");
  assert.equal(c.conflict, "plot");
  assert.throws(() => K.assignKey(sp, "save", "Ctrl+P"), /used by "Plot to PDF"/);
  sp = K.assignKey(sp, "save", "Ctrl+P", { replace: true });
  assert.deepEqual(K.keysFor(sp, "plot"), ["Ctrl+Alt+P"]);
  assert.deepEqual(K.keysFor(sp, "save"), ["Ctrl+S", "Ctrl+P"]);
  assert.equal(K.keymap(sp).byChord.get("Ctrl+P"), "save");
  assert.deepEqual(K.keymap(sp).conflicts, []);
  // up to 4 keys an action
  sp = K.assignKey(K.assignKey(sp, "save", "Alt+S"), "save", "Ctrl+Alt+S");
  assert.match(K.checkAssign(sp, "save", "Alt+F2").error, /up to 4 keys/);
  // remove one key, reset one action, reset all
  sp = K.removeKey(sp, "save", "Alt+S");
  assert.deepEqual(K.keysFor(sp, "save"), ["Ctrl+S", "Ctrl+P", "Ctrl+Alt+S"]);
  sp = K.resetAction(sp, "save");
  assert.deepEqual(K.keysFor(sp, "save"), ["Ctrl+S"]);
  assert.ok(!K.isChanged(sp, "save"));
  sp = K.resetAll(sp);
  assert.deepEqual(K.keysFor(sp, "plot"), ["Ctrl+P"]);
});

test("profiles: a new one copies the one in use; switching, deleting, and the default cannot be deleted", () => {
  let sp = K.assignKey(fresh(), "plot", "Alt+P");
  sp = K.newProfile(sp, "  Ravi laptop ");
  assert.equal(sp.active, "Ravi laptop");
  assert.deepEqual(K.keysFor(sp, "plot"), ["Ctrl+P", "Alt+P"]);         // copied
  sp = K.assignKey(sp, "grid", "Alt+G");
  assert.throws(() => K.newProfile(sp, "ravi LAPTOP"), /already exists/);
  assert.throws(() => K.newProfile(sp, "   "), /Type a name/);
  sp = K.setActiveProfile(sp, K.DEFAULT_PROFILE);
  assert.deepEqual(K.keysFor(sp, "grid"), ["F7"]);                       // the other profile's change stays there
  assert.equal(K.setActiveProfile(sp, "missing"), sp);
  assert.throws(() => K.deleteProfile(sp, K.DEFAULT_PROFILE), /cannot be deleted/);
  sp = K.setActiveProfile(sp, "Ravi laptop");
  sp = K.deleteProfile(sp, "Ravi laptop");
  assert.equal(sp.active, K.DEFAULT_PROFILE);
  assert.deepEqual(Object.keys(sp.profiles), [K.DEFAULT_PROFILE]);
});

test("stored shortcut preferences are cleaned: unknown actions, typing keys, bad chords and junk are dropped", () => {
  const sp = K.sanitizeShortcutPrefs({
    active: "Mine",
    profiles: { Mine: { plot: ["ctrl+alt+p", "L", "Ctrl+Banana", "Ctrl+Alt+P"], hack: ["Ctrl+Q"], grid: "F7", save: [] }, "\u0007": { plot: ["Alt+P"] } },
  });
  assert.equal(sp.active, "Mine");
  assert.deepEqual(K.keysFor(sp, "plot"), ["Ctrl+Alt+P"]);
  assert.deepEqual(K.keysFor(sp, "save"), []);                             // the user removed every key of Save: kept
  assert.deepEqual(K.keysFor(sp, "grid"), ["F7"]);                         // a non-list is ignored (default kept)
  assert.ok(!("hack" in sp.profiles.Mine));
  assert.deepEqual(Object.keys(sp.profiles).sort(), [K.DEFAULT_PROFILE, "Mine"].sort());
  assert.deepEqual(K.sanitizeShortcutPrefs({ active: "Gone", profiles: {} }).active, K.DEFAULT_PROFILE);
  assert.deepEqual(K.sanitizeShortcutPrefs("nonsense"), fresh());
  // a stored file can still hold the same key twice: reported as a conflict, the first action wins
  const dup = K.sanitizeShortcutPrefs({ active: "D", profiles: { D: { plot: ["Ctrl+S"] } } });
  const km = K.keymap(dup);
  assert.deepEqual(km.conflicts, [{ chord: "Ctrl+S", ids: ["save", "plot"] }]);
  assert.equal(km.byChord.get("Ctrl+S"), "save");
});

test("the searchable reference finds actions by name, key, command or menu, and the fixed keys and mouse", () => {
  const sp = fresh();
  assert.deepEqual(K.searchShortcuts(sp, "f8").actions.map((a) => a.id), ["ortho"]);
  assert.ok(K.searchShortcuts(sp, "paste").actions.map((a) => a.id).includes("pasteBlock"));
  assert.deepEqual(K.searchShortcuts(sp, "COPYBASE").actions.map((a) => a.id), ["copyBase"]);
  assert.ok(K.searchShortcuts(sp, "esc").fixed.length === 1);
  assert.ok(K.searchShortcuts(sp, "wheel").mouse.length >= 2);
  assert.equal(K.searchShortcuts(sp, "").actions.length, K.ACTIONS.length);
  assert.deepEqual(K.searchShortcuts(sp, "zzzz"), { actions: [], fixed: [], mouse: [] });
  assert.ok(K.searchShortcuts(sp, "not built").actions.every((a) => a.status === "planned"));
});

test("ortho and polar tracking are exclusive", () => {
  assert.deepEqual(K.exclusivePatch({ polar: true }, "ortho", true), { polar: false });
  assert.deepEqual(K.exclusivePatch({ ortho: true }, "polar", true), { ortho: false });
  assert.deepEqual(K.exclusivePatch({ ortho: true, polar: false }, "ortho", false), {});
  assert.deepEqual(K.exclusivePatch({ polar: false }, "ortho", true), {});
});

// ------------------------------------------------------------------ clipboard commands
let CLIP = [], CLIPB = [], CLIPBASE = null;
const clearClip = () => { CLIP = []; CLIPB = []; CLIPBASE = null; };
function setup() {
  const drawing = new Drawing(createDocument());
  let selection = [];
  const log = [];
  const eng = new CommandEngine({
    drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 2 },
    selection: () => selection, setSelection: (ids) => { selection = ids; },
    clipboard: { get: () => CLIP, blocks: () => CLIPB, base: () => CLIPBASE, set: (i, b = [], base = null) => { CLIP = JSON.parse(JSON.stringify(i)); CLIPB = JSON.parse(JSON.stringify(b)); CLIPBASE = base; } },
    host: () => {}, onLog: (l) => log.push(l),
  });
  const type = (...inputs) => { for (const t of inputs) eng.submitText(t); };
  const add = (...ents) => drawing.transact("seed", (tx) => ents.map((e) => tx.add({ ...e, id: undefined })));
  return { drawing, eng, type, log, add, sel: (ids) => { selection = ids; }, selection: () => selection };
}
const L0 = { layer: "L0", color: null };
const all = (d) => d.doc.order.map((id) => d.get(id));

test("CUTCLIP copies and erases in one undo step; PASTECLIP brings the objects back", () => {
  const t = setup();
  const [a, b] = t.add({ type: "line", ...L0, a: { x: 0, y: 0 }, b: { x: 100, y: 0 } }, { type: "circle", ...L0, c: { x: 50, y: 50 }, r: 10 });
  t.sel([a.id, b.id]);
  t.type("CUTCLIP");
  assert.equal(all(t.drawing).length, 0);
  assert.equal(CLIP.length, 2);
  assert.equal(CLIPBASE, null);
  assert.deepEqual(t.selection(), []);
  assert.match(t.log.at(-1), /Cut 2 object/);
  assert.equal(t.drawing.undo(), "Cut");
  assert.equal(all(t.drawing).length, 2);
  t.drawing.redo();
  // pasted by the lower-left corner (0,0) at 1000,1000
  t.type("PASTECLIP", "1000,1000");
  const ln = all(t.drawing).find((e) => e.type === "line");
  assert.deepEqual([ln.a, ln.b], [{ x: 1000, y: 1000 }, { x: 1100, y: 1000 }]);
});

test("COPYBASE asks the base point first; PASTECLIP then places that point", () => {
  const t = setup();
  clearClip();
  const [ln] = t.add({ type: "line", ...L0, a: { x: 0, y: 0 }, b: { x: 100, y: 0 } });
  t.type("COPYBASE", "100,0");            // nothing selected: base point first, then the selection prompt
  assert.match(t.eng.prompt, /Select objects/);
  t.eng.cancel(true);
  assert.equal(CLIP.length, 0);
  t.sel([ln.id]);
  t.type("COPYBASE", "100,0");            // with a preselection: base point, then copied
  assert.deepEqual(CLIPBASE, { x: 100, y: 0 });
  assert.match(t.log.at(-1), /Copied 1 object\(s\) with a base point/);
  t.sel([]);
  t.type("PASTECLIP", "500,500");
  const pasted = all(t.drawing).filter((e) => e.type === "line")[1];
  assert.deepEqual([pasted.a, pasted.b], [{ x: 400, y: 500 }, { x: 500, y: 500 }]);  // the right end sits on 500,500
  // a plain COPYCLIP afterwards forgets the base point
  t.sel([ln.id]); t.type("COPYCLIP");
  assert.equal(CLIPBASE, null);
});

test("PASTEBLOCK pastes as one new block (A$C… name), nested blocks and attributes kept; one undo removes block and copy", () => {
  const t = setup();
  // a small block with an attribute, then copied together with a line
  t.add({ type: "line", ...L0, a: { x: 0, y: 0 }, b: { x: 50, y: 0 } });
  t.sel(t.drawing.doc.order.slice());
  t.type("B", "TAG", "0,0");
  const inner = all(t.drawing)[0];
  t.add({ type: "attdef", ...L0, p: { x: 0, y: 0 }, h: 10, rot: 0, tag: "CODE", prompt: "Code", value: "C1", hAlign: "left", vAlign: "baseline" });
  const [ln] = t.add({ type: "line", ...L0, a: { x: 200, y: 100 }, b: { x: 300, y: 100 } });
  const ids = [inner.id, ln.id, t.drawing.doc.order.find((id) => t.drawing.get(id).type === "attdef")];
  t.sel(ids);
  t.type("COPYBASE", "200,100");
  t.sel([]);
  const before = Object.keys(t.drawing.doc.blocks).length;
  t.type("PASTEBLOCK", "1000,0");
  const blocks = Object.values(t.drawing.doc.blocks).filter(Boolean);
  assert.equal(blocks.length, before + 1);
  const def = blocks.find((b) => b.name.startsWith("A$C"));
  assert.match(def.name, /^A\$C[0-9A-Z]{8}$/);
  assert.deepEqual(def.base, { x: 200, y: 100 });
  assert.equal(def.ents.length, 3);
  assert.ok(def.ents.some((k) => k.type === "insert" && E.getBlock(k.block)?.name === "TAG"));   // the nested block still points at TAG
  const ins = all(t.drawing).find((e) => e.type === "insert" && e.block === def.id);
  assert.deepEqual(ins.p, { x: 1000, y: 0 });
  assert.deepEqual(ins.attrs, { CODE: "C1" });
  assert.deepEqual(t.selection(), [ins.id]);
  // the line from (200,100)-(300,100) shows at (1000,0)-(1100,0)
  const kids = E.insertChildren(ins).filter((k) => k.type === "line" && k.a.y === 0 && k.a.x === 1000);
  assert.equal(kids.length, 1);
  assert.deepEqual(kids[0].b, { x: 1100, y: 0 });
  assert.equal(t.drawing.undo(), "Paste as block");
  assert.equal(Object.values(t.drawing.doc.blocks).filter(Boolean).length, before);
  assert.ok(!all(t.drawing).some((e) => e.type === "insert" && e.block === def.id));
});

test("empty clipboard: PASTECLIP and PASTEBLOCK say so and change nothing", () => {
  const t = setup();
  CLIP = []; CLIPB = []; CLIPBASE = null;
  t.type("PASTEBLOCK");
  assert.match(t.log.at(-1), /clipboard is empty/);
  t.type("PASTECLIP");
  assert.match(t.log.at(-1), /clipboard is empty/);
  assert.equal(t.drawing.canUndo(), false);
});

test("new host commands and aliases exist: PROPERTIES (PR, MO), CLEANSCREENON/OFF, COMMANDLINE/HIDE, TEXTSCR, CUI", () => {
  const names = new Set(commandList().map((c) => c.name));
  for (const n of ["PROPERTIES", "CLEANSCREENON", "CLEANSCREENOFF", "COMMANDLINE", "COMMANDLINEHIDE", "TEXTSCR", "CUI", "CUTCLIP", "COPYBASE", "PASTEBLOCK"]) assert.ok(names.has(n), n);
  assert.equal(DEFAULT_ALIASES.PR, "PROPERTIES");
  assert.equal(DEFAULT_ALIASES.MO, "PROPERTIES");
  const hosted = [];
  const drawing = new Drawing(createDocument());
  const eng = new CommandEngine({ drawing, units: () => ({ format: "mm", precision: 2 }), view: {}, selection: () => [], setSelection() {}, clipboard: {}, host: (n) => hosted.push(n), onLog() {} });
  for (const n of ["PR", "CLEANSCREENON", "CLEANSCREENOFF", "COMMANDLINEHIDE", "COMMANDLINE", "TEXTSCR", "CUI"]) eng.submitText(n);
  assert.deepEqual(hosted, ["PROPERTIES", "CLEANSCREENON", "CLEANSCREENOFF", "COMMANDLINEHIDE", "COMMANDLINE", "TEXTSCR", "CUI"]);
});
