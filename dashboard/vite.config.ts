import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@global-wcag/shared": path.resolve(rootDir, "../shared/src/index.ts"),
    },
  },
  server: {
    /** Dashboard UI — not the scanner API (8787). */
    port: 5173,
    strictPort: false,
    open: true,
  },
});
