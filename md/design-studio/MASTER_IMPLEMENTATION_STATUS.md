# Mood Design Studio — Master implementation status

**Read this first when resuming work.** It records where the build is, what has really been verified, and the next task.
For per-feature detail see [FEATURE_COMPATIBILITY_MATRIX.md](FEATURE_COMPATIBILITY_MATRIX.md); for commands see
[cad-command-registry.json](cad-command-registry.json); for the test log see [DESIGN_STUDIO_TEST_REPORT.md](DESIGN_STUDIO_TEST_REPORT.md).

Updated **2026-12-01**. Branch `studio-p4` (worktree `wt-p4`) is merged into local `main`. **Nothing is live** until the
Owner presses *Prepare a release* in Mood AI and approves it with MFA. That release would also carry v3_37, v3_38, DWG
import, Phase 3 batches 1–4 and this batch.

## Honest position

This is a working professional **2D drafting** core inside Staff Pilot. It is **not** yet the full product of the activation
specification:
- Verified command coverage is **67 / 274 = 24.5 %**.
- 3D, architecture, furniture engineering, manufacturing, rendering and the business flow have not been started.

Each of those is a multi-month effort. They are built in the order below, and each step is verified before it is turned on.

## Phases (spec §47) and status

| # | Phase | Status | Notes |
|---|---|---|---|
| 0 | Research / audit, register, fixtures | **VERIFIED** | Matrix, computed command register, §44 dataset tests, command sweep (node and browser). |
| 1 | Workspace, ribbon, properties, command line, tabs, status | **PARTIAL** (core verified) | Missing: docking/floating palettes, clean screen, customisable toolbars, full §6 shortcut set. |
| 2 | Precision geometry, drawing, selection, coordinates, units, transforms, undo, persistence | **VERIFIED** (2D) | UCS and 3D input come later. |
| 3 | Drafting productivity: editing, snaps, tracking, dynamic input, grips, shortcuts, variables | **PARTIAL** | Editing set verified. Missing: dynamic input, SETVAR / system variables, multifunction grips, more snaps (EXT, PAR, APP, NOD, GCE, FROM, M2P). |
| 4 | Advanced geometry: intersections, offsets, fillets, chamfers, curves, constraints | **PARTIAL** | Missing: fillet line–arc / arc–arc, dimensional constraints, tangent / concentric / collinear / symmetric constraints, region booleans. |
| 5 | Documentation: layers, blocks, hatches, dimensions, annotation, model/paper space, plotting, sheets | **PARTIAL** | Layers, blocks, hatches, dimensions and text verified. **Not started:** paper space, layouts, viewports, vector PDF, title blocks, batch plot, TABLE, MLEADER styles. |
| 6 | File compatibility: native, DXF, references, imports/exports, recovery, comparison | **PARTIAL** | Native format, DWG import, DXF import and export verified (DXF not yet opened in AutoCAD itself — needs a designer). **Not started:** references, PDF/SVG export, audit/recover. |
| 7 | Architecture | NOT STARTED | |
| 8 | 3D solids, surfaces, meshes | NOT STARTED | Needs a kernel evaluation first (open-source licence, WebAssembly size, accuracy). |
| 9 | Interior and furniture | BLOCKED | Needs the Owner's approved construction rules and real factory examples (§36). |
| 10 | Manufacturing | BLOCKED | Depends on 9. |
| 11 | Business integration | NOT STARTED | Staff Pilot already has the modules; Studio linking is still to build. |
| 12 | Rendering | NOT STARTED | |
| 13 | Optional AI | NOT STARTED | |
| 14 | Production readiness | NOT STARTED | Release, designer acceptance A–G, security review, benchmarks. |

## Done in this session (2026-12-01, batch "P4a")

| Item | Evidence |
|---|---|
| Calculator: `core/expr.js` with CAL / QC, plus calculations at every length, number or angle prompt. It tracks units and refuses mixed or invalid input; there is no eval. | `tests/studio_calc_lengthen.test.mjs`; browser `dev/e2e_phase4a.mjs` |
| LENGTHEN: DElta (and Angle), Percent, Total (and Angle), DYnamic. Works on lines, arcs and open polylines, including arc end segments. | Same tests; browser test by mouse |
| CHAMFER Angle method and Polyline (every corner) | Same tests; browser test by mouse, plus undo |
| §44 dataset: 15 / 20 rows pass against the real engine; 5 reported as TODO | `tests/studio_math_dataset.test.mjs` |
| Command sweep: every built command typed by full name, in node and in a real browser | `tests/studio_command_sweep.test.mjs` (67/67 pass); `dev/e2e_command_sweep.mjs` (66/66 pass) |
| Computed command register and compatibility matrix | `frontend/dev/build_command_registry.mjs` |

**Totals:**
- Node tests: 270, of which 265 pass, 5 are TODO and 0 fail.
- Browser: 8 suites with 134 checks, all passing.
- Lint: clean. Build: OK.

## Batch "DXF" (2026-12-01)

| Item | Evidence |
|---|---|
| DXF reader (`io/dxf/read.js`), converter (`io/dxfImport.js`): blocks, dimensions, hatches, ellipses, splines, MTEXT, leaders kept editable; units suggested; report | `tests/studio_dxf.test.mjs` (9 tests, incl. a hand-written DXF and the 4 real drawings) |
| DXF writer (`io/dxfExport.js`), AutoCAD 2000, mm / cm / m / in / ft | Round trips (mm, inches exact), file-structure check |
| File › Import DWG / DXF… (`DXFIN`), File › Export DXF… (`DXFOUT`) | `dev/e2e_dxf.mjs` 11/11; command sweep 68/68 in the browser |
| Totals | Node: 281 tests, 276 pass, 5 TODO, 0 fail. Browser: all 10 suites pass (incl. the DWG import of all 4 drawings, 11/11 each). |

## Decisions taken in this session

- **Calculations are accepted wherever a value is typed** (spec §15). The earlier rule "never evaluates expressions" becomes
  "never evaluates *code*". The test that expected `2+2` to be refused now expects 4.
- **Adding a plain number to a length with a unit is refused** (`8 ft + 6`), because which unit the 6 is would be a guess.
  Plain-only calculations use the drawing's input unit, the same as a plain number.
- **Trigonometry in the calculator uses degrees**, matching CAL.
- **Evidence rules for the register:**
  - A command is VERIFIED only with both unit and browser evidence.
  - Single-letter aliases are never counted as evidence, because they are also option keys.
  - Sweep checks that cannot see the effect (PAN, REGEN) do not count.
- **Repository docs live in `md/design-studio/`** (repo convention) rather than `docs/design-studio/`.
- **DXF keeps AutoCAD objects as Studio objects.** The older DWG import, written before Phase 3, explodes blocks and flattens curves.
  Moving the DWG import onto the DXF converter's richer mapping is a follow-up.
- **DXF export writes AutoCAD 2000 (AC1015)**, readable by every AutoCAD since 2000. Each dimension carries its own drawn block, so
  AutoCAD shows it exactly as the Studio does.
- **Hatch scale on import is taken from the pattern lines in the file**, which is exact whatever pattern file AutoCAD used.
- **Install of the ezdxf checker was refused** by the session's safety rules. The independent check is left to the Owner or
  designers opening exported files in AutoCAD.

## Next tasks, in order

1. ~~Phase 6 — DXF import and export~~ **done 2026-12-01 (batch "DXF")**, see DXF_COMPATIBILITY_REPORT.md. Open item: a
   designer opens an exported DXF in AutoCAD, and 2–3 real AutoCAD-saved DXFs go into `design-samples/dxf`.
2. **Phase 5 — Paper layouts:**
   - layout, viewports and scales;
   - title block from a company block with attributes;
   - vector PDF, checked by measuring that a 1:50 plot of 5000 mm is 100 mm;
   - batch plot.
3. **§6 shortcut engine:** a central configurable map with profiles, conflict detection and a searchable reference. Add F1, F2,
   F12 and Ctrl+P, X, 1, 9, 0. F11 and Ctrl+Tab are reserved by the browser, so they get tested substitutes.
4. **§24 system variables:** typed registry plus SETVAR for the settings that already exist (OSMODE, ORTHOMODE, GRIDMODE,
   SNAPMODE, POLARANG, LUNITS, LUPREC, DIMTXT, DIMASZ, CURSORSIZE…).
5. **Remaining draw commands:** POINT, DIVIDE, MEASURE, XLINE, RAY, DONUT, REVCLOUD, REGION/BOUNDARY, TABLE, WIPEOUT. Also
   MATCHPROP, ALIGN, PEDIT, GROUP, DRAWORDER, OVERKILL and REVERSE.
6. **Selection:** fence, polygon, previous, select similar, quick select.
7. Then Phases 7 (architecture) and 8 (3D kernel evaluation, presented to the Owner before adopting any library).

## How to verify (commands)

```
cd frontend
npm test                                          # all node tests
npx vite --config vite.harness.config.js --port 5199 --strictPort   # Studio harness (fake API, no real data)
node dev/e2e_studio.mjs; node dev/e2e_phase3.mjs; node dev/e2e_phase3b.mjs; node dev/e2e_phase3c.mjs
node dev/e2e_dimstyle.mjs; node dev/e2e_phase3d.mjs; node dev/e2e_phase4a.mjs; node dev/e2e_command_sweep.mjs
node dev/build_command_registry.mjs               # refresh the register and the matrix command table
```
