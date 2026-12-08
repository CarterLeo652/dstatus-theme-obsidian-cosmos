import { ArrowDown, ArrowUp, Star } from "lucide-react";
import { memo, type CSSProperties, type PointerEvent } from "react";
import type { HomeNetworkMode, NetworkView, NodeView, SortKey, ThemeConfig } from "../dstatus-theme";
import { getDs } from "../sdk";
import { loadTone, pingTone } from "../utils/metrics";
import { RegionFlag } from "./RegionFlag";

interface NodeGridProps {
  nodes: NodeView[];
  networkMap: Record<string, NetworkView>;
  viewMode: "cards" | "list";
  netMode: HomeNetworkMode;
  fields: ThemeConfig["home"]["fields"];
  tagsVisible: boolean;
  pinnedSet: Set<string>;
  sortBy: SortKey;
  sortDir: "asc" | "desc";
  onTogglePin: (sid: string) => void;
  onSortColumn: (by: SortKey) => void;
  onOpenNode: (sid: string) => void;
}

const LED_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

function barHeightPct(ms: number | null, maxMs: number): number {
  if (ms == null || ms <= 0) return 24;
  return Math.max(28, Math.min(100, Math.round((ms / Math.max(60, maxMs)) * 100)));
}

function formatSpecLine(node: NodeView): string {
  const ds = getDs();
  const parts: string[] = [];
  const cores = node.cpu.cores ?? node.cpu.logicalCores;
  if (cores != null) parts.push(`${cores}C`);
  if (node.memory?.total != null) parts.push(ds.format.bytes(node.memory.total).text);
  if (node.disk?.total != null) parts.push(ds.format.bytes(node.disk.total).text);
  if (node.groups[0]?.name) parts.push(node.groups[0].name);
  return parts.join(" · ");
}

function getVisibleTags(node: NodeView, tagsVisible: boolean) {
  return tagsVisible
    ? node.tags.slice(0, 3)
    : node.tags.filter((t) => t.kind === "purchase").slice(0, 2);
}

const LedMeter = memo(function LedMeter({
  label,
  pct,
  tone,
}: {
  label: string;
  pct: number | null;
  tone: "gold" | "ice" | "nebula" | "warn" | "bad";
}) {
  const activeCount = pct == null ? 0 : Math.min(10, Math.max(pct > 0.4 ? 1 : 0, Math.round(pct / 10)));
  return (
    <div className="aura-m-cell">
      <div className="aura-m-head">
        <span className="aura-m-key">{label}</span>
        <span className={`aura-m-val ${tone === "warn" ? "tone-warn" : tone === "bad" ? "tone-bad" : ""}`}>
          {pct != null ? `${Math.round(pct)}%` : "—"}
        </span>
      </div>
      <div className="aura-led-bar" aria-hidden="true">
        {LED_SLOTS.map((idx) => (
          <span
            key={idx}
            className={`aura-led-seg ${idx < activeCount ? `is-lit is-${tone}` : ""}`}
          />
        ))}
      </div>
    </div>
  );
});

function handleCardPointerMove(e: PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  el.style.setProperty("--mx", `${Math.round(e.clientX - rect.left)}px`);
  el.style.setProperty("--my", `${Math.round(e.clientY - rect.top)}px`);
}

function expiryToneClass(severity: NodeView["expiry"]["severity"]): string {
  if (severity === "critical") return "tone-bad";
  if (severity === "warn") return "tone-warn";
  return "";
}

const NodeCard = memo(function NodeCard({
  node,
  index,
  net,
  netMode,
  fields,
  tagsVisible,
  reserveTagRow,
  pinned,
  onTogglePin,
  onOpenNode,
}: {
  node: NodeView;
  index: number;
  net: NetworkView | undefined;
  netMode: HomeNetworkMode;
  fields: ThemeConfig["home"]["fields"];
  tagsVisible: boolean;
  reserveTagRow: boolean;
  pinned: boolean;
  onTogglePin: (sid: string) => void;
  onOpenNode: (sid: string) => void;
}) {
  const ds = getDs();
  const fm = ds.format;

  const cpu = node.cpu.usage;
  const mem = node.memory?.usage ?? null;
  const disk = node.disk?.usage ?? null;

  const cpuTone = loadTone(cpu, node.cpu.severity);
  const memTone = loadTone(mem, node.memory?.severity);
  const diskTone = loadTone(disk, node.disk?.severity);

  const latency = net?.latencyMs ?? null;
  const loss = net?.lossPct ?? null;
  const trend = net?.trend24h ?? [];
  let maxTrendMs = 80;
  for (const b of trend) {
    if (b.latencyMs != null && b.latencyMs > maxTrendMs) maxTrendMs = b.latencyMs;
  }

  const hasQuota =
    node.traffic.readState === "ok" &&
    (node.traffic.unlimited === true ||
      node.traffic.limit != null ||
      node.traffic.used != null);

  const hasExpiry = fields.expireTime && node.expiry.state !== "unset";
  const expiryText = hasExpiry ? fm.expiry(node.expiry, "remaining").text : "";
  const visibleTags = getVisibleTags(node, tagsVisible);

  const healthHint =
    !node.online
      ? node.lastOnlineAt
        ? `离线 · ${fm.offline(node.lastOnlineAt).text}`
        : "节点离线"
      : node.health.reasons.length > 0
        ? node.health.reasons.map((r) => fm.healthReason(r).text).join(" / ")
        : "在线运行";

  return (
    <article
      className={`aura-card ${node.online ? "" : "is-offline"} ${pinned ? "is-pinned" : ""}`}
      style={{ "--card-i": Math.min(index, 11) } as CSSProperties}
      role="button"
      tabIndex={0}
      onPointerMove={handleCardPointerMove}
      onClick={() => onOpenNode(node.sid)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpenNode(node.sid);
        }
      }}
    >
      <span className="aura-card-rail" aria-hidden="true" />

      {/* Header with Pin Star & Dejavu Hover-Orbiting Signal Orb */}
      <div className="aura-card-head">
        <div className="aura-card-title-wrap">
          <div className="aura-card-title-row">
            <RegionFlag region={node.region} size={14} />
            <span className="aura-card-name" title={node.name}>
              {node.name}
            </span>
          </div>
          <div className="aura-card-meta" title={formatSpecLine(node)}>
            {formatSpecLine(node)}
          </div>
        </div>

        <div className="aura-card-head-right">
          <button
            type="button"
            className={`cw-pin-btn ${pinned ? "is-pinned" : ""}`}
            aria-label={pinned ? "取消置顶" : "置顶节点"}
            title={pinned ? "取消置顶" : "置顶此节点"}
            onClick={(e) => {
              e.stopPropagation();
              onTogglePin(node.sid);
            }}
          >
            <Star size={12} fill={pinned ? "currentColor" : "none"} />
          </button>

          <span
            className={`cw-signal-orb ${node.online ? "" : "is-off"}`}
            title={healthHint}
          >
            <span className="cw-signal-core" />
          </span>
        </div>
      </div>

      {/* Hairline 3-Column Stellar Spectrum LED Meters (CPU Gold / MEM Ice / DSK Nebula) */}
      <div className="aura-meters-3">
        <LedMeter label="CPU" pct={cpu} tone={cpuTone === "good" ? "gold" : cpuTone} />
        <LedMeter label="MEM" pct={mem} tone={memTone === "good" ? "ice" : memTone} />
        <LedMeter label="DSK" pct={disk} tone={diskTone === "good" ? "nebula" : diskTone} />
      </div>

      {/* Compact Speed + Uptime Hairline Band */}
      <div className="aura-net-well">
        <div className="aura-net-speeds">
          <span className="tone-gold">↓ {fm.speed(node.net.inSpeed).text}</span>
          <span className="tone-ice">↑ {fm.speed(node.net.outSpeed).text}</span>
        </div>
        <span className="aura-net-uptime">
          {fields.uptime
            ? node.online
              ? node.uptime != null
                ? fm.uptime(node.uptime, { style: "home" }).text
                : "在线"
              : "已离线"
            : null}
          {hasExpiry && expiryText ? (
            <span className={`aura-net-exp ${expiryToneClass(node.expiry.severity)}`}>
              {fields.uptime ? " · " : ""}
              {expiryText}
            </span>
          ) : null}
        </span>
      </div>

      {/* Aligned Tag Slot (uniform height across siblings when any card displays tags) */}
      {reserveTagRow && (
        <div className="aura-card-tags">
          {visibleTags.length > 0 ? (
            visibleTags.map((t, idx) => (
              <span
                key={`${t.name}-${idx}`}
                className={`aura-card-tag ${t.kind === "purchase" ? "is-gold" : ""}`}
              >
                {t.name}
              </span>
            ))
          ) : (
            <span className="aura-card-tag-empty" aria-hidden="true">
              —
            </span>
          )}
        </div>
      )}

      {/* Slim Quota Line */}
      {hasQuota && (
        <div className="aura-quota">
          <div className="aura-quota-row">
            <span>周期流量</span>
            <span className="aura-quota-nums">
              {node.traffic.used != null ? fm.bytes(node.traffic.used).text : "—"}
              {node.traffic.unlimited
                ? " / 不限量"
                : node.traffic.limit != null
                  ? ` / ${fm.bytes(node.traffic.limit).text}`
                  : ""}
            </span>
          </div>
          {node.traffic.usage != null && !node.traffic.unlimited && (
            <div className="aura-track">
              <div
                className={`aura-fill is-${loadTone(node.traffic.usage, node.traffic.severity) === "good" ? "gold" : loadTone(node.traffic.usage, node.traffic.severity)}`}
                style={{ width: `${Math.min(100, node.traffic.usage)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Telemetry Footer */}
      {fields.latency && (
        <div className="aura-card-foot">
          {netMode === "isp" && net?.isps?.length ? (
            <div className="aura-isp-grid">
              {net.isps.map((isp) => (
                <div key={isp.code} className="aura-isp-cell">
                  <span className="aura-isp-name">{isp.isp}</span>
                  <span className={`aura-isp-ms tone-${pingTone(isp.latencyMs, isp.latencySeverity)}`}>
                    {isp.latencyMs != null ? `${Math.round(isp.latencyMs)}ms` : "—"}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="aura-ping-foot">
              <div className="aura-ping-readout">
                <span className={`aura-ping-ms tone-${pingTone(latency, net?.latencySeverity)}`}>
                  {latency != null ? `${Math.round(latency)} ms` : "—"}
                </span>
                {fields.packetLoss && loss != null && (
                  <span className={`aura-ping-loss ${loss >= 5 ? "tone-bad" : ""}`}>
                    {loss.toFixed(1)}%
                  </span>
                )}
              </div>

              <div className="aura-mini-bars" aria-hidden="true">
                {(trend.length ? trend.slice(-16) : Array.from({ length: 16 }, () => null)).map(
                  (b, idx) => {
                    const tone =
                      !b || b.state === "no-data"
                        ? ""
                        : b.state === "unresponsive"
                          ? "is-bad"
                          : `is-${pingTone(b.latencyMs, b.severity)}`;
                    const h = b ? barHeightPct(b.latencyMs, maxTrendMs) : 24;
                    return (
                      <span
                        key={idx}
                        className={`aura-mini-bar ${tone}`}
                        style={{ height: `${h}%` }}
                      />
                    );
                  },
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
});

export const NodeGrid = memo(function NodeGrid({
  nodes,
  networkMap,
  viewMode,
  netMode,
  fields,
  tagsVisible,
  pinnedSet,
  sortBy,
  sortDir,
  onTogglePin,
  onSortColumn,
  onOpenNode,
}: NodeGridProps) {
  const ds = getDs();
  const fm = ds.format;

  if (nodes.length === 0) {
    return <div className="aura-empty">当前筛选条件下暂无匹配节点</div>;
  }

  const renderSortTh = (label: string, key: SortKey, sticky = false) => {
    const active = sortBy === key;
    return (
      <th
        className={`${sticky ? "aura-col-sticky" : ""} aura-th-sort ${active ? "is-sorted" : ""}`}
        onClick={() => onSortColumn(key)}
      >
        <span className="aura-th-sort-inner">
          <span>{label}</span>
          {active &&
            (sortDir === "asc" ? (
              <ArrowUp size={11} className="tone-gold" />
            ) : (
              <ArrowDown size={11} className="tone-gold" />
            ))}
        </span>
      </th>
    );
  };

  if (viewMode === "list") {
    return (
      <div className="aura-table-wrap">
        <table className="aura-table">
          <thead>
            <tr>
              {renderSortTh("节点", "name", true)}
              <th>状态</th>
              {renderSortTh("CPU", "cpu")}
              {renderSortTh("内存", "memory")}
              {renderSortTh("磁盘", "disk")}
              {renderSortTh("↓ 下行", "inSpeed")}
              {renderSortTh("↑ 上行", "outSpeed")}
              {renderSortTh(netMode === "isp" ? "三网延迟 (电/联/移)" : "综合延迟", "latency")}
              {renderSortTh("周期流量", "remainingTraffic")}
              {renderSortTh("在线时长", "uptime")}
            </tr>
          </thead>
          <tbody>
            {nodes.map((node) => {
              const net = networkMap[node.sid];
              const cpu = node.cpu.usage;
              const mem = node.memory?.usage ?? null;
              const disk = node.disk?.usage ?? null;
              const pinned = pinnedSet.has(node.sid);

              return (
                <tr key={node.sid} className="cw-signal-row" onClick={() => onOpenNode(node.sid)}>
                  <td className="aura-col-sticky">
                    <div className="aura-td-node">
                      <button
                        type="button"
                        className={`cw-pin-btn is-sm ${pinned ? "is-pinned" : ""}`}
                        aria-label={pinned ? "取消置顶" : "置顶节点"}
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePin(node.sid);
                        }}
                      >
                        <Star size={11} fill={pinned ? "currentColor" : "none"} />
                      </button>
                      <span className={`cw-signal-orb is-sm ${node.online ? "" : "is-off"}`}>
                        <span className="cw-signal-core" />
                      </span>
                      <RegionFlag region={node.region} size={13} />
                      <span className="aura-td-node-name" title={node.name}>
                        {node.name}
                      </span>
                    </div>
                  </td>

                  <td className="aura-td-mono">
                    <span className={node.online ? "tone-good" : "tone-bad"}>
                      {node.online ? "ONLINE" : "OFFLINE"}
                    </span>
                  </td>

                  <td className="aura-td-mono">
                    <div className="aura-td-bar">
                      <div className="aura-track">
                        <div
                          className={`aura-fill is-${loadTone(cpu, node.cpu.severity) === "good" ? "gold" : loadTone(cpu, node.cpu.severity)}`}
                          style={{ width: `${Math.min(100, cpu ?? 0)}%` }}
                        />
                      </div>
                      <span>{cpu != null ? `${Math.round(cpu)}%` : "—"}</span>
                    </div>
                  </td>

                  <td className="aura-td-mono">
                    <div className="aura-td-bar">
                      <div className="aura-track">
                        <div
                          className={`aura-fill is-${loadTone(mem, node.memory?.severity) === "good" ? "ice" : loadTone(mem, node.memory?.severity)}`}
                          style={{ width: `${Math.min(100, mem ?? 0)}%` }}
                        />
                      </div>
                      <span>{mem != null ? `${Math.round(mem)}%` : "—"}</span>
                    </div>
                  </td>

                  <td className="aura-td-mono">
                    {disk != null ? `${Math.round(disk)}%` : "—"}
                  </td>

                  <td className="aura-td-mono tone-gold">{fm.speed(node.net.inSpeed).text}</td>
                  <td className="aura-td-mono tone-ice">{fm.speed(node.net.outSpeed).text}</td>

                  <td className="aura-td-mono">
                    {netMode === "isp" && net?.isps?.length ? (
                      net.isps.map((isp, idx) => (
                        <span key={isp.code}>
                          {idx > 0 && <span className="tone-muted"> / </span>}
                          <span className={`tone-${pingTone(isp.latencyMs, isp.latencySeverity)}`}>
                            {isp.latencyMs != null ? `${Math.round(isp.latencyMs)}` : "—"}
                          </span>
                        </span>
                      ))
                    ) : (
                      <span className={`tone-${pingTone(net?.latencyMs, net?.latencySeverity)}`}>
                        {net?.latencyMs != null ? `${Math.round(net.latencyMs)} ms` : "—"}
                      </span>
                    )}
                  </td>

                  <td className="aura-td-mono tone-muted">
                    {node.traffic.used != null ? fm.bytes(node.traffic.used).text : "—"}
                    {node.traffic.limit != null && !node.traffic.unlimited
                      ? ` / ${fm.bytes(node.traffic.limit).text}`
                      : ""}
                  </td>

                  <td className="aura-td-mono tone-muted">
                    {node.online && node.uptime != null
                      ? fm.uptime(node.uptime, { style: "home" }).text
                      : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  const anyHasTags = nodes.some((n) => getVisibleTags(n, tagsVisible).length > 0);

  return (
    <section className="aura-grid" aria-label="服务器节点列表">
      {nodes.map((node, idx) => (
        <NodeCard
          key={node.sid}
          node={node}
          index={idx}
          net={networkMap[node.sid]}
          netMode={netMode}
          fields={fields}
          tagsVisible={tagsVisible}
          reserveTagRow={anyHasTags}
          pinned={pinnedSet.has(node.sid)}
          onTogglePin={onTogglePin}
          onOpenNode={onOpenNode}
        />
      ))}
    </section>
  );
});
