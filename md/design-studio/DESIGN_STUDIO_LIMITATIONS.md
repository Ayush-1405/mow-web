# Mood Design Studio — Known limitations (Phase 1–2)

The full feature register (with status per feature) is in the app: Help › Feature status (`frontend/src/studio/features.js`).

## Not built yet (shown disabled in the menus and ribbon, with their phase)
- Trim, extend, offset, fillet, chamfer, arrays, stretch, join, break, explode, ellipse, spline, polygon, hatch (Phase 3).
- Text, dimensions, leaders, tables, blocks, constraints, polar tracking, object tracking, dynamic input (Phase 3).
- Reference images and named views (Phase 4). (DXF import/export, paper layouts and vector PDF plotting are built — see DXF_COMPATIBILITY_REPORT.md and PLOT_PDF_REPORT.md.)
- Layouts: no drawing on the sheet itself, no per-viewport layer freeze, standard title block only (the company's own title block needs its file), Helvetica only in PDFs.
- Architecture in 2D is built (walls, doors, windows, rooms, floors, ceilings, levels, symbols, schedules, wiring: ARCHITECTURE_OBJECTS.md).
  3D (KERNEL_EVALUATION.md): walls with openings, floors, ceilings, columns, beams, furniture and fittings in a 3D view with
  materials' colours; sections and elevations made from it (8b). Sections and elevations: doors and windows show as their
  openings (no leaf, frame or glass yet); a drawing is made again on request (SECTIONUPDATE, or Update in Properties, which
  says when it is out of date), not by itself; straight section lines only; the cut is solid grey for every material; no
  level marks or dimensions on them; no slab between levels. Export for rendering: glTF binary (.glb, 8c), colours but no
  textures; not yet opened in the office's renderer. 3D solids drawn by hand (8e): BOX, EXTRUDE, REVOLVE (with Upright)
  only, in the plan's plane. Not built: EXTRUDE's Direction / Path / Taper, surfaces, a 3D UCS (solids drawn off the plan),
  UNION / SUBTRACT / INTERSECT of solids, PRESSPULL and the 3D gizmos, cylinder / cone / sphere / wedge / torus / pyramid
  commands; DXF writes a solid as its plan outline and DWG / DXF 3D solids are not read. Not started:
  furniture engineering, cutting lists / BOM, business workflow links, rendering, AI.
- DWG: the Studio has its own DWG reader (Owner decision 2026-12-01: no outside converter). It imports AutoCAD 2004 / 2010 / 2013 / 2018
  format files (AutoCAD 2004–2025). Not yet: the 2007–2009 file format, DWG export, password-protected drawings.
- DWG import keeps blocks as blocks (with attributes), dimensions as dimensions that update, the file's hatch patterns,
  leaders, points, wipeouts, rays and construction lines (2026-12-03). Simplifications (always counted in the import report):
  multiline text formatting inside the text is shown plain; splines given only by fit points are refitted; curved hatch
  boundaries follow the curve in short straight steps; SHX (single-stroke) fonts are shown with a TrueType font; curved
  leaders are drawn as the Studio's own smooth curve through the same points; a multileader becomes a leader with its note.
- DWG import does not bring in yet: raster images, paper-space layouts and their viewports, regions, multilines, 3D solids,
  surfaces and meshes, AutoCAD Architecture / MEP objects (none of the samples has any). Blocks the drawing does not use are
  left out.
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
