import { reduceMotion } from "../themeSettings";
import { Eye, EyeOff, LogIn, Settings } from "lucide-react";
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { RouteValue, ThemeConfig } from "../dstatus-theme";
import { getDs, useResource, useStore } from "../sdk";
import { usePopupPosition } from "../utils/popupPosition";
import { computeClusterHealth } from "../utils/metrics";
import { ResourceNotice } from "./ResourceNotice";
import { SdkIcon } from "./SdkIcon";
import { MetricValue } from "./SmoothTelemetry";

interface HeaderProps {
  config: ThemeConfig;
  route: RouteValue;
  hideCash: boolean;
  onToggleCash: () => void;
  onOpenNode: (sid: string) => void;
}

function connectionMeta(state: string): { label: string; tone: "" | "is-warn" | "is-bad" } {
  if (state === "offline") return { label: "连接已断开", tone: "is-bad" };
  if (state === "reconnecting" || state === "connecting") return { label: "正在重连", tone: "is-warn" };
  if (state === "fallback-http") return { label: "轮询模式", tone: "" };
  return { label: "实时推送", tone: "" };
}

const HeaderWatchNodes = memo(function HeaderWatchNodes({
  offlineCount,
  onSelectNode,
}: {
  offlineCount: number;
  onSelectNode: (sid: string) => void;
}) {
  const ds = getDs();
  const nodesRes = useResource(ds.nodes);
  const nodes = nodesRes.availability === "ok" ? nodesRes.data?.list ?? [] : [];

  const watchNodes = useMemo(() => {
    if (!nodes.length) return [];
    const offline = nodes.filter((n) => !n.online);
    if (offline.length > 0) return offline.slice(0, 4);
    return [...nodes]
      .sort((a, b) => (b.cpu.usage ?? 0) - (a.cpu.usage ?? 0))
      .slice(0, 3);
  }, [nodes]);

  if (watchNodes.length === 0) return null;

  return (
    <div className="aura-popover-list">
      <ResourceNotice resource={nodesRes} label="节点" />
      <div className="aura-popover-sub">
        {offlineCount > 0 ? "离线节点" : "当前最高 CPU 负载"}
      </div>
      {watchNodes.map((n) => (
        <button
          key={n.sid}
          type="button"
          className="aura-popover-item"
          onClick={() => onSelectNode(n.sid)}
        >
          <span className="aura-popover-item-name">{n.name}</span>
          {!n.online ? (
            <span className="aura-popover-item-val tone-bad">OFFLINE</span>
          ) : (
            <MetricValue
              value={n.cpu.usage}
              format={(v) => `${Math.max(0, v).toFixed(1)}%`}
              className="aura-popover-item-val tone-gold"
            />
          )}
        </button>
      ))}
    </div>
  );
});

const HeaderTelemetryDock = memo(function HeaderTelemetryDock({
  config,
  hideCash,
  onToggleCash,
  onOpenNode,
}: {
  config: ThemeConfig;
  hideCash: boolean;
  onToggleCash: () => void;
  onOpenNode: (sid: string) => void;
}) {
  const ds = getDs();
  const route = useStore(ds.router.route);
  const conn = useStore(ds.connection);
  const overviewRes = useResource(ds.overview);
  const assetRes = useResource(ds.assetPreview);
  const overview = overviewRes.availability === "ok" ? overviewRes.data : null;
  const assetPreview = assetRes.availability === "ok" ? assetRes.data : null;

  const [healthOpen, setHealthOpen] = useState(false);
  const [healthMounted, setHealthMounted] = useState(false);
  const [assetOpen, setAssetOpen] = useState(false);
  const [assetMounted, setAssetMounted] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const assetPopoverRef = useRef<HTMLDivElement | null>(null);
  const healthPanel = usePopupPosition(healthOpen && healthMounted, 10);
  const assetPanel = usePopupPosition(assetOpen && assetMounted, 10);

  // Close floating header popovers immediately on route transitions (including browser back/forward & keyboard nav).
  useEffect(() => {
    setHealthOpen(false);
    setHealthMounted(false);
    setAssetOpen(false);
    setAssetMounted(false);
  }, [route.page, route.url]);

  useEffect(() => {
    if (healthOpen) {
      setHealthMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setHealthMounted(false), 170);
    return () => window.clearTimeout(timer);
  }, [healthOpen]);

  useEffect(() => {
    if (assetOpen) {
      setAssetMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setAssetMounted(false), 170);
    return () => window.clearTimeout(timer);
  }, [assetOpen]);

  useEffect(() => {
    if (!healthOpen && !assetOpen) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (healthOpen && popoverRef.current && !popoverRef.current.contains(target)) {
        setHealthOpen(false);
      }
      if (assetOpen && assetPopoverRef.current && !assetPopoverRef.current.contains(target)) {
        setAssetOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const panel = healthOpen ? healthPanel.current : assetPanel.current;
        if (panel?.contains(document.activeElement)) {
          panel.parentElement?.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')?.focus({ preventScroll: true });
        }
        setHealthOpen(false);
        setAssetOpen(false);
      }
    };
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (healthOpen && popoverRef.current && !popoverRef.current.contains(target)) {
        setHealthOpen(false);
        setHealthMounted(false);
      }
      if (assetOpen && assetPopoverRef.current && !assetPopoverRef.current.contains(target)) {
        setAssetOpen(false);
        setAssetMounted(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [healthOpen, assetOpen, healthPanel, assetPanel]);

  const health = computeClusterHealth(overview);
  const connInfo = connectionMeta(conn.state);
  const valueDisplayMode = useStore(ds.preferences.assetDisplay);
  const syncedAssetPrefRef = useRef(false);

  // Fallback persistence when host SDK does not persist preferences.assetDisplay across reloads.
  useEffect(() => {
    if (syncedAssetPrefRef.current) return;
    syncedAssetPrefRef.current = true;
    const saved = ds.storage.get<"remaining" | "created" | null>("assetDisplayFallback", null);
    if ((saved === "remaining" || saved === "created") && saved !== ds.preferences.assetDisplay.get()) {
      ds.preferences.assetDisplay.set(saved);
    }
  }, [ds]);

  const setAssetDisplayMode = (mode: "remaining" | "created") => {
    ds.storage.set("assetDisplayFallback", mode);
    ds.preferences.assetDisplay.set(mode);
  };

  const primaryAssetVal =
    valueDisplayMode === "created" ? assetPreview?.created : assetPreview?.remaining;
  const hasAnyAssetVal =
    assetPreview?.remaining != null || assetPreview?.created != null;
  const showAsset =
    config.home.assetPreview.visible &&
    assetPreview &&
    assetPreview.readState === "ok" &&
    hasAnyAssetVal;

  if (!overview && !(showAsset && assetPreview)) return null;

  const digits = Math.max(0, Math.min(5, config.home.assetPreview.digits));
  const assetCurrency: string = assetPreview?.currency || "CNY";
  const fmtMoney = (v: number | null | undefined) =>
    v == null ? "—" : ds.format.money(v, assetCurrency, digits).text;
  const maskedMoney = assetCurrency === "USD" ? "$ •••••" : assetCurrency === "EUR" ? "€ •••••" : "¥ •••••";
  const assetAmount = fmtMoney(primaryAssetVal);

  const dotCls = connInfo.tone || (health.tone === "good" ? "" : `is-${health.tone}`);

  const expiringSoon = config.home.fields.expireTime ? overview?.expiringSoon ?? [] : [];
  const showRenewal = config.home.fields.expireTime && assetPreview && assetPreview.renewal.total > 0;
  const amountClass = config.home.assetPreview.animation ? "cw-val-flip" : undefined;

  return (
    <div className="aura-hdr-dock">
      {overview && (
        <div ref={popoverRef} className="aura-health-wrap">
          <button
            type="button"
            className={`aura-hdr-seg ${healthOpen ? "is-open" : ""}`}
            aria-expanded={healthOpen}
            aria-haspopup="dialog"
            onClick={() => {
              setAssetOpen(false);
              setHealthOpen((v) => !v);
            }}
            title={`集群遥测 · ${connInfo.label}`}
          >
            <span className={`aura-dot is-pulse ${dotCls}`} />
            <span className="aura-hdr-stat">
              <strong className="aura-hdr-num">
                <MetricValue
                  value={overview.online}
                  format={(v) => String(Math.round(v))}
                />
              </strong>
              <span className="aura-hdr-dim">/{overview.total}</span>
              <span className="aura-hdr-lbl">在线</span>
            </span>
          </button>

          {healthMounted && (
            <div
              className={`aura-popover ${healthOpen ? "" : "is-closing"}`}
              ref={healthPanel}
              inert={!healthOpen}
              role="dialog"
              aria-label="星群实时遥测"
            >
              <div className="aura-popover-head">
                <span className="aura-popover-title">集群实时遥测</span>
                <span className={`aura-popover-badge ${dotCls}`}>
                  {connInfo.tone ? connInfo.label : health.label}
                </span>
              </div>

              <ResourceNotice resource={overviewRes} />
              <div className="aura-popover-metrics">
                <div className="aura-popover-metric">
                  <div className="aura-popover-k">CPU 均值</div>
                  <div className="aura-popover-v">
                    <MetricValue
                      value={overview.resources.cpuAvg}
                      format={(v) => `${Math.max(0, v).toFixed(1)}%`}
                    />
                  </div>
                </div>
                <div className="aura-popover-metric">
                  <div className="aura-popover-k">内存均值</div>
                  <div className="aura-popover-v">
                    <MetricValue
                      value={overview.resources.memoryAvg}
                      format={(v) => `${Math.max(0, v).toFixed(1)}%`}
                    />
                  </div>
                </div>
              </div>

              {overview.todayTraffic.top && (
                <div className="aura-popover-list">
                  <div className="aura-popover-sub">今日流量最高</div>
                  <button
                    type="button"
                    className="aura-popover-item"
                    onClick={() => {
                      setHealthOpen(false);
                      onOpenNode(overview.todayTraffic.top!.sid);
                    }}
                  >
                    <span className="aura-popover-item-name">
                      {overview.todayTraffic.top.name}
                    </span>
                    <MetricValue
                      value={overview.todayTraffic.top.used}
                      format={(v) => ds.format.bytes(Math.max(0, v)).text}
                      className="aura-popover-item-val tone-gold"
                    />
                  </button>
                </div>
              )}

              <HeaderWatchNodes
                offlineCount={overview.offline}
                onSelectNode={(sid) => {
                  setHealthOpen(false);
                  onOpenNode(sid);
                }}
              />
            </div>
          )}
        </div>
      )}

      {overview && showAsset && assetPreview && (
        <span className="aura-hdr-sep" aria-hidden="true" />
      )}

      {showAsset && assetPreview && (
        <div ref={assetPopoverRef} className="aura-health-wrap aura-hdr-asset-group">
          <button
            type="button"
            className={`aura-hdr-seg is-asset ${assetOpen ? "is-open" : ""}`}
            aria-expanded={assetOpen}
            aria-haspopup="dialog"
            onClick={() => {
              setHealthOpen(false);
              setAssetOpen((v) => !v);
            }}
            title={
              valueDisplayMode === "created"
                ? "已创造价值 · 点击查看明细"
                : "剩余价值 · 点击查看明细"
            }
          >
            <span className="aura-hdr-value" data-amount-width={assetAmount.replace(/\p{Nd}/gu, "0")} data-mask-width={maskedMoney}>
              <span key={hideCash ? "masked" : "open"} className={amountClass}>
                {hideCash ? maskedMoney : assetAmount}
              </span>
            </span>
          </button>
          <button
            type="button"
            className="aura-hdr-eye"
            onClick={onToggleCash}
            aria-label={hideCash ? "显示资产金额" : "隐藏资产金额"}
            title={hideCash ? "显示金额" : "隐藏金额"}
          >
            {hideCash ? <EyeOff size={12} /> : <Eye size={12} />}
          </button>

          {assetMounted && (
            <div
              className={`aura-popover ${assetOpen ? "" : "is-closing"}`}
              ref={assetPanel}
              inert={!assetOpen}
              role="dialog"
              aria-label="资产与续费明细"
            >
              <div className="aura-popover-head">
                <span className="aura-popover-title">资产估值明细</span>
                <button
                  type="button"
                  className="aura-popover-eye"
                  onClick={onToggleCash}
                  title={hideCash ? "显示金额" : "隐藏金额"}
                >
                  {hideCash ? <Eye size={12} /> : <EyeOff size={12} />}
                  <span>{hideCash ? "显示" : "隐藏"}</span>
                </button>
              </div>

              <ResourceNotice resource={assetRes} />
              <div className="aura-popover-metrics">
                <button
                  type="button"
                  className={`aura-popover-metric is-selectable ${valueDisplayMode !== "created" ? "is-selected" : ""} ${assetPreview.remaining == null ? "is-empty" : ""}`}
                  aria-pressed={valueDisplayMode !== "created"}
                  onClick={() => setAssetDisplayMode("remaining")}
                  title={assetPreview.remaining == null ? "剩余价值暂无数据" : "切换顶栏显示剩余价值"}
                >
                  <div className="aura-popover-k">
                    <span>剩余价值</span>
                    {valueDisplayMode !== "created" && <span className="aura-popover-active-dot" aria-hidden="true" />}
                  </div>
                  <div
                    className={`aura-popover-v ${valueDisplayMode !== "created" && assetPreview.remaining != null ? "tone-gold" : assetPreview.remaining == null ? "tone-muted" : ""}`}
                  >
                    <span key={hideCash ? "m1" : "o1"} className={amountClass}>
                      {hideCash ? "••••" : fmtMoney(assetPreview.remaining)}
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  className={`aura-popover-metric is-selectable ${valueDisplayMode === "created" ? "is-selected" : ""} ${assetPreview.created == null ? "is-empty" : ""}`}
                  aria-pressed={valueDisplayMode === "created"}
                  onClick={() => setAssetDisplayMode("created")}
                  title={assetPreview.created == null ? "已创造价值暂无数据" : "切换顶栏显示已创造价值"}
                >
                  <div className="aura-popover-k">
                    <span>已创造价值</span>
                    {valueDisplayMode === "created" && <span className="aura-popover-active-dot" aria-hidden="true" />}
                  </div>
                  <div
                    className={`aura-popover-v ${valueDisplayMode === "created" && assetPreview.created != null ? "tone-gold" : assetPreview.created == null ? "tone-muted" : ""}`}
                  >
                    <span key={hideCash ? "m2" : "o2"} className={amountClass}>
                      {hideCash ? "••••" : fmtMoney(assetPreview.created)}
                    </span>
                  </div>
                </button>
                <div className="aura-popover-metric">
                  <div className="aura-popover-k">月均成本 (30d)</div>
                  <div className="aura-popover-v">
                    <span key={hideCash ? "m3" : "o3"} className={amountClass}>
                      {hideCash ? "••••" : fmtMoney(assetPreview.monthlyCost30d)}
                    </span>
                  </div>
                </div>
                <div className="aura-popover-metric">
                  <div className="aura-popover-k">计费节点</div>
                  <div className="aura-popover-v">
                    {assetPreview.convertedNodeCount}/{assetPreview.billingNodeCount}
                  </div>
                </div>
              </div>

              {assetPreview.purchasePremium && assetPreview.purchasePremium.count > 0 && (
                <div className="aura-popover-footnote">
                  收机溢价 {hideCash ? "••••" : fmtMoney(assetPreview.purchasePremium.totalCny)}
                  {assetPreview.purchasePremium.missing > 0 && ` · ${assetPreview.purchasePremium.missing} 台缺汇率`}
                </div>
              )}
              {(showRenewal || assetPreview.missingRateNodeCount > 0) && (
                <div className="aura-popover-footnote">
                  {showRenewal && (
                    <span className={assetPreview.renewal.expired > 0 ? "tone-bad" : "tone-warn"}>
                      待续费 {assetPreview.renewal.total} 台
                      {assetPreview.renewal.expired > 0 ? `（已过期 ${assetPreview.renewal.expired}）` : ""}
                      {assetPreview.renewal.dueSoon > 0 ? `（3日内 ${assetPreview.renewal.dueSoon}）` : ""}
                    </span>
                  )}
                  {assetPreview.missingRateNodeCount > 0 && (
                    <span className="tone-muted">
                      {assetPreview.missingRateNodeCount} 台缺汇率未计入
                    </span>
                  )}
                </div>
              )}

              {expiringSoon.length > 0 && (
                <div className="aura-popover-list">
                  <div className="aura-popover-sub">
                    7 天内即将到期 ({expiringSoon.length})
                  </div>
                  {expiringSoon.slice(0, 4).map((item) => (
                    <button
                      key={item.sid}
                      type="button"
                      className="aura-popover-item"
                      onClick={() => {
                        setAssetOpen(false);
                        onOpenNode(item.sid);
                      }}
                    >
                      <span className="aura-popover-item-name">{item.name}</span>
                      <span
                        className={`aura-popover-item-val ${
                          item.daysLeft <= 3 ? "tone-bad" : "tone-warn"
                        }`}
                      >
                        {item.daysLeft <= 0 ? "今日到期" : `${item.daysLeft}天`}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

export const Header = memo(function Header({
  config,
  route,
  hideCash,
  onToggleCash,
  onOpenNode,
}: HeaderProps) {
  const ds = getDs();
  const brandUid = useId().replace(/:/g, "");
  const siteLogoUrl = config.site.logoUrl || config.site.iconUrl || null;
  const [unavailableLogo, setUnavailableLogo] = useState<string | null>(null);
  const showSiteLogo = siteLogoUrl && siteLogoUrl !== unavailableLogo;
  const headerRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const navThumbRef = useRef<HTMLSpanElement | null>(null);
  const navThumbBoxRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const navThumbAnimRef = useRef<Animation | null>(null);
  const progressRef = useRef<HTMLSpanElement | null>(null);
  const pendingNav = useRef<string | null>(null);
  const activeNavKey =
    route.page === "home" || route.page === "node"
      ? "home"
      : route.page === "network-quality"
        ? "network-quality"
        : route.page === "service-status"
          ? "service-status"
          : route.url;
  const prevNavKeyRef = useRef<string>(activeNavKey);

  // Let the host finish its current snapshot; only the last link tapped in the meantime is needed.
  function navigateHeader(href: string) {
    if (document.documentElement.hasAttribute("data-ds-nav")) {
      pendingNav.current = href;
      return;
    }
    pendingNav.current = null;
    ds.router.navigate(href);
  }

  useEffect(() => {
    const html = document.documentElement;
    const clear = () => { pendingNav.current = null; };
    const observer = new MutationObserver(() => {
      const next = pendingNav.current;
      if (next === null || html.hasAttribute("data-ds-nav")) return;
      clear();
      if (new URL(next, location.href).href !== location.href) ds.router.navigate(next);
    });
    observer.observe(html, { attributes: true, attributeFilter: ["data-ds-nav"] });
    const onLinkClick = (event: MouseEvent) => {
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>("a[href]");
      if (link && link.target !== "_blank" && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) clear();
    };
    window.addEventListener("popstate", clear);
    document.addEventListener("click", onLinkClick, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("popstate", clear);
      document.removeEventListener("click", onLinkClick, true);
    };
  }, [ds]);

  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const pageShell = header.parentElement;
    const doc = document.documentElement;
    const scroller = document.scrollingElement ?? doc;
    let raf = 0;
    let lastEdge = -1;
    const sync = () => {
      if (!progressRef.current) return;
      const edge = Math.max(0, header.getBoundingClientRect().bottom);
      const max = scroller.scrollHeight - scroller.clientHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, scroller.scrollTop / max)) : 0;
      if (edge !== lastEdge) {
        doc.style.setProperty("--aura-header-edge", `${edge}px`);
        lastEdge = edge;
      }
      progressRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };
    const scheduleSync = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        sync();
      });
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(header);
    // The shell persists across routes. Its observer also handles filter and page height changes.
    if (pageShell) observer.observe(pageShell);
    window.addEventListener("scroll", scheduleSync, { passive: true });
    window.addEventListener("resize", scheduleSync, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      observer.disconnect();
      doc.style.removeProperty("--aura-header-edge");
      window.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
    };
  }, [config.navigation.scroll]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const syncActiveNav = () => {
      if (nav.scrollWidth <= nav.clientWidth) return;
      const active = nav.querySelector<HTMLElement>(".aura-nav-link.is-active");
      if (!active) return;
      const left = active.offsetLeft - nav.scrollLeft;
      const right = left + active.offsetWidth;
      if (left < 0) {
        nav.scrollLeft = Math.max(0, active.offsetLeft - 8);
      } else if (right > nav.clientWidth) {
        nav.scrollLeft = active.offsetLeft + active.offsetWidth - nav.clientWidth + 8;
      }
    };
    syncActiveNav();
    const ro = new ResizeObserver(syncActiveNav);
    ro.observe(nav);
    window.addEventListener("resize", syncActiveNav);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", syncActiveNav);
    };
  }, [route.page, route.url, config.navigation.items]);

  // Gliding soft-gold pill indicator across primary nav tabs (local offset coords, immune to scroll & VT).
  useLayoutEffect(() => {
    const nav = navRef.current;
    const thumb = navThumbRef.current;
    if (!nav || !thumb) return;

    type Box = { x: number; y: number; w: number; h: number };
    const applyBox = (b: Box) => {
      thumb.style.transform = `translate3d(${b.x}px, ${b.y}px, 0)`;
      thumb.style.width = `${b.w}px`;
      thumb.style.height = `${b.h}px`;
      thumb.style.opacity = "1";
    };
    const measureActive = (): Box | null => {
      const el = nav.querySelector<HTMLElement>(".aura-nav-link.is-active");
      if (!el) return null;
      return { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
    };
    const place = (glide: boolean) => {
      const next = measureActive();
      if (!next) {
        navThumbAnimRef.current?.cancel();
        navThumbAnimRef.current = null;
        navThumbBoxRef.current = null;
        thumb.style.opacity = "0";
        return;
      }
      const prev = navThumbBoxRef.current;
      if (prev && prev.x === next.x && prev.y === next.y && prev.w === next.w && prev.h === next.h) return;

      let from = prev;
      const running = navThumbAnimRef.current;
      if (running) {
        const style = getComputedStyle(thumb);
        const matrix = new DOMMatrixReadOnly(style.transform);
        const curScaleX = matrix.a || 1;
        from = {
          x: matrix.m41,
          y: matrix.m42,
          w: parseFloat(style.width) * curScaleX,
          h: parseFloat(style.height),
        };
        running.cancel();
        navThumbAnimRef.current = null;
      }
      applyBox(next);
      navThumbBoxRef.current = next;
      if (!from || (!glide && !running) || reduceMotion()) return;
      // Pure GPU compositor animation (transform-only: zero layout/paint, zero backdrop-filter stall!)
      const scaleX = next.w > 0 ? from.w / next.w : 1;
      const anim = thumb.animate(
        [
          { transform: `translate3d(${from.x}px, ${from.y}px, 0) scaleX(${scaleX})` },
          { transform: `translate3d(${next.x}px, ${next.y}px, 0) scaleX(1)` },
        ],
        {
          duration: 320,
          easing: "cubic-bezier(0.22, 1.12, 0.36, 1)",
        },
      );
      navThumbAnimRef.current = anim;
      anim.onfinish = () => {
        if (navThumbAnimRef.current !== anim) return;
        navThumbAnimRef.current = null;
        place(false);
      };
    };

    place(prevNavKeyRef.current !== activeNavKey);
    prevNavKeyRef.current = activeNavKey;
    const syncStatic = () => place(false);
    const ro = new ResizeObserver(syncStatic);
    ro.observe(nav);
    for (const child of Array.from(nav.children)) {
      if (child !== thumb) ro.observe(child);
    }
    let alive = true;
    document.fonts?.ready.then(() => {
      if (alive) syncStatic();
    });
    return () => {
      alive = false;
      ro.disconnect();
    };
  }, [activeNavKey, route.layout, config.navigation.items]);

  useEffect(() => {
    return () => {
      navThumbAnimRef.current?.cancel();
      navThumbAnimRef.current = null;
    };
  }, []);

  const isStandalone = route.layout === "standalone";

  if (isStandalone) {
    const standaloneTitle = `${config.serviceStatus.siteName || config.site.name} 服务状态`;
    return (
      <header ref={headerRef} className={`aura-header is-standalone ${config.navigation.scroll === "scroll" ? "is-scroll" : ""}`}>
        <div className="aura-header-inner">
          <a
            href={ds.router.href("service-status")}
            className="aura-brand"
            aria-label={standaloneTitle}
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                navigateHeader(ds.router.href("service-status"));
              }
            }}
          >
            {showSiteLogo ? (
              <img src={siteLogoUrl} alt="" className="aura-brand-img" onError={() => setUnavailableLogo(siteLogoUrl)} />
            ) : (
              <svg viewBox="0 0 24 24" className="aura-brand-mark" aria-hidden="true">
                <defs>
                  <linearGradient id={`auraRing-${brandUid}`} x1="100%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#ffe7ba" stopOpacity="0.98" />
                    <stop offset="48%" stopColor="#f0b35a" stopOpacity="0.62" />
                    <stop offset="100%" stopColor="#f0b35a" stopOpacity="0.14" />
                  </linearGradient>
                  <linearGradient id={`auraCrescent-${brandUid}`} x1="100%" y1="0%" x2="15%" y2="90%">
                    <stop offset="0%" stopColor="#fff0cf" stopOpacity="1" />
                    <stop offset="55%" stopColor="#f0b35a" stopOpacity="0.94" />
                    <stop offset="100%" stopColor="#d98732" stopOpacity="0.35" />
                  </linearGradient>
                </defs>
                <circle cx="12" cy="12" r="9.4" fill="none" stroke={`url(#auraRing-${brandUid})`} strokeWidth="1.25" />
                <circle cx="12" cy="12" r="6.7" fill={`url(#auraCrescent-${brandUid})`} />
                <circle cx="10.45" cy="13.35" r="6.15" fill="var(--bg)" />
                <circle cx="18.6" cy="5.4" r="1.25" fill="#fff2d6" />
              </svg>
            )}
            <span>{standaloneTitle}</span>
          </a>
        </div>
        <span ref={progressRef} className="cw-scroll-rail" aria-hidden="true" />
      </header>
    );
  }

  const navItems = config.navigation.items;

  const isNavActive = (href: string) => {
    if (href === "/" || href === ds.router.href("home")) {
      return route.page === "home" || route.page === "node";
    }
    if (href.startsWith(ds.router.href("network-quality"))) {
      return route.page === "network-quality";
    }
    if (href.startsWith(ds.router.href("service-status"))) {
      return route.page === "service-status";
    }
    return window.location.pathname === href;
  };

  return (
    <header ref={headerRef} className={`aura-header ${config.navigation.scroll === "scroll" ? "is-scroll" : ""}`}>
      <div className="aura-header-inner">
        <div className="aura-header-left">
          <a
            href={config.navigation.logoHref || "/"}
            className="aura-brand"
            aria-label={config.site.name}
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                navigateHeader(config.navigation.logoHref || "/");
              }
            }}
          >
            {showSiteLogo ? (
              <img src={siteLogoUrl} alt="" className="aura-brand-img" onError={() => setUnavailableLogo(siteLogoUrl)} />
            ) : (
              <svg viewBox="0 0 24 24" className="aura-brand-mark" aria-hidden="true">
                <defs>
                  <linearGradient
                    id={`auraRing-${brandUid}`}
                    x1="100%"
                    y1="0%"
                    x2="0%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#ffe7ba" stopOpacity="0.98" />
                    <stop offset="48%" stopColor="#f0b35a" stopOpacity="0.62" />
                    <stop offset="100%" stopColor="#f0b35a" stopOpacity="0.14" />
                  </linearGradient>
                  <linearGradient
                    id={`auraCrescent-${brandUid}`}
                    x1="100%"
                    y1="0%"
                    x2="15%"
                    y2="90%"
                  >
                    <stop offset="0%" stopColor="#fff0cf" stopOpacity="1" />
                    <stop offset="55%" stopColor="#f0b35a" stopOpacity="0.94" />
                    <stop offset="100%" stopColor="#d98732" stopOpacity="0.35" />
                  </linearGradient>
                </defs>
                {/* Delicate outer eclipse corona ring */}
                <circle
                  cx="12"
                  cy="12"
                  r="9.4"
                  fill="none"
                  stroke={`url(#auraRing-${brandUid})`}
                  strokeWidth="1.25"
                />
                {/* Luminous warm-gold limb occluded by obsidian core -> razor-sharp eclipse crescent */}
                <circle cx="12" cy="12" r="6.7" fill={`url(#auraCrescent-${brandUid})`} />
                <circle cx="10.45" cy="13.35" r="6.15" fill="var(--bg)" />
                {/* Subtle upper-right corona diamond glint */}
                <circle cx="18.6" cy="5.4" r="1.25" fill="#fff2d6" />
              </svg>
            )}
            <span>{config.site.name}</span>
          </a>

          <nav ref={navRef} className="aura-nav" aria-label="主导航">
            <span ref={navThumbRef} className="aura-nav-thumb" aria-hidden="true" />
            {navItems.map((item) => {
              const active = isNavActive(item.href);
              return (
                <a
                  key={item.id}
                  href={item.href}
                  target={item.newWindow ? "_blank" : undefined}
                  rel={item.newWindow ? "noopener noreferrer" : undefined}
                  className={`aura-nav-link ${active ? "is-active" : ""}`}
                  aria-current={active ? "location" : undefined}
                  onClick={(e) => {
                    if (
                      item.themeRoute &&
                      !item.newWindow &&
                      !e.metaKey &&
                      !e.ctrlKey &&
                      !e.shiftKey &&
                      !e.altKey
                    ) {
                      e.preventDefault();
                      navigateHeader(item.href);
                    }
                  }}
                >
                  {!item.themeRoute && item.icon && <SdkIcon name={item.icon} size={13} />}
                  <span>{item.label}</span>
                </a>
              );
            })}
          </nav>
        </div>

        <div className="aura-header-right">
          <HeaderTelemetryDock
            config={config}
            hideCash={hideCash}
            onToggleCash={onToggleCash}
            onOpenNode={onOpenNode}
          />

          {config.viewer.signedIn ? (
            <a href={config.viewer.adminHref || "/admin"} data-reload="" className="aura-hdr-action" title="进入管理后台" aria-label="进入管理后台">
              <Settings size={13} />
              <span>管理</span>
            </a>
          ) : config.viewer.canLogin ? (
            <a href={config.viewer.loginHref || "/login"} data-reload="" className="aura-hdr-action" title="管理员登录" aria-label="管理员登录">
              <LogIn size={13} />
              <span>登录</span>
            </a>
          ) : null}
        </div>
      </div>

      <span ref={progressRef} className="cw-scroll-rail" aria-hidden="true" />
    </header>
  );
});
