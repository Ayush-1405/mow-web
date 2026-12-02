import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9369;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-dimtol");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 1000;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mds-edge-"));
const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
let ws, msgId = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); const page = list.find((t) => t.type === "page"); if (page) return page.webSocketDebuggerUrl; } catch { /* starting */ }
    await sleep(200);
  }
  throw new Error("Edge did not start");
}
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++msgId; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(r.data, "base64")); };
const mouse = (type, x, y, extra = {}) => send("Input.dispatchMouseEvent", { type, x, y, button: "none", ...extra });
async function click(x, y) {
  await mouse("mouseMoved", x, y); await sleep(40);
  await mouse("mousePressed", x, y, { button: "left", clickCount: 1, buttons: 1 });
  await mouse("mouseReleased", x, y, { button: "left", clickCount: 1 }); await sleep(80);
}
async function drag(a, b) {
  await mouse("mouseMoved", a.x, a.y); await sleep(40);
  await mouse("mousePressed", a.x, a.y, { button: "left", clickCount: 1, buttons: 1 });
  for (let i = 1; i <= 8; i++) { await mouse("mouseMoved", a.x + ((b.x - a.x) * i) / 8, a.y + ((b.y - a.y) * i) / 8, { buttons: 1 }); await sleep(20); }
  await mouse("mouseReleased", b.x, b.y, { button: "left", clickCount: 1 }); await sleep(120);
}
const VK = { Enter: 13, Escape: 27, Delete: 46, Backspace: 8 };
async function key(k, { modifiers = 0 } = {}) {
  const base = { key: k, code: /^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : k, windowsVirtualKeyCode: VK[k] || (/^[a-z]$/i.test(k) ? k.toUpperCase().charCodeAt(0) : 0), modifiers };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(k === "Enter" ? { text: "\r" } : {}) });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base }); await sleep(40);
}
async function type(t) {
  for (const c of t) {
    const sp = c === " " ? { code: "Space", windowsVirtualKeyCode: 32 } : {};
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: c, text: c, unmodifiedText: c, ...sp });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: c, ...sp });
  }
  await sleep(20);
}
async function cmd(...inputs) { for (const t of inputs) { if (t) await type(t); await key("Enter"); await sleep(60); } }
const store = () => evaluate("JSON.parse(JSON.stringify(window.__mdsStore))");
const docOf = async (id = "dwg-1") => (await store()).drawings[id].data;
const ents = async () => { const d = await docOf(); return d.order.map((k) => d.entities[k]); };
async function save() { await key("s", { modifiers: 2 }); await sleep(350); }
async function waitFor(expr, ms = 8000) { for (let t = 0; t < ms; t += 120) { if (await evaluate(expr)) return true; await sleep(120); } return false; }
const textOf = (sel) => evaluate(`document.querySelector('${sel}')?.innerText || ''`);
const hist = () => textOf(".mds-cmd-hist");
const lastLines = async (n = 1) => (await hist()).split("\n").slice(-n).join(" | ");
const prompt = () => textOf(".mds-cmd-prompt");
const toggleOn = (label) => evaluate(`[...document.querySelectorAll('.mds-stoggle')].find((b) => b.textContent === '${label}')?.classList.contains('on')`);
const prefs = () => evaluate("JSON.parse(localStorage.getItem('mds.prefs.v1') || '{}')");
async function openMenu(menu, item) {
  await evaluate(`[...document.querySelectorAll('.mds-menu > button')].find((b) => b.textContent === ${JSON.stringify(menu)}).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
  await sleep(80);
  await evaluate(`[...document.querySelectorAll('.mds-dropdown button')].find((b) => b.textContent.startsWith(${JSON.stringify(item)})).click(), true`); await sleep(150);
}
async function focusCanvas() { const r = await evaluate("(() => { const q = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: q.x + q.width - 40, y: q.y + q.height - 40 }; })()"); await mouse("mouseMoved", r.x, r.y); await key("Escape"); await key("Escape"); await evaluate("document.activeElement && document.activeElement.blur && document.activeElement.blur(), true"); }
/** Real click into an input (it selects its text), type the value, Enter. */
async function editInput(selector, value) {
  const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({ block: "center" }); const q = el.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; })()`);
  if (!r) return false;
  await click(r.x, r.y); await sleep(60);
  await evaluate("document.activeElement.select(), true");
  if (value) await type(value); else await key("Backspace");
  await key("Enter"); await sleep(120);
  return true;
}
/** Colour of the base canvas at a page point. */
const pixel = (p) => evaluate(`(() => { const c = document.querySelector('.mds-canvaswrap canvas'); const r = c.getBoundingClientRect(); const k = c.width / r.width; const d = c.getContext('2d').getImageData(Math.round((${p.x} - r.left) * k), Math.round((${p.y} - r.top) * k), 1, 1).data; return [d[0], d[1], d[2]]; })()`);
/** Darkest pixel in a small square around a page point (lines are 1 px wide). */
const darkNear = (p, r = 2) => evaluate(`(() => { const c = document.querySelector('.mds-canvaswrap canvas'); const q = c.getBoundingClientRect(); const k = c.width / q.width; const d = c.getContext('2d').getImageData(Math.round((${p.x} - q.left) * k) - ${r}, Math.round((${p.y} - q.top) * k) - ${r}, ${2 * r + 1}, ${2 * r + 1}).data; let m = 999; for (let i = 0; i < d.length; i += 4) m = Math.min(m, d[i] + d[i + 1] + d[i + 2]); return m < 450; })()`);
const ribbonFits = () => evaluate(`(() => { const b = document.querySelector('.mds-rbody'); const gs = [...b.querySelectorAll('.mds-rgroup')].map((g) => g.getBoundingClientRect());
  const out = [...b.querySelectorAll('.mds-rgroup')].flatMap((g) => { const r = g.getBoundingClientRect(); return [...g.querySelectorAll('.mds-tool')].filter((t) => { const q = t.getBoundingClientRect(); return q.left < r.left - 1 || q.right > r.right + 1; }).map((t) => t.textContent); });
  return !gs.some((r, i) => i && r.left < gs[i - 1].right - 1) && !out.length && b.scrollWidth - b.clientWidth <= 1; })()`);
const tab = (name) => evaluate(`[...document.querySelectorAll('.mds-rtab')].find((b) => b.textContent === ${JSON.stringify(name)}).click(), true`);
// a ribbon tool by its label (icon-only tools keep it in the tooltip)
const tool = (label) => evaluate(`[...document.querySelectorAll('.mds-rbody .mds-tool')].find((b) => b.textContent.trim() === ${JSON.stringify(label)} || (b.title || "").startsWith(${JSON.stringify(label)})).click(), true`);
/** Choose an option of a dialog's <select> the way React sees a user's choice. */
const setSelect = (testid, value) => evaluate(`(() => { const el = document.querySelector('[data-testid=${testid}]'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
async function shiftClick(x, y) {
  await mouse("mouseMoved", x, y, { modifiers: 8 }); await sleep(40);
  await mouse("mousePressed", x, y, { button: "left", clickCount: 1, buttons: 1, modifiers: 8 });
  await mouse("mouseReleased", x, y, { button: "left", clickCount: 1, modifiers: 8 }); await sleep(100);
}
async function rightClick(x, y) {
  await mouse("mouseMoved", x, y); await sleep(40);
  await mouse("mousePressed", x, y, { button: "right", clickCount: 1, buttons: 2 });
  await mouse("mouseReleased", x, y, { button: "right", clickCount: 1 }); await sleep(120);
}
/** Darkest pixel near a page point on the overlay canvas (previews, rubber bands): true when something is drawn there. */
const overlayDark = (p, r = 2) => evaluate(`(() => { const c = document.querySelectorAll('.mds-canvaswrap canvas')[1]; const q = c.getBoundingClientRect(); const k = c.width / q.width; const d = c.getContext('2d').getImageData(Math.round((${p.x} - q.left) * k) - ${r}, Math.round((${p.y} - q.top) * k) - ${r}, ${2 * r + 1}, ${2 * r + 1}).data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60) return true; return false; })()`);
const propsType = async () => ((await textOf(".mds-props")).match(/Type\s*([^\n]*)/) || [])[1] || "";


async function dblClick(x, y) {
  await mouse("mouseMoved", x, y); await sleep(40);
  await mouse("mousePressed", x, y, { button: "left", clickCount: 1, buttons: 1 });
  await mouse("mouseReleased", x, y, { button: "left", clickCount: 1 }); await sleep(30);
  await mouse("mousePressed", x, y, { button: "left", clickCount: 2, buttons: 1 });
  await mouse("mouseReleased", x, y, { button: "left", clickCount: 2 }); await sleep(150);
}
const undo = async () => { await focusCanvas(); await key("z", { modifiers: 2 }); await sleep(150); await save(); };
const editor = () => evaluate("(() => { const t = document.querySelector('[data-testid=textedit-input]'); if (!t) return null; return { value: t.value, focused: document.activeElement === t, s: t.selectionStart, e: t.selectionEnd, font: getComputedStyle(t).fontSize }; })()");
const byType = async (t) => (await ents()).filter((e) => e.type === t);

const byTestId = (id) => `document.querySelector('[data-testid="${id}"]')`;
const clickId = (id) => evaluate(`(() => { const b = ${byTestId(id)}; if (!b || b.disabled) return false; b.click(); return true; })()`);
const exists = (id) => evaluate(`!!${byTestId(id)}`);
const valueOf = (id) => evaluate(`${byTestId(id)}?.value ?? null`);
/** Real click on an element (its middle). */
async function clickEl(sel) {
  const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: "center" }); const q = el.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; })()`);
  if (!r) return false;
  await click(r.x, r.y); await sleep(120);
  return true;
}
/** Real typing into a field: click it, select its text, type, Tab out (a length field takes its value when left). */
async function typeInto(id, text) {
  if (!(await clickEl(`[data-testid="${id}"]`))) return false;
  await evaluate("document.activeElement.select && document.activeElement.select(), true");
  if (text) await type(text); else await key("Backspace");
  await evaluate("document.activeElement.blur(), true"); await sleep(120);
  return true;
}
const choose = (id, v) => setSelect(id, v);
const inkIn = (id) => evaluate(`(() => { const c = ${byTestId(id)}; if (!c) return -1; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 300) n++; return n; })()`);
const redIn = (id) => evaluate(`(() => { const c = ${byTestId(id)}; if (!c) return -1; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 90 && d[i + 2] < 90) n++; return n; })()`);
/** Save while a dialog is open (Ctrl+S is not taken from inside a dialog, as in AutoCAD): the title bar's Save button. */
async function saveNow() { await evaluate("[...document.querySelectorAll('.mds-hbtn')].find((b) => b.textContent.trim() === 'Save').click(), true"); await sleep(350); }
async function openManager() { await focusCanvas(); await cmd("D"); return waitFor(`!!${byTestId("ds-list")}`, 4000); }
// the dimension's text as the Studio draws it (the same code the page runs), from the saved drawing
const E = await import("../src/studio/core/entities.js");
const DF = await import("../src/studio/core/dimformat.js");
const st = (a, b) => DF.stacked(a, b);
const dimTexts = (doc) => Object.values(doc.entities).filter((e) => e.type === "dim").map((e) => E.dimGeometry(e, doc.settings.units).text.value);
const show = (s) => JSON.stringify(DF.plainDimText(s));
try {
  ws = new WebSocket(await connect());
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.method === "Page.javascriptDialogOpening") { send("Page.handleJavaScriptDialog", { accept: true }); return; }
    if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); if (d.error) p.reject(new Error(d.error.message)); else p.resolve(d.result); }
  };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: URL0 });
  check("the Studio opens", await waitFor("!!document.querySelector('.mds-canvaswrap canvas')", 15000));
  await sleep(500);
  await focusCanvas();
  await cmd("OSMODE", "0");
  await cmd("LINE", "0,0", "4000,0", "4000,2400", "");
  await cmd("Z", "E"); await save();

  // 1 New style TOL: Primary Units decimal, then the Tolerances tab
  check("D opens the manager", await openManager());
  await clickEl("[data-testid=ds-new]");
  await typeInto("ds-newname", "TOL");
  await clickEl("[data-testid=ds-continue]");
  await clickEl("[data-testid=ds-tab-text]");
  await typeInto("ds-txt", "150");
  await clickEl("[data-testid=ds-tab-units]");
  await choose("ds-lunit", "dec"); await sleep(60);
  await clickEl("[data-testid=ds-tab-tol]");
  check("Tolerances tab: Method None; the values are greyed out", (await valueOf("ds-tolm")) === "" && (await evaluate(`${byTestId("ds-tp")}.disabled`)) === true);
  const ink0 = await inkIn("dim-preview");
  await choose("ds-tolm", "dev"); await sleep(100);
  check("Deviation: precision starts at the value's (2), upper and lower open", (await valueOf("ds-tdec")) === "2" && (await evaluate(`${byTestId("ds-tp")}.disabled`)) === false);
  await typeInto("ds-tp", "0.5");
  await typeInto("ds-tm", "0.2");
  await typeInto("ds-tfac2", "0.7");
  await choose("ds-tolj", "0"); await sleep(80);
  const ink1 = await inkIn("dim-preview");
  check("the preview shows the tolerances (more ink)", ink1 > ink0 + 40, `${ink0} → ${ink1}`);
  await shot("01-tolerances-tab");
  await choose("ds-tolm", ""); await sleep(80);
  await choose("ds-tolm", "dev"); await sleep(80);
  check("None, then Deviation again: the values are kept (as AutoCAD keeps DIMTP / DIMTM)", (await valueOf("ds-tp")) === "0.5" && (await valueOf("ds-tm")) === "0.2", `${await valueOf("ds-tp")} ${await valueOf("ds-tm")}`);

  // 2 Alternate Units tab
  await clickEl("[data-testid=ds-tab-alt]");
  check("Alternate Units: off, its settings greyed out", (await evaluate(`${byTestId("ds-alt")}.checked`)) === false && (await evaluate(`${byTestId("ds-altf")}.disabled`)) === true);
  await clickEl("[data-testid=ds-alt]");
  check("Display alternate units: multiplier 0.03937 (inches beside millimetres), 2 decimals", (await valueOf("ds-altf")) === "0.03937" && (await valueOf("ds-altd")) === "2", `${await valueOf("ds-altf")} ${await valueOf("ds-altd")}`);
  await clickEl("[data-testid=ds-alt-below]");
  await typeInto("ds-altsuffix", "\"");
  await shot("02-alternate-tab");
  await clickEl("[data-testid=ds-tab-tol]");
  check("Tolerances: the alternate unit tolerance opens now that alternate units are on", (await evaluate(`${byTestId("ds-alttd")}.disabled`)) === false);
  await clickEl("[data-testid=ds-ok]");
  await saveNow();
  let doc = await docOf();
  const tolSt = (doc.dimStyles || []).find((s) => s.name === "TOL");
  check("OK: TOL saved with Deviation +0.5 / -0.2, height 0.7, bottom; alternate inches below with a \" suffix",
    tolSt?.tol?.m === "dev" && tolSt.tol.up === 0.5 && tolSt.tol.lo === 0.2 && tolSt.tol.j === 0 && tolSt.tfac === 0.7
      && Math.abs(tolSt.alt?.f - 1 / 25.4) < 1e-9 && tolSt.alt.below === true && tolSt.alt.fmt.suffix === "\"", JSON.stringify(tolSt));

  // 3 a dimension drawn in TOL
  await clickEl("[data-testid=ds-item-TOL]");
  await clickEl("[data-testid=ds-setcurrent]");
  await clickEl("[data-testid=ds-close]");
  await focusCanvas();
  await cmd("DLI", "0,0", "4000,0", "2000,-900");
  await cmd("Z", "E"); await save();
  doc = await docOf();
  const want = `4000${st("+0.50", "-0.20")}\n[157.48"${st("+0.02", "-0.01")}]`;          // 4000 / 25.4 = 157.48; 0.5 / 25.4 = 0.02
  check("the new dimension: 4000 +0.50 / -0.20, and [157.48\" +0.02 / -0.01] under the line", dimTexts(doc)[0] === want, show(dimTexts(doc)[0]));
  await shot("03-drawn");

  // 4 Modify: Limits; the dimension follows
  check("D again", await openManager());
  await clickEl("[data-testid=ds-item-TOL]");
  await clickEl("[data-testid=ds-modify]");
  await clickEl("[data-testid=ds-tab-tol]");
  await choose("ds-tolm", "lim"); await sleep(80);
  await clickEl("[data-testid=ds-ok]"); await saveNow();
  await clickEl("[data-testid=ds-close]");
  doc = await docOf();
  check("Modify › Limits: the dimension writes 4000.50 over 3999.80 (and the inch limits)",
    dimTexts(doc)[0] === `${st("4000.50", "3999.80")}\n[${st("157.50", "157.47")}"]`, show(dimTexts(doc)[0]));

  // 5 Basic = the frame (Text tab's "Draw frame around text")
  check("D again", await openManager());
  await clickEl("[data-testid=ds-item-TOL]");
  await clickEl("[data-testid=ds-modify]");
  await clickEl("[data-testid=ds-tab-tol]");
  await choose("ds-tolm", "basic"); await sleep(80);
  await clickEl("[data-testid=ds-tab-text]");
  check("Basic: the Text tab's frame is ticked (they are one setting, DIMGAP < 0)", (await evaluate(`${byTestId("ds-frame")}.checked`)) === true);
  await clickEl("[data-testid=ds-tab-alt]");
  await clickEl("[data-testid=ds-alt]");                                     // alternate units off again
  await clickEl("[data-testid=ds-ok]"); await saveNow();
  await clickEl("[data-testid=ds-close]");
  doc = await docOf();
  const d0 = Object.values(doc.entities).find((e) => e.type === "dim");
  const g = E.dimGeometry(d0, doc.settings.units);
  check("…the dimension: 4000 in a frame, no tolerance, no alternate value", g.text.value === "4000" && g.parts.some((p) => p.k === "frame"), show(g.text.value));
  check("…the style keeps the tolerance values switched off", tolSt && (doc.dimStyles.find((s) => s.name === "TOL").tol?.off === true) && doc.dimStyles.find((s) => s.name === "TOL").alt?.off === true);

  // 6 Properties: this dimension's own tolerance
  await focusCanvas();
  await cmd("SELECT", "C", "1500,-1000", "2500,-800", ""); await sleep(100);
  await cmd("PROPERTIES"); await sleep(150);
  check("Properties of the dimension: Tolerance None, Alt units Off", (await valueOf("prop-tol")) === "" && (await valueOf("prop-alt")) === "0", `${await valueOf("prop-tol")} ${await valueOf("prop-alt")}`);
  await choose("prop-tol", "sym"); await sleep(150);
  check("Tolerance › Symmetrical: the upper value appears, lower is hidden (±)", (await exists("prop-tp")) && !(await exists("prop-tm")));
  await typeInto("prop-tp", "0.3");
  await choose("prop-alt", "1"); await sleep(150); await save();
  doc = await docOf();
  const d1 = Object.values(doc.entities).find((e) => e.type === "dim");
  check("…the dimension writes 4000 ±0.30 and, with the style's alternate settings (below), [157.48\" ±0.01]; the style unchanged",
    E.dimGeometry(d1, doc.settings.units).text.value === `4000${DF.sized("±0.30")}\n[157.48"${DF.sized("±0.01")}]` && doc.dimStyles.find((s) => s.name === "TOL").tol.off === true,
    show(E.dimGeometry(d1, doc.settings.units).text.value));
  await shot("04-properties");
  await focusCanvas();
  await key("z", { modifiers: 2 }); await sleep(150); await save();
  doc = await docOf();
  check("one Ctrl+Z takes the alternate units off again", !Object.values(doc.entities).find((e) => e.type === "dim").dv?.alt);

  // 7 typed variables
  await cmd("DIMTP", "0.1"); await cmd("DIMTM", "0.1"); await cmd("DIMTOL", "1");
  await save(); doc = await docOf();
  check("DIMTP 0.1, DIMTM 0.1, DIMTOL 1: ± (equal values) as the current settings", doc.settings.dimStyle.tol?.m === "sym" && !doc.settings.dimStyle.tol.off, JSON.stringify(doc.settings.dimStyle.tol));
  await cmd("DLI", "0,2400", "4000,2400", "2000,3200"); await save(); doc = await docOf();
  const last = doc.entities[doc.order[doc.order.length - 1]];
  check("…a new dimension writes 4000 ±0.10", E.dimGeometry(last, doc.settings.units).text.value === `4000${DF.sized("±0.10")}`, show(E.dimGeometry(last, doc.settings.units).text.value));
  check("D shows <style overrides> under TOL", (await openManager()) && (await textOf("[data-testid=ds-list]")).includes("<style overrides>"));
  await clickEl("[data-testid=ds-close]");
  await shot("05-typed");
} catch (err) {
  check("test run completed without a crash", false, err.stack || String(err));
} finally {
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed. Screenshots: ${OUT}`);
  try { ws?.close(); } catch { /* closed */ }
  edge.kill();
  await removeProfile(profile);                // the temp Edge profile goes too (they once filled the disk)
  process.exit(failed ? 1 : 0);
}
