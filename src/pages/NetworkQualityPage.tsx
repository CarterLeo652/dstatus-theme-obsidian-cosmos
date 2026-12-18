import { reduceMotion } from "../themeSettings";
import {
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  GitCompare,
  Moon,
  Network,
  RotateCcw,
  Search,
  Trophy,
  X,
} from "lucide-react";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ChartPendingStatus } from "../components/ChartPendingStatus";
import { TitaniumSelect } from "../components/TitaniumSelect";
import { FluidCollapse, FluidHeightBox } from "../components/FluidHeightBox";
import { InteractiveChart } from "../components/InteractiveChart";
import { useBarTipBelow, useChartPointer } from "../components/useChartPointer";
import { ResourceNotice } from "../components/ResourceNotice";
import { RegionFlag } from "../components/RegionFlag";
import { SlidingPillGroup } from "../components/SlidingPillGroup";
import { MetricValue } from "../components/SmoothTelemetry";
import { TargetChipReadout } from "../components/TargetChipReadout";
import type {
  NetworkHealthBucket,
  NetworkQualityBoard,
  NetworkQualityNode,
  NetworkQualityQuery,
  NetworkQualityQueryValue,
  NetworkReadMode,
  NetworkQualityRange,
  NetworkQualityReading,
  NetworkTarget,
  RouteParams,
  ThemeConfig,
} from "../dstatus-theme";
import { getDs, useDisplayedWindow, useResource, useStore } from "../sdk";
import { usePageReveal, type PageRevealMode } from "../utils/coldReveal";
import { useFlipGrid } from "../utils/flipGrid";
import { setRouteRange } from "../utils/routeQuery";
import { severityToTone } from "../utils/metrics";
import { defaultCurves } from "../utils/networkCurves";
import { useSeriesPalette } from "../utils/seriesPalette";

interface DisplayColumn {
  kind: "isp" | "target";
  id: string;
  name: string;
  parentId?: string;
  targetIds?: string[];
  expandable?: boolean;
  expanded?: boolean;
}

function medianOf(nums: number[]): number | null {
  if (!nums.length) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function sameReadMode(a?: NetworkQualityQuery["mode"], b?: NetworkQualityQuery["mode"]): boolean {
  const ma = a ?? { kind: "all" };
  const mb = b ?? { kind: "all" };
  if (ma.kind !== mb.kind) return false;
  if (ma.kind === "slot" && mb.kind === "slot") {
    return ma.index === mb.index && ma.endAt === mb.endAt;
  }
  return true;
}

const fleetStateLabels = {
  "no-data": "该时段暂无探测样本",
  ok: "该时段探测正常",
  "latency-spike": "延迟突增",
  "loss-warning": "丢包警告",
  "loss-critical": "严重丢包",
} satisfies Record<NetworkHealthBucket["state"], string>;

function latestSample(samples: (number | null)[]) {
  for (let index = samples.length - 1; index >= 0; index--) {
    if (samples[index] != null) return samples[index];
  }
  return null;
}

function ExpandedNodeSeries({
  node,
  range,
  endAt,
  groupBy,
  targets,
  targetNameById,
  curveSettings,
  mode,
  slotBucket,
  peakHours,
}: {
  node: NetworkQualityNode;
  range: NetworkQualityRange;
  endAt: number;
  groupBy: "isp" | "target";
  targets: NetworkTarget[];
  targetNameById: Record<string, string>;
  curveSettings: ThemeConfig["networkQuality"];
  mode: NetworkReadMode;
  slotBucket: NetworkHealthBucket | null;
  peakHours: [number, number];
}) {
  const ds = getDs();
  const fm = ds.format;
  const [requestedMetric, setMetric] = useState<"latency" | "loss" | "retrans">("latency");
  const [focusedTargetIds, setFocusedTargetIds] = useState<string[]>([]);
  const chipsRef = useRef<HTMLDivElement | null>(null);
  const store = useMemo(
    () => ds.networkQuality.series(node.sid, range, endAt),
    [ds, node.sid, range, endAt],
  );
  const res = useResource(store);
  const result = res.availability === "ok" && res.data?.range === range && res.data.sid === node.sid
    ? res.data : null;
  const pending = res.availability === "ok" && res.phase === "loading" && !res.error && !result;
  const series = useDisplayedWindow(node.sid, result, pending);

  const isSlotMode = mode.kind === "slot" && slotBucket != null;
  const isPeakMode = mode.kind === "peak";
  const slotStartMs = isSlotMode ? slotBucket.startAt * 1000 : 0;
  const slotEndMs = isSlotMode ? slotBucket.endAt * 1000 : 0;
  const isLastSlot = isSlotMode && slotBucket.endAt >= endAt;

  // Align chart timestamps & curves with active board read mode (full window / slot / Beijing evening peak)
  const scopedAxis = useMemo(() => {
    if (!series) return null;
    const ts = series.t;
    if (isSlotMode) {
      const indices: number[] = [];
      for (let i = 0; i < ts.length; i++) {
        const t = ts[i];
        if (t >= slotStartMs && (isLastSlot ? t <= slotEndMs : t < slotEndMs)) {
          indices.push(i);
        }
      }
      if (indices.length === 0) {
        for (let i = 0; i < ts.length; i++) {
          if (ts[i] >= slotStartMs && ts[i] <= slotEndMs) indices.push(i);
        }
      }
      return {
        timestamps: indices.map((i) => ts[i]),
        project: (arr: (number | null)[]) => indices.map((i) => arr[i] ?? null),
        modeKey: `slot:${mode.index}:${slotBucket.startAt}`,
      };
    }
    if (isPeakMode) {
      const [startH, endH] = peakHours;
      const peakIndices: number[] = [];
      const peakMask = new Uint8Array(ts.length);
      for (let i = 0; i < ts.length; i++) {
        // Asia/Shanghai is fixed UTC+8 with no DST
        const bjSec = (((ts[i] / 1000) + 8 * 3600) % 86400 + 86400) % 86400;
        const bjHour = Math.floor(bjSec / 3600);
        if (bjHour >= startH && bjHour < endH) {
          peakIndices.push(i);
          peakMask[i] = 1;
        }
      }
      if (peakIndices.length === 0) {
        return {
          timestamps: [] as number[],
          project: () => [] as (number | null)[],
          modeKey: "peak:empty",
        };
      }
      const contiguous =
        peakIndices[peakIndices.length - 1] - peakIndices[0] + 1 === peakIndices.length;
      if (contiguous) {
        return {
          timestamps: peakIndices.map((i) => ts[i]),
          project: (arr: (number | null)[]) => peakIndices.map((i) => arr[i] ?? null),
          modeKey: `peak:slice:${peakIndices[0]}-${peakIndices[peakIndices.length - 1]}`,
        };
      }
      return {
        timestamps: ts,
        project: (arr: (number | null)[]) => arr.map((v, i) => (peakMask[i] ? v : null)),
        modeKey: "peak:masked",
      };
    }
    return {
      timestamps: ts,
      project: (arr: (number | null)[]) => arr,
      modeKey: "all",
    };
  }, [series, isSlotMode, isPeakMode, slotStartMs, slotEndMs, isLastSlot, mode, slotBucket, peakHours]);

  const scopeNote = isSlotMode
    ? `回看第 ${mode.index + 1} 段 · ${fm.dateTimeRange(slotBucket.startAt, slotBucket.endAt).text}`
    : isPeakMode
      ? `晚高峰 ${peakHours[0]}:00–${peakHours[1]}:00`
      : null;

  const nodeTargets = useMemo(
    () =>
      targets
        .map((t) => ({ target: t, reading: node.readings[t.id] }))
        .filter((item) => item.reading != null),
    [targets, node.readings],
  );

  useFlipGrid(
    chipsRef,
    nodeTargets.map((t) => t.target.id).join(","),
    {
      dataAttr: "nq-chip",
      trackItemResizes: true,
      resetKey: node.sid,
      moveDuration: 300,
      enterDuration: 220,
      staggerMs: 10,
      maxStaggerItems: 8,
      enterScale: 0.94,
      enterY: 4,
    },
  );

  const toggleFocusTarget = (tid: string) => {
    setFocusedTargetIds((prev) => {
      if (prev.includes(tid)) return prev.filter((id) => id !== tid);
      if (prev.length >= 6) return prev;
      return [...prev, tid];
    });
  };

  const projectData = scopedAxis?.project ?? ((arr: (number | null)[]) => arr);
  const showProviderLines = !focusedTargetIds.length && groupBy === "isp" && Boolean(series?.ispLines.length);
  const source = showProviderLines ? series?.ispLines : series?.lines;
  const hasRetrans = source?.some((line) =>
    (!focusedTargetIds.length || focusedTargetIds.includes(line.targetId)) &&
    line.retransPct?.some((v) => v != null));
  const metric = requestedMetric === "retrans" && !hasRetrans ? "latency" : requestedMetric;
  const retransByTarget = useMemo(() => {
    const samples = new Map<string, number | null>();
    if (metric === "retrans" && series && scopedAxis) {
      for (const line of series.lines) {
        if (line.retransPct) samples.set(line.targetId, latestSample(scopedAxis.project(line.retransPct)));
      }
    }
    return samples;
  }, [metric, series, scopedAxis]);
  const metricLabel = metric === "loss" ? "丢包" : metric === "retrans" ? "首包重传" : "延迟";
  const targetLine = (line: NonNullable<typeof series>["lines"][number]) => ({
    id: `target:${line.targetId}`,
    label: targetNameById[line.targetId] || line.targetId,
    group: targets.find((target) => target.id === line.targetId)?.group,
    latency: node.readings[line.targetId]?.latencyMs,
    loss: node.readings[line.targetId]?.lossPct,
    data: projectData(metric === "retrans" ? line.retransPct ?? [] : metric === "loss" ? line.lossPct : line.latencyMs),
  });
  const rawCurves = !series ? [] : focusedTargetIds.length
    ? focusedTargetIds.flatMap((id) => {
        const line = series.lines.find((entry) => entry.targetId === id);
        return line ? [targetLine(line)] : [];
      })
    : showProviderLines
      ? series.ispLines.map((line) => ({
          ...targetLine(line), id: `isp:${line.isp}`, label: line.isp,
          latency: latestSample(projectData(line.latencyMs)),
          loss: latestSample(projectData(line.lossPct)),
        }))
      : series.lines.map(targetLine);
  const valid = rawCurves.filter((c) => c.data.some((v) => typeof v === "number" && Number.isFinite(v)));
  const measured = focusedTargetIds.length ? valid : defaultCurves(valid, curveSettings);
  const focusedColorMap = useSeriesPalette(node.sid,
    focusedTargetIds.length ? focusedTargetIds.map((id) => `target:${id}`) : measured.map((line) => line.id));
  const chartCurves = measured.map((line) => ({ ...line, color: focusedColorMap.get(line.id)! }));

  return (
    <div className="aura-nq-expand">
      <div className="aura-nq-expand-bar">
        <span className="tone-muted" style={{ fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span>最多可选 6 条线路对比</span>
          {scopeNote && <span className="tone-gold">· {scopeNote}</span>}
          <ChartPendingStatus pending={pending && series != null} />
        </span>
        <SlidingPillGroup activeKey={metric}>
          <button
            type="button"
            className={`aura-pill-btn ${metric === "latency" ? "is-active" : ""}`}
            aria-pressed={metric === "latency"}
            onClick={() => setMetric("latency")}
          >
            延迟
          </button>
          <button
            type="button"
            className={`aura-pill-btn ${metric === "loss" ? "is-active" : ""}`}
            aria-pressed={metric === "loss"}
            onClick={() => setMetric("loss")}
          >
            丢包
          </button>
          {hasRetrans && (
            <button type="button" className={`aura-pill-btn ${metric === "retrans" ? "is-active" : ""}`}
              aria-pressed={metric === "retrans"} onClick={() => setMetric("retrans")}>
              首包重传
            </button>
          )}
        </SlidingPillGroup>
      </div>
      {nodeTargets.length > 0 && (
        <div ref={chipsRef} className="aura-nq-expand-targets">
          <button
            type="button"
            data-nq-chip="__reset__"
            aria-pressed={focusedTargetIds.length === 0}
            className={`aura-nq-target-chip ${focusedTargetIds.length === 0 ? "is-active" : "is-reset"}`}
            onClick={() => setFocusedTargetIds([])}
          >
            <span>全部线路 ({nodeTargets.length})</span>
          </button>
          {nodeTargets.map(({ target, reading }) => {
            const active = focusedTargetIds.includes(target.id);
            const dotColor = focusedColorMap.get(`target:${target.id}`);
            const lossTone = `tone-${severityToTone(reading.lossSeverity)}`;
            const atLimit = !active && focusedTargetIds.length >= 6;
            return (
              <button
                key={target.id}
                type="button"
                data-nq-chip={target.id}
                className={`aura-nq-target-chip ${active ? "is-active" : ""}`}
                disabled={atLimit}
                aria-pressed={active}
                onClick={() => toggleFocusTarget(target.id)}
                title={
                  atLimit
                    ? "最多同时对比 6 条线路"
                    : active
                      ? "点击取消对比该线路"
                      : "点击加入多线路对比"
                }
              >
                <span
                  className={`aura-nq-target-dot ${active ? "is-active" : ""}`}
                  style={active && dotColor ? { color: dotColor } : undefined}
                  aria-hidden="true"
                />
                <span className="aura-nq-target-name">{target.name}</span>
                <TargetChipReadout
                  metric={metric}
                  retrans={retransByTarget.get(target.id)}
                  latency={reading.latencyMs}
                  loss={reading.lossPct}
                  latencyTone={`tone-${severityToTone(reading.latencySeverity)}`}
                  lossTone={lossTone}
                />
              </button>
            );
          })}
        </div>
      )}
      <ResourceNotice resource={res} />
      <FluidHeightBox
        pending={pending && !series}
        placeholderHeight={180}
        morphKey={
          series
            ? `ready:${scopedAxis?.modeKey ?? "all"}:${metric}:${focusedTargetIds.join(",")}:${chartCurves.length}`
            : res.phase === "loading"
              ? "loading"
              : "empty"
        }
      >
        {!series ? (
          <div className="tone-muted">
            {res.availability !== "ok" ? fm.availability(res.availability).text
              : res.error ? fm.error(res.error).text : "暂无历史曲线数据"}
          </div>
        ) : (
          <InteractiveChart
            selectionKey={`${node.sid}:${series.range}:${scopedAxis?.modeKey ?? "all"}:${metric}:${showProviderLines ? "isp" : "targets"}`}
            tooltipLimit={curveSettings.tooltipLimit}
            selectedSeriesIds={focusedTargetIds}
            emptyState={<div className="aura-net-empty tone-muted">
              {isPeakMode
                ? `当前 ${range} 窗口与晚高峰 (${peakHours[0]}:00–${peakHours[1]}:00) 无重叠${metricLabel}曲线样本`
                : isSlotMode
                  ? `所选回看时段暂无${metricLabel}曲线样本`
                  : `当前范围暂无${metricLabel}曲线样本`}
            </div>}
            revealOnMount
            series={chartCurves}
            timestamps={scopedAxis?.timestamps ?? series.t}
            viewWidth={760}
            height={126}
            minScale={metric === "latency" ? 50 : 5}
            peakLabel={metric === "latency" ? "峰值" : `峰值${metricLabel}`}
            formatVal={(v) => (metric === "latency" ? fm.latency(v).text : metric === "loss" ? fm.loss(v).text : fm.percent(v).text)}
            yExponent={metric === "latency" ? 0.6 : 0.65}
            compact
          />
        )}
      </FluidHeightBox>
    </div>
  );
}

function CompareDrawer({
  sids,
  colors,
  range,
  endAt,
  snapshotNodes,
  snapshotTargets,
  windowLabel,
  onClear,
}: {
  sids: string[];
  colors: Map<string, string>;
  range: NetworkQualityRange;
  endAt: number;
  snapshotNodes?: NetworkQualityNode[] | null;
  snapshotTargets?: NetworkTarget[];
  windowLabel?: string;
  onClear: () => void;
}) {
  const ds = getDs();
  const fm = ds.format;
  const useSnapshot = Boolean(snapshotNodes);
  const store = useMemo(
    () => (useSnapshot ? null : ds.networkQuality.compare(sids, range, endAt)),
    [ds, sids, range, endAt, useSnapshot],
  );
  const res = useResource(store);
  const result = !useSnapshot && res.availability === "ok" ? res.data : null;
  const pending = !useSnapshot && res.availability === "ok" && res.phase === "loading" && !res.error && !result;
  const resultPacket = useMemo(
    () => (result ? { data: result, range } : null),
    [result, range],
  );
  const committedPacket = useDisplayedWindow("compare", resultPacket, pending);
  const cmp = committedPacket?.data ?? null;
  const committedRange = committedPacket?.range ?? range;
  const message = !useSnapshot
    ? res.availability !== "ok"
      ? fm.availability(res.availability).text
      : res.error && !cmp
        ? fm.error(res.error).text
        : null
    : null;
  const cmpGridRef = useRef<HTMLDivElement | null>(null);

  const snapshotComparison = useMemo(() => {
    if (!useSnapshot || !snapshotNodes) return null;
    const picked = sids
      .map((sid) => snapshotNodes.find((n) => n.sid === sid))
      .filter((n): n is NetworkQualityNode => n != null);
    if (picked.length < 2) return { commonTargets: [] as NetworkTarget[], nodes: [] as { node: NetworkQualityNode; wins: number }[] };
    const commonTargets = (snapshotTargets ?? []).filter((t) =>
      picked.every((n) => n.readings[t.id] != null),
    );
    const winsBySid = new Map<string, number>(picked.map((n) => [n.sid, 0]));
    for (const t of commonTargets) {
      let bestLat = Infinity;
      let bestLoss = Infinity;
      for (const n of picked) {
        const r = n.readings[t.id];
        if (!r || r.latencyMs == null || !Number.isFinite(r.latencyMs)) continue;
        const loss = r.lossPct ?? Infinity;
        if (r.latencyMs < bestLat || (r.latencyMs === bestLat && loss < bestLoss)) {
          bestLat = r.latencyMs;
          bestLoss = loss;
        }
      }
      if (!Number.isFinite(bestLat)) continue;
      for (const n of picked) {
        const r = n.readings[t.id];
        if (!r || r.latencyMs !== bestLat) continue;
        const loss = r.lossPct ?? Infinity;
        if (loss === bestLoss) {
          winsBySid.set(n.sid, (winsBySid.get(n.sid) ?? 0) + 1);
        }
      }
    }
    return {
      commonTargets,
      nodes: picked.map((node) => ({ node, wins: winsBySid.get(node.sid) ?? 0 })),
    };
  }, [useSnapshot, snapshotNodes, snapshotTargets, sids]);

  // The SDK may reorder results when wins change. Keep each chosen node in its selection slot.
  const commonTargets = useSnapshot
    ? (snapshotComparison?.commonTargets ?? [])
    : (cmp?.commonTargets ?? []);
  const nodes = useSnapshot
    ? (snapshotComparison?.nodes ?? [])
    : sids
        .map((sid) => cmp?.nodes.find((entry) => entry.node.sid === sid))
        .filter((entry) => entry != null);
  const nodeOrder = nodes.map((entry) => entry.node.sid).join(",");
  const hasReadings = Boolean(commonTargets.length && nodes.length);
  const hasComparableSamples = useMemo(
    () =>
      commonTargets.some((t) =>
        nodes.some((entry) => {
          const lat = entry.node.readings[t.id]?.latencyMs;
          return typeof lat === "number" && Number.isFinite(lat);
        }),
      ),
    [commonTargets, nodes],
  );
  const resolvedWindowLabel = windowLabel ? (
    windowLabel.split(/(\([^)]+\))/).map((part, idx) =>
      part.startsWith("(") ? <span key={idx} className="cw-nowrap">{part}</span> : part,
    )
  ) : cmp ? (
    <>
      <span className="cw-nowrap">{committedRange} 窗口</span>
      {" · "}
      <span className="cw-nowrap">{fm.dateTimeRange(cmp.startAt, cmp.endAt).text}</span>
    </>
  ) : (
    <span className="cw-nowrap">{range} 窗口</span>
  );

  useFlipGrid(
    cmpGridRef,
    nodeOrder,
    {
      dataAttr: "cmp-sid",
      moveDuration: 340,
      enterDuration: 300,
      staggerMs: 28,
      enterScale: 0.96,
      enterY: 8,
    },
  );

  return (
    <section className="aura-panel aura-nq-cmp" aria-label="多节点延迟对比">
      <div className="aura-panel-head">
        <div className="aura-panel-title">
          <GitCompare size={15} className="tone-gold" />
          <span>
            多节点共同线路对比 <span className="cw-nowrap">({sids.length} 台)</span>
          </span>
          <span className="aura-panel-sub">
            {resolvedWindowLabel}
            {pending && hasReadings ? ` · 正在更新 ${range}…` : ""}
          </span>
        </div>
        <button type="button" className="aura-pill-btn" onClick={onClear}>
          <X size={13} />
          <span>退出对比</span>
        </button>
      </div>

      {!useSnapshot && <ResourceNotice resource={res} />}
      <FluidHeightBox
        morphKey={`${useSnapshot ? windowLabel ?? "snap" : committedRange}:${nodeOrder}:${commonTargets.length}`}
        pending={pending && !hasReadings}
        placeholderHeight={110}
      >
        {message ? (
          <div className="tone-muted">{message}</div>
        ) : !hasReadings ? (
          <div className="tone-muted" style={{ fontSize: 12.5 }}>
            所选节点之间暂无共同探测线路可供横向对比
          </div>
        ) : (
          <div ref={cmpGridRef} className="aura-nq-cmp-grid" aria-busy={pending} inert={pending}>
            {nodes.map((entry) => (
              <div key={entry.node.sid} data-cmp-sid={entry.node.sid} className="aura-kv-item">
                <div className="aura-nq-cmp-head">
                  <span
                    className="aura-nq-cmp-dot"
                    style={{ background: colors.get(entry.node.sid) }}
                  />
                  <strong className="aura-nq-node-name">{entry.node.name}</strong>
                  {hasComparableSamples ? (
                    <span className="tone-gold" style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>
                      胜出 {entry.wins}
                    </span>
                  ) : (
                    <span className="tone-muted" style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>
                      暂无采样
                    </span>
                  )}
                </div>
                <div className="aura-nq-cmp-targets">
                  {commonTargets.map((t) => {
                    const r = entry.node.readings[t.id];
                    return (
                      <div key={t.id} className="aura-nq-cmp-row">
                        <span className="tone-muted">{t.name}</span>
                        <MetricValue
                          value={r?.latencyMs}
                          format={(v) => fm.latency(Math.max(0, v)).text}
                          className={`tone-${severityToTone(r?.latencySeverity)}`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
        {pending && hasReadings && (
          <span role="status" className="cw-fluid-pending">正在更新 {range} 对比 · 暂显示 {committedRange} 读数</span>
        )}
      </FluidHeightBox>
    </section>
  );
}

function TargetRankDrawer({
  targetId,
  targetName,
  range,
  endAt,
  snapshotNodes,
  windowLabel,
  onClose,
}: {
  targetId: string;
  targetName: string;
  range: NetworkQualityRange;
  endAt: number;
  snapshotNodes?: NetworkQualityNode[] | null;
  windowLabel?: string;
  onClose: () => void;
}) {
  const ds = getDs();
  const fm = ds.format;
  const useSnapshot = Boolean(snapshotNodes);
  const store = useMemo(
    () => (useSnapshot ? null : ds.networkQuality.target(targetId, range, endAt)),
    [ds, targetId, range, endAt, useSnapshot],
  );
  const res = useResource(store);
  const result = !useSnapshot && res.availability === "ok" ? res.data : null;
  const pending = !useSnapshot && res.availability === "ok" && res.phase === "loading" && !res.error && !result;
  const resultPacket = useMemo(
    () => (result ? { data: result, range } : null),
    [result, range],
  );
  const committedPacket = useDisplayedWindow(`target:${targetId}`, resultPacket, pending);
  const targetVal = committedPacket?.data ?? null;
  const committedRange = committedPacket?.range ?? range;
  const message = !useSnapshot
    ? res.availability !== "ok"
      ? fm.availability(res.availability).text
      : res.error && !targetVal
        ? fm.error(res.error).text
        : null
    : null;

  const nodes = useMemo(() => {
    const raw = useSnapshot
      ? (snapshotNodes ?? [])
          .filter((n) => n.readings[targetId] != null)
          .map((n) => ({ sid: n.sid, name: n.name, reading: n.readings[targetId] }))
      : (targetVal?.nodes ?? []);
    const valid = raw.filter(
      (entry) =>
        entry.reading.state !== "no-data" &&
        (entry.reading.latencyMs != null || entry.reading.lossPct != null),
    );
    return [...valid].sort((a, b) => {
      const la = a.reading.latencyMs;
      const lb = b.reading.latencyMs;
      if (la == null && lb == null) {
        const pa = a.reading.lossPct;
        const pb = b.reading.lossPct;
        if (pa == null && pb == null) return 0;
        if (pa == null) return 1;
        if (pb == null) return -1;
        return pa - pb;
      }
      if (la == null) return 1;
      if (lb == null) return -1;
      if (la !== lb) return la - lb;
      const pa = a.reading.lossPct ?? Infinity;
      const pb = b.reading.lossPct ?? Infinity;
      return pa - pb;
    });
  }, [useSnapshot, snapshotNodes, targetId, targetVal?.nodes]);

  const medianLatency = useMemo(() => {
    if (!useSnapshot) return targetVal?.median.latencyMs ?? null;
    return medianOf(
      nodes
        .map((n) => n.reading.latencyMs)
        .filter((v): v is number => typeof v === "number" && Number.isFinite(v)),
    );
  }, [useSnapshot, targetVal?.median.latencyMs, nodes]);

  const medianLoss = useMemo(() => {
    if (!useSnapshot) return targetVal?.median.lossPct ?? null;
    return medianOf(
      nodes
        .map((n) => n.reading.lossPct)
        .filter((v): v is number => typeof v === "number" && Number.isFinite(v)),
    );
  }, [useSnapshot, targetVal?.median.lossPct, nodes]);

  const resolvedWindowLabel =
    windowLabel ??
    (targetVal
      ? `${committedRange} 窗口 · ${fm.dateTimeRange(targetVal.startAt, targetVal.endAt).text}`
      : `${range} 窗口`);

  const maxLatency = useMemo(() => {
    let peak = 1;
    for (const item of nodes) {
      if (item.reading.latencyMs != null && item.reading.latencyMs > peak) {
        peak = item.reading.latencyMs;
      }
    }
    return peak;
  }, [nodes]);

  const rankListRef = useRef<HTMLDivElement | null>(null);
  const rankOrderKey = nodes.map((n) => n.sid).join(",");
  useFlipGrid(rankListRef, rankOrderKey, {
    dataAttr: "rank-sid",
    resetKey: targetId,
    moveDuration: 380,
    enterDuration: 340,
    staggerMs: 24,
    maxStaggerItems: 10,
    enterScale: 0.985,
    enterY: 8,
  });

  return (
    <section className="aura-panel aura-nq-rank" aria-label={`${targetName} 跨节点延迟排名`}>
      <div className="aura-panel-head">
        <div className="aura-panel-title">
          <Trophy size={14} className="tone-gold" />
          <span>跨节点延迟排名 · {targetVal?.target.name || targetName}</span>
          <span className="aura-panel-sub">
            {resolvedWindowLabel}
            {medianLatency != null ? ` · 中位 ${fm.latency(medianLatency).text}` : ""}
            {medianLoss != null ? ` · 丢包 ${fm.loss(medianLoss).text}` : ""}
            {pending && nodes.length > 0 ? ` · 正在更新 ${range}…` : ""}
          </span>
        </div>
        <button type="button" className="aura-pill-btn" onClick={onClose}>
          <X size={13} />
          <span>关闭排名</span>
        </button>
      </div>

      {!useSnapshot && <ResourceNotice resource={res} />}
      <FluidHeightBox
        morphKey={`${targetId}:${useSnapshot ? windowLabel ?? "snap" : committedRange}:${nodes.length}`}
        pending={pending && !nodes.length}
        placeholderHeight={120}
      >
        {message ? (
          <div className="tone-muted">{message}</div>
        ) : nodes.length === 0 ? (
          <div className="tone-muted" style={{ fontSize: 12.5 }}>
            当前时间范围内暂无该探测点的节点排名数据
          </div>
        ) : (
          <div key={targetId} ref={rankListRef} className="aura-nq-rank-list" aria-busy={pending}>
            {nodes.map((entry, idx) => {
              const lat = entry.reading.latencyMs;
              const loss = entry.reading.lossPct;
              const barPct = lat != null ? Math.max(4, Math.min(100, (lat / maxLatency) * 100)) : 0;
              const latTone = severityToTone(entry.reading.latencySeverity);
              return (
                <button
                  key={entry.sid}
                  type="button"
                  data-rank-sid={entry.sid}
                  style={{ "--row-i": Math.min(idx, 10) } as CSSProperties}
                  className="aura-nq-rank-row"
                  onClick={() => ds.router.navigate(ds.router.href("node", { sid: entry.sid, tab: "network-quality", query: { target: targetId, range: committedRange } }))}
                  title={`${entry.name} · 点击查看网络质量详情`}
                >
                  <span className={`aura-nq-rank-pos ${idx === 0 && lat != null ? "is-top" : ""}`}>#{idx + 1}</span>
                  <span className="aura-nq-rank-name">{entry.name}</span>
                  <span className="aura-nq-rank-track" aria-hidden="true">
                    <span
                      className={`aura-nq-rank-fill is-${latTone}`}
                      style={{ transform: `scaleX(${(barPct / 100).toFixed(4)})` }}
                    />
                  </span>
                  <span className="aura-nq-rank-metrics">
                    <span className={`aura-nq-rank-val tone-${latTone}`}>
                      {lat != null ? fm.latency(Math.max(0, lat)).text : "—"}
                    </span>
                    <span className={`aura-nq-rank-loss tone-${loss != null && loss > 0 ? severityToTone(entry.reading.lossSeverity) : "muted"}`}>
                      {loss != null ? fm.loss(Math.max(0, loss)).text : "—"}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </FluidHeightBox>
    </section>
  );
}

export function NetworkQualityPage({ query, revealMode = "off" }: { query?: RouteParams["query"]; revealMode?: PageRevealMode }) {
  const ds = getDs();
  const { available, denied } = useStore(ds.networkQuality.ranges);
  const range = available.find((r) => r === query?.range)
    ?? (available.includes("24h") ? "24h" : available[0]);
  if (!range) {
    const gate = denied.find((item) => item.range === query?.range) ?? denied[0];
    return (
      <main className="aura-main">
        <section className="aura-page-head">
          <h1 className="aura-page-title"><Network size={20} />网络质量延迟矩阵</h1>
          <div className="aura-empty" role="status">
            {gate ? ds.format.availability(gate.availability).text : "暂无可用的网络质量时段"}
          </div>
        </section>
      </main>
    );
  }
  return <NetworkQualityBoard range={range} availRanges={available} revealMode={revealMode} />;
}

const FleetHealthStrip = memo(function FleetHealthStrip({
  fleetTrend,
  rangeKey,
  selectionKey,
  selectedIndex,
  busy = false,
  onToggleSlot,
}: {
  fleetTrend: NetworkQualityBoard["fleetTrend"];
  rangeKey?: NetworkQualityRange;
  selectionKey: string;
  selectedIndex: number | null;
  busy?: boolean;
  onToggleSlot: (idx: number) => void;
}) {
  const fm = getDs().format;
  const wrapRef = useRef<HTMLDivElement>(null);
  const pointer = useChartPointer(fleetTrend.length, "bucket", selectionKey);
  const hoveredIdx = pointer.selected;
  const barsRef = pointer.ref;
  const tipBelow = useBarTipBelow(wrapRef, hoveredIdx != null);

  // Smooth ghost crossfade + left-to-right radar wave when switching time windows (keeps interactive DOM & focus stable).
  const prevStripRef = useRef<{ key?: NetworkQualityRange; bars: NetworkQualityBoard["fleetTrend"] } | null>(null);
  const [ghostState, setGhostState] = useState<{ bars: NetworkQualityBoard["fleetTrend"]; seq: number } | null>(null);
  const ghostTimerRef = useRef<number | null>(null);
  const barAnimsRef = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    const prev = prevStripRef.current;
    prevStripRef.current = { key: rangeKey, bars: fleetTrend };
    if (
      !prev ||
      !rangeKey ||
      prev.key === rangeKey ||
      !prev.bars.length ||
      !fleetTrend.length ||
      reduceMotion()
    ) {
      return;
    }
    setGhostState((cur) => ({ bars: prev.bars, seq: (cur?.seq ?? 0) + 1 }));
    for (const a of barAnimsRef.current) a.cancel();
    barAnimsRef.current = [];
    const container = barsRef.current;
    if (container) {
      const items = Array.from(container.children) as HTMLElement[];
      const stepMs = Math.min(11, Math.round(220 / Math.max(1, items.length)));
      items.forEach((bar, idx) => {
        barAnimsRef.current.push(
          bar.animate(
            [
              { opacity: 0.24, transform: "scaleY(0.62) translate3d(0, 1.5px, 0)", transformOrigin: "center bottom" },
              { opacity: 1, transform: "scaleY(1) translate3d(0, 0, 0)", transformOrigin: "center bottom" },
            ],
            {
              duration: 300,
              delay: idx * stepMs,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              fill: "backwards",
            },
          ),
        );
      });
    }
    if (ghostTimerRef.current != null) window.clearTimeout(ghostTimerRef.current);
    ghostTimerRef.current = window.setTimeout(() => {
      ghostTimerRef.current = null;
      setGhostState(null);
    }, 400);
  }, [rangeKey, fleetTrend, barsRef]);

  useEffect(() => {
    return () => {
      if (ghostTimerRef.current != null) window.clearTimeout(ghostTimerRef.current);
      for (const a of barAnimsRef.current) a.cancel();
      barAnimsRef.current = [];
    };
  }, []);

  return (
    <div ref={wrapRef} className="aura-nq-fleet-bars-wrap">
      {ghostState && (
        <div
          key={`fleet-ghost-${ghostState.seq}`}
          className="aura-nq-fleet-bars aura-nq-fleet-bars-ghost"
          aria-hidden="true"
        >
          {ghostState.bars.map((b, idx) => {
            const cls =
              b.state === "ok"
                ? "is-good"
                : b.state === "latency-spike" || b.state === "loss-warning"
                  ? "is-warn"
                  : b.state === "loss-critical"
                    ? "is-bad"
                    : "";
            return <span key={idx} className={`aura-nq-fleet-bar ${cls}`} />;
          })}
        </div>
      )}
      <div
        id="aura-nq-fleet-bars"
        ref={barsRef}
        className={`aura-nq-fleet-bars ${busy ? "is-busy" : ""}`}
        data-chart-hover-guard="true"
        role="group"
        aria-busy={busy}
        aria-disabled={busy}
        aria-label="全网健康走势，点击任意时段可回看历史延迟矩阵，可用左右方向键切换"
        aria-describedby={hoveredIdx != null ? "aura-fleet-tip" : undefined}
        style={{ touchAction: "pan-y pinch-zoom" }}
        {...pointer.handlers}
        onKeyDown={(event) => {
          pointer.handlers.onKeyDown(event);
          if ((event.key === "Enter" || event.key === " ") && hoveredIdx != null) {
            event.preventDefault();
            if (!busy) onToggleSlot(hoveredIdx);
          }
        }}
        onClick={(event) => {
          if (busy) return;
          const el = barsRef.current;
          if (!el || !fleetTrend.length) return;
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0) return;
          const ratio = Math.max(0, Math.min(0.9999, (event.clientX - rect.left) / rect.width));
          onToggleSlot(Math.floor(ratio * fleetTrend.length));
        }}
      >
        {fleetTrend.map((b, idx) => {
          const cls =
            b.state === "ok"
              ? "is-good"
              : b.state === "latency-spike" || b.state === "loss-warning"
                ? "is-warn"
                : b.state === "loss-critical"
                  ? "is-bad"
                  : "";
          const isSelected = selectedIndex === idx;
          return (
            <span
              key={idx}
              className={`aura-nq-fleet-bar is-clickable ${cls} ${hoveredIdx === idx ? "is-hovered" : ""} ${isSelected ? "is-selected" : ""}`}
            />
          );
        })}
      </div>
      {hoveredIdx != null && fleetTrend[hoveredIdx] && (() => {
        const b = fleetTrend[hoveredIdx];
        const pct = ((hoveredIdx + 0.5) / fleetTrend.length) * 100;
        return (
          <div
            id="aura-fleet-tip"
            role="status"
            className={`cw-bar-tip ${tipBelow ? "is-below" : ""}`}
            style={{ "--bucket-position": `${pct}%` } as CSSProperties}
          >
            <span className="tone-muted aura-nq-fleet-tip-time">{fm.dateTimeRange(b.startAt, b.endAt).text}</span>
            <span className={b.state === "no-data" ? "tone-muted" : undefined}>{fleetStateLabels[b.state]}</span>
            {b.state !== "no-data" && (
              <>
                {b.baselineMs != null && <span className="tone-gold">基线 {fm.latency(b.baselineMs).text}</span>}
                {b.lossCount > 0 && <span>丢包节点 {b.lossCount}</span>}
                {b.spikeCount > 0 && <span>突增节点 {b.spikeCount}</span>}
              </>
            )}
          </div>
        );
      })()}
    </div>
  );
});

function NetworkQualityBoard({ range, availRanges, revealMode }: {
  range: NetworkQualityRange;
  availRanges: NetworkQualityRange[];
  revealMode: PageRevealMode;
}) {
  const ds = getDs();
  const fm = ds.format;
  const coldClass = usePageReveal(true, revealMode, revealMode === "cold" ? 1800 : 1050);
  const configRes = useResource(ds.configuration);
  const curveSettings = (configRes.data ?? ds.config).networkQuality;
  const { defaultNodeScope } = curveSettings;
  const [groupBy, setGroupBy] = useState<"isp" | "target">("isp");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");
  const [search, setSearch] = useState("");
  const [issuesOnly, setIssuesOnly] = useState(false);
  const [peakMode, setPeakMode] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<{ range: NetworkQualityRange; index: number; endAt: number } | null>(null);
  const [sortCol, setSortCol] = useState<NetworkQualityQuery["sort"]>(undefined);
  const [subSort, setSubSort] = useState<{ targetId: string; dir: "asc" | "desc" } | null>(null);
  const [expandedSid, setExpandedSid] = useState<string | null>(null);
  const [expandedIspIds, setExpandedIspIds] = useState<string[]>([]);
  const [compareMode, setCompareMode] = useState(false);
  const [compareSids, setCompareSids] = useState<string[]>([]);
  const [rankedTarget, setRankedTarget] = useState<{ id: string; name: string } | null>(null);
  const compareColors = useSeriesPalette("compare", compareSids);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const matrixRef = useRef<HTMLDivElement | null>(null);
  const columnAnimations = useRef(new Map<HTMLElement, Animation>());
  const prevColLeftRef = useRef<Map<string, number>>(new Map());
  const knownGroupsRef = useRef(new Map<string, string>());
  const knownGroupSidsRef = useRef(new Map<string, Set<string>>());
  const snapshotCacheRef = useRef<{ key: string; map: Map<string, NetworkQualityNode> }>({
    key: "",
    map: new Map(),
  });
  const lastCompareRef = useRef<{
    sids: string[]; colors: Map<string, string>; range: NetworkQualityRange; endAt: number;
  } | null>(null);
  const lastRankRef = useRef<{
    id: string; name: string; range: NetworkQualityRange; endAt: number;
  } | null>(null);
  const lastSlotRef = useRef<{ index: number; endAt: number; startAt: number; bucketEndAt: number; total: number } | null>(null);

  useEffect(() => {
    setSelectedSlot(null);
  }, [range]);

  const activeSlot = selectedSlot && selectedSlot.range === range ? selectedSlot : null;
  const selectedGroupSids = useMemo(() => {
    if (!selectedGroupId) return undefined;
    const set = knownGroupSidsRef.current.get(selectedGroupId);
    return set && set.size > 0 ? Array.from(set) : undefined;
  }, [selectedGroupId]);

  const options = useMemo<NetworkQualityQuery>(
    () => ({
      groupBy,
      status: defaultNodeScope,
      sids: selectedGroupSids,
      search: search.trim() || undefined,
      issuesOnly,
      mode: activeSlot
        ? { kind: "slot", index: activeSlot.index, endAt: activeSlot.endAt }
        : peakMode
          ? { kind: "peak" }
          : { kind: "all" },
      sort: sortCol,
    }),
    [groupBy, defaultNodeScope, selectedGroupSids, search, issuesOnly, activeSlot, peakMode, sortCol],
  );
  const queryStore = useMemo(() => ds.networkQuality.query(range, options), [ds, range, options]);
  const res = useResource(queryStore);
  // When comparing nodes or viewing target ranking in peak/slot mode while group/search/issuesOnly filters the matrix,
  // also read the unfiltered snapshot window so drawer cards & rankings stay complete across range/mode switches.
  const needUnfilteredSnapshot =
    ((compareMode && compareSids.length >= 2) || Boolean(rankedTarget)) &&
    (Boolean(selectedGroupId) || Boolean(search.trim()) || issuesOnly) &&
    (options.mode?.kind === "peak" || options.mode?.kind === "slot");
  const unfilteredSnapshotStore = useMemo(
    () =>
      needUnfilteredSnapshot
        ? ds.networkQuality.query(range, {
            groupBy: "isp",
            status: defaultNodeScope,
            mode: options.mode,
          })
        : null,
    [ds, needUnfilteredSnapshot, range, defaultNodeScope, options.mode],
  );
  const unfilteredSnapshotRes = useResource(unfilteredSnapshotStore);
  const result =
    res.availability === "ok" &&
    res.data?.range === range &&
    sameReadMode(res.data.mode, options.mode)
      ? res.data
      : null;
  const pending = res.availability === "ok" && res.phase === "loading" && !res.error && !result;
  const lastResult = useRef<{
    options: NetworkQualityQuery; board: NetworkQualityQueryValue;
    expandedIspIds: string[]; subSort: typeof subSort;
  } | null>(null);
  const last = lastResult.current;
  const retained = pending && last && availRanges.includes(last.board.range) ? last : null;
  const data = result ?? retained?.board;
  const displayedGroup = retained?.options.groupBy ?? groupBy;
  const displayedSort = retained ? retained.options.sort : sortCol;
  const displayedSubSort = retained ? retained.subSort : subSort;
  const overallSortActive = !displayedSubSort && displayedSort?.by === "latency" && !displayedSort.id;
  const jitterSortActive = !displayedSubSort && displayedSort?.by === "jitter" && !displayedSort.id;
  const displayedIspIds = retained?.expandedIspIds ?? expandedIspIds;
  useLayoutEffect(() => {
    if (result) lastResult.current = { options, board: result, expandedIspIds, subSort };
    else if (!retained) lastResult.current = null;
  }, [options, result, retained, expandedIspIds, subSort]);

  const fleetSelectionKey = `${range}:${groupBy}:${selectedGroupId}:${issuesOnly}:${search}`;

  const describeMode = (mode: NetworkQualityQuery["mode"], r: NetworkQualityRange, trend?: NetworkQualityBoard["fleetTrend"]) => {
    if (mode?.kind === "slot") {
      const b = trend?.[mode.index];
      return b ? `第 ${mode.index + 1} 段 (${fm.dateTimeRange(b.startAt, b.endAt).text})` : `第 ${mode.index + 1} 段`;
    }
    if (mode?.kind === "peak") return `${r} 晚高峰`;
    return `${r} 最新`;
  };
  const pendingStatusText = retained
    ? `正在加载 ${describeMode(options.mode, range, data?.fleetTrend)} · 当前显示 ${describeMode(retained.board.mode, retained.board.range, retained.board.fleetTrend)}`
    : "";
  const displayedSlotIdx = data?.mode.kind === "slot" ? data.mode.index : null;
  const displayedSlotBucket = displayedSlotIdx != null && data ? data.fleetTrend[displayedSlotIdx] ?? null : null;
  const showSlotBar = Boolean(data && activeSlot && data.range === range && data.fleetTrend[activeSlot.index]);
  if (data) {
    const reqBucket = activeSlot && data.range === range ? data.fleetTrend[activeSlot.index] ?? null : null;
    if (reqBucket && activeSlot) {
      lastSlotRef.current = {
        index: activeSlot.index,
        endAt: activeSlot.endAt,
        startAt: reqBucket.startAt,
        bucketEndAt: reqBucket.endAt,
        total: data.fleetTrend.length,
      };
    } else if (displayedSlotBucket && displayedSlotIdx != null && data.mode.kind === "slot") {
      lastSlotRef.current = {
        index: displayedSlotIdx,
        endAt: data.mode.endAt,
        startAt: displayedSlotBucket.startAt,
        bucketEndAt: displayedSlotBucket.endAt,
        total: data.fleetTrend.length,
      };
    }
  }

  const showCompareDrawer = Boolean(data && compareMode && compareSids.length >= 2);
  if (showCompareDrawer && data) {
    lastCompareRef.current = { sids: compareSids, colors: compareColors, range: data.range, endAt: data.endAt };
  }
  const showTargetDrawer = Boolean(data && rankedTarget);
  if (showTargetDrawer && data && rankedTarget) {
    lastRankRef.current = { id: rankedTarget.id, name: rankedTarget.name, range: data.range, endAt: data.endAt };
  }

  const dataEndAt = data?.endAt;
  const dataRange = data?.range;
  const fleetLen = data?.fleetTrend.length ?? 0;
  const rangeSwitching = Boolean(pending && dataRange != null && dataRange !== range);
  const toggleFleetSlot = useCallback((idx: number) => {
    if (rangeSwitching || dataRange !== range || dataEndAt == null || idx < 0 || idx >= fleetLen) return;
    setPeakMode(false);
    setSelectedSlot((prev) =>
      prev && prev.range === range && prev.index === idx
        ? null
        : { range, index: idx, endAt: prev && prev.range === range ? prev.endAt : dataEndAt },
    );
  }, [rangeSwitching, dataRange, range, dataEndAt, fleetLen]);

  const targetNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const t of data?.targets ?? []) map[t.id] = t.name;
    return map;
  }, [data?.targets]);

  const expandedIspSet = useMemo(() => new Set(displayedIspIds), [displayedIspIds]);

  const displayColumns = useMemo<DisplayColumn[]>(() => {
    const baseCols = data?.columns ?? [];
    if (displayedGroup === "target") {
      return baseCols.map((col) => ({
        kind: "target",
        id: col.id,
        name: col.name,
      }));
    }

    const out: DisplayColumn[] = [];
    for (const col of baseCols) {
      const expandable = col.targetIds.length > 1;
      const expanded = expandable && expandedIspSet.has(col.id);
      out.push({
        kind: "isp",
        id: col.id,
        name: col.name,
        targetIds: col.targetIds,
        expandable,
        expanded,
      });
      if (expanded) {
        for (const tid of col.targetIds) {
          out.push({
            kind: "target",
            id: tid,
            parentId: col.id,
            name: targetNameById[tid] || tid,
          });
        }
      }
    }
    return out;
  }, [data?.columns, displayedGroup, expandedIspSet, targetNameById]);

  const groupCatalog = useMemo(() => {
    const map = knownGroupsRef.current;
    const sidMap = knownGroupSidsRef.current;
    for (const n of data?.nodes ?? []) {
      for (const g of n.groups) {
        map.set(g.id, g.name);
        let set = sidMap.get(g.id);
        if (!set) {
          set = new Set<string>();
          sidMap.set(g.id, set);
        }
        set.add(n.sid);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ value: id, label: name }));
  }, [data?.nodes]);

  const snapshotNodesForDrawer = useMemo(() => {
    if (!data || (data.mode.kind !== "slot" && data.mode.kind !== "peak")) return null;
    const key = `${data.range}:${data.endAt}:${data.mode.kind}:${data.mode.kind === "slot" ? data.mode.index : ""}`;
    if (snapshotCacheRef.current.key !== key) {
      snapshotCacheRef.current = { key, map: new Map() };
    }
    const unfiltered =
      unfilteredSnapshotRes.availability === "ok" &&
      unfilteredSnapshotRes.data?.range === data.range &&
      sameReadMode(unfilteredSnapshotRes.data.mode, data.mode)
        ? unfilteredSnapshotRes.data
        : null;
    for (const node of unfiltered?.nodes ?? []) {
      snapshotCacheRef.current.map.set(node.sid, node);
    }
    for (const node of data.nodes) {
      snapshotCacheRef.current.map.set(node.sid, node);
    }
    return Array.from(snapshotCacheRef.current.map.values());
  }, [data, unfilteredSnapshotRes.availability, unfilteredSnapshotRes.data]);

  const sortedNodes = useMemo(() => {
    const raw = data?.nodes ?? [];
    const list = selectedGroupId
      ? raw.filter((n) => n.groups.some((g) => g.id === selectedGroupId))
      : raw;
    if (!displayedSubSort) return list;
    const copy = list.slice();
    copy.sort((a, b) => {
      const la = a.readings[displayedSubSort.targetId]?.latencyMs;
      const lb = b.readings[displayedSubSort.targetId]?.latencyMs;
      const aNull = la == null;
      const bNull = lb == null;
      if (aNull && bNull) return 0;
      if (aNull) return 1;
      if (bNull) return -1;
      return displayedSubSort.dir === "asc" ? la - lb : lb - la;
    });
    return copy;
  }, [data?.nodes, selectedGroupId, displayedSubSort]);

  const hasActiveFilter = Boolean(selectedGroupId || search.trim() || issuesOnly);
  const displayedSummary = useMemo(() => {
    if (!data) return null;
    if (!selectedGroupId) return data.summary;
    let online = 0;
    let lineCount = 0;
    let issueLineCount = 0;
    for (const n of sortedNodes) {
      if (n.online) online += 1;
      lineCount += Object.keys(n.readings).length;
      issueLineCount += n.summary.issues.length;
    }
    return {
      total: sortedNodes.length,
      online,
      lineCount,
      issueLineCount,
    };
  }, [data, selectedGroupId, sortedNodes]);

  const matrixStyle = useMemo(() => {
    const targetCount = displayColumns.filter((c) => c.kind === "target").length;
    const ispCount = displayColumns.length - targetCount;
    return {
      minWidth: `calc(var(--nq-node-width) + var(--nq-trend-width, 118px) + var(--nq-avg-col, 124px) + ${ispCount} * var(--nq-isp-col, 126px) + ${targetCount} * var(--nq-target-col, 138px) + var(--nq-jitter-col, 88px))`,
      "--nq-columns": [
        "minmax(var(--nq-node-width), 1.45fr)",
        "var(--nq-trend-width, 118px)",
        "minmax(var(--nq-avg-col, 124px), 0.9fr)",
        ...displayColumns.map((col) =>
          col.kind === "target"
            ? "minmax(var(--nq-target-col, 138px), 1fr)"
            : "minmax(var(--nq-isp-col, 126px), 1fr)",
        ),
        "var(--nq-jitter-col, 88px)",
      ].join(" "),
    } as CSSProperties;
  }, [displayColumns]);

  const toggleJitterSort = () => {
    setSubSort(null);
    setSortCol((prev) =>
      prev && prev.by === "jitter" && !prev.id
        ? { by: "jitter", dir: prev.dir === "asc" ? "desc" : "asc" }
        : { by: "jitter", dir: "asc" },
    );
  };

  const toggleSort = (col?: DisplayColumn) => {
    if (col && col.parentId) {
      setSortCol(undefined);
      setSubSort((prev) =>
        prev && prev.targetId === col.id
          ? { targetId: col.id, dir: prev.dir === "asc" ? "desc" : "asc" }
          : { targetId: col.id, dir: "asc" },
      );
      return;
    }
    setSubSort(null);
    const id = col?.id;
    setSortCol((prev) => {
      if (prev && prev.by === "latency" && prev.id === id) {
        return { by: "latency", id, dir: prev.dir === "asc" ? "desc" : "asc" };
      }
      return { by: "latency", id, dir: "asc" };
    });
  };

  const toggleIspExpand = (ispId: string) => {
    setExpandedIspIds((prev) => {
      if (prev.includes(ispId)) {
        if (subSort) {
          const group = data?.columns.find((c) => c.id === ispId);
          if (group?.targetIds.includes(subSort.targetId)) setSubSort(null);
        }
        return prev.filter((id) => id !== ispId);
      }
      return [...prev, ispId];
    });
  };

  const toggleCompareMode = () => {
    setCompareMode((prev) => {
      if (prev) setCompareSids([]);
      return !prev;
    });
  };

  const toggleCompare = (sid: string) => {
    setCompareSids((prev) => {
      if (prev.includes(sid)) return prev.filter((x) => x !== sid);
      if (prev.length >= 6) return prev;
      return [...prev, sid];
    });
  };

  const peakSupported = data?.peak?.supported ?? false;
  const rowOrderKey = sortedNodes.map((n) => n.sid).join(",");
  useFlipGrid(matrixRef, rowOrderKey, {
    dataAttr: "nq-sid",
    moveDuration: 400,
    enterDuration: 360,
    staggerMs: 24,
    maxStaggerItems: 10,
    enterScale: 1,
    enterY: 8,
    trackItemResizes: true,
  });

  const displayedRange = data?.range;
  const windowCommitKey = data
    ? `${data.range}:${data.mode.kind === "slot" ? `slot-${data.mode.index}-${data.mode.endAt}` : data.mode.kind}`
    : "";
  const prevCellTextsRef = useRef<Map<string, string>>(new Map());
  const prevCommitKeyRef = useRef<string>("");
  const cellAnimationsRef = useRef<Animation[]>([]);
  const [matrixSheenSeq, setMatrixSheenSeq] = useState(0);

  // Pure-GPU top-down data ripple on changed cells & mini-trends during window/slot switches.
  // Column entrances & shifts are owned exclusively by the horizontal FLIP effect below (no duplicate conflict).
  useLayoutEffect(() => {
    for (const anim of cellAnimationsRef.current) anim.cancel();
    cellAnimationsRef.current = [];
    const matrix = matrixRef.current;
    if (!matrix || !windowCommitKey) return;
    const isWindowSwitch = prevCommitKeyRef.current !== "" && prevCommitKeyRef.current !== windowCommitKey;
    prevCommitKeyRef.current = windowCommitKey;

    const prevTexts = prevCellTextsRef.current;
    const nextTexts = new Map<string, string>();
    const reduced = reduceMotion();
    const ease = "cubic-bezier(0.22, 1, 0.36, 1)";

    if (isWindowSwitch && !reduced) {
      setMatrixSheenSeq((s) => s + 1);
    }

    const groups = Array.from(matrix.querySelectorAll<HTMLElement>(".aura-nq-group"));
    groups.forEach((group, rowIdx) => {
      if (isWindowSwitch && !reduced && rowIdx < 14) {
        const miniBars = group.querySelector<HTMLElement>(".aura-nq-row-bars");
        if (miniBars) {
          cellAnimationsRef.current.push(
            miniBars.animate(
              [
                { opacity: 0.16, transform: "scaleY(0.55)", transformOrigin: "center bottom" },
                { opacity: 1, transform: "scaleY(1)", transformOrigin: "center bottom" },
              ],
              {
                duration: 380,
                delay: rowIdx * 24,
                easing: ease,
                fill: "backwards",
              },
            ),
          );
        }
      }

      const rowCells = Array.from(group.querySelectorAll<HTMLElement>(".aura-nq-cell[data-val-key]"));
      rowCells.forEach((cell, colIdx) => {
        const k = cell.dataset.valKey!;
        const txt = cell.textContent?.trim() ?? "";
        nextTexts.set(k, txt);
        if (isWindowSwitch && !reduced) {
          const oldTxt = prevTexts.get(k);
          if (oldTxt !== undefined && oldTxt !== txt) {
            const anim = cell.animate(
              [
                {
                  opacity: 0.18,
                  transform: "translate3d(0, 4px, 0)",
                  textShadow: "0 0 12px rgba(240, 179, 90, 0.45)",
                },
                {
                  opacity: 1,
                  transform: "translate3d(0, 0, 0)",
                  textShadow: "0 0 0 rgba(240, 179, 90, 0)",
                },
              ],
              {
                duration: 420,
                delay: Math.min(rowIdx, 12) * 24 + Math.min(colIdx, 8) * 10,
                easing: ease,
                fill: "backwards",
              },
            );
            cellAnimationsRef.current.push(anim);
          }
        }
      });
    });

    prevCellTextsRef.current = nextTexts;
    return () => {
      for (const anim of cellAnimationsRef.current) anim.cancel();
      cellAnimationsRef.current = [];
    };
  }, [windowCommitKey, rowOrderKey]);

  // Horizontal GPU FLIP when expanding/collapsing ISP sub-columns or switching groupBy mode
  const colOrderKey = displayColumns.map((c) => `${c.kind}-${c.id}`).join(",");
  useLayoutEffect(() => {
    const running = columnAnimations.current;
    return () => {
      for (const animation of running.values()) animation.cancel();
      running.clear();
    };
  }, []);

  // Re-baseline column local coordinates on viewport/container resize so expanding a column
  // after resizing or rotating never FLIP-animates from stale pre-resize coordinates.
  useEffect(() => {
    const matrix = matrixRef.current;
    if (!matrix) return;
    const scroller = matrix.parentElement;
    const syncCols = () => {
      if (columnAnimations.current.size > 0) return;
      const matrixLeft = matrix.getBoundingClientRect().left;
      const heads = Array.from(matrix.querySelectorAll<HTMLElement>(".aura-nq-head [data-col-key]"));
      const fresh = new Map<string, number>();
      for (const head of heads) {
        if (head.dataset.colKey) fresh.set(head.dataset.colKey, head.getBoundingClientRect().left - matrixLeft);
      }
      prevColLeftRef.current = fresh;
    };
    const ro = new ResizeObserver(syncCols);
    ro.observe(matrix);
    if (scroller) ro.observe(scroller);
    window.addEventListener("resize", syncCols, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", syncCols);
    };
  }, [data?.range]);

  useLayoutEffect(() => {
    const matrix = matrixRef.current;
    const running = columnAnimations.current;
    const heads = Array.from(matrix?.querySelectorAll<HTMLElement>(".aura-nq-head [data-col-key]") ?? []);
    // React has applied the new grid layout. Isolate each in-flight offset before measuring its new slot.
    const interrupted = new Map<HTMLElement, number>();
    for (const head of heads) {
      if (running.has(head)) interrupted.set(head, head.getBoundingClientRect().left);
    }
    for (const animation of running.values()) animation.cancel();
    running.clear();

    const previous = prevColLeftRef.current;
    const next = new Map<string, number>();
    prevColLeftRef.current = next;
    if (!matrix) return;

    const matrixLeft = matrix.getBoundingClientRect().left;
    const reduced = reduceMotion();
    let enterIdx = 0;
    for (const head of heads) {
      const key = head.dataset.colKey!;
      const left = head.getBoundingClientRect().left;
      const localX = left - matrixLeft;
      next.set(key, localX);
      if (!previous.size || reduced) continue;

      const oldX = previous.get(key);
      const dx = oldX === undefined ? 0 : oldX + ((interrupted.get(head) ?? left) - left) - localX;
      if (oldX !== undefined && Math.abs(dx) <= 1.5) continue;

      const entering = oldX === undefined;
      const delay = entering ? Math.min(enterIdx++, 6) * 34 : 0;
      const cells = matrix.querySelectorAll<HTMLElement>(`[data-col-key="${CSS.escape(key)}"]`);
      for (const cell of cells) {
        const animation = entering
          ? cell.animate([
              { opacity: 0, transform: "translate3d(-16px, 0, 0) scaleX(0.94)", transformOrigin: "left center" },
              { opacity: 1, transform: "translate3d(0, 0, 0) scaleX(1)", transformOrigin: "left center" },
            ], { duration: 420, delay, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" })
          : cell.animate([
              { transform: `translate3d(${dx.toFixed(1)}px, 0, 0)` },
              { transform: "translate3d(0, 0, 0)" },
            ], { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
        running.set(cell, animation);
        animation.onfinish = () => {
          if (running.get(cell) === animation) running.delete(cell);
        };
      }
    }
  }, [colOrderKey]);

  return (
    <main className={`aura-main ${coldClass}`.trim()}>
      <div className="aura-beam-shell">
        <section className="aura-page-head">
          <div className="aura-page-head-row">
            <div>
              <div className="aura-page-eyebrow aura-nq-eyebrow">
                <span aria-hidden={Boolean(pendingStatusText)}>NETWORK TELEMETRY · LATENCY MATRIX</span>
                <span role="status">{pendingStatusText}</span>
              </div>
              <h1 className="aura-page-title">
                <Network size={20} className="tone-gold" />
                <span>网络质量延迟矩阵</span>
              </h1>
            </div>

            <SlidingPillGroup activeKey={range} className="aura-pills aura-nq-range-pills">
              {availRanges.map((r) => (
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

          {/* 24-Slot Fleet Health Trend Strip (reserve height while cold-loading so content below never jumps) */}
          {res.phase === "loading" && !data ? (
            <div className="aura-nq-fleet" aria-hidden="true">
              <div className="aura-nq-fleet-meta">
                <span>全网健康走势</span>
                <span className="tone-muted">加载中…</span>
              </div>
              <div className="aura-nq-fleet-bars-wrap">
                <div className="aura-nq-fleet-bars">
                  {Array.from({ length: 24 }).map((_, idx) => (
                    <span key={idx} className="aura-nq-fleet-bar" style={{ opacity: 0.28 }} />
                  ))}
                </div>
              </div>
              <div className="aura-nq-fleet-axis">
                <span>—</span>
                <span>最新</span>
              </div>
            </div>
          ) : data?.fleetTrend && data.fleetTrend.length > 0 ? (
            <div className="aura-nq-fleet">
              <div className="aura-nq-fleet-meta">
                <span key={`fleet-cnt-${data.range}-${hasActiveFilter ? "f" : "a"}`} className="cw-val-flip">
                  {hasActiveFilter ? "当前筛选" : "全网"} {data.fleetTrend.length} 段健康走势
                </span>
                <span className="tone-muted">
                  在线 <MetricValue value={displayedSummary?.online ?? data.summary.online} format={(v) => String(Math.round(v))} />/{displayedSummary?.total ?? data.summary.total} · 适用线路{" "}
                  <MetricValue value={displayedSummary?.lineCount ?? data.summary.lineCount} format={(v) => String(Math.round(v))} />
                  {(displayedSummary?.issueLineCount ?? data.summary.issueLineCount) > 0 ? (
                    <>
                      {" · 异常 "}
                      <MetricValue value={displayedSummary?.issueLineCount ?? data.summary.issueLineCount} format={(v) => String(Math.round(v))} />
                    </>
                  ) : null}
                </span>
              </div>
              <FleetHealthStrip
                fleetTrend={data.fleetTrend}
                rangeKey={data.range}
                selectionKey={fleetSelectionKey}
                selectedIndex={activeSlot?.index ?? null}
                busy={rangeSwitching}
                onToggleSlot={toggleFleetSlot}
              />
              <div className="aura-nq-fleet-axis">
                <span key={`fleet-start-${data.range}`} className="cw-val-flip">
                  {fm.dateTime(
                    data.startAt,
                    data.range === "1h" || data.range === "6h" ? "time" : "datetime",
                  ).text}
                </span>
                <span className="aura-nq-fleet-hint">
                  {rangeSwitching ? (
                    `正在切换至 ${range}…`
                  ) : (
                    <>
                      <span>点击任意时段回看快照</span>
                      <span className="aura-nq-fleet-now" title={data.refreshSec ? `每 ${fm.duration(data.refreshSec).text} 刷新` : undefined}>
                        {data.dataAsOf ? ` · 截至 ${fm.dateTime(data.dataAsOf, "time").text}` : " · 最新"}
                      </span>
                    </>
                  )}
                </span>
              </div>
              <FluidCollapse open={showSlotBar && !rangeSwitching} unmountOnExit returnFocusId="aura-nq-fleet-bars" className="cw-collapse-zero">
                {lastSlotRef.current && (() => {
                  const snap = lastSlotRef.current;
                  const canPrev = !rangeSwitching && snap.index > 0;
                  const canNext = !rangeSwitching && snap.index < snap.total - 1;
                  const isSyncingSlot = Boolean(retained && activeSlot && displayedSlotIdx !== activeSlot.index);
                  return (
                    <div className="aura-nq-slot-bar" role="status">
                      <span className="aura-nq-slot-info">
                        <Clock size={12} className="tone-gold" />
                        <strong>{isSyncingSlot ? "正在加载时段" : "历史时段回看"}</strong>
                        <span key={`slot-span-${snap.index}-${snap.startAt}`} className="cw-val-flip">
                          {fm.dateTimeRange(snap.startAt, snap.bucketEndAt).text}
                        </span>
                        <span key={`slot-idx-${snap.index}-${snap.total}`} className="tone-muted cw-val-flip">
                          ({snap.index + 1}/{snap.total})
                        </span>
                        {isSyncingSlot && data && (
                          <span className="tone-muted">· 表格暂显 {describeMode(data.mode, data.range, data.fleetTrend)}</span>
                        )}
                      </span>
                      <span className="aura-nq-slot-actions">
                        <button
                          type="button"
                          className="aura-nq-slot-btn"
                          disabled={!canPrev}
                          aria-label="上一时段"
                          onClick={() => canPrev && setSelectedSlot({ range, index: snap.index - 1, endAt: snap.endAt })}
                        >
                          <ChevronLeft size={12} />
                        </button>
                        <button
                          type="button"
                          className="aura-nq-slot-btn"
                          disabled={!canNext}
                          aria-label="下一时段"
                          onClick={() => canNext && setSelectedSlot({ range, index: snap.index + 1, endAt: snap.endAt })}
                        >
                          <ChevronRight size={12} />
                        </button>
                        <button
                          type="button"
                          className="aura-nq-slot-exit"
                          onClick={() => setSelectedSlot(null)}
                        >
                          回到最新
                        </button>
                      </span>
                    </div>
                  );
                })()}
              </FluidCollapse>
            </div>
          ) : null}
        </section>
      </div>

      <ResourceNotice resource={res} />
      <div className="aura-toolbar">
        <div className="aura-toolbar-left aura-nq-toolbar-left">
          <SlidingPillGroup activeKey={groupBy} className="aura-pills aura-nq-group-pills">
            <button
              type="button"
              className={`aura-pill-btn ${groupBy === "isp" ? "is-active" : ""}`}
              aria-pressed={groupBy === "isp"}
              onClick={() => {
                if (groupBy === "isp") return;
                setGroupBy("isp");
                setSubSort(null);
              }}
            >
              按运营商合并
            </button>
            <button
              type="button"
              className={`aura-pill-btn ${groupBy === "target" ? "is-active" : ""}`}
              aria-pressed={groupBy === "target"}
              onClick={() => {
                if (groupBy === "target") return;
                setGroupBy("target");
                setExpandedIspIds([]);
                setSubSort(null);
              }}
            >
              按全部探测点展开
            </button>
          </SlidingPillGroup>

          <div className="aura-pills aura-nq-filter-pills">
            {(groupCatalog.length > 1 || Boolean(selectedGroupId)) && (
              <TitaniumSelect
                ariaLabel="按分组筛选节点"
                value={selectedGroupId}
                options={[{ value: "", label: "全部分组" }, ...groupCatalog]}
                onChange={setSelectedGroupId}
              />
            )}
            <button
              type="button"
              className={`aura-pill-btn ${issuesOnly ? "is-active" : ""}`}
              aria-pressed={issuesOnly}
              onClick={() => setIssuesOnly((v) => !v)}
            >
              仅看异常节点
            </button>
            {(peakSupported || peakMode) && (
              <button
                type="button"
                className={`aura-pill-btn ${peakMode ? "is-active" : ""}`}
                aria-pressed={peakMode}
                onClick={() => {
                  setSelectedSlot(null);
                  setPeakMode((v) => !v);
                }}
                title="切换北京时间 20:00–24:00 晚高峰口径"
              >
                <Moon size={12} />
                <span>晚高峰</span>
              </button>
            )}
            <button
              type="button"
              className={`aura-pill-btn ${compareMode ? "is-active" : ""}`}
              id="aura-nq-compare-toggle"
              aria-pressed={compareMode}
              onClick={toggleCompareMode}
              title="开启后勾选 2~6 台节点进行横向延迟对比"
            >
              <GitCompare size={12} />
              <span className="aura-nq-compare-label">
                <span aria-hidden={compareMode}>对比</span>
                <span aria-hidden={!compareMode}>对比 ({compareSids.length}/6)</span>
              </span>
            </button>
          </div>
        </div>

        <div className="aura-search-wrap">
          <Search size={13} className="aura-search-icon" />
          <input
            ref={searchInputRef}
            type="search"
            className="aura-search-input"
            placeholder="搜索节点或线路..."
            aria-label="搜索节点或线路"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && search) {
                e.preventDefault();
                setSearch("");
              }
            }}
          />
          {search ? (
            <button
              type="button"
              className="aura-search-clear cw-chip-pop"
              aria-label="清除搜索"
              onClick={() => {
                searchInputRef.current?.focus({ preventScroll: true });
                setSearch("");
              }}
            >
              <X size={12} />
            </button>
          ) : null}
        </div>
      </div>

      <FluidCollapse open={compareMode && compareSids.length < 2} returnFocusId="aura-nq-compare-toggle" className="cw-collapse-main">
        <div className="aura-nq-cmp-hint">
          <span>
            已勾选 <strong>{compareSids.length}/6</strong> 台节点，至少选择 2 台即可展开横向对比
          </span>
          <button type="button" className="aura-nq-cmp-cancel" onClick={toggleCompareMode}>
            退出对比
          </button>
        </div>
      </FluidCollapse>

      <FluidCollapse
        open={showCompareDrawer}
        returnFocusId="aura-nq-compare-toggle"
        unmountOnExit
        className="cw-collapse-main"
      >
        {data && lastCompareRef.current?.range === data.range && lastCompareRef.current.endAt === data.endAt ? (
          <CompareDrawer
            sids={lastCompareRef.current.sids}
            colors={lastCompareRef.current.colors}
            range={lastCompareRef.current.range}
            endAt={lastCompareRef.current.endAt}
            snapshotNodes={snapshotNodesForDrawer}
            snapshotTargets={data.targets}
            windowLabel={
              data.mode.kind === "slot" && displayedSlotBucket
                ? `回看第 ${data.mode.index + 1} 段 · ${fm.dateTimeRange(displayedSlotBucket.startAt, displayedSlotBucket.endAt).text}`
                : data.mode.kind === "peak"
                  ? `${data.range} 晚高峰 (20:00–24:00)`
                  : undefined
            }
            onClear={toggleCompareMode}
          />
        ) : null}
      </FluidCollapse>

      <FluidCollapse
        open={showTargetDrawer}
        unmountOnExit
        returnFocusId={lastRankRef.current ? `aura-nq-rank-btn-${lastRankRef.current.id}` : undefined}
        className="cw-collapse-main"
      >
        {data && lastRankRef.current ? (
          <TargetRankDrawer
            targetId={lastRankRef.current.id}
            targetName={lastRankRef.current.name}
            range={data.range}
            endAt={data.endAt}
            snapshotNodes={snapshotNodesForDrawer}
            windowLabel={
              data.mode.kind === "slot" && displayedSlotBucket
                ? `回看第 ${data.mode.index + 1} 段 · ${fm.dateTimeRange(displayedSlotBucket.startAt, displayedSlotBucket.endAt).text}`
                : data.mode.kind === "peak"
                  ? `${data.range} 晚高峰 (20:00–24:00)`
                  : undefined
            }
            onClose={() => setRankedTarget(null)}
          />
        ) : null}
      </FluidCollapse>

      <div className="aura-nq-legend-bar" aria-label="延迟与丢包色阶图例">
        <span className="aura-nq-legend-item"><span className="aura-nq-legend-dot is-good" />良好 / 正常</span>
        <span className="aura-nq-legend-item"><span className="aura-nq-legend-dot is-warn" />延迟偏高</span>
        <span className="aura-nq-legend-item"><span className="aura-nq-legend-dot is-bad" />异常或高丢包</span>
      </div>

      <FluidHeightBox
        morphKey={`${displayedRange}:${selectedGroupId}:${issuesOnly}:${search}:${sortedNodes.length}`}
        pending={pending && !retained}
        placeholderHeight={340}
      >
        {res.availability !== "ok" ? (
          <div className="aura-empty">
            {fm.availability(res.availability).text}
          </div>
        ) : res.error && !data ? (
          <div className="aura-empty">
            <div>{fm.error(res.error).text}</div>
            <button
              type="button"
              className="aura-pill-btn is-active"
              style={{ marginTop: 12 }}
              onClick={() => void res.refresh()}
            >
              <RotateCcw size={12} />
              <span>重新加载</span>
            </button>
          </div>
        ) : !data || sortedNodes.length === 0 ? (
          <div className="aura-empty cw-chip-pop">当前筛选条件下暂无网络质量数据</div>
        ) : (
          <div
            className="aura-nq-scroll"
            aria-busy={Boolean(retained)}
            inert={Boolean(retained)}
            onFocusCapture={(event) => {
              const container = event.currentTarget;
              const target = event.target instanceof HTMLElement ? event.target : null;
              if (!target || target.closest(".aura-nq-sticky")) return;
              const sticky = container.querySelector<HTMLElement>(".aura-nq-sticky");
              const stickyRight = sticky ? sticky.getBoundingClientRect().right : container.getBoundingClientRect().left;
              const rect = target.getBoundingClientRect();
              const box = container.getBoundingClientRect();
              const pad = 8;
              if (rect.left < stickyRight + pad) {
                container.scrollLeft = Math.max(0, container.scrollLeft - (stickyRight + pad - rect.left));
              } else if (rect.right > box.right - pad) {
                container.scrollLeft += rect.right - (box.right - pad);
              }
            }}
          >
            <div ref={matrixRef} className="aura-nq-matrix" style={matrixStyle}>
            {matrixSheenSeq > 0 && (
              <span key={`nq-sheen-${matrixSheenSeq}`} className="cw-panel-sheen-line" aria-hidden="true" />
            )}
            <div className="aura-nq-head">
              <div className="aura-nq-cell aura-nq-sticky">节点</div>
              <button type="button" className={`aura-nq-cell aura-nq-trend-head aura-nq-sort ${displayedSort?.by === "lastIssue" ? "is-sorted" : ""}`}
                title="按最近异常时间排序" aria-pressed={displayedSort?.by === "lastIssue"}
                onClick={() => {
                  setSubSort(null);
                  setSortCol((prev) => prev?.by === "lastIssue" ? undefined : { by: "lastIssue", dir: "desc" });
                }}>
                {displayedSort?.by === "lastIssue" ? "最近异常 ↓" : "质量走势"}
              </button>
              <button
                type="button"
                className={`aura-nq-cell aura-nq-sort ${overallSortActive ? "is-sorted" : ""}`}
                onClick={() => toggleSort(undefined)}
              >
                <span>综合延迟</span>
                <ArrowDown
                  size={11}
                  aria-hidden="true"
                  className={`tone-gold cw-sort-arrow ${overallSortActive && displayedSort?.dir === "asc" ? "is-asc" : ""}`}
                />
              </button>
              {displayColumns.map((col) => {
                const isSub = Boolean(col.parentId);
                const active = isSub
                  ? displayedSubSort?.targetId === col.id
                  : !displayedSubSort && displayedSort?.by === "latency" && displayedSort.id === col.id;
                const dir = isSub ? displayedSubSort?.dir : displayedSort?.dir;
                return (
                  <div
                    key={`${col.kind}-${col.id}`}
                    data-col-key={`${col.kind}-${col.id}`}
                    className={`aura-nq-cell aura-nq-col-head ${isSub ? "is-subcol" : ""} ${col.expanded ? "is-expanded" : ""}`}
                  >
                    <button
                      type="button"
                      className={`aura-nq-sort ${active ? "is-sorted" : ""}`}
                      onClick={() => toggleSort(col)}
                      title={col.name}
                    >
                      <span className="aura-nq-col-lbl">{col.name}</span>
                      <ArrowDown
                        size={11}
                        aria-hidden="true"
                        className={`tone-gold cw-sort-arrow ${active && dir === "asc" ? "is-asc" : ""}`}
                      />
                    </button>
                    {col.kind === "target" && (
                      <button
                        type="button"
                        id={`aura-nq-rank-btn-${col.id}`}
                        className={`aura-nq-rank-btn ${rankedTarget?.id === col.id ? "is-active" : ""}`}
                        aria-pressed={rankedTarget?.id === col.id}
                        aria-label={`查看 ${col.name} 跨节点延迟排名`}
                        title={`查看 ${col.name} 跨节点延迟排名`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setRankedTarget((prev) =>
                            prev?.id === col.id ? null : { id: col.id, name: col.name },
                          );
                        }}
                      >
                        <Trophy size={10} />
                      </button>
                    )}
                    {col.expandable && (
                      <button
                        type="button"
                        className={`aura-nq-exp-btn ${col.expanded ? "is-open" : ""}`}
                        aria-expanded={col.expanded}
                        aria-label={col.expanded ? `收起${col.name}线路` : `展开${col.name}线路`}
                        title={
                          col.expanded
                            ? `收起${col.name}下属 ${col.targetIds?.length ?? 0} 条线路`
                            : `展开${col.name}下属 ${col.targetIds?.length ?? 0} 条线路`
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleIspExpand(col.id);
                        }}
                      >
                        <ChevronRight size={11} />
                      </button>
                    )}
                  </div>
                );
              })}
              <button
                type="button"
                className={`aura-nq-cell aura-nq-sort aura-nq-jitter-head ${jitterSortActive ? "is-sorted" : ""}`}
                onClick={toggleJitterSort}
              >
                <span>抖动</span>
                <ArrowDown
                  size={11}
                  aria-hidden="true"
                  className={`tone-gold cw-sort-arrow ${jitterSortActive && displayedSort?.dir === "asc" ? "is-asc" : ""}`}
                />
              </button>
            </div>

            {sortedNodes.map((node, rowIdx) => {
              const isOpen = expandedSid === node.sid;
              const isCompared = compareSids.includes(node.sid);
              const atCompareLimit = !isCompared && compareSids.length >= 6;
              const rowReadings = data.columnReadings[node.sid] ?? {};
              const toggleExpanded = () => setExpandedSid(isOpen ? null : node.sid);
              const toggleId = `aura-nq-toggle-${node.sid}`;
              return (
                <div
                  key={node.sid}
                  data-nq-sid={node.sid}
                  className="aura-nq-group"
                  style={{ "--row-i": Math.min(rowIdx, 8) } as CSSProperties}
                >
                  <div
                    className={`aura-nq-row ${isOpen ? "is-open" : ""}`}
                    onClick={() => {
                      const sel = window.getSelection();
                      if (sel && sel.type === "Range" && sel.toString().length > 0) return;
                      toggleExpanded();
                    }}
                  >
                    <div className="aura-nq-cell aura-nq-sticky aura-nq-node">
                      <span
                        className={`aura-nq-chk-slot ${compareMode ? "is-open" : ""}`}
                        onClick={(event) => event.stopPropagation()}
                      >
                        <button
                          type="button"
                          className={`aura-nq-chk ${isCompared ? "is-checked" : ""}`}
                          aria-label={isCompared ? "取消勾选对比" : "勾选加入对比"}
                          aria-pressed={isCompared}
                          disabled={!compareMode || atCompareLimit}
                          title={atCompareLimit ? "最多同时对比 6 台节点" : "勾选 2~6 台节点进行横向对比"}
                          onClick={() => toggleCompare(node.sid)}
                        />
                      </span>
                      <button
                        type="button"
                        id={toggleId}
                        className="aura-nq-node-toggle"
                        aria-expanded={isOpen}
                        title={node.name}
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleExpanded();
                        }}
                      >
                        <ChevronRight size={13} className={`aura-nq-chev ${isOpen ? "is-open" : ""}`} />
                        <RegionFlag region={node.region} size={13} />
                        <span className="aura-nq-node-name">{node.name}</span>
                      </button>
                    </div>

                    <div className="aura-nq-cell aura-nq-trend-cell" aria-hidden="true">
                      <span className="aura-nq-row-bars">
                        {(node.health ?? []).map((b, bi) => {
                          const cls =
                            b.state === "ok"
                              ? "is-good"
                              : b.state === "latency-spike" || b.state === "loss-warning"
                                ? "is-warn"
                                : b.state === "loss-critical"
                                  ? "is-bad"
                                  : "";
                          return <span key={bi} className={`aura-nq-row-bar ${cls}`} />;
                        })}
                      </span>
                    </div>

                    <div
                      data-val-key={`${node.sid}:overall`}
                      className={`aura-nq-cell aura-nq-reading-cell tone-${severityToTone(node.summary.reading.latencySeverity)}`}
                    >
                      <MetricValue
                        value={node.summary.reading.latencyMs}
                        format={(v) => fm.latency(Math.max(0, v)).text}
                      />
                      {node.summary.reading.lossPct != null ? (
                        <span className="tone-muted aura-nq-loss-sub">
                          <MetricValue
                            value={node.summary.reading.lossPct}
                            format={(v) => fm.loss(Math.max(0, v)).text}
                          />
                        </span>
                      ) : null}
                    </div>

                    {displayColumns.map((col) => {
                      const isSub = Boolean(col.parentId);
                      const r: NetworkQualityReading | undefined = isSub
                        ? node.readings[col.id]
                        : rowReadings[col.id];
                      return (
                        <div
                          key={`${col.kind}-${col.id}`}
                          data-col-key={`${col.kind}-${col.id}`}
                          data-val-key={`${node.sid}:${col.kind}-${col.id}`}
                          className={`aura-nq-cell aura-nq-reading-cell ${isSub ? "is-subcol" : ""} tone-${severityToTone(r?.latencySeverity)}`}
                        >
                          <MetricValue
                            value={r?.latencyMs}
                            format={(v) => fm.latency(Math.max(0, v)).text}
                          />
                          {r?.lossPct != null && r.lossPct > 0 ? (
                            <span
                              className={`aura-nq-loss-sub tone-${severityToTone(r.lossSeverity)}`}
                            >
                              {"("}
                              <MetricValue
                                value={r.lossPct}
                                format={(v) => fm.loss(Math.max(0, v)).text}
                              />
                              {")"}
                            </span>
                          ) : null}
                        </div>
                      );
                    })}

                    <div data-val-key={`${node.sid}:jitter`} className="aura-nq-cell aura-nq-jitter-cell tone-muted">
                      <MetricValue
                        value={node.summary.reading.jitterMs}
                        format={(v) => fm.latency(Math.max(0, v)).text}
                      />
                    </div>
                  </div>

                  <FluidCollapse open={isOpen} returnFocusId={toggleId} unmountOnExit className="cw-collapse-zero aura-nq-row-detail">
                    <ExpandedNodeSeries
                      node={node}
                      range={data.range}
                      endAt={data.endAt}
                      groupBy={displayedGroup}
                      targets={data.targets}
                      targetNameById={targetNameById}
                      curveSettings={curveSettings}
                      mode={data.mode}
                      slotBucket={displayedSlotBucket}
                      peakHours={data.peak.hours}
                    />
                  </FluidCollapse>
                </div>
              );
            })}
            </div>
          </div>
        )}
      </FluidHeightBox>
    </main>
  );
}
