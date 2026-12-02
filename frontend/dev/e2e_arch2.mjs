// Mood Design Studio — Phase 7b (headless Edge; real mouse and keys): a curved wall (WALL Arc) joined to a straight one, faces
// drawn as arcs and the join clean; a room inside by hand; Properties radius (the room follows, one Ctrl+Z); the middle grip
// bends it; a door round the curve; wall styles (Style ?, components drawn and hatched, lines meeting at the mitre); the Wall
// Styles dialog (a component thicker: both walls follow in one undo step; leaving asks; Delete refused while used); the
// Materials dialog (a new hatch followed by the walls; Delete refused); Properties style, flip, Standard.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_arch2.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9373;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-arch2");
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

  // 1 the Architecture tab: Wall styles and Materials are there and the tab fits
  await tab("Architecture"); await sleep(100);
  check("the Architecture tab has Wall styles and Materials, and fits the ribbon", await evaluate(`(() => { const ls = [...document.querySelectorAll('.mds-rbody .mds-tool')].map((b) => b.textContent.trim()); return ["Wall", "Door", "Room", "Wall styles", "Materials"].every((x) => ls.includes(x)); })()`) && await ribbonFits());

  // 2 a curved wall: WALL, Arc, a point on it, its end; then straight back to the start: a half circle of radius 3000
  await tool("Wall"); await sleep(80);
  await cmd("W", "200", "J", "C", "3000,0");
  check("the end point prompt offers Arc", /\[.*Arc/.test(await prompt()), await prompt());
  await cmd("A");
  check("Arc asks for a mid point, then the end point", /mid point/i.test(await prompt()), await prompt());
  await cmd("0,3000");
  check("…then the end point", /end point/i.test(await prompt()), await prompt());
  await cmd("-3000,0", "3000,0", "");
  await cmd("Z", "E"); await save();
  let walls = await byType("wall");
  const arcW = walls.find((w) => w.bulge);
  check("a curved wall (bulge 1: a half circle) and a straight wall, both 200", walls.length === 2 && arcW && Math.abs(arcW.bulge - 1) < 1e-9 && walls.every((w) => w.t === 200));
  check("its faces are stored as arcs (start, end, a point between)", arcW.geom.edges.length === 2 && arcW.geom.edges.every((x) => x.length === 3));
  let S = await viewOf({ minX: -3100, minY: -100, maxX: 3100, maxY: 3100 });
  check("the outer face is drawn round the curve (at 60°, 120°: radius 3100)", (await darkNear(S(...Object.values(polarPt(3100, 60))), 2)) && (await darkNear(S(...Object.values(polarPt(3100, 120))), 2)));
  check("the inner face too (radius 2900 at 75°)", await darkNear(S(...Object.values(polarPt(2900, 75))), 2));
  check("no line inside the wall (its centre line, radius 3000 at 60°)", !(await darkNear(S(...Object.values(polarPt(3000, 60))), 1)));
  check("the join with the straight wall is clean (nothing inside the corner at 3050, 50)", !(await darkNear(S(3050, 30), 1)));
  await shot("01-curved-wall");

  // 3 a room inside it: the circle of radius 2900 cut 100 above its centre
  await tool("Room"); await cmd("APSE");
  await click(S(0, 1500).x, S(0, 1500).y); await sleep(200); await save();
  let room = (await byType("room"))[0];
  check("ROOM: APSE, 2900² acos(100/2900) − 100 √(2900² − 100²) = 12.63 m²", room && Math.abs(room.geom.area - segment(2900, 100)) < 400 && room.geom.areaText === "12.63 m²", String(room?.geom?.area));

  // 4 Properties: the curved wall's radius 3750 (bulge 0.5); the room follows; one Ctrl+Z
  await focusCanvas();
  const onArc = S(...Object.values(polarPt(3000, 135)));
  await click(onArc.x, onArc.y); await sleep(150);
  check("a click on the curved wall selects it: Properties shows Shape Curved and Radius 3000", (await propsType()) === "Wall" && (await valueOf("pr-wall-shape")) === "curved" && /^3000(\.0+)?( mm)?$/.test(String(await valueOf("pr-wall-radius"))), `${await valueOf("pr-wall-shape")} ${await valueOf("pr-wall-radius")}`);
  await typeInto("pr-wall-radius", "3750"); await sleep(200); await save();
  let w = (await byType("wall")).find((x) => x.bulge);
  room = (await byType("room"))[0];
  // the curve's centre is now at 0,-2250 (3000² + 2250² = 3750²); the room: the circle of radius 3650 cut 2350 from its centre
  check("radius 3750: bulge 0.5; the room follows (segment of radius 3650 cut 2350 from its centre)", Math.abs(bulgeOf(w) - 0.5) < 1e-9 && Math.abs(room.geom.area - segment(3650, 2350)) < 400, `${bulgeOf(w)} ${room.geom.area} vs ${segment(3650, 2350)}`);
  await undo();
  w = (await byType("wall")).find((x) => x.bulge);
  check("one Ctrl+Z: the half circle and its room as they were", Math.abs(bulgeOf(w) - 1) < 1e-9 && Math.abs((await byType("room"))[0].geom.area - segment(2900, 100)) < 400);

  // 5 its middle grip bends it: dragged to 0,1500 (the circle through 3000,0 / 0,1500 / -3000,0: bulge 0.5)
  await focusCanvas();
  await click(onArc.x, onArc.y); await sleep(150);
  await drag(S(0, 3000), S(0, 1500)); await save();
  w = (await byType("wall")).find((x) => x.bulge);
  check("the middle grip dragged to 0,1500 bends the wall to bulge 0.5 (a screen pixel is ~5 mm)", Math.abs(bulgeOf(w) - 0.5) < 0.01, String(bulgeOf(w)));
  await undo();
  await focusCanvas();

  // 6 a door in the curved wall, at 45°, opening inside
  await tool("Door"); await sleep(80);
  const at45 = S(...Object.values(polarPt(3000, 45)));
  await click(at45.x, at45.y); await sleep(100);
  await click(S(0, 1000).x, S(0, 1000).y); await sleep(100);
  await key("Escape"); await save();
  let door = (await byType("opening")).find((o) => o.kind === "door");
  check("a door at 45° round the curve: at = 3000 π / 4 = 2356 (±25), opening in, placed on the arc", door && Math.abs(door.at - (3000 * Math.PI) / 4) < 25 && door.side === 1 && door.geom?.arc?.r === 3000, JSON.stringify(door && { at: door.at, side: door.side }));
  check("the wall is cut there: no outer face at 45°", !(await darkNear(S(...Object.values(polarPt(3100, 45))), 1)));
  check("its jambs follow the curve: the outer face ends 450 round from the door's centre (an edge end at 3100, 45° ± 8.59°)",
    (await byType("wall")).find((x) => x.bulge).geom.edges.flatMap((x) => [x[0], x[1]]).some((p) => Math.hypot(p.x - polarPt(3100, 45 - (0.15 * 180) / Math.PI).x, p.y - polarPt(3100, 45 - (0.15 * 180) / Math.PI).y) < 30));
  check("the room is still closed across the door (12.63 m²)", (await byType("room"))[0].geom.areaText === "12.63 m²");
  await shot("02-door-in-curve");

  // 7 wall styles: start again with an L of "Brick 230 plastered" walls
  await focusCanvas();
  await cmd("ERASE", "ALL", ""); await save();
  await tool("Wall"); await sleep(80);
  await cmd("S", "?");
  check("Style ? lists the wall styles with their widths", /Brick 230 plastered \(254/.test(await hist()));
  await cmd("S", "Brick 230 plastered", "0,0", "4000,0", "4000,3000", "");
  await cmd("Z", "E"); await save();
  walls = await byType("wall");
  check("two walls of the style: 254 wide (12 + 230 + 12), their components worked out", walls.length === 2 && walls.every((x) => x.style === "Brick 230 plastered" && x.t === 254 && x.geom.comps?.length === 3));
  S = await viewOf({ minX: 0, minY: -127, maxX: 4127, maxY: 3000 });
  check("the line between plaster and brick is drawn (y = 115 at x = 2000; y = -115)", (await darkNear(S(2000, 115), 1)) && (await darkNear(S(2000, -115), 1)));
  check("the brick is hatched (ANSI31 lines inside the core)", (await darkCount(S(2000, 0), 14, 4)) > 3, String(await darkCount(S(2000, 0), 14, 4)));
  check("the inner component lines meet at the mitre (3885, 115) and run up the other wall", (await darkNear(S(3885, 1500), 1)) && (await darkNear(S(3700, 115), 1)));
  await shot("03-wall-style");

  // 8 the Wall Styles dialog: the brick 300 thick → both walls 324 wide, in one undo step
  await tab("Architecture"); await tool("Wall styles");
  check("Wall styles opens the Wall Styles dialog with the six styles", await waitFor(`!!${byTestId("ws-list")}`, 4000) && (await evaluate("document.querySelectorAll('[data-testid=ws-list] [role=option]').length")) === 6);
  await clickEl('[data-testid="ws-item-Brick 230 plastered"]');
  check("its components: Cement plaster 12 | Brick 230 | Cement plaster 12, total 254", (await valueOf("ws-mat-1")) === "Brick" && /^230/.test(await valueOf("ws-t-1")) && /Total thickness: 254/.test(await textOf('[data-testid="ws-total"]')));
  check("the layers are drawn across the wall", await exists("ws-strip") && (await evaluate("document.querySelectorAll('[data-testid=ws-strip] rect').length")) === 3);
  check("it says how many walls use it", /Used by 2 walls/.test(await textOf('[data-testid="ws-usecount"]')));
  await clickEl('[data-testid="ws-t-1"]'); await evaluate("document.activeElement.select(), true"); await type("300"); await sleep(100);
  check("the total follows as it is typed (324)", /Total thickness: 324/.test(await textOf('[data-testid="ws-total"]')));
  await clickEl('[data-testid="ws-item-RCC 150"]');
  check("leaving a changed style asks to save it", await exists("as-ask"));
  await clickId("as-ask-cancel"); await sleep(100);
  await clickId("ws-apply"); await sleep(200); await saveNow();
  walls = await byType("wall");
  check("Apply: both walls 324 wide (12 + 300 + 12), their components moved", walls.every((x) => x.t === 324 && x.geom.comps[1].o0 === 150));
  check("the history says the walls were redrawn", /Brick 230 plastered saved; 2 walls redrawn/.test(await hist()));
  await clickId("ws-delete"); await sleep(100);
  check("Delete is refused while walls use it", /used by 2 walls/.test(await textOf('[data-testid="ws-error"]')));
  await clickId("ws-close"); await sleep(150);
  await undo();
  check("one Ctrl+Z: the style and both walls as they were (254)", (await byType("wall")).every((x) => x.t === 254));

  // 9 the Materials dialog: the brick's hatch to ANSI37 at scale 10 → the walls' cores follow
  await focusCanvas(); await tab("Architecture"); await tool("Materials");
  check("Materials opens the Materials dialog", await waitFor(`!!${byTestId("mt-list")}`, 4000));
  await clickEl('[data-testid="mt-item-Brick"]');
  check("Brick: Masonry, ANSI31 at scale 20, used by the brick styles", (await valueOf("mt-category")) === "Masonry" && (await valueOf("mt-pattern")) === "ANSI31" && (await valueOf("mt-scale")) === "20" && /Brick 230 plastered/.test(await textOf('[data-testid="mt-use"]')));
  await choose("mt-pattern", "ANSI37");
  await clickEl('[data-testid="mt-scale"]'); await evaluate("document.activeElement.select(), true"); await type("10");
  await clickId("mt-apply"); await sleep(200); await saveNow();
  walls = await byType("wall");
  check("Apply: the walls' brick is hatched ANSI37 at scale 10", walls.every((x) => x.geom.comps[1].pattern === "ANSI37" && x.geom.comps[1].scale === 10));
  await clickId("mt-delete"); await sleep(100);
  check("Delete is refused for a material a style uses", /used by the wall styles/.test(await textOf('[data-testid="mt-error"]')));
  await clickId("mt-close"); await sleep(150);

  // 10 Properties: the wall's style, components, flip; Standard keeps the width
  await focusCanvas();
  await click(S(2000, 0).x, S(2000, 0).y); await sleep(150);
  check("Properties: Style Brick 230 plastered, Width from its style, the components listed", (await valueOf("pr-wall-style")) === "Brick 230 plastered" && /254/.test(await textOf('[data-testid="pr-wall-width"]')) && /Brick 230/.test(await textOf('[data-testid="pr-wall-comps"]')));
  await clickEl('[data-testid="pr-wall-flip"]'); await sleep(150); await save();
  check("Flip components: kept on the wall", (await byType("wall")).some((x) => x.flip === true));
  await choose("pr-wall-style", ""); await sleep(200); await save();
  const plain = (await byType("wall")).find((x) => !x.style);
  check("Style Standard: the wall keeps its width (254), no components", plain && plain.t === 254 && !plain.geom.comps && !plain.flip);
  check("a Standard wall has a Material list from the drawing's materials", (await evaluate("[...document.querySelectorAll('[data-testid=pr-wall-material] option')].map((o) => o.value)")).includes("Concrete (RCC)"));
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
