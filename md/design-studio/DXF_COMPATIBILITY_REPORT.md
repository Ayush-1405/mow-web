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
| LWPOLYLINE, POLYLINE (2D) | polyline; arc segments kept as bulges | Exact. Widths are shown thin and reported. |
| POLYLINE 3D | polyline flattened to plan | Simplified (reported). Meshes and polyface meshes are left out (reported). |
| ELLIPSE (also elliptical arcs and upside-down ones) | ellipse | Exact |
| SPLINE (degree 1–3, non-rational) | spline (same knots and control points; fit points kept) | Exact. Rational splines or degree above 3 become fine polylines (reported). |
| TEXT, ATTRIB | text (alignment, rotation, width factor; %%c/%%d/%%p and \U+ codes) | Exact. "Aligned" or "fit" text sits at its start point (reported). |
| MTEXT | text with box width and attachment | Text and placement exact. Formatting inside the text (fonts, sizes, colours) is shown plain (reported). |
| BLOCK + INSERT | **block definition + block reference** (scale, rotation, mirror, attributes) | Exact when X and Y scale are equal. Copies with uneven X/Y scale are exploded exactly (circles become exact ellipses), reported. MINSERT becomes separate copies (reported). |
| ATTDEF | attribute definition | Exact. Hidden ones are left out (reported). |
| DIMENSION (rotated, aligned, radius, diameter, angular 2-line and 3-point) | **Studio dimension** (updates when its points move); text height from the dimension style × DIMSCALE | Measurements exact. The text position is recalculated by the Studio. Text with added words ("R<> TYP") keeps its words with the measured value filled in, and no longer updates (reported). |
| DIMENSION (ordinate and others) | lines and text from the dimension's own block | Simplified (reported) |
| LEADER | leader; its MTEXT note (group 340) becomes the leader's text | Exact |
| HATCH (pattern or solid; polyline or edge boundaries; islands) | hatch with the same pattern, scale and angle | The pattern scale is worked out from the pattern lines in the file, so it is right whatever pattern file AutoCAD used. Curved boundaries follow the curve in 5° steps (reported). Patterns the Studio doesn't have are shown as ANSI31 (reported, with the name). Gradients become solid (reported). |
| SOLID, TRACE | filled area | Exact |
| 3DFACE | outline in plan | Simplified (reported) |
| ACAD_TABLE | lines and text from its block | Simplified (reported) |
| POINT, XLINE, RAY, IMAGE, WIPEOUT, MLINE, REGION, 3D solids, MULTILEADER, TOLERANCE, OLE, underlays | — | **Left out, each counted in the report** |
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
| text | TEXT, or MTEXT when it has a box width or several lines (`\P`) |
| dimension | DIMENSION (with its definition points), plus an anonymous `*D` block holding the lines, arrows and text exactly as the Studio draws them |
| leader | LEADER, linked by handle to an MTEXT note |
| hatch | HATCH with its pattern lines (already scaled and rotated, as AutoCAD writes them). Scale group 41 is relative to acad.pat for inch/foot files and acadiso.pat for metric ones. |
| block, block reference, attribute definition | BLOCK_RECORD + BLOCK, INSERT with ATTRIB + SEQEND, ATTDEF |
| layers | LAYER (colour, true colour, off, locked, line type, line weight, plot) |

The file contains:
- the full table set: VPORT, LTYPE (Continuous, Dashed, Hidden, Center, Dot), LAYER, STYLE, VIEW, UCS, APPID, DIMSTYLE, BLOCK_RECORD;
- `*Model_Space` and `*Paper_Space`;
- the root dictionary, ACAD_GROUP, ACAD_LAYOUT with the Model and Layout1 LAYOUT objects, and the plot-style dictionary with its placeholder;
- `$HANDSEED`, `$INSUNITS`, `$MEASUREMENT` and the extents.

Numbers are written as the shortest text that reads back to exactly the same value. Text is ASCII; other characters are
written as `\U+XXXX`.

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
