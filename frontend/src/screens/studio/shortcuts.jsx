// Mood Design Studio — keyboard shortcuts: the searchable reference (Help › Keyboard & mouse) and the editor
// (Tools › Keyboard shortcuts, or type CUI): profiles, add / remove keys, conflicts, browser-kept keys, reset to defaults.
import React, { useMemo, useState } from "react";
import { Modal } from "./panels.jsx";
import {
  ACTION_BY_ID, DEFAULT_PROFILE, RESERVED, assignKey, checkAssign, chordFromEvent, deleteProfile, keymap, newProfile, removeKey,
  resetAction, resetAll, searchShortcuts, setActiveProfile,
} from "../../studio/core/shortcuts.js";

const Kbd = ({ k, onRemove }) => (
  <span className={`mds-kbd ${RESERVED[k] ? "reserved" : ""}`} title={RESERVED[k] ? `In a normal browser tab ${RESERVED[k]}: use the other key (it works in an installed-app window)` : undefined} style={{ marginRight: 4, whiteSpace: "nowrap" }}>
    {k}{RESERVED[k] ? " *" : ""}
    {onRemove && <button type="button" className="mds-kbd-x" aria-label={`Remove ${k}`} onClick={onRemove}>✕</button>}
  </span>);

function Rows({ rows, editing }) {
  return rows.map((a) => (
    <tr key={a.id} data-action={a.id}>
      <td>{a.label}{a.status === "planned" && <> <span className="mds-tag planned">not built yet</span></>}{a.note && <div className="mds-note" style={{ margin: 0 }}>{a.note}</div>}</td>
      <td>{a.keys.length ? a.keys.map((k) => <Kbd key={k} k={k} onRemove={editing ? () => editing.remove(a.id, k) : null} />) : <span className="mds-note">no key</span>}
        {editing && <>{" "}<button type="button" className="mds-btn small" onClick={() => editing.add(a.id)}>Add key</button>{a.changed && <button type="button" className="mds-btn small" onClick={() => editing.reset(a.id)}>Default</button>}</>}</td>
      <td>{[a.cmd && <span key="c">type <span className="mds-kbd">{a.cmd}</span></span>, a.menu].filter(Boolean).reduce((m, x, i) => (i ? [...m, "; ", x] : [x]), [])}</td>
    </tr>));
}

/** Searchable list of every key: configurable actions (with the active profile's keys), fixed keys and the mouse. */
export function ShortcutReference({ shortcuts, editing, query, setQuery }) {
  const [own, setOwn] = useState("");
  const q = query ?? own, setQ = setQuery ?? setOwn;
  const r = useMemo(() => searchShortcuts(shortcuts, q), [shortcuts, q]);
  const groups = [...new Set(r.actions.map((a) => a.group))];
  return (
    <div>
      <input className="mds-search" aria-label="Search shortcuts" placeholder="Search keys (for example F8, ortho, Ctrl+P, paste)" value={q} onChange={(e) => setQ(e.target.value)} />
      <table className="mds-table" data-testid="shortcut-table"><thead><tr><th>Action</th><th>Keys</th><th>Without the keyboard</th></tr></thead>
        <tbody>
          {groups.map((g) => <React.Fragment key={g}><tr><th colSpan={3} className="mds-group">{g}</th></tr><Rows rows={r.actions.filter((a) => a.group === g)} editing={editing} /></React.Fragment>)}
          {r.fixed.length > 0 && <><tr><th colSpan={3} className="mds-group">Fixed keys</th></tr>{r.fixed.map(([k, v]) => <tr key={k}><td>{v}</td><td><span className="mds-kbd">{k}</span></td><td /></tr>)}</>}
          {r.mouse.length > 0 && <><tr><th colSpan={3} className="mds-group">Mouse</th></tr>{r.mouse.map(([k, v]) => <tr key={k}><td>{v}</td><td><span className="mds-kbd">{k}</span></td><td /></tr>)}</>}
          {!r.actions.length && !r.fixed.length && !r.mouse.length && <tr><td colSpan={3} className="mds-note">Nothing matches “{q}”.</td></tr>}
        </tbody></table>
      <p className="mds-note">* The browser keeps these keys in a normal tab ({Object.keys(RESERVED).slice(0, 6).join(", ")}…), so each has a second key that always works. Letters, numbers and Space always type into the command line.</p>
    </div>);
}

/** Tools › Keyboard shortcuts (CUI): change keys per profile. Every change is saved at once in this browser's preferences. */
export function ShortcutsDialog({ shortcuts, onChange, onClose }) {
  const [q, setQ] = useState("");
  const [capture, setCapture] = useState(null);   // { id, msg, pending: {chord, conflict} }
  const [err, setErr] = useState(null);
  const [newName, setNewName] = useState(null);
  const km = useMemo(() => keymap(shortcuts), [shortcuts]);
  const apply = (fn) => { try { onChange(fn(shortcuts)); setErr(null); return true; } catch (e) { setErr(e.message); return false; } };
  const editing = {
    add: (id) => { setErr(null); setCapture({ id }); },
    remove: (id, k) => apply((sp) => removeKey(sp, id, k)),
    reset: (id) => apply((sp) => resetAction(sp, id)),
  };
  const onCaptureKey = (e) => {
    if (["Control", "Shift", "Alt", "Meta", "AltGraph"].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey) { setCapture(null); return; }
    const chord = chordFromEvent(e);
    if (!chord) { setCapture({ ...capture, msg: "That key types a character. Use Ctrl, Alt or a function key." }); return; }
    const r = checkAssign(shortcuts, capture.id, chord);
    if (!r.ok) { setCapture({ ...capture, msg: r.error }); return; }
    if (r.conflict) { setCapture({ ...capture, msg: null, pending: r }); return; }
    if (apply((sp) => assignKey(sp, capture.id, chord))) setCapture(null);
  };
  const label = capture && ACTION_BY_ID.get(capture.id)?.label;
  return (
    <Modal title="Keyboard shortcuts" size="wide" onClose={onClose} foot={<button type="button" className="mds-btn primary" onClick={onClose}>Close</button>}>
      <div className="mds-row" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
        <label>Profile{" "}
          <select aria-label="Shortcut profile" value={shortcuts.active} onChange={(e) => apply((sp) => setActiveProfile(sp, e.target.value))}>
            {Object.keys(shortcuts.profiles).map((n) => <option key={n} value={n}>{n}</option>)}
          </select></label>
        {newName === null
          ? <button type="button" className="mds-btn" onClick={() => setNewName("")}>New profile…</button>
          : <><input aria-label="New profile name" placeholder="Profile name" value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus />
            <button type="button" className="mds-btn primary" onClick={() => { if (apply((sp) => newProfile(sp, newName))) setNewName(null); }}>Create (copy of this one)</button>
            <button type="button" className="mds-btn" onClick={() => setNewName(null)}>Cancel</button></>}
        <button type="button" className="mds-btn" disabled={shortcuts.active === DEFAULT_PROFILE} onClick={() => apply((sp) => deleteProfile(sp, sp.active))}>Delete profile</button>
        <button type="button" className="mds-btn" onClick={() => apply((sp) => resetAll(sp))}>Reset all keys to defaults</button>
      </div>
      {err && <div className="mds-perr">{err}</div>}
      {km.conflicts.length > 0 && (
        <div className="mds-perr" data-testid="shortcut-conflicts">Conflicts: {km.conflicts.map((c) => `${c.chord} is given to ${c.ids.map((i) => `"${ACTION_BY_ID.get(i).label}"`).join(" and ")}`).join("; ")}. Only the first one runs; remove the key from the other.</div>)}
      {capture && (
        <div className="mds-capture" data-keycapture tabIndex={0} ref={(el) => el && document.activeElement !== el && !capture.pending && el.focus()} onKeyDown={onCaptureKey} data-testid="key-capture">
          {capture.pending ? (
            <span>{capture.pending.chord} is used by “{ACTION_BY_ID.get(capture.pending.conflict).label}”. Give it to “{label}” instead?{" "}
              <button type="button" className="mds-btn primary small" onClick={() => { if (apply((sp) => assignKey(sp, capture.id, capture.pending.chord, { replace: true }))) setCapture(null); }}>Replace</button>{" "}
              <button type="button" className="mds-btn small" onClick={() => setCapture(null)}>Cancel</button></span>
          ) : (
            <span><strong>Press the new key for “{label}”</strong> (Esc to cancel){capture.msg && <span className="mds-perr" style={{ display: "block", marginTop: 4 }}>{capture.msg}</span>}</span>)}
        </div>)}
      <ShortcutReference shortcuts={shortcuts} editing={editing} query={q} setQuery={setQ} />
      <p className="mds-note">Profiles are kept in this browser for this computer. A new profile starts as a copy of the one in use.</p>
    </Modal>);
}
