# Mood Design Studio — Feature compatibility matrix

Audit against the Owner's activation specification (*Mood Design Studio Pro — complete feature activation*, 54 sections).
Last audited **2026-12-01** on branch `studio-p4` (built on local `main` 8a4e9ff).

**Statuses:** NOT_STARTED · PARTIALLY_IMPLEMENTED · IMPLEMENTED_UNVERIFIED · VERIFIED_WORKING · FAILED_TESTING · BLOCKED ·
NOT_APPLICABLE · DEFERRED_WITH_OWNER_APPROVAL. A visible tool is not proof: **VERIFIED_WORKING** needs a passing automated
unit test *and* a passing real-browser test. Unbuilt tools are disabled in the menus and ribbon and show their phase.

Machine-readable command register: [`cad-command-registry.json`](cad-command-registry.json). Its statuses are not set by
hand. `frontend/dev/build_command_registry.mjs` computes them from the engine's real command list and the test files. To
refresh this table and the JSON, run `node dev/build_command_registry.mjs` from `frontend/`.

## 1. Coverage figures (measured, not estimated)

| Measure | Numerator / denominator | % | How measured |
|---|---|---|---|
| Commands (§4) | **109 / 280** applicable | **38.9 %** | Registry. 16 more commands are excluded (desktop-only or proprietary services; reasons listed). PAN and REGEN are built, but no browser test can see their effect. |
| Spec §44 math dataset | **15 / 20** rows pass (§44 numbers 1–14 and 16; 3 and 4 are one test, 7 and 8 are one test) | 75 % | `tests/studio_math_dataset.test.mjs`. Rows 15, 17, 18, 19 and 20 are reported as TODO because 3D, furniture rules, walls and materials do not exist yet. |
| §6 shortcut table (30 rows) | **23 / 30** working | 77 % | All but F4, F5, F6, F12, Ctrl+2, 3, 4 (features not built; the keys explain that). Ctrl+N and Ctrl+Tab are kept by the browser in a normal tab: Alt+N and Ctrl+F6 always work. See KEYBOARD_SHORTCUTS.md. |
| §24 system variables | **35 / 55** working (OSMODE now includes the node snap) (+19 fixed at the one supported value, 1 read only) | 64 % | Typed registry, SETVAR (and typing a name), SETVAR ?, Tools › System variables. Scopes: drawing (undoable) / you (browser) / Studio (fixed). Unsupported values are refused with the reason. See SYSTEM_VARIABLES.md. (The earlier "57" was a miscount: §24 names 55.) |
| File formats (§26) | 2 import (DWG, DXF) / 1 export (DXF) | — | DWG import verified on 4 company drawings. DXF import and export verified (see DXF_COMPATIBILITY_REPORT.md), but **not yet opened in AutoCAD itself**. PDF, SVG, OBJ, STL, glTF and STEP are not started. |
| 3D (§30–32), furniture (§35–37), Staff Pilot flow (§39–40), rendering (§38) | 0 | 0 % | Not started. |

## 2. Specification sections

| § | Area | Status | Evidence / what exists | Gaps (next work) |
|---|---|---|---|---|
| 1–2 | Product scope, research | PARTIALLY_IMPLEMENTED | AutoCAD behaviour is followed command by command (see CAD_COMMAND_REFERENCE.md). No proprietary code or icons are used. | Per-command research record (§2 list) exists only for built commands. |
| 3 | Audit | VERIFIED_WORKING | This file and the registry. Statuses are computed, not claimed. | Re-run the generator after each batch. |
| 4 | Command register | VERIFIED_WORKING | `cad-command-registry.json`: 290 commands; status, aliases, evidence and exclusion reasons. | Per-command options and system variables in the JSON. |
| 5 | Workspace | PARTIALLY_IMPLEMENTED | Header, menu bar, ribbon, drawing tabs, properties panel, command line and history, Model/Layout tabs (layouts disabled), status bar, dark/light canvas, crosshair size, unsaved indicator, a separate undo stack per drawing. Clean screen (Ctrl+0), command line hide (Ctrl+9) and expanded history (F2), Properties on / off (Ctrl+1). Browser-tested. | Dockable or floating palettes, customisable toolbars, grip/pickbox size settings, tool palettes, navigation cube. |
| 6 | Shortcuts | PARTIALLY_IMPLEMENTED (engine verified) | One central configurable map (`studio/core/shortcuts.js`): the key's place decides (drawing / command line / field / dialog), so typing, AltGr characters and text-editing keys are never taken over. Profiles with conflict detection, Replace, per-action and full reset, kept in the browser. Browser-kept keys refused, with substitutes (Alt+N, Ctrl+F6 / Ctrl+Shift+F6, Alt+F11). Searchable reference (Help › Keyboard and mouse reference); editor (Tools › Keyboard shortcuts, CUI). 23 of 30 §6 keys; Esc, Enter, Space, Del, Up / Down (also from the drawing), Tab suggestions, Shift held = temporary ortho, right-click menu; ortho and polar exclusive. Node: `studio_shortcuts.test.mjs`; browser: `e2e_shortcuts.mjs` (real key events in Edge). | F4, F5 (isometric), F6, F12 and Tab between dynamic fields (dynamic input); Ctrl+2 / 3 / 4 palettes; Ctrl+click part of an object; Firefox and Safari; a person pressing the keys in a real window (the test's keys reach the page directly, so it cannot show which keys the browser keeps). |
| 7 | Command line | VERIFIED_WORKING (core) | State-machine engine (generators): aliases, options, prompts, history, repeat, cancel, preview. Toolbar, menu and typed input all use the same commands; there is no eval. The command sweep covers every built command by name. | Transparent commands ('ZOOM inside a command), autocomplete list, temporary snap overrides typed at a prompt (END, MID…). |
| 8 | Draw commands | PARTIALLY_IMPLEMENTED | Verified: LINE, PLINE (incl. arcs), RECTANG, CIRCLE (C/R, D, 2P, 3P), ARC (3P, centre), ELLIPSE (incl. arc), SPLINE (fit), POLYGON, HATCH, TEXT, MTEXT, **POINT** (PDMODE / PDSIZE styles, node snap), **DIVIDE** and **MEASURE** (points or blocks, aligned), **XLINE** (Hor, Ver, Ang, Bisect, Offset) and **RAY** (left out of zoom extents; TRIM turns them into rays / lines), **DONUT** (polyline width), **REVCLOUD** (rectangular, polygonal, object), **BOUNDARY** (with islands), **WIPEOUT** (corners, polyline, frames), **TABLE** (title, header, typed cells, rows grow to fit wrapped text) and **TABLEDIT**, **REGION** (closed objects or loops of lines and arcs) with **UNION / SUBTRACT / INTERSECT** (arcs kept as arcs). See DRAW_COMMANDS_2.md and TABLE_REGION.md. | MLINE, GRADIENT, HELIX. Table styles (TABLESTYLE), formulas and fields in cells, real ACAD_TABLE in DXF (tables go out as lines and text). Regions in DXF (closed polylines; AutoCAD keeps ACIS data), MASSPROP. REVCLOUD freehand and calligraphy style; BOUNDARY keeps arcs as short straight pieces (within 0.05 mm); XLINE / RAY / WIPEOUT from DWG files (the DWG reader does not decode them yet; DXF does). Wipeouts go to DXF as white solid hatches. Missing options: circle TTR; arc start-end-radius; rectangle chamfer/fillet/rotation; varying polyline width. |
| 9 | Modify commands | PARTIALLY_IMPLEMENTED | Verified: MOVE, COPY, ROTATE, SCALE (incl. reference), MIRROR, OFFSET, TRIM, EXTEND, FILLET (incl. polyline), CHAMFER (distance, angle, polyline), STRETCH, LENGTHEN, BREAK, JOIN, EXPLODE, ERASE, ARRAY (rectangular and polar copies), CUTCLIP, COPYBASE, PASTEBLOCK, **DRAWORDER**, **TEXTTOFRONT**, **ALIGN** (one or two pairs, optional scale), **PEDIT** (convert, Close / Open, Join with fuzz, Width, Edit vertex, Fit, Spline, Decurve, Reverse, Undo, Multiple), **MATCHPROP** (with Settings), **OVERKILL**, **REVERSE**, **GROUP / UNGROUP / GROUPEDIT**; L (last object) at Select objects. See EDIT_COMMANDS_2.md. | ARRAYPATH and associative arrays, SPLINEDIT, PASTEORIG, BREAKATPOINT. PEDIT per-vertex width, Tangent, Ltype gen, Extend join type. MATCHPROP text justification / oblique. The group dialog (CLASSICGROUP). Rotate with a reference angle. Non-uniform scaling of a circle into an ellipse. |
| 10 | Selection and grips | PARTIALLY_IMPLEMENTED | Pick, window, crossing, Shift-remove; at "Select objects" (each adds, Enter ends, as AutoCAD): **W, C, Fence, WPolygon, CPolygon** (exact on arcs and concave polygons), **Previous**, L, ALL, **Group, Remove / Add, Undo, SIngle, ?**; **SELECT**, **SELECTSIMILAR** (SELECTSIMILARMODE, SEttings, right-click menu), **QSELECT** dialog (type, property, = <> > < wildcard, include / exclude, append); **groups** (PICKSTYLE 1; Ctrl+Shift+A); grips on line ends, vertices, centres and dimensions (drag). See SELECTION.md. Browser-tested. | Lasso, click-release-click windows, cycling, named selections, FILTER, BOX / AUto / Multiple; multifunction grips (rotate, scale, mirror, add vertex). |
| 11 | Snaps and tracking | PARTIALLY_IMPLEMENTED | Endpoint, midpoint, centre, quadrant, intersection, insertion, perpendicular, tangent, nearest; polar and object snap tracking. Browser-tested. | Geometric centre, node, apparent intersection, extension, parallel, none; mid-between-2-points; FROM; per-pick override typed at a prompt. |
| 12 | Grid, ortho, polar, dynamic input | PARTIALLY_IMPLEMENTED | Grid, grid snap, ortho, polar (5–90°). | Isometric snap, extra polar angles, dynamic input (pointer and dimension fields, Tab). |
| 13 | Coordinates | PARTIALLY_IMPLEMENTED | Absolute, relative, polar, `#` absolute, direct distance, units in every value; Z refused until 3D exists. | UCS (origin, rotation, named), plan view, dynamic UCS, cylindrical/spherical input. |
| 14 | Units | VERIFIED_WORKING (2D) | mm/cm/m/in/ft/ft-in with fractions; exact factors; display never rounds geometry. | Separate insertion and manufacturing units, angular formats (deg/min/sec, grads), scientific/engineering display. |
| 15 | Calculator | VERIFIED_WORKING | `core/expr.js`: safe parser that tracks units. CAL / QC, plus calculations at every length, number or angle prompt. Unit tests and a browser test. | Point/vector functions and property references (e.g. the length of a picked line). |
| 16 | Geometry engine | PARTIALLY_IMPLEMENTED | 2D: distance, projection, intersections (line, arc, circle), bulge arcs, ellipse, B-spline, polygon area/centroid/holes, transforms. Tolerances are documented. | Booleans (union/difference of regions), ellipse and spline intersections, quaternions and 3D (Phase 8). |
| 17 | Construction algorithms | PARTIALLY_IMPLEMENTED | Offset (incl. arcs), fillet and chamfer (lines, polylines), trim/extend, join, arrays. | Fillet between a line and an arc or two arcs; offset of self-intersecting results; tangent circles (TTR); angle bisector. |
| 18 | Constraints | PARTIALLY_IMPLEMENTED | Horizontal, vertical, parallel, perpendicular, equal, coincident, fix on lines. Impossible combinations are refused. | Collinear, concentric, tangent, symmetric; dimensional constraints, parameters and expressions; DOF display. Arcs and polylines. |
| 19 | Dimensions and annotation | PARTIALLY_IMPLEMENTED | Linear, aligned, angular, radius, diameter; associative; **named dimension styles and AutoCAD's Dimension Style Manager** (Set Current, New, Modify, Override, Compare; tabs Lines, Symbols and Arrows, Text, Fit, Primary Units, Alternate Units, Tolerances; 20 arrowheads, centre marks, fit, text placement, overrides; tolerances (symmetrical, deviation, limits, basic) and alternate units, also per dimension in Properties and typed as DIMTOL / DIMTP / DIMALT …; -DIMSTYLE), see DIMENSION_STYLES.md; TEXT, MTEXT, LEADER, TABLE (TABLEDIT: text, alignment, rows / columns, merge, sizes). **Editing text in place by double-click / TEXTEDIT** (text, MText with the Text Editor ribbon tab, dimension text with `<>`, leader notes, table cells with Tab), see TEXT_EDITING.md. | Ordinate, arc, baseline, continue, DIMEDIT, alternate sub-units, annotative scale, MLEADER styles, table styles, FIELD, FIND; Gujarati font check. |
| 20 | Layers and properties | PARTIALLY_IMPLEMENTED | **AutoCAD's Layer Properties Manager as a palette that stays open while drawing**: New Layer (a copy of the selected one), Delete Layer (AutoCAD's rules, reasons shown), Set Current; filters All / All Used Layers / Invert; search with wildcards; columns Status, Name, On, **Freeze**, Lock, Plot, Color, Linetype, Lineweight, **Description** (sortable); several rows changed at once; F2 / double-click rename with AutoCAD's name rules; right-click menu; **Select Color** (AutoCAD Color Index palette, true colour, typed name / number / r,g,b), **Select Linetype**, **Lineweight** dialogs. Freeze hides, cannot be selected or plotted, never current; DXF writes and reads it and the description. **AutoCAD's Text Style dialog** (STYLE). Entity colour, linetype and lineweight. See TEXT_STYLE_AND_LAYERS.md. | Layer states, property / group filters, LAYISO family, VP freeze columns (layouts); transparency; linetype scale; loading custom linetypes; Text Style's upside down / backwards / vertical, big fonts, annotative. |
| 21 | Blocks | PARTIALLY_IMPLEMENTED | BLOCK, INSERT, redefine, nesting with cycle check, ATTDEF, ATTEDIT, explode, copy between drawings. **AutoCAD's Enhanced Attribute Editor** (EATTEDIT; double-click a block with attributes): Attribute, Text Options and Properties tabs, Select block, Apply; a copy's own attribute height, rotation, justification, style, width factor, layer and colour (kept in DXF, and read from AutoCAD's ATTRIBs). **Edit Attribute Definition** (double-click, TEXTEDIT). See DOUBLE_CLICK_EDITORS.md. | BEDIT window (a double-click on a block without attributes opens Properties), WBLOCK, BATTMAN, ATTSYNC, dynamic blocks, symbol libraries; attribute oblique / backwards / upside down; dragging one attribute by its grip. |
| 22 | Hatching | PARTIALLY_IMPLEMENTED | Boundary by pick or objects (also regions and table cells), islands, 11 patterns, area. BOUNDARY (polylines or regions). **The Hatch Editor ribbon tab** (double-click a hatch, or select hatches): pattern gallery, type, colour, angle, scale, layer, Set Origin and the corner / centre origins, Match Properties, Recreate boundary, draw order; **HATCHEDIT, -HATCHEDIT, HATCHSETORIGIN, HATCHTOBACK**. See DOUBLE_CLICK_EDITORS.md. | Associative hatch, gradients, user-defined (double) hatches, background colour, transparency, gap tolerance, separate hatches, the classic Hatch Edit dialog. |
| 23 | Navigation | PARTIALLY_IMPLEMENTED | Wheel zoom at the cursor, middle-button pan, double-click extents, zoom window/extents/in/out. | Zoom previous/centre/scale, named views, multiple viewports, 3D orbit. |
| 24 | System variables | PARTIALLY_IMPLEMENTED (35 of 55 working, all 55 registered and verified) | `studio/core/sysvars.js`: name, group, type, scope, status, Studio default, values, effect, AutoCAD comparison for each of the 55 §24 variables; each reads and writes the setting the Studio already uses. SETVAR / SET / typed name / `?` list with wildcards; a refused value asks again. SYSVDLG dialog with search and editing. New: CECOLOR / CELTYPE / CELWEIGHT for new objects, TEXTSIZE per drawing, DIMSCALE / DIMEXE / DIMEXO / DIMLFAC / DIMRND / DIMZIN / DIMASSOC, PICKBOX / APERTURE / GRIPS / GRIPSIZE, SNAPUNIT, SAVETIME (autosave), INSBASE (DXF in and out). Node: `studio_sysvars.test.mjs`; browser: `e2e_sysvars.mjs`. | 19 fixed variables need features not built (dynamic input, other angle units, linetype scale, annotative scale, selection cycling, snaps NOD / GCE / APP / EXT / PAR). No per-viewport variables (one model view per drawing). Variables outside §24. |
| 25 | Files and recovery | PARTIALLY_IMPLEMENTED | Server save with conflict check, autosave, local recovery copy, revisions, audit trail, save status. | SAVEAS, CLOSEALL, AUDIT/RECOVER report, PURGE, drawing comparison. |
| 26 | Import/export | PARTIALLY_IMPLEMENTED | DWG import (own reader, 4 real drawings, import report). DXF import (R12–2018+, blocks, dimensions, hatches, ellipses, splines kept editable; report) and DXF export (AutoCAD 2000); round trip of the 4 real drawings; browser test. | Check exported DXF in AutoCAD; import real AutoCAD-saved DXFs; DXF points, XLINE, images, multileaders, layouts; PDF/SVG/image export; OBJ/STL/glTF/STEP. |
| 27 | References | NOT_STARTED | — | XREF, image and PDF underlays, clipping, pinned revisions. |
| 28 | Layouts and plotting | PARTIALLY_IMPLEMENTED | Layouts, viewports at true scale, page setup, title block, vector PDF and batch plot (PLOT_PDF_REPORT.md). | Drawing in paper space, per-viewport layer freeze, the company's own title block (needs the file). |
| 29 | Architecture | PARTIALLY_IMPLEMENTED | **Walls** (WALL) with thickness, height, base, justification, material, fill; joined at L, T, cross, any angle and straight on with no overlapping lines; **doors, windows, openings** hosted in walls (cut through, fit checks, move / slide / copy / erase with their wall, plan symbols); **rooms** (ROOM) with net area, perimeter, islands, following their walls; **columns**, **beams**; **curved walls** (joins, arcs, doors round the curve); **wall styles** with components and **materials** (hatch, colour); **floors** and **ceilings** from rooms (following them; finish, FFL, ceiling type, height, grid), the **floor plan** and the **ceiling plan** (RCP), **levels** (walls join and rooms close on their own level; other levels hidden or faded; LEVELS dialog, LEVEL, the level box); a **symbol library** of furniture, lighting and electrical points (blocks drawn at their size, SYMBOL, SYMCOUNT with a table); **schedules** of rooms, doors, windows and symbols that keep themselves up to date (SCHEDULE); **wiring** joined to switches, lights and points, **circuits** with loads and the IS 732 checks (WIRE, CIRCUITS, circuit schedule); Properties, DXF (as what they draw; the current level), EXPLODE, PDF. See ARCHITECTURE_OBJECTS.md. | Switching legs, conduit and cable sizing, product-linked furniture, door / window tags, skirting / coves / bulkheads, cleanup between different styles' components, levels in 3D, AutoCAD Architecture objects from DWG / DXF. |
| 30–33 | 3D, surfaces, 3D calculations, linked 2D/3D | NOT_STARTED | — | Needs a CAD kernel evaluation (licence, size, WebAssembly) before any work. |
| 34–37 | Interior, furniture, formulas, nesting | NOT_STARTED / BLOCKED | — | Blocked on approved Mood of Wood construction rules and real factory examples (spec §36 "require real factory examples before release"). |
| 38 | Rendering | NOT_STARTED | — | Own GPU/worker rendering. |
| 39–40 | Staff Pilot flow, procurement/PO | NOT_STARTED (in Studio) | Staff Pilot already has projects, procurement, inventory and factory job cards. The Studio links to projects only. | Requirement drafts from designs, approvals, PO amendment rules. |
| 41 | Optional AI | NOT_STARTED | — | Mood AI through the same command engine. |
| 42 | Productivity | PARTIALLY_IMPLEMENTED | Recent drawings, revisions, clipboard between drawings, measurement, select similar, quick select. | Isolate/hide, named selections, markups, cleanup, restricted scripts. |
| 43 | Performance | PARTIALLY_IMPLEMENTED | Bounding-box cache, curve and hatch caches; a 56,199-object DWG opens. | Spatial index; benchmark at 1k/10k/50k/100k with recorded results. |
| 44 | Math dataset | 15 / 20 | See §1. | Rows 15 and 17–20 come with 3D, walls and furniture. |
| 45–46 | Testing, acceptance | PARTIALLY_IMPLEMENTED | 270 node tests: 265 pass, 5 TODO, 0 fail. 8 browser suites, 134 checks, all passing (re-run 2026-12-01 on `studio-p4`). The DWG-import browser test (4 drawings) last passed on main before this branch and was not re-run. | Designer acceptance scenarios A–G with real people. |
| 47 | Phases | see MASTER_IMPLEMENTATION_STATUS.md | | |
| 50 | Security | PARTIALLY_IMPLEMENTED | Every object is validated when a drawing opens; DWG reader limits; no eval; project permissions in the database. | Formal SECURITY_REVIEW.md, import resource limits for DXF. |

## 3. Command register (generated)

<!-- COMMANDS:START -->
<!-- generated by frontend/dev/build_command_registry.mjs — do not edit by hand -->
**Verified command coverage: 151 / 310 applicable commands = 48.7%** (reference list 296; excluded 16; implemented but not fully verified 2; not started 157).

| Command | Aliases (ours) | Category | § | Status | Evidence / note |
|---|---|---|---|---|---|
| LINE | L | Draw | 8 | VERIFIED_WORKING | unit: studio_commands.test.mjs, studio_draw_more.test.mjs, studio_dxf.test.mjs, studio_edit_more.test.mjs, studio_select.test.mjs, studio_solids.test.mjs, studio_sysvars.test.mjs, studio_command_sweep.test.mjs; browser: e2e_arch3.mjs, e2e_dblclk.mjs, e2e_dimstylemgr.mjs, e2e_dimtol.mjs, e2e_dlgs.mjs, e2e_draw2.mjs, e2e_dxf.mjs, e2e_edit2.mjs, e2e_layout.mjs, e2e_select.mjs, e2e_sysvars.mjs, e2e_table_region.mjs, e2e_textedit.mjs, e2e_command_sweep.mjs |
| PLINE | PL, POLYLINE | Draw | 8 | VERIFIED_WORKING | unit: studio_commands.test.mjs, studio_dxf.test.mjs, studio_edit_more.test.mjs, studio_phase3_final.test.mjs, studio_solids.test.mjs, studio_command_sweep.test.mjs; browser: e2e_dblclk.mjs, e2e_edit2.mjs, e2e_phase3d.mjs, e2e_solids.mjs, e2e_command_sweep.mjs |
| RECTANG | REC, RECTANGLE | Draw | 8 | VERIFIED_WORKING | unit: studio_arch3.test.mjs, studio_calc_lengthen.test.mjs, studio_commands.test.mjs, studio_draw_more.test.mjs, studio_dxf.test.mjs, studio_edit_more.test.mjs, studio_math_dataset.test.mjs, studio_phase3_final.test.mjs, studio_solids.test.mjs, studio_table_region.test.mjs, studio_command_sweep.test.mjs; browser: e2e_dblclk.mjs, e2e_dimstyle.mjs, e2e_dxf.mjs, e2e_edit2.mjs, e2e_office.mjs, e2e_phase3b.mjs, e2e_phase3c.mjs, e2e_phase3d.mjs, e2e_phase4a.mjs, e2e_schedules.mjs, e2e_sections.mjs, e2e_studio.mjs, e2e_table_region.mjs, e2e_wiring.mjs, e2e_command_sweep.mjs |
| CIRCLE | C | Draw | 8 | VERIFIED_WORKING | unit: studio_draw_more.test.mjs, studio_dxf.test.mjs, studio_select.test.mjs, studio_solids.test.mjs, studio_sysvars.test.mjs, studio_table_region.test.mjs, studio_command_sweep.test.mjs; browser: e2e_dlgs.mjs, e2e_dxf.mjs, e2e_edit2.mjs, e2e_layout.mjs, e2e_select.mjs, e2e_solids.mjs, e2e_table_region.mjs, e2e_command_sweep.mjs |
| ARC | A | Draw | 8 | VERIFIED_WORKING | unit: studio_draw_more.test.mjs, studio_dxf.test.mjs, studio_edit_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| ELLIPSE | EL | Draw | 8 | VERIFIED_WORKING | unit: studio_draft2.test.mjs, studio_dxf.test.mjs, studio_command_sweep.test.mjs; browser: e2e_phase3b.mjs, e2e_command_sweep.mjs |
| SPLINE | SPL | Draw | 8 | VERIFIED_WORKING | unit: studio_draft2.test.mjs, studio_dxf.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| POLYGON | POL | Draw | 8 | VERIFIED_WORKING | unit: studio_modify.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| POINT | PO | Draw | 8 | VERIFIED_WORKING | unit: studio_draw_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_draw2.mjs, e2e_command_sweep.mjs |
| XLINE | XL | Draw | 8 | VERIFIED_WORKING | unit: studio_draw_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_draw2.mjs, e2e_command_sweep.mjs |
| RAY |  | Draw | 8 | VERIFIED_WORKING | unit: studio_draw_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| MLINE |  | Draw | 8 | NOT_STARTED |  |
| DONUT | DO | Draw | 8 | VERIFIED_WORKING | unit: studio_draw_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_draw2.mjs, e2e_command_sweep.mjs |
| REGION | REG | Draw | 8 | VERIFIED_WORKING | unit: studio_table_region.test.mjs, studio_command_sweep.test.mjs; browser: e2e_table_region.mjs, e2e_command_sweep.mjs |
| BOUNDARY | BO | Draw | 8 | VERIFIED_WORKING | unit: studio_draw_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_draw2.mjs, e2e_command_sweep.mjs |
| HATCH | H, BH | Draw | 8 | VERIFIED_WORKING | unit: studio_dxf.test.mjs, studio_table_region.test.mjs, studio_command_sweep.test.mjs; browser: e2e_dblclk.mjs, e2e_dxf.mjs, e2e_phase3b.mjs, e2e_table_region.mjs, e2e_command_sweep.mjs |
| GRADIENT |  | Draw | 8 | NOT_STARTED |  |
| WIPEOUT |  | Draw | 8 | VERIFIED_WORKING | unit: studio_draw_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_draw2.mjs, e2e_command_sweep.mjs |
| REVCLOUD |  | Draw | 8 | VERIFIED_WORKING | unit: studio_draw_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_draw2.mjs, e2e_command_sweep.mjs |
| TEXT | DT | Annotation | 19 | VERIFIED_WORKING | unit: studio_draw_more.test.mjs, studio_dxf.test.mjs, studio_modify.test.mjs, studio_select.test.mjs, studio_sysvars.test.mjs, studio_textedit.test.mjs, studio_text_styles.test.mjs, studio_command_sweep.test.mjs; browser: e2e_dlgs.mjs, e2e_draw2.mjs, e2e_dxf.mjs, e2e_layout.mjs, e2e_phase3.mjs, e2e_select.mjs, e2e_sysvars.mjs, e2e_textedit.mjs, e2e_textstyle.mjs, e2e_command_sweep.mjs |
| MTEXT | T, MT | Annotation | 19 | VERIFIED_WORKING | unit: studio_draft2.test.mjs, studio_dxf.test.mjs, studio_select.test.mjs, studio_sysvars.test.mjs, studio_text_styles.test.mjs, studio_command_sweep.test.mjs; browser: e2e_textedit.mjs, e2e_command_sweep.mjs |
| TABLE | TB | Annotation | 19 | VERIFIED_WORKING | unit: studio_table_region.test.mjs, studio_textedit.test.mjs, studio_command_sweep.test.mjs; browser: e2e_textedit.mjs, e2e_command_sweep.mjs |
| SKETCH |  | Draw | 8 | NOT_STARTED |  |
| DIVIDE | DIV | Draw | 8 | VERIFIED_WORKING | unit: studio_draw_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_draw2.mjs, e2e_command_sweep.mjs |
| MEASURE | ME | Draw | 8 | VERIFIED_WORKING | unit: studio_draw_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_draw2.mjs, e2e_command_sweep.mjs |
| HELIX |  | Draw | 8 | NOT_STARTED |  |
| MOVE | M | Modify | 9 | VERIFIED_WORKING | unit: studio_arch.test.mjs, studio_edit_more.test.mjs, studio_select.test.mjs, studio_solids.test.mjs, studio_tags.test.mjs, studio_wiring.test.mjs, studio_command_sweep.test.mjs; browser: e2e_flat_perf.mjs, e2e_select.mjs, e2e_command_sweep.mjs |
| COPY | CO, CP | Modify | 9 | VERIFIED_WORKING | unit: studio_arch.test.mjs, studio_arch3.test.mjs, studio_commands.test.mjs, studio_edit_more.test.mjs, studio_select.test.mjs, studio_sysvars.test.mjs, studio_wiring.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| ROTATE | RO | Modify | 9 | VERIFIED_WORKING | unit: studio_arch3.test.mjs, studio_commands.test.mjs, studio_math_dataset.test.mjs, studio_solids.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| SCALE | SC | Modify | 9 | VERIFIED_WORKING | unit: studio_commands.test.mjs, studio_solids.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| MIRROR | MI | Modify | 9 | VERIFIED_WORKING | unit: studio_arch.test.mjs, studio_commands.test.mjs, studio_solids.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| OFFSET | O | Modify | 9 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| TRIM | TR | Modify | 9 | VERIFIED_WORKING | unit: studio_modify.test.mjs, studio_command_sweep.test.mjs; browser: e2e_draw2.mjs, e2e_phase3.mjs, e2e_command_sweep.mjs |
| EXTEND | EX | Modify | 9 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| FILLET | F | Modify | 9 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| CHAMFER | CHA | Modify | 9 | VERIFIED_WORKING | unit: studio_calc_lengthen.test.mjs, studio_math_dataset.test.mjs, studio_command_sweep.test.mjs; browser: e2e_phase4a.mjs, e2e_command_sweep.mjs |
| STRETCH | S | Modify | 9 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| LENGTHEN | LEN | Modify | 9 | VERIFIED_WORKING | unit: studio_calc_lengthen.test.mjs, studio_command_sweep.test.mjs; browser: e2e_phase4a.mjs, e2e_command_sweep.mjs |
| BREAK | BR | Modify | 9 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| BREAKATPOINT |  | Modify | 9 | NOT_STARTED |  |
| JOIN | J | Modify | 9 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| EXPLODE | X | Modify | 9 | VERIFIED_WORKING | unit: studio_arch3.test.mjs, studio_symbols.test.mjs, studio_table_region.test.mjs, studio_wiring.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| ERASE | E, DEL, DELETE | Modify | 9 | VERIFIED_WORKING | unit: studio_arch.test.mjs, studio_arch3.test.mjs, studio_edit_more.test.mjs, studio_select.test.mjs, studio_tags.test.mjs, studio_command_sweep.test.mjs; browser: e2e_arch2.mjs, e2e_draw2.mjs, e2e_sections.mjs, e2e_select.mjs, e2e_sysvars.mjs, e2e_command_sweep.mjs |
| ALIGN | AL | Modify | 9 | VERIFIED_WORKING | unit: studio_edit_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_edit2.mjs, e2e_command_sweep.mjs |
| ARRAY | AR | Modify | 9 | VERIFIED_WORKING | unit: studio_arch.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| ARRAYRECT |  | Modify | 9 | NOT_STARTED |  |
| ARRAYPOLAR |  | Modify | 9 | NOT_STARTED |  |
| ARRAYPATH |  | Modify | 9 | NOT_STARTED |  |
| ARRAYEDIT |  | Modify | 9 | NOT_STARTED |  |
| PEDIT | PE | Modify | 9 | VERIFIED_WORKING | unit: studio_edit_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_edit2.mjs, e2e_command_sweep.mjs |
| SPLINEDIT |  | Modify | 9 | NOT_STARTED |  |
| HATCHEDIT | HE | Modify | 9 | VERIFIED_WORKING | unit: studio_dblclk.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| MATCHPROP | MA, PAINTER | Modify | 9 | VERIFIED_WORKING | unit: studio_edit_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_edit2.mjs, e2e_command_sweep.mjs |
| CHPROP |  | Modify | 9 | NOT_STARTED |  |
| CHANGE |  | Modify | 9 | NOT_STARTED |  |
| OVERKILL |  | Modify | 9 | VERIFIED_WORKING | unit: studio_edit_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_edit2.mjs, e2e_command_sweep.mjs |
| REVERSE |  | Modify | 9 | VERIFIED_WORKING | unit: studio_edit_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_edit2.mjs, e2e_command_sweep.mjs |
| DRAWORDER | DR | Modify | 9 | VERIFIED_WORKING | unit: studio_draw_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_draw2.mjs, e2e_command_sweep.mjs |
| TEXTTOFRONT |  | Modify | 9 | VERIFIED_WORKING | unit: studio_draw_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_draw2.mjs, e2e_command_sweep.mjs |
| GROUP | G | Modify | 9 | VERIFIED_WORKING | unit: studio_edit_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_edit2.mjs, e2e_command_sweep.mjs |
| UNGROUP |  | Modify | 9 | VERIFIED_WORKING | unit: studio_edit_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_edit2.mjs, e2e_command_sweep.mjs |
| GROUPEDIT |  | Modify | 9 | VERIFIED_WORKING | unit: studio_edit_more.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| COPYBASE |  | Clipboard | 9 | VERIFIED_WORKING | unit: studio_shortcuts.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| COPYCLIP |  | Clipboard | 9 | VERIFIED_WORKING | unit: studio_blocks.test.mjs, studio_commands.test.mjs, studio_shortcuts.test.mjs, studio_command_sweep.test.mjs, studio_blocks.test.mjs; browser: e2e_command_sweep.mjs, e2e_studio.mjs |
| CUTCLIP |  | Clipboard | 9 | VERIFIED_WORKING | unit: studio_shortcuts.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| PASTECLIP |  | Clipboard | 9 | VERIFIED_WORKING | unit: studio_blocks.test.mjs, studio_shortcuts.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs, e2e_studio.mjs |
| PASTEBLOCK |  | Clipboard | 9 | VERIFIED_WORKING | unit: studio_shortcuts.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| PASTEORIG |  | Clipboard | 9 | NOT_STARTED |  |
| UNDO | U | Edit | 7 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs, studio_commands.test.mjs; browser: e2e_command_sweep.mjs, e2e_phase4a.mjs, e2e_studio.mjs |
| REDO |  | Edit | 7 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs, studio_commands.test.mjs; browser: e2e_command_sweep.mjs, e2e_studio.mjs |
| OOPS |  | Edit | 9 | NOT_STARTED |  |
| SELECT |  | Selection | 10 | VERIFIED_WORKING | unit: studio_select.test.mjs, studio_command_sweep.test.mjs; browser: e2e_dimstylemgr.mjs, e2e_dimtol.mjs, e2e_select.mjs, e2e_command_sweep.mjs |
| QSELECT |  | Selection | 10 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| SELECTSIMILAR |  | Selection | 10 | VERIFIED_WORKING | unit: studio_select.test.mjs, studio_command_sweep.test.mjs; browser: e2e_select.mjs, e2e_command_sweep.mjs |
| SELECTALL |  | Selection | 10 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_textstyle.mjs, e2e_command_sweep.mjs, e2e_studio.mjs |
| ISOLATEOBJECTS |  | Selection | 42 | NOT_STARTED |  |
| HIDEOBJECTS |  | Selection | 42 | NOT_STARTED |  |
| UNISOLATEOBJECTS |  | Selection | 42 | NOT_STARTED |  |
| OSNAP | OS | Precision | 11 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs, studio_draft2.test.mjs; browser: e2e_dimstyle.mjs, e2e_sysvars.mjs, e2e_command_sweep.mjs, e2e_phase3b.mjs |
| DSETTINGS |  | Precision | 12 | NOT_STARTED | equivalent: OSNAP — Drafting settings dialog |
| ORTHO |  | Precision | 12 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| GRID |  | Precision | 12 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_arch.mjs, e2e_arch2.mjs, e2e_arch3.mjs, e2e_schedules.mjs, e2e_symbols.mjs, e2e_wiring.mjs, e2e_command_sweep.mjs |
| SNAP |  | Precision | 12 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| UCS |  | Precision | 13 | NOT_STARTED |  |
| UCSMAN |  | Precision | 13 | NOT_STARTED |  |
| PLAN |  | View | 23 | NOT_STARTED |  |
| UNITS | UN | Precision | 14 | VERIFIED_WORKING | unit: studio_commands.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| CAL | QC, QUICKCALC | Inquiry | 15 | VERIFIED_WORKING | unit: studio_calc_lengthen.test.mjs, studio_command_sweep.test.mjs; browser: e2e_phase4a.mjs, e2e_command_sweep.mjs |
| QUICKCALC |  | Inquiry | 15 | NOT_STARTED |  |
| DIST | DI | Inquiry | 16 | VERIFIED_WORKING | unit: studio_math_dataset.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| AREA | AA | Inquiry | 16 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| ID |  | Inquiry | 16 | NOT_STARTED |  |
| LIST |  | Inquiry | 16 | NOT_STARTED |  |
| MASSPROP |  | Inquiry | 32 | NOT_STARTED |  |
| MEASUREGEOM |  | Inquiry | 16 | NOT_STARTED |  |
| GEOMCONSTRAINT |  | Constraints | 18 | NOT_STARTED |  |
| GCHORIZONTAL | GCH | Constraints | 18 | VERIFIED_WORKING | unit: studio_phase3_final.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| GCVERTICAL | GCV | Constraints | 18 | VERIFIED_WORKING | unit: studio_phase3_final.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| GCPARALLEL | GCPA | Constraints | 18 | VERIFIED_WORKING | unit: studio_phase3_final.test.mjs, studio_command_sweep.test.mjs; browser: e2e_phase3d.mjs, e2e_command_sweep.mjs |
| GCPERPENDICULAR | GCPE | Constraints | 18 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| GCEQUAL | GCE | Constraints | 18 | VERIFIED_WORKING | unit: studio_phase3_final.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| GCCOINCIDENT | GCC | Constraints | 18 | VERIFIED_WORKING | unit: studio_phase3_final.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| GCFIX | GCF | Constraints | 18 | VERIFIED_WORKING | unit: studio_phase3_final.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| GCTANGENT |  | Constraints | 18 | NOT_STARTED |  |
| GCCOLLINEAR |  | Constraints | 18 | NOT_STARTED |  |
| GCCONCENTRIC |  | Constraints | 18 | NOT_STARTED |  |
| GCSYMMETRIC |  | Constraints | 18 | NOT_STARTED |  |
| GCSMOOTH |  | Constraints | 18 | NOT_STARTED |  |
| AUTOCONSTRAIN |  | Constraints | 18 | NOT_STARTED |  |
| DIMCONSTRAINT |  | Constraints | 18 | NOT_STARTED |  |
| DCLINEAR |  | Constraints | 18 | NOT_STARTED |  |
| DCHORIZONTAL |  | Constraints | 18 | NOT_STARTED |  |
| DCVERTICAL |  | Constraints | 18 | NOT_STARTED |  |
| DCALIGNED |  | Constraints | 18 | NOT_STARTED |  |
| DCANGULAR |  | Constraints | 18 | NOT_STARTED |  |
| DCRADIUS |  | Constraints | 18 | NOT_STARTED |  |
| DCDIAMETER |  | Constraints | 18 | NOT_STARTED |  |
| DELCONSTRAINT |  | Constraints | 18 | VERIFIED_WORKING | unit: studio_phase3_final.test.mjs, studio_command_sweep.test.mjs; browser: e2e_dimstylemgr.mjs, e2e_command_sweep.mjs |
| CONSTRAINTBAR |  | Constraints | 18 | NOT_STARTED |  |
| PARAMETERS |  | Constraints | 18 | NOT_STARTED |  |
| DIM |  | Annotation | 19 | NOT_STARTED |  |
| DIMLINEAR | DLI, DIM | Annotation | 19 | VERIFIED_WORKING | unit: studio_dimstyle.test.mjs, studio_dimstyles.test.mjs, studio_dimtol.test.mjs, studio_dxf.test.mjs, studio_modify.test.mjs, studio_office_standard.test.mjs, studio_phase3_final.test.mjs, studio_select.test.mjs, studio_sysvars.test.mjs, studio_text_styles.test.mjs, studio_command_sweep.test.mjs; browser: e2e_dimstyle.mjs, e2e_dimstylemgr.mjs, e2e_dimtol.mjs, e2e_dxf.mjs, e2e_office.mjs, e2e_phase3.mjs, e2e_phase3d.mjs, e2e_sysvars.mjs, e2e_textedit.mjs, e2e_command_sweep.mjs |
| DIMALIGNED | DAL | Annotation | 19 | VERIFIED_WORKING | unit: studio_dxf.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| DIMANGULAR | DAN | Annotation | 19 | VERIFIED_WORKING | unit: studio_draft2.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| DIMRADIUS | DRA | Annotation | 19 | VERIFIED_WORKING | unit: studio_draft2.test.mjs, studio_dxf.test.mjs, studio_command_sweep.test.mjs; browser: e2e_phase3b.mjs, e2e_command_sweep.mjs |
| DIMDIAMETER | DDI | Annotation | 19 | VERIFIED_WORKING | unit: studio_draft2.test.mjs, studio_dxf.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| DIMORDINATE |  | Annotation | 19 | NOT_STARTED |  |
| DIMARC |  | Annotation | 19 | NOT_STARTED |  |
| DIMJOGGED |  | Annotation | 19 | NOT_STARTED |  |
| DIMBASELINE |  | Annotation | 19 | NOT_STARTED |  |
| DIMCONTINUE |  | Annotation | 19 | NOT_STARTED |  |
| DIMCENTER |  | Annotation | 19 | NOT_STARTED |  |
| CENTERMARK |  | Annotation | 19 | NOT_STARTED |  |
| CENTERLINE |  | Annotation | 19 | NOT_STARTED |  |
| DIMEDIT |  | Annotation | 19 | NOT_STARTED |  |
| DIMTEDIT |  | Annotation | 19 | NOT_STARTED |  |
| DIMSTYLE | D, DST, DDIM | Annotation | 19 | VERIFIED_WORKING | unit: studio_sysvars.test.mjs, studio_command_sweep.test.mjs; browser: e2e_dimstylemgr.mjs, e2e_command_sweep.mjs |
| -DIMSTYLE |  | Annotation | 19 | VERIFIED_WORKING | unit: studio_dimstyles.test.mjs, studio_command_sweep.test.mjs; browser: e2e_dimstylemgr.mjs, e2e_command_sweep.mjs |
| DIMOVERRIDE |  | Annotation | 19 | NOT_STARTED |  |
| DIMREASSOCIATE |  | Annotation | 19 | NOT_STARTED |  |
| STYLE | ST | Annotation | 19 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_dlgs.mjs, e2e_textstyle.mjs, e2e_command_sweep.mjs |
| FIND |  | Annotation | 19 | NOT_STARTED |  |
| LEADER | LE, QLEADER, MLD, MLEADER | Annotation | 19 | VERIFIED_WORKING | unit: studio_draft2.test.mjs, studio_dxf.test.mjs, studio_text_styles.test.mjs, studio_command_sweep.test.mjs; browser: e2e_phase3b.mjs, e2e_textedit.mjs, e2e_command_sweep.mjs |
| MLEADER |  | Annotation | 19 | NOT_STARTED |  |
| MLEADERSTYLE |  | Annotation | 19 | NOT_STARTED |  |
| TABLESTYLE |  | Annotation | 19 | NOT_STARTED |  |
| FIELD |  | Annotation | 19 | NOT_STARTED |  |
| TEXTEDIT | ED, DDEDIT | Annotation | 19 | VERIFIED_WORKING | unit: studio_dblclk.test.mjs, studio_textedit.test.mjs, studio_command_sweep.test.mjs; browser: e2e_textedit.mjs, e2e_command_sweep.mjs |
| LAYER | LA | Layers | 20 | VERIFIED_WORKING | unit: studio_commands.test.mjs, studio_command_sweep.test.mjs, studio_commands.test.mjs; browser: e2e_dlgs.mjs, e2e_office.mjs, e2e_studio.mjs, e2e_command_sweep.mjs, e2e_studio.mjs |
| LAYISO |  | Layers | 20 | NOT_STARTED |  |
| LAYUNISO |  | Layers | 20 | NOT_STARTED |  |
| LAYOFF |  | Layers | 20 | NOT_STARTED |  |
| LAYON |  | Layers | 20 | NOT_STARTED |  |
| LAYFRZ |  | Layers | 20 | NOT_STARTED |  |
| LAYTHW |  | Layers | 20 | NOT_STARTED |  |
| LAYLCK |  | Layers | 20 | NOT_STARTED |  |
| LAYULK |  | Layers | 20 | NOT_STARTED |  |
| LAYCUR |  | Layers | 20 | NOT_STARTED |  |
| LAYMCH |  | Layers | 20 | NOT_STARTED |  |
| LAYMRG |  | Layers | 20 | NOT_STARTED |  |
| LAYWALK |  | Layers | 20 | NOT_STARTED |  |
| LAYERSTATE |  | Layers | 20 | NOT_STARTED |  |
| LINETYPE |  | Layers | 20 | NOT_STARTED | equivalent: Layer manager / Properties linetype |
| LTSCALE |  | Layers | 20 | NOT_STARTED |  |
| LWEIGHT |  | Layers | 20 | NOT_STARTED | equivalent: Layer manager / Properties lineweight |
| COLOR |  | Layers | 20 | NOT_STARTED | equivalent: Properties panel colour |
| PROPERTIES | PR, MO, PROPS | Layers | 20 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_dimstylemgr.mjs, e2e_dimtol.mjs, e2e_command_sweep.mjs |
| BLOCK | B | Blocks | 21 | VERIFIED_WORKING | unit: studio_dblclk.test.mjs, studio_command_sweep.test.mjs; browser: e2e_dblclk.mjs, e2e_phase3c.mjs, e2e_command_sweep.mjs |
| INSERT | I | Blocks | 21 | VERIFIED_WORKING | unit: studio_dblclk.test.mjs, studio_select.test.mjs, studio_command_sweep.test.mjs; browser: e2e_dblclk.mjs, e2e_phase3c.mjs, e2e_command_sweep.mjs |
| BEDIT |  | Blocks | 21 | NOT_STARTED |  |
| BSAVE |  | Blocks | 21 | NOT_STARTED |  |
| BCLOSE |  | Blocks | 21 | NOT_STARTED |  |
| WBLOCK |  | Blocks | 21 | NOT_STARTED |  |
| ATTDEF | ATT | Blocks | 21 | VERIFIED_WORKING | unit: studio_blocks.test.mjs, studio_dblclk.test.mjs, studio_dxf.test.mjs, studio_text_styles.test.mjs, studio_command_sweep.test.mjs; browser: e2e_dblclk.mjs, e2e_command_sweep.mjs |
| ATTEDIT | ATE | Blocks | 21 | VERIFIED_WORKING | unit: studio_blocks.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| EATTEDIT |  | Blocks | 21 | VERIFIED_WORKING | unit: studio_dblclk.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| BATTMAN |  | Blocks | 21 | NOT_STARTED |  |
| ATTSYNC |  | Blocks | 21 | NOT_STARTED |  |
| REFEDIT |  | Blocks | 21 | NOT_STARTED |  |
| ZOOM | Z | View | 23 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_dimstyle.mjs, e2e_office.mjs, e2e_phase3c.mjs, e2e_phase3d.mjs, e2e_phase4a.mjs, e2e_solids.mjs, e2e_tags.mjs, e2e_textstyle.mjs |
| PAN | P | View | 23 | IMPLEMENTED_UNVERIFIED | unit: studio_command_sweep.test.mjs; browser: — |
| REGEN | RE | View | 23 | IMPLEMENTED_UNVERIFIED | unit: studio_command_sweep.test.mjs; browser: — |
| REGENALL |  | View | 23 | NOT_STARTED |  |
| VIEW |  | View | 23 | NOT_STARTED |  |
| VPOINT |  | View | 23 | NOT_STARTED |  |
| 3DORBIT | 3DO, VIEW3D | View | 23 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| NAVVCUBE |  | View | 23 | NOT_STARTED |  |
| VPORTS |  | View | 23 | NOT_STARTED |  |
| CLEANSCREENON |  | View | 5 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| CLEANSCREENOFF |  | View | 5 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| SETVAR | SET | Settings | 24 | VERIFIED_WORKING | unit: studio_dimstyles.test.mjs, studio_edit_more.test.mjs, studio_sysvars.test.mjs, studio_command_sweep.test.mjs; browser: e2e_edit2.mjs, e2e_sysvars.mjs, e2e_command_sweep.mjs |
| SYSVDLG |  | Settings | 24 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| OPTIONS |  | Settings | 5 | NOT_STARTED |  |
| NEW |  | File | 25 | NOT_STARTED |  |
| QNEW |  | File | 25 | NOT_STARTED |  |
| OPEN |  | File | 25 | NOT_STARTED |  |
| SAVE | QSAVE | File | 25 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs, studio_commands.test.mjs; browser: e2e_command_sweep.mjs, every |
| QSAVE | QSAVE | File | 25 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs, studio_commands.test.mjs; browser: e2e_command_sweep.mjs, every |
| SAVEAS |  | File | 25 | NOT_STARTED |  |
| CLOSE |  | File | 25 | NOT_STARTED |  |
| CLOSEALL |  | File | 25 | NOT_STARTED |  |
| RECOVER |  | File | 25 | NOT_STARTED |  |
| AUDIT |  | File | 25 | NOT_STARTED |  |
| PURGE |  | File | 25 | NOT_STARTED |  |
| DWGPROPS |  | File | 25 | NOT_STARTED |  |
| COMPARE |  | File | 25 | NOT_STARTED |  |
| DXFIN |  | Import/export | 26 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| DXFOUT |  | Import/export | 26 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| IMPORT |  | Import/export | 26 | NOT_STARTED |  |
| EXPORT |  | Import/export | 26 | NOT_STARTED |  |
| XREF |  | References | 27 | NOT_STARTED |  |
| EXTERNALREFERENCES |  | References | 27 | NOT_STARTED |  |
| XATTACH |  | References | 27 | NOT_STARTED |  |
| XCLIP |  | References | 27 | NOT_STARTED |  |
| IMAGEATTACH |  | References | 27 | NOT_STARTED |  |
| IMAGECLIP |  | References | 27 | NOT_STARTED |  |
| PDFATTACH |  | References | 27 | NOT_STARTED |  |
| PDFCLIP |  | References | 27 | NOT_STARTED |  |
| LAYOUT | LO | Paper space | 28 | VERIFIED_WORKING | unit: studio_plot.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| MVIEW | MV | Paper space | 28 | VERIFIED_WORKING | unit: studio_plot.test.mjs, studio_command_sweep.test.mjs; browser: e2e_layout.mjs, e2e_command_sweep.mjs |
| MSPACE |  | Paper space | 28 | NOT_STARTED |  |
| PSPACE |  | Paper space | 28 | NOT_STARTED |  |
| PAGESETUP |  | Paper space | 28 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| PLOT | PRINT | Paper space | 28 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_textstyle.mjs, e2e_command_sweep.mjs |
| PUBLISH |  | Paper space | 28 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_layout.mjs, e2e_command_sweep.mjs |
| PREVIEW |  | Paper space | 28 | NOT_STARTED |  |
| EXPORTPDF |  | Paper space | 28 | NOT_STARTED |  |
| SHEETSET |  | Paper space | 28 | NOT_STARTED |  |
| BOX |  | 3D solids | 30 | VERIFIED_WORKING | unit: studio_solids.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| CYLINDER |  | 3D solids | 30 | NOT_STARTED |  |
| SPHERE |  | 3D solids | 30 | NOT_STARTED |  |
| CONE |  | 3D solids | 30 | NOT_STARTED |  |
| WEDGE |  | 3D solids | 30 | NOT_STARTED |  |
| TORUS |  | 3D solids | 30 | NOT_STARTED |  |
| PYRAMID |  | 3D solids | 30 | NOT_STARTED |  |
| EXTRUDE | EXT | 3D solids | 30 | VERIFIED_WORKING | unit: studio_solids.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| PRESSPULL |  | 3D solids | 30 | NOT_STARTED |  |
| REVOLVE | REV | 3D solids | 30 | VERIFIED_WORKING | unit: studio_solids.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| SWEEP |  | 3D solids | 30 | NOT_STARTED |  |
| LOFT |  | 3D solids | 30 | NOT_STARTED |  |
| UNION | UNI | 3D solids | 30 | VERIFIED_WORKING | unit: studio_table_region.test.mjs, studio_command_sweep.test.mjs; browser: e2e_table_region.mjs, e2e_command_sweep.mjs |
| SUBTRACT | SU | 3D solids | 30 | VERIFIED_WORKING | unit: studio_table_region.test.mjs, studio_command_sweep.test.mjs; browser: e2e_table_region.mjs, e2e_command_sweep.mjs |
| INTERSECT | IN | 3D solids | 30 | VERIFIED_WORKING | unit: studio_table_region.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| SLICE |  | 3D solids | 30 | NOT_STARTED |  |
| SECTION | SECTIONPLANE, BLDGSECTIONLINEADD | 3D solids | 30 | VERIFIED_WORKING | unit: studio_sections.test.mjs, studio_command_sweep.test.mjs; browser: e2e_flat_perf.mjs, e2e_solids.mjs, e2e_command_sweep.mjs |
| SECTIONPLANE |  | 3D solids | 30 | NOT_STARTED |  |
| FILLETEDGE |  | 3D solids | 30 | NOT_STARTED |  |
| CHAMFEREDGE |  | 3D solids | 30 | NOT_STARTED |  |
| SHELL |  | 3D solids | 30 | NOT_STARTED |  |
| THICKEN |  | 3D solids | 30 | NOT_STARTED |  |
| SOLIDEDIT |  | 3D solids | 30 | NOT_STARTED |  |
| 3DMOVE |  | 3D solids | 30 | NOT_STARTED |  |
| 3DROTATE |  | 3D solids | 30 | NOT_STARTED |  |
| 3DSCALE |  | 3D solids | 30 | NOT_STARTED |  |
| 3DALIGN |  | 3D solids | 30 | NOT_STARTED |  |
| MIRROR3D |  | 3D solids | 30 | NOT_STARTED |  |
| 3DARRAY |  | 3D solids | 30 | NOT_STARTED |  |
| PLANESURF |  | Surfaces & meshes | 31 | NOT_STARTED |  |
| NETWORKSRF |  | Surfaces & meshes | 31 | NOT_STARTED |  |
| SURFBLEND |  | Surfaces & meshes | 31 | NOT_STARTED |  |
| SURFPATCH |  | Surfaces & meshes | 31 | NOT_STARTED |  |
| SURFOFFSET |  | Surfaces & meshes | 31 | NOT_STARTED |  |
| SURFTRIM |  | Surfaces & meshes | 31 | NOT_STARTED |  |
| SURFEXTEND |  | Surfaces & meshes | 31 | NOT_STARTED |  |
| MESH |  | Surfaces & meshes | 31 | NOT_STARTED |  |
| MESHSMOOTHMORE |  | Surfaces & meshes | 31 | NOT_STARTED |  |
| MESHSPLIT |  | Surfaces & meshes | 31 | NOT_STARTED |  |
| MESHEXTRUDE |  | Surfaces & meshes | 31 | NOT_STARTED |  |
| CONVTOSOLID |  | Surfaces & meshes | 31 | NOT_STARTED |  |
| CONVTOSURFACE |  | Surfaces & meshes | 31 | NOT_STARTED |  |
| CONVTOMESH |  | Surfaces & meshes | 31 | NOT_STARTED |  |
| VISUALSTYLES |  | Rendering | 38 | NOT_STARTED |  |
| MATERIALS | MAT, MATBROWSEROPEN | Rendering | 38 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| LIGHT |  | Rendering | 38 | NOT_STARTED |  |
| CAMERA |  | Rendering | 38 | NOT_STARTED |  |
| RENDER |  | Rendering | 38 | NOT_STARTED |  |
| HELP | ? | Help | 6 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| COMMANDLINE |  | Workspace | 7 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| COMMANDLINEHIDE |  | Workspace | 7 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| TEXTSCR |  | Workspace | 6 | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| APPLOAD |  | Excluded |  | NOT_APPLICABLE | loads desktop plug-in binaries; no third-party code runs in the browser workspace |
| ARX |  | Excluded |  | NOT_APPLICABLE | ObjectARX C++ plug-ins are desktop-only |
| NETLOAD |  | Excluded |  | NOT_APPLICABLE | .NET assemblies are desktop-only |
| VBAIDE |  | Excluded |  | NOT_APPLICABLE | VBA is desktop-only and would be arbitrary code |
| VBARUN |  | Excluded |  | NOT_APPLICABLE | VBA is desktop-only and would be arbitrary code |
| VLISP |  | Excluded |  | NOT_APPLICABLE | AutoLISP editor; arbitrary code is not allowed (spec §7, §42) |
| SHELL |  | Excluded |  | NOT_APPLICABLE | operating-system shell access is not allowed (spec §7) |
| SCRIPT |  | Excluded |  | NOT_APPLICABLE | free-form scripts are excluded; a restricted command script is planned under §42 instead |
| CUI |  | Excluded |  | NOT_APPLICABLE | desktop interface customisation file (ribbon, toolbars, menus, keys); its keyboard part is the Studio's Keyboard shortcuts dialog with profiles (typing CUI opens it, §6) |
| ACTRECORD |  | Excluded |  | NOT_APPLICABLE | desktop action macro recorder (arbitrary replay); not planned |
| SHAREVIEW |  | Excluded |  | NOT_APPLICABLE | Autodesk cloud service |
| TRACE |  | Excluded |  | NOT_APPLICABLE | Autodesk cloud collaboration service |
| PUSHTODOCS |  | Excluded |  | NOT_APPLICABLE | Autodesk Docs service |
| GEOGRAPHICLOCATION |  | Excluded |  | NOT_APPLICABLE | needs an online map service (no external paid APIs) |
| 3DPRINT |  | Excluded |  | NOT_APPLICABLE | sends to an online printing service |
| ONLINEDESIGNSHARE |  | Excluded |  | NOT_APPLICABLE | Autodesk online service |
| WALL | WALLADD | Studio |  | VERIFIED_WORKING | unit: studio_3d.test.mjs, studio_arch.test.mjs, studio_arch2.test.mjs, studio_arch3.test.mjs, studio_gltf.test.mjs, studio_schedules.test.mjs, studio_sections.test.mjs, studio_solids.test.mjs, studio_wiring.test.mjs, studio_command_sweep.test.mjs; browser: e2e_3d.mjs, e2e_arch3.mjs, e2e_gltf.mjs, e2e_schedules.mjs, e2e_sections.mjs, e2e_symbols.mjs, e2e_tags.mjs, e2e_command_sweep.mjs |
| DOOR | DOORADD | Studio |  | VERIFIED_WORKING | unit: studio_3d.test.mjs, studio_arch.test.mjs, studio_arch2.test.mjs, studio_arch3.test.mjs, studio_gltf.test.mjs, studio_schedules.test.mjs, studio_sections.test.mjs, studio_command_sweep.test.mjs; browser: e2e_3d.mjs, e2e_gltf.mjs, e2e_schedules.mjs, e2e_sections.mjs, e2e_tags.mjs, e2e_command_sweep.mjs |
| WINDOW | WINDOWADD | Studio |  | VERIFIED_WORKING | unit: studio_arch.test.mjs, studio_arch2.test.mjs, studio_schedules.test.mjs, studio_command_sweep.test.mjs; browser: e2e_3d.mjs, e2e_gltf.mjs, e2e_sections.mjs, e2e_tags.mjs, e2e_command_sweep.mjs |
| OPENING | OPENINGADD | Studio |  | VERIFIED_WORKING | unit: studio_tags.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| ROOM | SPACEADD | Studio |  | VERIFIED_WORKING | unit: studio_arch.test.mjs, studio_arch2.test.mjs, studio_gltf.test.mjs, studio_sections.test.mjs, studio_command_sweep.test.mjs; browser: e2e_3d.mjs, e2e_arch3.mjs, e2e_gltf.mjs, e2e_schedules.mjs, e2e_sections.mjs, e2e_tags.mjs, e2e_command_sweep.mjs |
| COLUMN | COLUMNADD | Studio |  | VERIFIED_WORKING | unit: studio_3d.test.mjs, studio_arch.test.mjs, studio_sections.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| BEAM | BEAMADD | Studio |  | VERIFIED_WORKING | unit: studio_3d.test.mjs, studio_arch.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| DOORTAG | TAGDOOR | Studio |  | VERIFIED_WORKING | unit: studio_tags.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| WINDOWTAG | TAGWINDOW | Studio |  | VERIFIED_WORKING | unit: studio_tags.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| FLOOR | SLABADD, FLOORADD | Studio |  | VERIFIED_WORKING | unit: studio_arch3.test.mjs, studio_command_sweep.test.mjs; browser: e2e_3d.mjs, e2e_arch3.mjs, e2e_gltf.mjs, e2e_sections.mjs, e2e_command_sweep.mjs |
| CEILING | CEILINGADD | Studio |  | VERIFIED_WORKING | unit: studio_arch3.test.mjs, studio_command_sweep.test.mjs; browser: e2e_3d.mjs, e2e_gltf.mjs, e2e_sections.mjs, e2e_command_sweep.mjs |
| LEVEL | LEVELSET | Studio |  | VERIFIED_WORKING | unit: studio_3d.test.mjs, studio_arch3.test.mjs, studio_schedules.test.mjs, studio_sections.test.mjs, studio_solids.test.mjs, studio_symbols.test.mjs, studio_tags.test.mjs, studio_command_sweep.test.mjs; browser: e2e_arch3.mjs, e2e_command_sweep.mjs |
| RCP |  | Studio |  | VERIFIED_WORKING | unit: studio_arch3.test.mjs, studio_symbols.test.mjs, studio_wiring.test.mjs, studio_command_sweep.test.mjs; browser: e2e_wiring.mjs, e2e_command_sweep.mjs |
| SYMBOL |  | Studio |  | VERIFIED_WORKING | unit: studio_3d.test.mjs, studio_gltf.test.mjs, studio_schedules.test.mjs, studio_sections.test.mjs, studio_symbols.test.mjs, studio_wiring.test.mjs, studio_command_sweep.test.mjs; browser: e2e_3d.mjs, e2e_gltf.mjs, e2e_schedules.mjs, e2e_symbols.mjs, e2e_wiring.mjs, e2e_command_sweep.mjs |
| SYMCOUNT |  | Studio |  | VERIFIED_WORKING | unit: studio_symbols.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| SCHEDULE | SCHEDULEADD | Studio |  | VERIFIED_WORKING | unit: studio_schedules.test.mjs, studio_command_sweep.test.mjs; browser: e2e_tags.mjs, e2e_command_sweep.mjs |
| WIRE | WIREADD | Studio |  | VERIFIED_WORKING | unit: studio_wiring.test.mjs, studio_command_sweep.test.mjs; browser: e2e_wiring.mjs, e2e_command_sweep.mjs |
| CIRCUITS | CIRCUITMANAGER | Studio |  | VERIFIED_WORKING | unit: studio_wiring.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| ELEVATION | BLDGELEVATIONLINEADD, INTERIORELEVATION | Studio |  | VERIFIED_WORKING | unit: studio_sections.test.mjs, studio_command_sweep.test.mjs; browser: e2e_flat_perf.mjs, e2e_command_sweep.mjs |
| SECTIONUPDATE | SECUP | Studio |  | VERIFIED_WORKING | unit: studio_sections.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| -HATCHEDIT |  | Studio |  | VERIFIED_WORKING | unit: studio_dblclk.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| HATCHSETORIGIN |  | Studio |  | VERIFIED_WORKING | unit: studio_dblclk.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| HATCHTOBACK |  | Studio |  | VERIFIED_WORKING | unit: studio_dblclk.test.mjs, studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| WALLSTYLE |  | Studio |  | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| FURNITURE |  | Studio |  | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| LIGHTING |  | Studio |  | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| ELECTRICAL |  | Studio |  | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| LEVELS |  | Studio |  | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_command_sweep.mjs |
| GLTFOUT | EXPORTGLTF, GLBOUT | Studio |  | VERIFIED_WORKING | unit: studio_command_sweep.test.mjs; browser: e2e_gltf.mjs, e2e_solids.mjs, e2e_command_sweep.mjs |
| TABLEDIT |  | Studio |  | VERIFIED_WORKING | unit: studio_schedules.test.mjs, studio_table_region.test.mjs, studio_command_sweep.test.mjs; browser: e2e_table_region.mjs, e2e_command_sweep.mjs |
<!-- COMMANDS:END -->
