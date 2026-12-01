// Mood Design Studio — server access. Every read goes through row-level security; every write is a database function that
// re-checks the caller (ds_* in v3_36). The full editable drawing is stored on the server, never only in the browser.
import { supabase } from "../lib/supabase";

const rpc = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
};

export const isConflict = (err) => /DS_CONFLICT/.test(err?.message || "");
export const cleanError = (err) => String(err?.message || err || "Something went wrong.").replace(/^DS_CONFLICT:\s*/, "");

export async function listDrawings({ archived = false, projectId = null, search = "" } = {}) {
  let q = supabase.from("ds_drawing_list").select("*").order("updated_at", { ascending: false }).limit(300);
  q = archived ? q.not("archived_at", "is", null) : q.is("archived_at", null);
  if (projectId) q = q.eq("project_id", projectId);
  const s = search.trim().replace(/[%,()"]/g, " ").trim();
  if (s) q = q.or(`name.ilike.%${s}%,project_code.ilike.%${s}%,project_customer.ilike.%${s}%`);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

export async function loadDrawing(id) {
  const { data, error } = await supabase.from("ds_drawings")
    .select("id, name, project_id, department_id, data, version, updated_at, updated_by, archived_at, projects(project_code, customer)")
    .eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Drawing not found, or you do not have access to it.");
  return data;
}

export async function listRevisions(drawingId) {
  const { data, error } = await supabase.from("ds_drawing_revisions").select("id, revision_no, label, drawing_version, entity_count, created_by, created_at")
    .eq("drawing_id", drawingId).order("revision_no", { ascending: false });
  if (error) throw error;
  return data || [];
}
export async function loadRevision(id) {
  const { data, error } = await supabase.from("ds_drawing_revisions").select("id, drawing_id, revision_no, label, data, drawing_version, created_at").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Revision not found.");
  return data;
}

export const createDrawing = (name, projectId, doc) => rpc("ds_create_drawing", { p_name: name, p_project_id: projectId || null, p_data: doc });
export async function saveDrawing(id, expectedVersion, doc) {
  const rows = await rpc("ds_save_drawing", { p_id: id, p_expected_version: expectedVersion, p_data: doc });
  const r = Array.isArray(rows) ? rows[0] : rows;
  return { version: r.version, updatedAt: r.updated_at };
}
export const renameDrawing = (id, name) => rpc("ds_rename_drawing", { p_id: id, p_name: name });
export const createRevision = (id, label, version) => rpc("ds_create_revision", { p_id: id, p_label: label, p_version: version });
export const archiveDrawing = (id) => rpc("ds_archive_drawing", { p_id: id });
export const restoreDrawing = (id) => rpc("ds_restore_drawing", { p_id: id });
export const myProjects = () => rpc("ds_my_projects");
export const canUseStudio = () => rpc("ds_can_use_studio");

// ------------------------------------------------------------------------------------------------ local recovery copy
// Supplementary only: if the browser closes before an autosave reaches the server, the next open offers to restore.
const RKEY = (id) => `mds.recovery.${id}`;
export function writeRecovery(id, baseVersion, doc) {
  try {
    const s = JSON.stringify({ baseVersion, at: new Date().toISOString(), doc });
    if (s.length > 4.5e6) return false; // too big for browser storage; the server autosave still runs
    localStorage.setItem(RKEY(id), s);
    return true;
  } catch { return false; }
}
export function readRecovery(id) {
  try { const s = localStorage.getItem(RKEY(id)); return s ? JSON.parse(s) : null; } catch { return null; }
}
export function clearRecovery(id) { try { localStorage.removeItem(RKEY(id)); } catch { /* ignore */ } }

// per-user workspace preferences (theme, snaps, ribbon) — conveniences only
const PKEY = "mds.prefs.v1";
export function readPrefs() { try { return JSON.parse(localStorage.getItem(PKEY) || "{}") || {}; } catch { return {}; } }
export function writePrefs(p) { try { localStorage.setItem(PKEY, JSON.stringify(p)); } catch { /* ignore */ } }
