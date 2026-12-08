import {
  ArrowLeft,
  Cpu,
  Globe,
  HardDrive,
  Network,
  Server,
  Shield,
  ShoppingBag,
  Tv,
} from "lucide-react";
import { useMemo, useState } from "react";
import { InteractiveChart } from "../components/InteractiveChart";
import { RegionFlag } from "../components/RegionFlag";
import type { HistoryRange, TrafficGranularity } from "../dstatus-theme";
import { getDs, useResource } from "../sdk";
import { getNodeRegion, loadTone, pingTone } from "../utils/metrics";

interface NodePageProps {
  sid: string;
}

const RANGES: { key: HistoryRange; label: string }[] = [
  { key: "10min", label: "10分" },
  { key: "1h", label: "1小时" },
  { key: "24h", label: "24小时" },
  { key: "7d", label: "7天" },
  { key: "30d", label: "30天" },
  { key: "60d", label: "60天" },
];

const TRAFFIC_GRANS: { key: TrafficGranularity; label: string }[] = [
  { key: "hour", label: "按时" },
  { key: "day", label: "按日" },
  { key: "month", label: "按月" },
];

type StreamTab = "popular" | "ai" | "all" | "ok";

function formatRiskLevel(level?: string | null): { text: string; tone: string } {
  const key = (level || "").toLowerCase();
  if (key === "low" || key === "very_low") return { text: "低风险", tone: "tone-good" };
  if (key === "medium" || key === "moderate") return { text: "中风险", tone: "tone-warn" };
  if (key === "high" || key === "very_high" || key === "critical") {
    return { text: "高风险", tone: "tone-bad" };
  }
  return { text: level || "未知", tone: "tone-muted" };
}

function dedupeGeoParts(parts: (string | null | undefined)[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parts) {
    const val = (raw || "").trim();
    if (!val) continue;
    const norm = val.toLowerCase();
    if (!seen.has(norm)) {
      seen.add(norm);
      out.push(val);
    }
  }
  return out.join(" · ") || "—";
}

export function NodePage({ sid }: NodePageProps) {
  const ds = getDs();
  const fm = ds.format;
  const [range, setRange] = useState<HistoryRange>("1h");
  const [trafficGran, setTrafficGran] = useState<TrafficGranularity>("day");
  const [streamTab, setStreamTab] = useState<StreamTab>("popular");

  const handle = useMemo(() => ds.node(sid), [ds, sid]);
  const viewRes = useResource(handle.view);
  const detailRes = useResource(handle.detail);
  const netRes = useResource(handle.network);
  const trafficRes = useResource(handle.traffic);
  const valueRes = useResource(handle.value);
  const ipRes = useResource(handle.ipInfo);
  const streamRes = useResource(handle.streamingUnlock);

  const speedStore = useMemo(() => handle.history(range, "speed"), [handle, range]);
  const loadStore = useMemo(() => handle.history(range, "load"), [handle, range]);
  const trafficHistStore = useMemo(
    () => handle.trafficHistory(trafficGran),
    [handle, trafficGran],
  );
  const speedRes = useResource(speedStore);
  const loadRes = useResource(loadStore);
  const trafficHistRes = useResource(trafficHistStore);

  const node = detailRes.data?.view ?? viewRes.data;
  const detail = detailRes.data;
  const net = netRes.data;

  const hasSwapCurve = useMemo(
    () => Boolean(loadRes.data?.swap?.some((v) => typeof v === "number" && Number.isFinite(v))),
    [loadRes.data?.swap],
  );

  const trafficBuckets = useMemo(() => {
    const raw = trafficHistRes.data?.buckets ?? [];
    return raw.slice(-24);
  }, [trafficHistRes.data?.buckets]);

  const maxBucketTotal = useMemo(() => {
    let peak = 1;
    for (const b of trafficBuckets) {
      const sum = (b.in ?? 0) + (b.out ?? 0);
      if (sum > peak) peak = sum;
    }
    return peak;
  }, [trafficBuckets]);

  const filteredPlatforms = useMemo(() => {
    const list = streamRes.data?.platforms ?? [];
    if (streamTab === "popular") {
      const pop = list.filter((p) => p.popular);
      return pop.length > 0 ? pop : list.slice(0, 24);
    }
    if (streamTab === "ai") return list.filter((p) => p.ai);
    if (streamTab === "ok") return list.filter((p) => p.current.kind === "ok");
    return list;
  }, [streamRes.data?.platforms, streamTab]);

  if (!node && viewRes.phase === "loading") {
    return (
      <main className="aura-main">
        <div className="aura-beam-shell">
          <div className="cw-skel-panel" style={{ height: 220 }} />
        </div>
        <div className="cw-skel-panel" style={{ height: 210 }} />
        <div className="aura-detail-grid">
          <div className="cw-skel-panel" style={{ height: 180 }} />
          <div className="cw-skel-panel" style={{ height: 180 }} />
        </div>
      </main>
    );
  }

  if (!node) {
    return (
      <main className="aura-main">
        <div className="aura-panel" style={{ padding: 36, textAlign: "center" }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>目标节点不可访问或不存在</div>
          <button
            type="button"
            className="aura-pill-btn is-active"
            style={{ marginTop: 14 }}
            onClick={() => ds.router.navigate("/")}
          >
            返回监控首页
          </button>
        </div>
      </main>
    );
  }

  const reg = getNodeRegion(node);
  const groupName = node.groups[0]?.name || "";
  const trafficVal = trafficRes.data;
  const activeTraffic =
    trafficVal && trafficVal.effectiveView === "period" ? trafficVal.period : trafficVal?.monthly;
  const nodeVal = valueRes.data;
  const hasExpiry = node.expiry.state !== "unset";
  const expiryTone =
    node.expiry.severity === "critical"
      ? "tone-bad"
      : node.expiry.severity === "warn"
        ? "tone-warn"
        : "";

  const perCore = node.cpu.perCore;
  const hasPerCore = Boolean(perCore && perCore.length > 1 && perCore.some((v) => v != null));
  const hasSwap = node.swapState === "available" && node.swap?.total != null && node.swap.total > 0;
  const temp = node.diagnostics.temperature;
  const fan = node.diagnostics.fan;
  const hasSensors = Boolean(temp || fan);
  const diskIo = detail?.diskIo;
  const hasDiskIo = Boolean(
    diskIo &&
      diskIo.readState === "ok" &&
      (diskIo.readSpeed != null || diskIo.writeSpeed != null || diskIo.iops != null),
  );
  const nicItems = detail?.networkDevices?.items ?? [];
  const ipSignals = (ipRes.data?.signals ?? []).filter((s) => s.state !== "unknown");
  const allPlatforms = streamRes.data?.platforms ?? [];
  const aiCount = allPlatforms.filter((p) => p.ai).length;
  const okCount = allPlatforms.filter((p) => p.current.kind === "ok").length;
  const resetText = activeTraffic ? fm.trafficReset(activeTraffic).text : "";

  return (
    <main className="aura-main">
      <div className="aura-beam-shell">
        <section className="aura-page-head">
          <div className="aura-page-head-row">
            <button type="button" className="aura-pill-btn" onClick={() => ds.router.navigate("/")}>
              <ArrowLeft size={14} />
              <span>返回节点列表</span>
            </button>

            <div className="aura-detail-meta">
              <span className={`aura-badge-live ${node.online ? "" : "is-off"}`}>
                <span className={`aura-dot ${node.online ? "is-pulse" : "is-bad"}`} />
                <span>{node.online ? "ONLINE" : "OFFLINE"}</span>
              </span>
              <span className="aura-detail-uptime">
                {node.online
                  ? `运行 ${node.uptime != null ? fm.uptime(node.uptime, { style: "detail" }).text : "—"}`
                  : node.lastOnlineAt
                    ? `离线 ${fm.offline(node.lastOnlineAt).text}`
                    : "已离线"}
              </span>
            </div>
          </div>

          <div>
            <div className="aura-page-eyebrow">
              {reg.label}
              {groupName ? ` · ${groupName}` : ""}
              {node.protocol ? ` · ${fm.protocol(node.protocol).text}` : ""}
              {detail?.containerLike ? " · CONTAINER" : ""}
            </div>
            <h1 className="aura-page-title">
              <RegionFlag region={node.region} size={18} />
              <span style={{ wordBreak: "break-word" }}>{node.name}</span>
            </h1>

            {(node.tags.length > 0 || node.purchase) && (
              <div className="aura-node-tags">
                {node.tags.map((t, idx) =>
                  t.href ? (
                    <a
                      key={`${t.name}-${idx}`}
                      href={t.href}
                      target={t.newWindow ? "_blank" : undefined}
                      rel={t.newWindow ? "noopener noreferrer" : undefined}
                      className={`aura-tag-chip ${t.kind === "purchase" ? "is-gold" : ""}`}
                    >
                      <span>{t.name}</span>
                    </a>
                  ) : (
                    <span key={`${t.name}-${idx}`} className="aura-tag-chip">
                      {t.name}
                    </span>
                  ),
                )}
                {node.purchase && (
                  <a
                    href={node.purchase.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="aura-tag-chip is-gold"
                  >
                    <ShoppingBag size={12} />
                    <span>
                      {node.purchase.merchantName || "同款参考"}
                      {node.purchase.price != null && node.purchase.currency
                        ? ` · ${fm.money(node.purchase.price, node.purchase.currency).text}/${fm.billingCycle(node.purchase.cycle, node.purchase.periodDays).text}`
                        : ""}
                    </span>
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="aura-kv-grid">
            <div className="aura-kv-item">
              <div className="aura-kv-k">操作系统</div>
              <div className="aura-kv-v">{fm.os(node.os).text}</div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">处理器</div>
              <div className="aura-kv-v">
                {node.cpu.model || `${node.cpu.logicalCores ?? node.cpu.cores ?? "—"} Cores`}
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">CPU / 负载</div>
              <div className="aura-kv-v">
                {node.cpu.usage != null ? `${node.cpu.usage.toFixed(1)}%` : "—"}
                {node.load ? ` (${node.load.map((v) => v.toFixed(2)).join(" / ")})` : ""}
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">内存使用</div>
              <div className="aura-kv-v">
                {node.memory?.used != null && node.memory?.total != null
                  ? `${fm.bytes(node.memory.used).text} / ${fm.bytes(node.memory.total).text}`
                  : "—"}
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">实时网速</div>
              <div className="aura-kv-v">
                <span className="tone-gold">↓ {fm.speed(node.net.inSpeed).text}</span>
                {" · "}
                <span className="tone-ice">↑ {fm.speed(node.net.outSpeed).text}</span>
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">TCP / UDP 连接</div>
              <div className="aura-kv-v">
                {detail?.connections
                  ? `TCP ${detail.connections.tcp ?? "—"} · UDP ${detail.connections.udp ?? "—"}`
                  : "—"}
                {detail?.connections?.tcpEstablished != null
                  ? ` (EST ${detail.connections.tcpEstablished})`
                  : ""}
              </div>
            </div>
            {hasSwap && node.swap && (
              <div className="aura-kv-item">
                <div className="aura-kv-k">SWAP 交换空间</div>
                <div className="aura-kv-v">
                  {fm.bytes(node.swap.used).text} / {fm.bytes(node.swap.total).text}
                </div>
              </div>
            )}
            {hasSensors && (
              <div className="aura-kv-item">
                <div className="aura-kv-k">传感器温度 / 风扇</div>
                <div className="aura-kv-v">
                  {temp ? fm.temperature(temp.valueC).text : "—"}
                  {fan ? ` · ${fm.rpm(fan.rpm).text}` : ""}
                </div>
              </div>
            )}
            {hasDiskIo && diskIo && (
              <div className="aura-kv-item">
                <div className="aura-kv-k">磁盘 I/O</div>
                <div className="aura-kv-v">
                  R {fm.speed(diskIo.readSpeed).text} · W {fm.speed(diskIo.writeSpeed).text}
                  {diskIo.iops != null ? ` · ${fm.count(diskIo.iops, "iops").text}` : ""}
                </div>
              </div>
            )}
            {hasExpiry && (
              <div className="aura-kv-item">
                <div className="aura-kv-k">到期状态</div>
                <div className={`aura-kv-v ${expiryTone}`}>
                  {fm.expiry(node.expiry, "remaining").text}
                  {node.expiry.at != null
                    ? ` (${fm.dateTime(node.expiry.at, "date").text})`
                    : ""}
                </div>
              </div>
            )}
            {nodeVal && nodeVal.state === "ready" && nodeVal.remaining != null && (
              <div className="aura-kv-item">
                <div className="aura-kv-k">单节点剩余价值</div>
                <div className="aura-kv-v tone-gold">
                  {fm.money(nodeVal.remaining, nodeVal.currency).text}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Live Bandwidth & Resource Curves + Per-Core CPU Array */}
      <section className="aura-panel">
        <div className="aura-panel-head">
          <div className="aura-panel-title">
            <Cpu size={15} className="tone-gold" />
            <span>实时带宽与资源曲线</span>
          </div>
          <div className="aura-pills">
            {RANGES.map((r) => (
              <button
                key={r.key}
                type="button"
                className={`aura-pill-btn ${range === r.key ? "is-active" : ""}`}
                onClick={() => setRange(r.key)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div key={range} className="aura-detail-grid cw-panel-swap">
          <InteractiveChart
            series={[
              { label: "下行 IN", color: "#f0b35a", data: speedRes.data?.inSpeed },
              { label: "上行 OUT", color: "#7daef2", data: speedRes.data?.outSpeed },
            ]}
            timestamps={speedRes.data?.t}
            formatVal={(v) => fm.speed(v).text}
          />
          <InteractiveChart
            series={[
              { label: "CPU", color: "#f0b35a", data: loadRes.data?.cpu },
              { label: "内存", color: "#7daef2", data: loadRes.data?.memory },
              ...(hasSwapCurve
                ? [{ label: "SWAP", color: "#a994e8", data: loadRes.data?.swap }]
                : []),
            ]}
            timestamps={loadRes.data?.t}
            maxFixed={100}
            formatVal={(v) => `${v.toFixed(1)}%`}
          />
        </div>

        {/* Multi-Core CPU Real-time Micro-Bar Array */}
        {hasPerCore && perCore && (
          <div className="cw-percore-strip">
            <div className="cw-percore-head">
              <span>CPU CORE MATRIX</span>
              <span>{perCore.length} CORES LIVE</span>
            </div>
            <div className="cw-percore-bars">
              {perCore.map((val, idx) => {
                const pct = val != null ? Math.max(0, Math.min(100, val)) : 0;
                const tone = loadTone(val);
                return (
                  <div
                    key={idx}
                    className="cw-core-col"
                    title={`Core #${idx} · ${val != null ? `${val.toFixed(1)}%` : "—"}`}
                  >
                    <span className="cw-core-idx">C{idx}</span>
                    <div className="cw-core-track">
                      <span
                        className={`cw-core-fill is-${tone === "good" ? "gold" : tone}`}
                        style={{ width: `${Math.max(3, pct)}%` }}
                      />
                    </div>
                    <span className="cw-core-val">{val != null ? `${Math.round(val)}%` : "—"}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Traffic Ledger + History Bar Chart & 3-ISP Ping */}
      <div className="aura-detail-grid">
        <section className="aura-panel">
          <div className="aura-panel-head">
            <div className="aura-panel-title">
              <Network size={15} className="tone-good" />
              <span>流量账本</span>
            </div>
            {trafficVal && trafficVal.availableViews.length > 1 && (
              <div className="aura-pills">
                {trafficVal.availableViews.map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={`aura-pill-btn ${trafficVal.effectiveView === v ? "is-active" : ""}`}
                    onClick={() => handle.traffic.setView(v)}
                  >
                    {v === "monthly" ? "自然月" : "账单周期"}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="aura-kv-grid aura-kv-grid-2">
            <div className="aura-kv-item">
              <div className="aura-kv-k">本期已用</div>
              <div className="aura-kv-v">
                {activeTraffic?.used != null ? fm.bytes(activeTraffic.used).text : "—"}
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">总额度</div>
              <div className="aura-kv-v">
                {activeTraffic?.unlimited
                  ? "不限量"
                  : activeTraffic?.limit != null
                    ? fm.bytes(activeTraffic.limit).text
                    : "—"}
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">下载 / 上传</div>
              <div className="aura-kv-v">
                ↓ {activeTraffic?.inUsed != null ? fm.bytes(activeTraffic.inUsed).text : "—"} · ↑{" "}
                {activeTraffic?.outUsed != null ? fm.bytes(activeTraffic.outUsed).text : "—"}
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">
                今日用量{resetText && resetText !== "--" ? ` · 重置 ${resetText}` : ""}
              </div>
              <div className="aura-kv-v">
                {activeTraffic?.todayUsed != null ? fm.bytes(activeTraffic.todayUsed).text : "—"}
              </div>
            </div>
          </div>

          {/* Embedded Traffic History Bar Chart (Hour / Day / Month) */}
          {trafficBuckets.length > 0 && (
            <div className="cw-thist-box">
              <div className="cw-thist-head">
                <span className="cw-thist-lbl">流量趋势</span>
                <div className="cw-thist-tabs">
                  {TRAFFIC_GRANS.map((g) => (
                    <button
                      key={g.key}
                      type="button"
                      className={`cw-mini-tab ${trafficGran === g.key ? "is-active" : ""}`}
                      onClick={() => setTrafficGran(g.key)}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="cw-thist-bars">
                {trafficBuckets.map((b, idx) => {
                  const inV = b.in ?? 0;
                  const outV = b.out ?? 0;
                  const total = inV + outV;
                  const hPct =
                    b.state === "no-data" ? 6 : Math.max(8, Math.round((total / maxBucketTotal) * 100));
                  const inShare = total > 0 ? Math.round((inV / total) * 100) : 50;
                  const tip = `${fm.dateTime(b.startAt, trafficGran === "hour" ? "time" : "date", b.timeZone ?? undefined).text} · ↓${fm.bytes(b.in).text} / ↑${fm.bytes(b.out).text}`;
                  return (
                    <div
                      key={`${b.startAt}-${idx}`}
                      className={`cw-thist-col ${b.current ? "is-cur" : ""}`}
                      title={tip}
                    >
                      <div className="cw-thist-bar" style={{ height: `${hPct}%` }}>
                        <span className="cw-thist-out" style={{ height: `${100 - inShare}%` }} />
                        <span className="cw-thist-in" style={{ height: `${inShare}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <section className="aura-panel">
          <div className="aura-panel-head">
            <div className="aura-panel-title">
              <Globe size={15} className="tone-warn" />
              <span>三网及目标延迟</span>
            </div>
          </div>

          {net?.isps?.some((isp) => isp.latencyMs != null) ? (
            <div className="aura-isp-grid" style={{ marginBottom: 12 }}>
              {net.isps.map((isp) => (
                <div key={isp.code} className="aura-kv-item">
                  <div className="aura-kv-k">{isp.isp}</div>
                  <div className={`aura-kv-v tone-${pingTone(isp.latencyMs, isp.latencySeverity)}`}>
                    {isp.latencyMs != null ? `${Math.round(isp.latencyMs)} ms` : "—"}
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 2 }}>
                    丢包 {isp.lossPct != null ? `${isp.lossPct.toFixed(1)}%` : "—"}
                  </div>
                </div>
              ))}
            </div>
          ) : !net?.targets?.length ? (
            <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>暂无网络探测数据</div>
          ) : null}

          {net?.targets?.length ? (
            <div className="aura-chip-list">
              {net.targets.slice(0, 10).map((t) => (
                <span
                  key={t.targetId}
                  className="aura-tag-chip"
                  style={{ fontFamily: "var(--font-mono)" }}
                >
                  <span>{t.name}</span>
                  <strong className={`tone-${pingTone(t.latencyMs, t.severity)}`}>
                    {t.latencyMs != null ? `${Math.round(t.latencyMs)}ms` : "—"}
                  </strong>
                </span>
              ))}
            </div>
          ) : null}
        </section>
      </div>

      {/* Disks + IP Intel (with Signals) */}
      {(detail?.disks?.length || (ipRes.data && ipRes.availability === "ok")) && (
        <div className="aura-detail-grid">
          {detail?.disks?.length ? (
            <section className="aura-panel">
              <div className="aura-panel-head">
                <div className="aura-panel-title">
                  <HardDrive size={15} className="tone-nebula" />
                  <span>磁盘挂载</span>
                </div>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                {detail.disks.map((d, idx) => (
                  <div key={`${d.mount}-${idx}`} className="aura-kv-item">
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        fontSize: 12,
                      }}
                    >
                      <strong>
                        {d.mount}
                        {d.filesystem ? (
                          <span className="tone-muted" style={{ fontWeight: 400, fontSize: 11 }}>
                            {" "}
                            · {d.filesystem}
                          </span>
                        ) : null}
                      </strong>
                      <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-secondary)" }}>
                        {d.used != null && d.total != null
                          ? `${fm.bytes(d.used).text} / ${fm.bytes(d.total).text}`
                          : "—"}
                      </span>
                    </div>
                    <div className="aura-track" style={{ marginTop: 7 }}>
                      <div
                        className={`aura-fill is-${loadTone(d.usage, d.severity) === "good" ? "nebula" : loadTone(d.usage, d.severity)}`}
                        style={{ width: `${Math.min(100, d.usage ?? 0)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {ipRes.data && ipRes.availability === "ok" && (
            <section className="aura-panel">
              <div className="aura-panel-head">
                <div className="aura-panel-title">
                  <Shield size={15} className="tone-good" />
                  <span>IP 情报与风控</span>
                </div>
              </div>
              <div className="aura-kv-grid aura-kv-grid-2">
                <div className="aura-kv-item">
                  <div className="aura-kv-k">地理位置</div>
                  <div className="aura-kv-v">
                    {dedupeGeoParts([
                      ipRes.data.location.countryName,
                      ipRes.data.location.region,
                      ipRes.data.location.city,
                    ])}
                  </div>
                </div>
                <div className="aura-kv-item">
                  <div className="aura-kv-k">风控评分</div>
                  <div className="aura-kv-v">
                    {ipRes.data.risk.score != null ? (
                      <>
                        <span>{ipRes.data.risk.score}</span>{" "}
                        <span
                          className={formatRiskLevel(ipRes.data.risk.level).tone}
                          style={{ fontSize: 11.5, fontWeight: 700 }}
                        >
                          · {formatRiskLevel(ipRes.data.risk.level).text}
                        </span>
                        {ipRes.data.risk.deltaFromPrevious != null &&
                          ipRes.data.risk.deltaFromPrevious !== 0 && (
                            <span
                              className={
                                ipRes.data.risk.deltaFromPrevious > 0 ? "tone-bad" : "tone-good"
                              }
                              style={{ fontSize: 10.5, marginLeft: 6 }}
                            >
                              {ipRes.data.risk.deltaFromPrevious > 0 ? "+" : ""}
                              {ipRes.data.risk.deltaFromPrevious}
                            </span>
                          )}
                      </>
                    ) : (
                      "未知"
                    )}
                  </div>
                </div>
              </div>

              {ipSignals.length > 0 && (
                <div className="aura-chip-list">
                  {ipSignals.map((sig) => (
                    <span
                      key={sig.kind}
                      className={`aura-tag-chip ${sig.state === "detected" ? "is-gold" : ""}`}
                    >
                      <span>{fm.state("ipSignal", sig.kind).text}</span>
                      <span
                        className={sig.state === "detected" ? "tone-warn" : "tone-good"}
                        style={{ fontFamily: "var(--font-mono)", fontSize: 10.5 }}
                      >
                        {fm.state("ipSignalState", sig.state).text}
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Masked Network Interfaces (shown when provided) */}
      {nicItems.length > 0 && (
        <section className="aura-panel">
          <div className="aura-panel-head">
            <div className="aura-panel-title">
              <Server size={15} className="tone-bone-dim" />
              <span>网卡累计流量 ({nicItems.length})</span>
            </div>
          </div>
          <div className="aura-kv-grid">
            {nicItems.slice(0, 6).map((nic) => (
              <div key={nic.id} className="aura-kv-item">
                <div className="aura-kv-k">
                  {nic.displayName}
                  {nic.selected ? " · 主网卡" : nic.isVirtual ? " · 虚拟" : ""}
                </div>
                <div className="aura-kv-v">
                  <span className="tone-gold">↓ {fm.bytes(nic.inTotal).text}</span>
                  {" · "}
                  <span className="tone-ice">↑ {fm.bytes(nic.outTotal).text}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Streaming & AI Unlock Matrix with Category Tabs */}
      {allPlatforms.length > 0 && (
        <section className="aura-panel">
          <div className="aura-panel-head">
            <div className="aura-panel-title">
              <Tv size={15} className="tone-gold" />
              <span>流媒体与 AI 解锁检测</span>
              {streamRes.data?.comparison.available &&
                streamRes.data.comparison.changes != null &&
                streamRes.data.comparison.changes > 0 && (
                  <span className="aura-tag-chip is-gold" style={{ fontSize: 10.5 }}>
                    变化 {streamRes.data.comparison.changes}
                  </span>
                )}
            </div>

            <div className="aura-pills">
              <button
                type="button"
                className={`aura-pill-btn ${streamTab === "popular" ? "is-active" : ""}`}
                onClick={() => setStreamTab("popular")}
              >
                常用
              </button>
              {aiCount > 0 && (
                <button
                  type="button"
                  className={`aura-pill-btn ${streamTab === "ai" ? "is-active" : ""}`}
                  onClick={() => setStreamTab("ai")}
                >
                  <span>AI 服务</span>
                  <span className="aura-pill-count">{aiCount}</span>
                </button>
              )}
              <button
                type="button"
                className={`aura-pill-btn ${streamTab === "ok" ? "is-active" : ""}`}
                onClick={() => setStreamTab("ok")}
              >
                <span>已解锁</span>
                <span className="aura-pill-count">{okCount}</span>
              </button>
              <button
                type="button"
                className={`aura-pill-btn ${streamTab === "all" ? "is-active" : ""}`}
                onClick={() => setStreamTab("all")}
              >
                <span>全部</span>
                <span className="aura-pill-count">{allPlatforms.length}</span>
              </button>
            </div>
          </div>

          <div key={streamTab} className="aura-chip-list cw-panel-swap">
            {filteredPlatforms.map((p) => {
              const cls =
                p.current.kind === "ok"
                  ? "tone-good"
                  : p.current.kind === "partial"
                    ? "tone-warn"
                    : p.current.kind === "no"
                      ? "tone-bad"
                      : "tone-muted";
              return (
                <div key={p.id} className="aura-tag-chip">
                  <span style={{ fontWeight: 600 }}>{p.name}</span>
                  <span className={cls} style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>
                    {fm.state("platform", p.current.status).text}
                    {p.current.region ? ` (${p.current.region})` : ""}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}
