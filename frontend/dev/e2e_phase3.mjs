// Mood Design Studio — Phase 3 tools in a REAL browser (headless Microsoft Edge, DevTools protocol, real mouse + keyboard):
// TRIM / OFFSET / FILLET by clicking objects, TEXT with spaces, DIMLINEAR, a ribbon button, undo. Harness as e2e_studio.mjs:
//   npx vite --config vite.harness.config.js   (other terminal), then: node dev/e2e_phase3.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const URL0 = "http://localhost:5199/dev/studio-harness.html";
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-p3");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 1000;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mds-edge-"));
const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", "--remote-debugging-port=9335", `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
let ws, msgId = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch("http://127.0.0.1:9335/json/list")).json(); const page = list.find((t) => t.type === "page"); if (page) return page.webSocketDebuggerUrl; } catch { /* starting */ }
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

  // a 4200 x 3600 room with a centre line each way
  await cmd("L", "0,0", "4200,0", "4200,3600", "0,3600", "C");
  await cmd("L", "0,1800", "4200,1800", "");
  await cmd("L", "2100,0", "2100,3600", "");
  await cmd("Z", "E");
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const scale = Math.min((rect.w * 0.84) / 4200, (rect.h * 0.84) / 3600);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 2100) * scale, y: rect.y + rect.h / 2 - (y - 1800) * scale });
  await save();
  check("room drawn (6 lines)", (await ents()).length === 6);

  // TRIM by clicking the left half of the horizontal centre line
  await cmd("TR");
  let p = S(1000, 1800); await click(p.x, p.y); await key("Enter"); await sleep(100);
  await save();
  let e = await ents();
  const hor = e.filter((x) => x.type === "line" && Math.abs(x.a.y - 1800) < 1e-6 && Math.abs(x.b.y - 1800) < 1e-6);
  check("TRIM by mouse removes only the clicked part (left half of the centre line)",
    hor.length === 1 && Math.min(hor[0].a.x, hor[0].b.x) === 2100 && Math.max(hor[0].a.x, hor[0].b.x) === 4200, hor.map((l) => `${l.a.x}->${l.b.x}`).join(", "));

  // OFFSET the bottom wall 600 into the room: click it, then click the side
  await cmd("O", "600");
  p = S(3000, 0); await click(p.x, p.y);
  p = S(3000, 300); await click(p.x, p.y);
  await key("Enter"); await sleep(100); await save();
  e = await ents();
  check("OFFSET 600 by mouse makes a parallel 4200 line at y = 600",
    e.some((x) => x.type === "line" && Math.abs(x.a.y - 600) < 1e-6 && Math.abs(x.b.y - 600) < 1e-6 && Math.abs(Math.abs(x.b.x - x.a.x) - 4200) < 1e-6));

  // FILLET radius 300 on the top-left corner: click both walls
  await cmd("F", "R", "300");
  p = S(0, 2600); await click(p.x, p.y);
  p = S(1000, 3600); await click(p.x, p.y);
  await sleep(100); await save();
  e = await ents();
  const arc = e.find((x) => x.type === "arc");
  check("FILLET R300 by mouse rounds the corner (arc centre 300,3300)",
    arc && Math.abs(arc.r - 300) < 1e-6 && Math.abs(arc.c.x - 300) < 1e-6 && Math.abs(arc.c.y - 3300) < 1e-6, arc ? `r=${arc.r} c=${arc.c.x},${arc.c.y}` : "no arc");

  // TEXT with a space in it, and a dimension, typed
  await cmd("DT", "500,2500", "150", "0", "LIVING ROOM", "");
  await cmd("DLI", "0,0", "4200,0", "2100,-500");
  await save();
  e = await ents();
  const t = e.find((x) => x.type === "text"), dm = e.find((x) => x.type === "dim");
  check("TEXT keeps the space: 'LIVING ROOM' at 500,2500, height 150", t && t.value === "LIVING ROOM" && t.p.x === 500 && t.h === 150, t ? JSON.stringify(t.value) : "no text");
  check("DIMLINEAR 0,0 -> 4200,0 placed below is a horizontal dimension", dm && dm.kind === "linear" && dm.rot === 0 && dm.at.y === -500);
  await cmd("Z", "E"); await sleep(300);
  await shot("p3-drawing");

  // the ribbon button starts the real command
  const clicked = await evaluate("(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Trim' && !x.disabled); if (!b) return false; b.click(); return true; })()");
  await sleep(150);
  check("the ribbon Trim button starts TRIM", clicked && (await evaluate("document.body.innerText.includes('Select object to trim')")));
  await key("Escape"); await sleep(100);

  // Ctrl+Z undoes the dimension
  const before = (await ents()).length;
  await key("z", { modifiers: 2, code: "KeyZ" }); await sleep(150); await save();
  const afterUndo = await ents();
  check("Ctrl+Z undoes the last command (dimension removed)", afterUndo.length === before - 1 && !afterUndo.some((x) => x.type === "dim"));
  await shot("p3-final");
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
