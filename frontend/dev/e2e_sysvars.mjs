// Mood Design Studio — system variables (spec §24) in a real browser (headless Edge; real keys and mouse):
// typing a variable's name runs SETVAR (refused value asks again), OSMODE reaches the snap dialog, AUTOSNAP / ORTHOMODE reach the
// status bar (ortho and polar exclusive), GRIDUNIT is one undo step, CLAYER / CECOLOR / CELTYPE / CELWEIGHT reach a new line,
// TEXTSIZE reaches TEXT, DIMSCALE × DIMTXT reaches a dimension, PICKBOX decides what a click catches, GRIPS 0 stops grip
// editing, GRIPSIZE changes the drawn grip, SETVAR ? lists, Tools › System variables edits values (refused ones explained),
// and after a reload your settings and the drawing's settings are still there.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_sysvars.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9362;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-sysvars");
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

  // 1 typing a variable's name runs SETVAR; a refused value explains and asks again; OSMODE reaches the snap dialog
  await cmd("OSMODE");
  check("typing OSMODE asks for its value and shows the current snaps", /Enter new value for OSMODE <127 \(END, MID, CEN, NOD, QUA, INT, INS\)>/.test(await prompt()), await prompt());
  await cmd("4133");
  check("OSMODE 4133: extension (4096) is refused by name, with the value to use, and it asks again", /EXT 4096 \(Extension\).*Use 37/.test(await hist()) && /Enter new value for OSMODE/.test(await prompt()), await lastLines());
  await cmd("37");
  check("OSMODE 37 is taken", /OSMODE = 37 \(END, CEN, INT\)/.test(await hist()), await lastLines());
  await cmd("OS");
  const snaps = await evaluate("[...document.querySelectorAll('.mds-modal label')].filter((l) => l.querySelector('input[type=checkbox]')).map((l) => l.textContent.trim() + '=' + l.querySelector('input').checked)");
  check("the Object snap dialog shows exactly Endpoint, Center and Intersection on", ["Endpoint=true", "Midpoint=false", "Center=true", "Intersection=true", "Quadrant=false"].every((s) => snaps.includes(s)), snaps.join(", "));
  await key("Escape"); await focusCanvas();

  // 2 AUTOSNAP and ORTHOMODE reach the status bar (ortho and polar never together)
  await cmd("AUTOSNAP", "59");
  check("AUTOSNAP 59 turns polar tracking and object snap tracking on in the status bar", (await toggleOn("POLAR")) && (await toggleOn("OTRACK")), await lastLines());
  await cmd("ORTHOMODE", "1");
  check("ORTHOMODE 1: ortho on, polar tracking off", (await toggleOn("ORTHO")) && !(await toggleOn("POLAR")));
  await cmd("ORTHOMODE", "0");
  await cmd("OSMODE", "16384");     // object snap off: the points below are exact
  check("OSMODE +16384 turns the OSNAP button off", !(await toggleOn("OSNAP")));

  // 3 a drawing variable is one undo step
  await cmd("GRIDUNIT", "500");
  await save();
  const g1 = (await docOf()).settings.grid;
  await cmd("U");
  await save();
  check("GRIDUNIT 500 is saved in the drawing, and U undoes it", g1 === 500 && (await docOf()).settings.grid === 100, `${g1} then ${(await docOf()).settings.grid}`);

  // 4 current layer, colour, linetype and lineweight reach a new line; the ribbon shows the layer
  await cmd("CLAYER", "WALL");
  await cmd("CECOLOR", "red");
  await cmd("CELTYPE", "dashed");
  await cmd("CELWEIGHT", "0.3");
  await cmd("LINE", "0,0", "4200,0", "4200,3600", "0,3600", "C");
  await save();
  let e = await ents();
  const wall = (await docOf()).layers.find((l) => l.name === "WALL").id;
  check("new lines take CLAYER, CECOLOR, CELTYPE and CELWEIGHT", e.length === 4 && e.every((x) => x.layer === wall && x.color === "#ff0000" && x.linetype === "dashed" && x.lineweight === 0.3), JSON.stringify(e[0], ["layer", "color", "linetype", "lineweight"]));
  const ribbonLayer = await evaluate("[...document.querySelectorAll('select')].find((s) => s.title.startsWith('Current layer'))?.selectedOptions[0]?.textContent");
  check("the ribbon's layer list shows WALL", /WALL/.test(ribbonLayer || ""), ribbonLayer);
  await cmd("CECOLOR", "BYLAYER"); await cmd("CELTYPE", "BYLAYER"); await cmd("CELWEIGHT", "BYLAYER"); await cmd("CLAYER", "0");

  // 5 TEXTSIZE reaches TEXT; DIMSCALE × DIMTXT reaches a dimension
  await cmd("TEXTSIZE", "250");
  await cmd("TEXT", "500,500", "", "0", "HALL", "");
  await cmd("DIMSCALE", "50"); await cmd("DIMTXT", "2.5");
  await cmd("DIMLINEAR", "0,0", "4200,0", "2100,-800");
  await save();
  e = await ents();
  check("TEXT with Enter at the height prompt uses TEXTSIZE 250", e.find((x) => x.type === "text")?.h === 250);
  check("a new dimension's text is DIMTXT 2.5 × DIMSCALE 50 = 125", e.find((x) => x.type === "dim")?.h === 125, String(e.find((x) => x.type === "dim")?.h));

  // view geometry after zoom extents of the rectangle (as dev/e2e_studio.mjs): extents grow with the dimension below
  await cmd("ERASE", "ALL", "");      // ALL adds everything; Enter ends the selection, as in AutoCAD
  await save();
  check("ERASE ALL leaves an empty drawing", (await ents()).length === 0);
  await cmd("LINE", "0,0", "4200,0", "4200,3600", "0,3600", "C");
  await cmd("Z", "E");
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const scale = Math.min((rect.w * 0.84) / 4200, (rect.h * 0.84) / 3600);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 2100) * scale, y: rect.y + rect.h / 2 - (y - 1800) * scale });

  // 6 PICKBOX decides what a click 5 pixels from a line catches (Del erases what is selected)
  await cmd("PICKBOX", "2");
  let p = S(2100, 0);
  await click(p.x, p.y + 5); await key("Delete"); await save();
  const n1 = (await ents()).length;
  await focusCanvas();
  await cmd("PICKBOX", "8");
  await click(p.x, p.y + 5); await key("Delete"); await save();
  const n2 = (await ents()).length;
  check("PICKBOX 2: a click 5 px below the bottom line misses it; PICKBOX 8: it catches it", n1 === 4 && n2 === 3, `${n1} then ${n2} objects`);
  await cmd("U"); await save();

  // 7 GRIPSIZE changes the drawn grip; GRIPS 0 removes grips and grip editing
  await focusCanvas();
  p = S(2100, 3600); await click(p.x, p.y);           // select the top line (it runs from 4200,3600 to 0,3600)
  const end = S(0, 3600);
  const probe = { x: end.x + 6, y: end.y + 6 };
  const small = await pixel(probe);
  await cmd("GRIPSIZE", "9");
  await sleep(150);
  const big = await pixel(probe);
  const blue = (c) => c[2] > 150 && c[0] < 120;
  check("GRIPSIZE 9 draws a bigger grip: 6 px off the end point is grip blue, at the default 4 it is not", !blue(small) && blue(big), `${small} → ${big}`);
  await shot("01-big-grips");
  await cmd("GRIPS", "0");
  await sleep(150);
  check("GRIPS 0: no grip is drawn", !blue(await pixel(probe)));
  await drag(end, { x: end.x - 80, y: end.y });
  await save();
  const top = (await ents()).find((x) => x.type === "line" && x.a.y === 3600 && x.b.y === 3600);
  check("GRIPS 0: dragging from the end point does not move it", !!top && top.b.x === 0, top ? `${top.a.x} → ${top.b.x}` : "line changed");
  await cmd("GRIPS", "1"); await cmd("GRIPSIZE", "4");

  // 8 SETVAR ? lists; a fixed variable says why
  await focusCanvas();
  await cmd("SETVAR", "?", "DIM*");
  const listed = (await hist()).split("\n").filter((l) => /^DIM[A-Z]+\s/.test(l));
  check("SETVAR ? DIM* lists the 20 dimension variables", listed.length >= 20 && /20 variables/.test(await hist()), `${listed.length} lines`);
  await cmd("LTSCALE", "10");
  check("LTSCALE 10 is refused with the reason (dashes have a fixed size)", /LTSCALE can only be 1.*fixed size/.test(await hist()), await lastLines());
  await key("Escape");

  // 9 Tools › System variables: search, edit a value, refused values explained, fixed rows read only
  await openMenu("Tools", "System variables");
  check("Tools › System variables lists all 71 variables (55 of §24, PDMODE, PDSIZE, WIPEOUTFRAME, PICKSTYLE, PEDITACCEPT, SELECTSIMILARMODE, 9 for tolerances and alternate units, DELOBJ)", (await evaluate("document.querySelectorAll('[data-testid=sysvar-table] tr[data-var]').length")) === 71);
  await editInput(".mds-modal [aria-label='Search variables']", "grid");
  const found = await evaluate("[...document.querySelectorAll('[data-testid=sysvar-table] tr[data-var]')].map((r) => r.dataset.var)");
  check("searching \"grid\" finds GRIDMODE, GRIDUNIT and SNAPUNIT", ["GRIDMODE", "GRIDUNIT", "SNAPUNIT"].every((n) => found.includes(n)), found.join(", "));
  await editInput("[aria-label='Value of GRIDUNIT']", "250");
  check("changing GRIDUNIT in the dialog reports the new value", /GRIDUNIT = 250\.00 mm/.test(await textOf("[data-testid=sysvar-msg]")), await textOf("[data-testid=sysvar-msg]"));
  await editInput(".mds-modal [aria-label='Search variables']", "");
  await editInput("[aria-label='Value of LUPREC']", "12");
  check("a refused value is explained in the dialog", /LUPREC: Give a whole number from 0 to 8/.test(await textOf("[data-testid=sysvar-msg]")), await textOf("[data-testid=sysvar-msg]"));
  check("fixed variables (INSUNITS) have no input; their reason is in the row", !(await evaluate("!!document.querySelector('[aria-label=\"Value of INSUNITS\"]')")) && /millimetres/.test(await textOf("tr[data-var=INSUNITS]")));
  await editInput("[aria-label='Value of PICKBOX']", "11");
  await shot("02-system-variables");
  await key("Escape"); await sleep(100);
  await save();
  check("the dialog's GRIDUNIT change is saved in the drawing", (await docOf()).settings.grid === 250);

  // 10 the drawing's settings go to the server with the drawing; your settings stay in the browser after a reload
  // (the test server keeps drawings in memory only, so the saved copy is checked before the reload)
  const saved = (await docOf()).settings;
  check("the saved drawing holds TEXTSIZE 250, DIMSCALE 50 and DIMTXT 2.5", saved.textSize === 250 && saved.dimStyle?.scale === 50 && saved.dimStyle?.textHeight === 2.5, JSON.stringify({ t: saved.textSize, d: saved.dimStyle }));
  await send("Page.reload"); await sleep(300);
  check("the Studio opens again", await waitFor("!!document.querySelector('.mds-canvaswrap canvas')", 15000));
  await sleep(400); await focusCanvas();
  await cmd("PICKBOX");
  check("after a reload PICKBOX is still 11 (your preference)", /<11>/.test(await prompt()), await prompt());
  await key("Escape");
  const pf = await prefs();
  check("your settings are kept in this browser's preferences", pf.pickbox === 11 && pf.osnapOn === false && pf.osnap?.midpoint === false, JSON.stringify({ pickbox: pf.pickbox, osnapOn: pf.osnapOn }));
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
