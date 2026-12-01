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
