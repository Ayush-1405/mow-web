// Mood Design Studio — Phase 7 architecture (headless Edge; real mouse and keys): the Architecture tab; WALL (a box and a wall
// across it), the faces drawn and the junctions clean (no centre line, no mitre line, the T open); DOOR by clicking the wall and
// the side it opens to; WINDOW; ROOM (name, point inside, area by hand); Properties: a wall made wider, the room follows, one
// Ctrl+Z; the door's grip slides it; a COLUMN is an island; ERASE of a wall grows the room / takes its door; Ctrl+Z.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_arch.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9372;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-arch");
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
  await cmd("GRID", "OFF");
  // 1 walls from the Architecture tab: a 6000 × 4000 box (centre lines), and a wall across it at x = 3000
  await tab("Architecture"); await sleep(100);
  check("the Architecture tab has Wall, Door, Window, Opening, Room, Column, Beam (none planned)", await evaluate(`(() => { const ls = [...document.querySelectorAll('.mds-rbody .mds-tool')].map((b) => b.textContent.trim()); return ["Wall", "Door", "Window", "Opening", "Room", "Column", "Beam"].every((x) => ls.includes(x)) && ![...document.querySelectorAll('.mds-rbody .mds-tool')].some((b) => b.disabled); })()`));
  await tool("Wall"); await sleep(80);
  check("Wall starts WALL", /Specify start point or \[Width/.test(await prompt()) && !/or or/.test(await prompt()), await prompt());
  await cmd("0,0", "6000,0", "6000,4000", "0,4000", "C");
  await tool("Wall"); await cmd("3000,0", "3000,4000", "");
  await cmd("Z", "E"); await save();
  let walls = await byType("wall");
  check("five 230 mm walls, joined (each has its edges worked out)", walls.length === 5 && walls.every((w) => w.t === 230 && w.geom?.edges?.length >= 2));
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  // zoom extents: the walls' outline −115 … 6115 × −115 … 4115 fills 84 % of the view, centred
  const scale = Math.min((rect.w * 0.84) / 6230, (rect.h * 0.84) / 4230);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 3000) * scale, y: rect.y + rect.h / 2 - (y - 2000) * scale });
  const clickAt = async (x, y) => { const p = S(x, y); await click(p.x, p.y); };
  check("the outer face is drawn (bottom wall, y = −115)", await darkNear(S(1500, -115), 2));
  check("the inner face is drawn (y = +115)", await darkNear(S(1500, 115), 2));
  check("no line inside the wall (its centre line y = 0 is not drawn)", !(await darkNear(S(1500, 0), 1)));
  check("no mitre line across the corner (inside the corner at 6057,4057)", !(await darkNear(S(6057, 4057), 1)));
  check("the T: the box's inner face stops at the cross wall (nothing at 3000,115)", !(await darkNear(S(3000, 115), 1)));
  await shot("01-walls");

  // 2 a door: click on the bottom wall at 1500, then a point inside the room left of it (opens in, hinge at the start jamb)
  await tool("Door"); await sleep(80);
  check("Door asks for a wall", /Select a wall where the door goes/.test(await prompt()), await prompt());
  await clickAt(1500, 0);
  check("then the side it opens to", /side the door opens to/.test(await prompt()), await prompt());
  await clickAt(1200, 900);
  await key("Escape"); await save();
  let door = (await byType("opening")).find((o) => o.kind === "door");
  check("a 900 door at 1500 along the wall, opening into the room, hinged at the start jamb", door && Math.abs(door.at - 1500) < 25 && door.w === 900 && door.side === 1 && door.hinge === "start", JSON.stringify(door && { at: door.at, side: door.side, hinge: door.hinge }));
  walls = await byType("wall");
  const bottom = walls.find((w) => w.a.y === 0 && w.b.y === 0 && w.b.x === 6000);
  check("the wall is cut: its two faces stop at the jambs", bottom.geom.edges.length >= 5 && !(await darkNear(S(door.at, -115), 1)) && !(await darkNear(S(door.at, 115), 1)));
  check("the door leaf and swing are drawn (on the leaf, 300 into the room from the hinge)", await darkNear(S(door.at - 410, 115 + 300), 2));
  // a window in the top wall
  await tool("Window"); await clickAt(4500, 4000); await key("Escape"); await save();
  const win = (await byType("opening")).find((o) => o.kind === "window");
  check("a 1200 window, sill 900, in the top wall", win && win.w === 1200 && win.sill === 900 && Math.abs(win.at - 1500) < 25, JSON.stringify(win && { at: win.at }));
  // the glass lines are thin and coloured (layer WINDOW): any ink, not only dark ink
  const inkNear = (q, r = 2) => evaluate(`(() => { const c = document.querySelector('.mds-canvaswrap canvas'); const b = c.getBoundingClientRect(); const k = c.width / b.width; const d = c.getContext('2d').getImageData(Math.round((${q.x} - b.left) * k) - ${r}, Math.round((${q.y} - b.top) * k) - ${r}, ${2 * r + 1}, ${2 * r + 1}).data; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 700) return true; return false; })()`);
  check("the window's glass lines across the opening (and nothing in the wall beside it)", (await inkNear(S(4500, 4000 + 115 / 6))) && (await inkNear(S(4500, 4000 - 115 / 6))) && !(await inkNear(S(4500, 4000 + 60), 1)));
  await shot("02-door-window");

  // 3 a room: name, then a point inside; its area by hand: 2770 × 3770
  await tool("Room"); await cmd("LIVING");
  await clickAt(1500, 2000); await sleep(150); await save();
  let room = (await byType("room"))[0];
  check("ROOM: LIVING, 2770 × 3770 = 10.44 m² (the door's gap is closed)", room && room.name === "LIVING" && Math.abs(room.geom.area - 2770 * 3770) < 1 && room.geom.areaText === "10.44 m²", JSON.stringify(room?.geom && { a: room.geom.area }));
  check("the history says the area", /LIVING: 10\.44 m²/.test(await hist()));
  // two lines, 150 high, 250 apart, centred on the point: the name's middle is 125 above it
  check("its label is drawn in the room (the name line)", await darkNear(S(1500, 2125), 10));

  // 4 Properties: the cross wall 300 wide: the room shrinks to 2735 × 3770 = 10.31 m²
  await focusCanvas();
  await clickAt(3000, 2000); await sleep(150);
  check("a click on a wall selects it; Properties shows a Wall", (await propsType()) === "Wall", await propsType());
  await typeInto("pr-wall-width", "300"); await sleep(150); await save();
  room = (await byType("room"))[0];
  check("width 300: the room follows (2735 × 3770 = 10.31 m²)", Math.abs(room.geom.area - 2735 * 3770) < 1 && room.geom.areaText === "10.31 m²", String(room.geom.area));
  await undo();
  room = (await byType("room"))[0];
  check("one Ctrl+Z: the wall and the room as they were", Math.abs(room.geom.area - 2770 * 3770) < 1 && (await byType("wall")).every((w) => w.t === 230));

  // 5 the door's grip slides it along the wall
  await focusCanvas();
  door = (await byType("opening")).find((o) => o.kind === "door");
  await clickAt(door.at - 410, 115 + 400); await sleep(150);
  check("a click on the door selects it (Properties: Opening)", (await propsType()) === "Opening", await propsType());
  const g0 = S(door.geom.o.x, door.geom.o.y), g1 = S(2200, 0);
  await drag(g0, g1); await sleep(150); await save();
  door = (await byType("opening")).find((o) => o.kind === "door");
  check("its grip slides it to 2200 along the wall", Math.abs(door.at - 2200) < 25, String(door.at));
  await focusCanvas();

  // 6 a column inside the room: an island, taken off the area
  await tool("Column"); await clickAt(1500, 3000); await key("Escape"); await save();
  room = (await byType("room"))[0];
  check("a 230 × 450 column in the room: its area less 103,500 mm² and one island", Math.abs(room.geom.area - (2770 * 3770 - 230 * 450)) < 1 && room.geom.loops.length === 2, String(room.geom.area));
  // 7 the cross wall erased: the room becomes the whole box (5770 × 3770 less the column)
  await focusCanvas();
  await clickAt(3000, 2000); await sleep(120);
  await key("Delete"); await sleep(150); await save();
  room = (await byType("room"))[0];
  check("ERASE the cross wall: the room grows to 5770 × 3770 less the column", Math.abs(room.geom.area - (5770 * 3770 - 230 * 450)) < 1, String(room.geom.area));
  await undo();
  check("Ctrl+Z brings the wall and the room back", (await byType("wall")).length === 5 && Math.abs((await byType("room"))[0].geom.area - (2770 * 3770 - 230 * 450)) < 1);
  // 8 erasing a wall takes its door with it
  await focusCanvas();
  await clickAt(4000, 0); await sleep(120);
  await key("Delete"); await sleep(150); await save();
  check("ERASE the bottom wall: its door goes too", !(await byType("opening")).some((o) => o.kind === "door"));
  await undo();
  check("Ctrl+Z: wall and door back", (await byType("opening")).some((o) => o.kind === "door"));
  await shot("03-end");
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
