import { useCallback, useEffect, useRef, useState } from "react";
import { CosmicWebGL, type NavDirection } from "./components/CosmicWebGL";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { HomePage } from "./pages/HomePage";
import { NetworkQualityPage } from "./pages/NetworkQualityPage";
import { NodePage } from "./pages/NodePage";
import { ServiceStatusPage } from "./pages/ServiceStatusPage";
import type { RouteValue } from "./dstatus-theme";
import { getDs, useResource, useStore } from "./sdk";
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
  const appearance = useStore(ds.appearance);
  const conn = useStore(ds.connection);
  const overviewRes = useResource(ds.overview);
  const nodesRes = useResource(ds.nodes);
  const assetRes = useResource(ds.assetPreview);
  const prefView = useStore(ds.preferences.homeView);
  const prefNet = useStore(ds.preferences.homeNetwork);

  const [hideCash, setHideCash] = useState<boolean>(() =>
    ds.storage.get<boolean>("hideCash", false),
  );
  const [initDone, setInitDone] = useState(false);

  // Release initial opening-ceremony class once settled so card FLIP & hover never fight animation-fill-mode
  useEffect(() => {
    const timer = window.setTimeout(() => setInitDone(true), 1250);
    return () => window.clearTimeout(timer);
  }, []);

  // Track navigation hierarchy direction (init / deep / back / peer) synchronously with zero extra re-render
  const routeKey = `${route.page}:${route.params.sid ?? ""}:${route.params.key ?? ""}`;
  const navStateRef = useRef<{ key: string; depth: number; dir: NavDirection }>({
    key: routeKey,
    depth: routeDepth(route),
    dir: "init",
  });
  if (navStateRef.current.key !== routeKey) {
    const nextDepth = routeDepth(route);
    const dir: NavDirection =
      nextDepth > navStateRef.current.depth
        ? "deep"
        : nextDepth < navStateRef.current.depth
          ? "back"
          : "peer";
    navStateRef.current = { key: routeKey, depth: nextDepth, dir };
  }
  const navDir = navStateRef.current.dir;

  useEffect(() => {
    document.documentElement.style.colorScheme = "dark";
    document.body.style.backgroundColor = "#0a0a0b";
    return installSmoothScroll();
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    syncSmoothScroll(0);
  }, [routeKey]);

  // Tactile Astronomical Click Pulse Ring on interactive elements (pure DOM + CSS transform, zero React re-renders)
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest(
        "button, a, .aura-card, .cw-signal-row, .aura-nq-row, .aura-svc-card",
      );
      if (!interactive) return;

      const ring = document.createElement("span");
      ring.className = "cw-click-ring";
      ring.style.left = `${e.clientX}px`;
      ring.style.top = `${e.clientY}px`;
      document.body.appendChild(ring);
      window.setTimeout(() => ring.remove(), 480);
    };
    document.addEventListener("pointerdown", onPointerDown, { passive: true });
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  const viewMode: "cards" | "list" = prefView === "list" ? "list" : "cards";

  const setView = useCallback(
    (next: "cards" | "list") => {
      ds.preferences.homeView.set(next === "list" ? "list" : "card");
    },
    [ds],
  );

  const toggleNetMode = useCallback(() => {
    ds.preferences.homeNetwork.set(prefNet === "isp" ? "aggregate" : "isp");
  }, [ds, prefNet]);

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

  const pageTransitions = appearance.pageTransitions !== false;
  const showConnBanner = conn.state === "offline" || conn.state === "reconnecting";

  return (
    <div className="aura-app">
      <CosmicWebGL routeKey={routeKey} navDir={navDir} />

      <Header
        config={config}
        route={route}
        overview={overviewRes.data}
        nodes={nodesRes.data?.list ?? []}
        assetPreview={assetRes.data}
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
        key={pageTransitions ? routeKey : "static"}
        className={`cw-page-stage ${
          pageTransitions
            ? navDir === "init" && initDone
              ? ""
              : `is-dir-${navDir}`
            : ""
        }`}
      >
        {route.page === "home" && (
          <HomePage
            overview={overviewRes.data}
            config={config}
            viewMode={viewMode}
            onSetView={setView}
            netMode={prefNet}
            onToggleNetMode={toggleNetMode}
            onOpenNode={openNode}
          />
        )}

        {route.page === "node" && route.params.sid && <NodePage sid={route.params.sid} />}

        {route.page === "network-quality" && <NetworkQualityPage />}

        {route.page === "service-status" && <ServiceStatusPage serviceKey={route.params.key} />}

        {route.page === "other" && (
          <main className="aura-main">
            <div className="aura-panel" style={{ padding: 40, textAlign: "center" }}>
              <div style={{ fontSize: 16, fontWeight: 700 }}>页面未找到</div>
              <button
                type="button"
                className="aura-pill-btn is-active"
                style={{ marginTop: 14 }}
                onClick={() => ds.router.navigate("/")}
              >
                返回首页
              </button>
            </div>
          </main>
        )}
      </div>

      <Footer config={config} route={route} />
    </div>
  );
}
