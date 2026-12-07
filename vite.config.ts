import { defineConfig, Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { existsSync } from "node:fs";
import { join } from "node:path";

// `vite preview` nao resolve /receitas/negroni para dist/receitas/negroni/index.html
// (a Vercel resolve). Este plugin faz o preview local se comportar como a producao
// e servir as paginas pre-renderizadas por scripts/prerender.ts.
function prerenderNoPreview(): Plugin {
  return {
    name: "prerender-no-preview",
    configurePreviewServer(server) {
      server.middlewares.use((req, _res, next) => {
        const caminho = (req.url || "").split("?")[0].replace(/\/+$/, "");
        if (caminho && !/\.[a-z0-9]+$/i.test(caminho) && existsSync(join("dist", caminho, "index.html"))) {
          req.url = `${caminho}/index.html`;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), prerenderNoPreview()],
  base: "/",
  build: {
    outDir: "dist",
    sourcemap: false,
  },
  server: {
    port: 3000,
  },
});
