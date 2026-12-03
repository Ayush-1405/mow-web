# Mood Design Studio — draw commands, second set (spec §8)

**Date:** 2026-12-02. **Code:**
- `frontend/src/studio/core/commands.js`: the commands.
- `core/entities.js`: the new objects.
- `core/modify.js`: walking along curves; trimming construction lines.
- `render/renderer.js` and `render/plot.js`: screen and PDF.
- `io/dxfExport.js`, `io/dxfImport.js` and `io/dxf/read.js`: DXF.

**Tests:**
- `tests/studio_draw_more.test.mjs` (19 tests).
- `dev/e2e_draw2.mjs` (Edge, 23 checks).
- The command sweep.

All of these are in **Draw** menu. The ribbon (Home › Draw) has Point, Xline, Rev cloud and Wipeout.

## Commands

| Command (alias) | What it does |
|---|---|
| POINT (PO) | Places a point object at each click; Enter finishes. The look comes from **PDMODE** (dot, +, ×, tick; add a circle or a square) and **PDSIZE**. The **Node** snap (OSMODE 8, on by default) catches points. |
| DIVIDE (DIV) | Pick a line, arc, circle, polyline, ellipse or spline, then give the number of parts. Open objects get n−1 points. Closed objects get n points, starting at their start: a circle starts at 0°, a closed polyline at its first corner. **Block** places a block copy at each mark instead, turned along the object if you answer Yes. One undo step. |
| MEASURE (ME) | Like DIVIDE, but places a mark every given length. It starts from the end nearer to where you picked the object, as AutoCAD does. |
| XLINE (XL) | Construction lines that are infinite both ways. Options: through two points, **Hor**, **Ver**, **Ang**, **Bisect** (vertex, start, end) and **Offset** (distance or Through, from a line, construction line, ray or straight polyline segment). |
| RAY | Infinite from a start point, through each point you click. |
| DONUT (DO) | A filled ring: inside and outside diameters, then the centres. Inside 0 gives a filled disc. The diameters are remembered. A donut is a closed polyline with a **width**, so Properties shows the width and lets you change it. |
| REVCLOUD | Revision cloud. Modes: **Rectangular** (two corners), **Polygonal** (corners, Enter to close), and **Object**. Object turns a closed polyline, circle, ellipse or closed spline into a cloud, in one undo step. **Arc length** sets the size of the arcs. The arcs bulge outwards. |
| BOUNDARY (BO) | Click inside closed areas to get closed polylines around them, islands included. The objects themselves stay. |
| WIPEOUT | An area that hides what was drawn before it, on screen and in plots (white paper). Draw it by clicking corners (Enter to close), or from a closed straight-sided **Polyline** (it asks whether to erase the polyline). **Frames**: On, Off, or Display but not plot (WIPEOUTFRAME). With frames off, click inside a wipeout to select it. |
| DRAWORDER (DR) | Moves the selected objects to the Front or the Back, or Above / Under chosen objects. Their own order is kept. One undo step. |
| TEXTTOFRONT | Brings text, dimensions, leaders, or all of them in front of everything else, for example over a wipeout or a hatch. |

At any "Select objects" prompt you can now type **L** to take the last object drawn (AutoCAD's Last).

## How the new objects behave

- **Construction lines and rays.**
  - Zoom extents leaves them out, as in AutoCAD. On screen and in PDF plots they are drawn only as far as the view or viewport reaches.
  - TRIM works on them. Cutting an XLINE on one side leaves a ray; cutting out its middle leaves two rays. A ray leaves a line and a ray. OFFSET also works.
  - Where they cross other objects is exact, because they are cut to the other object's area before the crossing is worked out.
- **Points.**
  - With PDSIZE 0 (the default) a point keeps the same size on screen as you zoom: 5 % of the view height. A positive PDSIZE is a real size.
  - In a plot, PDSIZE ≤ 0 is worked out from the viewport's height. Use a real PDSIZE when the plotted size matters.
- **Polyline width.**
  - One constant width per polyline, the same in AutoCAD's group 43.
  - It is drawn on screen and in PDFs, picked anywhere on the band, and grows the extents by half the width.
- **Wipeouts in DXF.** AutoCAD's WIPEOUT object needs image classes the Studio does not write. Exported wipeouts are therefore white solid hatches, and the export report says so.
  - On paper they cover what is under them.
  - On AutoCAD's dark screen they show as white areas.

## DXF import

These were skipped or thinned out before. Now they are kept:
- POINT;
- XLINE and RAY;
- WIPEOUT: polygon or rectangle clip, converted from the DXF reference's pixel convention;
- a constant LWPOLYLINE width: group 43, or the same width on every vertex;
- `$PDMODE` and `$PDSIZE`.

Polylines whose width changes along them are kept without width, and the import report says so.

Since 2026-12-03 the Studio's own DWG reader decodes XLINE, RAY and WIPEOUT too, so DWG files bring them in as DXF files do. The 52 wipeouts of the sample drawings read bit-exactly. No sample has a ray or a construction line, so those two are decoded from the published layout and checked with a hand-made object only.

## Not done yet

- TABLE, REGION, MLINE, GRADIENT and HELIX.
- REVCLOUD **Freehand** and the calligraphy style. Freehand is refused with a pointer to Polygonal.
- BOUNDARY keeps arcs as short straight pieces, accurate to within 0.05 mm. AutoCAD keeps them as arcs.
- Polyline widths that change along the polyline (start and end width per segment).
- Not checked yet:
  - a wipeout from a real AutoCAD-saved DXF;
  - an exported DXF with points, construction lines or wide polylines opened in AutoCAD.
