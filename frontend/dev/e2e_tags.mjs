// Mood Design Studio — door and window marks and tags (headless Edge; real mouse and keys). Architecture › Tags; Door tag All
// (each tag where worked out by hand, drawn); Window tag by a real click on the window; a mark typed in Properties shows on
// the tag; a tag picked by a click; the door slid in Properties (its tag follows); the door deleted with the Delete key (its
// tag goes) and Ctrl+Z (both back); the door schedule's Mark column.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_tags.mjs [outDir]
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
const PORT = 9383;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-tags");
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

  // 1 Architecture › Tags: Door tag and Window tag, working; the ribbon fits
  await tab("Architecture"); await sleep(100);
  const L1 = await evaluate("[...document.querySelectorAll('.mds-rbody .mds-tool')].map((b) => ({ t: b.textContent.trim() || b.title, off: b.disabled || b.classList.contains('soon') }))");
  const tl = ["Door tag", "Window tag"].map((n) => L1.find((x) => x.t.startsWith(n)));
  check("Architecture › Tags has Door tag and Window tag, and the ribbon fits", tl.every((x) => x && !x.off) && await ribbonFits(), JSON.stringify(tl));

  // 2 a 6000 × 4000 room of 230 walls; a 900 door and a 750 door in the south wall, a 1200 window in the west wall
  await cmd("WALL", "J", "C", "W", "230", "H", "3000", "0,0", "6000,0", "6000,4000", "0,4000", "C");
  await cmd("DOOR", "W", "900", "H", "2100", "S", "SI", "1500,0", "", "");
  await cmd("DOOR", "W", "750", "4500,0", "", "");
  await cmd("WINDOW", "W", "1200", "H", "1200", "SI", "900", "S", "CA", "0,2000", "");
  await cmd("ROOM", "HALL", "3000,2000");
  await cmd("ZOOM", "E"); await sleep(200); await save();

  // 3 Door tag, All: D1 (the 900) 115 + 0.45 × 900 = 520 in; D2 (the 750) 115 + 337.5 = 452.5 in; drawn
  await tab("Architecture"); await tool("Door tag"); await sleep(100);
  check("Door tag asks for a door", /Select a door/.test(await prompt()), await prompt());
  await cmd("A", ""); await save();
  let tags = await byType("tag");
  check("All: D1 at 1500,520 and D2 at 4500,452.5", JSON.stringify(tags.map((t) => [t.value, t.p.x, t.p.y])) === JSON.stringify([["D1", 1500, 520], ["D2", 4500, 452.5]]), JSON.stringify(tags.map((t) => [t.value, t.p])));
  const ext = { minX: -115, minY: -115, maxX: 6115, maxY: 4115 };
  const at = await viewOf(ext);
  // the D1 circle's top: r = max(0.95 × 150, 108 + 67.5) = 175.5 above its centre
  check("the tags are drawn (D1's circle)", await darkNear(at(1500, 520 + 175.5), 3) && await darkNear(at(1500 - 175.5, 520), 3));

  // 4 Window tag by a real click on the window (between its glass lines), Enter for its place: W1 415 in
  await tab("Architecture"); await tool("Window tag"); await sleep(100);
  const wp = at(0, 2000);
  await click(wp.x, wp.y); await sleep(100);
  await key("Enter"); await sleep(150); await key("Enter"); await sleep(150); await save();
  const wt = (await byType("tag")).find((t) => t.kind === "window");
  check("a click on the window, Enter: W1 at 415,2000 (the room side)", wt && wt.value === "W1" && wt.p.x === 415 && wt.p.y === 2000, JSON.stringify(wt));

  // 5 the 900 door picked by a click on its leaf; its mark typed in Properties ("MD"): its tag shows MD
  await focusCanvas();
  const leaf = at(1500 - 450 + 40 + 2, 115 + 300);               // the leaf, hinged at the start side, open 90° into the room
  await click(leaf.x, leaf.y); await sleep(200);
  check("a click on the door's leaf selects the door: Properties shows its mark D1", (await propsType()) === "Opening" && (await valueOf("pr-op-mark")) === "D1", `${await propsType()} ${await valueOf("pr-op-mark")}`);
  await typeInto("pr-op-mark", "MD"); await save();
  tags = await byType("tag");
  check("the mark typed in Properties shows on its tag: MD, and the 750 door becomes D1", tags.find((t) => t.p.x === 1500)?.value === "MD" && tags.find((t) => t.p.x === 4500)?.value === "D1", JSON.stringify(tags.map((t) => t.value)));

  // 6 the door slid 500 along its wall in Properties: its tag follows (1500 → 2000)
  const door = (await byType("opening")).find((o) => o.w === 900);
  await typeInto("pr-op-at", String(door.at + 500)); await save();
  tags = await byType("tag");
  check("the door slid 500 in Properties: its tag follows to 2000,520", tags.some((t) => t.value === "MD" && t.p.x === 2000 && t.p.y === 520), JSON.stringify(tags.map((t) => [t.value, t.p])));

  // 7 a click on a tag picks it: Properties shows a Tag with its mark
  await focusCanvas();
  const tp = at(2000 + 175.5, 520);
  await click(tp.x, tp.y); await sleep(200);
  check("a click on a tag's circle picks it: Properties shows Tag, mark MD", (await propsType()) === "Tag" && /MD/.test(await textOf('[data-testid="pr-tag-mark"]')), await propsType());

  // 8 the door deleted (Delete key): its tag goes; Ctrl+Z brings both back
  await focusCanvas();
  const leaf2 = at(2000 - 450 + 40 + 2, 115 + 300);
  await click(leaf2.x, leaf2.y); await sleep(150);
  await key("Delete"); await sleep(200); await save();
  const afterDel = { doors: (await byType("opening")).filter((o) => o.kind === "door").length, tags: (await byType("tag")).length };
  await undo();
  const afterUndo = { doors: (await byType("opening")).filter((o) => o.kind === "door").length, tags: (await byType("tag")).length };
  check("Delete: the door and its tag go together; Ctrl+Z brings both", afterDel.doors === 1 && afterDel.tags === 2 && afterUndo.doors === 2 && afterUndo.tags === 3, JSON.stringify({ afterDel, afterUndo }));

  // 9 the door schedule: a Mark column, D1 (the 750) and MD
  await focusCanvas();
  await cmd("SCHEDULE", "D", "8000,4000"); await save();
  const sch = (await byType("table")).find((t) => t.schedule?.kind === "doors");
  const rows = sch ? sch.cells.slice(1).map((r) => r.join(" | ")) : [];
  check("the door schedule lists the marks: Mark | Type …, D1 750, MD 900", JSON.stringify(rows) === JSON.stringify(["Mark | Type | Width | Height | Number", "D1 | Single door | 750 | 2100 | 1", "MD | Single door | 900 | 2100 | 1", " | Total |  |  | 2"]), JSON.stringify(rows));
  await cmd("ZOOM", "E"); await sleep(300);
  await shot("01-tags");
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
