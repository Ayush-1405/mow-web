// Mood Design Studio — Tools › System variables (SYSVDLG): every variable of spec §24 with its value, scope and what it
// does; search, and change a value (the same checks as SETVAR: a refused value is explained, never half-applied).
import React, { useMemo, useState } from "react";
import { Modal } from "./panels.jsx";
import { GROUPS, SCOPES, SYSVARS, listVars, setVar } from "../../studio/core/sysvars.js";

const SCOPE_LABEL = { application: "Studio", user: "You", drawing: "Drawing" };
const STATUS_LABEL = { fixed: "fixed", readonly: "read only" };

function ValueCell({ row, env, onResult }) {
  const [v, setV] = useState(null);           // null = not being edited (show the current value)
  if (row.status !== "working") return <span className="mds-kbd" title={row.compat}>{row.text}</span>;
  const commit = () => {
    if (v === null) return;
    const t = v.trim();
    setV(null);
    if (!t || t === row.text) return;
    onResult(row.name, setVar(env, row.name, t));
  };
  return (
    <input className="mds-varin" aria-label={`Value of ${row.name}`} value={v ?? row.text} title={`Accepts: ${row.range}`}
      onFocus={(e) => { setV(row.text); e.target.select(); }} onChange={(e) => setV(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setV(null); e.currentTarget.blur(); } }} />);
}

/** env: { prefs(), setPref(k, v), drawing|null, readOnly } — from the active tab, or the preferences alone without a drawing. */
export function SysvarsDialog({ env, onClose }) {
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState(null);       // { ok, text }
  const [tick, setTick] = useState(0);
  const rows = useMemo(() => listVars(env, "*"), [env, tick]);   // eslint-disable-line react-hooks/exhaustive-deps
  const t = q.trim().toLowerCase();
  const shown = t ? rows.filter((r) => r.name.toLowerCase().includes(t) || r.desc.toLowerCase().includes(t) || r.group.toLowerCase().includes(t) || r.effect.toLowerCase().includes(t)) : rows;
  const onResult = (name, r) => { setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error }); setTick((n) => n + 1); };
  const count = (s) => SYSVARS.filter((v) => v.status === s).length;
  return (
    <Modal title="System variables" size="wide" onClose={onClose} foot={<button type="button" className="mds-btn primary" onClick={onClose}>Close</button>}>
      <input className="mds-search" aria-label="Search variables" placeholder="Search (for example OSMODE, grid, dimension, text)" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      {msg && <div className={msg.ok ? "mds-pok" : "mds-perr"} data-testid="sysvar-msg">{msg.text}</div>}
      {!env.drawing && <div className="mds-note">No drawing is open: only your own settings can be changed.</div>}
      <table className="mds-table" data-testid="sysvar-table">
        <thead><tr><th>Variable</th><th>Value</th><th>Kept by</th><th>What it does</th></tr></thead>
        <tbody>
          {GROUPS.map((g) => {
            const list = shown.filter((r) => r.group === g);
            if (!list.length) return null;
            return (
              <React.Fragment key={g}>
                <tr><th colSpan={4} className="mds-group">{g}</th></tr>
                {list.map((r) => (
                  <tr key={r.name} data-var={r.name}>
                    <td><strong>{r.name}</strong>{STATUS_LABEL[r.status] && <> <span className="mds-tag planned">{STATUS_LABEL[r.status]}</span></>}</td>
                    <td>{r.value === null ? <span className="mds-note">{r.text}</span> : <ValueCell row={r} env={env} onResult={onResult} />}</td>
                    <td title={SCOPES[r.scope]}>{SCOPE_LABEL[r.scope]}</td>
                    <td>{r.desc}. {r.effect}<div className="mds-note" style={{ margin: 0 }}>Values: {r.range}.{r.compat && r.status === "working" ? ` ${r.compat}` : ""}</div></td>
                  </tr>))}
              </React.Fragment>);
          })}
          {!shown.length && <tr><td colSpan={4} className="mds-note">Nothing matches “{q}”.</td></tr>}
        </tbody>
      </table>
      <p className="mds-note">
        {SYSVARS.length} variables: {count("working")} can be changed, {count("fixed")} are fixed at the one value the Studio supports (the reason is shown), {count("readonly")} is read only.
        Kept by: <strong>Drawing</strong> = saved in the drawing, undo with U; <strong>You</strong> = your preferences in this browser; <strong>Studio</strong> = the same for everyone.
        On the command line, type a variable's name (for example OSMODE) or SETVAR, and ? to list them.
      </p>
    </Modal>);
}
