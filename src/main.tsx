import "./styles/aura.css";
import { applySettings, readSettings } from "./themeSettings";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import type { PageHandler, ThemePage } from "./dstatus-theme";
import { clearRouteRange } from "./utils/routeQuery";

async function bootstrap() {
  const ds = window.DStatusTheme;
  await ds.init();
  applySettings(readSettings(ds.config.themeSettings));

  const handlers: Partial<Record<ThemePage, PageHandler>> = {};
  for (const page of ds.config.pages) {
    handlers[page] = clearRouteRange;
  }
  ds.router.start({ ...handlers, notFound: clearRouteRange }, { viewTransition: true });

  const container =
    document.getElementById("app") || document.body.appendChild(document.createElement("div"));
  container.id = "app";
  const root = createRoot(container);
  flushSync(() => root.render(<App />));

  ds.ready();
}

bootstrap().catch((err) => {
  console.error("[obsidian-cosmos] Bootstrap failed:", err);
  const el = document.getElementById("app");
  if (el) {
    el.textContent = `主题加载失败，请刷新重试。${err instanceof Error ? err.message : String(err)}`;
    el.setAttribute("role", "alert");
  }
});
