// Mood Design Studio — Phase 8e (headless Edge; real mouse and keys): 3D solids drawn by hand. The 3D Modeling tab's Box,
// Extrude and Revolve (and the Draw menu's); a box from the ribbon, drawn in plan, picked by a click inside it, its height
// changed in Properties (volume shown); a circle extruded; a vase profile revolved upright; Ctrl+Z / Ctrl+Y; the 3D view's
// solids and their volumes (worked out by hand); GLTFOUT's Solids; a section through the box.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_solids.mjs [outDir]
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
const PORT = 9382;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-solids");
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

  // 1 where they are: 3D Modeling › Create (no longer "coming later"), the Draw menu
  const labels = () => evaluate("[...document.querySelectorAll('.mds-rbody .mds-tool')].map((b) => ({ t: b.textContent.trim() || b.title, off: b.disabled || b.classList.contains('soon') }))");
  await tab("3D Modeling"); await sleep(100);
  const L1 = await labels();
  const live = ["Box", "Extrude", "Revolve"].map((n) => L1.find((x) => x.t.startsWith(n)));
  check("Box, Extrude and Revolve are working tools on the 3D Modeling tab, and the ribbon fits", live.every((x) => x && !x.off) && await ribbonFits(), JSON.stringify(live));
  const inDraw = await evaluate("(() => { const b = [...document.querySelectorAll('.mds-menu > button')].find((x) => x.textContent === 'Draw'); b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return true; })()");
  await sleep(150);
  const drawItems = await evaluate("[...document.querySelectorAll('.mds-dropdown button')].map((b) => b.textContent).filter((t) => /3D solid/.test(t))");
  await key("Escape"); await focusCanvas();
  check("the Draw menu has Box, Extrude and Revolve (3D solid)", inDraw && drawItems.length === 3, JSON.stringify(drawItems));

  // 2 a box from the ribbon: corners 0,0 and 1000,600, 750 high
  await tab("3D Modeling"); await tool("Box"); await sleep(100);
  check("Box asks for its first corner", /Specify first corner/.test(await prompt()), await prompt());
  await cmd("0,0", "1000,600", "750");
  await save();
  let box = (await byType("solid"))[0];
  check("Box: a solid 1000 × 600 × 750 at 0,0", box && box.kind === "box" && box.p.x === 0 && box.p.y === 0 && box.w === 1000 && box.d === 600 && box.h === 750, JSON.stringify(box));

  // 3 in plan: its outline drawn; a click inside it picks it; Properties: 3D solid, Box, its volume; the height changed there
  await cmd("ZOOM", "E"); await sleep(200);
  const at = await viewOf({ minX: 0, minY: 0, maxX: 1000, maxY: 600 });
  check("the box is drawn in plan (its outline)", await darkNear(at(1000, 300)) && await darkNear(at(500, 0)) && await darkNear(at(0, 300)));
  const inside = at(500, 300);
  await click(inside.x, inside.y); await sleep(200);
  const props = await textOf(".mds-props");
  check("a click inside the box picks it: Properties shows a 3D solid, Box, 0.450 m³", (await propsType()) === "3D solid" && /Box/.test(props) && /0\.450 m³/.test(props), (await propsType()) + " | " + props.replace(/\n/g, " ").slice(0, 300));
  await typeInto("pr-solid-height", "900"); await save();
  box = (await byType("solid"))[0];
  check("its height changed in Properties: 900, volume 1000 × 600 × 900 = 0.540 m³", box.h === 900 && /0\.540 m³/.test(await textOf(".mds-props")), String(box.h));
  await focusCanvas();

  // 4 a circle r 300 extruded 1200 from the ribbon (the circle used up)
  await cmd("CIRCLE", "3000,300", "300");
  await tab("3D Modeling"); await tool("Extrude"); await sleep(100);
  await cmd("L", "", "1200");
  await save();
  const ex = (await byType("solid"))[1];
  check("Extrude: the circle became a solid 1200 high; the circle is gone", ex && ex.kind === "extrude" && ex.h === 1200 && !(await byType("circle")).length, JSON.stringify(ex && { kind: ex.kind, h: ex.h }));

  // 5 a vase profile beside its axis 5000,0 → 5000,400, revolved upright from the ribbon
  await cmd("PLINE", "5000,0", "5150,0", "5150,100", "5100,400", "5000,400", "C");
  await tab("3D Modeling"); await tool("Revolve"); await sleep(100);
  await cmd("L", "", "5000,0", "5000,400", "U", "");
  await save();
  let vase = (await byType("solid"))[2];
  check("Revolve Upright: a full turn standing at 5000,0", vase && vase.kind === "revolve" && vase.up === true && Math.abs(vase.ang - 2 * Math.PI) < 1e-12 && vase.a.x === 5000 && vase.a.y === 0, JSON.stringify(vase && { up: vase.up, ang: vase.ang, a: vase.a }));

  // 6 Ctrl+Z: the profile comes back and the solid goes, in one step; Ctrl+Y: the solid again
  await undo();
  const afterUndo = { solids: (await byType("solid")).length, plines: (await byType("polyline")).length };
  await focusCanvas(); await key("y", { modifiers: 2 }); await sleep(150); await save();
  const afterRedo = { solids: (await byType("solid")).length, plines: (await byType("polyline")).length };
  check("Ctrl+Z gives the profile back (one step); Ctrl+Y the solid", afterUndo.solids === 2 && afterUndo.plines === 1 && afterRedo.solids === 3 && afterRedo.plines === 0, JSON.stringify({ afterUndo, afterRedo }));
  vase = (await byType("solid"))[2];

  // 7 the 3D view: three solids, their volumes as worked out by hand
  //   box 1000 × 600 × 900 = 540 000 000; the circle in 3D has 56 sides (each half ⌈π / (2 acos(1 − 0.5 / 300))⌉ = 28):
  //   28 × 300² × sin(2π / 56) × 1200; the vase (a cylinder r 150 × 100 under a frustum 150 → 100 × 300; ∫∫ X dA =
  //   3 500 000) turned in 39 steps: 39 sin(2π / 39) × 3 500 000
  await tab("3D Modeling"); await tool("3D view");
  check("the 3D view shows the three solids", await waitFor("!!window.__mds3d && window.__mds3d.stats.solids === 3", 30000), await textOf('[data-testid="v3d-info"]'));
  const parts = await evaluate("window.__mds3d.parts.filter((p) => p.type === 'solid')");
  const vol = Object.fromEntries(parts.map((p) => [p.id, p.volume]));
  const want = { [box.id]: 540e6, [ex.id]: 28 * 9e4 * Math.sin((2 * Math.PI) / 56) * 1200, [vase.id]: 39 * Math.sin((2 * Math.PI) / 39) * 3.5e6 };
  check("their volumes: the box 0.54 m³, the cylinder and the vase as their sides give", Object.entries(want).every(([id, v]) => Math.abs(vol[id] - v) <= v * 1e-6), JSON.stringify({ vol, want }));
  const vb = parts.find((p) => p.id === vase.id)?.bbox;
  check("the vase stands at 5000,0, 400 high, 150 round", vb && near(vb.min[2], 0, 1e-6) && near(vb.max[2], 400, 1e-6) && near(vb.max[0], 5150, 1e-6), JSON.stringify(vb));
  check("the 3D view's line says 3 solids", /3 solids/.test(await textOf('[data-testid="v3d-info"]')), await textOf('[data-testid="v3d-info"]'));
  await shot("01-3d-view");
  await clickId("v3d-close"); await sleep(150); await focusCanvas();

  // 8 GLTFOUT: a Solids group of three objects; the box where it is in the plan (in metres, about the model's middle)
  const before = glbTimes();
  await cmd("GLTFOUT");
  const f = await newGlb(before);
  const { json } = readGlb(f.bytes);
  const solidsNode = json.nodes.find((n) => n.name === "Solids");
  check("GLTFOUT: the file holds a Solids group of 3 (Box, Extrusion, Revolved solid)", solidsNode && solidsNode.children.map((k) => json.nodes[k].name.replace(/ e\d+$/, "")).join() === "Box,Extrusion,Revolved solid",
    JSON.stringify(solidsNode && solidsNode.children.map((k) => json.nodes[k].name)));
  const g = await loadThree(f.bytes);
  const [ox, oy] = json.scenes[0].extras.originMm;
  const bn = g.scene.getObjectByName("Solids").children.find((c) => /^Box[ _]/.test(c.name));        // three.js writes spaces in names as _
  const bb = new THREE.Box3().setFromObject(bn);
  // x (0 … 1000 − ox) / 1000; z = −(y − oy) / 1000 for y 0 … 600; y 0 … 0.9
  check("three.js's loader opens it: the box 1 × 0.9 × 0.6 m where the plan has it", near(bb.min.x, -ox / 1000) && near(bb.max.x, (1000 - ox) / 1000) && near(bb.min.y, 0) && near(bb.max.y, 0.9) && near(bb.min.z, -(600 - oy) / 1000) && near(bb.max.z, oy / 1000),
    JSON.stringify([bb.min, bb.max, ox, oy]));

  // 9 a section through the box (y = 300, x −500 … 1500, looking north): the cut X 500 … 1500, 0 … 900
  await cmd("SECTION", "-500,300", "1500,300", "500,500", "", "", "0,-3000");
  await free(); await save();
  const doc = await docOf();
  const mark = Object.values(doc.entities).find((e) => e.type === "section");
  const cut = mark ? doc.blocks[mark.blk].ents.filter((k) => k.type === "polyline") : [];
  const xs = cut.flatMap((k) => k.pts.map((p) => p.x)), ys = cut.flatMap((k) => k.pts.map((p) => p.y));
  check("a section through the box cuts it: X 500 … 1500, height 0 … 900", cut.length === 1 && near(Math.min(...xs), 500, 1e-3) && near(Math.max(...xs), 1500, 1e-3) && near(Math.min(...ys), 0, 1e-3) && near(Math.max(...ys), 900, 1e-3),
    JSON.stringify({ n: cut.length, x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)] }));
  await cmd("ZOOM", "E"); await sleep(300);
  await shot("02-plan-and-section");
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
