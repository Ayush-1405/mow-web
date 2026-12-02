// Mood Design Studio — keyboard shortcut engine (spec §6) in a real browser (headless Edge; keys sent as real key events):
// F-keys (ortho / polar exclusive, planned keys explained), Shift held = temporary ortho, typing and AltGr "@" reach the
// command line, Up recalls a command from the drawing, Ctrl+X / Ctrl+Shift+C / Ctrl+Shift+V, Ctrl+V with text in the command
// line left alone, Ctrl+S from a field, Ctrl+0 / 1 / 9, F2, F1 help for the running command, Ctrl+Shift+S then Ctrl+F6 /
// Ctrl+Shift+F6 between drawings, Alt+N, and the Keyboard shortcuts dialog (browser-kept key refused, conflict, new key works,
// kept after a reload, reset) and the searchable reference.
//   npx vite --config vite.harness.config.js --port 5199   (other terminal), then: node dev/e2e_shortcuts.mjs [outDir]
// Note: keys sent through the DevTools protocol reach the page directly, so this test cannot show which keys the browser
// itself keeps (Ctrl+N, Ctrl+T, Ctrl+Tab…); those are listed from Chromium's reserved keys and have tested substitutes.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { removeProfile } from "./edgeProfile.mjs";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const ORIGIN = "http://localhost:5199";
const URL0 = `${ORIGIN}/dev/studio-harness.html`;
const PORT = 9361;
const OUT = process.argv[2] || path.join(os.tmpdir(), "mds-e2e-shortcuts");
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
async function click(x, y, modifiers = 0) {
  await mouse("mouseMoved", x, y, { modifiers }); await sleep(40);
  await mouse("mousePressed", x, y, { button: "left", clickCount: 1, buttons: 1, modifiers });
  await mouse("mouseReleased", x, y, { button: "left", clickCount: 1, modifiers }); await sleep(80);
}
async function clickButton(text, scope = "") {
  const r = await evaluate(`(() => { const b = [...document.querySelectorAll('${scope} button')].find((x) => x.textContent.trim() === ${JSON.stringify(text)} && !x.disabled); if (!b) return null; b.scrollIntoView({ block: "center" }); const q = b.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; })()`);
  if (!r) return false;
  await click(r.x, r.y);
  return true;
}
// CDP modifier bits: Alt 1, Ctrl 2, Meta 4, Shift 8
const ALT = 1, CTRL = 2, SHIFT = 8;
const VK = { Enter: 13, Escape: 27, Delete: 46, Tab: 9, ArrowUp: 38, ArrowDown: 40, Shift: 16 };
for (let i = 1; i <= 12; i++) VK[`F${i}`] = 111 + i;
/** A real key press: keyDown (with the character it types, if any) and keyUp. */
async function key(k, { modifiers = 0, code, text } = {}) {
  const c = code || (/^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : /^[0-9]$/.test(k) ? `Digit${k}` : k);
  const vk = VK[k] || (/^[a-z0-9]$/i.test(k) ? k.toUpperCase().charCodeAt(0) : 0);
  const base = { key: k, code: c, windowsVirtualKeyCode: vk, modifiers };
  await send("Input.dispatchKeyEvent", { type: "keyDown", ...base, ...(k === "Enter" ? { text: "\r" } : text ? { text, unmodifiedText: text } : {}) });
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
const ents = async (id) => { const d = await docOf(id); return d.order.map((k) => d.entities[k]); };
async function save() { await key("s", { modifiers: CTRL }); await sleep(350); }
async function waitFor(expr, ms = 8000) { for (let t = 0; t < ms; t += 120) { if (await evaluate(expr)) return true; await sleep(120); } return false; }
const textOf = (sel) => evaluate(`document.querySelector('${sel}')?.innerText || ''`);
const hist = () => textOf(".mds-cmd-hist");
const prompt = () => textOf(".mds-cmd-prompt");
const cmdValue = () => evaluate("document.querySelector('[aria-label=\"Command line\"]').value");
const toggleOn = (label) => evaluate(`[...document.querySelectorAll('.mds-stoggle')].find((b) => b.textContent === '${label}')?.classList.contains('on')`);
const modalText = () => textOf(".mds-modal");
async function canvasPoint() { return evaluate("(() => { const r = document.querySelector('.mds-canvaswrap').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()"); }
/** Focus back on the drawing without cancelling anything (the command line loses focus). */
const blurCmd = () => evaluate("document.activeElement && document.activeElement.blur && document.activeElement.blur(), true");
async function focusCanvas() { const c = await canvasPoint(); await mouse("mouseMoved", c.x + 300, c.y + 200); await key("Escape"); await key("Escape"); await evaluate("document.activeElement && document.activeElement.blur && document.activeElement.blur(), true"); }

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

  // 1 F-keys: ortho and polar are exclusive; a key kept for a feature not built yet says so
  const o0 = await toggleOn("ORTHO");
  await key("F8");
  check("F8 turns ortho on", (await toggleOn("ORTHO")) === !o0 && /F8: Ortho on/.test(await hist()), (await hist()).split("\n").pop());
  await key("F10");
  check("F10 turns polar tracking on and ortho off (they never run together)", (await toggleOn("POLAR")) && !(await toggleOn("ORTHO")) && /F10: Polar tracking on \(ortho off\)/.test(await hist()), (await hist()).split("\n").pop());
  await key("F8");
  check("F8 again: ortho on, polar off", (await toggleOn("ORTHO")) && !(await toggleOn("POLAR")) && /\(polar tracking off\)/.test(await hist()));
  await key("F8");   // ortho off again for the next steps
  await key("F12");
  check("F12 (dynamic input, not built yet) says so instead of doing something else", /F12: Dynamic input is not available yet/.test(await hist()), (await hist()).split("\n").pop());
  const ot0 = await toggleOn("OTRACK");
  await key("F11");
  const ot1 = await toggleOn("OTRACK");
  await key("F11", { modifiers: ALT });
  check("F11 and its substitute Alt+F11 toggle object snap tracking", ot1 === !ot0 && (await toggleOn("OTRACK")) === ot0);
  await key("2", { modifiers: CTRL }); await sleep(60);
  check("Ctrl+2 (design content, not built yet) explains instead of switching browser tabs", /Ctrl\+2: Design content .* is not available yet/.test(await hist()), (await hist()).split("\n").pop());
  await key("8", { modifiers: CTRL }); await sleep(80);
  check("Ctrl+8 starts the calculator (CAL)", /expression|calculat/i.test(await prompt()), await prompt());
  await key("Escape"); await blurCmd();
  await key("o", { modifiers: CTRL }); await sleep(150);
  check("Ctrl+O opens the Open drawing dialog", /Open/.test(await modalText()));
  await key("Escape"); await sleep(80);
  await key("p", { modifiers: CTRL }); await sleep(150);
  check("Ctrl+P opens Plot to PDF", /Plot to PDF/.test(await modalText()));
  await key("Escape"); await sleep(80);
  await key("F3");
  const os1 = await toggleOn("OSNAP");
  await key("F3");
  check("F3 toggles object snap", (await toggleOn("OSNAP")) !== os1);
  if (await toggleOn("OSNAP")) await key("F3");   // snaps off: the points below are exact

  // 2 typing goes to the command line; AltGr "@" (Ctrl+Alt on Windows) is typing too; Shift held = temporary ortho
  await focusCanvas();
  await type("L"); await sleep(80);
  check("a letter typed over the drawing goes to the command line", (await cmdValue()) === "L");
  await key("Enter");
  await cmd("0,0");
  await blurCmd();
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "@", code: "KeyQ", text: "@", unmodifiedText: "q", windowsVirtualKeyCode: 81, modifiers: CTRL | ALT });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "@", code: "KeyQ", windowsVirtualKeyCode: 81, modifiers: CTRL | ALT });
  await sleep(80);
  check("AltGr+Q (\"@\" on a German keyboard) types @ into the command line, not a shortcut", (await cmdValue()) === "@", JSON.stringify(await cmdValue()));
  await type("1000,0"); await key("Enter"); await sleep(80);
  // next point with Shift held: the cursor is off-axis, ortho (off) is reversed while Shift is down
  const c = await canvasPoint();
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Shift", code: "ShiftLeft", windowsVirtualKeyCode: 16, modifiers: SHIFT });
  await mouse("mouseMoved", c.x + 40, c.y - 260, { modifiers: SHIFT }); await sleep(60);
  await click(c.x + 40, c.y - 260, SHIFT);
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Shift", code: "ShiftLeft", windowsVirtualKeyCode: 16 });
  // the next point without Shift, off-axis: ortho is off again, so this segment is slanted
  await mouse("mouseMoved", c.x + 180, c.y - 90); await sleep(60);
  await click(c.x + 180, c.y - 90);
  await key("Escape");
  await save();
  let e = await ents();
  const [l1, l2, l3] = e.filter((x) => x.type === "line");
  const ortho = (l) => !!l && (Math.abs(l.a.x - l.b.x) < 1e-6) !== (Math.abs(l.a.y - l.b.y) < 1e-6);
  check("first segment typed with @: 0,0 → 1000,0", l1?.b?.x === 1000 && l1?.b?.y === 0);
  check("holding Shift while clicking a point gives an orthogonal segment (temporary ortho)", ortho(l2), l2 && JSON.stringify([l2.a, l2.b]));
  check("Shift released: the next clicked segment is not forced orthogonal", l3 && !ortho(l3) && !(await toggleOn("ORTHO")), l3 && JSON.stringify([l3.a, l3.b]));

  // 3 Up on the drawing recalls the last typed command into the command line
  await focusCanvas();
  await key("ArrowUp"); await sleep(80);
  check("Up over the drawing recalls the last thing typed into the command line", (await cmdValue()).length > 0, JSON.stringify(await cmdValue()));
  await key("Escape"); await focusCanvas();

  // 4 clipboard keys
  const n0 = (await ents()).length;
  await key("a", { modifiers: CTRL }); await sleep(80);
  await key("x", { modifiers: CTRL }); await sleep(120);
  await save();
  check("Ctrl+A then Ctrl+X cuts everything (one undo step)", (await ents()).length === 0 && /Cut \d+ object/.test(await hist()), `${n0} → ${(await ents()).length}`);
  await key("z", { modifiers: CTRL }); await sleep(100); await save();
  check("Ctrl+Z brings the cut objects back", (await ents()).length === n0);
  await focusCanvas();
  await key("a", { modifiers: CTRL }); await sleep(60);
  await key("C", { modifiers: CTRL | SHIFT, code: "KeyC" }); await sleep(100);
  check("Ctrl+Shift+C starts copy with base point (asks the base point)", /COPYBASE|base point/i.test(await prompt() + (await hist()).split("\n").slice(-2).join(" ")), await prompt());
  await cmd("0,0");
  check("the base point copies the selection", /with a base point/.test(await hist()));
  await focusCanvas();
  await key("V", { modifiers: CTRL | SHIFT, code: "KeyV" }); await sleep(100);
  check("Ctrl+Shift+V asks where to paste the block", /insertion point/i.test(await prompt()), await prompt());
  await cmd("5000,5000");
  await save();
  e = await ents();
  const ins = e.find((x) => x.type === "insert");
  const blocks = (await docOf()).blocks;
  check("Ctrl+Shift+V pastes the copy as one A$C… block at 5000,5000", ins && /^A\$C/.test(blocks[ins.block]?.name) && ins.p.x === 5000 && ins.p.y === 5000, ins && blocks[ins.block]?.name);

  // 5 keys inside text: Ctrl+V with text in the command line is a text paste, not PASTECLIP; Ctrl+S from a field saves
  await focusCanvas();
  await type("ZOOM"); const count1 = (await ents()).length;
  await key("v", { modifiers: CTRL }); await sleep(120);
  check("Ctrl+V with text in the command line leaves the drawing alone (the text box gets it)", /^Command:?$/.test((await prompt()).trim()) && (await ents()).length === count1, await prompt());
  await key("Escape"); await focusCanvas();
  await click(c.x + 2, c.y + 2); await sleep(80);   // select something so the Properties panel has fields
  await cmd("L", "100,100", "300,100", "");
  await key("a", { modifiers: CTRL }); await sleep(80);
  const field = await evaluate("(() => { const i = document.querySelector('.mds-props-body input, .mds-props-body select'); if (!i) return null; i.focus(); return i.tagName; })()");
  const v0 = (await store()).drawings["dwg-1"].version;
  await key("s", { modifiers: CTRL }); await sleep(400);
  check("Ctrl+S while typing in a Properties field still saves", field && (await store()).drawings["dwg-1"].version > v0, `version ${v0} → ${(await store()).drawings["dwg-1"].version}`);
  await focusCanvas();

  // 6 workspace keys: Ctrl+0 clean screen, Ctrl+1 properties, Ctrl+9 command line, F2 history
  await key("0", { modifiers: CTRL }); await sleep(100);
  check("Ctrl+0 turns clean screen on: no ribbon, no side panel", (await evaluate("!!document.querySelector('[data-testid=clean-screen]') && !document.querySelector('.mds-rtabs') && !document.querySelector('.mds-props')")));
  await shot("01-clean-screen");
  await key("0", { modifiers: CTRL }); await sleep(100);
  check("Ctrl+0 again brings them back", await evaluate("!!document.querySelector('.mds-rtabs') && !!document.querySelector('.mds-props-body')"));
  await key("1", { modifiers: CTRL }); await sleep(100);
  check("Ctrl+1 hides the Properties panel", await evaluate("!!document.querySelector('.mds-props.collapsed') && !document.querySelector('.mds-props-body')"));
  await key("1", { modifiers: CTRL }); await sleep(100);
  check("Ctrl+1 shows it again", await evaluate("!!document.querySelector('.mds-props-body')"));
  await key("9", { modifiers: CTRL }); await sleep(100);
  check("Ctrl+9 hides the command line (no history; the input waits out of sight)", await evaluate("document.querySelector('[data-testid=command-line]').classList.contains('hidden') && document.querySelector('[data-testid=command-line]').classList.contains('idle') && !document.querySelector('[data-testid=command-history]')"));
  await type("C"); await sleep(80);
  check("typing with the command line hidden shows a floating input line over the drawing", await evaluate("!document.querySelector('[data-testid=command-line]').classList.contains('idle')") && (await cmdValue()) === "C");
  await shot("02-command-line-hidden-typing");
  await key("Enter"); await cmd("7000,0", "250");
  await save();
  check("a command typed into the floating line works (circle at 7000,0)", (await ents()).some((x) => x.type === "circle" && x.c.x === 7000 && x.r === 250));
  await focusCanvas();
  await key("9", { modifiers: CTRL }); await sleep(100);
  check("Ctrl+9 brings the command line back", await evaluate("!!document.querySelector('[data-testid=command-history]')"));
  await key("F2"); await sleep(80);
  check("F2 opens the expanded command history", await evaluate("document.querySelector('[data-testid=command-history]').classList.contains('tall')"));
  await key("F2"); await sleep(80);
  check("F2 again makes it small", await evaluate("!document.querySelector('[data-testid=command-history]').classList.contains('tall')"));

  // 7 F1: help for the running command
  await type("CIRCLE"); await key("Enter"); await sleep(60);
  await key("F1"); await sleep(150);
  const q = await evaluate("document.querySelector('[aria-label=\"Search commands\"]')?.value");
  const rows = await evaluate("[...document.querySelectorAll('.mds-modal tbody tr')].map((r) => r.cells[0]?.innerText.trim())");
  check("F1 during CIRCLE opens help on CIRCLE (its row first)", q === "CIRCLE" && rows[0] === "CIRCLE", `${q}: ${rows.slice(0, 5).join(", ")}`);
  await shot("03-f1-help");
  await key("Escape"); await sleep(80);
  check("Esc closes the help", !(await evaluate("!!document.querySelector('.mds-modal')")));
  await key("Escape"); await focusCanvas();

  // 8 drawings: Ctrl+Shift+S (save as copy), then Ctrl+F6 / Ctrl+Shift+F6 between the tabs; Alt+N new drawing
  await key("S", { modifiers: CTRL | SHIFT, code: "KeyS" }); await sleep(150);
  check("Ctrl+Shift+S opens Save as copy", /Save as copy/.test(await modalText()));
  await key("Enter"); await waitFor("document.querySelectorAll('.mds-dtab').length === 2");
  const activeName = () => evaluate("document.querySelector('.mds-dtab.active .nm')?.textContent");
  const a1 = await activeName();
  check("the copy opens as the second tab", (await evaluate("document.querySelectorAll('.mds-dtab').length")) === 2 && /copy/.test(a1), a1);
  await focusCanvas();
  await key("F6", { modifiers: CTRL }); await sleep(150);
  const a2 = await activeName();
  check("Ctrl+F6 goes to the next drawing (the substitute for Ctrl+Tab, which the browser keeps)", a2 && a2 !== a1, `${a1} → ${a2}`);
  await key("F6", { modifiers: CTRL | SHIFT }); await sleep(150);
  check("Ctrl+Shift+F6 goes back", (await activeName()) === a1);
  await key("Tab", { modifiers: CTRL, code: "Tab" }); await sleep(150);
  check("Ctrl+Tab also switches when the page receives it (installed-app window)", (await activeName()) === a2);
  await key("n", { modifiers: ALT }); await sleep(150);
  check("Alt+N opens New drawing (the substitute for Ctrl+N)", /New drawing/.test(await modalText()));
  await key("Escape"); await sleep(80);

  // 9 the Keyboard shortcuts dialog (Tools › Keyboard shortcuts)
  await evaluate("[...document.querySelectorAll('.mds-menu > button')].find((b) => b.textContent === 'Tools').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))");
  await sleep(80);
  await clickButton("Keyboard shortcuts…CUI", ".mds-dropdown") || await evaluate("[...document.querySelectorAll('.mds-dropdown button')].find((b) => b.textContent.startsWith('Keyboard shortcuts')).click(), true");
  await sleep(150);
  check("Tools › Keyboard shortcuts opens the editor with the default profile", /Keyboard shortcuts/.test(await modalText()) && (await evaluate("document.querySelector('[aria-label=\"Shortcut profile\"]').value")) === "AutoCAD (default)");
  await evaluate(`(() => { const el = document.querySelector('.mds-modal [aria-label="Search shortcuts"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'plot'); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(80);
  const plotRows = await evaluate("[...document.querySelectorAll('.mds-modal tr[data-action]')].map((r) => r.dataset.action)");
  check("search 'plot' finds the Plot row", plotRows.includes("plot"), plotRows.join(","));
  await evaluate("document.querySelector('.mds-modal tr[data-action=plot] button.mds-btn').click(), true"); await sleep(100);
  check("Add key waits for a key", await evaluate("!!document.querySelector('[data-testid=key-capture]') && document.activeElement === document.querySelector('[data-testid=key-capture]')"));
  await key("t", { modifiers: CTRL }); await sleep(80);
  check("a key the browser keeps (Ctrl+T) is refused with the reason", /new tab/.test(await textOf("[data-testid=key-capture]")), await textOf("[data-testid=key-capture]"));
  await key("s", { modifiers: CTRL }); await sleep(80);
  check("a key used by another action (Ctrl+S) asks before taking it", /used by .Save/.test(await textOf("[data-testid=key-capture]")));
  await clickButton("Cancel", "[data-testid=key-capture]"); await sleep(80);
  await evaluate("document.querySelector('.mds-modal tr[data-action=plot] button.mds-btn').click(), true"); await sleep(100);
  await key("Escape"); await sleep(80);
  check("Esc while recording cancels the recording, not the dialog", !(await evaluate("!!document.querySelector('[data-testid=key-capture]')")) && /Keyboard shortcuts/.test(await modalText()));
  await evaluate("document.querySelector('.mds-modal tr[data-action=plot] button.mds-btn').click(), true"); await sleep(100);
  await key("p", { modifiers: ALT }); await sleep(120);
  const plotKeys = await evaluate("[...document.querySelectorAll('.mds-modal tr[data-action=plot] td:nth-child(2) .mds-kbd')].map((k) => k.firstChild.textContent)");
  check("Alt+P is added to Plot", plotKeys.includes("Alt+P") && plotKeys.includes("Ctrl+P"), plotKeys.join(", "));
  await shot("04-shortcuts-dialog");
  await clickButton("Close", ".mds-modal-foot"); await sleep(100);
  await focusCanvas();
  await key("p", { modifiers: ALT }); await sleep(150);
  check("the new key works at once: Alt+P opens Plot", /Plot to PDF/.test(await modalText()));
  await key("Escape"); await sleep(80);

  // 10 the profile is kept after a reload; reset brings the defaults back
  await save();
  await send("Page.navigate", { url: URL0 });
  await waitFor("!!document.querySelector('.mds-canvaswrap canvas')", 15000); await sleep(400);
  await focusCanvas();
  await key("p", { modifiers: ALT }); await sleep(200);
  check("after a reload Alt+P still opens Plot (profile kept in this browser)", /Plot to PDF/.test(await modalText()));
  await key("Escape"); await sleep(80);
  await type("CUI"); await key("Enter"); await sleep(150);
  await clickButton("Reset all keys to defaults", ".mds-modal"); await sleep(80);
  const plotKeys2 = await evaluate("[...document.querySelectorAll('.mds-modal tr[data-action=plot] td:nth-child(2) .mds-kbd')].map((k) => k.firstChild.textContent)");
  check("CUI opens the editor; Reset all brings Plot back to Ctrl+P only", plotKeys2.join(",") === "Ctrl+P", plotKeys2.join(", "));
  await clickButton("Close", ".mds-modal-foot"); await sleep(80);
  await focusCanvas();
  await key("p", { modifiers: ALT }); await sleep(150);
  check("after the reset Alt+P does nothing", !(await evaluate("!!document.querySelector('.mds-modal')")));

  // 11 the searchable reference (Help › Keyboard and mouse reference)
  await evaluate("[...document.querySelectorAll('.mds-menu > button')].find((b) => b.textContent === 'Help').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))");
  await sleep(80);
  await evaluate("[...document.querySelectorAll('.mds-dropdown button')].find((b) => b.textContent.startsWith('Keyboard and mouse')).click(), true"); await sleep(120);
  await evaluate(`(() => { const el = document.querySelector('.mds-modal [aria-label="Search shortcuts"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'F8'); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sleep(80);
  const refRows = await evaluate("[...document.querySelectorAll('.mds-modal tr[data-action]')].map((r) => r.dataset.action)");
  check("Help › Keyboard and mouse reference: searching F8 finds Ortho only", refRows.join(",") === "ortho", refRows.join(","));
  await shot("05-reference");
  await key("Escape");
  // menus show the profile's keys
  await evaluate("[...document.querySelectorAll('.mds-menu > button')].find((b) => b.textContent === 'Edit').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))");
  await sleep(80);
  const editMenu = await textOf(".mds-dropdown");
  check("the Edit menu lists Cut, Copy with base point and Paste as block with their keys", /Cut\s*Ctrl\+X/.test(editMenu) && /Copy with base point\s*Ctrl\+Shift\+C/.test(editMenu) && /Paste as block\s*Ctrl\+Shift\+V/.test(editMenu), editMenu.replace(/\n/g, " | "));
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
