// Mood Design Studio — the office standard in a real browser (headless Edge, real keys and mouse): Layer manager › Add
// office layers (and undo), Dimension style › Use office standard, a dimension drawn after it (dashed line measured on the
// screen's pixels, the ½ drawn stacked), the number format changed to feet-inches in the dialog, and a new drawing started
// on the office standard from the Studio home page.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_office.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const URL0 = "http://localhost:5199/dev/studio-harness.html";
const PORT = 9355;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-office");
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
async function cmd(...inputs) { for (const t of inputs) { if (t) await type(t); await key("Enter"); await sleep(60); } }
const store = () => evaluate("JSON.parse(JSON.stringify(window.__mdsStore))");
const docOf = async (id) => (await store()).drawings[id].data;
async function save() { await key("s", { modifiers: 2, code: "KeyS" }); await sleep(350); }
async function waitFor(expr, ms = 15000) { for (let t = 0; t < ms; t += 150) { if (await evaluate(expr)) return true; await sleep(150); } return false; }
const clickButton = (text, scope = "") => evaluate(`(() => { const b = [...document.querySelectorAll('${scope} button')].find((x) => x.textContent.trim() === ${JSON.stringify(text)} && !x.disabled); if (!b) return false; b.click(); return true; })()`);
async function openDimStyle() {
  const fm = await evaluate("(() => { const r = [...document.querySelectorAll('.mds-menubar button')].find((b) => b.textContent.trim() === 'Format').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()");
  await click(fm.x, fm.y); await sleep(150);
  await evaluate("[...document.querySelectorAll('.mds-dropdown button.mds-mi')].find((b) => b.textContent.trim().startsWith('Dimension style') && !b.disabled).click()");
  return waitFor("!!document.querySelector('[data-testid=ds-list]')", 3000);
}
const setField = (label, v) => evaluate(`(() => { const el = document.querySelector('[aria-label="${label}"]'); const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); return el.value; })()`);
// every string the page draws with fillText from now on (to see 81 + 1 over 2 drawn as separate pieces)
const spyText = () => evaluate(`(() => { window.__texts = []; if (!window.__spy) { window.__spy = true; const f = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__texts.push(String(t)); return f.call(this, t, ...a); }; } return true; })()`);
const texts = () => evaluate("window.__texts.slice()");

async function start(url) {
  await send("Page.navigate", { url });
  await sleep(300);
}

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
  await start(URL0);
  await waitFor("!!document.querySelector('.mds-canvaswrap canvas')", 30000);
  await sleep(500);

  // ---------------------------------------------------------------- Layer manager › Add office layers, then undo
  let doc = await docOf("dwg-1");
  const before = doc.layers.map((l) => l.name);
  await cmd("LA");
  check("Layer Properties Manager has an \"Add office layers\" button", await waitFor("!!document.querySelector('[data-testid=lp-office]')", 3000));
  await evaluate("document.querySelector('[data-testid=lp-office]').click(), true"); await sleep(150);
  await evaluate("document.querySelector('[data-testid=lp-close]').click(), true"); await sleep(150);
  await save();
  doc = await docOf("dwg-1");
  const added = doc.layers.map((l) => l.name).filter((n) => !before.includes(n));
  const lower = doc.layers.map((l) => l.name.toLowerCase());
  check("Add office layers: the missing office layers are added (wood, Defpoints…), none doubled (DIM / dim, FURNITURE / Furniture)",
    added.includes("wood") && added.includes("Defpoints") && new Set(lower).size === lower.length && !added.includes("dim") && !added.includes("Furniture"), added.join(", "));
  const wood = doc.layers.find((l) => l.name === "wood");
  check("…with the office colour and lineweight (wood: colour 26 = #4c1300, 0.18 mm)", wood && wood.color === "#4c1300" && wood.lineweight === 0.18, JSON.stringify(wood));
  await key("z", { modifiers: 2, code: "KeyZ" }); await sleep(150); await save();
  doc = await docOf("dwg-1");
  check("Ctrl+Z takes the office layers away again in one step", doc.layers.length === before.length, `${doc.layers.length} layers`);

  // ---------------------------------------------------------------- Dimension style › Use office standard
  await cmd("REC", "0,0", "2070.1,1000");          // 81.5" wide
  await cmd("ZOOM", "-300,-800", "2400,1300");
  check("Format › Dimension style opens the Dimension Style Manager", await openDimStyle());
  check("the manager has a \"Use office standard\" button", await clickButton("Use office standard", ".mds-modal"));
  await clickButton("Close", ".mds-modal");
  await sleep(200); await save();
  doc = await docOf("dwg-1");
  const st = doc.settings.dimStyle || {};
  check("office dimension style set: 3\" text, dots 1.25\", inches with stacked ½, dashed 0.13 mm, layer dim",
    Math.abs(st.textHeight - 76.2) < 1e-9 && st.arrow === "dot" && Math.abs(st.arrowSize - 31.75) < 1e-9 && st.fmt?.kind === "frac" && st.fmt?.den === 2 && st.fmt?.stack === true
    && st.linetype === "dashed" && st.lineweight === 0.13 && st.layer === "dim", JSON.stringify(st));
  check("…and the office layers came with it", doc.layers.some((l) => l.name === "wood") && doc.layers.some((l) => l.name === "Defpoints"));

  // ---------------------------------------------------------------- a dimension drawn now
  await spyText();
  await cmd("DLI", "0,0", "2070.1,0", "1035,-400");
  await sleep(200); await save();
  doc = await docOf("dwg-1");
  const dim = Object.values(doc.entities).find((e) => e.type === "dim");
  const dimLayer = dim && doc.layers.find((l) => l.id === dim.layer);
  check("DIMLINEAR after it: on the dimension layer, dashed 0.13 mm, dots, 3\" text, ½-inch fractions stacked",
    dim && dimLayer?.name.toLowerCase() === "dim" && dim.linetype === "dashed" && dim.lineweight === 0.13 && dim.arrow === "dot" && Math.abs(dim.h - 76.2) < 1e-9 && dim.fmt?.stack === true,
    dim ? `layer ${dimLayer?.name}, ${dim.linetype}, ${dim.lineweight}, ${dim.arrow}, h ${dim.h}, ${JSON.stringify(dim.fmt)}` : "no dimension");
  await cmd("ZOOM", "-300,-800", "2400,1300");
  await sleep(250);
  const drawnTexts = await texts();
  check("the value is drawn as 81 + a stacked 1 over 2 + \" (not \"81 1/2\" in a row)",
    drawnTexts.includes("81") && drawnTexts.includes("1") && drawnTexts.includes("2") && drawnTexts.includes("\"") && !drawnTexts.includes("81 1/2\""), drawnTexts.filter((t) => t.length < 12).slice(0, 12).join(" | "));
  // pixels: the dimension line (y = -400 mm) is broken into dashes; the rectangle's bottom edge (y = 0) is solid
  const runs = await evaluate(`(() => {
    const cv = document.querySelector('.mds-canvaswrap canvas'); const c = cv.getContext('2d'); const r = cv.getBoundingClientRect();
    const red = (d, i) => d[i] > 150 && d[i + 1] < 110 && d[i + 2] < 110;
    let best = { y: -1, n: 0, runs: 0 };
    for (let y = 0; y < cv.height; y++) {
      const d = c.getImageData(0, y, cv.width, 1).data; let n = 0, runs = 0, prev = false;
      for (let x = 0; x < cv.width; x++) { const on = red(d, x * 4); if (on) n++; if (on && !prev) runs++; prev = on; }
      if (n > best.n) best = { y, n, runs };
    }
    return best;
  })()`);
  check("on screen the dimension line is dashed: its row of red pixels is broken into many dashes", runs.runs >= 15, JSON.stringify(runs));
  await shot("office-dimension");

  // ---------------------------------------------------------------- the dialog: feet-inches, preview, applied
  await openDimStyle();
  await clickButton("Modify...", ".mds-modal"); await sleep(200);
  await evaluate("document.querySelector('[data-testid=ds-tab-units]').click()"); await sleep(100);
  await spyText();
  await setField("Unit format", "arch"); await sleep(250);
  const previewTexts = await texts();
  check("Primary Units › Architectural: the preview redraws in feet and inches", previewTexts.some((t) => /^\d+'-\d/.test(t)), previewTexts.filter((t) => t.length < 14).slice(0, 10).join(" | "));
  const fracFmt = await evaluate("document.querySelector('[aria-label=\"Fraction format\"]')?.value");
  const prec = await evaluate("document.querySelector('[aria-label=\"Precision\"]')?.value");
  check("…fractions stay stacked (Horizontal) and ½\" (from the office style)", fracFmt === "0" && prec === "2", `${fracFmt} / ${prec}`);
  await spyText();
  await clickButton("OK", ".mds-modal"); await sleep(200);
  await clickButton("Close", ".mds-modal"); await sleep(250); await save();
  doc = await docOf("dwg-1");
  const dim2 = Object.values(doc.entities).find((e) => e.type === "dim");
  check("OK: the existing dimension of that style now writes feet-inches (stacked), still dashed", dim2?.fmt?.kind === "arch" && dim2.fmt.den === 2 && dim2.fmt.stack === true && dim2.linetype === "dashed", JSON.stringify(dim2?.fmt));
  await cmd("ZOOM", "-300,-800", "2400,1300"); await sleep(250);
  const t2 = await texts();
  check("…and it is drawn as 6'-9 + 1 over 2 + \"", t2.includes("6'-9") && t2.includes("1") && t2.includes("2"), t2.filter((t) => t.length < 12).slice(0, 10).join(" | "));
  await shot("office-feet-inches");

  // ---------------------------------------------------------------- a new drawing from the home page
  await start(`${URL0}?home=1#home`);
  check("Studio home page loads", await waitFor("document.body.innerText.includes('New drawing')", 30000));
  await clickButton("＋ New drawing"); await sleep(200);
  const startFrom = await evaluate("document.querySelector('[aria-label=\"Start from\"]')?.value");
  check("New drawing: \"Start from\" is the office standard by default", startFrom === "office", startFrom);
  await evaluate(`(() => { const el = document.querySelector('.card input[maxlength="120"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'Office test'); el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(100);
  await clickButton("Create and open");
  check("the new drawing opens in the workspace", await waitFor("!!document.querySelector('.mds-canvaswrap canvas')", 30000));
  await sleep(600);
  const s = await store();
  const newId = Object.keys(s.drawings).find((k) => s.drawings[k].name === "Office test");
  const nd = s.drawings[newId]?.data;
  check("it starts on the office standard: inches, office layers (dim red, TEXT magenta, WALL grey 0.30 mm), office dimension style",
    nd && nd.settings.units.format === "in" && nd.layers.find((l) => l.name === "dim")?.color === "#ff0000" && nd.layers.find((l) => l.name === "TEXT")?.color === "#ff00ff"
    && nd.layers.find((l) => l.name === "WALL")?.lineweight === 0.3 && nd.settings.dimStyle?.fmt?.stack === true, nd ? `${nd.settings.units.format}, ${nd.layers.length} layers` : "not created");
  await cmd("REC", "0,0", "81.5,40");              // inches now
  await cmd("ZOOM", "-10,-30", "95,50");
  await cmd("DLI", "0,0", "81.5,0", "40,-15");
  await sleep(200); await save();
  const nd2 = (await store()).drawings[newId].data;
  const d3 = Object.values(nd2.entities).find((e) => e.type === "dim");
  const rec = Object.values(nd2.entities).find((e) => e.type === "polyline");
  check("in the new drawing, typed numbers are inches: the 81.5 × 40 rectangle is 2070.1 mm wide", rec && Math.abs(Math.max(...rec.pts.map((p) => p.x)) - 2070.1) < 1e-6);
  check("…and its dimension goes on layer dim with the office look", d3 && nd2.layers.find((l) => l.id === d3.layer)?.name === "dim" && d3.linetype === "dashed" && d3.fmt?.stack === true);
  await shot("office-new-drawing");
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
