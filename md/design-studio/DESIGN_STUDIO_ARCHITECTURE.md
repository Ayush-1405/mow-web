# Mood Design Studio — Architecture

Status as of 2026-12-01: Phase 0 (audit) done, Phase 1 (workspace foundation) and Phase 2 (manual CAD v1) built.
See `DESIGN_STUDIO_ROADMAP.md` for the plan and `DESIGN_STUDIO_TEST_REPORT.md` for what was actually verified.

## 1. Existing Staff Pilot (Phase 0 audit)

| Area | What exists | Reused by the Studio |
|---|---|---|
| Frontend | React 18 + Vite 5, plain JavaScript (no TypeScript), react-router 6, PWA. Lazy-loaded route chunks. Node `node --test` unit tests. | Yes — same stack, lazy route chunk. |
| Backend | Supabase: Postgres with row-level security, `security definer` RPCs, Edge Functions (Deno). | Yes — new `ds_*` tables + RPCs. |
| Auth / users | Supabase Auth; `user_profiles` (id = auth uid, department, role); legacy Interior `profiles` (auth_id). | Yes — `auth.uid()`, `user_profiles` names. No new users. |
| Departments / access | `departments`, `can_view_department()`, `staff_is_management()`, `staff_is_super_admin()`; frontend `access.canAccessDepartment()`. | Yes — Studio entry = Interior Projects or Product Design/R&D access (or Management). |
| Projects | `projects` (Interior), `project_members`; access rules `interior_is_org_wide()`, `interior_is_project_member()`. | Yes — a drawing may belong to a project; it then follows the project's rules exactly. |
| Working drawings | `working_drawings` (uploaded files + approval / versions). | Not replaced. Linking Studio revisions into it is Phase 9. |
| Procurement / inventory / factory job cards / vendors | Existing modules and masters. | Untouched until Phases 8–9. No duplicate masters will be created. |
| Mood AI | Edge function + laptop worker, approval system. | Not used. AI stays optional (Phase 11). |
| Release process | Laptop worker: backup → trial with tests → migrations → functions → push → health; Owner approves with MFA. | Yes — v3_36 goes live only through it. |

No earlier Design Studio prototype existed in the repository.

## 2. Studio architecture

```
frontend/src/studio/                 pure modules (no React) — unit-tested in Node
  core/units.js        unit parsing/formatting; mm canonical; exact 25.4 / 304.8 / 1000
  core/geom.js         vectors, intersections, arcs, polygons, bboxes, affine matrices, explicit tolerances
  core/entities.js     line / polyline / circle / arc: bbox, hit, window/crossing, snaps, grips, transform, validation
  core/document.js     canonical document (mds-1), layers, transactions, undo/redo, validation on load
  core/coords.js       safe coordinate parsing (absolute, @relative, @polar, direct distance) — no eval
  core/snap.js         object snaps, ortho, grid snap, picking, rectangle selection
  core/commands.js     command engine: generator commands, aliases, prompts, options, history
  render/renderer.js   Canvas 2D renderer: View transform, base + overlay layers, culling, HiDPI
  controller.js        one drawing tab: view, selection, engine, pointer logic, save state
  api.js               server calls (RLS reads, RPC writes) + local recovery copy + per-user prefs
  features.js          feature register (single source for Help > Feature status)
frontend/src/screens/studio/          React UI
  StudioHome.jsx       launcher inside the normal Staff Pilot shell (/design-studio)
  StudioWorkspace.jsx  full-screen workspace (/design-studio/w): header, menus, ribbon, tabs, canvas, command line, status
  panels.jsx           Properties, Layer manager, Units, Object snaps, Help
  dialogs.jsx          New / Open / Revisions / prompt / confirm
  menus.js, icons.jsx, studio.css
backend/supabase/migrations/mvp_pilot_design_studio_v3_36.sql
backend/supabase/tests/design_studio.sql
```

### Layer boundaries (spec §25)
- **UI layer** (React) never changes geometry directly. It calls the command engine or `Drawing.transact`.
- **Command layer** (`commands.js`) — every ribbon button, menu item, typed command, keyboard shortcut and (later) AI action runs the same commands. Commands validate input, preview, execute in a transaction, can be cancelled.
- **Geometry layer** (`geom.js`, `entities.js`) — deterministic maths, no rendering, no DOM.
- **Document layer** (`document.js`) — canonical model, transactions with exact before/after copies, undo/redo, load validation.
- **Rendering layer** (`renderer.js`) — draws the model; never the source of truth (pixels are not data).
- **Integration layer** (`api.js` + `ds_*` SQL) — persistence, permissions, audit.

### Canonical document `mds-1`
```json
{ "schema": "mds-1", "seq": 12, "layerSeq": 15,
  "settings": { "units": { "format": "mm", "precision": 2, "fraction": 16, "anglePrecision": 2 }, "grid": 100 },
  "layers": [{ "id": "L0", "name": "0", "color": "#000000", "linetype": "continuous", "lineweight": 0.25, "visible": true, "locked": false, "plot": true }],
  "currentLayer": "L0",
  "entities": { "e1": { "id": "e1", "type": "line", "layer": "L0", "color": null, "linetype": null, "lineweight": null, "a": {"x":0,"y":0}, "b": {"x":4200,"y":0} } },
  "order": ["e1"], "views": [], "unreadable": [] }
```
- Coordinates: world millimetres, Y up. Angles radians, arcs counter-clockwise `a0 → a1`.
- `color/linetype/lineweight = null` means ByLayer.
- `unreadable`: entities that failed validation on load are kept here and reported — never silently dropped.

### Coordinate systems
Screen (CSS px, y down) ↔ world (mm, y up) through `View { cx, cy, scale }`; `toScreen` / `toWorld` are exact inverses.
Zoom and pan change only the view — never geometry (verified: geometry saved before and after zooming is identical).
Paper space and object-local coordinates arrive with layouts (Phase 4) and blocks (Phase 3).

## 3. Technology decisions

| Need | Decision | Why |
|---|---|---|
| 2D drafting | Own geometry + Canvas 2D | No dependency, exact control of precision, fast enough (measured, see test report). |
| 3D (Phase 6) | Three.js (MIT) — to be proven in Phase 6 | Mature WebGL renderer; WebGPU later. Not added yet (no unused dependencies). |
| Solid modelling (Phase 6+) | Evaluate OpenCascade.js (LGPL-2.1 with exception) / Manifold (Apache-2.0) | Licence and bundle-size review required before use. |
| DXF (Phase 4) | Evaluate own reader/writer vs `dxf-parser` (MIT) | Fidelity tests on real company drawings decide. |
| DWG | Not planned without a licensed library | Open Design Alliance libraries need a paid licence → Owner decision. |
| Constraints (Phase 3) | Evaluate planegcs (LGPL) / own solver | Licence review needed. |
| Language | JavaScript + JSDoc | The repo has no TypeScript; a migration was not justified. |

New runtime dependencies in this phase: **none**.

## 4. Security
- Reads: RLS `ds_can_access_drawing(id)` — project drawings follow `interior_is_org_wide()` / `interior_is_project_member()`; department drawings: creator, Management/super admin, or people who can open that department.
- Writes: only through `security definer` RPCs that re-check access; direct INSERT/UPDATE/DELETE on `ds_*` is revoked from staff (tested).
- Server validation: schema `mds-1`, required keys, ≥ 1 layer, ≤ 200,000 objects, ≤ 30 MB.
- Optimistic concurrency: `ds_save_drawing(id, expected_version, data)` refuses stale saves with `DS_CONFLICT` and names who saved.
- Revisions are immutable snapshots of the saved version; archive instead of delete; audit trail `ds_drawing_events`.
- Command input is parsed by explicit grammars — no `eval`, no expressions.
- No AI, no external service, no new secrets.

## 5. Migration and rollback
- v3_36 is additive: three new tables, one view, new `ds_*` functions. No existing object is altered.
- Rollback: the release backup restores everything; or drop the `ds_*` objects (they reference `projects`/`departments` with `on delete restrict`, nothing references them).
- Frontend rollback: the Studio is two lazy routes and two department cards; reverting the merge removes them.
