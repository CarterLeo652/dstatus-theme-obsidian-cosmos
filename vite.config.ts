import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import manifest from "./manifest.json";

const panelOrigin = process.env.DSTATUS_TARGET || process.env.DSTATUS_PANEL_ORIGIN || "http://127.0.0.1:5555";

function previewSdk(): Plugin {
  return {
    name: "dstatus-visitor-preview",
    apply: "serve",
    async transformIndexHtml(html, context) {
      const jsonScript = (id: string, value: unknown) =>
        `<script type="application/json" id="${id}">${JSON.stringify(value).replace(/</g, "\\u003c")}</script>`;
      const scripts = [jsonScript("ds-theme", {
        id: manifest.id, version: manifest.version, pages: manifest.theme.pages, base: "/",
      })];
      // Only forward public, inert first-paint JSON, never the controller's page scripts or cookies.
      const url = new URL(panelOrigin);
      const visitor = new URL(context.originalUrl || context.path, "http://localhost");
      url.pathname = /^\/(?:stats|network-quality|service-status)(?:\/|$)/.test(visitor.pathname)
        ? visitor.pathname : "/";
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = await response.text();
        for (const tag of body.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
          const id = /\bid=["'](ds-bootstrap|ds-snapshot|ds-page-data)["']/i.exec(tag[1])?.[1];
          if (id && /\btype=["']application\/json["']/i.test(tag[1])) scripts.push(jsonScript(id, JSON.parse(tag[2])));
        }
      } catch (error) {
        console.warn("[DStatus] 开发预览未取得主控首屏快照", String(error));
      }
      scripts.push('<meta name="dstatus-theme-dev" content="1">', '<script type="module" src="/_theme-sdk/v0.js"></script>');
      return html.replace("<!--ds:inject-->", () => scripts.join("\n"));
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), previewSdk()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/api": { target: panelOrigin, changeOrigin: true },
      "/_theme-sdk": { target: panelOrigin, changeOrigin: true },
      "/_ds": { target: panelOrigin, changeOrigin: true },
      "/assets": { target: panelOrigin, changeOrigin: true },
      "/public-files": { target: panelOrigin, changeOrigin: true },
      "/media": { target: panelOrigin, changeOrigin: true },
      "/globe": { target: panelOrigin, changeOrigin: true },
      "/img": { target: panelOrigin, changeOrigin: true },
      "/ws": { target: panelOrigin, ws: true, changeOrigin: true },
    },
  },
});
