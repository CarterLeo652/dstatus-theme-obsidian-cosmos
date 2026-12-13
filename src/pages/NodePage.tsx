import {
  ArrowLeft,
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
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChartPendingStatus } from "../components/ChartPendingStatus";
import { FluidCollapse, FluidHeightBox } from "../components/FluidHeightBox";
import { InteractiveChart } from "../components/InteractiveChart";
import { ResourceNotice } from "../components/ResourceNotice";
import { RegionFlag } from "../components/RegionFlag";
import { SlidingPillGroup } from "../components/SlidingPillGroup";
import { SmoothBar, MetricValue } from "../components/SmoothTelemetry";
import { TargetChipReadout } from "../components/TargetChipReadout";
import { useChartPointer } from "../components/useChartPointer";
import { useRangeLift } from "../components/useRangeLift";
import { setRouteRange } from "../utils/routeQuery";
import { LINE_COLORS, useSeriesPalette } from "../utils/seriesPalette";
import { useFlipGrid } from "../utils/flipGrid";
import type {
  CurrentTargetValue,
  HistoryRange,
  IpRiskLevel,
  IpSignal,
  NetworkQualityRange,
  NetworkTarget,
  NodeNetworkSummary,
  NodeTab,
  Resource,
  RouteParams,
  ResourceStore,
  NodeNetworkHistoryValue,
  TrafficBucket,
  PlatformView,
  TrafficGranularity,
} from "../dstatus-theme";
import { getDs, useDisplayedWindow, useResource, useStore } from "../sdk";
import { getNodeRegion, loadTone, pingTone, severityToTone } from "../utils/metrics";

interface NodePageProps {
  sid: string;
  requestedTab?: NodeTab;
  query?: RouteParams["query"];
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

const DANGER_IP_SIGNALS = new Set<IpSignal["kind"]>(["threat", "attacker", "abuser"]);

type StreamTab = "popular" | "ai" | "ok" | "changes" | "all";

function resolveRiskMeta(
  risk: { state: "known" | "unknown"; score: number | null; level: IpRiskLevel },
  fm: ReturnType<typeof getDs>["format"],
): { text: string; tone: string } {
  const level = risk.state === "unknown" ? "unknown" : risk.level;
  const tones = { low: "tone-good", medium: "tone-warn", high: "tone-bad", unknown: "tone-muted" };
  return { text: fm.state("risk", level).text, tone: tones[level] };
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

function toLossSeries(successPct: (number | null)[]): (number | null)[] {
  return successPct.map((s) =>
    typeof s === "number" && Number.isFinite(s) ? Math.max(0, Math.min(100, 100 - s)) : null,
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
      <div className="aura-net-stat">
        <span>P95</span>
        <strong>
          <MetricValue
            value={netSummary?.percentiles.p95}
            format={(v) => fm.latency(Math.max(0, v)).text}
          />
        </strong>
      </div>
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
  live?: CurrentTargetValue;
}

// Live and archive IDs can use different namespaces. Never pair duplicates by name or order.
function targetChoices(live: CurrentTargetValue[], archive: NetworkTarget[]): TargetChoice[] {
  const liveIds = new Set(live.map((t) => t.targetId));
  const liveNames = new Map<string, number>();
  for (const t of live) liveNames.set(t.name, (liveNames.get(t.name) ?? 0) + 1);
  const byId = new Map(archive.map((t) => [t.id, t]));
  const byName = new Map<string, NetworkTarget | null>();
  for (const t of archive) {
    byName.set(t.name, byName.has(t.name) ? null : t);
  }

  const choices: TargetChoice[] = [];
  const included = new Set<string>();
  for (const t of live) {
    const exact = byId.get(t.targetId);
    const named = byName.get(t.name);
    const match = exact ?? (liveNames.get(t.name) === 1 && named && !liveIds.has(named.id) ? named : null);
    if (match) included.add(match.id);
    // Ambiguous names are selectable below, individually, using their archive IDs.
    if (match || !byName.has(t.name)) {
      choices.push({ id: match?.id ?? t.targetId, name: t.name, live: t });
    }
  }
  for (const t of archive) {
    if (!included.has(t.id)) choices.push({ id: t.id, name: t.name });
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

export function NodePage({ sid, requestedTab, query }: NodePageProps) {
  const ds = getDs();
  const fm = ds.format;
  const configRes = useResource(ds.configuration);
  const config = configRes.data ?? ds.config;
  const rangesVal = useStore(ds.networkQuality.ranges);
  const availNetRanges = rangesVal.available;

  const tabs = config.nodePage.tabs.filter((tab) =>
    tab.availability === "ok" && (tab.visible || tab.id === requestedTab) &&
    (tab.id === "overview" ||
      (tab.id === "network-quality" && config.nodePage.networkQuality) ||
      (tab.id === "ip-info" && config.nodePage.ipInfo)),
  );
  const showOverview = tabs.some((tab) => tab.id === "overview");
  const showNetTab = tabs.some((tab) => tab.id === "network-quality");
  const showIpTab = tabs.some((tab) => tab.id === "ip-info");
  const overviewInHeader = tabs[0]?.id === "overview";

  // There is one public range parameter. Its tab identifies which of the two charts it controls.
  const [lastHistoryRange, setLastHistoryRange] = useState<HistoryRange>("1h");
  const [lastNetworkRange, setLastNetworkRange] = useState<NetworkQualityRange>("24h");
  const networkTab = requestedTab === "network-quality";
  const range = networkTab ? lastHistoryRange : RANGES.find((r) => r.key === query?.range)?.key ?? "1h";
  const netRange = availNetRanges.find((r) => r === (networkTab ? query?.range : lastNetworkRange))
    ?? (availNetRanges.includes("24h") ? "24h" : availNetRanges[0]);
  const deniedRange = rangesVal.denied.find((r) => r.range === query?.range) ?? rangesVal.denied[0];

  const [netMetric, setNetMetric] = useState<"latency" | "loss">("latency");
  const [selectedTargetIds, setSelectedTargetIds] = useState<string[]>([]);
  const [trafficGran, setTrafficGran] = useState<TrafficGranularity>("day");
  const [streamTab, setStreamTab] = useState<StreamTab>("popular");
  const [streamSearch, setStreamSearch] = useState("");
  const mainRef = useRef<HTMLElement | null>(null);
  const lastAnchor = useRef("");
  const streamGridRef = useRef<HTMLDivElement | null>(null);
  const netTargetsRef = useRef<HTMLDivElement | null>(null);

  function selectRange(next: string, tab: "overview" | "network-quality") {
    if (tab === "overview" && netRange) setLastNetworkRange(netRange);
    if (tab === "network-quality") setLastHistoryRange(range);
    lastAnchor.current = `${sid}:${tab}`;
    setRouteRange(next, tab);
  }

  useEffect(() => {
    setSelectedTargetIds([]);
  }, [sid]);

  // SDK fragment links can resolve before a permission-gated panel has mounted.
  useEffect(() => {
    if (!requestedTab) {
      lastAnchor.current = "";
      return;
    }
    const key = `${sid}:${requestedTab}`;
    if (lastAnchor.current === key) return;
    if (document.documentElement.dataset.dsNav === "back") {
      lastAnchor.current = key;
      return;
    }
    const id = requestedTab === "overview" ? "status" : requestedTab;
    const panel = document.getElementById(id);
    if (!panel || !mainRef.current?.contains(panel)) return;
    lastAnchor.current = key;
    const header = document.querySelector(".aura-header:not(.is-scroll)");
    const offset = (header?.getBoundingClientRect().height ?? 0) + 12;
    window.scrollTo({ top: window.scrollY + panel.getBoundingClientRect().top - offset, behavior: "instant" });
  });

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
  const speedRes = useResource(speedStore);
  const loadRes = useResource(loadStore);
  const netHistRes = useResource(netHistStore);
  const trafficHistRes = useResource(trafficHistStore);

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
  const detail = detailRes.availability === "ok" ? detailRes.data : null;
  const node = detailRes.availability === "ok" && viewRes.availability === "ok"
    ? detail?.view ?? viewRes.data : null;
  const net = netRes.availability === "ok" ? netRes.data : null;
  const canShowNetHist = showNetTab && netHistRes.availability === "ok";
  const currentNetHist = canShowNetHist && netHistRes.data?.range === netRange ? netHistRes.data : null;
  const netHistPending = canShowNetHist && !currentNetHist && netHistRes.phase === "loading" && !netHistRes.error;
  const netHist = useDisplayedWindow(sid, currentNetHist, netHistPending);

  const hasSwapCurve = useMemo(
    () => Boolean(loadData?.swap?.some((v) => typeof v === "number" && Number.isFinite(v))),
    [loadData?.swap],
  );

  const toggleNetTarget = (tid: string) => {
    setSelectedTargetIds((prev) => {
      if (prev.includes(tid)) return prev.filter((id) => id !== tid);
      if (prev.length >= 6) return prev;
      return [...prev, tid];
    });
  };

  const directoryRes = useResource(canShowNetHist ? handle.networkQuality.targets : null);
  const archivedReadings = useMemo(() => new Map(netHist?.targets.map((t) => [t.target.id, t])),
    [netHist?.targets]);
  const netTargets = useMemo(() => {
    // The catalog is independent of the window. Keep the controls in place while new samples load.
    const directory = new Map(directoryRes.availability === "ok" ? directoryRes.data?.map((t) => [t.id, t]) : []);
    for (const [id, entry] of archivedReadings) directory.set(id, entry.target);
    return targetChoices(net?.targets ?? [], Array.from(directory.values()));
  }, [net?.targets, directoryRes.availability, directoryRes.data, archivedReadings]);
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
    return candidates.map((item) => ({
      id: item.target.id,
      label: targetNames.get(item.target.id) ?? item.target.name,
      data: netMetric === "loss" ? toLossSeries(item.successPct) : item.latencyMs,
    })).filter((line) => line.data.some((v) => typeof v === "number" && Number.isFinite(v)))
      .slice(0, LINE_COLORS.length);
  }, [selectedTargetIds.length, matchedHistTargets, netHist?.targets, netMetric, targetNames]);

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

  const allPlatforms = showIpTab && streamRes.availability === "ok" ? streamRes.data?.platforms ?? [] : [];
  const changedPlatforms = useMemo(
    () => allPlatforms.filter(isPlatformChanged),
    [allPlatforms],
  );

  const streamStore = useMemo(() => showIpTab && streamRes.availability === "ok" && streamRes.data?.report
    ? handle.streamingUnlock.query({
        category: streamTab === "ok" ? "all" : streamTab,
        status: streamTab === "ok" ? "ok" : "all",
        search: streamSearch.trim(),
      })
    : null, [showIpTab, streamRes.availability, streamRes.data?.report?.id, handle, streamTab, streamSearch]);
  const streamQueryRes = useResource(streamStore);
  const filteredPlatforms = streamQueryRes.availability === "ok" ? streamQueryRes.data?.platforms ?? [] : [];

  const streamOrderKey = useMemo(
    () => `${streamTab}:${filteredPlatforms.map((p) => p.id).join(",")}`,
    [streamTab, filteredPlatforms],
  );
  useFlipGrid(streamGridRef, streamOrderKey, {
    dataAttr: "platform-id",
    trackItemResizes: true,
    resetKey: sid,
    moveDuration: 380,
    enterDuration: 320,
    staggerMs: 18,
    maxStaggerItems: 14,
    enterScale: 0.96,
    enterY: 10,
  });

  const targetChipOrderKey = netTargets.map((t) => t.id).join(",");
  useFlipGrid(netTargetsRef, targetChipOrderKey, {
    dataAttr: "target-chip",
    trackItemResizes: true,
    resetKey: sid,
    moveDuration: 320,
    enterDuration: 240,
    staggerMs: 12,
    maxStaggerItems: 10,
    enterScale: 0.94,
    enterY: 4,
  });

  const trafficSelectionKey = `${sid}:${trafficGran}:${displayedGran}:${trafficBuckets[0]?.startAt ?? ""}`;
  const { ref: trafficBarsRef, selected: hoveredTrafficIdx, handlers: trafficHandlers } =
    useChartPointer(trafficBuckets.length, "bucket", trafficSelectionKey);
  useRangeLift(trafficBarsRef, node && trafficBuckets.length ? displayedGran : undefined);

  if (!node && viewRes.availability === "ok" && detailRes.availability === "ok" && viewRes.phase === "loading") {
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
    const avail =
      detailRes.availability !== "ok"
        ? detailRes.availability
        : viewRes.availability !== "ok"
          ? viewRes.availability
          : "ok";
    const err = detailRes.error ?? viewRes.error ?? null;
    const msg =
      avail !== "ok"
        ? fm.availability(avail).text
        : err
          ? fm.error(err).text
          : "目标节点不可访问或不存在";
    return (
      <main className="aura-main">
        <div className="aura-panel" style={{ padding: 36, textAlign: "center" }}>
          <div style={{ fontSize: 15.5, fontWeight: 600 }}>{msg}</div>
          <div style={{ display: "inline-flex", gap: 10, marginTop: 14 }}>
            {err && (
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
              返回监控首页
            </button>
          </div>
        </div>
      </main>
    );
  }

  const reg = getNodeRegion(node);
  const groupName = node.groups[0]?.name || "";
  const trafficVal = trafficRes.availability === "ok" ? trafficRes.data : null;
  const activeTraffic =
    trafficVal && trafficVal.effectiveView === "period" ? trafficVal.period : trafficVal?.monthly;
  const nodeVal = valueRes.availability === "ok" ? valueRes.data : null;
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
  const aiCount = allPlatforms.filter((p) => p.ai).length;
  const okCount = allPlatforms.filter((p) => p.current.kind === "ok").length;
  const resetText = activeTraffic ? fm.trafficReset(activeTraffic).text : "";

  const hasIspData = Boolean(net?.isps?.some((isp) => isp.latencyMs != null));
  const showAllTargets = selectedTargetIds.length === 0;
  const netSummary = showAllTargets ? netHist?.summary
    : selectedTargetIds.length === 1 ? matchedHistTargets[0]?.item.summary : null;
  const formatTraffic = (value: number | null) => fm.bytes(value, activeTraffic?.unitBase ?? node.traffic.unitBase).text;

  const riskMeta = ipRes.availability === "ok" && ipRes.data ? resolveRiskMeta(ipRes.data.risk, fm) : null;
  const showStreamSearch = streamTab === "all" || streamSearch.length > 0;

  const overviewStats = showOverview && (
    <>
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
            <MetricValue
              value={node.cpu.usage}
              format={(v) => `${Math.max(0, v).toFixed(1)}%`}
            />
            {node.load ? (
              <>
                {" ("}
                <MetricValue value={node.load[0]} format={(v) => Math.max(0, v).toFixed(2)} />
                {" / "}
                <MetricValue value={node.load[1]} format={(v) => Math.max(0, v).toFixed(2)} />
                {" / "}
                <MetricValue value={node.load[2]} format={(v) => Math.max(0, v).toFixed(2)} />
                {")"}
              </>
            ) : null}
          </div>
        </div>
        <div className="aura-kv-item">
          <div className="aura-kv-k">内存使用</div>
          <div className="aura-kv-v">
            {node.memory?.used != null && node.memory?.total != null ? (
              <>
                <MetricValue
                  value={node.memory.used}
                  format={(v) => fm.bytes(Math.max(0, v)).text}
                />
                {` / ${fm.bytes(node.memory.total).text}`}
              </>
            ) : (
              "—"
            )}
          </div>
        </div>
        <div className="aura-kv-item">
          <div className="aura-kv-k">实时网速</div>
          <div className="aura-kv-v">
            <MetricValue
              value={node.net.inSpeed}
              format={(v) => fm.speed(Math.max(0, v)).text}
              prefix="↓ "
              className="tone-gold"
            />
            {" · "}
            <MetricValue
              value={node.net.outSpeed}
              format={(v) => fm.speed(Math.max(0, v)).text}
              prefix="↑ "
              className="tone-ice"
            />
          </div>
        </div>
        <div className="aura-kv-item">
          <div className="aura-kv-k">TCP / UDP 连接</div>
          <div className="aura-kv-v">
            {detail?.connections ? (
              <>
                {"TCP "}
                <MetricValue
                  value={detail.connections.tcp}
                  format={(v) => String(Math.max(0, Math.round(v)))}
                />
                {" · UDP "}
                <MetricValue
                  value={detail.connections.udp}
                  format={(v) => String(Math.max(0, Math.round(v)))}
                />
              </>
            ) : (
              "—"
            )}
            {detail?.connections?.tcpEstablished != null ? (
              <>
                {" (EST "}
                <MetricValue
                  value={detail.connections.tcpEstablished}
                  format={(v) => String(Math.max(0, Math.round(v)))}
                />
                {")"}
              </>
            ) : null}
          </div>
        </div>
        {hasSwap && node.swap && (
          <div className="aura-kv-item">
            <div className="aura-kv-k">SWAP 交换空间</div>
            <div className="aura-kv-v">
              <MetricValue
                value={node.swap.used}
                format={(v) => fm.bytes(Math.max(0, v)).text}
              />
              {` / ${fm.bytes(node.swap.total).text}`}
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
      </div>

      {/* Async-only hardware telemetry rows expand smoothly via FluidCollapse so top header never jolts */}
      <FluidCollapse open={Boolean(hasSensors || (hasDiskIo && diskIo))}>
        <div className="aura-kv-grid" style={{ marginTop: 10 }}>
          {hasSensors && (
            <div className="aura-kv-item">
              <div className="aura-kv-k">传感器温度 / 风扇</div>
              <div className="aura-kv-v">
                {temp ? (
                  <MetricValue
                    value={temp.valueC}
                    format={(v) => fm.temperature(v).text}
                  />
                ) : (
                  "—"
                )}
                {fan ? (
                  <>
                    {" · "}
                    <MetricValue
                      value={fan.rpm}
                      format={(v) => fm.rpm(Math.max(0, Math.round(v))).text}
                    />
                  </>
                ) : null}
              </div>
            </div>
          )}
          {hasDiskIo && diskIo && (
            <div className="aura-kv-item">
              <div className="aura-kv-k">磁盘 I/O</div>
              <div className="aura-kv-v">
                <MetricValue
                  value={diskIo.readSpeed}
                  format={(v) => fm.speed(Math.max(0, v)).text}
                  prefix="R "
                />
                {" · "}
                <MetricValue
                  value={diskIo.writeSpeed}
                  format={(v) => fm.speed(Math.max(0, v)).text}
                  prefix="W "
                />
                {diskIo.iops != null ? (
                  <>
                    {" · "}
                    <MetricValue
                      value={diskIo.iops}
                      format={(v) => fm.count(Math.max(0, Math.round(v)), "iops").text}
                    />
                  </>
                ) : null}
              </div>
            </div>
          )}
        </div>
      </FluidCollapse>
    </>
  );

  const panels: Partial<Record<NodeTab, ReactNode>> = {
    overview: showOverview && <>
      {!overviewInHeader && <section id="status" className="aura-panel">{overviewStats}</section>}
      <section className="aura-panel">
        <div className="aura-panel-head">
          <div className="aura-panel-title">
            <span className="aura-title-ico">
              <Cpu size={13} className="tone-gold" />
            </span>
            <span>实时带宽与资源曲线</span>
            <ChartPendingStatus pending={updatingHistory} />
          </div>
          <SlidingPillGroup activeKey={range}>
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

        {/* Multi-Core CPU Real-time Micro-Bar Array */}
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
      <div className="aura-detail-grid">
        <section className="aura-panel">
          <div className="aura-panel-head">
            <div className="aura-panel-title">
              <span className="aura-title-ico">
                <Network size={13} className="tone-good" />
              </span>
              <span>流量账本</span>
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

          <ResourceNotice resource={trafficRes} label="流量账本" />
          <div className="aura-kv-grid aura-kv-grid-2">
            <div className="aura-kv-item">
              <div className="aura-kv-k">本期已用</div>
              <div className="aura-kv-v">
                <MetricValue
                  value={activeTraffic?.used}
                  format={formatTraffic}
                />
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">总额度</div>
              <div className="aura-kv-v">
                {activeTraffic?.unlimited ? (
                  "不限量"
                ) : (
                  <MetricValue
                    value={activeTraffic?.limit}
                    format={formatTraffic}
                  />
                )}
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">下载 / 上传</div>
              <div className="aura-kv-v">
                <MetricValue
                  value={activeTraffic?.inUsed}
                  format={formatTraffic}
                  prefix="↓ "
                />
                {" · "}
                <MetricValue
                  value={activeTraffic?.outUsed}
                  format={formatTraffic}
                  prefix="↑ "
                />
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">
                今日用量{resetText && resetText !== "--" ? ` · 重置 ${resetText}` : ""}
              </div>
              <div className="aura-kv-v">
                <MetricValue
                  value={activeTraffic?.todayUsed}
                  format={formatTraffic}
                />
              </div>
            </div>
          </div>

          {/* Embedded Traffic History Bar Chart (Hour / Day / Month) */}
          {trafficHistRes.availability === "ok" && (
            <div className="cw-thist-box">
              <ResourceNotice resource={trafficHistRes} label="流量趋势" />
              <div className="cw-thist-head">
                <span className="cw-thist-lbl" role="status">{trafficPending && trafficHistData
                  ? `加载中 · 当前${TRAFFIC_GRANS.find((g) => g.key === displayedGran)?.label}`
                  : "流量趋势"}</span>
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
              <div className="uptime-bars-wrap" inert={trafficPending} aria-busy={trafficPending}>
                <div ref={trafficBarsRef} className="cw-thist-bars" {...trafficHandlers}
                  role="group" aria-label="流量趋势，用左右方向键查看各时段，Esc 关闭提示"
                  style={{ "--bucket-count": Math.max(1, trafficBuckets.length) } as CSSProperties}>
                  {!trafficBuckets.length && (
                    <span className="tone-muted">{trafficHistRes.phase === "loading" ? "正在加载流量趋势…"
                      : trafficHistRes.error ? fm.error(trafficHistRes.error).text : "当前时段暂无流量记录"}</span>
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
                        className={`cw-thist-col ${b.current ? "is-cur" : ""} ${hoveredTrafficIdx === idx ? "is-hovered" : ""}`}
                      >
                        {bucketHasSample(b) && total > 0 ? <div className="cw-thist-bar" style={{ height: `${hPct}%`, opacity: b.state === "partial" ? 0.65 : 1 }}>
                          <span className="cw-thist-out" style={{ height: `${100 - inShare}%` }} />
                          <span className="cw-thist-in" style={{ height: `${inShare}%` }} />
                        </div> : <span className={b.state === "error" ? "tone-bad" : "tone-muted"}>
                          {bucketHasSample(b) ? "0" : b.state === "pending" ? "…" : b.state === "error" ? "×" : "–"}
                        </span>}
                      </div>
                    );
                  })}
                </div>
                {hoveredTrafficIdx != null && trafficBuckets[hoveredTrafficIdx] && (() => {
                  const b = trafficBuckets[hoveredTrafficIdx];
                  const pct = ((hoveredTrafficIdx + 0.5) / trafficBuckets.length) * 100;
                  return (
                    <div
                      role="status"
                      className="cw-bar-tip"
                      style={{ "--bucket-position": `${pct}%` } as CSSProperties}
                    >
                      <span className="tone-muted">
                        {fm.dateTime(b.startAt, displayedGran === "hour" ? "time" : "date", b.timeZone ?? undefined).text}
                      </span>
                      <span className="cw-bar-tip-sep">·</span>
                      {b.state === "partial" && <span>部分采样</span>}
                      {bucketHasSample(b) ? <>
                        <span className="tone-gold">↓ {formatTraffic(b.in)}</span>
                        <span className="cw-bar-tip-sep">/</span>
                        <span className="tone-ice">↑ {formatTraffic(b.out)}</span>
                      </> : <span>{fm.state("read", b.state === "partial" || b.state === "ok" ? "no-data" : b.state).text}</span>}
                    </div>
                  );
                })()}
              </div>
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

        {(detail?.disks?.length || nicItems.length > 0) ? (
          <section className="aura-panel">
            <div className="aura-panel-head">
              <div className="aura-panel-title">
                <span className="aura-title-ico">
                  {detail?.disks?.length ? (
                    <HardDrive size={13} className="tone-nebula" />
                  ) : (
                    <Server size={13} className="tone-bone-dim" />
                  )}
                </span>
                <span>
                  {detail?.disks?.length && nicItems.length > 0
                    ? "存储与网卡"
                    : detail?.disks?.length
                      ? "磁盘挂载"
                      : `网卡累计流量 (${nicItems.length})`}
                </span>
              </div>
            </div>

            {detail?.disks?.length ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                {detail.disks.map((d, idx) => {
                  const diskTone = loadTone(d.usage, d.severity);
                  return (
                    <div key={`${d.mount}-${idx}`} className="aura-kv-item">
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "baseline",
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
                        <span className="aura-disk-meta">
                          <span>
                            {d.used != null && d.total != null ? (
                              <>
                                <MetricValue
                                  value={d.used}
                                  format={(v) => fm.bytes(Math.max(0, v)).text}
                                />
                                {` / ${fm.bytes(d.total).text}`}
                              </>
                            ) : (
                              "—"
                            )}
                          </span>
                          {d.usage != null && (
                            <strong
                              className={
                                diskTone === "bad"
                                  ? "tone-bad"
                                  : diskTone === "warn"
                                    ? "tone-warn"
                                    : ""
                              }
                            >
                              <MetricValue
                                value={d.usage}
                                format={(v) => `${Math.round(v)}%`}
                              />
                            </strong>
                          )}
                        </span>
                      </div>
                      <div style={{ marginTop: 7 }}>
                        <SmoothBar
                          pct={d.usage}
                          tone={diskTone === "good" ? "nebula" : diskTone}
                          variant="quota"
                          resetKey={sid}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {detail?.disks?.length && nicItems.length > 0 ? (
              <div className="aura-sub-head">
                <Server size={12} className="tone-bone-dim" />
                <span>网卡累计流量 ({nicItems.length})</span>
              </div>
            ) : null}

            {nicItems.length > 0 && (
              <div className="aura-kv-grid aura-kv-grid-2">
                {nicItems.map((nic) => (
                  <div key={nic.id} className="aura-kv-item">
                    <div className="aura-kv-k">
                      {nic.displayName}
                      {nic.selected ? " · 主网卡" : nic.isVirtual ? " · 虚拟" : ""}
                    </div>
                    <div className="aura-kv-v">
                      <MetricValue
                        value={nic.inTotal}
                        format={formatTraffic}
                        prefix="↓ "
                        className="tone-gold"
                      />
                      {" · "}
                      <MetricValue
                        value={nic.outTotal}
                        format={formatTraffic}
                        prefix="↑ "
                        className="tone-ice"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : null}
      </div>
    </>,
    "network-quality": (
      showNetTab && (
        <section id="network-quality" className="aura-panel">
          <div className="aura-panel-head aura-node-net-head">
            <div className="aura-panel-title">
              <span className="aura-title-ico">
                <Globe size={13} className="tone-gold" />
              </span>
              <span>三网及目标延迟</span>
              {selectedLabelSummary && <span className="aura-panel-sub" title={selectedLabelSummary}>· {selectedLabelSummary}</span>}
              <ChartPendingStatus pending={netHistPending && netHist != null} />
            </div>

            {netRange && (
              <div className="aura-net-controls">
                <SlidingPillGroup activeKey={netMetric}>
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

                <SlidingPillGroup activeKey={netRange}>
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

          {!netRange && <div className="aura-net-empty tone-muted" role="status">
            {deniedRange ? fm.availability(deniedRange.availability).text : "暂无可用的网络质量时段"}
          </div>}
          <ResourceNotice resource={netRes} label="实时探测" />
          <ResourceNotice resource={directoryRes} label="探测目标目录" />
          {netTargets.length > 0 && (
            <div ref={netTargetsRef} className="aura-nq-expand-targets">
              <button
                type="button"
                data-target-chip="__reset__"
                className={`aura-nq-target-chip ${showAllTargets ? "is-active" : ""}`}
                aria-pressed={showAllTargets}
                onClick={() => setSelectedTargetIds([])}
              >
                <span>全部目标 ({netTargets.length})</span>
              </button>
              {netTargets.map((t) => {
                const active = selectedTargetIds.includes(t.id);
                const dotColor = selectedColorMap.get(t.id);
                const summary = archivedReadings.get(t.id)?.summary;
                const loss = t.live ? t.live.lossPct : summary?.lossPct;
                const latency = t.live ? t.live.latencyMs : summary?.latencyMs;
                const lossTone =
                  loss == null
                    ? "tone-muted"
                    : loss >= 5
                      ? "tone-bad"
                      : loss >= 0.5
                        ? "tone-warn"
                        : "tone-good";
                const atLimit = !active && selectedTargetIds.length >= 6;
                return (
                  <button
                    key={t.live?.targetId ?? t.id}
                    type="button"
                    data-target-chip={t.id}
                    className={`aura-nq-target-chip ${active ? "is-active" : ""}`}
                    aria-pressed={active}
                    disabled={!canShowNetHist || (!directoryRes.data && netHistPending) || atLimit}
                    onClick={() => toggleNetTarget(t.id)}
                    title={
                      !canShowNetHist
                        ? undefined
                        : atLimit
                          ? "最多同时对比 6 个目标"
                          : active
                            ? "点击取消对比该目标"
                            : "点击加入多目标对比（最多 6 个）"
                    }
                  >
                    <span
                      className={`aura-nq-target-dot ${active ? "is-active" : ""}`}
                      style={dotColor ? { color: dotColor, background: "currentColor" } : undefined}
                      aria-hidden="true"
                    />
                    <span className="aura-nq-target-name">{t.name}</span>
                    {!t.live && <span className="tone-muted">区间均值</span>}
                    <TargetChipReadout metric={netMetric} latency={latency} loss={loss}
                      latencyTone={`tone-${pingTone(latency, t.live?.severity)}`} lossTone={lossTone} />
                  </button>
                );
              })}
            </div>
          )}

          {hasIspData && net?.isps && (
            <div className="aura-isp-grid">
              {net.isps.map((isp) => (
                <div key={isp.code} className="aura-kv-item">
                  <div className="aura-kv-k">{isp.isp}</div>
                  <div
                    className={`aura-kv-v aura-lat-val tone-${pingTone(isp.latencyMs, isp.latencySeverity)}`}
                  >
                    <MetricValue
                      value={isp.latencyMs}
                      format={(v) => fm.latency(Math.max(0, v)).text}
                    />
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 2 }}>
                    丢包{" "}
                    <MetricValue
                      value={isp.lossPct}
                      format={(v) => fm.loss(Math.max(0, v)).text}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          <ResourceNotice resource={netHistRes} label="目标历史" />
          {canShowNetHist && <FluidHeightBox className="aura-node-net-stats" morphKey={`${historyRange}:${selectedTargetIds.join(",")}`}>
            {comparisonStore ? <ComparisonStats store={comparisonStore} scope={JSON.stringify([sid, selectedTargetIds])} /> :
            selectedTargetIds.length > 1 ? (
              <div className="aura-net-stats-row">
                {matchedHistTargets.map(({ tid, item }) => (
                  <div key={tid} className="aura-net-stat">
                    <span title={targetNames.get(tid) ?? item.target.name}>{targetNames.get(tid) ?? item.target.name} P95</span>
                    <strong>{fm.latency(item.summary.percentiles.p95).text}</strong>
                  </div>
                ))}
              </div>
            ) : (netSummary || netHistPending) && <NetworkStats netSummary={netSummary} />}
          </FluidHeightBox>}

          <FluidHeightBox
            morphKey={`${netMetric}:${netRange}:${selectedTargetIds.join(",")}:${netCurves.length}`}
            pending={netHistPending && !netHist}
            placeholderHeight={180}
          >
            {netHist ? (
              <InteractiveChart
                revealOnMount
                selectionKey={`${sid}:${historyRange}:${netMetric}`}
                selectedSeriesIds={selectedTargetIds}
                emptyState={selectedTargetIds.length > 0 ? (
                  <div className="aura-net-empty tone-muted">
                    所选目标在 {historyRange} 范围内暂无{netMetric === "loss" ? "丢包" : "延迟"}曲线样本
                  </div>
                ) : <div className="aura-net-empty tone-muted">当前时段暂无探测曲线</div>}
                series={netCurves}
                timestamps={netHist.t}
                viewWidth={760}
                height={132}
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
        </section>
      )
    ),
    "ip-info": showIpTab && <>
      {ipRes.data && ipRes.availability === "ok" && riskMeta && (
        <section id="ip-info" className="aura-panel">
          <div className="aura-panel-head">
            <div className="aura-panel-title">
              <span className="aura-title-ico">
                <Shield size={13} className={riskMeta.tone} />
              </span>
              <span>IP 情报与风控</span>
            </div>
            {ipRes.data.queriedAt != null && (
              <span className="aura-panel-meta">
                更新于 {fm.relative(ipRes.data.queriedAt).text}
              </span>
            )}
          </div>

          <ResourceNotice resource={ipRes} />
          <div className={ipSignalItems.length > 0 ? "aura-ip-layout" : ""}>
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
                      <span className={riskMeta.tone}>{ipRes.data.risk.score}</span>{" "}
                      <span className={riskMeta.tone} style={{ fontSize: 11.5, fontWeight: 600 }}>
                        · {riskMeta.text}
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
                    <span className={riskMeta.tone}>{riskMeta.text}</span>
                  )}
                </div>
              </div>
            </div>

            {ipSignalItems.length > 0 && (
              <div className="aura-chip-list aura-ip-signals">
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
            )}
          </div>
        </section>
      )}
      {streamRes.availability === "ok" && (
        <section id={riskMeta ? undefined : "ip-info"} className="aura-panel">
          <div className="aura-panel-head">
            <div className="aura-panel-title">
              <span className="aura-title-ico">
                <Tv size={13} className="tone-gold" />
              </span>
              <span>流媒体与 AI 解锁检测</span>
              {streamRes.data?.report?.checkedAt != null && (
                <span className="aura-panel-meta">
                  · {fm.relative(streamRes.data.report.checkedAt).text}
                </span>
              )}
            </div>

            {streamRes.data?.report && <SlidingPillGroup activeKey={streamTab}>
              <button
                type="button"
                className={`aura-pill-btn ${streamTab === "popular" ? "is-active" : ""}`}
                aria-pressed={streamTab === "popular"}
                onClick={() => {
                  setStreamTab("popular");
                  setStreamSearch("");
                }}
              >
                常用
              </button>
              {aiCount > 0 && (
                <button
                  type="button"
                  className={`aura-pill-btn ${streamTab === "ai" ? "is-active" : ""}`}
                  aria-pressed={streamTab === "ai"}
                  onClick={() => {
                    setStreamTab("ai");
                    setStreamSearch("");
                  }}
                >
                  <span>AI 服务</span>
                  <span className="aura-pill-count">{aiCount}</span>
                </button>
              )}
              <button
                type="button"
                className={`aura-pill-btn ${streamTab === "ok" ? "is-active" : ""}`}
                aria-pressed={streamTab === "ok"}
                onClick={() => {
                  setStreamTab("ok");
                  setStreamSearch("");
                }}
              >
                <span>已解锁</span>
                <span className="aura-pill-count">{okCount}</span>
              </button>
              {changedPlatforms.length > 0 && (
                <button
                  type="button"
                  className={`aura-pill-btn ${streamTab === "changes" ? "is-active" : ""}`}
                  aria-pressed={streamTab === "changes"}
                  onClick={() => {
                    setStreamTab("changes");
                    setStreamSearch("");
                  }}
                >
                  <span>变化</span>
                  <span className="aura-pill-count">{changedPlatforms.length}</span>
                </button>
              )}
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
            </SlidingPillGroup>}
          </div>

          <ResourceNotice resource={streamQueryRes.data && (streamQueryRes.freshness === "stale" || streamQueryRes.error)
            ? streamQueryRes : streamRes} label="解锁报告" />
          <FluidCollapse open={Boolean(streamRes.data?.report) && showStreamSearch} returnFocusId="aura-stream-all">
            <div className="aura-stream-search-row">
              <div className="aura-search-wrap">
                <Search size={13} className="aura-search-icon" />
                <input
                  type="search"
                  className="aura-search-input"
                  placeholder="搜索平台或地区..."
                  value={streamSearch}
                  onChange={(e) => setStreamSearch(e.target.value)}
                />
                {streamSearch ? (
                  <button
                    type="button"
                    className="aura-search-clear cw-chip-pop"
                    aria-label="清除搜索"
                    onClick={() => setStreamSearch("")}
                  >
                    <X size={12} />
                  </button>
                ) : null}
              </div>
            </div>
          </FluidCollapse>

          <FluidHeightBox morphKey={`${streamTab}:${streamSearch}:${filteredPlatforms.length}`}>
            {!streamRes.data?.report ? (
              <EmptyResource resource={streamRes} emptyText={streamRes.data?.error
                ? fm.error(streamRes.data.error).text
                : streamRes.data?.readState === "error" || streamRes.data?.lastAttempt?.state === "failed"
                  ? fm.state("read", "error").text : "暂无公开解锁报告"} />
            ) : filteredPlatforms.length === 0 ? (
              <EmptyResource resource={streamQueryRes} emptyText={streamTab === "popular" && !streamSearch.trim()
                ? "当前报告没有常用平台" : "当前筛选条件下暂无匹配平台"} />
            ) : (
              <div
                ref={streamGridRef}
                className={`aura-stream-grid ${streamTab === "changes" ? "is-changes" : ""}`}
              >
                {filteredPlatforms.map((p) => {
                  const kind = p.current.kind;
                  const statusTone =
                    kind === "ok"
                      ? "tone-good"
                      : kind === "partial"
                        ? "tone-warn"
                        : kind === "no"
                          ? "tone-bad"
                          : "tone-muted";
                  const changed = isPlatformChanged(p) && p.previous != null;
                  const prevSummary =
                    changed && p.previous
                      ? `${fm.state("platform", p.previous.status).text}${p.previous.region ? ` · ${p.previous.region}` : ""}`
                      : "";
                  const curSummary = `${fm.state("platform", p.current.status).text}${p.current.region ? ` · ${p.current.region}` : ""}`;
                  return (
                    <div
                      key={p.id}
                      data-platform-id={p.id}
                      className={`aura-stream-card is-${kind}`}
                      title={changed ? `${p.name}：${prevSummary} → ${curSummary}` : `${p.name}：${curSummary}`}
                    >
                      <div className="aura-stream-main">
                        <span className="aura-stream-left">
                          <span className={`aura-stream-dot is-${kind}`} aria-hidden="true" />
                          <span className="aura-stream-name">{p.name}</span>
                          {changed && streamTab !== "changes" && (
                            <span className="aura-stream-chg-dot" aria-label="状态有变化" />
                          )}
                        </span>
                        <span className="aura-stream-right">
                          <span className={`aura-stream-status ${statusTone}`}>
                            {fm.state("platform", p.current.status).text}
                          </span>
                          {p.current.region && (
                            <span className="aura-stream-region">{p.current.region}</span>
                          )}
                        </span>
                      </div>
                      {streamTab === "changes" && changed && p.previous && (
                        <div className="aura-stream-diff cw-foot-swap">
                          <span>{prevSummary}</span>
                          <span className="aura-stream-arrow">→</span>
                          <span className={statusTone}>{curSummary}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </FluidHeightBox>
        </section>
      )}
    </>,
  };

  return (
    <main ref={mainRef} className="aura-main aura-node-page">
      <div className="aura-beam-shell">
        <section id={overviewInHeader ? "status" : undefined} className="aura-page-head">
          <div className="aura-page-head-row">
            <button type="button" className="aura-pill-btn cw-back-btn" onClick={() => ds.router.navigate(ds.router.href("home"))}>
              <ArrowLeft size={14} className="cw-back-ico" />
              <span>返回节点列表</span>
            </button>

            <div className="aura-detail-meta">
              {nodeVal && nodeVal.state === "ready" && nodeVal.remaining != null && (
                <span className="aura-detail-val-badge" title="单节点剩余价值">
                  剩余估值 {fm.money(nodeVal.remaining, nodeVal.currency).text}
                </span>
              )}
              <span className={`aura-badge-live ${node.online ? "" : "is-off"}`}>
                <span className={`aura-dot ${node.online ? "is-pulse" : "is-bad"}`} />
                <span>{node.online ? "ONLINE" : "OFFLINE"}</span>
              </span>
              <span className="aura-detail-uptime">
                {node.online
                  ? `运行 ${node.uptime != null ? fm.uptime(node.uptime, { style: "detail" }).text : "—"}`
                  : node.lastOnlineAt
                    ? fm.offline(node.lastOnlineAt).text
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

          <ResourceNotice resource={detail?.view ? detailRes : viewRes} label="节点概况" />
          {detail && !detail.view && <ResourceNotice resource={detailRes} label="节点详情" />}
          {nodeVal?.state === "ready" && <ResourceNotice resource={valueRes} label="节点估值" />}
          {overviewInHeader && overviewStats}
        </section>
      </div>
      {tabs.map(({ id }) => <Fragment key={id}>{panels[id]}</Fragment>)}
    </main>
  );
}
