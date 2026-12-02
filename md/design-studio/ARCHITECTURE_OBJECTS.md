# Mood Design Studio — architectural objects (Phase 7, batch 7a)

**Date:** 2026-12-02. First part of Phase 7 (spec §18): walls, doors, windows, openings, rooms, columns and beams as real
objects with their own properties, drawn on the same precision core as everything else. The commands and the way they ask
follow AutoCAD Architecture.

**Code:**
- `frontend/src/studio/core/arch.js`: the objects, the wall joins, what each one draws.
- `core/archupdate.js`: kept right inside every edit.
- `core/entities.js`: the object types.
- `core/commands.js`: WALL, DOOR, WINDOW, OPENING, ROOM, COLUMN, BEAM.
- `screens/studio/panels.jsx`: Properties.
- `screens/studio/menus.js`: the Architecture ribbon tab.

**Tests:**
- `tests/studio_arch.test.mjs` (7 tests, values by hand).
- `dev/e2e_arch.mjs` (Edge, 29 checks, real clicks).
- The command sweep: 7 new commands.

## The objects

| Object | What it keeps (all editable in Properties) |
|---|---|
| **Wall** (WALL, WALLADD) | Start and end, **thickness** (230 mm to start: a 9-inch brick wall), **height** (3000), **base elevation**, **justification** (Center; Left = the drawn line is the wall's left face, the wall lies to its right; Right the other way), **material** (a name), **fill** (none or a hatch pattern). Shown: length, angle, **plan area**, **face area (net)** = length × height − its openings, number of openings. |
| **Door, window, opening** (DOOR, WINDOW, OPENING; DOORADD …) | **Host wall**, **position along the wall** (its centre, from the wall's start), **width**, **height**, **sill** (windows: 900), **style** (door: single, double, sliding; window: casement, sliding, fixed), **hinge** (start or end jamb), **opens to** (left or right face), **frame** width (doors: 40). |
| **Room** (ROOM, SPACEADD) | **Name**, **number**, **label height**, and a point inside it. Shown: **area** (net: islands such as columns taken out), **perimeter**, islands. |
| **Column** (COLUMN, COLUMNADD) | Centre, **width × depth** (230 × 450) or **round** (a diameter), rotation, height, fill (solid). |
| **Beam** (BEAM, BEAMADD) | Start and end, **width** (230), **depth** (450), underside elevation. Drawn dashed in plan (it is above the cut). |

New objects go on the office's layer for them when the drawing has it, otherwise on the current layer:
- walls on WALL;
- doors and windows on DOOR / WINDOW, or the office's DOOR WINDOW;
- columns on COLUMN or WALL;
- beams on BEAM, CEILING or WALL;
- rooms on ROOM or TEXT.

## Walls join, they do not overlap

Where walls meet they are cleaned up as AutoCAD Architecture does:
- **L corner:** both walls run to the mitre, so the outer and inner faces meet at the corner.
- **T:** the joining wall stops at the other wall's face, and that face is broken where it joins.
- **Cross:** both walls are cut at each other's faces.
- **Any angle:** for example 60°, mitred at that angle; a very sharp corner is squared off rather than drawn as a spike.
- **Straight on:** two walls end to end on one line draw one face, with no line between them.

A wall drawn from another wall's face joins it the same way as one drawn from its centre line.

**How:**
- At each meeting point the walls are sorted by direction.
- Each pair of neighbours meets where one wall's face crosses the next one's.
- Each wall becomes pieces that tile the junction exactly, so nothing overlaps.
- An edge is drawn only where no other wall lies just outside it.

The result is kept with the wall and worked out again in the same edit (one undo step) whenever a wall, door or window changes. Neighbours that a moved wall leaves or reaches are updated too.

**Openings cut the wall** through its whole thickness. The jambs are the wall's own edges, so no box is laid over the wall.

## Doors and windows live in their wall

- **DOOR:** click on the wall where the door goes; it fits itself between the wall's ends. Then click a point on the side it should open to. A single door is hinged on the jamb nearer that point. Enter keeps the defaults; Width, Height and Style can be set first.
- **A door is refused** when it does not fit in the wall or would overlap another door, window or opening.
- **Moving the wall** (MOVE, STRETCH, a grip, Properties) carries its doors and windows. They keep their place along it.
- **Moving a door** (MOVE, its grip) slides it along its wall; the part of the move across the wall is dropped.
- **Copying:**
  - copied with its wall (COPY, ARRAY, MIRROR, paste), a door goes in the copy of the wall;
  - copied alone, it becomes a second door in the same wall.
- **Erasing a wall** erases its doors and windows in the same undo step.
- **In plan:**
  - a door draws its jamb frames, its leaf open at 90° and its swing (double doors two leaves, sliding doors two panels);
  - a window draws its frame on both faces and the glass (two panes sliding, one line fixed);
  - an opening is only the gap.

## Rooms

- **ROOM:** a name, then a point inside. The room finds its boundary in the walls' faces, with doors and windows closed across their gap. Lines and polylines bound a room too.
- **Area:** net. A column inside is an island and is taken out. The label shows the name and the area: m² with 2 decimals, or sq ft for feet-and-inch drawings.
- **Rooms follow their walls.** When a wall near a room moves, is made thicker or is erased, the room finds its boundary again in the same edit.
- **An opened room:** if the walls no longer close it, the room keeps its last boundary.

**Checked by hand** (unit and browser tests):
- **Walls:** a 230 mm box on centre lines 4000 × 3000 has a wall area of 4230 × 3230 − 3770 × 2770 = 14,000 × 230 mm².
- **The room inside:** 3770 × 2770 = 10.44 m², perimeter 13,080.
- **With a 230 × 450 column:** less 103,500 mm².
- **A wall's net face area:** 4000 × 3000 − door 900 × 2100 − window 1200 × 1200 = 8.67 m².

## DXF, explode, plot

- **DXF:** walls, doors, windows, rooms, columns and beams go out as what they draw (lines, arcs, polylines, hatches, text) on their layers. AutoCAD Architecture's own objects need its classes, which a plain DXF cannot carry. The export report says so.
- **EXPLODE:** gives the same plain objects.
- **Screen and PDF:** both draw them through the same parts as any block.

## Not built yet (next Phase 7 batches)

- Arc (curved) walls;
- wall styles with layers (brick + plaster);
- floors, ceilings, multiple levels, a materials library;
- furniture placement, lighting fixtures, electrical symbols;
- room schedules and tags as separate objects;
- reading AutoCAD Architecture objects from DWG / DXF.

## To check with the Owner

- **Defaults:**
  - walls: 230 mm thick and 3000 high;
  - doors: 900 × 2100, frame 40;
  - windows: 1200 × 1200, sill 900;
  - columns: 230 × 450;
  - beams: 230 × 450.

  These are the usual Indian residential sizes, chosen here. The office may use others.
- **Rooms:** areas in m² with 2 decimals; the office may want sq ft (as its dimensions are in inches) or carpet / built-up area rules.
