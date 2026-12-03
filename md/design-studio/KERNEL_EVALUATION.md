# Mood Design Studio — 3D kernel evaluation (Phase 8, for the Owner's decision)

**Date:** 2026-12-03. **Status:** the Owner approved three + Manifold for a measured prototype (2026-12-03); the prototype is
built and measured (see "Prototype results" at the end). Phase 8 proper waits for the Owner to accept these results.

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

## Owner's decisions (2026-12-03)

1. **Approved:** three.js and Manifold for a measured prototype.
2. **manifold-3d version:** `manifold-3d@3.5.5`, the version first approved, installs 61 further packages for its command-line
   tools, including the native image library `sharp` and glTF tools, although the browser only loads `manifold.js` and
   `manifold.wasm`. The Owner chose **`manifold-3d@3.2.1`** instead: the same 3.x kernel with no dependencies at all.
3. **Installed (exact versions):** `three@0.187.0` and `manifold-3d@3.2.1`. The lockfile gained these two packages only.
   `npm audit` lists no finding in either. Its findings are all in packages the app already had: build tools,
   react-router, xlsx. They are a separate matter for the Owner.

## Prototype results (measured 2026-12-03)

**What was built:**
- `core/model3d.js` works out the solids from the 2D drawing, so the 3D can never disagree with the plan:
  - **walls:** their joined plan bodies, extruded on their level;
  - **openings:** each door, window and opening cut out with the same footprint the plan cuts, curved walls included,
    from sill to sill + height;
  - **floors:** their finish build-up;
  - **ceilings:** 12.5 mm false ceilings, or a 150 mm slab;
  - **columns and beams.**
- `screens/studio/view3d.jsx` is the 3D view (**3DORBIT**, aliases 3DO and VIEW3D; 3D Modeling tab and View tab ›
  3D view):
  - orbit with the left button, pan with the right, zoom with the wheel; Zoom to fit; Ceilings on / off;
  - it is rebuilt when the drawing changes, Ctrl+Z / Ctrl+Y included while it is open;
  - three.js and Manifold load only when it is opened. They are left out of the app's offline precache, so 2D users
    download nothing more. Both licence texts ship in `public/third-party-licenses/`.

| Measure | Result |
|---|---|
| Accuracy (node, exact numbers by hand) | Volumes and extents equal the 2D model within 1 mm³ / 0.001 mm: two rooms 230 × 3000 walls = 16,401,300,000 mm³; with a door 900 × 2100 and a window 1200 × 1200, 15,635,400,000; floor 2770 × 3770 × 50 from −50 to 0; ceiling at 2700 … 2712.5; a second level's wall at 3000 … 6000; every solid closed (each edge shared by two triangles) |
| An edit in 2D | Gives the new 3D: a door widened to 1000, the partition moved 500 (its solid at 3385 … 3615), a door added; Ctrl+Z / Ctrl+Y while the 3D view is open take the ceiling away and back |
| Build time, 100 walls with 50 openings (node, this laptop) | 45–48 ms, 2,000 triangles |
| Build time, the two-room test drawing (browser) | 23–48 ms the first time, 6–9 ms when rebuilt |
| First open in the browser (download from the local test server, kernel set-up, build) | 0.95–1.47 s (5 runs); opened again 0.12–0.31 s |
| Download when 3D is first opened | 366 KB compressed (three.js 154 KB, Manifold glue 20 KB, Manifold engine 192 KB); 1.15 MB uncompressed |
| Browser drawing | WebGL; the tests ran on software WebGL (no graphics card), so a real computer should be faster |

**Not measured:**
- the first open over the internet;
- a large real drawing (the samples have no walls drawn as walls);
- memory use;
- Firefox and Safari.

The view was looked at in Edge: walls with doors and the window cut, the floor seen through a door, the partition
joined cleanly.

**Proposed for Phase 8 proper**, if the Owner accepts these results:
- furniture symbols as solids at their real sizes;
- sections and elevations from the 3D;
- materials' colours;
- export for rendering (glTF);
- a larger performance test on a full flat.

## Phase 8a: furniture and fittings in 3D, materials' colours (2026-12-03)

- **Library symbols as solids** (`core/symbols3d.js`): each of the 38 symbols is a few boxes and cylinders at its real size,
  placed, turned and mirrored as its block is. These are massing models for the 3D view, not manufacturing data:
  - **furniture:** bed frame 300 high, mattress to 500, headboard 1000; wardrobe 2100; tables 750; sofa seat 420, back 800;
    kitchen counters 850 under the hob and sink; refrigerator 1700; WC and basin;
  - **light fittings:** hung from the ceiling of the room they are in (its CH), else from 2700; a downlight is a disc 30
    deep; a pendant drops 600; a fan hangs 400 down;
  - **electrical points:** plates at their mounting height. Switches and TV points at 1200, sockets and data points at 300,
    AC points at 2100, the switchboard at 1100–1300, the distribution board at 1500–2100.
- **Colours from the materials:**
  - a wall: its style's outer component (for example cement plaster), or its material;
  - a floor: its finish;
  - a ceiling: its material.
- **The 3D view:**
  - a "Furniture and fittings" switch;
  - light fittings glow slightly;
  - Zoom to fit now looks down at about 47°, into the rooms. At the old 32°, the walls hid the furniture standing against
    them.
- **By hand:**
  - a Queen bed at 1000,1000 spans 250 … 1750 × 1000 … 2950 × 0 … 1000; turned 90° at 3000,0 it spans 1050 … 3000 ×
    −750 … 750;
  - a downlight under a 2700 ceiling sits at 2670 … 2700, and at 2570 … 2600 when the ceiling is lowered to 2600;
  - a switch at 1200 … 1286.
- **To confirm with the Owner:** the furniture heights and mounting heights above.

## Phase 8b: sections and elevations (2026-12-03)

**What it does.** Sections and elevations are 2D drawings worked out from the 3D model (`core/section3d.js`), so they agree
with the plan when they are made.
- **SECTION** (aliases SECTIONPLANE, BLDGSECTIONLINEADD): draw the section line in plan, pick the side it looks to, give a
  name (A, B … offered) and a depth (All, or how far it sees), then click where the drawing goes.
- **ELEVATION** (aliases BLDGELEVATIONLINEADD, INTERIORELEVATION): click inside a room for its four interior elevations,
  numbered 1, 2, 3 … and titled with the room's name. Each is seen from that point along the room's own sides (its longest
  side's direction), as wide as the room plus the wall thickness either side, and as deep as the far wall's outside. With
  levels, an interior elevation shows its room's level only. Line gives one elevation from a line and a side (an outside
  elevation, say).
- **SECTIONUPDATE** (alias SECUP; Update in Properties): makes drawings again from the model as it is now. Properties shows
  each drawing as Up to date or Out of date; a change to the model or to the mark (its line, side or depth) makes it out of
  date. Renaming a mark changes its title at once.
- The ribbon: Architecture › Sections and 3D Modeling › Sections (Section, Elevations, Update drawings).

**How a view is made:**
1. The model's solids (core/model3d.js) are grouped: walls, columns and beams as one solid (so walls joined in plan show no
   joint line), floors, ceilings, and each furniture symbol as one. They are turned so that the viewer looks along the
   mark's side and clipped to the view's box: the mark's length across, its depth back (or the whole model), all heights.
2. **The cut** is each solid's cross-section on the line's plane (Manifold's slice). It is filled grey (#808080) and
   outlined heavy (0.35).
3. **What is seen beyond** is the solids' edges: a crease of more than 20°, or the outline of a curved face. Each is cut
   back wherever a face nearer the viewer covers it. This is exact hidden-line removal on the triangles (a uniform grid
   finds the faces near each edge), not a picture. Walls are drawn at 0.18 and furniture at 0.13. Pieces on one line are
   joined.
4. The drawing is a block. Its 0,0 is the mark's left end (as seen) at the ground floor's finished level; the title goes
   under it. The block is placed with that point where you click, and the mark keeps the block's id. The plan mark is
   drawn on the SECTION layer (elevations on ELEVATION). A section is a centre line with heavy ends, a filled arrow at each
   end and the name beyond it. An elevation is a circle with its number and a filled arrow. Labels are 2.5 × the drawing's
   text size and titles 2 × (250 and 200 mm at the default 100: 5 and 4 mm on paper at 1:50).
5. While the drawing's place is being picked, its lines are shown if the kernel is already loaded. Otherwise the command
   waits for it after the click (the first time on a page, about 1 s), so typed input is never lost.

**By hand** (`tests/studio_sections.test.mjs`, house of 230 walls 3000 high on centre lines 6000 × 4000, a partition at
x = 3000):
- a section at y = 2000 from x = −500 looking north: cut 385 … 615, 3385 … 3615, 6385 … 6615 × 0 … 3000. Beyond, the far
  wall's foot and top and the window X 4400 … 5600, 900 … 2100: exactly 8 lines;
- looking south: X = 6500 − x, and the door in the south wall at X 4550 … 5450 breaks the far wall's foot;
- a column in front of the window breaks the sill and head at X 4885 and 5115. A 600 wide wardrobe behind the wall shows
  only its two sides inside the window: X 4700 and 5300, 900 … 2100;
- interior elevations of LIVING from 1500,2000: looking north, the line runs x −115 … 3115 and is 2115 deep. It cuts the
  wall 0 … 230, the partition 3000 … 3230, the floor 230 … 3000 × −50 … 0 and the ceiling 2700 … 2712.5. Looking east,
  it cuts the south wall at the door's middle, so only above the door (2100 … 3000);
- after the window is moved 500, the drawing is out of date. SECTIONUPDATE puts the sill at 4900 … 6100 and the block's
  revision becomes 2. One undo takes away the mark, the block and the drawing together;
- a section line drawn through a room does not split the room;
- 40 rooms with 40 doors (24 m × 15 m): one section in about 90 ms (860 triangles, 56 lines).

**Measured in the browser** (headless Edge, software graphics): the first section on a page took 0.96 s, the kernel's
download and set-up included. After that, a section of the test house is made in 6–35 ms.

**Limits of this batch:**
- doors and windows are shown as their openings (no leaf, frame or glass in the model yet);
- a drawing is made again on request (SECTIONUPDATE or Update), not by itself, because the kernel is too slow to run on
  every edit;
- straight section lines only, with no jogs;
- the cut is solid grey for every material;
- no level marks or dimensions on the drawings;
- no slab between levels (the model has none), so an upper level's floor shows only as its finish.

**To confirm with the Owner:**
- the mark and title sizes;
- the grey cut;
- the line weights (cut 0.35, beyond 0.18 and 0.13);
- interior elevations seen from the clicked point (as Revit's) rather than from the room's middle.

## Phase 8c: export for rendering (glTF) (2026-12-03)

**What it does.** The 3D model is saved as a glTF 2.0 binary file (.glb) named after the drawing. Blender, D5 Render,
Twinmotion, Enscape, Unreal and three.js open this format. The file is written by the Studio's own code
(`core/gltf.js`), so no library was added.
- **Where:** GLTFOUT (aliases EXPORTGLTF, GLBOUT), File › Export glTF (3D, for rendering), Output › Export › glTF (3D),
  3D Modeling › View › Export glTF.
- **What goes in:** everything: walls with their openings, floors, ceilings, columns, beams, furniture and fittings. The 3D
  view's Export glTF button saves what the view shows (its Ceilings and Furniture and fittings switches).
- **Axes and units:** metres, Y up. Drawing x → x, height → y, drawing y → −z: a turn, not a mirror, so the faces still
  point outwards. The middle of the plan goes to 0, 0, and the ground floor's finished level stays at height 0. The move is
  kept in the scene's extras (originMm), so the model can be put back in place.
- **Objects:** one node per object, under a node for each kind (Walls, Floors, Ceilings, Columns, Beams, Furniture, Light
  fittings, Electrical points). Walls are named "Wall e12"; a symbol is named after its block ("Queen bed 1500 × 1950"),
  with each of its solids as one primitive.
- **Materials:** one per material name and colour, named as the drawing's (Cement plaster, Vitrified tile 600 × 600,
  Gypsum false ceiling …), so a renderer's own materials can be put on by name. Each has its colour, not metal, rough 0.85.
  Colours are converted from sRGB to linear, as glTF requires. Light fittings glow.
- **Faces:** flat (each triangle has its own corners and normal), so walls look flat-faced.

**By hand** (`tests/studio_gltf.test.mjs`):
- the house of walls 6230 × 4230 × 3000 → x ±3.115, y 0 … 3, z ±2.115 m;
- its walls' volume from the file's triangles is 16.4013 m³ (the plan area 5,467,100 mm² × 3000);
- a Queen bed at 1000,1000 → x −2.75 … −1.25, z −0.95 … 1.0, 1 m high, three primitives;
- #cfc8b8 (cement plaster) → linear 0.6240, 0.5776, 0.4793;
- three.js's own glTF loader opens every file with the same objects and size;
- an empty model gives a valid empty file;
- 100 walls with 50 doors: 2000 triangles, 189 KB, written in a few ms (72 bytes a triangle).

**Not checked:**
- the file opened in Blender, D5, Twinmotion or Enscape (needs the office's software and a person);
- textures, doors' leaves and windows' glass (not in the model yet).

**To confirm with the Owner:** which renderer the office uses, and whether its importer wants anything else (for example
Z up, or millimetres).

## Phase 8d: performance on a full flat (2026-12-03)

**The flat** (`tests/fixtures/flat.mjs`, typed as commands):
- a 3-bedroom flat 12 × 10 m, two storeys;
- plastered brick outer walls 230 and partitions 115; 8 rooms a storey (BED 1, BED 2, LIVING, MASTER, KITCHEN, two baths,
  a walk-in), each with a floor and a false ceiling;
- 10 doors and 8 windows a storey, a column and a beam;
- 67 symbols a storey: furniture, downlights, fans, switches, sockets, AC points.

In all: 24 walls, 36 openings, 16 rooms, floors and ceilings, 134 symbols (246 objects), 10,824 triangles in 3D.

**Measured in node** (`tests/studio_flat_perf.test.mjs`; budgets in brackets):

| Step | Time |
|---|---|
| Typing the whole flat (every command, 2 storeys) | 0.56 s |
| Moving a partition: walls re-join; rooms, floors and ceilings follow, in one step | 20 ms (500) |
| The whole 3D model | 106–117 ms (3000) |
| A section through both storeys | 185–280 ms (3000) |
| The living room's 4 interior elevations | 223–236 ms (4000) |
| Writing the glTF file (896 KB) | 18–22 ms (1000) |

**Measured in the browser** (headless Edge, software graphics: slower than a designer's computer; `dev/e2e_flat_perf.mjs`).
The browser times include the test typing through the browser's own channel:

| Step | Time |
|---|---|
| Opening and drawing the flat | 0.42 s (6) |
| A zoom step with its redraw | 187 ms; an empty drawing takes 145 ms here (the browser's frame pacing), so the flat adds 42 ms (50) |
| MOVE of a partition, typed, with everything that follows | 1.2 s (1.5) |
| Undo | 0.8 s (1) |
| The 3D view the first time (kernel included) | 0.6 s (8) |
| An orbit drag | 1.3 s (2) |
| The glTF export | 1.0 s (5) |
| A section | 1.6 s (5) |
| 4 interior elevations | 1.1 s (5) |

**Checked by hand on the flat:**
- BED 2 is 3827.5 × 4827.5. After its partition moves 40 west it is 3787.5 × 4827.5: the walls ending at 4000 still end
  inside the moved partition, so they stay joined.
- The section at y = 2500 cuts:
  - the west outer wall 0 … 6000, both storeys as one solid;
  - the east wall 0 … 900, 2100 … 3900 and 5100 … 6000, around LIVING's window on each storey;
  - the partition 2100 … 3000 and 5100 … 6000, above BED 2's door;
  - the beam 2550 … 3000 and 5550 … 6000.
- Every solid in 3D is closed, and every symbol is inside the flat.
- The exported file is 12.23 × 6.05 × 10.23 m.

**Found and fixed:**
- **Clicking a wall selected the floor beside it.** With the whole flat on screen, the 6 px pick box is about 113 mm. A
  floor's (or room's) edge along a 115 partition's face is 57.5 mm from the wall's middle, and it beat the wall. A click
  inside a wall's body counted only as a weak hit (0.9 × the pick box) so that lines drawn over walls win. It now counts
  as a near-direct hit (0.15 ×); a line drawn on the wall later still wins. The test fails with the old rule.
- **The test's own mistakes,** corrected:
  - some furniture in the fixture faced out through the walls;
  - lights were set 800 from the middle of rooms too small for that;
  - the timing helper counted a message as a pass.

**Not measured:**
- a designer's own computer with a graphics card (expected faster than these figures);
- Firefox and Safari;
- memory use;
- a flat drawn by the office (none drawn as walls exists yet).

## Phase 8e: 3D solids drawn by hand (2026-12-03)

**What it does.** The 3D Modeling tab's Create group (and Draw › Box / Extrude / Revolve (3D solid)) makes 3D solids
directly, as AutoCAD does in the world XY plane seen from above. A solid is kept as what it is made from (core/solids.js):
its kind, sizes, profile, axis and angle. The 3D shape is built from those numbers each time, like every other object's,
so it is exact, small, and editable in Properties.

- **BOX:**
  - first corner, then the opposite corner, then the height;
  - Center (the box centred on the point, in height too);
  - Cube (one length, turned towards a picked point);
  - Length (a length, its direction from a picked point, then a width; a point on the right puts the box on the right);
  - 2Point (the height as the distance between two points);
  - a negative height goes down.
- **EXTRUDE (EXT):** each closed object becomes one solid: closed polylines (arcs kept), circles, full ellipses, closed
  splines, regions (their holes kept), and lines and arcs that close a loop.
  - Open objects and loops that cross themselves are left out, and the command says how many.
  - The height may be negative, or given by 2Point.
- **REVOLVE (REV):** closed objects turned about an axis.
  - The axis is two points, or Object (a line, or the nearest straight segment of a polyline), or X / Y (the drawing's axes).
  - The angle can be anything up to 360° either way. A positive angle turns by the right-hand rule about the axis, as
    AutoCAD's does.
  - STart angle and Reverse.
  - A profile that lies across the axis is refused, and the profile is kept.
  - **Upright** (the Studio's own option): the profile and the axis are read as an elevation, and the solid stands at the
    axis start with the axis vertical. This covers a turned leg, a round column with mouldings, or a vase. Without
    Upright, the solid lies in plan as AutoCAD's does: for a full turn, half of it is above the profile's plane and half
    below.
- **DELOBJ** (a drawing variable, AutoCAD's default 3): the profiles are deleted in the same undo step, or kept with 0.
- **In plan** a solid is drawn as its wireframe seen from above:
  - a box or an extrusion as its outline (a click anywhere inside it picks it);
  - a revolved solid as its profile where the turn starts, where it ends, and where it faces straight up or down, plus the
    path of each corner;
  - an upright one as the circles (or arcs) of its corners and its radial ends.
- **Editing:**
  - MOVE, COPY, ROTATE, MIRROR and SCALE carry solids. SCALE scales the heights too. A mirrored solid is the same solid
    mirrored, not turned inside out.
  - One grip moves the whole solid.
  - Properties edits length, width, height, rotation, angle, start angle, Upright, elevation (above its level) and material
    (its colour in 3D and its name in the glTF file), and shows the profile area, the lowest and highest points, and the
    volume (exact, from the numbers).
- **Everywhere else:** solids appear in the 3D view, in sections and elevations (each its own cut, outlined and filled), in
  the glTF export (a Solids group: "Box e1", "Extrusion e3", "Revolved solid e5"), on levels, and in DXF (their plan outline;
  AutoCAD's 3DSOLID needs ACIS data). They never bound a room.
- **EXPLODE** gives an extrusion's or a revolved solid's profile back as a region, and a box's base as a closed polyline.

**Checked by hand** (`tests/studio_solids.test.mjs`, 9 tests; the solids built with the real kernel and measured):
- **Boxes:**
  - 1000 × 600 × 750 = 0.45 m³;
  - corners given the other way round give the same box;
  - Center gives z −375 … 375;
  - a cube towards 1000,1000 from 8000,0 has sides √2 × 1000, and its corners are 8000,0 / 9000,1000 / 8000,2000 /
    7000,1000.
- **Extrusions:**
  - a 1000 × 600 region less a 100 hole, 200 high: (600 000 − π 100²) × 200;
  - a triangle of three lines: 60 000 × 200;
  - in 3D a circle of radius 100 has 32 sides (16 a half, from the 0.5 mm chord rule), so its volume is
    16 × 100² × sin(2π / 32) × 200 exactly.
- **Turned solids:**
  - Volume by Pappus: a 100 × 500 rectangle 100 … 200 from the axis gives 2π × 7 500 000.
  - In 3D, a turn in k steps has volume k sin(angle / k) × ∫∫ X dA. The test checks that exactly: 45 steps for a full turn
    at radius 200, 12 for a quarter.
  - A quarter turn with the axis pointing +y and the profile on +x goes down (z −200 … 0); Reverse goes up.
  - The vase is a cylinder r 150 × 100 under a frustum 150 → 100 × 300: 7 068 583.5 + 14 922 565.1 = 21 991 148.6 mm³.
    In 3D it has 39 steps.
- Arcs in a profile are exact in the volume: each arc's circular segment is counted by its area and centroid.
- A test with the turn's direction deliberately wrong fails 3 of the 9 tests.

**Not built** (DESIGN_STUDIO_LIMITATIONS.md):
- EXTRUDE's Direction, Path and Taper angle;
- surfaces (MOde);
- solids drawn off the plan (no 3D UCS);
- UNION / SUBTRACT / INTERSECT of solids (they work on regions);
- PRESSPULL, 3DMOVE and the other gizmos;
- cylinders, cones, spheres, wedges, tori, pyramids as their own commands;
- 3DSOLID in DWG / DXF, read or written.
