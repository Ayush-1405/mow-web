// Mood Design Studio — the keyboard shortcut engine (spec §6).
// One central, configurable map from key combinations ("chords") to actions. It knows:
//   - which keys the browser keeps for itself in a normal tab (they get tested substitutes),
//   - which keys only type (letters, digits, Space…: they always go to the command line or the field),
//   - which keys are fixed CAD habits (Esc, Enter, Space, Del, arrows, Tab),
//   - where the key was pressed (drawing, command line, a text field), so typing in a field is never taken over,
// and it keeps named profiles (overrides of the defaults) that the user can change, check for conflicts, and reset.
// Pure module: no DOM, no React; the screen passes keyboard events and runs the chosen action.

/** Modifier order in a chord: Ctrl+Alt+Shift+Key. Mac Cmd counts as Ctrl. */
const MOD_ORDER = ["Ctrl", "Alt", "Shift"];
export const MAX_PROFILES = 20;
export const MAX_KEYS_PER_ACTION = 4;
export const DEFAULT_PROFILE = "AutoCAD (default)";

const NAMED = {
  " ": "Space", Space: "Space", Spacebar: "Space", Ins: "Ins", Escape: "Esc", Esc: "Esc", Delete: "Del", Del: "Del", Insert: "Ins", Backspace: "Backspace", Tab: "Tab", Enter: "Enter",
  ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Up: "Up", Down: "Down", Left: "Left", Right: "Right",
  PageUp: "PageUp", PageDown: "PageDown", Home: "Home", End: "End",
};
const CODE_PUNCT = { Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", Backquote: "`" };
const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta", "AltGraph", "OS", "CapsLock", "NumLock", "ScrollLock", "Fn", "Hyper", "Super"]);
const KEY_RE = /^(F([1-9]|1[0-9]|2[0-4])|[A-Z]|[0-9]|Space|Esc|Del|Ins|Backspace|Tab|Enter|Up|Down|Left|Right|PageUp|PageDown|Home|End|[-=[\]\\;',./`])$/;

/** The key part of an event: "S", "7", "F3", "Space", "PageDown", "/" … (null for a bare modifier). */
function keyName(e) {
  const k = e.key;
  if (!k || MODIFIER_KEYS.has(k)) return null;
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(k)) return k;
  if (NAMED[k]) return NAMED[k];
  const code = e.code || "";
  // letters and digits by position when the character is not a plain one (Shift+1 = "!", Alt+N on a Mac = "˜")
  if (/^[a-z]$/i.test(k)) return k.toUpperCase();
  if (/^[0-9]$/.test(k)) return k;
  let m = /^Key([A-Z])$/.exec(code); if (m) return m[1];
  m = /^(?:Digit|Numpad)([0-9])$/.exec(code); if (m) return m[1];
  if (CODE_PUNCT[code]) return CODE_PUNCT[code];
  return null;
}

/** True when the key press produces a character through AltGr (Ctrl+Alt on Windows: "@" "€" "{" on many layouts). */
export function isAltGrChar(e) {
  if (e.key?.length !== 1) return false;
  if (e.getModifierState?.("AltGraph")) return true;
  return !!(e.ctrlKey && e.altKey && !/^[a-z0-9]$/i.test(e.key));
}

/** "Ctrl+Shift+S" for a keyboard event; null for a bare modifier or an AltGr character (that is typing). */
export function chordFromEvent(e) {
  if (!e || isAltGrChar(e)) return null;
  const key = keyName(e);
  if (!key) return null;
  const mods = [];
  if (e.ctrlKey || e.metaKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  return [...mods, key].join("+");
}

/** Canonical form of a typed chord ("ctrl + shift + s", "Cmd+S", "esc") or null when it is not one. */
export function normalizeChord(s) {
  if (typeof s !== "string" || !s.trim() || s.length > 40) return null;
  const raw = s.trim();
  // the key may itself be "+"-free punctuation; split on "+" between words
  const parts = raw.split(/\s*\+\s*/).filter(Boolean);
  if (!parts.length) return null;
  const mods = new Set();
  let key = null;
  for (const p of parts) {
    const l = p.toLowerCase();
    if (["ctrl", "control", "cmd", "command", "meta", "⌘"].includes(l)) mods.add("Ctrl");
    else if (["alt", "option", "opt"].includes(l)) mods.add("Alt");
    else if (l === "shift") mods.add("Shift");
    else {
      if (key) return null;
      const named = Object.entries(NAMED).find(([k]) => k.toLowerCase() === l)?.[1];
      key = named || (/^f\d{1,2}$/.test(l) ? l.toUpperCase() : p.length === 1 ? p.toUpperCase() : null);
      if (!key && l === "delete") key = "Del";
      if (!key && l === "escape") key = "Esc";
      if (!key) return null;          // a word that is neither a modifier nor a key
    }
  }
  if (!key || !KEY_RE.test(key)) return null;
  return [...MOD_ORDER.filter((m) => mods.has(m)), key].join("+");
}

const modsOf = (chord) => chord.split("+").slice(0, -1);
const keyOf = (chord) => chord.split("+").pop();
const isFKey = (k) => /^F\d+$/.test(k);

/**
 * Keys the browser keeps in a normal tab: the page never receives them (Chromium's reserved accelerators for tabs and windows),
 * or receives them only in full screen / an installed-app window. Each needs a substitute.
 */
export const RESERVED = {
  "Ctrl+N": "the browser opens a new window", "Ctrl+Shift+N": "the browser opens a private window", "Ctrl+T": "the browser opens a new tab",
  "Ctrl+Shift+T": "the browser reopens a closed tab", "Ctrl+W": "the browser closes the tab", "Ctrl+Shift+W": "the browser closes the window",
  "Ctrl+F4": "the browser closes the tab", "Alt+F4": "Windows closes the window", "Ctrl+Tab": "the browser switches tabs",
  "Ctrl+Shift+Tab": "the browser switches tabs", "Ctrl+PageDown": "the browser switches tabs", "Ctrl+PageUp": "the browser switches tabs",
  "Ctrl+Shift+Q": "the browser quits", "Alt+Tab": "Windows switches programs", "Alt+Shift+Tab": "Windows switches programs",
};
export const reservedReason = (chord) => RESERVED[chord] || null;

/** Keys that are not configurable: CAD habits handled by the workspace itself (shown in the reference). */
export const FIXED_KEYS = [
  ["Esc", "Cancel the command; when no command runs, clear the selection"],
  ["Enter", "Confirm the step; on an empty command line, repeat the last command"],
  ["Space", "Same as Enter (except while typing text, or inside a feet-inches value like 7' 4\")"],
  ["Del", "Erase the selected objects (when no command runs)"],
  ["Up / Down", "Command line: the commands and values typed before (or move through the suggestions)"],
  ["Tab", "Command line: take the highlighted suggestion"],
  ["Shift (held)", "While giving a point: ortho on for as long as Shift is held (off, if ortho is on)"],
  ["Any letter or number", "Goes to the command line: L Enter starts LINE"],
];
export const MOUSE = [
  ["Mouse wheel", "Zoom at the cursor"], ["Wheel-drag (middle button)", "Pan"], ["Double-click the wheel", "Zoom extents"],
  ["Drag left → right", "Window selection (objects fully inside)"], ["Drag right → left", "Crossing selection (objects touched)"],
  ["Shift + click / drag", "Remove from the selection"], ["Drag a blue grip", "Stretch / move that point (snaps apply)"],
  ["Right-click", "Menu for the moment: Enter / Cancel / options during a command; repeat, edit and zoom otherwise"],
  ["Layout tab: drag a viewport", "Move it on the sheet"], ["Layout tab: Ctrl + drag a viewport", "Pan the drawing inside it"],
];

/** True for a chord that only types (no Ctrl / Alt, not a function key): it belongs to the command line or the field. */
export function isTypingChord(chord) {
  const mods = modsOf(chord);
  if (mods.includes("Ctrl") || mods.includes("Alt")) return false;
  return !isFKey(keyOf(chord));
}

/** Text-editing keys: inside a field (or a command line with text) they edit the text, never the drawing. */
const TEXT_EDIT = new Set([
  "Ctrl+A", "Ctrl+C", "Ctrl+V", "Ctrl+X", "Ctrl+Z", "Ctrl+Y", "Ctrl+Shift+Z", "Ctrl+Shift+V", "Ctrl+Backspace", "Ctrl+Del",
  "Ctrl+Left", "Ctrl+Right", "Ctrl+Home", "Ctrl+End", "Ctrl+Shift+Left", "Ctrl+Shift+Right", "Ctrl+Shift+Home", "Ctrl+Shift+End",
]);

// ------------------------------------------------------------------ actions
// a: what runs ("ui:name" | "cmd:NAME" | "pref:name"); cmd / menu: the same thing without the keyboard (spec: command and
// toolbar equivalents); status "working" or "planned" (the key is kept for it and explains what is missing).
const A = (id, group, label, keys, a, more = {}) => ({ id, group, label, keys, a, status: "working", ...more });
export const ACTIONS = [
  A("help", "Help", "Help for the current command (or the command list)", ["F1"], "ui:contextHelp", { cmd: "HELP", menu: "Help › Command reference" }),
  A("history", "Command line", "Expanded command history", ["F2"], "ui:history", { cmd: "TEXTSCR", menu: "double-click the history" }),
  A("osnap", "Drafting aids", "Object snap on / off", ["F3"], "pref:osnapOn", { cmd: "OSNAP (settings)", menu: "Status bar › OSNAP" }),
  A("osnap3d", "Drafting aids", "3D object snap", ["F4"], null, { status: "planned", note: "comes with 3D (Phase 8)" }),
  A("isoplane", "Drafting aids", "Next isometric plane", ["F5"], null, { status: "planned", note: "isometric drafting is not built yet" }),
  A("dynucs", "Drafting aids", "Dynamic UCS", ["F6"], null, { status: "planned", note: "comes with 3D (Phase 8)" }),
  A("grid", "Drafting aids", "Grid display on / off", ["F7"], "pref:grid", { cmd: "GRID", menu: "View › Grid; status bar › GRID" }),
  A("ortho", "Drafting aids", "Ortho on / off (turns polar tracking off)", ["F8"], "pref:ortho", { cmd: "ORTHO", menu: "Status bar › ORTHO" }),
  A("snap", "Drafting aids", "Grid snap on / off", ["F9"], "pref:snap", { cmd: "SNAP", menu: "Status bar › SNAP" }),
  A("polar", "Drafting aids", "Polar tracking on / off (turns ortho off)", ["F10"], "pref:polar", { menu: "Status bar › POLAR" }),
  A("otrack", "Drafting aids", "Object snap tracking on / off", ["F11", "Alt+F11"], "pref:otrack", { menu: "Status bar › OTRACK", note: "in full screen the browser uses F11 to leave full screen: use Alt+F11 there" }),
  A("dyn", "Drafting aids", "Dynamic input", ["F12"], null, { status: "planned", note: "dynamic input (fields at the cursor) is not built yet; the command line does the same" }),
  A("new", "File", "New drawing", ["Ctrl+N", "Alt+N"], "ui:new", { menu: "File › New drawing" }),
  A("open", "File", "Open a drawing", ["Ctrl+O"], "ui:open", { menu: "File › Open" }),
  A("save", "File", "Save", ["Ctrl+S"], "ui:save", { cmd: "SAVE", menu: "File › Save" }),
  A("saveAs", "File", "Save as a copy", ["Ctrl+Shift+S"], "ui:saveCopy", { menu: "File › Save as copy" }),
  A("plot", "File", "Plot to PDF", ["Ctrl+P"], "cmd:PLOT", { cmd: "PLOT", menu: "File › Plot to PDF" }),
  A("undo", "Edit", "Undo", ["Ctrl+Z"], "ui:undo", { cmd: "UNDO (U)", menu: "Edit › Undo" }),
  A("redo", "Edit", "Redo", ["Ctrl+Y"], "ui:redo", { cmd: "REDO", menu: "Edit › Redo" }),
  A("selectAll", "Edit", "Select all eligible objects (unlocked, visible layers)", ["Ctrl+A"], "cmd:SELECTALL", { cmd: "SELECTALL", menu: "Edit › Select all" }),
  A("pickstyle", "Edit", "Group selection on / off (PICKSTYLE)", ["Ctrl+Shift+A"], "pref:pickstyle", { cmd: "PICKSTYLE", menu: "Tools › Group selection" }),
  A("copy", "Edit", "Copy to the clipboard", ["Ctrl+C"], "cmd:COPYCLIP", { cmd: "COPYCLIP", menu: "Edit › Copy" }),
  A("cut", "Edit", "Cut to the clipboard", ["Ctrl+X"], "cmd:CUTCLIP", { cmd: "CUTCLIP", menu: "Edit › Cut" }),
  A("paste", "Edit", "Paste", ["Ctrl+V"], "cmd:PASTECLIP", { cmd: "PASTECLIP", menu: "Edit › Paste" }),
  A("copyBase", "Edit", "Copy with base point", ["Ctrl+Shift+C"], "cmd:COPYBASE", { cmd: "COPYBASE", menu: "Edit › Copy with base point" }),
  A("pasteBlock", "Edit", "Paste as block", ["Ctrl+Shift+V"], "cmd:PASTEBLOCK", { cmd: "PASTEBLOCK", menu: "Edit › Paste as block" }),
  A("nextDrawing", "Window", "Next drawing tab", ["Ctrl+Tab", "Ctrl+F6"], "ui:nextTab", { menu: "click a drawing tab" }),
  A("prevDrawing", "Window", "Previous drawing tab", ["Ctrl+Shift+Tab", "Ctrl+Shift+F6"], "ui:prevTab", { menu: "click a drawing tab" }),
  A("cleanScreen", "Window", "Clean screen (hide the ribbon and side panel)", ["Ctrl+0"], "ui:cleanScreen", { cmd: "CLEANSCREENON / CLEANSCREENOFF", menu: "View › Clean screen; status bar ⛶" }),
  A("properties", "Window", "Properties panel on / off", ["Ctrl+1"], "ui:toggleProps", { cmd: "PROPERTIES", menu: "the ◂ ▸ button of the panel" }),
  A("designCenter", "Window", "Design content (blocks and styles of other drawings)", ["Ctrl+2"], null, { status: "planned", note: "the content browser is not built yet; INSERT places blocks of this drawing" }),
  A("toolPalettes", "Window", "Tool palettes", ["Ctrl+3"], null, { status: "planned", note: "tool palettes are not built yet; the ribbon has the tools" }),
  A("sheetSet", "Window", "Sheet set manager", ["Ctrl+4"], null, { status: "planned", note: "not built yet; the layout tabs and PUBLISH list the sheets" }),
  A("calculator", "Window", "Calculator", ["Ctrl+8"], "cmd:CAL", { cmd: "CAL (QC)", menu: "Tools › Calculator" }),
  A("commandLine", "Window", "Command line on / off", ["Ctrl+9"], "ui:toggleCommandLine", { cmd: "COMMANDLINE / COMMANDLINEHIDE", menu: "View › Command line" }),
  A("shortcuts", "Help", "Keyboard shortcuts and profiles", [], "ui:shortcuts", { cmd: "CUI", menu: "Tools › Keyboard shortcuts" }),
  A("fullscreen", "Window", "Browser full screen", [], "ui:fullscreen", { menu: "View › Full screen; header ⛶" }),
];
export const ACTION_BY_ID = new Map(ACTIONS.map((a) => [a.id, a]));
const DEFAULT_KEYS = Object.fromEntries(ACTIONS.map((a) => [a.id, a.keys]));

// ------------------------------------------------------------------ profiles (stored in the user's preferences)
// { active: name, profiles: { [name]: { [actionId]: [chords] } } } — a profile holds only what differs from the defaults.
const cleanName = (n) => (typeof n === "string" ? [...n].filter((c) => c.charCodeAt(0) >= 32).join("").trim().slice(0, 60) : "");
export function sanitizeShortcutPrefs(raw) {
  const out = { active: DEFAULT_PROFILE, profiles: { [DEFAULT_PROFILE]: {} } };
  if (!raw || typeof raw !== "object") return out;
  const src = raw.profiles && typeof raw.profiles === "object" ? raw.profiles : {};
  for (const [n, map] of Object.entries(src).slice(0, MAX_PROFILES + 1)) {
    const name = cleanName(n);
    if (!name || !map || typeof map !== "object" || Object.keys(out.profiles).length > MAX_PROFILES) continue;
    const p = {};
    for (const [id, keys] of Object.entries(map)) {
      if (!ACTION_BY_ID.has(id) || !Array.isArray(keys)) continue;
      const ks = [...new Set(keys.map(normalizeChord).filter((c) => c && !isTypingChord(c)))].slice(0, MAX_KEYS_PER_ACTION);
      p[id] = ks;
    }
    out.profiles[name] = { ...(out.profiles[name] || {}), ...p };
  }
  const act = cleanName(raw.active);
  if (act && out.profiles[act]) out.active = act;
  return out;
}
const profileOf = (sp) => sp.profiles[sp.active] || {};
export const keysFor = (sp, id) => profileOf(sp)[id] ?? DEFAULT_KEYS[id] ?? [];
export const isChanged = (sp, id) => Object.prototype.hasOwnProperty.call(profileOf(sp), id) && JSON.stringify(profileOf(sp)[id]) !== JSON.stringify(DEFAULT_KEYS[id]);

/** chord → action id for the active profile, and the chords given to more than one action. */
export function keymap(sp) {
  const byChord = new Map(), conflicts = [];
  for (const a of ACTIONS) {
    for (const c of keysFor(sp, a.id)) {
      if (byChord.has(c)) {
        const known = conflicts.find((x) => x.chord === c);
        if (known) known.ids.push(a.id); else conflicts.push({ chord: c, ids: [byChord.get(c), a.id] });
      } else byChord.set(c, a.id);
    }
  }
  return { byChord, conflicts, sp };
}

/** Can this chord be given to this action? { ok, chord, error?, conflict? (the action that has it now) } */
export function checkAssign(sp, id, chordText) {
  const chord = normalizeChord(chordText);
  if (!ACTION_BY_ID.has(id)) return { ok: false, error: "Unknown action." };
  if (!chord) return { ok: false, error: `"${chordText}" is not a key combination.` };
  if (isTypingChord(chord)) return { ok: false, chord, error: `${chord} types into the command line or a field. Use Ctrl, Alt or a function key (F1–F12).` };
  if (["Esc", "Enter", "Tab"].includes(keyOf(chord)) && modsOf(chord).length === 0) return { ok: false, chord, error: `${chord} is fixed (it confirms or cancels).` };
  if (RESERVED[chord]) return { ok: false, chord, error: `${chord} cannot be used: ${RESERVED[chord]}, and the page never gets it.` };
  if (keysFor(sp, id).includes(chord)) return { ok: false, chord, error: `${chord} is already a key of this action.` };
  if (keysFor(sp, id).length >= MAX_KEYS_PER_ACTION) return { ok: false, chord, error: `An action can have up to ${MAX_KEYS_PER_ACTION} keys.` };
  const owner = keymap(sp).byChord.get(chord);
  return { ok: true, chord, conflict: owner && owner !== id ? owner : null };
}

const withProfile = (sp, fn) => {
  const prof = { ...profileOf(sp) };
  fn(prof);
  return { ...sp, profiles: { ...sp.profiles, [sp.active]: prof } };
};
/** Give the chord to the action. With replace, an action that had it loses it (otherwise a conflict is refused). */
export function assignKey(sp, id, chordText, { replace = false } = {}) {
  const r = checkAssign(sp, id, chordText);
  if (!r.ok) throw new Error(r.error);
  if (r.conflict && !replace) throw new Error(`${r.chord} is used by "${ACTION_BY_ID.get(r.conflict).label}".`);
  return withProfile(sp, (prof) => {
    if (r.conflict) prof[r.conflict] = keysFor(sp, r.conflict).filter((c) => c !== r.chord);
    prof[id] = [...keysFor(sp, id), r.chord];
  });
}
export const removeKey = (sp, id, chord) => withProfile(sp, (prof) => { prof[id] = keysFor(sp, id).filter((c) => c !== chord); });
export const resetAction = (sp, id) => withProfile(sp, (prof) => { delete prof[id]; });
export const resetAll = (sp) => ({ ...sp, profiles: { ...sp.profiles, [sp.active]: {} } });
export function newProfile(sp, nameText) {
  const name = cleanName(nameText);
  if (!name) throw new Error("Type a name for the profile.");
  if (Object.keys(sp.profiles).some((n) => n.toLowerCase() === name.toLowerCase())) throw new Error(`"${name}" already exists.`);
  if (Object.keys(sp.profiles).length > MAX_PROFILES) throw new Error(`Up to ${MAX_PROFILES} profiles.`);
  // a new profile starts as a copy of the one in use
  return { active: name, profiles: { ...sp.profiles, [name]: { ...profileOf(sp) } } };
}
export function deleteProfile(sp, name) {
  if (name === DEFAULT_PROFILE) throw new Error("The default profile cannot be deleted (Reset all brings it back to the defaults).");
  const profiles = { ...sp.profiles };
  delete profiles[name];
  return { active: sp.active === name ? DEFAULT_PROFILE : sp.active, profiles };
}
export const setActiveProfile = (sp, name) => (sp.profiles[name] ? { ...sp, active: name } : sp);

// ------------------------------------------------------------------ deciding what a key press does
/**
 * The action for a chord pressed in a place, or null (the key is left to the browser / the field / the command line).
 * where: "canvas" (the drawing or a toolbar), "cmd-empty" (the command line, nothing typed), "cmd-text" (the command line with
 * text), "field" (any other text field), "dialog" (a dialog is open: it has its own keys).
 */
export function decide(km, chord, where) {
  if (!chord || where === "dialog") return null;
  const id = km.byChord.get(chord);
  if (!id) return null;
  if (where === "field" || where === "cmd-text") {
    const k = keyOf(chord), mods = modsOf(chord);
    if (TEXT_EDIT.has(chord)) return null;                                   // the text is edited, not the drawing
    if (!isFKey(k) && !mods.includes("Ctrl") && !mods.includes("Alt")) return null;
  }
  return id;
}

/** Rows of the searchable reference: actions with their keys, then the fixed keys and the mouse. */
export function searchShortcuts(sp, query = "") {
  const q = String(query).trim().toLowerCase();
  const hit = (...xs) => !q || xs.some((x) => String(x || "").toLowerCase().includes(q));
  const actions = ACTIONS.map((a) => ({ ...a, keys: keysFor(sp, a.id), changed: isChanged(sp, a.id) }))
    .filter((a) => hit(a.label, a.group, a.cmd, a.menu, a.note, a.status, ...a.keys));
  return {
    actions,
    fixed: FIXED_KEYS.filter(([k, v]) => hit(k, v)),
    mouse: MOUSE.filter(([k, v]) => hit(k, v)),
  };
}

/** The first key of the action that runs `a` ("cmd:PLOT" → "Ctrl+P"), for menus and tooltips. */
export function keyLabelFor(sp, a) {
  const act = ACTIONS.find((x) => x.a === a);
  return act ? keysFor(sp, act.id).find((c) => !RESERVED[c]) || keysFor(sp, act.id)[0] || null : null;
}

/** Turning ortho on turns polar tracking off and the other way round (they never fight over the angle). */
export function exclusivePatch(prefs, key, value) {
  if (value && key === "ortho" && prefs.polar) return { polar: false };
  if (value && key === "polar" && prefs.ortho) return { ortho: false };
  return {};
}
