# Mood Design Studio — system variables (spec §24)

**Date:** 2026-12-02. **Code:** `frontend/src/studio/core/sysvars.js` (the registry), `frontend/src/screens/studio/sysvars.jsx`
(the dialog), SETVAR in `frontend/src/studio/core/commands.js`. **Tests:** `tests/studio_sysvars.test.mjs` (node, 21 tests),
`dev/e2e_sysvars.mjs` (Edge, 30 checks).

## How to use them

- **Type a variable's name** at the command line (for example `OSMODE`). The Studio shows the value and asks for a new one.
  Enter keeps it. A command with the same name runs instead (`DIMSTYLE` opens the dialog, as in AutoCAD).
- **`SETVAR`** (alias `SET`) does the same.
  - `SETVAR ?` lists the variables; wildcards work: `DIM*`, `GRID*,SNAP*`.
  - Enter at the name prompt takes the last variable again.
- **Tools › System variables** (`SYSVDLG`) shows every variable, with:
  - its value;
  - who keeps it;
  - what it does;
  - the values it accepts.

  It has a search box, and you can change a value there.
- **A refused value is never half-applied.** The message says why, and the command line asks again.

## Who keeps a value (scope)

| Scope | Where the value lives | Undo |
|---|---|---|
| **Drawing** | Saved with the drawing on the server; the same for everyone who opens it | Each change is one undo step (`U`) |
| **You** (user) | Your preferences in this browser, for every drawing | Not undone with U |
| **Studio** (application) | Fixed: the one value the Studio supports | — |

**Not used:**
- **Viewport** scope: the Studio has one model view per drawing. Grid and snap therefore belong to the drawing or to you, not to a viewport.
- **Session** scope: no variable is temporary.

A read-only revision lets you change your own settings. Drawing settings are refused there.

## Status

- **Working (35):** every value in the range works and has a tested effect.
- **Fixed (19):** only the shown value is supported. Any other value is refused with the reason. Typing the supported value is accepted.
- **Read only (1):** DIMSTYLE.

**Defaults are the Studio's own, not AutoCAD's desktop defaults:** PICKBOX 6, APERTURE 12, GRIPSIZE 4, TEXTSIZE 100 mm, SAVETIME 0.25 min.

**Codes AutoCAD users type from habit are read the AutoCAD way:** OSMODE 4133, AUTOSNAP 63, LUNITS 4, CELWEIGHT 25. If part of a code asks for something the Studio cannot do, that part is refused by name, and the message gives the value to use instead.

## The variables

| Variable | Scope | Status | Studio default | Values | Effect / note |
|---|---|---|---|---|---|
| **Precision** ||||||
| OSMODE | You | Working | 127 (END MID CEN NOD QUA INT INS) | Sum of the AutoCAD snap codes, or names (`END,MID`); +16384 = snap off (F3) | Running object snaps. Node (8) works since the POINT batch. GCE 1024, APP 2048, EXT 4096 and PAR 8192 are not built. They are refused, and the message gives the value without them (4133 → "use 37"). |
| SNAPMODE | You | Working | 0 | 0 / 1 | Grid snap (F9) |
| SNAPUNIT | Drawing | Working | 0 = the grid spacing | Length ≥ 0 | Snap step. One spacing for X and Y: `x,y` with two different values is refused. |
| GRIDMODE | You | Working | 1 | 0 / 1 | Grid display (F7) |
| GRIDUNIT | Drawing | Working | 100 mm | Length > 0 | Grid spacing |
| ORTHOMODE | You | Working | 0 | 0 / 1 | Ortho (F8); turns polar off |
| POLARMODE | Studio | Fixed | 0 | 0 | Polar angles measured from X only |
| POLARANG | You | Working | 45° | Above 0° and up to 180° | Any angle, not only the dialog's list |
| AUTOSNAP | You | Working | 35 | 35 + 8 (polar) + 16 (tracking) | The marker and tips are always shown. The magnet (4) is not built: 63 is refused, use 59. |
| DYNMODE, DYNPROMPT | Studio | Fixed | 0 | 0 | Dynamic input not built (F12) |
| **Units** ||||||
| LUNITS | Drawing | Working | 2 | 2 decimal, 4 architectural | Decimal keeps the UNITS unit. Going from 4 to 2 gives decimal inches. 1, 3, 5 are refused. |
| LUPREC | Drawing | Working | 2 | Decimal 0–8; architectural 1–6 (1/2″ … 1/64″) | Display only; geometry is never rounded |
| AUNITS | Studio | Fixed | 0 | 0 | Decimal degrees only |
| AUPREC | Drawing | Working | 2 | 0–8 | |
| INSUNITS | Studio | Fixed | 4 | 4 | Coordinates are always stored in mm. DXFOUT asks for the file unit. |
| ANGBASE, ANGDIR | Studio | Fixed | 0 | 0 | 0° = east, counter-clockwise |
| MEASUREMENT | Studio | Fixed | 1 | 1 | Metric patterns. DXFOUT writes 0 for inch / foot files. |
| **Properties** ||||||
| CLAYER | Drawing | Working | 0 | A layer name | Same as the ribbon's layer list |
| CECOLOR | Drawing | Working | BYLAYER | BYLAYER, 1–255, colour name, #rrggbb, r,g,b | New objects only; copies keep their own. BYBLOCK is refused. |
| CELTYPE | Drawing | Working | BYLAYER | BYLAYER or continuous / dashed / hidden / center / dot | New objects only |
| CELWEIGHT | Drawing | Working | BYLAYER | BYLAYER (-1) or mm (0.25), or AutoCAD's 25 | New objects only. BYBLOCK (-2) and DEFAULT (-3) are refused. |
| CELTSCALE, LTSCALE | Studio | Fixed | 1 | 1 | Dashes have a fixed size on screen and on paper |
| PSLTSCALE | Studio | Fixed | 1 | 1 | Plot dashes are the same size on paper at any viewport scale |
| MSLTSCALE | Studio | Fixed | 0 | 0 | Model dashes do not follow an annotation scale |
| LWDISPLAY | You | Working | 0 | 0 / 1 | Status bar LWT |
| **Selection** ||||||
| PICKBOX | You | Working | 6 px | 1–50 | How close a click must be |
| PICKFIRST, PICKADD, PICKAUTO | Studio | Fixed | 1 | 1 | Select then command; clicks add, Shift removes; drag = window / crossing |
| GRIPS | You | Working | 1 | 0 / 1 | 0: no grips and no grip editing. AutoCAD's 2 is refused. |
| GRIPSIZE | You | Working | 4 px | 1–20 | Half the grip width; caught 3 px beyond it |
| SELECTIONCYCLING | Studio | Fixed | 0 | 0 | Not built |
| APERTURE | You | Working | 12 px | 1–50 | Object snap distance |
| CURSORSIZE | You | Working | 100 | 1–100 | Crosshair length, % of the screen |
| **Dimensions** (new dimensions; DIMSTYLE can apply the style to existing ones) ||||||
| DIMSTYLE | Drawing | Read only | Standard | — | One dimension style per drawing |
| DIMSCALE | Drawing | Working | 1 | > 0 | Multiplies DIMTXT, DIMASZ, DIMEXE, DIMEXO. An automatic text height is not scaled. 0 is refused. |
| DIMTXT | Drawing | Working | 0 = automatic | Length ≥ 0 | Text height |
| DIMASZ | Drawing | Working | 0 = text height | Length ≥ 0 | Arrow / tick / dot size |
| DIMDEC | Drawing | Working | Follows LUPREC | Decimal 0–8; fractions 0–6 | |
| DIMZIN | Drawing | Working | 8 (decimal) / 1 (feet-inches) | Decimal 0 / 8; feet-inches 1 / 3 | Leading-zero suppression (4) and dropping zero inches are not built |
| DIMLFAC | Drawing | Working | 1 | > 0 | Length × factor; angles unchanged. DXF export writes the scaled value as the dimension text, because AutoCAD would re-measure it without the factor. |
| DIMEXE | Drawing | Working | AUTO = ½ text height | Length ≥ 0 or AUTO | Extension line past the dimension line |
| DIMEXO | Drawing | Working | AUTO = ¼ text height | Length ≥ 0 or AUTO | Gap at the measured point |
| DIMRND | Drawing | Working | 0 | Length ≥ 0 | Rounds the value |
| DIMASSOC | Drawing | Working | 2 | 2 associative, 1 not | 0 (exploded) is refused |
| **Text** ||||||
| TEXTSIZE | Drawing | Working | 100 mm | Length > 0 | TEXT, MTEXT and ATTDEF offer it. A height typed there becomes the new TEXTSIZE in the same undo step as the text. A style with a fixed height still wins. |
| TEXTSTYLE | Drawing | Working | Standard | A style name | Same as STYLE's "current" |
| CANNOSCALE | Studio | Fixed | 1:1 | 1:1 | Annotative objects not built |
| **Files** ||||||
| SAVETIME | You | Working | 0.25 min (15 s) | 0.25–60 min | Server autosave interval. 0 (off) is refused. |
| ISAVEPERCENT | Studio | Fixed | 0 | 0 | Every save is a full new version |
| FILEDIA | Studio | Fixed | 1 | 1 | Browser file dialogs |
| INSBASE | Drawing | Working | 0,0 | X,Y | Written to DXF ($INSBASE) and read back on DXF import. Inserting one Studio drawing into another is not built yet. |

**Count:** 55 variables in all (the matrix's earlier "57" was a miscount of the spec list). 35 work, 19 are fixed, and 1 is read only.

## What changed elsewhere

- **New objects take the current properties.**
  - New objects (ones given no layer) take CECOLOR, CELTYPE and CELWEIGHT.
  - Copies, pastes, offsets and other modified objects keep their own properties.
  - INSERT now uses the same path, so a new block copy also takes them.
- **Dimension properties.**
  - Dimensions have two new optional properties: `exe` and `exo`. Older dimensions keep ½ and ¼ of the text height.
  - The number format has a new `lfac` (DIMLFAC).
  - Dimension values that follow the drawing units are written exactly as before. A test compares the two for mm, cm, m, in, ft and feet-inches.
- **TEXTSIZE replaces a shared height.** Before, the last height was kept for the whole browser session across all drawings. Now each drawing keeps its own TEXTSIZE.
- **Pixel sizes are settings.** The pick box, snap distance and grip size used to be fixed. They are now your preferences.
  - Object snap settings (OS) points to them.
  - The polar angle list in OS shows a custom angle when one is set.

## Not done

- Per-viewport grid and snap: the Studio has one model view per drawing.
- Variables outside the §24 list. AutoCAD has hundreds; an unknown name is refused ("Unknown variable name").
- Transparent use during another command (`'SETVAR`).

## Added with the draw commands (2026-12-02)

Not on the §24 list; they came with the objects they control. They are in the same registry, dialog and SETVAR.

| Variable | Scope | Default | Values | Effect |
|---|---|---|---|---|
| PDMODE | Drawing | 0 (dot) | 0 dot, 1 nothing, 2 +, 3 ×, 4 tick; +32 circle, +64 square | How point objects look on screen and on paper |
| PDSIZE | Drawing | 0 | 0 = 5 % of the view height; > 0 a real size; < 0 that % of the view height | Size of point objects. Only a real size (> 0) gives the same size in every plot. |
| WIPEOUTFRAME | Drawing | 1 | 0 hidden, 1 shown and plotted, 2 shown, not plotted | Outline of wipeouts (also WIPEOUT › Frames) |

All three go to DXF (`$PDMODE`, `$PDSIZE`) or are kept in the drawing. WIPEOUTFRAME is not written to DXF: AutoCAD keeps it in a dictionary the Studio does not write.

## Added with the editing commands (2026-12-02)

| Variable | Scope | Default | Values | Effect |
|---|---|---|---|---|
| PICKSTYLE | You | 1 | 0 or 1 | 1: a click or window on one member of a group selects the whole group. 0: one by one. Ctrl+Shift+A and Tools › Group selection switch it. AutoCAD's 2 and 3 (associative hatch selection) are refused: hatches here are not associative. |
| PEDITACCEPT | You | 0 | 0 or 1 | 1: PEDIT turns a picked line or arc into a polyline without asking |

Both are browser preferences (like PICKBOX), so they are not written to DXF.

## Added with selection (2026-12-02)

| Variable | Scope | Default | Values | Effect |
|---|---|---|---|---|
| SELECTSIMILARMODE | You | 130 | 0 to 255 | What SELECTSIMILAR compares besides the kind of object: 1 colour, 2 layer, 4 linetype, 8 linetype scale, 16 lineweight, 32 plot style, 64 object style, 128 name (block). 130 = layer and name, as AutoCAD. 8 and 32 change nothing here (objects have no linetype scale or plot style of their own). SELECTSIMILAR › SEttings switches the parts. |

A browser preference like PICKSTYLE: not written to DXF. 41 variables now work (35 of §24 plus 6 that came with later work).
## Added with tolerances and alternate units (2026-12-02, Dimension Style Manager part 2)

They change the current dimension settings (shown as `<style overrides>` in DIMSTYLE), as the other DIM variables do. Details: DIMENSION_STYLES.md.

| Variable | Scope | Default | Values | Effect |
|---|---|---|---|---|
| DIMTOL | Drawing | 0 | 0 or 1 | Tolerances after the value: ±DIMTP when DIMTP = DIMTM, otherwise +DIMTP over -DIMTM. Turns DIMLIM off. |
| DIMLIM | Drawing | 0 | 0 or 1 | Limits: value + DIMTP over value - DIMTM, in place of the value. Turns DIMTOL off. |
| DIMTP | Drawing | 0 | a number | Upper tolerance, in the unit dimensions are written in. Kept while DIMTOL and DIMLIM are 0, as AutoCAD. |
| DIMTM | Drawing | 0 | a number | Lower tolerance, written with a minus (a negative value with a plus). Kept while off. |
| DIMTDEC | Drawing | 2 | 0 to 8 | Decimal places of the tolerances. |
| DIMTFAC | Drawing | 1 | > 0, up to 10 | Height of tolerances and stacked fractions against the text. |
| DIMALT | Drawing | 0 | 0 or 1 | The alternate value in [brackets]. |
| DIMALTF | Drawing | 0.03937 (1/25.4) | > 0 | Alternate value = written value × this. A new millimetre drawing starts at inches beside millimetres; AutoCAD's imperial template has 25.4. |
| DIMALTD | Drawing | 2 | 0 to 8 (fractions 0 to 6) | Decimal places (or smallest fraction) of the alternate value. |

All are written to DXF in the DIMSTYLE table. 50 variables now work (35 of §24 plus 15 that came with later work).
