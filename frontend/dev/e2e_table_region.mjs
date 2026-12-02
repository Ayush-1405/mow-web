// Mood Design Studio — TABLE / TABLEDIT and REGION / UNION / SUBTRACT in a real browser (headless Edge; real keys and mouse):
// the ribbon's Table button, typed cells, drawn title and borders, a click in a cell selects the table, a column grip drag,
// TABLEDIT by clicking, REGION by a window, UNION and SUBTRACT by clicks (pixels), HATCH of a region with a hole, menus.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_table_region.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9365;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-table");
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
/** Darkest pixel in a small square around a page point (lines are 1 px wide). */
const darkNear = (p, r = 2) => evaluate(`(() => { const c = document.querySelector('.mds-canvaswrap canvas'); const q = c.getBoundingClientRect(); const k = c.width / q.width; const d = c.getContext('2d').getImageData(Math.round((${p.x} - q.left) * k) - ${r}, Math.round((${p.y} - q.top) * k) - ${r}, ${2 * r + 1}, ${2 * r + 1}).data; let m = 999; for (let i = 0; i < d.length; i += 4) m = Math.min(m, d[i] + d[i + 1] + d[i + 2]); return m < 450; })()`);
const ribbonFits = () => evaluate(`(() => { const b = document.querySelector('.mds-rbody'); const gs = [...b.querySelectorAll('.mds-rgroup')].map((g) => g.getBoundingClientRect());
  const out = [...b.querySelectorAll('.mds-rgroup')].flatMap((g) => { const r = g.getBoundingClientRect(); return [...g.querySelectorAll('.mds-tool')].filter((t) => { const q = t.getBoundingClientRect(); return q.left < r.left - 1 || q.right > r.right + 1; }).map((t) => t.textContent); });
  return !gs.some((r, i) => i && r.left < gs[i - 1].right - 1) && !out.length && b.scrollWidth - b.clientWidth <= 1; })()`);
const tab = (name) => evaluate(`[...document.querySelectorAll('.mds-rtab')].find((b) => b.textContent === ${JSON.stringify(name)}).click(), true`);
const tool = (label) => evaluate(`[...document.querySelectorAll('.mds-rbody .mds-tool')].find((b) => b.textContent.trim() === ${JSON.stringify(label)}).click(), true`);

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
  await cmd("OSMODE", "0"); await cmd("TEXTSIZE", "100");
  await cmd("LINE", "0,0", "4200,0", "4200,3600", "0,3600", "C");
  await cmd("Z", "E");
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const scale = Math.min((rect.w * 0.84) / 4200, (rect.h * 0.84) / 3600);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 2100) * scale, y: rect.y + rect.h / 2 - (y - 1800) * scale });
  const clickAt = async (x, y) => { const p = S(x, y); await click(p.x, p.y); };

  // 1 TABLE from the ribbon (Annotate › Tables), cells typed in the command line
  await tab("Annotate"); await sleep(100);
  check("Annotate tab: the ribbon fits (Table and Edit table are real tools now)", await ribbonFits());
  await tool("Table"); await sleep(100);
  check("the ribbon's Table button starts TABLE", /number of columns/.test(await prompt()), await prompt());
  await cmd("3", "2", "W", "1000", "300,3300", "ROOM SCHEDULE", "ROOM", "AREA", "FINISH", "Kitchen", "12 m2", "Tiles", ".");
  await save();
  let t = (await ents()).find((e) => e.type === "table");
  check("TABLE: 3 columns, title + header + 2 data rows, cells as typed", !!t && t.cols.length === 3 && t.rows.length === 4 && t.cells[1].join("|") === "ROOM|AREA|FINISH" && t.cells[2][0] === "Kitchen", t ? JSON.stringify(t.cells) : "none");
  const titleY = 3300 - (140 + 280 / 3) / 2;
  check("the title is drawn in the middle of the title row, the borders too", (await darkNear(S(1800, titleY), 10)) && (await darkNear(S(1300, 2700), 1)) && (await darkNear(S(800, 3300), 1)));
  await shot("01-table");

  // 2 a click inside a cell selects the table; Properties
  await focusCanvas(); await tab("Home");
  await clickAt(1800, 2650); await sleep(100);
  const props = await textOf(".mds-props");
  check("a click inside an empty cell selects the table (Properties: Table, 4 rows, 3 columns)", /Type\s*Table/.test(props) && /Rows\s*4 \(title, header\)/.test(props) && /Columns\s*3/.test(props), props.replace(/\n/g, " | ").slice(0, 200));
  // drag the grip at the right end of column A (top edge) 300 mm to the right
  await drag(S(1300, 3300), S(1600, 3300)); await save();
  t = (await ents()).find((e) => e.type === "table");
  check("dragging column A's grip widens it (1000 → about 1300 mm)", Math.abs(t.cols[0] - 1300) < 15 && t.cols[1] === 1000, t.cols.map((x) => x.toFixed(1)).join(", "));
  await focusCanvas();

  // 3 TABLEDIT: click a cell, Enter = Text, type it; then Row Below by its option
  await cmd("TABLEDIT"); await clickAt(1900, 2650); await cmd("", "Oak floor");
  await clickAt(1900, 2650); await cmd("RB"); await key("Enter"); await sleep(80); await save();
  t = (await ents()).find((e) => e.type === "table");
  check("TABLEDIT: the clicked cell B4 reads Oak floor; Row Below added a fifth row", t.cells[3][1] === "Oak floor" && t.rows.length === 5, `${t.cells[3][1]} / ${t.rows.length} rows`);
  await shot("02-tabledit");

  // 4 REGION by a window, UNION by clicks: the arc inside the rectangle goes
  await focusCanvas();
  await cmd("RECTANG", "600,600", "1600,1400"); await cmd("CIRCLE", "1600,1000", "400");
  check("before UNION the circle's left side is drawn inside the rectangle", await darkNear(S(1200, 1000), 1));
  await cmd("REGION"); await drag(S(500, 1500), S(2100, 450)); await key("Enter"); await sleep(100); await save();
  check("REGION by a window: two regions, the rectangle and the circle replaced", (await ents()).filter((e) => e.type === "region").length === 2 && !(await ents()).some((e) => e.type === "circle"));
  await cmd("UNION"); await clickAt(600, 1000); await clickAt(2000, 1000); await key("Enter"); await sleep(120); await save();
  let regs = (await ents()).filter((e) => e.type === "region");
  check("UNION by two clicks: one region", regs.length === 1 && regs[0].loops.length === 1, `${regs.length} regions`);
  check("…and the arc inside the rectangle is gone from the screen", !(await darkNear(S(1200, 1000), 1)));
  check("…the history gives its area (1 051 327 mm² = 1.05 m²)", /Union: one region of 1 loop\(s\), area 1\.05/.test(await hist()), await lastLines(1));
  await shot("03-union");

  // 5 SUBTRACT a small circle by clicks; HATCH by clicking inside the region (the hole stays empty)
  await cmd("CIRCLE", "1000,1000", "150"); await cmd("REGION", "L", "");
  await cmd("SUBTRACT"); await clickAt(600, 1000); await key("Enter"); await sleep(60); await clickAt(1150, 1000); await key("Enter"); await sleep(120); await save();
  regs = (await ents()).filter((e) => e.type === "region");
  check("SUBTRACT by clicks: one region with a hole (2 loops)", regs.length === 1 && regs[0].loops.length === 2);
  await cmd("HATCH", "S"); await clickAt(600, 1000); await key("Enter"); await sleep(60); await key("Enter"); await sleep(100); await save();
  const h = (await ents()).find((e) => e.type === "hatch");
  const area = h ? h.loops.reduce((s, L, i) => { let a = 0; for (let k = 0; k < L.length; k++) { const p = L[k], q = L[(k + 1) % L.length]; a += p.x * q.y - q.x * p.y; } return s + (i ? -1 : 1) * Math.abs(a / 2); }, 0) : 0;
  check("HATCH Select on the region: its area less the hole (about 980 642 mm²)", h && Math.abs(area - 980641.6) < 980641.6 * 0.005, area.toFixed(0));
  await shot("04-subtract-hatch");

  // 6 menus and the 3D Modeling tab's Regions group
  await evaluate("[...document.querySelectorAll('.mds-menu > button')].find((b) => b.textContent === 'Draw').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))");
  await sleep(80);
  const draw = await textOf(".mds-dropdown");
  await key("Escape");
  await evaluate("[...document.querySelectorAll('.mds-menu > button')].find((b) => b.textContent === 'Modify').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))");
  await sleep(80);
  const mod = await textOf(".mds-dropdown");
  await key("Escape"); await focusCanvas();
  check("Draw menu: Table, Region; Modify menu: Edit table, Union / Subtract / Intersect (regions)", ["Table", "Region"].every((w) => draw.includes(w)) && ["Edit table", "Union (regions)", "Subtract (regions)", "Intersect (regions)"].every((w) => mod.includes(w)));
  await tab("3D Modeling"); await sleep(100);
  check("3D Modeling tab: the ribbon fits", await ribbonFits());
  await tool("Intersect"); await sleep(100);
  check("its Intersect button starts INTERSECT", /Select regions/.test(await prompt()), await prompt());
  await key("Escape"); await tab("Home");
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
