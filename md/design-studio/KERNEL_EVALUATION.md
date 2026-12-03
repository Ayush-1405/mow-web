# Mood Design Studio — 3D kernel evaluation (Phase 8, for the Owner's decision)

**Date:** 2026-12-03. **Status:** written for the Owner. Nothing has been installed or adopted. The Studio adds no library
without the Owner's approval.

## What 3D has to do for Mood of Wood

1. **Show the drawing in 3D:** the walls, doors, windows, floors, ceilings and furniture already drawn in 2D (Phase 7), from
   the same model, so a change in the plan changes the 3D. This is the roadmap's test: "3D dimensions equal the 2D model; an
   edit in 2D updates 3D".
2. **Cut solids:** door and window openings through walls, hinge and handle holes, cut-outs in panels.
3. **Later phases:**
   - furniture panels with their real thicknesses (Phase 7 of the roadmap: furniture engineering);
   - cutting lists and boards from the same panels (manufacturing);
   - files a render worker can use (rendering).
4. **Run in the browser on the office computers**, inside Staff Pilot, with nothing sent to an outside service.

Two kinds of software are needed for this:
- **A viewer**, which draws 3D on screen.
- **A geometry kernel**, which builds and cuts the solids.

## The candidates (checked 2026-12-03 from the npm registry and the package listings)

| Library | What it is | Licence | Size the browser downloads | Last update |
|---|---|---|---|---|
| **three** 0.187.0 | The standard web 3D viewer (WebGL) | MIT | about 0.6–0.7 MB of the library is used in practice (the full package is 21 MB with examples) | Oct 2026 |
| **manifold-3d** 3.5.5 | Mesh kernel: solid booleans (union, cut, intersect) that always give a closed, valid solid; extrude and revolve; 2D polygon booleans | Apache-2.0 | 0.54 MB engine + 0.08 MB glue | Nov 2026 |
| **replicad** 1.2.1 + its OpenCascade build | Exact solid modelling (B-rep): fillets, chamfers, exact arcs, STEP files | MIT wrapper; the engine is LGPL-2.1 | 22.5 MB engine | Nov 2026 |
| **opencascade.js** 1.1.1 | The full OpenCascade engine | LGPL-2.1 | 65.9 MB engine | 2023 (no release since) |
| **@jscad/modeling** 2.13.0 | Pure-JavaScript solid booleans (BSP trees) | MIT | about 1.6 MB package | Nov 2026 |
| **three-bvh-csg** 0.0.19 | Fast booleans on three.js meshes | MIT | about 1.4 MB package | Nov 2026; still a 0.0.x version |

For scale: the largest pieces of Staff Pilot today are between 0.2 and 0.4 MB each.

## How they compare for this work

| Need | three + Manifold | three + replicad (OpenCascade) | JSCAD | three-bvh-csg |
|---|---|---|---|---|
| Walls with openings, slabs, furniture panels (flat faces) | Yes, exact to the millimetre (flat faces are exact in a mesh) | Yes | Yes | Yes |
| Curved walls, round tables | As fine facets (we already draw curved walls as pieces within 0.05 mm) | Exact curves | Facets | Facets |
| Cuts always give a valid solid | **Yes, by design** | Yes | Usually; fails on some touching faces | Not guaranteed |
| Fillets / rounded edges, STEP files for engineering CAD | No | **Yes** | No | No |
| Download | **0.6 MB** | 22.5 MB | 1.6 MB | 1.4 MB |
| Speed of booleans | Fast (C++ compiled to WebAssembly) | Slower | Slow on large models | Fast |
| Licence duties | Keep the Apache notice | LGPL: ship the engine as a separate file, give its notice and source on request | None beyond MIT | None beyond MIT |

## Recommendation

**Use three.js for the 3D view and Manifold for the solids, with the Studio's own drawing staying the master copy.**

- The 3D is worked out from the 2D model:
  - a wall is extruded from its outline, and its openings are cut out;
  - floors and ceilings become slabs;
  - furniture symbols become simple boxes at their real size, until furniture engineering gives real panels.

  The 3D is never edited on its own, so it cannot disagree with the drawing.
- Interior and furniture work is almost all flat faces, where a mesh kernel is exact. Manifold is small (0.6 MB), fast, has
  a permissive licence, and its cuts always give valid solids.
- Manifold's 2D polygon booleans could also replace the hand-written polygon code the Studio uses today. The
  `polygon-clipping` package was declined earlier, so that is the Owner's call too.
- **Not now: OpenCascade (replicad).** Only exact rounded edges and STEP files for engineering CAD need it. If the factory
  ever needs STEP, it can be added later as an optional add-on that loads only when that export is asked for. The 22.5 MB
  download would then affect only that export.
- **Not chosen:** JSCAD (slower, less robust on touching faces); three-bvh-csg (cuts not guaranteed valid, pre-1.0).

## What has not been done yet (honest position)

- **Nothing has been installed, measured or benchmarked.** The sizes above come from the package listings, and the
  capabilities from each project's documentation. None of it has been tried inside the Studio yet.
- The comparison table is a judgement from those sources, not test results.

## If the Owner approves: the proof before anything is built on it

1. Install exactly `three@0.187.0` and `manifold-3d@3.5.5`. They load only when the 3D view is opened, so 2D users download
   nothing more.
2. Build a small prototype in its own worktree: the walls, openings, floors and ceilings of a test drawing shown in 3D.
3. Measure it and write the results down:
   - load time;
   - time to build 100 walls with 50 openings;
   - triangle count;
   - memory.
4. Check the roadmap's acceptance tests with numbers worked out by hand:
   - every 3D size equals the 2D model within 0.01 mm;
   - a wall moved in 2D moves in 3D in the same step;
   - an opening's hole is exactly its width × height.
5. Report the measurements to the Owner before Phase 8 proper starts. If they disappoint, the evaluation is reopened.

**Decision needed from the Owner:** approve installing `three@0.187.0` and `manifold-3d@3.5.5` for the prototype, or choose
another option above.
