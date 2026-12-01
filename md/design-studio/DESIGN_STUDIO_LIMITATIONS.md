# Mood Design Studio — Known limitations (Phase 1–2)

The full feature register (with status per feature) is in the app: Help › Feature status (`frontend/src/studio/features.js`).

## Not built yet (shown disabled in the menus and ribbon, with their phase)
- Trim, extend, offset, fillet, chamfer, arrays, stretch, join, break, explode, ellipse, spline, polygon, hatch (Phase 3).
- Text, dimensions, leaders, tables, blocks, constraints, polar tracking, object tracking, dynamic input (Phase 3).
- Reference images and named views (Phase 4). (DXF import/export, paper layouts and vector PDF plotting are built — see DXF_COMPATIBILITY_REPORT.md and PLOT_PDF_REPORT.md.)
- Layouts: no drawing on the sheet itself, no per-viewport layer freeze, standard title block only (the company's own title block needs its file), Helvetica only in PDFs.
- Walls/rooms/doors/windows (5), 3D (6), furniture engineering (7), cutting lists/BOM (8), business workflow links (9),
  rendering (10), AI (11).
- DWG: the Studio has its own DWG reader (Owner decision 2026-12-01: no outside converter). It imports AutoCAD 2004 / 2010 / 2013 / 2018
  format files (AutoCAD 2004–2025). Not yet: the 2007–2009 file format, DWG export, password-protected drawings.
- DWG import simplifications (always counted in the import report): blocks are exploded into plain geometry; dimensions arrive
  as their drawn lines and text (not associative); ellipses, splines and arcs in stretched blocks become fine polylines;
  polylines with arc segments are split into lines + arcs; wide polylines are thin; gradient hatches become solid colour;
  colour-book colours use the nearest standard colour; text uses a standard font with approximate width.
- DWG import does not bring in yet: pattern hatches, leaders / multileaders, images, wipeouts, points, paper-space layouts.
- Company drawings usually have no units saved; the import suggests units from the dimension text (inch marks → inches)
  and the person confirms before importing.

## Behaviour to know
- On screen, linetype dash patterns are drawn at a fixed screen size. In plots they are measured on paper (PLOT_PDF_REPORT.md).
- Lineweight display (LWT) approximates 96 dpi on screen.
- The drafting workspace is desktop-first: it needs a mouse, keyboard and a wide screen. The launcher list works on phones.
- Grip editing is drag-to-move (click-hot-grip-then-click is not implemented).
- Drawings are stored compressed (v3_38). The server checks size and format but does not read inside the drawing; every
  object is validated in the browser when it is opened (nothing is dropped silently).
- Local recovery copies are limited to drawings under ~4.5 MB of JSON (browser storage); bigger drawings rely on the server autosave every 15 s.
- One person editing at a time per drawing: a second person's stale save is refused (conflict banner offering "save as copy"); there is no live co-editing.
- Read-only revision tabs cannot be edited; "Save as copy" makes an editable drawing from them.
- Performance (measured): with the whole drawing in view, a full redraw takes ~21 ms at 10,000 objects and ~91 ms at 50,000
  (Edge 158, i7-11850H). Zoomed in, culling brings 50,000 objects to ~6 ms. Mouse moves redraw only the light overlay.
  A spatial index / cached paths for very large drawings is planned before Phase 4 imports big DXF files.

## Not yet verified by people
- No designer has used it yet — usability testing with the design team is required before calling Phase 1–2 complete.
- Tests ran against a rolled-back copy of the live database and an in-memory server stand-in in the browser; the live
  database gets v3_36 only through the Owner's release.
