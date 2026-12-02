// Mood Design Studio — Phase 3 batch 3 in a REAL browser (headless Edge, real mouse + keyboard): BLOCK from the ribbon, INSERT,
// Properties of a block copy, redefinition, POLAR tracking and object snap tracking by mouse.
//   npx vite --config vite.harness.config.js   (other terminal), then: node dev/e2e_phase3c.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const URL0 = "http://localhost:5199/dev/studio-harness.html";
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-p3c");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 1000;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mds-edge-"));
const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", "--remote-debugging-port=9337", `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
let ws, msgId = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch("http://127.0.0.1:9337/json/list")).json(); const page = list.find((t) => t.type === "page"); if (page) return page.webSocketDebuggerUrl; } catch { /* starting */ }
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

  // a 600 x 600 chair: square + circle
  await cmd("REC", "0,0", "600,600");
  await cmd("C", "300,300", "100");
  await cmd("ZOOM", "-1000,-1000", "7000,4000");
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  // ZOOM window fits -1000..7000 x -1000..4000 with a 2 % margin, centred on 3000,1500
  const k = Math.min((rect.w * 0.96) / 8000, (rect.h * 0.96) / 5000);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 3000) * k, y: rect.y + rect.h / 2 - (y - 1500) * k });

  // Create block from the ribbon (Insert tab): select all, then Create
  await key("a", { modifiers: 2, code: "KeyA" }); await sleep(100);
  await evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Insert' && b.className.includes('mds-rtab')).click()");
  await sleep(150);
  const ribbonOk = await evaluate("(() => ['Insert','Create','Attribute','Edit attributes'].map((n) => !![...document.querySelectorAll('.mds-ribbon button, button')].find((b) => b.textContent.trim() === n && !b.disabled && !b.className.includes('mds-rtab'))))()");
  check("Insert ribbon: Insert, Create, Attribute and Edit attributes buttons are enabled", ribbonOk.every(Boolean), JSON.stringify(ribbonOk));
  await evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Create' && !b.disabled).click()");
  await sleep(150);
  await cmd("CHAIR", "0,0");
  await save();
  let e = await ents();
  check("BLOCK from the ribbon: square + circle became one CHAIR block copy", e.length === 1 && e[0].type === "insert");

  // INSERT two more copies; the second rotated 90°
  await cmd("I", "CHAIR", "2000,0", "", "");
  await cmd("I", "CHAIR", "4000,0", "1", "90");
  await save();
  e = await ents();
  check("INSERT placed two more copies (one rotated 90°)", e.filter((x) => x.type === "insert").length === 3 && Math.abs(e[2].rot - Math.PI / 2) < 1e-12);

  // clicking a copy shows the block in Properties
  let p = S(2000, 300); await click(p.x, p.y); await sleep(200);
  const props = await evaluate("document.querySelector('.mds-props')?.innerText || ''");
  check("clicking a block copy: Properties show Block name CHAIR", /Block name\s*CHAIR/.test(props), props.replace(/\s+/g, " ").slice(0, 160));
  await key("Escape");

  // redefine CHAIR with an 800 x 800 square: every copy changes
  await cmd("REC", "0,2500", "800,3300");
  p = S(400, 2500); await click(p.x, p.y); await sleep(100);
  await cmd("B", "CHAIR", "Y", "0,2500");
  await save();
  e = await ents();
  const def = await evaluate("(() => { const s = window.__mdsStore; const d = s.drawings['dwg-1'].data; return Object.values(d.blocks)[0]; })()");
  check("redefining CHAIR (800 × 800): the definition now holds one 800 square and every copy uses it",
    def && def.ents.length === 1 && Math.abs(def.ents[0].pts[2].x - 800) < 1e-9 && e.filter((x) => x.type === "insert").length === 4);
  await shot("p3c-blocks");

  // POLAR tracking on (status bar), 45°: a line drawn by mouse near 45° ends exactly on 45°
  await evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'POLAR').click()");
  await evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'OTRACK').click()");
  await sleep(100);
  await cmd("L", "0,-800");
  p = S(1000, 210); await mouse("mouseMoved", p.x - 3, p.y); await sleep(60); await mouse("mouseMoved", p.x, p.y); await sleep(60);
  await shot("p3c-polar");
  await click(p.x, p.y); await key("Enter"); await sleep(100); await save();
  e = await ents();
  const pl = e.filter((x) => x.type === "line").at(-1);
  const dx = pl ? pl.b.x - pl.a.x : 0, dy = pl ? pl.b.y - pl.a.y : 0;
  check("POLAR: the line clicked near 45° is exactly at 45° (Δx = Δy)", pl && Math.abs(dx - dy) < 1e-6 && dx > 0, `Δx ${dx}, Δy ${dy}`);

  // OTRACK: pause on the corner (800,800) of the first copy, then click to its right on the dotted horizontal
  await cmd("L", "6000,-500");
  p = S(800, 800);
  for (let i = 0; i < 6; i++) { await mouse("mouseMoved", p.x + (i % 2), p.y); await sleep(120); }
  const q = S(5000, 830);
  await mouse("mouseMoved", q.x, q.y); await sleep(80); await mouse("mouseMoved", q.x + 1, q.y); await sleep(80);
  await shot("p3c-otrack");
  await click(q.x + 1, q.y); await key("Enter"); await sleep(100); await save();
  e = await ents();
  const ol = e.filter((x) => x.type === "line").at(-1);
  check("OTRACK: after pausing on the corner (800,800), the click to the right lands exactly on y = 800", ol && Math.abs(ol.b.y - 800) < 1e-6, ol ? `end ${ol.b.x.toFixed(2)}, ${ol.b.y}` : "no line");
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
