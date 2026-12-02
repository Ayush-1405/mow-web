// Mood Design Studio — editing commands, second set, in a real browser (headless Edge; real keys and mouse): GROUP by clicks,
// click / window / Delete on a group, Ctrl+Shift+A (PICKSTYLE), MATCHPROP by clicks, ALIGN with endpoint snaps, PEDIT Fit / Decurve /
// Width (pixels), OVERKILL by a window drag, REVERSE of a pre-selected line, the Modify menu, the ribbon (Match props, Ungroup).
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_edit2.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9364;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-edit2");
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
const redNear = (p, r = 2) => evaluate(`(() => { const c = document.querySelector('.mds-canvaswrap canvas'); const q = c.getBoundingClientRect(); const k = c.width / q.width; const d = c.getContext('2d').getImageData(Math.round((${p.x} - q.left) * k) - ${r}, Math.round((${p.y} - q.top) * k) - ${r}, ${2 * r + 1}, ${2 * r + 1}).data; for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 110 && d[i + 2] < 110) return true; return false; })()`);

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
  await cmd("OSMODE", "1");                         // endpoint snap only

  // the scene (typed), then everything below is done with the mouse where AutoCAD users would use it
  await cmd("LINE", "0,0", "4200,0", "4200,3600", "0,3600", "C");
  await cmd("RECTANG", "500,2500", "1500,3000"); await cmd("CIRCLE", "1000,2750", "150");                 // a desk: top + chair
  await cmd("LINE", "2000,2500", "3500,2500", "");                                                          // MATCHPROP target
  await cmd("SETVAR", "CECOLOR", "1"); await cmd("CIRCLE", "2700,3100", "100"); await cmd("SETVAR", "CECOLOR", "BYLAYER");   // red source
  await cmd("PLINE", "3200,1500", "3700,2000", "3200,2500", "2700,2000", "C");                             // diamond for PEDIT Fit
  await cmd("LINE", "500,500", "1500,500", "");                                                              // for ALIGN
  await cmd("LINE", "2000,500", "3000,500", ""); await cmd("LINE", "2000,500", "3000,500", ""); await cmd("LINE", "2500,500", "3800,500", "");   // OVERKILL
  await cmd("LINE", "2000,1000", "2600,1000", "");                                                           // REVERSE
  await cmd("Z", "E");
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const scale = Math.min((rect.w * 0.84) / 4200, (rect.h * 0.84) / 3600);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 2100) * scale, y: rect.y + rect.h / 2 - (y - 1800) * scale });
  const clickAt = async (x, y) => { const p = S(x, y); await click(p.x, p.y); };
  await save();

  // 1 GROUP: name typed, members clicked, Enter
  await cmd("GROUP", "N", "DESK");
  await clickAt(1000, 3000); await clickAt(1150, 2750); await key("Enter"); await sleep(100); await save();
  let doc = await docOf();
  const desk = Object.values(doc.groups || {}).find((g) => g?.name === "DESK");
  check("GROUP: typed name DESK, the desk top and chair clicked → a group of 2", !!desk && desk.ids.length === 2 && desk.ids.every((id) => ["polyline", "circle"].includes(doc.entities[id].type)), desk ? desk.ids.map((id) => doc.entities[id].type).join(", ") : "none");
  await focusCanvas();
  await clickAt(1500, 2600);                                       // the desk top's right edge
  await sleep(100);
  check("a click on one member selects the whole group (Properties: 2 objects)", /2 objects \(Polyline, Circle\)/.test(await textOf(".mds-props")), (await textOf(".mds-props")).slice(0, 80));
  await shot("01-group-selected");
  await key("Delete"); await save();
  check("…and Delete erases both", (await ents()).filter((e) => e.type === "circle").length === 1 && !(await ents()).some((e) => e.type === "polyline" && e.pts.length === 4 && e.pts[0].x === 500));
  await key("z", { modifiers: 2 }); await sleep(100); await save();
  doc = await docOf();
  check("Ctrl+Z brings both back, still grouped", Object.values(doc.groups || {}).some((g) => g?.name === "DESK" && g.ids.every((id) => doc.entities[id])) && (await ents()).filter((e) => e.type === "circle").length === 2);
  await key("A", { modifiers: 2 | 8 }); await sleep(100);                                // Ctrl+Shift+A
  check("Ctrl+Shift+A: group selection off (said in the command history; PICKSTYLE 0 saved)", /Group selection off/.test(await hist()) && (await prefs()).pickstyle === false, (await lastLines(1)));
  await focusCanvas(); await clickAt(1500, 2600); await sleep(100);
  check("with group selection off a click picks one object", /Type\s*Polyline/.test(await textOf(".mds-props")), (await textOf(".mds-props")).slice(0, 60));
  await key("A", { modifiers: 2 | 8 }); await sleep(100);
  await focusCanvas();
  await drag(S(820, 2560), S(1200, 2950));                       // a window around the chair only (850…1150 × 2600…2900)
  check("group selection back on: a window around one member selects the group", /2 objects/.test(await textOf(".mds-props")));
  await focusCanvas();

  // 2 MATCHPROP: click the red circle, then the line, Enter
  await cmd("MATCHPROP"); await clickAt(2800, 3100); await clickAt(2600, 2500); await key("Enter"); await sleep(100); await save();
  const target = (await ents()).find((e) => e.type === "line" && e.a.x === 2000 && e.a.y === 2500);
  const red = (await ents()).find((e) => e.type === "circle" && e.c.x === 2700);
  check("MATCHPROP: the clicked line takes the red circle's colour", !!target && !!red?.color && target.color === red.color, `${target?.color} / ${red?.color}`);
  check("…and is drawn red", await redNear(S(3000, 2500), 2));
  await focusCanvas();

  // 3 ALIGN with endpoint snaps: the 1000 mm line onto a vertical 800 mm, scaled
  await clickAt(1000, 500); await cmd("ALIGN");
  await clickAt(503, 503); await cmd("500,1000"); await clickAt(1497, 497); await cmd("500,1800"); await key("Enter"); await sleep(60); await cmd("Y"); await save();
  const al = (await ents()).find((e) => e.type === "line" && e.a.x === 500 && e.a.y === 1000);
  check("ALIGN (source ends picked by endpoint snap): the line now runs 500,1000 → 500,1800", !!al && al.b.x === 500 && al.b.y === 1800, al ? `${al.b.x}, ${al.b.y}` : "not found");

  // 4 PEDIT Fit on the clicked diamond → a circle through its corners; Decurve back
  await cmd("PEDIT"); await clickAt(3450, 1750); await cmd("F"); await sleep(120);
  const off = S(3200 + 500 * Math.SQRT1_2, 2000 + 500 * Math.SQRT1_2);
  check("PEDIT Fit: the diamond becomes the circle through its corners (dark at 45°, off the diamond)", await darkNear(off, 1));
  await shot("02-pedit-fit");
  await cmd("D"); await sleep(120);
  check("Decurve: the corners come back (nothing drawn at that point)", !(await darkNear(off, 1)));
  await cmd("W", "40"); await key("Enter"); await sleep(60); await save();
  const dia = (await ents()).find((e) => e.type === "polyline" && e.pts.length === 4 && e.pts[0].x === 3200 && e.pts[0].y === 1500);
  check("PEDIT Width 40 on the diamond (corners back, width saved)", !!dia && dia.w === 40 && !dia.b, dia ? `w ${dia.w}` : "none");

  // 5 OVERKILL with a window drag (left to right) around the three lines
  await focusCanvas();
  await cmd("OVERKILL"); await drag(S(1900, 650), S(3900, 380)); await key("Enter"); await sleep(80); await key("Enter"); await sleep(100); await save();
  const ok5 = (await ents()).filter((e) => e.type === "line" && e.a.y === 500 && e.b.y === 500 && e.a.x >= 2000);
  check("OVERKILL: the duplicate goes and the overlapping line merges → one line 2000 → 3800", ok5.length === 1 && ok5[0].a.x === 2000 && ok5[0].b.x === 3800, ok5.map((l) => `${l.a.x}→${l.b.x}`).join(", "));
  check("…reported in the history", /1 duplicate\(s\) deleted, 1 overlapping object\(s\) merged/.test(await hist()), await lastLines(1));

  // 6 REVERSE: pre-select by clicking, then the command
  await focusCanvas(); await clickAt(2300, 1000); await cmd("REVERSE"); await save();
  const rv = (await ents()).find((e) => e.type === "line" && e.a.y === 1000 && e.b.y === 1000);
  check("REVERSE: the clicked line now starts at 2600,1000", !!rv && rv.a.x === 2600 && rv.b.x === 2000);

  // 7 the ribbon fits: no group runs into the next one, no tool sticks out of its group
  const rib = await evaluate(`(() => { const b = document.querySelector('.mds-rbody'); const gs = [...b.querySelectorAll('.mds-rgroup')].map((g) => g.getBoundingClientRect());
    const out = [...b.querySelectorAll('.mds-rgroup')].flatMap((g) => { const r = g.getBoundingClientRect(); return [...g.querySelectorAll('.mds-tool')].filter((t) => { const q = t.getBoundingClientRect(); return q.left < r.left - 1 || q.right > r.right + 1; }).map((t) => t.textContent); });
    return { overlap: gs.some((r, i) => i && r.left < gs[i - 1].right - 1), out, fit: b.dataset.fit, scroll: b.scrollWidth - b.clientWidth }; })()`);
  check("the Home ribbon fits 1600 px: groups side by side, every tool inside its group, nothing scrolled away", !rib.overlap && !rib.out.length && rib.scroll <= 1, JSON.stringify(rib));
  await shot("04-ribbon");

  // 8 menus and ribbon
  await evaluate("[...document.querySelectorAll('.mds-menu > button')].find((b) => b.textContent === 'Modify').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))");
  await sleep(80);
  const mod = await textOf(".mds-dropdown");
  check("the Modify menu lists Edit polyline, Align, Match properties, Reverse, Delete duplicate objects, Group, Ungroup, Edit group", ["Edit polyline", "Align", "Match properties", "Reverse", "Delete duplicate objects", "Group", "Ungroup", "Edit group"].every((w) => mod.includes(w)));
  await key("Escape"); await focusCanvas();
  await evaluate("[...document.querySelectorAll('.mds-rtool, .mds-ribbon button')].find((b) => b.textContent.trim() === 'Match props').click(), true"); await sleep(100);
  check("the ribbon's Match props button starts MATCHPROP", /Select source object/.test(await prompt()), await prompt());
  await key("Escape"); await focusCanvas();
  await evaluate("[...document.querySelectorAll('.mds-rtool, .mds-ribbon button')].find((b) => b.textContent.trim() === 'Ungroup').click(), true"); await sleep(100);
  await cmd("N", "DESK"); await save();
  check("the ribbon's Ungroup button, then N DESK: the group is gone", !Object.values((await docOf()).groups || {}).some((g) => g?.name === "DESK"));
  await shot("03-end");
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
