// Mood Design Studio — reads a DWG or DXF in a background thread so the page stays responsive. Runs entirely in the
// browser: the file never leaves the computer until the converted drawing is saved to Staff Pilot.
import { readDwg } from "./dwg/index.js";
import { dwgToDocument, guessUnits } from "./dwgImport.js";
import { readDxf } from "./dxf/read.js";
import { dxfToDocument, guessDxfUnits, DXF_VERSIONS } from "./dxfImport.js";

let dwg = null, dxf = null;

self.onmessage = (ev) => {
  const { cmd } = ev.data || {};
  try {
    if (cmd === "read") {
      dwg = null; dxf = null;
      const t0 = performance.now();
      const onProgress = (done, total) => self.postMessage({ type: "progress", done, total });
      if (ev.data.kind === "dxf") {
        dxf = readDxf(new Uint8Array(ev.data.buffer), { onProgress });
        const paper = dxf.entities.filter((e) => e.paper).length;
        self.postMessage({
          type: "read", ms: Math.round(performance.now() - t0), guess: guessDxfUnits(dxf),
          summary: {
            version: DXF_VERSIONS[dxf.version] ? `AutoCAD ${DXF_VERSIONS[dxf.version]} DXF` : `DXF ${dxf.version}`, objects: dxf.entities.length,
            model: dxf.entities.length - paper, paper, layers: dxf.layers.size, blocks: [...dxf.blocks.keys()].filter((k) => !k.startsWith("*")).length, failed: dxf.entities.filter((e) => e.type === "_BAD").length,
          },
        });
        return;
      }
      dwg = readDwg(new Uint8Array(ev.data.buffer), { onProgress });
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
      if (dxf) { const { doc, report } = dxfToDocument(dxf, { unitsMm: ev.data.unitsMm }); self.postMessage({ type: "converted", doc, report }); return; }
      if (!dwg) throw new Error("Choose the file again.");
      const { doc, report } = dwgToDocument(dwg, { unitsMm: ev.data.unitsMm });
      self.postMessage({ type: "converted", doc, report });
    }
  } catch (e) {
    self.postMessage({ type: "error", message: e?.message || String(e) });
  }
};
