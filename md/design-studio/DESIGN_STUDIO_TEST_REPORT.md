# Mood Design Studio — Test report (Phase 1–2), 2026-12-01

Hardware: Intel Core i7-11850H (16 threads), 15.7 GB RAM, Windows 11. Browser: Microsoft Edge 158 (headless). Node 26.13.
Every result below was produced by actually running the tests; nothing is copied from expectations.

## 1. Geometry and units — `frontend/tests/studio_geometry.test.mjs` (13 tests, all pass)
Spec §33 reference tests, expected values computed by hand:

| # | Test | Expected | Result |
|---|---|---|---|
| 1 | line (0,0)–(3000,4000) | 5000 mm | pass |
| 2 | rectangle 4200 × 3600 | 15.12 m², 15.6 m, centroid (2100,1800), CCW area positive | pass |
| 3 | 8' 6" (and 17 other unit forms; 7 invalid inputs refused) | 2590.8 mm | pass |
| 4 | circle r = 500 | 3141.5926536 mm, 785398.1634 mm² | pass |
| 5 | rotate line 90° about its start; mirror determinant; mirror of a point | exact matrix results | pass |
| 6 | segment ∩ segment, segment ∩ circle, circle ∩ circle (2 points / tangent) | (2000,2000) etc. | pass |
| 7 | parallel, collinear overlap, touching end, zero-length | no NaN, correct kinds | pass |
| 8 | 3-point arc, arc length, arc bounding box, arc mirrored | exact | pass |
| 9 | room 5000×4000 with a 1000×500 hole; bow-tie refused; hole outside refused | 19.5 m² | pass |
| 10 | 5000 mm at 1:50 (and two more scales) | 100 mm | pass |
| + | display formatting never changes stored values; coordinate entry; window vs crossing on real geometry | — | pass |

## 2. Command engine, document, snaps — `frontend/tests/studio_commands.test.mjs` (15 tests, all pass)
LINE with the spec example; relative/polar input, U option, repeat; invalid input; PLINE/RECTANG with feet-inches;
CIRCLE (radius, diameter, 2P, 3P, collinear refused); ARC (3-point, centre); MOVE/ROTATE/SCALE (factor, reference, negative refused)/COPY/MIRROR/ERASE;
selection prompt; undo/redo of entities, layers and settings; failed transaction rolls back; locked/hidden layers;
window vs crossing; endpoint/intersection/centre/quadrant/midpoint/nearest snaps; ortho; grid; save → reopen round trip
(damaged objects reported, not dropped); clipboard; zoom/pan; exact draw order after undoing an erase from the middle.

Whole frontend suite: **111 / 111 pass** (83 existing + 28 new). Lint: 0 errors. Production build: OK (studio is a separate lazy chunk, 104 kB, 33 kB gzip).

## 3. Database — `backend/supabase/tests/design_studio.sql` (30 checks, all pass)
Run against the live database inside a transaction that is always rolled back (the live database was not changed):
Interior and R&D can use the studio, Retail cannot; project designer creates a project drawing; a non-member designer
cannot read, save or attach; adding them to `project_members` grants access; correct-version save → v2; stale save →
`DS_CONFLICT` naming who saved, newer data untouched; invalid documents refused; revisions snapshot the saved version,
are immutable and refuse stale versions; department drawings stay in their department; Management sees all; direct
table writes blocked; archive rules; audit trail; list view; project picker.

Regression: all 57 existing database test files were run with and without v3_36 (each in its own rolled-back
transaction) and their result lines compared. 55 identical; `order_tasks` differs between two runs *without* v3_36 too
(its messages contain sequence-generated task numbers); `retail_godown_worker_simplify` was identical on re-check.
**No behaviour change from v3_36.**

## 4. Browser interaction — `frontend/dev/e2e_studio.mjs` (26 checks, all pass)
Real Edge, real mouse and keyboard events (DevTools protocol), the real workspace UI, an in-memory server stand-in:
typed LINE/CIRCLE with exact saved coordinates; Ctrl+S; click-select + Properties shows exact length; editing Length = 5000
moves the end point exactly; window selection = 1 object; crossing selection = exactly the 2 touched lines; a selection
drag ending outside the canvas still selects (**bug found and fixed**); MOVE with @1000,0; Ctrl+Z; endpoint snap 6 px
from a corner lands exactly on (4200,3600); intersection snap exactly (3780,0); grip drag; new layer → current → draw on it;
`@8'6",0` = 2590.8 mm; Space works like Enter but stays inside `7' 4 1/2"` (**bug found and fixed**); stale save refused
with a "save my version as a copy" banner; the copy contains my work and opens in a new tab; File › Save revision;
a recovery copy is written within 2 s; leaving with unsaved changes shows the browser warning; after a reload the
recovery offer appears and opens the changes.
Screenshots of the workspace, snaps, layer manager, conflict banner, File menu and recovery offer are produced in the run folder.

## 5. Performance (measured)
Engine, Node (`frontend/bench/studio_bench.mjs`):

| Objects | snap at cursor | pick | window select | crossing | open + validate | save JSON (size) | undo whole batch |
|---|---|---|---|---|---|---|---|
| 1,000 | 0.2–0.4 ms | 0.1–0.2 ms | 0.3–0.6 ms | 0.2–0.5 ms | 3–4 ms | 1 ms (0.2 MB) | 1–2 ms |
| 10,000 | 1.6–2.3 ms | 0.7–1.1 ms | 1.9–3.4 ms | 1.2–2.6 ms | 37–57 ms | 9–16 ms (1.6 MB) | 6–9 ms |
| 50,000 | 8.7–14 ms | 3.4–9 ms | 8–18 ms | 6–20 ms | 190–350 ms | 33–79 ms (8.3 MB) | 41–174 ms |

Undo of a 50,000-object step originally took **5.8 s** (O(n²) order updates) — found by the benchmark and fixed (one-pass merge).

Canvas 2D full redraw in Edge, 1600 × 900, three runs:

| Objects | whole drawing in view | zoomed in (culling) |
|---|---|---|
| 1,000 | 2.6–3.2 ms | 0.6–0.7 ms |
| 10,000 | 21–29 ms | 2.3–2.9 ms |
| 50,000 | 91–127 ms | 5.7–8.8 ms |

Mouse movement only redraws the overlay (crosshair, snap, preview), so drafting stays responsive; zoom/pan of a fully
visible 50,000-object drawing is about 8–11 frames per second — below the 60 fps target. Spatial indexing / cached paths
are planned before large DXF imports (Phase 4).

## 6. Not tested yet
- Real designers on real work (usability) — required.
- The live database after release (only rolled-back runs so far).
- Autosave timer (15 s), wheel zoom/pan, dark canvas, every grip type, read-only revision tabs in a browser.
- Firefox / Safari; touch screens (out of scope for a desktop CAD workspace).

## 7. DWG import (added 2026-12-01)
Own DWG reader (`frontend/src/studio/io/dwg/`) + converter (`io/dwgImport.js`), run in a browser worker.

Real company drawings (kept only on the Owner's laptop in `D:\staff pilot\design-samples`, never committed), all AutoCAD 2018 format:

| Drawing | File | Objects in file | Decoded exactly | Failed | Studio objects | Read + convert (Node) | Units suggested |
|---|---|---|---|---|---|---|---|
| Sample A (working drawing) | 1.6 MB | 24,463 | all supported types | 0 | 77,700 | 0.1 + 0.1 s | mm (plain numbers — confirm) |
| Sample B (working drawing set) | 20 MB | 437,752 | all supported types | 0 | 27,125 | 1.2 + 0.06 s | inches (400/400 dims) |
| Sample C (working drawing set) | 19 MB | — | all supported types | 0 | 9,600 | 1.1 + 0.03 s | inches (400/400 dims) |
| Sample D (office project) | 23 MB (438 MB objects section) | — | all supported types | 0 | 9,720 | 1.7 + 0.05 s | inches (215/400 dims) |

How exactness is checked: in this format every object's data stream ends exactly where its text stream starts; each decoder must
end on that exact bit, otherwise the object is counted as failed. Every entity's layer reference was also checked to point at a
real layer (113,740 references, 0 bad). Peak memory for the largest file: 280 MB (pages are decompressed on demand).

Format details found on real files and now covered by tests: far back-references (opcodes 0x18–0x1F carry a distance bit);
table entries have no xref-index field; colour-book colours store no RGB; MTEXT manual column heights are one per column;
the class table's bit count starts at its own size field.

Visual check: Sample B rendered from the converted drawing — furniture layout sheet with walls (solid hatch), doors, furniture,
rotated labels, inch dimensions and the Mood of Wood title block, all in the right places.

Automated: `tests/studio_dwg.test.mjs` — 11 tests (decompression incl. far references and corrupt input, bit codes, colours,
MTEXT clean-up, synthetic drawing through the converter: block rotation/scale, ByBlock colour, layer-0 inheritance, mirrored
OCS arcs, bulges, dimensions, hatches, units; text entity; plus all local sample drawings when the folder exists) — 11/11 pass.
Full suite 122/122. Browser: `dev/e2e_dwg_import.mjs` with samples B, C and D — 11/11 checks each
(read in the browser in ~1.8 s, units suggested, report, save, opens in the workspace). Existing workspace test 26/26 after the change.

Not tested yet: AutoCAD 2004 / 2010 / 2013 format files (the same layout, but no sample yet); designers checking imported
drawings against AutoCAD side by side; saving the largest import (17 MB) to the live server.

## 8. Compressed drawing storage (v3_38, added 2026-12-01)
Problem found by the Owner: saving the 77,700-object import (17.4 MB JSON) failed with "canceling statement due to statement
timeout". Measured on the live database (rolled back): turning 17 MB of text into jsonb took 10–52 s (8 s limit for signed-in
requests); plain json parsing took 0.3 s, so the cost is jsonb construction itself — rounding numbers or using arrays did not
get under 8 s.

Fix: the browser gzips the drawing (CompressionStream) and the server stores the bytes (bytea) after checking access, version,
gzip header and limits; no server-side JSON parsing. The same drawing is 3.17 MB compressed (4.2 MB sent).

| Check (live database, rolled back, signed-in test user, 8 s limit) | Result |
|---|---|
| create the real 77,700-object drawing | 0.57 s |
| save it | 0.19 s |
| load it (identical bytes back) | 0.12 s |

`backend/supabase/tests/design_studio_storage.sql` — 23/23 (access rules, conflicts, bad / uncompressed / oversized data
refused, revisions keep the compressed copy and are returned without data, older app's jsonb saves still work and replace the
compressed copy, 3 MB save in 0.16–0.20 s). Existing `design_studio.sql` 30/30 with v3_38 applied.
`frontend/tests/studio_packing.test.mjs` — 4/4 (exact round trip of 50,000 objects, standard gzip, base64 with line breaks,
damaged data). Full suite 126/126.


## 9. Phase 3, batch 1 (added 2026-12-01)
`frontend/tests/studio_modify.test.mjs` — 11 tests with hand-worked values: TRIM (line between two cuts; circle cut by a diameter
= half circle of length 10π; closed rectangle opened; nothing crossing = erased), EXTEND (line to the next wall; arc to x = -5 at
120°), OFFSET (line; circle in/out; 2400 × 600 top offset 18 → 2436 × 636 and 2364 × 564 areas), FILLET R50 on a right angle
(centre 50,50, quarter-arc length 25π; radius 0 corner; too-large radius and parallel lines refused), CHAMFER 30 × 40 (cut = 50),
BREAK, JOIN (four loose lines → closed 100 × 100 polyline), EXPLODE, ARRAY (rectangular / polar), POLYGON (hexagon side = R;
circumscribed side = 200/√3), dimensions (2400 mm → "2400"; 2438.4 mm → 96" and 8' 0"; rotated / scaled / aligned), and the
commands typed through the real command engine incl. undo — 11/11. Full suite 137/137.

Browser (`dev/e2e_phase3.mjs`, headless Edge, real mouse): TRIM by clicking, OFFSET by clicking object + side, FILLET R300 by
clicking two walls (centre 300,3300), TEXT with a space, DIMLINEAR, ribbon button, Ctrl+Z — 8/8. Existing workspace test 26/26.
Not tested yet: designers using these tools on real work.

## 10. Phase 3, batch 2 (added 2026-12-01)
`frontend/tests/studio_draft2.test.mjs` — 16 tests with hand-worked values: ellipse (point, extents, area 5000π, perimeter 484.4224,
rotation, mirrored arc), splines through their fit points exactly, boundary detection (two rooms with overshooting walls: left room
7,500,000 − column 160,000 = 7,340,000 mm²; right room 4,500,000; round island within 0.1 %), hatch pattern spacing / clipping /
dashes, hatch picking (a wall under the cursor wins), MTEXT wrapping and explode, R500 / Ø1000 / 90° / 270° / 60° / 120°
dimensions, leader landing, STRETCH (arc re-fitted: centre 500,−500, r 1581.139), save / load with nothing set aside. Full suite 153/153.

Browser (`dev/e2e_phase3b.mjs`, headless Edge, real mouse): ribbon tools enabled, HATCH by clicking inside the room (7,340,000 mm²),
selecting the hatch shows 7.34 m² in Properties, DIMRADIUS by clicking a circle (R300), ELLIPSE, MTEXT, LEADER, STRETCH by crossing
window, Ctrl+Z — 9/9. Batch 1 browser test 8/8, workspace test 26/26.
Not tested yet: designers using these tools on real work.

## 11. Phase 3, batch 3 (added 2026-12-01)
`frontend/tests/studio_blocks.test.mjs` — 10 tests with hand-worked values: BLOCK + INSERT at scale 2 / 90° (corner (1000,1200),
circle centre (400,600) r 200), redefinition updates the other copies and one undo restores them, the self-containment check through
a nested block, attributes (values on INSERT, drawn at (5100,500), ATTEDIT), mirror + explode + snaps inside blocks, save / load of
nested blocks with nothing set aside (also after undo), copying a block into another drawing brings its definition, a furniture block
as a hatch island, polar tracking ((1005,1005) on the 45° ray), object snap tracking (one and two acquired points, polar × tracking
crossing at (1000,1000)), perpendicular (300,0) and tangent (3050, 86.603) snaps. Full suite 163/163.

Browser (`dev/e2e_phase3c.mjs`, headless Edge, real mouse): Insert ribbon enabled, BLOCK from the ribbon, INSERT (one rotated),
Properties of a block copy, redefinition, POLAR line exactly at 45°, OTRACK click exactly on y = 800 after pausing on a corner — 7/7.
Not tested yet: designers using blocks and tracking on real work.

## 12. Readable dimensions, dimension style, cursor size (added 2026-12-01)
Reported: dimensions showed "in line only" — the number was missing. Cause: a fixed 100 mm text height; on the company's large
plans (drawn in inches, many metres across) that is 1-2 px on screen, below what can be drawn. Fixed: a new dimension takes the
drawing's dimension style, or (when none is set) a round height about 14 px tall at the zoom it is drawn (30 m plan -> 400 mm).
`tests/studio_dimstyle.test.mjs` 5/5 (round heights, automatic size, style with ticks + arrow size, dots explode to circles,
height typed in DIMLINEAR saved for the drawing). Full suite 168/168.
Browser (`dev/e2e_dimstyle.mjs`, real mouse): dimension on a 30 m plan readable (12.6 px), Format > Dimension style sets text 350
+ architectural ticks on both existing dimensions, two dimensions edited together in Properties, cursor size 10 % — 7/7.

## 13. Phase 3, batch 4 (added 2026-12-01)
`frontend/tests/studio_phase3_final.test.mjs` — 8 tests with hand-worked values: bulge arcs (half circle centre (5,0) r 5; 90° r
7.0711 centre (5,5)), a square with a half-circle top (area 100 + 12.5π, length 30 + 5π, point (5,15) at mid-arc, part of the arc,
mirror), PLINE arc mode (half circle about (1000,500)), FILLET P R100 on a 1000 square (area 10⁶ − (4 − π)·100²), JOIN line + arc +
line, OFFSET 100 inside (arc r 400), EXPLODE, an associative dimension following a lengthened (1500) and moved wall, undo, grip
detach, delete; constraints parallel / horizontal / equal / coincident / fix, impossible constraints refused. DWG import test
updated: a polyline with an arc segment is now kept whole (length (5π + 10 + 10√2) × 25.4). Full suite 176/176.
Browser (`dev/e2e_phase3d.mjs`, real mouse): associative DIMLINEAR by clicking wall ends, the dimension follows the wall's end grip
dragged to 5000, Parallel from the Parametric ribbon (sin of the angle between = 9e-17), PLINE arc, FILLET P — 5/5.

## 14. Phase 4 batch "P4a": calculator, LENGTHEN, CHAMFER A/P, §44 dataset, command sweep (added 2026-12-01)

| Suite | Result |
|---|---|
| `tests/studio_calc_lengthen.test.mjs` (calculator, prompts, LENGTHEN line/arc/polyline, reversePolyline, CHAMFER P and A) | 9 / 9 pass |
| `tests/studio_math_dataset.test.mjs` (spec §44, rows 1–20) | 15 pass, 5 TODO (3D, furniture, walls, materials not built) |
| `tests/studio_command_sweep.test.mjs` (every built command by full name; completeness check) | 67 / 67 pass |
| All node tests (`npm test`) | 270: 265 pass, 5 TODO, 0 fail |
| `dev/e2e_phase4a.mjs` (real browser: typed calculation, LENGTHEN and CHAMFER from the ribbon by mouse, CHAMFER P + Ctrl+Z, Calculator) | 6 / 6 pass |
| `dev/e2e_command_sweep.mjs` (real browser, real keyboard: 66 commands by full name, fresh page each) | 66 / 66 pass (ZOOM, PAN, REGEN only show that they run: their effect is not visible to the test, and they are not counted as browser evidence) |
| Earlier browser suites re-run on this branch | e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5: all pass |

Changed expectation: `parseLength("2+2")` used to be refused. Since the calculator (spec §15) it gives 4. Code (`alert(1)`)
and invalid input are still refused.

## 15. DXF import and export (added 2026-12-01)

| Suite | Result |
|---|---|
| `tests/studio_dxf.test.mjs`: hand-written DXF, round trips (mm, inches), file structure, the 4 real drawings DWG → DXF → Studio | 9 / 9 pass |
| All node tests | 281: 276 pass, 5 TODO, 0 fail |
| `dev/e2e_dxf.mjs` (real browser: export by File menu in inches, the downloaded file read back, imported on the home page, saved and checked) | 11 / 11 pass |
| `dev/e2e_command_sweep.mjs` (now including DXFIN and DXFOUT) | 68 / 68 pass |
| `dev/e2e_dwg_import.mjs`, each of the 4 real drawings (file chooser now accepts .dwg and .dxf) | 11 / 11 pass each |
| Earlier browser suites | e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6: all pass |

Not verified: an exported DXF opened in AutoCAD itself. No AutoCAD is available here, and the open-source checker could not be
installed. See DXF_COMPATIBILITY_REPORT.md, "Not verified yet".

## 16. Paper layouts and vector PDF (added 2026-12-01)

| Suite | Result |
|---|---|
| `tests/studio_plot.test.mjs`: 1:50 / 1:100 / 1:20 / imperial measurements read back from the PDF, curve accuracy, text, line weights, layers, clipping, title block, pdf-lib reading 2-page files, file structure, PdfCanvas rules, scales, layout checks, the LAYOUT command and undo, the 4 real drawings plotted on A1 | 15 / 15 pass |
| `tests/studio_command_sweep.test.mjs` (now with LAYOUT, MVIEW, PLOT, PUBLISH, PAGESETUP) | 74 / 74 pass |
| All node tests | 301: 296 pass, 5 TODO, 0 fail |
| `dev/e2e_layout.mjs` (real browser: + tab, sheet on screen, page setup, title, mouse move / Ctrl+pan of a viewport, MVIEW by two clicks, Ctrl+P and the downloaded PDF **measured 100.0000 mm for 5000 mm at 1:50**, pdf-lib, PUBLISH 2 pages, undo / redo, close and reopen, model plot fit to paper measured 390.000 mm) | 24 / 24 pass |
| `dev/e2e_command_sweep.mjs` | 73 / 73 pass (now with the 5 layout and plot commands) |
| Earlier browser suites re-run on this branch | e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, dxf 11: all pass |
| Downloaded PDF opened in Microsoft Edge's PDF viewer (separate renderer) | Looked at: drawn correctly (by eye, not automated) |

Not verified: a printed sheet measured with a scale rule (needs a printer and someone to measure).

## 17. Faithful DWG import: notes, curved leaders, file hatch patterns, dimension numbers (added 2026-12-01)

| Suite | Result |
|---|---|
| `tests/studio_dwg_fidelity.test.mjs`: stacked fractions in text, dimension number formats (decimal / fractions / feet-inches, half-up rounding), live dimensions keep the format when edited, hatch patterns kept from the file with their origin, AutoCAD block rules (layer 0 and ByBlock parts), curved leaders through DXF, the real drawings (LEADER 25 and MULTILEADER 17 read bit-exact; blocks kept; formats reproduce every dimension; no ANSI31 stand-in; notes count equals the file's non-empty multileader notes; curved leaders stay curved), DXF round trip in mm and inches (dot / tick ends, texts, pattern definitions) | 9 / 9 pass |
| `tests/studio_dwg.test.mjs` (synthetic DWG rewritten for kept blocks) | 11 / 11 pass |
| All node tests | 310: 305 pass, 5 TODO, 0 fail |
| `dev/e2e_dwg_import.mjs` on the 4 sample drawings (real browser) | 11 / 11 each, all 4 pass |
| Earlier browser suites re-run on this branch | e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, dxf 11, command_sweep 73, layout 24: all pass |
| Lint, production build | Clean / builds |
| The view in the Owner's reference video, plotted from the Studio | Looked at by eye (not automated): curved leaders with their notes, herringbone arch, dimensions `26 1/2"`, `21"`, `38"`, `88"` as AutoCAD prints them |

Old import (main) against the new one on the 4 samples: geometry totals within 1–2 %; dimension numbers identical to AutoCAD's on 297/297, 467/467 and 378/378 dimensions (samples 2–4).

Not verified: the exported DXF opened in AutoCAD itself (needs AutoCAD).

## 18. Office standard: office layers, office dimension style, stacked fractions, dashed dimension lines (added 2026-12-01)

| Suite | Result |
|---|---|
| `tests/studio_office_standard.test.mjs`: the office layers and dimension style as read from the drawings; a new office drawing (validates, inches, style copied not shared); DIMLINEAR in an office drawing (layer dim whatever layer is current, 81 1/2", dashed 0.13 mm, dots, lines before end marks); end marks solid for arrows / ticks / radius / angle; stacked-fraction runs; stacked drawing (sizes, bar, centring, context left unchanged); PDF (6 / 3 mm dash, 0.13 mm line, text pieces 81 · 1 · 2 · "); Office standard on an existing drawing (no doubled layers, restyle, one undo); DXF out and back (`81\S1/2;"`, DASHED 0.13 mm block lines); sample 3's style comes in equal to the office standard | 10 / 10 pass |
| All node tests | 320: 315 pass, 5 TODO, 0 fail |
| `dev/e2e_office.mjs` (real browser: Add office layers + undo, Use office standard, DIMLINEAR after it, the ½ drawn stacked (what is drawn is recorded), the dimension line's red pixels broken into 35 dashes, feet-inches preview `6'-9 1/2"` and save, new drawing on the office standard from the home page with inch input) | 21 / 21 pass |
| Earlier browser suites re-run on this branch | dwg_import samples 1–4 11/11 each, e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, dxf 11, layout 24: all pass |
| `dev/e2e_command_sweep.mjs` | First run inside the full batch: stopped at GCPARALLEL ("still waiting: Select second line", 38 passed, 2 failed). Re-run alone, unchanged code: 73 / 73 pass. Recorded as a timing failure of that run, not fixed |
| Lint, production build | Clean / builds |
| Screen and PDF looked at by eye | Dashed red lines, solid dots, `81½"` stacked; the PDF opened in Edge's viewer matches the screen |

## 19. Text styles and fonts (added 2026-12-01)

| Suite | Result |
|---|---|
| `tests/studio_text_styles.test.mjs`: STYLE extended data (bytes from the drawings), family from file names / flags / SHX, weight-width split, font resolution (installed / split / missing → substitute / SHX), style list repair, rename following texts, notes, dimensions, block contents and settings (one undo) and the refusals, TEXT Style option and fixed height, MTEXT / ATTDEF, office drawing styles, font file reading and the licence flag, PDF without a browser (Helvetica / Times-Bold / reported), PDF with Candara embedded (pdf-lib reads it) and width-matched Helvetica, DXF out and back, sample 3's styles and which objects use them | 13 / 13 pass |
| All node tests | 334: 329 pass, 5 TODO, 0 fail |
| `dev/e2e_textstyle.mjs` (real browser: ST dialog, three styles, Bahnschrift SemiLight Condensed found as Bahnschrift 350 condensed, SSParis listed as missing, TEXT with Style option, the canvas font of each drawn text, Properties on three texts (*VARIES*), undo, rename, Plot to PDF with the laptop's fonts: Candara embedded, report lists Bahnschrift and SSParis, pdf-lib reads the file) | 16 / 16 pass |
| Earlier browser suites re-run on this branch | dwg_import samples 1–4 11/11 each, e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, dxf 11, layout 24, office 21, command sweep 74 (now with STYLE): all pass |
| Lint, production build | Clean / builds |
| Looked at by eye | Screen: the note in the same narrow face as the video's notes; KITCHEN in Candara; 276 in Arial (SSParis missing). PDF in Edge's viewer: Candara embedded, the note in Helvetica at the condensed width |

Not verified: the fonts on the office PCs (whether SSParis and Humanst521 Lt BT are installed there).

## 20. Keyboard shortcuts (§6) (added 2026-12-02)

| Suite | Result |
|---|---|
| `tests/studio_shortcuts.test.mjs`: chords from events (Cmd = Ctrl, Shift+digit, Option+letter, AltGr characters = typing), typed chords, the §6 defaults (34 keys, no conflicts, every browser-kept key has a substitute, every working action runs a real command / preference / screen action), decisions by place (drawing, empty / filled command line, field, dialog), assigning (typing / fixed / browser-kept keys refused, conflict needs Replace, 4 keys at most, remove, reset one / all), profiles, stored data cleaned, search, ortho / polar exclusive, CUTCLIP / COPYBASE / PASTEBLOCK (nested block and attribute kept; one undo), empty clipboard, new host commands and aliases | 14 / 14 pass |
| All node tests | 358: 353 pass, 5 TODO, 0 fail |
| `dev/e2e_shortcuts.mjs` (real key events in headless Edge): F8 / F10 exclusive, F11 and Alt+F11, F3, F12 and Ctrl+2 explain, Ctrl+8 CAL, Ctrl+O, Ctrl+P; typing and AltGr "@" reach the command line; Shift held = orthogonal segment, released = slanted; Up recalls a command from over the drawing; Ctrl+A, Ctrl+X, Ctrl+Z, Ctrl+Shift+C, Ctrl+Shift+V (A$C block at 5000,5000); Ctrl+V with text in the command line leaves the drawing alone; Ctrl+S from a Properties field saves; Ctrl+0, Ctrl+1, Ctrl+9 (typing into the floating line draws a circle), F2, F1 on CIRCLE; Ctrl+Shift+S, Ctrl+F6 / Ctrl+Shift+F6 / Ctrl+Tab between tabs, Alt+N; the editor (Ctrl+T refused, Ctrl+S conflict, Esc cancels only the recording, Alt+P added and works, kept after a reload, Reset all); reference search; Edit menu keys | 56 / 56 pass |
| Command sweep with the 10 new scenarios (CUTCLIP, COPYBASE, PASTEBLOCK, CLEANSCREENON / OFF, PROPERTIES, COMMANDLINEHIDE / COMMANDLINE, TEXTSCR, CUI) | 84 / 84 pass |
| Earlier browser suites re-run on this branch | dwg_import samples 1–4 11/11 each, e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, dxf 11, layout 24, office 21, textstyle 16: all pass |
| Lint, production build | Clean (the 9 old warnings outside the Studio, as on main) / builds |
| Looked at by eye | Clean screen (no ribbon or side panel; the drawing fills the space); the floating command line with suggestions while hidden; the Keyboard shortcuts editor |

Not verified: which keys the browser keeps when a person presses them (the test's keys reach the page directly, so the list comes
from Chromium's reserved keys); Firefox and Safari; full-screen behaviour of F11.

## 21. System variables (§24) (added 2026-12-02)

| Suite | Result |
|---|---|
| `tests/studio_sysvars.test.mjs`: the registry holds exactly the 55 §24 names in their groups, each typed, scoped and explained (35 working, 19 fixed, 1 read only); every default matches a new drawing; OSMODE codes and names (4133 refused by name with "use 37"; +16384 = snap off); AUTOSNAP 63 / 24 refused, 59 / 51; on / off and pixel variables with their ranges; POLARANG any angle; drawing variables one undo step, unchanged value no step; SNAPUNIT x,y; LUNITS / LUPREC (decimal places or fraction) / AUPREC; fixed and read-only refusals with reasons; CLAYER / CECOLOR / CELTYPE / CELWEIGHT on new lines, copies keep theirs, BYLAYER clears, BYBLOCK refused; DIMSCALE × DIMTXT / DIMASZ / DIMEXE / DIMEXO (extension line from 31.25 to 562.5); DIMLFAC, DIMDEC, DIMZIN, DIMRND, DIMASSOC; feet-inch DIMDEC / DIMZIN; the units-following format writes exactly what dimensions wrote before (mm, cm, m, in, ft, feet-inches); TEXTSIZE in TEXT / MTEXT and undone with the text; SAVETIME; INSBASE to DXF and back; DIMLFAC text in DXF; read-only revision; SETVAR prompts, ? with wildcards, refused value asks again; typing a name; DIMSTYLE stays the command | 21 / 21 pass |
| All node tests | 381: 376 pass, 5 TODO, 0 fail |
| `dev/e2e_sysvars.mjs` (headless Edge, real keys and mouse): typed OSMODE, refusal and retry, the snap dialog agrees; AUTOSNAP / ORTHOMODE / OSMODE in the status bar; GRIDUNIT saved and undone; a new line takes WALL / red / dashed / 0.3 and the ribbon shows WALL; TEXTSIZE in TEXT; DIMSCALE × DIMTXT = 125; PICKBOX 2 misses and 8 catches a click 5 px off a line; GRIPSIZE 9 draws a bigger grip (pixel check); GRIPS 0 draws none and a drag does not edit; SETVAR ? DIM*; LTSCALE refused; Tools › System variables (55 rows, search, edit GRIDUNIT, refused LUPREC explained, fixed rows have no input, PICKBOX edited); saved drawing holds the settings; after a reload PICKBOX and the snaps are still set | 30 / 30 pass |
| Command sweep with SETVAR and SYSVDLG | 86 / 86 pass |
| Earlier browser suites re-run on this branch | dwg_import samples 1–4 11/11 each, e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, dxf 11, layout 24, office 21, textstyle 16, shortcuts 56: all pass |
| Lint, production build | No errors (10 warnings, none in the Studio) / builds |
| Looked at by eye | The System variables dialog (groups, values, kept by, refusal reasons); grips at GRIPSIZE 9 |

Not verified: the test server keeps drawings in memory, so the drawing settings were checked in the saved copy, not after a reload
from a real server (the save path itself is the one every other setting uses).

## 22. Draw commands, second set (added 2026-12-02)

| Suite | Result |
|---|---|
| `tests/studio_draw_more.test.mjs`: point object, node snap, PDMODE glyphs; construction lines (unit direction, never inside a window, out of the extents, exact crossings, rotation); TRIM of XLINE / RAY into rays and a line, OFFSET; wipeout area and picking; donut ring geometry, width in the bounding box and picking; curve walker (line, circle, polyline with a half circle); DIVIDE (circle → 4 points from 0°, one undo step, aligned block); MEASURE (from the picked end, along an arc); XLINE Hor / Ver / Ang / Bisect / Offset and RAY; DONUT defaults; REVCLOUD polygonal and object (circle replaced, undo brings it back, 20000-arc limit, freehand refused); BOUNDARY with an island (circle within 0.1 mm); WIPEOUT corners / polyline / frames; DRAWORDER, TEXTTOFRONT, `L`; reorder; DXF out and in (points, XLINE, RAY, donut width, $PDMODE / $PDSIZE, wipeout as white hatch reported); DXF WIPEOUT clip boundaries (polygon and rectangle); LWPOLYLINE widths; PDF (white wipeout fill, construction line cut to the viewport, × point arms of 2 mm at 1:50) | 19 / 19 pass |
| Earlier node tests changed by this batch | DXF / DWG import now import points and XLINEs instead of skipping them; OSMODE default 127 (node on) |
| All node tests | 411: 406 pass, 5 TODO, 0 fail |
| `dev/e2e_draw2.mjs` (headless Edge, real mouse): POINT by click, × at PDMODE 3 (pixels), node snap gives the exact point, click-select a point; DIVIDE / MEASURE on a clicked line; XLINE across the view, ZOOM E ignores it, TRIM between two lines → two rays and the middle gone; DONUT band dark, hole light; WIPEOUT hides a line, frame on / off, TEXTTOFRONT, DRAWORDER Back; REVCLOUD, BOUNDARY by clicking; Draw menu, ribbon Point; donut Width 100 in Properties, set to 0 there | 23 / 23 pass |
| Command sweep with 11 new scenarios (POINT, DIVIDE, MEASURE, XLINE, RAY, DONUT, REVCLOUD, BOUNDARY, WIPEOUT, DRAWORDER, TEXTTOFRONT) | 97 / 97 pass (node and browser) |
| Earlier browser suites re-run on this branch | dwg_import samples 1–4 11/11 each, e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, sysvars 30: all pass |
| Lint, production build | No errors (10 warnings, none in the Studio) / builds |
| Looked at by eye | Point style ×, donut, construction line across the view, wipeout with text in front |

Not verified: a wipeout from a real AutoCAD-saved DXF (the clip-boundary conversion follows the DXF reference's pixel convention and
is tested on hand-made files only); opening an exported DXF with points / XLINEs / wide polylines in AutoCAD.

## 23. Editing commands, second set (added 2026-12-02)

| Suite | Result |
|---|---|
| `tests/studio_edit_more.test.mjs`: GROUP named / unnamed, names checked (case, characters), one undo step; group selection (L brings the group; PICKSTYLE 0 picks one; 2 refused); erased members drop out and come back with undo; a stored drawing with stale members repaired; COPY of a whole group makes an unnamed group, of one member none; UNGROUP by name and by pre-selection, GROUPEDIT Add / Remove / Rename (removing all deletes the group); DXF out (GROUP objects, ACAD_GROUP names, member reactors, description) and back in; matchProps rules for text / dimension / hatch / polyline; MATCHPROP picks, Settings, undo per pick; ALIGN one pair, two pairs (exact quarter turn), with scale; REVERSE of a polyline with arcs (same curve), a spline (knots mirrored), skipped objects counted; PEDIT convert line / arc (same id, colour, shape), Close refused for two straight points, Width, Undo of width and conversion, PEDITACCEPT; Fit of a square = its circumscribed circle exactly (8 vertices on the circle, 45° arcs, area πr²), smooth at every joint of an open curve, Decurve after MOVE restores the moved corners, after a grip edit only straightens; Spline (quadratic middle = ¼P0 + ½P1 + ¼P2, closed cubic knot point = (P0 + 4P1 + P2)/6), Close / Open curve the frame again; Join (line + arc into the polyline; Multiple with fuzz 10 bridges a 5 mm gap, fuzz 1 does not); Edit vertex Next / Previous / Insert / Move / Straighten / Break (open into two; closed opened at a vertex); OVERKILL duplicates (reversed line, reversed + rotated closed polyline; colour respected unless ignored; tolerance), lines (contained, partial, end to end on request, sloped), arcs (merge, full turn → circle, arc on a circle), polyline vertices; one undo step; Enter ends a selection without a screen | 18 / 18 pass |
| Earlier tests changed by this batch | `studio_sysvars`: 40 working variables and the two new ones listed; `e2e_sysvars`: 60 variables in the dialog |
| All node tests | 437: 432 pass, 5 TODO, 0 fail |
| `dev/e2e_edit2.mjs` (headless Edge, real mouse and keys): GROUP by typed name and two clicks; a click on one member selects both (Properties "2 objects"); Delete erases both; Ctrl+Z brings both back still grouped; Ctrl+Shift+A switches group selection off (history and preference) and a click then picks one; a window around one member picks the group; MATCHPROP by two clicks (colour copied, drawn red); ALIGN with endpoint snaps (exact 500,1800); PEDIT Fit on a clicked diamond (pixels on the circle at 45°), Decurve (pixels gone), Width 40 saved; OVERKILL by a window drag (one line 2000 → 3800, history); REVERSE of a pre-selected line; the Home ribbon fits 1600 px (no group overlaps, no tool outside its group, no scroll); Modify menu items; ribbon Match props and Ungroup | 21 / 21 pass |
| Command sweep with 8 new scenarios (GROUP, UNGROUP, GROUPEDIT, MATCHPROP, ALIGN, REVERSE, OVERKILL, PEDIT) | 105 / 105 pass (node and browser) |
| Earlier browser suites re-run on this branch | dwg_import samples 1–4 11/11 each, e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, sysvars 30, draw2 23: all pass |
| Lint, production build | No errors (10 warnings, none in the Studio) / builds |
| Looked at by eye | Group selected (both members with grips, Properties "2 objects"), the fitted diamond (a circle through its corners), the wide diamond after Decurve, the Home ribbon at 1600 px |

Found and fixed while testing: ALIGN and REVERSE left their objects selected, so the next command (PEDIT) took them as its
pre-selection; PEDIT left its object selected when it ended because nothing was a polyline any more; the ribbon's groups
squeezed into each other when the Home tab was wider than the window (labels overlapped; the "Rev cloud" / "Move" overlap
dated from the previous batch).

Not verified: an exported DXF with groups opened in AutoCAD; Ctrl+Shift+A in a normal (not headless) Chrome or Edge window,
where the browser may keep the key for its tab search.

## 24. Tables and regions (added 2026-12-02)

| Suite | Result |
|---|---|
| `tests/studio_table_region.test.mjs`: a new table (title merged across, header, least row heights, A1 … AA names, invalid tables refused); layout and drawing (9 border lines for a 3 × 4 table with a title, none inside the merge; title text 1.4 × in the middle; data text top-centre with the cell margin; a long text wraps and only its row grows); cells under a point, grips (column width, row height, move), picking inside a cell, move / turn / scale / mirror (stays readable, covers the mirrored area); edits (rows and columns in and out with merges following, title kept across, insert above the title refused, merge growing to take in cut ranges with texts joined, unmerge, alignment, sizes, text height); TABLE (typed cells in reading order, `\P` line breaks, `.` stops, one undo step for table and text, Esc keeps it, settings remembered, bad counts refused); TABLEDIT (Text, Empty, Align, Row Above / Below, Delete Row, Column Left / Right, Delete Column, Merge, Unmerge, Width, Height — 11 undo steps); DXF out (lines and texts back in), PDF (every border line and the text), EXPLODE, a hatch in a cell; joining undo steps; region loops (turned counter-clockwise, repeated points, circle, ellipse, bow tie found); 11 combine cases (overlap, shared edge → 4 corners, touching corners → 2 loops, apart, hole, notch, same shape, L shape → 6 corners, 3 × 3 grid → one square, turned squares); arcs fitted back (two circles: 2 arcs of 240°, radius kept, area exact to 0.001 mm², crossing point; a ring; a slot → 2 sides + 2 half circles); region object (area, perimeter, edge picking, mirror keeps orientation, EXPLODE into lines / arcs); REGION (rectangle, circle, three lines → regions; a bow tie refused; one undo step); UNION / SUBTRACT / INTERSECT commands (non-regions left out, the subtracted region used up, an empty intersection deletes both); BOUNDARY Object type Region; HATCH Select of a region with a hole; DXF out as polylines; PDF curves; a closed two-vertex polyline with arcs drawn whole and imported whole from DXF | 16 / 16 pass |
| All node tests | 459: 454 pass, 5 TODO, 0 fail |
| `dev/e2e_table_region.mjs` (headless Edge, real mouse and keys): Annotate ribbon fits and its Table button; TABLE with typed cells; title and borders drawn (pixels); a click in an empty cell selects the table (Properties: Table, 4 rows with title and header, 3 columns); dragging column A's grip (1000 → 1300 mm); TABLEDIT by clicking (Enter = Text, Row Below); REGION by a window; UNION by two clicks (one region, the arc inside the rectangle gone from the screen, area in the history); SUBTRACT by clicks (a hole); HATCH Select on the region (area less the hole, within 0.5 %); Draw and Modify menus; 3D Modeling ribbon fits, its Intersect button | 18 / 18 pass |
| Command sweep with 6 new scenarios (TABLE, TABLEDIT, REGION, UNION, SUBTRACT, INTERSECT) | 111 / 111 pass (node and browser) |
| Earlier browser suites re-run on this branch | dwg_import samples 1–4 11/11 each, e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, sysvars 30, draw2 23, edit2 21: all pass |
| Lint, production build | No errors (10 warnings, none in the Studio) / builds |
| Looked at by eye | The schedule table (merged title, typed cells, a widened column, a wrapped cell), the rectangle-and-circle region with a round hole, hatched |

Found and fixed while testing: a closed polyline with only two vertices (a circle stored as two half arcs, AutoCAD's donut, a
polyline closed by PEDIT after converting an arc) drew and measured only its first segment, and DXF import dropped its
second half; arcs of one circle came back as several arcs after a union when the circle's centre printed as "-0.000000".

Not verified: tables and regions exported to DXF opened in AutoCAD (written as lines / text and closed polylines).

## 25. Selection (added 2026-12-02)

| Suite | Result |
|---|---|
| `tests/studio_select.test.mjs`: WPolygon / CPolygon on a U-shaped polygon (a line and an arc leaving through the notch are not inside; a circle round the polygon is not touched; a solid hatch round it is; text by its box; construction lines never inside; a line on a side counts as inside); a polygon whose sides would cross refused; Fence (the missing half of an arc, a fence inside a circle, a point exactly on it, a fence of several segments, over a filled area); over a drawing (the polygon is not its bounding box; locked and hidden layers left out); F, WP, CP, W, C typed (points, then back at Select objects; too few points; Undo inside a fence); Previous (from the last command, from a pre-selection, erased objects drop out, none yet); ALL, L, Remove / Add (prompt "Remove objects"), duplicates, Undo, ?, unknown words, SIngle, Group by name, a fence bringing a group (PICKSTYLE 1 and 0); SELECT and screen picks (add, Shift removes); MOVE ends with nothing selected; SELECTSIMILAR (circles by layer, text vs MText, linear vs aligned dimensions, block names, SELECTSIMILARMODE 2 / 0 / 131, SEttings, 300 refused); quickSelect (lengths in cm with = <> > <, a typed unit, diameter, angles 0 = 360, layer / colour / lineweight choices, wildcards, MText separate, types with counts, an open polyline's area never matches, Exclude, Append, from the current selection, Select all, 5 errors); AutoCAD wildcards (# @ . [..] [~..] ~ ` commas ?) | 10 / 10 pass |
| All node tests | 472: 467 pass, 5 TODO, 0 fail |
| `dev/e2e_select.mjs` (headless Edge, real mouse and keys): Fence by two clicks (its rubber band on the overlay, "1 found, 1 total", back at Select objects, Enter erases only the line it crossed); WPolygon by five clicks round a circle (SELECT leaves it selected: Properties Circle); CPolygon by clicks (the upper circle and the right wall, not the lower circle); MOVE by a window then ERASE P; ALL (8 found, the prompt stays) then Shift+click removes one; a typed crossing C; right-click menu Select similar (both circles); the Home ribbon fits with the new tools; Quick select from the ribbon (types with counts, operators for Radius, Radius = 300 selects both circles, Delete erases them); Quick select from the Edit menu (operators for Layer; Text contents KIT*); the Edit menu items; ? at Select objects | 28 / 28 pass |
| Command sweep with 3 new scenarios (SELECT with a fence, SELECTSIMILAR, QSELECT) and an Enter after every ALL / L | 114 / 114 pass (node and browser) |
| Earlier browser suites re-run on this branch (after the ALL / L change and MOVE … MIRROR ending with nothing selected) | dwg_import samples 1–4 11/11 each, e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, sysvars 30, draw2 23, edit2 21, table_region 18: all pass |
| Lint, production build | No errors (10 warnings, none in the Studio) / builds |
| Looked at by eye | The fence and WPolygon rubber bands while clicking; the Quick select dialog |

Changed on purpose (tests updated): ALL and L at "Select objects" add and keep asking until Enter (as AutoCAD); MOVE, COPY,
ROTATE, SCALE and MIRROR end with nothing selected (as AutoCAD). One browser check counted 60 system variables; it now
counts 61 (SELECTSIMILARMODE).

Not verified: lasso and selection cycling are not built; Quick select was tried in Edge only.

## 26. Editing text in place (added 2026-12-02)

| Suite | Result |
|---|---|
| `tests/studio_textedit.test.mjs`: what is edited on each object (text, MText, a dimension's measurement or its stored override, a leader note, a table cell; a circle refused); new text (single-line text keeps one line), emptied text deleted, the Text Editor settings (height, justification MC, box width, width factor 1 = none stored, style Standard), 3 errors, 10000-character limit; dimension text `<> MAX` drawn as 1200 MAX, R300 TYP on a radius, empty / `<>` / the measurement remove the override; table cells (the cell under the point, Tab order skipping a merged title, Shift+Tab, past the last cell, outside every cell); TEXTEDIT from a double-click (one object, one undo step "Edit text", Esc / Enter with nothing typed leave it, emptied text deleted with a message); TEXTEDIT typed (two objects one after another, `\P` makes a new line, U takes back the last edit, nothing to pick there, Enter ends); a table with Tab to the next cell inside the same command; a locked layer refused; ED and DDEDIT resolve to TEXTEDIT | 7 / 7 pass |
| All node tests | 480: 475 pass, 5 TODO, 0 fail |
| `dev/e2e_textedit.mjs` (headless Edge, real double-clicks and keys): single-line text opens in place with the whole text selected, at its size on screen; typing over it and Enter keeps it; one Ctrl+Z gives it back; Esc leaves it; a click outside keeps it; MText opens the Text Editor tab (with Width factor and Justification), height 150, justification MC, a ° from Insert at the cursor, Enter a new line, Ctrl+Enter keeps it, the tab goes; a dimension shows its measurement selected, `<> MAX` stored; a table cell, Tab to the next, a click outside keeps both (Oak / Teak); a double-click on a line selects it and Properties shows Line; a leader shows its note and the tab with Height only (no Width factor or Justification), Ctrl+Enter keeps the new note; ED typed keeps asking for objects until Enter | 23 / 23 pass |
| Command sweep with 1 new scenario (TEXTEDIT typed) | 115 / 115 pass (node and browser) |
| Earlier browser suites re-run on this branch | dwg_import samples 1–4 11/11 each, e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, sysvars 30, draw2 23, edit2 21, table_region 18, select 28: all pass |
| Lint, production build | No errors (9 warnings, none in the Studio) / builds |
| Looked at by eye | Single-line text edited in place over the drawing; MText with the Text Editor tab |

The full browser run was made before the last change (the Width factor field hidden for leader notes); after it,
e2e_textedit (23/23) and all node tests were run again.

Not verified: character formatting is not built; the editor was tried in Edge only.

## 27. Dimension Style Manager, part 1 (added 2026-12-02)

| Suite | Result |
|---|---|
| `tests/studio_dimstyles.test.mjs`: Primary Units formats (engineering 6'-9.50", 0 inches dropped, leading zero, comma separator, scientific 2.07E+03 and 5.0E-02, suffix, a prefix replacing R); angular units (degrees-minutes-seconds at 4 precisions, gradians, radians, trailing zeros, on an angular dimension); the 20 arrowheads (closed filled 1/3 as wide as long and filled, dot radius 0.2 × size, blanks, boxes, integral, none, tick 45°, first and second different); older dimensions unchanged and dv {} the AutoCAD defaults; fit (best fit, arrows first, text first, both, DIMTIX, DIMTOFL, DIMSOXD, ticks never outside, DIMTMOVE with and without leader); text (centred breaks the line, below, outside on either side, at / over extension lines, horizontal on a vertical dimension, right-to-left, gap, frame, fill, text colour); lines (suppress, DIMDLE only with ticks, fixed-length extension lines, per-part colour / linetype / lineweight); centre marks (mark, line, none inside the circle); text placed by hand and the text grip; scaling the dimension's variables; bad variables refused; older drawings get Standard from their settings; style names; New, Set Current, Modify (dimensions follow, their own changes stay, Standard untouched, one undo), Override (new dimensions take it, the saved style does not, kept on top of a Modify), Save to current style; Rename (the current style too), Delete rules, Styles in use, Compare, Properties' Dim style; -DIMSTYLE Save / ? / STatus / Variables / Apply / Restore by name and by picking; the DIMSTYLE variable; DIMUPT; EXPLODE keeps colours and fills; DXF: every style in the DIMSTYLE table (DIMPOST, DIMTAD, DIMJUST, DIMSD1, DIMCLRD), $DIMSTYLE, out and back with styles, current style, 9 arrowhead kinds and a suffix | 14 / 14 pass |
| All node tests | 495: 490 pass, 5 TODO, 0 fail |
| `dev/e2e_dimstylemgr.mjs` (headless Edge, real clicks and keys): D opens the manager (Standard current, a preview with ink); New… (Copy of Standard), name ARCH, Continue; Lines colour red, Symbols first arrowhead = tick sets the second, Text height 150 / centred / frame, Fit over the line with leader, Primary Units decimal 0.0 mm suffix; the preview turns red; Alternate Units says not built yet; OK saves every setting; Set Current; DIMLINEAR then takes ARCH (name, ticks, 150, red, centred, frame) and is drawn red on screen; the Annotate drop-down shows ARCH, the ribbon fits, choosing Standard makes it current; Modify… then Esc closes only that dialog; Modify text 200: the ARCH dimension follows, the Standard one does not; Override… suppress extension line 1: <style overrides> under ARCH with its description, the saved style unchanged; Compare ARCH with Standard (11 differences, DIMBLK1 / DIMTXT / DIMCLRD); right-click <style overrides> › Save to current style; Delete Standard refused; Rename ARCH → ARCH-50 (style, current setting and dimension follow); Properties of two dimensions shows *VARIES*, choosing ARCH-50 restyles both; one Ctrl+Z; -DIMSTYLE Restore and ?; DIMSTYLE typed opens the manager | 31 / 31 pass |
| `dev/e2e_dimstyle.mjs` and `dev/e2e_office.mjs`, moved from the old one-page dialog to the manager (Modify › Text / Symbols; Use office standard in the manager; Primary Units › Architectural with the preview redrawn in feet-inches) | 7 / 7 and 21 / 21 pass |
| Command sweep with 1 new scenario (-DIMSTYLE Save) | 116 / 116 pass (node and browser) |
| Earlier browser suites re-run on this branch | dwg_import samples 1–4 11/11 each, e2e_studio 26, phase3 8, phase3b 9, phase3c 7, phase3d 5, phase4a 6, dxf 11, layout 24, textstyle 16, shortcuts 56, sysvars 30, draw2 23, edit2 21, table_region 18, select 28, textedit 23: all pass |
| Lint, production build | No errors (9 warnings, none in the Studio) / builds |
| Looked at by eye | The manager, the New Dimension Style tabs (Lines, Fit, Primary Units) with the live preview. Two things fixed after looking: ticks were moved outside like arrowheads (AutoCAD never does), and the List row overlapped the Description label |

Changed on purpose (tests updated): the default arrowhead is now AutoCAD's closed filled triangle (three strokes and a
fill; it was an open V of two strokes); new dimensions carry `dv` (the style rules); the old one-page Dimension style dialog
is replaced by the Dimension Style Manager (e2e_dimstyle and e2e_office drive it now).

The disk filled during the first full browser run: every browser test left its temporary Edge profile in the temp folder
(360 of them, 17.7 GB). text style and selection crashed and the suites after them did not run. With the Owner's OK the
profiles were deleted, every browser test now removes its own (`dev/edgeProfile.mjs`), and those suites were run again
(results above).

Not verified: Alternate Units and Tolerances are not built (part 2); AutoCAD's own dot and tick sizes are to be checked
(DIMENSION_STYLES.md); a DXF with the new DIMSTYLE table has not been opened in AutoCAD yet; the dialogs were tried in Edge
only.

## 28. Dimension Style Manager, part 2: Alternate Units and Tolerances (added 2026-12-02)

| Suite | Result |
|---|---|
| `tests/studio_dimtol.test.mjs`: deviation, symmetrical, limits; negative lower value with a plus, zero without a sign; precision; DIMTZIN zeros; tolerance after the suffix; feet-inch values with fraction tolerances; angular tolerances in degrees; alternate value after / below, rounding, prefix / suffix, fractions, mm beside inches, its tolerance; switched-off values kept; `<>` / `[]` / plain text; stack baselines by DIMTOLJ and DIMTFAC, how far a stack reaches, text above the line moved clear of it, two lines spaced to clear the line; the renderer's runs, separators and signs lined up; style cleaning, dimLook, Modify follows, Compare rows, a document keeps them; DIMZIN / DIMTZIN / DIMALTZ numbers; typed DIMTP / DIMTM / DIMTOL / DIMLIM / DIMTDEC / DIMTFAC / DIMALT / DIMALTF / DIMALTD; DXF DIMSTYLE groups (71 72 47 48 272 283 146 170 171 273 143, DIMPOST `<>\X`, DIMAPOST), the block's `{\H0.7x;\S+0.10^-0.05;}` and limits, out and back; a drawn tolerance without one in the style (as DWG) kept after the live value | 10 / 10 pass |
| All node tests | 505: 500 pass, 5 TODO, 0 fail |
| `dev/e2e_dimtol.mjs` (headless Edge, real clicks and keys): New style TOL; Tolerances tab greyed out at None; Deviation (precision from the value, upper 0.5, lower 0.2, height 0.7, bottom); the preview gets more ink; None and back keeps the values; Alternate Units off at first, ticked = 0.03937 and 2 decimals, below, a " suffix; alternate tolerance opens; OK saves it all; a dimension drawn in TOL writes 4000 +0.50/-0.20 over the line and [157.48" +0.02/-0.01] under it; Modify › Limits: 4000.50/3999.80 and the inch limits; Basic ticks the Text tab's frame, the dimension is framed, the style keeps the values off; Properties: Tolerance None / Alt Off, Symmetrical shows only the upper value, 0.3 gives ±0.30 and the alternate value with the style's settings; one Ctrl+Z; DIMTP / DIMTM / DIMTOL typed give ± on a new dimension and <style overrides> in the manager | 24 / 24 pass |
| Earlier browser suites on this branch | e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, command sweep 116, dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, draw2 23, edit2 21, table_region 18, select 28, textedit 23, dwg_import samples 1–4 11/11 each: all pass. sysvars and dimstylemgr failed 2 and 1 checks that counted the variables (11 → 20 DIM*, 61 → 70) and expected "not built yet" on the Alternate Units tab; updated, then 30 / 30 and 31 / 31 |
| Lint, production build | No errors (10 warnings, none in the Studio) / builds |
| Looked at by eye | The Tolerances and Alternate Units tabs with the preview; a dimension with deviation and the alternate value below; Properties. Fixed after looking: the alternate line's stack touched the dimension line (the two lines are now spaced to clear it) |

Changed on purpose: DIMZIN written for feet-inch styles (0 and 3 were swapped) and decimal styles (no feet part).

Not verified: an exported DXF with tolerances opened in AutoCAD; the AutoCAD behaviours listed under "To check" in
DIMENSION_STYLES.md; Edge only.

## 29. Text Style dialog and Layer Properties Manager (added 2026-12-02)

| Suite | Result |
|---|---|
| `tests/studio_layers.test.mjs`: AutoCAD's colour names and typed colours; objects per layer (blocks included); filters All / All Used / Invert, search with wildcards, sort by every column (0 first by name, reversed as a whole); New Layer copies the selected layer; Delete refuses 0, Defpoints, the current layer and layers with objects (the others go as one undo); Rename with AutoCAD's name rules; Set Current never a frozen layer; several layers changed at once (the current layer is skipped for Freeze); Freeze hides objects from drawing, selection and plot; DXF freeze flag and description (AcAecLayerStandard) out and back, APPID only when used; a file with layer 0 frozen | 9 / 9 pass |
| All node tests | 514: 509 pass, 5 TODO, 0 fail |
| `dev/e2e_dlgs.mjs` (headless Edge, real clicks and keys): Text Style: the list, All / in use, preview, Font Name, Font Style greyed for SHX, Height, Width Factor, Oblique; Apply; Close reads Cancel with changes; the save-changes prompt (Yes / No / Cancel) when leaving a changed style; New Text Style (style1); Set Current; F2 rename; Delete refused for Standard and a style in use. Layer palette: opens beside the drawing and stays open while a line is drawn; New Layer (Layer1, name ready, Enter), Set Current, search, All Used Layers, Invert filter, sort, Ctrl / Shift / Ctrl+A selection, a bulb clicked on a selected row switches every selected layer off (one Ctrl+Z), Freeze (refused for the current layer; ❄ in the ribbon), Select Color (index 1, typed 200,100,50), Select Linetype, Lineweight, Description, F2 rename, right-click menu, Delete with reasons, the status line | 46 / 46 pass |
| Earlier browser suites on this branch | e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, sysvars 30, draw2 23, edit2 21, table_region 18, select 28, textedit 23, dimstylemgr 31, dimtol 24, dwg_import samples 1–4 11/11 each: all pass. The command sweep failed LAYER and STYLE: its checks looked for the old dialogs (a modal, the old "Style font" box); pointed at the palette and the new dialog, then 116 / 116 (LAYER and STYLE re-run: 2 / 2) |
| Lint, production build | No errors (10 warnings, none in the Studio) / builds |
| Looked at by eye | Both dialogs and the colour, linetype and lineweight dialogs; the palette over the drawing while drawing. Fixed after looking: the Freeze sun and snowflake looked alike (now coloured emoji) |

Changed on purpose: a frozen layer from an AutoCAD file is now frozen (it was read as Off); e2e_studio, e2e_office and
e2e_textstyle use the new dialogs.

Not verified: an exported DXF with frozen layers and descriptions opened in AutoCAD; AutoCAD colour 30 (see
TEXT_STYLE_AND_LAYERS.md); Edge only.

## 30. The double-click editors (added 2026-12-02)

| Suite | Result |
|---|---|
| `tests/studio_dblclk.test.mjs`: a copy's attributes in drawing coordinates (insert at 5000,0, scale 2, 90°: ROOM at 4000,200, height 200, 90°); saved unchanged = nothing of its own; height 300 / 0° / width 0.8 / red stored as 150 / 270° in the block, drawn as 300 / 0°, the other copy untouched, scaling the copy scales the attribute, one undo; justification kept in place (AB, height 10: Middle center at 6.2,5, Top right at 12.4,10, turned 90°), the definition stays Left, the box drawn where it was; settings checked (bad height, alignment, colour, lineweight, key, tag); the matrix inverse; EATTEDIT by pick and by double-click, refused for a block without attributes; TEXTEDIT on an attribute definition opens its dialog, and a click picks one (it used to recurse without end); the Hatch Editor's rules (NET at 20 and 45°, scale 0 and unknown pattern refused, origins BL 100,200 / TR 1100,1200 / C 600,700 / a point / back to 0,0, an AutoCAD pattern kept until replaced, colour and layer, *VARIES*, Match Properties keeps the origin, Recreate one polyline per loop); -HATCHEDIT Properties (one undo), Origin TR, Boundary; HATCHSETORIGIN; HATCHTOBACK; Match Properties from the tab; HE picks and selects; DXF: the changed copy's ATTRIB has colour 1, height 300, width factor 0.8 and no rotation, and comes back with its own settings in the same place | 9 / 9 pass |
| All node tests | 528: 523 pass, 5 TODO, 0 fail (the command sweep has 5 new scenarios: EATTEDIT, HATCHEDIT, -HATCHEDIT, HATCHSETORIGIN, HATCHTOBACK) |
| `dev/e2e_dblclk.mjs` (headless Edge, real clicks and keys): double-click on a block with attributes opens the Enhanced Attribute Editor (Block ROOMTAG, Tag ROOM, two rows); KITCHEN typed, Enter goes to AREA; Text Options (Standard, Left, 100, 0°; greyed boxes); height 150, Middle center; Properties; red; Apply (the copy's own settings stored, the other copy and the block unchanged); Select block picks the other copy; a change not applied asks first; Cancel; one Ctrl+Z; double-click on an attribute definition opens Edit Attribute Definition, OK keeps C2; double-click on a hatch shows the Hatch Editor tab with the pattern lit and drawn swatches; every box can be clicked and the tab fits the ribbon; NET, scale 2, 45°, red, origin bottom-left; Home and back; Match Properties (BRICK, origin kept); Recreate; Send to Back; Close Hatch Editor; one Ctrl+Z; double-click on a polyline starts PEDIT, C closes it; a line opens Properties | 34 / 34 pass |
| Earlier browser suites on this branch | e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, command sweep 121 (the 5 new commands included), dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, sysvars 30, draw2 23, edit2 21, table_region 18, select 28, textedit 23, dimstylemgr 31, dimtol 24, dlgs 46, dwg_import samples 1–4 11/11 each: all pass |
| Lint, production build | No errors (10 warnings, none in the Studio) / builds |
| Looked at by eye | The Enhanced Attribute Editor and the Hatch Editor tab at 1600 × 1000. Fixed after looking: the Hatch Editor's groups had three and four rows of boxes and covered each other (the Angle box could not be clicked, so the typed angle went to the command line); now two rows per column, as the Text Editor tab, and the tab fits the window |

Changed on purpose: picking an attribute definition no longer crashes; an imported ATTRIB that AutoCAD moved stays
where AutoCAD put it (it went back to the definition's place).

Not verified: an exported DXF with a copy's own attribute settings opened in AutoCAD; Edge only.

## 31. Phase 7a: walls, doors, windows, rooms, columns, beams (added 2026-12-02)

| Suite | Result |
|---|---|
| `tests/studio_arch.test.mjs`: wall joins by hand (L mitred, T stopping at the face and breaking it, cross, 60°, straight on with no line between; a 230 mm box on centre lines 4000 × 3000 has a wall area of 14,000 × 230 mm²); justification Center / Left / Right; WALL, ROOM (3770 × 2770 = 10.44 m², perimeter 13,080), COLUMN, a room following its wall; doors and windows (net face area 4000 × 3000 − 900 × 2100 − 1200 × 1200 = 8,670,000 mm², door leaf 820 with 40 frames, fit checks, moving with the wall, sliding along it, erased with it); columns as islands (less 103,500 mm²), beams dashed, DXF as plain objects, EXPLODE, MIRROR swapping Left / Right; copies of a wall with its door rehosted (COPY, ARRAY, MIRROR, paste); a T plus a door in one half keeps the other half's outer face | 7 / 7 pass |
| All node tests | 542: 537 pass, 5 TODO, 0 fail (the command sweep has 7 new scenarios: WALL, DOOR, WINDOW, OPENING, ROOM, COLUMN, BEAM) |
| `dev/e2e_arch.mjs` (headless Edge, real clicks and keys): the Architecture tab (Wall, Door, Window, Opening, Room, Column, Beam, none greyed); a 6000 × 4000 box of walls and a cross wall, joined; on screen the outer and inner faces are drawn, the centre line and the corner's mitre are not, the T breaks the face; a door picked on the wall then the side (900 at 1500, opening in, hinged at the start jamb), the wall's faces stop at the jambs, leaf and swing drawn; a window (1200, sill 900) with its glass; ROOM LIVING 10.44 m² across the door's gap, in the history and drawn; a click selects a wall, Properties width 300 and the room follows (10.31 m²), one Ctrl+Z; the door selected and its grip dragged to 2200 along the wall; a column inside the room taken off its area; ERASE the cross wall, the room grows, Ctrl+Z; ERASE the bottom wall takes its door, Ctrl+Z brings both | 29 / 29 pass |
| Earlier browser suites on this branch | e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, command sweep 128 (the 7 new commands included), dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, sysvars 30, draw2 23, edit2 21, table_region 18, select 28, textedit 23, dimstylemgr 31, dimtol 24, dlgs 46, dblclk 34, dwg_import samples 1–4 11/11 each: all pass |
| Lint, production build | No errors (9 warnings, none in the new files) / builds |
| Looked at by eye | Walls, door, window, column and the LIVING label at 1600 × 1000: clean L and T joins, no line inside a wall, the door's swing, the window's glass. Fixed after looking in the browser: a wall with a T in its middle and a door in one half lost the other half's outer face (both halves were cut together and merged); each piece is now cut on its own, with a regression test |

Not verified: an exported DXF with walls opened in AutoCAD; the default sizes and m² / sq ft with the Owner; Edge only.

## 32. Phase 7b: curved walls, wall styles, materials (added 2026-12-02)

| Suite | Result |
|---|---|
| `tests/studio_arch2.test.mjs`: a half-circle wall (r 3000, 200 thick) closed by a straight wall, typed with WALL › Arc: bulge 1, length π × 3000, two arc faces and nothing else, corners at ±√(3100² − 100²), −100 and ±√(2900² − 100²), 100, all edge points on the face circles, drawn as two ARCs; ROOM inside = 2900² acos(100/2900) − 100 √(2900² − 100²) = 12,630,512 mm² (±400: the curve is worked with as pieces ≤ 0.05 mm off it), "12.63 m²"; flattened to radius 3750 the room's point is inside the wall, so it looks again from its last boundary's middle (segment of r 3650 cut 2350), one undo restores it and its point; the middle grip to 0,1500 gives bulge 0.5, a radius gives the same bulge, under half the chord refused, on the chord straight again; a T on the curve breaks the inner face, the joining wall's corners on the circle at x = ±100; a door at 45° (at = 3000 π / 4, opens inside, on the arc), faces end at the jambs ±0.15 rad on both faces, the wall in two pieces, a window drawn as arcs, the grip slides the door to 3000 π / 3; style Brick 230 plastered = 254, components at 127/115, 115/−115, −115/−127, lines to the mitre at 3885 and 4115, the other wall's line from 3885,115, brick hatch ANSI31 scale 20 of 4000 × 230, DXF has the HATCH; a style made 12 + 300 + 12 → wall 324 and components moved, one undo, rename followed, delete refused while used, unused deleted, errors (name clash, missing material, no components, zero, bad characters), Standard keeps the width; a material's hatch followed by its walls, renamed in both styles and the wall, delete refused / allowed, name clash, empty name, a plain wall's material renamed with it and delete refused; a mirror flips the components (cement plaster to the other face); the file keeps styles and materials, bad ones dropped; EXPLODE of a styled curved wall gives arcs and a hatch | 7 / 7 pass |
| All node tests | 551: 546 pass, 5 TODO, 0 fail (the command sweep has 2 new scenarios: WALLSTYLE, MATERIALS) |
| `dev/e2e_arch2.mjs` (headless Edge, real clicks and keys): the Architecture tab has Wall styles and Materials and fits; WALL › Arc asks for a mid point and an end point; a half circle and a straight wall, faces stored as arcs; on screen the outer face at 60° and 120°, the inner at 75°, no centre line, a clean join; ROOM APSE 12.63 m²; a click selects the curved wall, Properties Shape Curved, Radius 3000; Radius 3750 → bulge 0.5 and the room follows; one Ctrl+Z; the middle grip dragged to 0,1500 → bulge 0.5 (±0.01); a door at 45° (at 2356 ±25, opening in, on the arc), the outer face cut there, the jamb 450 round, the room still closed; WALL › Style ? lists the styles; two Brick 230 plastered walls (254, three components), the plaster lines and the brick hatch drawn, the lines meeting at the mitre; the Wall Styles dialog (six styles, components, layer drawing, use count), 300 typed → total 324, leaving asks, Apply → both walls 324, history line, Delete refused, one Ctrl+Z → 254; the Materials dialog: Brick ANSI31 / 20 / used by styles, ANSI37 / 10 → the walls follow, Delete refused; Properties: style, width from style, components, Flip, Standard keeps 254, a Material list | 43 / 43 pass |
| Earlier browser suites on this branch | e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, command sweep 130 (the 2 new commands included), dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, sysvars 30, draw2 23, edit2 21, table_region 18, select 28, textedit 23, dimstylemgr 31, dimtol 24, dlgs 46, dblclk 34, arch 29: all pass; dwg_import samples 1–4 11/11 each: all pass |
| Lint, production build | No errors (9 warnings, none in the new files) / builds |
| Looked at by eye | The half-circle wall with a door and the APSE label, and an L of Brick 230 plastered walls, at 1600 × 1000: faces as smooth arcs, the door's frames, leaf and swing on the curve, the brick hatched and the plaster lines meeting at the mitre. Fixed after looking in the browser: a room whose point a bent wall covered took the wall's inside as its area (now looks again from its last boundary) |

Not verified: an exported DXF with curved and styled walls opened in AutoCAD; the starting styles and materials with the Owner; Edge only.

## 33. Phase 7c: floors, ceilings, the floor and ceiling plans, levels (added 2026-12-03)

| Suite | Result |
|---|---|
| `tests/studio_arch3.test.mjs`: a floor by a click inside a room in the 4000 × 3000 box (230 walls): follows the room, on FLOORING, 3770 × 2770 = 10,442,900 mm², "Vitrified tile 600 × 600 / FFL ±0.000", label 3.2 × 150 under the room's point, TILE hatch from 115,115; a second floor in the room refused; the box stretched 1000 (one edit) → room and floor 4770 × 2770, one undo back; the room erased → the floor keeps its outline, follows nothing; Offset −20 and Finish Wooden flooring → "FFL −0.020", PLANK; pattern from the centre 2000,1500 at 45°; an unknown finish refused; a gypsum false ceiling (CEILING, no hatch, "CH +2.700") made a 1200 × 600 grid at 2600 (pattern lines 600 / 1200, a valid hatch); level text ±0.000, +3.150, −0.450, +10' 0"; floor plan / ceiling plan: what is shown and editable, RCP Enter switches, an undo step; levels: LEVEL New First 3000 / 3000 → all on Ground, First current, nothing shown; a First wall across Ground's box stands alone (4 edges) and Ground's walls are unchanged; BED on First 1770 × 2770, LIVING on Ground 3770 × 2770, BED's floor FFL +3.000 → +3.150 when First is raised; a door on First's wall is on First; All / Current / a level by name; deleting Ground refused (6 objects); an unknown level name; undo of the second level gives the drawing back; down to one level drops levels; name, character and height errors; the file keeps levels, plan, floors and ceilings, and repairs a duplicate level, a lost level, bad settings, a floor without outline (kept aside); a material rename / hatch change followed by the floor, delete refused, one undo; a floor from a rectangle (6 m²), a corner grip (+1.5 m²), ROTATE 90° turns its pattern, a mirror, a floor from points (clockwise → counter-clockwise), a room's floor with one grip; DXF has the HATCH and FFL and reports floors and ceilings; EXPLODE; DXF holds the current level and counts the other; COPY with the room follows the copy, alone keeps its outline | 10 / 10 pass |
| All node tests | 566: 561 pass, 5 TODO, 0 fail (the command sweep has 5 new scenarios: FLOOR, CEILING, RCP, LEVEL, LEVELS) |
| `dev/e2e_arch3.mjs` (headless Edge, real clicks and keys): the Architecture tab has Floor, Ceiling, Floor plan, Ceiling plan and Levels and fits; one level shown; ROOM by a click 10.44 m²; FLOOR's prompt and options; the floor follows the room, tiles, FFL ±0.000, reported; tile lines on screen at x = 715 and y = 1315 and none between; the label under the room's; a click inside selects the floor (follows LIVING); Properties finish Wooden flooring and offset −20 → planks drawn 150 apart, FFL −0.020; two Ctrl+Z back; CEILING gRid 1200 × 600 at 2600; in the floor plan a click selects the floor, not the ceiling; Ceiling plan button on, the grid drawn (x = 1315) and the tiles not (x = 715), the CH label; a click selects the ceiling, height 2700 → CH +2.700; Floor plan again; the Levels dialog (Ground at 0, Add level at 3000, renamed First, made current, OK): 7 objects on Ground, the screen empty, the level box First; a wall on First across Ground's (alone, Ground's unchanged); Show all levels: Ground faded (light grey), First dark, a click on a faded wall selects nothing; Current level only; the level box makes Ground current; a line on Ground, Properties › Level › All levels, LEVEL First at the command line: the line still shown, Ground's walls not; BED on First 1770 × 2770 beside LIVING 3770 × 2770, BED's floor FFL +3.000; the dialog counts 7 and 7, Delete Ground refused, First raised to 3150 → FFL +3.150, Ctrl+Z → +3.000; saved with the drawing | 44 / 44 pass |
| Earlier browser suites on this branch | e2e_studio 26 (run again after the feature list change: 26), phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, command sweep 135 (the 5 new commands included; see below), dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, sysvars 30, draw2 23, edit2 21, table_region 18, select 28, textedit 23, dimstylemgr 31, dimtol 24, dlgs 46, dblclk 34, arch 29, arch2 43: all pass; dwg_import samples 1–4 11/11 each: all pass |
| Command sweep, first run | 126 pass, 2 fail: RCP's screen check looked for the Ceiling plan button on the Home tab (where it is not); the run then stopped with an error whose text was not kept. The check now opens the Architecture tab first; the whole sweep run again on its own: 135 / 135 pass |
| Lint, production build | No errors (no warnings in the new files) / builds |
| Looked at by eye | At 1600 × 1000: the tiled floor in the FLOORING colour with its label under the room's; the planks; the ceiling plan with the 1200 × 600 grid and CH label and no floor; Ground faded under First's wall. Fixed after looking: the floor's label touched the room's area (moved to 3.2 × the text height below) |

Not verified: floors, ceilings and levels in a DXF opened in AutoCAD; a plotted ceiling plan measured on paper; the defaults (50 mm build-up, 2700 ceiling, 600 grid, a level 3000 up) with the Owner; Edge only.

## 34. Phase 7d: furniture, lighting and electrical symbols (added 2026-12-03)

| Suite | Result |
|---|---|
| `tests/studio_symbols.test.mjs`: the library has 38 symbols, each a valid block at its own size with a name AutoCAD accepts ("Queen bed 1500x1950", "LED strip - cove light 2400", "Downlight 250"); finding by name (exact, or the only one that starts so; "sofa" is two); a bad size falls back; SYMBOL Queen bed twice → one block, x 250 … 1750, y 1000 … 2950 from the middle of its back edge at 1000,1000, on FURNITURE, floor plan, its parts on layer 0 drawn on the bed's layer; W 1800 R 90 → a second block, the bed left of its base; the size kept for the next; "Throne" refused; undo of a placement that made a block takes the block too; lighting on ELECTRICAL when there is no LIGHTING layer; floor plan shows the sofa and socket, ceiling plan the light and socket, the sofa not editable there; a downlight is a 250 circle and a cross; a size changed swaps the block (Wardrobe 2400x600, 2400 wide), undo / redo; the file keeps the symbol and its size; a bad plan value kept aside; SYMCOUNT on First (one Downlight 250) and on Ground (Downlight 150 × 1, 250 × 3; Switch × 1) and its table "Symbols — Ground" Category / Symbol / Number; DXF: BLOCK "WC 400x650", INSERT on FURNITURE, "Ceiling fan 1200"; EXPLODE gives the parts on FURNITURE, the bowl an ellipse | 6 / 6 pass |
| All node tests | 577: 572 pass, 5 TODO, 0 fail (the command sweep has 5 new scenarios: SYMBOL, SYMCOUNT, FURNITURE, LIGHTING, ELECTRICAL; 141 pass) |
| `dev/e2e_symbols.mjs` (headless Edge, real clicks and keys): the Interior tab has Furniture, Lighting, Electrical, Floor plan, Ceiling plan and Symbol count, and fits; Furniture opens the library at Furniture with a drawing of each symbol (no lighting); Queen bed 1500 × 1950 and its block name; width 1800 → the name follows; the library's fields fit inside it; Place closes it and asks for the insertion point; the bed previewed at the cursor; placed by the middle of its back edge (2000, 115) on FURNITURE, floor plan; drawn: sides at 1100 and 2900, foot at 2065, nothing outside; three Downlight 300 by the library, ceiling plan, not drawn in the floor plan; SYMBOL Power socket 16 A typed, on ELECTRICAL, both plans, drawn; Ceiling plan: downlights drawn, bed not, socket still; Floor plan; a click on the bed: Properties shows Queen bed (Furniture), 1800 wide, floor plan; width 1500 → the 1500x1950 block, both blocks kept, drawn narrower; Ctrl+Z → 1800; Symbol count lists them by kind and size; T places the table Category / Symbol / Number with the three rows | 21 / 21 pass |
| Earlier browser suites on this branch | e2e_studio 26, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, command sweep 140 (the 5 new commands included), dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, sysvars 30, draw2 23, edit2 21, table_region 18, select 28, textedit 23, dimstylemgr 31, dimtol 24, dlgs 46, dblclk 34, arch 29, arch2 43, arch3 44: all pass; dwg_import samples 1–4 11/11 each: all pass |
| phase3 and phase3b | In the full run both ended without printing anything (two screenshots each, then nothing; the cause was not found). Run again alone on the same server: phase3 8 / 8, phase3b 9 / 9 pass. In the run before (bdeqzdg4p, same branch before the last fixes) they passed 8 and 9 |
| Lint, production build | No errors / builds |
| Looked at by eye | At 1600 × 1000: the library (Furniture: bedroom, living, dining, study … each drawn; the big preview; Width / Depth / Rotation; the block name); the Queen bed in the FURNITURE colour against the wall with its pillows at the wall; the downlights only in the ceiling plan; the 16 A socket in both; the count table. Fixed after looking: the library's size fields ran past the dialog's right edge (the side column is now 250 px with 70 px labels, and the browser suite checks it fits) |

Not verified: the symbol blocks in a DXF opened in AutoCAD; the symbol drawings and default sizes with the Owner (Indian practice may want other sizes or symbols); lighting going on ELECTRICAL when no LIGHTING layer exists, with the Owner; Edge only.

## 35. Phase 7e: schedules (added 2026-12-03)

| Suite | Result |
|---|---|
| `tests/studio_schedules.test.mjs`: two rooms 2770 × 3770 (230 walls on 6000 × 4000, a partition at 3000), a floor in LIVING and a ceiling in BED → Room schedule: BED / LIVING 10.44 m², 13.08 m, "Vitrified tile 600 × 600 (FFL ±0.000)", "Gypsum false ceiling (CH +2.700)", Total 20.89 m²; renamed and numbered (10, 2) in one step → "2 LIVING" before "10 MASTER BED", one undo; the partition moved to 3500 → 8.56 m² (12.08 m) and 12.33 m² (14.08 m), undo; a room erased → its row gone. Doors 900 × 2100 × 2 and 1000 × 2100 × 1, windows 1200 × 1200 sill 900 × 2 and fixed 600 × 600 sill 1500 × 1, largest first with totals; a door made double gets its own row, one erased lowers the count; the window schedule untouched. Symbols: BED (bed, downlight, 16 A socket), LIVING (2 downlights), a sofa "(not in a room)", Total 6; Lighting only: 3; the room renamed GUEST keeps 2770 × 3770 with the bed in it (the boundary bug); a downlight moved into GUEST. Levels: First's schedule lists STUDY only ("Room schedule — First"), all levels with a Level column and 31.33 m²; First renamed Upper → both follow, undo; the table moved to Ground lists Ground's rooms. Kept as it is: a rename not followed, TABLEDIT types into it; ticked again → filled in; a following schedule refuses TABLEDIT; feet and inches 112.4 sq ft and 42' 10 15/16"; the file keeps it, an unknown kind is kept aside; DXF holds its text | 5 / 5 pass |
| All node tests | 583: 578 pass, 5 TODO, 0 fail (the command sweep has SCHEDULE: 142 node scenarios) |
| `dev/e2e_schedules.mjs` (headless Edge, real clicks and keys): Architecture › Schedules (Room, Door, Window schedule) and Interior › Symbol schedule, both tabs fit; two rooms, a door, two downlights; Room schedule from the ribbon asks for its corner, is previewed at the cursor, placed with BED / LIVING 10.44 m², 13.08 m, total 20.89 m², drawn; BED renamed MASTER BED in Properties → the row follows; Ctrl+Z → both back; a click on the schedule: Properties "Room schedule", Keep up to date ticked, cells "Filled in from the drawing"; unticked → a wall across BED makes the room 1770 × 3770 and the schedule stays; ticked → BED 6.67 m², 11.08 m; Door schedule: Single door 900 × 2100 × 1; Symbol schedule asks which symbols, Lighting → LIVING 2; a downlight placed in BED → BED 1, LIVING 2, total 3; a Queen bed in BED: the room keeps 10.44 m² | 20 / 20 pass |
| Earlier browser suites on this branch | e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, command sweep 141 (SCHEDULE included), dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, sysvars 30, draw2 23, edit2 21, table_region 18, select 28, textedit 23, dimstylemgr 31, dimtol 24, dlgs 46, dblclk 34, arch 29, arch2 43, arch3 44, symbols 21: all pass; dwg_import samples 1–4 11/11 each: all pass |
| Lint, production build | No errors / builds |
| Looked at by eye | At 1600 × 1000: the room, door and symbol schedules beside the plan, lines and text clear. Fixed after looking: the symbol schedule's title "Symbol schedule (Lighting)" wrapped onto a second line (its columns were only as wide as their cells); columns now widen so the title fits (unit and browser tests run again: 5 / 5, 20 / 20) |
| Found while writing the tests | A room that looked for its boundary again (renamed, or a wall moved) took a Queen bed standing in it for a wall and shrank to 1.72 m²; library symbols and tables no longer bound rooms (checked in both suites) |

Not verified: a schedule in a DXF opened in AutoCAD (it goes out as lines and text); the columns and units with the Owner; Edge only.

## 36. Phase 7f: wiring and circuits (added 2026-12-03)

| Suite | Result |
|---|---|
| `tests/studio_wiring.test.mjs`: in the ceiling plan a switch at 0,0, downlights at 1000,1000 / 2000,1000 / 3000,1000 and a fan at 2000,3000; WIRE C C1 through them → 4 wires joined at both ends, C1, bulge 0.3, on ELECTRICAL, shown in the ceiling plan only (none in the floor plan); the 1000 wire's middle at 1500, 850, its arc through it, dashed, 1058.96 long; the run 5983.42 mm; a click off any symbol starts at that point; Straight; Undo. A light moved (one undo step), moved with MOVE, erased (the wires let go, ends kept); an end grip lets go of that end only; the middle grip through 1000,0 → bulge 1 (a half circle), through 707.107, 292.893 → tan 22.5°. Circuits: C1 3 lights, 1 fan, 111 W; a load of 800 W in Properties → 899 W flagged (lighting up to 800 W); C2 a board and three 16 A sockets → 3000 W, flagged (up to 2 power points); C3 eleven downlights → 132 W, flagged (up to 10 points); CIRCUITS lists and places the circuit schedule (C2 3.18 m, C3 5.29 m, total 4031 W, 14.46 m), which follows a load put back (C1 111 W). Copies: wires copied with their lights join the copies (and follow them), copied alone join nothing; the file keeps wires and loads and keeps a bad circuit name and a negative load aside; DXF writes the ARC on ELECTRICAL and reports wires; EXPLODE gives an arc. A wire straight across a room leaves the room 3770 × 2770 (this test fails without the fix) | 5 / 5 pass |
| All node tests | 590: 585 pass, 5 TODO, 0 fail (the command sweep has WIRE and CIRCUITS: 144 node scenarios) |
| `dev/e2e_wiring.mjs` (headless Edge, real clicks and keys): Interior › Wiring (Wire, Circuits, Circuit schedule), the tab fits; a switch, three downlights and a fan in the ceiling plan; Wire from the ribbon asks where to start; Circuit C1; a click a little off the switch starts from it; the wire previewed (its middle at 650, 350); clicks a little off each light and the fan → 4 wires on C1 joined at both ends, ends on the symbols' centres; the arc drawn at 1500, 850; a click on a downlight: Load 12, circuit C1; dragged up by its grip → both its wires end on it; Ctrl+Z; a load of 60 W typed in Properties; a click on a wire: circuit C1, from / to Downlight 250, length 1058.96; Shape › Straight → a straight line; Ctrl+Z → an arc; Circuits lists C1: 3 lights, 1 fan, 159 W, wiring 5983.42 mm; Circuit schedule: C1 3, 1, 159 W, 5.98 m; a straight wire back to the switch → 9.59 m | 17 / 17 pass (run on its own, then again in the full run after the plan change below) |
| Earlier browser suites on this branch | e2e_studio 26, phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, command sweep 143 (WIRE and CIRCUITS included), dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, sysvars 30, draw2 23, edit2 21, table_region 18, select 28, textedit 23, dimstylemgr 31, dimtol 24, dlgs 46, dblclk 34, arch 29, arch2 43, arch3 44, symbols 21, schedules 20: all pass; dwg_import samples 1–4 11/11 each: all pass |
| Lint, production build | No errors / builds |
| Looked at by eye | At 1600 × 1000: the dashed arcs from the switch through the downlights to the fan, the straight wire back, the circuit schedule. Changed after looking: wires to lights were also drawn in the floor plan, where the lights are hidden; they now go with the lights into the ceiling plan (unit test added; the full browser run was made after the change) |
| AutoCAD Architecture objects in the samples | The DWG reader's object statistics for samples 1–4: no AEC / AECB / MEP object types in any (sample 2 holds an AEC_PROPERTY_SET_DEFS dictionary only). Reading those objects cannot be built or tested without a drawing that has them. The same statistics show WIPEOUT objects the reader does not decode (14, 18, 20 in samples 1–3) |

Not verified: wires in a DXF opened in AutoCAD; the loads and the IS 732 checks with the Owner; Edge only.

## 37. DWG wipeouts, rays and construction lines (added 2026-12-03)

| Suite | Result |
|---|---|
| `tests/studio_dwg_fidelity.test.mjs` (3 new tests): a DXF WIPEOUT by hand (a 1 × 1 image whose pixel is 400 × 300 at 100,200, clip rectangle −0.5,−0.5 … 0.5,0.5 → corners 100,200 / 100,500 / 500,200 / 500,500; a triangle boundary → 100,500 / 500,500 / 300,200); a hand-made DWG RAY, XLINE and WIPEOUT through the converter (ray at 1,2 direction 0,1; xline at 5,5 direction 1,0; the wipeout's four corners; nothing skipped); the real drawings: every WIPEOUT (52: 14, 18, 20, 0) and IMAGE (4) decodes bit-exactly, no wipeout is reported left out, every imported wipeout is valid with an area | 12 / 12 pass (the file) |
| All node tests | 593: 588 pass, 5 TODO, 0 fail |
| Browser (headless Edge) | e2e_studio 26, e2e_dxf 11, e2e_draw2 23 (WIPEOUT command): all pass; dwg_import samples 1–4 11/11 each: all pass. The other suites were not run again for this batch: it changes only the DWG reader (io/dwg/parse.js) and its converter (io/dwgAsDxf.js), which no other suite uses |
| Wipeouts per block (samples 1–3) | Every block the import keeps has as many wipeouts as the file's block (2 each: 12, 12, 18 in all); the other 2, 6 and 2 are in blocks no insert uses (the import makes a block only when an insert refers to it) |
| Looked at by eye | Sample 1's workspace at extents only (the wipeouts are about 1 m², too small to judge there); not looked at zoomed in on a wipeout |

Not verified: a ray or a construction line from a real DWG (no sample has one); wipeouts compared with AutoCAD on screen.

## 38. Phase 8 prototype: the 3D view (added 2026-12-03)

Installed with the Owner's approval: three@0.187.0 and manifold-3d@3.2.1 (exact versions; the lockfile gained these two only).

| Suite | Result |
|---|---|
| `tests/studio_3d.test.mjs` (real Manifold kernel in node): walls of two rooms (230 × 3000 on 6000 × 4000 with a partition) = plan area 5,467,100 mm² × 3000 = 16,401,300,000 mm³, extents −115 … 6115 × −115 … 4115 × 0 … 3000; a door 900 × 2100 and a window 1200 × 1200 at sill 900 → 15,635,400,000 mm³, the door's wall still 0 … 3000, every solid closed (each edge in two triangles); floor 2770 × 3770 × 50 from −50 to 0, gypsum ceiling 12.5 at 2700, a column 230 × 450 × 3000, a beam 6000 × 230 × 450 from 2550 to 3000, ceilings left out on request; a second level's 4000 wall at 3000 … 6000 (4000 × 230 × 3000); the door widened to 1000 and the partition moved 500 → the new 3D; 100 walls with 50 doors built in 45–48 ms, 2,000 triangles | 4 / 4 pass |
| All node tests | 598: 593 pass, 5 TODO, 0 fail (the command sweep has 3DORBIT) |
| `dev/e2e_3d.mjs` (headless Edge with software WebGL, real clicks and keys): 3D view on the 3D Modeling and View tabs, both fit; two rooms, a door, a window, a floor and a ceiling drawn; 3D view opens and builds 5 walls, 2 openings, 1 floor; volumes and floor heights equal the plan's; the information line; WebGL draws the model (about 20 % of the picture); a drag orbits it; Ceilings builds the ceiling at 2700 … 2712.5; Ctrl+Z / Ctrl+Y while open take the ceiling away and back; Close; a door added in 2D and the 3D view opened again → 3 openings, 434,700,000 mm³ less; Zoom to fit | 12 / 12 pass in 5 runs in a row and in the full run. First open (kernel download from the local server, set-up, build) 0.95–1.47 s; opened again 0.12–0.31 s |
| Failures on the way | (1) The first version of the Ctrl+Z check passed although nothing was undone (the ceiling was hidden); made strict, it failed: the workspace ignores keys while a dialog is open. Fixed: the 3D view handles Ctrl+Z / Ctrl+Y itself. (2) One run failed at the reopen with the new door missing; the cause was not found; it has not happened in the 5 runs since. (3) One run failed because the viewer's source was edited while it ran (the page reloaded) |
| Earlier browser suites on this branch | e2e_studio 26 (run again after the feature list change: 26), phase3 8, phase3b 9, phase3c 7, dimstyle 7, phase3d 5, phase4a 6, command sweep 144 (3DORBIT included), dxf 11, layout 24, office 21, textstyle 16, shortcuts 56, sysvars 30, draw2 23, edit2 21, table_region 18, select 28, textedit 23, dimstylemgr 31, dimtol 24, dlgs 46, dblclk 34, arch 29, arch2 43, arch3 44, symbols 21, schedules 20, wiring 17: all pass; dwg_import samples 1–4 11/11 each: all pass |
| Lint, production build | No errors. The 3D view is its own chunk (599 KB, 154 KB compressed) with Manifold (77 KB glue + 476 KB engine; 20 + 192 KB compressed), loaded only when opened and left out of the offline precache (195 entries, 6,306 KB, as before plus 16 KB). Vite notes that Manifold's glue imports node's "module" (its node-only branch) |
| Looked at by eye | The 3D view at 1600 × 1000: walls with both doors and the window cut through, the floor seen through a door, the partition joined cleanly, the information line |

Not verified: first open over the internet; memory; a large real drawing; Firefox and Safari; a computer with a graphics card (the tests use software WebGL); the "no WebGL" message (written, not tested).

## 39. Phase 8a: furniture and fittings in 3D, materials' colours (added 2026-12-03)

| Suite | Result |
|---|---|
| `tests/studio_3d.test.mjs` (3 new tests, 7 in all): a Queen bed 1500 × 1950 at 1000,1000 → 3 solids spanning 250 … 1750 × 1000 … 2950 × 0 … 1000, volumes 877,500,000 + 535,680,000 + 90,000,000 mm³; turned 90° at 3000,0 → 1050 … 3000 × −750 … 750; furniture left out on request. Downlights under LIVING's gypsum ceiling (CH 2700) and in a room without a ceiling: 2670 … 2700, 250 across; a fan 900 … 2100 × 2240 … 2700; a switch plate 157 … 243 × 257 … 343 × 1200 … 1286; the ceiling lowered to 2600 → the downlight in LIVING at 2570 … 2600, the other unchanged. Colours: floor #e7e2d9, ceiling #fafafa, a wall styled "Brick 230 plastered" #cfc8b8, another wall none. Every one of the 38 symbols has solids with a size | 7 / 7 pass |
| All node tests | 601: 596 pass, 5 TODO, 0 fail |
| `dev/e2e_3d.mjs` (3 new checks, 15 in all): a Queen bed against LIVING's far wall (R 180), a downlight and a switch → the 3D view builds 1 furniture, 1 light, 1 point with the bed at 750 … 2250 × 1935 … 3885 × 0 … 1000, the light at 2670, the switch at 1200; the bed drawn in its wood colour (warm brown pixels on the picture); Furniture and fittings unticked leaves them out | 15 / 15 pass |
| Other browser suites run again | e2e_studio 26, command sweep 144, symbols 21: all pass. The rest were not run again: this batch changes only the 3D files (core/model3d.js, core/symbols3d.js, screens/studio/view3d.jsx) and the feature list |
| Found by the browser test | Zoom to fit looked from about 32° above; a bed against the near wall was hidden behind the 3000 wall. The view now looks from about 47° above (a doll's-house view into the rooms) |
| Looked at by eye | The 3D view: the bed with its dark headboard against the far wall, the mattress, the downlight disc under where the ceiling is, both doors and the window cut |

Not verified: the heights with the Owner; furniture against a curved wall; a computer with a graphics card.

## 40. Phase 8b: sections and elevations (added 2026-12-03)

| Suite | Result |
|---|---|
| `tests/studio_sections.test.mjs` (10 tests). A section at y = 2000 looking north through the house of 230 walls (6000 × 4000, a partition at 3000): cut 385 … 615, 3385 … 3615, 6385 … 6615 × 0 … 3000. Beyond: the far wall's foot and top and the window X 4400 … 5600 × 900 … 2100, exactly 8 lines. Looking south (X = 6500 − x): the door X 4550 … 5450 breaks the foot line. A column in front of the window cuts the sill and head at X 4885 / 5115. A 600 wardrobe behind the wall shows only its two sides inside the window, at X 4700 and 5300. Interior elevations of LIVING from 1500,2000: the north line runs −115 … 3115 and is 2115 deep; it cuts the wall 0 … 230, the partition 3000 … 3230, the floor −50 … 0 and the ceiling 2700 … 2712.5. The east line cuts the south wall only above the door (2100 … 3000). SECTION makes the mark, block and drawing in one undo step, with the drawing at the clicked point. After the window moves 500, the drawing is out of date; SECTIONUPDATE puts the sill at 4900 … 6100, revision 2. A rename changes the block name and the title, and the drawing stays up to date. DXF writes both. ELEVATION: four marks 1 … 4, drawings in a row at least 1000 apart; with two levels, only the room's level is shown. The plan mark: its arrows' tips 1.2 h on the side it looks to; a mirror flips its side; invalid marks are refused; a section line does not split a room. Without the kernel nothing changes. The command waits for the kernel after the drawing's place and stops on Esc. 40 rooms with 40 doors: about 90 ms | 10 / 10 pass |
| Command sweep (node and browser) | SECTION, ELEVATION and SECTIONUPDATE added. The browser sweep waits for the command line to be free after commands that wait for the kernel (`settle`). |
| All node tests | 614: 609 pass, 5 TODO, 0 fail |
| `dev/e2e_sections.mjs`: the ribbon (Architecture and 3D Modeling › Sections, both tabs fit); SECTION from the ribbon with the drawing's place typed while the kernel loads (first section 0.96 s). Its cut: three walls, LIVING's floor and ceiling. The window seen beyond; the title SECTION A–A. On screen: a cut wall filled, the wall beyond not, the section line in plan. Properties: Section mark, A, Up to date. The window erased → Out of date → Update → Up to date, the window gone, revision 2. Ctrl+Z → revision 1. Renamed B → block SECTION B-B, title SECTION B–B. Flip → Right of its line, Out of date → Update → the door X 1550 … 2450. Elevations in LIVING → 1 … 4 titled "ELEVATION n — LIVING", elevation 1's cuts as worked by hand | 20 / 20 pass |
| Full browser suite (31 suites) | 830 checks, all pass; samples 1–4: 11 / 11 each |
| Production build | The new kernel loader chunk (kernel3d, 43 KB) was found in the offline precache. It is now excluded like the other 3D chunks, so nothing 3D is precached (195 entries). |
| Found by the browser test | The marks' labels and the titles at the drawing's text size (100 mm) were too small to read at plan scale. They are now 2.5 × and 2 ×. |
| Looked at by eye | The section drawing: grey cut walls, the window beyond, the title. After Flip: the door in the near room, the floor strip on the other side. Four interior elevations in a row. |

Not verified: a real flat drawn as walls (8d); curved walls in a section; Firefox and Safari.

## 41. Phase 8c: export for rendering (glTF) (added 2026-12-03)

| Suite | Result |
|---|---|
| `tests/studio_gltf.test.mjs` (6 tests). The house as a .glb: valid glTF 2.0; walls at x ±3.115, y 0 … 3, z ±2.115 m; their volume from the file's triangles is 16.4013 m³ (= 5,467,100 mm² × 3000), and it is positive, so the axes are turned, not mirrored. A Queen bed at x −2.75 … −1.25, z −0.95 … 1, 1 m high, as one object of 3 primitives named after its block. Materials named Cement plaster and Vitrified tile 600 × 600; #cfc8b8 → linear 0.6240, 0.5776, 0.4793 (sRGB → linear checked at 0, 1, below and above the knee); the downlight glows; one material per name and colour. three.js's GLTFLoader opens the file with the same groups, size and 9 meshes. An empty model gives a valid empty file. Ceilings and furniture can be left out. 100 walls with 50 doors: 2000 triangles, 189 KB, 72 bytes a triangle | 6 / 6 pass |
| All node tests | 621: 616 pass, 5 TODO, 0 fail |
| `dev/e2e_gltf.mjs`: Export glTF on 3D Modeling and Output (both fit) and in the File menu. GLTFOUT → the browser saves "Harness plan.glb", and the command line reports 9 objects. The file read back: Walls 5, Floors 1, Ceilings 1, Furniture 1, Light fittings 1; the floor's material by name; the light glows. Opened by three.js: 6.23 × 3.05 × 4.23 m, centred; the bed where it is in the plan. The 3D view's Export glTF with furniture off → walls and floor only | 9 / 9 pass |
| Command sweep | GLTFOUT added (148 scenarios). The browser checks an asynchronous export's on-screen result for up to 15 s |
| Full browser suite (32 suites) | 840 checks, all pass; samples 1–4: 11 / 11 each |
| Found by the browser test | A second export of the same name overwrites the first in the download folder. The test now looks for a newly written file, not a new name |

Not verified: the file opened in Blender, D5, Twinmotion or Enscape.

## 42. Phase 8d: performance on a full flat (added 2026-12-03)

| Suite | Result |
|---|---|
| `tests/studio_flat_perf.test.mjs` (6 tests) on the two-storey flat (`tests/fixtures/flat.mjs`: 24 walls, 36 openings, 16 rooms / floors / ceilings, 134 symbols). Its contents and BED 2's 3827.5 × 4827.5. A partition moved 40 west in 20 ms: still joined, BED 2 3787.5 × 4827.5; undo restores it. A click in the partition's middle with a 113 mm pick box picks the wall (it picks the floor with the old rule), and a click on a floor still picks it. 3D in about 110 ms: all solids closed, every symbol inside the flat, the walls at 0 … 3000 and 3000 … 6000. The section at y = 2500, all 8 structure cuts as worked by hand, in 185–280 ms. 4 interior elevations in about 230 ms (ground floor only). glTF in about 20 ms (896 KB, 8 groups) | 6 / 6 pass |
| `tests/studio_sections.test.mjs` | Its level check corrected (it had switched levels with the wrong command); 10 / 10 pass, with a control that the level filter works |
| All node tests | 627: 622 pass, 5 TODO, 0 fail |
| `dev/e2e_flat_perf.mjs` (14 checks, each step timed against a budget): opening the flat 0.42 s; a zoom step 187 ms against an empty drawing's 145 ms (the flat adds 42 ms, within 50); a click selects the partition (a Wall); MOVE with everything that follows 1.2 s; undo 0.8 s; the 3D view 0.6 s (134 symbols); an orbit 1.3 s; the export 1.0 s, opened by three.js at 12.23 × 6.05 × 10.23 m; a section 1.6 s with the hand-worked cuts; 4 elevations 1.1 s. `MDS_PROFILE=1` prints where a zoom step's time goes (JavaScript about 5 ms a step; the rest is the headless browser waiting for frames) | 14 / 14 pass |
| Full browser suite (33 suites) | 854 checks, all pass; samples 1–4: 11 / 11 each |
| Found | A click in a wall picked the floor or room along its face (fixed). The fixture's own mistakes (furniture facing out through walls, lights outside small rooms) and a timing helper that counted a message as a pass were corrected |
| Looked at by eye | The flat in plan, the section through both storeys, the living room's four elevations with its furniture |

Not measured: a designer's computer with a graphics card, Firefox / Safari, memory, a flat drawn by the office.

## 43. Phase 8e: 3D solids drawn by hand (added 2026-12-03)

| Suite | Result |
|---|---|
| `tests/studio_solids.test.mjs` (9 tests), each solid built by the real kernel and measured. **BOX:** corner to corner either way round, a negative height, Center (z −375 … 375), Cube towards a point (sides √2 × 1000, its corners as worked by hand), Length with a width on the right, 2Point; corners in line refused. **EXTRUDE:** a region with a hole ((600 000 − π 100²) × 200), three lines closing a triangle, a circle (32 sides in 3D: 16 × 100² × sin(2π / 32) × 200 exactly); an open polyline left out and counted; one undo brings the profiles back; DELOBJ 0 keeps them, −1 refused. **REVOLVE:** Pappus volumes; a quarter turn goes down by the right-hand rule and Reverse goes up; STart angle; 45, 12 and 39 steps with the exact k sin(angle / k) volumes; the vase (cylinder and frustum, 21 991 148.6 mm³); Upright; Object and X axes; a profile across the axis refused. **Edits:** MOVE, ROTATE, MIRROR (a box and a turn mirrored, not turned inside out), SCALE (× 8 volume), the grip. Picking inside a box, windows. Properties-style edits, the material's colour, a solid's own colour, a level 3000 up. glTF's Solids group. A section cuts a box; the view goes out of date when the box changes; a box does not change its room; EXPLODE; DXF; read back; damaged solids refused | 9 / 9 pass |
| Mutation check | With the turn's start angle deliberately wrong, 3 of the 9 tests fail |
| `tests/studio_sysvars.test.mjs` | DELOBJ added to the registry list (71 variables, 51 working) |
| Command sweep | BOX, EXTRUDE, REVOLVE added (151 scenarios) |
| All node tests | 639: 634 pass, 5 TODO, 0 fail |
| `dev/e2e_solids.mjs`: Box, Extrude and Revolve are working tools on the 3D Modeling tab (the ribbon fits) and in the Draw menu. Box from the ribbon, 1000 × 600 × 750, drawn in plan. A real click inside it picks it, and Properties shows 3D solid, Box, 0.450 m³. Its height set to 900 there gives 0.540 m³. A circle extruded 1200, the circle used up. A vase revolved upright at 5000,0. Ctrl+Z gives the profile back in one step and Ctrl+Y the solid again. The 3D view: 3 solids, their volumes as worked by hand, the vase 400 high and 150 round. GLTFOUT: a Solids group of Box, Extrusion and Revolved solid, which three.js opens, with the box where the plan has it. A section through the box: the cut at X 500 … 1500, 0 … 900 | 18 / 18 pass |
| `dev/e2e_sysvars.mjs` | The dialog lists 71 variables (with DELOBJ); 30 / 30 pass |
| Full browser suite (34 suites) | 875 checks, all pass; samples 1–4: 11 / 11 each |
| Found while testing | A revolved profile with arcs was 3 parts in a million off in volume (the arcs were followed in small steps). Its volume is now exact: each arc's circular segment is counted by its area and centroid |
| Looked at by eye | The 3D view (box, cylinder, vase); the plan (outlines, the vase's rings) with section A–A of the box |

Not built: surfaces, solids off the plan, booleans of solids, PRESSPULL, the other primitives, 3DSOLID in DWG / DXF (DESIGN_STUDIO_LIMITATIONS.md).

## 44. Door and window marks and tags (added 2026-12-03)

| Suite | Result |
|---|---|
| `tests/studio_tags.test.mjs` (5 tests). **Marks:** 900 single D1 (two), 900 double D2, 750 single D3; windows W1 (two), W2; a plain opening none; "D1" given to the 750 by hand → the others skip it (D2, D3); blank and over-long marks refused. **Tags:** All puts the south door's 520 in (115 + 0.45 × 900), the sliding 750's 415 in, the north door's 520 down; the window's 415 in on the room side; a second tag refused; a picked place kept; a tag never bounds the room; circle r 175.5 and hexagon half-width 213 for two-letter marks. **Following:** slid 500 → the tag moves 500; the wall moved 300 → the tag too; the 750 made 1000 → the marks swap; a tag moved by hand keeps its offset; the door erased → its tag goes, one undo brings both. Marks by hand in the schedule; cleared → automatic again. Levels, picking, DXF, EXPLODE, validity | 5 / 5 pass |
| Mutation check | With the follow rule broken (a tag stays where it was), the following test fails |
| `tests/studio_schedules.test.mjs` | Door and window schedules with the Mark column (D1 / D2 / D3 renumbering as types change) |
| Command sweep | DOORTAG, WINDOWTAG added (153 scenarios) |
| All node tests | 646: 641 pass, 5 TODO, 0 fail |
| `dev/e2e_tags.mjs` (12 checks): the ribbon's Tags group; Door tag All (D1 at 1500,520, D2 at 4500,452.5, drawn); Window tag by a real click (W1 at 415,2000); a click on the door's leaf selects it and Properties shows D1; MD typed there shows on its tag and the 750 becomes D1; the door slid 500 in Properties, its tag at 2000,520; a click on a tag's circle picks it; Delete takes door and tag, Ctrl+Z both back; the door schedule D1 / MD | 12 / 12 pass |
| `dev/e2e_schedules.mjs` | The door schedule row now reads D1 | Single door | 900 | 2100 | 1; 20 / 20 pass |
| Full browser suite (35 suites) | 889 checks, all pass; samples 1–4: 11 / 11 each |
| Looked at by eye | The plan with MD and D1 in the doors' swings, W1 on the room side, and the door schedule |

The first merge (cf7741f) was made at the Owner's request before these browser tests ran, as IMPLEMENTED; this batch verifies it.
