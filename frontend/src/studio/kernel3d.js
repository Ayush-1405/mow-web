// Mood Design Studio — the 3D kernel (Manifold: manifold-3d, Apache-2.0), set up once per page and only when something needs
// it: the 3D view (screens/studio/view3d.jsx), sections and elevations (SECTION, ELEVATION, SECTIONUPDATE through the tab
// controller). Loaded on demand, so 2D work downloads none of it. Vite only (the .wasm file comes as a URL).
import Module from "manifold-3d";
import wasmUrl from "manifold-3d/manifold.wasm?url";

let promise = null;
/** The kernel, set up: the same one every time (a failed load is tried again next time). */
export function loadKernel() {
  if (!promise) promise = Module({ locateFile: () => wasmUrl }).then((M) => { M.setup(); return M; }, (err) => { promise = null; throw err; });
  return promise;
}
