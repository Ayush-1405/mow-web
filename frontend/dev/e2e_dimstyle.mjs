// Mood Design Studio — dimensions are readable on large plans, Dimension style dialog (ticks, height, apply to existing),
// editing several dimensions in Properties, and the cursor size option. Real browser (headless Edge), real mouse.
//   npx vite --config vite.harness.config.js   (other terminal), then: node dev/e2e_dimstyle.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const URL0 = "http://localhost:5199/dev/studio-harness.html";
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-dim");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 1000;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mds-edge-"));
const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", "--remote-debugging-port=9338", `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
let ws, msgId = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch("http://127.0.0.1:9338/json/list")).json(); const page = list.find((t) => t.type === "page"); if (page) return page.webSocketDebuggerUrl; } catch { /* starting */ }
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

  // a large plan: 30 m × 18 m outline
  await cmd("REC", "0,0", "30000,18000");
  await cmd("ZOOM", "-1000,-1000", "31000,19000");
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const k = Math.min((rect.w * 0.96) / 32000, (rect.h * 0.96) / 20000);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 15000) * k, y: rect.y + rect.h / 2 - (y - 9000) * k });

  // DIMLINEAR by mouse: the two bottom corners (endpoint snap), then below
  await cmd("DLI");
  let p = S(0, 0); await click(p.x, p.y);
  p = S(30000, 0); await click(p.x, p.y);
  p = S(15000, -700); await click(p.x, p.y);
  await sleep(100); await save();
  let e = await ents();
  let dm = e.find((x) => x.type === "dim");
  const px = dm ? dm.h * k : 0;
  check("DIMLINEAR by mouse on a 30 m plan: the dimension text is readable (10-20 px tall on screen)", dm && px >= 10 && px <= 20, dm ? `h ${dm.h} mm = ${px.toFixed(1)} px` : "no dim");
  check("…and it measures the 30000 mm wall", dm && Math.abs(Math.abs(dm.p2.x - dm.p1.x) - 30000) < 1e-6);
  await shot("dim-visible");

  // a second dimension (vertical), then Dimension style: architectural ticks, text 400, applied to both
  await cmd("DLI", "30000,0", "30000,18000", "31000,9000");
  const fm = await evaluate("(() => { const r = [...document.querySelectorAll('.mds-menubar button')].find((b) => b.textContent.trim() === 'Format').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()");
  await click(fm.x, fm.y); await sleep(150);
  await evaluate("[...document.querySelectorAll('.mds-dropdown button.mds-mi')].find((b) => b.textContent.trim().startsWith('Dimension style') && !b.disabled).click()");
  await sleep(200);
  const dlg = await evaluate("!!document.querySelector('[data-testid=ds-list]')");
  check("Format > Dimension style opens the Dimension Style Manager", dlg);
  // Modify... the current style (Standard): Text tab › Text height 350; Symbols and Arrows › First = Architectural tick
  await evaluate("document.querySelector('[data-testid=ds-modify]').click()"); await sleep(200);
  await evaluate("document.querySelector('[data-testid=ds-tab-text]').click()"); await sleep(100);
  await evaluate(`(() => {
    const set = (el, v) => { const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
    const h = document.querySelector('[data-testid=ds-txt]'); h.focus(); set(h, '350');
  })()`);
  await sleep(100);
  await evaluate("document.querySelector('[data-testid=ds-txt]').blur()"); await sleep(100);   // a length field takes its value when left
  await evaluate("document.querySelector('[data-testid=ds-tab-symbols]').click()"); await sleep(100);
  await evaluate(`(() => { const el = document.querySelector('[data-testid=ds-blk1]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, 'tick'); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(100);
  await evaluate("document.querySelector('[data-testid=ds-ok]').click()"); await sleep(200);
  await evaluate("document.querySelector('[data-testid=ds-close]').click()");
  await sleep(200); await save();
  e = await ents();
  const ds = e.filter((x) => x.type === "dim");
  check("Modify Standard (text 350, ticks): both existing dimensions of that style follow it", ds.length === 2 && ds.every((d) => d.h === 350 && d.arrow === "tick"), ds.map((d) => `${d.h}/${d.arrow}`).join(", "));

  // select both dimensions and set the text height in Properties
  await key("Escape");
  p = S(15000, -700); await click(p.x, p.y);
  await mouse("mouseMoved", 0, 0);
  const vd = S(31000, 9000);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: vd.x, y: vd.y, button: "left", clickCount: 1, buttons: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: vd.x, y: vd.y, button: "left", clickCount: 1 });
  await sleep(200);
  const props = await evaluate("document.querySelector('.mds-props')?.innerText || ''");
  check("two dimensions selected: Properties show a Dimensions (2) section", /Dimensions \(2\)/i.test(props), props.replace(/\s+/g, " ").slice(0, 120));
  await evaluate(`(() => {
    const row = [...document.querySelectorAll('.mds-prow')].find((r) => r.querySelector('label')?.textContent === 'Text height');
    const el = row.querySelector('input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '250');
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  })()`);
  await sleep(200); await save();
  e = await ents();
  check("Properties: text height 250 set on both selected dimensions at once", e.filter((x) => x.type === "dim").every((d) => d.h === 250));
  await key("Escape");
  await shot("dim-ticks");

  // cursor size: 10 % of the screen
  await cmd("OS");
  await sleep(200);
  await evaluate(`(() => { const el = document.querySelector('[aria-label="Crosshair size"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '10'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(100);
  await evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Done').click()");
  await sleep(100);
  p = S(8000, 9000); await mouse("mouseMoved", p.x, p.y); await sleep(150);
  // the overlay canvas: the crosshair now stops well short of the canvas edges
  const short = await evaluate(`(() => {
    const cv = [...document.querySelectorAll('.mds-canvaswrap canvas')].at(-1); const c = cv.getContext('2d');
    const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const y = Math.round((${p.y} - r.top) * dpr) ;
    const row = c.getImageData(0, y, cv.width, 1).data; let first = -1;
    for (let i = 0; i < cv.width; i++) if (row[i * 4 + 3] > 0) { first = i; break; }
    return { first, width: cv.width };
  })()`);
  check("cursor size 10 %: the crosshair no longer runs to the canvas edge", short.first > 50, JSON.stringify(short));
  await shot("cursor-small");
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
