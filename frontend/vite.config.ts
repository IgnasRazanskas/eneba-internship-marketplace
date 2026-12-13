import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Same-origin API in dev: the browser calls /api/*, Vite forwards it to the Go server.
    // In production, vercel.json rewrites do the same job.
    proxy: {
      "/api": "http://localhost:8080",
    },
  },
});
