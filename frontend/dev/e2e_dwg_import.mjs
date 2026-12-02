// Mood Design Studio — browser test of "Import DWG" on the Studio home page, in headless Microsoft Edge, against the
// dev harness (fake server). Uses a REAL local drawing (never committed):
//   npx vite --config vite.harness.config.js      (other terminal)
//   node dev/e2e_dwg_import.mjs "D:/staff pilot/design-samples/SOME DRAWING.dwg" [outDir]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const URL0 = "http://localhost:5199/dev/studio-harness.html#home";
const FILE = process.argv[2];
const OUT = process.argv[3] || path.join(os.tmpdir(), "mds-dwg-e2e");
if (!FILE || !fs.existsSync(FILE)) { console.error("Give the path of a local .dwg file."); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mds-edge-"));
const edge = spawn(EDGE, ["--headless=new", "--disable-gpu", "--remote-debugging-port=9334", `--user-data-dir=${profile}`, "--window-size=1600,1000", "about:blank"], { stdio: "ignore" });
let ws, msgId = 0;
const pending = new Map();
async function connect() {
  for (let i = 0; i < 50; i++) {
    try { const list = await (await fetch("http://127.0.0.1:9334/json/list")).json(); const page = list.find((t) => t.type === "page"); if (page) return page.webSocketDebuggerUrl; } catch { /* starting */ }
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
const waitFor = async (expr, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await evaluate(expr)) return true; await sleep(250); } return false; };
const clickButton = (label) => evaluate(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes(${JSON.stringify(label)}) && !x.disabled); if (!b) return false; b.click(); return true; })()`);

try {
  ws = new WebSocket(await connect());
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  ws.addEventListener("message", (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result); } });
  await send("Page.enable"); await send("Runtime.enable"); await send("DOM.enable");
  await send("Page.navigate", { url: URL0 });
  check("Studio home page loads", await waitFor(`!!document.querySelector("h1") && document.body.innerText.includes("Import DWG")`, 30000));
  check("Import DWG opens the import panel", (await clickButton("Import DWG")) && (await waitFor(`!!document.querySelector('input[type=file]')`)));

  const t0 = Date.now();
  const { root } = await send("DOM.getDocument", { depth: -1 });
  const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector: 'input[type=file]' });
  await send("DOM.setFileInputFiles", { nodeId, files: [path.resolve(FILE)] });
  const read = await waitFor(`document.body.innerText.includes("Convert and show report")`, 120000);
  check("the file is read in the browser", read, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const summary = await evaluate(`[...document.querySelectorAll(".msg.info")].map((e) => e.innerText).join(" | ")`);
  check("summary shows version and object count", /AutoCAD \d{4}/.test(summary) && /objects/.test(summary), summary.slice(0, 160));
  check("no objects failed to read", !/could not be read/.test(summary));
  const units = await evaluate(`document.querySelector("select")?.selectedOptions[0]?.textContent`);
  const reason = await evaluate(`[...document.querySelectorAll(".sub")].map((e) => e.innerText).find((t) => t.startsWith("Suggested")) || ""`);
  check("units are suggested with a reason", !!units && !!reason, `${units} — ${reason}`);
  await shot("1-read");

  const t1 = Date.now();
  await clickButton("Convert and show report");
  check("conversion produces a report", await waitFor(`document.body.innerText.includes("Import report")`, 120000), `${((Date.now() - t1) / 1000).toFixed(1)} s`);
  const report = await evaluate(`(() => { const s = [...document.querySelectorAll(".section-title")].find((e) => e.innerText.startsWith("Import report")); return s ? s.parentElement.innerText : ""; })()`);
  check("report lists imported, simplified and skipped objects", /Imported exactly/.test(report) && /line/.test(report), report.split("\n").slice(0, 3).join(" / "));
  await shot("2-report");

  await clickButton("Save and open");
  check("saving opens the new drawing in the workspace", await waitFor(`!!document.querySelector("canvas") && !document.body.innerText.includes("Import report")`, 60000));
  const st = await evaluate(`(() => { const s = window.__mdsStore; const ids = Object.keys(s.drawings).filter((k) => k !== "dwg-1"); const d = s.drawings[ids[0]]; return d ? { name: d.name, n: d.data.order.length, layers: d.data.layers.length, text: d.data.order.filter((k) => d.data.entities[k].type === "text").length } : null; })()`);
  check("the saved drawing holds the converted objects", st && st.n > 1000, st ? `${st.name}: ${st.n} objects, ${st.layers} layers, ${st.text} texts` : "nothing saved");
  await sleep(2500);
  await shot("3-workspace");
  const status = await evaluate(`document.body.innerText.match(/\\d[\\d,]* objects?/)?.[0] || ""`);
  check("workspace shows the drawing", !!status || (st && st.n > 0), status);
} catch (e) {
  check("test ran without crashing", false, e.message);
} finally {
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed. Screenshots: ${OUT}`);
  try { ws?.close(); } catch { /* ignore */ }
  edge.kill();
  await removeProfile(profile);                // the temp Edge profile goes too (they once filled the disk)
  process.exit(failed ? 1 : 0);
}
