import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cpSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const copyImages = {
  name: "copy-images-to-public-path",
  apply: "build",
  writeBundle(outputOptions) {
    const outputDirectory = outputOptions.dir || path.join(projectRoot, "dist");
    cpSync(
      path.join(projectRoot, "frontend", "images"),
      path.join(outputDirectory, "images"),
      { recursive: true },
    );
  },
};

export default defineConfig({
  plugins: [react(), copyImages],
  root: "frontend",
  publicDir: "images",
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    copyPublicDir: false,
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:4567",
    },
  },
});
