// Mood Design Studio — Phase 7c (headless Edge; real mouse and keys): FLOOR by a click inside a room (tiles from its corner,
// its label, following the room), Properties finish and offset (FFL), Ctrl+Z; a grid ceiling; the floor plan and the ceiling
// plan (what each shows, a click selecting the floor or the ceiling); the Levels dialog (a second level: the drawing goes on
// Ground, First current, Ground hidden); a wall on First not joining Ground's; other levels faded and not selectable; the
// level box; Properties › Level (a line on every level); LEVEL at the command line; a room on First divided by First's wall;
// a level raised (its floor's FFL follows) and Ctrl+Z; deleting a level with objects refused.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_arch3.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9374;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-arch3");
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

/** Some ink near a page point (a line drawn, even faded): the lightest drawn pixel is darker than the white paper. */
const inkNear = (p, r = 2) => evaluate(`(() => { const c = document.querySelector('.mds-canvaswrap canvas'); const q = c.getBoundingClientRect(); if (${p.x} < q.left || ${p.x} > q.right || ${p.y} < q.top || ${p.y} > q.bottom) throw new Error('point off the canvas: ${Math.round(p.x)}, ${Math.round(p.y)}'); const k = c.width / q.width; const d = c.getContext('2d').getImageData(Math.round((${p.x} - q.left) * k) - ${r}, Math.round((${p.y} - q.top) * k) - ${r}, ${2 * r + 1}, ${2 * r + 1}).data; let m = 999; for (let i = 0; i < d.length; i += 4) m = Math.min(m, d[i] + d[i + 1] + d[i + 2]); return m; })()`);
/** A coloured pattern line (FLOORING green, CEILING cyan) is there: ink clearly darker than white within a pixel. */
const seen = async (p) => (await inkNear(p, 1)) < 640;
/** Nothing drawn within a pixel. */
const blank = async (p) => (await inkNear(p, 1)) > 720;
const levelId = (doc, name) => (doc.levels || []).find((l) => l.name === name)?.id;
const ROOM_AREA = 3770 * 2770;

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

  // 1 the Architecture tab: Floor, Ceiling, Floor plan / Ceiling plan, Levels; it still fits
  await tab("Architecture"); await sleep(100);
  check("the Architecture tab has Floor, Ceiling, Floor plan, Ceiling plan and Levels, and fits the ribbon",
    await evaluate(`(() => { const ls = [...document.querySelectorAll('.mds-rbody .mds-tool')].map((b) => b.textContent.trim() || b.title); return ["Floor", "Ceiling", "Floor plan", "Ceiling plan", "Levels"].every((x) => ls.some((l) => l.startsWith(x))); })()`) && await ribbonFits());
  check("with one level, the level box says so; Floor plan is on", (await exists("level-select-none")) && await evaluate("[...document.querySelectorAll('.mds-rbody .mds-tool.on')].some((b) => (b.textContent.trim() || b.title).startsWith('Floor plan'))"));

  // 2 a box of walls and a room, by the ribbon and the command line
  await tool("Wall"); await sleep(80);
  await cmd("0,0", "4000,0", "4000,3000", "0,3000", "C");
  await cmd("Z", "E");
  const S = await viewOf({ minX: -115, minY: -115, maxX: 4115, maxY: 3115 });
  await tool("Room"); await sleep(80);
  await cmd("LIVING");
  await click(S(1000, 2200).x, S(1000, 2200).y); await sleep(200); await save();
  const room = (await byType("room"))[0];
  check("ROOM by a click inside: LIVING, 3770 × 2770", room && Math.abs(room.geom.area - ROOM_AREA) < 1e-3);

  // 3 FLOOR: a click inside the room
  await tool("Floor"); await sleep(80);
  check("FLOOR asks for a click inside a room, with Points / Finish / Thickness / Offset", /inside a room.*\[Points\/Finish\/Thickness\/Offset\]/.test(await prompt()), await prompt());
  await cmd("F", "Vitrified tile 600 × 600", "O", "0");
  await click(S(1000, 2200).x, S(1000, 2200).y); await sleep(200);
  await key("Enter"); await sleep(100); await save();
  let floor = (await byType("floor"))[0];
  check("a floor that follows the room: tiles, 10.44 m², FFL ±0.000", floor && floor.room === room.id && Math.abs(floor.geom.area - ROOM_AREA) < 1e-3 && floor.geom.pattern === "TILE" && floor.geom.text[1] === "FFL ±0.000");
  check("the command line reports it", /Floor: Vitrified tile 600 × 600, FFL ±0.000, 10\.44 m² \(it follows its room\)/.test(await hist()));
  // the tile lines from the room's corner (115,115): x = 715, 1315 …; y = 715, 1315 …; nothing between them
  check("the 600 tile lines are drawn from the room's corner (x = 715 and y = 1315), not between them", (await seen(S(715, 2200))) && (await seen(S(1000, 1315))) && (await blank(S(400, 1000))));
  // the room's label is where it was clicked (1000,2200); the floor's 3.2 × 150 = 480 under it, at 1000,1720 (two lines)
  check("the floor's label is drawn under the room's (finish and FFL round 1000, 1720)", (await darkCount(S(1000, 1720), 40, 20)) > 10 && !(await darkNear(S(400, 1720), 1)));
  await shot("01-floor-tiles");

  // 4 Properties: a click inside the room picks the floor; finish and offset
  await focusCanvas();
  await click(S(3000, 600).x, S(3000, 600).y); await sleep(150);
  check("a click inside the room selects the floor: Properties shows Floor, it follows LIVING", /Floor/.test(await propsType()) && /LIVING/.test(await textOf('[data-testid="pr-surf-roomname"]')));
  await choose("pr-floor-finish", "Wooden flooring"); await sleep(150);
  await typeInto("pr-floor-off", "-20"); await sleep(150); await save();
  floor = (await byType("floor"))[0];
  check("Properties: finish Wooden flooring (planks), offset -20: FFL -0.020", floor.finish === "Wooden flooring" && floor.geom.pattern === "PLANK" && floor.off === -20 && /-0\.020/.test(await textOf('[data-testid="pr-floor-ffl"]')));
  await shot("01b-planks");
  check("the planks are drawn: lines 150 apart from the corner (y = 115 + 150 k: at 2215, not at 2290)", (await seen(S(3000, 2215))) && (await blank(S(3050, 2290))));
  await undo(); await undo();
  floor = (await byType("floor"))[0];
  check("two Ctrl+Z: tiles and FFL ±0.000 again", floor.finish === "Vitrified tile 600 × 600" && floor.off === 0);

  // 5 a grid ceiling; the floor plan does not show it, the ceiling plan does (and not the floor)
  await focusCanvas();
  await tool("Ceiling"); await sleep(80);
  await cmd("T", "R", "G", "1200", "600", "H", "2600");
  await click(S(1000, 2200).x, S(1000, 2200).y); await sleep(200);
  await key("Enter"); await sleep(100); await save();
  let ceil = (await byType("ceiling"))[0];
  check("CEILING Type gRid, Grid 1200 × 600, Height 2600: a grid ceiling following the room, CH +2.600", ceil && ceil.kind === "grid" && ceil.gx === 1200 && ceil.gy === 600 && ceil.ch === 2600 && ceil.room === room.id && ceil.geom.text.join("|") === "Grid ceiling|CH +2.600");
  const floorInk = await darkCount(S(1000, 2000), 60, 60);
  await click(S(3000, 600).x, S(3000, 600).y); await sleep(150);
  check("in the floor plan the ceiling is not there: a click inside the room selects the floor", /Floor/.test(await propsType()));
  await focusCanvas();
  await tool("Ceiling plan"); await sleep(200); await save();
  check("Ceiling plan: the drawing shows the ceiling plan, the button is on", (await docOf()).planView === "ceiling" && await evaluate("[...document.querySelectorAll('.mds-rbody .mds-tool.on')].some((b) => (b.textContent.trim() || b.title).startsWith('Ceiling plan'))"));
  check("the ceiling grid is drawn (1200 apart: x = 1315) and the floor's tiles are not (x = 715)",
    (await seen(S(1315, 2200))) && (await blank(S(715, 2200))));
  check("the ceiling label is where the floor's was (CH +2.600)", (await darkCount(S(1000, 1720), 40, 20)) > 10);
  await shot("02-ceiling-plan");
  await click(S(3000, 600).x, S(3000, 600).y); await sleep(150);
  check("in the ceiling plan a click inside the room selects the ceiling", /Ceiling/.test(await propsType()));
  await typeInto("pr-ceil-ch", "2700"); await sleep(150); await save();
  check("Properties: ceiling height 2700 → CH +2.700", (await byType("ceiling"))[0].geom.text[1] === "CH +2.700");
  await focusCanvas();
  await tool("Floor plan"); await sleep(200); await save();
  check("Floor plan again: the floor's tiles are back (x = 715)", (await docOf()).planView === "floor" && (await seen(S(715, 2200))) && floorInk > 0);

  // 6 the Levels dialog: a second level, First, made current; everything drawn goes on Ground
  await tool("Levels"); await sleep(200);
  check("LEVELS opens the Levels dialog with one row, Ground at 0", (await exists("lv-list")) && (await valueOf("lv-name-0")) === "Ground" && (await valueOf("lv-el-0")) === "0.00");
  await clickId("lv-add"); await sleep(100);
  check("Add level: a row above, at 3000 (Ground's elevation plus its height)", (await valueOf("lv-name-1")) === "Level 1" && (await valueOf("lv-el-1")) === "3000.00");
  await typeInto("lv-name-1", "First");
  await clickEl('[data-testid="lv-cur-1"]');
  await clickId("lv-ok"); await sleep(250); await saveNow();
  let doc = await docOf();
  const G0 = levelId(doc, "Ground"), F1 = levelId(doc, "First");
  check("OK: two levels, First current, all 7 objects on Ground", doc.levels.length === 2 && doc.currentLevel === F1 && doc.order.every((id) => doc.entities[id].level === G0) && doc.order.length === 7);
  check("only the current level is shown: the canvas is empty where the walls were", !(await darkNear(S(1000, -115), 2)) && (await blank(S(715, 2200))));
  check("the level box shows First", (await valueOf("level-select")) === F1);

  // 7 a wall on First across Ground's walls: it does not join them
  await focusCanvas();
  await cmd("WALL", "2000,-1000", "2000,4000", ""); await save();
  doc = await docOf();
  const fw = Object.values(doc.entities).find((e) => e.type === "wall" && e.level === F1);
  check("the new wall is on First, standing alone (4 edges)", fw && fw.geom.edges.length === 4);
  check("Ground's walls are not cut by it (still 4 walls with their joined edges)", Object.values(doc.entities).filter((e) => e.type === "wall" && e.level === G0).every((w) => w.geom.edges.length === 2));

  // 8 the other levels shown faded: drawn light, not selectable
  await tool("Show all levels"); await sleep(200); await save();
  check("Show all levels: kept in the drawing", (await docOf()).levelShow === "all");
  const groundInk = await inkNear(S(1000, -115), 2), firstInk = await inkNear(S(2000 - 115, 1000), 2);
  check("Ground's walls are drawn faded (light grey), First's wall dark", groundInk < 740 && groundInk > 450 && firstInk < 450, `ground ${groundInk}, first ${firstInk}`);
  await click(S(1000, -115).x, S(1000, -115).y); await sleep(150);
  check("a click on a faded wall selects nothing", !/Wall/.test(await propsType()));
  await shot("03-levels-faded");
  await focusCanvas();
  await tool("Current level only"); await sleep(200); await save();
  check("Current level only: Ground hidden again", (await docOf()).levelShow === "current" && !(await darkNear(S(1000, -115), 2)));

  // 9 the level box: Ground current; the room's floor there; the First wall hidden
  await choose("level-select", G0); await sleep(200); await save();
  await shot("03b-ground-current");
  { const cur = (await docOf()).currentLevel === G0, gw = await darkNear(S(1000, -115), 2), tl = await seen(S(715, 2700)), fw = !(await blank(S(2000 - 115, 1000)));
    check("the level box makes Ground current: its walls and tiles shown, First's wall not", cur && gw && tl && !fw, `current ${cur}, ground wall ${gw}, tiles ${tl}, first wall ${fw}`); }

  // 10 Properties › Level: a line put on every level is seen from First too
  await focusCanvas();
  await cmd("LINE", "-1000,-250", "5000,-250", ""); await save();
  const line = (await byType("line"))[0];
  check("a line drawn on Ground goes on Ground", line?.level === G0);
  await click(S(3000, -250).x, S(3000, -250).y); await sleep(150);
  check("Properties has a Level row for it", (await valueOf("pr-level")) === G0);
  await choose("pr-level", ""); await sleep(150); await save();
  check("Level › All levels: the line has no level", (await byType("line"))[0].level === undefined);
  await focusCanvas();
  await cmd("LEVEL", "First"); await save();
  check("LEVEL First (command line): First current; the all-levels line still drawn, Ground's walls not", (await docOf()).currentLevel === F1 && (await darkNear(S(3000, -250), 1)) && !(await darkNear(S(1000, -115), 2)));

  // 11 a room on First: the box again, divided by the First wall: the room is 1770 wide
  await cmd(...["WALL", "0,0", "4000,0", "4000,3000", "0,3000", "C"]);
  await cmd("ROOM", "BED"); await click(S(1000, 2200).x, S(1000, 2200).y); await sleep(200);
  await cmd("FLOOR"); await click(S(1000, 2200).x, S(1000, 2200).y); await sleep(200); await key("Enter"); await sleep(100); await save();
  doc = await docOf();
  const bed = Object.values(doc.entities).find((e) => e.type === "room" && e.name === "BED");
  const bedFloor = Object.values(doc.entities).find((e) => e.type === "floor" && e.room === bed?.id);
  check("BED on First: 1770 × 2770 (the First wall divides it); LIVING on Ground still 3770 × 2770",
    bed && bed.level === F1 && Math.abs(bed.geom.area - 1770 * 2770) < 1e-3 && Math.abs(Object.values(doc.entities).find((e) => e.name === "LIVING").geom.area - ROOM_AREA) < 1e-3);
  check("BED's floor: FFL +3.000 (First's elevation)", bedFloor && bedFloor.geom.text[1] === "FFL +3.000");

  // 12 Levels dialog: First raised to 3150 (its floor follows); deleting Ground refused
  await tool("Levels"); await sleep(200);
  check("the dialog counts each level's objects", Number(await textOf('[data-testid="lv-count-0"]')) === 7 && Number(await textOf('[data-testid="lv-count-1"]')) === 7);
  await typeInto("lv-el-1", "3150");
  await clickId("lv-del-0"); await sleep(100);
  check("Delete Ground is refused: it has objects", /Ground has 7 objects/.test(await textOf('[data-testid="lv-error"]')));
  await clickId("lv-apply"); await sleep(250); await saveNow();
  doc = await docOf();
  check("Apply: First at 3150, BED's floor shows FFL +3.150", doc.levels.find((l) => l.id === F1).el === 3150 && Object.values(doc.entities).find((e) => e.type === "floor" && e.room === bed.id).geom.text[1] === "FFL +3.150");
  await clickId("lv-close"); await sleep(150);
  await undo();
  doc = await docOf();
  check("Ctrl+Z: First back at 3000 and the floor at FFL +3.000", doc.levels.find((l) => l.id === F1).el === 3000 && Object.values(doc.entities).find((e) => e.type === "floor" && e.room === bed.id).geom.text[1] === "FFL +3.000");

  // 13 the drawing reopened (the store): levels, floors, ceilings all there
  check("saved with the drawing: levels, current level, plan, floors and ceilings", doc.levels.length === 2 && doc.currentLevel === F1 && doc.planView === "floor" && Object.values(doc.entities).filter((e) => e.type === "floor").length === 2 && Object.values(doc.entities).filter((e) => e.type === "ceiling").length === 1);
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
