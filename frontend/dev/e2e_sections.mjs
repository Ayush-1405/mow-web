// Mood Design Studio — Phase 8b (headless Edge; real mouse and keys): sections and elevations. Section, Elevations and Update
// drawings on the Architecture and 3D Modeling tabs; a house with a door, a window, a floor and a ceiling; SECTION from the
// ribbon (the drawing's place typed while the 3D kernel loads): its cut and the window seen beyond, by hand; the plan mark and
// the drawing on screen (the cut filled); Properties says Up to date; the window erased → Out of date → Update → Up to date,
// the window gone from the drawing; Ctrl+Z; renamed in Properties; flipped and updated (looking south: the door); ELEVATION in
// the living room: four drawings 1 … 4 with the room's name.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_sections.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9379;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-sections");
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
async function viewOf(b) {
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const scale = Math.min((rect.w * 0.84) / (b.maxX - b.minX), (rect.h * 0.84) / (b.maxY - b.minY));
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  return (x, y) => ({ x: rect.x + rect.w / 2 + (x - cx) * scale, y: rect.y + rect.h / 2 - (y - cy) * scale });
}
const free = () => waitFor("/^Command:?$/.test((document.querySelector('.mds-cmd-prompt')?.innerText || '').trim())", 20000);
const r1 = (v) => Math.round(v * 10) / 10;
/** The cut outlines (closed polylines) of a block, as boxes "minX..maxX x minY..maxY", sorted. */
const cutBoxes = (def) => def.ents.filter((k) => k.type === "polyline" && k.closed).map((k) => {
  const xs = k.pts.map((p) => p.x), ys = k.pts.map((p) => p.y);
  return `${r1(Math.min(...xs))}..${r1(Math.max(...xs))}x${r1(Math.min(...ys))}..${r1(Math.max(...ys))}`;
}).sort();
const hasLine = (def, x1, y1, x2, y2) => def.ents.some((k) => k.type === "line" && [[k.a, k.b], [k.b, k.a]].some(([p, q]) => Math.abs(p.x - x1) < 0.05 && Math.abs(p.y - y1) < 0.05 && Math.abs(q.x - x2) < 0.05 && Math.abs(q.y - y2) < 0.05));
const markOf = async (name) => (await byType("section")).find((m) => m.name === name);
const blockOf = async (m) => (await docOf()).blocks[m.blk];
const WINDOW = [[4400, 900, 4400, 2100], [4400, 900, 5600, 900], [4400, 2100, 5600, 2100], [5600, 900, 5600, 2100]];
// the door at x = 4500 (x 4050 … 4950) seen looking south: X = 6500 − x → 1550 … 2450
const DOOR = [[1550, 0, 1550, 2100], [1550, 2100, 2450, 2100], [2450, 0, 2450, 2100]];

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

  // 1 the ribbon: Architecture › Sections and 3D Modeling › Sections
  const labels = () => evaluate("[...document.querySelectorAll('.mds-rbody .mds-tool')].map((b) => b.textContent.trim() || b.title)");
  const want = ["Section", "Elevations", "Update drawings"];
  await tab("3D Modeling"); await sleep(100);
  const on3d = (await labels()).filter((l) => want.some((x) => l.startsWith(x))).length === 3 && await ribbonFits();
  await tab("Architecture"); await sleep(100);
  check("Section, Elevations and Update drawings are on the Architecture and 3D Modeling tabs, and both tabs fit",
    on3d && (await labels()).filter((l) => want.some((x) => l.startsWith(x))).length === 3 && await ribbonFits(), JSON.stringify(await labels()));

  // 2 two rooms (230 walls 3000 high), a window 1200 × 1200 at sill 900 in the north wall, a door 900 × 2100 in the south
  // wall, the living room with a floor and a ceiling; a frame for the view
  await cmd("WALL", "J", "C", "W", "230", "H", "3000", "0,0", "6000,0", "6000,4000", "0,4000", "C");
  await cmd("WALL", "3000,0", "3000,4000", "");
  await cmd("WINDOW", "W", "1200", "H", "1200", "SI", "900", "S", "CA", "4500,4000", "");
  await cmd("DOOR", "W", "900", "H", "2100", "S", "SI", "4500,0", "", "");
  await cmd("ROOM", "LIVING", "1500,2000");
  await cmd("FLOOR", "F", "Vitrified tile 600 × 600", "O", "0", "1500,2000", "");
  await cmd("CEILING", "1500,2000", "");
  await cmd("RECTANG", "-2000,-12000", "9000,5000");
  await cmd("Z", "E");
  const S = await viewOf({ minX: -2000, minY: -12000, maxX: 9000, maxY: 5000 });
  await save();

  // 3 Section from the ribbon: the line at y = 2000 from x = −500 to 6500, looking north, named A, all of the depth; the
  // drawing's place typed at once (the kernel is still loading)
  await tool("Section"); await sleep(200);
  check("Section asks for the line's start", /section line's start point/.test(await prompt()), await prompt());
  const t0 = Date.now();
  await cmd("-500,2000", "6500,2000", "3000,3000", "", "", "0,-8000");
  const done = await free();
  console.log(`# first section (kernel download + set-up + build): ${Date.now() - t0} ms`);
  await save();
  let A = await markOf("A");
  let def = A && await blockOf(A);
  check("the section is made: mark A looking north, its drawing's block, the drawing at 0,−8000", done && A && A.side === 1 && def?.secview
    && (await byType("insert")).some((i) => i.block === A.blk && i.p.x === 0 && i.p.y === -8000), await lastLines(2));
  // by hand: X = x + 500; the walls at x −115 … 115, 2885 … 3115, 5885 … 6115 cut 0 … 3000; the living room's floor (−50 … 0) and
  // gypsum ceiling (2700 … 2712.5) across x 115 … 2885 → X 615 … 3385
  check("its cut: three walls, the living room's floor and ceiling", JSON.stringify(cutBoxes(def)) === JSON.stringify(["3385..3615x0..3000", "385..615x0..3000", "615..3385x-50..0", "615..3385x2700..2712.5", "6385..6615x0..3000"]),
    JSON.stringify(cutBoxes(def)));
  check("beyond it: the window in the far wall (X 4400 … 5600, 900 … 2100)", WINDOW.every((l) => hasLine(def, ...l)));
  check("the title says SECTION A–A", def.ents.some((k) => k.type === "text" && k.value === "SECTION A–A"));
  await shot("01-section");
  // on screen: the cut wall is filled (grey), the room between is empty, the mark's line is drawn in plan
  check("on screen: a cut wall of the drawing is filled, the wall seen beyond is not", await darkNear(S(500, -8000 + 1500), 2) && !(await darkNear(S(2000, -8000 + 1500), 3)));
  check("on screen: the section line in plan", await darkNear(S(-400, 2000), 2));

  // 4 the mark selected: Properties says Up to date
  await click(S(-400, 2000).x, S(-400, 2000).y); await sleep(250);
  check("the mark selected: Properties shows a section, named A, Up to date", (await propsType()).startsWith("Section mark") && await valueOf("pr-sec-name") === "A"
    && await textOf('[data-testid="pr-sec-state"]') === "Up to date", `${await propsType()} ${await textOf('[data-testid="pr-sec-state"]')}`);

  // 5 the window erased: Out of date; Update: Up to date, the window gone from the drawing, the block's revision 2
  await focusCanvas();
  await cmd("ERASE"); await click(S(4500, 4000).x, S(4500, 4000).y); await sleep(150); await key("Enter"); await sleep(200);
  await save();
  check("the window is erased", (await byType("opening")).length === 1, await lastLines(2));
  await click(S(-400, 2000).x, S(-400, 2000).y); await sleep(250);
  check("the plan changed: Properties says Out of date", await textOf('[data-testid="pr-sec-state"]') === "Out of date", await textOf('[data-testid="pr-sec-state"]'));
  await clickId("pr-sec-update");
  await free(); await sleep(200); await save();
  A = await markOf("A"); def = await blockOf(A);
  check("Update: Up to date again; the window is gone from the drawing; revision 2", await textOf('[data-testid="pr-sec-state"]') === "Up to date"
    && !WINDOW.some((l) => hasLine(def, ...l)) && def.rev === 2, `${await textOf('[data-testid="pr-sec-state"]')} rev ${def.rev}`);
  await shot("02-updated");

  // 6 Ctrl+Z takes the update back: revision 1, the window's lines are back in the drawing (the window itself is still erased)
  await undo();
  A = await markOf("A"); def = await blockOf(A);
  check("Ctrl+Z: the drawing as it was (revision 1, the window in it)", def.rev === 1 && WINDOW.every((l) => hasLine(def, ...l)), `rev ${def.rev}`);

  // 7 renamed B in Properties: the block's name and the title change at once, still up to date with respect to the model
  await click(S(-400, 2000).x, S(-400, 2000).y); await sleep(250);
  await typeInto("pr-sec-name", "B"); await sleep(250); await save();
  const B = await markOf("B");
  def = B && await blockOf(B);
  check("renamed B: block SECTION B-B, title SECTION B–B", def?.name === "SECTION B-B" && def.ents.some((k) => k.type === "text" && k.value === "SECTION B–B"), def?.name);

  // 8 Flip: looking south; Out of date; Update: the door in the south wall seen (X = 6500 − x: 1550 … 2450, 0 … 2100)
  await clickId("pr-sec-flip"); await sleep(250);
  check("Flip: looks right of its line; Out of date", await textOf('[data-testid="pr-sec-side"]') === "Right of its line" && await textOf('[data-testid="pr-sec-state"]') === "Out of date");
  await clickId("pr-sec-update"); await free(); await sleep(200); await save();
  def = await blockOf(await markOf("B"));
  check("updated looking south: the door in the far wall, X 1550 … 2450", DOOR.every((l) => hasLine(def, ...l)) && JSON.stringify(cutBoxes(def).filter((b) => b.endsWith("x0..3000"))) === JSON.stringify(["3385..3615x0..3000", "385..615x0..3000", "6385..6615x0..3000"]),
    JSON.stringify(cutBoxes(def)));
  await shot("03-flipped");

  // 9 Elevations in the living room: four drawings 1 … 4 in a row, titled with the room's name
  await focusCanvas();
  await tool("Elevations"); await sleep(200);
  check("Elevations asks for a point in a room", /inside a room/.test(await prompt()), await prompt());
  await click(S(1500, 2000).x, S(1500, 2000).y); await sleep(200);
  await cmd("-1500,-11000");
  await free(); await sleep(200); await save();
  const els = (await byType("section")).filter((m) => m.kind === "elevation");
  const d9 = await docOf();
  check("four interior elevations 1 … 4 of LIVING, each with its drawing", els.map((m) => m.name).join() === "1,2,3,4"
    && els.every((m) => d9.blocks[m.blk]?.ents.some((k) => k.type === "text" && k.value === `ELEVATION ${m.name} — LIVING`)), els.map((m) => m.name).join());
  // looking north from 1500,2000: the cut left wall X 0 … 230 and the partition X 3000 … 3230 (the line runs x −115 … 3115)
  const e1 = d9.blocks[els[0].blk];
  check("elevation 1 (north): the left wall and the partition cut, the floor and ceiling between them", ["0..230x0..3000", "230..3000x-50..0", "230..3000x2700..2712.5", "3000..3230x0..3000"].every((b) => cutBoxes(e1).includes(b)), JSON.stringify(cutBoxes(e1)));
  await shot("04-elevations");
} catch (err) {
  check("test run completed without a crash", false, err.stack || String(err));
} finally {
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed. Screenshots: ${OUT}`);
  try { ws?.close(); } catch { /* closed */ }
  edge.kill();
  await removeProfile(profile);
  process.exit(failed ? 1 : 0);
}
