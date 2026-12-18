import { defaultCurves } from "../utils/networkCurves";
import { reduceMotion } from "../themeSettings";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Globe,
  HardDrive,
  Network,
  RotateCcw,
  Search,
  Server,
  Shield,
  ShoppingBag,
  Tv,
  X,
} from "lucide-react";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChartPendingStatus } from "../components/ChartPendingStatus";
import { FluidCollapse, FluidHeightBox } from "../components/FluidHeightBox";
import { InteractiveChart } from "../components/InteractiveChart";
import { ResourceNotice } from "../components/ResourceNotice";
import { RegionFlag } from "../components/RegionFlag";
import { SdkIcon } from "../components/SdkIcon";
import { SlidingPillGroup } from "../components/SlidingPillGroup";
import { SmoothBar, MetricValue } from "../components/SmoothTelemetry";
import { TargetChipReadout } from "../components/TargetChipReadout";
import { useChartPointer } from "../components/useChartPointer";
import { useRangeLift } from "../components/useRangeLift";
import { setRouteRange, setRouteTab } from "../utils/routeQuery";
import { LINE_COLORS, useSeriesPalette } from "../utils/seriesPalette";
import { useFlipGrid } from "../utils/flipGrid";
import type {
  CurrentTargetValue,
  DiskHistoryRange,
  HistoryRange,
  IpRiskLevel,
  IpSignal,
  NetworkQualityRange,
  NetworkTarget,
  NodeNetworkSummary,
  NodeTab,
  NodeView,
  NodeDetailValue,
  PlatformKind,
  Resource,
  RouteParams,
  ResourceStore,
  NodeNetworkHistoryValue,
  TrafficBucket,
  PlatformView,
  StreamingFamilyValue,
  TrafficGranularity,
} from "../dstatus-theme";
import { getDs, useDisplayedWindow, useResource, useStore } from "../sdk";
import { usePageReveal, type PageRevealMode } from "../utils/coldReveal";
import { getNodeRegion, loadTone, pingTone, severityToTone } from "../utils/metrics";

interface NodePageProps {
  sid: string;
  requestedTab?: NodeTab;
  query?: RouteParams["query"];
  hideCash?: boolean;
  pageTransitions?: boolean;
  revealMode?: PageRevealMode;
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

const DISK_RANGES: { key: DiskHistoryRange; label: string }[] = [
  { key: "7d", label: "7天" },
  { key: "30d", label: "30天" },
  { key: "90d", label: "90天" },
  { key: "all", label: "全部" },
];

const DISK_CURVE_COLORS = ["#a994e8", "#f0b35a", "#7daef2", "#7ec9a9"];
const DANGER_IP_SIGNALS = new Set<IpSignal["kind"]>(["threat", "attacker", "abuser"]);

type StreamTab = "popular" | "all" | "ai" | "changes";
type StreamStatusFilter = "all" | PlatformKind;

function resolveRiskMeta(
  risk: { state: "known" | "unknown"; score: number | null; level: IpRiskLevel },
  fm: ReturnType<typeof getDs>["format"],
): { text: string; tone: string; level: IpRiskLevel } {
  let level: IpRiskLevel = risk.state === "unknown" ? "unknown" : risk.level;
  if (level === "unknown" && risk.state === "known" && typeof risk.score === "number" && Number.isFinite(risk.score)) {
    level = risk.score >= 70 ? "high" : risk.score >= 40 ? "medium" : "low";
  }
  const tones = { low: "tone-good", medium: "tone-warn", high: "tone-bad", unknown: "tone-muted" };
  let text = fm.state("risk", level).text;
  if (level === "high" && risk.score != null && risk.score >= 80) {
    text = "极高风险";
  }
  return { text, tone: tones[level], level };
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

function isPlatformChanged(p: PlatformView): boolean {
  return p.change === "gained" || p.change === "lost" || p.change === "other";
}

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

function toLossSeries(successPct: (number | null)[]): (number | null)[] {
  return successPct.map((s) =>
    typeof s === "number" && Number.isFinite(s) ? Math.max(0, Math.min(100, 100 - s)) : null,
  );
}

function MetricRing({
  pct,
  color,
  label,
}: {
  pct: number | null | undefined;
  color: string;
  label: string;
}) {
  const clamped = pct != null && Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  const r = 21;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);
  return (
    <div className="aura-ring" aria-hidden="true">
      <svg viewBox="0 0 52 52" className="aura-ring-svg">
        <circle cx="26" cy="26" r={r} className="aura-ring-track" />
        <circle
          cx="26"
          cy="26"
          r={r}
          className="aura-ring-arc"
          stroke={color}
          strokeDasharray={c.toFixed(2)}
          strokeDashoffset={offset.toFixed(2)}
        />
      </svg>
      <span className="aura-ring-lbl">{label}</span>
    </div>
  );
}

function EmptyResource({ resource, emptyText }: {
  resource: Resource<unknown> & { refresh: () => Promise<unknown> };
  emptyText: string;
}) {
  const fm = getDs().format;
  const message = resource.availability !== "ok" ? fm.availability(resource.availability).text
    : resource.error ? fm.error(resource.error).text
    : resource.phase === "loading" ? fm.state("read", "loading").text : emptyText;
  return <div className="aura-net-empty tone-muted" role="status">
    {message}
    {resource.availability === "ok" && resource.error &&
      <button type="button" className="aura-pill-btn" onClick={() => void resource.refresh()}>重试</button>}
  </div>;
}

function NetworkStats({ netSummary }: { netSummary?: NodeNetworkSummary | null }) {
  const fm = getDs().format;
  return (
    <div className="aura-net-stats-row">
      {netSummary?.percentiles.p50 != null && (
        <div className="aura-net-stat">
          <span>P50</span>
          <strong>
            <MetricValue
              value={netSummary.percentiles.p50}
              format={(v) => fm.latency(Math.max(0, v)).text}
            />
          </strong>
        </div>
      )}
      <div className="aura-net-stat">
        <span>P95</span>
        <strong className="tone-gold">
          <MetricValue
            value={netSummary?.percentiles.p95}
            format={(v) => fm.latency(Math.max(0, v)).text}
          />
        </strong>
      </div>
      {netSummary?.percentiles.p99 != null && (
        <div className="aura-net-stat">
          <span>P99</span>
          <strong className="tone-bad">
            <MetricValue
              value={netSummary.percentiles.p99}
              format={(v) => fm.latency(Math.max(0, v)).text}
            />
          </strong>
        </div>
      )}
      <div className="aura-net-stat">
        <span>均延</span>
        <strong className={`tone-${pingTone(netSummary?.latencyMs)}`}>
          <MetricValue
            value={netSummary?.latencyMs}
            format={(v) => fm.latency(Math.max(0, v)).text}
          />
        </strong>
      </div>
      <div className="aura-net-stat">
        <span>丢包</span>
        <strong
          className={
            netSummary?.lossPct != null && netSummary?.lossPct >= 5
              ? "tone-bad"
              : netSummary?.lossPct != null && netSummary?.lossPct >= 0.5
                ? "tone-warn"
                : ""
          }
        >
          <MetricValue
            value={netSummary?.lossPct}
            format={(v) => fm.loss(Math.max(0, v)).text}
          />
        </strong>
      </div>
      <div className="aura-net-stat">
        <span>抖动</span>
        <strong>
          <MetricValue
            value={netSummary?.jitterMs}
            format={(v) => fm.latency(Math.max(0, v)).text}
          />
        </strong>
      </div>
      {netSummary?.percentiles.count != null && netSummary.percentiles.count > 0 && (
        <div className="aura-net-stat">
          <span>样本</span>
          <strong className="tone-muted">{netSummary.percentiles.count}</strong>
        </div>
      )}
    </div>
  );
}

function ComparisonStats({ store, scope }: { store: ResourceStore<NodeNetworkHistoryValue>; scope: string }) {
  const result = useResource(store);
  const pending = result.availability === "ok" && !result.error && result.phase === "loading" && !result.data;
  const displayed = useDisplayedWindow(scope, result.availability === "ok" ? result.data : null, pending);
  if (result.availability !== "ok" || (result.error && !displayed) || (!displayed && !pending)) {
    return <EmptyResource resource={result} emptyText="当前时段暂无线路统计" />;
  }
  return <>
    <ResourceNotice resource={result} label="线路对比" />
    <NetworkStats netSummary={displayed?.summary} />
  </>;
}

interface TargetChoice {
  id: string;
  name: string;
  probeType?: NetworkTarget["probeType"];
  live?: CurrentTargetValue;
}

// Live and archive IDs can use different namespaces. Never pair duplicates by name or order.
// Keep stable archive directory order when live telemetry arrives later so focused/selected chips never jump.
function targetChoices(live: CurrentTargetValue[], archive: NetworkTarget[]): TargetChoice[] {
  const liveIds = new Set(live.map((t) => t.targetId));
  const liveNames = new Map<string, number>();
  for (const t of live) liveNames.set(t.name, (liveNames.get(t.name) ?? 0) + 1);
  const byId = new Map(archive.map((t) => [t.id, t]));
  const byName = new Map<string, NetworkTarget | null>();
  for (const t of archive) {
    byName.set(t.name, byName.has(t.name) ? null : t);
  }

  const matchedLiveByArchiveId = new Map<string, CurrentTargetValue>();
  const unmatchedLive: CurrentTargetValue[] = [];
  for (const t of live) {
    const exact = byId.get(t.targetId);
    const named = byName.get(t.name);
    const match = exact ?? (liveNames.get(t.name) === 1 && named && !liveIds.has(named.id) ? named : null);
    if (match && !matchedLiveByArchiveId.has(match.id)) {
      matchedLiveByArchiveId.set(match.id, t);
    } else if (!match && !byName.has(t.name)) {
      unmatchedLive.push(t);
    }
  }

  const choices: TargetChoice[] = archive.map((t) => ({
    id: t.id,
    name: t.name,
    probeType: t.probeType,
    live: matchedLiveByArchiveId.get(t.id),
  }));
  for (const t of unmatchedLive) {
    choices.push({ id: t.targetId, name: t.name, live: t });
  }
  const nameOrdinals = new Map<string, number>();
  for (const choice of choices) {
    if (byName.get(choice.name) !== null) continue;
    const n = (nameOrdinals.get(choice.name) ?? 0) + 1;
    nameOrdinals.set(choice.name, n);
    choice.name = `${choice.name} · ${n}`;
  }
  return choices;
}

function bucketHasSample(bucket: TrafficBucket) {
  return (bucket.state === "ok" || bucket.state === "partial") && (bucket.in != null || bucket.out != null);
}

const TrafficBarChart = memo(function TrafficBarChart({
  sid,
  trafficGran,
  displayedGran,
  trafficBuckets,
  maxBucketTotal,
  trafficPending,
  phase,
  errorText,
  unitBase,
}: {
  sid: string;
  trafficGran: TrafficGranularity;
  displayedGran: TrafficGranularity;
  trafficBuckets: TrafficBucket[];
  maxBucketTotal: number;
  trafficPending: boolean;
  phase: "loading" | "ready";
  errorText: string | null;
  unitBase: 1000 | 1024;
}) {
  const fm = getDs().format;
  const selectionKey = `${sid}:${trafficGran}:${displayedGran}:${trafficBuckets[0]?.startAt ?? ""}`;
  const { ref: barsRef, selected: hoveredIdx, handlers } = useChartPointer(
    trafficBuckets.length,
    "bucket",
    selectionKey,
  );
  useRangeLift(barsRef, trafficBuckets.length ? displayedGran : undefined);
  const [tipPlace, setTipPlace] = useState<"above" | "below" | "inside">("above");
  const [mobFloatAbove, setMobFloatAbove] = useState(false);
  const [mobHeadOffset, setMobHeadOffset] = useState(42);
  const mobReadoutRef = useRef<HTMLDivElement | null>(null);
  const hoveredBucket = hoveredIdx != null ? trafficBuckets[hoveredIdx] ?? null : null;
  const pct = hoveredIdx != null && trafficBuckets.length > 0
    ? ((hoveredIdx + 0.5) / trafficBuckets.length) * 100
    : 50;

  useLayoutEffect(() => {
    if (hoveredIdx == null) {
      setMobFloatAbove(false);
      return;
    }
    const syncPlace = () => {
      const el = barsRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const headerEdge = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--aura-header-edge")) || 60;
      const spaceAbove = rect.top - headerEdge;
      const spaceBelow = window.innerHeight - rect.bottom;
      if (spaceAbove >= 46) {
        setTipPlace("above");
      } else if (spaceBelow >= 44) {
        setTipPlace("below");
      } else {
        setTipPlace("inside");
      }
      const mobEl = mobReadoutRef.current;
      if (mobEl && window.innerWidth <= 560) {
        const mobRect = mobEl.getBoundingClientRect();
        const headEl = el.closest(".cw-thist-box")?.querySelector<HTMLElement>(".cw-thist-head");
        const headH = headEl ? Math.ceil(headEl.getBoundingClientRect().height) : 34;
        const neededOffset = headH + 10;
        setMobHeadOffset(neededOffset);
        // When the bars sit near the bottom edge of the mobile screen, place the floating tip
        // ABOVE cw-thist-head so BOTH the bars AND the period buttons stay 100% uncovered & single-tap ready.
        setMobFloatAbove(mobRect.bottom > window.innerHeight - 4 && spaceAbove >= neededOffset + 42);
      } else {
        setMobFloatAbove(false);
      }
    };
    syncPlace();
    window.addEventListener("scroll", syncPlace, { passive: true });
    window.addEventListener("resize", syncPlace, { passive: true });
    return () => {
      window.removeEventListener("scroll", syncPlace);
      window.removeEventListener("resize", syncPlace);
    };
  }, [hoveredIdx]);

  const renderReadoutContent = (b: TrafficBucket) => (
    <>
      <span className="tone-muted">
        {fm.dateTime(b.startAt, displayedGran === "hour" ? "time" : "date", b.timeZone ?? undefined).text}
      </span>
      <span className="cw-bar-tip-sep">·</span>
      {b.state === "partial" && <span className="tone-warn">部分采样</span>}
      {bucketHasSample(b) ? (
        <>
          <span className="tone-gold">↓ {fm.bytes(b.in ?? null, unitBase).text}</span>
          <span className="cw-bar-tip-sep">/</span>
          <span className="tone-ice">↑ {fm.bytes(b.out ?? null, unitBase).text}</span>
        </>
      ) : (
        <span>{fm.state("read", b.state === "partial" || b.state === "ok" ? "no-data" : b.state).text}</span>
      )}
    </>
  );

  return (
    <div className="cw-thist-wrap" inert={trafficPending} aria-busy={trafficPending}>
      <div className="cw-thist-stage">
        <div
          ref={barsRef}
          className="cw-thist-bars"
          data-chart-hover-guard="true"
          {...handlers}
          role="group"
          aria-label="流量趋势，用左右方向键查看各时段，Esc 关闭提示"
          style={{ "--bucket-count": Math.max(1, trafficBuckets.length) } as CSSProperties}
        >
          {!trafficBuckets.length && (
            <span className="tone-muted">
              {phase === "loading"
                ? "正在加载流量趋势…"
                : errorText || "当前时段暂无流量记录"}
            </span>
          )}
          {trafficBuckets.map((b, idx) => {
            const inV = b.in ?? 0;
            const outV = b.out ?? 0;
            const total = inV + outV;
            const hPct = Math.max(2, Math.round((total / maxBucketTotal) * 100));
            const inShare = total > 0 ? Math.round((inV / total) * 100) : 0;
            return (
              <div
                key={idx}
                data-state={b.state}
                className={`cw-thist-col ${b.current ? "is-cur" : ""} ${hoveredIdx === idx ? "is-hovered" : ""}`}
              >
                {bucketHasSample(b) && total > 0 ? (
                  <div className="cw-thist-bar" style={{ height: `${hPct}%`, opacity: b.state === "partial" ? 0.65 : 1 }}>
                    <span className="cw-thist-out" style={{ height: `${100 - inShare}%` }} />
                    <span className="cw-thist-in" style={{ height: `${inShare}%` }} />
                  </div>
                ) : (
                  <span className={b.state === "error" ? "tone-bad" : "tone-muted"}>
                    {bucketHasSample(b) ? "0" : b.state === "pending" ? "…" : b.state === "error" ? "×" : "–"}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {hoveredBucket && (
          <div
            role="status"
            className={`cw-bar-tip cw-thist-tip ${tipPlace === "below" ? "is-below" : tipPlace === "inside" ? "is-inside" : ""} ${mobFloatAbove ? "is-mob-float" : ""}`}
            style={{ "--bucket-position": `${pct}%`, "--thist-head-offset": `${mobHeadOffset}px` } as CSSProperties}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            {renderReadoutContent(hoveredBucket)}
          </div>
        )}
      </div>
      {/* Narrow mobile inline readout sits BELOW the bars so scrolling bars near the sticky header never hides it */}
      <div
        ref={mobReadoutRef}
        role="status"
        aria-live="polite"
        aria-hidden={mobFloatAbove || undefined}
        className={`cw-thist-mob-readout ${hoveredBucket ? "is-active" : ""} ${mobFloatAbove ? "is-suppressed" : ""}`}
      >
        {hoveredBucket ? (
          renderReadoutContent(hoveredBucket)
        ) : (
          <span className="tone-muted">
            {trafficBuckets.length > 0 ? "轻触柱条查看各时段收发流量" : "\u00a0"}
          </span>
        )}
      </div>
    </div>
  );
});

function PlatformTimeline({
  platformId,
  platformName,
  timeline,
}: {
  platformId: string;
  platformName: string;
  timeline: PlatformView["timeline"];
}) {
  const fm = getDs().format;
  const sig = `${platformId}:${timeline.length}:${timeline[timeline.length - 1]?.checkedAt ?? 0}`;
  const { ref, selected, handlers } = useChartPointer(timeline.length, "bucket", sig);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [tipBelow, setTipBelow] = useState(false);
  const [tipShiftX, setTipShiftX] = useState(0);
  const active = selected != null ? timeline[selected] : null;
  const activePct = selected != null && timeline.length > 0 ? ((selected + 0.5) / timeline.length) * 100 : 50;
  const activeTone =
    active?.result?.kind === "ok"
      ? "tone-good"
      : active?.result?.kind === "partial"
        ? "tone-warn"
        : active?.result?.kind === "no"
          ? "tone-bad"
          : "tone-muted";

  useLayoutEffect(() => {
    if (selected == null) {
      setTipShiftX(0);
      return;
    }
    const clampTip = () => {
      const tip = tipRef.current;
      const bar = ref.current;
      if (!tip || !bar) return;
      const barRect = bar.getBoundingClientRect();
      const headerEdge = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--aura-header-edge")) || 60;
      setTipBelow(barRect.top - headerEdge < 46);
      tip.style.setProperty("--tl-shift-x", "0px");
      const rect = tip.getBoundingClientRect();
      const pad = 10;
      let shift = 0;
      if (rect.right > window.innerWidth - pad) shift = window.innerWidth - pad - rect.right;
      if (rect.left + shift < pad) shift = pad - rect.left;
      const rounded = Math.round(shift);
      tip.style.setProperty("--tl-shift-x", `${rounded}px`);
      setTipShiftX(rounded);
    };
    clampTip();
    window.addEventListener("resize", clampTip, { passive: true });
    window.addEventListener("scroll", clampTip, { passive: true });
    return () => {
      window.removeEventListener("resize", clampTip);
      window.removeEventListener("scroll", clampTip);
    };
  }, [selected, ref]);

  return (
    <div className="aura-stream-tl-wrap">
      <div
        ref={ref}
        className="aura-stream-tl"
        role="group"
        aria-label={`${platformName} 近期 ${timeline.length} 次检测记录，可用左右方向键或触摸查看`}
        {...handlers}
      >
        {timeline.map((step, sIdx) => {
          const sKind = step.result?.kind ?? "unknown";
          const tip = step.result
            ? `${fm.dateTime(step.checkedAt, "datetime").text} · ${fm.state("platform", step.result.status).text}${step.result.region ? ` (${step.result.region})` : ""}`
            : `${fm.dateTime(step.checkedAt, "datetime").text} · 无样本`;
          return (
            <span
              key={`${step.checkedAt}-${sIdx}`}
              className={`aura-stream-tl-dot is-${sKind} ${selected === sIdx ? "is-hovered" : ""}`}
              title={tip}
            />
          );
        })}
      </div>
      {active && (
        <div
          ref={tipRef}
          className={`aura-stream-tl-tip ${tipBelow ? "is-below" : ""}`}
          role="status"
          aria-live="polite"
          style={
            {
              "--tl-pos": `${activePct}%`,
              "--tl-shift-x": `${tipShiftX}px`,
            } as CSSProperties
          }
        >
          <span className="tone-muted">{fm.dateTime(active.checkedAt, "datetime").text}</span>
          <span className="cw-bar-tip-sep">·</span>
          <span className={activeTone}>
            {active.result
              ? `${fm.state("platform", active.result.status).text}${active.result.region ? ` · ${active.result.region}` : ""}`
              : "无样本"}
          </span>
        </div>
      )}
      <div className="aura-stream-tl-readout" aria-hidden="true">
        <span className="tone-muted">近 {timeline.length} 次检测</span>
      </div>
    </div>
  );
}

export function NodePage({ sid, requestedTab, query, hideCash = false, pageTransitions = true, revealMode = "off" }: NodePageProps) {
  const ds = getDs();
  const fm = ds.format;
  const configRes = useResource(ds.configuration);
  const config = configRes.data ?? ds.config;
  const rangesVal = useStore(ds.networkQuality.ranges);
  const availNetRanges = rangesVal.available;
  const nodesDirRes = useResource(ds.nodes);
  const allNodes = nodesDirRes.availability === "ok" ? nodesDirRes.data?.list ?? [] : [];

  const isTabEnabled = (tab: (typeof config.nodePage.tabs)[number]) =>
    tab.availability === "ok" &&
    (tab.id === "overview" ||
      (tab.id === "network-quality" && config.nodePage.networkQuality) ||
      (tab.id === "ip-info" && config.nodePage.ipInfo));

  // Tabs shown in the top-right segmented tablist (strictly respects admin `visible` toggle).
  const visibleTabs = config.nodePage.tabs.filter((tab) => isTabEnabled(tab) && tab.visible);
  // Tabs accessible to render (includes a directly linked hidden tab if its availability is ok).
  const accessibleTabs = config.nodePage.tabs.filter(
    (tab) => isTabEnabled(tab) && (tab.visible || tab.id === requestedTab),
  );
  const showOverview = accessibleTabs.some((tab) => tab.id === "overview");
  const showNetTab = accessibleTabs.some((tab) => tab.id === "network-quality");
  const showIpTab = accessibleTabs.some((tab) => tab.id === "ip-info");

  const defaultTab: NodeTab =
    requestedTab && accessibleTabs.some((t) => t.id === requestedTab)
      ? requestedTab
      : visibleTabs[0]?.id ?? accessibleTabs[0]?.id ?? "overview";

  const [activeTab, setActiveTab] = useState<NodeTab>(defaultTab);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [swShiftX, setSwShiftX] = useState(0);
  const [swAbove, setSwAbove] = useState(false);
  const [pressedArrow, setPressedArrow] = useState<"prev" | "next" | null>(null);
  const pressedTimerRef = useRef<number | null>(null);
  const navIntentRef = useRef<{ targetSid: string; dir: "prev" | "next" | "jump" } | null>(null);
  const pendingNodeNavRef = useRef<{ targetSid: string; href: string; ts: number } | null>(null);
  const paneAnimSeqRef = useRef(0);
  const paneAnimIntentRef = useRef<{
    kind: "tab-next" | "tab-prev" | "prev" | "next" | "jump";
    token: number;
  } | null>(null);
  const consumedPaneTokenRef = useRef(0);
  const userSwitchedTabRef = useRef(false);
  const switcherRef = useRef<HTMLDivElement | null>(null);
  const swTriggerRef = useRef<HTMLButtonElement | null>(null);
  const swMenuRef = useRef<HTMLDivElement | null>(null);
  const restoreSwitcherFocusRef = useRef(false);
  const targetAnchorCleanupRef = useRef<(() => void) | null>(null);
  const [ipSettling, setIpSettling] = useState(false);
  const ipLeftColRef = useRef<HTMLDivElement | null>(null);
  const streamPanelRef = useRef<HTMLElement | null>(null);
  const ipLayoutSnapRef = useRef<{ sid: string; leftH: number } | null>(null);
  const prevRouteTabRef = useRef<string>(`${sid}:${requestedTab ?? ""}`);

  // Independent per-tab time ranges so Overview and Network Quality never overwrite each other.
  const [lastHistoryRange, setLastHistoryRange] = useState<HistoryRange>(() =>
    defaultTab !== "network-quality"
      ? RANGES.find((r) => r.key === query?.range)?.key ?? "1h"
      : "1h",
  );
  const [lastNetworkRange, setLastNetworkRange] = useState<NetworkQualityRange>(() =>
    defaultTab === "network-quality"
      ? availNetRanges.find((r) => r === query?.range) ?? (availNetRanges.includes("24h") ? "24h" : availNetRanges[0] ?? "24h")
      : availNetRanges.includes("24h") ? "24h" : availNetRanges[0] ?? "24h",
  );
  const isNetRoute = activeTab === "network-quality";
  const range: HistoryRange =
    activeTab === "overview"
      ? RANGES.find((r) => r.key === query?.range)?.key ?? lastHistoryRange
      : lastHistoryRange;
  const netRange =
    availNetRanges.find((r) => r === (isNetRoute ? query?.range : lastNetworkRange)) ??
    (availNetRanges.includes(lastNetworkRange)
      ? lastNetworkRange
      : availNetRanges.includes("24h")
        ? "24h"
        : availNetRanges[0]);
  const deniedRange = rangesVal.denied.find((r) => r.range === query?.range) ?? rangesVal.denied[0];

  const visibleTabIdsKey = accessibleTabs.map((t) => t.id).join(",");

  const nodeDirCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (pressedTimerRef.current != null) window.clearTimeout(pressedTimerRef.current);
      nodeDirCleanupRef.current?.();
      nodeDirCleanupRef.current = null;
      pendingNodeNavRef.current = null;
    };
  }, []);

  // Keep keyboard focus anchored on the node switcher trigger after selecting another node from its menu.
  useEffect(() => {
    if (!restoreSwitcherFocusRef.current) return;
    restoreSwitcherFocusRef.current = false;
    const raf = window.requestAnimationFrame(() => {
      const ae = document.activeElement;
      if (!ae || ae === document.body || ae === document.documentElement) {
        swTriggerRef.current?.focus({ preventScroll: true });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [sid]);

  const navigateNode = (targetSid: string, dir: "prev" | "next" | "jump") => {
    if (targetSid === sid) return;
    const tabParam = activeTab === "overview" ? undefined : activeTab;
    const rangeParam =
      activeTab === "overview"
        ? { range }
        : activeTab === "network-quality" && netRange
          ? { range: netRange }
          : undefined;
    const href = ds.router.href("node", { sid: targetSid, tab: tabParam, query: rangeParam });

    const html = document.documentElement;
    const pending = pendingNodeNavRef.current;
    // Coalesce duplicate rapid taps targeting the exact same uncommitted node URL so history stays clean.
    if (
      pending &&
      pending.href === href &&
      (html.hasAttribute("data-ds-nav") || Date.now() - pending.ts < 900)
    ) {
      return;
    }

    pendingNodeNavRef.current = { targetSid, href, ts: Date.now() };
    navIntentRef.current = { targetSid, dir };
    nodeDirCleanupRef.current?.();
    html.setAttribute("data-node-dir", dir);
    let sawNav = html.hasAttribute("data-ds-nav");
    const clearDir = () => {
      obs.disconnect();
      window.clearTimeout(fallbackTimer);
      html.removeAttribute("data-node-dir");
      if (pendingNodeNavRef.current?.href === href) pendingNodeNavRef.current = null;
      if (nodeDirCleanupRef.current === clearDir) nodeDirCleanupRef.current = null;
    };
    const obs = new MutationObserver(() => {
      const hasNav = html.hasAttribute("data-ds-nav");
      if (hasNav) sawNav = true;
      else if (sawNav) clearDir();
    });
    obs.observe(html, { attributes: true, attributeFilter: ["data-ds-nav"] });
    const fallbackTimer = window.setTimeout(clearDir, 900);
    nodeDirCleanupRef.current = clearDir;

    if (dir === "prev" || dir === "next") {
      setPressedArrow(dir);
      if (pressedTimerRef.current != null) window.clearTimeout(pressedTimerRef.current);
      pressedTimerRef.current = window.setTimeout(() => setPressedArrow(null), 90);
    }
    Promise.resolve(ds.router.navigate(href)).catch(() => {
      if (pendingNodeNavRef.current?.href === href) pendingNodeNavRef.current = null;
    });
  };

  useEffect(() => {
    const nextRouteKey = `${sid}:${requestedTab ?? ""}`;
    if (prevRouteTabRef.current !== nextRouteKey) {
      prevRouteTabRef.current = nextRouteKey;
      if (requestedTab && accessibleTabs.some((t) => t.id === requestedTab)) {
        setActiveTab(requestedTab);
      } else if (visibleTabs[0] ?? accessibleTabs[0]) {
        setActiveTab((visibleTabs[0] ?? accessibleTabs[0]).id);
      }
      return;
    }
    if (!accessibleTabs.some((t) => t.id === activeTab) && (visibleTabs[0] ?? accessibleTabs[0])) {
      setActiveTab((visibleTabs[0] ?? accessibleTabs[0]).id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedTab, sid, visibleTabIdsKey]);

  const selectTab = (next: NodeTab) => {
    if (next === activeTab) return;
    if (activeTab === "overview") setLastHistoryRange(range);
    if (activeTab === "network-quality" && netRange) setLastNetworkRange(netRange);
    userSwitchedTabRef.current = true;
    const tabOrder: NodeTab[] = ["overview", "ip-info", "network-quality"];
    const tabDir = tabOrder.indexOf(next) >= tabOrder.indexOf(activeTab) ? "tab-next" : "tab-prev";
    paneAnimIntentRef.current = { kind: tabDir, token: ++paneAnimSeqRef.current };
    setActiveTab(next);
    prevRouteTabRef.current = `${sid}:${next}`;
    const nextRange =
      next === "overview"
        ? range
        : next === "network-quality"
          ? (netRange ?? lastNetworkRange)
          : null;
    setRouteTab(next, nextRange);
  };

  useEffect(() => {
    if (!switcherOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setSwitcherOpen(false);
        swTriggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [switcherOpen]);

  useLayoutEffect(() => {
    if (!switcherOpen) return;
    const menu = swMenuRef.current;
    if (!menu) return;
    const clamp = () => {
      const m = swMenuRef.current;
      const sw = switcherRef.current;
      if (!m || !sw) return;
      const pad = 12;
      const swRect = sw.getBoundingClientRect();
      const spaceBelow = window.innerHeight - swRect.bottom - pad;
      const spaceAbove = swRect.top - pad;
      const openAbove = spaceBelow < 160 && spaceAbove > spaceBelow;
      const availV = Math.max(96, Math.min(320, Math.floor((openAbove ? spaceAbove : spaceBelow) - 6)));
      m.style.setProperty("--sw-max-h", `${availV}px`);
      setSwAbove(openAbove);

      m.style.setProperty("--sw-shift-x", "0px");
      const rect = m.getBoundingClientRect();
      let shift = 0;
      if (rect.right > window.innerWidth - pad) {
        shift = window.innerWidth - pad - rect.right;
      }
      if (rect.left + shift < pad) {
        shift = pad - rect.left;
      }
      const next = Math.round(shift);
      m.style.setProperty("--sw-shift-x", `${next}px`);
      setSwShiftX(next);
    };
    clamp();
    window.addEventListener("resize", clamp);
    window.addEventListener("scroll", clamp, { passive: true });
    const ro = new ResizeObserver(clamp);
    if (switcherRef.current) ro.observe(switcherRef.current);
    ro.observe(menu);
    return () => {
      window.removeEventListener("resize", clamp);
      window.removeEventListener("scroll", clamp);
      ro.disconnect();
    };
  }, [switcherOpen]);

  useEffect(() => {
    if (!switcherOpen) return;
    const menu = swMenuRef.current;
    if (!menu) return;
    const activeItem =
      menu.querySelector<HTMLButtonElement>('[aria-selected="true"]') ??
      menu.querySelector<HTMLButtonElement>('[role="option"]');
    if (activeItem) {
      activeItem.scrollIntoView({ block: "nearest" });
      activeItem.focus({ preventScroll: true });
    }
  }, [switcherOpen]);

  const [netMetric, setNetMetric] = useState<"latency" | "loss">("latency");
  const [showRefLines, setShowRefLines] = useState(true);
  const [sortTargetsByIssue, setSortTargetsByIssue] = useState(false);
  const [selectedTargetIds, setSelectedTargetIds] = useState<string[]>([]);
  const [trafficGran, setTrafficGran] = useState<TrafficGranularity>("day");
  const [diskRange, setDiskRange] = useState<DiskHistoryRange>("30d");
  const [otherDisksOpen, setOtherDisksOpen] = useState(false);
  const [otherNicsOpen, setOtherNicsOpen] = useState(false);
  const [allSignalsOpen, setAllSignalsOpen] = useState(false);
  const [streamTab, setStreamTab] = useState<StreamTab>("popular");
  const [streamStatus, setStreamStatus] = useState<StreamStatusFilter>("all");
  const [streamSearch, setStreamSearch] = useState("");
  const mainRef = useRef<HTMLElement | null>(null);
  const tabPaneRef = useRef<HTMLDivElement | null>(null);
  const lastPaneAnimRef = useRef<Animation | null>(null);
  const streamSearchInputRef = useRef<HTMLInputElement | null>(null);
  const streamGridRef = useRef<HTMLDivElement | null>(null);
  const netTargetsRef = useRef<HTMLDivElement | null>(null);

  function selectRange(next: string, tab: "overview" | "network-quality") {
    if (tab === "overview") setLastHistoryRange(next as HistoryRange);
    if (tab === "network-quality") setLastNetworkRange(next as NetworkQualityRange);
    prevRouteTabRef.current = `${sid}:${tab}`;
    setRouteRange(next, tab);
  }

  useEffect(() => {
    pendingNodeNavRef.current = null;
    setOtherDisksOpen(false);
    setOtherNicsOpen(false);
    setAllSignalsOpen(false);
    setSwitcherOpen(false);
  }, [sid]);

  const handle = useMemo(() => ds.node(sid), [ds, sid]);
  const viewRes = useResource(handle.view);
  const detailRes = useResource(handle.detail);
  const netRes = useResource(showNetTab ? handle.network : null);
  const trafficRes = useResource(showOverview ? handle.traffic : null);
  const valueRes = useResource(handle.value);
  const ipRes = useResource(showIpTab ? handle.ipInfo : null);
  const streamRes = useResource(showIpTab ? handle.streamingUnlock : null);

  const speedStore = useMemo(() => showOverview ? handle.history(range, "speed") : null, [handle, range, showOverview]);
  const loadStore = useMemo(() => showOverview ? handle.history(range, "load") : null, [handle, range, showOverview]);
  const netHistStore = useMemo(
    () => showNetTab && netRange ? handle.networkQuality.history({ range: netRange }) : null,
    [handle, netRange, showNetTab],
  );
  const trafficHistStore = useMemo(
    () => showOverview ? handle.trafficHistory(trafficGran) : null,
    [handle, trafficGran, showOverview],
  );
  const diskHistStore = useMemo(
    () => showOverview ? handle.diskHistory(diskRange) : null,
    [handle, diskRange, showOverview],
  );
  const speedRes = useResource(speedStore);
  const loadRes = useResource(loadStore);
  const netHistRes = useResource(netHistStore);
  const trafficHistRes = useResource(trafficHistStore);
  const diskHistRes = useResource(diskHistStore);

  const speedResult = speedRes.availability === "ok" && speedRes.data?.range === range ? speedRes.data : null;
  const loadResult = loadRes.availability === "ok" && loadRes.data?.range === range ? loadRes.data : null;
  const speedPending = speedRes.availability === "ok" && !speedResult && speedRes.phase === "loading" && !speedRes.error;
  const loadPending = loadRes.availability === "ok" && !loadResult && loadRes.phase === "loading" && !loadRes.error;
  const speedData = useDisplayedWindow(sid, speedResult?.t.length ? speedResult : null, speedPending);
  const loadData = useDisplayedWindow(sid, loadResult?.t.length ? loadResult : null, loadPending);
  const updatingHistory = Boolean((speedPending && speedData) || (loadPending && loadData));
  const trafficResult = trafficHistRes.availability === "ok" && trafficHistRes.data?.granularity === trafficGran
    ? trafficHistRes.data : null;
  const trafficPending = trafficHistRes.availability === "ok" && !trafficResult && trafficHistRes.phase === "loading" && !trafficHistRes.error;
  const trafficHistData = useDisplayedWindow(sid, trafficResult, trafficPending);
  const displayedGran = trafficHistData?.granularity ?? trafficGran;
  const diskHistResult = diskHistRes.availability === "ok" && diskHistRes.data?.t.length ? diskHistRes.data : null;
  const diskHistPending = diskHistRes.availability === "ok" && !diskHistResult && diskHistRes.phase === "loading" && !diskHistRes.error;
  const diskHistData = useDisplayedWindow(sid, diskHistResult, diskHistPending);
  const diskHistSeries = useMemo(() => {
    if (!diskHistData?.series.length) return [];
    const ordered = [...diskHistData.series].sort((a, b) => {
      const aMain = a.mount === diskHistData.principalMount ? 0 : 1;
      const bMain = b.mount === diskHistData.principalMount ? 0 : 1;
      return aMain - bMain;
    });
    return ordered
      .filter((s) => s.usage.some((v) => typeof v === "number" && Number.isFinite(v)))
      .slice(0, DISK_CURVE_COLORS.length)
      .map((s, idx) => ({
        id: s.mountId ?? s.mount,
        label: s.mount,
        color: DISK_CURVE_COLORS[idx],
        data: s.usage,
      }));
  }, [diskHistData]);
  const diskHistorySeenRef = useRef<{ sid: string; shown: boolean }>({ sid, shown: false });
  if (diskHistorySeenRef.current.sid !== sid) {
    diskHistorySeenRef.current = { sid, shown: false };
  }
  if (diskHistRes.availability === "ok" && (diskHistSeries.length > 0 || diskRange !== "30d" || diskHistRes.error != null)) {
    diskHistorySeenRef.current.shown = true;
  }
  const showDiskHistory =
    diskHistRes.availability === "ok" &&
    (diskHistPending || diskHistSeries.length > 0 || diskHistorySeenRef.current.shown);

  const liveDetail = detailRes.availability === "ok" ? detailRes.data : null;
  const liveNode = detailRes.availability === "ok" && viewRes.availability === "ok"
    ? liveDetail?.view ?? viewRes.data : null;
  const committedNodeRef = useRef<{
    sid: string;
    node: NodeView;
    detail: NodeDetailValue | null;
    dir: "init" | "prev" | "next" | "jump";
    seq: number;
  } | null>(null);
  const canCommitLive = Boolean(liveNode && liveNode.sid === sid);
  const nodeLoadFailed =
    viewRes.availability !== "ok" ||
    detailRes.availability !== "ok" ||
    (!canCommitLive && viewRes.phase !== "loading");
  if (canCommitLive && liveNode) {
    const prev = committedNodeRef.current;
    if (!prev) {
      committedNodeRef.current = { sid, node: liveNode, detail: liveDetail, dir: "init", seq: 1 };
    } else if (prev.sid !== sid) {
      let dir: "prev" | "next" | "jump" = "jump";
      if (navIntentRef.current?.targetSid === sid) {
        dir = navIntentRef.current.dir;
      } else {
        const prevIdx = allNodes.findIndex((n) => n.sid === prev.sid);
        const nextIdx = allNodes.findIndex((n) => n.sid === sid);
        if (prevIdx >= 0 && nextIdx >= 0 && prevIdx !== nextIdx) {
          dir = nextIdx > prevIdx ? "next" : "prev";
        }
      }
      navIntentRef.current = null;
      paneAnimIntentRef.current = { kind: dir, token: ++paneAnimSeqRef.current };
      committedNodeRef.current = { sid, node: liveNode, detail: liveDetail, dir, seq: prev.seq + 1 };
    } else {
      prev.node = liveNode;
      prev.detail = liveDetail;
    }
  } else if (nodeLoadFailed) {
    committedNodeRef.current = null;
  }
  const committed = committedNodeRef.current;
  const switchingNode = Boolean(committed && committed.sid !== sid && !nodeLoadFailed);
  const node = canCommitLive ? liveNode : switchingNode ? committed?.node ?? null : null;
  const detail = canCommitLive ? liveDetail : switchingNode ? committed?.detail ?? null : null;
  const committedSid = committed?.sid ?? sid;
  const committedSeq = committed?.seq ?? 0;
  const coldClass = usePageReveal(
    Boolean(node),
    committedSeq > 1 || userSwitchedTabRef.current ? "off" : revealMode,
  );

  // Pure-GPU 3-beat directional choreography for tab switches & node swaps.
  // Animates non-overlapping visual blocks directly (outer pane stays opacity:1 so opacity never double-stacks
  // and no lingering transform stacking context can obscure the switcher dropdown).
  useLayoutEffect(() => {
    const intent = paneAnimIntentRef.current;
    if (!intent || intent.token === consumedPaneTokenRef.current) return;
    const pane = tabPaneRef.current;
    if (!pane) return;
    consumedPaneTokenRef.current = intent.token;

    lastPaneAnimRef.current?.cancel();
    lastPaneAnimRef.current = null;
    if (!pageTransitions) return;
    if (reduceMotion()) return;

    const ease = "cubic-bezier(0.22, 1, 0.36, 1)";
    const cfg =
      intent.kind === "tab-next"
        ? { dx: 34, dy: 8, scale: 0.99, duration: 480, baseDelay: 0 }
        : intent.kind === "tab-prev"
          ? { dx: -34, dy: 8, scale: 0.99, duration: 480, baseDelay: 0 }
          : intent.kind === "next"
            ? { dx: 48, dy: 0, scale: 0.99, duration: 500, baseDelay: 0 }
            : intent.kind === "prev"
              ? { dx: -48, dy: 0, scale: 0.99, duration: 500, baseDelay: 0 }
              : { dx: 0, dy: 26, scale: 0.975, duration: 520, baseDelay: 55 };

    const primaryBlocks: { el: HTMLElement; delay: number }[] = [];
    const accentBlocks: { el: HTMLElement; delay: number }[] = [];

    if (activeTab === "overview") {
      const hero = pane.querySelector<HTMLElement>(":scope > .aura-beam-shell");
      if (hero) primaryBlocks.push({ el: hero, delay: cfg.baseDelay });

      const telCards = Array.from(pane.querySelectorAll<HTMLElement>(".aura-tel-card"));
      telCards.forEach((el, idx) => {
        accentBlocks.push({ el, delay: cfg.baseDelay + 65 + idx * 48 });
      });

      let beat = cfg.baseDelay + 115;
      for (const child of Array.from(pane.children) as HTMLElement[]) {
        if (child.classList.contains("aura-beam-shell")) continue;
        if (child.classList.contains("aura-detail-grid")) {
          for (const sub of Array.from(child.children) as HTMLElement[]) {
            primaryBlocks.push({ el: sub, delay: beat });
            beat += 75;
          }
        } else {
          primaryBlocks.push({ el: child, delay: beat });
          beat += 75;
        }
      }
    } else if (activeTab === "ip-info") {
      const leftBlocks = Array.from(pane.querySelectorAll<HTMLElement>(".aura-ip-left-col > *"));
      leftBlocks.forEach((el, idx) => {
        primaryBlocks.push({ el, delay: cfg.baseDelay + idx * 75 });
      });
      const rightBlocks = Array.from(pane.querySelectorAll<HTMLElement>(".aura-ip-right-col > *"));
      rightBlocks.forEach((el, idx) => {
        primaryBlocks.push({ el, delay: cfg.baseDelay + 85 + idx * 75 });
      });
    } else if (activeTab === "network-quality") {
      const ispCards = Array.from(pane.querySelectorAll<HTMLElement>(":scope > .aura-isp-grid > *"));
      ispCards.forEach((el, idx) => {
        primaryBlocks.push({ el, delay: cfg.baseDelay + idx * 48 });
      });
      const mainPanelDelay = cfg.baseDelay + (ispCards.length > 0 ? 90 : 0);
      for (const child of Array.from(pane.children) as HTMLElement[]) {
        if (child.classList.contains("aura-isp-grid")) continue;
        primaryBlocks.push({ el: child, delay: mainPanelDelay });
      }
      const targetCards = Array.from(pane.querySelectorAll<HTMLElement>(".aura-node-nq-target-card")).slice(0, 12);
      targetCards.forEach((el, idx) => {
        accentBlocks.push({ el, delay: mainPanelDelay + 70 + idx * 32 });
      });
    }

    if (primaryBlocks.length === 0) {
      primaryBlocks.push({ el: pane, delay: cfg.baseDelay });
    }

    const anims: Animation[] = [];
    for (const { el, delay } of primaryBlocks) {
      const startOpacity = delay === cfg.baseDelay ? 0.28 : 0;
      const a = el.animate(
        [
          {
            opacity: startOpacity,
            transform: `translate3d(${cfg.dx}px, ${cfg.dy}px, 0) scale(${cfg.scale})`,
          },
          {
            opacity: 1,
            transform: "translate3d(0, 0, 0) scale(1)",
          },
        ],
        {
          duration: cfg.duration,
          delay,
          easing: ease,
          fill: "backwards",
        },
      );
      anims.push(a);
    }

    // Secondary follow-through motion for inner cards (transform-only: never double-dims opacity)
    const accentDx = Math.round(cfg.dx * 0.32);
    const accentDy = cfg.dy > 0 ? Math.round(cfg.dy * 0.55) : 10;
    for (const { el, delay } of accentBlocks) {
      const a = el.animate(
        [
          { transform: `translate3d(${accentDx}px, ${accentDy}px, 0) scale(0.975)` },
          { transform: "translate3d(0, 0, 0) scale(1)" },
        ],
        {
          duration: Math.round(cfg.duration * 0.86),
          delay,
          easing: ease,
          fill: "backwards",
        },
      );
      anims.push(a);
    }

    const primaryAnim = anims[0] ?? null;
    lastPaneAnimRef.current = primaryAnim;
    if (primaryAnim) {
      primaryAnim.onfinish = () => {
        if (lastPaneAnimRef.current === primaryAnim) lastPaneAnimRef.current = null;
      };
    }

    return () => {
      for (const a of anims) a.cancel();
      if (lastPaneAnimRef.current === primaryAnim) lastPaneAnimRef.current = null;
    };
  }, [committedSid, committedSeq, activeTab, pageTransitions]);

  const ipIsLoading = ipRes.availability === "ok" && ipRes.phase === "loading" && !ipRes.data;

  // Keep IP left-col min-height & scroll anchor ONLY during delayed IP loading -> ready settling
  // (never during post-load manual toggles like "查看全部检测依据").
  useEffect(() => {
    if (activeTab !== "ip-info") {
      setIpSettling(false);
      return;
    }
    if (ipIsLoading) {
      setIpSettling(true);
      return;
    }
    if (!ipSettling) return;
    const timer = window.setTimeout(() => setIpSettling(false), 380);
    return () => window.clearTimeout(timer);
  }, [activeTab, ipIsLoading, ipSettling]);

  useLayoutEffect(() => {
    if (activeTab !== "ip-info" || !ipSettling) {
      ipLayoutSnapRef.current = null;
      return;
    }
    const left = ipLeftColRef.current;
    if (!left) return;
    ipLayoutSnapRef.current = { sid: committedSid, leftH: left.getBoundingClientRect().height };
    const syncHeight = () => {
      const panel = streamPanelRef.current;
      if (!left.isConnected || !panel) return;
      const nextH = left.getBoundingClientRect().height;
      const prev = ipLayoutSnapRef.current;
      ipLayoutSnapRef.current = { sid: committedSid, leftH: nextH };
      if (!prev || prev.sid !== committedSid) return;
      const deltaH = nextH - prev.leftH;
      if (Math.abs(deltaH) < 0.5) return;
      const stacked = panel.getBoundingClientRect().top > left.getBoundingClientRect().top + 80;
      if (stacked && window.scrollY > 20) {
        window.scrollBy(0, deltaH);
      }
    };
    const ro = new ResizeObserver(syncHeight);
    ro.observe(left);
    return () => {
      ro.disconnect();
    };
  }, [activeTab, committedSid, ipSettling]);
  const net = netRes.availability === "ok" ? netRes.data : null;
  const canShowNetHist = showNetTab && netHistRes.availability === "ok";
  const currentNetHist = canShowNetHist && netHistRes.data?.range === netRange ? netHistRes.data : null;
  const netHistPending = canShowNetHist && !currentNetHist && netHistRes.phase === "loading" && !netHistRes.error;
  const netHist = useDisplayedWindow(sid, currentNetHist, netHistPending);

  const hasSwapCurve = useMemo(
    () => Boolean(loadData?.swap?.some((v) => typeof v === "number" && Number.isFinite(v))),
    [loadData?.swap],
  );

  // The network panel is the grid's positioned parent. Its layout offsets are
  // independent of scrolling, even if Safari applies a scroll one frame late.
  const pinTargetGrid = () => {
    targetAnchorCleanupRef.current?.();
    const grid = netTargetsRef.current;
    const panel = grid?.offsetParent;
    if (!grid || !panel) return;

    const startY = window.scrollY;
    const startTop = grid.offsetTop;
    let lastTop = startTop;
    const observer = new ResizeObserver(() => {
      const top = grid.offsetTop;
      if (top === lastTop) return;
      lastTop = top;
      const destination = Math.max(0, Math.round(startY + top - startTop));
      if (Math.abs(window.scrollY - destination) >= 1) {
        window.scrollTo({ top: destination, behavior: "instant" });
      }
    });

    const events = new AbortController();
    const stop = () => {
      observer.disconnect();
      events.abort();
      window.clearTimeout(timeout);
      targetAnchorCleanupRef.current = null;
    };
    // Cover the 420ms height transition and a follow-up layout from comparison data.
    const timeout = window.setTimeout(stop, 900);
    targetAnchorCleanupRef.current = stop;
    for (const type of ["wheel", "touchmove", "keydown", "pointerdown"]) {
      window.addEventListener(type, stop, { capture: true, passive: true, signal: events.signal });
    }
    observer.observe(panel);
  };

  useLayoutEffect(() => () => targetAnchorCleanupRef.current?.(), [sid, activeTab, netMetric, netRange]);

  const pendingTarget = useRef(query?.target);
  const toggleNetTarget = (tid: string) => {
    pendingTarget.current = undefined;
    pinTargetGrid();
    setSelectedTargetIds((prev) => {
      if (prev.includes(tid)) return prev.filter((id) => id !== tid);
      if (prev.length >= 6) return prev;
      return [...prev, tid];
    });
  };

  const directoryRes = useResource(canShowNetHist ? handle.networkQuality.targets : null);
  const archivedReadings = useMemo(() => new Map(netHist?.targets.map((t) => [t.target.id, t])),
    [netHist?.targets]);
  const rawNetTargets = useMemo(() => {
    const directory = new Map(directoryRes.availability === "ok" ? directoryRes.data?.map((t) => [t.id, t]) : []);
    for (const [id, entry] of archivedReadings) directory.set(id, entry.target);
    return targetChoices(net?.targets ?? [], Array.from(directory.values()));
  }, [net?.targets, directoryRes.availability, directoryRes.data, archivedReadings]);

  // Resolve the URL target once per navigation. Live IDs may differ from archive IDs.
  useLayoutEffect(() => {
    pendingTarget.current = query?.target;
    setSelectedTargetIds([]);
  }, [sid, query?.target]);

  useLayoutEffect(() => {
    const id = pendingTarget.current;
    if (!id || !isNetRoute) return;
    const match = rawNetTargets.find((t) => t.id === id || t.live?.targetId === id);
    if (match) {
      // A live-only ID can be remapped when the archive arrives. A known directory
      // target is selectable even if this time window has no historical samples.
      if (match.probeType == null && (netHistPending || directoryRes.phase === "loading")) return;
      setSelectedTargetIds([match.id]);
      pendingTarget.current = undefined;
    }
  }, [sid, query?.target, rawNetTargets, netHistPending, directoryRes.phase, isNetRoute]);

  const netTargets = useMemo(() => {
    if (!sortTargetsByIssue) return rawNetTargets;
    return [...rawNetTargets].sort((a, b) => {
      const aSum = archivedReadings.get(a.id)?.summary;
      const bSum = archivedReadings.get(b.id)?.summary;
      const aLoss = a.live?.lossPct ?? aSum?.lossPct ?? -1;
      const bLoss = b.live?.lossPct ?? bSum?.lossPct ?? -1;
      if (bLoss !== aLoss) return bLoss - aLoss;
      const aLat = a.live?.latencyMs ?? aSum?.latencyMs ?? -1;
      const bLat = b.live?.latencyMs ?? bSum?.latencyMs ?? -1;
      return bLat - aLat;
    });
  }, [rawNetTargets, sortTargetsByIssue, archivedReadings]);

  const targetNames = useMemo(() => new Map(netTargets.map((t) => [t.id, t.name])), [netTargets]);
  const matchedHistTargets = useMemo(() => selectedTargetIds.flatMap((tid) => {
    const item = archivedReadings.get(tid);
    return item ? [{ tid, item }] : [];
  }), [selectedTargetIds, archivedReadings]);

  const canCompare = selectedTargetIds.length >= 2 && selectedTargetIds.length <= 3 &&
    matchedHistTargets.length === selectedTargetIds.length;
  const [first, second, third] = canCompare ? matchedHistTargets.map(({ item }) => item.target.id) : [];
  const historyRange = netHist?.range;
  const comparisonStore = useMemo(() => historyRange && first && second
    ? handle.networkQuality.history({ range: historyRange, targets: third ? [first, second, third] : [first, second] })
    : null, [handle, historyRange, first, second, third]);

  const selectedLabelSummary = useMemo(() => {
    if (selectedTargetIds.length === 0) return null;
    if (selectedTargetIds.length === 1) {
      return netTargets.find((t) => t.id === selectedTargetIds[0])?.name ?? null;
    }
    return `已选 ${selectedTargetIds.length} 条线路对比`;
  }, [selectedTargetIds, netTargets]);

  const measuredTargets = useMemo(() => {
    const candidates = selectedTargetIds.length ? matchedHistTargets.map(({ item }) => item) : netHist?.targets ?? [];
    const lines = candidates
      .map((item) => ({
        group: item.target.group, latency: item.summary.latencyMs, loss: item.summary.lossPct,
        id: item.target.id,
        label: targetNames.get(item.target.id) ?? item.target.name,
        data: netMetric === "loss" ? toLossSeries(item.successPct) : item.latencyMs,
      }))
      .filter((line) => line.data.some((v) => typeof v === "number" && Number.isFinite(v)));
    return selectedTargetIds.length ? lines : defaultCurves(lines, config.networkQuality);
  }, [selectedTargetIds.length, matchedHistTargets, netHist?.targets, netMetric, targetNames, config.networkQuality]);

  const selectedColorMap = useSeriesPalette(sid,
    selectedTargetIds.length ? selectedTargetIds : measuredTargets.map((t) => t.id));
  const netCurves = useMemo(() => measuredTargets.map((target) => ({
    ...target, color: selectedColorMap.get(target.id)!,
  })), [measuredTargets, selectedColorMap]);

  const trafficBuckets = useMemo(() => {
    const raw = trafficHistData?.buckets ?? [];
    return raw.slice(-24);
  }, [trafficHistData?.buckets]);

  const maxBucketTotal = useMemo(() => {
    let peak = 1;
    for (const b of trafficBuckets) {
      if (!bucketHasSample(b)) continue;
      const sum = (b.in ?? 0) + (b.out ?? 0);
      if (sum > peak) peak = sum;
    }
    return peak;
  }, [trafficBuckets]);

  const ipSignalItems = useMemo(() => {
    const raw = (ipRes.data?.signals ?? []).filter((s) => s.state !== "unknown");
    const hasDatacenter = raw.some((s) => s.kind === "datacenter");
    const dcLabel = fm.state("ipSignal", "datacenter").text;

    const items = raw.map((sig) => {
      let label = fm.state("ipSignal", sig.kind).text;
      if (sig.kind === "hosting" && hasDatacenter && label === dcLabel) {
        label = "托管机房";
      }
      const isDanger = DANGER_IP_SIGNALS.has(sig.kind);
      const rank =
        sig.state === "detected" ? (isDanger ? 0 : 1) : 2;
      return {
        sig,
        label,
        isDanger,
        rank,
      };
    });

    items.sort((a, b) => a.rank - b.rank);
    return items;
  }, [ipRes.data?.signals, fm]);

  const coreIpSignals = useMemo(() => {
    const map = new Map((ipRes.data?.signals ?? []).map((s) => [s.kind, s.state]));
    const pick = (kinds: IpSignal["kind"][]): "detected" | "not-detected" | "unknown" => {
      if (kinds.some((k) => map.get(k) === "detected")) return "detected";
      if (kinds.some((k) => map.get(k) === "not-detected")) return "not-detected";
      return "unknown";
    };
    return [
      { key: "proxy", label: "代理识别", state: pick(["proxy", "vpn", "tor", "anonymous"]) },
      { key: "abuse", label: "滥用记录", state: pick(["abuser", "attacker"]) },
      { key: "threat", label: "威胁记录", state: pick(["threat"]) },
    ].filter((row) => row.state !== "unknown");
  }, [ipRes.data?.signals]);

  const stream = showIpTab && streamRes.availability === "ok" ? streamRes.data : null;
  const [chosenFamily, setChosenFamily] = useState<StreamingFamilyValue["family"]>();
  const families = stream?.families;
  const outlet = families && families.length > 1
    ? families.find((f) => f.family === chosenFamily) ?? families.find((f) => f.family === stream?.report?.family)
      ?? families.find((f) => f.report) ?? families[0]
    : null;
  const reportView = outlet ?? stream;
  const allPlatforms = reportView?.platforms ?? [];
  const changedPlatforms = useMemo(
    () => allPlatforms.filter(isPlatformChanged),
    [allPlatforms],
  );
  const aiCount = useMemo(
    () => allPlatforms.filter((p) => p.ai).length,
    [allPlatforms],
  );

  // Reset hidden category filters when switching nodes or when a category (changes / ai) becomes empty.
  useEffect(() => {
    setChosenFamily(undefined);
    setStreamTab("popular");
    setStreamStatus("all");
    setStreamSearch("");
  }, [sid]);

  useEffect(() => {
    if (!reportView?.report) return;
    if (streamTab === "changes" && changedPlatforms.length === 0) {
      setStreamTab("popular");
    } else if (streamTab === "ai" && aiCount === 0) {
      setStreamTab("popular");
    }
  }, [reportView?.report, streamTab, changedPlatforms.length, aiCount]);

  // SDK query() only filters the primary report. Never use its rows or counts for another exit.
  const streamStore = useMemo(() => !outlet && stream?.report
    ? handle.streamingUnlock.query({
        category: streamTab,
        status: streamStatus,
        search: streamSearch.trim(),
      })
    : null, [outlet, stream?.report?.id, handle, streamTab, streamStatus, streamSearch]);
  const streamQueryRes = useResource(streamStore);
  const familyQuery = useMemo(() => {
    if (!outlet) return null;
    const search = streamSearch.trim().toLowerCase();
    const statusCounts = { all: 0, ok: 0, partial: 0, no: 0, unknown: 0 };
    const platforms = outlet.platforms.filter((p) => {
      if (streamTab === "popular" && !p.popular) return false;
      if (streamTab === "ai" && !p.ai) return false;
      if (streamTab === "changes" && !isPlatformChanged(p)) return false;
      if (search && ![p.name, p.current.region].some((v) => v?.toLowerCase().includes(search))) return false;
      statusCounts.all++;
      statusCounts[p.current.kind]++;
      return streamStatus === "all" || streamStatus === p.current.kind;
    });
    return { platforms, statusCounts };
  }, [outlet, streamSearch, streamTab, streamStatus]);
  const streamResult = familyQuery ?? (streamQueryRes.availability === "ok" ? streamQueryRes.data : null);
  const filteredPlatforms = streamResult?.platforms ?? [];
  const streamStatusCounts = streamResult?.statusCounts;
  const comparison = useMemo(() => {
    if (!outlet) return stream?.comparison;
    if (!outlet.platforms.some((p) => p.change !== "incomparable")) return null;
    return {
      available: true, changes: changedPlatforms.length,
      gained: changedPlatforms.filter((p) => p.change === "gained").length,
      lost: changedPlatforms.filter((p) => p.change === "lost").length,
      other: changedPlatforms.filter((p) => p.change === "other").length,
    };
  }, [outlet, stream?.comparison, changedPlatforms]);

  const streamOrderKey = useMemo(
    () => `${outlet?.family}:${streamTab}:${streamStatus}:${filteredPlatforms.map((p) => p.id).join(",")}`,
    [outlet?.family, streamTab, streamStatus, filteredPlatforms],
  );
  useFlipGrid(streamGridRef, streamOrderKey, {
    dataAttr: "platform-id",
    trackItemResizes: true,
    resetKey: `${sid}:${activeTab}`,
    moveDuration: 360,
    enterDuration: 280,
    staggerMs: 14,
    maxStaggerItems: 12,
    enterScale: 0.98,
    enterY: 8,
  });

  const targetChipOrderKey = netTargets.map((t) => t.id).join(",");
  useFlipGrid(netTargetsRef, targetChipOrderKey, {
    dataAttr: "target-chip",
    resetKey: `${sid}:${activeTab}`,
    moveDuration: 320,
    enterDuration: 240,
    staggerMs: 12,
    maxStaggerItems: 10,
    enterScale: 0.96,
    enterY: 4,
  });

  // Fallback to node.traffic when h.traffic is unavailable/404 so the traffic ledger never blanks to dashes.
  const trafficVal = trafficRes.availability === "ok" ? trafficRes.data : null;
  const activeTraffic =
    (trafficVal && (trafficVal.effectiveView === "period" ? trafficVal.period : trafficVal.monthly)) ??
    node?.traffic ??
    null;

  const riskHistorySeries = useMemo(() => {
    const raw = ipRes.availability === "ok" ? ipRes.data?.risk.history ?? [] : [];
    const valid = raw.filter(
      (sample) => typeof sample.score === "number" && Number.isFinite(sample.score) && sample.queriedAt != null,
    );
    if (valid.length < 2) return null;
    const latest = valid[valid.length - 1];
    const latestScore = latest?.score ?? 0;
    const latestLevel = latest?.level;
    const color =
      latestLevel === "high" || (latestLevel === "unknown" && latestScore >= 70)
        ? "#ff4d12"
        : latestLevel === "medium" || (latestLevel === "unknown" && latestScore >= 40)
          ? "#f0b35a"
          : latestLevel === "low"
            ? "#7ec9a9"
            : "#f0b35a";
    return {
      timestamps: valid.map((s) => (s.queriedAt as number) * 1000),
      series: [{ id: "ip-risk", label: "风控评分", color, data: valid.map((s) => s.score) }],
    };
  }, [ipRes.availability, ipRes.data?.risk.history]);

  const visibleAnomalies = useMemo(() => {
    const list = netHist?.anomalies ?? [];
    if (!list.length) return [];
    const filtered = selectedTargetIds.length > 0
      ? list.filter((a) => selectedTargetIds.includes(a.targetId))
      : list;
    return filtered.slice(0, 3);
  }, [netHist?.anomalies, selectedTargetIds]);
  const lastAnomaliesRef = useRef(visibleAnomalies);
  if (visibleAnomalies.length > 0) lastAnomaliesRef.current = visibleAnomalies;

  const trafficPrecisionText = useMemo(() => {
    const precision = activeTraffic?.precision;
    if (!precision || (precision.notices.length === 0 && !precision.message)) return "";
    return fm.trafficPrecision(precision).text.trim();
  }, [activeTraffic?.precision, fm]);

  const currentNodeIdx = useMemo(
    () => allNodes.findIndex((n) => n.sid === sid),
    [allNodes, sid],
  );
  const prevNode = currentNodeIdx > 0 ? allNodes[currentNodeIdx - 1] : null;
  const nextNode = currentNodeIdx >= 0 && currentNodeIdx < allNodes.length - 1 ? allNodes[currentNodeIdx + 1] : null;

  const comparisonRes = useResource(comparisonStore);
  const comparisonData = comparisonRes.availability === "ok" ? comparisonRes.data : null;
  const comparisonSummary =
    comparisonData && comparisonData.range === historyRange ? comparisonData.summary : null;
  const comparisonPending =
    Boolean(comparisonStore) &&
    comparisonRes.availability === "ok" &&
    !comparisonRes.error &&
    comparisonRes.phase === "loading" &&
    !comparisonSummary;
  const hasUnknownPlatforms = useMemo(
    () => allPlatforms.some((p) => p.current.kind === "unknown"),
    [allPlatforms],
  );
  const showAllTargets = selectedTargetIds.length === 0;
  const netSummary = showAllTargets
    ? netHist?.summary
    : selectedTargetIds.length === 1
      ? matchedHistTargets[0]?.item.summary
      : comparisonSummary;
  const refPercentiles = useMemo(() => {
    if (netSummary) {
      return { p95: netSummary.percentiles.p95, p99: netSummary.percentiles.p99 };
    }
    if (comparisonPending) return null;
    if (matchedHistTargets.length < 2) return null;
    const samples: number[] = [];
    for (const { item } of matchedHistTargets) {
      for (const v of item.latencyMs) {
        if (typeof v === "number" && Number.isFinite(v) && v >= 0) samples.push(v);
      }
    }
    if (!samples.length) return null;
    samples.sort((a, b) => a - b);
    const pick = (q: number) =>
      samples[Math.min(samples.length - 1, Math.max(0, Math.ceil(q * samples.length) - 1))];
    return { p95: pick(0.95), p99: pick(0.99) };
  }, [netSummary, comparisonPending, matchedHistTargets]);

  if (!node && viewRes.availability === "ok" && detailRes.availability === "ok" && viewRes.phase === "loading") {
    return (
      <main className="aura-main">
        <div className="aura-beam-shell">
          <div className="cw-skel-panel" style={{ height: 220 }} />
        </div>
        <div className="cw-skel-panel" style={{ height: 210 }} />
      </main>
    );
  }

  if (!node) {
    const access = detailRes.availability !== "ok" ? detailRes.availability : viewRes.availability;
    const error = detailRes.error ?? viewRes.error;
    const message =
      access !== "ok" && error?.code !== "NOT_FOUND"
        ? fm.availability(access).text
        : error
          ? fm.error(error).text
          : "未找到该节点或当前无权访问";
    return (
      <main className="aura-main">
        <div className="aura-panel" style={{ padding: 36, textAlign: "center" }}>
          <div style={{ fontSize: 15, fontWeight: 650 }}>{message}</div>
          <div style={{ display: "inline-flex", gap: 10, marginTop: 14 }}>
            {access === "ok" && error && (
              <button
                type="button"
                className="aura-pill-btn"
                onClick={() => {
                  void viewRes.refresh();
                  void detailRes.refresh();
                }}
              >
                <RotateCcw size={12} />
                <span>重试</span>
              </button>
            )}
            <button
              type="button"
              className="aura-pill-btn is-active"
              onClick={() => ds.router.navigate(ds.router.href("home"))}
            >
              返回首页
            </button>
          </div>
        </div>
      </main>
    );
  }

  const reg = getNodeRegion(node);
  const groupName = node.groups[0]?.name || "";
  const nodeVal = valueRes.availability === "ok" ? valueRes.data : null;

  const hasSwap = node.swapState === "available" && node.swap?.total != null && node.swap.total > 0;
  const hasExpiry = node.expiry.state !== "unset";
  const expiryTone =
    node.expiry.severity === "critical"
      ? "tone-bad"
      : node.expiry.severity === "warn"
        ? "tone-warn"
        : "";
  const perCore = node.cpu.perCore;
  const hasPerCore = Array.isArray(perCore) && perCore.length > 1;
  const temp = node.diagnostics?.temperature;
  const fan = node.diagnostics?.fan;
  const hasSensors = Boolean(temp || fan);
  const diskIo = detail?.diskIo;
  const hasDiskIo = Boolean(
    diskIo &&
      diskIo.readState === "ok" &&
      (diskIo.readSpeed != null || diskIo.writeSpeed != null || diskIo.iops != null || diskIo.awaitMs != null),
  );
  const nicItems = detail?.networkDevices?.items ?? [];
  const primaryNic = nicItems.find((n) => n.selected) ?? nicItems[0] ?? null;
  const otherNics = primaryNic ? nicItems.filter((n) => n !== primaryNic) : [];
  const hasStorage = Boolean(detail?.disks?.length || detail?.otherDisks?.length || showDiskHistory);
  const mainDisk = detail?.disks?.[0] ?? null;
  const resetText = activeTraffic ? fm.trafficReset(activeTraffic).text : "";

  const hasIspData = Boolean(net?.isps?.some((isp) =>
    isp.latencyMs != null || isp.lossPct != null || isp.unresponsive,
  ));
  const formatTraffic = (value: number | null | undefined) =>
    fm.bytes(value ?? null, activeTraffic?.unitBase ?? node.traffic.unitBase).text;

  const riskMeta = ipRes.availability === "ok" && ipRes.data ? resolveRiskMeta(ipRes.data.risk, fm) : null;

  const chartRefLines =
    netMetric === "latency" && showRefLines && refPercentiles
      ? [
          ...(refPercentiles.p95 != null
            ? [{ value: refPercentiles.p95, label: `P95 ${fm.latency(refPercentiles.p95).text}`, color: "#f0b35a" }]
            : []),
          ...(refPercentiles.p99 != null && refPercentiles.p99 !== refPercentiles.p95
            ? [{ value: refPercentiles.p99, label: `P99 ${fm.latency(refPercentiles.p99).text}`, color: "#ff6b4a" }]
            : []),
        ]
      : undefined;

  const purchaseSpecs = node.purchase
    ? [
        node.purchase.specs.cores != null ? `${node.purchase.specs.cores} 核` : null,
        node.purchase.specs.memory != null ? fm.bytes(node.purchase.specs.memory).text : null,
        node.purchase.specs.disk != null ? fm.bytes(node.purchase.specs.disk).text : null,
        node.purchase.specs.trafficUnlimited
          ? "不限流量"
          : node.purchase.specs.trafficLimit != null
            ? `周期流量 ${fm.bytes(node.purchase.specs.trafficLimit, node.traffic.unitBase).text}`
            : null,
      ].filter(Boolean)
    : [];

  const cpuToneColor =
    loadTone(node.cpu.usage) === "bad" ? "#ff4d12" : loadTone(node.cpu.usage) === "warn" ? "#f0b35a" : "#7ec9a9";
  const memToneColor =
    loadTone(node.memory?.usage) === "bad" ? "#ff4d12" : loadTone(node.memory?.usage) === "warn" ? "#f0b35a" : "#7daef2";
  const distinctDisk = node.fullestDisk?.total != null && node.fullestDisk.total !== node.disk?.total
    ? node.fullestDisk : null;
  const diskUsed = distinctDisk ? distinctDisk.used : node.disk?.used;
  const diskUsageVal = node.fullestDisk?.percent ?? node.disk?.usage ?? mainDisk?.usage ?? null;
  const diskToneColor =
    loadTone(diskUsageVal) === "bad" ? "#ff4d12" : loadTone(diskUsageVal) === "warn" ? "#f0b35a" : "#a994e8";

  const mainInodeValid =
    mainDisk?.inodes?.usage != null &&
    (mainDisk.inodes.total == null || mainDisk.inodes.total > 0);

  const hasTablist = visibleTabs.length > 1;
  const tabPanelA11y = (tabId: NodeTab, fallbackLabel: string) => {
    const tabMeta = accessibleTabs.find((t) => t.id === tabId);
    const inTablist = hasTablist && visibleTabs.some((t) => t.id === tabId);
    return inTablist
      ? { role: "tabpanel" as const, "aria-labelledby": `aura-node-tab-${tabId}` }
      : { role: "region" as const, "aria-label": tabMeta?.label ?? fallbackLabel };
  };

  const netProbeEnabled =
    netRes.availability === "ok" ||
    directoryRes.availability === "ok" ||
    (netRange != null && netHistRes.availability === "ok");

  const tabContent: Partial<Record<NodeTab, ReactNode>> = {
    overview: showOverview ? (
      <div
        ref={tabPaneRef}
        key={`tab-overview:${committedSid}`}
        id="aura-node-panel-overview"
        {...tabPanelA11y("overview", "节点概况")}
        className="aura-tab-pane"
        aria-busy={switchingNode}
      >
        {/* Identity & Pricing Card */}
        <div className="aura-beam-shell">
          <section id="aura-node-hero-status" className="aura-node-hero-card">
            <div className="aura-node-hero-top">
              <div className="aura-node-hero-id">
                {node.os.iconUrl ? (
                  <img src={node.os.iconUrl} alt="" className="aura-node-os-ico" />
                ) : (
                  <span className="aura-node-os-fallback" aria-hidden="true">
                    <Server size={18} className="tone-gold" />
                  </span>
                )}
                <div className="aura-node-hero-titles">
                  <div className="aura-node-title-line">
                    <RegionFlag region={node.region} size={17} />
                    <h1 className="aura-page-title">{node.name}</h1>
                    {node.protocol && (
                      <span className="aura-proto-pill">{fm.protocol(node.protocol).text}</span>
                    )}
                    {detail?.containerLike && (
                      <span className="aura-proto-pill is-muted">CONTAINER</span>
                    )}
                  </div>
                  <div className="aura-node-hero-sub">
                    <span className="aura-hero-meta-seg">
                      <span>{fm.os(node.os).text}</span>
                      <span aria-hidden="true">·</span>
                      <span>{reg.label}{groupName ? ` · ${groupName}` : ""}</span>
                    </span>
                    <span className="aura-hero-meta-sep" aria-hidden="true">·</span>
                    <span className="aura-hero-meta-seg">
                      <span className={node.online ? "tone-good" : "tone-bad"}>
                        {node.online
                          ? `运行 ${node.uptime != null ? fm.uptime(node.uptime, { style: "detail" }).text : "—"}`
                          : node.lastOnlineAt
                            ? fm.offline(node.lastOnlineAt).text
                            : "已离线"}
                      </span>
                      {hasExpiry && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={expiryTone}>
                            到期 {fm.expiry(node.expiry, "remaining").text}
                            {node.expiry.at != null ? ` (${fm.dateTime(node.expiry.at, "date").text})` : ""}
                          </span>
                        </>
                      )}
                    </span>
                  </div>
                </div>
              </div>

              <div className="aura-detail-meta">
                {nodeVal && nodeVal.state === "ready" && nodeVal.remaining != null && (
                  <span
                    className="aura-detail-val-badge"
                    title={hideCash ? "资产金额已隐藏" : "单节点剩余价值"}
                    aria-label={hideCash ? "单节点剩余价值已隐藏" : undefined}
                  >
                    剩余 {hideCash ? "••••" : fm.money(nodeVal.remaining, nodeVal.currency).text}
                  </span>
                )}
                <span className={`aura-badge-live ${node.online ? "" : "is-off"}`}>
                  <span className={`aura-dot ${node.online ? "is-pulse" : "is-bad"}`} />
                  <span>{node.online ? "ONLINE" : "OFFLINE"}</span>
                </span>
              </div>
            </div>

            {(node.purchase || node.tags.length > 0) && (
              <div className="aura-node-offer-bar">
                <div className="aura-node-offer-left">
                  {node.purchase?.merchantName && (
                    <strong className="aura-node-merchant">{node.purchase.merchantName}</strong>
                  )}
                  {purchaseSpecs.length > 0 && (
                    <span className="tone-muted">{purchaseSpecs.join(" · ")}</span>
                  )}
                  {node.tags.map((t, idx) =>
                    t.href ? (
                      <a
                        key={`${t.name}-${idx}`}
                        href={t.href}
                        target={t.newWindow ? "_blank" : undefined}
                        rel={t.newWindow ? "noopener noreferrer" : undefined}
                        className={`aura-tag-chip ${t.kind === "purchase" ? "is-gold" : ""}`}
                      >
                        {t.icon && <SdkIcon name={t.icon} size={11} />}
                        <span>{t.name}</span>
                      </a>
                    ) : (
                      <span key={`${t.name}-${idx}`} className="aura-tag-chip">
                        {t.icon && <SdkIcon name={t.icon} size={11} />}
                        <span>{t.name}</span>
                      </span>
                    ),
                  )}
                </div>

                {node.purchase && (
                  <div className="aura-node-offer-right">
                    <div className="aura-node-price-box">
                      {node.purchase.price != null && node.purchase.currency && (
                        <span className="aura-node-price-main">
                          {fm.money(node.purchase.price, node.purchase.currency).text}
                          <span className="tone-muted">
                            /{fm.billingCycle(node.purchase.cycle, node.purchase.periodDays).text}
                          </span>
                        </span>
                      )}
                      {node.purchase.referencePrices.length > 0 && (
                        <span className="aura-node-price-ref">
                          {node.purchase.referencePrices
                            .slice(0, 2)
                            .map((rp) => {
                              const unit = rp.period === "reference-month" ? "月" : rp.period === "day" ? "天" : rp.period === "year" ? "年" : "";
                              return `${rp.approximate ? "≈" : ""}${fm.money(rp.amount, rp.currency).text}${unit ? `/${unit}` : ""}`;
                            })
                            .join(" · ")}
                        </span>
                      )}
                    </div>
                    <a
                      href={node.purchase.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="aura-pill-btn is-active aura-buy-btn"
                    >
                      <ShoppingBag size={12} />
                      <span>同款</span>
                    </a>
                  </div>
                )}
              </div>
            )}

            <ResourceNotice resource={detail?.view ? detailRes : viewRes} label="节点概况" />
            {detail && !detail.view && <ResourceNotice resource={detailRes} label="节点详情" />}
            {nodeVal?.state === "ready" && <ResourceNotice resource={valueRes} label="节点估值" />}

            {/* 4-Card Obsidian Telemetry Ring Grid */}
            <div className="aura-tel-grid-4">
              <div className="aura-tel-card">
                <div className="aura-tel-head">
                  <span className="aura-tel-k">处理器</span>
                  <span className="aura-tel-meta">
                    {node.cpu.logicalCores ?? node.cpu.cores ?? "—"} 核
                  </span>
                </div>
                <div className="aura-tel-body">
                  <div className="aura-tel-main">
                    <div className="aura-tel-big">
                      <MetricValue
                        value={node.cpu.usage}
                        format={(v) => `${Math.max(0, v).toFixed(1)}%`}
                      />
                    </div>
                    <div className="aura-tel-sub" title={node.cpu.model || undefined}>
                      {node.cpu.model || "CPU"}
                    </div>
                  </div>
                  <MetricRing pct={node.cpu.usage} color={cpuToneColor} label="CPU" />
                </div>
                <div className="aura-tel-foot">
                  <span>Load</span>
                  <span className="aura-tel-mono">
                    {node.load
                      ? `${node.load[0].toFixed(2)} / ${node.load[1].toFixed(2)} / ${node.load[2].toFixed(2)}`
                      : "—"}
                  </span>
                </div>
              </div>

              <div className="aura-tel-card">
                <div className="aura-tel-head">
                  <span className="aura-tel-k">内存</span>
                  <span className="aura-tel-meta">
                    {node.memory?.total != null ? `总量 ${fm.bytes(node.memory.total).text}` : "—"}
                  </span>
                </div>
                <div className="aura-tel-body">
                  <div className="aura-tel-main">
                    <div className="aura-tel-big">
                      <MetricValue
                        value={node.memory?.usage}
                        format={(v) => `${Math.max(0, Math.round(v))}%`}
                      />
                    </div>
                    <div className="aura-tel-sub">
                      已用 {node.memory?.used != null ? fm.bytes(Math.max(0, node.memory.used)).text : "—"}
                    </div>
                    {hasSwap && node.swap && (
                      <div className="aura-tel-sub tone-nebula">
                        Swap {fm.percent(node.swap.usage, 0).text} · {fm.bytes(node.swap.used).text} / {fm.bytes(node.swap.total).text}
                      </div>
                    )}
                  </div>
                  <MetricRing pct={node.memory?.usage} color={memToneColor} label="RAM" />
                </div>
                <div className="aura-tel-foot">
                  <span>可用</span>
                  <span className="aura-tel-mono">
                    {node.memory?.available != null ? fm.bytes(Math.max(0, node.memory.available)).text : "—"}
                  </span>
                </div>
              </div>

              <div className="aura-tel-card">
                <div className="aura-tel-head">
                  <span className="aura-tel-k">硬盘</span>
                  <span className="aura-tel-meta">
                    {distinctDisk ? `${distinctDisk.mount || "最满盘"} · ${fm.bytes(distinctDisk.total).text}`
                      : node.disk?.total != null ? `合计 ${fm.bytes(node.disk.total).text}` : "—"}
                  </span>
                </div>
                <div className="aura-tel-body">
                  <div className="aura-tel-main">
                    <div className="aura-tel-big">
                      <MetricValue
                        value={diskUsageVal}
                        format={(v) => `${Math.max(0, Math.round(v))}%`}
                      />
                    </div>
                    <div className="aura-tel-sub">
                      已用 {diskUsed != null ? fm.bytes(diskUsed).text : "—"}
                    </div>
                  </div>
                  <MetricRing pct={diskUsageVal} color={diskToneColor} label="DSK" />
                </div>
                <div className="aura-tel-foot">
                  <span>{mainInodeValid ? "主 Inode" : "主挂载"}</span>
                  <span className={`aura-tel-mono ${mainInodeValid && mainDisk?.showInodeWarning ? "tone-warn" : ""}`}>
                    {mainInodeValid && mainDisk?.inodes
                      ? `${Math.round(mainDisk.inodes.usage as number)}%${mainDisk.inodes.used != null && mainDisk.inodes.total != null ? ` · ${formatCompactCount(mainDisk.inodes.used)}/${formatCompactCount(mainDisk.inodes.total)}` : ""}`
                      : mainDisk?.mount || "—"}
                  </span>
                </div>
              </div>

              <div className="aura-tel-card">
                <div className="aura-tel-head">
                  <span className="aura-tel-k">网络流量</span>
                  <span className="aura-tel-meta">{primaryNic?.displayName || "实时"}</span>
                </div>
                <div className="aura-tel-net-speeds">
                  <div className="aura-tel-speed-row">
                    <span className="tone-gold">↓</span>
                    <strong>
                      <MetricValue value={node.net.inSpeed} format={(v) => fm.speed(Math.max(0, v)).text} />
                    </strong>
                  </div>
                  <div className="aura-tel-speed-row">
                    <span className="tone-ice">↑</span>
                    <strong>
                      <MetricValue value={node.net.outSpeed} format={(v) => fm.speed(Math.max(0, v)).text} />
                    </strong>
                  </div>
                </div>
                <div className="aura-tel-foot">
                  <span>
                    {activeTraffic?.unlimited
                      ? "不限量"
                      : activeTraffic?.usage != null
                        ? `账期 ${Math.round(activeTraffic.usage)}%`
                        : "周期流量"}
                  </span>
                  <span className="aura-tel-mono">
                    {activeTraffic?.used != null
                      ? `${formatTraffic(activeTraffic.used)}${activeTraffic.unlimited ? "" : activeTraffic.limit != null ? ` / ${formatTraffic(activeTraffic.limit)}` : ""}`
                      : "—"}
                  </span>
                </div>
              </div>
            </div>

            {/* Optional Hardware Sensors Row */}
            <FluidCollapse open={hasSensors}>
              <div className="aura-tel-sensor-row">
                <span className="tone-muted">硬件传感器</span>
                <span className="aura-tel-mono">
                  {temp ? <MetricValue value={temp.valueC} format={(v) => fm.temperature(v).text} /> : null}
                  {temp && fan ? " · " : null}
                  {fan ? <MetricValue value={fan.rpm} format={(v) => `${Math.round(v)} RPM`} /> : null}
                </span>
              </div>
            </FluidCollapse>
          </section>
        </div>

        {/* Historical Resource & Bandwidth Curves */}
        <section className="aura-panel">
          <div className="aura-panel-head">
            <div className="aura-panel-title">
              <span className="aura-title-ico">
                <Cpu size={13} className="tone-gold" />
              </span>
              <span>实时带宽与资源曲线</span>
              <ChartPendingStatus pending={updatingHistory} />
            </div>
            <SlidingPillGroup activeKey={range} className="aura-pills aura-node-range-pills">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  className={`aura-pill-btn ${range === r.key ? "is-active" : ""}`}
                  aria-pressed={range === r.key}
                  onClick={() => selectRange(r.key, "overview")}
                >
                  {r.label}
                </button>
              ))}
            </SlidingPillGroup>
          </div>

          <div className="aura-detail-grid">
            <div>
              <ResourceNotice resource={speedRes} />
              <FluidHeightBox
                morphKey={speedData?.range ?? "empty"}
                pending={speedPending && !speedData}
                placeholderHeight={185}
              >
                {speedData ? (
                  <div aria-busy={speedPending} inert={speedPending}>
                    <InteractiveChart
                      revealOnMount
                      selectionKey={`${sid}:${speedData.range}`}
                      series={[
                        { label: "下行 IN", color: "#f0b35a", data: speedData.inSpeed },
                        { label: "上行 OUT", color: "#7daef2", data: speedData.outSpeed },
                      ]}
                      timestamps={speedData.t}
                      formatVal={(v) => fm.speed(v).text}
                      yExponent={0.45}
                    />
                  </div>
                ) : (
                  <div className="chart-box" style={{ minHeight: 185, justifyContent: "center" }}>
                    <EmptyResource resource={speedRes} emptyText="当前时段暂无带宽记录" />
                  </div>
                )}
              </FluidHeightBox>
            </div>
            <div>
              <ResourceNotice resource={loadRes} />
              <FluidHeightBox
                morphKey={loadData?.range ?? "empty"}
                pending={loadPending && !loadData}
                placeholderHeight={185}
              >
                {loadData ? (
                  <div aria-busy={loadPending} inert={loadPending}>
                    <InteractiveChart
                      revealOnMount
                      selectionKey={`${sid}:${loadData.range}`}
                      series={[
                        { label: "CPU", color: "#f0b35a", data: loadData.cpu },
                        { label: "内存", color: "#7daef2", data: loadData.memory },
                        ...(hasSwapCurve
                          ? [{ label: "SWAP", color: "#a994e8", data: loadData.swap }]
                          : []),
                      ]}
                      timestamps={loadData.t}
                      maxFixed={100}
                      formatVal={(v) => `${v.toFixed(1)}%`}
                    />
                  </div>
                ) : (
                  <div className="chart-box" style={{ minHeight: 185, justifyContent: "center" }}>
                    <EmptyResource resource={loadRes} emptyText="当前时段暂无资源记录" />
                  </div>
                )}
              </FluidHeightBox>
            </div>
          </div>

          {hasPerCore && perCore && (
            <div className="cw-percore-strip">
              <div className="cw-percore-head">
                <span>CPU CORE MATRIX</span>
                <span>{perCore.length} CORES LIVE</span>
              </div>
              <div className="cw-percore-bars">
                {perCore.map((val, idx) => {
                  const tone = loadTone(val);
                  return (
                    <div
                      key={idx}
                      className="cw-core-col"
                      title={`Core #${idx} · ${val != null ? `${val.toFixed(1)}%` : "—"}`}
                    >
                      <span className="cw-core-idx">C{idx}</span>
                      <SmoothBar
                        pct={val}
                        tone={tone === "good" ? "gold" : tone}
                        variant="core"
                        resetKey={sid}
                      />
                      <MetricValue
                        value={val}
                        format={(v) => `${Math.round(v)}%`}
                        className="cw-core-val"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Dedicated Traffic Ledger & Bar Chart */}
        <section className="aura-panel">
          <div className="aura-panel-head">
            <div className="aura-panel-title">
              <span className="aura-title-ico">
                <Activity size={13} className="tone-good" />
              </span>
              <span>流量统计</span>
              {resetText && resetText !== "--" && (
                <span className="aura-panel-meta">· 重置 {resetText}</span>
              )}
            </div>
            {trafficVal && trafficVal.availableViews.length > 1 && (
              <SlidingPillGroup activeKey={trafficVal.effectiveView}>
                {trafficVal.availableViews.map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={`aura-pill-btn ${trafficVal.effectiveView === v ? "is-active" : ""}`}
                    aria-pressed={trafficVal.effectiveView === v}
                    onClick={() => handle.traffic.setView(v)}
                  >
                    {v === "monthly" ? "自然月" : "账单周期"}
                  </button>
                ))}
              </SlidingPillGroup>
            )}
          </div>

          {trafficRes.availability === "ok" && <ResourceNotice resource={trafficRes} label="流量账本" />}

          <div className="aura-kv-grid aura-kv-grid-4">
            <div className="aura-kv-item">
              <div className="aura-kv-k">本期已用</div>
              <div className="aura-kv-v">
                <MetricValue value={activeTraffic?.used} format={formatTraffic} />
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">总额度</div>
              <div className="aura-kv-v">
                {activeTraffic?.unlimited ? (
                  "不限量"
                ) : (
                  <MetricValue value={activeTraffic?.limit} format={formatTraffic} />
                )}
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">下载 / 上传</div>
              <div className="aura-kv-v aura-kv-traffic-pair">
                <span className="cw-nowrap">
                  <MetricValue value={activeTraffic?.inUsed} format={formatTraffic} prefix="↓ " />
                </span>
                <span className="aura-kv-pair-sep" aria-hidden="true">·</span>
                <span className="cw-nowrap">
                  <MetricValue value={activeTraffic?.outUsed} format={formatTraffic} prefix="↑ " />
                </span>
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">今日用量</div>
              <div className="aura-kv-v">
                <MetricValue value={activeTraffic?.todayUsed} format={formatTraffic} />
              </div>
            </div>
          </div>

          {trafficPrecisionText && (
            <div className="aura-precision-note" role="note">
              <AlertTriangle size={12} aria-hidden="true" />
              <span>{trafficPrecisionText}</span>
            </div>
          )}

          {trafficHistRes.availability === "ok" && (
            <div className="cw-thist-box">
              <ResourceNotice resource={trafficHistRes} label="流量趋势" />
              <div className="cw-thist-head">
                <span className="cw-thist-lbl" role="status">
                  {trafficPending && trafficHistData
                    ? `加载中 · 当前${TRAFFIC_GRANS.find((g) => g.key === displayedGran)?.label}`
                    : "分时段流量走势"}
                </span>
                <SlidingPillGroup activeKey={trafficGran} className="cw-thist-tabs">
                  {TRAFFIC_GRANS.map((g) => (
                    <button
                      key={g.key}
                      type="button"
                      className={`cw-mini-tab ${trafficGran === g.key ? "is-active" : ""}`}
                      aria-pressed={trafficGran === g.key}
                      onClick={() => setTrafficGran(g.key)}
                    >
                      {g.label}
                    </button>
                  ))}
                </SlidingPillGroup>
              </div>
              <TrafficBarChart
                sid={sid}
                trafficGran={trafficGran}
                displayedGran={displayedGran}
                trafficBuckets={trafficBuckets}
                maxBucketTotal={maxBucketTotal}
                trafficPending={trafficPending}
                phase={trafficHistRes.phase}
                errorText={trafficHistRes.error ? fm.error(trafficHistRes.error).text : null}
                unitBase={activeTraffic?.unitBase ?? node.traffic.unitBase}
              />
              <div className="cw-thist-axis">
                <span>
                  {trafficBuckets.length > 0 && fm.dateTime(
                    trafficBuckets[0].startAt,
                    displayedGran === "hour" ? "time" : "date",
                    trafficBuckets[0].timeZone ?? undefined,
                  ).text}
                </span>
                <span>{trafficBuckets.length > 0 ? "当前" : "\u00a0"}</span>
              </div>
            </div>
          )}
        </section>

        {/* Bottom 2-Column Split: Network Devices & Storage/Disk */}
        <div className="aura-detail-grid">
          <section className="aura-panel">
            <div className="aura-panel-head">
              <div className="aura-panel-title">
                <span className="aura-title-ico">
                  <Network size={13} className="tone-ice" />
                </span>
                <span>网络设备与连接</span>
              </div>
              {primaryNic && (
                <span className="aura-panel-meta">主网卡 {primaryNic.displayName}</span>
              )}
            </div>

            <div className="aura-kv-grid aura-kv-grid-2">
              <div className="aura-kv-item">
                <div className="aura-kv-k">TCP / UDP 连接数</div>
                <div className="aura-kv-v">
                  {detail?.connections?.tcp != null || detail?.connections?.udp != null ? (
                    <>
                      {"TCP "}
                      <MetricValue value={detail?.connections?.tcp} format={(v) => String(Math.max(0, Math.round(v)))} />
                      {" · UDP "}
                      <MetricValue value={detail?.connections?.udp} format={(v) => String(Math.max(0, Math.round(v)))} />
                    </>
                  ) : "—"}
                  {(detail?.connections?.tcpEstablished != null || detail?.connections?.tcpListen != null) ? (
                    <div className="aura-conn-sub">
                      {detail.connections.tcpEstablished != null ? (
                        <>
                          {"EST "}
                          <MetricValue
                            value={detail.connections.tcpEstablished}
                            format={(v) => String(Math.max(0, Math.round(v)))}
                          />
                        </>
                      ) : null}
                      {detail.connections.tcpEstablished != null && detail.connections.tcpListen != null ? " / " : null}
                      {detail.connections.tcpListen != null ? (
                        <>
                          {"LSN "}
                          <MetricValue
                            value={detail.connections.tcpListen}
                            format={(v) => String(Math.max(0, Math.round(v)))}
                          />
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>

              {primaryNic && (
                <div className="aura-kv-item">
                  <div className="aura-kv-k">
                    {primaryNic.displayName}
                    {primaryNic.selected ? " · 统计网卡" : ""}
                  </div>
                  <div className="aura-kv-v">
                    <span className="tone-gold">
                      ↓ <MetricValue value={primaryNic.inTotal} format={(v) => fm.bytes(Math.max(0, v)).text} />
                    </span>
                    {" · "}
                    <span className="tone-ice">
                      ↑ <MetricValue value={primaryNic.outTotal} format={(v) => fm.bytes(Math.max(0, v)).text} />
                    </span>
                    {primaryNic.total != null && (
                      <div className="aura-conn-sub">
                        开机累计 {fm.bytes(Math.max(0, primaryNic.total)).text}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {otherNics.length > 0 && (
              <div className="aura-other-disks" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="aura-other-disks-toggle"
                  aria-expanded={otherNicsOpen}
                  onClick={() => setOtherNicsOpen((v) => !v)}
                >
                  <ChevronRight size={12} className={`aura-nq-chev ${otherNicsOpen ? "is-open" : ""}`} />
                  <span>其他网卡 ({otherNics.length})</span>
                </button>
                <FluidCollapse open={otherNicsOpen} className="cw-collapse-zero">
                  <div className="aura-other-disks-list">
                    {otherNics.map((nic, idx) => (
                      <div key={`${nic.id}-${idx}`} className="aura-other-disk-row">
                        <span className="aura-other-disk-name">
                          {nic.displayName}
                          {nic.isVirtual ? <span className="tone-muted"> · 虚拟</span> : null}
                        </span>
                        <span className="aura-other-disk-val">
                          <span className="tone-gold">↓ {fm.bytes(nic.inTotal).text}</span>
                          {" · "}
                          <span className="tone-ice">↑ {fm.bytes(nic.outTotal).text}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </FluidCollapse>
              </div>
            )}
          </section>

          {(hasStorage || hasDiskIo) && (
            <section className="aura-panel">
              <div className="aura-panel-head">
                <div className="aura-panel-title">
                  <span className="aura-title-ico">
                    <HardDrive size={13} className="tone-nebula" />
                  </span>
                  <span>{detail?.disks?.length || detail?.otherDisks?.length ? "磁盘挂载" : "硬盘与 I/O"}</span>
                </div>
              </div>

              {detail?.disks?.length ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                  {detail.disks.map((d, idx) => {
                    const diskTone = severityToTone(d.severity, loadTone(d.usage));
                    return (
                      <div key={`${d.mount}-${idx}`} className="aura-kv-item">
                        <div className="aura-disk-row">
                          <span className="aura-disk-name">
                            {d.mount}
                            <span className="tone-muted"> · {fm.disk(d).text}</span>
                            {d.pool && <span className="aura-disk-pool" title={`ZFS 存储池 ${d.pool}`}>ZFS · {d.pool}</span>}
                            {d.inodes?.usage != null && (d.inodes.total == null || d.inodes.total > 0) && (
                              <span
                                className={`aura-inode-badge ${d.showInodeWarning ? "is-warn" : ""}`}
                                title={d.inodes.used != null && d.inodes.total != null ? `Inode ${d.inodes.used} / ${d.inodes.total}` : undefined}
                              >
                                Inode {Math.round(d.inodes.usage)}%
                              </span>
                            )}
                          </span>
                          <span className="aura-disk-meta">
                            <span className="tone-muted">
                              {d.used != null && d.total != null ? (
                                <>
                                  <MetricValue value={d.used} format={(v) => fm.bytes(Math.max(0, v)).text} />
                                  {` / ${fm.bytes(d.total).text}`}
                                </>
                              ) : "—"}
                            </span>
                            {d.usage != null && (
                              <strong className={diskTone === "bad" ? "tone-bad" : diskTone === "warn" ? "tone-warn" : ""}>
                                <MetricValue value={d.usage} format={(v) => `${Math.round(v)}%`} />
                              </strong>
                            )}
                          </span>
                        </div>
                        <div style={{ marginTop: 7 }}>
                          <SmoothBar
                            pct={d.usage}
                            tone={diskTone === "bad" ? "bad" : diskTone === "warn" ? "warn" : "nebula"}
                            variant="quota"
                            resetKey={sid}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {hasDiskIo && diskIo && (
                <div className="aura-diskio-strip">
                  <div className="aura-diskio-cell">
                    <span>读速度</span>
                    <strong>
                      {diskIo.readSpeed != null ? (
                        <MetricValue value={diskIo.readSpeed} format={(v) => fm.speed(Math.max(0, v)).text} />
                      ) : "—"}
                    </strong>
                  </div>
                  <div className="aura-diskio-cell">
                    <span>写速度</span>
                    <strong>
                      {diskIo.writeSpeed != null ? (
                        <MetricValue value={diskIo.writeSpeed} format={(v) => fm.speed(Math.max(0, v)).text} />
                      ) : "—"}
                    </strong>
                  </div>
                  <div className="aura-diskio-cell">
                    <span>IOPS</span>
                    <strong>
                      {diskIo.iops != null ? (
                        <MetricValue value={diskIo.iops} format={(v) => `${Math.max(0, Math.round(v))}`} />
                      ) : "—"}
                    </strong>
                  </div>
                  <div className="aura-diskio-cell">
                    <span>等待</span>
                    <strong>
                      {diskIo.awaitMs != null ? (
                        <MetricValue value={diskIo.awaitMs} format={(v) => fm.latency(Math.max(0, v)).text} />
                      ) : "—"}
                    </strong>
                  </div>
                </div>
              )}

              {detail?.otherDisks?.length ? (
                <div className="aura-other-disks">
                  <button
                    type="button"
                    className="aura-other-disks-toggle"
                    aria-expanded={otherDisksOpen}
                    onClick={() => setOtherDisksOpen((v) => !v)}
                  >
                    <ChevronRight size={12} className={`aura-nq-chev ${otherDisksOpen ? "is-open" : ""}`} />
                    <span>其他挂载 ({detail.otherDisks.length})</span>
                  </button>
                  <FluidCollapse open={otherDisksOpen} className="cw-collapse-zero">
                    <div className="aura-other-disks-list">
                      {detail.otherDisks.map((od, idx) => (
                        <div key={`${od.mountId ?? od.mount}-${idx}`} className="aura-other-disk-row">
                          <span className="aura-other-disk-name" title={od.mount}>
                            {od.mount}
                            <span className="tone-muted"> · {fm.disk(od).text}</span>
                          </span>
                          <span className="aura-other-disk-val">
                            {od.used != null && od.total != null
                              ? `${fm.bytes(Math.max(0, od.used)).text} / ${fm.bytes(od.total).text}`
                              : "—"}
                            {od.usage != null ? ` (${Math.round(od.usage)}%)` : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  </FluidCollapse>
                </div>
              ) : null}

              {showDiskHistory && (
                <div className="cw-thist-box">
                  <ResourceNotice resource={diskHistRes} label="硬盘趋势" />
                  <div className="cw-thist-head">
                    <span className="cw-thist-lbl">
                      硬盘趋势
                      <ChartPendingStatus pending={diskHistPending && diskHistData != null} />
                    </span>
                    <SlidingPillGroup activeKey={diskRange} className="cw-thist-tabs">
                      {DISK_RANGES.map((r) => (
                        <button
                          key={r.key}
                          type="button"
                          className={`cw-mini-tab ${diskRange === r.key ? "is-active" : ""}`}
                          aria-pressed={diskRange === r.key}
                          onClick={() => setDiskRange(r.key)}
                        >
                          {r.label}
                        </button>
                      ))}
                    </SlidingPillGroup>
                  </div>
                  <FluidHeightBox
                    morphKey={`${diskRange}:${diskHistSeries.length}:${diskHistRes.error ? "err" : "ok"}`}
                    pending={diskHistPending && !diskHistData}
                    placeholderHeight={132}
                  >
                    {diskHistData && diskHistSeries.length > 0 ? (
                      <InteractiveChart
                        revealOnMount
                        compact
                        selectionKey={`${sid}:disk:${diskRange}`}
                        series={diskHistSeries}
                        timestamps={diskHistData.t}
                        viewWidth={420}
                        height={98}
                        maxFixed={100}
                        formatVal={(v) => `${v.toFixed(1)}%`}
                      />
                    ) : (
                      <EmptyResource resource={diskHistRes} emptyText="当前时段暂无硬盘记录" />
                    )}
                  </FluidHeightBox>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    ) : null,

    "ip-info": showIpTab ? (
      <div
        ref={tabPaneRef}
        key={`tab-ip-info:${committedSid}`}
        id="aura-node-panel-ip-info"
        {...tabPanelA11y("ip-info", "IP 信息")}
        className="aura-tab-pane"
        aria-busy={switchingNode}
      >
        <div className="aura-ip-tab-split">
          {/* Left Column: Geo + IP Risk */}
          <div ref={ipLeftColRef} className={`aura-ip-left-col ${ipSettling ? "is-ip-settling" : ""}`}>
            {ipRes.data && ipRes.availability === "ok" && riskMeta ? (
              <section className="aura-panel">
                <div className="aura-panel-head">
                  <div className="aura-panel-title">
                    <span className="aura-title-ico">
                      <Shield size={13} className={riskMeta.tone} />
                    </span>
                    <span>IP 情报与风控</span>
                  </div>
                  {ipRes.data.queriedAt != null && (
                    <span className="aura-panel-meta">
                      {fm.relative(ipRes.data.queriedAt).text}
                    </span>
                  )}
                </div>

                <ResourceNotice resource={ipRes} />

                <div className="aura-ip-geo-card">
                  <div className="aura-ip-geo-top">
                    <RegionFlag region={node.region} size={20} />
                    <div>
                      <div className="aura-ip-geo-country">
                        {ipRes.data.location.countryName || reg.label}
                      </div>
                      <div className="aura-ip-geo-city">
                        {dedupeGeoParts([ipRes.data.location.region, ipRes.data.location.city])}
                      </div>
                    </div>
                  </div>
                  <div className="aura-ip-geo-badges">
                    {node.protocol && <span className="aura-proto-pill">{fm.protocol(node.protocol).text}</span>}
                    {ipRes.data.location.timezone && (
                      <span className="tone-muted">{ipRes.data.location.timezone}</span>
                    )}
                    {ipRes.data.location.matchesNodeRegion === false && (
                      <span className="aura-ip-note tone-warn">与标注地区不同</span>
                    )}
                    {ipRes.data.hasConflict && (
                      <span className="aura-ip-note tone-warn">多源分歧</span>
                    )}
                  </div>
                </div>

                <div className="aura-ip-risk-box">
                  <div className="aura-ip-risk-head">
                    <span className="aura-kv-k">IP 风险评分</span>
                    {ipRes.data.risk.deltaFromPrevious != null && (
                      <span
                        className={
                          ipRes.data.risk.deltaFromPrevious > 0
                            ? "tone-bad"
                            : ipRes.data.risk.deltaFromPrevious < 0
                              ? "tone-good"
                              : "tone-muted"
                        }
                        style={{ fontSize: 11, fontFamily: "var(--font-mono)" }}
                      >
                        较上次 {ipRes.data.risk.deltaFromPrevious > 0 ? "+" : ""}
                        {ipRes.data.risk.deltaFromPrevious} 分
                      </span>
                    )}
                  </div>
                  <div className="aura-ip-risk-score-row">
                    <span className={`aura-ip-risk-num ${riskMeta.tone}`}>
                      {ipRes.data.risk.score != null ? ipRes.data.risk.score : "—"}
                    </span>
                    <span className={`aura-ip-risk-tag is-${riskMeta.level}`}>
                      {riskMeta.text}
                    </span>
                  </div>
                  {riskHistorySeries && (
                    <div className="aura-ip-history">
                      <InteractiveChart
                        compact
                        revealOnMount
                        timeScale
                        selectionKey={`${sid}:ip-risk`}
                        series={riskHistorySeries.series}
                        timestamps={riskHistorySeries.timestamps}
                        viewWidth={320}
                        height={68}
                        maxFixed={100}
                        peakLabel="峰值"
                        formatVal={(v) => String(Math.round(v))}
                      />
                    </div>
                  )}
                </div>

                {/* Concise 3 Core Risk Flags (matches official clarity) */}
                {coreIpSignals.length > 0 && (
                  <div className="aura-ip-core-list">
                    {coreIpSignals.map((row) => (
                      <div key={row.key} className="aura-ip-core-row">
                        <span>{row.label}</span>
                        <span className={`aura-ip-core-pill ${row.state === "detected" ? "is-bad" : "is-good"}`}>
                          {row.state === "detected" ? "已检出" : "未检出"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {ipSignalItems.length > 0 && (
                  <div className="aura-other-disks" style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="aura-other-disks-toggle"
                      aria-expanded={allSignalsOpen}
                      onClick={() => setAllSignalsOpen((v) => !v)}
                    >
                      <ChevronRight size={12} className={`aura-nq-chev ${allSignalsOpen ? "is-open" : ""}`} />
                      <span>查看全部检测依据 ({ipSignalItems.length})</span>
                    </button>
                    <FluidCollapse open={allSignalsOpen} className="cw-collapse-zero">
                      <div className="aura-chip-list aura-ip-signals" style={{ marginTop: 8 }}>
                        {ipSignalItems.map(({ sig, label, isDanger }) => {
                          const detected = sig.state === "detected";
                          const cls = detected ? (isDanger ? "is-danger" : "is-caution") : "is-safe";
                          const stateTone = detected ? (isDanger ? "tone-bad" : "tone-warn") : "tone-good";
                          return (
                            <span key={sig.kind} className={`aura-ip-sig ${cls}`}>
                              <span className="aura-ip-sig-k">{label}</span>
                              <span className={`aura-ip-sig-v ${stateTone}`}>
                                {fm.state("ipSignalState", sig.state).text}
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    </FluidCollapse>
                  </div>
                )}

                {ipRes.data.attributions.length > 0 && (
                  <div className="aura-ip-attrib">
                    {ipRes.data.attributions.map((attr, idx) =>
                      attr.href ? (
                        <a key={idx} href={attr.href} target="_blank" rel="noopener noreferrer">
                          {attr.text}
                        </a>
                      ) : (
                        <span key={idx}>{attr.text}</span>
                      ),
                    )}
                  </div>
                )}
              </section>
            ) : ipRes.availability === "ok" && ipRes.phase === "loading" && !ipRes.error ? (
              <section className="aura-panel aura-ip-skel-panel" aria-busy="true">
                <div className="aura-panel-title" style={{ marginBottom: 12 }}>
                  <Shield size={13} className="tone-gold" />
                  <span>IP 情报与风控</span>
                </div>
                <div className="aura-ip-skel-geo" />
                <div className="aura-ip-skel-risk" />
                <div className="aura-ip-skel-rows">
                  <div className="aura-ip-skel-row" />
                  <div className="aura-ip-skel-row" />
                  <div className="aura-ip-skel-row" />
                  <div className="aura-ip-skel-row" />
                </div>
              </section>
            ) : (
              <section className="aura-panel">
                <div className="aura-panel-title" style={{ marginBottom: 10 }}>
                  <Shield size={13} className="tone-gold" />
                  <span>IP 情报与风控</span>
                </div>
                <EmptyResource resource={ipRes} emptyText="暂无公开 IP 情报" />
              </section>
            )}
          </div>

          {/* Right Column: Unified Streaming Unlock Panel (embeds 3 KPI cards inside so header never jumps) */}
          <div className="aura-ip-right-col">
            {streamRes.availability === "ok" && (
              <section ref={streamPanelRef} className="aura-panel">
                <div className="aura-panel-head">
                  <div className="aura-panel-title">
                    <span className="aura-title-ico">
                      <Tv size={13} className="tone-gold" />
                    </span>
                    <span>平台解锁结果</span>
                    {outlet && (
                      <SlidingPillGroup activeKey={outlet.family} className="aura-pills">
                        {families?.map(({ family }) => (
                          <button key={family} type="button" aria-pressed={outlet.family === family}
                            className={`aura-mini-chip ${outlet.family === family ? "is-active" : ""}`}
                            onClick={() => setChosenFamily(family)}>
                            {{ ipv4: "IPv4", ipv6: "IPv6", dual: "双栈", unknown: "未知出口" }[family]}
                          </button>
                        ))}
                      </SlidingPillGroup>
                    )}
                    {reportView?.report?.checkedAt != null && (
                      <span className="aura-panel-meta">
                        · {fm.relative(reportView.report.checkedAt).text}
                      </span>
                    )}
                  </div>

                  {reportView?.report && (
                    <SlidingPillGroup activeKey={streamTab} className="aura-pills aura-stream-cat-pills">
                      <button
                        type="button"
                        className={`aura-pill-btn ${streamTab === "popular" ? "is-active" : ""}`}
                        aria-pressed={streamTab === "popular"}
                        onClick={() => setStreamTab("popular")}
                      >
                        <span>常用</span>
                        <span className="aura-pill-count">{reportView.popularCounts.total}</span>
                      </button>
                      <button
                        type="button"
                        id="aura-stream-all"
                        className={`aura-pill-btn ${streamTab === "all" ? "is-active" : ""}`}
                        aria-pressed={streamTab === "all"}
                        onClick={() => setStreamTab("all")}
                      >
                        <span>全部</span>
                        <span className="aura-pill-count">{allPlatforms.length}</span>
                      </button>
                      {aiCount > 0 && (
                        <button
                          type="button"
                          className={`aura-pill-btn ${streamTab === "ai" ? "is-active" : ""}`}
                          aria-pressed={streamTab === "ai"}
                          onClick={() => setStreamTab("ai")}
                        >
                          <span>AI 服务</span>
                          <span className="aura-pill-count">{aiCount}</span>
                        </button>
                      )}
                      {changedPlatforms.length > 0 && (
                        <button
                          type="button"
                          className={`aura-pill-btn ${streamTab === "changes" ? "is-active" : ""}`}
                          aria-pressed={streamTab === "changes"}
                          onClick={() => setStreamTab("changes")}
                        >
                          <span>有变化</span>
                          <span className="aura-pill-count">{changedPlatforms.length}</span>
                        </button>
                      )}
                    </SlidingPillGroup>
                  )}
                </div>

                {outlet?.skipped && <div className="tone-muted">最近一次检测跳过了该出口{outlet.report ? "，以下为上次报告" : ""}</div>}
                {reportView?.report && (
                  <div className="aura-stream-kpi-3">
                    <div className="aura-stream-kpi-card">
                      <div className="aura-kv-k">可用平台</div>
                      <div className="aura-stream-kpi-val">
                        <strong className="tone-good">{reportView.counts.available}</strong>
                        <span className="tone-muted"> / {reportView.counts.total}</span>
                      </div>
                      <div className="aura-stream-kpi-sub">
                        {reportView.counts.unavailable} 不可用 · {reportView.counts.restricted} 受限
                      </div>
                    </div>
                    <div className="aura-stream-kpi-card">
                      <div className="aura-kv-k">常用平台</div>
                      <div className="aura-stream-kpi-val">
                        <strong>{reportView.popularCounts.available}</strong>
                        <span className="tone-muted"> / {reportView.popularCounts.total}</span>
                      </div>
                      <div className="aura-stream-kpi-sub">
                        {reportView.popularCounts.unavailable + reportView.popularCounts.restricted} 项不可用或受限
                      </div>
                    </div>
                    <div className="aura-stream-kpi-card">
                      <div className="aura-kv-k">本次变化</div>
                      <div className="aura-stream-kpi-val">
                        <strong className={comparison?.changes ? "tone-gold" : ""}>
                          {comparison?.available ? (comparison?.changes ?? 0) : "—"}
                        </strong>
                      </div>
                      <div className="aura-stream-kpi-sub">
                        {comparison?.available ? (
                          (() => {
                            const cmp = comparison;
                            const gained = cmp.gained ?? 0;
                            const lost = cmp.lost ?? 0;
                            const totalChanges = cmp.changes ?? 0;
                            const other = cmp.other ?? Math.max(0, totalChanges - gained - lost);
                            if (gained === 0 && lost === 0 && other === 0 && totalChanges === 0) {
                              return "与上次一致";
                            }
                            return (
                              <>
                                {gained > 0 && <span className="tone-good">↑ {gained} 恢复 </span>}
                                {lost > 0 && <span className="tone-bad">↓ {lost} 失效 </span>}
                                {other > 0 && <span className="tone-warn">↔ {other} 项地区/状态变化</span>}
                              </>
                            );
                          })()
                        ) : "暂无可比历史"}
                      </div>
                    </div>
                  </div>
                )}

                <ResourceNotice
                  resource={streamQueryRes.data && (streamQueryRes.freshness === "stale" || streamQueryRes.error) ? streamQueryRes : streamRes}
                  label="解锁报告"
                />

                {reportView?.report && (
                  <div className="aura-stream-toolbar">
                    <div className="aura-stream-status-pills">
                      {(
                        [
                          { key: "all", label: "全部状态" },
                          { key: "ok", label: "可用" },
                          { key: "partial", label: "受限" },
                          { key: "no", label: "不可用" },
                          ...(hasUnknownPlatforms || streamStatus === "unknown"
                            ? [{ key: "unknown" as StreamStatusFilter, label: "异常" }]
                            : []),
                        ] as { key: StreamStatusFilter; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          className={`aura-mini-chip ${streamStatus === opt.key ? "is-active" : ""}`}
                          aria-pressed={streamStatus === opt.key}
                          onClick={() => setStreamStatus(opt.key)}
                        >
                          <span>{opt.label}</span>
                          {streamStatusCounts && opt.key !== "all" && (
                            <span className="tone-muted">{streamStatusCounts[opt.key]}</span>
                          )}
                        </button>
                      ))}
                    </div>

                    <div className="aura-search-wrap aura-stream-search-inline">
                      <Search size={13} className="aura-search-icon" />
                      <input
                        ref={streamSearchInputRef}
                        type="search"
                        className="aura-search-input"
                        placeholder="搜索平台或地区..."
                        aria-label="搜索平台或地区"
                        value={streamSearch}
                        onChange={(e) => setStreamSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape" && streamSearch) {
                            e.preventDefault();
                            setStreamSearch("");
                          }
                        }}
                      />
                      {streamSearch && (
                        <button
                          type="button"
                          className="aura-search-clear cw-chip-pop"
                          aria-label="清除搜索"
                          onClick={() => {
                            streamSearchInputRef.current?.focus({ preventScroll: true });
                            setStreamSearch("");
                          }}
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <FluidHeightBox morphKey={`${outlet?.family}:${streamTab}:${streamStatus}:${streamSearch}:${filteredPlatforms.length}`}>
                  {!reportView?.report ? (
                    <EmptyResource
                      resource={streamRes}
                      emptyText={
                        streamRes.data?.error
                          ? fm.error(streamRes.data.error).text
                          : streamRes.data?.readState === "error" || streamRes.data?.lastAttempt?.state === "failed"
                            ? fm.state("read", "error").text
                            : "暂无公开解锁报告"
                      }
                    />
                  ) : filteredPlatforms.length === 0 ? (
                    <div className="aura-net-empty tone-muted" style={{ padding: "22px 0" }}>
                      {streamSearch.trim() ? `未找到匹配「${streamSearch.trim()}」的平台` : "当前筛选条件下暂无平台"}
                    </div>
                  ) : (
                    <div className="aura-stream-table">
                      <div className="aura-stream-thead" aria-hidden="true">
                        <span>平台 / 分类</span>
                        <span>当前结果</span>
                        <span>识别地区</span>
                        <span>近期检测</span>
                        <span>较上次变化</span>
                      </div>
                      <div ref={streamGridRef} className="aura-stream-tbody">
                        {filteredPlatforms.map((p) => {
                          const kind = p.current.kind;
                          const statusTone =
                            kind === "ok" ? "tone-good" : kind === "partial" ? "tone-warn" : kind === "no" ? "tone-bad" : "tone-muted";
                          const changeLabel =
                            p.change === "gained"
                              ? "恢复可用"
                              : p.change === "lost"
                                ? "变为不可用"
                                : p.change === "other"
                                  ? "地区/状态变化"
                                  : p.change === "incomparable" ? "暂无对比" : "保持不变";
                          const changeTone =
                            p.change === "gained" ? "tone-good" : p.change === "lost" ? "tone-bad" : p.change === "other" ? "tone-warn" : "tone-muted";
                          return (
                            <div key={p.id} data-platform-id={p.id} className={`aura-stream-trow is-${kind}`}>
                              <div className="aura-stream-tcell-name">
                                <span className={`aura-stream-dot is-${kind}`} aria-hidden="true" />
                                <div>
                                  <div className="aura-stream-name">{p.name}</div>
                                  <div className="aura-stream-group">{p.groupName}</div>
                                </div>
                              </div>
                              <div className="aura-stream-tcell-status">
                                <span className={`aura-stream-pill is-${kind} ${statusTone}`}>
                                  {fm.state("platform", p.current.status).text}
                                </span>
                              </div>
                              <div className="aura-stream-tcell-region">
                                {p.current.region || <span className="tone-muted">—</span>}
                              </div>
                              <div className="aura-stream-tcell-tl">
                                {p.timeline.length >= 2 ? (
                                  <PlatformTimeline
                                    platformId={p.id}
                                    platformName={p.name}
                                    timeline={p.timeline}
                                  />
                                ) : (
                                  <span className="tone-muted">—</span>
                                )}
                              </div>
                              <div className={`aura-stream-tcell-chg ${changeTone}`}>
                                {changeLabel}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </FluidHeightBox>
              </section>
            )}
          </div>
        </div>
      </div>
    ) : null,

    "network-quality": showNetTab ? (
      <div
        ref={tabPaneRef}
        key={`tab-network-quality:${committedSid}`}
        id="aura-node-panel-network-quality"
        {...tabPanelA11y("network-quality", "网络质量")}
        className="aura-tab-pane"
        aria-busy={switchingNode}
      >
        {hasIspData && net?.isps && (
          <div className="aura-isp-grid">
            {net.isps.map((isp) => (
              <div key={isp.code} className="aura-kv-item">
                <div className="aura-isp-head">
                  <div className="aura-kv-k" title={isp.isp}>{isp.isp}</div>
                  {config.home.ispRouteEnabled !== false && isp.route && (
                    <span
                      className="aura-isp-route-badge"
                      data-tier={isp.route.tier}
                      title={
                        isp.route.candidates?.length
                          ? `${isp.route.label}（${isp.route.candidates.map((c) => `${c.targetName}: ${c.label}`).join(" / ")}）`
                          : `回程线路：${isp.route.label}`
                      }
                    >
                      {isp.route.label}
                    </span>
                  )}
                </div>
                <div className={`aura-kv-v aura-lat-val tone-${pingTone(isp.latencyMs, isp.latencySeverity)}`}>
                  {isp.unresponsive && isp.latencyMs == null
                    ? "无响应"
                    : <MetricValue value={isp.latencyMs} format={(v) => fm.latency(Math.max(0, v)).text} />}
                </div>
                <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 2 }}>
                  丢包 <MetricValue value={isp.lossPct} format={(v) => fm.loss(Math.max(0, v)).text} />
                </div>
              </div>
            ))}
          </div>
        )}

        <section className="aura-panel">
          <div className="aura-panel-head aura-node-net-head">
            <div className="aura-panel-title">
              <span className="aura-title-ico">
                <Globe size={13} className="tone-gold" />
              </span>
              <span>单节点网络质量分析</span>
              {selectedLabelSummary && <span className="aura-panel-sub" title={selectedLabelSummary}>· {selectedLabelSummary}</span>}
              <ChartPendingStatus pending={netHistPending && netHist != null} />
            </div>

            {netRange && netProbeEnabled && (
              <div className="aura-net-controls">
                <button
                  type="button"
                  className={`aura-pill-btn aura-net-ctl-ref ${netMetric === "latency" && showRefLines ? "is-active" : ""}`}
                  aria-pressed={netMetric === "latency" && showRefLines}
                  disabled={netMetric !== "latency"}
                  onClick={() => setShowRefLines((v) => !v)}
                  title={netMetric === "latency" ? "显示或隐藏 P95 / P99 参考虚线" : "仅延迟模式可用"}
                >
                  P95/P99 线
                </button>

                <span className="aura-net-ctl-sep" aria-hidden="true" />

                <SlidingPillGroup activeKey={netMetric} className="aura-pills aura-net-ctl-metric">
                  <button
                    type="button"
                    className={`aura-pill-btn ${netMetric === "latency" ? "is-active" : ""}`}
                    aria-pressed={netMetric === "latency"}
                    onClick={() => setNetMetric("latency")}
                  >
                    延迟
                  </button>
                  <button
                    type="button"
                    className={`aura-pill-btn ${netMetric === "loss" ? "is-active" : ""}`}
                    aria-pressed={netMetric === "loss"}
                    onClick={() => setNetMetric("loss")}
                  >
                    丢包
                  </button>
                </SlidingPillGroup>

                <span className="aura-net-ctl-sep" aria-hidden="true" />

                <SlidingPillGroup activeKey={netRange} className="aura-pills aura-net-ctl-ranges">
                  {availNetRanges.map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={`aura-pill-btn ${netRange === r ? "is-active" : ""}`}
                      aria-pressed={netRange === r}
                      onClick={() => selectRange(r, "network-quality")}
                    >
                      {r}
                    </button>
                  ))}
                </SlidingPillGroup>
              </div>
            )}
          </div>

          {!netRange && (
            <div className="aura-net-empty tone-muted" role="status">
              {deniedRange ? fm.availability(deniedRange.availability).text : "暂无可用的网络质量时段"}
            </div>
          )}
          <ResourceNotice resource={netRes} label="实时探测" />
          <ResourceNotice resource={directoryRes} label="探测目标目录" />
          <ResourceNotice resource={netHistRes} label="目标历史" />

          <div className="aura-node-nq-workspace">
            {/* Full-Width Main Chart Workspace on Top */}
            <div className="aura-node-nq-main">
              <FluidHeightBox
                morphKey={`${netMetric}:${netRange}:${selectedTargetIds.join(",")}:${netCurves.length}`}
                pending={netHistPending && !netHist}
                placeholderHeight={260}
              >
                {netHist ? (
                  <InteractiveChart
                    revealOnMount
                    selectionKey={`${sid}:${historyRange}:${netMetric}`}
                    tooltipLimit={config.networkQuality.tooltipLimit}
                    selectedSeriesIds={selectedTargetIds}
                    referenceLines={chartRefLines}
                    emptyState={selectedTargetIds.length > 0 ? (
                      <div className="aura-net-empty tone-muted">
                        所选目标在 {historyRange} 范围内暂无{netMetric === "loss" ? "丢包" : "延迟"}曲线样本
                      </div>
                    ) : <div className="aura-net-empty tone-muted">当前时段暂无探测曲线</div>}
                    series={netCurves}
                    timestamps={netHist.t}
                    viewWidth={1040}
                    height={232}
                    minScale={netMetric === "loss" ? 5 : 50}
                    peakLabel={netMetric === "loss" ? "峰值丢包" : "峰值"}
                    formatVal={(v) =>
                      netMetric === "loss" ? fm.loss(v).text : fm.latency(v).text
                    }
                    yExponent={netMetric === "loss" ? 0.65 : 0.6}
                  />
                ) : netRange && !netHistPending ? (
                  <EmptyResource resource={netHistRes} emptyText="当前时段暂无探测曲线" />
                ) : null}
              </FluidHeightBox>

              {canShowNetHist && (
                <FluidHeightBox className="aura-node-net-stats" morphKey={`${historyRange}:${selectedTargetIds.join(",")}`}>
                  <div key={`${netMetric}:${historyRange}`} className="cw-panel-refresh">
                    {comparisonStore ? (
                      <ComparisonStats store={comparisonStore} scope={JSON.stringify([sid, selectedTargetIds])} />
                    ) : selectedTargetIds.length > 1 ? (
                      <div className="aura-net-stats-row">
                        {matchedHistTargets.map(({ tid, item }) => {
                          const displayName = targetNames.get(tid) ?? item.target.name;
                          return (
                            <div key={tid} className="aura-net-stat">
                              <span className="aura-net-stat-label" title={`${displayName} P95`}>
                                <span className="aura-net-stat-name">{displayName}</span>
                                <span className="aura-net-stat-tag">P95</span>
                              </span>
                              <strong>{fm.latency(item.summary.percentiles.p95).text}</strong>
                            </div>
                          );
                        })}
                      </div>
                    ) : (netSummary || netHistPending) && <NetworkStats netSummary={netSummary} />}
                  </div>
                </FluidHeightBox>
              )}

              <FluidCollapse open={visibleAnomalies.length > 0} unmountOnExit className="cw-collapse-zero">
                <div className="aura-net-anomalies">
                  {lastAnomaliesRef.current.map((item, idx) => {
                    const rawLabel = fm.networkAnomaly(item).text;
                    const valText = /\d/.test(rawLabel)
                      ? ""
                      : item.kind === "max-latency"
                        ? ` ${fm.latency(Math.max(0, item.value)).text}`
                        : item.kind === "max-loss"
                          ? ` ${fm.loss(Math.max(0, item.value)).text}`
                          : ` ${Math.max(0, Math.round(item.value))} 次`;
                    return (
                      <span key={`${item.targetId}-${item.kind}-${item.startAt}-${idx}`} className="aura-net-anomaly-chip">
                        <AlertTriangle size={11} className={item.kind === "consecutive-failure" ? "tone-bad" : "tone-warn"} />
                        <span className="aura-net-anom-target">{targetNames.get(item.targetId) ?? item.targetId}</span>
                        <strong className={`aura-net-anom-val ${item.kind === "consecutive-failure" ? "tone-bad" : "tone-warn"}`}>
                          {rawLabel}{valText}
                        </strong>
                        <span className="aura-net-anom-time tone-muted">{fm.dateTimeRange(item.startAt, item.endAt).text}</span>
                      </span>
                    );
                  })}
                </div>
              </FluidCollapse>
            </div>

            {/* Bottom Responsive Multi-Column Target Cards Grid */}
            {netTargets.length > 0 && (
              <div className="aura-node-nq-targets-section">
                <div className="aura-node-nq-side-head">
                  <span>监控目标 ({netTargets.length})</span>
                  <div className="aura-node-nq-side-btns">
                    <button
                      type="button"
                      className={`aura-mini-chip ${sortTargetsByIssue ? "is-active" : ""}`}
                      aria-pressed={sortTargetsByIssue}
                      onClick={() => setSortTargetsByIssue((v) => !v)}
                    >
                      按问题排序
                    </button>
                    <button
                      type="button"
                      data-target-chip="__reset__"
                      className={`aura-mini-chip ${showAllTargets ? "is-active" : ""}`}
                      aria-pressed={showAllTargets}
                      onClick={() => {
                        pendingTarget.current = undefined;
                        pinTargetGrid();
                        setSelectedTargetIds([]);
                      }}
                    >
                      全部目标
                    </button>
                  </div>
                </div>

                <div ref={netTargetsRef} className="aura-node-nq-target-grid">
                  {netTargets.map((t) => {
                    const active = selectedTargetIds.includes(t.id);
                    const dotColor = selectedColorMap.get(t.id);
                    const archived = archivedReadings.get(t.id);
                    const summary = archived?.summary;
                    const loss = t.live ? t.live.lossPct : summary?.lossPct;
                    const latency = t.live ? t.live.latencyMs : summary?.latencyMs;
                    const jitter = summary?.jitterMs;
                    const lossTone =
                      loss == null ? "tone-muted" : loss >= 5 ? "tone-bad" : loss >= 0.5 ? "tone-warn" : "tone-good";
                    const atLimit = !active && selectedTargetIds.length >= 6;
                    const protoLabel = t.probeType === "tcping" ? "TCPing" : t.probeType === "ping" ? "Ping" : null;
                    const buckets = archived?.buckets ?? [];
                    return (
                      <button
                        key={t.id}
                        type="button"
                        data-target-chip={t.id}
                        className={`aura-node-nq-target-card ${active ? "is-active" : ""}`}
                        aria-pressed={active}
                        disabled={!canShowNetHist || (!directoryRes.data && netHistPending) || atLimit}
                        onClick={() => toggleNetTarget(t.id)}
                        title={
                          !canShowNetHist
                            ? undefined
                            : atLimit
                              ? "最多同时对比 6 个目标"
                              : active
                                ? `${t.name} · 点击取消对比该目标`
                                : `${t.name} · 点击选择/多选对比（最多 6 个）`
                        }
                      >
                        <div className="aura-node-nq-trow-top">
                          <span className="aura-node-nq-tname-wrap">
                            <span
                              className={`aura-nq-target-dot ${active ? "is-active" : ""}`}
                              style={active && dotColor ? { color: dotColor } : undefined}
                              aria-hidden="true"
                            />
                            <span className="aura-nq-target-name">{t.name}</span>
                            {protoLabel && <span className="aura-nq-proto-tag">{protoLabel}</span>}
                          </span>
                          <TargetChipReadout
                            metric={netMetric}
                            latency={latency}
                            loss={loss}
                            latencyTone={`tone-${pingTone(latency, t.live?.severity)}`}
                            lossTone={lossTone}
                          />
                        </div>
                        <div className="aura-node-nq-trow-bot">
                          <span className="aura-node-nq-tmeta">
                            丢包 {loss != null ? fm.loss(Math.max(0, loss)).text : "—"}
                            {jitter != null ? ` · 抖动 ${fm.latency(Math.max(0, jitter)).text}` : ""}
                          </span>
                          {buckets.length > 0 && (
                            <span className="aura-node-nq-mini24" aria-hidden="true">
                              {buckets.map((b, bi) => {
                                const cls =
                                  b.state === "no-data"
                                    ? ""
                                    : b.state === "unresponsive" || b.severity === "critical"
                                      ? "is-bad"
                                      : b.severity === "warn"
                                        ? "is-warn"
                                        : "is-good";
                                return <span key={bi} className={`aura-node-nq-mini24-bar ${cls}`} />;
                              })}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    ) : null,
  };

  const activePaneNode =
    tabContent[activeTab] ??
    (visibleTabs[0] ? tabContent[visibleTabs[0].id] : null) ??
    (accessibleTabs[0] ? tabContent[accessibleTabs[0].id] : null);

  return (
    <main ref={mainRef} className={`aura-main aura-node-page ${coldClass}`.trim()}>
      {/* Stable top-of-page hash anchors (including SDK's #status for overview) so hash scrollIntoView stays at y=0 */}
      <div className="aura-node-anchors" aria-hidden="true">
        <span id="status" className="aura-node-anchor" />
        <span id="overview" className="aura-node-anchor" />
        <span id="ip-info" className="aura-node-anchor" />
        <span id="network-quality" className="aura-node-anchor" />
      </div>
      {/* Unified Sub-Bar: Back + Node Quick Switcher + 3 Focused Tabs */}
      <div className="aura-node-subbar">
        <div className="aura-node-subbar-left">
          <button
            type="button"
            className="aura-pill-btn cw-back-btn aura-node-back-btn"
            aria-label="返回首页"
            title="返回首页"
            onClick={() => ds.router.navigate(ds.router.href("home"))}
          >
            <ArrowLeft size={14} className="cw-back-ico" />
            <span className="aura-node-back-txt">首页</span>
          </button>

          <div
            ref={switcherRef}
            className={`aura-node-switcher ${switchingNode ? "is-switching" : ""}`}
            onBlur={(e) => {
              if (switcherOpen && !switcherRef.current?.contains(e.relatedTarget as Node)) {
                setSwitcherOpen(false);
              }
            }}
          >
            <button
              type="button"
              className={`aura-node-sw-arrow ${pressedArrow === "prev" ? "is-pressed" : ""}`}
              disabled={!prevNode}
              aria-label="上一个节点"
              onClick={() => prevNode && navigateNode(prevNode.sid, "prev")}
            >
              <ChevronLeft size={14} />
            </button>
            <button
              ref={swTriggerRef}
              type="button"
              className={`aura-node-sw-trigger ${switcherOpen ? "is-open" : ""}`}
              aria-expanded={switcherOpen}
              aria-haspopup="listbox"
              aria-controls="aura-node-sw-listbox"
              disabled={allNodes.length <= 1}
              onClick={() => allNodes.length > 1 && setSwitcherOpen((v) => !v)}
              onKeyDown={(e) => {
                if (allNodes.length <= 1) return;
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  setSwitcherOpen(true);
                }
              }}
            >
              <span className="aura-node-sw-id">
                <span className={`aura-dot ${node.online ? "is-pulse" : "is-bad"}`} />
                <RegionFlag region={node.region} size={14} />
                <span className="aura-node-sw-name">{node.name}</span>
              </span>
              {switchingNode && <span className="aura-node-sw-busy" aria-label="正在切换节点" />}
              <ChevronDown size={13} className={`aura-node-sw-chevron tone-muted ${switcherOpen ? "is-open" : ""}`} />
            </button>
            <button
              type="button"
              className={`aura-node-sw-arrow ${pressedArrow === "next" ? "is-pressed" : ""}`}
              disabled={!nextNode}
              aria-label="下一个节点"
              onClick={() => nextNode && navigateNode(nextNode.sid, "next")}
            >
              <ChevronRight size={14} />
            </button>

            {allNodes.length > 1 && (
              <div
                id="aura-node-sw-listbox"
                ref={swMenuRef}
                className={`aura-node-sw-menu ${switcherOpen ? "is-open" : ""} ${swAbove ? "is-above" : ""}`}
                role="listbox"
                aria-label="切换节点"
                aria-hidden={!switcherOpen}
                inert={!switcherOpen}
                style={{ "--sw-shift-x": `${swShiftX}px` } as CSSProperties}
                onKeyDown={(e) => {
                  if (e.key === "Tab") {
                    setSwitcherOpen(false);
                    swTriggerRef.current?.focus({ preventScroll: true });
                    return;
                  }
                  const items = Array.from(
                    swMenuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [],
                  );
                  if (!items.length) return;
                  const idx = items.indexOf(document.activeElement as HTMLButtonElement);
                  let nextEl: HTMLButtonElement | undefined;
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    nextEl = items[(idx + 1 + items.length) % items.length];
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    nextEl = items[(idx - 1 + items.length) % items.length];
                  } else if (e.key === "Home") {
                    e.preventDefault();
                    nextEl = items[0];
                  } else if (e.key === "End") {
                    e.preventDefault();
                    nextEl = items[items.length - 1];
                  }
                  if (nextEl) {
                    nextEl.scrollIntoView({ block: "nearest" });
                    nextEl.focus({ preventScroll: true });
                  }
                }}
              >
                {allNodes.map((n) => (
                  <button
                    key={n.sid}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={n.sid === sid}
                    className={`aura-node-sw-item ${n.sid === sid ? "is-active" : ""}`}
                    onClick={() => {
                      setSwitcherOpen(false);
                      swTriggerRef.current?.focus({ preventScroll: true });
                      if (n.sid !== sid) {
                        restoreSwitcherFocusRef.current = true;
                        navigateNode(n.sid, "jump");
                      }
                    }}
                  >
                    <span className={`aura-dot ${n.online ? "" : "is-bad"}`} />
                    <RegionFlag region={n.region} size={13} />
                    <span className="aura-node-sw-item-name">{n.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {hasTablist ? (
          <SlidingPillGroup
            activeKey={visibleTabs.some((t) => t.id === activeTab) ? activeTab : ""}
            className="aura-node-tabs"
            role="tablist"
            ariaLabel="节点视图切换"
            onKeyDown={(e) => {
              const curIdx = visibleTabs.findIndex((t) => t.id === activeTab);
              const baseIdx = curIdx >= 0 ? curIdx : 0;
              let nextIdx = -1;
              if (e.key === "ArrowRight") nextIdx = (baseIdx + 1) % visibleTabs.length;
              else if (e.key === "ArrowLeft") nextIdx = (baseIdx - 1 + visibleTabs.length) % visibleTabs.length;
              else if (e.key === "Home") nextIdx = 0;
              else if (e.key === "End") nextIdx = visibleTabs.length - 1;
              if (nextIdx < 0) return;
              e.preventDefault();
              const nextTab = visibleTabs[nextIdx];
              if (!nextTab) return;
              selectTab(nextTab.id);
              document.getElementById(`aura-node-tab-${nextTab.id}`)?.focus();
            }}
          >
            {visibleTabs.map((tab, idx) => {
              const isSelected = activeTab === tab.id;
              const fallbackFocusable = !visibleTabs.some((t) => t.id === activeTab) && idx === 0;
              const tabLabel = tab.id === "network-quality" ? "节点网络" : tab.label;
              const TabIcon = tab.id === "overview" ? Activity : tab.id === "ip-info" ? Shield : Globe;
              return (
                <button
                  key={tab.id}
                  id={`aura-node-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  tabIndex={isSelected || fallbackFocusable ? 0 : -1}
                  aria-selected={isSelected}
                  aria-controls={`aura-node-panel-${tab.id}`}
                  className={`aura-pill-btn ${isSelected ? "is-active" : ""}`}
                  onClick={() => selectTab(tab.id)}
                >
                  <TabIcon size={12} className="aura-node-tab-ico" aria-hidden="true" />
                  <span>{tabLabel}</span>
                </button>
              );
            })}
          </SlidingPillGroup>
        ) : visibleTabs.length === 1 && visibleTabs[0].id !== activeTab ? (
          <button
            type="button"
            className="aura-pill-btn cw-back-btn"
            onClick={() => selectTab(visibleTabs[0].id)}
          >
            <ArrowLeft size={13} className="cw-back-ico" />
            <span>返回{visibleTabs[0].label}</span>
          </button>
        ) : null}
      </div>

      {activePaneNode ?? (
        <section className="aura-panel aura-empty" role="status">
          <div>当前节点暂无可展示的详情页签</div>
          <button
            type="button"
            className="aura-pill-btn is-active"
            style={{ marginTop: 12 }}
            onClick={() => ds.router.navigate(ds.router.href("home"))}
          >
            返回首页
          </button>
        </section>
      )}
    </main>
  );
}
