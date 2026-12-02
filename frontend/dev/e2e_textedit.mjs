// Mood Design Studio — editing text in place by double-clicking, as AutoCAD (headless Edge; real mouse and keys): single-line text
// (Enter keeps, Esc leaves it, a click outside keeps), multiline text with the Text Editor ribbon tab (height, justification,
// symbol, new lines, Ctrl+Enter), dimension text (<> = the measurement), table cells (Tab to the next cell), a double-click on a
// line opening Properties, and TEXTEDIT typed (it keeps asking for objects).
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_textedit.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9367;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-textedit");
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


async function dblClick(x, y) {
  await mouse("mouseMoved", x, y); await sleep(40);
  await mouse("mousePressed", x, y, { button: "left", clickCount: 1, buttons: 1 });
  await mouse("mouseReleased", x, y, { button: "left", clickCount: 1 }); await sleep(30);
  await mouse("mousePressed", x, y, { button: "left", clickCount: 2, buttons: 1 });
  await mouse("mouseReleased", x, y, { button: "left", clickCount: 2 }); await sleep(150);
}
const undo = async () => { await focusCanvas(); await key("z", { modifiers: 2 }); await sleep(150); await save(); };
const editor = () => evaluate("(() => { const t = document.querySelector('[data-testid=textedit-input]'); if (!t) return null; return { value: t.value, focused: document.activeElement === t, s: t.selectionStart, e: t.selectionEnd, font: getComputedStyle(t).fontSize }; })()");
const byType = async (t) => (await ents()).filter((e) => e.type === t);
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
  await cmd("LINE", "0,0", "4200,0", "4200,3600", "0,3600", "C");
  await cmd("TEXT", "600,2600", "100", "0", "KITCHEN", "");
  await cmd("MTEXT", "300,1800", "H", "100", "1800,1300", "STORE NOTE", "");
  await cmd("DIMLINEAR", "2600,200", "3800,200", "3200,600");
  await cmd("Z", "E"); await save();
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const scale = Math.min((rect.w * 0.84) / 4200, (rect.h * 0.84) / 3600);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 2100) * scale, y: rect.y + rect.h / 2 - (y - 1800) * scale });
  const dbl = async (x, y) => { const p = S(x, y); await dblClick(p.x, p.y); };

  // 1 single-line text: double-click → in place, whole text selected, in its size; type over it, Enter keeps it (one undo step)
  await dbl(700, 2640);
  let ed = await editor();
  check("double-click on text opens the in-place editor with the whole text selected", ed && ed.value === "KITCHEN" && ed.focused && ed.s === 0 && ed.e === 7, JSON.stringify(ed));
  check("…drawn at the text's size on screen (100 mm × zoom)", ed && Math.abs(parseFloat(ed.font) - Math.max(11, 100 * scale)) < 1, `${ed?.font} vs ${(100 * scale).toFixed(1)}px`);
  check("…and TEXTEDIT shows in the history", /Command: TEXTEDIT/.test(await hist()));
  await type("LIVING ROOM"); await shot("01-text-inplace"); await key("Enter"); await sleep(120); await save();
  check("Enter keeps it: the text reads LIVING ROOM, the editor is gone", (await byType("text")).some((t) => t.value === "LIVING ROOM") && !(await editor()));
  await undo();
  check("one Ctrl+Z gives KITCHEN back", (await byType("text")).some((t) => t.value === "KITCHEN"));

  // 2 Esc leaves it as it was; a click outside keeps the edit
  await dbl(700, 2640); await type("XXX"); await key("Escape"); await sleep(100); await save();
  check("Esc leaves the text as it was", (await byType("text")).some((t) => t.value === "KITCHEN") && !(await editor()));
  await dbl(700, 2640); await type("HALL");
  { const p = S(2000, 3000); await click(p.x, p.y); } await sleep(100); await save();
  check("a click outside the editor keeps the edit (HALL)", (await byType("text")).some((t) => t.value === "HALL") && !(await editor()));

  // 3 multiline text: the Text Editor tab; height, justification, a symbol, a new line; Ctrl+Enter keeps it
  await focusCanvas();
  await dbl(400, 1760);
  ed = await editor();
  check("double-click on multiline text: editor + the Text Editor ribbon tab", ed?.value === "STORE NOTE" && !!(await evaluate("!!document.querySelector('[data-testid=text-editor-tab]')")) && /Text Editor/.test(await textOf(".mds-rtabs")), JSON.stringify(ed));
  check("…with Width factor and Justification (MText)", await evaluate("!!document.querySelector('[data-testid=te-wf]') && !!document.querySelector('[data-testid=te-justify]')"));
  await editInput("[data-testid=te-height]", "150");
  await setSelect("te-justify", "MC"); await sleep(80);
  await evaluate("document.querySelector('[data-testid=textedit-input]').focus(), document.querySelector('[data-testid=textedit-input]').setSelectionRange(10, 10), true");
  await setSelect("te-symbol", "\u00b0"); await sleep(120);
  await key("Enter"); await type("SECOND"); await shot("02-mtext-tab");
  await key("Enter", { modifiers: 2 }); await sleep(150); await save();
  let mt = (await byType("text")).find((t) => t.width > 0);
  check("Ctrl+Enter keeps it: two lines with the ° inserted, height 150, middle-centre", mt && mt.value === "STORE NOTE\u00b0\nSECOND" && mt.h === 150 && mt.vAlign === "middle" && mt.hAlign === "center", JSON.stringify(mt && { v: mt.value, h: mt.h, a: [mt.vAlign, mt.hAlign] }));
  check("…and the Text Editor tab is gone", !(await evaluate("!!document.querySelector('[data-testid=text-editor-tab]')")));

  // 4 dimension text: <> stands for the measurement
  await dbl(3200, 640);
  ed = await editor();
  check("double-click on a dimension: its measurement (1200), selected", ed?.value === "1200" && ed.s === 0 && ed.e === 4, JSON.stringify(ed));
  await type("<> MAX"); await key("Enter"); await sleep(120); await save();
  check("the dimension's text becomes \"<> MAX\" (shown as 1200 MAX)", (await byType("dim"))[0]?.text === "<> MAX");

  // 5 table cells: Tab goes to the next cell
  await focusCanvas();
  await cmd("TABLE", "2", "1", "W", "600", "2600,3300", "T", "A", "B", ".");
  await save();
  const tb = (await byType("table"))[0];
  const yData = 3300 - tb.rows[0] - tb.rows[1] - tb.rows[2] / 2;
  await dbl(2900, yData);
  ed = await editor();
  check("double-click inside a table cell edits that cell", ed && ed.value === "" && ed.focused, JSON.stringify(ed));
  await type("Oak"); await key("Tab"); await sleep(120);
  ed = await editor();
  check("Tab keeps it and goes to the next cell", ed && ed.focused && ed.value === "");
  await type("Teak"); { const p = S(1500, 500); await click(p.x, p.y); } await sleep(120); await save();
  const tb2 = (await byType("table"))[0];
  check("the data row reads Oak | Teak", tb2.cells[2][0] === "Oak" && tb2.cells[2][1] === "Teak", JSON.stringify(tb2.cells));

  // 6 a double-click on a line opens Properties with the line selected
  await focusCanvas();
  await dbl(2100, 0);
  check("double-click on a line: it is selected and Properties shows it", (await propsType()) === "Line", await propsType());
  await focusCanvas();

  // 6b a leader note: the Text Editor tab without width factor or justification (a note stores neither)
  await cmd("LEADER", "1000,600", "1400,1000", "1800,1000", "SEE A", "");
  await save();
  await dbl(1200, 800);
  ed = await editor();
  const leaderTab = await evaluate("({ tab: !!document.querySelector('[data-testid=text-editor-tab]'), h: !!document.querySelector('[data-testid=te-height]'), wf: !!document.querySelector('[data-testid=te-wf]'), j: !!document.querySelector('[data-testid=te-justify]') })");
  check("double-click on a leader: its note, the Text Editor tab with Height only (no Width factor, no Justification)", ed?.value === "SEE A" && leaderTab.tab && leaderTab.h && !leaderTab.wf && !leaderTab.j, JSON.stringify({ ed, leaderTab }));
  await type("SEE B"); await key("Enter", { modifiers: 2 }); await sleep(150); await save();
  check("…Ctrl+Enter keeps the new note", (await byType("leader"))[0]?.text === "SEE B");
  await focusCanvas();

  // 7 TEXTEDIT typed (ED): it keeps asking for objects until Enter
  await cmd("ED"); { const p = S(700, 2640); await click(p.x, p.y); } await sleep(120);
  ed = await editor();
  check("ED, then a click on text: the editor opens", ed?.value === "HALL");
  await key("Enter"); await sleep(100);
  check("…Enter keeps it and ED asks for the next object", /Select an annotation object/.test(await prompt()), await prompt());
  await key("Enter"); await sleep(80);
  check("…Enter at that prompt ends it", /Command:/.test(await prompt()));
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
