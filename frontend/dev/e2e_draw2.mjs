// Mood Design Studio — the second set of draw commands in a real browser (headless Edge; real keys and mouse): POINT by click,
// PDMODE / PDSIZE drawn, node snap, click-select a point, DIVIDE / MEASURE on a picked line, XLINE across the view and left out
// of zoom extents, TRIM of a construction line into rays, DONUT filled ring, WIPEOUT hiding a line (frames on / off),
// TEXTTOFRONT and DRAWORDER, REVCLOUD, BOUNDARY, the Draw menu, the ribbon, the width of a donut in Properties.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_draw2.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9363;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-draw2");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 1000;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mds-edge-"));
const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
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

const dark = (c) => c[0] < 90 && c[1] < 90 && c[2] < 90;
const white = (c) => c[0] > 235 && c[1] > 235 && c[2] > 235;
/** Darkest pixel in a small square around a page point (lines are 1 px wide: one pixel can fall just beside them). */
const darkNear = (p, r = 2) => evaluate(`(() => { const c = document.querySelector('.mds-canvaswrap canvas'); const q = c.getBoundingClientRect(); const k = c.width / q.width; const d = c.getContext('2d').getImageData(Math.round((${p.x} - q.left) * k) - ${r}, Math.round((${p.y} - q.top) * k) - ${r}, ${2 * r + 1}, ${2 * r + 1}).data; let m = 999; for (let i = 0; i < d.length; i += 4) m = Math.min(m, d[i] + d[i + 1] + d[i + 2]); return m < 450; })()`);   // below the grid lines' 651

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
  await cmd("OSMODE", "8");          // node snap only: every snapped point below is a point object

  // a 4200 × 3600 frame, zoomed to its extents (same maths as dev/e2e_studio.mjs)
  await cmd("LINE", "0,0", "4200,0", "4200,3600", "0,3600", "C");
  await cmd("Z", "E");
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const scale = Math.min((rect.w * 0.84) / 4200, (rect.h * 0.84) / 3600);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 2100) * scale, y: rect.y + rect.h / 2 - (y - 1800) * scale });

  // 1 POINT by clicking; PDMODE 3 / PDSIZE draw a ×; the node snap catches the point; a click selects it
  let p = S(600, 3000);
  await cmd("POINT"); await click(p.x, p.y); await key("Enter"); await save();
  let e = await ents();
  const pt = e.find((x) => x.type === "point");
  check("POINT: a click places a point object", !!pt && Math.abs(pt.p.x - 600) < 2 / scale && Math.abs(pt.p.y - 3000) < 2 / scale, pt ? `${pt.p.x.toFixed(1)}, ${pt.p.y.toFixed(1)}` : "none");
  await cmd("PDMODE", "3"); await cmd("PDSIZE", "300"); await sleep(150);
  const arm = S(pt.p.x + 100, pt.p.y + 100);
  check("PDMODE 3, PDSIZE 300: the point is drawn as a 300 mm × (a pixel on its arm is dark)", await darkNear(arm));
  await shot("01-point-style");
  await cmd("LINE"); let q = S(pt.p.x + 30, pt.p.y - 20); await mouse("mouseMoved", q.x, q.y); await sleep(60); await click(q.x, q.y);
  q = S(1500, 3000); await click(q.x, q.y); await key("Enter"); await save();
  e = await ents();
  const fromPt = e.filter((x) => x.type === "line").at(-1);
  check("node snap: a line started near the point starts exactly on it", fromPt && fromPt.a.x === pt.p.x && fromPt.a.y === pt.p.y, fromPt ? `${fromPt.a.x}, ${fromPt.a.y}` : "");
  await cmd("ERASE", "L", "");
  await focusCanvas();
  await click(S(pt.p.x, pt.p.y).x, S(pt.p.x, pt.p.y).y);
  check("a click on the point selects it; Properties shows a Point", /Point/.test(await textOf(".mds-props")), (await textOf(".mds-props")).slice(0, 60));
  await focusCanvas();

  // 2 DIVIDE a line picked with the mouse: 3 points, and the node snap finds them
  await cmd("LINE", "500,500", "3500,500", "");
  await cmd("DIVIDE"); q = S(2000, 500); await click(q.x, q.y); await cmd("4"); await save();
  e = await ents();
  const divPts = e.filter((x) => x.type === "point").map((x) => x.p.x).sort((a, b) => a - b);
  check("DIVIDE 4 on a picked 3000 mm line: points at 1250, 2000, 2750", [1250, 2000, 2750].every((x) => divPts.includes(x)), divPts.join(", "));
  await cmd("MEASURE"); q = S(3400, 500); await click(q.x, q.y); await cmd("1000"); await save();
  e = await ents();
  const mPts = e.filter((x) => x.type === "point").map((x) => x.p.x);
  check("MEASURE 1000 picked near the right end: points at 2500 and 1500 (from that end)", mPts.includes(2500) && mPts.includes(1500), mPts.join(", "));

  // 3 XLINE Hor across the whole view; zoom extents ignores it; TRIM it between two lines → two rays
  await cmd("XLINE", "H", "0,2000", "");
  await sleep(150);
  check("XLINE: a horizontal construction line crosses the whole drawing area", (await darkNear({ x: rect.x + 4, y: S(0, 2000).y })) && (await darkNear({ x: rect.x + rect.w - 4, y: S(0, 2000).y })));
  await cmd("Z", "E"); await sleep(150);
  const rect2 = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const lx = S(0, 0).x;
  check("ZOOM Extents leaves the construction line out (the view did not change)", rect2.w === rect.w && (await darkNear({ x: lx, y: S(0, 1000).y })), `frame left edge still at ${lx.toFixed(0)} px`);
  await cmd("LINE", "1000,1500", "1000,2500", ""); await cmd("LINE", "3000,1500", "3000,2500", "");
  await cmd("TRIM"); q = S(2000, 2000); await click(q.x, q.y); await key("Enter"); await save();
  e = await ents();
  const rays = e.filter((x) => x.type === "ray");
  check("TRIM between two lines turns the construction line into two rays (from 1000 left, from 3000 right)", rays.length === 2 && rays.some((r) => r.p.x === 1000 && r.d.x === -1) && rays.some((r) => r.p.x === 3000 && r.d.x === 1), rays.map((r) => `${r.p.x}→${r.d.x}`).join(", "));
  await sleep(100);
  check("…and the part between them is gone from the screen", !(await darkNear(S(2000, 2000), 1)));

  // 4 DONUT: a dark ring with a light hole
  await cmd("DONUT", "200", "400", "3600,3000", "");
  await sleep(150);
  check("DONUT: the band is filled (dark at 150 mm from the centre) and the hole is not (centre light)", (await darkNear(S(3750, 3000), 1)) && white(await pixel(S(3615, 3025))));
  await shot("02-donut-xline");

  // 5 WIPEOUT hides the line under it; frames on / off; TEXTTOFRONT brings text above it
  await cmd("LINE", "500,1000", "3500,1000", "");
  await cmd("TEXT", "1900,950", "100", "0", "OVER", "");
  await cmd("WIPEOUT", "1500,800", "2500,800", "2500,1200", "1500,1200", "");
  await sleep(150);
  check("WIPEOUT: the line under it is hidden (inside the wipeout the screen is background)", white(await pixel(S(1700, 1000))) && (await darkNear(S(1000, 1000), 1)));
  check("its frame is drawn (WIPEOUTFRAME 1)", await darkNear(S(2030, 800), 1));
  await cmd("WIPEOUTFRAME", "0"); await sleep(150);
  check("WIPEOUTFRAME 0 hides the frame", !(await darkNear(S(2030, 800), 1)));
  const textHidden = !(await darkNear(S(1960, 990), 6));
  await cmd("TEXTTOFRONT", "T"); await sleep(150);
  check("TEXTTOFRONT: the text drawn before the wipeout comes back on top of it", textHidden && (await darkNear(S(1960, 990), 6)), `hidden before: ${textHidden}`);
  await shot("03-wipeout");
  await cmd("DRAWORDER"); q = S(2400, 1100); await click(q.x, q.y); await key("Enter"); await cmd("B"); await sleep(150);
  check("DRAWORDER (wipeout picked by clicking inside it) → Back: the line shows through again", await darkNear(S(1700, 1000), 1));

  // 6 REVCLOUD rectangle and BOUNDARY by clicking inside
  await cmd("REVCLOUD", "A", "200"); q = S(300, 2800); await click(q.x, q.y); q = S(900, 3300); await click(q.x, q.y); await save();
  e = await ents();
  const cloud = e.filter((x) => x.type === "polyline" && x.b?.length).at(-1);
  check("REVCLOUD: a closed cloud of arcs around the clicked rectangle", !!cloud && cloud.closed && cloud.pts.length >= 8 && cloud.b.every((b) => b > 0), cloud ? `${cloud.pts.length} arcs` : "none");
  await cmd("BOUNDARY"); q = S(3900, 200); await click(q.x, q.y); await key("Enter"); await save();
  e = await ents();
  const bnd = e.filter((x) => x.type === "polyline" && x.closed && !x.b).at(-1);
  check("BOUNDARY: clicking inside the frame's corner area gives a closed polyline", !!bnd && bnd.pts.length >= 4, bnd ? `${bnd.pts.length} corners` : "none");

  // 7 menus, ribbon and the properties panel of a wide polyline
  await evaluate("[...document.querySelectorAll('.mds-menu > button')].find((b) => b.textContent === 'Draw').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))");
  await sleep(80);
  const drawMenu = await textOf(".mds-dropdown");
  check("the Draw menu lists Point, Divide, Measure, Construction line, Ray, Donut, Revision cloud, Boundary, Wipeout", ["Point", "Divide", "Measure", "Construction line", "Ray", "Donut", "Revision cloud", "Boundary", "Wipeout"].every((w) => drawMenu.includes(w)));
  await key("Escape"); await focusCanvas();
  await evaluate("[...document.querySelectorAll('.mds-rtool, .mds-ribbon button')].find((b) => b.textContent.trim() === 'Point').click(), true"); await sleep(100);
  check("the ribbon's Point button starts POINT", /Specify a point/.test(await prompt()), await prompt());
  await key("Escape"); await focusCanvas();
  q = S(3600, 3000 + 195); await click(q.x, q.y); await sleep(100);   // on the outer part of the band (BOUNDARY made a loop along its centre line)
  const widthIn = "(() => { const r = [...document.querySelectorAll('.mds-prow')].find((x) => x.querySelector('label')?.textContent === 'Width'); return r?.querySelector('input') || null; })()";
  const widthBox = await evaluate(`${widthIn}?.value ?? null`);
  check("selecting the donut shows its Width (100 mm) in Properties", /^100(\.00)? mm$/.test(widthBox || ""), String(widthBox));
  // change the width there: 0 makes it a thin ring line
  const wIn = await evaluate(`(() => { const i = ${widthIn}; if (!i) return null; i.scrollIntoView({ block: 'center' }); const q = i.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; })()`);
  if (wIn) { await click(wIn.x, wIn.y); await evaluate("document.activeElement.select(), true"); await type("0"); await key("Enter"); await sleep(150); await save(); }
  const dn = (await ents()).find((x) => x.type === "polyline" && x.pts.length === 4 && x.b?.length === 4 && Math.abs(Math.hypot(x.pts[0].x - 3600, x.pts[0].y - 3000) - 150) < 1e-6);
  check("Width 0 in Properties removes the width (a thin ring line)", !!dn && !(dn.w > 0), dn ? String(dn.w) : "donut not found");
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
