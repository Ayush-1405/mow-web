// Mood Design Studio — Phase 3 batch 2 tools in a REAL browser (headless Edge, real mouse + keyboard): HATCH by clicking inside
// a room (column left out), DIMRADIUS by clicking a circle, STRETCH by a crossing window, ELLIPSE, MTEXT, LEADER, ribbon, Properties.
//   npx vite --config vite.harness.config.js   (other terminal), then: node dev/e2e_phase3b.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const URL0 = "http://localhost:5199/dev/studio-harness.html";
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-p3b");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 1000;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mds-edge-"));
const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", "--remote-debugging-port=9336", `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
let ws, msgId = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch("http://127.0.0.1:9336/json/list")).json(); const page = list.find((t) => t.type === "page"); if (page) return page.webSocketDebuggerUrl; } catch { /* starting */ }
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

  // two rooms 0..2500 / 2500..4000 by 0..3000, a 400 x 400 column in the left room, a circle (r 300) in the right room
  await cmd("L", "0,0", "4000,0", "4000,3000", "0,3000", "C");
  await cmd("L", "2500,0", "2500,3000", "");
  await cmd("REC", "1000,1000", "1400,1400");
  await cmd("C", "3250,2000", "300");
  await cmd("Z", "E");
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const scale = Math.min((rect.w * 0.84) / 4000, (rect.h * 0.84) / 3000);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 2000) * scale, y: rect.y + rect.h / 2 - (y - 1500) * scale });
  await save();

  // the new tools are open (not "planned") on the ribbon
  const enabled = await evaluate("(() => ['Hatch','Ellipse','Spline','Stretch','Leader'].map((n) => !![...document.querySelectorAll('button')].find((b) => b.textContent.trim() === n && !b.disabled)))()");
  check("ribbon: Hatch, Ellipse, Spline, Stretch and Leader buttons are enabled", enabled.every(Boolean), JSON.stringify(enabled));

  // HATCH: ribbon button, then click inside the left room with the mouse
  await evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Hatch' && !b.disabled).click()");
  await sleep(150);
  let p = S(500, 2500); await click(p.x, p.y);
  await key("Enter"); await sleep(150); await save();
  let e = await ents();
  const h = e.find((x) => x.type === "hatch");
  const hArea = h ? (() => { let t = 0; h.loops.forEach((L, i) => { let a = 0; L.forEach((q, k) => { const r = L[(k + 1) % L.length]; a += q.x * r.y - r.x * q.y; }); t += (i ? -1 : 1) * Math.abs(a / 2); }); return t; })() : 0;
  check("HATCH by clicking inside the left room: room minus the column = 7,340,000 mm²", h && h.loops.length === 2 && Math.abs(hArea - 7340000) < 1e-6, h ? `${h.loops.length} loops, area ${hArea}` : "no hatch");

  // clicking inside the hatch selects it; the Properties panel shows its area
  await key("Escape");
  p = S(700, 2200); await click(p.x, p.y); await sleep(200);
  const props = await evaluate("document.querySelector('.mds-props')?.innerText || ''");
  check("clicking inside the hatch selects it; Properties show pattern and area 7.34 m²", /Hatch/.test(props) && /7\.34/.test(props), props.replace(/\s+/g, " ").slice(0, 200));
  await key("Escape");

  // DIMRADIUS by clicking the circle, placing the text outside
  await cmd("DRA");
  p = S(3550, 2000); await click(p.x, p.y);
  p = S(3900, 2500); await click(p.x, p.y); await sleep(100); await save();
  e = await ents();
  const dr = e.find((x) => x.type === "dim" && x.kind === "radius");
  check("DIMRADIUS by clicking the circle measures R300", dr && Math.abs(Math.hypot(dr.p2.x - dr.p1.x, dr.p2.y - dr.p1.y) - 300) < 1e-6);

  // ELLIPSE + MTEXT + LEADER typed
  await cmd("EL", "3000,500", "3600,500", "150");
  await cmd("T", "200,2900", "2000,2500", "LIVING ROOM WITH FALSE CEILING", "");
  await cmd("LE", "1200,1400", "1700,1900", "2100,1900", "COLUMN 400 X 400", "");
  await save();
  e = await ents();
  const el = e.find((x) => x.type === "ellipse"), mt = e.find((x) => x.type === "text" && x.width > 0), ld = e.find((x) => x.type === "leader");
  check("ELLIPSE typed: centre 3300,500, axis 300, ratio 0.5", el && el.c.x === 3300 && el.c.y === 500 && Math.abs(el.ratio - 0.5) < 1e-12);
  check("MTEXT (T) wraps inside a 1800 wide box", mt && mt.width === 1800 && mt.value === "LIVING ROOM WITH FALSE CEILING");
  check("LEADER with a note", ld && ld.pts.length === 3 && ld.text === "COLUMN 400 X 400");

  // STRETCH the right wall 500 to the right with a crossing window dragged by mouse clicks
  await cmd("S");
  p = S(3800, -200); await click(p.x, p.y);
  p = S(4200, 3200); await click(p.x, p.y);
  p = S(4000, 1500); await click(p.x, p.y);
  await cmd("@500,0");
  await save();
  e = await ents();
  const right = e.filter((x) => x.type === "line" && Math.abs(x.a.x - 4500) < 1e-6 && Math.abs(x.b.x - 4500) < 1e-6);
  const bottom = e.find((x) => x.type === "line" && x.a.y === 0 && x.b.y === 0 && Math.min(x.a.x, x.b.x) === 0);
  check("STRETCH by crossing window: the right wall moved to x = 4500 and the walls stretched with it",
    right.length === 1 && bottom && Math.max(bottom.a.x, bottom.b.x) === 4500, `${right.length} wall(s) at 4500`);
  await cmd("Z", "E"); await sleep(300);
  await shot("p3b-drawing");

  // one Ctrl+Z undoes the whole stretch
  await key("z", { modifiers: 2, code: "KeyZ" }); await sleep(150); await save();
  e = await ents();
  check("Ctrl+Z undoes the stretch in one step", e.some((x) => x.type === "line" && x.a.x === 4000 && x.b.x === 4000));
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
