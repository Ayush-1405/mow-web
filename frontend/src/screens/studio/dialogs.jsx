/* eslint-disable react-refresh/only-export-components -- small shared helpers live next to the dialogs */
// Mood Design Studio — file dialogs: new, open, revisions, text prompt, confirm.
import React, { useEffect, useState } from "react";
import { Modal } from "./panels.jsx";
import * as api from "../../studio/api.js";

const when = (ts) => (ts ? new Date(ts).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
export { when };

export function NewDrawingDialog({ onClose, onCreate, defaultProjectId = null }) {
  const [name, setName] = useState("");
  const [projectId, setProjectId] = useState(defaultProjectId || "");
  const [projects, setProjects] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => { api.myProjects().then(setProjects).catch(() => setProjects([])); }, []);
  const submit = async () => {
    if (!name.trim()) { setErr("Give the drawing a name."); return; }
    setBusy(true); setErr(null);
    try { await onCreate(name.trim(), projectId || null); } catch (e) { setErr(api.cleanError(e)); setBusy(false); }
  };
  return (
    <Modal title="New drawing" size="narrow" onClose={onClose} foot={<><button type="button" className="mds-btn" onClick={onClose}>Cancel</button><button type="button" className="mds-btn primary" disabled={busy} onClick={submit}>{busy ? "Creating…" : "Create"}</button></>}>
      <label className="mds-field"><span>Drawing name</span>
        <input autoFocus value={name} maxLength={120} placeholder="e.g. Ground floor plan" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") submit(); }} />
      </label>
      <label className="mds-field"><span>Staff Pilot project</span>
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">No project (product design / department drawing)</option>
          {(projects || []).map((p) => <option key={p.id} value={p.id}>{p.project_code} — {p.customer}</option>)}
        </select>
      </label>
      {projects && !projects.length && <p className="mds-note">You are not on any active project, so this drawing will belong to your department.</p>}
      <p className="mds-note">Project drawings follow the project&apos;s access rules: its team and the Interior heads can open them.</p>
      {err && <div className="mds-err">{err}</div>}
    </Modal>
  );
}

export function OpenDrawingDialog({ onClose, onOpen, openIds = [] }) {
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState("");
  const [err, setErr] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => { api.listDrawings({ search: q }).then(setRows).catch((e) => setErr(api.cleanError(e))); }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <Modal title="Open drawing" size="wide" onClose={onClose} foot={<button type="button" className="mds-btn" onClick={onClose}>Cancel</button>}>
      <label className="mds-field"><span>Search</span><input autoFocus value={q} placeholder="Drawing name, project code or client" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} /></label>
      {err && <div className="mds-err">{err}</div>}
      {rows === null ? <p className="mds-note">Loading…</p> : rows.length === 0 ? <p className="mds-note">No drawings found.</p> : (
        <table className="mds-table">
          <thead><tr><th>Drawing</th><th>Project</th><th>Objects</th><th>Version</th><th>Last saved</th><th>By</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} className="click" onClick={() => onOpen(r.id)}>
              <td><strong>{r.name}</strong>{openIds.includes(r.id) ? <span className="mds-note"> · open</span> : null}</td>
              <td>{r.project_code ? `${r.project_code} — ${r.project_customer || ""}` : <span className="mds-note">{r.department_code === "RND" ? "Product Design/R&D" : "Department"}</span>}</td>
              <td>{r.entity_count}</td><td>{r.version}{r.latest_revision ? ` · R${r.latest_revision}` : ""}</td><td>{when(r.updated_at)}</td><td>{r.updated_by_name || r.created_by_name || "—"}</td>
            </tr>))}</tbody>
        </table>)}
    </Modal>
  );
}

export function RevisionsDialog({ drawingId, onClose, onOpenRevision }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => { api.listRevisions(drawingId).then(setRows).catch((e) => setErr(api.cleanError(e))); }, [drawingId]);
  return (
    <Modal title="Revisions" onClose={onClose} foot={<button type="button" className="mds-btn" onClick={onClose}>Close</button>}>
      {err && <div className="mds-err">{err}</div>}
      {rows === null ? <p className="mds-note">Loading…</p> : rows.length === 0 ? <p className="mds-note">No revisions yet. Use File &gt; Save revision to freeze the current saved drawing.</p> : (
        <table className="mds-table">
          <thead><tr><th>Rev</th><th>Name</th><th>Objects</th><th>From version</th><th>Recorded</th><th /></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}><td>R{r.revision_no}</td><td>{r.label}</td><td>{r.entity_count}</td><td>{r.drawing_version}</td><td>{when(r.created_at)}</td>
              <td><button type="button" className="mds-btn" onClick={() => onOpenRevision(r.id)}>Open (read-only)</button></td></tr>))}</tbody>
        </table>)}
      <p className="mds-note">Revisions never change. Opening one shows it in a read-only tab; File &gt; Save as copy makes an editable drawing from it. The current drawing is not affected.</p>
    </Modal>
  );
}

export function PromptDialog({ title, label, initial = "", okLabel = "OK", onClose, onSubmit, note }) {
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const submit = async () => {
    if (!v.trim()) { setErr("Please enter a value."); return; }
    setBusy(true); setErr(null);
    try { await onSubmit(v.trim()); } catch (e) { setErr(api.cleanError(e)); setBusy(false); }
  };
  return (
    <Modal title={title} size="narrow" onClose={onClose} foot={<><button type="button" className="mds-btn" onClick={onClose}>Cancel</button><button type="button" className="mds-btn primary" disabled={busy} onClick={submit}>{busy ? "…" : okLabel}</button></>}>
      <label className="mds-field"><span>{label}</span><input autoFocus value={v} maxLength={120} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") submit(); }} /></label>
      {note && <p className="mds-note">{note}</p>}
      {err && <div className="mds-err">{err}</div>}
    </Modal>
  );
}

export function ConfirmDialog({ title, message, buttons, onClose }) {
  return (
    <Modal title={title} size="narrow" onClose={onClose} foot={<>{buttons.map((b) => <button key={b.label} type="button" className={`mds-btn ${b.kind || ""}`} onClick={b.onClick}>{b.label}</button>)}</>}>
      <p style={{ margin: 0, lineHeight: 1.5 }}>{message}</p>
    </Modal>
  );
}
