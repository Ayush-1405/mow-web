// Mood Design Studio — DXF in a REAL browser: draw, File › Export DXF (inches) by mouse, check the downloaded file,
// then import that file on the Studio home page (units, report, save) and check the saved drawing. Headless Edge.
//   npx vite --config vite.harness.config.js   (other terminal), then: node dev/e2e_dxf.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const URL0 = "http://localhost:5199/dev/studio-harness.html";
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-dxf");
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 1000;
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mds-edge-"));
const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", "--remote-debugging-port=9345", `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "about:blank"], { stdio: "ignore" });
let ws, msgId = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch("http://127.0.0.1:9345/json/list")).json(); const page = list.find((t) => t.type === "page"); if (page) return page.webSocketDebuggerUrl; } catch { /* starting */ }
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

  const { readDxf } = await import(new URL("../src/studio/io/dxf/read.js", import.meta.url).href);
  const waitFor = async (expr, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await evaluate(expr)) return true; await sleep(200); } return false; };
  const rectOf = (sel, text) => evaluate(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.trim().startsWith(${JSON.stringify(text)}) && !x.disabled); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const clickOn = async (sel, text) => { const p = await rectOf(sel, text); if (!p) throw new Error(`not found: ${text}`); await click(p.x, p.y); await sleep(150); };

  // ---------------------------------------------------------------- export
  await cmd("LINE", "0,0", "4200,0", "");
  await cmd("CIRCLE", "1000,1000", "250");
  await cmd("RECTANG", "2000,0", "3000,600");
  await cmd("HATCH", "P", "ANSI31", "SC", "10", "2500,300", "");
  await cmd("DIMLINEAR", "0,0", "4200,0", "2100,-500");
  await cmd("TEXT", "0,1500", "100", "0", "KITCHEN Ø25", "");
  await save();
  // the file the browser downloads is caught here (test side only) so it can be checked
  await evaluate("window.__dxfOut = null; (() => { const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { b.text().then((t) => { window.__dxfOut = t; }); return o(b); }; })(); true");
  await clickOn(".mds-menubar button, .mds-menu button, button", "File");
  await clickOn("button, .mds-mitem, [role=menuitem]", "Export DXF");
  check("File › Export DXF… opens the export dialog", await waitFor("!!document.querySelector('.mds-modal') && /Export DXF/.test(document.querySelector('.mds-modal').innerText)", 5000));
  await evaluate(`(() => { const s = document.querySelector('select[aria-label="DXF units"]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(s, "in"); s.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
  await sleep(100);
  await clickOn(".mds-modal button", "Export");
  const got = await waitFor("typeof window.__dxfOut === 'string'", 10000);
  const text = got ? await evaluate("window.__dxfOut") : "";
  check("Export writes a DXF file and the dialog reports what was written", got && /Written: .*LINE/.test(await evaluate("document.querySelector('.mds-modal').innerText")), `${(text.length / 1024).toFixed(0)} KB`);
  fs.writeFileSync(path.join(OUT, "exported.dxf"), text);
  await shot("dxf-export-dialog");
  let r = null;
  try { r = readDxf(text); } catch (e) { check("the exported file reads back", false, e.message); }
  if (r) {
    const line = r.entities.find((e) => e.type === "LINE");
    check("exported in inches: $INSUNITS = 1 and the 4200 mm wall is 165.354… in", r.header.$INSUNITS === 1 && line && Math.abs(line.data.b.x - 4200 / 25.4) < 1e-9, line ? String(line.data.b.x) : "");
    const types = r.entities.map((e) => e.type);
    check("exported objects: LINE, CIRCLE, LWPOLYLINE, HATCH, DIMENSION, TEXT", ["LINE", "CIRCLE", "LWPOLYLINE", "HATCH", "DIMENSION", "TEXT"].every((t) => types.includes(t)), types.join(","));
    check("text with Ø written as \\U+00D8", text.includes("KITCHEN \\U+00D825"));
  }
  await key("Escape");

  // ---------------------------------------------------------------- import that file on the Studio home page
  await send("Page.navigate", { url: "about:blank" }); await sleep(300);
  await send("Page.navigate", { url: URL0 + "#home" });
  check("Studio home shows Import DWG / DXF", await waitFor("document.body.innerText.includes('Import DWG / DXF')", 20000));
  await clickOn("button", "⇪ Import DWG / DXF");
  await waitFor("!!document.querySelector('input[type=file]')", 5000);
  const { root } = await send("DOM.getDocument", { depth: -1 });
  const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector: "input[type=file]" });
  await send("DOM.setFileInputFiles", { nodeId, files: [path.resolve(path.join(OUT, "exported.dxf"))] });
  const read = await waitFor("document.body.innerText.includes('Convert and show report')", 30000);
  const unitShown = await evaluate("document.querySelector('select')?.selectedOptions[0]?.textContent");
  check("the DXF is read; units suggested from the file: Inches", read && unitShown === "Inches", `${unitShown} — ${await evaluate("document.querySelector('.msg.info')?.innerText || ''")}`);
  await clickOn("button", "Convert and show report");
  const reported = await waitFor("document.body.innerText.includes('Import report')", 30000);
  const repText = await evaluate("document.body.innerText");
  check("import report: lines, circles, polylines, hatches, dimensions, texts imported exactly; nothing left out", reported && /Imported exactly/.test(repText) && /hatches/.test(repText) && /dimensions/.test(repText) && !/Not imported/.test(repText));
  await shot("dxf-import-report");
  const before = Object.keys((await store()).drawings);
  await clickOn("button", "Save and open");
  const saved = await waitFor(`Object.keys(window.__mdsStore.drawings).length > ${before.length}`, 20000);
  const st = await store();
  const id = Object.keys(st.drawings).find((k) => !before.includes(k));
  const d = id ? st.drawings[id].data : null;
  const ents2 = d ? d.order.map((k) => d.entities[k]) : [];
  const w2 = ents2.find((e) => e.type === "line");
  const c2 = ents2.find((e) => e.type === "circle");
  const dim2 = ents2.find((e) => e.type === "dim");
  check("saved drawing: the wall is 4200 mm again, the circle r 250, the dimension kept as a dimension", saved && w2 && Math.abs(w2.b.x - 4200) < 1e-6 && c2 && Math.abs(c2.r - 250) < 1e-6 && dim2?.kind === "linear",
    w2 ? `wall ${w2.b.x}, circle ${c2?.r}, dim ${dim2?.kind}` : "missing");
  check("the hatch keeps its pattern and scale", ents2.some((e) => e.type === "hatch" && e.pattern === "ANSI31" && Math.abs(e.scale - 10) < 1e-9));
  check("the text keeps Ø", ents2.some((e) => e.type === "text" && e.value === "KITCHEN Ø25"));
  await waitFor("!!document.querySelector('.mds-canvaswrap canvas')", 20000);
  await sleep(600);
  await shot("dxf-imported-open");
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
