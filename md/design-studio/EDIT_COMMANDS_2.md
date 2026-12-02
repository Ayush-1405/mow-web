# Mood Design Studio — editing commands, second set (spec §9 and §10)

**Date:** 2026-12-02. **Code:**
- `frontend/src/studio/core/commands.js`: the commands.
- `core/groups.js`: groups.
- `core/modify.js`: ALIGN, OVERKILL, PEDIT Fit / Spline / Decurve, REVERSE.
- `controller.js`: group selection by click and window.
- `io/dxfExport.js`, `io/dxfImport.js` and `io/dxf/read.js`: groups in DXF.

**Tests:**
- `tests/studio_edit_more.test.mjs` (18 tests).
- `dev/e2e_edit2.mjs` (Edge, 21 checks).
- The command sweep (8 new scenarios).

All of these are in the **Modify** menu. The ribbon (Home) has Edit polyline, Align and Match props in **Modify**, and Group and Ungroup in a new **Groups** group. **Tools › Group selection on / off** switches group selection.

## Commands

| Command (alias) | What it does |
|---|---|
| GROUP (G) | Makes a group of the selected objects. Type **N** for a name and **D** for a description before you pick. A group made without a name is *unnamed* (`*A1`, `*A2` …), as in AutoCAD. An object can be in several groups. One undo step. |
| UNGROUP | Dissolves a group; the objects stay. Pick a member, or type N and the group's name. With objects already selected, it dissolves their groups. |
| GROUPEDIT | Pick a group, then **Add objects**, **Remove objects** or **REName**. While removing, objects are picked one by one, not as a group. Removing every object deletes the group. |
| MATCHPROP (MA, PAINTER) | Pick the source object, then the objects to change; Enter ends. With one object selected first, that object is the source. **Settings** (S) switches each property on or off. The settings are kept until the page is reloaded. Each pick is one undo step. |
| ALIGN (AL) | Pick objects, then pairs of points: first source and destination, then (optionally) the second pair. One pair only moves the objects. Two pairs move them and turn them. Answer **Yes** to "Scale objects based on alignment points?" to also scale them. A third pair is asked for, as in AutoCAD, but not used: the Studio is 2D. Quarter turns are exact. |
| PEDIT (PE) | Edits a polyline. **M** (Multiple) edits several at once. A picked line or arc can be turned into a polyline; it keeps its id, layer and look. PEDITACCEPT 1 skips that question. The options are listed below. |
| OVERKILL | Deletes duplicate objects and merges overlapping ones; the results are listed under OVERKILL below. One undo step. |
| REVERSE | Lines, polylines and splines run the other way: start and end swap, and the shape stays the same. Other objects are skipped, and the command says how many. |

PEDIT options:
- **Close / Open.**
- **Join:** lines, arcs and polylines that meet the ends. With Multiple there is a **fuzz distance**: ends that far apart are joined by a short straight segment (AutoCAD's "Add" join type).
- **Width:** one width for every segment.
- **Edit vertex:** Next, Previous, Insert, Move, Straighten, Break and eXit. An ✕ marks the current vertex.
- **Fit:** two arcs per segment, through every vertex, smooth at every joint.
- **Spline:** a cubic B-spline on the vertices, drawn as 8 straight pieces per segment.
- **Decurve:** brings back the corners of a Fit or Spline curve.
- **Reverse.**
- **Undo:** steps back one PEDIT change at a time.

OVERKILL:
- **What it removes:**
  - duplicates of any kind of object;
  - lines lying inside other lines;
  - lines that partly overlap (merged into one);
  - with **combine End to end**, lines that only touch end to end;
  - arcs of the same circle: they merge, become a circle when they make a full turn, and an arc lying on a circle goes;
  - repeated vertices and the middle vertex of straight runs inside polylines.
- **Settings:**
  - the tolerance (default 0.000001 mm);
  - which properties may differ (colour, layer, linetype, lineweight);
  - each of the merging rules can be switched off.
- **What stays:** the object drawn first is the one kept.

## Group selection (PICKSTYLE)

- **PICKSTYLE 1 (the default).** Clicking or windowing one member of a group selects the whole group.
  - Delete, MOVE and the other commands then act on all of it.
  - Shift+click takes the whole group out of the selection again.
  - `L` (last object) at Select objects also brings its group.
- **PICKSTYLE 0.** Objects are picked one by one.
- **Switching it.** Use **Ctrl+Shift+A**, **Tools › Group selection on / off**, or type `PICKSTYLE`.
  - Values 2 and 3 (associative hatch selection) are refused: hatches in the Studio are not associative.
- **Ctrl+Shift+A in a real browser.** The browser test sends the key straight to the page.
  - Chrome and Edge may keep Ctrl+Shift+A for their own tab search; this is not checked yet.
  - If the key does nothing, use the menu or PICKSTYLE.

## How groups behave

- **What a group stores.** Only the ids of its objects, in the drawing (`doc.groups`). An erased, exploded or joined object drops out of its group. Undo brings it back into the group.
- **When a drawing opens.** Groups whose objects are all gone are cleared away, and members that no longer exist are dropped.
- **Copying.** COPY of every member of a group makes an unnamed group of the copies, as AutoCAD does.
  - ARRAY, MIRROR and paste do not group their copies yet.
- **DXF out.** Groups are written as AutoCAD GROUP objects in the ACAD_GROUP dictionary, with the description and the unnamed flag. Each member names its group in its reactors, as AutoCAD writes it.
- **DXF in.** Groups come back with their names and members. Names with characters the Studio does not allow get `_` instead. Clashing names get `_2`, `_3` and so on.
- **DWG.** Groups are not read from DWG files yet: the Studio's DWG reader does not decode the dictionary objects.

## What else changed

- **The ribbon fits the window.**
  - Before, when the Home tab was wider than the window, its groups squeezed together and labels overlapped. The "Rev cloud" and "Move" overlap came from the previous batch.
  - Now groups never shrink. When the window is too narrow, the less-used groups (Groups, Clipboard, Utilities, View) show icons only, with the name in each tooltip.
  - In a narrower window still, every small tool shows its icon only. If even that is too wide, the row scrolls.
  - At 1600 px the Home tab fits without scrolling (browser-tested).
- **Enter at "Select objects".** It now ends the selection in every case. Before, it did nothing when the engine ran without a screen (the node tests).
- **A fresh selection per prompt.** Each new "Select objects" prompt starts empty. This matters for commands that ask for several selections, such as MATCHPROP and GROUPEDIT.
- **Polylines remember their corners.** A polyline made by PEDIT Fit or Spline keeps its original corners. They move, turn, scale and mirror with it. Decurve uses them only while the curve is unchanged. After a grip edit, Decurve straightens the arcs instead, and says so.

## Not done yet

- **Draw commands:** TABLE and REGION (with UNION, SUBTRACT and INTERSECT).
- **PEDIT:**
  - a different width at each vertex (Edit vertex › Width);
  - Tangent;
  - Ltype gen;
  - Join type "Extend" (lengthening ends to meet).
- **MATCHPROP:**
  - text justification and oblique angle;
  - table, viewport and multileader-style settings (the Studio has no such objects yet);
  - a Settings dialog (the command line toggles them).
- **Groups:**
  - the group dialog (CLASSICGROUP);
  - group bounding box highlight on hover;
  - groups from DWG files;
  - grouping copies made by ARRAY, MIRROR or paste.
- **Not checked yet:**
  - an exported DXF with groups opened in AutoCAD;
  - Ctrl+Shift+A in a normal (not headless) Chrome or Edge window.
