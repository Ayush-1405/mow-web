# Mood Design Studio — Master implementation status

**Read this first when resuming work.** It records where the build is, what has really been verified, and the next task.
For per-feature detail see [FEATURE_COMPATIBILITY_MATRIX.md](FEATURE_COMPATIBILITY_MATRIX.md); for commands see
[cad-command-registry.json](cad-command-registry.json); for the test log see [DESIGN_STUDIO_TEST_REPORT.md](DESIGN_STUDIO_TEST_REPORT.md).

Updated **2026-12-03**. Branch `studio-elec` (worktree `wt-elec`, Phase 7 batch 7f) is merged into local `main`. **Nothing is live** until the
Owner presses *Prepare a release* in Mood AI and approves it with MFA. That release would also carry v3_37, v3_38, DWG
import, Phase 3 batches 1–4, P4a, DXF, layouts and PDF, faithful DWG import, office standard, text styles and fonts, keyboard
shortcuts, system variables, draw and editing commands (second sets), tables and regions, selection, the "work like AutoCAD"
batches A–D (text editing, Dimension Style Manager, Text Style and Layer dialogs, double-click editors), Phase 7a (walls,
doors, windows, rooms, columns, beams), Phase 7b (curved walls, wall styles, materials), Phase 7c (floors, ceilings, the
floor and ceiling plans, levels), Phase 7d (furniture, lighting and electrical symbols) Phase 7e (schedules) and Phase 7f (wiring and circuits).

## Honest position

This is a working professional **2D drafting** core inside Staff Pilot. It is **not** yet the full product of the activation
specification:
- Verified command coverage is in the totals of the latest batch below (cad-command-registry.json).
- Architecture is in place for 2D (Phase 7a–7f: walls, doors, windows, rooms, columns, beams, wall styles, materials,
  floors, ceilings, levels, furniture / lighting / electrical symbols, schedules, wiring and circuits). 3D, furniture engineering,
  manufacturing, rendering and the business flow have not been started.

Each of those is a multi-month effort. They are built in the order below, and each step is verified before it is turned on.

## Phases (spec §47) and status

| # | Phase | Status | Notes |
|---|---|---|---|
| 0 | Research / audit, register, fixtures | **VERIFIED** | Matrix, computed command register, §44 dataset tests, command sweep (node and browser). |
| 1 | Workspace, ribbon, properties, command line, tabs, status | **PARTIAL** (core verified) | §6 shortcut engine, clean screen, command line hide, F1 / F2 done (2026-12-02). Missing: docking/floating palettes, customisable toolbars, tool palettes (Ctrl+3), design content (Ctrl+2). |
| 2 | Precision geometry, drawing, selection, coordinates, units, transforms, undo, persistence | **VERIFIED** (2D) | UCS and 3D input come later. |
| 3 | Drafting productivity: editing, snaps, tracking, dynamic input, grips, shortcuts, variables | **PARTIAL** | Editing set verified. System variables done (35 of 55 working, SYSTEM_VARIABLES.md). Missing: dynamic input, multifunction grips, more snaps (EXT, PAR, APP, NOD, GCE, FROM, M2P). |
| 4 | Advanced geometry: intersections, offsets, fillets, chamfers, curves, constraints | **PARTIAL** | Missing: fillet line–arc / arc–arc, dimensional constraints, tangent / concentric / collinear / symmetric constraints, region booleans. |
| 5 | Documentation: layers, blocks, hatches, dimensions, annotation, model/paper space, plotting, sheets | **PARTIAL** | Layers, blocks, hatches, dimensions, text, **layouts, viewports at true scale, title block, vector PDF and batch plot verified** (PLOT_PDF_REPORT.md). **Not started:** drawing in paper space, per-viewport layer freeze, the company's own title block (needs the file), TABLE, MLEADER styles. |
| 6 | File compatibility: native, DXF, references, imports/exports, recovery, comparison | **PARTIAL** | Native format, DWG import, DXF import and export verified (DXF not yet opened in AutoCAD itself — needs a designer). Vector PDF verified. **Not started:** references, SVG export, layouts in DXF, audit/recover. |
| 7 | Architecture | **PARTIAL** (7a–7f and tags verified) | Walls with joins, doors / windows / openings in walls, rooms with net areas, columns, beams; curved walls; wall styles with components; materials; floors and ceilings from rooms; floor plan and ceiling plan; levels; furniture, lighting and electrical symbols with counts; schedules of rooms, doors, windows and symbols that keep themselves up to date; wiring joined to the symbols, circuits with loads and the IS 732 checks (ARCHITECTURE_OBJECTS.md). Door and window marks (D1 / W1) and tags that follow them. Not done: AutoCAD Architecture objects from DWG / DXF, 3D of all of it (Phase 8). |
| 8 | 3D solids, surfaces, meshes | **PARTIAL** (prototype, 8a–8e verified) | Owner approved three.js + Manifold (three@0.187.0, manifold-3d@3.2.1 with no dependencies). The 3D view (3DORBIT) shows walls with their openings cut, floors, ceilings, columns and beams worked out from the plan, on their levels, following edits; sizes equal the 2D model's; measured (KERNEL_EVALUATION.md). 8a: furniture, light fittings and electrical points as solids at their real sizes; materials' colours. 8b: sections and elevations from the 3D model (SECTION, ELEVATION with a room's four interior elevations, SECTIONUPDATE; exact hidden lines). 8c: export for rendering (GLTFOUT, glTF binary). 8d: a full two-storey flat timed through all of it, within budget. 8e: 3D solids drawn by hand (BOX, EXTRUDE, REVOLVE with Upright) in plan, 3D, sections and the export, edited with the 2D tools and Properties. Not done: surfaces and meshes, solids off the plan (no 3D UCS), booleans of solids, PRESSPULL and the 3D gizmos, the other primitives (cylinder, cone, sphere …), 3DSOLID in DWG / DXF; the export not yet opened in the office's renderer. |
| 9 | Interior and furniture | BLOCKED | Needs the Owner's approved construction rules and real factory examples (§36). |
| 10 | Manufacturing | BLOCKED | Depends on 9. |
| 11 | Business integration | NOT STARTED | Staff Pilot already has the modules; Studio linking is still to build. |
| 12 | Rendering | NOT STARTED | |
| 13 | Optional AI | NOT STARTED | |
| 14 | Production readiness | NOT STARTED | Release, designer acceptance A–G, security review, benchmarks. |

## Done in this session (2026-12-01, batch "P4a")

| Item | Evidence |
|---|---|
| Calculator: `core/expr.js` with CAL / QC, plus calculations at every length, number or angle prompt. It tracks units and refuses mixed or invalid input; there is no eval. | `tests/studio_calc_lengthen.test.mjs`; browser `dev/e2e_phase4a.mjs` |
| LENGTHEN: DElta (and Angle), Percent, Total (and Angle), DYnamic. Works on lines, arcs and open polylines, including arc end segments. | Same tests; browser test by mouse |
| CHAMFER Angle method and Polyline (every corner) | Same tests; browser test by mouse, plus undo |
| §44 dataset: 15 / 20 rows pass against the real engine; 5 reported as TODO | `tests/studio_math_dataset.test.mjs` |
| Command sweep: every built command typed by full name, in node and in a real browser | `tests/studio_command_sweep.test.mjs` (67/67 pass); `dev/e2e_command_sweep.mjs` (66/66 pass) |
| Computed command register and compatibility matrix | `frontend/dev/build_command_registry.mjs` |

**Totals:**
- Node tests: 270, of which 265 pass, 5 are TODO and 0 fail.
- Browser: 8 suites with 134 checks, all passing.
- Lint: clean. Build: OK.

## Batch "DXF" (2026-12-01)

| Item | Evidence |
|---|---|
| DXF reader (`io/dxf/read.js`), converter (`io/dxfImport.js`): blocks, dimensions, hatches, ellipses, splines, MTEXT, leaders kept editable; units suggested; report | `tests/studio_dxf.test.mjs` (9 tests, incl. a hand-written DXF and the 4 real drawings) |
| DXF writer (`io/dxfExport.js`), AutoCAD 2000, mm / cm / m / in / ft | Round trips (mm, inches exact), file-structure check |
| File › Import DWG / DXF… (`DXFIN`), File › Export DXF… (`DXFOUT`) | `dev/e2e_dxf.mjs` 11/11; command sweep 68/68 in the browser |
| Totals | Node: 281 tests, 276 pass, 5 TODO, 0 fail. Browser: all 10 suites pass (incl. the DWG import of all 4 drawings, 11/11 each). |

## Batch "Layouts and PDF" (2026-12-01)

| Item | Evidence |
|---|---|
| Layouts in the drawing (`core/layout.js`), every change undoable; layout tabs; page setup panel; LAYOUT, MVIEW, PAGESETUP | `tests/studio_plot.test.mjs`; `dev/e2e_layout.mjs` |
| Viewports at exact standard, architectural or typed scales; move by drag, pan by Ctrl+drag | Same; real mouse in the browser |
| Own vector PDF writer (`io/pdf.js`) and plot engine (`render/plot.js`), shared with the screen; title block; mono / colour; line weights; PLOT (layout or model fit / scale); PUBLISH | **5000 mm at 1:50 measured 100.0000 mm** in node and in the browser download; pdf-lib opens every file; Edge's PDF viewer shows it correctly; the 4 real drawings plotted |
| Totals | Node: 301 tests, 296 pass, 5 TODO, 0 fail. Browser: 10 suites, 182 checks, all pass (sweep 73/73, layout 24/24) — see TEST_REPORT §16. |

## Batch "Office style, piece 1: faithful DWG import" (2026-12-01)

The Owner sent a reference video of the office's AutoCAD drawing style and asked for "that kind of thing … font and styles
and lines". The agreed order:
1. faithful import (this batch);
2. office standard (dimension style, layer template, line look);
3. text styles and fonts.

What the office uses is recorded in OFFICE_STYLE_REFERENCE.md.

| Item | Evidence |
|---|---|
| DWG goes through the DXF converter (`io/dwgAsDxf.js`): blocks kept, AutoCAD's layer-0 / ByBlock rules on imported blocks | `tests/studio_dwg_fidelity.test.mjs`, `tests/studio_dwg.test.mjs` |
| LEADER and MULTILEADER decoded from DWG, bit-exact on every one in the samples (25 + 17); notes kept, curved leaders curved | Same |
| Dimension number formats (`core/dimformat.js`): inch fractions, feet-inches, decimals, rounding, worked out from what AutoCAD printed | Every dimension of the samples reads exactly as in AutoCAD (297/297, 467/467, 378/378) |
| Hatch patterns the Studio lacks drawn from the file's own pattern lines (AR-HBONE …) | Same; DXF round trip keeps them |
| Fixed: stacked fractions (`261/2"` → `26 1/2"`); DXF export in inches wrote wrong dimension numbers; dot / tick ends lost through DXF | Same |
| Totals | Node: 310 tests, 305 pass, 5 TODO, 0 fail. Browser: all suites pass (TEST_REPORT §17). |

## Batch "Office style, piece 2: the office standard" (2026-12-01)

The office settings were read from the company drawings themselves (Sample 3 is the drawing in the video; Samples 2 and 4 agree).
See OFFICE_STYLE_REFERENCE.md.

| Item | Evidence |
|---|---|
| `core/office.js`: office layers (names, AutoCAD colours, lineweights; Defpoints not plotted) and the office dimension style (3" text, 1.25" dots, inches to ½" stacked, dashed 0.13 mm lines, layer `dim`) | `tests/studio_office_standard.test.mjs` |
| New drawing › Start from: **Office standard** (default: inches, office layers and dimension style) or Plain (mm) | Same + `dev/e2e_office.mjs` |
| Layer manager › **Add office layers**; Dimension style › **Use office standard** (adds missing layers, sets the style, restyles existing dimensions; one undo step) | Same |
| Dimension style dialog: number format (decimal unit / places, inch fractions, feet-inches), stacked fractions, linetype and lineweight of the dimension lines, layer for new dimensions (as AutoCAD's DIMLAYER) | Same |
| Dimension lines take the dimension's linetype and lineweight; end marks and text stay solid; screen and PDF | Pixel check in the browser (dashes counted), PDF content check, PDF looked at in Edge |
| Stacked fractions drawn (`render/textline.js`) on screen and in the PDF; written to DXF as `\S1/2;` | Node + browser (what is drawn is recorded) |
| Import: each dimension's dashed / thin lines and stacking read from what AutoCAD drew; the drawing's dimension style = its most used dimension's look | Sample 3's style comes in equal to the office standard |
| Lineweights: AutoCAD's full list (adds 0.05, 0.15, 0.20, 0.30, 0.40 … 2.11) so 0.20 / 0.30 are no longer rounded | Same |
| Totals | Node: 320 tests, 315 pass, 5 TODO, 0 fail. Browser: all suites pass (TEST_REPORT §18; one sweep run had a timing failure, re-run 73/73). |

## Batch "Office style, piece 3: text styles and fonts" (2026-12-01)

| Item | Evidence |
|---|---|
| `core/textstyle.js`: text styles in the drawing (always a Standard one), styles on texts / attributes / notes / dimensions, current style for text, notes and dimensions; edit, rename (every use follows, one undo), delete unused | `tests/studio_text_styles.test.mjs` |
| DWG: the STYLE's extended data kept (TrueType family + bold / italic flags); MULTILEADER handle stream decoded for the note's text style; texts / attributes / notes / dimension numbers keep their style | Sample 3: dimensions all "canadra" (SSParis), the 14 notes "candara" (Bahnschrift SemiLight Condensed), room names "Times" |
| DXF: STYLE read (font file, oblique, family from group 1000 / flags 1071) and written the same way; group 7 on every text | Round-trip test |
| STYLE / ST dialog (Format › Text style): new, font, bold, italic, width factor, oblique, fixed height, preview, "use for text / notes / dimensions", missing fonts listed; TEXT › Style option; Properties › Text style (several objects); Dimension style › Text style | `dev/e2e_textstyle.mjs`, command sweep scenario |
| `render/fonts.js`: the installed font draws each style; a name with weight / width words is split (Bahnschrift SemiLight Condensed → Bahnschrift 350 condensed, with `ctx.fontStretch`); a missing font gets Arial (or Times New Roman for serif names) and is reported; SHX → Arial | Node + browser (the canvas font of each drawn text recorded) |
| PDF (`io/pdffonts.js`, `io/ttf.js`, `render/plotfonts.js`): standard PDF fonts for Arial / Times / Courier (widths measured from the installed font); other fonts embedded only with the browser's font access and an allowing licence (OS/2 fsType); variable fonts and .ttc not embedded; otherwise Helvetica at the real width; the plot dialog lists each font | Node (Candara embedded, pdf-lib reads it) + browser (Candara embedded from the laptop's fonts; Bahnschrift and SSParis reported) |
| Office standard: office text styles canadra / candara / Times / ARIAL / Century-Gothic; dimensions in canadra, notes in candara | Same |
| Fixed: the office reference said Candara for dimensions; the file says SSParis (the style is only *named* "canadra") | OFFICE_STYLE_REFERENCE.md |
| Totals | Node: 334 tests, 329 pass, 5 TODO, 0 fail. Browser: all suites pass (TEST_REPORT §19). |

## Batch "Keyboard shortcuts (§6)" (2026-12-02)

| Item | Evidence |
|---|---|
| `core/shortcuts.js`: one configurable map from keys to actions. Chords come from keyboard events: modifiers in a fixed order, Mac Cmd counts as Ctrl, letters and digits by position, AltGr characters treated as typing. The place decides (drawing / command line empty or with text / field / dialog), so typing and text editing are never taken over. | `tests/studio_shortcuts.test.mjs` (14 tests) |
| The §6 table: 23 of 30 rows work. F4, F5, F6, F12 and Ctrl+2 / 3 / 4 keep their key and explain what is not built. Keys the browser keeps (Ctrl+N, Ctrl+Tab… from Chromium's reserved list) have substitutes: Alt+N, Ctrl+F6 / Ctrl+Shift+F6, Alt+F11. | Node + `dev/e2e_shortcuts.mjs` |
| Profiles: new (copy of the one in use), switch, delete, add / remove keys, conflict → Replace, reset one / all, stored data cleaned; kept in this browser. Editor: Tools › Keyboard shortcuts or CUI. Searchable reference: Help › Keyboard and mouse reference. Menus and tooltips show the profile's keys. | Same |
| New commands: CUTCLIP (Ctrl+X), COPYBASE (Ctrl+Shift+C), PASTEBLOCK (Ctrl+Shift+V, block `A$C…`), PROPERTIES (PR, MO), CLEANSCREENON / OFF (Ctrl+0), COMMANDLINE / COMMANDLINEHIDE (Ctrl+9; typing still works in a floating line), TEXTSCR (F2). F1 opens help on the running command. | Node, command sweep (node + browser) |
| Shift held while giving a point reverses ortho; ortho and polar tracking exclusive; Up / Down recall typed commands from over the drawing; Ctrl+S / Ctrl+P / F-keys work from a field | Browser |
| Fixed: the matrix said Ctrl+N works. In a normal browser tab the browser opens a new window instead, and the earlier test could not see that (DevTools keys reach the page directly). Alt+N is now the key that always works. | KEYBOARD_SHORTCUTS.md |
| Totals | Node: 358 tests, 353 pass, 5 TODO, 0 fail. Browser: e2e_shortcuts 56/56, command sweep 84/84, all earlier suites pass (TEST_REPORT §20). |

## Batch "System variables (§24)" (2026-12-02)

| Item | Evidence |
|---|---|
| `core/sysvars.js`: the 55 §24 variables, each with group, type, scope (drawing / you / Studio), status, Studio default, accepted values, effect and AutoCAD comparison. Each reads and writes the setting the Studio already uses, so dialogs, status bar and SETVAR agree. 35 working, 19 fixed at the one supported value (other values refused with the reason), DIMSTYLE read only. | `tests/studio_sysvars.test.mjs` (21 tests) |
| SETVAR (alias SET), typing a variable's name, `SETVAR ?` with wildcards, a refused value asks again; Tools › System variables (SYSVDLG) with search and editing. Drawing variables are one undo step; read-only revisions refuse them. | Node + `dev/e2e_sysvars.mjs` (30 checks) + command sweep |
| New behaviour: CECOLOR / CELTYPE / CELWEIGHT on new objects; TEXTSIZE per drawing (was one height for the whole browser session); DIMSCALE, DIMEXE / DIMEXO (new optional `exe` / `exo` on dimensions), DIMLFAC (`lfac` in the number format; DXF writes the scaled text), DIMDEC, DIMZIN, DIMRND, DIMASSOC; PICKBOX, APERTURE, GRIPS, GRIPSIZE as preferences (were fixed pixels); SNAPUNIT separate from the grid; SAVETIME sets the autosave interval; INSBASE written to and read from DXF. | Same |
| Correction: the matrix said §24 names 57 variables; it names 55. | SYSTEM_VARIABLES.md |
| Totals | Node: 381 tests, 376 pass, 5 TODO, 0 fail. Browser: e2e_sysvars 30/30, command sweep 86/86, all earlier suites pass (TEST_REPORT §21). |

## Batch "Draw commands, second set" (2026-12-02)

| Item | Evidence |
|---|---|
| New objects: point (drawn in the PDMODE / PDSIZE style, node snap), construction line and ray (infinite; left out of zoom extents; crossings computed exactly), wipeout (hides what was drawn before it; frames per WIPEOUTFRAME). Polylines can have a constant width. All of them: screen, PDF plot, properties, grips, move / copy / rotate / scale / mirror / stretch, DXF out and in. | `tests/studio_draw_more.test.mjs` (19 tests) |
| Commands: POINT, DIVIDE, MEASURE (points or a block, aligned), XLINE (Hor / Ver / Ang / Bisect / Offset), RAY, DONUT, REVCLOUD (rectangular / polygonal / object), BOUNDARY (islands), WIPEOUT (corners / polyline / frames), DRAWORDER, TEXTTOFRONT. TRIM and OFFSET work on construction lines. `L` (last object) at Select objects. | Node + `dev/e2e_draw2.mjs` (23 checks) + command sweep |
| DXF import now keeps points, XLINEs, RAYs, WIPEOUTs and constant polyline widths that it used to skip or thin out (tapering widths are reported). DXF export writes POINT, XLINE, RAY, LWPOLYLINE width, $PDMODE / $PDSIZE; wipeouts as white solid hatches (reported). | Same |
| Fixed on the way: a 100 km construction-line segment lost digits at crossings (99.99999998 instead of 100) — crossings now use the line cut to the other object's box; points could not be picked or snapped (no distance to the cursor). | Same |
| Not done (next batch): TABLE, REGION, MLINE, GRADIENT, HELIX; REVCLOUD freehand; XLINE / RAY / WIPEOUT from DWG (our DWG reader does not decode them yet). | DRAW_COMMANDS_2.md |
| Totals | Node: 411 tests, 406 pass, 5 TODO, 0 fail. Browser: e2e_draw2 23/23, command sweep 97/97, all earlier suites pass (TEST_REPORT §22). Commands verified: 95 / 279 = 34.1 %. |

## Batch "Editing commands, second set" (2026-12-02)

| Item | Evidence |
|---|---|
| Groups: GROUP (named / unnamed, description), UNGROUP, GROUPEDIT (Add / Remove / Rename). With PICKSTYLE 1 a click, a window or `L` on one member selects the whole group; Ctrl+Shift+A and Tools › Group selection switch it. COPY of a whole group makes an unnamed group. Groups go to DXF (GROUP objects, member reactors) and come back. | `tests/studio_edit_more.test.mjs` (18 tests) |
| MATCHPROP (layer, colour, linetype, lineweight; text, dimension, hatch, polyline and leader settings; Settings), ALIGN (one or two pairs, optional scale, exact quarter turns), REVERSE (lines, polylines, splines), OVERKILL (duplicates, overlapping lines and arcs, polyline vertices; tolerance, ignored properties). | Node + `dev/e2e_edit2.mjs` (21 checks) + command sweep |
| PEDIT: lines / arcs to polylines (PEDITACCEPT), Close / Open, Join (fuzz bridges gaps), Width, Edit vertex (Next, Previous, Insert, Move, Straighten, Break), Fit (two arcs per segment, a square gives its circumscribed circle exactly), Spline (cubic B-spline, 8 pieces per segment), Decurve (back to the corners; only straightens after a grip edit), Reverse, Undo, Multiple. | Same |
| Fixed on the way: the ribbon's groups squeezed into each other when the tab was wider than the window (now: never shrink; less-used groups, then all small tools, show icons only; then the row scrolls). ALIGN / REVERSE / PEDIT left objects selected for the next command. Enter at Select objects did nothing without a screen. | e2e_edit2 (ribbon check), node |
| Not done (next batch): TABLE, REGION (+ UNION / SUBTRACT / INTERSECT); PEDIT per-vertex width, Tangent, Ltype gen; groups from DWG; the group dialog; grouping ARRAY / MIRROR / paste copies. | EDIT_COMMANDS_2.md |
| Totals | Node: 437 tests, 432 pass, 5 TODO, 0 fail. Browser: e2e_edit2 21/21, command sweep 105/105, all earlier suites pass (TEST_REPORT §23). Commands verified: 103 / 279 = 36.9 %. |

## Batch "Tables and regions" (2026-12-02)

| Item | Evidence |
|---|---|
| TABLE (columns, data rows, corner; title merged across, header; cells typed in the command line, one undo step) and TABLEDIT (Text, Empty, Align, rows and columns in and out, Merge / Unmerge, column width, row height). Rows grow to fit wrapped text. Grips for column widths and row heights; Properties (rows, columns, text height, size). Screen, PDF, EXPLODE, HATCH inside a cell; DXF as lines and text (reported). | `tests/studio_table_region.test.mjs` (16 tests) + `dev/e2e_table_region.mjs` (18 checks) |
| REGION (closed polylines, circles, ellipses, closed splines, loops of lines and arcs; crossing loops refused), UNION, SUBTRACT, INTERSECT (written in the Studio: overlay of both outlines, shared edges and touching corners handled, arcs fitted back with their radius). BOUNDARY can make regions; HATCH picks a region's area with its holes; DXF as closed polylines (reported). | Same + command sweep (111) |
| Fixed: closed two-vertex polylines with arcs drew half and DXF import dropped their second half. | Same |
| The free `polygon-clipping` library was considered for the booleans; installing it was refused by the session's safety check, so the booleans are the Studio's own code. | — |
| Not done: table styles, formulas / fields in cells, real ACAD_TABLE and REGION in DXF, MASSPROP, 3D solids for UNION / SUBTRACT / INTERSECT. | TABLE_REGION.md |
| Totals | Node: 459 tests, 454 pass, 5 TODO, 0 fail. Browser: e2e_table_region 18/18, command sweep 111/111, all earlier suites pass (TEST_REPORT §24). Commands verified: 109 / 280 = 38.9 % (TABLEDIT added to the register). |

## Batch "Selection" (2026-12-02)

| Item | Evidence |
|---|---|
| At "Select objects" (each method adds, Enter ends, as AutoCAD): Window, Crossing, **Fence**, **WPolygon**, **CPolygon** (rubber bands while clicking; crossing sides refused; exact on arcs, circles and concave polygons), **Previous**, Last, ALL, **Group**, **Remove / Add**, **Undo**, **SIngle**, `?`. Clicks, windows and keywords all go through the command engine ("n found, m total"). | `tests/studio_select.test.mjs` (10 tests) + `dev/e2e_select.mjs` (28 checks) |
| SELECT (leaves the objects selected); SELECTSIMILAR (same kind + SELECTSIMILARMODE, default 130 = layer + name; SEttings; on the right-click menu); QSELECT dialog (apply to drawing / selection, object type with counts, per-type properties, = <> > < wildcard Select all, include / exclude, append), on the ribbon (Home › Utilities), Edit menu and right-click menu. | Same + command sweep (114) |
| Changed on purpose: ALL and L add and keep asking (Enter ends); MOVE, COPY, ROTATE, SCALE and MIRROR end with nothing selected. Both as AutoCAD. | Same |
| Not done: lasso, click-release-click windows, selection cycling, named selections, FILTER, BOX / AUto / Multiple, multifunction grips. | SELECTION.md |
| Totals | Node: 472 tests, 467 pass, 5 TODO, 0 fail. Browser: e2e_select 28/28, command sweep 114/114; earlier suites: see TEST_REPORT §25. Commands verified: 112 / 280 = 40 %. |

## Batch "Editing text in place" (2026-12-02)

| Item | Evidence |
|---|---|
| Double-click on text, MText, a dimension, a leader or a table cell edits it in place: same place, size, angle and font, whole text selected. Enter / Ctrl+Enter / a click outside keeps it, Esc leaves it, one undo step. MText and notes get the Text Editor ribbon tab (style, height, symbols, Close; for MText also width factor, justification, box width). Dimension text: `<>` = the measurement. Table cells: Tab / Shift+Tab. Other objects: selected, Properties opens. TEXTEDIT / ED / DDEDIT typed: several objects, Undo, `\P`. | `tests/studio_textedit.test.mjs` (7 tests) + `dev/e2e_textedit.mjs` (23 checks) |
| Not done: character formatting (bold / italic / font for part of a text), attribute editing in place (batch D), Table Cell tab. | TEXT_EDITING.md |
| Totals | Node: 480 tests, 475 pass, 5 TODO, 0 fail. Browser: e2e_textedit 23/23, command sweep 115/115, every earlier suite and DWG samples 1–4 pass (TEST_REPORT §26). Commands verified: 113 / 280 = 40.4 % (TEXTEDIT added). |

## Batch "Dimension Style Manager", part 1 (2026-12-02)

| Item | Evidence |
|---|---|
| Named dimension styles (doc.dimStyles; Standard always): one current, new dimensions remember theirs (dstyle); modifying a style updates its dimensions and keeps each dimension's own changes; <style overrides> (Override…, DIM variables typed), saved to the style or dropped; Rename / Delete with AutoCAD's rules; Styles in use; Compare by AutoCAD variable. DWG / DXF import brings named styles in (the file's $DIMSTYLE current). | `tests/studio_dimstyles.test.mjs` (14 tests) |
| The Dimension Style Manager (list, preview drawn by the Studio's renderer, description, Set Current, New… with Create New Dimension Style, Modify…, Override…, Compare…, right-click menu, Use office standard) and the New / Modify / Override dialog with the tabs Lines, Symbols and Arrows, Text, Fit, Primary Units (Alternate Units and Tolerances say "not built yet"); Annotate ribbon style drop-down; Properties › Dim style; -DIMSTYLE (Save, Restore, STatus, Variables, Apply, ?). | `dev/e2e_dimstylemgr.mjs` (31 checks); e2e_dimstyle and e2e_office moved to the new dialogs |
| Drawing: AutoCAD's 20 arrowheads (closed filled now filled, as AutoCAD; first / second), per-part colour, linetype and lineweight, suppressed dimension / extension lines, DIMDLE, DIMFXL, centre marks, text placement (DIMTAD, DIMJUST, DIMGAP, alignment, direction), frame and fill, fit (DIMATFIT, DIMTIX, DIMSOXD, DIMTMOVE, DIMTOFL), text grip and DIMUPT; number formats engineering, scientific, separator, zeros, prefix / suffix, diagonal fractions; angular formats. Screen, PDF, EXPLODE, DXF (DIMSTYLE table with the variables, arrow blocks, DIMPOST read back). | DIMENSION_STYLES.md |
| Not done: Alternate Units and Tolerances (part 2); leader arrowhead; baseline spacing, break, jog and arc-length settings (their commands are not built); annotative; DIMLTYPE / DIMLTEX / DIMFXL / DIMTFILL in AutoCAD's extended data. To check with the Owner: AutoCAD's own dot and tick sizes (DIMENSION_STYLES.md). | DIMENSION_STYLES.md |
| Totals | Node: 495 tests, 490 pass, 5 TODO, 0 fail. Browser: see TEST_REPORT §27. Commands verified: 114 / 280 = 40.6 % (-DIMSTYLE added). |

## Batch "Dimension Style Manager", part 2: Alternate Units and Tolerances (2026-12-02)

| Item | Evidence |
|---|---|
| **Tolerances:** Symmetrical (±), Deviation (stacked +upper over -lower), Limits (value + upper over value - lower), Basic (the frame). Precision; height (DIMTFAC); vertical position (DIMTOLJ); alignment on separators or signs (DIMTALN); zero suppression. A negative lower value is written with a plus, an exact zero as 0. Angles get tolerances in degrees. **Alternate units:** value × multiplier in [brackets], after or below the value; format, precision, rounding, prefix / suffix, zeros; the alternate value's own tolerance. Text above the line moves clear of a stack; with the alternate value below, the lines are spaced so both clear the line. None, or unticking, keeps the values (as AutoCAD keeps DIMTP / DIMTM). The dimension's own text: `<>` = value with tolerance, `[]` = alternate value. | `tests/studio_dimtol.test.mjs` (10 tests) |
| **The two tabs** (with the live preview); **Properties:** Tolerance, upper / lower and Alt units per dimension; **typed:** DIMTOL, DIMLIM, DIMTP, DIMTM, DIMTDEC, DIMTFAC, DIMALT, DIMALTF, DIMALTD. Screen and PDF draw the stacks. **DXF:** the variables in the DIMSTYLE table, stacks as `\S+^-;`, out and back. **Import:** a DXF style's tolerances and alternate units are read; a DWG's drawn tolerance stays after the live value. | `dev/e2e_dimtol.mjs` (24 checks); DIMENSION_STYLES.md |
| **Fixed (a part 1 mistake):** DIMZIN for feet-inch styles wrote 0 and 3 swapped, and decimal styles got a feet part. | `tests/studio_dimtol.test.mjs` |
| **Not done:** alternate sub-units; Windows desktop format; the alternate tolerance's 0 feet / 0 inches; DIMTALN in DXF (it has no group code). **To check in AutoCAD:** `\X` in DIMPOST, zero deviation written as 0, plain text without tolerance, alternate tolerance precision 2 to start (DIMENSION_STYLES.md). | DIMENSION_STYLES.md |
| Totals | Node: 505 tests, 500 pass, 5 TODO, 0 fail. Browser: every suite and samples 1–4 pass (TEST_REPORT §28). Commands verified: 114 / 280 = 40.6 % (no new commands; 9 variables). |

## Decisions taken in this session

- **Before Phase 7, the Studio copies AutoCAD's editing screens** (the Owner, 2026-12-02): text editing in place, then the
  Dimension Style Manager, the Text Style and Layer dialogs, then the other double-click editors. The reference video
  shows the AutoCAD 2023 screen and ends as DIMSTYLE is typed; no dialog opens in it, so the dialogs follow AutoCAD itself.

- **ALL and L at "Select objects" now add and keep asking (Enter ends), as AutoCAD** (2026-12-02, selection batch). Before, they
  ended the selection at once. All test scripts got an Enter after them. The selection set is now built by the command
  engine (clicks, windows and keywords alike), so every way of selecting logs "n found, m total" and can be undone with U.

- **Calculations are accepted wherever a value is typed** (spec §15). The earlier rule "never evaluates expressions" becomes
  "never evaluates *code*". The test that expected `2+2` to be refused now expects 4.
- **Adding a plain number to a length with a unit is refused** (`8 ft + 6`), because which unit the 6 is would be a guess.
  Plain-only calculations use the drawing's input unit, the same as a plain number.
- **Trigonometry in the calculator uses degrees**, matching CAL.
- **Evidence rules for the register:**
  - A command is VERIFIED only with both unit and browser evidence.
  - Single-letter aliases are never counted as evidence, because they are also option keys.
  - Sweep checks that cannot see the effect (PAN, REGEN) do not count.
- **Repository docs live in `md/design-studio/`** (repo convention) rather than `docs/design-studio/`.
- **DXF keeps AutoCAD objects as Studio objects.** The older DWG import, written before Phase 3, explodes blocks and flattens curves.
  Moving the DWG import onto the DXF converter's richer mapping is a follow-up.
- **DXF export writes AutoCAD 2000 (AC1015)**, readable by every AutoCAD since 2000. Each dimension carries its own drawn block, so
  AutoCAD shows it exactly as the Studio does.
- **Hatch scale on import is taken from the pattern lines in the file**, which is exact whatever pattern file AutoCAD used.
- **Paper space is millimetres** whatever the drawing units; a viewport scale is "model mm per paper mm" (50 = 1:50, 48 = 1/4" = 1'-0").
- **On a layout tab only layout, plot and general commands run**; drawing commands explain that they work in model space
  (drawing on the sheet itself comes later).
- **Plots use the PDF's standard Helvetica font**; characters it cannot show print as "?" and are counted in the dialog.
- **The title block is a standard Studio one with editable fields** until the Owner supplies the company's own title block file.
- **One converter for DWG and DXF.** The old DWG converter, which exploded blocks, is removed.
- **Dimension numbers follow what AutoCAD printed**, worked out per dimension style. This is needed because DWG dimension
  styles are not decoded yet.
- **Curved leaders use the Studio's own smooth curve** through AutoCAD's points, arriving level with the landing. The shape is
  close to AutoCAD's but not its exact spline (reported on import).
- **Office standard is the default for a new drawing** (inches); "Plain (mm)" stays one click away. Applying the office
  standard to an existing drawing never changes its units or renames its layers: a layer with the same name in any letter
  case (DIM / dim, FURNITURE / Furniture) is kept as it is.
- **Dimension lines use the dimension's ordinary linetype / lineweight fields** (as AutoCAD's ByBlock dimension lines do);
  no separate dimension-only field. Screen dashes stay a fixed size in pixels like every other Studio linetype; the PDF uses
  paper millimetres. The office's own DASH pattern scale (LTSCALE) is not copied.
- **Stacked fractions are a property of the number format** (`fmt.stack`), set per dimension style on import (if AutoCAD
  stacked any fraction of that style). The stored text stays `81 1/2"` so search, export and tests read plainly.
- **Fonts are never downloaded, bundled or uploaded.** The Studio uses the fonts of the computer it runs on. A PDF embeds a
  font only when the browser is allowed to read the font file (Local Font Access, which asks the user once) and the font's own
  licence flag allows embedding. This keeps the company within font licences.
- **A missing font is drawn with a substitute and listed**, as AutoCAD does, instead of guessing a look-alike. The office's
  SSParis (dimension numbers) is missing on the test laptop: the Owner decides whether to install it or pick another font.
- **The PDF does not embed variable fonts** (Bahnschrift): the file holds every weight and width, and a PDF reader would show
  the regular one. Such text is printed in Helvetica at the real font's width.
- **Keys the browser keeps get substitutes instead of being fought.** In a normal tab Chromium never passes Ctrl+N, Ctrl+T,
  Ctrl+W, Ctrl+Tab and their Shift forms to a page. The Studio refuses them in the editor and gives each action a key that
  always works (Alt+N, Ctrl+F6, Alt+F11). In an installed-app window the AutoCAD keys work too.
- **F11 is object snap tracking (AutoCAD), not browser full screen.** Full screen stays on the header button and View menu.
- **Shortcut profiles live in the browser's preferences** (per computer), like the other Studio preferences. They are not on
  the server.
- **Hiding the command line never stops typing.** When hidden, the input floats over the drawing while a command runs or
  something is typed. Dynamic input (fields at the cursor, F12) is not built yet.
- **CUI stays an excluded AutoCAD command** (it customises ribbon, menus and keys). Typing CUI opens the keyboard part only.
- **Install of the ezdxf checker was refused** by the session's safety rules. The independent check is left to the Owner or
  designers opening exported files in AutoCAD.

## Batch "Text Style and Layer dialogs" (2026-12-02)

| Item | Evidence |
|---|---|
| **Text Style** (STYLE, ST) laid out as AutoCAD's dialog: Current text style; Styles list (All styles / Styles in use) with the preview AaBb123; Font Name and Font Style (greyed out for SHX), Height, Width Factor, Oblique Angle; Set Current, New... (New Text Style, style1 …), Delete; changes wait for Apply; Close reads Cancel while there are changes; leaving a changed style asks "Do you want to save your changes?"; right-click, F2, Delete key. Big Font, Annotative, Upside down, Backwards and Vertical are shown greyed out with "not built yet". Fixed: a text style used by a dimension style counts as in use and is renamed with it. | `dev/e2e_dlgs.mjs`, `dev/e2e_textstyle.mjs` |
| **Layer Properties Manager** (LAYER, LA): a palette that floats over the drawing and stays open while you draw (drag, resize). New Layer (Alt+N, copies the selected layer), Delete Layer (Alt+D / Delete: never 0, Defpoints, the current layer or a layer with objects, blocks included; one undo), Set Current (Alt+C), Add office layers; search with wildcards; All / All Used Layers / Invert filter with AutoCAD's status line; sortable columns Status, Name, On, Freeze, Lock, Plot, Color, Linetype, Lineweight, Description; Ctrl / Shift / Ctrl+A selection, a setting clicked on a selected row changes every selected layer (one undo); F2 rename with AutoCAD's name rules; right-click menu. Select Color (AutoCAD's index palette, True Color, typed names / numbers / r,g,b), Select Linetype, Lineweight. | `tests/studio_layers.test.mjs` (9 tests), `dev/e2e_dlgs.mjs` |
| **Freeze** (new): hidden like Off (not drawn, selected, snapped or plotted), never current, the current layer cannot be frozen, ❄ in the ribbon list. **Description** (new). **DXF:** the freeze flag and the description (AcAecLayerStandard extended data) out and back; a frozen AutoCAD layer used to be read as Off. | `tests/studio_layers.test.mjs`; TEXT_STYLE_AND_LAYERS.md |
| **Not done:** layer states, property and group filters, viewport (VP) columns, transparency, loading a .lin file, LAYISO / LAYOFF / LAYFRZ, merging layers; Big Font, annotative, upside down / backwards / vertical text. **To check with the Owner:** AutoCAD colour 30 (255,127,0) against the Studio's table (255,128,0). | TEXT_STYLE_AND_LAYERS.md |
| Totals | Node: 514 tests, 509 pass, 5 TODO, 0 fail. Browser: TEST_REPORT §29. Commands verified: 114 / 280 = 40.6 % (no new commands; LAYER and STYLE were already verified). |

## Batch "Double-click editors" (2026-12-02)

| Item | Evidence |
|---|---|
| **Double-click, as AutoCAD 2023 (DBLCLKEDIT):** a block with attributes opens the Enhanced Attribute Editor; an attribute definition opens Edit Attribute Definition; a hatch is selected and the Hatch Editor ribbon tab shows; a polyline starts PEDIT with it; text, dimensions, leaders and tables are edited in place (batch A); other objects open Properties. | `dev/e2e_dblclk.mjs` |
| **Enhanced Attribute Editor** (EATTEDIT): Block and Tag, Select block (asks to apply changes first), the tabs Attribute (Tag / Prompt / Value, Enter goes to the next one), Text Options (Text Style, Justification kept in place, Height, Rotation, Width Factor) and Properties (Layer, Linetype, Color with Select Color, Lineweight); Apply / OK / Cancel; one undo step. **New:** a copy's own attribute settings (`insert.ao`, in the block's coordinates, so they move, turn and scale with the copy; only what differs from the definition is kept). DXF writes them on the ATTRIB and reads them back; an ATTRIB that AutoCAD moved, turned or resized in one copy now stays where AutoCAD put it. | `tests/studio_dblclk.test.mjs` (9 tests) |
| **Edit Attribute Definition** (Tag, Prompt, Default); TEXTEDIT on an attribute definition opens it. | `dev/e2e_dblclk.mjs` |
| **Hatch Editor tab:** shown while only hatches are selected (another tab can be picked; it comes back with a click): Recreate boundary, the pattern gallery (drawn by the hatch code), Type (Solid / Pattern), Color, Angle, Scale, Layer, Set Origin and Bottom Left … Center / Use Current Origin, Match Properties, Draw order, Close Hatch Editor; every change applies to all selected hatches as one undo step. **Commands:** HATCHEDIT (HE), -HATCHEDIT (Properties, recreate Boundary, Origin, DRaw order), HATCHSETORIGIN, HATCHTOBACK. | `tests/studio_dblclk.test.mjs`, `dev/e2e_dblclk.mjs`, command sweep |
| **Fixed (since blocks were added):** picking an attribute definition (a click, or any command that picks one object) recursed without end and stopped with "Maximum call stack size exceeded". | `tests/studio_dblclk.test.mjs` |
| **Not done:** BEDIT (a block without attributes opens Properties); attribute oblique / backwards / upside down, plot style, dragging one attribute by its grip; associative hatches, gradients, user-defined hatches, background colour, transparency, separate hatches, the classic Hatch Edit dialog (AutoCAD shows it only with the ribbon off); SPLINEDIT on a double-click. | DOUBLE_CLICK_EDITORS.md |
| Totals | Node: 528 tests, 523 pass, 5 TODO, 0 fail. Browser: TEST_REPORT §30. Commands verified: 119 / 284 = 41.9 % (HATCHEDIT and EATTEDIT from AutoCAD's list; -HATCHEDIT, HATCHSETORIGIN, HATCHTOBACK added to it). |

## Batch "Phase 7a: walls, doors, windows, rooms" (2026-12-02)

| Item | Evidence |
|---|---|
| **Walls** (WALL / WALLADD; Architecture tab): thickness, height, base elevation, justification (Center / Left / Right), material, fill. **Joins as AutoCAD Architecture cleans them up**: L (mitred), T (stops at the face, the face broken), cross, any angle (60° mitre by hand), straight on (one face, no line between); a wall drawn from another's face joins the same way. The walls' pieces tile each junction and an edge is drawn only where no other wall lies outside it: nothing overlaps. Worked out again in the same undo step on every change (core/archupdate.js through depend.afterEdit). | `tests/studio_arch.test.mjs` (7 tests), `dev/e2e_arch.mjs` (29 checks) |
| **Doors, windows, openings** (DOOR, WINDOW, OPENING): hosted by a wall at a position along it; width, height, sill, style (single / double / sliding doors; casement / sliding / fixed windows), hinge, side, frame. They cut the wall through, fit checks (inside the wall, not overlapping), move with their wall, slide along it (MOVE, grip, Properties), go with it when it is erased, and go in the copy of their wall when copied with it (COPY, ARRAY, MIRROR, paste). Plan symbols: frames, leaf and swing; window frame and glass. | same |
| **Rooms** (ROOM / SPACEADD): boundary from wall faces closed across openings (and lines); net area (columns as islands), perimeter, label "NAME / 10.44 m²"; follow their walls. **Columns** (rectangular / round, filled) and **beams** (dashed in plan). Properties for all; plan area and net face area of a wall. DXF writes what they draw (report says so); EXPLODE; screen and PDF. | same; ARCHITECTURE_OBJECTS.md |
| **Fixed while testing in the browser:** a wall with a T in its middle and a door in one half lost the other half's outer face (the cut was made on both halves together, which merged them); now each piece is cut on its own (regression test). | `tests/studio_arch.test.mjs` |
| **Not done (next 7 batches):** arc walls, wall styles with components, floors, ceilings, levels, materials library, furniture placement, lighting and electrical symbols, room schedules, AutoCAD Architecture objects from DWG / DXF. **To check with the Owner:** the default sizes (wall 230 × 3000, door 900 × 2100, window 1200 × 1200 sill 900, column 230 × 450) and m² / sq ft for room areas. | ARCHITECTURE_OBJECTS.md |
| Totals | Node: 542 tests, 537 pass, 5 TODO, 0 fail. Browser: TEST_REPORT §31. Commands verified: 126 / 291 = 43.3 % (WALL, DOOR, WINDOW, OPENING, ROOM, COLUMN, BEAM added). |

## Batch "Phase 7b: curved walls, wall styles, materials" (2026-12-02)

| Item | Evidence |
|---|---|
| **Curved walls** (WALL › Arc: a point on the curve, then its end): joined to straight and curved walls where the faces really cross (circle / line, circle / circle), faces stored and drawn as true arcs (DXF ARC), worked with as pieces ≤ 0.05 mm off the curve; middle grip bends it, Properties Shape and Radius; doors and windows round the curve (cut on the curve, window lines as arcs, grip slides round); rooms follow. By hand: half circle r 3000 closed by a straight wall, corners √(3100² − 100²), room 2900² acos(100/2900) − 100 √(2900² − 100²) = 12.63 m²; grip to 0,1500 → bulge 0.5; door at 45° = 2356, jambs ±0.15 rad. | `tests/studio_arch2.test.mjs` (7 tests), `dev/e2e_arch2.mjs` (43 checks) |
| **Wall styles** (WALLSTYLE; Wall Styles dialog): name, use (external / internal), components (material + thickness, left face → right face); a wall with a style takes its width, draws the lines between components (clipped to the wall: they stop at joins and doors, meet at the mitre) and each material's hatch; changing a style redraws its walls in one undo step; rename follows; delete refused while used; Flip components; a mirror keeps each finish on its face; WALL › Style; Properties › Style. Six starting styles (brick 230 / 115, AAC 200 / 100, gypsum partition, RCC 150; 12 mm plaster). | same |
| **Materials** (MATERIALS, MAT; Materials dialog): name, category, plan hatch and scale, colour (for 3D); a change redraws the walls of the styles using it; rename follows in styles and walls; delete refused while used; sixteen starting materials. Styles and materials are saved in the drawing and checked when read. | same |
| **Fixed while testing in the browser:** a curved wall bent across a room's point made the room find the wall's inside as its area; a room whose point a wall now covers looks again from the middle of its last boundary (unit test). | `tests/studio_arch2.test.mjs` |
| **Not done:** floors, ceilings, levels (7c); furniture, lighting, electrical symbols (7d); cleanup between different styles' components at a join; the product library (spec §8, later). **To check with the Owner:** 12 mm plaster, the starting styles and materials. | ARCHITECTURE_OBJECTS.md |
| Totals | Node: 551 tests, 546 pass, 5 TODO, 0 fail. Browser: TEST_REPORT §32. Commands verified: 128 / 292 = 43.8 %. |

## Batch "Phase 7c: floors, ceilings, levels" (2026-12-03)

| Item | Evidence |
|---|---|
| **Floors** (FLOOR / SLABADD / FLOORADD): a click inside a room (the floor follows the room in the same undo step; one per room), a closed polyline or circle, or Points; finish = a material (its hatch drawn, set out from the room's corner or centre, at an angle), finish thickness, floor level offset; label: finish and FFL (level elevation + offset: ±0.000, +3.150, −0.020; feet and inches in imperial drawings). By hand: box 4000 × 3000 (230) → 3770 × 2770 = 10.44 m², tiles from 115,115; stretched 1000 → 4770 × 2770, one undo back. | `tests/studio_arch3.test.mjs` (10 tests), `dev/e2e_arch3.mjs` (44 checks) |
| **Ceilings** (CEILING / CEILINGADD): the same outlines; type slab / gypsum / POP false ceiling / grid (600 × 600, Grid), height above the floor (2700), material; label type and CH. A 1200 × 600 grid by hand (lines 600 apart along y, 1200 along x). | same |
| **Floor plan / ceiling plan** (RCP; Architecture tab buttons): floors or ceilings shown, the other hidden (not picked, snapped or plotted); kept in the drawing, an undo step. | same |
| **Levels** (LEVELS dialog, LEVEL with New / All / Current / a name, the level box on the ribbon, Properties › Level): name, elevation, floor-to-floor height; the second level puts what is drawn on the first; new objects on the current level; walls join and rooms close only on their own level (a First wall across Ground's walls leaves them unchanged; BED on First 1770 × 2770 beside LIVING on Ground 3770 × 2770); other levels hidden or faded (not editable); doors on their wall's level, floors on their room's; FFL follows a level's elevation; a level with objects cannot be deleted; one level left → objects lose their level; drawings with damaged levels repaired when read. | same |
| **Also:** materials count floor finishes and ceiling materials (rename follows, a hatch change redraws, delete refused); COPY of a room with its floor makes the copy follow the copied room, a floor copied alone keeps its outline; DXF writes floors and ceilings (as what they draw, on FLOORING / CEILING) and only the current level (the report counts the rest); PDF plots the current level and the plan shown; EXPLODE. | same; ARCHITECTURE_OBJECTS.md |
| **Fixed while testing:** a floor copied with its room still followed the original room; the floor's label touched the room's area (now 3.2 × the text height below). | `tests/studio_arch3.test.mjs` |
| **Not done:** skirting, coves, bulkheads, sloped floors, cut-tile counts; levels in 3D, sections and elevations (Phase 8); furniture, lighting, electrical symbols (7d). **To check with the Owner:** 50 mm floor build-up, 2700 ceiling, 600 grid, levels in metres to three places, the floor / ceiling labels, a new level 3000 up. | ARCHITECTURE_OBJECTS.md |
| Totals | Node: 566 tests, 561 pass, 5 TODO, 0 fail. Browser: TEST_REPORT §33. Commands verified: 133 / 297 = 44.8 % (FLOOR, CEILING, LEVEL, RCP, LEVELS added). |

## Batch "Phase 7d: furniture, lighting, electrical symbols" (2026-12-03)

| Item | Evidence |
|---|---|
| **Symbol library** (FURNITURE / LIGHTING / ELECTRICAL; Interior tab): 38 original symbols (beds, wardrobe, sofas, tables, kitchen and bath fittings; downlights, spots, pendants, chandelier, wall light, strip light, fans; switches, sockets, TV / data / AC points, boards), each drawn as SVG; size and rotation; Place starts SYMBOL. | `tests/studio_symbols.test.mjs` (6 tests), `dev/e2e_symbols.mjs` (21 checks) |
| **SYMBOL**: name (or its unique start; ? lists), each click places one; Width / Depth / Length / Size / Rotation kept. Each size is a block drawn at that size and named after it ("Queen bed 1500x1950"), reused; parts on layer 0 shown on the copy's layer (FURNITURE, LIGHTING / ELECTRICAL); furniture by the middle of its back edge. By hand: a Queen bed at 1000,1000 spans 250 … 1750 × 1000 … 2950; 1800 wide turned 90° at 3000,0 spans 1050 … 3000 × −900 … 900. | same |
| **Plans:** furniture in the floor plan, lighting in the ceiling plan, points in both (entity.plan; Properties › Shown in). **Properties:** the symbol, Width / Depth / Length / Size (swaps to that size's block, one undo step). | same |
| **SYMCOUNT** (as AutoCAD's COUNT): the current level's symbols by kind and size; Table places a table (category, symbol, number). DXF: named blocks with parts on layer 0; EXPLODE gives the parts on the copy's layer. | same |
| **Fixed while testing in the browser:** the library's size fields ran outside the dialog (labels 170 px wide in a 230 px panel); now they fit (checked). | `dev/e2e_symbols.mjs` |
| **Not done:** wiring, circuits and loads; room schedules; furniture linked to products and prices (Phase 9). **To check with the Owner:** the symbol drawings (or the office's own block library), furniture sizes, symbol sizes. | ARCHITECTURE_OBJECTS.md |
| Totals | Node: 577 tests, 572 pass, 5 TODO, 0 fail. Browser: TEST_REPORT §34. Commands verified: 138 / 302 = 45.7 % (SYMBOL, SYMCOUNT, FURNITURE, LIGHTING, ELECTRICAL added). |

## Batch "Phase 7e: schedules" (2026-12-03)

| Item | Evidence |
|---|---|
| **SCHEDULE** (SCHEDULEADD; Architecture tab › Schedules, Interior tab › Symbol schedule): Rooms (No., Room, Area, Perimeter, Floor finish with FFL, Ceiling with CH, Total), Doors (type and size counted), Windows (with sill), Symbols (each size in each room, one category or all); the current level or all levels (a Level column); previewed at the cursor. By hand: two rooms 2770 × 3770 = 10.44 m² (13.08 m), total 20.89 m²; doors 1000 × 2100 × 1 and 900 × 2100 × 2. | `tests/studio_schedules.test.mjs` (5 tests), `dev/e2e_schedules.mjs` (20 checks) |
| **Kept up to date inside each edit** (core/depend.js → core/schedules.js): a rename, a wall moved (3270 × 3770 = 12.33 m²), a room erased, a door restyled or erased, a symbol moved, a level renamed, the units (112.4 sq ft, 42' 10 15/16") — one undo step with the change. A column made wider stays; the title fits on one line. | same |
| **Properties:** what it lists, its symbols and levels, **Keep up to date** (unticked: kept as it is and editable by TABLEDIT; ticked: filled in again). A following schedule refuses TABLEDIT and says why. The file keeps it; an unknown schedule is kept aside. DXF: lines and text. | same |
| **Fixed:** a room that looked for its boundary again (a rename, a wall moved) took a furniture symbol standing in it for a wall and shrank to the bed's outline (since 7d). Library symbols and tables no longer bound rooms. | `tests/studio_schedules.test.mjs` (the bed in GUEST), `dev/e2e_schedules.mjs` (the bed in BED) |
| **Fixed after looking at the browser test:** a narrow schedule's title wrapped onto two lines; the columns now widen to fit it. | screenshot `02-schedules` |
| **Not done:** door / window marks and tags on the plan; wiring and circuits; AutoCAD Architecture objects from DWG / DXF. **To check with the Owner:** the columns, m² and metres, doors counted by size without marks. | ARCHITECTURE_OBJECTS.md |
| Totals | Node: 583 tests, 578 pass, 5 TODO, 0 fail. Browser: TEST_REPORT §35. Commands verified: 139 / 303 = 45.9 % (SCHEDULE added). |

## Batch "Phase 7f: wiring and circuits" (2026-12-03)

| Item | Evidence |
|---|---|
| **WIRE** (WIREADD; Interior tab › Wiring): click a switch, light or point, then each next one; a click on a symbol joins the wire to its centre; Circuit, Arc / Straight, Undo, kept. Wires: dashed arcs (bulge 0.3) or straight lines on ELECTRICAL; to a light fitting, shown in the ceiling plan only. By hand: a 1000 wire is 1058.96 long, its middle 150 to the right; the run switch → 3 downlights → fan = 5983.42 mm. | `tests/studio_wiring.test.mjs` (5 tests), `dev/e2e_wiring.mjs` (17 checks) |
| **Joined:** inside each edit (core/depend.js → core/wiring.js) the joined ends go back on their symbols: a light moved, dragged or moved with MOVE takes its wires, one undo step; erased, the wires let go; an end grip dragged lets go; the middle grip bends it; copied with the lights, the copies are joined. | same |
| **Circuits and loads:** loads per symbol (library values; Properties › Load (W)); CIRCUITS lists lights, fans, sockets, power points, load and wiring with the IS 732 / CPWD checks (lighting ≤ 10 points and ≤ 800 W; power ≤ 2 power points); its Table, SCHEDULE › Circuits and the ribbon place a circuit schedule kept up to date. By hand: 3 × 12 + 75 = 111 W; 3 power sockets = 3000 W, flagged; 11 downlights flagged. | same |
| **Also:** wires never bound a room (a wire across a room left its area 3770 × 2770; the test fails without the fix); the file keeps wires and loads and keeps a bad circuit name or load aside; DXF writes the dashed ARC on ELECTRICAL and reports it; EXPLODE gives the arc. | `tests/studio_wiring.test.mjs` |
| **Changed after looking at the browser test:** wires to lights were also shown in the floor plan, where the lights are hidden; they now go with the lights into the ceiling plan. | screenshot `02-circuits`, unit test |
| **Not done:** switching (which switch works which light), conduit and cable sizes, voltage drop, phase balance; wires end at a symbol's centre, not its outline; AutoCAD Architecture / MEP objects from DWG / DXF; door / window tags. **To check with the Owner:** the loads per point, the IS 732 checks used, dashed arcs. | ARCHITECTURE_OBJECTS.md |
| Totals | Node: 590 tests, 585 pass, 5 TODO, 0 fail. Browser: TEST_REPORT §36. Commands verified: 141 / 305 = 46.2 % (WIRE, CIRCUITS added). |

## Batch "DWG wipeouts" (2026-12-03)

| Item | Evidence |
|---|---|
| **WIPEOUT and IMAGE decoded** by the Studio's DWG reader (the image entity's R2010+ layout: insertion point, u / v pixel vectors, size, display and clip flags, clip mode, rectangle or polygon boundary; the image definition and reactor handles). The 52 wipeouts (14, 18, 20, 0) and 4 images of the samples read bit-exactly (the reader checks that each object's data ends where its decoder stops). | `tests/studio_dwg_fidelity.test.mjs` (real drawings, skipped where the samples are absent) |
| **Wipeouts come in** as Studio wipeouts (the DXF import's pixel-to-drawing conversion, now tested by hand: a 1 × 1 image 400 × 300 at 100,200 → corners 100,200 … 500,500; a polygon boundary). Every wipeout of a block the drawing keeps comes in (12, 12, 18 in samples 1–3, each about 1 m²); the others are in blocks the drawing does not use, which the import leaves out. | same, `dev/e2e_dwg_import.mjs` samples 1–4 |
| **RAY and XLINE decoded** (a point and a direction). No sample drawing has one: checked with a hand-made object through the converter only, not against a real file. | `tests/studio_dwg_fidelity.test.mjs` |
| **Not done:** raster images (no Studio image object yet), REGION from DWG, paper-space layouts. LIMITATIONS.md's DWG section rewritten to what the import does today. | DESIGN_STUDIO_LIMITATIONS.md |
| Totals | Node: 593 tests, 588 pass, 5 TODO, 0 fail. Browser: TEST_REPORT §37. |

## Batch "Phase 8 prototype: the 3D view" (2026-12-03)

| Item | Evidence |
|---|---|
| **Kernel installed with the Owner's approval:** three@0.187.0, manifold-3d@3.2.1 (the Owner chose 3.2.1 over 3.5.5, which brings 61 tooling packages including sharp). Loaded only when the 3D view opens; not precached; licence texts in public/third-party-licenses. | package.json, vite.config.js |
| **core/model3d.js:** walls (joined bodies, openings cut with the plan's own footprints, curved walls too), floors, ceilings, columns, beams, on their levels. By hand: 16,401,300,000 mm³ of walls; less a door and a window 15,635,400,000; floor and ceiling heights; a level's wall at 3000 … 6000; all solids closed; an edit in 2D gives the new 3D; 100 walls with 50 openings in 45–48 ms. | `tests/studio_3d.test.mjs` (4 tests) |
| **3DORBIT** (3DO, VIEW3D; 3D Modeling and View tabs): the 3D view with orbit / pan / zoom, Zoom to fit, Ceilings, the information line; rebuilt on every drawing change, Ctrl+Z / Ctrl+Y work while it is open; a browser without WebGL gets a message instead of an error. | `dev/e2e_3d.mjs` (12 checks) |
| **Found by the browser test:** the workspace ignores keys while a dialog is open, so Ctrl+Z did nothing in the 3D view (an earlier, weaker check had passed anyway); the 3D view now handles Ctrl+Z / Ctrl+Y itself and the check sees the ceiling go and come back. | same |
| **Not done:** furniture solids, sections, elevations, materials' colours in 3D, glTF export; first-open time over the internet, memory and other browsers not measured. | KERNEL_EVALUATION.md |
| Totals | Node: 598 tests, 593 pass, 5 TODO, 0 fail. Browser: TEST_REPORT §38. |

## Batch "Phase 8a: furniture and fittings in 3D, materials' colours" (2026-12-03)

| Item | Evidence |
|---|---|
| **core/symbols3d.js:** the 38 library symbols as boxes and cylinders at their real size (furniture heights, lights from their room's ceiling, points at mounting heights); placed / turned / mirrored with the block's own matrix. By hand: a Queen bed 250 … 1750 × 1000 … 2950 × 0 … 1000 and its three parts' volumes; turned 90° 1050 … 3000 × −750 … 750; a downlight at 2670 … 2700 and 2570 … 2600 after the ceiling is lowered; a fan 900 … 2100 across, 2240 … 2700; a switch plate 1200 … 1286. | `tests/studio_3d.test.mjs` (3 new tests) |
| **Colours:** a wall's style outer component (cement plaster #cfc8b8), a floor's finish (#e7e2d9), a ceiling's material (#fafafa); a wall without either keeps the default. | same |
| **3D view:** Furniture and fittings switch; lights glow; Zoom to fit at about 47° (at 32° the walls hid furniture against them, found by the browser test). | `dev/e2e_3d.mjs` (15 checks; 3 new) |
| **To check with the Owner:** the heights (KERNEL_EVALUATION.md, Phase 8a). | KERNEL_EVALUATION.md |
| Totals | Node: 601 tests, 596 pass, 5 TODO, 0 fail. Browser: TEST_REPORT §39. |

## Batch "Phase 8b: sections and elevations" (2026-12-03)

| Item | Evidence |
|---|---|
| **core/section3d.js:** a view of the 3D model from a mark's line and side: the solids grouped (walls, columns and beams as one; floors; ceilings; each symbol), turned and clipped to the view's box; the cut is their cross-section on the plane (filled grey, outlined heavy); what is seen beyond is the edges with hidden lines removed exactly (each edge cut back where a nearer face covers it), pieces on one line joined. By hand: the three cut walls and the far wall's window (8 lines exactly); looking south the door breaks the foot line; a column hides the window's sill and head behind it; a 600 wardrobe behind the wall shows only its sides inside the window; interior elevations cut the side walls, floor, ceiling, and over a door only the wall above it; 40 rooms in about 90 ms. | `tests/studio_sections.test.mjs` (10 tests) |
| **Section mark** (entity `section`, kind section / elevation): drawn in plan (centre line, heavy ends, arrows, names; an elevation's circle and arrow); grips; mirror turns its side; never bounds a room; DXF writes what it draws, its drawing as a block. | same |
| **SECTION, ELEVATION, SECTIONUPDATE** (aliases SECTIONPLANE, BLDGSECTIONLINEADD, BLDGELEVATIONLINEADD, INTERIORELEVATION, SECUP): the mark, the drawing's block and the drawing in one undo step; the drawing's place asked first, then the command waits for the 3D kernel if it is still loading (Esc cancels); Properties: kind, name (renames the title at once), Flip, depth, Up to date / Out of date with Update. Ribbon: Architecture and 3D Modeling › Sections. | same, `dev/e2e_sections.mjs` (20 checks), command sweep |
| **Shared kernel loader** (`src/studio/kernel3d.js`): the 3D view and the commands load Manifold once per page, on first use. | same |
| **To check with the Owner:** mark and title sizes, the grey cut, line weights, interior elevations seen from the clicked point (KERNEL_EVALUATION.md, Phase 8b). | KERNEL_EVALUATION.md |
| Totals | Node: 614 tests, 609 pass, 5 TODO, 0 fail. Browser: all 31 suites, 830 checks, pass; samples 1–4 pass (TEST_REPORT §40). |

## Batch "Phase 8c: export for rendering (glTF)" (2026-12-03)

| Item | Evidence |
|---|---|
| **core/gltf.js:** the model as glTF 2.0 binary, written here (no library). Metres, Y up (a turn, not a mirror), the plan's middle at 0, 0 (kept in extras); a node per object under a node per kind; symbols named after their blocks; materials named as the drawing's, colours in linear light, light fittings glowing; flat faces. By hand: the house x ±3.115, y 0 … 3, z ±2.115 m, walls 16.4013 m³ from the file's triangles; a bed at its plan place; #cfc8b8 → 0.6240, 0.5776, 0.4793. three.js's own loader opens every file the same. 100 walls, 50 doors: 2000 triangles, 189 KB. | `tests/studio_gltf.test.mjs` (6 tests) |
| **GLTFOUT** (EXPORTGLTF, GLBOUT), File › Export glTF, Output › Export › glTF (3D), 3D Modeling › View › Export glTF; the 3D view's Export glTF saves what it shows. | `dev/e2e_gltf.mjs` (9 checks: the browser's saved file read back and opened with three.js), command sweep |
| **Not checked:** the file in Blender / D5 / Twinmotion / Enscape (needs the office's software); no textures, door leaves or glass yet. **To check with the Owner:** the office's renderer and what its importer wants. | KERNEL_EVALUATION.md |
| Totals | Node: 621 tests, 616 pass, 5 TODO, 0 fail. Browser: all 32 suites, 840 checks, pass; samples 1–4 pass (TEST_REPORT §41). |

## Batch "Phase 8d: performance on a full flat" (2026-12-03)

| Item | Evidence |
|---|---|
| **The flat** (`tests/fixtures/flat.mjs`): two storeys of a 3-bedroom flat 12 × 10 m. 24 walls, 36 openings, 16 rooms with floors and ceilings, 134 symbols; 10,824 triangles in 3D. | `tests/studio_flat_perf.test.mjs` (6 tests) |
| **Timed within budget.** Node: a partition move with everything that follows 20 ms; the whole 3D model about 110 ms; a section through both storeys about 0.2–0.3 s; 4 interior elevations about 0.23 s; glTF 20 ms (896 KB). Browser (headless, software graphics): opening 0.4 s; a zoom step adds 42 ms over an empty drawing; the 3D view 0.6 s; a section 1.6 s; the export 1.0 s. | same, `dev/e2e_flat_perf.mjs` (14 checks) |
| **Checked by hand:** BED 2's area before and after the partition moves; the section's cuts (the window in the east wall, the door in the partition, the beam, both storeys); all solids closed; every symbol inside the flat; the export's size. | same |
| **Found and fixed:** a click in a wall picked the floor or room along its face. A click inside a wall's body is now a near-direct hit; the test fails with the old rule. | same, KERNEL_EVALUATION.md |
| **Also corrected:** the 8b sections test switched levels with the wrong command (`LEVEL S Ground`), so its level check passed without testing anything. It now goes back to Ground properly, and a control proves the filter works. | `tests/studio_sections.test.mjs` |
| Totals | Node: 627 tests, 622 pass, 5 TODO, 0 fail. Browser: all 33 suites, 854 checks, pass; samples 1–4 pass (TEST_REPORT §42). |

## Batch "Phase 8e: 3D solids drawn by hand" (2026-12-03)

| Item | Evidence |
|---|---|
| **BOX** (first corner and opposite corner, Center, Cube, Length, 2Point, negative heights), **EXTRUDE** (EXT: closed polylines, circles, ellipses, closed splines, regions with holes, lines and arcs closing a loop), **REVOLVE** (REV: axis by points, Object, X, Y; any angle up to 360° either way, right-hand rule; STart angle, Reverse; **Upright**, the Studio's own, stands the solid at the axis start). DELOBJ (default 3) uses the profiles up in the same undo step. The 3D Modeling tab's Create group and the Draw menu. | `tests/studio_solids.test.mjs` (9 tests), `dev/e2e_solids.mjs` (18 checks), command sweep |
| **A solid is kept as what it is made from** (core/solids.js): kind, sizes, profile, axis, angle, elevation, material. It is drawn in plan as its wireframe from above, is picked by a click inside it, and is moved, copied, turned, mirrored and scaled with the 2D tools. Properties edits its numbers and shows its volume (exact, arcs included). | same |
| **Everywhere the model goes:** the 3D view, sections and elevations, the glTF export (a Solids group), levels; DXF writes the plan outline; EXPLODE gives the profile back as a region. Solids never bound a room. | same, KERNEL_EVALUATION.md |
| **Not built:** EXTRUDE's Direction / Path / Taper, surfaces, a 3D UCS, booleans of solids, PRESSPULL and gizmos, the other primitives, 3DSOLID in DWG / DXF. | DESIGN_STUDIO_LIMITATIONS.md |
| Totals | Node: 639 tests, 634 pass, 5 TODO, 0 fail. Browser: all 34 suites, 875 checks, pass; samples 1–4 pass (TEST_REPORT §43). Verified command coverage 149 / 308 (48.4%). |

## Batch "Door and window marks and tags" (2026-12-03) — VERIFIED (browser tests run after the merge)

| Item | Evidence |
|---|---|
| **Marks** (core/tags.js): one per door type (style, width, height) and window type (style, width, height, sill), D1, D2 … / W1, W2 …, widest first as the schedules list them; a mark given by hand in Properties (the automatic ones skip it; cleared, the automatic one returns). The door and window schedules have a Mark column and group by it. | `tests/studio_tags.test.mjs` (5 tests), `tests/studio_schedules.test.mjs` |
| **Tags** (DOORTAG, WINDOWTAG; aliases TAGDOOR, TAGWINDOW; Architecture › Tags): pick a door or window (a click anywhere in its footprint), then the tag's place (Enter: a door's in its swing, 0.45 × its width out; a window's on the room side); All tags every one not yet tagged. Drawn as the mark in a circle (doors) or a hexagon (windows). A tag follows its door inside the same edit: slid, its wall moved, resized (marks renumbered), deleted (the tag goes too; one undo brings both). A tag moved by hand keeps its new offset. Tags never bound rooms; DXF writes what they draw; EXPLODE gives a circle and text. | same; a test with the follow rule broken fails |
| **Browser** (`dev/e2e_tags.mjs`, 12 checks): Architecture › Tags; Door tag All with each tag where worked out by hand, drawn; Window tag by a real click on the window; the 900 door picked by a click on its leaf, Mark typed in Properties shows on its tag (and the 750 becomes D1); the door slid in Properties, its tag follows; a click on a tag picks it; Delete takes the door and its tag, Ctrl+Z brings both; the door schedule's Mark column. The browser command sweep's DOORTAG / WINDOWTAG and the schedules test (Mark column) pass. Merged first as IMPLEMENTED (cf7741f, at the Owner's request); verified afterwards. | `dev/e2e_tags.mjs`, TEST_REPORT §44 |
| **Not done:** a tag copied with its door stays with the original door; one number per door. **To confirm with the Owner:** D / W marks by type (or one number per door), circle for doors and hexagon for windows, text 150. | ARCHITECTURE_OBJECTS.md |
| Totals | Node: 646 tests, 641 pass, 5 TODO, 0 fail. Browser: all 35 suites, 889 checks, pass; samples 1–4 pass (TEST_REPORT §44). |

## Next tasks, in order

1. ~~Phase 6 — DXF import and export~~ **done 2026-12-01 (batch "DXF")**, see DXF_COMPATIBILITY_REPORT.md. Open item: a
   designer opens an exported DXF in AutoCAD, and 2–3 real AutoCAD-saved DXFs go into `design-samples/dxf`.
2. ~~Phase 5 — Paper layouts, viewports, scales, vector PDF, batch plot~~ **done 2026-12-01**, see PLOT_PDF_REPORT.md. Open items:
   the company's own title block (needs the file); a printed sheet measured with a scale rule (needs a printer).
3. ~~§6 shortcut engine~~ **done 2026-12-02**, see KEYBOARD_SHORTCUTS.md. Open: F4 / F5 / F6 / F12 and Ctrl+2 / 3 / 4 need
   their features (3D, isometric drafting, dynamic input, palettes); Firefox / Safari; a person trying the keys in a real window.
4. ~~§24 system variables~~ **done 2026-12-02**, see SYSTEM_VARIABLES.md. Open: the 19 fixed variables wait for their features
   (dynamic input, angle formats, linetype scale, annotative scale, selection cycling, the missing snaps).
5. **Remaining draw commands:** ~~POINT, DIVIDE, MEASURE, XLINE, RAY, DONUT, REVCLOUD, BOUNDARY, WIPEOUT, DRAWORDER~~ **done 2026-12-02**
   (DRAW_COMMANDS_2.md). ~~MATCHPROP, ALIGN, PEDIT, GROUP, OVERKILL and REVERSE~~ **done 2026-12-02** (EDIT_COMMANDS_2.md).
   ~~TABLE, REGION (with UNION / SUBTRACT / INTERSECT)~~ **done 2026-12-02** (TABLE_REGION.md). Task 5 is complete.
6. ~~**Selection:** fence, polygon, previous, select similar, quick select~~ **done 2026-12-02** (SELECTION.md). Open: lasso,
   selection cycling, named selection sets, FILTER, multifunction grips.
6a. **Work like AutoCAD (the Owner's request, 2026-12-02), before Phase 7:** ~~(A) editing text in place by double-click~~
   **done 2026-12-02** (TEXT_EDITING.md); ~~(B) AutoCAD's Dimension Style Manager with its Modify tabs~~ **done
   2026-12-02** (DIMENSION_STYLES.md; part 1 the manager and five tabs, part 2 Alternate Units and Tolerances); ~~(C) the Text Style and
   Layer Properties Manager laid out like AutoCAD's~~ **done 2026-12-02** (TEXT_STYLE_AND_LAYERS.md); ~~(D) the other double-click editors (attributes, hatch, polyline)~~ **done 2026-12-02**
   (DOUBLE_CLICK_EDITORS.md). Task 6a is complete.
7. **Phase 7 (architecture):** ~~7a walls, doors, windows, openings, rooms, columns, beams~~ and ~~7b curved walls, wall styles,
   materials~~ **done 2026-12-02**; ~~7c floors and ceilings (from rooms), floor / ceiling plans, levels~~ **done 2026-12-03**
   and ~~7d furniture, lighting and electrical symbols~~ ~~7e schedules~~ and ~~7f wiring and circuits~~ **done 2026-12-03** (ARCHITECTURE_OBJECTS.md). Still
   open in Phase 7: ~~door / window tags~~ **done 2026-12-03**; AutoCAD Architecture objects from DWG / DXF is **blocked on a sample**: the reader's object
   statistics for samples 1–4 (2026-12-03) show no AEC / AECB / MEP objects at all (sample 2 carries only an
   AEC_PROPERTY_SET_DEFS dictionary), so there is nothing real to build and test against; it needs one drawing with AutoCAD
   Architecture walls / doors from the office.
7a. ~~**DWG fidelity:** WIPEOUT (and RAY, XLINE) from DWG~~ **done 2026-12-03** (batch "DWG wipeouts"). Still not read from
   DWG: REGION (11 in sample 4: its ACIS data), raster images (4 in the samples: the Studio has no image object yet),
   paper-space layouts.
8. Phase 8: ~~3D kernel evaluation~~ and ~~the measured prototype~~ **done 2026-12-03** (KERNEL_EVALUATION.md). Next: the Owner
   reviews the measurements; Phase 8 proper: ~~8a furniture and fittings in 3D, materials' colours~~ and ~~8b sections and elevations~~ and
   ~~8c glTF export for rendering~~ and ~~8d a performance test on a full flat~~ and ~~8e 3D solids drawn by hand (Box, Extrude,
   Revolve)~~ **done 2026-12-03**. Every item planned for Phase 8 is built; the row stays PARTIAL because surfaces, meshes,
   booleans of solids and a 3D UCS are not (DESIGN_STUDIO_LIMITATIONS.md). Waiting on the Owner: the heights and section
   settings to confirm; the office's renderer for the glTF file.

## How to verify (commands)

```
cd frontend
npm test                                          # all node tests
npx vite --config vite.harness.config.js --port 5199 --strictPort   # Studio harness (fake API, no real data)
node dev/e2e_studio.mjs; node dev/e2e_phase3.mjs; node dev/e2e_phase3b.mjs; node dev/e2e_phase3c.mjs
node dev/e2e_dimstyle.mjs; node dev/e2e_phase3d.mjs; node dev/e2e_phase4a.mjs; node dev/e2e_command_sweep.mjs
node dev/e2e_dxf.mjs; node dev/e2e_layout.mjs; node dev/e2e_office.mjs; node dev/e2e_textstyle.mjs; node dev/e2e_shortcuts.mjs
node dev/e2e_sysvars.mjs; node dev/e2e_draw2.mjs; node dev/e2e_edit2.mjs; node dev/e2e_table_region.mjs; node dev/e2e_select.mjs; node dev/e2e_textedit.mjs; node dev/e2e_dimstylemgr.mjs; node dev/e2e_dimtol.mjs; node dev/e2e_dlgs.mjs; node dev/e2e_dblclk.mjs; node dev/e2e_arch.mjs; node dev/e2e_arch2.mjs; node dev/e2e_arch3.mjs; node dev/e2e_symbols.mjs; node dev/e2e_schedules.mjs; node dev/e2e_wiring.mjs; node dev/e2e_3d.mjs
node dev/build_command_registry.mjs               # refresh the register and the matrix command table
```
