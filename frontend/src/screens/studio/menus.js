// Mood Design Studio — menu bar and ribbon definitions.
// Every entry either runs something real (`a`: "cmd:NAME" | "ui:name" | "pref:name") or is shown unavailable with its phase.
const P = (label, phase) => ({ label, phase });

export const MENUS = [
  { label: "File", items: [
    { label: "New drawing…", a: "ui:new", key: "Ctrl+N" }, { label: "Open…", a: "ui:open", key: "Ctrl+O" },
    { label: "Save", a: "ui:save", key: "Ctrl+S" }, { label: "Save revision…", a: "ui:revision" }, { label: "Revisions…", a: "ui:revisions" },
    { label: "Save as copy…", a: "ui:saveCopy" }, { label: "Rename…", a: "ui:rename" }, "-",
    { label: "Close drawing", a: "ui:closeTab" }, { label: "Return to Staff Pilot", a: "ui:exit" }, "-",
    { label: "Import DWG / DXF…", a: "cmd:DXFIN", key: "DXFIN" }, { label: "Export DXF…", a: "cmd:DXFOUT", key: "DXFOUT" }, "-",
    { label: "Plot to PDF…", a: "cmd:PLOT", key: "Ctrl+P" }, { label: "Publish (batch plot)…", a: "cmd:PUBLISH", key: "PUBLISH" },
  ] },
  { label: "Edit", items: [
    { label: "Undo", a: "ui:undo", key: "Ctrl+Z" }, { label: "Redo", a: "ui:redo", key: "Ctrl+Y" }, "-",
    { label: "Copy", a: "cmd:COPYCLIP", key: "Ctrl+C" }, { label: "Paste", a: "cmd:PASTECLIP", key: "Ctrl+V" }, "-",
    { label: "Select all", a: "cmd:SELECTALL", key: "Ctrl+A" }, { label: "Erase", a: "cmd:ERASE", key: "Del" },
  ] },
  { label: "View", items: [
    { label: "Zoom extents", a: "cmd:ZOOM E", key: "Z E" }, { label: "Zoom window", a: "cmd:ZOOM" }, { label: "Zoom in", a: "cmd:ZOOM I" }, { label: "Zoom out", a: "cmd:ZOOM O" },
    { label: "Pan", a: "cmd:PAN", key: "wheel-drag" }, "-",
    { label: "Grid", a: "pref:grid", key: "F7", toggle: "grid" }, { label: "Lineweight display", a: "pref:lwt", toggle: "lwt" },
    { label: "Dark drafting canvas", a: "pref:dark", toggle: "dark" }, { label: "Collapse ribbon", a: "pref:ribbonCollapsed", toggle: "ribbonCollapsed" },
    { label: "Full screen", a: "ui:fullscreen", key: "F11" }, "-", P("Named views", 4), P("3D views / orbit", 6),
  ] },
  { label: "Insert", items: [{ label: "Block…", a: "cmd:INSERT", key: "I" }, { label: "Create block…", a: "cmd:BLOCK", key: "B" }, { label: "Attribute definition…", a: "cmd:ATTDEF", key: "ATT" }, { label: "Edit attributes…", a: "cmd:ATTEDIT", key: "ATE" }, "-", P("Reference image…", 4), P("DXF underlay…", 4)] },
  { label: "Format", items: [{ label: "Layers…", a: "cmd:LAYER", key: "LA" }, { label: "Units…", a: "cmd:UNITS", key: "UN" }, { label: "Text style…", a: "cmd:STYLE", key: "ST" }, { label: "Dimension style…", a: "cmd:DIMSTYLE", key: "D" }] },
  { label: "Tools", items: [{ label: "Object snap settings…", a: "cmd:OSNAP", key: "OS" }, { label: "Cursor size…", a: "cmd:OSNAP" }, { label: "Measure distance", a: "cmd:DIST", key: "DI" }, { label: "Measure area", a: "cmd:AREA", key: "AA" }, { label: "Calculator", a: "cmd:CAL", key: "CAL" }, P("Customize aliases", 3)] },
  { label: "Draw", items: [
    { label: "Line", a: "cmd:LINE", key: "L" }, { label: "Polyline", a: "cmd:PLINE", key: "PL" }, { label: "Rectangle", a: "cmd:RECTANG", key: "REC" },
    { label: "Circle", a: "cmd:CIRCLE", key: "C" }, { label: "Arc", a: "cmd:ARC", key: "A" }, "-",
    { label: "Polygon", a: "cmd:POLYGON", key: "POL" }, { label: "Text", a: "cmd:TEXT", key: "DT" }, "-",
    { label: "Ellipse", a: "cmd:ELLIPSE", key: "EL" }, { label: "Spline", a: "cmd:SPLINE", key: "SPL" }, { label: "Hatch", a: "cmd:HATCH", key: "H" },
    { label: "Multiline text", a: "cmd:MTEXT", key: "T" }, { label: "Leader", a: "cmd:LEADER", key: "LE" },
  ] },
  { label: "Dimension", items: [{ label: "Linear", a: "cmd:DIMLINEAR", key: "DLI" }, { label: "Aligned", a: "cmd:DIMALIGNED", key: "DAL" }, "-", { label: "Dimension style…", a: "cmd:DIMSTYLE", key: "D" }, "-", { label: "Angular", a: "cmd:DIMANGULAR", key: "DAN" }, { label: "Radius", a: "cmd:DIMRADIUS", key: "DRA" }, { label: "Diameter", a: "cmd:DIMDIAMETER", key: "DDI" }, { label: "Leader", a: "cmd:LEADER", key: "LE" }] },
  { label: "Modify", items: [
    { label: "Move", a: "cmd:MOVE", key: "M" }, { label: "Copy", a: "cmd:COPY", key: "CO" }, { label: "Rotate", a: "cmd:ROTATE", key: "RO" },
    { label: "Scale", a: "cmd:SCALE", key: "SC" }, { label: "Mirror", a: "cmd:MIRROR", key: "MI" }, { label: "Erase", a: "cmd:ERASE", key: "E" }, "-",
    { label: "Trim", a: "cmd:TRIM", key: "TR" }, { label: "Extend", a: "cmd:EXTEND", key: "EX" }, { label: "Offset", a: "cmd:OFFSET", key: "O" },
    { label: "Fillet", a: "cmd:FILLET", key: "F" }, { label: "Chamfer", a: "cmd:CHAMFER", key: "CHA" }, { label: "Array", a: "cmd:ARRAY", key: "AR" },
    { label: "Break", a: "cmd:BREAK", key: "BR" }, { label: "Join", a: "cmd:JOIN", key: "J" }, { label: "Explode", a: "cmd:EXPLODE", key: "X" }, "-", { label: "Stretch", a: "cmd:STRETCH", key: "S" }, { label: "Lengthen", a: "cmd:LENGTHEN", key: "LEN" },
  ] },
  { label: "Parametric", items: [{ label: "Horizontal", a: "cmd:GCHORIZONTAL", key: "GCH" }, { label: "Vertical", a: "cmd:GCVERTICAL", key: "GCV" }, { label: "Parallel", a: "cmd:GCPARALLEL", key: "GCPA" }, { label: "Perpendicular", a: "cmd:GCPERPENDICULAR", key: "GCPE" }, { label: "Equal", a: "cmd:GCEQUAL", key: "GCE" }, { label: "Coincident", a: "cmd:GCCOINCIDENT", key: "GCC" }, { label: "Fix", a: "cmd:GCFIX", key: "GCF" }, "-", { label: "Delete constraints", a: "cmd:DELCON" }, "-", P("Dimensional constraints", 3)] },
  { label: "Model", items: [P("Walls / rooms / doors / windows", 5), P("3D model from plan", 6), P("Solids & meshes", 6)] },
  { label: "Materials", items: [P("Material library", 7)] },
  { label: "Render", items: [P("Render preview", 10), P("Render gallery", 10)] },
  { label: "Manufacturing", items: [P("Furniture engineering", 7), P("Cutting list", 8), P("Bill of materials", 8)] },
  { label: "Output", items: [
    { label: "New layout", a: "cmd:LAYOUT N", key: "LO" }, { label: "Page setup…", a: "cmd:PAGESETUP", key: "PAGESETUP" }, { label: "Add viewport", a: "cmd:MVIEW", key: "MV" }, "-",
    { label: "Plot to PDF…", a: "cmd:PLOT", key: "Ctrl+P" }, { label: "Publish (batch plot)…", a: "cmd:PUBLISH", key: "PUBLISH" }, "-", { label: "Export DXF…", a: "cmd:DXFOUT", key: "DXFOUT" },
  ] },
  { label: "Window", items: [{ label: "Drawing tabs", a: "ui:tabsInfo" }] },
  { label: "Help", items: [{ label: "Command reference", a: "cmd:HELP", key: "?" }, { label: "Getting started (for AutoCAD users)", a: "ui:guide" }, { label: "Feature status", a: "ui:features" }] },
];

// Ribbon: tab -> groups -> tools. Tool: { id, label, a, icon, key } or planned P(label, phase)
export const RIBBON = [
  { tab: "Home", groups: [
    { name: "Draw", tools: [
      { label: "Line", a: "cmd:LINE", icon: "line", key: "L", big: true }, { label: "Polyline", a: "cmd:PLINE", icon: "pline", key: "PL", big: true },
      { label: "Circle", a: "cmd:CIRCLE", icon: "circle", key: "C" }, { label: "Arc", a: "cmd:ARC", icon: "arc", key: "A" },
      { label: "Rectangle", a: "cmd:RECTANG", icon: "rect", key: "REC" }, { label: "Polygon", a: "cmd:POLYGON", icon: "polygon", key: "POL" }, { label: "Hatch", a: "cmd:HATCH", icon: "hatch", key: "H" },
      { label: "Ellipse", a: "cmd:ELLIPSE", icon: "ellipse", key: "EL" }, { label: "Spline", a: "cmd:SPLINE", icon: "spline", key: "SPL" },
    ] },
    { name: "Modify", tools: [
      { label: "Move", a: "cmd:MOVE", icon: "move", key: "M" }, { label: "Copy", a: "cmd:COPY", icon: "copy", key: "CO" },
      { label: "Rotate", a: "cmd:ROTATE", icon: "rotate", key: "RO" }, { label: "Scale", a: "cmd:SCALE", icon: "scale", key: "SC" },
      { label: "Mirror", a: "cmd:MIRROR", icon: "mirror", key: "MI" }, { label: "Erase", a: "cmd:ERASE", icon: "erase", key: "E" },
      { label: "Trim", a: "cmd:TRIM", icon: "trim", key: "TR" }, { label: "Extend", a: "cmd:EXTEND", icon: "extend", key: "EX" },
      { label: "Offset", a: "cmd:OFFSET", icon: "offset", key: "O" }, { label: "Fillet", a: "cmd:FILLET", icon: "fillet", key: "F" },
      { label: "Array", a: "cmd:ARRAY", icon: "array", key: "AR" }, { label: "Explode", a: "cmd:EXPLODE", icon: "explode", key: "X" }, { label: "Stretch", a: "cmd:STRETCH", icon: "stretch", key: "S" },
      { label: "Chamfer", a: "cmd:CHAMFER", icon: "chamfer", key: "CHA" }, { label: "Lengthen", a: "cmd:LENGTHEN", icon: "lengthen", key: "LEN" },
    ] },
    { name: "Annotation", tools: [{ label: "Text", a: "cmd:TEXT", icon: "text", key: "DT" }, { label: "Dimension", a: "cmd:DIMLINEAR", icon: "dim", key: "DLI" }, { label: "Leader", a: "cmd:LEADER", icon: "leader", key: "LE" }] },
    { name: "Layers", special: "layers" },
    { name: "Clipboard", tools: [{ label: "Copy", a: "cmd:COPYCLIP", icon: "clip", key: "Ctrl+C" }, { label: "Paste", a: "cmd:PASTECLIP", icon: "paste", key: "Ctrl+V" }] },
    { name: "Utilities", tools: [{ label: "Distance", a: "cmd:DIST", icon: "dist", key: "DI" }, { label: "Area", a: "cmd:AREA", icon: "area", key: "AA" }, { label: "Calculator", a: "cmd:CAL", icon: "calc", key: "CAL" }, { label: "Select all", a: "cmd:SELECTALL", icon: "selall", key: "Ctrl+A" }] },
    { name: "View", tools: [{ label: "Extents", a: "cmd:ZOOM E", icon: "zext", key: "Z E" }, { label: "Window", a: "cmd:ZOOM", icon: "zwin", key: "Z" }, { label: "Pan", a: "cmd:PAN", icon: "pan", key: "P" }] },
  ] },
  { tab: "Insert", groups: [{ name: "Block", tools: [{ label: "Insert", a: "cmd:INSERT", icon: "insert", key: "I" }, { label: "Create", a: "cmd:BLOCK", icon: "block", key: "B" }, { label: "Attribute", a: "cmd:ATTDEF", icon: "attdef", key: "ATT" }, { label: "Edit attributes", a: "cmd:ATTEDIT", icon: "attedit", key: "ATE" }] }, { name: "Import", tools: [{ label: "DWG / DXF", a: "cmd:DXFIN", icon: "dxf" }, P("PDF / image reference", 4)] }] },
  { tab: "Annotate", groups: [{ name: "Text", tools: [{ label: "Single line", a: "cmd:TEXT", icon: "text", key: "DT" }, { label: "Multiline", a: "cmd:MTEXT", icon: "mtext", key: "T" }] }, { name: "Dimensions", tools: [{ label: "Linear", a: "cmd:DIMLINEAR", icon: "dim", key: "DLI" }, { label: "Aligned", a: "cmd:DIMALIGNED", icon: "dimal", key: "DAL" }, { label: "Angular", a: "cmd:DIMANGULAR", icon: "dimang", key: "DAN" }, { label: "Radius", a: "cmd:DIMRADIUS", icon: "dimrad", key: "DRA" }, { label: "Diameter", a: "cmd:DIMDIAMETER", icon: "dimdia", key: "DDI" }, { label: "Style", a: "cmd:DIMSTYLE", icon: "dimstyle", key: "D" }] }, { name: "Leaders", tools: [{ label: "Leader", a: "cmd:LEADER", icon: "leader", key: "LE" }] }, { name: "Tables", tools: [P("Table", 3)] }] },
  { tab: "Parametric", groups: [{ name: "Geometric", tools: [{ label: "Horizontal", a: "cmd:GCHORIZONTAL", icon: "gch", key: "GCH" }, { label: "Vertical", a: "cmd:GCVERTICAL", icon: "gcv", key: "GCV" }, { label: "Parallel", a: "cmd:GCPARALLEL", icon: "gcpa", key: "GCPA" }, { label: "Perpendicular", a: "cmd:GCPERPENDICULAR", icon: "gcpe", key: "GCPE" }, { label: "Equal", a: "cmd:GCEQUAL", icon: "gce", key: "GCE" }, { label: "Coincident", a: "cmd:GCCOINCIDENT", icon: "gcc", key: "GCC" }, { label: "Fix", a: "cmd:GCFIX", icon: "gcf", key: "GCF" }, { label: "Delete", a: "cmd:DELCON", icon: "erase" }] }, { name: "Dimensional", tools: [P("Distance", 3), P("Angle", 3)] }] },
  { tab: "View", groups: [{ name: "Navigate", tools: [{ label: "Extents", a: "cmd:ZOOM E", icon: "zext" }, { label: "Zoom in", a: "cmd:ZOOM I", icon: "zin" }, { label: "Zoom out", a: "cmd:ZOOM O", icon: "zout" }] }, { name: "Display", tools: [{ label: "Grid", a: "pref:grid", icon: "grid", toggle: "grid" }, { label: "Lineweight", a: "pref:lwt", icon: "lwt", toggle: "lwt" }, { label: "Dark canvas", a: "pref:dark", icon: "dark", toggle: "dark" }] }, { name: "Views", tools: [P("Named views", 4), { label: "Viewport", a: "cmd:MVIEW", icon: "viewport", key: "MV" }] }] },
  { tab: "Manage", groups: [{ name: "Drawing", tools: [{ label: "Units", a: "cmd:UNITS", icon: "units" }, { label: "Layers", a: "cmd:LAYER", icon: "layers" }, { label: "Revisions", a: "ui:revisions", icon: "rev" }] }, { name: "Customise", tools: [P("Aliases", 3), P("Layer templates", 3)] }] },
  { tab: "Output", groups: [
    { name: "Plot", tools: [{ label: "Plot PDF", a: "cmd:PLOT", icon: "plot", big: true, key: "Ctrl+P" }, { label: "Publish", a: "cmd:PUBLISH", icon: "publish" }] },
    { name: "Layout", tools: [{ label: "New layout", a: "cmd:LAYOUT N", icon: "layout", key: "LO" }, { label: "Page setup", a: "cmd:PAGESETUP", icon: "pagesetup" }, { label: "Viewport", a: "cmd:MVIEW", icon: "viewport", key: "MV" }] },
    { name: "Export", tools: [{ label: "DXF", a: "cmd:DXFOUT", icon: "dxf" }] }] },
  { tab: "Architecture", groups: [{ name: "Build", tools: [P("Wall", 5), P("Door", 5), P("Window", 5), P("Room", 5), P("Column", 5)] }] },
  { tab: "3D Modeling", groups: [{ name: "Create", tools: [P("Box", 6), P("Extrude", 6), P("Revolve", 6)] }, { name: "Edit", tools: [P("Union", 6), P("Subtract", 6)] }] },
  { tab: "Interior", groups: [{ name: "Place", tools: [P("Furniture", 7), P("Lighting", 7)] }] },
  { tab: "Furniture", groups: [{ name: "Engineer", tools: [P("Panel", 7), P("Parametric template", 7), P("Hardware", 7)] }] },
  { tab: "Materials", groups: [{ name: "Library", tools: [P("Boards", 7), P("Laminates", 7), P("Hardware", 7)] }] },
  { tab: "Render", groups: [{ name: "Render", tools: [P("Preview", 10), P("Render job", 10), P("Gallery", 10)] }] },
  { tab: "Manufacturing", groups: [{ name: "Outputs", tools: [P("Cutting list", 8), P("BOM", 8), P("Board optimisation", 8)] }] },
];

export const SHORTCUTS = [
  ["Esc", "Cancel the command / clear the selection"], ["Enter or Space (empty input)", "Finish the step, or repeat the last command"],
  ["Type a command or alias", "Starts typing in the command line (e.g. L, PL, C, M, CO, RO)"], ["Del", "Erase the selection"],
  ["Ctrl+Z / Ctrl+Y", "Undo / Redo"], ["Ctrl+S", "Save"], ["Ctrl+C / Ctrl+V", "Copy / Paste"], ["Ctrl+A", "Select all"],
  ["F3", "Object snap on/off"], ["F7", "Grid on/off"], ["F8", "Ortho on/off"], ["F9", "Grid snap on/off"],
  ["Mouse wheel", "Zoom at the cursor"], ["Wheel-drag (middle button)", "Pan"], ["Double-click the wheel", "Zoom extents"],
  ["Drag left → right", "Window selection (objects fully inside)"], ["Drag right → left", "Crossing selection (objects touched)"],
  ["Shift + click / drag", "Remove from the selection"], ["Drag a blue grip", "Stretch / move that point (snaps apply)"],
  ["Ctrl+P", "Plot to PDF"], ["Layout tab: drag a viewport", "Move it on the sheet"], ["Layout tab: Ctrl + drag a viewport", "Pan the drawing inside it"],
];
