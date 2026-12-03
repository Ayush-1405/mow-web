// Mood Design Studio — Phase 8 prototype (headless Edge with software WebGL; real mouse and keys): the 3D view. 3D view on the
// 3D Modeling and View tabs; two rooms with a door, a window, a floor and a ceiling; the 3D view built from them (sizes equal to
// the plan's, measured times printed); drawn; orbited by a drag; Ceilings; Ctrl+Z / Ctrl+Y while open; closed, a door added in
// 2D, opened again; Zoom to fit; (8a) a bed, a downlight and a switch in 3D in their colours, Furniture and fittings off.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_3d.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9378;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-3d");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 1000;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mds-edge-"));
const edge = spawn(EDGE, ["--headless=new", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",   // WebGL in software (the 3D view)
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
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


const stats3d = () => evaluate("window.__mds3d ? JSON.parse(JSON.stringify(window.__mds3d)) : null");
/** The 3D canvas's pixels: how many differ from the background, and a signature that changes when the picture does. */
const glLook = () => evaluate(`(() => {
  const c = document.querySelector('[data-testid=v3d-canvas]'); if (!c) return null;
  const gl = c.getContext('webgl2') || c.getContext('webgl'); if (!gl) return null;
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let n = 0, sig = 0;
  for (let i = 0; i < px.length; i += 4) { if (Math.abs(px[i] - 242) + Math.abs(px[i + 1] - 242) + Math.abs(px[i + 2] - 239) > 30) { n++; sig = (sig + (i / 4) * 31 + px[i]) % 1000000007; } }
  return { frac: n / (w * h), sig, w, h };
})()`);
const canvasRect = () => evaluate("(() => { const r = document.querySelector('[data-testid=v3d-canvas]').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()");
const sumVol = (s, t) => s.parts.filter((p) => p.type === t).reduce((a, p) => a + p.volume, 0);
const WALL_PLAN = 6230 * 4230 - 5770 * 3770 + 230 * 3770;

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

  // 1 the ribbon: 3D Modeling › 3D view, View › 3D view
  const labels = () => evaluate("[...document.querySelectorAll('.mds-rbody .mds-tool')].map((b) => b.textContent.trim() || b.title)");
  await tab("View"); await sleep(100);
  const viewOk = (await labels()).some((l) => l.startsWith("3D view")) && await ribbonFits();
  await tab("3D Modeling"); await sleep(100);
  check("3D view is on the 3D Modeling and View tabs, and both fit", viewOk && (await labels()).some((l) => l.startsWith("3D view")) && await ribbonFits());

  // 2 two rooms (230 walls 3000 high), a door 900 × 2100, a window 1200 × 1200 at sill 900, a floor and a ceiling in LIVING
  await cmd("WALL", "J", "C", "W", "230", "H", "3000", "0,0", "6000,0", "6000,4000", "0,4000", "C");
  await cmd("WALL", "3000,0", "3000,4000", "");
  await cmd("DOOR", "W", "900", "H", "2100", "S", "SI", "1500,0", "", "");
  await cmd("WINDOW", "W", "1200", "H", "1200", "SI", "900", "S", "CA", "4500,4000", "");
  await cmd("ROOM", "LIVING", "1500,2000");
  await cmd("FLOOR", "F", "Vitrified tile 600 × 600", "O", "0", "1500,2000", "");
  await cmd("CEILING", "1500,2000", "");
  await save();

  // 3 the 3D view from the ribbon: the kernel loads, the model is built
  const t0 = Date.now();
  await tool("3D view");
  const built = await waitFor("!!window.__mds3d", 30000);
  const firstMs = Date.now() - t0;
  let s = await stats3d();
  check("3D view opens and builds the model: 5 walls, 2 openings, 1 floor, no ceiling (ceilings off)", built && s.stats.walls === 5 && s.stats.openings === 2 && s.stats.floors === 1 && s.stats.ceilings === 0, JSON.stringify(s?.stats));
  console.log(`# first open (kernel download + set-up + build): ${firstMs} ms; build ${s?.stats.ms} ms; ${s?.stats.triangles} triangles`);
  check("its sizes are the plan's: walls 15,635,400,000 mm³ (plan area × 3000 less the door and window), floor from −50 to 0",
    Math.abs(sumVol(s, "wall") - (WALL_PLAN * 3000 - 900 * 230 * 2100 - 1200 * 230 * 1200)) < 1 && s.parts.some((p) => p.type === "floor" && Math.abs(p.bbox.min[2] + 50) < 1e-6 && Math.abs(p.bbox.max[2]) < 1e-6));
  check("the information line says what was built", /5 walls, 2 openings, 1 floors, 0 ceilings/.test(await textOf('[data-testid="v3d-info"]')), await textOf('[data-testid="v3d-info"]'));
  await sleep(300);
  let look = await glLook();
  check("the model is drawn (WebGL): more than 3 % of the picture is not background", look && look.frac > 0.03, JSON.stringify(look));
  await shot("01-3d");

  // 4 orbit with the mouse: the picture changes
  const R0 = await canvasRect();
  await drag({ x: R0.x + R0.w * 0.5, y: R0.y + R0.h * 0.5 }, { x: R0.x + R0.w * 0.65, y: R0.y + R0.h * 0.45 }); await sleep(200);
  const look2 = await glLook();
  check("a drag orbits the view: the picture changes", look2 && look2.sig !== look.sig && look2.frac > 0.03);
  await shot("02-orbited");

  // 5 Ceilings on: the ceiling is built
  await clickEl('[data-testid="v3d-ceilings"]'); await sleep(200);
  await waitFor("window.__mds3d && window.__mds3d.stats.ceilings === 1", 5000);
  s = await stats3d();
  check("Ceilings ticked: the gypsum ceiling at 2700 … 2712.5 is built", s.stats.ceilings === 1 && s.parts.some((p) => p.type === "ceiling" && Math.abs(p.bbox.min[2] - 2700) < 1e-6 && Math.abs(p.bbox.max[2] - 2712.5) < 1e-6));

  // 6 it follows the drawing while open: Ctrl+Z takes the last edit (the ceiling) away, Ctrl+Y puts it back
  await key("z", { modifiers: 2 }); await sleep(400);
  const undone = (await stats3d()).stats.ceilings;
  await key("y", { modifiers: 2 }); await sleep(400);
  const redone = (await stats3d()).stats.ceilings;
  check("Ctrl+Z / Ctrl+Y while the 3D view is open: the ceiling goes and comes back in 3D", undone === 0 && redone === 1, `after Ctrl+Z ${undone}, after Ctrl+Y ${redone}`);
  await clickEl('[data-testid="v3d-ceilings"]'); await sleep(200);

  // 7 closed; another door drawn in the plan; opened again: three openings, the wall 900 × 230 × 2100 less
  await clickId("v3d-close"); await sleep(200);
  check("Close shuts the 3D view", !(await exists("v3d-canvas")));
  await focusCanvas();
  await cmd("DOOR", "W", "900", "H", "2100", "S", "SI", "4500,0", "", "");
  await save();
  console.log("# after the door:", (await byType("opening")).length, "openings |", await lastLines(4));
  await evaluate("window.__mds3d = null, true");
  await tab("View"); await sleep(100);
  const t1 = Date.now();
  await tool("3D view");
  await waitFor("!!window.__mds3d", 15000);
  const againMs = Date.now() - t1;
  s = await stats3d();
  if (!s) console.log("# reopen: modal", await evaluate("!!document.querySelector('[data-testid=v3d-info]')"), "| info:", await textOf('[data-testid="v3d-info"]'), "| hist:", await lastLines(6));
  check("opened again after a door was added in 2D: 3 openings, the walls 434,700,000 mm³ less", s?.stats.openings === 3
    && Math.abs(sumVol(s, "wall") - (WALL_PLAN * 3000 - 2 * 900 * 230 * 2100 - 1200 * 230 * 1200)) < 1, JSON.stringify(s.stats));
  console.log(`# second open (kernel already loaded): ${againMs} ms`);
  await clickId("v3d-fit"); await sleep(200);
  look = await glLook();
  check("Zoom to fit shows the whole model", look && look.frac > 0.03);
  await shot("03-reopened");

  // 8 (8a) furniture, a light and a switch in 3D, in their colours; Furniture and fittings off hides them
  await clickId("v3d-close"); await sleep(200);
  await focusCanvas();
  await cmd("SYMBOL", "Queen bed", "W", "1500", "D", "1950", "R", "180", "1500,3885", "", "SYMBOL", "Queen bed", "R", "0", "");
  await cmd("SYMBOL", "Downlight", "S", "250", "1500,3000", "", "SYMBOL", "Switch (one way)", "S", "250", "2700,300", "");
  await save();
  await evaluate("window.__mds3d = null, true");
  await tool("3D view");
  await waitFor("!!window.__mds3d", 15000);
  s = await stats3d();
  const bedParts = s.parts.filter((p) => p.type === "furniture");
  const bedBox = { min: [0, 1, 2].map((k) => Math.min(...bedParts.map((p) => p.bbox.min[k]))), max: [0, 1, 2].map((k) => Math.max(...bedParts.map((p) => p.bbox.max[k]))) };
  check("3D view with a Queen bed against the far wall (750 … 2250 × 1935 … 3885 × 0 … 1000), a downlight under LIVING's ceiling (2670 … 2700) and a switch at 1200",
    s.stats.furniture === 1 && s.stats.lights === 1 && s.stats.points === 1
    && [bedBox.min[0], bedBox.min[1], bedBox.min[2], bedBox.max[0], bedBox.max[1], bedBox.max[2]].map((v) => Math.round(v)).join(",") === "750,1935,0,2250,3885,1000"
    && s.parts.some((p) => p.type === "light" && Math.abs(p.bbox.min[2] - 2670) < 1e-6) && s.parts.some((p) => p.type === "point" && Math.abs(p.bbox.min[2] - 1200) < 1e-6), JSON.stringify(s.stats));
  // the bed's wood (#a47551) is drawn: pixels near that hue (shaded) are on the picture
  await clickId("v3d-fit"); await sleep(300);
  const woodPx = await evaluate(`(() => { const c = document.querySelector('[data-testid=v3d-canvas]'); const gl = c.getContext('webgl2') || c.getContext('webgl');
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let n = 0; for (let i = 0; i < px.length; i += 4) { const r = px[i], g = px[i + 1], b = px[i + 2]; if (r > g + 25 && g > b + 15 && r > 90) n++; } return n; })()`);
  check("the bed is drawn in its wood colour (warm brown pixels on the picture)", woodPx > 500, `${woodPx} pixels`);
  await shot("04-furniture");
  await clickEl('[data-testid="v3d-symbols"]'); await sleep(300);
  await waitFor("window.__mds3d && window.__mds3d.stats.furniture === 0", 5000);
  check("Furniture and fittings unticked: the bed, light and switch are left out", (await stats3d()).stats.furniture === 0 && (await stats3d()).stats.lights === 0);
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
