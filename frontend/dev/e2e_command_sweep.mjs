// Mood Design Studio — command sweep in a REAL browser: every built command typed by its full name into the real
// command line (keyboard events), result checked in the saved drawing or on screen. Scenarios: tests/fixtures/command_sweep.mjs.
//   npx vite --config vite.harness.config.js   (other terminal), then: node dev/e2e_command_sweep.mjs [outDir]   (SWEEP_ONLY=LINE,ARC to run some)
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const URL0 = "http://localhost:5199/dev/studio-harness.html";
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-sweep");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 1000;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mds-edge-"));
const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", "--remote-debugging-port=9343", `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
let ws, msgId = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch("http://127.0.0.1:9343/json/list")).json(); const page = list.find((t) => t.type === "page"); if (page) return page.webSocketDebuggerUrl; } catch { /* starting */ }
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

  // Every built command typed by its FULL name into the real command line, one fresh page per scenario.
  const { SWEEP } = await import(new URL("../tests/fixtures/command_sweep.mjs", import.meta.url).href);
  const toggles = "(() => { const t = (l) => [...document.querySelectorAll('.mds-stoggle')].find((b) => b.textContent === l)?.classList.contains('on'); window.__sweepOrtho0 = t('ORTHO'); window.__sweepGrid0 = t('GRID'); window.__sweepSnap0 = t('SNAP'); return true; })()";
  const only = process.env.SWEEP_ONLY ? process.env.SWEEP_ONLY.split(",") : null;
  for (const s of SWEEP) {
    if (only && !only.includes(s.cmd)) continue;
    await send("Page.navigate", { url: URL0 });
    await sleep(300);
    for (let i = 0; i < 60 && !(await evaluate("!!document.querySelector('.mds-canvaswrap canvas')")); i++) await sleep(150);
    await sleep(250);
    // a command that may still be working after its last input (it waits for the 3D kernel): wait for the command line
    const settle = async () => { if (s.settle) for (let i = 0; i < 150 && !/^Command:?$/.test((await evaluate("document.querySelector('.mds-cmd-prompt')?.innerText || ''")).trim()); i++) await sleep(100); };
    for (const seed of s.seed || []) { await cmd(...seed); await settle(); }
    await evaluate(toggles);
    const histBefore = await evaluate("document.querySelector('.mds-cmd-hist')?.innerText || ''");
    await cmd(...s.run);
    await settle();
    await sleep(150);
    const hist = await evaluate("document.querySelector('.mds-cmd-hist')?.innerText || ''");
    const log = hist.slice(Math.max(0, histBefore.length - 200));
    const prompt = await evaluate("document.querySelector('.mds-cmd-prompt')?.innerText || ''");
    const problems = [];
    if (!/^Command:?$/.test(prompt.trim()) && !s.host) problems.push(`still waiting: ${prompt}`);
    if (s.check && (!s.host || s.cmd === "UNDO" || s.cmd === "REDO")) {
      if (s.cmd !== "SAVE") await save();
      const st = await store();
      const d = st.drawings["dwg-1"].data;
      const r = s.check({ ents: d.order.map((k) => d.entities[k]), log, doc: d });
      if (r !== true) problems.push(`expected ${r}`);
    }
    if (s.page) {
      let ok = await evaluate(s.page);
      for (let i = 0; !ok && s.settle && i < 100; i++) { await sleep(150); ok = await evaluate(s.page); }     // an export still being made
      if (!ok) problems.push(`screen check failed: ${s.page.slice(0, 80)}`);
    }
    check(`${s.cmd}${s.weakPage ? " (runs without error; effect not visible to the test)" : ""}`, !problems.length, problems.join("; ") || (s.run.join(" ⏎ ").slice(0, 90)));
    if (problems.length) await shot(`sweep-fail-${s.cmd}`);
    await key("Escape"); await key("Escape");
  }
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
