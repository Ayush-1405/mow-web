# Mood Design Studio — Command reference (Phase 2)

Type a command or alias anywhere in the workspace and press Enter (or Space). The prompt shows the options in
[brackets]: type the capital letter or click the option button. Enter/Space on an empty line finishes the step or
repeats the last command. Esc cancels. Aliases live in `DEFAULT_ALIASES` (`frontend/src/studio/core/commands.js`).

| Command | Aliases | Steps |
|---|---|---|
| LINE | L | first point → next point … [Close/Undo]; Enter ends. Each segment is its own object. |
| PLINE | PL, POLYLINE | start → next … [Close/Undo]; Enter ends. One object. |
| RECTANG | REC, RECTANGLE | first corner → other corner (`@width,height` works). Closed polyline. |
| CIRCLE | C | centre → radius [Diameter]; or [3P] three points; or [2P] diameter ends. |
| ARC | A | three points (start, second, end); or [Center] centre → start → end (counter-clockwise). |
| MOVE | M | select → base point → second point. |
| COPY | CO, CP | select → base point → second point … (multiple); Enter ends. |
| ROTATE | RO | select → base point → angle in degrees (counter-clockwise) or a point. |
| SCALE | SC | select → base point → factor, or [Reference] reference length → new length. |
| MIRROR | MI | select → two points of the mirror line → erase source? [Yes/No] (default No). |
| ERASE | E, DEL, DELETE | select → Enter. Also the Del key. |
| DIST | DI | two points → distance, angle, ΔX, ΔY. |
| AREA | AA | points … Enter → area + perimeter; or [Object] a closed polyline / circle. |
| ZOOM | Z | window corners; or [Extents/In/Out]. Mouse wheel zooms at the cursor. |
| PAN | P | base point → second point. Wheel-drag pans at any time. |
| COPYCLIP / PASTECLIP | Ctrl+C / Ctrl+V | clipboard shared between open drawings; paste asks an insertion point. |
| UNDO / REDO | U, Ctrl+Z / Ctrl+Y | every change, including layers and units. |
| SAVE | QSAVE, Ctrl+S | saves to the server (autosave every 15 s). |
| LAYER | LA | layer manager. |
| UNITS | UN | display units, precision, fractions, grid spacing. |
| OSNAP | OS | object snap settings (F3 on/off). |
| ORTHO / GRID / SNAP | F8 / F7 / F9 | toggles. |
| SELECTALL | Ctrl+A | selects every visible, unlocked object. |
| REGEN | RE | redraw. |
| HELP | ? | command list. |

## Coordinate and value input
| You type | Means |
|---|---|
| `1000,2000` | absolute point |
| `@500,0` | relative to the previous point |
| `@1200<45` | 1200 at 45° from the previous point |
| `1200<45` | polar from the origin |
| `600` | direct distance: 600 along the cursor direction |
| `1000,2000,0` | 3D input accepted only with Z = 0 (3D comes in Phase 6) |
| `2.4m`, `96"`, `8'6"`, `7' 4 1/2"`, `3/4"`, `18mm` | lengths with units; plain numbers use the drawing's unit |

## Selection
Click = pick. Drag left→right = **window** (objects fully inside). Drag right→left = **crossing** (objects touched — tested
on the real geometry, not bounding boxes). Shift = remove. In a command's "Select objects" step, type `ALL`, press Enter to finish.
Locked or hidden layers cannot be selected.

## Snaps
Endpoint □, Midpoint △, Centre ○, Quadrant ◇, Intersection ✕, Nearest ⧗ (off by default), Grid +.
When two snaps are equally close the order is endpoint, intersection, midpoint, centre, quadrant, nearest.


## Phase 3 batch 1 (2026-12-01)
| Command | Alias | What it does |
|---|---|---|
| TRIM | TR | Click the part to remove; every other object is a cutting edge (AutoCAD "quick" mode). An object nothing crosses is erased. Enter ends. |
| EXTEND | EX | Click near the end to extend; it grows to the nearest object in that direction (lines, arcs, open polylines). |
| OFFSET | O | Distance (typed or two points), then click the object and the side. Repeats until Enter. Polylines keep mitred corners. |
| FILLET | F | R = radius (0 = sharp corner). Click two lines; they are trimmed / extended to the arc. |
| CHAMFER | CHA | D = two distances. Click two lines; the corner is cut by a straight line. |
| BREAK | BR | Click the object (first point), then the second point; Enter splits it at the first point. Circles break counter-clockwise. |
| JOIN | J | Lines and open polylines that meet end to end become polylines (closed when they close). |
| EXPLODE | X | Polylines become lines; dimensions become lines + text. |
| ARRAY | AR | Rectangular (rows, columns, spacings) or Polar (centre, items, fill angle). Copies are separate objects. |
| POLYGON | POL | Sides, centre, Inscribed / Circumscribed, radius (or a point that sets the angle). |
| TEXT | DT, T | Start point, height, rotation, then type lines (spaces allowed); Enter on an empty line ends. |
| DIMLINEAR | DLI, DIM | Two points, then the dimension line location (above/below = horizontal, left/right = vertical; H / V force it; T = text height). |
| DIMALIGNED | DAL | Two points and the location; measures along the two points. |

## Phase 3 batch 2 (2026-12-01)
| Command | Alias | What it does |
|---|---|---|
| ELLIPSE | EL | Two axis ends + distance to the other axis; C = centre first; A = elliptical arc (start / end angle from the major axis). |
| SPLINE | SPL | Smooth curve through the points you pick (fit points); Enter finishes. |
| HATCH | H, BH | Click inside a closed area: the boundary is found (overshooting wall ends ignored) and islands such as columns are left out. S = select closed objects, P = pattern, SC = scale, A = angle. The area is reported. |
| MTEXT | T, MT | Two corners of a box, then the lines; words wrap to the box width. H = height. |
| DIMRADIUS / DIMDIAMETER | DRA / DDI | Click the arc or circle, then where the text goes. |
| DIMANGULAR | DAN | Two lines (the side you place it on picks the angle), an arc, or Enter for vertex + two points. |
| LEADER | LE, QLEADER, MLEADER | Arrow point, bend, landing, then the note. |
| STRETCH | S | Two corners of a crossing window, base point, second point. Points inside move; arcs keep their angle. |

## Phase 3 batch 3 (2026-12-01)
| Command | Alias | What it does |
|---|---|---|
| BLOCK | B | Name, base point, objects -> one block copy. An existing name asks to redefine: every copy in the drawing changes. A block cannot contain itself (also checked through nested blocks). |
| INSERT | I | Name, insertion point, scale, rotation, then a value for each attribute. |
| ATTDEF | ATT | Tag (one word), prompt, default value, start point, height. Include it when you make the block. |
| ATTEDIT | ATE | Click a block copy and type new attribute values (also editable in Properties). |
| POLAR (status bar / F10) | | Tracks every 45° (5°-90° in Object snap settings) from the last point. |
| OTRACK (status bar) | | Pause on a snap point to acquire it (pause again to release); dotted horizontal / vertical lines then guide the cursor, and two of them meet at their crossing. |
| Snaps | | New: Insertion (text and blocks), Perpendicular and Tangent (from the last point). |

## Phase 3 batch 4 (2026-12-01)
| Command | Alias | What it does |
|---|---|---|
| PLINE … A / L | PL | A switches to arc segments that continue tangent from the last segment; L switches back to lines. |
| FILLET … P | F | P = select a polyline: every corner between two straight segments is rounded with the current radius. |
| JOIN | J | Now joins arcs too: the result is one polyline with arc segments. |
| Associative dimensions | DLI / DAL | Points picked with an object snap stay attached: move or stretch the wall and the dimension follows. Dragging a dimension point detaches it. |
| GCHORIZONTAL / GCVERTICAL | GCH / GCV | Keep a line horizontal / vertical. |
| GCPARALLEL / GCPERPENDICULAR | GCPA / GCPE | Keep the second line parallel / at 90° to the first (it turns about its middle). |
| GCEQUAL / GCCOINCIDENT / GCFIX | GCE / GCC / GCF | Same length; ends kept together (click near the ends); line fixed in place. |
| DELCON | | Remove all constraints from the selected objects. |

### Phase 4 batch "P4a" (2026-12-01)

| Command | Alias | Notes |
|---|---|---|
| CAL | QC, QUICKCALC | Calculator: `+ - * / ^ ( )`, `²`, `sqrt`, `sin/cos/tan` (degrees), `asin/acos/atan/atan2`, `abs/round/floor/ceil/min/max/hypot`, `ln/log/exp`, `pi`, and units (`8 ft + 6 in`, `2.4m`). Shows lengths, areas (m²) and volumes. **The same calculations can be typed at any prompt** that asks for a length, number or angle, e.g. `@2400-2*18,0` or circle radius `(1800-3*18)/2`. A length plus a plain number (`8 ft + 6`) is refused: write the unit on both. |
| LENGTHEN | LEN | Click an object to see its length. DElta (negative shortens; `A` for an angle on arcs), Percent, Total (`A` = total arc angle), DYnamic (pick the new end). Then click objects near the end to change; Enter to finish. Lines, arcs, open polylines (straight or arc end segment). Each change is one undo step. |
| CHAMFER | CHA | Added: **A**ngle (length on the first line + angle from it); **P**olyline (cuts every straight corner with the two distances, each segment gives at most half its length; one undo step). |

### DXF (2026-12-01)

| Command | Where | Notes |
|---|---|---|
| DXFIN | File › Import DWG / DXF…, Studio home | Choose a .dxf (or .dwg). The units are suggested, a report shows what was imported exactly, simplified or left out, then it is saved as a new drawing. Blocks, dimensions, hatches, ellipses and splines stay editable. |
| DXFOUT | File › Export DXF… | AutoCAD 2000 DXF in mm, cm, m, inches or feet. The file downloads and the dialog lists what was written. See DXF_COMPATIBILITY_REPORT.md. |

### Layouts and PDF (2026-12-01)

| Command | Alias / where | Notes |
|---|---|---|
| LAYOUT | LO; + next to the Model tab | N new (A3 landscape, title block, one viewport with the whole drawing at a standard scale), C copy, R rename, D delete, S set (a layout name or `Model`), ? list. Names are unique; "Model" is reserved. |
| MVIEW | MV; Output › Add viewport | On a layout: two corners on the sheet (or Enter = fill the free area). The new viewport shows the whole drawing at the largest standard scale that fits. |
| PAGESETUP | Output › Page setup | Opens the page setup panel: paper, orientation, plot style, margin, viewports (scale, centre, position, size, frame), title block fields. |
| PLOT | PRINT; Ctrl+P; File › Plot to PDF | Vector PDF at true scale: the current layout, or model space on a chosen paper (fit or a scale). Print it at 100 % / actual size. |
| PUBLISH | File › Publish | Several layouts into one PDF, one page each. |
| Mouse on a layout tab | | Click a viewport to select it; drag to move it; Ctrl+drag to pan the drawing inside it; wheel zooms the sheet. |
