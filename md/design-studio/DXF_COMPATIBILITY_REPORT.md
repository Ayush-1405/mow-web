# Mood Design Studio — DXF compatibility report

**Date:** 2026-12-01. **Branch:** `studio-dxf`.

The Studio has its own DXF reader and writer, which run inside the browser:
- `frontend/src/studio/io/dxf/read.js` reads the file.
- `io/dxfImport.js` turns what was read into a Studio drawing.
- `io/dxfExport.js` writes the DXF.

No outside service or library is involved.

## How to use

- **Import:** Studio home › *Import DWG / DXF*, or File › *Import DWG / DXF…*, or the `DXFIN` command.
  1. The file is read on the computer.
  2. The units are suggested, either from `$INSUNITS` or, when the file has none, from the inch marks in the dimension text. The person confirms them.
  3. A report lists everything that was imported exactly, simplified, or left out.
  4. Save. The result opens as a normal Studio drawing.
- **Export:** File › *Export DXF…* or the `DXFOUT` command.
  1. Choose the unit of the file (mm, cm, m, inches or feet).
  2. The browser downloads `name.dxf`.
  3. The dialog shows what was written.

## Import: AutoCAD object → Studio object

| DXF object | Studio result | Exact? |
|---|---|---|
| LINE, CIRCLE, ARC | line, circle, arc | Exact. Objects drawn upside down (extrusion 0,0,−1) are mirrored correctly in plan. |
| LWPOLYLINE, POLYLINE (2D) | polyline; arc segments kept as bulges | Exact. A constant width is kept; widths that change along the polyline are shown thin and reported. A closed polyline of two vertices with arcs (how AutoCAD draws a circle or a donut as a polyline) stays closed and whole (fixed 2026-12-02: its second half was dropped). |
| POLYLINE 3D | polyline flattened to plan | Simplified (reported). Meshes and polyface meshes are left out (reported). |
| ELLIPSE (also elliptical arcs and upside-down ones) | ellipse | Exact |
| SPLINE (degree 1–3, non-rational) | spline (same knots and control points; fit points kept) | Exact. Rational splines or degree above 3 become fine polylines (reported). |
| STYLE (text styles) | **text style** (name, font, bold / italic, width factor, oblique, fixed height). The TrueType family comes from the style's ACAD extended data (group 1000, flags 1071), as AutoCAD stores it; else from the font file name. SHX fonts are kept by name and drawn with Arial (reported). | Exact names and settings. A style whose stored family is a bare number ("48" in one sample) uses its font file. |
| TEXT, ATTRIB | text (alignment, rotation, width factor, **text style**; %%c/%%d/%%p and \U+ codes) | Exact. "Aligned" or "fit" text sits at its start point (reported). |
| MTEXT | text with box width, attachment and text style | Text and placement exact. Formatting inside the text (fonts, sizes, colours) is shown plain (reported). |
| BLOCK + INSERT | **block definition + block reference** (scale, rotation, mirror, attributes) | Exact when X and Y scale are equal. Copies with uneven X/Y scale are exploded exactly (circles become exact ellipses), reported. MINSERT becomes separate copies (reported). |
| ATTDEF | attribute definition | Exact. Hidden ones are left out (reported). |
| DIMENSION (rotated, aligned, radius, diameter, angular 2-line and 3-point) | **Studio dimension** (updates when its points move). Text height, end marks (arrow, dot `_DOT`, tick `_ARCHTICK`) and the linetype / lineweight of the dimension lines (the office's dashed 0.13 mm) as drawn in the dimension's own block. Stacked fractions (`\S1/2;`) set stacking for the dimension style. The most used dimension's look becomes the drawing's dimension style, so new dimensions match. **Number format** (inch fractions, feet-inches, decimals, rounding) worked out per dimension style from the texts AutoCAD printed, up to 3 formats per style (per-dimension overrides). | Measurements exact; numbers read exactly as AutoCAD printed them (checked on every dimension of the 4 drawings). A dimension no format reproduces keeps AutoCAD's text and no longer updates (reported). The text position is recalculated by the Studio. Text with added words ("R<> TYP") keeps its words (reported). |
| DIMENSION (ordinate and others) | lines and text from the dimension's own block | Simplified (reported) |
| LEADER | leader; its MTEXT note (group 340) becomes the leader's text; spline leaders (72 = 1) stay curved | Exact for straight leaders. Curved ones: the Studio draws its own smooth curve through the same points, arriving level with the landing (reported). |
| HATCH (pattern or solid; polyline or edge boundaries; islands) | hatch with the same pattern, scale and angle | The pattern scale is worked out from the pattern lines in the file, so it is right whatever pattern file AutoCAD used. **Patterns the Studio doesn't have (AR-HBONE, AR-CONC, office patterns…) are drawn from the line families written in the file**, so they look as in AutoCAD; inside blocks the pattern moves with the block. Curved boundaries follow the curve in 5° steps (reported). Gradients become solid (reported). |
| SOLID, TRACE | filled area | Exact |
| 3DFACE | outline in plan | Simplified (reported) |
| ACAD_TABLE | lines and text from its block | Simplified (reported) |
| BLOCK parts on layer 0 / with ByBlock colour, line type, weight | kept on the block definition | Drawn on the reference's layer / with the reference's colour, line type and weight, as AutoCAD does (blocks made in the Studio keep their own rule) |
| POINT, XLINE, RAY, WIPEOUT | point, construction line, ray, wipeout | Kept (since 2026-12-02, DRAW_COMMANDS_2.md) |
| IMAGE, MLINE, REGION, 3D solids, MULTILEADER (DXF), TOLERANCE, OLE, underlays | — | **Left out, each counted in the report** (multileaders from DWG are imported, see below). A REGION holds ACIS solid-modelling data, which the Studio does not read. |
| Paper-space objects | — | Left out (counted); model space only for now |
| Layers | name, colour (index or true colour), off / frozen (both become "off"; frozen is reported), locked, line type, line weight, plot | Exact apart from "frozen" |
| Binary DXF | — | Refused with a message: save as ASCII DXF |

Limits: 200 MB per file, 2 million objects, blocks nested at most 16 deep, and a block may not contain itself. Every object
is checked by the Studio's own validator. Anything invalid is counted in the report, never stored.

## Export: Studio object → AutoCAD 2000 DXF (AC1015)

| Studio object | DXF |
|---|---|
| line, circle, arc | LINE, CIRCLE, ARC |
| polyline (incl. arc segments) | LWPOLYLINE with bulges |
| filled area | SOLID when it has 3–4 straight corners; otherwise HATCH SOLID |
| ellipse, spline | ELLIPSE, SPLINE (knots, control and fit points) |
| text style | STYLE table: every style with its font file, width factor, oblique, fixed height, and the TrueType family + bold / italic flags in the ACAD extended data (as AutoCAD writes them). Texts, attributes, dimension numbers and notes name their style (group 7). |
| text | TEXT, or MTEXT when it has a box width or several lines (`\P`) |
| dimension | DIMENSION (with its definition points), plus an anonymous `*D` block holding the lines, arrows and text exactly as the Studio draws them. Dot and tick ends are written as inserts of AutoCAD's standard `_DOT` / `_ARCHTICK` blocks (so AutoCAD and a re-import know the kind). The number is written from the drawing in mm, whatever unit the file uses (fixed 2026-12-01: an inch export wrote `0'-4"` for an `8'-6"` dimension). The dimension and extension lines in the block carry the dimension's linetype and lineweight; stacked fractions are written as MTEXT `81\S1/2;"`. |
| leader | LEADER (spline path when curved), linked by handle to an MTEXT note |
| hatch | HATCH with its pattern lines (its own pattern definition when it came from a file) (already scaled and rotated, as AutoCAD writes them). Scale group 41 is relative to acad.pat for inch/foot files and acadiso.pat for metric ones. |
| block, block reference, attribute definition | BLOCK_RECORD + BLOCK, INSERT with ATTRIB + SEQEND, ATTDEF |
| layers | LAYER (colour, true colour, off, locked, line type, line weight, plot) |
| table | **Lines and text** (TEXT / MTEXT per cell) — reported as approximated. AutoCAD opens them as lines and text, not as an editable table: its ACAD_TABLE needs a table style object and cell records the Studio does not write. |
| region | **Closed LWPOLYLINEs**, one per loop (arcs kept as bulges) — reported as approximated. AutoCAD's REGION needs ACIS data. |
| point, construction line, ray | POINT, XLINE, RAY |
| wipeout | white SOLID hatch (reported) |
| group | GROUP object in the ACAD_GROUP dictionary; members name it in their reactors |

The file contains:
- the full table set: VPORT, LTYPE (Continuous, Dashed, Hidden, Center, Dot), LAYER, STYLE, VIEW, UCS, APPID, DIMSTYLE, BLOCK_RECORD;
- `*Model_Space` and `*Paper_Space`;
- the root dictionary, ACAD_GROUP, ACAD_LAYOUT with the Model and Layout1 LAYOUT objects, and the plot-style dictionary with its placeholder;
- `$HANDSEED`, `$INSUNITS`, `$MEASUREMENT` and the extents.

Numbers are written as the shortest text that reads back to exactly the same value. Text is ASCII; other characters are
written as `\U+XXXX`.

## DWG import (since 2026-12-01: the same converter)

A DWG is read by the Studio's own DWG reader and handed to this same converter (`io/dwgAsDxf.js` turns the decoded DWG
into the DXF reader's shape: degrees, colour numbers, line-weight codes, names), so everything in the table above applies to
DWG too. Added for DWG:
- **LEADER and MULTILEADER decoded** from the DWG bits. Every one in the company drawings reads bit-exactly (25 leaders,
  17 multileaders). A multileader becomes a leader with its note; curved ones stay curved.
- **Anonymous blocks** (`*D` dimension drawings, `*U` dynamic-block variants) keep one name each (DWG stores the bare name).
- **Stacked fractions** in text: `26\S1/2;` reads `26 1/2"` (it used to read `261/2"`).
- Before, the DWG import exploded blocks into loose geometry, turned dimensions into lines and text, and left out pattern
  hatches, leaders and multileaders.

Old vs new import on the 4 drawings (drawn geometry compared after expanding the blocks):
- The total drawn length agrees within 1–2 %. The rest is dimensions, which are now drawn by the Studio rather than copied as lines.
- Every dimension number agrees with AutoCAD's: Sample 2 297 / 297 (feet-inches), Sample 3 467 / 467, Sample 4 378 / 378.
- Now also imported: 21 leaders with notes (Sample 3), 224 + 152 + 56 + 33 hatches including AR-HBONE, AR-CONC and GOST_GLASS
  patterns, and 74 splines.
- Still left out (counted): wipeouts, raster images, layout viewports, regions, one polyface mesh.

## Evidence (tests run 2026-12-01)

| Test | Result |
|---|---|
| `tests/studio_dxf.test.mjs`: a DXF written by hand from the DXF Reference, covering every object above, with expected values worked out by hand (inch drawing) | pass |
| Round trip of a drawing made with Studio commands, Studio → DXF (mm) → Studio. Every object is compared: type, extents, length, text, dimension value, hatch pattern, area and scale, block scale, rotation, mirror and attributes. | pass |
| Round trip in inches | exact, with no rounding error at all (4200 mm back as 4200) |
| Structure of the written file: section order, table order, unique handles, every owner handle exists, `$HANDSEED` above every handle, ASCII only | pass |
| **The 4 real company drawings**: DWG → Studio → DXF → Studio. Objects by kind are equal; total line length equal to 1 part in 10⁹; extents equal. | pass (Sample A 56,199 objects; B 23,539; C 8,881; D 7,390) |
| Browser test `dev/e2e_dxf.mjs`: draw, then File › Export DXF in inches with the real mouse. The downloaded file is read back. The same file is imported on the Studio home page (units suggested as inches, report, save), and the saved drawing is checked. | 11 / 11 pass |
| Command sweep: DXFIN and DXFOUT by name, in node and in the browser | pass |

## Not verified yet — needs the Owner or a designer

- **No exported file has been opened in AutoCAD itself.** AutoCAD on the laptop never finished starting, and installing the open-source
  ezdxf checker was not permitted in this session.
  - The structure follows the DXF Reference and passes our own structural checks, but our reader is not independent of our writer.
  - **Please:** on a designer's computer, open an exported DXF in AutoCAD, then run AUDIT and check the drawing, and tell me what you see.
- **No DXF saved by AutoCAD from a real company drawing has been imported yet.** The `design-samples/dxf` folder is empty.
  - **Please:** save 2–3 working drawings from AutoCAD as DXF into that folder. They are never committed.
- DXF files written by other programs (LibreCAD, SketchUp, etc.) are untested.
