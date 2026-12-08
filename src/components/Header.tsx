import { Eye, EyeOff, LogIn, Settings } from "lucide-react";
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  AssetPreviewValue,
  NodeView,
  OverviewValue,
  RouteValue,
  ThemeConfig,
} from "../dstatus-theme";
import { getDs, useStore } from "../sdk";
import { computeClusterHealth } from "../utils/metrics";
import { SmoothValue } from "./SmoothTelemetry";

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
  const brandUid = useId().replace(/:/g, "");
  const siteLogoUrl = config.site.logoUrl || config.site.iconUrl || null;
  const conn = useStore(ds.connection);
  const [healthOpen, setHealthOpen] = useState(false);
  const [healthMounted, setHealthMounted] = useState(false);
  const [assetOpen, setAssetOpen] = useState(false);
  const [assetMounted, setAssetMounted] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const assetPopoverRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef<HTMLSpanElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const navSliderRef = useRef<HTMLSpanElement | null>(null);
  const prevSliderRef = useRef<{ left: number; width: number } | null>(null);
  const navAnimRef = useRef<Animation | null>(null);
  const navRouteKey = `${route.page}:${route.layout === "standalone" ? "1" : "0"}`;
  const prevNavRouteRef = useRef<string>(navRouteKey);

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
    const nav = navRef.current;
    const slider = navSliderRef.current;
    if (!nav || !slider) return;

    const apply = (pos: { left: number; width: number }) => {
      slider.style.transform = `translate3d(${pos.left}px, 0, 0)`;
      slider.style.width = `${pos.width}px`;
      slider.style.opacity = "1";
    };

    const measure = () => {
      const activeEl = nav.querySelector<HTMLElement>(".aura-nav-link.is-active");
      if (!activeEl) return null;
      return {
        left: activeEl.offsetLeft + 10,
        width: Math.max(12, activeEl.offsetWidth - 20),
      };
    };

    const next = measure();
    const routeChanged = prevNavRouteRef.current !== navRouteKey;
    prevNavRouteRef.current = navRouteKey;

    if (!next) {
      navAnimRef.current?.cancel();
      navAnimRef.current = null;
      slider.style.opacity = "0";
      prevSliderRef.current = null;
      return;
    }

    const reduced = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    const prev = prevSliderRef.current;

    if (routeChanged && prev && !reduced) {
      let from = prev;
      if (navAnimRef.current) {
        const navRect = nav.getBoundingClientRect();
        const sRect = slider.getBoundingClientRect();
        from = { left: sRect.left - navRect.left, width: sRect.width };
        navAnimRef.current.cancel();
        navAnimRef.current = null;
      }
      apply(next);
      prevSliderRef.current = next;
      if (Math.abs(from.left - next.left) > 0.5 || Math.abs(from.width - next.width) > 0.5) {
        const anim = slider.animate(
          [
            { transform: `translate3d(${from.left.toFixed(1)}px, 0, 0)`, width: `${from.width.toFixed(1)}px` },
            { transform: `translate3d(${next.left.toFixed(1)}px, 0, 0)`, width: `${next.width.toFixed(1)}px` },
          ],
          { duration: 340, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
        );
        navAnimRef.current = anim;
        anim.onfinish = () => {
          if (navAnimRef.current === anim) navAnimRef.current = null;
        };
        anim.oncancel = () => {
          if (navAnimRef.current === anim) navAnimRef.current = null;
        };
      }
    } else if (!navAnimRef.current) {
      apply(next);
      prevSliderRef.current = next;
    }

    const syncStatic = () => {
      if (navAnimRef.current) return;
      const cur = measure();
      if (!cur) return;
      apply(cur);
      prevSliderRef.current = cur;
    };

    window.addEventListener("resize", syncStatic);
    let alive = true;
    document.fonts?.ready.then(() => {
      if (alive) syncStatic();
    });
    return () => {
      alive = false;
      window.removeEventListener("resize", syncStatic);
    };
  }, [navRouteKey, config.navigation.items.length]);

  useEffect(() => {
    return () => {
      navAnimRef.current?.cancel();
      navAnimRef.current = null;
    };
  }, []);

  const watchNodes = useMemo(() => {
    if (!nodes.length) return [];
    const offline = nodes.filter((n) => !n.online);
    if (offline.length > 0) return offline.slice(0, 4);
    return [...nodes]
      .sort((a, b) => (b.cpu.usage ?? 0) - (a.cpu.usage ?? 0))
      .slice(0, 3);
  }, [nodes]);

  if (isStandalone) {
    const standaloneTitle = `${config.serviceStatus.siteName || config.site.name} 服务状态`;
    return (
      <header className={`aura-header is-standalone ${config.navigation.scroll === "scroll" ? "is-scroll" : ""}`}>
        <div className="aura-header-inner">
          <a
            href={ds.router.href("service-status")}
            className="aura-brand"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                ds.router.navigate(ds.router.href("service-status"));
              }
            }}
          >
            {siteLogoUrl ? (
              <img src={siteLogoUrl} alt="" className="aura-brand-img" />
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

  const valueDisplayMode = config.home.assetPreview.valueDisplayMode;
  const primaryAssetVal =
    valueDisplayMode === "created" ? assetPreview?.created : assetPreview?.remaining;
  const showAsset =
    config.home.assetPreview.visible &&
    assetPreview &&
    assetPreview.readState === "ok" &&
    primaryAssetVal != null;

  const digits = Math.max(0, Math.min(5, config.home.assetPreview.digits));
  const assetCurrency: string = assetPreview?.currency || "CNY";
  const fmtMoney = (v: number | null | undefined) =>
    v == null ? "—" : ds.format.money(v, assetCurrency, digits).text;
  const maskedMoney = assetCurrency === "USD" ? "$ •••••" : assetCurrency === "EUR" ? "€ •••••" : "¥ •••••";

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
    <header className={`aura-header ${config.navigation.scroll === "scroll" ? "is-scroll" : ""}`}>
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
            {siteLogoUrl ? (
              <img src={siteLogoUrl} alt="" className="aura-brand-img" />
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
            <span ref={navSliderRef} className="cw-nav-slider" aria-hidden="true" />
          </nav>
        </div>

        <div className="aura-header-right">
          {(overview || (showAsset && assetPreview)) && (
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
                        <SmoothValue
                          value={overview.online}
                          format={(v) => String(Math.round(v))}
                          epsilon={0.08}
                        />
                      </strong>
                      <span className="aura-hdr-dim">/{overview.total}</span>
                      <span className="aura-hdr-lbl">在线</span>
                    </span>
                  </button>

                  {healthMounted && (
                    <div
                      className={`aura-popover ${healthOpen ? "" : "is-closing"}`}
                      role="dialog"
                      aria-label="星群实时遥测"
                    >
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
                            <SmoothValue
                              value={overview.resources.cpuAvg}
                              format={(v) => `${Math.max(0, v).toFixed(1)}%`}
                              epsilon={0.03}
                            />
                          </div>
                        </div>
                        <div className="aura-popover-metric">
                          <div className="aura-popover-k">内存均值</div>
                          <div className="aura-popover-v">
                            <SmoothValue
                              value={overview.resources.memoryAvg}
                              format={(v) => `${Math.max(0, v).toFixed(1)}%`}
                              epsilon={0.03}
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
                            <SmoothValue
                              value={overview.todayTraffic.top.used}
                              format={(v) => ds.format.bytes(Math.max(0, v)).text}
                              epsilon={1}
                              className="aura-popover-item-val tone-gold"
                            />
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
                              {!n.online ? (
                                <span className="aura-popover-item-val tone-bad">OFFLINE</span>
                              ) : (
                                <SmoothValue
                                  value={n.cpu.usage}
                                  format={(v) => `${Math.max(0, v).toFixed(1)}%`}
                                  epsilon={0.03}
                                  className="aura-popover-item-val tone-gold"
                                />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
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
                    <span key={hideCash ? "masked" : "open"} className="cw-val-flip">
                      {hideCash ? maskedMoney : fmtMoney(primaryAssetVal)}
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

                      <div className="aura-popover-metrics">
                        <div className="aura-popover-metric">
                          <div className="aura-popover-k">剩余价值</div>
                          <div
                            className={`aura-popover-v ${valueDisplayMode !== "created" ? "tone-gold" : ""}`}
                          >
                            <span key={hideCash ? "m1" : "o1"} className="cw-val-flip">
                              {hideCash ? "••••" : fmtMoney(assetPreview.remaining)}
                            </span>
                          </div>
                        </div>
                        <div className="aura-popover-metric">
                          <div className="aura-popover-k">已创造价值</div>
                          <div
                            className={`aura-popover-v ${valueDisplayMode === "created" ? "tone-gold" : ""}`}
                          >
                            <span key={hideCash ? "m2" : "o2"} className="cw-val-flip">
                              {hideCash ? "••••" : fmtMoney(assetPreview.created)}
                            </span>
                          </div>
                        </div>
                        <div className="aura-popover-metric">
                          <div className="aura-popover-k">月均成本 (30d)</div>
                          <div className="aura-popover-v">
                            <span key={hideCash ? "m3" : "o3"} className="cw-val-flip">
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
            </div>
          )}

          {config.viewer.signedIn ? (
            <a href="/admin" className="aura-hdr-action" title="进入管理后台">
              <Settings size={13} />
              <span>管理</span>
            </a>
          ) : config.viewer.canLogin ? (
            <a href={config.viewer.loginHref || "/login"} className="aura-hdr-action" title="管理员登录">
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
