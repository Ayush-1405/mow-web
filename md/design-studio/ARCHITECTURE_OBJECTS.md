# Mood Design Studio — architectural objects (Phase 7, batches 7a and 7b)

**Date:** 2026-12-02. Phase 7 (spec §3 and §4): walls, doors, windows, openings, rooms, columns and beams as real objects with
their own properties, drawn on the same precision core as everything else (7a); curved walls, wall styles made of components,
and materials (7b). The commands and the way they ask follow AutoCAD Architecture.

**Code:**
- `frontend/src/studio/core/arch.js`: the objects, the wall joins, what each one draws.
- `core/archupdate.js`: kept right inside every edit.
- `core/archstyles.js`: wall styles and materials (7b).
- `screens/studio/archstyles.jsx`: the Wall Styles and Materials dialogs (7b).
- `core/entities.js`: the object types.
- `core/commands.js`: WALL, DOOR, WINDOW, OPENING, ROOM, COLUMN, BEAM.
- `screens/studio/panels.jsx`: Properties.
- `screens/studio/menus.js`: the Architecture ribbon tab.

**Tests:**
- `tests/studio_arch.test.mjs` (7 tests, values by hand) and `tests/studio_arch2.test.mjs` (7 tests, 7b).
- `dev/e2e_arch.mjs` (Edge, 29 checks, real clicks) and `dev/e2e_arch2.mjs` (43 checks, 7b).
- The command sweep: 9 new commands (WALLSTYLE and MATERIALS in 7b).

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

## Curved walls (7b)

- **WALL › Arc:** after the start point, type A (or pick Arc), then a point on the curve, then its end. The next wall goes on
  straight from there; type A again for another curve. Width, Height, Justify and Style work as for straight walls.
- **Joins:** a curved wall joins straight and curved walls as a straight one does (L, T, cross, straight on). The corners are
  where the faces really cross (a circle and a line, or two circles), so the faces meet exactly.
- **Drawn as arcs:** the faces are stored and drawn as true arcs (DXF: ARC). To work out joins, cuts and rooms, the curve is
  taken as short straight pieces no more than 0.05 mm off it.
- **Changing the curve:**
  - the middle grip bends the wall through the point it is dragged to (on the straight line between the ends, the wall is
    straight again);
  - in Properties, Shape (Straight / Curved) and Radius (at least half the distance between the ends).
- **Doors and windows** in a curved wall sit round the curve: their position is measured along the wall, the cut is the
  wall's own curve, window frames and glass are arcs, the grip slides them round.
- **Rooms** follow a curved wall too. If a wall is moved or bent over a room's point, the room looks again from the middle of
  its last boundary, and that becomes its point.

**Checked by hand:**
- **Half-circle wall** (radius 3000, 200 thick) closed by a straight wall:
  - corners at √(3100² − 100²) = 3098.387 and √(2900² − 100²) = 2898.275;
  - the room is the circle of radius 2900 cut 100 from its centre: 2900² acos(100/2900) − 100 √(2900² − 100²) = 12.63 m².
- **Middle grip** dragged to 0,1500: the circle through the ends has radius 3750, so the bulge is 0.5.
- **Door at 45°:** 3000 π / 4 = 2356 along the wall, jambs ±0.15 rad round.

## Wall styles (7b)

- **WALLSTYLE** (Architecture tab › Wall styles; Format › Wall styles…) opens the **Wall Styles** dialog:
  - the styles on the left;
  - a style's name, its use (external or internal), and its components from the left face to the right face, each a
    material and a thickness (Add component, ▲ ▼ to reorder, ✕ to remove);
  - the total thickness, and a drawing of the layers in their materials' colours;
  - how many walls use it. New..., Delete.
- **Apply:** the style's walls take the new total width and are drawn again, all in one undo step.
- **Rename:** the walls follow.
- **Delete:** refused while walls use the style.
- **A wall with a style:**
  - takes its width from the style (Properties shows it, not editable there);
  - draws a thin line between components, clipped to the wall, so the lines stop at its joins, doors and windows, and meet
    at the mitre of an L between walls of the same style;
  - hatches each component with its material's pattern.
- **Flip components** (Properties) puts them in the other order. A mirror flips them, so each finish stays on the face it
  was on.
- **WALL › Style:** type a style's name (? lists them, Standard for none). Width on its own makes a Standard wall again.
- **Properties › Style:** Standard keeps the wall's width and drops the style.
- **The styles a drawing starts with** (12 mm plaster both sides, as built here):
  - Brick 230 plastered (254);
  - Brick 115 plastered (139);
  - AAC 200 plastered (cement outside, gypsum inside; 224);
  - AAC 100 partition (124);
  - Gypsum partition 100 (board 12.5 | mineral wool 75 | board 12.5);
  - RCC 150.

**Checked by hand:**
- **Brick 230 plastered:** components at +127…+115, +115…−115, −115…−127 from the centre line.
- **L corner:** the inner component line runs to 4000 − 115 = 3885 on both walls.
- **Brick hatch:** 4000 × 230 = 920,000 mm².
- **The brick made 300 thick:** both walls 324 wide.

## Materials (7b)

- **MATERIALS** (MAT; Architecture or Materials tab; Format › Materials…) opens the **Materials** dialog. Each material has:
  - a name and a category (masonry, concrete, plaster, board, insulation, stone, flooring, ceiling, wood, glass, metal,
    finish, other);
  - the hatch it shows where it is cut in plan, and that hatch's scale;
  - a colour, kept for 3D and rendering.
- **Apply:** walls whose styles use the material are drawn again.
- **Rename:** the styles and walls that use it follow.
- **Delete:** refused while a style or a wall uses it.
- **The list a drawing starts with:**
  - brick, AAC block, concrete (RCC), cement and gypsum plaster;
  - gypsum board, plywood, mineral wool, stone;
  - vitrified tile 600 × 600, marble, wooden flooring;
  - gypsum false ceiling, glass, mild steel, paint.
- **A Standard wall's Material** is chosen from this list in Properties.
- **Saved with the drawing:** styles and materials are kept in the drawing file. A damaged entry is dropped when it is read
  (names must be unique and valid).

## DXF, explode, plot

- **DXF:** walls, doors, windows, rooms, columns and beams go out as what they draw (lines, arcs, polylines, hatches, text) on their layers. A curved wall's faces are ARCs; a style's component lines and hatches go out too. AutoCAD Architecture's own objects need its classes, which a plain DXF cannot carry. The export report says so.
- **EXPLODE:** gives the same plain objects.
- **Screen and PDF:** both draw them through the same parts as any block.

## Not built yet (next Phase 7 batches)

- floors, ceilings and multiple levels (7c);
- where walls of different styles meet, their components are not cleaned up against each other (each wall's lines stop at
  the join); AutoCAD Architecture's component priorities are not copied;
- the product library (boards, laminates, hardware with suppliers and prices: spec §8) is a later phase; the materials here
  are the drawing's own list;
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
- **Wall styles and materials (7b):**
  - 12 mm plaster on both faces;
  - the six starting styles and sixteen starting materials;
  - their hatches (brick ANSI31 at scale 20).

  The office may build with other thicknesses and want other names.
- **Rooms:** areas in m² with 2 decimals; the office may want sq ft (as its dimensions are in inches) or carpet / built-up area rules.
