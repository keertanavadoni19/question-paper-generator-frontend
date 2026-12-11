import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    open: true,
    // Local dev: forward /api to the backend (npm run server:dev), same as Vercel serves it in production.
    proxy: {
      "/api": { target: process.env.VITE_PROXY_TARGET || "http://localhost:5000", changeOrigin: true },
    },
  },
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        // Split large libraries into their own cached files.
        manualChunks: {
          react: ["react", "react-dom", "react-router-dom"],
          docx: ["docx"],
          katex: ["katex"],
          icons: ["lucide-react"],
        },
      },
    },
  },
});
