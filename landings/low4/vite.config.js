import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "url";

// Gera a página estática em public/low4 (servida em /low4 pelo server/index.js).
export default defineConfig({
  base: "/low4/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: { outDir: "../../public/low4", emptyOutDir: false, assetsDir: "assets" },
});
