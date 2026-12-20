import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CosmicWebGL, type NavDirection } from "./components/CosmicWebGL";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { HomePage } from "./pages/HomePage";
import { NetworkQualityPage } from "./pages/NetworkQualityPage";
import { NodePage } from "./pages/NodePage";
import { ServiceStatusPage } from "./pages/ServiceStatusPage";
import type { RouteValue } from "./dstatus-theme";
import { applySettings, readSettings, ThemeSettings } from "./themeSettings";
import { getDs, useResource, useStore } from "./sdk";
import { markColdRevealSpent, type PageRevealMode } from "./utils/coldReveal";
import { useRangeParams } from "./utils/routeQuery";
import { installSmoothScroll, syncSmoothScroll } from "./utils/smoothScroll";

function routeDepth(r: RouteValue): number {
  if (r.page === "node") return 1;
  if (r.page === "service-status" && r.params.key) return 1;
  return 0;
}

export function App() {
  const ds = getDs();
  const configRes = useResource(ds.configuration);
  const config = configRes.data ?? ds.config;
  const route = useStore(ds.router.route);
  const rangeParams = useRangeParams(route);
  const settings = useMemo(() => readSettings(config.themeSettings, config.home.ispRouteEnabled !== false),
    [config.themeSettings, config.home.ispRouteEnabled]);
  useLayoutEffect(() => applySettings(settings), [settings]);
  const conn = useStore(ds.connection);
  const appearance = useStore(ds.appearance);

  const [hideCash, setHideCash] = useState<boolean>(() =>
    ds.storage.get<boolean>("hideCash", false),
  );

  // Track navigation hierarchy direction (init / deep / back / peer) synchronously with zero extra re-render
  const routeKey = `${route.page}:${route.params.sid ?? ""}:${route.params.key ?? ""}`;
  const navStateRef = useRef({
    key: routeKey,
    depth: routeDepth(route),
    dir: "init" as NavDirection,
  });
  if (navStateRef.current.key !== routeKey) {
    const nextDepth = routeDepth(route);
    const dir: NavDirection =
      nextDepth > navStateRef.current.depth
        ? "deep"
        : nextDepth < navStateRef.current.depth
          ? "back"
          : "peer";
    navStateRef.current = {
      key: routeKey,
      depth: nextDepth,
      dir,
    };
  }
  const navDir = navStateRef.current.dir;
  if (navDir !== "init") {
    markColdRevealSpent();
  }

  useEffect(() => {
    return installSmoothScroll();
  }, []);

  // The SDK restores the history entry's offset. Drop any inertia from the previous page.
  useLayoutEffect(() => {
    syncSmoothScroll();
  }, [routeKey]);

  useEffect(() => {
    if (settings.staticMotion) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onClick = (event: MouseEvent) => {
      if (!event.isTrusted || event.button !== 0 || reducedMotion.matches) return;
      const target = event.target;
      if (!(target instanceof Element) || target.closest(":disabled, [aria-disabled='true'], [inert]")) return;
      const interactive = target.closest(
        "button, a[href], [role='option'], .aura-card, .cw-signal-row, .aura-nq-row",
      );
      if (!interactive) return;
      if (interactive.matches("button[aria-pressed], .cw-slide-group > button")) return;

      const keyboardClick = event.detail === 0;
      const box = keyboardClick ? interactive.getBoundingClientRect() : null;
      const ring = document.createElement("span");
      ring.className = "cw-click-ring";
      ring.setAttribute("aria-hidden", "true");
      ring.style.left = `${box ? box.left + box.width / 2 : event.clientX}px`;
      ring.style.top = `${box ? box.top + box.height / 2 : event.clientY}px`;
      document.body.appendChild(ring);
      window.setTimeout(() => ring.remove(), 480);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [settings.staticMotion]);

  const toggleCash = useCallback(() => {
    setHideCash((prev) => {
      const next = !prev;
      ds.storage.set("hideCash", next);
      return next;
    });
  }, [ds]);

  const openNode = useCallback(
    (sid: string) => {
      ds.router.navigate(ds.router.href("node", { sid }));
    },
    [ds],
  );

  const pageTransitions = !settings.staticMotion && appearance.pageTransitions;
  const revealMode: PageRevealMode = settings.staticMotion
    ? "off"
    : navDir === "init"
      ? "cold"
      : pageTransitions ? "soft" : "off";
  const showConnBanner = conn.state === "offline" || conn.state === "reconnecting";
  // Keep NodePage mounted across node-to-node navigation so the switcher & tabs never flash or jump.
  const stageKey = route.page === "node" ? "node" : routeKey;

  return (
    <ThemeSettings.Provider value={settings}>
      <div className="aura-app">
        {settings.stars && <CosmicWebGL routeKey={routeKey} navDir={navDir} pageTransitions={pageTransitions} />}

        <Header
          config={config}
          route={route}
          hideCash={hideCash}
          onToggleCash={toggleCash}
          onOpenNode={openNode}
        />

        {showConnBanner && (
          <div
            className={`aura-conn-banner ${conn.state === "offline" ? "is-bad" : "is-warn"}`}
            role="status"
            aria-live="polite"
          >
            <span className={`aura-dot is-pulse ${conn.state === "offline" ? "is-bad" : "is-warn"}`} />
            <span>
              {conn.state === "offline"
                ? "实时连接已断开，当前展示上次缓存数据，等待网络恢复..."
                : "正在重新建立实时遥测连接..."}
            </span>
          </div>
        )}

        <div
          key={stageKey}
          className={`cw-page-stage ${
            pageTransitions && navDir !== "init" && route.page === "other"
              ? `is-fallback-route is-dir-${navDir}`
              : ""
          }`.trim()}
        >
          {route.page === "home" && <HomePage config={config} onOpenNode={openNode} revealMode={revealMode} />}

          {route.page === "node" && route.params.sid && (
            <NodePage
              sid={route.params.sid}
              requestedTab={rangeParams.tab}
              query={rangeParams.query}
              hideCash={hideCash}
              pageTransitions={pageTransitions}
              revealMode={revealMode}
            />
          )}

          {route.page === "network-quality" && <NetworkQualityPage query={rangeParams.query} revealMode={revealMode} />}

          {route.page === "service-status" && <ServiceStatusPage serviceKey={route.params.key} query={rangeParams.query} revealMode={revealMode} />}

          {route.page === "other" && (
            <main className="aura-main">
              <div className="aura-panel" style={{ padding: 40, textAlign: "center" }}>
                <div style={{ fontSize: 16, fontWeight: 700 }}>页面未找到</div>
                <button
                  type="button"
                  className="aura-pill-btn is-active"
                  style={{ marginTop: 14 }}
                  onClick={() => ds.router.navigate(ds.router.href(route.layout === "standalone" ? "service-status" : "home"))}
                >
                  {route.layout === "standalone" ? "返回服务状态" : "返回首页"}
                </button>
              </div>
            </main>
          )}
        </div>

        <Footer config={config} route={route} />
      </div>
    </ThemeSettings.Provider>
  );
}
