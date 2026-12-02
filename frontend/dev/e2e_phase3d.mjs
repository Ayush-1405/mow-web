// Mood Design Studio — Phase 3 batch 4 in a REAL browser: an associative dimension follows a wall dragged by its grip,
// Parallel constraint from the Parametric ribbon, PLINE with an arc segment, FILLET Polyline. Headless Edge, real mouse.
//   npx vite --config vite.harness.config.js   (other terminal), then: node dev/e2e_phase3d.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const URL0 = "http://localhost:5199/dev/studio-harness.html";
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-p3d");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 1000;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mds-edge-"));
const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", "--remote-debugging-port=9339", `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
let ws, msgId = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch("http://127.0.0.1:9339/json/list")).json(); const page = list.find((t) => t.type === "page"); if (page) return page.webSocketDebuggerUrl; } catch { /* starting */ }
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
const VK = { Enter: 13, Escape: 27 };
async function key(k, { modifiers = 0, code } = {}) {
  const base = { key: k, code: code || k, windowsVirtualKeyCode: VK[k] || k.toUpperCase().charCodeAt(0), modifiers };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(k === "Enter" ? { text: "\r" } : {}) });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base }); await sleep(25);
}
async function type(text) {
  for (const c of text) {
    const sp = c === " " ? { code: "Space", windowsVirtualKeyCode: 32 } : {};
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: c, text: c, unmodifiedText: c, ...sp });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: c, ...sp });
  }
  await sleep(20);
}
async function cmd(...inputs) { for (const t of inputs) { if (t) await type(t); await key("Enter"); await sleep(50); } }
const store = () => evaluate("JSON.parse(JSON.stringify(window.__mdsStore))");
const ents = async () => { const s = await store(); const d = s.drawings["dwg-1"].data; return d.order.map((k) => d.entities[k]); };
async function save() { await key("s", { modifiers: 2, code: "KeyS" }); await sleep(300); }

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
  for (let i = 0; i < 60 && !(await evaluate("!!document.querySelector('.mds-canvaswrap canvas')")); i++) await sleep(200);
  await sleep(500);

  // a wall, and a second line for constraints
  await cmd("L", "0,0", "4000,0", "");
  await cmd("L", "0,1500", "3000,3000", "");
  await cmd("ZOOM", "-1000,-1500", "7000,3500");
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const k = Math.min((rect.w * 0.96) / 8000, (rect.h * 0.96) / 5000);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 3000) * k, y: rect.y + rect.h / 2 - (y - 1000) * k });
  async function drag(from, to) {
    await mouse("mouseMoved", from.x, from.y); await sleep(60);
    await mouse("mousePressed", from.x, from.y, { button: "left", clickCount: 1, buttons: 1 });
    for (let i = 1; i <= 6; i++) { await mouse("mouseMoved", from.x + ((to.x - from.x) * i) / 6, from.y + ((to.y - from.y) * i) / 6, { buttons: 1 }); await sleep(30); }
    await mouse("mouseReleased", to.x, to.y, { button: "left", clickCount: 1 }); await sleep(150);
  }

  // DIMLINEAR by clicking the wall's two ends (endpoint snap): the dimension is attached
  await cmd("DLI");
  let p = S(2, 3); await click(p.x, p.y);
  p = S(3997, -2); await click(p.x, p.y);
  p = S(2000, -700); await click(p.x, p.y);
  await sleep(100); await save();
  let e = await ents();
  let dm = e.find((x) => x.type === "dim");
  check("DIMLINEAR by clicking the wall's ends: attached to the wall (associative)", dm && dm.assoc?.p1 && dm.assoc?.p2, dm ? JSON.stringify(dm.assoc) : "no dim");

  // select the wall and drag its right end grip to x = 5000 (typed grid would be exact: use endpoint of nothing -> raw), then check the dim
  p = S(2000, 0); await click(p.x, p.y); await sleep(100);
  await drag(S(4000, 0), S(5000, 0));
  await save();
  e = await ents();
  const wall = e.find((x) => x.type === "line" && x.a.y === 0 && x.a.x === 0);
  dm = e.find((x) => x.type === "dim");
  check("dragging the wall's end grip: the dimension follows and measures the new length",
    wall && dm && Math.abs(dm.p2.x - wall.b.x) < 1e-6 && Math.abs(dm.p2.y - wall.b.y) < 1e-6 && Math.abs(wall.b.x - 5000) < 100,
    wall && dm ? `wall end ${wall.b.x.toFixed(1)}, dim point ${dm.p2.x.toFixed(1)}` : "missing");
  await key("Escape");

  // Parametric ribbon: Parallel by clicking the wall then the sloping line
  await evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Parametric' && b.className.includes('mds-rtab')).click()");
  await sleep(150);
  await evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Parallel' && !b.disabled).click()");
  await sleep(100);
  p = S(1500, 0); await click(p.x, p.y);
  p = S(1500, 2250); await click(p.x, p.y);
  await sleep(100); await save();
  e = await ents();
  const slope = e.find((x) => x.type === "line" && !(x.a.y === 0 && x.a.x === 0));
  const w2 = e.find((x) => x.type === "line" && x.a.y === 0 && x.a.x === 0);
  const cr = slope && w2 ? Math.abs((slope.b.x - slope.a.x) * (w2.b.y - w2.a.y) - (slope.b.y - slope.a.y) * (w2.b.x - w2.a.x)) / (Math.hypot(slope.b.x - slope.a.x, slope.b.y - slope.a.y) * Math.hypot(w2.b.x - w2.a.x, w2.b.y - w2.a.y)) : 1;
  check("Parallel from the Parametric ribbon: the second line turns exactly parallel to the wall", cr < 1e-9,
    `sin(angle between) = ${cr.toExponential(2)}`);
  await shot("p3d-constraints");

  // PLINE with an arc segment, then FILLET P on a rectangle
  await cmd("PL", "5500,2000", "6500,2000", "A", "6500,3000", "L", "5500,3000", "");
  await cmd("REC", "-800,1800", "-200,3000");
  await cmd("F", "R", "150", "P", "-500,1800");
  await save();
  e = await ents();
  const arcPl = e.find((x) => x.type === "polyline" && x.b && x.pts.length === 4 && x.pts[0].x === 5500);
  const fil = e.find((x) => x.type === "polyline" && x.pts.length === 8);
  check("PLINE with A: one polyline with a half-circle segment", arcPl && Math.abs(arcPl.b[1] - 1) < 1e-9);
  check("FILLET P (R150): all four rectangle corners rounded", fil && fil.b.filter((x) => Math.abs(x) > 1e-9).length === 4);
  await cmd("Z", "E"); await sleep(300);
  await shot("p3d-final");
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
