// Mood Design Studio — launcher inside the normal Staff Pilot shell: list, search, create, archive drawings.
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import * as api from "../../studio/api.js";
import { createDocument } from "../../studio/core/document.js";
import { createOfficeDocument } from "../../studio/core/office.js";
import { friendlyError } from "../../lib/friendlyError";
import DwgImport from "./DwgImport.jsx";

const when = (ts) => (ts ? new Date(ts).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const L = (lang, en, gu) => (lang === "gu" ? gu : en);

export default function StudioHome({ lang }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const [err, setErr] = useState(null);
  const [form, setForm] = useState(null); // { name, projectId, start: office | blank }
  const [projects, setProjects] = useState([]);
  const [busy, setBusy] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(null);
  const [importing, setImporting] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try { setRows(await api.listDrawings({ archived, search: q })); } catch (e) { setErr(e); setRows([]); }
  }, [archived, q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => { api.myProjects().then(setProjects).catch(() => setProjects([])); }, []);

  const open = (id) => navigate(`/design-studio/w?d=${encodeURIComponent(id)}&a=${encodeURIComponent(id)}`);
  const create = async () => {
    if (!form.name.trim()) { setErr(new Error(L(lang, "Give the drawing a name.", "ડ્રોઇંગનું નામ આપો."))); return; }
    setBusy(true); setErr(null);
    try { const r = await api.createDrawing(form.name.trim(), form.projectId || null, form.start === "blank" ? createDocument() : createOfficeDocument()); open(r.id); }
    catch (e) { setErr(e); setBusy(false); }
  };
  const archive = async (id) => {
    setConfirmArchive(null);
    try { await (archived ? api.restoreDrawing(id) : api.archiveDrawing(id)); load(); } catch (e) { setErr(e); }
  };

  return (
    <div className="dept-dashboard">
      <div className="dept-header card">
        <div className="dept-header-icon" aria-hidden="true">📐</div>
        <div className="dept-header-text">
          <h1 style={{ margin: 0, fontSize: 20 }}>Mood Design Studio</h1>
          <div className="sub">{L(lang, "Professional 2D drafting for working drawings — saved on the server, linked to Staff Pilot projects.", "વર્કિંગ ડ્રોઇંગ માટે 2D ડ્રાફ્ટિંગ — સર્વર પર સાચવેલ, પ્રોજેક્ટ સાથે જોડાયેલ.")}</div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary" style={{ width: "auto", marginTop: 0 }} onClick={() => { setImporting(false); setForm({ name: "", projectId: "", start: "office" }); }}>＋ {L(lang, "New drawing", "નવું ડ્રોઇંગ")}</button>
          <button type="button" className="btn btn-outline" style={{ width: "auto", marginTop: 0 }} onClick={() => { setForm(null); setImporting(true); }}>⇪ {L(lang, "Import DWG / DXF", "DWG / DXF આયાત")}</button>
          <button type="button" className="btn btn-outline" style={{ width: "auto", marginTop: 0 }} onClick={() => navigate("/design-studio/w")}>{L(lang, "Open workspace", "વર્કસ્પેસ ખોલો")}</button>
        </div>
      </div>
      <div className="card mds-desktop-note">
        <strong>{L(lang, "Best on a computer.", "કમ્પ્યુટર પર શ્રેષ્ઠ.")}</strong> {L(lang, "The drafting workspace needs a mouse and keyboard and a large screen. You can still view the list here.", "ડ્રાફ્ટિંગ માટે માઉસ, કીબોર્ડ અને મોટી સ્ક્રીન જરૂરી છે.")}
      </div>
      {importing && <DwgImport lang={lang} projects={projects} onDone={open} onCancel={() => setImporting(false)} />}
      {form && (
        <div className="card">
          <div className="section-title" style={{ marginTop: 0 }}>{L(lang, "New drawing", "નવું ડ્રોઇંગ")}</div>
          <div className="filter-bar filter-grid" style={{ padding: 0 }}>
            <label className="filter-date-label">{L(lang, "Drawing name", "ડ્રોઇંગનું નામ")}
              <input autoFocus value={form.name} maxLength={120} placeholder={L(lang, "e.g. Master bedroom wardrobe", "ઉદા. માસ્ટર બેડરૂમ વોર્ડરોબ")} onChange={(e) => setForm({ ...form, name: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") create(); }} />
            </label>
            <label className="filter-date-label">{L(lang, "Project", "પ્રોજેક્ટ")}
              <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                <option value="">{L(lang, "No project (department / product design)", "પ્રોજેક્ટ વગર")}</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.project_code} — {p.customer}</option>)}
              </select>
            </label>
            <label className="filter-date-label">{L(lang, "Start from", "શરૂઆત")}
              <select aria-label="Start from" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })}>
                <option value="office">{L(lang, "Office standard — inches, office layers and dimension style", "ઓફિસ સ્ટાન્ડર્ડ — ઇંચ, ઓફિસ લેયર અને ડાયમેન્શન સ્ટાઇલ")}</option>
                <option value="blank">{L(lang, "Plain — millimetres, basic layers", "સાદું — મિલીમીટર, મૂળ લેયર")}</option>
              </select>
            </label>
            <div style={{ display: "flex", gap: 6, alignItems: "end" }}>
              <button type="button" className="btn btn-primary" style={{ width: "auto", marginTop: 0 }} disabled={busy} onClick={create}>{busy ? "…" : L(lang, "Create and open", "બનાવો અને ખોલો")}</button>
              <button type="button" className="btn btn-outline" style={{ width: "auto", marginTop: 0 }} onClick={() => setForm(null)}>{L(lang, "Cancel", "રદ")}</button>
            </div>
          </div>
        </div>)}
      <div className="card filter-bar filter-grid">
        <label className="filter-date-label">{L(lang, "Search", "શોધો")}
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L(lang, "Drawing, project code or client", "ડ્રોઇંગ, પ્રોજેક્ટ અથવા ક્લાયન્ટ")} />
        </label>
        <label className="filter-date-label">{L(lang, "Show", "બતાવો")}
          <select value={archived ? "1" : "0"} onChange={(e) => setArchived(e.target.value === "1")}>
            <option value="0">{L(lang, "Active drawings", "સક્રિય ડ્રોઇંગ")}</option><option value="1">{L(lang, "Archived", "આર્કાઇવ")}</option>
          </select>
        </label>
      </div>
      {err && <div className="card"><div className="msg error">{friendlyError(api.cleanError(err)) || api.cleanError(err)}</div></div>}
      {rows === null ? <div className="skeleton-block" style={{ height: 140 }} /> : rows.length === 0 ? (
        <div className="card" style={{ textAlign: "center", color: "var(--ink-soft)" }}>{archived ? L(lang, "No archived drawings.", "કોઈ આર્કાઇવ નથી.") : L(lang, "No drawings yet. Create the first one.", "હજુ કોઈ ડ્રોઇંગ નથી.")}</div>
      ) : (
        <div className="card proc-table-wrap">
          <table className="proc-table mds-home-table">
            <thead><tr><th>{L(lang, "Drawing", "ડ્રોઇંગ")}</th><th>{L(lang, "Project", "પ્રોજેક્ટ")}</th><th>{L(lang, "Objects", "ઑબ્જેક્ટ")}</th><th>{L(lang, "Version", "આવૃત્તિ")}</th><th>{L(lang, "Last saved", "છેલ્લે સાચવ્યું")}</th><th>{L(lang, "By", "દ્વારા")}</th><th /></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id}>
                <td><button type="button" className="btn-link" style={{ background: "none", border: 0, padding: 0, color: "var(--brand)", fontWeight: 700, cursor: archived ? "default" : "pointer" }} disabled={archived} onClick={() => open(r.id)}>{r.name}</button></td>
                <td>{r.project_code ? `${r.project_code} — ${r.project_customer || ""}` : <span className="sub">{r.department_code === "RND" ? "Product Design/R&D" : L(lang, "Department", "વિભાગ")}</span>}</td>
                <td>{r.entity_count}</td>
                <td>v{r.version}{r.latest_revision ? ` · R${r.latest_revision}` : ""}</td>
                <td>{when(r.updated_at)}</td>
                <td>{r.updated_by_name || r.created_by_name || "—"}</td>
                <td style={{ whiteSpace: "nowrap" }}>
                  {!archived && <button type="button" className="btn btn-outline btn-sm" style={{ width: "auto", marginTop: 0 }} onClick={() => open(r.id)}>{L(lang, "Open", "ખોલો")}</button>}{" "}
                  {confirmArchive === r.id
                    ? <button type="button" className="btn btn-outline btn-sm" style={{ width: "auto", marginTop: 0, color: "var(--danger)" }} onClick={() => archive(r.id)}>{archived ? L(lang, "Confirm restore", "પુષ્ટિ") : L(lang, "Confirm archive", "પુષ્ટિ")}</button>
                    : <button type="button" className="btn btn-outline btn-sm" style={{ width: "auto", marginTop: 0 }} onClick={() => setConfirmArchive(r.id)}>{archived ? L(lang, "Restore", "પાછું લાવો") : L(lang, "Archive", "આર્કાઇવ")}</button>}
                </td>
              </tr>))}</tbody>
          </table>
        </div>)}
    </div>
  );
}
