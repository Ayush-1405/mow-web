# Mood Design Studio — Staff Pilot integration

## Entry points (Phase 1)
- Department cards: **Interior Projects › Mood Design Studio** and **Product Design/R&D › Mood Design Studio / Drawings** → `/design-studio`.
- `/design-studio` — launcher inside the normal shell (list, search, new, archive/restore).
- `/design-studio/w?d=<id>[,<id>…]&a=<active id>` — full-screen workspace (no sidebar; the floating Mood AI chat is hidden there).
- Route gate (frontend): Management, or access to INTERIOR or RND (`access.canAccessDepartment`). The database repeats every check.

## Data ownership
| Data | Owner | Studio's role |
|---|---|---|
| Users, roles, departments | Staff Pilot (`user_profiles`, `departments`) | read only |
| Projects, project team | Interior (`projects`, `project_members`) | read only; a drawing may point at a project (`ds_drawings.project_id`) |
| Drawings, revisions, drawing audit | Studio (`ds_drawings`, `ds_drawing_revisions`, `ds_drawing_events`) | owns |
| Working drawings approvals | Interior (`working_drawings`) | not touched yet — Phase 9 will publish approved Studio revisions there instead of duplicating an approval system |
| Materials, products, vendors, inventory, POs, factory job cards | Procurement / Godown / Factory | not touched yet — Phases 7–9 link to them; no duplicate masters |

## Database API (v3_36)
| Function | Who | Does |
|---|---|---|
| `ds_can_use_studio()` | any signed-in user | true for Management/super admin or Interior/R&D access |
| `ds_can_access_drawing(id)` | RLS + RPCs | project rules for project drawings; creator / Management / department for others |
| `ds_create_drawing(name, project_id, data)` | studio users / project members | creates a drawing (validated) |
| `ds_save_drawing(id, expected_version, data)` | anyone with access | saves; refuses stale versions (`DS_CONFLICT`) |
| `ds_rename_drawing(id, name)` | anyone with access | rename (audited) |
| `ds_create_revision(id, label, version)` | anyone with access | immutable snapshot of the saved version |
| `ds_archive_drawing(id)` / `ds_restore_drawing(id)` | creator, Management (archive also project org-wide roles) | archive instead of delete |
| `ds_my_projects()` | studio users | projects the caller may attach drawings to |
| view `ds_drawing_list` | RLS | list without the heavy data, with project + names |

## Planned integration (not built)
- Phase 9: submit a revision for approval through the existing working-drawings approval flow; record the approved revision.
- Phase 8–9: material requirements from furniture data → Procurement requests (draft only; Procurement owns purchasing).
- Phase 9: release manufacturing documents to Factory Job Cards; changes after release create revised documents, never silent edits.
- Activity: project timeline entries for drawing created / revision recorded / approved.
