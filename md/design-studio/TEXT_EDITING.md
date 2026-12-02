# Mood Design Studio — editing text in place (double-click, TEXTEDIT)

**Date:** 2026-12-02. First of the four "work like AutoCAD" batches the Owner asked for:
1. editing text in place (this one);
2. the Dimension Style Manager;
3. the Text Style and Layer dialogs;
4. the other double-click editors.

**Code:**
- `frontend/src/studio/core/textedit.js`: what is edited on each object, and how the edit applies.
- `core/commands.js`: TEXTEDIT, with aliases ED and DDEDIT.
- `controller.js`: double-click.
- `screens/studio/textedit.jsx`: the in-place editor and the Text Editor ribbon tab.
- `core/entities.js`: `<>` in dimension text.

**Tests:**
- `tests/studio_textedit.test.mjs` (7 tests).
- `dev/e2e_textedit.mjs` (Edge, 23 checks, real double-clicks).
- The command sweep (1 new scenario).

## What a double-click does

| Double-click on | What happens |
|---|---|
| Single-line text | It is edited where it is drawn: same place, size, angle and font, with the whole text selected (as AutoCAD). Type over it. **Enter** keeps it. |
| Multiline text (MText) | The same, and the **Text Editor** tab appears on the ribbon. **Enter** starts a new line. **Ctrl+Enter**, a click outside the text, or **Close Text Editor** keeps it. |
| A dimension | Its text is edited in place, with the measurement (for example 1200) shown and selected. `<>` stands for the measurement: `<> MAX` shows "1200 MAX" and follows the dimension when it changes. Clearing the text, or typing `<>` or the measurement itself, goes back to the plain measurement. |
| A leader (note) | Its note is edited in place, with the Text Editor tab. |
| A table cell | That cell is edited in place. **Tab** and **Shift+Tab** keep it and go to the next or previous cell; the hidden cells of merged ranges are skipped. A click outside ends it. |
| Any other object | It is selected and the Properties panel opens. AutoCAD's own editors for blocks with attributes, hatches and polylines come in batch 4. |

Also, while editing:
- **Esc** leaves the text as it was, and **Ctrl+Z** afterwards takes back the whole edit (one undo step).
- **Emptied text.** Text or multiline text emptied completely is deleted, as AutoCAD does with empty MText.
- **Small text.** Text too small to read on screen (under 11 pixels) is edited enlarged, from the same corner.
- **The original.** While text or multiline text is edited, the original is not drawn: the editor shows it. For a dimension or a note, only the old text is covered; the lines stay.

## The Text Editor tab

Shown while multiline text or a note is edited (AutoCAD's contextual tab, in green). It has:
- **Style:** the text style, and the height (in the drawing's unit, or type one: 15cm).
- **Formatting:** the width factor. MText only.
- **Paragraph:** the justification (Top Left … Bottom Right), and the width of the text box. MText only.

For a leader note the tab shows only Style, Insert and Close: a note keeps no width factor or justification of its own.
- **Insert:** symbols (°, ±, Ø, ≈, ², ³, ℄, ≠), placed where the cursor is.
- **Close Text Editor.**

The settings apply to **the whole text object**. Bold, italic, a different font or colour for a few words (AutoCAD's character
formatting) are not built: the Studio's text keeps one look per object.

## TEXTEDIT typed

`TEXTEDIT`, `ED` or `DDEDIT`:
- **Picking.** Click text, a dimension, a leader or a table cell. The command keeps asking for the next object until Enter, as
  AutoCAD's TEXTEDITMODE Multiple. **U** takes back the last edit.
- **A double-click** edits that one object, then the command ends.
- **Typing instead of editing on screen.** At the "Edit text" prompt you can type the new text in the command line. `\P`
  starts a new line, as in AutoCAD.

## Not done yet

- Character formatting (bold, italic, underline, font or colour for part of a text), stacking by the Text Editor tab, columns,
  numbered lists, Find and Replace, spell check.
- Editing attribute definitions and block attributes in place: batch 4 (the attribute editor).
- Table cell formatting from a Table Cell ribbon tab.
- Firefox and Safari: the editor was tried in Edge only.
