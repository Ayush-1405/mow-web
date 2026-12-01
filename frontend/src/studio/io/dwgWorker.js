// Mood Design Studio — reads a DWG in a background thread so the page stays responsive. Runs entirely in the browser:
// the file never leaves the computer until the converted drawing is saved to Staff Pilot.
import { readDwg } from "./dwg/index.js";
import { dwgToDocument, guessUnits } from "./dwgImport.js";

let dwg = null;

self.onmessage = (ev) => {
  const { cmd } = ev.data || {};
  try {
    if (cmd === "read") {
      dwg = null;
      const t0 = performance.now();
      dwg = readDwg(new Uint8Array(ev.data.buffer), {
        onProgress: (done, total) => self.postMessage({ type: "progress", done, total }),
      });
      const guess = guessUnits(dwg);
      self.postMessage({
        type: "read",
        ms: Math.round(performance.now() - t0),
        summary: {
          version: dwg.versionName, objects: dwg.totalObjects, model: dwg.model.length, paper: dwg.paper.length,
          layers: dwg.layers.size, blocks: dwg.blocks.size, failed: dwg.stats.reduce((n, s) => n + s.failed, 0),
        },
        guess,
      });
    } else if (cmd === "convert") {
      if (!dwg) throw new Error("Choose the DWG file again.");
      const { doc, report } = dwgToDocument(dwg, { unitsMm: ev.data.unitsMm });
      self.postMessage({ type: "converted", doc, report });
    }
  } catch (e) {
    self.postMessage({ type: "error", message: e?.message || String(e) });
  }
};
