// Dev-only in-memory replacement for src/studio/api.js (same exports). State is visible to tests as window.__mdsStore.
import { createDocument } from "../src/studio/core/document.js";

const store = { drawings: {}, revisions: [], saves: 0, failNext: null, seq: 0 };
if (typeof window !== "undefined") window.__mdsStore = store;
const clone = (x) => JSON.parse(JSON.stringify(x));
const delay = () => new Promise((r) => setTimeout(r, 30));

export function seed() {
  const id = "dwg-1";
  // a test may start the page with a drawing of its own (dev/e2e_flat_perf.mjs: window.__mdsSeedDoc set before the page loads)
  const data = typeof window !== "undefined" && window.__mdsSeedDoc ? window.__mdsSeedDoc : createDocument();
  store.drawings[id] = { id, name: "Harness plan", project_id: "p1", data, version: 1, updated_at: new Date().toISOString(), archived_at: null, projects: { project_code: "ZZ-1", customer: "Test Client" } };
  return id;
}
export const isConflict = (err) => /DS_CONFLICT/.test(err?.message || "");
export const cleanError = (err) => String(err?.message || err || "Something went wrong.").replace(/^DS_CONFLICT:\s*/, "");
export async function listDrawings() { await delay(); return Object.values(store.drawings).map((d) => ({ id: d.id, name: d.name, project_id: d.project_id, project_code: d.projects?.project_code, project_customer: d.projects?.customer, version: d.version, entity_count: d.data.order.length, updated_at: d.updated_at })); }
export async function loadDrawing(id) { await delay(); const d = store.drawings[id]; if (!d) throw new Error("Drawing not found, or you do not have access to it."); return clone(d); }
export async function listRevisions(id) { await delay(); return store.revisions.filter((r) => r.drawing_id === id).map(({ data: _data, ...r }) => r).reverse(); }
export async function loadRevision(id) { await delay(); const r = store.revisions.find((x) => x.id === id); if (!r) throw new Error("Revision not found."); return clone(r); }
export async function createDrawing(name, projectId, doc) {
  await delay(); const id = `dwg-${++store.seq + 1}`;
  store.drawings[id] = { id, name, project_id: projectId, data: clone(doc), version: 1, updated_at: new Date().toISOString(), archived_at: null, projects: projectId ? { project_code: "ZZ-1", customer: "Test Client" } : null };
  return { id, version: 1 };
}
export async function saveDrawing(id, expectedVersion, doc) {
  await delay();
  if (store.failNext) { const f = store.failNext; store.failNext = null; throw new Error(f); }
  const d = store.drawings[id];
  if (d.version !== expectedVersion) throw new Error(`DS_CONFLICT: Someone saved a newer version of this drawing (version ${d.version}) while you were editing.`);
  if (doc.schema !== "mds-1") throw new Error("This is not a Mood Design Studio drawing.");
  d.data = clone(doc); d.version += 1; d.updated_at = new Date().toISOString(); store.saves += 1;
  return { version: d.version, updatedAt: d.updated_at };
}
export async function renameDrawing(id, name) { await delay(); store.drawings[id].name = name; }
export async function createRevision(id, label, version) {
  await delay(); const d = store.drawings[id];
  if (d.version !== version) throw new Error("DS_CONFLICT: the drawing changed.");
  const r = { id: `rev-${store.revisions.length + 1}`, drawing_id: id, revision_no: store.revisions.filter((x) => x.drawing_id === id).length + 1, label, data: clone(d.data), drawing_version: version, entity_count: d.data.order.length, created_at: new Date().toISOString() };
  store.revisions.push(r); return r;
}
export async function archiveDrawing(id) { store.drawings[id].archived_at = new Date().toISOString(); }
export async function restoreDrawing(id) { store.drawings[id].archived_at = null; }
export async function myProjects() { return [{ id: "p1", project_code: "ZZ-1", customer: "Test Client", stage: "Design" }]; }
export async function canUseStudio() { return true; }
const RKEY = (id) => `mds.recovery.${id}`;
export function writeRecovery(id, baseVersion, doc) { try { localStorage.setItem(RKEY(id), JSON.stringify({ baseVersion, at: new Date().toISOString(), doc })); return true; } catch { return false; } }
export function readRecovery(id) { try { const s = localStorage.getItem(RKEY(id)); return s ? JSON.parse(s) : null; } catch { return null; } }
export function clearRecovery(id) { try { localStorage.removeItem(RKEY(id)); } catch { /* ignore */ } }
export function readPrefs() { try { return JSON.parse(localStorage.getItem("mds.prefs.v1") || "{}") || {}; } catch { return {}; } }
export function writePrefs(p) { try { localStorage.setItem("mds.prefs.v1", JSON.stringify(p)); } catch { /* ignore */ } }
