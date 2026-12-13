import { Activity, AlertTriangle, ArrowLeft, CheckCircle2, ChevronRight, RotateCcw } from "lucide-react";
import { useMemo, type CSSProperties } from "react";
import { ResourceNotice } from "../components/ResourceNotice";
import { FluidHeightBox } from "../components/FluidHeightBox";
import { InteractiveChart } from "../components/InteractiveChart";
import { SlidingPillGroup } from "../components/SlidingPillGroup";
import { MetricValue } from "../components/SmoothTelemetry";
import { useChartPointer } from "../components/useChartPointer";
import { useRangeLift } from "../components/useRangeLift";
import type {
  RouteParams,
  ServiceHistoryBucket,
  ServiceRange,
  ServiceState,
} from "../dstatus-theme";
import { getDs, useDisplayedWindow, useResource } from "../sdk";
import { setRouteRange } from "../utils/routeQuery";

interface ServiceStatusPageProps {
  query?: RouteParams["query"];
  serviceKey?: string;
}

function stateBadgeClass(state: ServiceState) {
  if (state === "operational") return "tone-good";
  if (state === "degraded") return "tone-warn";
  if (state === "outage") return "tone-bad";
  return "tone-muted";
}

function bucketBarClass(state: ServiceState) {
  if (state === "operational") return "operational";
  if (state === "degraded") return "degraded";
  if (state === "outage") return "down";
  return "";
}

function UptimeBarStrip({
  history: bars,
  ariaLabel,
  range,
  pending = false,
}: {
  history: ServiceHistoryBucket[];
  ariaLabel?: string;
  range?: ServiceRange;
  pending?: boolean;
}) {
  const fm = getDs().format;
  const dataSig = `${bars.length}:${bars[0]?.startAt ?? 0}:${bars[bars.length - 1]?.startAt ?? 0}`;
  const { selected: hoverIdx, ref: barsRef, handlers } = useChartPointer(bars.length, "bucket", pending ? "pending" : dataSig);
  useRangeLift(barsRef, bars.length ? range : undefined);

  const hovered = hoverIdx != null ? bars[hoverIdx] : null;
  const pct = hoverIdx != null && bars.length > 0 ? ((hoverIdx + 0.5) / bars.length) * 100 : 0;

  if (!bars.length) return <div className="uptime-empty">暂无历史记录</div>;

  const sampledBuckets = bars.filter((bucket) => bucket.quality !== "no-data").length;
  const hasMissingSamples = sampledBuckets < bars.length;
  const historyUnit = range === "24h" || range === "7d" ? "小时" : "天";

  return (
    <div className="uptime-history" inert={pending}>
      <div className="uptime-bars-wrap">
        <div
          ref={barsRef}
          className="uptime-bars"
          role="group"
          aria-label={ariaLabel}
          style={{ "--bucket-count": bars.length } as CSSProperties}
          {...handlers}
        >
          {bars.map((b, i) => (
            <span
              key={i}
              className={`uptime-bar ${b.quality === "no-data" ? "" : bucketBarClass(b.state)} ${hoverIdx === i ? "is-hovered" : ""}`}
            />
          ))}
        </div>
        {hovered && (
          <div
            role="status"
            className="cw-bar-tip"
            style={{ "--bucket-position": `${pct}%` } as CSSProperties}
          >
            <span className="tone-muted uptime-tip-dates">{fm.dateTimeRange(hovered.startAt, hovered.endAt).text}</span>
            {hovered.quality === "no-data" ? (
              <span>该时段暂无采样记录</span>
            ) : (
              <>
                <span className={stateBadgeClass(hovered.state)}>{fm.serviceState(hovered.state).text}</span>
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
      <div className="uptime-axis">
        <span>{fm.dateTime(bars[0].startAt, "datetime").text}</span>
        <span>{fm.dateTime(bars[bars.length - 1].endAt, "datetime").text}</span>
      </div>
      {(range || hasMissingSamples) && (
        <div className="uptime-coverage-note">
          {hasMissingSamples ? `有采样记录 ${sampledBuckets}/${bars.length} ${historyUnit}` : null}
        </div>
      )}
    </div>
  );
}

function ServiceDetailView({ serviceKey, name, range }: { serviceKey: string; name?: string; range: ServiceRange }) {
  const ds = getDs();
  const fm = ds.format;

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
  const hasLatency = detail?.latencySeries.latencyMs.some(Number.isFinite);
  const windowStatus = detail && (loading || failedRange)
    ? `${loading ? `正在加载 ${range}` : `${range} 读取失败`} · 显示 ${displayedRange}`
    : "";

  if (!detail && !loading) {
    const msg =
      res.availability !== "ok"
        ? fm.availability(res.availability).text
        : res.error
          ? fm.error(res.error).text
          : "未找到该公开服务或暂无数据";
    return (
      <main className="aura-main">
        <div className="aura-panel" style={{ padding: 36, textAlign: "center" }}>
          <div style={{ fontWeight: 650 }}>{msg}</div>
          <div style={{ display: "inline-flex", gap: 10, marginTop: 14 }}>
            {res.error && (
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

  return (
    <main className="aura-main" aria-busy={loading}>
      <ResourceNotice resource={res} label="服务历史" />
      <div className="aura-beam-shell">
        <section className="aura-page-head">
          <div className="aura-page-head-row">
            <button
              type="button"
              className="aura-pill-btn cw-back-btn"
              onClick={() => ds.router.navigate(ds.router.href("service-status"))}
            >
              <ArrowLeft size={14} className="cw-back-ico" />
              <span>返回总览</span>
            </button>

            <SlidingPillGroup activeKey={range}>
              {(["24h", "7d", "90d"] as ServiceRange[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`aura-pill-btn ${range === r ? "is-active" : ""}`}
                  aria-pressed={range === r}
                  onClick={() => setRouteRange(r)}
                >
                  {r}
                </button>
              ))}
            </SlidingPillGroup>
          </div>

          <div>
            <div className="aura-page-eyebrow aura-svc-window-status">
              <span aria-hidden={Boolean(windowStatus)}>SERVICE UPTIME · DETAIL</span>
              <span>
                <span role="status">{windowStatus}</span>
                {failedRange && res.error && (
                  <button type="button" className="aura-svc-retry" onClick={() => void res.refresh()}
                    title={fm.error(res.error).text}>
                    重试
                  </button>
                )}
              </span>
            </div>
            <h1 className="aura-page-title">{detail?.service.name ?? name ?? "服务状态"}</h1>
          </div>

          <div className="aura-kv-grid aura-kv-grid-2 aura-svc-detail-metrics">
            <div className="aura-kv-item">
              <div className="aura-kv-k">当前状态</div>
              <div className={`aura-kv-v ${stateBadgeClass(detail?.service.state ?? "unknown")}`}>
                {detail ? fm.serviceStatus(detail.service, "label").text : "—"}
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">已观测可用率 ({displayedRange})</div>
              <div className="aura-kv-v">
                <MetricValue
                  value={detail?.summary.availabilityPct}
                  format={(v) => `${Math.max(0, Math.min(100, v)).toFixed(2)}%`}
                />
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">平均响应延迟</div>
              <div className="aura-kv-v">
                <MetricValue
                  value={detail?.summary.latencyMs}
                  format={(v) => fm.latency(Math.max(0, v)).text}
                />
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">故障次数</div>
              <div className="aura-kv-v">
                <MetricValue
                  value={detail?.summary.incidentCount}
                  format={(v) => String(Math.max(0, Math.round(v)))}
                />
              </div>
            </div>
          </div>

          {detail ? (
            <UptimeBarStrip history={detail.history} range={displayedRange} pending={loading} ariaLabel="服务历史健康条" />
          ) : (
            <div className="cw-skel-panel uptime-loading" role="status" aria-label="正在加载服务历史" />
          )}
        </section>
      </div>

      <section className="aura-panel" inert={loading && !!detail}>
        <div className="aura-panel-head">
          <div className="aura-panel-title">响应延迟曲线 ({displayedRange})</div>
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
          ) : (
            <div className="uptime-empty">该时段暂无成功探测样本</div>
          )}
        </FluidHeightBox>
      </section>

      <FluidHeightBox
        morphKey={detail ? `${displayedRange}:${detail.notableIncidents.length}:${detail.briefIncidentCount}` : "loading"}
      >
        {detail && (detail.notableIncidents.length > 0 || detail.briefIncidentCount > 0) && (
          <section className="aura-panel cw-foot-swap">
            <div className="aura-panel-head">
              <div className="aura-panel-title">近期故障事件</div>
              {detail.briefIncidentCount > 0 && (
                <span className="tone-muted" style={{ fontSize: 11.5, fontFamily: "var(--font-mono)" }}>
                  已合并 {detail.briefIncidentCount} 次短暂波动 (&lt;5m)
                </span>
              )}
            </div>
            {detail.notableIncidents.length > 0 ? (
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
              <div className="tone-muted" style={{ fontSize: 12.5 }}>
                区间内无持续超过 5 分钟的主要中断事件
              </div>
            )}
          </section>
        )}
      </FluidHeightBox>
    </main>
  );
}

export function ServiceStatusPage({ serviceKey, query }: ServiceStatusPageProps) {
  const ds = getDs();
  const fm = ds.format;
  const ovRes = useResource(ds.serviceStatus.overview);
  const ov = ovRes.availability === "ok" ? ovRes.data : null;

  if (serviceKey) {
    return (
      <ServiceDetailView
        key={serviceKey}
        serviceKey={serviceKey}
        range={query?.range === "24h" || query?.range === "90d" ? query.range : "7d"}
        name={ov?.services.find((s) => s.key === serviceKey)?.name}
      />
    );
  }

  if (ovRes.phase === "loading" && ovRes.availability === "ok" && !ovRes.error && !ov) {
    return (
      <main className="aura-main">
        <div className="aura-beam-shell">
          <div className="cw-skel-panel" style={{ height: 176 }} />
        </div>
        <div className="cw-skel-panel" style={{ height: 148 }} />
        <div className="cw-skel-panel" style={{ height: 148 }} />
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
    <main className="aura-main">
      <ResourceNotice resource={ovRes} label="服务总览" />
      <div className="aura-beam-shell">
        <section className="aura-page-head">
          <div className="aura-page-head-row">
            <div>
              <div className="aura-page-eyebrow">SERVICE STATUS · AVAILABILITY</div>
              <h1 className="aura-page-title">
                {ov.state === "operational" ? (
                  <CheckCircle2 size={20} className="tone-good" />
                ) : (
                  <AlertTriangle size={20} className="tone-warn" />
                )}
                <span>{fm.serviceOverall(ov, "title").text}</span>
              </h1>
              <div className="aura-page-desc">{fm.serviceOverall(ov, "message").text}</div>
            </div>

            <div className="aura-svc-stats">
              <div>
                <div className="aura-svc-stat-k">正常服务</div>
                <div className="aura-svc-stat-v">
                  <MetricValue
                    value={ov.operationalCount}
                    format={(v) => String(Math.max(0, Math.round(v)))}
                  />{" "}
                  / {ov.serviceCount}
                </div>
              </div>
              <div>
                <div className="aura-svc-stat-k">90 天已观测可用率</div>
                <div className="aura-svc-stat-v tone-good">
                  <MetricValue
                    value={ov.availabilityPct}
                    format={(v) => `${Math.max(0, Math.min(100, v)).toFixed(2)}%`}
                  />
                </div>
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
        </section>
      </div>

      {ov.services.length === 0 ? (
        <div className="aura-empty">站长尚未添加公开 HTTP 服务监测项</div>
      ) : (
        <div className="aura-svc-list">
          {ov.services.map((svc) => (
            <article
              key={svc.key}
              className="aura-svc-card"
            >
              <a
                className="aura-page-head-row aura-svc-link"
                href={ds.router.href("service-status", { key: svc.key })}
                aria-label={svc.name}
                onClick={(event) => {
                  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  void ds.router.navigate(ds.router.href("service-status", { key: svc.key }));
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: 15,
                      fontWeight: 700,
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <Activity size={15} className="tone-gold" />
                    <span>{svc.name}</span>
                  </div>
                  {svc.description && (
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
                      {svc.description}
                    </div>
                  )}
                </div>

                <div className="aura-svc-link-meta">
                  <span className={stateBadgeClass(svc.state)} style={{ fontWeight: 700, fontSize: 12 }}>
                    {fm.serviceStatus(svc, "label").text}
                  </span>
                  <span style={{ fontSize: 12.5, fontWeight: 650 }}>
                    <MetricValue
                      value={svc.availabilityPct}
                      format={(v) => `${Math.max(0, Math.min(100, v)).toFixed(2)}%`}
                    />
                  </span>
                  <ChevronRight size={14} className="aura-svc-chev" aria-hidden="true" />
                </div>
              </a>

              <UptimeBarStrip history={svc.history} ariaLabel={`${svc.name} 服务历史健康条`} />
            </article>
          ))}
        </div>
      )}

      {ov.recentIncidents.length > 0 && (
        <section className="aura-panel">
          <div className="aura-panel-head">
            <div className="aura-panel-title">近 30 天事件记录 ({ov.recentIncidentTotal})</div>
          </div>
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
        </section>
      )}
    </main>
  );
}
