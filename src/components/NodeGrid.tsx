import { ArrowDown, ArrowUp, RotateCcw } from "lucide-react";
import { memo, useRef, type CSSProperties, type PointerEvent } from "react";
import type {
  HomeNetworkMode,
  NetworkView,
  NodeView,
  SortKey,
  ThemeConfig,
} from "../dstatus-theme";
import { getDs } from "../sdk";
import { useFlipGrid } from "../utils/flipGrid";
import { loadTone, pingTone } from "../utils/metrics";
import { useScrollReveal } from "../utils/scrollReveal";
import { RegionFlag } from "./RegionFlag";
import { SmoothBar, SmoothMeter, SmoothSparkline, SmoothValue, type FluidTone } from "./SmoothTelemetry";

function toFluidTone(
  tone: "good" | "warn" | "bad",
  goodTone: "gold" | "ice" | "nebula",
): FluidTone {
  return tone === "good" ? goodTone : tone;
}

interface NodeGridProps {
  nodes: NodeView[];
  networkMap: Record<string, NetworkView>;
  viewMode: "cards" | "list";
  netMode: HomeNetworkMode;
  showNetwork: boolean;
  fields: ThemeConfig["home"]["fields"];
  tagsVisible: boolean;
  hasFilters?: boolean;
  onResetFilters?: () => void;
  sortBy: SortKey;
  sortDir: "asc" | "desc";
  onSortColumn: (by: SortKey) => void;
  onOpenNode: (sid: string) => void;
}

function formatCardExpiry(expiry: NodeView["expiry"], rawText: string): string {
  const text = rawText.trim();
  if (!text) return "";
  if (
    expiry.state === "permanent" ||
    expiry.state === "today" ||
    expiry.state === "expired" ||
    /到期|过期|永久|长期|剩/.test(text)
  ) {
    return text;
  }
  return `剩 ${text}`;
}

function getVisibleTags(node: NodeView, tagsVisible: boolean) {
  return tagsVisible
    ? node.tags.slice(0, 3)
    : node.tags.filter((t) => t.kind === "purchase").slice(0, 2);
}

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
  showNetwork,
  fields,
  tagsVisible,
  reserveTagRow,
  onOpenNode,
}: {
  node: NodeView;
  index: number;
  net: NetworkView | undefined;
  netMode: HomeNetworkMode;
  showNetwork: boolean;
  fields: ThemeConfig["home"]["fields"];
  tagsVisible: boolean;
  reserveTagRow: boolean;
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
  const sparkTone =
    net?.unresponsive || (loss != null && loss >= 5)
      ? "bad"
      : pingTone(latency, net?.latencySeverity);

  const hasQuota =
    node.traffic.readState === "ok" &&
    (node.traffic.unlimited === true ||
      node.traffic.limit != null ||
      node.traffic.used != null);

  const hasExpiry = fields.expireTime && node.expiry.state !== "unset";
  const expiryText = hasExpiry
    ? formatCardExpiry(node.expiry, fm.expiry(node.expiry, "remaining").text)
    : "";
  const groupName = node.groups[0]?.name || "";
  const cores = node.cpu.cores ?? node.cpu.logicalCores;
  const cpuSpec = fields.resourceValues ? (cores != null ? `${cores} 核` : "—") : null;
  const memSpec = fields.resourceValues
    ? node.memory?.total != null
      ? fm.bytes(node.memory.total).text
      : "—"
    : null;
  const diskSpec = fields.resourceValues
    ? node.disk?.total != null
      ? fm.bytes(node.disk.total).text
      : "—"
    : null;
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
      className={`aura-card ${node.online ? "" : "is-offline"}`}
      data-node-sid={node.sid}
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

      {/* Header with Dejavu Hover-Orbiting Signal Orb */}
      <div className="aura-card-head">
        <div className="aura-card-title-wrap">
          <div className="aura-card-title-row">
            <RegionFlag region={node.region} size={14} />
            <span className="aura-card-name" title={node.name}>
              {node.name}
            </span>
          </div>
          {groupName && (
            <div className="aura-card-meta" title={groupName}>
              {groupName}
            </div>
          )}
        </div>

        <div className="aura-card-head-right">
          {!node.online && <span className="aura-card-off-tag">OFFLINE</span>}
          <span
            className={`cw-signal-orb ${node.online ? "" : "is-off"}`}
            title={healthHint}
          >
            <span className="cw-signal-core" />
          </span>
        </div>
      </div>

      {/* Unified 60fps Fluid Optical Meters (CPU Gold / MEM Ice / DSK Nebula) */}
      <div className="aura-meters-3">
        <SmoothMeter label="CPU" pct={cpu} tone={cpuTone === "good" ? "gold" : cpuTone} sub={cpuSpec} />
        <SmoothMeter label="MEM" pct={mem} tone={memTone === "good" ? "ice" : memTone} sub={memSpec} />
        <SmoothMeter label="DSK" pct={disk} tone={diskTone === "good" ? "nebula" : diskTone} sub={diskSpec} />
      </div>

      {/* Compact Speed + Uptime Hairline Band */}
      <div className="aura-net-well">
        <div className="aura-net-speeds">
          <SmoothValue
            value={node.net.inSpeed}
            format={(v) => fm.speed(Math.max(0, v)).text}
            prefix="↓ "
            epsilon={0.5}
            className="tone-gold"
          />
          <SmoothValue
            value={node.net.outSpeed}
            format={(v) => fm.speed(Math.max(0, v)).text}
            prefix="↑ "
            epsilon={0.5}
            className="tone-ice"
          />
        </div>
        <span className="aura-net-uptime" title="在线运行时长 / 距到期剩余时间">
          {fields.uptime
            ? node.online
              ? node.uptime != null
                ? `运行 ${fm.uptime(node.uptime, { style: "home" }).text}`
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
              <SmoothValue
                value={node.traffic.used}
                format={(v) => fm.bytes(Math.max(0, v)).text}
                epsilon={1}
              />
              {node.traffic.unlimited
                ? " / 不限量"
                : node.traffic.limit != null
                  ? ` / ${fm.bytes(node.traffic.limit).text}`
                  : ""}
            </span>
          </div>
          {node.traffic.usage != null && !node.traffic.unlimited && (
            <SmoothBar
              pct={node.traffic.usage}
              tone={toFluidTone(loadTone(node.traffic.usage, node.traffic.severity), "gold")}
              variant="quota"
            />
          )}
        </div>
      )}

      {/* Telemetry Footer */}
      {showNetwork && (
        <div className="aura-card-foot">
          {netMode === "isp" && net?.isps?.length ? (
            <div key="isp" className="aura-isp-grid cw-foot-swap">
              {net.isps.map((isp) => (
                <div key={isp.code} className="aura-isp-cell">
                  <span className="aura-isp-name">{isp.isp}</span>
                  <SmoothValue
                    value={isp.latencyMs}
                    format={(v) => fm.latency(Math.max(0, v)).text}
                    epsilon={0.08}
                    className={`aura-isp-ms tone-${pingTone(isp.latencyMs, isp.latencySeverity)}`}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div key="agg" className="aura-ping-foot cw-foot-swap">
              <div className="aura-ping-readout">
                <SmoothValue
                  value={latency}
                  format={(v) => fm.latency(Math.max(0, v)).text}
                  epsilon={0.08}
                  className={`aura-ping-ms tone-${pingTone(latency, net?.latencySeverity)}`}
                />
                {fields.packetLoss && loss != null && (
                  <SmoothValue
                    value={loss}
                    format={(v) => fm.loss(Math.max(0, v)).text}
                    epsilon={0.05}
                    className={`aura-ping-loss ${loss >= 5 ? "tone-bad" : ""}`}
                  />
                )}
              </div>

              <SmoothSparkline trend={trend} tone={sparkTone} />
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
  showNetwork,
  fields,
  tagsVisible,
  hasFilters,
  onResetFilters,
  sortBy,
  sortDir,
  onSortColumn,
  onOpenNode,
}: NodeGridProps) {
  const ds = getDs();
  const fm = ds.format;
  const gridRef = useRef<HTMLElement | null>(null);
  const tbodyRef = useRef<HTMLTableSectionElement | null>(null);

  const orderKey = nodes.map((n) => n.sid).join(",");

  useScrollReveal(gridRef, ".aura-card", `${viewMode}:${orderKey}`);
  useFlipGrid(viewMode === "cards" ? gridRef : tbodyRef, orderKey, {
    dataAttr: "node-sid",
    resetKey: viewMode,
    moveDuration: 420,
    enterDuration: 380,
    staggerMs: 32,
    maxStaggerItems: 9,
    enterScale: viewMode === "cards" ? 0.968 : 1,
    enterY: viewMode === "cards" ? 14 : 8,
  });

  if (nodes.length === 0) {
    return (
      <div className="aura-empty">
        <div>{hasFilters ? "当前筛选条件下暂无匹配节点" : "暂无可展示节点"}</div>
        {hasFilters && onResetFilters && (
          <button
            type="button"
            className="aura-pill-btn is-active"
            style={{ marginTop: 12 }}
            onClick={onResetFilters}
          >
            <RotateCcw size={12} />
            <span>重置全部筛选</span>
          </button>
        )}
      </div>
    );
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
              {showNetwork &&
                renderSortTh(netMode === "isp" ? "三网延迟 (电/联/移)" : "综合延迟", "latency")}
              {renderSortTh("周期流量", "remainingTraffic")}
              {fields.uptime && renderSortTh("在线时长", "uptime")}
            </tr>
          </thead>
          <tbody ref={tbodyRef}>
            {nodes.map((node) => {
              const net = networkMap[node.sid];
              const cpu = node.cpu.usage;
              const mem = node.memory?.usage ?? null;
              const disk = node.disk?.usage ?? null;

              return (
                <tr
                  key={node.sid}
                  data-node-sid={node.sid}
                  className="cw-signal-row"
                  onClick={() => onOpenNode(node.sid)}
                >
                  <td className="aura-col-sticky">
                    <div className="aura-td-node">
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
                      <SmoothBar
                        pct={cpu}
                        tone={toFluidTone(loadTone(cpu, node.cpu.severity), "gold")}
                        variant="table"
                      />
                      <SmoothValue
                        value={cpu}
                        format={(v) => `${Math.round(v)}%`}
                        epsilon={0.08}
                      />
                    </div>
                  </td>

                  <td className="aura-td-mono">
                    <div className="aura-td-bar">
                      <SmoothBar
                        pct={mem}
                        tone={toFluidTone(loadTone(mem, node.memory?.severity), "ice")}
                        variant="table"
                      />
                      <SmoothValue
                        value={mem}
                        format={(v) => `${Math.round(v)}%`}
                        epsilon={0.08}
                      />
                    </div>
                  </td>

                  <td className="aura-td-mono">
                    <SmoothValue
                      value={disk}
                      format={(v) => `${Math.round(v)}%`}
                      epsilon={0.08}
                    />
                  </td>

                  <td className="aura-td-mono tone-gold">
                    <SmoothValue
                      value={node.net.inSpeed}
                      format={(v) => fm.speed(Math.max(0, v)).text}
                      epsilon={0.5}
                    />
                  </td>
                  <td className="aura-td-mono tone-ice">
                    <SmoothValue
                      value={node.net.outSpeed}
                      format={(v) => fm.speed(Math.max(0, v)).text}
                      epsilon={0.5}
                    />
                  </td>

                  {showNetwork && (
                    <td className="aura-td-mono">
                      <span key={netMode} className="cw-foot-swap" style={{ display: "inline-block" }}>
                        {netMode === "isp" && net?.isps?.length ? (
                          net.isps.map((isp, idx) => (
                            <span key={isp.code}>
                              {idx > 0 && <span className="tone-muted"> / </span>}
                              <SmoothValue
                                value={isp.latencyMs}
                                format={(v) => fm.latency(Math.max(0, v)).text}
                                epsilon={0.08}
                                className={`tone-${pingTone(isp.latencyMs, isp.latencySeverity)}`}
                              />
                            </span>
                          ))
                        ) : (
                          <SmoothValue
                            value={net?.latencyMs}
                            format={(v) => fm.latency(Math.max(0, v)).text}
                            epsilon={0.08}
                            className={`tone-${pingTone(net?.latencyMs, net?.latencySeverity)}`}
                          />
                        )}
                      </span>
                    </td>
                  )}

                  <td className="aura-td-mono tone-muted">
                    <SmoothValue
                      value={node.traffic.used}
                      format={(v) => fm.bytes(Math.max(0, v)).text}
                      epsilon={1}
                    />
                    {node.traffic.limit != null && !node.traffic.unlimited
                      ? ` / ${fm.bytes(node.traffic.limit).text}`
                      : ""}
                  </td>

                  {fields.uptime && (
                    <td className="aura-td-mono tone-muted">
                      {node.online && node.uptime != null
                        ? fm.uptime(node.uptime, { style: "home" }).text
                        : "—"}
                    </td>
                  )}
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
    <section ref={gridRef} className="aura-grid" aria-label="服务器节点列表">
      {nodes.map((node, idx) => (
        <NodeCard
          key={node.sid}
          node={node}
          index={idx}
          net={networkMap[node.sid]}
          netMode={netMode}
          showNetwork={showNetwork}
          fields={fields}
          tagsVisible={tagsVisible}
          reserveTagRow={anyHasTags}
          onOpenNode={onOpenNode}
        />
      ))}
    </section>
  );
});
