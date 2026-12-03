// Mood Design Studio — Phase 7f (headless Edge; real mouse and keys): wiring. Interior › Wiring; a switch, three downlights and a
// fan in the ceiling plan; Wire from the ribbon on circuit C1, clicks a little off each symbol join it, the preview; a light dragged by
// its grip (its wires follow), Ctrl+Z; a load set in Properties; a wire's Properties (circuit, from, to, length; Shape › Straight);
// Circuits listed; the circuit schedule, following a new wire.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_wiring.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9377;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-wiring");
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
const segment = (r, d) => r * r * Math.acos(d / r) - d * Math.sqrt(r * r - d * d);
const bulgeOf = (w) => w?.bulge || 0;
/** Page point of a drawing point, after zoom extents of the box (minX, minY, maxX, maxY): it fills 84 % of the view, centred. */
async function viewOf(b) {
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const scale = Math.min((rect.w * 0.84) / (b.maxX - b.minX), (rect.h * 0.84) / (b.maxY - b.minY));
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  return (x, y) => ({ x: rect.x + rect.w / 2 + (x - cx) * scale, y: rect.y + rect.h / 2 - (y - cy) * scale });
}
const polarPt = (r, deg, c = { x: 0, y: 0 }) => ({ x: c.x + r * Math.cos((deg * Math.PI) / 180), y: c.y + r * Math.sin((deg * Math.PI) / 180) });
/** Dark pixels in a box of the base canvas around a page point (hatch lines). */
const darkCount = (p, rx = 12, ry = 6) => evaluate(`(() => { const c = document.querySelector('.mds-canvaswrap canvas'); const q = c.getBoundingClientRect(); const k = c.width / q.width; const d = c.getContext('2d').getImageData(Math.round((${p.x} - q.left) * k) - ${rx}, Math.round((${p.y} - q.top) * k) - ${ry}, ${2 * rx + 1}, ${2 * ry + 1}).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 600) n++; return n; })()`);
const modalText = () => evaluate("document.querySelector('.mds-modal')?.innerText || ''");

const inkNear = (p, r = 2) => evaluate(`(() => { const c = document.querySelector('.mds-canvaswrap canvas'); const q = c.getBoundingClientRect(); if (${p.x} < q.left || ${p.x} > q.right || ${p.y} < q.top || ${p.y} > q.bottom) throw new Error('point off the canvas: ${Math.round(p.x)}, ${Math.round(p.y)}'); const k = c.width / q.width; const d = c.getContext('2d').getImageData(Math.round((${p.x} - q.left) * k) - ${r}, Math.round((${p.y} - q.top) * k) - ${r}, ${2 * r + 1}, ${2 * r + 1}).data; let m = 999; for (let i = 0; i < d.length; i += 4) m = Math.min(m, d[i] + d[i + 1] + d[i + 2]); return m; })()`);
/** Some ink within a pixel or two (coloured lines: FURNITURE purple, ELECTRICAL yellow). */
const seen = async (p, r = 2) => (await inkNear(p, r)) < 690;
const blank = async (p, r = 2) => (await inkNear(p, r)) > 735;
const blockOf = (doc, e) => doc.blocks[e.block];
const near = (a, b, eps) => Math.abs(a - b) <= eps;


const wires = async () => byType("wire");
const insAt = (list, x, y) => list.find((e) => Math.abs(e.p.x - x) < 1e-6 && Math.abs(e.p.y - y) < 1e-6);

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
  await cmd("GRID", "OFF");

  // 1 the Interior tab's Wiring group
  await tab("Interior"); await sleep(100);
  const labels = await evaluate("[...document.querySelectorAll('.mds-rbody .mds-tool')].map((b) => b.textContent.trim() || b.title)");
  check("Interior › Wiring has Wire, Circuits and Circuit schedule, and the tab fits",
    ["Wire", "Circuits", "Circuit schedule"].every((x) => labels.some((l) => l.startsWith(x))) && await ribbonFits(), JSON.stringify(labels));

  // 2 the ceiling plan: a switch at 0,0, downlights at 1000,1000 / 2000,1000 / 3000,1000, a ceiling fan at 2000,3000; a frame for the view
  await cmd("RCP", "C");
  await cmd("SYMBOL", "Switch (one way)", "S", "250", "0,0", "");
  await cmd("SYMBOL", "Downlight", "S", "250", "1000,1000", "2000,1000", "3000,1000", "");
  await cmd("SYMBOL", "Ceiling fan", "S", "1200", "2000,3000", "");
  await cmd("RECTANG", "-1000,-1500", "9000,4500");
  await cmd("Z", "E");
  const S = await viewOf({ minX: -1000, minY: -1500, maxX: 9000, maxY: 4500 });
  await save();

  // 3 Wire from the ribbon; Circuit C1; clicks a little off each symbol's centre join it
  await tool("Wire"); await sleep(200);
  check("Wire asks where to start", /Start at a switch, light or point/.test(await prompt()), await prompt());
  await cmd("C", "C1");
  await click(S(40, 30).x, S(40, 30).y); await sleep(150);
  check("a click on the switch: the wiring starts from it", /From Switch \(one way\) 250/.test(await hist()), await lastLines(2));
  await mouse("mouseMoved", S(1000, 1000).x, S(1000, 1000).y); await sleep(150);
  // the arc's middle: (500, 500) + 0.3 × 707.1 = 212.1 to the right of the way (south-east): 650, 350
  check("the wire is previewed as it goes (the arc's middle at 650, 350)", await overlayDark(S(650, 350), 6));
  for (const [x, y] of [[1050, 1020], [2040, 960], [2970, 1040], [2080, 3000]]) { await click(S(x, y).x, S(x, y).y); await sleep(150); }
  await key("Enter"); await sleep(150); await save();
  let ws1 = await wires(), ins = await byType("insert");
  const ids = [insAt(ins, 0, 0), insAt(ins, 1000, 1000), insAt(ins, 2000, 1000), insAt(ins, 3000, 1000), insAt(ins, 2000, 3000)].map((e) => e?.id);
  check("four wires on C1, each joined to the symbols at both ends, their ends on the symbols' centres",
    ws1.length === 4 && ws1.every((w, i) => w.circuit === "C1" && w.from === ids[i] && w.to === ids[i + 1] && w.bulge === 0.3) && near(ws1[3].b.x, 2000, 1e-9) && near(ws1[3].b.y, 3000, 1e-9), JSON.stringify(ws1.map((w) => [w.a, w.b])));
  check("drawn: the arc's middle between the first two lights at 1500, 850", await seen(S(1500, 850), 6));
  await shot("01-wired");

  // 4 a light dragged by its grip: its wires follow; Ctrl+Z
  await focusCanvas();
  await click(S(2000 + 125, 1000).x, S(2000 + 125, 1000).y); await sleep(150);
  check("a click on the middle downlight selects it: Load 12 W, circuit C1", (await valueOf("pr-sym-load")) === "12" && (await textOf('[data-testid="pr-sym-circuit"]')) === "C1",
    `${await valueOf("pr-sym-load")} / ${await textOf('[data-testid="pr-sym-circuit"]')}`);
  await drag(S(2000, 1000), S(2000, 1600)); await sleep(150); await save();
  ins = await byType("insert"); ws1 = await wires();
  const moved = ins.find((e) => e.id === ids[2]);
  check("the light dragged up: both its wires end on it", moved.p.y > 1500 && near(ws1[1].b.x, moved.p.x, 1e-9) && near(ws1[1].b.y, moved.p.y, 1e-9) && near(ws1[2].a.y, moved.p.y, 1e-9), JSON.stringify(moved.p));
  await undo();
  ws1 = await wires();
  check("Ctrl+Z: the light and its wires back", near(ws1[1].b.y, 1000, 1e-9) && near(ws1[2].a.y, 1000, 1e-9));

  // 5 the load in Properties
  await focusCanvas();
  await click(S(3000 + 125, 1000).x, S(3000 + 125, 1000).y); await sleep(150);
  await typeInto("pr-sym-load", "60"); await sleep(150); await save();
  check("the third downlight's load set to 60 W", (await byType("insert")).find((e) => e.id === ids[3]).load === 60);

  // 6 a wire in Properties: circuit, shape, from, to
  await focusCanvas();
  await click(S(1500, 850).x, S(1500, 850).y); await sleep(150);
  check("a click on a wire: Properties shows its circuit, the lights it joins and its length (1058.96)",
    (await valueOf("pr-wire-circuit")) === "C1" && (await textOf('[data-testid="pr-wire-from"]')) === "Downlight 250" && (await textOf('[data-testid="pr-wire-to"]')) === "Downlight 250"
    && /1058\.96/.test(await textOf('[data-testid="pr-wire-length"]')), await textOf('[data-testid="pr-wire-length"]'));
  await choose("pr-wire-shape", "straight"); await sleep(150); await save();
  check("Shape › Straight: the wire is a straight line (nothing at 1500, 850, a line at 1500, 1000)",
    (await wires())[1].bulge === 0 && (await blank(S(1500, 850), 2)) && (await seen(S(1500, 1000), 6)));
  await undo();
  check("Ctrl+Z: an arc again", (await wires())[1].bulge === 0.3);

  // 7 Circuits (listed) and the circuit schedule
  await focusCanvas();
  await tab("Interior"); await sleep(100);
  await tool("Circuits"); await sleep(200);
  // 2 × 12 + 60 + 75 = 159 W; wiring (√2 + 1 + 1 + √5) × 1000 × 1.058961 = 5983.42 mm
  check("Circuits lists C1: 3 lights, 1 fan, 159 W, wiring 5983.42 mm", /C1: 3 lights, 1 fan, 0 sockets, 0 power points; 159 W; wiring 5983\.42 mm\./.test(await hist()), await lastLines(2));
  await key("Enter"); await sleep(100);
  await tool("Circuit schedule"); await sleep(200);
  await click(S(5000, 3500).x, S(5000, 3500).y); await sleep(250); await save();
  const tb = (await byType("table")).find((t) => t.schedule?.kind === "circuits");
  check("Circuit schedule: C1 3 lights, 1 fan, 159 W, 5.98 m", tb && tb.cells[2].join("|") === "C1|3|1|0|0|159 W|5.98 m|", JSON.stringify(tb?.cells));
  // more wiring on C1 from the fan back to the switch: the schedule follows (√(2000² + 3000²) = 3605.55 straight → 9.59 m in all)
  await focusCanvas();
  await cmd("WIRE", "S", "2000,3000", "0,0", "", "WIRE", "A", "");
  await save();
  const tb2 = (await byType("table")).find((t) => t.schedule?.kind === "circuits");
  check("a straight wire back to the switch: the schedule's wiring 5983.42 + 3605.55 = 9588.97 → 9.59 m", tb2.cells[2][6] === "9.59 m", JSON.stringify(tb2.cells[2]));
  await shot("02-circuits");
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
