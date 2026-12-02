// Mood Design Studio — builds md/design-studio/cad-command-registry.json and the command table of
// md/design-studio/FEATURE_COMPATIBILITY_MATRIX.md from (1) the reference command list below, (2) the commands that
// really exist in the engine, and (3) evidence found in the automated tests. Run: node dev/build_command_registry.mjs
//
// Status rules (never hand-set for engine commands):
//   VERIFIED_WORKING        engine command + used by a passing unit test (type("CMD"…)) + used in a browser test
//   IMPLEMENTED_UNVERIFIED  engine command, but one of the two kinds of evidence is missing
//   NOT_STARTED             not in the engine
//   NOT_APPLICABLE          desktop-only / proprietary service / replaced by a browser equivalent (reason given)
// The test files are scanned, not run: run `npm test` and the dev/e2e_*.mjs scripts to see that they pass.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = path.resolve(ROOT, "..");
const { commandList, DEFAULT_ALIASES } = await import(pathToFileURL(path.join(ROOT, "src/studio/core/commands.js")).href);
const { RIBBON, MENUS } = await import(pathToFileURL(path.join(ROOT, "src/screens/studio/menus.js")).href);

// canonical | AutoCAD aliases | category | spec § | engine name when it differs | NA reason
const REF = `
LINE|L|Draw|8
PLINE|PL|Draw|8
RECTANG|REC|Draw|8
CIRCLE|C|Draw|8
ARC|A|Draw|8
ELLIPSE|EL|Draw|8
SPLINE|SPL|Draw|8
POLYGON|POL|Draw|8
POINT|PO|Draw|8
XLINE|XL|Draw|8
RAY||Draw|8
MLINE|ML|Draw|8
DONUT|DO|Draw|8
REGION|REG|Draw|8
BOUNDARY|BO|Draw|8
HATCH|H,BH|Draw|8
GRADIENT|GD|Draw|8
WIPEOUT||Draw|8
REVCLOUD||Draw|8
TEXT|DT|Annotation|19
MTEXT|T,MT|Annotation|19
TABLE|TB|Annotation|19
SKETCH||Draw|8
DIVIDE|DIV|Draw|8
MEASURE|ME|Draw|8
HELIX||Draw|8
MOVE|M|Modify|9
COPY|CO,CP|Modify|9
ROTATE|RO|Modify|9
SCALE|SC|Modify|9
MIRROR|MI|Modify|9
OFFSET|O|Modify|9
TRIM|TR|Modify|9
EXTEND|EX|Modify|9
FILLET|F|Modify|9
CHAMFER|CHA|Modify|9
STRETCH|S|Modify|9
LENGTHEN|LEN|Modify|9
BREAK|BR|Modify|9
BREAKATPOINT||Modify|9
JOIN|J|Modify|9
EXPLODE|X|Modify|9
ERASE|E|Modify|9
ALIGN|AL|Modify|9
ARRAY|AR|Modify|9
ARRAYRECT||Modify|9
ARRAYPOLAR||Modify|9
ARRAYPATH||Modify|9
ARRAYEDIT||Modify|9
PEDIT|PE|Modify|9
SPLINEDIT|SPE|Modify|9
HATCHEDIT|HE|Modify|9
MATCHPROP|MA|Modify|9
CHPROP||Modify|9
CHANGE|-CH|Modify|9
OVERKILL||Modify|9
REVERSE||Modify|9
DRAWORDER|DR|Modify|9
TEXTTOFRONT||Modify|9
GROUP|G|Modify|9
UNGROUP||Modify|9
GROUPEDIT||Modify|9
COPYBASE||Clipboard|9
COPYCLIP||Clipboard|9
CUTCLIP||Clipboard|9
PASTECLIP||Clipboard|9
PASTEBLOCK||Clipboard|9
PASTEORIG||Clipboard|9
UNDO|U|Edit|7
REDO||Edit|7
OOPS||Edit|9
SELECT||Selection|10
QSELECT||Selection|10
SELECTSIMILAR||Selection|10
SELECTALL||Selection|10
ISOLATEOBJECTS||Selection|42
HIDEOBJECTS||Selection|42
UNISOLATEOBJECTS||Selection|42
OSNAP|OS|Precision|11
DSETTINGS|DS,SE|Precision|12
ORTHO||Precision|12
GRID||Precision|12
SNAP||Precision|12
UCS||Precision|13
UCSMAN|UC|Precision|13
PLAN||View|23
UNITS|UN|Precision|14
CAL||Inquiry|15
QUICKCALC|QC|Inquiry|15
DIST|DI|Inquiry|16
AREA|AA|Inquiry|16
ID||Inquiry|16
LIST|LI|Inquiry|16
MASSPROP||Inquiry|32
MEASUREGEOM|MEA|Inquiry|16
GEOMCONSTRAINT|GCON|Constraints|18
GCHORIZONTAL||Constraints|18
GCVERTICAL||Constraints|18
GCPARALLEL||Constraints|18
GCPERPENDICULAR||Constraints|18
GCEQUAL||Constraints|18
GCCOINCIDENT||Constraints|18
GCFIX||Constraints|18
GCTANGENT||Constraints|18
GCCOLLINEAR||Constraints|18
GCCONCENTRIC||Constraints|18
GCSYMMETRIC||Constraints|18
GCSMOOTH||Constraints|18
AUTOCONSTRAIN||Constraints|18
DIMCONSTRAINT|DCON|Constraints|18
DCLINEAR||Constraints|18
DCHORIZONTAL||Constraints|18
DCVERTICAL||Constraints|18
DCALIGNED||Constraints|18
DCANGULAR||Constraints|18
DCRADIUS||Constraints|18
DCDIAMETER||Constraints|18
DELCONSTRAINT|DELCON|Constraints|18|DELCON
CONSTRAINTBAR|CBAR|Constraints|18
PARAMETERS|PAR|Constraints|18
DIM||Annotation|19
DIMLINEAR|DLI|Annotation|19
DIMALIGNED|DAL|Annotation|19
DIMANGULAR|DAN|Annotation|19
DIMRADIUS|DRA|Annotation|19
DIMDIAMETER|DDI|Annotation|19
DIMORDINATE|DOR|Annotation|19
DIMARC|DAR|Annotation|19
DIMJOGGED|DJO,JOG|Annotation|19
DIMBASELINE|DBA|Annotation|19
DIMCONTINUE|DCO|Annotation|19
DIMCENTER|DCE|Annotation|19
CENTERMARK|CM|Annotation|19
CENTERLINE|CL|Annotation|19
DIMEDIT|DED|Annotation|19
DIMTEDIT||Annotation|19
DIMSTYLE|D,DST|Annotation|19
DIMOVERRIDE|DOV|Annotation|19
DIMREASSOCIATE|DRE|Annotation|19
STYLE|ST|Annotation|19
FIND||Annotation|19
LEADER|LEAD|Annotation|19
MLEADER|MLD|Annotation|19
MLEADERSTYLE|MLS|Annotation|19
TABLESTYLE|TS|Annotation|19
FIELD||Annotation|19
TEXTEDIT|ED|Annotation|19
LAYER|LA|Layers|20
LAYISO||Layers|20
LAYUNISO||Layers|20
LAYOFF||Layers|20
LAYON||Layers|20
LAYFRZ||Layers|20
LAYTHW||Layers|20
LAYLCK||Layers|20
LAYULK||Layers|20
LAYCUR||Layers|20
LAYMCH||Layers|20
LAYMRG||Layers|20
LAYWALK||Layers|20
LAYERSTATE|LAS|Layers|20
LINETYPE|LT|Layers|20
LTSCALE|LTS|Layers|20
LWEIGHT|LW|Layers|20
COLOR|COL|Layers|20
PROPERTIES|PR,MO,CH|Layers|20
BLOCK|B|Blocks|21
INSERT|I|Blocks|21
BEDIT|BE|Blocks|21
BSAVE||Blocks|21
BCLOSE||Blocks|21
WBLOCK|W|Blocks|21
ATTDEF|ATT|Blocks|21
ATTEDIT|ATE|Blocks|21
EATTEDIT||Blocks|21
BATTMAN||Blocks|21
ATTSYNC||Blocks|21
REFEDIT||Blocks|21
ZOOM|Z|View|23
PAN|P|View|23
REGEN|RE|View|23
REGENALL|REA|View|23
VIEW|V|View|23
VPOINT|-VP|View|23
3DORBIT|3DO|View|23
NAVVCUBE||View|23
VPORTS||View|23
CLEANSCREENON||View|5
CLEANSCREENOFF||View|5
SETVAR|SET|Settings|24
SYSVDLG||Settings|24
OPTIONS|OP|Settings|5
NEW||File|25
QNEW||File|25
OPEN||File|25
SAVE||File|25
QSAVE||File|25|SAVE
SAVEAS||File|25
CLOSE||File|25
CLOSEALL||File|25
RECOVER||File|25
AUDIT||File|25
PURGE|PU|File|25
DWGPROPS||File|25
COMPARE||File|25
DXFIN||Import/export|26
DXFOUT||Import/export|26
IMPORT|IMP|Import/export|26
EXPORT|EXP|Import/export|26
XREF|XR|References|27
EXTERNALREFERENCES|ER|References|27
XATTACH|XA|References|27
XCLIP|XC|References|27
IMAGEATTACH|IAT|References|27
IMAGECLIP|ICL|References|27
PDFATTACH||References|27
PDFCLIP||References|27
LAYOUT|LO|Paper space|28
MVIEW|MV|Paper space|28
MSPACE|MS|Paper space|28
PSPACE|PS|Paper space|28
PAGESETUP||Paper space|28
PLOT|PRINT|Paper space|28
PUBLISH||Paper space|28
PREVIEW|PRE|Paper space|28
EXPORTPDF||Paper space|28
SHEETSET|SSM|Paper space|28
BOX||3D solids|30
CYLINDER|CYL|3D solids|30
SPHERE||3D solids|30
CONE||3D solids|30
WEDGE|WE|3D solids|30
TORUS|TOR|3D solids|30
PYRAMID|PYR|3D solids|30
EXTRUDE|EXT|3D solids|30
PRESSPULL||3D solids|30
REVOLVE|REV|3D solids|30
SWEEP||3D solids|30
LOFT||3D solids|30
UNION|UNI|3D solids|30
SUBTRACT|SU|3D solids|30
INTERSECT|IN|3D solids|30
SLICE|SL|3D solids|30
SECTION|SEC|3D solids|30
SECTIONPLANE|SPLANE|3D solids|30
FILLETEDGE||3D solids|30
CHAMFEREDGE||3D solids|30
SHELL||3D solids|30
THICKEN||3D solids|30
SOLIDEDIT||3D solids|30
3DMOVE|3M|3D solids|30
3DROTATE|3R|3D solids|30
3DSCALE||3D solids|30
3DALIGN|3AL|3D solids|30
MIRROR3D||3D solids|30
3DARRAY|3A|3D solids|30
PLANESURF||Surfaces & meshes|31
NETWORKSRF||Surfaces & meshes|31
SURFBLEND||Surfaces & meshes|31
SURFPATCH||Surfaces & meshes|31
SURFOFFSET||Surfaces & meshes|31
SURFTRIM||Surfaces & meshes|31
SURFEXTEND||Surfaces & meshes|31
MESH||Surfaces & meshes|31
MESHSMOOTHMORE||Surfaces & meshes|31
MESHSPLIT||Surfaces & meshes|31
MESHEXTRUDE||Surfaces & meshes|31
CONVTOSOLID||Surfaces & meshes|31
CONVTOSURFACE||Surfaces & meshes|31
CONVTOMESH||Surfaces & meshes|31
VISUALSTYLES|VS|Rendering|38
MATERIALS|MAT|Rendering|38
LIGHT||Rendering|38
CAMERA|CAM|Rendering|38
RENDER|RR|Rendering|38
HELP|?|Help|6
COMMANDLINE||Workspace|7
COMMANDLINEHIDE||Workspace|7
TEXTSCR||Workspace|6
APPLOAD|AP|Excluded||NA: loads desktop plug-in binaries; no third-party code runs in the browser workspace
ARX||Excluded||NA: ObjectARX C++ plug-ins are desktop-only
NETLOAD||Excluded||NA: .NET assemblies are desktop-only
VBAIDE||Excluded||NA: VBA is desktop-only and would be arbitrary code
VBARUN||Excluded||NA: VBA is desktop-only and would be arbitrary code
VLISP||Excluded||NA: AutoLISP editor; arbitrary code is not allowed (spec §7, §42)
SHELL||Excluded||NA: operating-system shell access is not allowed (spec §7)
SCRIPT|SCR|Excluded||NA: free-form scripts are excluded; a restricted command script is planned under §42 instead
CUI||Excluded||NA: desktop interface customisation file (ribbon, toolbars, menus, keys); its keyboard part is the Studio's Keyboard shortcuts dialog with profiles (typing CUI opens it, §6)
ACTRECORD||Excluded||NA: desktop action macro recorder (arbitrary replay); not planned
SHAREVIEW||Excluded||NA: Autodesk cloud service
TRACE||Excluded||NA: Autodesk cloud collaboration service
PUSHTODOCS||Excluded||NA: Autodesk Docs service
GEOGRAPHICLOCATION|GEO|Excluded||NA: needs an online map service (no external paid APIs)
3DPRINT||Excluded||NA: sends to an online printing service
ONLINEDESIGNSHARE||Excluded||NA: Autodesk online service
`.trim().split("\n").map((l) => {
  const f = l.split("|");
  const naAt = f.findIndex((x) => x.startsWith("NA:"));
  const na = naAt >= 0 ? f[naAt] : null;
  if (naAt >= 0) f.splice(naAt, 1);
  const [canonical, aliases, category, section, engine] = f;
  return { canonical, aliases: aliases ? aliases.split(",") : [], category, section: section ? Number(section) : null, engine: engine || canonical, na: na || null };
});

// ------------------------------------------------------------------ evidence
const { SWEEP } = await import(pathToFileURL(path.join(ROOT, "tests/fixtures/command_sweep.mjs")).href);
const engineCmds = new Map(commandList().map((c) => [c.name, c]));
const ourAliases = {};
for (const [a, n] of Object.entries(DEFAULT_ALIASES)) (ourAliases[n] ||= []).push(a);
const read = (dir, re) => fs.readdirSync(path.join(ROOT, dir)).filter((f) => re.test(f)).map((f) => ({ f: `${dir}/${f}`, s: fs.readFileSync(path.join(ROOT, dir, f), "utf8") }));
const unitFiles = read("tests", /^studio_.*\.test\.mjs$/);
const e2eFiles = read("dev", /^e2e_.*\.mjs$/);
// ribbon / menu label -> command (browser tests click buttons by their label)
const labelCmd = new Map();
const walk = (x) => { if (!x || typeof x !== "object") return; if (Array.isArray(x)) { x.forEach(walk); return; } if (x.label && typeof x.a === "string" && x.a.startsWith("cmd:")) labelCmd.set(x.label, x.a.slice(4).split(" ")[0]); Object.values(x).forEach(walk); };
walk(RIBBON); walk(MENUS);
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function evidence(name) {
  // single-letter aliases are left out: "D", "P", "A"... are also option keys (CHAMFER D, PLINE A), so they would over-count
  const tokens = [name, ...(ourAliases[name] || []).filter((a) => a.length > 1)];
  const alt = tokens.map(esc).join("|");
  const unitRe = new RegExp(`\\b(?:type|submitText)\\(\\s*"(?:${alt})"`);
  const e2eRe = new RegExp(`\\bcmd\\(\\s*"(?:${alt})"`);
  const labels = [...labelCmd].filter(([, c]) => c === name).map(([l]) => l);
  const labelRe = labels.length ? new RegExp(`(?:ribbon\\(\\s*["']|=== ')(?:${labels.map(esc).join("|")})["']`) : null;
  const unit = unitFiles.filter((x) => unitRe.test(x.s)).map((x) => x.f);
  const browser = e2eFiles.filter((x) => e2eRe.test(x.s) || (labelRe && labelRe.test(x.s))).map((x) => x.f);
  // the command sweep runs every scenario by full name in node and in the browser
  const sw = SWEEP.find((x) => x.cmd === name);
  if (sw) {
    if (!unit.includes("tests/studio_command_sweep.test.mjs")) unit.push("tests/studio_command_sweep.test.mjs");
    if (!sw.weakPage && !browser.includes("dev/e2e_command_sweep.mjs")) browser.push("dev/e2e_command_sweep.mjs");
  }
  return { unit, browser };
}
// Evidence that is not a typed command (keyboard shortcuts, panels, engine calls), with the test that shows it.
const MANUAL = {
  UNDO: { unit: ["tests/studio_commands.test.mjs (drawing.undo after each command)"], browser: ["dev/e2e_phase4a.mjs (Ctrl+Z)", "dev/e2e_studio.mjs"] },
  REDO: { unit: ["tests/studio_commands.test.mjs"], browser: ["dev/e2e_studio.mjs (Ctrl+Y)"] },
  SAVE: { unit: ["tests/studio_commands.test.mjs (document round trip)"], browser: ["every dev/e2e_*.mjs (Ctrl+S, then reads the stored drawing)"] },
  COPYCLIP: { unit: ["tests/studio_blocks.test.mjs (clipboard carries block definitions)"], browser: ["dev/e2e_studio.mjs (Ctrl+C / Ctrl+V between drawings)"] },
  PASTECLIP: { unit: ["tests/studio_blocks.test.mjs"], browser: ["dev/e2e_studio.mjs (Ctrl+C / Ctrl+V between drawings)"] },
  SELECTALL: { unit: [], browser: ["dev/e2e_studio.mjs (Ctrl+A)"] },
  LAYER: { unit: ["tests/studio_commands.test.mjs (layer transactions)"], browser: ["dev/e2e_studio.mjs (layer manager)"] },
  OSNAP: { unit: ["tests/studio_draft2.test.mjs (snaps)"], browser: ["dev/e2e_phase3b.mjs (Drafting settings dialog)"] },
};
const UI_EQUIV = { PROPERTIES: "Properties panel (Ctrl+1)", DSETTINGS: "OSNAP — Drafting settings dialog", UCSMAN: null, TEXTEDIT: "Properties panel edits text", COLOR: "Properties panel colour", LINETYPE: "Layer manager / Properties linetype", LWEIGHT: "Layer manager / Properties lineweight", QSAVE: "SAVE", COMMANDLINE: "always-visible command line" };

const rows = REF.map((r) => {
  const eng = engineCmds.has(r.engine) ? r.engine : null;
  let status, ev = { unit: [], browser: [] };
  if (r.na) status = "NOT_APPLICABLE";
  else if (eng) {
    ev = evidence(eng);
    if (MANUAL[eng]) ev = { unit: [...new Set([...ev.unit, ...MANUAL[eng].unit])], browser: [...new Set([...ev.browser, ...MANUAL[eng].browser])] };
    status = ev.unit.length && ev.browser.length ? "VERIFIED_WORKING" : "IMPLEMENTED_UNVERIFIED";
  } else status = "NOT_STARTED";
  return {
    command: r.canonical, autocadAliases: r.aliases, studioCommand: eng, studioAliases: eng ? ourAliases[eng] || [] : [],
    category: r.category, specSection: r.section, status, equivalent: !eng && UI_EQUIV[r.canonical] ? UI_EQUIV[r.canonical] : null,
    exclusionReason: r.na ? r.na.replace(/^NA:\s*/, "") : null, help: eng ? engineCmds.get(eng).help : null,
    undo: eng ? "one undo step per committed change" : null, evidence: ev,
  };
});
// engine commands that are not AutoCAD commands (our own) are listed too
for (const [name, c] of engineCmds) if (!REF.some((r) => r.engine === name)) {
  const ev = evidence(name);
  rows.push({ command: name, autocadAliases: [], studioCommand: name, studioAliases: ourAliases[name] || [], category: "Studio", specSection: null,
    status: ev.unit.length && ev.browser.length ? "VERIFIED_WORKING" : "IMPLEMENTED_UNVERIFIED", equivalent: null, exclusionReason: null, help: c.help, undo: "one undo step per committed change", evidence: ev });
}
const count = (s) => rows.filter((r) => r.status === s).length;
const applicable = rows.filter((r) => r.status !== "NOT_APPLICABLE").length;
const summary = {
  generated: new Date().toISOString().slice(0, 10),
  referenceCommands: REF.length, applicable, excluded: count("NOT_APPLICABLE"),
  verified: count("VERIFIED_WORKING"), implementedUnverified: count("IMPLEMENTED_UNVERIFIED"), notStarted: count("NOT_STARTED"),
  verifiedCoveragePercent: Number(((100 * count("VERIFIED_WORKING")) / applicable).toFixed(1)),
  method: "Statuses are computed by dev/build_command_registry.mjs from the engine's command list and the test files; see the file header.",
};
const outDir = path.join(REPO, "md/design-studio");
fs.writeFileSync(path.join(outDir, "cad-command-registry.json"), JSON.stringify({ summary, commands: rows }, null, 2) + "\n");

// command table for the compatibility matrix
const md = [`<!-- generated by frontend/dev/build_command_registry.mjs — do not edit by hand -->`,
  `**Verified command coverage: ${summary.verified} / ${summary.applicable} applicable commands = ${summary.verifiedCoveragePercent}%** ` +
  `(reference list ${summary.referenceCommands}; excluded ${summary.excluded}; implemented but not fully verified ${summary.implementedUnverified}; not started ${summary.notStarted}).`, "",
  "| Command | Aliases (ours) | Category | § | Status | Evidence / note |", "|---|---|---|---|---|---|"];
for (const r of rows) {
  const note = r.status === "NOT_APPLICABLE" ? r.exclusionReason : r.status === "NOT_STARTED" ? (r.equivalent ? `equivalent: ${r.equivalent}` : "") :
    `unit: ${r.evidence.unit.map((f) => f.split(" ")[0].replace(/^tests\//, "")).join(", ") || "—"}; browser: ${r.evidence.browser.map((f) => f.split(" ")[0].replace(/^dev\//, "")).join(", ") || "—"}`;
  md.push(`| ${r.command} | ${r.studioAliases.join(", ")} | ${r.category} | ${r.specSection ?? ""} | ${r.status} | ${note} |`);
}
const mx = path.join(outDir, "FEATURE_COMPATIBILITY_MATRIX.md");
const doc = fs.readFileSync(mx, "utf8");
const A = "<!-- COMMANDS:START -->", B = "<!-- COMMANDS:END -->";
if (!doc.includes(A) || !doc.includes(B)) throw new Error("FEATURE_COMPATIBILITY_MATRIX.md lost its COMMANDS markers");
fs.writeFileSync(mx, doc.slice(0, doc.indexOf(A) + A.length) + "\n" + md.join("\n") + "\n" + doc.slice(doc.indexOf(B)));
console.log(JSON.stringify(summary, null, 2));
