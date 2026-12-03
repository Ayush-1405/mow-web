# Mood Design Studio — architectural objects (Phase 7, batches 7a to 7f)

**Date:** 2026-12-03. Phase 7 (spec §3 and §4): walls, doors, windows, openings, rooms, columns and beams as real objects with
their own properties, drawn on the same precision core as everything else (7a); curved walls, wall styles made of components,
and materials (7b); floors and ceilings taken from rooms, the floor plan and the ceiling plan, and levels (storeys) (7c);
furniture, lighting fixtures and electrical points from a symbol library (7d); schedules of rooms, doors, windows and
symbols that keep themselves up to date (7e); wiring and circuits (7f). The commands and the way they ask follow
AutoCAD Architecture.

**Code:**
- `frontend/src/studio/core/arch.js`: the objects, the wall joins, what each one draws.
- `core/archupdate.js`: kept right inside every edit.
- `core/archstyles.js`: wall styles and materials (7b).
- `screens/studio/archstyles.jsx`: the Wall Styles and Materials dialogs (7b).
- `core/levels.js`: levels, what each level and plan shows (7c).
- `screens/studio/levels.jsx`: the Levels dialog and the level box on the ribbon (7c).
- `core/symbols.js`: the symbol library, its drawings and counts (7d).
- `screens/studio/symbols.jsx`: the Symbol library dialog (7d).
- `core/schedules.js`: schedules, what they list and how they follow the drawing (7e).
- `core/wiring.js`: wires following their symbols, circuits, loads and the IS 732 checks (7f).
- `core/entities.js`: the object types.
- `core/commands.js`: WALL, DOOR, WINDOW, OPENING, ROOM, COLUMN, BEAM; FLOOR, CEILING, LEVEL, RCP (7c).
- `screens/studio/panels.jsx`: Properties.
- `screens/studio/menus.js`: the Architecture ribbon tab.

**Tests:**
- `tests/studio_arch.test.mjs` (7 tests, values by hand), `tests/studio_arch2.test.mjs` (7 tests, 7b) and
  `tests/studio_arch3.test.mjs` (10 tests, 7c).
- `tests/studio_symbols.test.mjs` (6 tests, 7d) `tests/studio_schedules.test.mjs` (5 tests, 7e) and
  `tests/studio_wiring.test.mjs` (5 tests, 7f).
- `dev/e2e_arch.mjs` (Edge, 29 checks, real clicks), `dev/e2e_arch2.mjs` (43 checks, 7b), `dev/e2e_arch3.mjs` (44 checks, 7c) and
  `dev/e2e_symbols.mjs` (21 checks, 7d) `dev/e2e_schedules.mjs` (20 checks, 7e) and
  `dev/e2e_wiring.mjs` (17 checks, 7f).
- The command sweep: 22 new commands (WALLSTYLE and MATERIALS in 7b; FLOOR, CEILING, LEVEL, RCP, LEVELS in 7c; SYMBOL, SYMCOUNT,
  FURNITURE, LIGHTING, ELECTRICAL in 7d; SCHEDULE in 7e; WIRE, CIRCUITS in 7f).

## The objects

| Object | What it keeps (all editable in Properties) |
|---|---|
| **Wall** (WALL, WALLADD) | Start and end, **thickness** (230 mm to start: a 9-inch brick wall), **height** (3000), **base elevation**, **justification** (Center; Left = the drawn line is the wall's left face, the wall lies to its right; Right the other way), **material** (a name), **fill** (none or a hatch pattern). Shown: length, angle, **plan area**, **face area (net)** = length × height − its openings, number of openings. |
| **Door, window, opening** (DOOR, WINDOW, OPENING; DOORADD …) | **Host wall**, **position along the wall** (its centre, from the wall's start), **width**, **height**, **sill** (windows: 900), **style** (door: single, double, sliding; window: casement, sliding, fixed), **hinge** (start or end jamb), **opens to** (left or right face), **frame** width (doors: 40). |
| **Room** (ROOM, SPACEADD) | **Name**, **number**, **label height**, and a point inside it. Shown: **area** (net: islands such as columns taken out), **perimeter**, islands. |
| **Column** (COLUMN, COLUMNADD) | Centre, **width × depth** (230 × 450) or **round** (a diameter), rotation, height, fill (solid). |
| **Beam** (BEAM, BEAMADD) | Start and end, **width** (230), **depth** (450), underside elevation. Drawn dashed in plan (it is above the cut). |
| **Floor** (FLOOR, SLABADD, FLOORADD) (7c) | Its outline (from a room it **follows**, a closed polyline or circle, or points), **finish** (a material: its hatch is drawn), **finish thickness** (50), **floor level offset** (0; −20 for a toilet), pattern angle, pattern from the lower left corner or the centre, label (finish and FFL), text height. Shown: finished floor level, area, finish volume. |
| **Ceiling** (CEILING, CEILINGADD) (7c) | Its outline (as a floor's), **type** (slab soffit, gypsum false ceiling, POP false ceiling, grid ceiling), **height above the floor** (2700), **material**, **grid** size (600 × 600), pattern angle and start, label (type and CH), text height. Shown: area. |

New objects go on the office's layer for them when the drawing has it, otherwise on the current layer:
- walls on WALL;
- doors and windows on DOOR / WINDOW, or the office's DOOR WINDOW;
- columns on COLUMN or WALL;
- beams on BEAM, CEILING or WALL;
- rooms on ROOM or TEXT;
- floors on FLOORING (or FLOOR), ceilings on CEILING (7c).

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

## Floors and ceilings (7c)

- **FLOOR:** click inside a room; the floor takes the room's boundary (its outline, columns left out as islands) and
  **follows the room**: when the walls move and the room finds a new boundary, the floor changes with it in the same undo step.
  A click on a closed polyline or circle takes that outline instead; Points picks one corner by corner. A room has one floor:
  a second click in it is refused.
- **Its finish** is a material from the drawing's list (Vitrified tile 600 × 600 to start). The floor is hatched with the
  material's pattern, set out from the lower left corner of the room (or its centre), at the angle set; the tiles of a
  600 × 600 pattern are 600 apart on the drawing.
- **Its label** sits under the room's name and area: the finish, and **FFL** (finished floor level): the level's elevation plus
  the floor's own offset, written in metres to three places (±0.000, +3.150, −0.020) or in feet and inches.
- **FLOOR options:** Finish (? lists the materials), Thickness (the finish build-up, 50 to start: tile and bedding), Offset (a
  toilet 20 below the rest). They are kept for the next floor.
- **CEILING:** the same way to choose its outline; Type (Slab: the bare slab; Gypsum or POP false ceiling; gRid: a lay-in grid,
  600 × 600 to start, Grid sets it), Height above the floor (2700), Material. Labelled with its type and **CH** (ceiling height
  above the floor, +2.700). A grid ceiling draws its grid from the corner (or centre) of the room.
- **Properties:** Follows room (untick to keep the outline and stop following), Finish / Type, thickness, offset, height,
  material, grid, pattern angle and start, label on or off, text height; the area (and a floor's finish volume).
- **Materials:** a floor's finish and a ceiling's material count as uses: renaming the material renames them, changing its
  hatch redraws them, deleting it is refused while they use it.
- **Copying:** a floor or ceiling copied together with its room follows the copy; copied alone, it keeps the outline it was
  given and follows nothing. A floor from its own outline has a grip on every corner; one that follows a room only its label grip.
- **Erasing the room:** its floor and ceiling stay, with the last outline, and no longer follow anything.

**Checked by hand** (unit and browser tests):
- the 4000 × 3000 box (230 walls): floor 3770 × 2770 = 10.44 m², tiles from the corner 115,115 (lines at 715, 1315 …);
- the box stretched 1000 to the right: room and floor 4770 × 2770 = 13.21 m², one undo back;
- a 1200 × 600 grid ceiling: lines 600 apart along y, 1200 along x, from the corner (x = 1315 drawn, 715 not);
- a polyline floor 3000 × 2000 with a corner raised 500: plus 3000 × 500 / 2; rotated 90°, its pattern turns 90°.

## The floor plan and the ceiling plan (7c)

- **Floor plan** (Architecture tab › Floor plan; RCP F): floors are shown, ceilings hidden.
- **Ceiling plan** (Architecture tab › Ceiling plan; RCP C), the reflected ceiling plan: ceilings are shown, floors hidden.
- **RCP** and Enter switches between them. The plan is kept in the drawing, and changing it is an undo step.
- What a plan hides cannot be picked, snapped to or plotted, like a layer that is off. Walls, doors, rooms and everything
  else show in both.

## Levels (7c)

- **A drawing starts with one level**, and levels stay out of the way until there is a second.
- **Making levels:** the **Levels** dialog (LEVELS; Architecture tab › Levels): a row per level, its name, the elevation of its
  floor and its height to the next floor, how many objects are on it, and which is current. **Add level** puts one above the
  top one (its elevation is the top's plus its height). **Delete** is refused for a level with objects on it. OK and Apply save
  it all as one undo step. At the command line: **LEVEL › New** (name, elevation, height).
- **The second level:** everything drawn so far goes on the first level (Ground), and the new level is current. From then on
  every new object goes on the current level. Undo gives the drawing back as it was.
- **The current level:** the level box on the Architecture tab, Levels › Current, or LEVEL and its name.
- **What is shown:** only the current level's objects (and those on every level). **Show all levels** (LEVEL › All) shows the
  others faded, for reference: they cannot be selected, changed or plotted until their level is current. **Current level
  only** (LEVEL › Current) hides them again.
- **Walls join only on their own level:** a wall on First drawn right across Ground's walls does not cut or join them. Rooms
  find their boundaries among their own level's walls, lines and columns; doors and windows are on their wall's level; floors
  and ceilings on their room's.
- **Properties › Level** moves objects to another level. Lines, text and other drawing can be put on **All levels** (a north
  arrow, a grid); architectural objects stand on one level.
- **Elevations:** moving a level up or down (its elevation in the dialog) changes its floors' FFL. Heights of walls and the
  3D that uses the elevations come with Phase 8.
- **One level left:** when levels are deleted down to one, objects lose their level again.
- **Saved with the drawing:** the levels, the current level, what is shown, the plan. A damaged entry is repaired when it is
  read (a level twice dropped; an object on a level that is gone goes on every level).

**Checked by hand:** Ground's box and LIVING (3770 × 2770); on First the same box divided by a wall at x = 2000: BED is
1885 − 115 = 1770 wide, 1770 × 2770 = 4.90 m², and LIVING on Ground is unchanged; BED's floor FFL +3.000, then +3.150 with
First raised to 3150.

## Furniture, lighting and electrical symbols (7d)

- **The symbol library** (Interior tab › Furniture, Lighting or Electrical; FURNITURE, LIGHTING, ELECTRICAL) shows each symbol
  with a drawing of it, grouped (bedroom, living, dining, study, kitchen, bath; ceiling, wall, linear, fans; switches,
  sockets, points, boards). The chosen one's size and rotation are set there; **Place** closes the library and each click
  places one, until Enter.
- **At the command line: SYMBOL**, its name (or the start of it; ? lists them), then each insertion point; Width / Depth
  (furniture), Length (strip lights), Size (lights and points), Rotation. The sizes and rotation are kept for the next time.
- **The library (38 symbols, drawn here, original):**
  - **furniture:** single, queen and king beds (900 × 1900, 1500 × 1950, 1800 × 1950), bedside table, wardrobe (1800 × 600),
    dressing table, sofas (3 and 2 seater), armchair, coffee table, TV unit, dining tables for 4 and 6 with their chairs, chair,
    study desk with its chair, hob, kitchen sink, refrigerator, WC, wash basin, shower;
  - **lighting:** downlight, spotlight, pendant, chandelier, wall light, LED strip / cove light (a length), ceiling fan, exhaust fan;
  - **electrical:** switch (one way, two way), 6 A socket, 16 A power socket, TV point, data / telephone point, AC point,
    switchboard, distribution board.
- **Each size is a block**, drawn at that size (nothing is stretched), named after it: "Queen bed 1500x1950", "Downlight 250".
  A second bed of the same size uses the same block; DXF gives AutoCAD ordinary named blocks.
- **Where it goes:**
  - furniture stands against a wall: it is placed by the middle of its back edge, the rest of it in front (dining and coffee
    tables by their centre);
  - lights and electrical points are placed by their centre, a wall light by the wall;
  - furniture goes on FURNITURE, lighting on LIGHTING (or ELECTRICAL), points on ELECTRICAL; the parts are on layer 0 in the
    block, so they show in the layer's colour and go when the layer is frozen.
- **Plans:** furniture is shown in the floor plan, lighting in the ceiling plan, electrical points in both. Properties › Shown in
  changes it for any block.
- **Properties:** the symbol and its kind; Width and Depth (furniture), Length, or Symbol size: a new size changes the copy to
  the block of that size (made then), one undo step.
- **SYMCOUNT** (Interior tab › Symbol count), as AutoCAD's COUNT: the symbols on the current level by kind and size
  ("Lighting: Downlight 300 × 3"); Table places them as a table (category, symbol, number) for an electrical layout or a
  quantity list.

**Checked by hand:** a Queen bed placed at 1000,1000 spans 250 … 1750 by 1000 … 2950; made 1800 wide and turned 90° at 3000,0
it spans 1050 … 3000 by −900 … 900; a downlight 250 is a circle of radius 125 and two lines; a wardrobe made 2400 wide is
2400 across.

## Schedules (7e)

- **SCHEDULE** (Architecture tab › Schedules › Room / Door / Window schedule; Interior tab › Symbol schedule; AutoCAD
  Architecture's SCHEDULEADD) asks what to list, which symbols (for a symbol schedule: all, furniture, lighting or
  electrical), which levels (when the drawing has levels: the current one, or all), then the table's top-left corner. The
  table is previewed at the cursor.
- **What each lists:**

  | Schedule | Columns | Rows |
  |---|---|---|
  | Rooms | No. · Room · Area · Perimeter · Floor · Ceiling | each room, by number (2 before 10) then name; a Total area row |
  | Doors | Mark · Type · Width · Height · Number | each mark, type and size once, with how many; by mark (D1 the widest); Total |
  | Windows | Mark · Type · Width · Height · Sill · Number | as doors, the sill too |
  | Symbols | Room · Symbol · Number | each symbol size in each room (the room its insertion point is in, or "(not in a room)"); Total |

  Floor is the room's floor finish with its FFL ("Vitrified tile 600 × 600 (FFL ±0.000)"); Ceiling the ceiling type with its
  CH. Areas are written as the rooms write them (m² to 2 places, or sq ft); perimeters in metres to 2 places (or feet and
  inches); sizes in whole millimetres (or the drawing's feet and inches). With every level, a Level column comes first.
- **It keeps itself up to date**: a schedule is filled in again inside every edit that changes a room, wall, door, window,
  floor, ceiling or symbol, the levels (a renamed level) or the units, so it is part of the same undo step: one Ctrl+Z puts
  the drawing and the schedule back together. Its columns grow to fit their text (the title on one line); a column made
  wider by its grip stays wider.
- **It is a table:** it moves, rotates, scales, plots and explodes as any table, and goes into DXF as lines and text.
  Properties shows what it lists, its symbols and levels (changed there), and **Keep up to date**: unticked, the schedule
  stays as it is and its cells can be typed into (TABLEDIT); ticked again, it is filled in from the drawing. A schedule
  that is kept up to date refuses TABLEDIT (its cells would be filled in again) and says why.
- **On a level:** a schedule lists the objects on its own level (and those on every level); "All levels" lists everything.
  Moving the table to another level (Properties › Level) makes it list that level.
- **Fixed with it:** a room no longer takes a furniture symbol (or a table) for part of its boundary. Before, a room that
  looked for its boundary again (a rename, a wall moved) shrank to the outline of a bed standing in it. Furniture never
  bounds a space in AutoCAD Architecture either.

**Checked by hand:** two rooms 2770 × 3770 = 10,442,900 mm² (10.44 m², perimeter 13.08 m), total 20,885,800 (20.89 m²); the
partition moved 500 → 3270 × 3770 = 12.33 m² (14.08 m) and 2270 × 3770 = 8.56 m² (12.08 m); a wall across a room →
1770 × 3770 = 6.67 m² (11.08 m); in feet and inches 10.44 m² = 112.4 sq ft and 13,080 mm = 42' 10 15/16".

## Wiring and circuits (7f)

- **WIRE** (Interior tab › Wiring › Wire; AutoCAD MEP's WIRE): click a switch, a light fitting or a point, then each one the
  wiring goes on to; Enter ends. A click anywhere on a symbol (inside its extents) joins the wire to the symbol's centre; a
  click elsewhere starts or ends the wire at that point. Options: **Circuit** (the name new wires carry, C1, C2 …; "." for
  none), **Arc** / **Straight**, **Undo** (the last wire). The settings are kept for the next time. A wire is drawn as a dashed
  arc (bulge 0.3, bending to the right of its way, the way concealed wiring is drawn on an electrical layout) or a straight
  dashed line, on ELECTRICAL.
- **Wires follow their symbols**, in the same undo step: a light moved, dragged by its grip, rotated or moved with MOVE takes
  its wires' ends with it. A symbol erased lets its wires' ends go (they stay where they were). A wire's end grip dragged away
  lets go of that end. Its middle grip bends it through the point (up to a half circle). Lights and wires copied together
  are joined in the copy. A wire copied alone is joined to nothing.
- **Plans:** a wire that joins a light fitting is shown with it, in the ceiling plan. Wires between switches, sockets and
  boards are shown in both plans.
- **Circuits** are named on the wires: a circuit is the wires that carry its name and the symbols they join. Each light
  fitting and point has a **load** in watts. The usual value comes from the library, and Properties › Load (W) changes it for one
  symbol (Properties also shows its circuit):

  | Symbol | Load (W) | Counted as |
  |---|---|---|
  | Downlight, spotlight, pendant, chandelier, wall light | 12, 7, 40, 100, 20 | light |
  | LED strip / cove light | 15 per metre | light |
  | Ceiling fan, exhaust fan | 75, 40 | fan |
  | Socket 6 A | 100 | socket |
  | Power socket 16 A, AC point | 1000, 1500 | power point |
  | Switches, TV / data points, switchboard, distribution board | 0 | — |

- **CIRCUITS** (Interior › Wiring › Circuits) lists each circuit on the current level: lights, fans, sockets, power points,
  its load and the length of its wiring, with the checks of IS 732 / the CPWD specification for final sub-circuits:
  - a lighting circuit has at most 10 points (lights, fans, 6 A sockets) and 800 W;
  - a power circuit has at most 2 power points.

  Table places a **circuit schedule** (also SCHEDULE › Circuits; Interior › Wiring › Circuit schedule): Circuit · Lights ·
  Fans · Sockets · Power · Load · Wire (m) · Check, with a total, kept up to date like every schedule.
- **Properties of a wire:** its circuit (typed), its shape (Arc / Straight), the symbols it joins, its length.
- **DXF:** a wire goes out as the dashed arc or line it draws, on ELECTRICAL. AutoCAD MEP's own wire objects need its classes,
  which a plain DXF cannot carry. The export report says so.

**Checked by hand:** a 1000 mm wire with bulge 0.3 turns 4 atan 0.3 = 1.165829 rad, is 1000 × 1.058961 = 1058.96 long, and
its middle stands 150 to the right of its way; the run switch → three downlights → fan is (√2 + 1 + 1 + √5) × 1000 × 1.058961
= 5983.42 mm; three downlights and a fan are 3 × 12 + 75 = 111 W; three 16 A sockets on one circuit are 3000 W and fail the
two-power-point check; eleven downlights on one circuit fail the ten-point check.

## Door and window marks and tags

- **Marks** (core/tags.js): each door type (style, width, height) gets one mark, D1, D2 …; each window type (style, width,
  height, sill) W1, W2 …. They are numbered widest first, the order the schedules list them. Every 900 × 2100 single door
  is D1 (if it is the widest), whatever level it is on.
- **A mark given by hand:** Properties › Mark on a door or window (at most 16 characters). The automatic marks skip it;
  clearing it brings the automatic mark back. Automatic marks close up when a type disappears; a mark given by hand never
  changes.
- **Schedules:** the door and window schedules have a Mark column first and count by mark, type and size.
- **Tags** (DOORTAG, WINDOWTAG; Architecture › Tags): the mark in a circle (doors) or a hexagon (windows), text 150, sized to
  the mark, on the DOOR / WINDOW layer when the drawing has one.
  - Pick a door or window (a click on it or anywhere in its footprint), then the tag's place. Enter puts a door's tag in
    its swing (0.45 × its width beyond the wall face), and a window's 2 × the text height beyond the face on the room side.
  - All tags every door (or window) not yet tagged; a second tag for one door is refused.
- **Tags follow,** inside the same edit (one undo step):
  - the door slides, its wall moves, or it changes size: its tag moves with it, keeping its offset, and shows the new mark;
  - a tag moved by hand keeps its new offset;
  - a door deleted takes its tag with it.
- Tags never bound a room. DXF writes what a tag draws; EXPLODE gives a circle (or hexagon) and text.
- **Not done:** a tag copied with its door stays with the original door; one number per door (AutoCAD Architecture's
  default) instead of one per type.

## Sections and elevations (Phase 8b)

SECTION draws a section line in plan and places its drawing; ELEVATION clicks inside a room for its four interior
elevations (or Line: one elevation); SECTIONUPDATE makes them again after the plan changes. The drawings are worked out from
the 3D model: what the plane cuts is filled grey and outlined heavy, what is seen beyond has its hidden lines removed. A
mark is an object of its own (type `section`): Properties shows its kind, name, the side it looks to (Flip), its depth and
whether its drawing is up to date (Update). How it works, the hand-worked tests and the limits: KERNEL_EVALUATION.md, Phase 8b.

## DXF, explode, plot

- **DXF:** walls, doors, windows, rooms, columns and beams go out as what they draw (lines, arcs, polylines, hatches, text) on their layers. A curved wall's faces are ARCs; a style's component lines and hatches go out too. AutoCAD Architecture's own objects need its classes, which a plain DXF cannot carry. The export report says so.
- **Floors and ceilings in DXF** (7c): both go out, whichever plan is shown, on FLOORING and CEILING: freezing one of those layers
  in AutoCAD gives the other plan. A grid ceiling's hatch goes out with its own pattern lines.
- **Levels in DXF** (7c): a DXF holds one plan, so the current level goes out (with what is on every level). The report counts
  the objects of the other levels that were left out; make a level current to export it.
- **Plot / PDF** (7c): the current level and the plan shown (a faded level is not plotted).
- **EXPLODE:** gives the same plain objects.
- **Screen and PDF:** both draw them through the same parts as any block.

## Not built yet (next Phase 7 batches)

- floor and ceiling details: skirting, ceiling coves, drops and bulkheads, light coves, slab edges and thickness in section,
  sloped floors, tile layouts with cut tiles counted (these need 3D or the product library);
- a level's walls standing on its elevation in 3D, sections and elevations from levels (Phase 8);
- where walls of different styles meet, their components are not cleaned up against each other (each wall's lines stop at
  the join); AutoCAD Architecture's component priorities are not copied;
- the product library (boards, laminates, hardware with suppliers and prices: spec §8) is a later phase; the materials here
  are the drawing's own list;
- which switch works which light (switching legs), conduit routes and sizes, cable sizes, voltage drop and the distribution
  board's phase balance (an electrical design tool); wires stop at a symbol's centre, not at its outline;
- furniture linked to products and prices (the product library, Phase 9 with the Owner's rules);
- room tags as separate objects; schedules
  of walls, finishes by wall, or areas by AutoCAD Architecture's other rules (carpet / built-up);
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
- **Floors and ceilings (7c):**
  - floor finish build-up 50 mm, tiles 600 × 600 set out from the room's lower left corner;
  - ceiling height 2700 for a false ceiling, grid 600 × 600;
  - levels written in metres to three places (±0.000), FFL and CH;
  - the label under the room's name: the office may want floors and ceilings unlabelled, or a schedule instead.
- **Levels (7c):** a new level 3000 above the top one; Ground at ±0.000. The office's own storey heights.
- **Symbols (7d):** the drawings of the 38 symbols (the office may want its own block library instead, or IS 732 electrical
  symbols drawn its way), the furniture sizes, symbol sizes 250 (points) and 250 to 1200 (lights), lighting on ELECTRICAL when
  there is no LIGHTING layer.
- **Schedules (7e):** the columns of each schedule; areas in m² and perimeters in metres; doors and windows counted by type
  and size, with marks D1 / W1 per type (the office may want one number per door); the symbol schedule by room.
- **Tags:** a circle for doors, a hexagon for windows, text 150; where they go by themselves (in a door's swing, a window's
  room side).
- **Wiring (7f):** the loads per point (12 W downlight, 75 W fan, 100 W 6 A socket, 1000 W 16 A socket, 1500 W AC point),
  the IS 732 / CPWD checks (10 points and 800 W per lighting circuit, 2 power points per power circuit), dashed arcs for
  wiring, wires to the symbols' centres.
