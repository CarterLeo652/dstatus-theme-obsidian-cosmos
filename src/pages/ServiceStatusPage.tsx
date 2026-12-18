import { reduceMotion } from "../themeSettings";
import { AlertTriangle, ArrowLeft, ChevronRight, RotateCcw } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ResourceNotice } from "../components/ResourceNotice";
import { FluidHeightBox } from "../components/FluidHeightBox";
import { InteractiveChart } from "../components/InteractiveChart";
import { SlidingPillGroup } from "../components/SlidingPillGroup";
import { MetricValue } from "../components/SmoothTelemetry";
import { useBarTipBelow, useChartPointer } from "../components/useChartPointer";
import type {
  RouteParams,
  ServiceHistoryBucket,
  ServiceRange,
  ServiceState,
} from "../dstatus-theme";
import { getDs, useDisplayedWindow, useResource } from "../sdk";
import { usePageReveal, type PageRevealMode } from "../utils/coldReveal";
import { setRouteRange } from "../utils/routeQuery";

interface ServiceStatusPageProps {
  query?: RouteParams["query"];
  serviceKey?: string;
  revealMode?: PageRevealMode;
}

// Tracks when detail was opened from the overview list so Back pops history & restores row focus.
let overviewReturnTarget: { key: string; fromOverview: boolean } | null = null;

function stateBadgeClass(state: ServiceState) {
  if (state === "operational") return "tone-good";
  if (state === "degraded") return "tone-warn";
  if (state === "outage") return "tone-bad";
  return "tone-muted";
}

function resolveBucketState(b: ServiceHistoryBucket): ServiceState {
  if (b.quality === "no-data") return "unknown";
  return b.state;
}

function bucketBarClass(state: ServiceState) {
  if (state === "operational") return "operational";
  if (state === "degraded") return "degraded";
  if (state === "outage") return "down";
  return "";
}

function UptimeLegend() {
  return (
    <div className="aura-svc-legend" aria-label="状态图例">
      <span className="aura-svc-legend-item">
        <span className="aura-svc-legend-dot operational" aria-hidden="true" />
        正常
      </span>
      <span className="aura-svc-legend-item">
        <span className="aura-svc-legend-dot degraded" aria-hidden="true" />
        波动
      </span>
      <span className="aura-svc-legend-item">
        <span className="aura-svc-legend-dot down" aria-hidden="true" />
        故障
      </span>
      <span className="aura-svc-legend-item">
        <span className="aura-svc-legend-dot" aria-hidden="true" />
        无数据
      </span>
    </div>
  );
}

function UptimeBarStrip({
  history: bars,
  ariaLabel,
  range,
  pending = false,
  compact = false,
  showLegend = false,
}: {
  history: ServiceHistoryBucket[];
  ariaLabel?: string;
  range?: ServiceRange;
  pending?: boolean;
  compact?: boolean;
  showLegend?: boolean;
}) {
  const fm = getDs().format;
  const wrapRef = useRef<HTMLDivElement>(null);
  const dataSig = `${bars.length}:${bars[0]?.startAt ?? 0}:${bars[bars.length - 1]?.startAt ?? 0}`;
  const { selected: hoverIdx, ref: barsRef, handlers } = useChartPointer(
    bars.length,
    "bucket",
    pending ? "pending" : dataSig,
  );

  // Crossfade in-place when range/granularity changes; keep interactive bar DOM mounted so keyboard focus never drops.
  const prevStripRef = useRef<{ range?: ServiceRange; bars: ServiceHistoryBucket[] } | null>(null);
  const [swapState, setSwapState] = useState<{ ghost: ServiceHistoryBucket[]; seq: number } | null>(null);
  const swapTimerRef = useRef<number | null>(null);
  const liveAnimRef = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const prev = prevStripRef.current;
    prevStripRef.current = { range, bars };
    if (
      !prev ||
      !range ||
      prev.range === range ||
      !prev.bars.length ||
      !bars.length ||
      reduceMotion()
    ) {
      return;
    }
    setSwapState((cur) => ({ ghost: prev.bars, seq: (cur?.seq ?? 0) + 1 }));
    liveAnimRef.current?.cancel();
    if (barsRef.current) {
      liveAnimRef.current = barsRef.current.animate(
        [
          { opacity: 0.18, transform: "scaleY(0.32)", transformOrigin: "center bottom" },
          { opacity: 1, transform: "scaleY(1)", transformOrigin: "center bottom" },
        ],
        { duration: 320, easing: "cubic-bezier(0.22, 1.12, 0.36, 1)" },
      );
    }
    if (swapTimerRef.current != null) window.clearTimeout(swapTimerRef.current);
    swapTimerRef.current = window.setTimeout(() => {
      swapTimerRef.current = null;
      setSwapState(null);
    }, 350);
  }, [range, bars, barsRef]);

  useEffect(() => {
    return () => {
      if (swapTimerRef.current != null) window.clearTimeout(swapTimerRef.current);
      liveAnimRef.current?.cancel();
    };
  }, []);

  const hovered = hoverIdx != null ? bars[hoverIdx] : null;
  const tipBelow = useBarTipBelow(wrapRef, hovered != null, false, hoverIdx);
  const hoveredState = hovered ? resolveBucketState(hovered) : "unknown";
  const pct = hoverIdx != null && bars.length > 0 ? ((hoverIdx + 0.5) / bars.length) * 100 : 0;

  if (!bars.length) return <div className="uptime-empty">暂无历史记录</div>;

  return (
    <div className={`uptime-history ${compact ? "is-compact" : ""}`} inert={pending}>
      <div ref={wrapRef} className="uptime-bars-wrap">
        {swapState && (
          <div
            key={`ghost-${swapState.seq}`}
            className="uptime-bars uptime-bars-ghost"
            aria-hidden="true"
            style={{ "--bucket-count": swapState.ghost.length } as CSSProperties}
          >
            {swapState.ghost.map((b, i) => {
              const st = resolveBucketState(b);
              return (
                <span
                  key={i}
                  className={`uptime-bar ${b.quality === "no-data" ? "" : bucketBarClass(st)}`}
                />
              );
            })}
          </div>
        )}
        <div
          key="live"
          ref={barsRef}
          className="uptime-bars"
          data-chart-hover-guard="true"
          role="group"
          aria-label={ariaLabel}
          style={{ "--bucket-count": bars.length } as CSSProperties}
          {...handlers}
        >
          {bars.map((b, i) => {
            const st = resolveBucketState(b);
            return (
              <span
                key={i}
                className={`uptime-bar ${b.quality === "no-data" ? "" : bucketBarClass(st)} ${hoverIdx === i ? "is-hovered" : ""}`}
              />
            );
          })}
        </div>
        {hovered && (
          <div
            role="status"
            className={`cw-bar-tip ${tipBelow ? "is-below" : ""}`}
            style={{ "--bucket-position": `${pct}%` } as CSSProperties}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <span className="tone-muted uptime-tip-dates">{fm.dateTimeRange(hovered.startAt, hovered.endAt).text}</span>
            {hovered.quality === "no-data" ? (
              <span>该时段暂无采样记录</span>
            ) : (
              <>
                <span className={stateBadgeClass(hoveredState)}>{fm.serviceState(hoveredState).text}</span>
                {hovered.availabilityPct != null && <span>可用率 {fm.percent(hovered.availabilityPct, 2).text}</span>}
                {hovered.latencyMs != null && (
                  <>
                    <span className="cw-bar-tip-sep">·</span>
                    <span className="tone-gold">{fm.latency(hovered.latencyMs).text}</span>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>
      {!compact && (
        <div className="uptime-axis">
          <span>{fm.dateTime(bars[0].startAt, range === "90d" ? "date" : "datetime").text}</span>
          <span>{fm.dateTime(bars[bars.length - 1].endAt, range === "90d" ? "date" : "datetime").text}</span>
        </div>
      )}
      {showLegend && (
        <div className="aura-svc-detail-legend">
          <UptimeLegend />
        </div>
      )}
    </div>
  );
}

function ServiceDetailView({
  serviceKey,
  name,
  range,
  revealMode = "off",
}: {
  serviceKey: string;
  name?: string;
  range: ServiceRange;
  revealMode?: PageRevealMode;
}) {
  const ds = getDs();
  const fm = ds.format;
  const coldClass = usePageReveal(true, revealMode);

  const store = useMemo(
    () => ds.serviceStatus.service(serviceKey).history(range),
    [ds, serviceKey, range],
  );
  const res = useResource(store);

  const result = res.availability === "ok" && res.data?.range === range && res.data.service.key === serviceKey ? res.data : null;
  const loading = !result && res.availability === "ok" && res.phase === "loading";
  const failedRange = !result && res.availability === "ok" && !loading && res.error != null;
  const detail = useDisplayedWindow(serviceKey, result, loading || failedRange);
  const displayedRange = detail?.range ?? range;
  const prevDisplayedRangeRef = useRef<ServiceRange>(displayedRange);
  const [rangeSwapSeq, setRangeSwapSeq] = useState(0);
  useLayoutEffect(() => {
    if (prevDisplayedRangeRef.current !== displayedRange) {
      prevDisplayedRangeRef.current = displayedRange;
      setRangeSwapSeq((s) => s + 1);
    }
  }, [displayedRange]);
  const rangeLabel = displayedRange === "24h" ? "近 24 小时" : displayedRange === "7d" ? "近 7 天" : "近 90 天";
  const hasLatency = detail?.latencySeries.latencyMs.some(Number.isFinite);
  const windowStatus = detail && (loading || failedRange)
    ? `${loading ? `正在加载 ${range}` : `${range} 读取失败`} · 显示 ${displayedRange}`
    : "";

  if (!detail && !loading) {
    const msg =
      res.availability !== "ok" && res.error?.code !== "NOT_FOUND"
        ? fm.availability(res.availability).text
        : res.error
          ? fm.error(res.error).text
          : "未找到该公开服务或暂无数据";
    return (
      <main className="aura-main">
        <div className="aura-panel" style={{ padding: 36, textAlign: "center" }}>
          <div style={{ fontWeight: 650 }}>{msg}</div>
          <div style={{ display: "inline-flex", gap: 10, marginTop: 14 }}>
            {res.availability === "ok" && res.error && (
              <button
                type="button"
                className="aura-pill-btn"
                onClick={() => void res.refresh()}
              >
                <RotateCcw size={12} />
                <span>重试</span>
              </button>
            )}
            <button
              type="button"
              className="aura-pill-btn is-active"
              onClick={() => ds.router.navigate(ds.router.href("service-status"))}
            >
              返回服务状态总览
            </button>
          </div>
        </div>
      </main>
    );
  }

  const svcState = detail?.service.state ?? "unknown";

  return (
    <main className={`aura-main aura-svc-detail-page ${coldClass}`.trim()} aria-busy={loading}>
      <ResourceNotice resource={res} label="服务历史" />

      <div className="aura-svc-back-row">
        <button
          type="button"
          className="aura-pill-btn cw-back-btn"
          onClick={() => {
            if (overviewReturnTarget?.fromOverview && overviewReturnTarget.key === serviceKey && window.history.length > 1) {
              window.history.back();
            } else {
              overviewReturnTarget = null;
              void ds.router.navigate(ds.router.href("service-status"));
            }
          }}
        >
          <ArrowLeft size={14} className="cw-back-ico" />
          <span>返回服务状态</span>
        </button>
      </div>

      <div className="aura-beam-shell">
        <section className="aura-page-head">
          <div className="aura-page-head-row">
            <div>
              <div className="aura-page-eyebrow aura-svc-window-status">
                <span aria-hidden={Boolean(windowStatus)}>SERVICE UPTIME · DETAIL</span>
                <span>
                  <span role="status">{windowStatus}</span>
                  {failedRange && res.error && (
                    <button
                      type="button"
                      className="aura-svc-retry"
                      onClick={() => void res.refresh()}
                      title={fm.error(res.error).text}
                    >
                      重试
                    </button>
                  )}
                </span>
              </div>
              <h1 className="aura-page-title">
                <span className={`aura-svc-orb ${bucketBarClass(svcState)}`} aria-hidden="true" />
                <span>{detail?.service.name ?? name ?? "服务状态"}</span>
              </h1>
              <div className="aura-page-desc">
                {detail?.service.description ? `${detail.service.description} · ` : "HTTP 服务可用性监控 · "}
                <span className={stateBadgeClass(svcState)}>
                  {detail ? fm.serviceStatus(detail.service, "label").text : "读取中…"}
                </span>
                {detail?.service.checkedAt != null && ` · 最近检测 ${fm.dateTime(detail.service.checkedAt, "datetime").text}`}
                {detail?.service.latencyMs != null && ` · 最近成功 ${fm.latency(detail.service.latencyMs).text}`}
                {detail?.service.avgLatency90d != null && ` · 90 天平均 ${fm.latency(detail.service.avgLatency90d).text}`}
              </div>
            </div>

            <SlidingPillGroup activeKey={range}>
              {(["24h", "7d", "90d"] as ServiceRange[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`aura-pill-btn ${range === r ? "is-active" : ""}`}
                  aria-pressed={range === r}
                  onClick={() => setRouteRange(r)}
                >
                  {r === "24h" ? "24 小时" : r === "7d" ? "7 天" : "90 天"}
                </button>
              ))}
            </SlidingPillGroup>
          </div>

          <div className="aura-svc-kpi-3">
            <div className="aura-svc-kpi-cell">
              <div className="aura-svc-kpi-k">{rangeLabel}可用率</div>
              <div
                key={`kpi-avail-${rangeSwapSeq}`}
                className={`aura-svc-kpi-v tone-good ${rangeSwapSeq > 0 ? "cw-kpi-pop" : ""}`}
              >
                <MetricValue
                  value={detail?.summary.availabilityPct}
                  format={(v) => `${Math.max(0, Math.min(100, v)).toFixed(2)}%`}
                />
              </div>
            </div>
            <div className="aura-svc-kpi-cell">
              <div className="aura-svc-kpi-k">平均响应</div>
              <div
                key={`kpi-lat-${rangeSwapSeq}`}
                className={`aura-svc-kpi-v ${rangeSwapSeq > 0 ? "cw-kpi-pop is-delay-1" : ""}`}
              >
                <MetricValue
                  value={detail?.summary.latencyMs}
                  format={(v) => fm.latency(Math.max(0, v)).text}
                />
              </div>
            </div>
            <div className="aura-svc-kpi-cell">
              <div className="aura-svc-kpi-k">故障次数</div>
              <div
                key={`kpi-inc-${rangeSwapSeq}`}
                className={`aura-svc-kpi-v ${rangeSwapSeq > 0 ? "cw-kpi-pop is-delay-2" : ""}`}
              >
                <MetricValue
                  value={detail?.summary.incidentCount}
                  format={(v) => `${Math.max(0, Math.round(v))} 次`}
                />
              </div>
            </div>
          </div>

          {detail ? (
            <div className="uptime-ready-reveal">
              <UptimeBarStrip
                history={detail.history}
                range={displayedRange}
                pending={loading}
                showLegend
                ariaLabel="服务历史健康条"
              />
            </div>
          ) : (
            <div className="uptime-history" role="status" aria-label="正在加载服务历史">
              <div className="cw-skel-panel uptime-loading-bar" />
              <div className="uptime-axis" aria-hidden="true">
                <span>&nbsp;</span>
                <span>&nbsp;</span>
              </div>
              <div className="aura-svc-detail-legend" aria-hidden="true">
                <UptimeLegend />
              </div>
            </div>
          )}
        </section>
      </div>

      <section
        className="aura-panel cw-panel-sheen-host"
        inert={loading && !!detail}
      >
        {rangeSwapSeq > 0 && (
          <span key={`sheen-${rangeSwapSeq}`} className="cw-panel-sheen-line" aria-hidden="true" />
        )}
        <div className="aura-panel-head">
          <div className="aura-panel-title">
            平均响应时间 (<span key={displayedRange} className="cw-val-flip">{displayedRange}</span>)
          </div>
          <span className="tone-muted" style={{ fontSize: 11.5 }}>只统计成功完成的探测</span>
        </div>
        <FluidHeightBox
          morphKey={displayedRange}
          pending={loading && !detail}
          placeholderHeight={193}
        >
          {hasLatency && detail ? (
            <InteractiveChart
              revealOnMount
              selectionKey={displayedRange}
              series={[{ label: "响应延迟", color: "#f0b35a", data: detail.latencySeries.latencyMs }]}
              timestamps={detail.latencySeries.t}
              viewWidth={760}
              height={140}
              minScale={50}
              peakLabel="峰值"
              formatVal={(v) => fm.latency(Math.max(0, v)).text}
              yExponent={0.6}
            />
          ) : !detail && loading ? (
            <div className="uptime-empty">正在加载响应时间…</div>
          ) : (
            <div className="uptime-empty">该时段暂无成功探测样本</div>
          )}
        </FluidHeightBox>
      </section>

      <section className="aura-panel">
        <div className="aura-panel-head">
          <div className="aura-panel-title">事件历史</div>
          <span className="tone-muted" style={{ fontSize: 11.5 }}>
            {windowStatus
              ? windowStatus
              : detail && detail.briefIncidentCount > 0
                ? `已合并 ${detail.briefIncidentCount} 次短暂波动 (<5m)`
                : "持续 5 分钟以上的故障"}
          </span>
        </div>
        <FluidHeightBox
          morphKey={detail ? `${displayedRange}:${detail.notableIncidents.length}:${detail.briefIncidentCount}` : loading ? "loading" : "empty"}
          pending={loading && !detail}
        >
          {!detail ? (
            <div className="aura-svc-empty-incidents" role="status">
              {loading ? (
                "正在加载事件历史…"
              ) : res.availability !== "ok" ? (
                fm.availability(res.availability).text
              ) : res.error ? (
                <>
                  <span>{fm.error(res.error).text}</span>
                  <button
                    type="button"
                    className="aura-svc-retry"
                    onClick={() => void res.refresh()}
                  >
                    重试
                  </button>
                </>
              ) : (
                "暂无事件历史数据"
              )}
            </div>
          ) : detail.notableIncidents.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {detail.notableIncidents.map((inc, idx) => (
                <div key={`${inc.startedAt}-${idx}`} className="aura-kv-item">
                  <div style={{ fontWeight: 650, fontSize: 13 }}>
                    {fm.serviceIncident(inc, "short").text}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 3 }}>
                    {fm.serviceIncident(inc, "span").text} · {fm.serviceIncident(inc, "message").text}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="aura-svc-empty-incidents">
              {detail.summary.availabilityPct == null && !detail.summary.representative
                ? `${rangeLabel}暂无可靠的服务监测数据`
                : `${rangeLabel}内没有持续 5 分钟以上的故障`}
            </div>
          )}
        </FluidHeightBox>
      </section>
    </main>
  );
}

export function ServiceStatusPage({ serviceKey, query, revealMode = "off" }: ServiceStatusPageProps) {
  const ds = getDs();
  const fm = ds.format;
  const ovRes = useResource(ds.serviceStatus.overview);
  const ov = ovRes.availability === "ok" ? ovRes.data : null;
  const coldClass = usePageReveal(Boolean(!serviceKey && ov), revealMode);

  useEffect(() => {
    if (serviceKey || !ov?.services.length || !overviewReturnTarget?.key) return;
    const targetKey = overviewReturnTarget.key;
    overviewReturnTarget = null;
    const link = document.querySelector<HTMLAnchorElement>(
      `[data-svc-link="${CSS.escape(targetKey)}"]`,
    );
    link?.focus({ preventScroll: true });
  }, [serviceKey, ov?.services.length]);

  if (serviceKey) {
    return (
      <ServiceDetailView
        key={serviceKey}
        serviceKey={serviceKey}
        range={query?.range === "24h" || query?.range === "90d" ? query.range : "7d"}
        name={ov?.services.find((s) => s.key === serviceKey)?.name}
        revealMode={revealMode}
      />
    );
  }

  if (ovRes.phase === "loading" && ovRes.availability === "ok" && !ovRes.error && !ov) {
    return (
      <main className="aura-main">
        <div className="aura-beam-shell">
          <div className="cw-skel-panel" style={{ height: 260 }} />
        </div>
        <div className="cw-skel-panel" style={{ height: 112 }} />
      </main>
    );
  }

  if (ovRes.availability !== "ok") {
    return (
      <main className="aura-main">
        <div className="aura-empty">{fm.availability(ovRes.availability).text}</div>
      </main>
    );
  }
  if (ovRes.error && !ov) {
    return (
      <main className="aura-main">
        <div className="aura-empty">
          <div>{fm.error(ovRes.error).text}</div>
          <button
            type="button"
            className="aura-pill-btn is-active"
            style={{ marginTop: 12 }}
            onClick={() => void ovRes.refresh()}
          >
            <RotateCcw size={12} />
            <span>重新加载</span>
          </button>
        </div>
      </main>
    );
  }
  if (!ov) {
    return (
      <main className="aura-main">
        <div className="aura-empty">暂无公开服务监控数据</div>
      </main>
    );
  }

  return (
    <main className={`aura-main ${coldClass}`.trim()}>
      <ResourceNotice resource={ovRes} label="服务总览" />
      <div className="aura-beam-shell">
        <section className="aura-svc-board">
          <div className="aura-svc-board-head">
            <div className="aura-svc-board-title-wrap">
              <div className="aura-page-eyebrow">SERVICE STATUS · AVAILABILITY</div>
              <h1 className="aura-page-title">
                <span className={`aura-svc-orb ${bucketBarClass(ov.state)}`} aria-hidden="true" />
                <span>{fm.serviceOverall(ov, "title").text}</span>
              </h1>
              <div className="aura-page-desc">
                {ov.serviceCount} 项公开服务 · {fm.serviceOverall(ov, "message").text}{ov.intervalSec ? ` · 每 ${fm.duration(ov.intervalSec).text} 检查一次` : ""}
              </div>
            </div>

            <div className="aura-svc-overall-pct">
              <div className={`aura-svc-overall-val ${stateBadgeClass(ov.state)}`}>
                <MetricValue
                  value={ov.availabilityPct}
                  format={(v) => `${Math.max(0, Math.min(100, v)).toFixed(2)}%`}
                />
              </div>
              <div className="aura-svc-overall-lbl">
                过去 90 天可用率 · {ov.operationalCount}/{ov.serviceCount} 正常
              </div>
            </div>
          </div>

          {ov.currentIncident && (
            <div className="aura-svc-incident-banner" role="alert">
              <AlertTriangle size={15} className="tone-bad" />
              <div className="aura-svc-incident-body">
                <strong>{fm.serviceIncident(ov.currentIncident, "title").text}</strong>
                <span>
                  {fm.serviceIncident(ov.currentIncident, "span").text} ·{" "}
                  {fm.serviceIncident(ov.currentIncident, "message").text}
                </span>
              </div>
            </div>
          )}

          {ov.services.length === 0 ? (
            <div className="aura-svc-empty-incidents">站长尚未添加公开 HTTP 服务监测项</div>
          ) : (
            <div className="aura-svc-rows">
              {ov.services.map((svc, idx) => (
                <article
                  key={svc.key}
                  className="aura-svc-row"
                  style={{ "--row-i": Math.min(idx, 8) } as CSSProperties}
                >
                  <a
                    className="aura-svc-row-link aura-svc-row-info"
                    data-svc-link={svc.key}
                    href={ds.router.href("service-status", { key: svc.key })}
                    aria-label={`${svc.name} · ${svc.availabilityPct != null ? `${Math.max(0, Math.min(100, svc.availabilityPct)).toFixed(2)}%` : ""}`}
                    onClick={(event) => {
                      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      overviewReturnTarget = { key: svc.key, fromOverview: true };
                      void ds.router.navigate(ds.router.href("service-status", { key: svc.key }));
                    }}
                  >
                    <div className="aura-svc-row-name">
                      <span className={`aura-svc-dot ${bucketBarClass(svc.state)}`} aria-hidden="true" />
                      <span>{svc.name}</span>
                    </div>
                    <div className="aura-svc-row-desc">
                      {svc.description || (svc.latencyMs != null ? `最近响应 ${fm.latency(svc.latencyMs).text}` : "HTTP 服务可用性监控")}
                    </div>
                  </a>

                  <div className="aura-svc-row-strip">
                    <UptimeBarStrip
                      history={svc.history}
                      compact
                      ariaLabel={`${svc.name} 服务历史健康条`}
                    />
                  </div>

                  <div className="aura-svc-row-pct" aria-hidden="true">
                    <span className="aura-svc-row-pct-val">
                      <MetricValue
                        value={svc.availabilityPct}
                        format={(v) => `${Math.max(0, Math.min(100, v)).toFixed(2)}%`}
                      />
                    </span>
                    <ChevronRight size={14} className="aura-svc-chev" />
                  </div>
                </article>
              ))}
            </div>
          )}

          {ov.services.length > 0 && (
            <div className="aura-svc-board-foot">
              <UptimeLegend />
              <div className="aura-svc-board-axis">
                <span>90 天前</span>
                <span>今天</span>
              </div>
            </div>
          )}
        </section>
      </div>

      <section className="aura-panel">
        <div className="aura-panel-head">
          <div className="aura-panel-title">
            最近事件{ov.recentIncidentTotal > 0 ? ` (${ov.recentIncidentTotal})` : ""}
          </div>
          <span className="tone-muted" style={{ fontSize: 11.5 }}>
            过去 30 天持续 5 分钟以上的故障
          </span>
        </div>
        {ov.recentIncidents.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {ov.recentIncidents.map((inc, idx) => (
              <div key={`${inc.serviceKey}-${inc.startedAt}-${idx}`} className="aura-kv-item">
                <div style={{ fontWeight: 650, fontSize: 13 }}>
                  {fm.serviceIncident(inc, "title").text}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                  {fm.serviceIncident(inc, "span").text}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="aura-svc-empty-incidents">
            过去 30 天没有持续 5 分钟以上的故障
          </div>
        )}
      </section>
    </main>
  );
}
