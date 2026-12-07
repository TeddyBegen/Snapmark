import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const CSP =
  "default-src 'self'; script-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'";

/** Built pages get a strict CSP; dev keeps Vite's inline hot-reload scripts working. */
const csp = {
  name: "snapmark-csp",
  apply: "build" as const,
  transformIndexHtml: (html: string) =>
    html.replace("<head>", `<head>
    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
};

// The renderer has two pages: the editor window and the full-screen region picker.
export default defineConfig({
  root: resolve(__dirname, "src"),
  base: "./",
  plugins: [react(), csp],
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  build: {
    outDir: resolve(__dirname, "dist/renderer"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        editor: resolve(__dirname, "src/editor/index.html"),
        overlay: resolve(__dirname, "src/overlay/index.html"),
      },
    },
  },
  test: {
    root: __dirname,
    include: ["tests/**/*.test.ts"],
  },
} as import("vite").UserConfig & { test: unknown });
