// Mood Design Studio — the browser tests run Edge with a fresh profile in the temp folder; this removes it afterwards.
// (Left behind, the profiles filled the disk: 360 of them, 17.7 GB, on 2026-12-02.) Edge's helper processes can hold the
// files for a moment after it is stopped, so removal is retried for a few seconds; a profile still locked then is reported.
import fs from "node:fs";

export async function removeProfile(dir) {
  for (let i = 0; i < 40; i++) {
    try { fs.rmSync(dir, { recursive: true, force: true }); if (!fs.existsSync(dir)) return true; } catch { /* still in use */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  console.log(`(the Edge test profile ${dir} could not be removed; delete it by hand)`);
  return false;
}
