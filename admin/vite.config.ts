import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Built into ../public/admin, which Vercel serves at /admin (docs/admin.md).
export default defineConfig({
  base: "/admin/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: { outDir: "../public/admin", emptyOutDir: true, chunkSizeWarningLimit: 1000 },
  server: { proxy: { "/api": process.env.API_ORIGIN ?? "http://localhost:3000" } },
});
