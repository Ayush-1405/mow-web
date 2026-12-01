# Mood Design Studio — Roadmap

Dependency-driven: each phase starts only when the previous one is verified. Status values: Not Started / In Progress /
Implemented / Testing Required / Verified / Blocked / Deferred with Approval. "Implemented" ≠ "Verified".

| Phase | Scope | Acceptance criteria | Status |
|---|---|---|---|
| 0 Audit | Inspect repo, reuse plan, architecture, tests | Architecture doc; reuse list; decisions recorded | **Verified** |
| 1 Workspace foundation | Entry from Interior / R&D, full-screen workspace (header, menus, ribbon, tabs, properties, command line, layout tabs, status bar), server persistence, autosave, recovery, revisions, audit | DB tests pass; browser test opens/saves/reopens; conflict handled; recovery copy written | **Implemented** — DB + browser tests pass; needs designer testing on the live data and the Owner's release |
| 2 Manual CAD v1 | Line, polyline, rectangle, circle, arc; select (pick/window/crossing); move/copy/rotate/scale/mirror/erase; grips; snaps; ortho; grid; units & coordinates; properties; layers; undo/redo; pan/zoom; tabs | The 30-point list of spec §36 works in a real browser; geometry tests pass | **Implemented** — all automated tests pass; designer usability testing pending |
| 3 Advanced drafting | Trim, extend, offset, fillet, chamfer, arrays, stretch, join, break, explode, ellipse, spline, polygon, hatch, text/mtext, dimensions (associative), leaders, blocks (with attributes, nesting, cycle check), polar tracking, object tracking, more snaps, constraints | Each command has exact geometric tests (incl. arcs); dimensions update with geometry; block edits update instances | **In Progress** — batch 1 verified (TRIM, EXTEND, OFFSET, FILLET, CHAMFER, BREAK, JOIN, EXPLODE, ARRAY, POLYGON, TEXT, linear/aligned DIM); next: blocks, hatch, ellipse/spline, multiline text, angular/radius dims, leaders, STRETCH, polar/object tracking |
| 4 Migration & output | DXF import/export with import report; reference images/PDF; named views; paper layouts, viewports, scales, title blocks; vector PDF; batch plot | Real company DXF files round-trip with counted entities/layers; 1:50 plot measures 100 mm for 5000 mm | **In Progress** — DWG import, DXF import/export, layouts, viewports, title block, vector PDF (1:50: 5000 mm measured 100.0000 mm) and batch plot verified (TEST_REPORT §7, §15, §16); reference images and named views not started |
| 5 Architecture | Walls (joins), openings, doors, windows, rooms (areas with holes), columns, beams | Room / net wall areas match hand calculations; openings belong to walls | Not Started |
| 6 3D | Three.js viewport, cameras, linked 2D→3D from the same model, primitives, extrude, booleans (after kernel evaluation) | 3D dimensions equal 2D model; edit in 2D updates 3D | Not Started |
| 7 Furniture engineering | Panels, parametric templates, construction rules (versioned), materials, hardware | Company-verified examples reproduce exactly | Not Started (needs verified Mood of Wood construction rules) |
| 8 Manufacturing | Cutting lists, BOM, hardware lists, board optimisation (non-overlap proven), exports | Lists match verified examples; nesting validated | Not Started |
| 9 Business integration | Approvals, working-drawings link, quotation/SOD, procurement requirements, inventory, factory job cards, Control Tower | Workflow tests per module; no duplicate masters | Not Started |
| 10 Rendering | Materials, lighting, render jobs (own workers), gallery | Render outputs tied to revision | Not Started |
| 11 Optional AI | Mood AI through the same command engine, preview + confirm | Works with AI fully disabled | Not Started |
| 12 Production readiness | Full regression, real drawings, usability, security, performance, backups | Sign-off by Owner | Not Started |

## Immediate next steps
1. Owner releases v3_36 (Prepare a release → approve with MFA).
2. Two or three designers try Phase 1–2 on real work; collect issues in Mood AI dev requests.
3. Collect 5–10 representative company DXF/DWG files (for Phase 4) and one verified wardrobe/kitchen construction example (for Phases 7–8).
4. Designers import their own DWGs and compare with AutoCAD; report anything wrong through Mood AI.
5. Phase 3: blocks kept as blocks, pattern hatches, TEXT command, TRIM / EXTEND / OFFSET / FILLET, associative dimensions.
6. Performance: spatial index before 100k-object imports (sample A import is 77,700 objects).
