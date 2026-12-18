import { ArrowDown, Pin, RotateCcw } from "lucide-react";
import { memo, useRef, type CSSProperties, type FocusEvent, type MouseEvent, type PointerEvent } from "react";
import type {
  HomeNetworkMode,
  NetworkView,
  NodeView,
  SortKey,
  ThemeConfig,
} from "../dstatus-theme";
import { useThemeSettings } from "../themeSettings";
import { getDs } from "../sdk";
import { useFlipGrid } from "../utils/flipGrid";
import { loadTone, pingTone } from "../utils/metrics";
import { formatNodeHealthReason, visibleNodeHealthReasons } from "../utils/nodeHealth";
import { useScrollReveal } from "../utils/scrollReveal";
import { CardNetwork } from "./CardNetwork";
import { RegionFlag } from "./RegionFlag";
import { SdkIcon } from "./SdkIcon";
import { MetricValue, SmoothBar, SmoothMeter, type FluidTone } from "./SmoothTelemetry";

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
  pinnedSet: Set<string>;
  onTogglePin: (sid: string) => void;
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

function openNodeFromClick(event: MouseEvent<HTMLElement>, sid: string, onOpenNode: (sid: string) => void) {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const sel = window.getSelection();
  if (sel && sel.type === "Range" && sel.toString().length > 0) {
    event.preventDefault();
    return;
  }
  event.preventDefault();
  onOpenNode(sid);
}

function expiryToneClass(severity: NodeView["expiry"]["severity"]): string {
  if (severity === "critical") return "tone-bad";
  if (severity === "warn") return "tone-warn";
  return "";
}

function NodeSpeed({ value, prefix = "", className = "" }: {
  value: NodeView["net"]["inSpeed"];
  prefix?: string;
  className?: string;
}) {
  const valid = value != null && Number.isFinite(value);
  const speed = getDs().format.speed(valid ? Math.max(0, value) : null);
  return (
    <span className={`aura-node-speed ${className}`} data-placeholder={prefix + speed.placeholder.text}>
      <span>{valid ? prefix + speed.text : "—"}</span>
    </span>
  );
}

function LossValue({ reading }: { reading?: Pick<NetworkView, "lossPct" | "lossSeverity"> }) {
  const fm = getDs().format;
  const severity = reading?.lossSeverity;
  const tone = severity === "critical" ? "tone-bad" : severity === "warn" ? "tone-warn" : "";
  return <span className={`aura-ping-loss ${tone}`} title="丢包率">{fm.loss(reading?.lossPct).text}</span>;
}

function NodeHealthLabel({ node, net, fields, showNetwork }: {
  node: NodeView;
  net?: NetworkView;
  fields: ThemeConfig["home"]["fields"];
  showNetwork: boolean;
}) {
  if (!node.online || node.health.level === "ok") return null;
  const reason = visibleNodeHealthReasons(node, fields, showNetwork)[0];
  const text = reason ? formatNodeHealthReason(reason, net) : getDs().format.state("health", node.health.level).text;
  return <span className={`aura-node-health-label tone-${node.health.level === "critical" ? "bad" : "warn"}`} title={text}>{text}</span>;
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
  isPinned,
  onTogglePin,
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
  isPinned: boolean;
  onTogglePin: (sid: string) => void;
  onOpenNode: (sid: string) => void;
}) {
  const ds = getDs();
  const fm = ds.format;
  const { cardGlow, compactCards } = useThemeSettings();
  const lightRef = useRef<HTMLSpanElement>(null);

  function moveLight(e: PointerEvent<HTMLElement>) {
    const light = lightRef.current;
    if (!light || e.pointerType === "touch") return;
    const rect = e.currentTarget.getBoundingClientRect();
    // Both gradients start centered. Keep their coordinates local to this decorative layer.
    const dx = Math.round(e.clientX - rect.left) - light.clientWidth / 2;
    const y = Math.round(e.clientY - rect.top);
    light.style.setProperty("--dx", `${dx}px`);
    light.style.setProperty("--dy", `${y}px`);
  }

  const cpu = node.cpu.usage;
  const mem = node.memory?.usage ?? null;
  const disk = node.fullestDisk?.percent ?? node.disk?.usage ?? null;

  const cpuTone = loadTone(cpu, node.cpu.severity);
  const memTone = loadTone(mem, node.memory?.severity);
  const diskTone = loadTone(disk, node.fullestDisk ? undefined : node.disk?.severity);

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
  const diskTotal = node.fullestDisk?.total ?? node.disk?.total;
  const diskSpec = fields.resourceValues
    ? diskTotal != null
      ? fm.bytes(diskTotal).text
      : "—"
    : null;
  const visibleTags = getVisibleTags(node, tagsVisible);
  const visibleReasons = visibleNodeHealthReasons(node, fields, showNetwork);

  const healthHint =
    !node.online
      ? node.lastOnlineAt
        ? fm.offline(node.lastOnlineAt).text
        : "节点离线"
      : visibleReasons.length > 0
        ? visibleReasons.map((r) => formatNodeHealthReason(r, net)).join(" / ")
        : node.health.level === "ok" ? "在线运行" : fm.state("health", node.health.level).text;

  return (
    <article
      className={`aura-card ${node.online ? "" : "is-offline"} ${isPinned ? "is-pinned" : ""}`}
      data-node-sid={node.sid}
      style={{ "--card-i": Math.min(index, 11) } as CSSProperties}
      onPointerMove={cardGlow ? moveLight : undefined}
      onClick={(event) => openNodeFromClick(event, node.sid, onOpenNode)}
    >
      {cardGlow && <span ref={lightRef} className="aura-card-light" aria-hidden="true" />}

      {/* Header with Dejavu Hover-Orbiting Signal Orb */}
      <div className="aura-card-head">
        <div className="aura-card-title-wrap">
          <div className="aura-card-title-row">
            <RegionFlag region={node.region} size={14} />
            <a className="aura-card-name" href={ds.router.href("node", { sid: node.sid })} title={node.name}>
              {node.name}
            </a>
          </div>
          <div className="aura-card-meta">
            <NodeHealthLabel node={node} net={net} fields={fields} showNetwork={showNetwork} />
            {groupName && <span className="aura-card-group" title={groupName}>{groupName}</span>}
            {node.protocol && (
              <span className="aura-card-proto">{fm.protocol(node.protocol).text}</span>
            )}
          </div>
        </div>

        <div className="aura-card-head-right">
          {!node.online && <span className="aura-card-off-tag">OFFLINE</span>}
          <button
            type="button"
            className={`aura-pin-btn ${isPinned ? "is-pinned" : ""}`}
            aria-pressed={isPinned}
            aria-label={isPinned ? `取消置顶 ${node.name}` : `置顶 ${node.name}`}
            title={isPinned ? "取消本机置顶" : "本机置顶该节点"}
            onClick={(event) => {
              event.stopPropagation();
              onTogglePin(node.sid);
            }}
          >
            <Pin size={11} />
          </button>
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
          <NodeSpeed value={node.net.inSpeed} prefix="↓ " className="tone-gold" />
          <NodeSpeed value={node.net.outSpeed} prefix="↑ " className="tone-ice" />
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
      {reserveTagRow && (!compactCards || visibleTags.length > 0) && (
        <div className="aura-card-tags">
          {visibleTags.length > 0 ? (
            visibleTags.map((t, idx) => (
              <span
                key={`${t.name}-${idx}`}
                className={`aura-card-tag ${t.kind === "purchase" ? "is-gold" : ""}`}
              >
                {t.icon && <SdkIcon name={t.icon} size={10} />}
                <span>{t.name}</span>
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
              <MetricValue
                value={node.traffic.used}
                format={(v) => fm.bytes(Math.max(0, v), node.traffic.unitBase).text}
              />
              {node.traffic.unlimited
                ? " / 不限量"
                : node.traffic.limit != null
                  ? ` / ${fm.bytes(node.traffic.limit, node.traffic.unitBase).text}`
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

      {showNetwork && <CardNetwork net={net} mode={netMode} fields={fields} />}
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
  pinnedSet,
  onTogglePin,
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
    trackItemResizes: viewMode === "cards",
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
        aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : undefined}
      >
        <button type="button" className="aura-th-sort-inner" onClick={() => onSortColumn(key)}>
          <span>{label}</span>
          <ArrowDown
            size={11}
            className={`tone-gold cw-sort-arrow ${active && sortDir === "asc" ? "is-asc" : ""}`}
            aria-hidden="true"
          />
        </button>
      </th>
    );
  };

  if (viewMode === "list") {
    const revealFocusedCell = (event: FocusEvent<HTMLDivElement>) => {
      const container = event.currentTarget;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target || target.closest(".aura-col-sticky")) return;
      const sticky = container.querySelector<HTMLElement>(".aura-col-sticky");
      const stickyRight = sticky ? sticky.getBoundingClientRect().right : container.getBoundingClientRect().left;
      const rect = target.getBoundingClientRect();
      const box = container.getBoundingClientRect();
      const pad = 8;
      if (rect.left < stickyRight + pad) {
        container.scrollLeft = Math.max(0, container.scrollLeft - (stickyRight + pad - rect.left));
      } else if (rect.right > box.right - pad) {
        container.scrollLeft += rect.right - (box.right - pad);
      }
    };

    return (
      <div className="aura-table-wrap" onFocusCapture={revealFocusedCell}>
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
              {showNetwork && fields.latency &&
                renderSortTh(netMode === "isp" ? "综合 / 三网延迟" : "综合延迟", "latency")}
              {showNetwork && fields.packetLoss &&
                renderSortTh(netMode === "isp" ? "综合 / 三网丢包" : "综合丢包", "loss")}
              {renderSortTh("周期剩余", "remainingTraffic")}
              {fields.uptime && renderSortTh("在线时长", "uptime")}
            </tr>
          </thead>
          <tbody ref={tbodyRef}>
            {nodes.map((node, rowIdx) => {
              const net = networkMap[node.sid];
              const cpu = node.cpu.usage;
              const mem = node.memory?.usage ?? null;
              const disk = node.fullestDisk?.percent ?? node.disk?.usage ?? null;

              return (
                <tr
                  key={node.sid}
                  data-node-sid={node.sid}
                  style={{ "--row-i": Math.min(rowIdx, 12) } as CSSProperties}
                  className="cw-signal-row"
                  onClick={(event) => openNodeFromClick(event, node.sid, onOpenNode)}
                >
                  <td className="aura-col-sticky">
                    <div className="aura-td-node">
                      <button
                        type="button"
                        className={`aura-pin-btn is-sm ${pinnedSet.has(node.sid) ? "is-pinned" : ""}`}
                        aria-pressed={pinnedSet.has(node.sid)}
                        aria-label={pinnedSet.has(node.sid) ? `取消置顶 ${node.name}` : `置顶 ${node.name}`}
                        title={pinnedSet.has(node.sid) ? "取消本机置顶" : "本机置顶该节点"}
                        onClick={(event) => {
                          event.stopPropagation();
                          onTogglePin(node.sid);
                        }}
                      >
                        <Pin size={10} />
                      </button>
                      <span className={`cw-signal-orb is-sm ${node.online ? "" : "is-off"}`}>
                        <span className="cw-signal-core" />
                      </span>
                      <RegionFlag region={node.region} size={13} />
                      <a className="aura-td-node-name" href={ds.router.href("node", { sid: node.sid })} title={node.name}>
                        {node.name}
                      </a>
                    </div>
                  </td>

                  <td className="aura-td-mono aura-td-health">
                    <div className="aura-td-health-status">
                      <span className={node.online ? "tone-good" : "tone-bad"}>
                        {node.online ? "ONLINE" : "OFFLINE"}
                      </span>
                      <NodeHealthLabel node={node} net={net} fields={fields} showNetwork={showNetwork} />
                    </div>
                  </td>

                  <td className="aura-td-mono">
                    <div className="aura-td-bar">
                      <SmoothBar
                        pct={cpu}
                        tone={toFluidTone(loadTone(cpu, node.cpu.severity), "gold")}
                        variant="table"
                      />
                      <MetricValue
                        value={cpu}
                        format={(v) => `${Math.round(v)}%`}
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
                      <MetricValue
                        value={mem}
                        format={(v) => `${Math.round(v)}%`}
                      />
                    </div>
                  </td>

                  <td className="aura-td-mono">
                    <MetricValue
                      value={disk}
                      format={(v) => `${Math.round(v)}%`}
                    />
                  </td>

                  <td className="aura-td-mono tone-gold">
                    <NodeSpeed value={node.net.inSpeed} />
                  </td>
                  <td className="aura-td-mono tone-ice">
                    <NodeSpeed value={node.net.outSpeed} />
                  </td>

                  {showNetwork && fields.latency && (
                    <td className="aura-td-mono">
                      <span key={netMode} className="cw-foot-swap" style={{ display: "inline-block" }}>
                        {netMode === "isp" && net?.isps?.some((isp) => isp.latencyMs != null) ? (
                          <div className="aura-tbl-isp-stack">
                            <div className="aura-tbl-isp-agg">
                              <MetricValue
                                value={net?.latencyMs}
                                format={(v) => fm.latency(Math.max(0, v)).text}
                                className={`tone-${pingTone(net?.latencyMs, net?.latencySeverity)}`}
                              />
                              <span className="aura-tbl-fallback-tag">综合</span>
                            </div>
                            <div className="aura-tbl-isp-sub">
                              {net.isps.map((isp, idx) => (
                                <span key={isp.code} title={isp.isp}>
                                  {idx > 0 && <span className="tone-muted"> / </span>}
                                  <MetricValue
                                    value={isp.latencyMs}
                                    format={(v) => fm.latency(Math.max(0, v)).text}
                                    className={`tone-${pingTone(isp.latencyMs, isp.latencySeverity)}`}
                                  />
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <span className="aura-tbl-fallback-net">
                            <MetricValue
                              value={net?.latencyMs}
                              format={(v) => fm.latency(Math.max(0, v)).text}
                              className={`tone-${pingTone(net?.latencyMs, net?.latencySeverity)}`}
                            />
                            {netMode === "isp" && net?.latencyMs != null && (
                              <span className="aura-tbl-fallback-tag">综合</span>
                            )}
                          </span>
                        )}
                      </span>
                    </td>
                  )}

                  {showNetwork && fields.packetLoss && (
                    <td className="aura-td-mono">
                      <span key={netMode} className="cw-foot-swap" style={{ display: "inline-block" }}>
                        {netMode === "isp" && net?.isps?.some((isp) => isp.lossPct != null) ? (
                          <div className="aura-tbl-isp-stack">
                            <div className="aura-tbl-isp-agg">
                              <LossValue reading={net} />
                              <span className="aura-tbl-fallback-tag">综合</span>
                            </div>
                            <div className="aura-tbl-isp-sub">
                              {net.isps.map((isp, index) => (
                                <span key={isp.code} title={isp.isp}>
                                  {index > 0 && <span className="tone-muted"> / </span>}
                                  <LossValue reading={isp} />
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <span className="aura-tbl-fallback-net">
                            <LossValue reading={net} />
                            {netMode === "isp" && net?.lossPct != null && (
                              <span className="aura-tbl-fallback-tag">综合</span>
                            )}
                          </span>
                        )}
                      </span>
                    </td>
                  )}

                  <td className="aura-td-mono tone-muted">
                    {node.traffic.unlimited ? (
                      <span>
                        <span className="tone-good">不限量</span>
                        {node.traffic.used != null && (
                          <span className="aura-tbl-traffic-sub">
                            {" "}· 已用 {fm.bytes(Math.max(0, node.traffic.used), node.traffic.unitBase).text}
                          </span>
                        )}
                      </span>
                    ) : node.traffic.limit != null && node.traffic.usage != null ? (
                      <span className="aura-tbl-traffic-cell">
                        <span className={`aura-tbl-rem-pct tone-${loadTone(node.traffic.usage, node.traffic.severity)}`}>
                          剩 {Math.max(0, Math.round(100 - node.traffic.usage))}%
                        </span>
                        <span className="aura-tbl-traffic-sub">
                          <MetricValue
                            value={node.traffic.used}
                            format={(v) => fm.bytes(Math.max(0, v), node.traffic.unitBase).text}
                          />
                          {` / ${fm.bytes(node.traffic.limit, node.traffic.unitBase).text}`}
                        </span>
                      </span>
                    ) : (
                      <>
                        <MetricValue
                          value={node.traffic.used}
                          format={(v) => fm.bytes(Math.max(0, v), node.traffic.unitBase).text}
                        />
                        {node.traffic.limit != null
                          ? ` / ${fm.bytes(node.traffic.limit, node.traffic.unitBase).text}`
                          : ""}
                      </>
                    )}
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
    <section ref={gridRef} className="aura-grid" data-network={showNetwork} aria-label="服务器节点列表">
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
          isPinned={pinnedSet.has(node.sid)}
          onTogglePin={onTogglePin}
          onOpenNode={onOpenNode}
        />
      ))}
    </section>
  );
});
