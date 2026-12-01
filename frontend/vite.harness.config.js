// Dev-only harness for browser interaction tests of Mood Design Studio (never part of the production build).
// Serves dev/studio-harness.html with the server API replaced by an in-memory fake (dev/fakeApi.js).
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

const fake = path.resolve(here, "dev/fakeApi.js");
const toPosix = (p) => p.split(path.sep).join("/");

export default defineConfig({
  root: here,
  define: { __APP_BUILD__: JSON.stringify("harness") },
  optimizeDeps: { entries: ["dev/harness.jsx"] },
  plugins: [
    react(),
    {
      name: "mds-fake-api",
      enforce: "pre",
      resolveId(source, importer) {
        if (!importer || !source.endsWith("api.js")) return null;
        const full = toPosix(path.resolve(path.dirname(importer.split("?")[0]), source));
        return full.endsWith("/src/studio/api.js") ? fake : null;
      },
    },
  ],
  server: { port: 5199, strictPort: true, open: false },
});
