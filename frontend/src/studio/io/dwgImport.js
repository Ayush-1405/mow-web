// Mood Design Studio — DWG (decoded by io/dwg) → Studio drawing, with an honest import report.
// Since December 2026 a DWG goes through the same converter as a DXF (io/dxfImport.js) by way of io/dwgAsDxf.js: blocks
// stay blocks (with AutoCAD's layer-0 and ByBlock rules), dimensions stay dimensions, pattern hatches, ellipses, splines,
// leaders and multileaders stay editable. Anything approximated or left out is counted with its reason.
import { UNIT_MM, UNIT_NAME } from "./dwg/index.js";
import { mtextPlain } from "./acad.js";
import { dwgAsDxf } from "./dwgAsDxf.js";
import { dxfToDocument } from "./dxfImport.js";

export { aciHex, cleanText, mtextPlain } from "./acad.js";

// ------------------------------------------------------------------ units
/**
 * Most company drawings have INSUNITS unset. Guess from what the dimensions actually print (inch marks like 222" or
 * 7'-6" mean the drawing unit is the inch). Returns { code, mmPerUnit, reason }. The user confirms before import.
 */
export function guessUnits(dwg) {
  if (UNIT_MM[dwg.units]) return { code: dwg.units, mmPerUnit: UNIT_MM[dwg.units], reason: "set in the drawing" };
  let inch = 0, plain = 0;
  const look = (s) => {
    const t = String(s || "");
    if (/\d\s*"|\d'\s*-?\s*\d|\d\s*'/.test(t)) inch++;
    else if (/^\s*\d+(\.\d+)?\s*$/.test(t)) plain++;
  };
  let seen = 0;
  for (const o of dwg.objects.values()) {
    if (!o.typeName.startsWith("DIMENSION_")) continue;
    const blk = dwg.blocks.get(o.data.block);
    for (const be of blk?.entities || []) if (be.typeName === "MTEXT" || be.typeName === "TEXT") look(mtextPlain(be.data.text));
    if (++seen >= 400) break;
  }
  if (inch > plain && inch >= 3) return { code: 1, mmPerUnit: 25.4, reason: `dimensions are written in inches (${inch} of ${inch + plain} checked)` };
  return { code: 4, mmPerUnit: 1, reason: seen ? "dimensions are plain numbers" : "no dimensions to check" };
}

// ------------------------------------------------------------------ the converter
const DWG_SKIPPED = {
  IMAGE: "raster images", WIPEOUT: "wipeouts", OLE2FRAME: "embedded OLE objects", OLEFRAME: "embedded OLE objects", MLINE: "multilines", REGION: "regions",
  "3DSOLID": "3D solids", BODY: "3D bodies", RAY: "rays", XLINE: "construction lines (XLINE)", TOLERANCE: "geometric tolerances", SHAPE: "shapes",
  POLYLINE_PFACE: "polyface meshes", POLYLINE_MESH: "polygon meshes", VIEWPORT: "layout viewports", ARC_DIMENSION: "arc-length dimensions", SURFACE: "surfaces",
  MESH: "meshes", PDFUNDERLAY: "PDF underlays", DWFUNDERLAY: "DWF underlays", DGNUNDERLAY: "DGN underlays", LIGHT: "lights", SECTIONOBJECT: "section planes",
  HELIX: "helixes", ACAD_TABLE: "tables", MULTILEADER: "multileaders that could not be read", LEADER: "leaders that could not be read",
};
/**
 * @param dwg result of readDwg()
 * @param opts { unitsMm?: number (mm per drawing unit; default from the file), maxEntities?: number }
 * @returns { doc, report }
 */
export function dwgToDocument(dwg, { unitsMm = null, maxEntities } = {}) {
  const k = unitsMm ?? (UNIT_MM[dwg.units] || 1);
  const dxf = dwgAsDxf(dwg);
  const { doc, report } = dxfToDocument(dxf, { unitsMm: k, ...(maxEntities ? { maxEntities } : {}) });
  report.format = "DWG";
  report.version = dwg.versionName;
  report.units = UNIT_NAME[dwg.units] || `code ${dwg.units}`;
  report.totalObjects = dwg.totalObjects;
  for (const s of dwg.stats) if (s.failed) report.failedObjects.push({ type: s.type, count: s.failed, reasons: s.errors.slice(0, 3).map(([m]) => m) });
  for (const [t, n] of Object.entries(dxf.dwgSkipped)) report.skipped[`${DWG_SKIPPED[t] || t.toLowerCase()} (not supported yet)`] = (report.skipped[`${DWG_SKIPPED[t] || t.toLowerCase()} (not supported yet)`] || 0) + n;
  if (dwg.orphans) report.skipped["objects with no owner"] = (report.skipped["objects with no owner"] || 0) + dwg.orphans;
  report.notes = report.notes.filter((n) => !/no units set/.test(n));
  if (!UNIT_MM[dwg.units] && unitsMm === null) report.notes.push("The drawing has no units set; it was read as millimetres.");
  return { doc, report };
}
