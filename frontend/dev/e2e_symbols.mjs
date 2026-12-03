// Mood Design Studio — Phase 7d (headless Edge; real mouse and keys): the Interior tab; the symbol library (Furniture: each
// symbol drawn; a Queen bed made 1800 wide, its block name following; Place, the preview at the cursor, a click by the middle
// of its back edge); three downlights 300 (not in the floor plan); a 16 A socket by the command line (both plans); the ceiling
// plan (lights, not the bed); Properties (the symbol, its width 1500 → another block, Ctrl+Z); Symbol count and its table.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_symbols.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9375;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-symbols");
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

  // 1 the Interior tab: Furniture, Lighting, Electrical, the plans, Symbol count; it fits
  await tab("Interior"); await sleep(100);
  check("the Interior tab has Furniture, Lighting, Electrical, Floor plan, Ceiling plan and Symbol count, and fits",
    await evaluate(`(() => { const ls = [...document.querySelectorAll('.mds-rbody .mds-tool')].map((b) => b.textContent.trim() || b.title); return ["Furniture", "Lighting", "Electrical", "Floor plan", "Ceiling plan", "Symbol count"].every((x) => ls.some((l) => l.startsWith(x))) && ![...document.querySelectorAll('.mds-rbody .mds-tool')].some((b) => b.disabled); })()`) && await ribbonFits());

  // 2 a room of walls (4000 × 3000, 230)
  await cmd("WALL", "0,0", "4000,0", "4000,3000", "0,3000", "C");
  await cmd("Z", "E");
  const S = await viewOf({ minX: -115, minY: -115, maxX: 4115, maxY: 3115 });

  // 3 the library at Furniture: a drawing of each; the Queen bed made 1800 wide
  await tool("Furniture"); await sleep(250);
  check("Furniture opens the symbol library at Furniture, each symbol drawn", (await exists("sy-item-bed-queen")) && (await exists("sy-item-wardrobe")) && !(await exists("sy-item-downlight"))
    && await evaluate("[...document.querySelectorAll('[data-testid=sy-list] svg')].every((s) => s.querySelectorAll('path, circle, ellipse').length > 0)"));
  await shot("01-library");
  check("the library fits its window (no sideways scrolling) and the size fields are inside it", await evaluate(`(() => { const m = document.querySelector('.mds-modal'); const b = m.querySelector('.mds-modal-body') || m; const r = m.getBoundingClientRect();
    const ins = ['sy-w', 'sy-d', 'sy-rot'].every((id) => { const q = document.querySelector('[data-testid=' + id + ']')?.getBoundingClientRect(); return q && q.right <= r.right - 4 && q.left >= r.left; });
    return ins && [...m.querySelectorAll('*')].every((el) => el.scrollWidth - el.clientWidth <= 1 || getComputedStyle(el).overflowX === 'visible' || el.clientWidth === 0); })()`));
  await clickEl('[data-testid="sy-item-bed-queen"]');
  check("Queen bed: 1500 × 1950 to start, its block name shown", (await valueOf("sy-w")) === "1500.00" && (await valueOf("sy-d")) === "1950.00" && (await textOf('[data-testid="sy-block"]')) === "Queen bed 1500x1950");
  await typeInto("sy-w", "1800");
  check("width 1800: the block name follows", (await textOf('[data-testid="sy-block"]')) === "Queen bed 1800x1950");
  await clickId("sy-place"); await sleep(250);
  check("Place closes the library and asks for the insertion point", !(await exists("sy-list")) && /insertion point/.test(await prompt()), await prompt());
  // the bed's preview follows the cursor before the click
  await mouse("mouseMoved", S(2000, 115).x, S(2000, 115).y); await sleep(150);
  check("the bed is previewed at the cursor (its foot at y = 2065)", await overlayDark(S(2000, 115 + 1950), 3));
  await click(S(2000, 115).x, S(2000, 115).y); await sleep(200);
  await key("Enter"); await sleep(150); await save();
  let doc = await docOf();
  let bed = Object.values(doc.entities).find((e) => e.type === "insert");
  const tolMm = 12;     // a click lands within a pixel (about 6 mm here)
  check("a Queen bed 1800 × 1950 placed by the middle of its back edge (2000, 115), on FURNITURE, floor plan",
    bed && blockOf(doc, bed).name === "Queen bed 1800x1950" && near(bed.p.x, 2000, tolMm) && near(bed.p.y, 115, tolMm) && bed.plan === "floor" && doc.layers.find((l) => l.id === bed.layer)?.name === "FURNITURE", JSON.stringify(bed?.p));
  check("drawn: its sides at x = 1100 and 2900, its foot at 2065, nothing outside it", (await seen(S(1100, 1500))) && (await seen(S(2900, 1500))) && (await seen(S(2000, 2065))) && (await blank(S(800, 1500))));

  // 4 lighting: three downlights 300 across; not in the floor plan
  await tool("Lighting"); await sleep(250);
  await clickEl('[data-testid="sy-item-downlight"]');
  await typeInto("sy-sz", "300");
  await clickId("sy-place"); await sleep(250);
  for (const x of [1000, 2000, 3000]) { await click(S(x, 2600).x, S(x, 2600).y); await sleep(120); }
  await key("Enter"); await sleep(150); await save();
  doc = await docOf();
  const lights = Object.values(doc.entities).filter((e) => e.type === "insert" && blockOf(doc, e).sym?.id === "downlight");
  check("three Downlight 300 placed, shown in the ceiling plan", lights.length === 3 && lights.every((l) => blockOf(doc, l).name === "Downlight 300" && l.plan === "ceiling"));
  check("in the floor plan they are not drawn (the cross of the one at 3000, 2600)", await blank(S(3000 + 100, 2600), 1));

  // 5 electrical: a 16 A socket by the command line, shown in both plans
  await cmd("SYMBOL", "Power socket 16 A", "3500,500", "");
  await save(); doc = await docOf();
  const socket = Object.values(doc.entities).find((e) => e.type === "insert" && blockOf(doc, e).sym?.id === "socket-16a");
  check("SYMBOL at the command line: a Power socket 16 A, shown in both plans", socket && socket.plan === undefined && doc.layers.find((l) => l.id === socket.layer)?.name === "ELECTRICAL");
  check("the socket is drawn (its base line at y = 500)", await seen(S(3500, 500)));

  // 6 the ceiling plan: lights shown, the bed not, the socket still
  await tool("Ceiling plan"); await sleep(200);
  check("Ceiling plan: the downlights drawn (cross at 3000 + 100), the bed not (its side at 1100), the socket still",
    (await seen(S(3000 + 100, 2600), 1)) && (await blank(S(1100, 1500))) && (await seen(S(3500, 500))));
  await shot("02-ceiling-plan");
  await tool("Floor plan"); await sleep(200);
  await shot("03-floor-plan");

  // 7 Properties: a click on the bed; its width back to 1500 (another block); Shown in
  await focusCanvas();
  await click(S(1100, 1500).x, S(1100, 1500).y); await sleep(150);
  check("a click on the bed: Properties shows the symbol Queen bed (Furniture), 1800 wide, shown in the floor plan",
    /Queen bed \(Furniture\)/.test(await textOf('[data-testid="pr-sym"]')) && /1800/.test(await valueOf("pr-sym-w")) && (await valueOf("pr-plan")) === "floor");
  await typeInto("pr-sym-w", "1500"); await sleep(150); await save();
  doc = await docOf();
  bed = Object.values(doc.entities).find((e) => e.type === "insert" && blockOf(doc, e).sym?.id === "bed-queen");
  check("Width 1500: the bed uses the Queen bed 1500x1950 block, both sizes kept as blocks", blockOf(doc, bed).name === "Queen bed 1500x1950"
    && Object.values(doc.blocks).filter((b) => b?.sym?.id === "bed-queen").length === 2);
  check("drawn narrower: sides at 1250 and 2750, nothing at 1100", (await seen(S(1250, 1500))) && (await blank(S(1100, 1500))));
  await undo();
  doc = await docOf();
  check("Ctrl+Z: 1800 wide again", blockOf(doc, Object.values(doc.entities).find((e) => e.type === "insert" && blockOf(doc, e).sym?.id === "bed-queen")).name === "Queen bed 1800x1950");

  // 8 Symbol count and its table
  await focusCanvas();
  await tab("Interior"); await sleep(100);
  await tool("Symbol count"); await sleep(200);
  const h = await hist();
  check("Symbol count lists them by kind and size", /Furniture: Queen bed 1800x1950 × 1 \(1\)/.test(h) && /Lighting: Downlight 300 × 3 \(3\)/.test(h) && /Electrical: Power socket 16 A 250 × 1 \(1\)/.test(h), (await lastLines(4)));
  await cmd("T");
  await click(S(4600, 3000).x, S(4600, 3000).y); await sleep(200); await save();
  doc = await docOf();
  const tb = Object.values(doc.entities).find((e) => e.type === "table");
  check("…and places them as a table: Category, Symbol, Number", tb && tb.cells[1].join("|") === "Category|Symbol|Number" && tb.cells.slice(2).map((r) => r.join("|")).join(";") === "Furniture|Queen bed 1800x1950|1;Lighting|Downlight 300|3;Electrical|Power socket 16 A 250|1");
  await shot("04-end");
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
