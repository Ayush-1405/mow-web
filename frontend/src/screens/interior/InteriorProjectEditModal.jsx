import React, { useState } from "react";
import { t } from "../../lib/i18n";
import { editInteriorProject } from "../../lib/interiorApi";

// Edit project details — shown only to admins and the Interior Department Head (the parent asks the server first),
// and the server checks again on save (interior_edit_project, v3_37). Stage / design freeze are not edited here.
export default function InteriorProjectEditModal({ lang, project, people, onCancel, onSaved }) {
  const [form, setForm] = useState({
    customer: project.customer || "",
    location: project.location || "",
    project_value: project.project_value != null ? String(Number(project.project_value)) : "",
    start_date: project.start_date || "",
    due_date: project.due_date || "",
    lead_executive_id: project.lead_executive_id || "",
    executive_assistant_id: project.executive_assistant_id || "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key) => (e) => { setForm((f) => ({ ...f, [key]: e.target.value })); setError(""); };

  const label = (p) => `${p.name}${p.employee_code ? ` — ${p.employee_code}` : ""}`;
  // keep the current person selectable even when they are no longer in the active list
  const withCurrent = (id) => (id && !people.some((p) => p.id === id)
    ? [{ id, name: t("inactivePersonOption", lang) }, ...people]
    : people);

  async function save(e) {
    e.preventDefault();
    const value = Number(form.project_value);
    if (!form.customer.trim()) { setError(t("customerNameLabel", lang) + " *"); return; }
    if (form.project_value === "" || !Number.isFinite(value) || value < 0) { setError("Project value must be 0 or more"); return; }
    if (form.start_date && form.due_date && form.due_date < form.start_date) { setError("Due date cannot be before the start date"); return; }
    if (!form.lead_executive_id) { setError(t("selectLeadExecutivePlaceholder", lang)); return; }
    if (form.executive_assistant_id && form.executive_assistant_id === form.lead_executive_id) {
      setError(t("leadExecutiveAssistantSamePersonMsg", lang)); return;
    }
    setBusy(true);
    const { data, error: err } = await editInteriorProject(project.id, { ...form, project_value: value });
    setBusy(false);
    if (err) { setError(err.message || t("loadErrorRetry", lang)); return; }
    onSaved(data);
  }

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onCancel}>
      <div className="modal-card" style={{ maxWidth: 560, maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-card-title">
          {t("editProjectTitle", lang)}
          <div className="sub">{project.project_code} — {project.customer}</div>
        </div>
        <p className="modal-card-body">{t("editProjectNote", lang)}</p>
        <form onSubmit={save} className="form-grid">
          <div className="field full">
            <label>{t("customerNameLabel", lang)} *</label>
            <input value={form.customer} onChange={set("customer")} required maxLength={200} />
          </div>
          <div className="field full">
            <label>{t("interiorLocationLabel", lang)}</label>
            <input value={form.location} onChange={set("location")} maxLength={300} />
          </div>
          <div className="field full">
            <label>{t("projectValueLabel", lang)} (₹) *</label>
            <input type="number" min="0" step="0.01" inputMode="decimal" value={form.project_value} onChange={set("project_value")} required autoFocus />
          </div>
          <div className="field">
            <label>{t("startDateLabel", lang)}</label>
            <input type="date" value={form.start_date} onChange={set("start_date")} />
          </div>
          <div className="field">
            <label>{t("dueDateLabel", lang)}</label>
            <input type="date" value={form.due_date} onChange={set("due_date")} />
          </div>
          <div className="field full">
            <label>{t("leadExecutiveLabel", lang)} *</label>
            <select value={form.lead_executive_id} onChange={set("lead_executive_id")} required>
              <option value="" disabled>{t("selectLeadExecutivePlaceholder", lang)}</option>
              {withCurrent(project.lead_executive_id).map((p) => <option key={p.id} value={p.id}>{label(p)}</option>)}
            </select>
          </div>
          <div className="field full">
            <label>{t("executiveAssistantLabel", lang)}</label>
            <select value={form.executive_assistant_id} onChange={set("executive_assistant_id")}>
              <option value="">{t("selectExecutiveAssistantPlaceholder", lang)}</option>
              {withCurrent(project.executive_assistant_id)
                .filter((p) => p.id !== form.lead_executive_id)
                .map((p) => <option key={p.id} value={p.id}>{label(p)}</option>)}
            </select>
          </div>
          {error && <div className="field full"><div className="msg error">{error}</div></div>}
          <div className="field full" style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button type="button" className="btn btn-outline" style={{ width: "auto", marginTop: 0 }} onClick={onCancel} disabled={busy}>{t("cancel", lang)}</button>
            <button type="submit" className="btn btn-primary" style={{ width: "auto", marginTop: 0 }} disabled={busy}>{busy ? t("saving", lang) : t("save", lang)}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
