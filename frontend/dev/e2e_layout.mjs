// Mood Design Studio — paper layouts and PDF plot in a REAL browser: + layout tab, page setup, title block, mouse drag of a
// viewport (move / Ctrl+pan), MVIEW by two clicks, Ctrl+P, the downloaded PDF measured (5000 mm at 1:50 = 100 mm) and opened
// by pdf-lib, PUBLISH of two layouts, undo / redo, reload, model plot fit to paper. Headless Edge.
//   npx vite --config vite.harness.config.js --port 5199 (other terminal), then: node dev/e2e_layout.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const URL0 = "http://localhost:5199/dev/studio-harness.html";
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-layout");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 1000;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mds-edge-"));
const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", "--remote-debugging-port=9347", `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
let ws, msgId = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch("http://127.0.0.1:9347/json/list")).json(); const page = list.find((t) => t.type === "page"); if (page) return page.webSocketDebuggerUrl; } catch { /* starting */ }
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

  const { PDFDocument } = await import("pdf-lib");
  const zlib = await import("node:zlib");
  const PT = 72 / 25.4;
  const waitFor = async (expr, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await evaluate(expr)) return true; await sleep(200); } return false; };
  const rectOf = (sel, text) => evaluate(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.trim().startsWith(${JSON.stringify(text)}) && !x.disabled); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const clickOn = async (sel, text) => { const p = await rectOf(sel, text); if (!p) throw new Error(`not found: ${text}`); await click(p.x, p.y); await sleep(150); };
  async function drag(x0, y0, x1, y1, modifiers = 0) {
    await mouse("mouseMoved", x0, y0, { modifiers }); await sleep(40);
    await mouse("mousePressed", x0, y0, { button: "left", clickCount: 1, buttons: 1, modifiers }); await sleep(40);
    for (let i = 1; i <= 8; i++) { await mouse("mouseMoved", x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8, { button: "left", buttons: 1, modifiers }); await sleep(25); }
    await mouse("mouseReleased", x1, y1, { button: "left", clickCount: 1, modifiers }); await sleep(150);
  }
  const doc = async () => (await store()).drawings["dwg-1"].data;
  const activeTab = () => evaluate("[...document.querySelectorAll('.mds-ltab')].find((b) => b.classList.contains('active'))?.textContent.trim() || ''");
  const histText = () => evaluate("document.querySelector('.mds-cmd-hist')?.innerText || ''");
  const setSelect = (label, value) => evaluate(`(() => { const s = document.querySelector('select[aria-label="${label}"]'); if (!s) return false; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
  // the PDF files the browser downloads are caught here (test side only) so they can be checked
  await evaluate(`window.__pdfs = []; (() => { const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { if (b.type === "application/pdf") { const r = new FileReader(); r.onload = () => window.__pdfs.push(r.result.split(",")[1]); r.readAsDataURL(b); } return o(b); }; })(); true`);
  const nextPdf = async (n) => { await waitFor(`window.__pdfs.length >= ${n}`, 15000); const b64 = await evaluate(`window.__pdfs[${n - 1}] || ""`); return new Uint8Array(Buffer.from(b64, "base64")); };
  /** content streams of the PDF (uncompressed text) */
  const streams = (bytes) => {
    const s = Buffer.from(bytes).toString("latin1"), out = [];
    const re = /<< \/Length (\d+)( \/Filter \/FlateDecode)? >>\nstream\n/g;
    let m;
    while ((m = re.exec(s))) { const st = m.index + m[0].length, raw = Buffer.from(bytes.slice(st, st + +m[1])); out.push((m[2] ? zlib.inflateSync(raw) : raw).toString("latin1")); }
    return out;
  };
  /** horizontal stroked single segments (x0, y0, x1) in pt */
  const hSegs = (c) => { const L = c.split("\n"), out = []; for (let i = 0; i + 2 < L.length; i++) { const a = L[i].split(" "), b = L[i + 1].split(" "); if (a[2] === "m" && b[2] === "l" && L[i + 2] === "S" && Math.abs(+a[1] - +b[1]) < 1e-6) out.push({ x0: +a[0], y: +a[1], x1: +b[0] }); } return out; };

  // ---------------------------------------------------------------- a drawing, then a layout from the + tab
  await cmd("LINE", "0,0", "5000,0", "");
  await cmd("CIRCLE", "2500,1500", "500");
  await cmd("TEXT", "0,2500", "250", "0", "PLAN", "");
  check("before any layout only the Model tab exists", (await evaluate("[...document.querySelectorAll('.mds-ltab')].map((b) => b.textContent.trim()).join('|')")) === "Model|+");
  await clickOn(".mds-ltab", "+");
  await sleep(300);
  check("clicking + makes Layout1 and shows it with its page setup panel", (await activeTab()) === "Layout1" && await evaluate("!!document.querySelector('.mds-pagesetup')"));
  // where the sheet is on the screen: the paper view fits the A3 sheet (420 × 297) with a 4 % margin
  const wrap = await evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; })()");
  const k = Math.min((wrap.w * 0.92) / 420, (wrap.h * 0.92) / 297);
  const scr = (x, y) => ({ x: wrap.l + wrap.w / 2 + (x - 210) * k, y: wrap.t + wrap.h / 2 - (y - 148.5) * k });
  const px = (p) => evaluate(`(() => { const c = document.querySelector('.mds-canvaswrap canvas'); const r = c.getBoundingClientRect(); const d = c.getContext('2d').getImageData(Math.round((${p.x} - r.left) * c.width / r.width), Math.round((${p.y} - r.top) * c.height / r.height), 1, 1).data; return [d[0], d[1], d[2]]; })()`);
  const white = await px(scr(12.5, 150)), grey = await px({ x: wrap.l + 4, y: wrap.t + 4 });
  check("the canvas shows a white sheet on a grey desk", white.every((v) => v === 255) && grey.join(",") === "139,146,155", `sheet ${white} desk ${grey}`);
  let d1 = await doc();
  // nothing is saved until Ctrl+S: read the layout from the screen after saving
  await save(); d1 = await doc();
  const lo = d1.layouts?.[0], v1 = lo?.viewports[0];
  check("Layout1: A3 landscape, title block, one viewport with the whole drawing at 1:20", lo && lo.paper === "A3" && lo.orient === "landscape" && lo.titleBlock.show && v1 && v1.scale === 20 && v1.x === 15 && v1.y === 55, v1 ? `${v1.x},${v1.y} ${v1.w}×${v1.h} 1:${v1.scale}` : "none");
  await shot("layout1");

  // ---------------------------------------------------------------- page setup: scale 1:50, title, typing a model command
  await setSelect("Viewport scale", "50");
  await sleep(200);
  const titleOk = await evaluate(`(() => { const row = [...document.querySelectorAll('.mds-pagesetup .mds-prow')].find((r) => r.querySelector('label')?.textContent === 'Drawing title'); const i = row?.querySelector('input'); if (!i) return false; i.focus(); i.select(); return document.activeElement === i; })()`);
  check("the title block fields are in the page setup panel", titleOk);
  await type("GROUND FLOOR PLAN"); await key("Enter"); await sleep(150);
  await click(wrap.l + 40, wrap.t + wrap.h - 40);   // back to the canvas (empty desk: nothing selected)
  await cmd("LINE");
  check("on a layout tab a model command explains where it works", /LINE works in model space/.test(await histText()));
  await save(); d1 = await doc();
  check("scale 1:50 and the drawing title are stored", d1.layouts[0].viewports[0].scale === 50 && d1.layouts[0].titleBlock.fields.title === "GROUND FLOOR PLAN");

  // ---------------------------------------------------------------- mouse: move the viewport, Ctrl+drag pans inside it
  const vA = d1.layouts[0].viewports[0];
  const inside = scr(vA.x + 60, vA.y + 30);
  await drag(inside.x, inside.y, inside.x + 50, inside.y);
  await save(); d1 = await doc();
  const vB = d1.layouts[0].viewports[0];
  check("dragging the viewport moves it on the sheet (whole millimetres)", vB.x === Math.round(vA.x + 50 / k) && vB.y === vA.y && vB.cx === vA.cx, `x ${vA.x} → ${vB.x} (expected ${Math.round(vA.x + 50 / k)})`);
  const in2 = scr(vB.x + 60, vB.y + 30);
  await drag(in2.x, in2.y, in2.x, in2.y - 40, 2);
  await save(); d1 = await doc();
  const vC = d1.layouts[0].viewports[0];
  check("Ctrl+drag pans the drawing inside the viewport (sheet position unchanged)", vC.x === vB.x && Math.abs(vC.cy - (vB.cy - (40 / k) * 50)) < 1e-6, `cy ${vB.cy} → ${vC.cy}`);
  await key("z", { modifiers: 2, code: "KeyZ" }); await sleep(150); await save(); d1 = await doc();
  check("Ctrl+Z undoes the pan", Math.abs(d1.layouts[0].viewports[0].cy - vB.cy) < 1e-9);
  // put the line back in the middle for the measurement below
  await setSelect("Viewport scale", "50");
  await clickOn(".mds-pagesetup button", "Centre");
  await save(); d1 = await doc();

  // ---------------------------------------------------------------- MVIEW with two clicks on the sheet
  await cmd("MVIEW");
  const c1 = scr(250, 200), c2 = scr(330, 260);
  await click(c1.x, c1.y); await click(c2.x, c2.y); await sleep(200);
  await save(); d1 = await doc();
  const v2 = d1.layouts[0].viewports[1];
  const tol = 1.5 / k;
  check("MVIEW: two clicks on the sheet add a second viewport there (corners to 0.1 mm)", v2 && [v2.x, v2.y, v2.w, v2.h].every((v) => Math.abs(v * 10 - Math.round(v * 10)) < 1e-9) && Math.abs(v2.x - 250) < tol && Math.abs(v2.y - 200) < tol && Math.abs(v2.w - 80) < tol && Math.abs(v2.h - 60) < tol, v2 ? `${v2.x.toFixed(2)},${v2.y.toFixed(2)} ${v2.w.toFixed(2)}×${v2.h.toFixed(2)} 1:${v2.scale}` : "none");
  await shot("layout1-two-viewports");

  // ---------------------------------------------------------------- Ctrl+P: plot the layout, measure the PDF
  await key("p", { modifiers: 2, code: "KeyP" });
  check("Ctrl+P opens Plot to PDF with this layout chosen", await waitFor("!!document.querySelector('.mds-modal') && /Plot to PDF/.test(document.querySelector('.mds-modal').innerText) && document.querySelector('select[aria-label=\"What to plot\"]').value === 'layout'", 5000));
  await clickOn(".mds-modal button", "Plot PDF");
  const pdf1 = await nextPdf(1);
  check("the dialog reports the file, the paper and the scales", await waitFor("/saved to your downloads/.test(document.querySelector('.mds-modal').innerText) && /1:50/.test(document.querySelector('.mds-modal').innerText)", 5000));
  fs.writeFileSync(path.join(OUT, "layout1.pdf"), pdf1);
  let p1 = null;
  try { p1 = await PDFDocument.load(pdf1); } catch (e) { check("pdf-lib opens the plotted PDF", false, e.message); }
  if (p1) {
    const sz = p1.getPage(0).getSize();
    check("pdf-lib (independent library) opens it: 1 page, A3 landscape 420 × 297 mm", p1.getPageCount() === 1 && Math.abs(sz.width / PT - 420) < 1e-3 && Math.abs(sz.height / PT - 297) < 1e-3, `${(sz.width / PT).toFixed(3)} × ${(sz.height / PT).toFixed(3)} mm`);
  }
  const c = streams(pdf1)[0] || "";
  const longest = hSegs(c).map((s) => Math.abs(s.x1 - s.x0) / PT).filter((l) => Math.abs(l - 100) < 1);
  check("MEASURED: the 5000 mm line plots at 100.000 mm (1:50)", longest.length >= 1 && longest.every((l) => Math.abs(l - 100) < 1e-3), longest.map((l) => l.toFixed(4)).join(", ") || "no 100 mm line");
  check("the title block text is real text in the PDF", c.includes("(GROUND FLOOR PLAN) Tj") && c.includes("(1:50, ") || c.includes("(1:50) Tj"), "");
  await key("Escape"); await sleep(150);

  // ---------------------------------------------------------------- a second layout, PUBLISH both into one PDF
  await clickOn(".mds-ltab", "+");
  await sleep(300);
  check("a second layout tab Layout2", (await activeTab()) === "Layout2");
  await cmd("PUBLISH");
  check("PUBLISH lists both layouts", await waitFor("document.querySelectorAll('.mds-modal input[type=checkbox]').length === 2", 5000));
  await clickOn(".mds-modal button", "Publish 2 sheets");
  const pdf2 = await nextPdf(2);
  fs.writeFileSync(path.join(OUT, "published.pdf"), pdf2);
  let p2 = null;
  try { p2 = await PDFDocument.load(pdf2); } catch (e) { check("pdf-lib opens the published PDF", false, e.message); }
  check("published PDF: 2 pages, one per layout", p2 && p2.getPageCount() === 2);
  await key("Escape"); await sleep(150);

  // ---------------------------------------------------------------- undo / redo of a layout, save and reload
  await key("z", { modifiers: 2, code: "KeyZ" }); await sleep(200);
  check("Ctrl+Z removes Layout2 and goes back to Model", !(await evaluate("[...document.querySelectorAll('.mds-ltab')].some((b) => b.textContent.trim() === 'Layout2')")) && (await activeTab()) === "Model");
  await key("y", { modifiers: 2, code: "KeyY" }); await sleep(200);
  check("Ctrl+Y brings Layout2 back", await evaluate("[...document.querySelectorAll('.mds-ltab')].some((b) => b.textContent.trim() === 'Layout2')"));
  await save();
  // close the drawing and open it again from the server (the test server keeps drawings in memory for this page)
  await clickOn(".mds-dtab .x", "✕");
  await waitFor("!!document.querySelector('.mds-empty')", 5000);
  await clickOn(".mds-empty button", "Open drawing");
  await waitFor("!!document.querySelector('.mds-modal tr.click')", 5000);
  await clickOn(".mds-modal tr.click", "");
  await waitFor("!!document.querySelector('.mds-canvaswrap canvas')", 20000); await sleep(600);
  check("closed and opened again: the layouts are still there", (await evaluate("[...document.querySelectorAll('.mds-ltab')].map((b) => b.textContent.trim()).join('|')")) === "Model|Layout1|Layout2|+");

  // ---------------------------------------------------------------- PLOT from Model: fit to paper
  await clickOn(".mds-menubar button, .mds-menu button, button", "File");
  await clickOn("button, .mds-mi", "Plot to PDF");
  check("File › Plot to PDF on the Model tab plots model space", await waitFor("document.querySelector('select[aria-label=\"What to plot\"]')?.value === 'model'", 5000));
  await clickOn(".mds-modal button", "Plot PDF");
  const pdf3 = await nextPdf(3);
  fs.writeFileSync(path.join(OUT, "model-fit.pdf"), pdf3);
  const fit = hSegs(streams(pdf3)[0] || "").map((s) => Math.abs(s.x1 - s.x0) / PT).sort((a, b) => b - a);
  // fit to paper: the free area of A3 with the title block is 390 × 227 mm; the drawing is 5000 wide → the line fills 390 mm
  check("MEASURED: fit to paper puts the 5000 mm line across the 390 mm free width", fit.some((l) => Math.abs(l - 390) < 1e-3), fit.slice(0, 3).map((l) => l.toFixed(3)).join(", "));
  await shot("plot-model");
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
