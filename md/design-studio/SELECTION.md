# Mood Design Studio — selection (spec §10, task 6)

**Date:** 2026-12-02.

**Code:**
- `frontend/src/studio/core/select.js`: polygon and fence tests, SELECTSIMILAR, Quick select.
- `core/entities.js` (`selectShape`): what the polygon and fence tests see of each kind of object.
- `core/commands.js`: the keywords at "Select objects", SELECT, SELECTSIMILAR, QSELECT.
- `controller.js`: clicks and windows during a command go to the command engine.
- `screens/studio/qselect.jsx`: the Quick select dialog.

**Tests:**
- `tests/studio_select.test.mjs` (10 tests).
- `dev/e2e_select.mjs` (Edge, 28 checks).
- The command sweep (3 new scenarios).

## At "Select objects"

As in AutoCAD, each click, window or keyword **adds** to the selection, and **Enter** hands it to the command. The history shows
"n found, m total" each time. The keywords are not listed in the prompt; type `?` to list them.

| Keyword | What it does |
|---|---|
| Window (W) | Two corners; objects entirely inside, whichever way you drag. |
| Crossing (C) | Two corners; objects inside or touching the rectangle. |
| Fence (F) | Click points of a line (Enter ends; U takes the last point back). Objects the line crosses. |
| WPolygon (WP) | Click the corners of a polygon. Objects entirely inside it. |
| CPolygon (CP) | Same, objects inside or crossing it. |
| Previous (P) | The objects the last command used. |
| Last (L) | The newest object. |
| ALL | Every object you can edit. |
| Group (G) | The objects of a named group. |
| Remove (R) | From now on, picks take objects out (the prompt reads "Remove objects"). |
| Add (A) | Back to adding. |
| Undo (U) | Takes back the last pick, window or keyword. |
| SIngle (SI) | The next pick or window ends the selection on its own. |

Details:
- **Shift+click** takes objects out, as before.
- **Polygons and fences:**
  - While you click their points, the shape follows the cursor: dashed for CPolygon and Fence, solid for WPolygon.
  - A point that would make the polygon's sides cross is refused, as in AutoCAD.
  - A polygon needs three points, a fence two.
- **The tests are exact.** Lines, arcs and circles are cut where they meet the polygon. Each part is checked on its own, so:
  - a line that leaves a U-shaped polygon through its notch and comes back is not "inside";
  - a fence through the missing half of an arc does not pick it;
  - a crossing polygon drawn inside a circle does not pick the circle.

  Text counts by its box. A hatch, table or wipeout is touched anywhere inside it, as with the crossing window. Construction lines and rays are never inside.
- **Hidden layers and locked layers.** Objects on them are never picked.
- **Group selection.** With PICKSTYLE 1, a window, fence or polygon on one member of a group brings the whole group, as a click does.
- **Previous.**
  - Previous is the set handed to the last command, including objects you selected before starting it.
  - Erased objects drop out of it.
  - It is kept per drawing tab until the page is reloaded.

**Changed: MOVE, COPY, ROTATE, SCALE and MIRROR now end with nothing selected**, as AutoCAD does. Before, their objects stayed
selected (with grips) and the next command took them at once. Type P at the next "Select objects" to use them again.

**Changed: ALL and L.** Before, typing ALL or L ended the selection at once. They now add and keep asking, as in AutoCAD, so
you press Enter after them.

## Commands

| Command | What it does |
|---|---|
| SELECT | Select objects with any of the methods above. The objects stay selected (with grips) for the next command, and become the Previous set. |
| SELECTSIMILAR | Pick objects (or select them first). Every object **of the same kind** that also matches on the properties SELECTSIMILARMODE names is selected. **SEttings** switches those properties on and off. Also on the right-click menu when something is selected. |
| QSELECT | The Quick select dialog, described below. On the ribbon (Home › Utilities), in Edit › Quick select…, and on the right-click menu. |

### SELECTSIMILAR

**What counts as the same kind:**
- Single-line text and multiline text are different kinds.
- Each kind of dimension (linear, aligned, radius, diameter, angular) is its own.
- A filled polyline is not an ordinary polyline.

**SELECTSIMILARMODE** (a user setting, default 130 = layer + name, as in AutoCAD) is the sum of:

| Value | Compares |
|---|---|
| 1 | Colour |
| 2 | Layer |
| 4 | Linetype |
| 8 | Linetype scale |
| 16 | Lineweight |
| 32 | Plot style |
| 64 | Object style (text style of texts, notes, dimensions and tables) |
| 128 | Name (the block of a block reference) |

8 and 32 change nothing: objects here have no linetype scale or plot style of their own.

### Quick select (QSELECT)

The dialog's fields:
- **Apply to.** The entire drawing, or the current selection (offered when something is selected, and chosen by default then).
- **Object type.**
  - "Multiple", or one type, each with its count. The list only shows the types present.
  - Text and MText are separate types.
- **Properties.**
  - Colour, Layer, Linetype and Lineweight for every type.
  - Each type adds its own, for example:
    - Line: start and end X / Y, delta X / Y, length, angle.
    - Circle: centre, radius, diameter, circumference, area.
    - Arc: angles and arc length.
    - Polyline: closed, vertices, length, area, width.
    - Text: contents, style, height, rotation.
    - Dimension: type, measurement, text override.
    - Hatch: pattern, scale, angle, area.
    - Block reference: name, position, scale, rotation, mirrored.
    - Table, region, wipeout, ellipse, spline, point and construction lines have theirs too.
- **Operator.**
  - = Equals, <> Not equal, > Greater than, < Less than, * Wildcard match, Select all.
  - Only the operators that make sense for the property are offered: > and < for numbers, * for text.
- **Value.**
  - Lengths are in the drawing's unit unless you type one (250cm). Areas are in square units. Angles are in degrees.
  - Text comparisons ignore upper and lower case.
  - The wildcards are AutoCAD's: `*` any text, `?` one character, `#` a digit, `@` a letter, `.` neither, `[AB]` one of, `[~AB]` none of, `~` at the start = not, `` ` `` takes the next character as it is, and commas separate alternatives.
- **How to apply.**
  - Include: the matching objects.
  - Exclude: the objects of that type that do not match.
  - **Append to current selection set** keeps what was already selected.

**How values are compared:**
- **Equal numbers.** Two numbers are equal within a millionth of their size, and 0° and 360° are the same direction.
- **A property an object does not have never matches, not even with <>.** For example, the area of an open polyline.

## Not done yet

- **Lasso** selection (press and drag a free shape) and **click, release, click** windows: windows are dragged.
- **Selection cycling** (SELECTIONCYCLING) when objects overlap: the nearest one is picked.
- **Named selection sets**, FILTER, and Quick select's "Select objects" button inside the dialog.
- **BOX, AUto, Multiple, SUbobject and Object** at "Select objects".
- **Multifunction grips** (rotate, scale, mirror, add vertex from a grip menu).
- **SELECTSIMILAR's settings dialog:** the command line switches them.
