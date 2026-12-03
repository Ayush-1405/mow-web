// Mood Design Studio — Phase 8c (headless Edge; real mouse and keys): the 3D model exported for rendering (glTF binary).
// Export glTF on the 3D Modeling and Output tabs and in the File menu; a house with a door, a window, a floor, a ceiling, a
// bed and a downlight; GLTFOUT typed → the browser saves "<drawing>.glb"; the file read back here and opened with three.js's
// glTF loader (objects by kind, sizes in metres, materials by name); the 3D view's Export glTF saves what the view shows
// (ceilings and furniture off → none in the file).
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_gltf.mjs [outDir]
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { readGlb } from "../src/studio/core/gltf.js";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9380;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-gltf");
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

try {
  fs.rmSync(DL, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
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
  await send("Page.navigate", { url: URL0 });
  check("the Studio opens", await waitFor("!!document.querySelector('.mds-canvaswrap canvas')", 15000));
  await sleep(500);
  await focusCanvas();
  await cmd("OSMODE", "0");

  // 1 where it is: 3D Modeling › View, Output › Export, the File menu
  const labels = () => evaluate("[...document.querySelectorAll('.mds-rbody .mds-tool')].map((b) => b.textContent.trim() || b.title)");
  await tab("3D Modeling"); await sleep(100);
  const on3d = (await labels()).some((l) => l.startsWith("Export glTF")) && await ribbonFits();
  await tab("Output"); await sleep(100);
  const onOut = (await labels()).some((l) => l.startsWith("glTF (3D)")) && await ribbonFits();
  // the menu opens on mousedown, as the other tests open it
  const inFile = await evaluate("(() => { const b = [...document.querySelectorAll('.mds-menu > button')].find((x) => x.textContent === 'File'); if (!b) return false; b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return true; })()");
  await sleep(150);
  const fileItem = await evaluate("[...document.querySelectorAll('.mds-dropdown button')].some((b) => b.textContent.startsWith('Export glTF (3D, for rendering)'))");
  await key("Escape"); await focusCanvas();
  check("Export glTF is on the 3D Modeling and Output tabs (both fit) and in the File menu", on3d && onOut && inFile && fileItem, JSON.stringify({ on3d, onOut, inFile, fileItem }));

  // 2 two rooms (230 walls 3000 high), a door, a window, LIVING with a floor and a ceiling, a Queen bed, a downlight
  await cmd("WALL", "J", "C", "W", "230", "H", "3000", "0,0", "6000,0", "6000,4000", "0,4000", "C");
  await cmd("WALL", "3000,0", "3000,4000", "");
  await cmd("DOOR", "W", "900", "H", "2100", "S", "SI", "1500,0", "", "");
  await cmd("WINDOW", "W", "1200", "H", "1200", "SI", "900", "S", "CA", "4500,4000", "");
  await cmd("ROOM", "LIVING", "1500,2000");
  await cmd("FLOOR", "F", "Vitrified tile 600 × 600", "O", "0", "1500,2000", "");
  await cmd("CEILING", "1500,2000", "");
  await cmd("SYMBOL", "Queen bed", "1000,1000", "");
  await cmd("SYMBOL", "Downlight", "1500,2500", "");
  await save();

  // 3 GLTFOUT typed: the browser saves the .glb; the command line says what went in it
  let before = glbTimes();
  await cmd("GLTFOUT");
  const f1 = await newGlb(before);
  check("GLTFOUT: the browser saves <drawing>.glb", f1 && /\.glb$/.test(f1.name) && f1.bytes.length > 1000, f1?.name);
  check("the command line says what was exported", /Exported .*\.glb for rendering: 9 objects/.test(await hist()), await lastLines(1));
  const { json } = readGlb(f1.bytes);
  const kinds = json.scenes[0].nodes.map((k) => `${json.nodes[k].name} ${json.nodes[k].children.length}`);
  check("the file: 5 walls, 1 floor, 1 ceiling, 1 piece of furniture, 1 light fitting, each a named object", JSON.stringify(kinds) === JSON.stringify(["Walls 5", "Floors 1", "Ceilings 1", "Furniture 1", "Light fittings 1"]), JSON.stringify(kinds));
  check("materials by the drawing's names: the floor's Vitrified tile 600 × 600; the light fitting glows", json.materials.some((m) => m.name === "Vitrified tile 600 × 600") && json.materials.some((m) => m.emissiveFactor), json.materials.map((m) => m.name).join(", "));
  const g = await loadThree(f1.bytes);
  const box = new THREE.Box3().setFromObject(g.scene);
  // walls 6230 × 4230 × 3000 mm, the floor's build-up 50 below → x ±3.115, y −0.05 … 3, z ±2.115 m
  check("three.js's glTF loader opens it: 6.23 × 3.05 × 4.23 m, Y up, centred", near(box.min.x, -3.115) && near(box.max.x, 3.115) && near(box.min.y, -0.05) && near(box.max.y, 3) && near(box.min.z, -2.115) && near(box.max.z, 2.115),
    JSON.stringify([box.min, box.max]));
  const bed = g.scene.getObjectByName("Furniture")?.children[0];
  const bb = bed && new THREE.Box3().setFromObject(bed);
  // the bed 250 … 1750 × 1000 … 2950 × 0 … 1000 mm → x −2.75 … −1.25, z −0.95 … 1.0, y 0 … 1.0
  check("the bed in the file where it is in the plan: x −2.75 … −1.25, z −0.95 … 1, 1 m high", bb && near(bb.min.x, -2.75) && near(bb.max.x, -1.25) && near(bb.min.z, -0.95) && near(bb.max.z, 1) && near(bb.max.y, 1), bed?.name);

  // 4 the 3D view's Export glTF saves what is shown: ceilings off (as it opens), furniture and fittings off
  await tab("3D Modeling"); await sleep(100);
  await tool("3D view");
  await waitFor("!!window.__mds3d", 30000);
  await clickEl('[data-testid="v3d-symbols"]'); await sleep(300);
  before = glbTimes();
  await clickEl('[data-testid="v3d-export"]');       // a real click: the browser allows a second download after a user's click
  const f2 = await newGlb(before);
  const j2 = f2 && readGlb(f2.bytes).json;
  const k2 = j2 ? j2.scenes[0].nodes.map((k) => j2.nodes[k].name) : [];
  check("the 3D view's Export glTF: walls and the floor only (ceilings and furniture were off)", JSON.stringify(k2) === JSON.stringify(["Walls", "Floors"]), `${f2?.name} ${JSON.stringify(k2)}`);
  await shot("01-exported");
  await clickId("v3d-close");
} catch (err) {
  check("test run completed without a crash", false, err.stack || String(err));
} finally {
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed. Screenshots and files: ${OUT}`);
  try { ws?.close(); } catch { /* closed */ }
  edge.kill();
  await removeProfile(profile);
  process.exit(failed ? 1 : 0);
}
