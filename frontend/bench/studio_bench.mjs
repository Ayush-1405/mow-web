// Mood Design Studio engine benchmark (no browser). Run: node bench/studio_bench.mjs
import { Drawing, createDocument, validateDocument } from "../src/studio/core/document.js";
import { findSnap, pickAt, rectSelect } from "../src/studio/core/snap.js";
import os from "node:os";

function build(n) {
  const d = new Drawing(createDocument());
  const side = Math.ceil(Math.sqrt(n));
  d.transact("bench", (tx) => {
    for (let i = 0; i < n; i++) {
      const x = (i % side) * 1000, y = Math.floor(i / side) * 1000;
      const k = i % 4;
      if (k === 0) tx.add({ type: "line", a: { x, y }, b: { x: x + 800, y: y + 300 } });
      else if (k === 1) tx.add({ type: "circle", c: { x: x + 400, y: y + 400 }, r: 250 });
      else if (k === 2) tx.add({ type: "polyline", pts: [{ x, y }, { x: x + 600, y }, { x: x + 600, y: y + 600 }, { x, y: y + 600 }], closed: true });
      else tx.add({ type: "arc", c: { x: x + 400, y: y + 400 }, r: 300, a0: 0, a1: 2 });
    }
  });
  return { d, side };
}
const time = (fn, reps = 20) => { fn(); const t = performance.now(); for (let i = 0; i < reps; i++) fn(); return (performance.now() - t) / reps; };

console.log(`CPU: ${os.cpus()[0].model} x${os.cpus().length}, RAM ${(os.totalmem() / 2 ** 30).toFixed(1)} GB, Node ${process.version}`);
for (const n of [1000, 10000, 50000]) {
  const t0 = performance.now();
  const { d, side } = build(n);
  const buildMs = performance.now() - t0;
  const mid = { x: (side / 2) * 1000 + 5, y: (side / 2) * 1000 + 2 };
  const snapMs = time(() => findSnap(d, mid, { tol: 20 }));
  const pickMs = time(() => pickAt(d, mid, 20));
  const winMs = time(() => rectSelect(d, { minX: 0, minY: 0, maxX: side * 500, maxY: side * 500 }, "window"), 5);
  const crossMs = time(() => rectSelect(d, { minX: 0, minY: 0, maxX: side * 500, maxY: side * 500 }, "crossing"), 5);
  const extMs = time(() => d.extents(), 5);
  let json;
  const serMs = time(() => { json = JSON.stringify(d.toJSON()); }, 3);
  const loadMs = time(() => validateDocument(JSON.parse(json)), 3);
  const undoMs = time(() => { d.undo(); d.redo(); }, 3) / 2;
  console.log(`${String(n).padStart(6)} objects | create ${buildMs.toFixed(0)} ms | snap ${snapMs.toFixed(2)} ms | pick ${pickMs.toFixed(2)} ms | window ${winMs.toFixed(1)} ms | crossing ${crossMs.toFixed(1)} ms | extents ${extMs.toFixed(1)} ms | save JSON ${serMs.toFixed(0)} ms (${(json.length / 1e6).toFixed(1)} MB) | open+validate ${loadMs.toFixed(0)} ms | undo/redo whole batch ${undoMs.toFixed(0)} ms`);
}
