// Mood Design Studio — browser interaction test. Drives the REAL workspace in headless Microsoft Edge through the
// DevTools protocol (real mouse + keyboard events), against the dev harness (in-memory fake server).
// Run: npx vite --config vite.harness.config.js   (in another terminal), then: node dev/e2e_studio.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const URL0 = "http://localhost:5199/dev/studio-harness.html";
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 1000;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mds-edge-"));
const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", "--remote-debugging-port=9333", `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
let ws, msgId = 0;
const pending = new Map();
const dialogs = [];
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch("http://127.0.0.1:9333/json/list")).json(); const page = list.find((t) => t.type === "page"); if (page) return page.webSocketDebuggerUrl; } catch { /* starting */ }
    await sleep(200);
  }
  throw new Error("Edge did not start");
}
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++msgId; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(r.data, "base64")); };
const mouse = (type, x, y, extra = {}) => send("Input.dispatchMouseEvent", { type, x, y, button: "none", ...extra });
async function click(x, y, { button = "left", modifiers = 0 } = {}) {
  await mouse("mouseMoved", x, y, { modifiers }); await sleep(30);
  await mouse("mousePressed", x, y, { button, clickCount: 1, buttons: button === "left" ? 1 : 2, modifiers });
  await mouse("mouseReleased", x, y, { button, clickCount: 1, modifiers }); await sleep(60);
}
async function drag(x0, y0, x1, y1, { modifiers = 0 } = {}) {
  await mouse("mouseMoved", x0, y0); await sleep(20);
  await mouse("mousePressed", x0, y0, { button: "left", clickCount: 1, buttons: 1, modifiers });
  for (let i = 1; i <= 8; i++) { await mouse("mouseMoved", x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8, { buttons: 1, modifiers }); await sleep(15); }
  await mouse("mouseReleased", x1, y1, { button: "left", clickCount: 1, modifiers }); await sleep(80);
}
const VK = { Enter: 13, Escape: 27, Delete: 46, Tab: 9, F8: 119, F3: 114 };
async function key(k, { modifiers = 0, code } = {}) {
  const base = { key: k, code: code || k, windowsVirtualKeyCode: VK[k] || k.toUpperCase().charCodeAt(0), modifiers };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(k === "Enter" ? { text: "\r" } : {}) });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base }); await sleep(25);
}
async function type(text) { for (const c of text) { await send("Input.dispatchKeyEvent", { type: "keyDown", key: c, text: c, unmodifiedText: c }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: c }); } await sleep(20); }
async function cmd(...inputs) { for (const t of inputs) { if (t) await type(t); await key("Enter"); await sleep(40); } }
const store = () => evaluate("JSON.parse(JSON.stringify(window.__mdsStore))");
const ents = async (id = "dwg-1") => { const s = await store(); const d = s.drawings[id].data; return d.order.map((k) => d.entities[k]); };
const text = (sel) => evaluate(`(document.querySelector(${JSON.stringify(sel)})||{}).innerText||""`);
async function save() { await key("s", { modifiers: 2, code: "KeyS" }); await sleep(250); }
const near = (a, b, eps) => Math.abs(a - b) <= eps;

try {
  ws = new WebSocket(await connect());
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.method === "Page.javascriptDialogOpening") {
      // the "leave site? changes may not be saved" warning: record it, then leave (like a user confirming or a crash)
      dialogs.push(d.params.type);
      send("Page.handleJavaScriptDialog", { accept: true });
      return;
    }
    if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); if (d.error) p.reject(new Error(d.error.message)); else p.resolve(d.result); }
  };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: URL0 });
  for (let i = 0; i < 60 && !(await evaluate("!!document.querySelector('.mds-canvaswrap canvas')")); i++) await sleep(200);
  const browser = await evaluate("navigator.userAgent");
  console.log(`Browser: ${browser}`);
  await sleep(500);
  check("workspace opens the drawing named in the URL", (await text(".mds-header")).includes("Harness plan"));
  await shot("01-empty-workspace");

  // 1 LINE by typed coordinates (spec example) + CIRCLE; typing anywhere goes to the command line
  await cmd("L", "0,0", "4200,0", "4200,3600", "0,3600", "C");
  await cmd("C", "2100,1800", "500");
  await save();
  let e = await ents();
  check("LINE 0,0 → 4200,0 → 4200,3600 → 0,3600 → C makes 4 exact lines", e.length === 5 && e[0].b.x === 4200 && e[1].b.y === 3600 && e[3].b.x === 0 && e[3].b.y === 0, `${e.length} objects`);
  check("CIRCLE centre 2100,1800 radius 500 saved exactly", e[4].type === "circle" && e[4].c.x === 2100 && e[4].r === 500);
  check("Ctrl+S saves to the server (version 2) and the header says Saved", (await store()).drawings["dwg-1"].version === 2 && (await text(".mds-header")).includes("Saved"));

  // view geometry after zoom extents (same maths as View.fit with 8% margin)
  await cmd("Z", "E");
  const rect = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  const scale = Math.min((rect.w * 0.84) / 4200, (rect.h * 0.84) / 3600);
  const S = (x, y) => ({ x: rect.x + rect.w / 2 + (x - 2100) * scale, y: rect.y + rect.h / 2 - (y - 1800) * scale });
  await shot("02-drawn-and-zoomed");

  // 2 click-select a line; properties show its exact length; edit length to 5000
  let p = S(2100, 0);
  await click(p.x, p.y);
  const props = await text(".mds-props");
  check("click selects the bottom line; Properties shows Line and Length 4200.00 mm", props.includes("Line") && props.includes("4200.00 mm"));
  await shot("03-line-selected-properties");
  const lenInput = await evaluate(`(() => { const rows=[...document.querySelectorAll('.mds-prow')]; const r=rows.find(x=>x.querySelector('label')?.textContent==='Length'); const i=r?.querySelector('input'); if(!i) return false; i.focus(); i.select(); return true; })()`);
  if (lenInput) { await type("5000"); await key("Enter"); }
  await save();
  e = await ents();
  check("editing Length = 5000 in Properties moves the end point exactly (5000, 0)", e[0].b.x === 5000 && e[0].b.y === 0 && e[0].a.x === 0);
  await key("Escape");

  // 3 window (L→R) vs crossing (R→L) selection
  let a = S(1500, 1200), b = S(2700, 2400);
  await drag(a.x, a.y, b.x, b.y);
  check("window selection (left→right) around the circle selects exactly 1 object", (await text(".mds-status")).includes("1 selected"));
  await key("Escape");
  a = S(800, 300); b = S(-300, 3700);
  await drag(a.x, a.y, b.x, b.y);
  let cs = await text(".mds-status");
  // rectangle x -300..800, y 300..3700: touches the left edge and the top edge (y=3600); not the bottom edge (y=0)
  check("crossing selection (right→left) picks exactly the 2 lines it touches", cs.includes("2 selected"), cs.match(/\d+ selected/)?.[0] || "none selected");
  await key("Escape");
  // a selection drag that ends outside the canvas (over the toolbars) must still select
  a = S(800, 300); b = { x: S(-300, 0).x, y: rect.y - 30 };
  await drag(a.x, a.y, b.x, b.y);
  cs = await text(".mds-status");
  check("a crossing drag that ends outside the canvas still selects", /\d+ selected/.test(cs), cs.match(/\d+ selected/)?.[0] || "none selected");
  await key("Escape");

  // 4 MOVE the circle by typed displacement, then undo / redo
  a = S(1500, 1200); b = S(2700, 2400);
  await drag(a.x, a.y, b.x, b.y);
  await cmd("M", "2100,1800", "@1000,0");
  await save();
  e = await ents();
  check("MOVE with @1000,0 moves the circle centre exactly to 3100,1800", e[4].c.x === 3100 && e[4].c.y === 1800);
  await key("z", { modifiers: 2, code: "KeyZ" }); await save();
  e = await ents();
  check("Ctrl+Z restores it to 2100,1800 (and the undo is saved)", e[4].c.x === 2100);
  await key("y", { modifiers: 2, code: "KeyY" }); await key("z", { modifiers: 2, code: "KeyZ" }); await save();

  // 5 object snap: start LINE and click near (not on) the corner 4200,3600 -> exact endpoint
  await key("Escape");
  await cmd("L");
  p = S(4200, 3600);
  await mouse("mouseMoved", p.x + 5, p.y - 4); await sleep(80);
  await shot("04-endpoint-snap-marker");
  await click(p.x + 5, p.y - 4);
  await cmd("@0,500"); await key("Escape");
  await save();
  e = await ents();
  const sn = e[e.length - 1];
  check("clicking 6 px from the corner snaps to the exact endpoint (4200, 3600)", sn.type === "line" && sn.a.x === 4200 && sn.a.y === 3600 && sn.b.y === 4100, JSON.stringify(sn.a));

  // 6 intersection snap: draw a diagonal then pick its crossing with a line
  await cmd("L", "0,4500", "4200,-500", "");
  await cmd("L");
  const ix = 0 + (4200 * (4500 - 1800)) / 5000; // diagonal crosses y=1800? use the circle-free crossing with the left/right edges below
  void ix;
  // the diagonal from (0,4500) to (4200,-500) crosses the bottom line y=0 at x = 4200*4500/5000 = 3780
  p = S(3780, 0);
  await click(p.x - 3, p.y + 3);
  await cmd("@0,-400"); await key("Escape"); await save();
  e = await ents();
  const isn = e[e.length - 1];
  check("intersection snap gives the exact crossing (3780, 0)", near(isn.a.x, 3780, 1e-9) && near(isn.a.y, 0, 1e-9), JSON.stringify(isn.a));

  // 7 grip editing: select the top line and drag its left end grip
  p = S(2100, 3600); await click(p.x, p.y);
  const g0 = S(0, 3600), g1 = S(-600, 3600);
  await drag(g0.x, g0.y, g1.x, g1.y);
  await save(); await key("Escape");
  e = await ents();
  check("dragging a grip moves that end point (about -600 along X; screen precision)", near(e[2].b.x, -600, 2 / scale) && near(e[2].b.y, 3600, 2 / scale), `${e[2].b.x.toFixed(2)}, ${e[2].b.y.toFixed(2)}`);

  // 8 layers: new layer through the layer manager, make it current, draw on it
  await cmd("LA"); await sleep(150);
  await shot("05-layer-manager");
  // the Layer Properties Manager palette: New Layer (its name ready to type; Enter keeps Layer1), Set Current, close
  await evaluate("document.querySelector('[data-testid=lp-new]').click(), true"); await sleep(150);
  await key("Enter"); await sleep(100);
  await evaluate("document.querySelector('[data-testid=lp-current]').click(), true"); await sleep(100);
  await evaluate("document.querySelector('[data-testid=lp-close]').click(), true"); await sleep(80);
  await cmd("REC", "6000,0", "@1000,800"); await save();
  let st = await store();
  const d1 = st.drawings["dwg-1"].data;
  const rec = d1.entities[d1.order[d1.order.length - 1]];
  check("new layer created, made current, and the rectangle was drawn on it", d1.layers.length === 16 && rec.layer === d1.layers[15].id && d1.currentLayer === d1.layers[15].id);

  // 9 units: architectural feet-inches input while the drawing is in mm
  await cmd("L", "0,-1000", "@8'6\",0", ""); await save();
  e = await ents();
  check("typing @8'6\",0 draws exactly 2590.8 mm", near(e[e.length - 1].b.x, 2590.8, 1e-9));
  // Space works like Enter (CAD habit) except inside a feet-inches value
  const spaceKey = async () => { await send("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", text: " ", windowsVirtualKeyCode: 32 }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32 }); await sleep(40); };
  await type("L"); await spaceKey(); await type("0,-2000"); await spaceKey(); await type("@7' 4 1/2\",0"); await key("Enter"); await spaceKey();
  await save();
  e = await ents();
  check("Space submits like Enter; a space inside 7' 4 1/2\" stays part of the value", near(e[e.length - 1].a.y, -2000, 1e-9) && near(e[e.length - 1].b.x, 7 * 304.8 + 4.5 * 25.4, 1e-9), JSON.stringify(e[e.length - 1].b));

  // 10 conflict: someone else saved in between -> refused, banner offers a copy; copy keeps my work
  await evaluate("window.__mdsStore.drawings['dwg-1'].version += 1");
  await cmd("C", "9000,0", "300"); await save(); await sleep(150);
  const banner = await text(".mds-banner");
  check("a stale save is refused and the banner offers to save my version as a copy", banner.includes("newer version") && banner.includes("Save my version as a copy"));
  await shot("06-conflict-banner");
  await evaluate("[...document.querySelectorAll('.mds-banner button')].find(b=>b.textContent.startsWith('Save my version')).click()"); await sleep(120);
  await key("Enter"); await sleep(400);
  st = await store();
  const copy = Object.values(st.drawings).find((x) => x.id !== "dwg-1");
  check("Save as copy creates a new drawing containing my circle at 9000,0", copy && Object.values(copy.data.entities).some((x) => x.type === "circle" && x.c.x === 9000), copy?.name);
  check("the copy opens in a new tab (2 tabs)", (await evaluate("document.querySelectorAll('.mds-dtab').length")) === 2);

  // 11 revision of the copy through the File menu
  await evaluate("[...document.querySelectorAll('.mds-menu > button')].find(b=>b.textContent==='File').dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))"); await sleep(80);
  await shot("07-file-menu");
  await evaluate("[...document.querySelectorAll('.mds-dropdown .mds-mi')].find(b=>b.textContent.startsWith('Save revision')).click()"); await sleep(80);
  await type("R1 for client"); await key("Enter"); await sleep(300);
  st = await store();
  check("File > Save revision records R1 as an exact snapshot", st.revisions.length === 1 && st.revisions[0].label === "R1 for client" && st.revisions[0].data.order.length === copy.data.order.length);

  // 12 recovery copy after the browser closes without saving
  await cmd("C", "9000,2000", "100"); await sleep(1800); // recovery copy is written 1.5 s after a change
  const hasRec = await evaluate("Object.keys(localStorage).filter(k=>k.startsWith('mds.recovery.')).length");
  check("an unsaved change is kept as a local recovery copy within 2 s", hasRec >= 1);

  // 12b the browser "crashes" (page reload; the fake server restarts at version 1) -> the recovery offer appears
  await send("Page.reload", { ignoreCache: false });
  for (let i = 0; i < 60 && !(await evaluate("!!document.querySelector('.mds-modal')")); i++) await sleep(200);
  check("leaving with unsaved changes shows the browser warning first", dialogs.includes("beforeunload"), dialogs.join(","));
  const recText = await text(".mds-modal");
  check("after a reload, unsaved changes found on this device are offered back", recText.includes("Unsaved changes found on this device"), recText.slice(0, 90).replace(/\s+/g, " "));
  await shot("09-recovery-offer");
  await evaluate("[...document.querySelectorAll('.mds-modal button')].find(b=>b.textContent.startsWith('Open my changes')||b.textContent.startsWith('Restore my changes')).click()"); await sleep(300);
  const tabsNow = await evaluate("[...document.querySelectorAll('.mds-dtab .nm')].map(x=>x.textContent)");
  check("the recovered changes open (in a new tab when the server moved on)", tabsNow.length >= 1 && (await evaluate("document.querySelectorAll('.mds-canvaswrap canvas').length")) === 2, tabsNow.join(" | "));

  // 13 rendering cost in this browser for large drawings (canvas 2D, 1600x900)
  const perf = await evaluate(`(async () => {
    const { Drawing, createDocument } = await import('/src/studio/core/document.js');
    const { View, drawBase } = await import('/src/studio/render/renderer.js');
    const out = [];
    for (const n of [1000, 10000, 50000]) {
      const d = new Drawing(createDocument()); const side = Math.ceil(Math.sqrt(n));
      d.transact('b', (tx) => { for (let i = 0; i < n; i++) { const x = (i % side) * 1000, y = Math.floor(i / side) * 1000;
        if (i % 3 === 0) tx.add({ type: 'line', a: { x, y }, b: { x: x + 800, y: y + 300 } });
        else if (i % 3 === 1) tx.add({ type: 'circle', c: { x: x + 400, y: y + 400 }, r: 250 });
        else tx.add({ type: 'polyline', pts: [{ x, y }, { x: x + 600, y }, { x: x + 600, y: y + 600 }], closed: true }); } });
      const c = document.createElement('canvas'); const v = new View(); v.w = 1600; v.h = 900; v.fit(d.extents());
      drawBase(c, { drawing: d, view: v, selection: [] });
      const t = performance.now(); for (let k = 0; k < 10; k++) drawBase(c, { drawing: d, view: v, selection: [] }); c.getContext('2d').getImageData(0, 0, 1, 1);
      const full = (performance.now() - t) / 10;
      v.zoomAt({ x: 800, y: 450 }, 20);
      const t2 = performance.now(); for (let k = 0; k < 10; k++) drawBase(c, { drawing: d, view: v, selection: [] }); c.getContext('2d').getImageData(0, 0, 1, 1);
      out.push({ n, fullViewMs: +full.toFixed(1), zoomedInMs: +((performance.now() - t2) / 10).toFixed(1) });
    }
    return out;
  })()`);
  for (const r of perf) console.log(`RENDER ${String(r.n).padStart(6)} objects: whole drawing in view ${r.fullViewMs} ms/frame; zoomed in (culling) ${r.zoomedInMs} ms/frame`);
  check("render timings measured for 1k / 10k / 50k objects", perf.length === 3);
  fs.writeFileSync(path.join(OUT, "render-perf.json"), JSON.stringify({ browser, perf }, null, 2));
  await shot("08-final");
} catch (err) {
  check("test run completed without a crash", false, err.stack || String(err));
} finally {
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed. Screenshots: ${OUT}`);
  fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(results, null, 2));
  try { ws?.close(); } catch { /* closed */ }
  edge.kill();
  await removeProfile(profile);                // the temp Edge profile goes too (they once filled the disk)
  process.exit(failed ? 1 : 0);
}
