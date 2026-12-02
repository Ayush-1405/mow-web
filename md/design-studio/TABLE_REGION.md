# Mood Design Studio — tables and regions (spec §8)

**Date:** 2026-12-02.

**Code:**
- `frontend/src/studio/core/entities.js`: the table and region objects and how they are drawn.
- `core/table.js`: table edits.
- `core/region.js`: loops and the region operations.
- `core/commands.js`: TABLE, TABLEDIT, REGION, UNION, SUBTRACT, INTERSECT, and the BOUNDARY option.

**Tests:**
- `tests/studio_table_region.test.mjs` (16 tests).
- `dev/e2e_table_region.mjs` (Edge, 18 checks).
- The command sweep (6 new scenarios).

## Tables

| Command (alias) | What it does |
|---|---|
| TABLE (TB) | Asks for the number of columns, the number of data rows, then the top-left corner. **W** sets the column width; **H** sets the data row height in lines. You then type the cells in reading order (title, header cells, data cells). See the details below. |
| TABLEDIT | Click a cell, then press Enter to type its text, or choose an option; the options are listed below. Each change is one undo step, and the command keeps asking for cells until you press Enter. |

TABLE details:
- **Typing the cells.** Enter leaves a cell empty, `.` stops typing, and `\P` starts a new line inside a cell.
- **Undo.** The table and everything typed into it are one undo step. Esc keeps what is already typed.
- **Defaults.** The text height is TEXTSIZE, or the current text style's fixed height. The column width starts at about 14 × the text height. The settings are remembered.

TABLEDIT options:
- **Empty:** clears the cell.
- **Align:** TL, TC, TR, ML, MC, MR, BL, BC, BR, or Default (the row's own alignment).
- **Row Above, Row Below, Delete Row.**
- **Column Left, Column Right, Delete Column.**
- **Merge:** click the cell at the other corner of the range.
- **Unmerge.**
- **Width:** of the cell's column.
- **Height:** the least height of the cell's row.

How a table looks and behaves (AutoCAD's Standard table style):
- **The title row.** It spans every column and its text is 1.4 × the cell text (Standard: 0.25 against 0.18). Title and header text sit in the middle of the cell; data text is top-centre.
- **Margins and wrapping.** The cell margin is a third of the text height. Long text wraps to the cell width, and its row grows to fit it. A row is never shorter than its least height.
- **Selecting.**
  - Click on a border, or anywhere inside the table, to select it.
  - Properties shows rows (with title and header), columns, size and position, and lets you change the **text height** (the least row heights scale with it).
- **Grips.**
  - The insertion point moves the table.
  - The grip at the right end of each column (top edge) sets that column's width.
  - The grip at the bottom of each row (left edge) sets that row's height.
- **Editing it with other commands.**
  - MOVE, COPY, ROTATE and SCALE work.
  - MIRROR keeps the text readable, as AutoCAD does with MIRRTEXT 0: the table moves to the mirrored place, columns in their order.
- **EXPLODE** gives lines and text.
- **HATCH** can fill a cell.
- **Merging and inserting.**
  - Merging cells joins their texts into the top-left cell.
  - A merge that cuts an existing merged range grows to take it in.
  - New columns widen a title that spans the table.
- **DXF.** A table is written as its lines and texts, and the export report says so. AutoCAD's own table object (ACAD_TABLE) needs a table style object and cell records that the Studio does not write.
- **Tables from AutoCAD.** They still come in as lines and text, as before.

## Regions

| Command (alias) | What it does |
|---|---|
| REGION (REG) | Turns closed objects into regions: closed polylines, circles, full ellipses, closed splines, and lines, arcs or open polylines that close a loop end to end. The objects are replaced, as AutoCAD does by default. A loop that crosses itself is refused and the message says so. One undo step. |
| UNION (UNI) | Joins regions into one. Areas that do not touch stay separate parts of the same region, as AutoCAD does. |
| SUBTRACT (SU) | First the regions to cut from (joined into one), then the regions to cut away. Those are used up. |
| INTERSECT (IN) | Keeps only the area that every selected region shares. When there is none, the regions are deleted (AutoCAD: "null region – deleted"). |
| BOUNDARY › **Object type** | **Region** makes regions instead of polylines. |

How a region looks and behaves:
- **Drawing and picking.** It is drawn as its outline; outer loops and holes are kept. It is picked by clicking on its outline, not inside it, as in AutoCAD.
- **Properties.** Shows the loops (outer and holes), the area and the perimeter.
- **Editing.**
  - Grips move each corner.
  - MOVE, ROTATE, SCALE and MIRROR keep outer loops counter-clockwise and holes clockwise.
  - EXPLODE gives lines and arcs.
- **Hatching.** HATCH › Select on a region fills its area and leaves its holes empty. Clicking inside a region also finds its edges.
- **UNION, SUBTRACT and INTERSECT keep arcs as arcs.**
  - The pieces of one circle are fitted back into one arc with the circle's radius.
  - Two overlapping circles give two 240° arcs. A slot gives two straight sides and two half circles.
  - The points where outlines cross are within 0.002 mm of the exact crossing.
  - Areas match the exact values to 0.001 mm² in the tests.
- **How the region operations were built.** Written in the Studio. The free `polygon-clipping` library was considered, but installing it was refused by this session's safety check.
  - The tests cover: overlaps, shared edges (the shared side disappears), corners that only touch (two separate areas), holes, notches, the same shape twice, a 3 × 3 grid of squares, turned squares, circles and slots.
- **DXF.** A region is written as closed polylines, one per loop, and the export report says so. AutoCAD's REGION holds ACIS solid-modelling data. Regions in AutoCAD files are still left out (and counted) on import.

## Fixed on the way

- **A closed polyline with only two vertices and arcs** is AutoCAD's own way to draw a circle or a donut as a polyline. It now draws and measures whole. Before, only its first half counted, and DXF import dropped the second half. The same applied to a polyline closed by PEDIT after converting an arc.

## Not done yet

- **Tables:**
  - table styles (TABLESTYLE);
  - formulas and fields in cells;
  - blocks in cells;
  - cell borders and fills per cell;
  - double-click to edit a cell (TABLEDIT does it);
  - real ACAD_TABLE in DXF, in and out.
- **Regions:**
  - MASSPROP (area, centroid, moments);
  - REGION in DXF / DWG (ACIS data);
  - 3D solids for UNION, SUBTRACT and INTERSECT (Phase 8).
- **Not checked yet:** an exported DXF with tables and regions opened in AutoCAD.
