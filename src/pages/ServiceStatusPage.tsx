import { Activity, AlertTriangle, ArrowLeft, CheckCircle2 } from "lucide-react";
import { useMemo, useState } from "react";
import { InteractiveChart } from "../components/InteractiveChart";
import type { ServiceHistoryBucket, ServiceRange, ServiceState } from "../dstatus-theme";
import { getDs, useResource } from "../sdk";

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

function formatBucketTooltip(b: ServiceHistoryBucket, range?: ServiceRange): string {
  const d = new Date(b.startAt * 1000);
  const stamp = Number.isNaN(d.getTime())
    ? ""
    : range === "24h"
      ? `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:00`
      : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parts: string[] = [];
  if (stamp) parts.push(stamp);
  parts.push(
    b.availabilityPct != null ? `可用率 ${b.availabilityPct.toFixed(2)}%` : "暂无采样",
  );
  if (b.latencyMs != null) parts.push(`延迟 ${Math.round(b.latencyMs)} ms`);
  return parts.join(" · ");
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

  const store = useMemo(
    () => ds.serviceStatus.service(serviceKey).history(range),
    [ds, serviceKey, range],
  );
  const res = useResource(store);
  const detail = res.data;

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
    return (
      <main className="aura-main">
        <div className="aura-panel" style={{ padding: 36, textAlign: "center" }}>
          <div style={{ fontWeight: 700 }}>未找到该公开服务或暂无数据</div>
          <button
            type="button"
            className="aura-pill-btn is-active"
            style={{ marginTop: 12 }}
            onClick={() => ds.router.navigate(ds.router.href("service-status"))}
          >
            返回服务状态总览
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="aura-main">
      <div className="aura-beam-shell">
        <section className="aura-page-head">
          <div className="aura-page-head-row">
            <button
              type="button"
              className="aura-pill-btn"
              onClick={() => ds.router.navigate(ds.router.href("service-status"))}
            >
              <ArrowLeft size={14} />
              <span>返回总览</span>
            </button>

            <div className="aura-pills">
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
            </div>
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
                {detail.summary.availabilityPct != null
                  ? `${detail.summary.availabilityPct.toFixed(2)}%`
                  : "—"}
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">平均响应延迟</div>
              <div className="aura-kv-v">
                {detail.summary.latencyMs != null ? `${Math.round(detail.summary.latencyMs)} ms` : "—"}
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">故障次数</div>
              <div className="aura-kv-v">{detail.summary.incidentCount}</div>
            </div>
          </div>

          <div>
            <div className="uptime-bars">
              {detail.history.slice(-90).map((b, i) => (
                <span
                  key={i}
                  className={`uptime-bar ${bucketBarClass(b.state)}`}
                  title={formatBucketTooltip(b, range)}
                />
              ))}
            </div>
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
        <div key={range} className="cw-panel-swap">
          <InteractiveChart
            series={[{ label: "响应延迟", color: "#f0b35a", data: detail.latencySeries.latencyMs }]}
            timestamps={detail.latencySeries.t}
            viewWidth={760}
            height={140}
            minScale={50}
            peakLabel="峰值"
            formatVal={(v) => `${Math.round(v)} ms`}
          />
        </div>
      </section>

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
    </main>
  );
}

export function ServiceStatusPage({ serviceKey }: ServiceStatusPageProps) {
  const ds = getDs();
  const fm = ds.format;
  const ovRes = useResource(ds.serviceStatus.overview);

  if (serviceKey) {
    return <ServiceDetailView serviceKey={serviceKey} />;
  }

  if (ovRes.phase === "loading" && !ovRes.data) {
    return (
      <main className="aura-main">
        <div className="aura-beam-shell">
          <div className="cw-skel-panel" style={{ height: 130 }} />
        </div>
        <div className="cw-skel-panel" style={{ height: 120 }} />
        <div className="cw-skel-panel" style={{ height: 120 }} />
      </main>
    );
  }

  const ov = ovRes.data;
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
                  {ov.operationalCount} / {ov.serviceCount}
                </div>
              </div>
              <div>
                <div className="aura-svc-stat-k">90 天可用率</div>
                <div className="aura-svc-stat-v tone-good">
                  {ov.availabilityPct != null ? `${ov.availabilityPct.toFixed(2)}%` : "—"}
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
                    {svc.availabilityPct != null ? `${svc.availabilityPct.toFixed(2)}%` : "—"}
                  </span>
                </div>
              </div>

              <div className="uptime-bars" aria-label="服务历史健康条">
                {svc.history.slice(-90).map((b, idx) => (
                  <span
                    key={idx}
                    className={`uptime-bar ${bucketBarClass(b.state)}`}
                    title={formatBucketTooltip(b, "90d")}
                  />
                ))}
              </div>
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
