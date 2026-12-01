// Mood Design Studio — feature register (single source for Help > Feature status and docs/design-studio/FEATURES.md).
// Status: "Verified" = automated tests run and passed; "Implemented" = built, needs designer / browser testing;
// "Not Started" = planned (the UI shows it disabled with its phase); "Blocked" = needs something we do not have.
export const FEATURES = [
  // Phase 0/1 — foundation
  ["Foundation", "Existing Staff Pilot audit, architecture, roadmap", 0, "Verified"],
  ["Foundation", "Studio entry from Interior Projects / Product Design R&D; access by department + project rules", 1, "Verified"],
  ["Foundation", "Full-screen workspace: header, menu bar, ribbon, drawing tabs, properties, command line, status bar", 1, "Verified"],
  ["Foundation", "Server storage of editable drawings, optimistic-concurrency saves, conflict handling", 1, "Verified"],
  ["Foundation", "Local recovery copy after a browser crash + leave-page warning", 1, "Verified"],
  ["Foundation", "Autosave to the server every 15 s (timer not yet covered by an automated test)", 1, "Implemented"],
  ["Foundation", "Named revisions (immutable snapshots)", 1, "Verified"],
  ["Foundation", "Open a revision read-only, save it as a copy", 1, "Implemented"],
  ["Foundation", "Audit trail (created / saved / renamed / revision / archived)", 1, "Verified"],
  // Phase 2 — manual CAD v1
  ["Manual CAD", "LINE, PLINE, RECTANG, CIRCLE (centre/radius, diameter, 2P, 3P), ARC (3-point, centre)", 2, "Verified"],
  ["Manual CAD", "Command line: aliases, prompts, options, history, repeat with Enter, cancel with Esc", 2, "Verified"],
  ["Manual CAD", "Coordinates: absolute, @relative, @polar, direct distance; units mm/cm/m/in/ft/ft-in with fractions", 2, "Verified"],
  ["Manual CAD", "Selection: click, window (left→right), crossing (right→left), Shift to remove, ALL", 2, "Verified"],
  ["Manual CAD", "MOVE, COPY (multiple), ROTATE, SCALE (factor / reference), MIRROR, ERASE", 2, "Verified"],
  ["Manual CAD", "Grip editing — line end grips (browser-tested)", 2, "Verified"],
  ["Manual CAD", "Grip editing — midpoints, vertices, centre, radius, arc points", 2, "Implemented"],
  ["Manual CAD", "Object snaps: endpoint, midpoint, centre, quadrant, intersection, nearest; ortho; grid; grid snap", 2, "Verified"],
  ["Manual CAD", "Properties panel: exact numeric editing of geometry; bulk layer / colour / linetype / lineweight", 2, "Verified"],
  ["Manual CAD", "Layers: create, rename, colour, linetype, lineweight, on/off, lock, plot, delete empty, current", 2, "Verified"],
  ["Manual CAD", "Undo / redo of every change (also layer and unit changes)", 2, "Verified"],
  ["Manual CAD", "Pan (wheel-drag), zoom (wheel at cursor), zoom extents / window / in / out", 2, "Implemented"],
  ["Manual CAD", "Clipboard copy / paste between drawings", 2, "Verified"],
  ["Manual CAD", "DIST and AREA measurement", 2, "Verified"],
  ["Manual CAD", "Multiple drawing tabs, each with its own undo history", 2, "Verified"],
  ["Manual CAD", "Light / dark drafting canvas", 2, "Implemented"],
  ["Manual CAD", "Polar tracking, object snap tracking, dynamic input tooltips", 3, "Not Started"],
  // Later phases
  ["Advanced CAD", "TRIM (quick: every object cuts), EXTEND, OFFSET, FILLET (lines, radius or 0), CHAMFER, BREAK, JOIN, EXPLODE, ARRAY (rectangular / polar copies), POLYGON — numeric tests + browser test by mouse", 3, "Verified"],
  ["Advanced CAD", "Single-line TEXT command; linear and aligned dimensions (the value updates when their points move)", 3, "Verified"],
  ["Advanced CAD", "STRETCH, LENGTHEN; FILLET / CHAMFER on polylines and arcs; associative arrays; dimensions that follow geometry automatically", 3, "Not Started"],
  ["Advanced CAD", "Text objects (from DWG import): display, select, move/rotate/scale/mirror, edit contents and height in Properties — unit-tested; Properties editing not yet browser-tested", 3, "Implemented"],
  ["Advanced CAD", "Multiline text, angular / radius / diameter dimensions, leaders, hatch, blocks, ellipse, spline", 3, "Not Started"],
  ["Advanced CAD", "Geometric constraints", 3, "Not Started"],
  ["Output", "DXF import / export, import report", 4, "Not Started"],
  ["Output", "Paper layouts, viewports, scales, title blocks, vector PDF, batch plotting", 4, "Not Started"],
  ["Output", "DWG import (AutoCAD 2004/2010/2013/2018 formats; own reader, nothing uploaded): layers, lines, arcs, circles, polylines, text, blocks (exploded), dimensions (as lines + text), solid hatches, unit check, import report — tested on 4 real company drawings", 4, "Verified"],
  ["Output", "DWG import of AutoCAD 2007-2009 format files; pattern hatches; leaders / multileaders; images; paper-space layouts", 4, "Not Started"],
  ["Output", "DWG export", 4, "Not Started"],
  ["Architecture", "Walls, rooms, doors, windows, columns, beams, room areas", 5, "Not Started"],
  ["3D", "3D viewport, linked 2D→3D, solids, meshes", 6, "Not Started"],
  ["Furniture", "Custom & parametric furniture, construction rules, materials, hardware", 7, "Not Started"],
  ["Manufacturing", "Cutting lists, BOM, hardware lists, board optimisation", 8, "Not Started"],
  ["Integration", "Approvals, quotation / SOD, procurement, inventory, factory job cards", 9, "Not Started"],
  ["Rendering", "Materials, lighting, render jobs, render gallery", 10, "Not Started"],
  ["AI", "Optional Mood AI through the same command engine", 11, "Not Started"],
];

export const PHASE_NAMES = {
  0: "Audit", 1: "Workspace foundation", 2: "Manual CAD v1", 3: "Advanced drafting", 4: "Migration & output", 5: "Architecture",
  6: "3D modelling", 7: "Furniture engineering", 8: "Manufacturing", 9: "Business integration", 10: "Rendering", 11: "Optional AI", 12: "Production readiness",
};
