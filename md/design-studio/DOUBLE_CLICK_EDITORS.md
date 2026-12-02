# Mood Design Studio — the double-click editors

**Date:** 2026-12-02. Last of the four "work like AutoCAD" batches the Owner asked for:
1. editing text in place;
2. the Dimension Style Manager;
3. the Text Style and Layer dialogs;
4. the other double-click editors (this one).

The reference video shows AutoCAD 2023 but opens none of these, so they follow AutoCAD 2023 itself, with the ribbon on.

**Code:**
- `frontend/src/studio/controller.js` (`doubleClick`): what a double-click opens.
- `screens/studio/attedit.jsx`: the Enhanced Attribute Editor and Edit Attribute Definition.
- `studio/core/attribs.js`: a block copy's own attribute settings.
- `screens/studio/hatchedit.jsx`: the Hatch Editor ribbon tab.
- `studio/core/hatchedit.js`: the rules for changing hatches.
- `core/commands.js`: EATTEDIT, HATCHEDIT, -HATCHEDIT, HATCHSETORIGIN, HATCHTOBACK, and TEXTEDIT on an attribute definition.
- `io/dxfExport.js`, `io/dxfImport.js`: a copy's attribute settings on its ATTRIB.

**Tests:**
- `tests/studio_dblclk.test.mjs` (9 tests).
- `dev/e2e_dblclk.mjs` (Edge, 34 checks, real clicks and keys).
- The command sweep: 5 new commands.

## What a double-click opens

| Double-clicked | Opens (as AutoCAD 2023) |
|---|---|
| Text, multiline text, a dimension, a leader, a table cell | Edited in place (TEXTEDIT, batch A). |
| A block with attributes | The **Enhanced Attribute Editor**. |
| An attribute definition | **Edit Attribute Definition**. |
| A hatch | The hatch is selected and the **Hatch Editor** ribbon tab shows. |
| A polyline | **PEDIT**, with that polyline. |
| Anything else (lines, circles, a block without attributes …) | Properties, as before. AutoCAD opens the block editor for a block without attributes; the Studio has none yet. |

Locked layers and read-only revisions open Properties instead of an editor.

## Enhanced Attribute Editor (EATTEDIT)

| Part | What it does |
|---|---|
| Block, Tag | The block's name; the selected attribute's tag. |
| Select block | The dialog closes; pick another block. If there are changes not yet applied, it first asks "Do you want to apply the changes?" (Yes / No / Cancel). |
| **Attribute** tab | Tag / Prompt / Value of every attribute (invisible ones marked). **Value:** type the new value. Enter moves on to the next attribute. |
| **Text Options** tab | Text Style, Justification, Height, Rotation, Width Factor. A new justification keeps the text where it is, as AutoCAD does. Oblique Angle, Backwards, Upside down and Annotative are shown greyed out and say "not built yet". |
| **Properties** tab | Layer, Linetype, Color (with Select Color...), Lineweight. Plot style is greyed out: the Studio has no plot styles. |
| Apply, OK, Cancel | Changes wait for Apply or OK and are one undo step. |

**A copy's own attribute settings (new).** As in AutoCAD, Text Options and Properties change this copy only:
- The settings are kept in the block's own coordinates, so they move, turn and scale with the copy.
- Only what differs from the attribute definition is kept. Redefining the block still changes everything else.
- **DXF:** they are written on the copy's ATTRIB (position, height, rotation, justification, width factor, style, layer, colour, linetype, lineweight).
- **Import:** an ATTRIB that AutoCAD moved, turned or resized in one copy now stays where AutoCAD put it. Before this batch it went back to the definition's place. Its layer and colour still follow the block, as before.

## Edit Attribute Definition

Tag (one word, made upper case), Prompt, Default. It opens on a double-click on an attribute definition, or when TEXTEDIT (ED) picks one.

## Hatch Editor (ribbon tab; HATCHEDIT, HE)

The tab shows, and is picked, while only hatches are selected. Another tab can be picked meanwhile, and a click on Hatch Editor brings it back. Every change applies at once to every selected hatch and is one undo step. With different values the box shows `*VARIES*`.

| Group | What it does |
|---|---|
| Boundaries | **Recreate:** closed polylines around the hatch, on its layer. |
| Pattern | The gallery of the Studio's patterns, drawn by the same code that hatches the drawing. A pattern read from an AutoCAD file is shown by name and kept until another is chosen. |
| Properties | **Type** (Solid, Pattern; Gradient and User defined greyed out), **Color** (ByLayer, the standard colours, Select Colors...), **Angle**, **Scale**, **Layer**. Background (and transparency) greyed out. |
| Origin | **Set Origin** (click a point: HATCHSETORIGIN). **Origin:** Bottom Left, Bottom Right, Top Left, Top Right, Center, Use Current Origin (back to the drawing's 0,0). |
| Options | **Match Properties:** pick a hatch; its pattern, scale and angle are copied, the origin stays. **Draw order:** Send to Back, Bring to Front. Associative and Annotative greyed out. |
| Close | **Close Hatch Editor:** the selection is cleared and the tab goes. Esc does the same. |

**Commands:**
- **HATCHEDIT (HE):** select a hatch; the tab shows.
- **-HATCHEDIT:** the same at the command line: Properties (pattern, scale, angle), recreate Boundary, Origin (Use current / Set new: a point or BL, BR, TL, TR, C), DRaw order.
- **HATCHSETORIGIN:** select hatches, then a point or a corner.
- **HATCHTOBACK:** every hatch in the drawing goes behind the other objects.

## Polyline (PEDIT)

A double-click selects the polyline and starts PEDIT with it: Close / Open, Join, Width, Edit vertex, Fit, Spline, Decurve, Reverse, Undo.

## Fixed

Picking an attribute definition crashed with "Maximum call stack size exceeded". This affected a click, or any command that picks one object. The check that finds what is under the cursor called itself for attribute definitions; it was there since blocks were added.

## Not built

- The block editor (BEDIT);
- attribute oblique angle, backwards, upside down, plot style;
- dragging one attribute of a copy by its own grip;
- associative hatches, gradients, user-defined (double) hatches, a hatch background colour, transparency, separate hatches;
- AutoCAD's classic Hatch Edit dialog, which AutoCAD shows only with the ribbon off;
- SPLINEDIT on a double-click on a spline (Properties opens).
