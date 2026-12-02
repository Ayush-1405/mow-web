// Mood Design Studio — selection (task 6) in a real browser (headless Edge; real keys and mouse): Fence, WPolygon and CPolygon by
// clicks with their rubber-band previews, Previous, Shift+click to remove, a typed crossing window, Select similar from the right-click
// menu, the Quick select dialog (ribbon and Edit menu), the menus, and the Home ribbon still fitting.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_select.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9366;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-select");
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
// a ribbon tool by its label (icon-only tools keep it in the tooltip)
const tool = (label) => evaluate(`[...document.querySelectorAll('.mds-rbody .mds-tool')].find((b) => b.textContent.trim() === ${JSON.stringify(label)} || (b.title || "").startsWith(${JSON.stringify(label)})).click(), true`);
/** Choose an option of a dialog's <select> the way React sees a user's choice. */
const setSelect = (testid, value) => evaluate(`(() => { const el = document.querySelector('[data-testid=${testid}]'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; })()`);
async function shiftClick(x, y) {
  await mouse("mouseMoved", x, y, { modifiers: 8 }); await sleep(40);
  await mouse("mousePressed", x, y, { button: "left", clickCount: 1, buttons: 1, modifiers: 8 });
  await mouse("mouseReleased", x, y, { button: "left", clickCount: 1, modifiers: 8 }); await sleep(100);
}
async function rightClick(x, y) {
  await mouse("mouseMoved", x, y); await sleep(40);
  await mouse("mousePressed", x, y, { button: "right", clickCount: 1, buttons: 2 });
  await mouse("mouseReleased", x, y, { button: "right", clickCount: 1 }); await sleep(120);
}
/** Darkest pixel near a page point on the overlay canvas (previews, rubber bands): true when something is drawn there. */
const overlayDark = (p, r = 2) => evaluate(`(() => { const c = document.querySelectorAll('.mds-canvaswrap canvas')[1]; const q = c.getBoundingClientRect(); const k = c.width / q.width; const d = c.getContext('2d').getImageData(Math.round((${p.x} - q.left) * k) - ${r}, Math.round((${p.y} - q.top) * k) - ${r}, ${2 * r + 1}, ${2 * r + 1}).data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60) return true; return false; })()`);
const propsType = async () => ((await textOf(".mds-props")).match(/Type\s*([^\n]*)/) || [])[1] || "";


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
  await cmd("OSMODE", "0");
  // a room (4 lines), a line inside, two circles of radius 300 on the right, a label
  await cmd("LINE", "0,0", "4200,0", "4200,3600", "0,3600", "C");
  await cmd("LINE", "600,600", "1600,600", "");
  await cmd("CIRCLE", "3000,1000", "300"); await cmd("CIRCLE", "3000,2600", "300");
  await cmd("TEXT", "600,2600", "100", "0", "KITCHEN", "");
  await cmd("Z", "E"); await save();
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const scale = Math.min((rect.w * 0.84) / 4200, (rect.h * 0.84) / 3600);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 2100) * scale, y: rect.y + rect.h / 2 - (y - 1800) * scale });
  const clickAt = async (x, y) => { const p = S(x, y); await click(p.x, p.y); };
  const moveTo = async (x, y) => { const p = S(x, y); await mouse("mouseMoved", p.x, p.y); await sleep(80); };
  const count = async (type) => (await ents()).filter((e) => e.type === type).length;
  const undo = async () => { await focusCanvas(); await key("z", { modifiers: 2 }); await sleep(150); await save(); };
  check("set-up: 5 lines, 2 circles, 1 text", (await count("line")) === 5 && (await count("circle")) === 2 && (await count("text")) === 1);

  // 1 Fence by two clicks: it crosses only the line inside the room; the prompt comes back to Select objects
  await cmd("ERASE", "F");
  check("F asks for the first fence point", /First fence point/.test(await prompt()), await prompt());
  await clickAt(1000, 400); await moveTo(1300, 800);
  check("the fence's rubber band follows the cursor (drawn on the overlay between the two points)", await overlayDark(S(1150, 600), 2));
  await shot("01-fence");
  await clickAt(1300, 800); await key("Enter"); await sleep(100);
  check("Enter ends the fence: \"1 found, 1 total\", and Select objects asks again", /1 found, 1 total/.test(await lastLines(1)) && /Select objects/.test(await prompt()), `${await lastLines(1)} / ${await prompt()}`);
  await key("Enter"); await sleep(120); await save();
  check("Enter erases what the fence crossed: the line inside, nothing else", (await count("line")) === 4 && (await count("circle")) === 2);
  await undo();

  // 2 WPolygon by clicks round the lower circle: only it; SELECT leaves it selected
  await focusCanvas();
  await cmd("SELECT", "WP");
  for (const [x, y] of [[2600, 600], [3400, 600], [3500, 1000], [3400, 1400]]) await clickAt(x, y);
  await moveTo(2600, 1400);
  await shot("02-wpolygon");
  await clickAt(2600, 1400); await key("Enter"); await sleep(80);
  check("WPolygon: \"1 found\"", /1 found, 1 total/.test(await lastLines(1)), await lastLines(1));
  await key("Enter"); await sleep(120);
  check("SELECT leaves the circle selected (Properties: Circle)", (await propsType()) === "Circle", await propsType());
  await focusCanvas();

  // 3 CPolygon: a thin triangle from inside the upper circle across the right wall picks both, not the lower circle
  await cmd("ERASE", "CP"); await clickAt(2900, 2600); await clickAt(4300, 2500); await clickAt(4300, 2700); await key("Enter"); await sleep(80);
  check("CPolygon: \"2 found\" (the upper circle and the right wall)", /2 found, 2 total/.test(await lastLines(1)), await lastLines(1));
  await key("Enter"); await sleep(120); await save();
  let e = await ents();
  check("…erased: one circle (the lower) and 4 lines left", e.filter((x) => x.type === "circle").length === 1 && e.find((x) => x.type === "circle").c.y === 1000 && e.filter((x) => x.type === "line").length === 4);
  await undo();

  // 4 Previous: MOVE a window of the inner line, then ERASE P
  await focusCanvas();
  await cmd("MOVE"); await drag(S(500, 450), S(1700, 750)); await key("Enter"); await sleep(80); await cmd("0,0", "0,100"); await save();
  await focusCanvas();
  await cmd("ERASE", "P");
  check("P: \"1 found\" (the line MOVE used)", /1 found, 1 total/.test(await lastLines(1)), await lastLines(1));
  await key("Enter"); await sleep(120); await save();
  check("…ERASE P erased the moved line", !(await ents()).some((x) => x.type === "line" && x.a.y === 700));
  await undo();

  // 5 ALL, then Shift+click takes the lower circle out
  await focusCanvas();
  await cmd("ERASE", "ALL");
  check("ALL: \"8 found\" and the prompt stays (AutoCAD: Enter ends)", /8 found, 8 total/.test(await lastLines(1)) && /Select objects/.test(await prompt()), await lastLines(1));
  const p = S(3300, 1000); await shiftClick(p.x, p.y);
  check("Shift+click: \"1 found, 1 removed, 7 total\"", /1 found, 1 removed, 7 total/.test(await lastLines(1)), await lastLines(1));
  await key("Enter"); await sleep(120); await save();
  e = await ents();
  check("…only the lower circle is left", e.length === 1 && e[0].type === "circle" && e[0].c.y === 1000);
  await undo();

  // 6 a typed Crossing window (C, two corners as coordinates)
  await focusCanvas();
  await cmd("ERASE", "C", "2950,2000", "3050,3000", ""); await save();
  e = await ents();
  check("C typed with two corners: the upper circle crossed and erased", e.filter((x) => x.type === "circle").length === 1 && e.find((x) => x.type === "circle")?.c.y === 1000, await lastLines(6));
  await undo();

  // 7 Select similar from the right-click menu
  await focusCanvas();
  await clickAt(3300, 1000); await sleep(80);
  const q = S(3300, 1000); await rightClick(q.x, q.y);
  const menu = await textOf(".mds-ctx");
  check("the right-click menu offers Select similar (something selected) and Quick select", /Select similar/.test(menu) && /Quick select/.test(menu), menu.replace(/\n/g, " | "));
  await evaluate("[...document.querySelectorAll('.mds-ctx button')].find((b) => b.textContent === 'Select similar').click(), true"); await sleep(150);
  check("Select similar: both circles (Properties: 2 objects (Circle))", (await propsType()) === "2 objects (Circle)", await propsType());
  await focusCanvas();

  // 8 Quick select from the ribbon (Home › Utilities): Circle, Radius = 300 → both; Delete erases them
  await tab("Home"); await sleep(80);
  check("Home tab: the ribbon still fits with Quick select and Select similar added", await ribbonFits());
  await tool("Quick select"); await sleep(150);
  check("the ribbon's Quick select opens the dialog", !!(await evaluate("!!document.querySelector('[data-testid=qselect]')")));
  const types = await evaluate("[...document.querySelectorAll('[data-testid=qselect-type] option')].map((o) => o.textContent).join(' | ')");
  check("Object type lists what the drawing holds, with counts", types === "Multiple (8) | Circle (2) | Line (5) | Text (1)", types);
  await setSelect("qselect-type", "circle"); await sleep(60);
  await setSelect("qselect-prop", "radius"); await sleep(60);
  const ops = await evaluate("[...document.querySelectorAll('[data-testid=qselect-op] option')].map((o) => o.value).join(' ')");
  check("for Radius the operators are = <> > < and Select all (no wildcard)", ops === "= <> > < all", ops);
  await shot("03-qselect");
  await editInput("[data-testid=qselect-value]", "300");
  check("Radius = 300: both circles selected, the history says so", (await propsType()) === "2 objects (Circle)" && /Quick select: 2 object\(s\) match; 2 selected/.test(await hist()), `${await propsType()} / ${await lastLines(1)}`);
  await key("Delete"); await sleep(150); await save();
  check("…and Delete erases them", (await count("circle")) === 0);
  await undo();

  // 9 Quick select from the Edit menu: Text, Contents, wildcard KIT*; Layer offers no > or <
  await focusCanvas();
  await openMenu("Edit", "Quick select");
  await setSelect("qselect-type", "text"); await setSelect("qselect-prop", "layer"); await sleep(60);
  const lops = await evaluate("[...document.querySelectorAll('[data-testid=qselect-op] option')].map((o) => o.value).join(' ')");
  check("for Layer the operators are = <> and Select all", lops === "= <> all", lops);
  await setSelect("qselect-prop", "contents"); await setSelect("qselect-op", "*"); await sleep(60);
  await editInput("[data-testid=qselect-value]", "KIT*");
  check("Text contents matching KIT*: the label is selected", (await propsType()) === "Text", await propsType());
  await focusCanvas();

  // 10 the Edit menu lists the selection commands
  await evaluate("[...document.querySelectorAll('.mds-menu > button')].find((b) => b.textContent === 'Edit').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))");
  await sleep(80);
  const edit = await textOf(".mds-dropdown");
  await key("Escape"); await focusCanvas();
  check("Edit menu: Select objects (fence, polygon, previous…), Select similar, Quick select…", ["Select objects (fence, polygon, previous…)", "Select similar", "Quick select…"].every((w) => edit.includes(w)));
  await cmd("SELECT", "?");
  check("? at Select objects lists the methods", /Fence \(F\), WPolygon \(WP\), CPolygon \(CP\), Previous \(P\)/.test(await lastLines(1)));
  await key("Escape");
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
