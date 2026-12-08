import { Eye, EyeOff, LogIn, Settings } from "lucide-react";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  AssetPreviewValue,
  NodeView,
  OverviewValue,
  RouteValue,
  ThemeConfig,
} from "../dstatus-theme";
import { getDs, useStore } from "../sdk";
import { computeClusterHealth } from "../utils/metrics";

interface HeaderProps {
  config: ThemeConfig;
  route: RouteValue;
  overview: OverviewValue | null;
  nodes: NodeView[];
  assetPreview: AssetPreviewValue | null;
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

export const Header = memo(function Header({
  config,
  route,
  overview,
  nodes,
  assetPreview,
  hideCash,
  onToggleCash,
  onOpenNode,
}: HeaderProps) {
  const ds = getDs();
  const conn = useStore(ds.connection);
  const [healthOpen, setHealthOpen] = useState(false);
  const [assetOpen, setAssetOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const assetPopoverRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef<HTMLSpanElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const [sliderStyle, setSliderStyle] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  // Subtle 1px golden scroll progress rail at header bottom (pure GPU scaleX)
  useEffect(() => {
    let raf = 0;
    const sync = () => {
      raf = 0;
      if (!progressRef.current) return;
      const doc = document.documentElement;
      const max = Math.max(0, doc.scrollHeight - window.innerHeight);
      const ratio = max > 20 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      progressRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(sync);
    };
    sync();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [route.page, route.params.sid, route.params.key]);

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
        setHealthOpen(false);
        setAssetOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [healthOpen, assetOpen]);

  const health = computeClusterHealth(overview);
  const connInfo = connectionMeta(conn.state);
  const isStandalone = route.layout === "standalone";

  useLayoutEffect(() => {
    const updateSlider = () => {
      const nav = navRef.current;
      if (!nav) return;
      const activeEl = nav.querySelector<HTMLElement>(".aura-nav-link.is-active");
      if (!activeEl) {
        setSliderStyle((prev) => (prev.ready ? { ...prev, width: 0 } : prev));
        return;
      }
      const left = activeEl.offsetLeft + 10;
      const width = Math.max(12, activeEl.offsetWidth - 20);
      setSliderStyle({ left, width, ready: true });
    };
    updateSlider();
    window.addEventListener("resize", updateSlider);
    return () => window.removeEventListener("resize", updateSlider);
  }, [route.page, route.params.sid, route.params.key, config.navigation.items.length, isStandalone]);

  const watchNodes = useMemo(() => {
    if (!nodes.length) return [];
    const offline = nodes.filter((n) => !n.online);
    if (offline.length > 0) return offline.slice(0, 4);
    return [...nodes]
      .sort((a, b) => (b.cpu.usage ?? 0) - (a.cpu.usage ?? 0))
      .slice(0, 3);
  }, [nodes]);

  if (isStandalone) return null;

  const navItems = config.navigation.items.length
    ? config.navigation.items
    : [
        { id: "home", label: "首页", href: "/", icon: null, newWindow: false, themeRoute: true },
        ...(config.pages.includes("network-quality")
          ? [
              {
                id: "network-quality",
                label: "网络质量",
                href: ds.router.href("network-quality"),
                icon: null,
                newWindow: false,
                themeRoute: true,
              },
            ]
          : []),
        ...(config.pages.includes("service-status")
          ? [
              {
                id: "service-status",
                label: "服务状态",
                href: ds.router.href("service-status"),
                icon: null,
                newWindow: false,
                themeRoute: true,
              },
            ]
          : []),
      ];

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

  const showAsset =
    config.home.assetPreview.visible &&
    assetPreview &&
    assetPreview.readState === "ok" &&
    assetPreview.remaining != null;

  const digits = Math.min(2, config.home.assetPreview.digits);
  const fmtMoney = (v: number | null | undefined) =>
    v == null
      ? "—"
      : `¥${v.toLocaleString("zh-CN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

  const dotCls =
    connInfo.tone === "is-bad"
      ? "is-bad"
      : connInfo.tone === "is-warn"
        ? "is-warn"
        : health.tone === "bad"
          ? "is-bad"
          : health.tone === "warn"
            ? "is-warn"
            : "";

  const expiringSoon = overview?.expiringSoon ?? [];

  return (
    <header className="aura-header">
      <div className="aura-header-inner">
        <div className="aura-header-left">
          <a
            href={config.navigation.logoHref || "/"}
            className="aura-brand"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                ds.router.navigate("/");
              }
            }}
          >
            <svg viewBox="0 0 22 22" className="aura-brand-mark" aria-hidden="true">
              <circle cx="11" cy="11" r="3.2" fill="currentColor" />
              <ellipse
                cx="11"
                cy="11"
                rx="9.5"
                ry="3.6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.15"
                transform="rotate(-28 11 11)"
                opacity="0.82"
              />
            </svg>
            <span>{config.site.name}</span>
          </a>

          <nav ref={navRef} className="aura-nav" aria-label="主导航">
            {navItems.map((item) => {
              const active = isNavActive(item.href);
              return (
                <a
                  key={item.id}
                  href={item.href}
                  target={item.newWindow ? "_blank" : undefined}
                  rel={item.newWindow ? "noopener noreferrer" : undefined}
                  className={`aura-nav-link ${active ? "is-active" : ""}`}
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
                      ds.router.navigate(item.href);
                    }
                  }}
                >
                  {item.label}
                </a>
              );
            })}
            <span
              className={`cw-nav-slider ${sliderStyle.ready ? "is-ready" : ""}`}
              style={{
                transform: `translateX(${sliderStyle.left}px)`,
                width: `${sliderStyle.width}px`,
              }}
              aria-hidden="true"
            />
          </nav>
        </div>

        <div className="aura-header-right">
          {overview && (
            <div ref={popoverRef} className="aura-health-wrap">
              <button
                type="button"
                className="aura-hdr-chip is-mono"
                aria-expanded={healthOpen}
                aria-haspopup="dialog"
                onClick={() => {
                  setAssetOpen(false);
                  setHealthOpen((v) => !v);
                }}
                title={`集群遥测 · ${connInfo.label}`}
              >
                <span className={`aura-dot is-pulse ${dotCls}`} />
                <span>
                  {overview.online}/{overview.total} 在线
                </span>
              </button>

              {healthOpen && (
                <div className="aura-popover" role="dialog" aria-label="星群实时遥测">
                  <div className="aura-popover-head">
                    <span className="aura-popover-title">集群实时遥测</span>
                    <span className={`aura-popover-badge ${dotCls}`}>
                      {connInfo.tone ? connInfo.label : health.label}
                    </span>
                  </div>

                  <div className="aura-popover-metrics">
                    <div className="aura-popover-metric">
                      <div className="aura-popover-k">CPU 均值</div>
                      <div className="aura-popover-v">
                        {overview.resources.cpuAvg != null
                          ? `${overview.resources.cpuAvg.toFixed(1)}%`
                          : "—"}
                      </div>
                    </div>
                    <div className="aura-popover-metric">
                      <div className="aura-popover-k">内存均值</div>
                      <div className="aura-popover-v">
                        {overview.resources.memoryAvg != null
                          ? `${overview.resources.memoryAvg.toFixed(1)}%`
                          : "—"}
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
                        <span className="aura-popover-item-val tone-gold">
                          {ds.format.bytes(overview.todayTraffic.top.used).text}
                        </span>
                      </button>
                    </div>
                  )}

                  {watchNodes.length > 0 && (
                    <div className="aura-popover-list">
                      <div className="aura-popover-sub">
                        {overview.offline > 0 ? "离线节点" : "当前最高 CPU 负载"}
                      </div>
                      {watchNodes.map((n) => (
                        <button
                          key={n.sid}
                          type="button"
                          className="aura-popover-item"
                          onClick={() => {
                            setHealthOpen(false);
                            onOpenNode(n.sid);
                          }}
                        >
                          <span className="aura-popover-item-name">{n.name}</span>
                          <span
                            className={`aura-popover-item-val ${
                              !n.online ? "tone-bad" : "tone-gold"
                            }`}
                          >
                            {!n.online
                              ? "OFFLINE"
                              : n.cpu.usage != null
                                ? `${n.cpu.usage.toFixed(1)}%`
                                : "—"}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {showAsset && assetPreview && (
            <div ref={assetPopoverRef} className="aura-health-wrap">
              <button
                type="button"
                className="aura-hdr-chip is-mono"
                aria-expanded={assetOpen}
                aria-haspopup="dialog"
                onClick={() => {
                  setHealthOpen(false);
                  setAssetOpen((v) => !v);
                }}
                title="查看资产明细与续费预警"
              >
                <span key={hideCash ? "masked" : "open"} className="cw-val-flip">
                  {hideCash ? "¥ ••••••" : fmtMoney(assetPreview.remaining)}
                </span>
                {hideCash ? <EyeOff size={12} /> : <Eye size={12} />}
              </button>

              {assetOpen && (
                <div className="aura-popover" role="dialog" aria-label="资产与续费明细">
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

                  <div className="aura-popover-metrics">
                    <div className="aura-popover-metric">
                      <div className="aura-popover-k">剩余价值</div>
                      <div className="aura-popover-v tone-gold">
                        {hideCash ? "••••" : fmtMoney(assetPreview.remaining)}
                      </div>
                    </div>
                    <div className="aura-popover-metric">
                      <div className="aura-popover-k">已创造价值</div>
                      <div className="aura-popover-v">
                        {hideCash ? "••••" : fmtMoney(assetPreview.created)}
                      </div>
                    </div>
                    <div className="aura-popover-metric">
                      <div className="aura-popover-k">月均成本 (30d)</div>
                      <div className="aura-popover-v">
                        {hideCash ? "••••" : fmtMoney(assetPreview.monthlyCost30d)}
                      </div>
                    </div>
                    <div className="aura-popover-metric">
                      <div className="aura-popover-k">计费节点</div>
                      <div className="aura-popover-v">
                        {assetPreview.convertedNodeCount}/{assetPreview.billingNodeCount}
                      </div>
                    </div>
                  </div>

                  {(assetPreview.renewal.total > 0 || expiringSoon.length > 0) && (
                    <div className="aura-popover-list">
                      <div className="aura-popover-sub">
                        7 天内即将到期 ({expiringSoon.length || assetPreview.renewal.total})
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

          {config.viewer.signedIn ? (
            <a href="/admin" className="aura-hdr-chip" title="进入管理后台">
              <Settings size={13} />
              <span>管理</span>
            </a>
          ) : config.viewer.canLogin ? (
            <a href={config.viewer.loginHref || "/login"} className="aura-hdr-chip" title="管理员登录">
              <LogIn size={13} />
              <span>登录</span>
            </a>
          ) : null}
        </div>
      </div>

      {/* 1px Golden Scroll Progress Star-Rail */}
      <span ref={progressRef} className="cw-scroll-rail" aria-hidden="true" />
    </header>
  );
});
