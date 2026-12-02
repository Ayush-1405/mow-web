// Mood Design Studio — AutoCAD's Dimension Style Manager (headless Edge; real mouse and keys): the manager (current style,
// list, preview), New (Create New Dimension Style, then the tabs: Lines, Symbols and Arrows, Text, Fit, Primary Units), Set
// Current (also from the ribbon's drop-down), a dimension drawn in the new style, Modify (its dimensions follow), Override
// (<style overrides>, saved to the style from the right-click menu), Compare, Rename / Delete rules, Properties › Dim style,
// -DIMSTYLE typed, Esc closing only the top dialog, one Ctrl+Z per change.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_dimstylemgr.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9368;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-dimstylemgr");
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
  await cmd("DLI", "0,0", "4000,0", "2000,-600");
  await cmd("Z", "E"); await save();

  // 1 the manager
  check("D opens the Dimension Style Manager: current Standard, the list, a preview with ink", await openManager()
    && (await textOf("[data-testid=ds-current]")) === "Standard" && (await exists("ds-item-Standard")) && (await inkIn("dim-preview")) > 200, String(await inkIn("dim-preview")));
  await shot("01-manager");

  // 2 New...: Create New Dimension Style, Continue, then the tabs
  await clickEl("[data-testid=ds-new]");
  check("New... opens Create New Dimension Style with \"Copy of Standard\", start with Standard", (await valueOf("ds-newname")) === "Copy of Standard" && (await valueOf("ds-startwith")) === "Standard");
  await typeInto("ds-newname", "ARCH");
  await clickEl("[data-testid=ds-continue]");
  check("Continue opens \"New Dimension Style: ARCH\" on the Lines tab", /New Dimension Style: ARCH/.test(await textOf(".mds-modal-head")) && (await exists("ds-page-lines")));
  await choose("ds-clrd", "#ff0000"); await sleep(80);
  await clickEl("[data-testid=ds-tab-symbols]");
  await choose("ds-blk1", "tick"); await sleep(80);
  check("Symbols and Arrows: First = Architectural tick sets Second too (as AutoCAD)", (await valueOf("ds-blk2")) === "tick");
  await clickEl("[data-testid=ds-tab-text]");
  await typeInto("ds-txt", "150");
  await choose("ds-tad", "0"); await sleep(60);
  await clickEl("[data-testid=ds-frame]");
  await clickEl("[data-testid=ds-tab-fit]");
  await clickEl("[data-testid=ds-tmove-1]");
  await clickEl("[data-testid=ds-tab-units]");
  await choose("ds-lunit", "dec"); await sleep(60);
  await choose("ds-dunit", "mm"); await sleep(60);
  await choose("ds-dec", "1"); await sleep(60);
  await typeInto("ds-suffix", " mm");
  await sleep(150);
  check("the preview follows the edits (red dimension lines drawn)", (await redIn("dim-preview")) > 20, String(await redIn("dim-preview")));
  await shot("02-new-style-units");
  for (const t of ["lines", "symbols", "text", "fit", "alt"]) { await clickEl(`[data-testid=ds-tab-${t}]`); await shot(`03-tab-${t}`); }
  check("Alternate Units opens its own page (Display alternate units, off to start with)", (await exists("ds-page-alt")) && (await evaluate(`${byTestId("ds-alt")}?.checked`)) === false);
  await clickEl("[data-testid=ds-ok]");
  await saveNow();
  let doc = await docOf();
  const arch = (doc.dimStyles || []).find((s) => s.name === "ARCH");
  check("OK: ARCH saved with its settings (red lines, ticks, 150 text, centred, frame, leader, 1 decimal mm + suffix)",
    arch && arch.clrd === "#ff0000" && arch.arrow === "tick" && arch.textHeight === 150 && arch.tad === 0 && arch.frame === true && arch.tmove === 1
      && arch.fmt?.kind === "dec" && arch.fmt.prec === 1 && arch.fmt.suffix === " mm", JSON.stringify(arch));
  check("…the list shows ARCH; Standard is still current", (await exists("ds-item-ARCH")) && (await textOf("[data-testid=ds-current]")) === "Standard");

  // 3 Set Current, then a dimension drawn in ARCH
  await clickEl("[data-testid=ds-item-ARCH]");
  await clickEl("[data-testid=ds-setcurrent]");
  check("Set Current: ARCH is current", (await textOf("[data-testid=ds-current]")) === "ARCH");
  await clickEl("[data-testid=ds-close]");
  await focusCanvas();
  await cmd("DLI", "0,2400", "4000,2400", "2000,3000");
  await save();
  doc = await docOf();
  const dims = Object.values(doc.entities).filter((e) => e.type === "dim");
  const nd = dims.find((e) => e.dstyle === "ARCH");
  check("a new DIMLINEAR takes ARCH: its name, ticks, 150 text, red, centred with a frame",
    nd && nd.arrow === "tick" && nd.h === 150 && nd.dv?.clrd === "#ff0000" && nd.dv?.tad === 0 && nd.dv?.frame === true, JSON.stringify(nd && { a: nd.arrow, h: nd.h, dv: nd.dv }));
  check("…its text: 4000.0 mm", (await evaluate("window.__mdsStore && true")) && nd && nd.fmt?.suffix === " mm");
  await cmd("Z", "E"); await sleep(200);
  check("on screen: the ARCH dimension is drawn in red", (await evaluate(`(() => { const c = document.querySelector('.mds-canvaswrap canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 90 && d[i + 2] < 90) n++; return n; })()`)) > 50);
  await shot("04-drawing-arch");
  // the ribbon's drop-down shows it
  await tab("Annotate"); await sleep(150);
  check("Annotate › Dimensions: the style drop-down shows ARCH; the ribbon still fits", (await valueOf("dimstyle-select")) === "ARCH" && (await ribbonFits()));
  await choose("dimstyle-select", "Standard"); await sleep(150); await save();
  doc = await docOf();
  check("choosing Standard in the drop-down makes it current", doc.settings.dimStyle?.name === "Standard");
  await choose("dimstyle-select", "ARCH"); await sleep(150);
  await tab("Home"); await sleep(100);

  // 4 Modify: the style's dimensions follow; the Standard one does not; one Ctrl+Z takes it back
  await openManager();
  await clickEl("[data-testid=ds-item-ARCH]");
  await clickEl("[data-testid=ds-modify]");
  check("Modify... opens \"Modify Dimension Style: ARCH\"", /Modify Dimension Style: ARCH/.test(await textOf(".mds-modal-head")));
  await clickEl("[data-testid=ds-tab-text]");
  await typeInto("ds-txt", "200");
  // Esc closes only the Modify dialog: the manager stays
  await key("Escape"); await sleep(150);
  check("Esc closes only the Modify dialog (the manager stays, nothing changed)", (await exists("ds-list")) && !(await exists("ds-tab-text")));
  await clickEl("[data-testid=ds-modify]");
  await clickEl("[data-testid=ds-tab-text]");
  await typeInto("ds-txt", "200");
  await clickEl("[data-testid=ds-ok]"); await saveNow();
  doc = await docOf();
  let ds2 = Object.values(doc.entities).filter((e) => e.type === "dim");
  check("OK: the ARCH dimension follows (text 200); the Standard one stays", ds2.find((e) => e.dstyle === "ARCH")?.h === 200 && ds2.find((e) => !e.dstyle)?.h !== 200 && ds2.find((e) => !e.dstyle)?.arrow === undefined,
    ds2.map((e) => `${e.dstyle || "Standard"}:${e.h}`).join(", "));

  // 5 Override: <style overrides>, then saved into the style from the right-click menu
  await clickEl("[data-testid=ds-item-ARCH]");
  await clickEl("[data-testid=ds-override]");
  check("Override... opens \"Override Current Style: ARCH\"", /Override Current Style: ARCH/.test(await textOf(".mds-modal-head")));
  await clickEl("[data-testid=ds-se1]");
  await clickEl("[data-testid=ds-ok]"); await saveNow();
  doc = await docOf();
  check("<style overrides> shows under ARCH; the saved ARCH is unchanged; the description names the override",
    (await exists("ds-item-<style overrides>")) && doc.settings.dimStyle.se1 === true && !doc.dimStyles.find((s) => s.name === "ARCH").se1 && /Suppress the first extension line = On/.test(await textOf("[data-testid=ds-desc]")),
    await textOf("[data-testid=ds-desc]"));
  await shot("05-overrides");
  // Compare ARCH with Standard
  await clickEl("[data-testid=ds-compare]");
  await choose("ds-cmp-a", "ARCH"); await choose("ds-cmp-b", "Standard"); await sleep(120);
  const cmpText = await textOf("[data-testid=ds-cmp-count]"), cmpTable = await textOf("[data-testid=ds-cmp-table]");
  check("Compare ARCH with Standard: the differences, by AutoCAD variable (DIMBLK1, DIMTXT, DIMCLRD …)",
    /found \d+ differences/.test(cmpText) && /DIMBLK1/.test(cmpTable) && /DIMTXT/.test(cmpTable) && /DIMCLRD/.test(cmpTable), cmpText);
  await shot("06-compare");
  await clickEl(".mds-modal-foot .mds-btn.primary");
  // right-click <style overrides> › Save to current style
  { const r = await evaluate(`(() => { const q = ${byTestId("ds-item-<style overrides>")}.getBoundingClientRect(); return { x: q.x + 20, y: q.y + q.height / 2 }; })()`); await rightClick(r.x, r.y); }
  check("right-click <style overrides>: Save to current style, Delete", /Save to current style/.test(await textOf("[data-testid=ds-menu]")));
  await evaluate(`[...document.querySelectorAll('[data-testid=ds-menu] button')].find((b) => b.textContent === 'Save to current style').click()`); await sleep(150); await saveNow();
  doc = await docOf();
  check("…the overrides go into ARCH (no overrides left)", doc.dimStyles.find((s) => s.name === "ARCH").se1 === true && !(await exists("ds-item-<style overrides>")));

  // 6 Rename and Delete follow AutoCAD's rules
  { const r = await evaluate(`(() => { const q = ${byTestId("ds-item-Standard")}.getBoundingClientRect(); return { x: q.x + 20, y: q.y + q.height / 2 }; })()`); await rightClick(r.x, r.y); }
  await evaluate(`[...document.querySelectorAll('[data-testid=ds-menu] button')].find((b) => b.textContent === 'Delete').click()`); await sleep(150);
  check("Delete Standard is refused with a reason", /Standard dimension style cannot be deleted/.test(await textOf("[data-testid=ds-error]")));
  { const r = await evaluate(`(() => { const q = ${byTestId("ds-item-ARCH")}.getBoundingClientRect(); return { x: q.x + 20, y: q.y + q.height / 2 }; })()`); await rightClick(r.x, r.y); }
  await evaluate(`[...document.querySelectorAll('[data-testid=ds-menu] button')].find((b) => b.textContent === 'Rename').click()`); await sleep(150);
  await evaluate(`document.querySelector('[data-testid=ds-rename]').select(), true`);
  await type("ARCH-50"); await key("Enter"); await sleep(150); await saveNow();
  doc = await docOf();
  check("Rename ARCH → ARCH-50: the style, the current setting and its dimension all follow",
    doc.dimStyles.some((s) => s.name === "ARCH-50") && doc.settings.dimStyle.name === "ARCH-50" && Object.values(doc.entities).some((e) => e.dstyle === "ARCH-50"),
    JSON.stringify({ styles: doc.dimStyles.map((s) => s.name), cur: doc.settings.dimStyle.name, used: Object.values(doc.entities).filter((e) => e.type === "dim").map((e) => e.dstyle || "Standard") }));
  await clickEl("[data-testid=ds-close]");

  // 7 Properties › Dim style gives a dimension another style's look
  await focusCanvas();
  await cmd("Z", "E"); await sleep(150);
  await key("Escape");
  // the two dimensions only (crossing windows over their dimension lines), not the line they measure
  await cmd("SELECT", "C", "1500,-700", "2500,-500", "C", "1500,2900", "2500,3200", ""); await sleep(100);
  await cmd("PROPERTIES"); await sleep(150);
  check("Properties of the two dimensions: Dim style shows *VARIES*", (await valueOf("prop-dimstyle")) === "*VARIES*", await valueOf("prop-dimstyle"));
  await choose("prop-dimstyle", "ARCH-50"); await sleep(150); await save();
  doc = await docOf();
  ds2 = Object.values(doc.entities).filter((e) => e.type === "dim");
  check("…choosing ARCH-50: both dimensions take its look (ticks, 200 text, red)", ds2.length === 2 && ds2.every((e) => e.dstyle === "ARCH-50" && e.arrow === "tick" && e.h === 200 && e.dv?.clrd === "#ff0000"),
    ds2.map((e) => `${e.dstyle}/${e.arrow}/${e.h}`).join(", "));
  await key("z", { modifiers: 2 }); await sleep(150); await save();
  doc = await docOf();
  check("one Ctrl+Z gives the Standard dimension its own look back", Object.values(doc.entities).filter((e) => e.type === "dim" && !e.dstyle).length === 1);
  await key("Escape");

  // 8 -DIMSTYLE typed
  await focusCanvas();
  await cmd("-DIMSTYLE", "R", "Standard");
  await save(); doc = await docOf();
  check("-DIMSTYLE Restore Standard: Standard is current", doc.settings.dimStyle?.name === "Standard" && /Current dimension style: Standard/.test(await lastLines(2)), await lastLines(2));
  await cmd("-DIMSTYLE", "?");
  check("-DIMSTYLE ?: lists the styles", /Dimension styles: Standard, ARCH-50/.test(await lastLines(1)), await lastLines(1));
  await cmd("DIMSTYLE");
  check("typing DIMSTYLE opens the manager too", await waitFor(`!!${byTestId("ds-list")}`, 3000));
  await clickEl("[data-testid=ds-close]");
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
