// Mood Design Studio — the double-click editors (headless Edge; real mouse and keys): a block with attributes opens the
// Enhanced Attribute Editor (values, Enter to the next one, Text Options, Properties, Apply, Select block, Cancel, one undo);
// an attribute definition opens Edit Attribute Definition; a hatch shows the Hatch Editor tab (pattern gallery, scale, angle,
// colour, origin, Home and back, Match Properties, Recreate, draw order, Close, one undo); a polyline starts PEDIT; a line
// opens Properties as before.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_dblclk.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9371;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-dblclk");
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

const byTestId = (id) => `document.querySelector('[data-testid="${id}"]')`;
const clickId = (id) => evaluate(`(() => { const b = ${byTestId(id)}; if (!b || b.disabled) return false; b.click(); return true; })()`);
const exists = (id) => evaluate(`!!${byTestId(id)}`);
const valueOf = (id) => evaluate(`${byTestId(id)}?.value ?? null`);
/** Real click on an element (its middle). */
async function clickEl(sel) {
  const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: "center" }); const q = el.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; })()`);
  if (!r) return false;
  await click(r.x, r.y); await sleep(120);
  return true;
}
/** Real typing into a field: click it, select its text, type, Tab out (a length field takes its value when left). */
async function typeInto(id, text) {
  if (!(await clickEl(`[data-testid="${id}"]`))) return false;
  await evaluate("document.activeElement.select && document.activeElement.select(), true");
  if (text) await type(text); else await key("Backspace");
  await evaluate("document.activeElement.blur(), true"); await sleep(120);
  return true;
}
const choose = (id, v) => setSelect(id, v);
const inkIn = (id) => evaluate(`(() => { const c = ${byTestId(id)}; if (!c) return -1; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 300) n++; return n; })()`);
const redIn = (id) => evaluate(`(() => { const c = ${byTestId(id)}; if (!c) return -1; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 180 && d[i + 1] < 90 && d[i + 2] < 90) n++; return n; })()`);
/** Save while a dialog is open (Ctrl+S is not taken from inside a dialog, as in AutoCAD): the title bar's Save button. */
async function saveNow() { await evaluate("[...document.querySelectorAll('.mds-hbtn')].find((b) => b.textContent.trim() === 'Save').click(), true"); await sleep(350); }
async function openManager() { await focusCanvas(); await cmd("D"); return waitFor(`!!${byTestId("ds-list")}`, 4000); }
const { aciHex } = await import("../src/studio/io/acad.js");
async function modClickEl(sel, modifiers) {
  const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: "center" }); const q = el.getBoundingClientRect(); return { x: q.x + Math.min(30, q.width / 2), y: q.y + q.height / 2 }; })()`);
  if (!r) return false;
  await mouse("mouseMoved", r.x, r.y, { modifiers }); await sleep(30);
  await mouse("mousePressed", r.x, r.y, { button: "left", clickCount: 1, buttons: 1, modifiers });
  await mouse("mouseReleased", r.x, r.y, { button: "left", clickCount: 1, modifiers }); await sleep(120);
  return true;
}
async function dblEl(sel) {
  const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: "center" }); const q = el.getBoundingClientRect(); return { x: q.x + Math.min(30, q.width / 2), y: q.y + q.height / 2 }; })()`);
  if (!r) return false;
  await dblClick(r.x, r.y); return true;
}
async function rightClickEl(sel) {
  const r = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({ block: "center" }); const q = el.getBoundingClientRect(); return { x: q.x + Math.min(30, q.width / 2), y: q.y + q.height / 2 }; })()`);
  if (!r) return false;
  await rightClick(r.x, r.y); return true;
}
const menuClick = (sel, label) => evaluate(`(() => { const b = [...document.querySelectorAll('${sel} button')].find((x) => x.textContent.trim() === ${JSON.stringify(label)}); if (!b || b.disabled) return false; b.click(); return true; })()`);
const rowNames = () => evaluate("[...document.querySelectorAll('[data-testid=layer-palette] tbody tr')].map((r) => r.children[1].textContent)");
const layer = (doc, n) => doc.layers.find((l) => l.name === n);
async function typeKeys(t) { await type(t); }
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
  // a room tag block with two attributes (ROOM, AREA), made in place at 0,0 and inserted again at 3000,2500
  await cmd("ATTDEF", "room", "Room name", "ROOM", "100,500", "100");
  await cmd("ATTDEF", "area", "Area", "", "100,300", "80");
  await cmd("RECTANG", "0,0", "1000,1000");
  await cmd("BLOCK", "ROOMTAG", "0,0", "ALL", "");
  await cmd("INSERT", "ROOMTAG", "3000,2500", "1", "0", "MASTER BEDROOM", "14 SQM");
  await cmd("ATTDEF", "code", "Cabinet code", "C1", "1500,300", "120");
  await cmd("RECTANG", "4000,300", "5500,1500");
  await cmd("HATCH", "4700,900", "");
  await cmd("RECTANG", "4000,2000", "5500,3500");
  await cmd("HATCH", "P", "BRICK", "4700,2700", "");
  await cmd("PLINE", "300,1500", "1500,1500", "1500,2400", "");
  await cmd("LINE", "0,4000", "6000,4000", "");
  await cmd("Z", "E"); await save();
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  // zoom extents: the drawing 0,0 – 6000,4000 fills 84 % of the view, centred
  const scale = Math.min((rect.w * 0.84) / 6000, (rect.h * 0.84) / 4000);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 3000) * scale, y: rect.y + rect.h / 2 - (y - 2000) * scale });
  const dbl = async (x, y) => { const p = S(x, y); await dblClick(p.x, p.y); };
  const clickAt = async (x, y) => { const p = S(x, y); await click(p.x, p.y); };
  const insAt = async (x) => (await byType("insert")).find((e) => Math.abs(e.p.x - x) < 1e-6);
  const first = (await ents()).find((e) => e.type === "insert" && e.p.x === 0);
  check("set-up: two copies of ROOMTAG, the second with its values", (await insAt(3000))?.attrs?.ROOM === "MASTER BEDROOM" && (await insAt(3000))?.attrs?.AREA === "14 SQM" && !!first);

  // 1 Enhanced Attribute Editor: a double-click on a block with attributes
  await dbl(3200, 3040);
  check("double-click on a block with attributes opens the Enhanced Attribute Editor", await waitFor(`!!${byTestId("att-list")}`, 3000));
  check("Block: ROOMTAG, Tag: ROOM, two rows (Tag / Prompt / Value)", (await textOf("[data-testid=att-block]")) === "ROOMTAG" && (await textOf("[data-testid=att-tag]")) === "ROOM"
    && (await evaluate("document.querySelectorAll('[data-testid=att-list] tbody tr').length")) === 2, await textOf("[data-testid=att-list]"));
  check("the Value box shows the selected attribute's value; Apply is greyed out", (await valueOf("att-value")) === "MASTER BEDROOM" && (await evaluate(`${byTestId("att-apply")}.disabled`)));
  await clickEl("[data-testid=att-value]");
  await evaluate("document.activeElement.select(), true");
  await type("KITCHEN"); await key("Enter"); await sleep(120);
  check("typed KITCHEN; Enter moves on to the next attribute (AREA)", (await textOf("[data-testid=att-tag]")) === "AREA"
    && (await textOf("[data-testid=att-row-ROOM]")).includes("KITCHEN"));
  await clickEl("[data-testid=att-row-ROOM]");
  await clickEl("[data-testid=att-tab-text]");
  check("Text Options: style Standard, Left, height 100, rotation 0", (await valueOf("att-style")) === "Standard" && (await valueOf("att-just")) === "Left"
    && /^100(\.0+)?( ?mm)?$/.test(await valueOf("att-height")) && /^0/.test(await valueOf("att-rot")), `${await valueOf("att-height")} ${await valueOf("att-rot")}`);
  check("Oblique, Backwards, Upside down and Annotative are shown but greyed out (not built yet)", await evaluate("[...document.querySelectorAll('.mds-attpage input[type=checkbox]')].every((c) => c.disabled) && document.querySelectorAll('.mds-attpage input[type=checkbox]').length === 3"));
  await typeInto("att-height", "150");
  await choose("att-just", "Middle center"); await sleep(80);
  await clickEl("[data-testid=att-tab-props]");
  check("Properties: the copy's layer, ByLayer linetype / colour / lineweight", (await valueOf("att-color")) === "bylayer" && (await valueOf("att-lt")) === "" && (await valueOf("att-lw")) === "");
  await choose("att-color", "#ff0000"); await sleep(80);
  check("Apply is offered once something changed", !(await evaluate(`${byTestId("att-apply")}.disabled`)));
  await clickEl("[data-testid=att-apply]");
  await saveNow();
  let ins = await insAt(3000);
  check("Apply: ROOM = KITCHEN; this copy's own height 150, Middle center, red", ins.attrs.ROOM === "KITCHEN" && Math.abs(ins.ao?.ROOM?.h - 150) < 1e-6
    && ins.ao.ROOM.hAlign === "center" && ins.ao.ROOM.vAlign === "middle" && ins.ao.ROOM.color === "#ff0000", JSON.stringify(ins.ao));
  check("the other copy and the block definition are not changed", !(await insAt(0)).ao && (await insAt(0)).attrs.ROOM === "ROOM");
  await shot("01-attribute-editor");
  // Select block: the dialog closes, the other copy is picked, the editor opens on it
  await clickEl("[data-testid=att-select]");
  check("Select block: the dialog closes and asks for a block", !(await exists("att-list")) && /Select a block/.test(await prompt()), await prompt());
  await clickAt(150, 540);
  check("... and opens on the copy picked (its ROOM is the default, ROOM)", await waitFor(`${byTestId("att-value")}?.value === 'ROOM'`, 3000), await valueOf("att-value"));
  await clickEl("[data-testid=att-value]"); await type("X");
  await clickEl("[data-testid=att-select]");
  check("Select block with a change not applied asks to apply it", (await textOf("[data-testid=att-ask]")).includes("apply the changes"));
  await clickEl("[data-testid=att-ask-cancel]");
  await clickEl("[data-testid=att-cancel]");
  await save();
  check("Cancel keeps the copy as it was", (await insAt(0)).attrs.ROOM === "ROOM");
  await undo();
  ins = await insAt(3000);
  check("one Ctrl+Z takes back the whole Apply", ins.attrs.ROOM === "MASTER BEDROOM" && !ins.ao);
  await key("y", { modifiers: 2 }); await sleep(150); await save();

  // 2 Edit Attribute Definition: a double-click on an attribute definition
  await focusCanvas();
  await dbl(1560, 360);
  check("double-click on an attribute definition opens Edit Attribute Definition (Tag, Prompt, Default)", await waitFor(`!!${byTestId("ad-tag")}`, 3000)
    && (await valueOf("ad-tag")) === "CODE" && (await valueOf("ad-prompt")) === "Cabinet code" && (await valueOf("ad-value")) === "C1");
  await clickEl("[data-testid=ad-value]"); await evaluate("document.activeElement.select(), true"); await type("C2");
  await clickEl("[data-testid=ad-ok]"); await save();
  check("OK keeps the new default", (await byType("attdef")).some((a) => a.tag === "CODE" && a.value === "C2") && !(await exists("ad-tag")));

  // 3 the Hatch Editor tab: a double-click on a hatch
  await focusCanvas();
  const h1 = (await byType("hatch")).find((h) => h.pattern === "ANSI31"), h2 = (await byType("hatch")).find((h) => h.pattern === "BRICK");
  await dbl(4700, 900);
  check("double-click on a hatch shows the Hatch Editor tab (picked), the pattern lit", await waitFor(`!!${byTestId("hatch-editor-tab")}`, 3000)
    && (await evaluate(`${byTestId("hatch-editor-tabbtn")}.classList.contains('active')`)) && (await exists("he-pat-ANSI31")) && (await evaluate(`${byTestId("he-pat-ANSI31")}.classList.contains('on')`)));
  check("the pattern gallery draws its swatches", await evaluate(`(() => { const c = document.querySelector('[data-testid=he-pat-NET] canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 150) n++; return n > 20; })()`));
  check("every box of the tab can be clicked (nothing covers another; the tab fits the ribbon)", await evaluate(`(() => { const t = document.querySelector("[data-testid=hatch-editor-tab]"); const els = [...t.querySelectorAll("input, select, button")].filter((el) => !el.closest(".mds-hgallery")); return els.every((el) => { const q = el.getBoundingClientRect(); const hit = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); return hit === el || el.contains(hit) || (hit && hit.closest("label") === el.closest("label") && el.closest("label")); }) && t.scrollHeight <= t.clientHeight + 1 && t.scrollWidth <= t.clientWidth + 1; })()`));
  await clickEl("[data-testid=he-pat-NET]");
  await typeInto("he-scale", "2");
  await typeInto("he-angle", "45");
  await choose("he-color", "#ff0000"); await sleep(80);
  await choose("he-origin", "BL"); await sleep(80);
  await saveNow();
  let h = (await ents()).find((e) => e.id === h1.id);
  check("pattern NET, scale 2, angle 45°, red, origin at the bottom-left corner", h.pattern === "NET" && h.scale === 2 && Math.abs(h.angle - Math.PI / 4) < 1e-9 && h.color === "#ff0000"
    && Math.abs(h.o?.x - 4000) < 1e-6 && Math.abs(h.o?.y - 300) < 1e-6, JSON.stringify({ p: h.pattern, s: h.scale, a: h.angle, c: h.color, o: h.o }));
  check("the tab shows the new values", (await valueOf("he-scale")) === "2" && /^45/.test(await valueOf("he-angle")) && (await evaluate(`${byTestId("he-pat-NET")}.classList.contains('on')`)));
  await shot("02-hatch-editor");
  // another tab can be picked while the hatch stays selected; the Hatch Editor tab comes back with a click
  await tab("Home"); await sleep(100);
  check("Home can be picked while the hatch is selected", !(await exists("hatch-editor-tab")) && (await exists("hatch-editor-tabbtn")));
  await clickEl("[data-testid=hatch-editor-tabbtn]");
  check("... and the Hatch Editor tab picked again", await exists("hatch-editor-tab"));
  // Match Properties: the other hatch's pattern and scale
  await clickEl("[data-testid=he-match]");
  check("Match Properties asks for a hatch", /Select hatch object/.test(await prompt()), await prompt());
  await clickAt(4700, 2700); await save();
  h = (await ents()).find((e) => e.id === h1.id);
  check("Match Properties: the hatch takes BRICK at scale 1, keeps its origin", h.pattern === "BRICK" && h.scale === h2.scale && Math.abs(h.o?.x - 4000) < 1e-6, `${h.pattern} ${h.scale}`);
  await dbl(4700, 900);
  const polys0 = (await byType("polyline")).length;
  await clickEl("[data-testid=he-recreate]");
  await choose("he-order", "back"); await sleep(80);
  await saveNow();
  const d1 = await docOf();
  check("Recreate draws a closed boundary polyline; Send to Back puts the hatch first", (await byType("polyline")).length === polys0 + 1 && d1.order[0] === h1.id);
  await clickEl("[data-testid=he-close]");
  check("Close Hatch Editor: the tab goes and nothing stays selected", !(await exists("hatch-editor-tabbtn")) && !(await exists("hatch-editor-tab")));
  await undo();
  check("one Ctrl+Z takes back one change (the draw order)", (await docOf()).order[0] !== h1.id);

  // 4 a polyline: PEDIT starts with it selected
  await focusCanvas();
  await dbl(900, 1500);
  check("double-click on a polyline starts PEDIT with it", /Enter an option/.test(await prompt()) && /Close/.test(await prompt()), await prompt());
  await cmd("C", ""); await save();
  const pl = (await byType("polyline")).find((p) => p.pts.length === 3);
  check("C closes it; Enter ends", pl?.closed === true && /^Command/.test((await prompt()).trim()), `${JSON.stringify((await byType("polyline")).map((q) => [q.pts.length, q.closed]))} | ${await prompt()} | ${await lastLines(4)}`);

  // 5 other objects: Properties, as before
  await focusCanvas();
  await dbl(3000, 4000);
  check("double-click on a line opens Properties (as before)", await waitFor(`(document.querySelector('.mds-props')?.innerText || '').includes('Line')`, 2000));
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
