// Mood Design Studio — Phase 7e (headless Edge; real mouse and keys): schedules. The ribbon (Architecture › Schedules,
// Interior › Symbol schedule); two rooms, a door, downlights; Room schedule from the ribbon (its corner asked, previewed,
// placed, drawn); a room renamed in Properties (the schedule follows, one Ctrl+Z); the schedule in Properties, Keep up to date
// unticked (a wall across a room is not followed) and ticked (filled in); Door schedule; Symbol schedule (Lighting) following a
// new downlight; a bed in a room does not change the room.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_schedules.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9376;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-schedules");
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


const tableOf = async (kind) => (await byType("table")).find((t) => t.schedule?.kind === kind);
const rowsOf = (t) => t.cells.slice(2).map((r) => r.join(" | "));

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

  // 1 the ribbon: Architecture › Schedules, Interior › Symbol schedule; both tabs fit
  await tab("Architecture"); await sleep(100);
  const labels = () => evaluate("[...document.querySelectorAll('.mds-rbody .mds-tool')].map((b) => b.textContent.trim() || b.title)");
  check("Architecture has Room schedule, Door schedule and Window schedule, and fits",
    (await labels()).filter((l) => /^(Room|Door|Window) schedule/.test(l)).length === 3 && await ribbonFits());
  await tab("Interior"); await sleep(100);
  check("Interior has Symbol schedule, and fits", (await labels()).some((l) => l.startsWith("Symbol schedule")) && await ribbonFits());

  // 2 two rooms (230 walls on 6000 × 4000 with a partition at 3000; each 2770 × 3770 = 10.44 m²), a door, two downlights;
  //   a frame round the working area so the view is known
  await cmd("WALL", "J", "C", "W", "230", "0,0", "6000,0", "6000,4000", "0,4000", "C");
  await cmd("WALL", "3000,0", "3000,4000", "");
  await cmd("ROOM", "LIVING", "1500,2000");
  await cmd("ROOM", "BED", "4500,2000");
  await cmd("DOOR", "W", "900", "H", "2100", "S", "SI", "1500,0", "", "");
  await cmd("SYMBOL", "Downlight", "S", "250", "1000,1000", "2000,1000", "");
  await cmd("RECTANG", "-1000,-4000", "16000,5000");
  await cmd("Z", "E");
  const S = await viewOf({ minX: -1000, minY: -4000, maxX: 16000, maxY: 5000 });
  await save();
  check("two rooms, a door and two downlights drawn", (await byType("room")).length === 2 && (await byType("opening")).length === 1 && (await byType("insert")).length === 2);

  // 3 Room schedule from the ribbon: it asks for its corner, previews, and is placed
  await tab("Architecture"); await sleep(100);
  await tool("Room schedule"); await sleep(200);
  check("Room schedule asks for its top-left corner", /insertion point/.test(await prompt()), await prompt());
  await mouse("mouseMoved", S(7000, 4000).x, S(7000, 4000).y); await sleep(150);
  check("the schedule is previewed at the cursor", await overlayDark(S(7000 + 300, 4000), 3));
  await click(S(7000, 4000).x, S(7000, 4000).y); await sleep(250); await save();
  let rs = await tableOf("rooms");
  check("a room schedule: LIVING and BED 10.44 m², perimeter 13.08 m, total 20.89 m²",
    rs && rs.cells[0][0] === "Room schedule" && rowsOf(rs).join(";") === " | BED | 10.44 m² | 13.08 m | — | —; | LIVING | 10.44 m² | 13.08 m | — | —; | Total | 20.89 m² |  |  | ", JSON.stringify(rs?.cells));
  check("it is drawn (its top edge and left edge)", (await seen(S(7000 + 300, 4000))) && (await seen(S(7000, 4000 - 300))));
  await shot("01-room-schedule");

  // 4 a room renamed in Properties: the schedule follows; Ctrl+Z puts both back
  await focusCanvas();
  await click(S(4500, 2000).x, S(4500, 2000).y); await sleep(150);
  check("a click on BED's label selects the room", (await valueOf("pr-room-name")) === "BED", String(await valueOf("pr-room-name")));
  await typeInto("pr-room-name", "MASTER BED"); await sleep(150); await save();
  rs = await tableOf("rooms");
  check("renamed MASTER BED: the schedule's row follows (now after LIVING)", rowsOf(rs)[1].startsWith(" | MASTER BED | 10.44 m²"), JSON.stringify(rowsOf(rs)));
  await undo();
  rs = await tableOf("rooms");
  check("Ctrl+Z: the room and the schedule back in one step", rowsOf(rs)[0].startsWith(" | BED |") && (await byType("room")).some((r) => r.name === "BED"));

  // 5 the schedule in Properties; Keep up to date unticked: a change is not followed; ticked again: filled in
  await focusCanvas();
  await click(S(7000 + 300, 4000).x, S(7000 + 300, 4000).y); await sleep(150);
  check("a click on the schedule: Properties shows it lists the rooms and is kept up to date",
    (await textOf('[data-testid="pr-sched"]')) === "Room schedule" && await evaluate(`${byTestId("pr-sched-follow")}.checked`) && /Filled in from the drawing/.test(await textOf('[data-testid="pr-sched-cells"]')));
  await clickEl('[data-testid="pr-sched-follow"]'); await sleep(150); await save();
  rs = await tableOf("rooms");
  check("Keep up to date unticked", rs.schedule.follow === false);
  await focusCanvas();
  await cmd("WALL", "5000,0", "5000,4000", "");             // across BED: BED (its point at 4500,2000) is now 3115 … 4885 = 1770 × 3770
  await save();
  rs = await tableOf("rooms");
  check("a wall across BED: the room is smaller, the schedule is not (it is kept as it is)",
    (await byType("room")).find((r) => r.name === "BED").geom.area === 1770 * 3770 && rowsOf(rs)[0] === " | BED | 10.44 m² | 13.08 m | — | —");
  await click(S(7000 + 300, 4000).x, S(7000 + 300, 4000).y); await sleep(150);
  await clickEl('[data-testid="pr-sched-follow"]'); await sleep(150); await save();
  rs = await tableOf("rooms");
  // 1770 × 3770 = 6,672,900 mm² → 6.67 m²; perimeter 2 × (1770 + 3770) = 11,080 → 11.08 m
  check("ticked again: filled in from the drawing (BED 6.67 m², 11.08 m)", rs.schedule.follow === undefined && rowsOf(rs)[0] === " | BED | 6.67 m² | 11.08 m | — | —", JSON.stringify(rowsOf(rs)));
  await undo(); await undo();                              // the tick, then the wall
  await undo();                                            // the untick

  // 6 Door schedule from the ribbon
  await focusCanvas();
  await tab("Architecture"); await sleep(100);
  await tool("Door schedule"); await sleep(200);
  await click(S(7000, -500).x, S(7000, -500).y); await sleep(250); await save();
  const ds = await tableOf("doors");
  check("Door schedule: D1, Single door 900 × 2100, 1", ds && rowsOf(ds).join(";") === "D1 | Single door | 900 | 2100 | 1; | Total |  |  | 1", JSON.stringify(ds?.cells));

  // 7 Symbol schedule (Lighting) from the Interior tab; a downlight added in BED: the schedule follows
  await tab("Interior"); await sleep(100);
  await tool("Symbol schedule"); await sleep(200);
  check("Symbol schedule asks which symbols", /Which symbols/.test(await prompt()), await prompt());
  await cmd("L");
  await click(S(11500, 4000).x, S(11500, 4000).y); await sleep(250); await save();
  let ss = await tableOf("symbols");
  check("Symbol schedule (Lighting): LIVING 2 downlights", ss && ss.cells[0][0] === "Symbol schedule (Lighting)" && rowsOf(ss).join(";") === "LIVING | Downlight 250 | 2;Total |  | 2", JSON.stringify(ss?.cells));
  await focusCanvas();
  await cmd("SYMBOL", "Downlight", "4500,3000", "");
  await save();
  ss = await tableOf("symbols");
  check("a downlight placed in BED: the schedule follows", rowsOf(ss).join(";") === "BED | Downlight 250 | 1;LIVING | Downlight 250 | 2;Total |  | 3", JSON.stringify(rowsOf(ss)));
  // a furniture symbol in BED does not change the room (it never bounds it)
  await cmd("SYMBOL", "Queen bed", "W", "1500", "D", "1950", "R", "0", "4500,115", "");
  await save();
  check("a Queen bed in BED: the room keeps 10.44 m²", (await tableOf("rooms")).cells[2][2] === "10.44 m²" && (await byType("room")).find((r) => r.name === "BED").geom.area === 2770 * 3770);
  await shot("02-schedules");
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
