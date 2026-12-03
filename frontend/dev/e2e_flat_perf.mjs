// Mood Design Studio — Phase 8d (headless Edge, software graphics; real mouse and keys): the full flat (tests/fixtures/flat.mjs:
// two storeys of a 3-bedroom flat, about 340 objects) opened in the Studio and worked with, each step timed against a budget:
// opening it; zooming (one wheel step and its redraw); dragging a partition's grip (walls re-join, rooms, floors and ceilings
// follow); undo; the 3D view (first open, with the kernel) and an orbit; a section through both storeys; the four interior
// elevations of the living room; the glTF export. Times are printed; budgets are what a designer would accept on this machine.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_flat_perf.mjs [outDir]
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { readGlb } from "../src/studio/core/gltf.js";
import { Drawing, createDocument } from "../src/studio/core/document.js";
import { CommandEngine } from "../src/studio/core/commands.js";
import { FLAT } from "../tests/fixtures/flat.mjs";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9381;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-flat");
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
const glbs = () => (fs.existsSync(DL) ? fs.readdirSync(DL).filter((f) => f.endsWith(".glb")) : []);
/** The download folder's .glb files and when each was written (the browser writes a second export of the same name over the first). */
const glbTimes = () => Object.fromEntries(glbs().map((f) => [f, fs.statSync(path.join(DL, f)).mtimeMs]));
/** Wait for a .glb that is new or newly written since `before` (glbTimes()); its name and bytes. */
async function newGlb(before, ms = 20000) {
  for (let t = 0; t < ms; t += 200) {
    const now = glbTimes();
    const f = Object.keys(now).find((x) => !(x in before) || now[x] > before[x]);
    if (f) { await sleep(300); return { name: f, bytes: new Uint8Array(fs.readFileSync(path.join(DL, f))) }; }
    await sleep(200);
  }
  return null;
}
const loadThree = (bytes) => new Promise((resolve, reject) => new GLTFLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "", resolve, reject));
const near = (a, b, eps = 1e-4) => Math.abs(a - b) <= eps;
const DL = path.join(OUT, "downloads");
/** Ten wheel zoom steps on the canvas, each waited out to its redraw; ms per step. */
const ZOOM_STEPS = `(async () => {
    const c = document.querySelectorAll('.mds-canvaswrap canvas')[1] || document.querySelector('.mds-canvaswrap canvas');
    const r = c.getBoundingClientRect(), frame = () => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)));
    await frame();
    const t0 = performance.now();
    for (let i = 0; i < 10; i++) { c.dispatchEvent(new WheelEvent('wheel', { deltaY: i < 5 ? -120 : 120, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true, cancelable: true })); await frame(); }
    return (performance.now() - t0) / 10;
})()`;
const timings = {};
/** Time a step (ms) and check it against its budget. */
async function timed(name, budget, f) {
  const t0 = Date.now();
  const r = await f();
  const ms = Date.now() - t0;
  timings[name] = ms;
  // the step's own result: true (or an object such as the saved file) = it did what it should; false, null or a message = not
  const ok = typeof r === "string" ? false : r !== false && r != null;
  check(`${name}: ${ms} ms (budget ${budget} ms)`, ms <= budget && ok, typeof r === "string" ? r : "");
  return r;
}
/** The flat built in node (the same commands the unit test types), as the drawing the page opens with. */
function flatDoc() {
  const drawing = new Drawing(createDocument());
  let sel = [];
  const eng = new CommandEngine({ drawing, units: () => ({ format: "mm", precision: 2 }), view: { pickTolerance: () => 2, zoomExtents() {}, zoomBy() {}, zoomWindow() {}, panBy() {} },
    selection: () => sel, setSelection: (i) => { sel = i; }, clipboard: { get: () => [], blocks: () => [], set() {} }, host: () => {}, onLog: () => {} });
  for (const c of FLAT) for (const t of c) eng.submitText(t);
  return drawing.toJSON();
}

try {
  fs.rmSync(DL, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
  const doc = flatDoc();
  ws = new WebSocket(await connect());
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.method === "Page.javascriptDialogOpening") { send("Page.handleJavaScriptDialog", { accept: true }); return; }
    if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); if (d.error) p.reject(new Error(d.error.message)); else p.resolve(d.result); }
  };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: DL });
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  // the baseline: an empty drawing's zoom step
  await send("Page.navigate", { url: URL0 });
  await waitFor("!!document.querySelector('.mds-canvaswrap canvas')", 15000); await sleep(800);
  const baseStep = await evaluate(ZOOM_STEPS);
  // the test page's drawing starts as the flat (dev/fakeApi.js reads window.__mdsSeedDoc)
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__mdsSeedDoc = ${JSON.stringify(doc)};` });
  const n = doc.order.length;

  // 1 open: the page loads and draws the flat
  await timed(`open the flat (${n} objects) and draw it`, 6000, async () => { await send("Page.navigate", { url: URL0 }); return waitFor(`(() => { const m = document.body.innerText.match(/(\\d+) objects/); return !!m && +m[1] === ${n}; })()`, 20000); });
  await sleep(500);
  await focusCanvas();
  await cmd("OSMODE", "0");
  await cmd("Z", "E");
  const S = await viewOf({ minX: -115, minY: -115, maxX: 12115, maxY: 10115 });
  await shot("01-flat");

  // 2 zoom: ten wheel steps, each with its redraw (measured in the page, frame by frame), less the same on an empty drawing (the
  // headless browser's own frame pacing); MDS_PROFILE=1 prints where the time goes
  if (process.env.MDS_PROFILE) { await send("Profiler.enable"); await send("Profiler.setSamplingInterval", { interval: 200 }); await send("Profiler.start"); }
  const perStep = await evaluate(ZOOM_STEPS);

  if (process.env.MDS_PROFILE) {
    const { profile: prof } = await send("Profiler.stop");
    const self = new Map(), dt = prof.timeDeltas, byId = new Map(prof.nodes.map((nd) => [nd.id, nd]));
    prof.samples.forEach((id, i) => { const nd = byId.get(id); const k = `${nd.callFrame.functionName || "(anon)"} ${nd.callFrame.url.split("/").pop()}:${nd.callFrame.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0)); });
    console.log("# self time (ms) during the zoom steps:");
    for (const [k, us] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 18)) console.log(`#   ${(us / 1000).toFixed(1).padStart(7)}  ${k}`);
  }
  timings["zoom step with redraw"] = Math.round(perStep);
  timings["zoom step, empty drawing (this browser's frame pacing)"] = Math.round(baseStep);
  check(`a zoom step with its redraw: ${Math.round(perStep)} ms, of which the flat adds ${Math.round(perStep - baseStep)} ms (budget 50 ms over the empty drawing's ${Math.round(baseStep)} ms)`, perStep - baseStep <= 50);
  await cmd("Z", "E");

  // 3 move the partition at x = 4000 40 to the west (typed, so the result is exact): its faces 3902.5 … 4017.5 still hold the
  // walls that end at 4000, so they stay joined; BED 2 and BED 1 shrink
  await click(S(4000, 3600).x, S(4000, 3600).y); await sleep(200);
  check("the partition is selected", (await propsType()).startsWith("Wall"), await propsType());
  await timed("move a partition (walls, rooms, floors, ceilings follow)", 1500, async () => {
    await cmd("MOVE", "0,0", "-40,0"); await free(); await save();
    const cur = (await docOf()).currentLevel;
    const rooms = (await byType("room")).filter((r) => r.name === "BED 2" && (!r.level || r.level === cur));
    // BED 2: 115 … 3902.5 × 115 … 4942.5 → 3787.5 × 4827.5
    return rooms.length === 1 && Math.abs(rooms[0].geom.area - 3787.5 * 4827.5) < 1 ? true : `BED 2 ${rooms[0]?.geom.area}`;
  });
  await timed("undo it", 1000, async () => { await undo(); const cur = (await docOf()).currentLevel; const r = (await byType("room")).find((x) => x.name === "BED 2" && (!x.level || x.level === cur)); return Math.abs(r.geom.area - 3827.5 * 4827.5) < 1; });
  await focusCanvas();

  // 4 the 3D view: first open (kernel download and set-up, the model built and drawn), then an orbit
  await tab("3D Modeling"); await sleep(100);
  await timed("open the 3D view (first time: the kernel too)", 8000, async () => { await tool("3D view"); return waitFor("!!window.__mds3d", 30000); });
  const s3 = await evaluate("window.__mds3d.stats");
  console.log(`# 3D: ${JSON.stringify(s3)}`);
  check("the 3D model of the flat: 24 walls, 36 openings, 16 floors, 134 symbols", s3.walls === 24 && s3.openings === 36 && s3.floors === 16 && s3.furniture + s3.lights + s3.points === 134, JSON.stringify(s3));
  const R0 = await evaluate("(() => { const r = document.querySelector('[data-testid=v3d-canvas]').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()");
  await timed("orbit the 3D view (a drag)", 2000, async () => { await drag({ x: R0.x + R0.w * 0.5, y: R0.y + R0.h * 0.5 }, { x: R0.x + R0.w * 0.7, y: R0.y + R0.h * 0.45 }); return true; });
  await shot("02-3d");

  // 5 export for rendering from the 3D view
  let before = glbTimes();
  const g = await timed("export glTF of what the view shows", 5000, async () => { await clickEl('[data-testid="v3d-export"]'); return newGlb(before); });
  if (g && g.bytes) {
    const { json } = readGlb(g.bytes);
    const gl = await loadThree(g.bytes);
    const box = new THREE.Box3().setFromObject(gl.scene);
    // two storeys: walls 0 … 6000 high (the floor build-up 50 below) → y −0.05 … 6; the plan 12230 × 10230 → x ±6.115, z ±5.115
    check("the exported flat: two storeys, 12.23 × 6.05 × 10.23 m, opened by three.js", near(box.min.y, -0.05) && near(box.max.y, 6) && near(box.max.x, 6.115) && near(box.max.z, 5.115),
      `${JSON.stringify([box.min, box.max])} ${json.nodes.length} nodes, ${Math.round(g.bytes.length / 1024)} KB`);
    timings["glTF size (KB)"] = Math.round(g.bytes.length / 1024);
  }
  await clickId("v3d-close"); await sleep(200);
  await focusCanvas();

  // 6 a section through both storeys at y = 2500, then the living room's interior elevations
  await timed("a section through both storeys", 5000, async () => { await cmd("SECTION", "-500,2500", "12500,2500", "6000,4000", "", "", "0,-9000"); return free(); });
  await save();
  const A = (await byType("section")).find((m) => m.name === "A");
  const defA = A && (await docOf()).blocks[A.blk];
  // the same cut as the unit test works out by hand (tests/studio_flat_perf.test.mjs): 8 outlines of structure (walls, beam)
  const r1 = (v) => Math.round(v * 10) / 10;
  const cutBoxes = defA ? defA.ents.filter((k) => k.type === "polyline" && k.closed).map((k) => { const xs = k.pts.map((q) => q.x), ys = k.pts.map((q) => q.y); return `${r1(Math.min(...xs))}..${r1(Math.max(...xs))}x${r1(Math.min(...ys))}..${r1(Math.max(...ys))}`; }) : [];
  const want = ["385..615x0..6000", "12385..12615x0..900", "12385..12615x2100..3900", "12385..12615x5100..6000", "4442.5..4557.5x2100..3000", "4442.5..4557.5x5100..6000", "8385..8615x2550..3000", "8385..8615x5550..6000"];
  check("the section's cut: the outer walls (the east one around LIVING's windows), the partition over BED 2's door, the beam, both storeys", want.every((b) => cutBoxes.includes(b)), JSON.stringify(cutBoxes));
  await timed("4 interior elevations of the living room", 5000, async () => { await cmd("ELEVATION"); await click(S(8000, 2750).x, S(8000, 2750).y); await sleep(100); await cmd("16000,-9000"); return free(); });
  await save();
  check("four elevations made", (await byType("section")).filter((m) => m.kind === "elevation").length === 4, await lastLines(1));
  await cmd("Z", "E"); await sleep(300);
  await shot("03-sections");
  console.log(`# full flat in the browser: ${JSON.stringify(timings)}`);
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
