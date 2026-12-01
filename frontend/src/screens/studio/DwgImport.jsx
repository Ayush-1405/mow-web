// Mood Design Studio — "Import DWG / DXF" (Studio home page and File menu). The file is read in a background worker in this
// browser (our own DWG and DXF readers; nothing is uploaded to any outside service). The person checks the units and the import
// report, then the converted drawing is saved as a normal Studio drawing.
import React, { useEffect, useRef, useState } from "react";
import * as api from "../../studio/api.js";

const L = (lang, en, gu) => (lang === "gu" ? gu : en);
const MAX_FILE_MB = 80;          // DWG (compressed)
const MAX_DXF_MB = 200;          // DXF is plain text, several times larger
const UNITS = [
  { mm: 1, en: "Millimetres", gu: "મિલીમીટર" },
  { mm: 10, en: "Centimetres", gu: "સેન્ટીમીટર" },
  { mm: 1000, en: "Metres", gu: "મીટર" },
  { mm: 25.4, en: "Inches", gu: "ઇંચ" },
  { mm: 304.8, en: "Feet", gu: "ફૂટ" },
];
const list = (obj) => Object.entries(obj || {}).sort((a, b) => b[1] - a[1]);

export default function DwgImport({ lang, projects, onDone, onCancel }) {
  const [file, setFile] = useState(null);
  const [stage, setStage] = useState("pick");          // pick | reading | ready | converting | review | saving
  const [progress, setProgress] = useState(null);
  const [summary, setSummary] = useState(null);
  const [guess, setGuess] = useState(null);
  const [unitsMm, setUnitsMm] = useState(1);
  const [result, setResult] = useState(null);           // { doc, report }
  const [name, setName] = useState("");
  const [projectId, setProjectId] = useState("");
  const [err, setErr] = useState(null);
  const worker = useRef(null);

  useEffect(() => () => worker.current?.terminate(), []);

  const getWorker = () => {
    if (!worker.current) {
      worker.current = new Worker(new URL("../../studio/io/dwgWorker.js", import.meta.url), { type: "module" });
      worker.current.onmessage = (ev) => {
        const m = ev.data;
        if (m.type === "progress") setProgress(m);
        else if (m.type === "read") { setSummary({ ...m.summary, ms: m.ms }); setGuess(m.guess); setUnitsMm(m.guess.mmPerUnit); setStage("ready"); }
        else if (m.type === "converted") { setResult({ doc: m.doc, report: m.report }); setStage("review"); }
        else if (m.type === "error") { setErr(m.message); setStage(file ? "pick" : "pick"); }
      };
      worker.current.onerror = (e) => { setErr(e.message || "The drawing reader stopped unexpectedly."); setStage("pick"); };
    }
    return worker.current;
  };

  const pick = async (f) => {
    setErr(null); setResult(null); setSummary(null); setProgress(null);
    if (!f) return;
    const kind = /\.dxf$/i.test(f.name) ? "dxf" : /\.dwg$/i.test(f.name) ? "dwg" : null;
    if (!kind) { setErr(L(lang, "Choose a .dwg or .dxf file.", ".dwg અથવા .dxf ફાઇલ પસંદ કરો.")); return; }
    const max = kind === "dxf" ? MAX_DXF_MB : MAX_FILE_MB;
    if (f.size > max * 1024 * 1024) { setErr(L(lang, `The file is larger than ${max} MB.`, `ફાઇલ ${max} MB થી મોટી છે.`)); return; }
    setFile(f);
    setName(f.name.replace(/\.(dwg|dxf)$/i, "").slice(0, 120));
    setStage("reading");
    const buffer = await f.arrayBuffer();
    getWorker().postMessage({ cmd: "read", buffer, kind }, [buffer]);
  };

  const convert = () => { setErr(null); setStage("converting"); getWorker().postMessage({ cmd: "convert", unitsMm }); };

  const save = async () => {
    if (!name.trim()) { setErr(L(lang, "Give the drawing a name.", "ડ્રોઇંગનું નામ આપો.")); return; }
    setStage("saving"); setErr(null);
    try {
      const r = await api.createDrawing(name.trim(), projectId || null, result.doc);
      onDone(r.id);
    } catch (e) { setErr(api.cleanError(e)); setStage("review"); }
  };

  const rep = result?.report;
  return (
    <div className="card">
      <div className="section-title" style={{ marginTop: 0 }}>{L(lang, "Import an AutoCAD drawing (DWG or DXF)", "AutoCAD ડ્રોઇંગ (DWG અથવા DXF) આયાત કરો")}</div>
      <p className="sub" style={{ marginTop: 0 }}>
        {L(lang, "Read on this computer by the Studio's own DWG and DXF readers — the file is not sent to any outside service. DWG: AutoCAD 2004–2025 formats (2007–2009 format not yet). DXF: any ASCII DXF (R12 to 2018+); blocks, dimensions, hatches, ellipses and splines stay editable. Model space is imported; layouts are listed in the report.",
          "આ કમ્પ્યુટર પર Studio ના પોતાના DWG રીડરથી વંચાય છે — ફાઇલ બહાર ક્યાંય મોકલાતી નથી.")}
      </p>

      {(stage === "pick" || stage === "reading") && (
        <label className="filter-date-label">{L(lang, "DWG or DXF file", "DWG અથવા DXF ફાઇલ")}
          <input type="file" accept=".dwg,.dxf" disabled={stage === "reading"} onChange={(e) => pick(e.target.files?.[0])} />
        </label>
      )}
      {stage === "reading" && (
        <div className="msg info">{L(lang, "Reading", "વાંચી રહ્યા છીએ")} {file?.name}…{progress ? ` ${Math.round((progress.done / progress.total) * 100)}%` : ""}</div>
      )}

      {summary && stage !== "pick" && stage !== "reading" && (
        <div className="msg info" style={{ marginTop: 8 }}>
          <strong>{file?.name}</strong> — {summary.version}, {summary.objects.toLocaleString()} {L(lang, "objects", "ઑબ્જેક્ટ")}, {summary.layers} {L(lang, "layers", "લેયર")}, {summary.blocks} {L(lang, "blocks", "બ્લોક")}
          {summary.failed > 0 && <> · <span style={{ color: "var(--danger)" }}>{summary.failed} {L(lang, "objects could not be read", "ઑબ્જેક્ટ વાંચી શકાયા નથી")}</span></>}
          {" "}· {L(lang, "read in", "વાંચ્યું")} {(summary.ms / 1000).toFixed(1)} s
        </div>
      )}

      {(stage === "ready" || stage === "converting") && (
        <div className="filter-bar filter-grid" style={{ padding: 0, marginTop: 8 }}>
          <label className="filter-date-label">{L(lang, "One drawing unit is", "એક ડ્રોઇંગ એકમ એટલે")}
            <select value={unitsMm} onChange={(e) => setUnitsMm(Number(e.target.value))}>
              {UNITS.map((u) => <option key={u.mm} value={u.mm}>{L(lang, u.en, u.gu)}</option>)}
            </select>
            <span className="sub">{L(lang, "Suggested because", "સૂચન કારણ")}: {guess?.reason}</span>
          </label>
          <div style={{ display: "flex", gap: 6, alignItems: "end" }}>
            <button type="button" className="btn btn-primary" style={{ width: "auto", marginTop: 0 }} disabled={stage === "converting"} onClick={convert}>
              {stage === "converting" ? L(lang, "Converting…", "રૂપાંતર…") : L(lang, "Convert and show report", "રૂપાંતર કરો અને રિપોર્ટ બતાવો")}
            </button>
          </div>
        </div>
      )}

      {rep && (stage === "review" || stage === "saving") && (
        <div style={{ marginTop: 10 }}>
          <div className="section-title">{L(lang, "Import report", "આયાત રિપોર્ટ")} — {rep.entityCount.toLocaleString()} {L(lang, "objects in the Studio drawing", "ઑબ્જેક્ટ")}</div>
          <ReportList title={L(lang, "Imported exactly", "ચોક્કસ આયાત")} rows={list(rep.imported)} tone="ok" />
          <ReportList title={L(lang, "Imported with a simplification", "સરળ કરીને આયાત")} rows={list(rep.approximated)} tone="warn" />
          <ReportList title={L(lang, "Not imported", "આયાત નથી થયું")} rows={list(rep.skipped)} tone="bad" />
          {rep.failedObjects.length > 0 && (
            <ReportList title={L(lang, "Could not be read from the file", "ફાઇલમાંથી વાંચી શકાયું નથી")} rows={rep.failedObjects.map((f) => [`${f.type} (${f.reasons.join("; ")})`, f.count])} tone="bad" />
          )}
          {rep.notes.map((n) => <div key={n} className="sub">• {n}</div>)}
          <div className="filter-bar filter-grid" style={{ padding: 0, marginTop: 10 }}>
            <label className="filter-date-label">{L(lang, "Drawing name", "ડ્રોઇંગનું નામ")}
              <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="filter-date-label">{L(lang, "Project", "પ્રોજેક્ટ")}
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">{L(lang, "No project (department / product design)", "પ્રોજેક્ટ વગર")}</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.project_code} — {p.customer}</option>)}
              </select>
            </label>
            <div style={{ display: "flex", gap: 6, alignItems: "end" }}>
              <button type="button" className="btn btn-primary" style={{ width: "auto", marginTop: 0 }} disabled={stage === "saving"} onClick={save}>
                {stage === "saving" ? L(lang, "Saving…", "સાચવી રહ્યા છીએ…") : L(lang, "Save and open", "સાચવો અને ખોલો")}
              </button>
              <button type="button" className="btn btn-outline" style={{ width: "auto", marginTop: 0 }} disabled={stage === "saving"} onClick={() => setStage("ready")}>{L(lang, "Change units", "એકમ બદલો")}</button>
            </div>
          </div>
        </div>
      )}

      {err && <div className="msg error" style={{ marginTop: 8 }}>{err}</div>}
      <div style={{ marginTop: 8 }}>
        <button type="button" className="btn btn-outline" style={{ width: "auto", marginTop: 0 }} disabled={stage === "saving"} onClick={onCancel}>{L(lang, "Close", "બંધ કરો")}</button>
      </div>
    </div>
  );
}

function ReportList({ title, rows, tone }) {
  if (!rows.length) return null;
  const color = tone === "ok" ? "var(--success)" : tone === "warn" ? "#b45309" : "var(--danger)";
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ fontWeight: 700, color, fontSize: 13 }}>{title}</div>
      <ul style={{ margin: "2px 0 0 18px", padding: 0, fontSize: 13 }}>
        {rows.map(([k, n]) => <li key={k}>{Number(n).toLocaleString()} × {k}</li>)}
      </ul>
    </div>
  );
}
