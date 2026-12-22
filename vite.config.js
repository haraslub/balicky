import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  // Serve even small font subsets from this origin under the production CSP.
  build: { assetsInlineLimit: 0 },
  server: { allowedHosts: ["localhost", "127.0.0.1"] },
});
