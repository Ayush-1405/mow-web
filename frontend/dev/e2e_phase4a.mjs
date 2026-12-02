// Mood Design Studio — calculator, LENGTHEN and CHAMFER (distance / polyline) in a REAL browser: typed calculations,
// ribbon buttons, objects picked with the mouse, undo. Headless Edge, real mouse and keyboard.
//   npx vite --config vite.harness.config.js   (other terminal), then: node dev/e2e_phase4a.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const URL0 = "http://localhost:5199/dev/studio-harness.html";
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-p4a");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 1000;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mds-edge-"));
const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", "--remote-debugging-port=9341", `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
let ws, msgId = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch("http://127.0.0.1:9341/json/list")).json(); const page = list.find((t) => t.type === "page"); if (page) return page.webSocketDebuggerUrl; } catch { /* starting */ }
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

  // a wall typed with a calculation: @2400-2*18,0
  await cmd("L", "0,0", "@2400-2*18,0", "");
  await save();
  let e = await ents();
  const wall = e.find((x) => x.type === "line");
  check("LINE with a typed calculation @2400-2*18,0 ends at x = 2364", wall && Math.abs(wall.b.x - 2364) < 1e-9, wall ? String(wall.b.x) : "no line");

  await cmd("ZOOM", "-1000,-1500", "7000,3500");
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const k = Math.min((rect.w * 0.96) / 8000, (rect.h * 0.96) / 5000);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 3000) * k, y: rect.y + rect.h / 2 - (y - 1000) * k });
  const ribbon = async (label) => {
    const ok = await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)} && !b.disabled && b.closest('.mds-ribbon')); if (!b) return false; b.click(); return true; })()`);
    if (!ok) throw new Error("ribbon button not found: " + label);
    await sleep(120);
  };

  // LENGTHEN from the ribbon: DElta 500, click near the right end
  await ribbon("Lengthen");
  await cmd("DE", "500");
  let p = S(2250, 0); await click(p.x, p.y); await sleep(100);
  await key("Enter"); await sleep(100);
  await save();
  e = await ents();
  let w2 = e.find((x) => x.id === wall.id);
  check("LENGTHEN DE 500 (ribbon, click near the end): the wall now ends at x = 2864", w2 && Math.abs(w2.b.x - 2864) < 1e-9 && w2.a.x === 0, w2 ? `${w2.a.x} -> ${w2.b.x}` : "");

  // CHAMFER 100 / 100 between two lines, picked with the mouse
  await cmd("L", "200,1500", "3000,1500", "");
  await cmd("L", "200,1500", "200,3300", "");
  await ribbon("Chamfer");
  await cmd("D", "100", "100");
  p = S(1500, 1500); await click(p.x, p.y); await sleep(80);
  p = S(200, 2500); await click(p.x, p.y); await sleep(120);
  await save();
  e = await ents();
  const has = (l, q) => Math.hypot(l.a.x - q.x, l.a.y - q.y) < 1e-9 || Math.hypot(l.b.x - q.x, l.b.y - q.y) < 1e-9;
  check("CHAMFER D 100/100 by mouse: a cut from (300,1500) to (200,1600)", e.some((l) => l.type === "line" && has(l, { x: 300, y: 1500 }) && has(l, { x: 200, y: 1600 })));

  // CHAMFER Polyline on a rectangle (distances kept from before)
  await cmd("REC", "4000,0", "6000,2000");
  await ribbon("Chamfer");
  await cmd("P");
  p = S(5000, 0); await click(p.x, p.y); await sleep(150);
  await save();
  e = await ents();
  let pl = e.find((x) => x.type === "polyline");
  const area = (q) => { let s = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += a.x * b.y - b.x * a.y; } return Math.abs(s) / 2; };
  check("CHAMFER P: all 4 rectangle corners cut, area 4,000,000 − 4 × 5,000", pl && pl.pts.length === 8 && Math.abs(area(pl.pts) - 3980000) < 1e-6, pl ? `${pl.pts.length} points, area ${area(pl.pts)}` : "");
  await key("z", { modifiers: 2, code: "KeyZ" }); await sleep(150); await save();
  e = await ents(); pl = e.find((x) => x.type === "polyline");
  check("Ctrl+Z puts the rectangle corners back in one step", pl && pl.pts.length === 4);
  await shot("p4a-chamfer-lengthen");

  // CAL from the ribbon
  await ribbon("Calculator");
  await cmd("8 ft + 6 in", "sqrt(3000² + 4000²)");
  await key("Enter"); await sleep(100);
  const text = await evaluate("document.body.innerText");
  check("Calculator: 8 ft + 6 in = 2590.80 mm and sqrt(3000² + 4000²) = 5000 shown in the command history", text.includes("= 2590.80 mm") && text.includes("= 5000"));
  await shot("p4a-calc");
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
