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
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FluidCollapse, FluidHeightBox } from "../components/FluidHeightBox";
import { InteractiveChart } from "../components/InteractiveChart";
import { RegionFlag } from "../components/RegionFlag";
import { SlidingPillGroup } from "../components/SlidingPillGroup";
import { SmoothBar, SmoothValue } from "../components/SmoothTelemetry";
import { useFlipGrid } from "../utils/flipGrid";
import type {
  HistoryRange,
  IpRiskLevel,
  IpSignal,
  NetworkQualityRange,
  NodeDetailValue,
  NodeNetworkSummary,
  NodeNetworkTargetValue,
  PlatformView,
  TrafficGranularity,
} from "../dstatus-theme";
import { getDs, useResource, useStore } from "../sdk";
import { getNodeRegion, loadTone, pingTone } from "../utils/metrics";

// Module-level stale-while-revalidate cache so revisiting a node never jumps height when detail arrives
const cachedNodeDetails = new Map<string, NodeDetailValue>();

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

const NET_LINE_COLORS = ["#f0b35a", "#7daef2", "#a994e8", "#7ec9a9", "#ff8a3d", "#ff4d12"];
const DANGER_IP_SIGNALS = new Set<IpSignal["kind"]>(["threat", "attacker", "abuser"]);

type StreamTab = "popular" | "ai" | "ok" | "changes" | "all";

function resolveRiskMeta(
  risk: { state: "known" | "unknown"; score: number | null; level: IpRiskLevel },
  fm: ReturnType<typeof getDs>["format"],
): { text: string; tone: string } {
  if (risk.state === "unknown" && risk.score == null) {
    return { text: fm.state("risk", "unknown").text, tone: "tone-muted" };
  }
  if (risk.level === "low") return { text: fm.state("risk", "low").text, tone: "tone-good" };
  if (risk.level === "medium") return { text: fm.state("risk", "medium").text, tone: "tone-warn" };
  if (risk.level === "high") return { text: fm.state("risk", "high").text, tone: "tone-bad" };
  if (risk.score != null) {
    if (risk.score >= 70) return { text: fm.state("risk", "high").text, tone: "tone-bad" };
    if (risk.score >= 35) return { text: fm.state("risk", "medium").text, tone: "tone-warn" };
    return { text: fm.state("risk", "low").text, tone: "tone-good" };
  }
  return { text: fm.state("risk", "unknown").text, tone: "tone-muted" };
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

function avgNullable(nums: (number | null | undefined)[]): number | null {
  let sum = 0;
  let count = 0;
  for (const n of nums) {
    if (typeof n === "number" && Number.isFinite(n)) {
      sum += n;
      count++;
    }
  }
  return count > 0 ? sum / count : null;
}

function mergeTargetSummaries(items: NodeNetworkTargetValue[]): NodeNetworkSummary | null {
  if (items.length === 0) return null;
  if (items.length === 1) return items[0].summary;
  return {
    latencyMs: avgNullable(items.map((i) => i.summary.latencyMs)),
    lossPct: avgNullable(items.map((i) => i.summary.lossPct)),
    successPct: avgNullable(items.map((i) => i.summary.successPct)),
    jitterMs: avgNullable(items.map((i) => i.summary.jitterMs)),
    percentiles: {
      p50: avgNullable(items.map((i) => i.summary.percentiles.p50)),
      p95: avgNullable(items.map((i) => i.summary.percentiles.p95)),
      p99: avgNullable(items.map((i) => i.summary.percentiles.p99)),
      count: items.reduce((acc, i) => acc + i.summary.percentiles.count, 0),
    },
  };
}

export function NodePage({ sid }: NodePageProps) {
  const ds = getDs();
  const fm = ds.format;
  const configRes = useResource(ds.configuration);
  const config = configRes.data ?? ds.config;
  const rangesVal = useStore(ds.networkQuality.ranges);
  const availNetRanges = rangesVal.available.length
    ? rangesVal.available
    : (["1h", "6h", "24h"] as NetworkQualityRange[]);

  const tabVisible = (id: "overview" | "network-quality" | "ip-info" | "mtr-monitor") => {
    const tab = config.nodePage.tabs.find((t) => t.id === id);
    return tab ? tab.visible && tab.availability === "ok" : true;
  };
  const showNetTab = tabVisible("network-quality");
  const showIpTab = config.nodePage.ipInfo && tabVisible("ip-info");

  const [range, setRange] = useState<HistoryRange>("1h");
  const [netRange, setNetRange] = useState<NetworkQualityRange>(
    availNetRanges.includes("24h") ? "24h" : availNetRanges[0],
  );
  const [netMetric, setNetMetric] = useState<"latency" | "loss">("latency");
  const [selectedTargetIds, setSelectedTargetIds] = useState<string[]>([]);
  const [trafficGran, setTrafficGran] = useState<TrafficGranularity>("day");
  const [hoveredTrafficIdx, setHoveredTrafficIdx] = useState<number | null>(null);
  const [streamTab, setStreamTab] = useState<StreamTab>("popular");
  const [streamSearch, setStreamSearch] = useState("");
  const mainRef = useRef<HTMLElement | null>(null);
  const streamGridRef = useRef<HTMLDivElement | null>(null);
  const netTargetsRef = useRef<HTMLDivElement | null>(null);
  const trafficBarsRef = useRef<HTMLDivElement | null>(null);
  const prevTrafficSigRef = useRef<string>("");

  useEffect(() => {
    setSelectedTargetIds([]);
  }, [sid]);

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
  const netHistStore = useMemo(
    () => handle.networkQuality.history({ range: netRange }),
    [handle, netRange],
  );
  const trafficHistStore = useMemo(
    () => handle.trafficHistory(trafficGran),
    [handle, trafficGran],
  );
  const speedRes = useResource(speedStore);
  const loadRes = useResource(loadStore);
  const netHistRes = useResource(netHistStore);
  const trafficHistRes = useResource(trafficHistStore);

  const lastSpeedRef = useRef<{ sid: string; data: typeof speedRes.data }>({
    sid,
    data: null,
  });
  if (lastSpeedRef.current.sid !== sid) lastSpeedRef.current = { sid, data: null };
  if (speedRes.availability === "ok" && speedRes.data) {
    lastSpeedRef.current = { sid, data: speedRes.data };
  }
  const speedData =
    speedRes.data ?? (speedRes.phase === "loading" && speedRes.availability === "ok" ? lastSpeedRef.current.data : null);

  const lastLoadRef = useRef<{ sid: string; data: typeof loadRes.data }>({
    sid,
    data: null,
  });
  if (lastLoadRef.current.sid !== sid) lastLoadRef.current = { sid, data: null };
  if (loadRes.availability === "ok" && loadRes.data) {
    lastLoadRef.current = { sid, data: loadRes.data };
  }
  const loadData =
    loadRes.data ?? (loadRes.phase === "loading" && loadRes.availability === "ok" ? lastLoadRef.current.data : null);

  const lastTrafficHistRef = useRef<{ sid: string; data: typeof trafficHistRes.data }>({
    sid,
    data: null,
  });
  if (lastTrafficHistRef.current.sid !== sid) lastTrafficHistRef.current = { sid, data: null };
  if (trafficHistRes.availability === "ok" && trafficHistRes.data) {
    lastTrafficHistRef.current = { sid, data: trafficHistRes.data };
  }
  const trafficHistData =
    trafficHistRes.data ??
    (trafficHistRes.phase === "loading" && trafficHistRes.availability === "ok"
      ? lastTrafficHistRef.current.data
      : null);

  const lastNetHistRef = useRef<{ sid: string; data: typeof netHistRes.data }>({
    sid,
    data: null,
  });
  if (lastNetHistRef.current.sid !== sid) {
    lastNetHistRef.current = { sid, data: null };
  }
  if (netHistRes.availability === "ok" && netHistRes.data) {
    lastNetHistRef.current = { sid, data: netHistRes.data };
  }

  if (detailRes.availability === "ok" && detailRes.data) {
    cachedNodeDetails.set(sid, detailRes.data);
  }
  const detail =
    detailRes.data ??
    (detailRes.phase === "loading" && detailRes.availability === "ok"
      ? (cachedNodeDetails.get(sid) ?? null)
      : null);
  const node = detail?.view ?? viewRes.data;
  const net = netRes.data;
  const canShowNetHist =
    showNetTab &&
    config.nodePage.networkQuality &&
    netHistRes.availability !== "denied" &&
    netHistRes.availability !== "disabled" &&
    netHistRes.availability !== "unsupported";
  const netHist = canShowNetHist
    ? (netHistRes.availability === "ok" && netHistRes.data
        ? netHistRes.data
        : lastNetHistRef.current.data)
    : null;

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

  const selectedColorMap = useMemo(() => {
    const map = new Map<string, string>();
    selectedTargetIds.forEach((tid, idx) => {
      map.set(tid, NET_LINE_COLORS[idx % NET_LINE_COLORS.length]);
    });
    return map;
  }, [selectedTargetIds]);

  const matchedHistTargets = useMemo(() => {
    if (!selectedTargetIds.length || !netHist) return [];
    const out: { tid: string; color: string; item: NodeNetworkTargetValue }[] = [];
    for (const tid of selectedTargetIds) {
      const liveName = net?.targets?.find((t) => String(t.targetId) === String(tid))?.name;
      const match =
        netHist.targets.find((t) => String(t.target.id) === String(tid)) ??
        (liveName ? netHist.targets.find((t) => t.target.name === liveName) : undefined);
      if (match) {
        out.push({
          tid,
          color: selectedColorMap.get(tid) ?? NET_LINE_COLORS[0],
          item: match,
        });
      }
    }
    return out;
  }, [selectedTargetIds, net?.targets, netHist, selectedColorMap]);

  const selectedLabelSummary = useMemo(() => {
    if (selectedTargetIds.length === 0) return null;
    if (selectedTargetIds.length === 1) {
      const tid = selectedTargetIds[0];
      return (
        net?.targets?.find((t) => String(t.targetId) === String(tid))?.name ??
        matchedHistTargets[0]?.item.target.name ??
        null
      );
    }
    return `已选 ${selectedTargetIds.length} 条线路对比`;
  }, [selectedTargetIds, net?.targets, matchedHistTargets]);

  const netCurves = useMemo(() => {
    if (!netHist || !netHist.targets.length) return [];
    const extractData = (item: NodeNetworkTargetValue) =>
      netMetric === "loss" ? toLossSeries(item.successPct) : item.latencyMs;
    const hasPoint = (arr: (number | null)[]) =>
      arr.some((v) => typeof v === "number" && Number.isFinite(v));

    if (selectedTargetIds.length > 0) {
      return matchedHistTargets
        .map(({ color, item }) => ({
          label: item.target.name,
          color,
          data: extractData(item),
        }))
        .filter((c) => hasPoint(c.data));
    }

    const measured = netHist.targets
      .map((item) => ({ item, data: extractData(item) }))
      .filter((entry) => hasPoint(entry.data));
    return measured.slice(0, 6).map(({ item, data }, idx) => ({
      label: item.target.name,
      color: NET_LINE_COLORS[idx % NET_LINE_COLORS.length],
      data,
    }));
  }, [netHist, netMetric, selectedTargetIds.length, matchedHistTargets]);

  const trafficBuckets = useMemo(() => {
    const raw = trafficHistData?.buckets ?? [];
    return raw.slice(-24);
  }, [trafficHistData?.buckets]);

  const maxBucketTotal = useMemo(() => {
    let peak = 1;
    for (const b of trafficBuckets) {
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

  const allPlatforms = streamRes.data?.platforms ?? [];
  const changedPlatforms = useMemo(
    () => allPlatforms.filter(isPlatformChanged),
    [allPlatforms],
  );

  const filteredPlatforms = useMemo(() => {
    let base: PlatformView[];
    if (streamTab === "popular") {
      const pop = allPlatforms.filter((p) => p.popular);
      base = pop.length > 0 ? pop : allPlatforms.slice(0, 24);
    } else if (streamTab === "ai") {
      base = allPlatforms.filter((p) => p.ai);
    } else if (streamTab === "ok") {
      base = allPlatforms.filter((p) => p.current.kind === "ok");
    } else if (streamTab === "changes") {
      base = changedPlatforms;
    } else {
      base = allPlatforms;
    }

    const q = streamSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.current.region && p.current.region.toLowerCase().includes(q)) ||
        (p.groupName && p.groupName.toLowerCase().includes(q)),
    );
  }, [allPlatforms, changedPlatforms, streamTab, streamSearch]);

  const streamOrderKey = useMemo(
    () => `${streamTab}:${filteredPlatforms.map((p) => p.id).join(",")}`,
    [streamTab, filteredPlatforms],
  );
  useFlipGrid(streamGridRef, streamOrderKey, {
    dataAttr: "platform-id",
    resetKey: sid,
    moveDuration: 380,
    enterDuration: 320,
    staggerMs: 18,
    maxStaggerItems: 14,
    enterScale: 0.96,
    enterY: 10,
  });

  const targetChipOrderKey = `${netMetric}:${selectedTargetIds.length > 0 ? "1" : "0"}:${(net?.targets ?? []).map((t) => t.targetId).join(",")}`;
  useFlipGrid(netTargetsRef, targetChipOrderKey, {
    dataAttr: "target-chip",
    resetKey: sid,
    moveDuration: 320,
    enterDuration: 240,
    staggerMs: 12,
    maxStaggerItems: 10,
    enterScale: 0.94,
    enterY: 4,
  });

  const trafficSig = trafficBuckets.length
    ? `${sid}:${trafficBuckets.length}:${trafficBuckets[0].startAt}:${trafficBuckets[trafficBuckets.length - 1].startAt}`
    : "";
  useLayoutEffect(() => {
    const wrap = trafficBarsRef.current;
    const prev = prevTrafficSigRef.current;
    prevTrafficSigRef.current = trafficSig;
    if (!wrap || !prev || prev === trafficSig || !prev.startsWith(`${sid}:`)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const bars = Array.from(wrap.querySelectorAll<HTMLElement>(".cw-thist-bar"));
    const n = bars.length;
    const spread = Math.min(180, n * 7);
    for (let i = 0; i < n; i++) {
      const delay = n > 1 ? (i / (n - 1)) * spread : 0;
      bars[i].animate(
        [
          { opacity: 0.16, transform: "scaleY(0.18)", transformOrigin: "center bottom" },
          { opacity: 1, transform: "scaleY(1)", transformOrigin: "center bottom" },
        ],
        {
          duration: 360,
          delay,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "backwards",
        },
      );
    }
  }, [trafficSig, sid]);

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
              onClick={() => ds.router.navigate("/")}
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
  const aiCount = allPlatforms.filter((p) => p.ai).length;
  const okCount = allPlatforms.filter((p) => p.current.kind === "ok").length;
  const resetText = activeTraffic ? fm.trafficReset(activeTraffic).text : "";

  const hasIspData = Boolean(net?.isps?.some((isp) => isp.latencyMs != null));
  const netTargets = net?.targets ?? [];
  const showAllTargets = selectedTargetIds.length === 0;
  const netSummary = showAllTargets
    ? (netHist?.summary ?? null)
    : mergeTargetSummaries(matchedHistTargets.map((m) => m.item));

  const riskMeta = ipRes.data ? resolveRiskMeta(ipRes.data.risk, fm) : null;
  const showStreamSearch = streamTab === "all" || streamSearch.length > 0;

  return (
    <main ref={mainRef} className="aura-main">
      <div className="aura-beam-shell">
        <section className="aura-page-head">
          <div className="aura-page-head-row">
            <button type="button" className="aura-pill-btn cw-back-btn" onClick={() => ds.router.navigate("/")}>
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
                <SmoothValue
                  value={node.cpu.usage}
                  format={(v) => `${Math.max(0, v).toFixed(1)}%`}
                  epsilon={0.03}
                  resetKey={sid}
                />
                {node.load ? (
                  <>
                    {" ("}
                    <SmoothValue value={node.load[0]} format={(v) => Math.max(0, v).toFixed(2)} epsilon={0.004} resetKey={sid} />
                    {" / "}
                    <SmoothValue value={node.load[1]} format={(v) => Math.max(0, v).toFixed(2)} epsilon={0.004} resetKey={sid} />
                    {" / "}
                    <SmoothValue value={node.load[2]} format={(v) => Math.max(0, v).toFixed(2)} epsilon={0.004} resetKey={sid} />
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
                    <SmoothValue
                      value={node.memory.used}
                      format={(v) => fm.bytes(Math.max(0, v)).text}
                      epsilon={1}
                      resetKey={sid}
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
                <SmoothValue
                  value={node.net.inSpeed}
                  format={(v) => fm.speed(Math.max(0, v)).text}
                  prefix="↓ "
                  epsilon={0.5}
                  resetKey={sid}
                  className="tone-gold"
                />
                {" · "}
                <SmoothValue
                  value={node.net.outSpeed}
                  format={(v) => fm.speed(Math.max(0, v)).text}
                  prefix="↑ "
                  epsilon={0.5}
                  resetKey={sid}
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
                    <SmoothValue
                      value={detail.connections.tcp}
                      format={(v) => String(Math.max(0, Math.round(v)))}
                      epsilon={0.08}
                      resetKey={sid}
                    />
                    {" · UDP "}
                    <SmoothValue
                      value={detail.connections.udp}
                      format={(v) => String(Math.max(0, Math.round(v)))}
                      epsilon={0.08}
                      resetKey={sid}
                    />
                  </>
                ) : (
                  "—"
                )}
                {detail?.connections?.tcpEstablished != null ? (
                  <>
                    {" (EST "}
                    <SmoothValue
                      value={detail.connections.tcpEstablished}
                      format={(v) => String(Math.max(0, Math.round(v)))}
                      epsilon={0.08}
                      resetKey={sid}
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
                  <SmoothValue
                    value={node.swap.used}
                    format={(v) => fm.bytes(Math.max(0, v)).text}
                    epsilon={1}
                    resetKey={sid}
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
                      <SmoothValue
                        value={temp.valueC}
                        format={(v) => fm.temperature(v).text}
                        epsilon={0.04}
                        resetKey={sid}
                      />
                    ) : (
                      "—"
                    )}
                    {fan ? (
                      <>
                        {" · "}
                        <SmoothValue
                          value={fan.rpm}
                          format={(v) => fm.rpm(Math.max(0, Math.round(v))).text}
                          epsilon={0.5}
                          resetKey={sid}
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
                    <SmoothValue
                      value={diskIo.readSpeed}
                      format={(v) => fm.speed(Math.max(0, v)).text}
                      prefix="R "
                      epsilon={0.5}
                      resetKey={sid}
                    />
                    {" · "}
                    <SmoothValue
                      value={diskIo.writeSpeed}
                      format={(v) => fm.speed(Math.max(0, v)).text}
                      prefix="W "
                      epsilon={0.5}
                      resetKey={sid}
                    />
                    {diskIo.iops != null ? (
                      <>
                        {" · "}
                        <SmoothValue
                          value={diskIo.iops}
                          format={(v) => fm.count(Math.max(0, Math.round(v)), "iops").text}
                          epsilon={0.5}
                          resetKey={sid}
                        />
                      </>
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          </FluidCollapse>
        </section>
      </div>

      {/* Live Bandwidth & Resource Curves + Per-Core CPU Array */}
      <section className="aura-panel">
        <div className="aura-panel-head">
          <div className="aura-panel-title">
            <span className="aura-title-ico">
              <Cpu size={13} className="tone-gold" />
            </span>
            <span>实时带宽与资源曲线</span>
          </div>
          <SlidingPillGroup activeKey={range}>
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
          </SlidingPillGroup>
        </div>

        <div className="aura-detail-grid">
          <InteractiveChart
            series={[
              { label: "下行 IN", color: "#f0b35a", data: speedData?.inSpeed },
              { label: "上行 OUT", color: "#7daef2", data: speedData?.outSpeed },
            ]}
            timestamps={speedData?.t}
            formatVal={(v) => fm.speed(v).text}
            yExponent={0.45}
          />
          <InteractiveChart
            series={[
              { label: "CPU", color: "#f0b35a", data: loadData?.cpu },
              { label: "内存", color: "#7daef2", data: loadData?.memory },
              ...(hasSwapCurve
                ? [{ label: "SWAP", color: "#a994e8", data: loadData?.swap }]
                : []),
            ]}
            timestamps={loadData?.t}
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
                    <SmoothValue
                      value={val}
                      format={(v) => `${Math.round(v)}%`}
                      epsilon={0.08}
                      resetKey={sid}
                      className="cw-core-val"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Full-Width Network Quality & All Probe Targets Panel */}
      {showNetTab && (hasIspData || netTargets.length > 0 || netCurves.length > 0) && (
        <section className="aura-panel">
          <div className="aura-panel-head">
            <div className="aura-panel-title">
              <span className="aura-title-ico">
                <Globe size={13} className="tone-gold" />
              </span>
              <span>三网及目标延迟</span>
              {selectedLabelSummary && (
                <span className="aura-panel-sub">· {selectedLabelSummary}</span>
              )}
            </div>

            {canShowNetHist && (
              <div className="aura-net-controls">
                <SlidingPillGroup activeKey={netMetric}>
                  <button
                    type="button"
                    className={`aura-pill-btn ${netMetric === "latency" ? "is-active" : ""}`}
                    onClick={() => setNetMetric("latency")}
                  >
                    延迟
                  </button>
                  <button
                    type="button"
                    className={`aura-pill-btn ${netMetric === "loss" ? "is-active" : ""}`}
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
                      onClick={() => setNetRange(r)}
                    >
                      {r}
                    </button>
                  ))}
                </SlidingPillGroup>
              </div>
            )}
          </div>

          {hasIspData && net?.isps && (
            <div className="aura-isp-grid">
              {net.isps.map((isp) => (
                <div key={isp.code} className="aura-kv-item">
                  <div className="aura-kv-k">{isp.isp}</div>
                  <div
                    className={`aura-kv-v aura-lat-val tone-${pingTone(isp.latencyMs, isp.latencySeverity)}`}
                  >
                    <SmoothValue
                      value={isp.latencyMs}
                      format={(v) => fm.latency(Math.max(0, v)).text}
                      epsilon={0.08}
                      resetKey={sid}
                    />
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 2 }}>
                    丢包{" "}
                    <SmoothValue
                      value={isp.lossPct}
                      format={(v) => fm.loss(Math.max(0, v)).text}
                      epsilon={0.05}
                      resetKey={sid}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {netSummary && (
            <div className="aura-net-stats-row">
              <div className="aura-net-stat">
                <span>均延</span>
                <strong className={`tone-${pingTone(netSummary.latencyMs)}`}>
                  <SmoothValue
                    value={netSummary.latencyMs}
                    format={(v) => fm.latency(Math.max(0, v)).text}
                    epsilon={0.08}
                    resetKey={sid}
                  />
                </strong>
              </div>
              <div className="aura-net-stat">
                <span>丢包</span>
                <strong
                  className={
                    netSummary.lossPct != null && netSummary.lossPct >= 5
                      ? "tone-bad"
                      : netSummary.lossPct != null && netSummary.lossPct >= 0.5
                        ? "tone-warn"
                        : ""
                  }
                >
                  <SmoothValue
                    value={netSummary.lossPct}
                    format={(v) => fm.loss(Math.max(0, v)).text}
                    epsilon={0.05}
                    resetKey={sid}
                  />
                </strong>
              </div>
              <div className="aura-net-stat">
                <span>抖动</span>
                <strong>
                  <SmoothValue
                    value={netSummary.jitterMs}
                    format={(v) => fm.latency(Math.max(0, v)).text}
                    epsilon={0.08}
                    resetKey={sid}
                  />
                </strong>
              </div>
              <div className="aura-net-stat">
                <span>P95</span>
                <strong>
                  <SmoothValue
                    value={netSummary.percentiles.p95}
                    format={(v) => fm.latency(Math.max(0, v)).text}
                    epsilon={0.08}
                    resetKey={sid}
                  />
                </strong>
              </div>
            </div>
          )}

          <FluidHeightBox
            morphKey={`${netMetric}:${netRange}:${selectedTargetIds.join(",")}:${netCurves.length}`}
          >
            {netCurves.length > 0 && netHist ? (
              <InteractiveChart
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
            ) : selectedTargetIds.length > 0 && netHist ? (
              <div className="aura-net-empty tone-muted cw-chip-pop">
                所选目标在当前 {netRange} 范围内暂无{netMetric === "loss" ? "丢包" : "延迟"}曲线样本
              </div>
            ) : null}
          </FluidHeightBox>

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
                const active = selectedTargetIds.includes(t.targetId);
                const dotColor = selectedColorMap.get(t.targetId);
                const hasLoss = t.lossPct != null && t.lossPct >= 0.1;
                const lossTone =
                  t.lossPct == null
                    ? "tone-muted"
                    : t.lossPct >= 5
                      ? "tone-bad"
                      : t.lossPct >= 0.1
                        ? "tone-warn"
                        : "tone-good";
                const clickable = canShowNetHist && Boolean(netHist);
                const atLimit = !active && selectedTargetIds.length >= 6;
                return (
                  <button
                    key={t.targetId}
                    type="button"
                    data-target-chip={t.targetId}
                    className={`aura-nq-target-chip ${active ? "is-active" : ""}`}
                    aria-pressed={active}
                    disabled={!clickable || atLimit}
                    onClick={() => clickable && toggleNetTarget(t.targetId)}
                    title={
                      !clickable
                        ? undefined
                        : atLimit
                          ? "最多同时对比 6 个目标"
                          : active
                            ? "点击取消对比该目标"
                            : "点击加入多目标对比（最多 6 个）"
                    }
                  >
                    {dotColor && (
                      <span
                        className="aura-nq-target-dot"
                        style={{ background: dotColor }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="aura-nq-target-name">{t.name}</span>
                    {netMetric === "loss" ? (
                      <>
                        <strong className={`aura-nq-target-ms ${lossTone}`}>
                          <SmoothValue
                            value={t.lossPct}
                            format={(v) => fm.loss(Math.max(0, v)).text}
                            epsilon={0.05}
                            resetKey={sid}
                          />
                        </strong>
                        {t.latencyMs != null && (
                          <SmoothValue
                            value={t.latencyMs}
                            format={(v) => fm.latency(Math.max(0, v)).text}
                            epsilon={0.08}
                            resetKey={sid}
                            className="tone-muted"
                          />
                        )}
                      </>
                    ) : (
                      <>
                        <strong
                          className={`aura-nq-target-ms tone-${pingTone(t.latencyMs, t.severity)}`}
                        >
                          <SmoothValue
                            value={t.latencyMs}
                            format={(v) => fm.latency(Math.max(0, v)).text}
                            epsilon={0.08}
                            resetKey={sid}
                          />
                        </strong>
                        {hasLoss && (
                          <SmoothValue
                            value={t.lossPct}
                            format={(v) => fm.loss(Math.max(0, v)).text}
                            epsilon={0.05}
                            resetKey={sid}
                            className={t.lossPct! >= 5 ? "tone-bad" : "tone-warn"}
                          />
                        )}
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 4. Streaming & AI Unlock Matrix (Uniform Hairline Grid) */}
      {allPlatforms.length > 0 && (
        <section className="aura-panel">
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

            <SlidingPillGroup activeKey={streamTab}>
              <button
                type="button"
                className={`aura-pill-btn ${streamTab === "popular" ? "is-active" : ""}`}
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
                className={`aura-pill-btn ${streamTab === "all" ? "is-active" : ""}`}
                onClick={() => setStreamTab("all")}
              >
                <span>全部</span>
                <span className="aura-pill-count">{allPlatforms.length}</span>
              </button>
            </SlidingPillGroup>
          </div>

          <FluidCollapse open={showStreamSearch}>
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
            {filteredPlatforms.length === 0 ? (
              <div className="tone-muted cw-chip-pop" style={{ fontSize: 12.5 }}>
                当前筛选条件下暂无匹配平台
              </div>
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

      {/* 5. Full-Width Compact IP Intel & Risk Panel */}
      {showIpTab && ipRes.data && ipRes.availability === "ok" && riskMeta && (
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
                更新于 {fm.relative(ipRes.data.queriedAt).text}
              </span>
            )}
          </div>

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

      {/* 6. Balanced Infrastructure Row: Traffic Ledger (Left) + Storage & NICs (Right) */}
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
                    onClick={() => handle.traffic.setView(v)}
                  >
                    {v === "monthly" ? "自然月" : "账单周期"}
                  </button>
                ))}
              </SlidingPillGroup>
            )}
          </div>

          <div className="aura-kv-grid aura-kv-grid-2">
            <div className="aura-kv-item">
              <div className="aura-kv-k">本期已用</div>
              <div className="aura-kv-v">
                <SmoothValue
                  value={activeTraffic?.used}
                  format={(v) => fm.bytes(Math.max(0, v)).text}
                  epsilon={1}
                  resetKey={sid}
                />
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">总额度</div>
              <div className="aura-kv-v">
                {activeTraffic?.unlimited ? (
                  "不限量"
                ) : (
                  <SmoothValue
                    value={activeTraffic?.limit}
                    format={(v) => fm.bytes(Math.max(0, v)).text}
                    epsilon={1}
                    resetKey={sid}
                  />
                )}
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">下载 / 上传</div>
              <div className="aura-kv-v">
                <SmoothValue
                  value={activeTraffic?.inUsed}
                  format={(v) => fm.bytes(Math.max(0, v)).text}
                  prefix="↓ "
                  epsilon={1}
                  resetKey={sid}
                />
                {" · "}
                <SmoothValue
                  value={activeTraffic?.outUsed}
                  format={(v) => fm.bytes(Math.max(0, v)).text}
                  prefix="↑ "
                  epsilon={1}
                  resetKey={sid}
                />
              </div>
            </div>
            <div className="aura-kv-item">
              <div className="aura-kv-k">
                今日用量{resetText && resetText !== "--" ? ` · 重置 ${resetText}` : ""}
              </div>
              <div className="aura-kv-v">
                <SmoothValue
                  value={activeTraffic?.todayUsed}
                  format={(v) => fm.bytes(Math.max(0, v)).text}
                  epsilon={1}
                  resetKey={sid}
                />
              </div>
            </div>
          </div>

          {/* Embedded Traffic History Bar Chart (Hour / Day / Month) */}
          {trafficBuckets.length > 0 && (
            <div className="cw-thist-box">
              <div className="cw-thist-head">
                <span className="cw-thist-lbl">流量趋势</span>
                <SlidingPillGroup activeKey={trafficGran} className="cw-thist-tabs">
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
                </SlidingPillGroup>
              </div>
              <div
                className="uptime-bars-wrap"
                onPointerLeave={() => setHoveredTrafficIdx(null)}
              >
                <div ref={trafficBarsRef} className="cw-thist-bars">
                  {trafficBuckets.map((b, idx) => {
                    const inV = b.in ?? 0;
                    const outV = b.out ?? 0;
                    const total = inV + outV;
                    const hPct =
                      b.state === "no-data" ? 6 : Math.max(8, Math.round((total / maxBucketTotal) * 100));
                    const inShare = total > 0 ? Math.round((inV / total) * 100) : 50;
                    return (
                      <div
                        key={idx}
                        className={`cw-thist-col ${b.current ? "is-cur" : ""} ${hoveredTrafficIdx === idx ? "is-hovered" : ""}`}
                        onPointerEnter={() => setHoveredTrafficIdx(idx)}
                      >
                        <div className="cw-thist-bar" style={{ height: `${hPct}%` }}>
                          <span className="cw-thist-out" style={{ height: `${100 - inShare}%` }} />
                          <span className="cw-thist-in" style={{ height: `${inShare}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                {hoveredTrafficIdx != null && trafficBuckets[hoveredTrafficIdx] && (() => {
                  const b = trafficBuckets[hoveredTrafficIdx];
                  const pct = ((hoveredTrafficIdx + 0.5) / trafficBuckets.length) * 100;
                  const alignCls = pct > 72 ? "is-right" : pct < 28 ? "is-left" : "";
                  return (
                    <div
                      className={`cw-bar-tip ${alignCls}`}
                      style={
                        alignCls === "is-right"
                          ? { right: `${Math.max(0, 100 - pct).toFixed(2)}%` }
                          : { left: `${pct.toFixed(2)}%` }
                      }
                    >
                      <span className="tone-muted">
                        {fm.dateTime(b.startAt, trafficGran === "hour" ? "time" : "date", b.timeZone ?? undefined).text}
                      </span>
                      <span className="cw-bar-tip-sep">·</span>
                      <span className="tone-gold">↓ {fm.bytes(b.in).text}</span>
                      <span className="cw-bar-tip-sep">/</span>
                      <span className="tone-ice">↑ {fm.bytes(b.out).text}</span>
                    </div>
                  );
                })()}
              </div>
              <div className="cw-thist-axis">
                <span>
                  {fm.dateTime(
                    trafficBuckets[0].startAt,
                    trafficGran === "hour" ? "time" : "date",
                    trafficBuckets[0].timeZone ?? undefined,
                  ).text}
                </span>
                <span>当前</span>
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
                                <SmoothValue
                                  value={d.used}
                                  format={(v) => fm.bytes(Math.max(0, v)).text}
                                  epsilon={1}
                                  resetKey={sid}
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
                              <SmoothValue
                                value={d.usage}
                                format={(v) => `${Math.round(v)}%`}
                                epsilon={0.08}
                                resetKey={sid}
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
                      <SmoothValue
                        value={nic.inTotal}
                        format={(v) => fm.bytes(Math.max(0, v)).text}
                        prefix="↓ "
                        epsilon={1}
                        resetKey={sid}
                        className="tone-gold"
                      />
                      {" · "}
                      <SmoothValue
                        value={nic.outTotal}
                        format={(v) => fm.bytes(Math.max(0, v)).text}
                        prefix="↑ "
                        epsilon={1}
                        resetKey={sid}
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
    </main>
  );
}
