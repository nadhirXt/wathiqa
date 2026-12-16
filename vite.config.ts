import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: {
      "@dict-fr": fileURLToPath(
        new URL("./node_modules/dictionary-fr", import.meta.url),
      ),
      "@dict-en": fileURLToPath(
        new URL("./node_modules/dictionary-en", import.meta.url),
      ),
    },
  },
  optimizeDeps: {
    include: ["react", "react-dom", "zustand", "zustand/react/shallow"],
  },
  clearScreen: false,
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          codemirror: [
            "@codemirror/state",
            "@codemirror/view",
            "@codemirror/commands",
            "@codemirror/language",
            "@codemirror/search",
            "@codemirror/autocomplete",
            "@lezer/common",
            "@lezer/highlight",
          ],
          tiptap: [
            "@tiptap/react",
            "@tiptap/starter-kit",
            "@tiptap/extension-table",
            "@tiptap/extension-text-align",
          ],
          pdfjs: ["pdfjs-dist"],
          katex: ["katex"],
        },
      },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    host: host ?? false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**", "**/corpus/**"],
    },
  },
});
