// Mood Design Studio — AutoCAD's Text Style dialog and Layer Properties Manager (headless Edge; real mouse and keys): ST (New,
// Apply, the save-your-changes question, Set Current, right-click Rename, Delete refused, SHX font, Close asks, new text in
// the style); LA as a palette (commands keep working), New Layer and its name, Select Color (index and r,g,b), Select
// Linetype, Lineweight, Ctrl+click rows changed together, one Ctrl+Z, Freeze (refused for the current layer, not current-able),
// search, All Used Layers, Invert, Delete with reasons, Description, F2 rename and the name rules, sort, right-click menu,
// Alt+N, Close.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_dlgs.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9370;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-dlgs");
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
const { aciHex } = await import("../src/studio/io/acad.js");
async function modClickEl(sel, modifiers) {
  const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: "center" }); const q = el.getBoundingClientRect(); return { x: q.x + Math.min(30, q.width / 2), y: q.y + q.height / 2 }; })()`);
  if (!r) return false;
  await mouse("mouseMoved", r.x, r.y, { modifiers }); await sleep(30);
  await mouse("mousePressed", r.x, r.y, { button: "left", clickCount: 1, buttons: 1, modifiers });
  await mouse("mouseReleased", r.x, r.y, { button: "left", clickCount: 1, modifiers }); await sleep(120);
  return true;
}
async function dblEl(sel) {
  const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: "center" }); const q = el.getBoundingClientRect(); return { x: q.x + Math.min(30, q.width / 2), y: q.y + q.height / 2 }; })()`);
  if (!r) return false;
  await dblClick(r.x, r.y); return true;
}
async function rightClickEl(sel) {
  const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: "center" }); const q = el.getBoundingClientRect(); return { x: q.x + Math.min(30, q.width / 2), y: q.y + q.height / 2 }; })()`);
  if (!r) return false;
  await rightClick(r.x, r.y); return true;
}
const menuClick = (sel, label) => evaluate(`(() => { const b = [...document.querySelectorAll('${sel} button')].find((x) => x.textContent.trim() === ${JSON.stringify(label)}); if (!b || b.disabled) return false; b.click(); return true; })()`);
const rowNames = () => evaluate("[...document.querySelectorAll('[data-testid=layer-palette] tbody tr')].map((r) => r.children[1].textContent)");
const layer = (doc, n) => doc.layers.find((l) => l.name === n);
async function typeKeys(t) { await type(t); }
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
  await cmd("LINE", "0,0", "4000,0", "");
  await cmd("Z", "E"); await save();

  // ================================================================ Text Style (ST)
  await cmd("ST");
  check("ST opens AutoCAD's Text Style dialog: current Standard, the list, the AaBb123 preview",
    (await waitFor(`!!${byTestId("ts-list")}`, 3000)) && (await textOf("[data-testid=ts-current]")) === "Standard" && /AaBb123/.test(await textOf("[data-testid=style-preview]")) && /Text Style/.test(await textOf(".mds-modal-head")));
  await shot("01-text-style");
  await clickEl("[data-testid=ts-new]");
  check("New... asks New Text Style with \"style1\"", (await valueOf("ts-new-name")) === "style1");
  await typeInto("ts-new-name", "NOTES");
  await clickEl("[data-testid=ts-new-ok]");
  check("OK: NOTES is in the list and selected, starting from Standard's settings (Arial)", (await exists("ts-item-NOTES")) && (await evaluate(`${byTestId("ts-item-NOTES")}.getAttribute('aria-selected')`)) === "true" && (await valueOf("ts-font")) === "Arial");
  check("Apply is greyed out until something changes", (await evaluate(`${byTestId("ts-apply")}.disabled`)) === true);
  await typeInto("ts-font", "Times New Roman");
  await choose("ts-fstyle", "3"); await sleep(60);
  await typeInto("ts-wf", "0.8");
  await typeInto("ts-height", "150");
  check("a change: Apply opens, Close becomes Cancel", (await evaluate(`${byTestId("ts-apply")}.disabled`)) === false && (await textOf("[data-testid=ts-close]")) === "Cancel");
  await clickEl("[data-testid=ts-apply]"); await saveNow();
  let doc = await docOf();
  const notes = (doc.textStyles || []).find((s) => s.name === "NOTES");
  check("Apply saves NOTES: Times New Roman, Bold Italic, width 0.8, height 150", notes && notes.font === "Times New Roman" && notes.bold && notes.italic && notes.wf === 0.8 && notes.h === 150, JSON.stringify(notes));
  await typeInto("ts-wf", "0.9");
  await clickEl("[data-testid=ts-item-Standard]");
  check("leaving a changed style asks \"Do you want to save your changes?\"", /Do you want to save your changes/.test(await textOf("[data-testid=ts-ask]")));
  await clickEl("[data-testid=ts-ask-no]");
  doc = await docOf();
  check("No: the change is dropped and Standard is selected", (await evaluate(`${byTestId("ts-item-Standard")}.getAttribute('aria-selected')`)) === "true" && (doc.textStyles.find((s) => s.name === "NOTES").wf === 0.8));
  await clickEl("[data-testid=ts-item-NOTES]");
  await clickEl("[data-testid=ts-setcurrent]"); await saveNow();
  doc = await docOf();
  check("Set Current: NOTES is the current text style", doc.settings.textStyle === "NOTES" && (await textOf("[data-testid=ts-current]")) === "NOTES");
  await rightClickEl("[data-testid=ts-item-NOTES]");
  await menuClick("[data-testid=ts-menu]", "Rename"); await sleep(100);
  await evaluate("document.activeElement.select(), true"); await typeKeys("NOTE-TXT"); await key("Enter"); await sleep(150); await saveNow();
  doc = await docOf();
  check("right-click › Rename: NOTE-TXT, and the current setting follows", doc.textStyles.some((s) => s.name === "NOTE-TXT") && doc.settings.textStyle === "NOTE-TXT", JSON.stringify(doc.textStyles.map((s) => s.name)));
  await clickEl("[data-testid=ts-delete]");
  check("Delete the current style: refused, it is in use", /in use/.test(await textOf("[data-testid=ts-error]")), await textOf("[data-testid=ts-error]"));
  await typeInto("ts-font", "romans.shx");
  check("an SHX font: Font Style greyed out (as AutoCAD), shown with a substitute", (await evaluate(`${byTestId("ts-fstyle")}.disabled`)) === true);
  await clickEl("[data-testid=ts-close]");
  check("Close with a change asks to save it", /Do you want to save your changes/.test(await textOf("[data-testid=ts-ask]")));
  await clickEl("[data-testid=ts-ask-yes]"); await sleep(150); await saveNow();
  doc = await docOf();
  const nt = doc.textStyles.find((s) => s.name === "NOTE-TXT");
  check("Yes: saved (font file romans.shx) and the dialog is closed", nt?.file === "romans.shx" && !(await exists("ts-list")), JSON.stringify(nt));
  await focusCanvas();
  await cmd("TEXT", "0,500", "", "0", "Hello"); await cmd(""); await save();
  doc = await docOf();
  const tx = Object.values(doc.entities).find((e) => e.type === "text");
  check("new text is in the current style NOTE-TXT at its height 150", tx?.style === "NOTE-TXT" && tx.h === 150, JSON.stringify(tx && { style: tx.style, h: tx.h }));

  // ================================================================ Layer Properties Manager (LA)
  await focusCanvas();
  await cmd("LA");
  check("LA opens the Layer Properties Manager palette: 15 layers, the status line", (await waitFor(`!!${byTestId("layer-palette")}`, 3000))
    && /All: 15 layers displayed of 15 total layers/.test(await textOf("[data-testid=lp-status]")), await textOf("[data-testid=lp-status]"));
  check("…no dark overlay: the drawing stays usable", !(await evaluate("!!document.querySelector('.mds-modal')")));
  await focusCanvas();
  await cmd("LINE", "0,-500", "4000,-500", ""); await save();
  doc = await docOf();
  check("a command works while the palette is open (LINE drawn)", Object.values(doc.entities).filter((e) => e.type === "line").length === 2 && (await exists("layer-palette")));
  await shot("02-layer-palette");
  await clickEl("[data-testid=lp-new]");
  check("New Layer: Layer1 with its name ready to type", (await valueOf("lp-rename")) === "Layer1");
  await evaluate("document.activeElement.select(), true"); await typeKeys("SITE"); await key("Enter"); await sleep(150); await save();
  doc = await docOf();
  check("…named SITE, a copy of the selected layer 0", !!layer(doc, "SITE") && layer(doc, "SITE").color === layer(doc, "0").color);
  await clickEl("[data-testid=lp-color-SITE]");
  check("Color opens Select Color with AutoCAD's index colours", (await waitFor(`!!${byTestId("aci-1")}`, 2000)) && (await exists("aci-249")) && (await exists("aci-255")));
  await clickEl("[data-testid=aci-1]");
  check("…clicking colour 1 shows red", (await valueOf("color-text")) === "red");
  await shot("03-select-color");
  await clickEl("[data-testid=color-ok]"); await save();
  doc = await docOf();
  check("OK: SITE is red, the column says red", layer(doc, "SITE").color === aciHex(1) && /red/.test(await textOf("[data-testid=lp-color-SITE]")));
  await clickEl("[data-testid=lp-color-SITE]");
  await typeInto("color-text", "200,100,50");
  await clickEl("[data-testid=color-ok]"); await save();
  doc = await docOf();
  check("a true colour typed as 200,100,50", layer(doc, "SITE").color === "#c86432" && /200,100,50/.test(await textOf("[data-testid=lp-color-SITE]")));
  await clickEl("[data-testid=lp-lt-SITE]");
  await clickEl("[data-testid=lt-dashed]"); await clickEl("[data-testid=lt-ok]");
  await clickEl("[data-testid=lp-lw-SITE]");
  await clickEl('[data-testid="lw-0.5"]');
  check("Lineweight shows Original 0.25 mm, New 0.50 mm", (await textOf("[data-testid=lw-new]")) === "0.50 mm");
  await clickEl("[data-testid=lw-ok]"); await save();
  doc = await docOf();
  check("Select Linetype (Dashed) and Lineweight (0.50 mm) set SITE", layer(doc, "SITE").linetype === "dashed" && layer(doc, "SITE").lineweight === 0.5);
  // several rows: click WALL, Ctrl+click DOOR; one click on DOOR's bulb turns both off
  await modClickEl("[data-testid=lp-row-WALL]", 0);
  await modClickEl("[data-testid=lp-row-DOOR]", 2);
  await clickEl("[data-testid=lp-on-DOOR]"); await save();
  doc = await docOf();
  check("Ctrl+click two rows; one bulb click turns both off", layer(doc, "WALL").visible === false && layer(doc, "DOOR").visible === false);
  await focusCanvas(); await key("z", { modifiers: 2 }); await sleep(150); await save();
  doc = await docOf();
  check("one Ctrl+Z turns both on again", layer(doc, "WALL").visible !== false && layer(doc, "DOOR").visible !== false);
  await modClickEl("[data-testid=lp-row-FURNITURE]", 0);
  await clickEl("[data-testid=lp-freeze-FURNITURE]"); await save();
  doc = await docOf();
  check("Freeze FURNITURE: frozen (❄), still on", layer(doc, "FURNITURE").frozen === true && layer(doc, "FURNITURE").visible !== false && /❄/.test(await textOf("[data-testid=lp-freeze-FURNITURE]")));
  await clickEl("[data-testid=lp-current]");
  check("Set Current on a frozen layer is refused with AutoCAD's reason", /frozen layer current/.test(await textOf("[data-testid=lp-msg]")), await textOf("[data-testid=lp-msg]"));
  await modClickEl("[data-testid=lp-row-0]", 0);
  await clickEl("[data-testid=lp-freeze-0]");
  check("Freezing the current layer is refused", /current layer cannot be frozen/.test(await textOf("[data-testid=lp-msg]")), await textOf("[data-testid=lp-msg]"));
  check("the ribbon's layer list shows FURNITURE frozen and not choosable", await evaluate("[...document.querySelectorAll('.mds-layerbox option')].some((o) => o.textContent.includes('❄') && o.textContent.includes('FURNITURE') && o.disabled)"));
  await typeInto("lp-search", "wa");
  check("Search \"wa\": only WALL; status 1 of 16", JSON.stringify(await rowNames()) === JSON.stringify(["WALL"]) && /1 layer displayed of 16 total layers/.test(await textOf("[data-testid=lp-status]")), JSON.stringify(await rowNames()));
  await typeInto("lp-search", "");
  await clickEl("[data-testid=lp-filter-used]");
  check("All Used Layers: 0 (current, with the lines) and NOTE text's layer only", JSON.stringify(await rowNames()) === JSON.stringify(["0"]) && /All Used Layers: 1 layer/.test(await textOf("[data-testid=lp-status]")), JSON.stringify(await rowNames()));
  await clickEl("[data-testid=lp-invert]");
  check("Invert filter: the 15 unused", (await rowNames()).length === 15);
  await clickEl("[data-testid=lp-invert]");
  await clickEl("[data-testid=lp-filter-all]");
  // Delete: DOOR and 0 selected; DOOR goes, 0 stays with the reason
  await modClickEl("[data-testid=lp-row-DOOR]", 0);
  await modClickEl("[data-testid=lp-row-0]", 2);
  await clickEl("[data-testid=lp-delete]"); await save();
  doc = await docOf();
  check("Delete Layer: DOOR deleted, 0 kept (\"layer 0 cannot be deleted\")", !layer(doc, "DOOR") && !!layer(doc, "0") && /layer 0 cannot be deleted/.test(await textOf("[data-testid=lp-msg]")), await textOf("[data-testid=lp-msg]"));
  // description and rename by double-click / F2
  await dblEl('[data-testid="lp-row-SITE"] td.ds');
  await typeKeys("Site boundary"); await key("Enter"); await sleep(150); await save();
  doc = await docOf();
  check("double-click Description: typed and kept", layer(doc, "SITE").desc === "Site boundary", JSON.stringify(layer(doc, "SITE")));
  await modClickEl("[data-testid=lp-row-SITE]", 0);
  await evaluate(`${byTestId("lp-list")}.focus(), true`);
  await key("F2");
  await evaluate("document.activeElement.select(), true"); await typeKeys("SITE-PLAN"); await key("Enter"); await sleep(150); await save();
  doc = await docOf();
  check("F2 renames: SITE-PLAN", !!layer(doc, "SITE-PLAN") && !layer(doc, "SITE"));
  await modClickEl("[data-testid=lp-row-SITE-PLAN]", 0);
  await evaluate(`${byTestId("lp-list")}.focus(), true`);
  await key("F2"); await evaluate("document.activeElement.select(), true"); await typeKeys("a/b"); await key("Enter"); await sleep(150);
  check("a name with / is refused with AutoCAD's rule", /cannot contain/.test(await textOf("[data-testid=lp-msg]")));
  // sort and the right-click menu
  await clickEl("[data-testid=lp-sort-name]");
  check("click Name: sorted Z to A", (await rowNames())[0] === "WINDOW", (await rowNames())[0]);
  await clickEl("[data-testid=lp-sort-name]");
  await rightClickEl("[data-testid=lp-row-WALL]");
  check("right-click: AutoCAD's menu (Set current, New Layer, Rename Layer, Delete Layer, Change Description, Select All …)",
    /Set current[\s\S]*New Layer[\s\S]*Rename Layer[\s\S]*Delete Layer[\s\S]*Change Description[\s\S]*Select all but Current[\s\S]*Invert Selection/.test(await textOf("[data-testid=lp-menu]")));
  await menuClick("[data-testid=lp-menu]", "Set current"); await sleep(100); await save();
  doc = await docOf();
  check("…Set current: WALL; the palette and the ribbon say so", layer(doc, "WALL").id === doc.currentLayer && (await textOf("[data-testid=lp-curname]")) === "WALL");
  await focusCanvas();
  await cmd("CIRCLE", "2000,1500", "300"); await save();
  doc = await docOf();
  const c = Object.values(doc.entities).find((e) => e.type === "circle");
  check("drawing on: the circle goes on WALL", c?.layer === layer(doc, "WALL").id);
  await evaluate(`${byTestId("lp-list")}.focus(), true`);
  await key("n", { modifiers: 1 }); await sleep(150);
  check("Alt+N: a new layer, its name ready to type", (await valueOf("lp-rename")) === "Layer1");
  await key("Escape"); await sleep(80);
  await shot("04-layer-palette-after");
  await clickEl("[data-testid=lp-close]");
  check("the palette closes", !(await exists("layer-palette")));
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
