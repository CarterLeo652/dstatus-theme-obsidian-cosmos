import { Activity, AlertTriangle, ArrowLeft, CheckCircle2, ChevronRight, RotateCcw } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { FluidHeightBox } from "../components/FluidHeightBox";
import { InteractiveChart } from "../components/InteractiveChart";
import { SlidingPillGroup } from "../components/SlidingPillGroup";
import { SmoothValue } from "../components/SmoothTelemetry";
import type {
  ServiceHistoryBucket,
  ServiceRange,
  ServiceState,
  ServiceStatusDetail,
  ServiceStatusOverview,
} from "../dstatus-theme";
import { getDs, useResource } from "../sdk";

// Module-level stale-while-revalidate caches so switching to Service Status never flashes a skeleton or shifts layout
let cachedServiceOverview: ServiceStatusOverview | null = null;
const cachedServiceDetails = new Map<string, ServiceStatusDetail>();

interface ServiceStatusPageProps {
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

function formatBucketStamp(b: ServiceHistoryBucket, range?: ServiceRange): string {
  const d = new Date(b.startAt * 1000);
  if (Number.isNaN(d.getTime())) return "";
  if (range === "24h") {
    return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:00`;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function UptimeBarStrip({
  history,
  range,
  ariaLabel,
}: {
  history: ServiceHistoryBucket[];
  range: ServiceRange;
  ariaLabel?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const barsRef = useRef<HTMLDivElement | null>(null);
  const bars = history.slice(-90);
  const dataSig = `${bars.length}:${bars[0]?.startAt ?? 0}:${bars[bars.length - 1]?.startAt ?? 0}`;
  const prevSigRef = useRef<string>(dataSig);

  // Trigger a crisp left-to-right wave cascade the exact moment new range bars arrive
  useLayoutEffect(() => {
    const wrap = barsRef.current;
    const prev = prevSigRef.current;
    prevSigRef.current = dataSig;
    if (!wrap || prev === dataSig) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const items = Array.from(wrap.children) as HTMLElement[];
    const n = items.length;
    const spreadMs = Math.min(200, n * 6);
    for (let i = 0; i < n; i++) {
      const delay = n > 1 ? (i / (n - 1)) * spreadMs : 0;
      items[i].animate(
        [
          { opacity: 0.14, transform: "scaleY(0.18)", transformOrigin: "center bottom" },
          { opacity: 1, transform: "scaleY(1)", transformOrigin: "center bottom" },
        ],
        {
          duration: 380,
          delay,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "backwards",
        },
      );
    }
  }, [dataSig]);

  const hovered = hoverIdx != null ? bars[hoverIdx] : null;
  const pct = hoverIdx != null && bars.length > 0 ? ((hoverIdx + 0.5) / bars.length) * 100 : 0;
  const alignCls = pct > 76 ? "is-right" : pct < 24 ? "is-left" : "";

  return (
    <div
      className="uptime-bars-wrap"
      onPointerLeave={() => setHoverIdx(null)}
    >
      <div ref={barsRef} className="uptime-bars" aria-label={ariaLabel}>
        {bars.map((b, i) => (
          <span
            key={i}
            className={`uptime-bar ${bucketBarClass(b.state)} ${hoverIdx === i ? "is-hovered" : ""}`}
            onPointerEnter={() => setHoverIdx(i)}
          />
        ))}
      </div>
      {hovered && (
        <div
          className={`cw-bar-tip ${alignCls}`}
          style={
            alignCls === "is-right"
              ? { right: `${Math.max(0, 100 - pct).toFixed(2)}%` }
              : { left: `${pct.toFixed(2)}%` }
          }
        >
          <span className="tone-muted">{formatBucketStamp(hovered, range)}</span>
          <span className="cw-bar-tip-sep">·</span>
          <span className={stateBadgeClass(hovered.state)}>
            {hovered.availabilityPct != null
              ? `可用率 ${hovered.availabilityPct.toFixed(2)}%`
              : "暂无采样"}
          </span>
          {hovered.latencyMs != null && (
            <>
              <span className="cw-bar-tip-sep">·</span>
              <span className="tone-gold">{Math.round(hovered.latencyMs)} ms</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function rangeStartLabel(range: ServiceRange, mobile: boolean): string {
  if (range === "24h") return mobile ? "近 12 小时" : "24 小时前";
  if (range === "7d") return mobile ? "近 4 天" : "7 天前";
  return mobile ? "近 45 天" : "90 天前";
}

function ServiceDetailView({ serviceKey }: { serviceKey: string }) {
  const ds = getDs();
  const fm = ds.format;
  const [range, setRange] = useState<ServiceRange>("7d");
  const mainRef = useRef<HTMLElement | null>(null);

  const store = useMemo(
    () => ds.serviceStatus.service(serviceKey).history(range),
    [ds, serviceKey, range],
  );
  const res = useResource(store);

  const lastDetailRef = useRef<{ key: string; data: ServiceStatusDetail | null }>({
    key: serviceKey,
    data: cachedServiceDetails.get(serviceKey) ?? null,
  });
  if (lastDetailRef.current.key !== serviceKey) {
    lastDetailRef.current = { key: serviceKey, data: cachedServiceDetails.get(serviceKey) ?? null };
  }
  if (res.availability === "ok" && res.data) {
    lastDetailRef.current = { key: serviceKey, data: res.data };
    cachedServiceDetails.set(serviceKey, res.data);
  }
  const detail =
    res.data ?? (res.phase === "loading" && res.availability === "ok" ? lastDetailRef.current.data : null);

  if (res.phase === "loading" && !detail) {
    return (
      <main className="aura-main">
        <div className="aura-beam-shell">
          <div className="cw-skel-panel" style={{ height: 220 }} />
        </div>
        <div className="cw-skel-panel" style={{ height: 180 }} />
      </main>
    );
  }

  if (!detail) {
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
    <main ref={mainRef} className="aura-main">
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
                  onClick={() => setRange(r)}
                >
                  {r}
                </button>
              ))}
            </SlidingPillGroup>
          </div>

          <div>
            <div className="aura-page-eyebrow">SERVICE UPTIME · DETAIL</div>
            <h1 className="aura-page-title">{detail.service.name}</h1>
          </div>

          <div className="aura-kv-grid aura-kv-grid-2">
            <div className="aura-kv-item">
              <div className="aura-kv-k">当前状态</div>
              <div className={`aura-kv-v ${stateBadgeClass(detail.service.state)}`}>
                {fm.serviceState(detail.service.state).text}
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">区间可用率 ({range})</div>
              <div className="aura-kv-v">
                <SmoothValue
                  value={detail.summary.availabilityPct}
                  format={(v) => `${Math.max(0, Math.min(100, v)).toFixed(2)}%`}
                  epsilon={0.004}
                  resetKey={serviceKey}
                />
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">平均响应延迟</div>
              <div className="aura-kv-v">
                <SmoothValue
                  value={detail.summary.latencyMs}
                  format={(v) => fm.latency(Math.max(0, v)).text}
                  epsilon={0.08}
                  resetKey={serviceKey}
                />
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">故障次数</div>
              <div className="aura-kv-v">
                <SmoothValue
                  value={detail.summary.incidentCount}
                  format={(v) => String(Math.max(0, Math.round(v)))}
                  epsilon={0.08}
                  resetKey={serviceKey}
                />
              </div>
            </div>
          </div>

          <div>
            <UptimeBarStrip history={detail.history} range={range} ariaLabel="服务历史健康条" />
            <div className="uptime-axis">
              <span className="uptime-axis-desk">{rangeStartLabel(range, false)}</span>
              <span className="uptime-axis-mob">{rangeStartLabel(range, true)}</span>
              <span>今日</span>
            </div>
          </div>
        </section>
      </div>

      <section className="aura-panel">
        <div className="aura-panel-head">
          <div className="aura-panel-title">响应延迟曲线 ({range})</div>
        </div>
        <div>
          <InteractiveChart
            series={[{ label: "响应延迟", color: "#f0b35a", data: detail.latencySeries.latencyMs }]}
            timestamps={detail.latencySeries.t}
            viewWidth={760}
            height={140}
            minScale={50}
            peakLabel="峰值"
            formatVal={(v) => fm.latency(Math.max(0, v)).text}
            yExponent={0.6}
          />
        </div>
      </section>

      <FluidHeightBox
        morphKey={`${range}:${detail.notableIncidents.length}:${detail.briefIncidentCount}`}
      >
        {(detail.notableIncidents.length > 0 || detail.briefIncidentCount > 0) && (
          <section className="aura-panel">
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

export function ServiceStatusPage({ serviceKey }: ServiceStatusPageProps) {
  const ds = getDs();
  const fm = ds.format;
  const ovRes = useResource(ds.serviceStatus.overview);
  if (ovRes.availability === "ok" && ovRes.data) {
    cachedServiceOverview = ovRes.data;
  }
  const ov =
    ovRes.data ?? (ovRes.phase === "loading" && ovRes.availability === "ok" ? cachedServiceOverview : null);

  if (serviceKey) {
    return <ServiceDetailView serviceKey={serviceKey} />;
  }

  if (ovRes.phase === "loading" && !ov) {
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
                  <SmoothValue
                    value={ov.operationalCount}
                    format={(v) => String(Math.max(0, Math.round(v)))}
                    epsilon={0.08}
                  />{" "}
                  / {ov.serviceCount}
                </div>
              </div>
              <div>
                <div className="aura-svc-stat-k">90 天可用率</div>
                <div className="aura-svc-stat-v tone-good">
                  <SmoothValue
                    value={ov.availabilityPct}
                    format={(v) => `${Math.max(0, Math.min(100, v)).toFixed(2)}%`}
                    epsilon={0.004}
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
              onClick={() => ds.router.navigate(ds.router.href("service-status", { key: svc.key }))}
            >
              <div className="aura-page-head-row">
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

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  <span className={stateBadgeClass(svc.state)} style={{ fontWeight: 700, fontSize: 12 }}>
                    {fm.serviceStatus(svc, "label").text}
                  </span>
                  <span style={{ fontSize: 12.5, fontWeight: 650 }}>
                    <SmoothValue
                      value={svc.availabilityPct}
                      format={(v) => `${Math.max(0, Math.min(100, v)).toFixed(2)}%`}
                      epsilon={0.004}
                    />
                  </span>
                  <ChevronRight size={14} className="aura-svc-chev" aria-hidden="true" />
                </div>
              </div>

              <UptimeBarStrip history={svc.history} range="90d" ariaLabel="服务历史健康条" />
              <div className="uptime-axis">
                <span className="uptime-axis-desk">90 天前</span>
                <span className="uptime-axis-mob">近 45 天</span>
                <span>今日</span>
              </div>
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
                  {inc.serviceName} · {fm.serviceIncident(inc, "title").text}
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
