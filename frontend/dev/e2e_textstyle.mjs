// Mood Design Studio — text styles and fonts in a real browser (headless Edge, real keys and mouse): STYLE dialog (new
// styles, the font each one resolves to on this computer, missing fonts listed), TEXT with the Style option, texts drawn
// in their fonts (what is drawn is recorded), Properties › Text style on several texts, rename (undo), and Plot to PDF with
// the computer's fonts: Candara embedded, Bahnschrift (variable font) and SSParis (missing) reported.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_textstyle.mjs [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { PDFDocument } from "pdf-lib";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9359;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-textstyle");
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
/** A real mouse click on the button with this text (a real user gesture, which font access needs). */
async function clickButton(text, scope = "") {
  const r = await evaluate(`(() => { const b = [...document.querySelectorAll('${scope} button')].find((x) => x.textContent.trim() === ${JSON.stringify(text)} && !x.disabled); if (!b) return null; b.scrollIntoView({ block: "center" }); const q = b.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; })()`);
  if (!r) return false;
  await click(r.x, r.y);
  return true;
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
const docOf = async () => (await evaluate("JSON.parse(JSON.stringify(window.__mdsStore))")).drawings["dwg-1"].data;
async function save() { await key("s", { modifiers: 2, code: "KeyS" }); await sleep(350); }
async function waitFor(expr, ms = 15000) { for (let t = 0; t < ms; t += 150) { if (await evaluate(expr)) return true; await sleep(150); } return false; }
const setField = (label, v) => evaluate(`(() => { const el = document.querySelector('[aria-label="${label}"]'); const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); return el.value; })()`);
const textOf = (sel) => evaluate(`document.querySelector('${sel}')?.innerText || ''`);
// the canvas font each string is drawn with, from now on
const spy = () => evaluate(`(() => { window.__drawn = []; if (!window.__spy2) { window.__spy2 = true; const f = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__drawn.push([String(t), this.font + ' / ' + this.fontStretch]); return f.call(this, t, ...a); }; } return true; })()`);
const drawnFont = async (txt) => (await evaluate("window.__drawn.slice()")).find(([t]) => t === txt)?.[1] || "";

const clickId = (id) => evaluate(`(() => { const b = document.querySelector('[data-testid="${id}"]'); if (!b || b.disabled) return false; b.click(); return true; })()`);
/** AutoCAD's way: New... (New Text Style: the name), OK, then Font Name and Apply. */
async function newStyle(name, font) {
  await clickId("ts-new"); await sleep(150);
  await setField("Style Name", name); await sleep(60);
  await clickId("ts-new-ok"); await sleep(150);
  await setField("Font Name", font); await sleep(100);
  await clickId("ts-apply"); await sleep(200);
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
  // the test grants the page access to this computer's fonts (a real user would answer the browser's question once)
  await send("Browser.grantPermissions", { origin: ORIGIN, permissions: ["localFonts"] }).catch((e) => console.log("grantPermissions:", e.message));
  await send("Page.navigate", { url: URL0 });
  await waitFor("!!document.querySelector('.mds-canvaswrap canvas')", 30000);
  await sleep(500);
  await evaluate(`window.__pdfs = []; (() => { const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { if (b.type === "application/pdf") { const r = new FileReader(); r.onload = () => window.__pdfs.push(r.result.split(",")[1]); r.readAsDataURL(b); } return o(b); }; })(); true`);

  // ---------------------------------------------------------------- STYLE: three styles
  await cmd("ST");
  check("ST (STYLE) opens the Text Style dialog", await waitFor("!!document.querySelector('[aria-label=\"Font Name\"]') && /Text Style/.test(document.querySelector('.mds-modal').innerText)", 3000));
  await newStyle("Notes", "Bahnschrift SemiLight Condensed");
  const st1 = await textOf("[data-testid=font-state]");
  check("Notes in \"Bahnschrift SemiLight Condensed\": found on this computer as Bahnschrift, weight 350, condensed", /Bahnschrift, weight 350, condensed/.test(st1), st1);
  await newStyle("Dims", "SSParis");
  const miss = await textOf("[data-testid=missing-fonts]");
  check("a font the computer lacks (SSParis) is listed with its substitute", /SSParis → Arial \(Dims\)/.test(miss), miss);
  await newStyle("Rooms", "Candara");
  await clickId("ts-item-Notes"); await sleep(150);
  await clickId("ts-setcurrent"); await sleep(150);
  await clickId("ts-close"); await sleep(150);
  await save();
  let doc = await docOf();
  check("the styles are saved with the drawing; Notes is the current text style",
    ["Standard", "Notes", "Dims", "Rooms"].every((n) => doc.textStyles.some((s) => s.name === n)) && doc.settings.textStyle === "Notes", doc.textStyles.map((s) => `${s.name}=${s.font}`).join(", "));

  // ---------------------------------------------------------------- TEXT in each style, drawn in its font
  await cmd("TEXT", "0,0", "250", "0", "light beige laminate frame", "");
  await cmd("TEXT", "S", "Rooms", "0,1000", "250", "0", "KITCHEN", "");
  await cmd("TEXT", "S", "Dims", "0,2000", "250", "0", "276", "");
  await save();
  doc = await docOf();
  const ents = doc.order.map((k) => doc.entities[k]);
  check("TEXT uses the current style; TEXT › Style switches it (Rooms, Dims)", ents.map((e) => e.style).join(",") === "Notes,Rooms,Dims", ents.map((e) => e.style).join(","));
  await spy();
  await cmd("ZOOM", "-500,-500", "5000,2600"); await sleep(300);
  const fNotes = await drawnFont("light beige laminate frame"), fRooms = await drawnFont("KITCHEN"), fDims = await drawnFont("276");
  check("on screen: the note is drawn in Bahnschrift 350 condensed", /350/.test(fNotes) && /condensed/.test(fNotes) && /Bahnschrift/.test(fNotes), fNotes);
  check("…KITCHEN in Candara", /Candara/.test(fRooms), fRooms);
  check("…276 in Arial in place of the missing SSParis", /Arial/.test(fDims) && !/SSParis/.test(fDims), fDims);
  await shot("text-styles");

  // ---------------------------------------------------------------- Properties: several texts at once, undo
  await cmd("SELECTALL"); await sleep(200);
  const varies = await evaluate("document.querySelector('[aria-label=\"Object text style\"]')?.value");
  check("Properties › Text style shows *VARIES* for three texts in three styles", /VARIES/i.test(varies || ""), varies);
  await setField("Object text style", "Rooms"); await sleep(200); await save();
  doc = await docOf();
  check("…and sets all three to Rooms in one go", doc.order.every((k) => doc.entities[k].style === "Rooms"));
  await key("Escape");
  await key("z", { modifiers: 2, code: "KeyZ" }); await sleep(150); await save();
  doc = await docOf();
  check("Ctrl+Z gives each text its own style back", doc.order.map((k) => doc.entities[k].style).join(",") === "Notes,Rooms,Dims");

  // ---------------------------------------------------------------- rename: the texts follow
  // AutoCAD's rename: select the style, F2 (or right-click › Rename), type, Enter
  await cmd("ST"); await waitFor("!!document.querySelector('[data-testid=ts-list]')", 3000);
  await clickId("ts-item-Notes"); await sleep(150);
  await evaluate("document.querySelector('[data-testid=ts-list]').focus(), true");
  await key("F2"); await sleep(120);
  await setField("Rename style", "Labels"); await sleep(80);
  await key("Enter"); await sleep(200);
  await clickId("ts-close"); await sleep(150); await save();
  doc = await docOf();
  // (TEXT › Style › Dims made Dims the current style earlier: it stays current)
  check("renaming Notes to Labels renames it on the text; the current style (Dims) is untouched",
    doc.entities[doc.order[0]].style === "Labels" && doc.settings.textStyle === "Dims" && !doc.textStyles.some((s) => s.name === "Notes"),
    `text ${doc.entities[doc.order[0]].style}, current ${doc.settings.textStyle}, styles ${doc.textStyles.map((x) => x.name).join(",")}; ${await textOf(".mds-modal .mds-perr")}`);

  // ---------------------------------------------------------------- Plot to PDF with the computer's fonts
  await cmd("PLOT");
  await waitFor("document.querySelector('select[aria-label=\"What to plot\"]')?.value === 'model'", 5000);
  await clickButton("Plot PDF", ".mds-modal");
  const gotPdf = await waitFor("window.__pdfs.length >= 1", 30000);
  check("Plot PDF writes a file", gotPdf);
  const bytes = gotPdf ? new Uint8Array(Buffer.from(await evaluate("window.__pdfs[0]"), "base64")) : new Uint8Array(0);
  fs.writeFileSync(path.join(OUT, "text-styles.pdf"), bytes);
  const s = Buffer.from(bytes).toString("latin1");
  check("Candara is embedded (its licence allows it): TrueType font program in the PDF", /\/BaseFont \/Candara/.test(s) && /\/FontFile2/.test(s));
  await waitFor("!!document.querySelector('[data-testid=pdf-fonts]')", 5000);
  const rep = await textOf("[data-testid=pdf-fonts]");
  check("the plot report: Candara embedded; Bahnschrift (variable font) and SSParis (not installed) printed in Helvetica",
    /Candara — embedded/.test(rep) && /Bahnschrift — printed in Helvetica \(a width of a variable font/.test(rep) && /SSParis — shown as Arial \(not on this computer\)/.test(rep), rep);
  let pages = 0;
  try { pages = (await PDFDocument.load(bytes)).getPageCount(); } catch (e) { check("pdf-lib reads the PDF", false, e.message); }
  check("pdf-lib reads the PDF (1 page)", pages === 1);
  await shot("plot-report");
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
