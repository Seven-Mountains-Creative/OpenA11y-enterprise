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
  build: {
    // Keep production bundles free of public source maps (AI_GOODIES / hardening).
    sourcemap: false,
  },
  server: {
    /** Dashboard UI — not the API (8787). */
    port: 5173,
    strictPort: false,
    open: true,
    proxy: {
      // Same-origin cookies for SSE/session during local enterprise API development
      "/api": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
      },
      "/health": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
      },
    },
  },
});

