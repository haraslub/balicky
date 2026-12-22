import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [
    react(),
    {
      // Vite's license report covers JS modules, but the font arrives via CSS.
      name: "dm-sans-license",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "dm-sans-license.txt",
          source: readFileSync(
            new URL(import.meta.resolve("@fontsource/dm-sans/LICENSE")),
          ),
        });
      },
    },
  ],
  build: {
    // Serve even small font subsets from this origin under the production CSP.
    assetsInlineLimit: 0,
    license: { fileName: "third-party-licenses.md" },
  },
  server: { allowedHosts: ["localhost", "127.0.0.1"] },
});
