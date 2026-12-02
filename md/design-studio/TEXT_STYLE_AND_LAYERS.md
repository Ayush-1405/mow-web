# Mood Design Studio — Text Style dialog and Layer Properties Manager

**Date:** 2026-12-02. Third of the four "work like AutoCAD" batches the Owner asked for:
1. editing text in place;
2. the Dimension Style Manager;
3. the Text Style and Layer dialogs (this one);
4. the other double-click editors.

**Code:**
- `frontend/src/screens/studio/textstyle.jsx`: the Text Style dialog.
- `screens/studio/layers.jsx`: the Layer Properties Manager palette, Select Color, Select Linetype and Lineweight.
- `studio/core/layers.js`: the rules (filters, search, sort, New, Delete, Rename, Set Current, several layers at once, colour names).
- `core/document.js`: Freeze (`layerShown`), AutoCAD's layer name rules.
- `core/textstyle.js`: a text style used by a dimension style counts as in use.
- `io/dxfExport.js` and `io/dxfImport.js` (with `io/dxf/read.js`): Freeze and the description.

**Tests:**
- `tests/studio_layers.test.mjs` (9 tests).
- `dev/e2e_dlgs.mjs` (Edge, 46 checks, real clicks and keys).
- `e2e_studio`, `e2e_office` and `e2e_textstyle`, moved to the new dialogs.

## Text Style (STYLE, ST; Format › Text style)

Laid out as AutoCAD's dialog:

| Part | What it does |
|---|---|
| Current text style | The style new text is written in. |
| Styles list | Every style (▸ the current one, ⚠ a font this computer lacks). Below it: All styles / Styles in use, and the preview "AaBb123" drawn in the style's font, width factor and slant. Double-click a style: Set current. Right-click: Set current, Rename, Delete (F2 renames, the Delete key deletes). |
| Font | **Font Name** (typed or chosen; an SHX file name such as `romans.shx` is kept as AutoCAD's font file and shown with a substitute). **Font Style:** Regular, Italic, Bold, Bold Italic; greyed out for SHX fonts, as AutoCAD. Below it, whether the font is on this computer. |
| Size | **Height** (0 = asked each time text is placed). |
| Effects | **Width Factor**, **Oblique Angle**. |
| Set Current, New..., Delete | New... asks AutoCAD's "New Text Style" (style1, style2 …) and starts from the selected style. Delete refuses Standard and a style in use (by text, notes, a current setting, or a dimension style). |
| Apply, Close | Changes wait for Apply. Close reads Cancel while there are changes. **Leaving a changed style** (another style, New, Set Current, Close) asks AutoCAD's "The current style has been modified. Do you want to save your changes?" (Yes / No / Cancel). |
| Also use for: Notes, Dimensions | Studio extras. AutoCAD sets these in the multileader and dimension styles. "Dimensions" changes the current dimension settings, shown as a style override in DIMSTYLE. |

**Shown but not built yet** (their boxes are greyed out and say so):
- Use Big Font;
- Annotative, and Match text orientation to layout;
- Upside down, Backwards, Vertical.

**Fixed:** a text style used by a saved dimension style can no longer be deleted, and renaming it renames it in the dimension style too.

## Layer Properties Manager (LAYER, LA; Home › Layer properties)

**A palette, as in AutoCAD.** It floats over the drawing (drag it by its title, resize it from its corner) and stays open while you draw: commands, clicks and typing go to the drawing as usual. It shows the drawing of the active tab.

| Part | What it does |
|---|---|
| New Layer (Alt+N) | Layer1, Layer2 … with the selected layer's colour, linetype, lineweight and settings. Its name is ready to type; Enter keeps it. |
| Delete Layer (Alt+D, the Delete key) | Deletes the selected layers that can go, as one undo step. It never deletes 0, Defpoints, the current layer, or a layer with objects (blocks included). The others are listed with the reason. |
| Set Current (Alt+C; double-click the status) | Never a frozen layer: "Cannot set a frozen layer current". |
| Add office layers | (Studio) The office's layers this drawing does not have yet. |
| Search for layer | Text finds names that contain it; `*` and `?` work as wildcards over the whole name. |
| Filters | All, All Used Layers (layers with objects, and the current layer), Invert filter. The status line reads "All: 16 layers displayed of 16 total layers". |
| Columns | **Status** (✔ current, ▰ has objects, ▱ empty), **Name**, **On** (💡), **Freeze** (☀️ / ❄️), **Lock**, **Plot**, **Color** (as AutoCAD names it: red, white, 8, 200,100,50), **Linetype**, **Lineweight**, **Description**. Click a header to sort by it; click again for the reverse order. Layer 0 comes first by name. |
| Several rows | Click, Ctrl+click and Shift+click select rows; Ctrl+A selects all. A click on a selected row's setting (a bulb, a colour …) changes every selected layer, as AutoCAD: one Ctrl+Z. |
| Rename, description | Double-click the name or press F2. AutoCAD's rules: up to 255 characters, none of `< > / \ " : ; ? * \| , = `` ` ``. Layer 0 keeps its name. Double-click the Description to type one. |
| Right-click | Set current, New Layer, Rename Layer, Delete Layer, Change Description, Select All, Clear All, Select all but Current, Invert Selection. |
| Select Color | AutoCAD's Index Color tab: the 240-colour palette, colours 1–9 and the greys 250–255; the True Color tab; or type a name, a number (1–255) or r,g,b. Colour 7 is named white, shows white on the dark screen and prints black, as AutoCAD. |
| Select Linetype, Lineweight | The loaded linetypes with how they look; the lineweights with Original and New. |

**Freeze (new):**
- A frozen layer is hidden like Off: its objects are not drawn, selected, snapped to or plotted.
- It cannot be current, and the current layer cannot be frozen.
- The ribbon's layer list shows it with ❄ and does not offer it.
- Thawing brings everything back.
- **DXF:** it is written as AutoCAD's freeze flag and read back as frozen. Until now a frozen layer from AutoCAD was read as Off.
- A file whose layer 0 is frozen gets the first unfrozen layer as current.

**Description:**
- Kept with the layer.
- In DXF it is AutoCAD's own extended data (`AcAecLayerStandard`), registered in the APPID table only when a layer has one, and read back.

**Not built:**
- layer states;
- property and group filters;
- the viewport (VP) freeze, colour and lineweight columns;
- transparency;
- loading linetypes from a .lin file;
- the LAYISO / LAYOFF / LAYFRZ family of commands;
- merging layers.

## To check with the Owner

- **AutoCAD colour 30.** The Studio's colour table rounds half-steps up, so its colour 30 is 255,128,0. AutoCAD's colour 30 is 255,127,0. A layer typed as 255,128,0 therefore shows as "30". This is older than this batch and touches every imported colour, so it is left for a separate check against AutoCAD's own table.
