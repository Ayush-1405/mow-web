# Mood Design Studio — keyboard shortcuts (spec §6)

**Date:** 2026-12-02. **Code:** `frontend/src/studio/core/shortcuts.js` (the engine), `frontend/src/screens/studio/shortcuts.jsx`
(the reference and the editor). **Tests:** `tests/studio_shortcuts.test.mjs` (node), `dev/e2e_shortcuts.mjs` (real keys in Edge).

The same list is inside the Studio: **Help › Keyboard and mouse reference** (searchable). To change keys use
**Tools › Keyboard shortcuts…**, or type `CUI`.

## How it works

- **One central map** from key combinations to actions. Menus, ribbon tooltips and the status bar show the keys of the
  profile in use, so a changed key shows everywhere.
- **Where the key is pressed decides.**
  - Over the drawing, every key works.
  - In a text field, or in the command line with text in it, the editing keys belong to the text: Ctrl+A / C / V / X / Z / Y,
    Ctrl+Shift+V (paste as plain text), Ctrl+arrows. Ctrl+S, Ctrl+P and the function keys still work there.
  - In an open dialog, the dialog has its own keys.
- **Typing is never taken over.**
  - Letters, numbers, Space and Shift+letter always type: over the drawing they go to the command line.
  - AltGr characters (Ctrl+Alt on Windows: `@`, `€`, `{` on many keyboards) are typing, not shortcuts.
- **Profiles.**
  - The default is "AutoCAD (default)". A new profile starts as a copy of the one in use.
  - A profile stores only what differs from the defaults. "Reset all keys to defaults" clears it; "Default" on a row resets one
    action.
  - Profiles are kept in this browser's preferences (per computer), like the other Studio preferences.
- **Conflicts.**
  - Giving a key that another action already has asks first. **Replace** takes it from the other action.
  - Stored data that still has a double key is shown as a conflict; only the first action runs.
- **Refused keys.**
  - Keys that only type.
  - Enter, Esc and Tab on their own.
  - Keys the browser keeps (below).

## Keys the browser keeps

In a normal browser tab, Chromium-based browsers (Edge, Chrome) never pass these keys to the page. They are taken from
Chromium's list of reserved keys:
- Ctrl+N, Ctrl+Shift+N, Ctrl+T, Ctrl+Shift+T;
- Ctrl+W, Ctrl+Shift+W, Ctrl+F4, Alt+F4;
- Ctrl+Tab, Ctrl+Shift+Tab, Ctrl+PageUp, Ctrl+PageDown;
- Ctrl+Shift+Q, Alt+Tab.

In full screen, F11 also stays with the browser (it leaves full screen). In a window of an installed app, the page receives all
of them.

Every action that uses one of these keys also has a key that always works:

| Action | AutoCAD key | Always works |
|---|---|---|
| New drawing | Ctrl+N | **Alt+N** |
| Next / previous drawing | Ctrl+Tab / Ctrl+Shift+Tab | **Ctrl+F6 / Ctrl+Shift+F6** (also AutoCAD's) |
| Object snap tracking | F11 | **Alt+F11** (in full screen) |

**Honest limit:** the browser test sends keys through the browser's DevTools connection, which hands them straight to the page.
It therefore shows that the substitutes work and that Ctrl+Tab works when the page receives it. It cannot show what the
browser does with a key a person presses. The reserved list therefore comes from Chromium, not from a test. Firefox and Safari
are not tested.

## Default keys

| Key | Action | Status | Without the keyboard |
|---|---|---|---|
| F1 | Help for the running command (or the command list) | Working | Help › Command reference |
| F2 | Expanded command history | Working | TEXTSCR; double-click the history |
| F3 | Object snap on / off | Working | Status bar OSNAP |
| F4 | 3D object snap | **Not built** (3D, Phase 8): the key explains this | — |
| F5 | Next isometric plane | **Not built** (isometric drafting) | — |
| F6 | Dynamic UCS | **Not built** (3D, Phase 8) | — |
| F7 | Grid | Working | GRID; View › Grid |
| F8 | Ortho (turns polar tracking off) | Working | ORTHO; status bar |
| F9 | Grid snap | Working | SNAP; status bar |
| F10 | Polar tracking (turns ortho off) | Working | Status bar POLAR |
| F11, Alt+F11 | Object snap tracking | Working | Status bar OTRACK |
| F12 | Dynamic input | **Not built**: the command line does the same | — |
| Ctrl+N, Alt+N | New drawing | Working (Alt+N in a browser tab) | File › New drawing |
| Ctrl+O | Open | Working | File › Open |
| Ctrl+S | Save | Working | SAVE; File › Save |
| Ctrl+Shift+S | Save as a copy | Working | File › Save as copy |
| Ctrl+P | Plot to PDF | Working | PLOT |
| Ctrl+Z / Ctrl+Y | Undo / Redo | Working | U, REDO |
| Ctrl+A | Select all eligible objects (visible, unlocked layers) | Working | SELECTALL |
| Ctrl+C / X / V | Copy / Cut / Paste | Working | COPYCLIP / CUTCLIP / PASTECLIP |
| Ctrl+Shift+C | Copy with base point | Working | COPYBASE |
| Ctrl+Shift+V | Paste as block (new block named `A$C…`) | Working | PASTEBLOCK |
| Ctrl+Shift+A | Group selection on / off | Working when the page gets the key (tested by sending it to the page; Chrome and Edge may keep it for tab search: not checked in a real window) | PICKSTYLE; Tools › Group selection |
| Ctrl+Tab, Ctrl+F6 / Ctrl+Shift+Tab, Ctrl+Shift+F6 | Next / previous drawing | Working (F6 keys in a browser tab) | Window menu; click a tab |
| Ctrl+0 | Clean screen (no ribbon, no side panel) | Working | CLEANSCREENON / OFF; View menu; status bar ⛶ |
| Ctrl+1 | Properties panel on / off | Working | PROPERTIES (PR, MO) |
| Ctrl+2 | Design content (blocks and styles of other drawings) | **Not built**: INSERT places this drawing's blocks | — |
| Ctrl+3 | Tool palettes | **Not built**: the ribbon has the tools | — |
| Ctrl+4 | Sheet set manager | **Not built**: layout tabs and PUBLISH list the sheets | — |
| Ctrl+8 | Calculator | Working | CAL (QC) |
| Ctrl+9 | Command line on / off. When hidden, typing still works in a line that appears over the drawing. | Working | COMMANDLINE / COMMANDLINEHIDE |

**23 of the 30 rows of §6 work.** The other 7 keep their key: pressing one says what is missing, and the browser does not
switch tabs.

## Fixed keys (not configurable)

| Key | What it does |
|---|---|
| Esc | Cancel the command; when no command runs, clear the selection |
| Enter | Confirm; on an empty command line, repeat the last command |
| Space | Same as Enter, except while typing text or inside a feet-inches value (`7' 4 1/2"`) |
| Del | Erase the selection (when no command runs) |
| Up / Down | Command line history (also from over the drawing), or move through the suggestions |
| Tab | Take the highlighted command suggestion |
| Shift (held) | While giving a point: ortho reversed for as long as Shift is held (AutoCAD's temporary override) |
| Right-click | Menu for the moment: Enter / Cancel / options during a command; repeat, edit and zoom otherwise |

## Not done yet (§6)

- Tab cycling between dynamic input fields: dynamic input itself is not built (F12).
- Ctrl+click to select a part of an object (a polyline segment).
- Tests in Firefox and Safari, and in a real full-screen window with a person pressing the keys.
