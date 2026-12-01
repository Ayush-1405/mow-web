# Mood Design Studio — paper layouts and PDF plotting report

**Date:** 2026-12-01. **Branch:** `studio-layout`.

Layouts, the plot engine and the PDF writer are the Studio's own code and run inside the browser. No outside service or library
is used, and nothing leaves the computer:
- `frontend/src/studio/core/layout.js`: sheets, scales, viewports, title block and checks;
- `render/plot.js`: draws a sheet;
- `io/pdf.js`: writes the PDF.

The same plot code paints the layout tab on the screen and writes the PDF, so what is on the tab is what prints.

## How to use

1. **Make a layout:**
   - click **+** next to the *Model* tab (or Output › New layout, or `LAYOUT` then `N`);
   - you get an A3 landscape sheet (Tabloid for inch drawings) with a border, a title block and one viewport;
   - the viewport shows the whole drawing at the largest standard scale that fits.
2. **Page setup panel** (right side, while a layout tab is open):
   - paper size: ISO A4–A0, Letter, Tabloid, ARCH C and D;
   - orientation, plot style (monochrome or colour) and border margin;
   - title block fields;
   - the viewports.
3. **Viewports:**
   - choose a scale (1:1 … 1:5000, or architectural 1-1/2" … 1/32" = 1'-0", or type any scale such as `1:30`);
   - set the centre (in drawing units), position and size (mm);
   - *Show whole drawing* chooses the best scale and centres the drawing; *Centre* keeps the scale and centres the drawing;
   - *Fit to free area* resizes the viewport to the free area; you can also delete a viewport;
   - with the mouse: **drag a viewport to move it** (whole millimetres), **Ctrl+drag to pan the drawing inside it**.
   - `MVIEW` adds a viewport from two clicks on the sheet (to 0.1 mm), or press Enter to fill the free area.
4. **Plot:**
   - Ctrl+P, File › Plot to PDF…, or `PLOT`;
   - on a layout tab it plots that layout;
   - on the Model tab it plots the whole drawing on a chosen paper, *Fit to paper* or at a standard scale (with a warning if the
     drawing will not fit);
   - the PDF downloads and the dialog shows the paper, scales and object count.
5. **Batch plot:** `PUBLISH` (File › Publish…). Tick the layouts and they go into one PDF, one page per layout, each at its own
   paper size.
6. **Layouts by command:** `LAYOUT` with New, Copy, Rename, Delete, Set (a layout, or `Model`) and ? (list). Names are unique and
   "Model" is reserved. Every change, including moving a viewport, is one undo step.
7. On a layout tab only commands that make sense there run (LAYOUT, MVIEW, PLOT, PUBLISH, PAGESETUP, UNDO, REDO, SAVE, LAYER,
   DIST, CAL and the like). Drawing commands say "works in model space".

## What a plot contains

| Item | Rule |
|---|---|
| Scale | A viewport at 1:N shows model space at exactly 1/N: 5000 mm at 1:50 is 100 mm on paper. Paper space is always millimetres. |
| Layers | Only layers that are **on** and set to **plot** are printed (layer manager "Plot" column). Layers inside blocks follow the same rule. |
| Line weight | The layer's or object's line weight in mm on paper (default 0.25 mm, minimum 0.05 mm). |
| Line types | Dashed 6/3 mm, Hidden 3/1.5 mm, Center 12/2/2/2 mm, Dot (round dots every 1.5 mm), measured on paper. |
| Colour | Monochrome: everything black. Colour: layer and object colours, with white and near-white printed black. |
| Curves | Circles, arcs and ellipses are written as Bézier curves, 45° each, within 0.0005 % of the radius. Splines are written as fine polylines. |
| Text | Real, selectable PDF text at the drawing's text height × scale, keeping alignment, rotation, width factor and oblique angle, in the text style's font (since 2026-12-01): Arial → Helvetica, Times New Roman → Times, Courier New → Courier (standard PDF fonts, nothing embedded); any other font is embedded as a TrueType font program only when the browser may read the computer's font file (it asks once) and the font's licence flag (OS/2 fsType) allows embedding; otherwise Helvetica stretched to the real font's width. The dialog lists how each font was written. Characters outside the PDF's standard set (WinAnsi, which includes Ø ± ° € and accented Latin letters) print as "?" and are counted in the dialog. |
| Hatches | Pattern lines exactly as on screen. Solid hatches and solid fills are filled. A hatch too dense to compute line by line prints as a light tint, counted in the dialog. |
| Dimensions, leaders, blocks, attributes | As drawn on screen, at the plot scale. |
| Viewport | Clipped exactly to its rectangle. Its frame is optional ("Plot frame"). |
| Sheet | Border at the margin (0.5 mm line). Title block 180 × 40 mm at the bottom right with company, project, client, drawing title, drawing no., scale (filled automatically from the viewports), revision, date, drawn, checked and sheet. Long values shrink, then are cut with "…". |
| File | PDF 1.4, one page per layout at the true paper size, Flate-compressed (embedded fonts too), title and subject set. |

## Evidence (tests run 2026-12-01)

| Test | Result |
|---|---|
| **Spec measurement:** a 5000 mm line in a 1:50 viewport is read back from the PDF content | **100.0000 mm**, at the expected position (70, 135) mm on the sheet, in node and in the real browser |
| 1:100 and 1:20 | 50 mm and 250 mm |
| Imperial: 12 ft at 1/4" = 1'-0" | 216 pt = 3 in exactly |
| Circle R1000 and arc R2000 at 1:50: each curve sampled every 5 % | All points within 0.0002 mm of the true radius (20 / 40 mm) |
| Text "KITCHEN" height 250 at 1:50, centred | 5 mm font; left edge = centre − half the Helvetica width |
| Line weight 0.5 mm, dashes, a no-plot layer, an off layer, monochrome vs colour | As set; the two layers are not printed |
| Objects outside a viewport are not written; the viewport clips | pass |
| Title block: every field, the automatic scale cell, long values shrunk / cut | pass |
| 2 layouts (A3 landscape + A4 portrait), compressed and uncompressed: opened by **pdf-lib**, an independent PDF library | 2 pages with the right sizes and title; the same drawing either way |
| File structure: every cross-reference offset points at its object, stream lengths exact, special characters escaped | pass |
| LAYOUT New / ? / Copy / Rename / Set / Delete, name checks, undo of each, MVIEW only on a layout | pass |
| **The 4 real company drawings** each plotted on A1: opened by pdf-lib, and every object on a plotted layer written | Samples 1–4: 6,488 / 8,881 / 23,501 / 7,265 objects in 65–216 ms, 0.2–0.7 MB. Sample 1 has 49,711 objects on 2 layers that are off in the drawing; they are not plotted, as in AutoCAD. |
| **Real browser** `dev/e2e_layout.mjs`: + tab, white sheet on screen, page setup, scale 1:50, title typed, a model command refused on the layout, mouse drag (move) and Ctrl+drag (pan) of a viewport, Ctrl+Z, MVIEW by two clicks, Ctrl+P, the downloaded PDF opened by pdf-lib and **measured: 100.0000 mm**, PUBLISH of 2 layouts (2 pages), undo/redo of a layout, close and reopen (layouts kept), model plot *Fit to paper* measured (390.000 mm across the free width) | 24 / 24 pass |
| The downloaded PDF opened in **Microsoft Edge's own PDF viewer** (a separate renderer, PDFium) and looked at | Border, both viewports, circles, text and title block drawn correctly (screenshot checked by eye, not automated) |
| Command sweep: LAYOUT, MVIEW, PLOT, PUBLISH, PAGESETUP by name, node and browser | pass |

## Not done yet

- **The company's own title block.** The title block is a standard Studio one with editable fields. Using the office's own title
  block drawing, with its attributes filled from the fields, needs that drawing.
  - **Please:** put the company title block (DWG or DXF, A3 and/or A1) into `design-samples/` (it is never committed).
- **Not yet printed on a physical printer and measured with a scale rule.**
  - **Please:** print a plotted PDF at *Actual size / 100 %* and measure a known length.
  - Browsers and PDF viewers default to "Fit to page", which changes the scale. The plot dialog says to choose 100 %.
- Drawing on the sheet itself (notes, revision clouds in paper space), per-viewport layer freeze, rotated or polygonal viewports,
  named page setups, plot stamp, PDF layers, layouts in the DXF export, and sending to a printer directly (print the PDF instead).
- Characters outside WinAnsi (for example Devanagari) print as "?", and the dialog counts them. Unicode text (a font subset with
  Identity-H encoding) is a later step. Variable fonts (Bahnschrift) and font collections (.ttc) are not embedded.
