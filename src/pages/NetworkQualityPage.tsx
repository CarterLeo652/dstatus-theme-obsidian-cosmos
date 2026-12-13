import {
  ArrowDown,
  ChevronRight,
  GitCompare,
  Moon,
  Network,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ChartPendingStatus } from "../components/ChartPendingStatus";
import { FluidCollapse, FluidHeightBox } from "../components/FluidHeightBox";
import { InteractiveChart } from "../components/InteractiveChart";
import { useChartPointer } from "../components/useChartPointer";
import { ResourceNotice } from "../components/ResourceNotice";
import { RegionFlag } from "../components/RegionFlag";
import { SlidingPillGroup } from "../components/SlidingPillGroup";
import { MetricValue } from "../components/SmoothTelemetry";
import { TargetChipReadout } from "../components/TargetChipReadout";
import type {
  NetworkHealthBucket,
  NetworkQualityNode,
  NetworkQualityQuery,
  NetworkQualityQueryValue,
  NetworkQualityRange,
  NetworkQualityReading,
  NetworkTarget,
  RouteParams,
} from "../dstatus-theme";
import { getDs, useDisplayedWindow, useResource, useStore } from "../sdk";
import { useFlipGrid } from "../utils/flipGrid";
import { setRouteRange } from "../utils/routeQuery";
import { severityToTone } from "../utils/metrics";
import { LINE_COLORS, useSeriesPalette } from "../utils/seriesPalette";

interface DisplayColumn {
  kind: "isp" | "target";
  id: string;
  name: string;
  parentId?: string;
  targetIds?: string[];
  expandable?: boolean;
  expanded?: boolean;
}

const fleetStateLabels = {
  "no-data": "该时段暂无探测样本",
  ok: "该时段探测正常",
  "latency-spike": "延迟突增",
  "loss-warning": "丢包警告",
  "loss-critical": "严重丢包",
} satisfies Record<NetworkHealthBucket["state"], string>;

function ExpandedNodeSeries({
  node,
  range,
  endAt,
  groupBy,
  targets,
  targetNameById,
}: {
  node: NetworkQualityNode;
  range: NetworkQualityRange;
  endAt: number;
  groupBy: "isp" | "target";
  targets: NetworkTarget[];
  targetNameById: Record<string, string>;
}) {
  const ds = getDs();
  const fm = ds.format;
  const [metric, setMetric] = useState<"latency" | "loss">("latency");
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

  const targetLine = (line: NonNullable<typeof series>["lines"][number]) => ({
    id: `target:${line.targetId}`,
    label: targetNameById[line.targetId] || line.targetId,
    data: metric === "loss" ? line.lossPct : line.latencyMs,
  });
  const showProviderLines = !focusedTargetIds.length && groupBy === "isp" && Boolean(series?.ispLines.length);
  const rawCurves = !series ? [] : focusedTargetIds.length
    ? focusedTargetIds.flatMap((id) => {
        const line = series.lines.find((entry) => entry.targetId === id);
        return line ? [targetLine(line)] : [];
      })
    : showProviderLines
      ? series.ispLines.map((line) => ({
          id: `isp:${line.isp}`, label: line.isp,
          data: metric === "loss" ? line.lossPct : line.latencyMs,
        }))
      : series.lines.map(targetLine);
  const measured = rawCurves.filter((c) => c.data.some((v) => typeof v === "number" && Number.isFinite(v)))
    .slice(0, LINE_COLORS.length);
  const focusedColorMap = useSeriesPalette(node.sid,
    focusedTargetIds.length ? focusedTargetIds.map((id) => `target:${id}`) : measured.map((line) => line.id));
  const chartCurves = measured.map((line) => ({ ...line, color: focusedColorMap.get(line.id)! }));

  return (
    <div className="aura-nq-expand">
      <div className="aura-nq-expand-bar">
        <span className="tone-muted" style={{ fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 8 }}>
          最多可选 6 条线路对比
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
                  style={dotColor ? { color: dotColor, background: "currentColor" } : undefined}
                  aria-hidden="true"
                />
                <span className="aura-nq-target-name">{target.name}</span>
                <TargetChipReadout
                  metric={metric}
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
            ? `ready:${metric}:${focusedTargetIds.join(",")}:${chartCurves.length}`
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
            selectionKey={`${node.sid}:${series.range}:${metric}:${showProviderLines ? "isp" : "targets"}`}
            selectedSeriesIds={focusedTargetIds}
            emptyState={<div className="aura-net-empty tone-muted">
              当前范围暂无{metric === "loss" ? "丢包" : "延迟"}曲线样本
            </div>}
            revealOnMount
            series={chartCurves}
            timestamps={series.t}
            viewWidth={760}
            height={126}
            minScale={metric === "loss" ? 5 : 50}
            peakLabel={metric === "loss" ? "峰值丢包" : "峰值"}
            formatVal={(v) => (metric === "loss" ? fm.loss(v).text : fm.latency(v).text)}
            yExponent={metric === "loss" ? 0.65 : 0.6}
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
  onClear,
}: {
  sids: string[];
  colors: Map<string, string>;
  range: NetworkQualityRange;
  endAt: number;
  onClear: () => void;
}) {
  const ds = getDs();
  const store = useMemo(
    () => ds.networkQuality.compare(sids, range, endAt),
    [ds, sids, range, endAt],
  );
  const res = useResource(store);
  const result = res.availability === "ok" ? res.data : null;
  const pending = res.availability === "ok" && res.phase === "loading" && !res.error && !result;
  const cmp = useDisplayedWindow("compare", result, pending);
  const message = res.availability !== "ok" ? ds.format.availability(res.availability).text
    : res.error && !cmp ? ds.format.error(res.error).text : null;
  const cmpGridRef = useRef<HTMLDivElement | null>(null);
  // The SDK may reorder results when wins change. Keep each chosen node in its selection slot.
  const nodes = sids
    .map((sid) => cmp?.nodes.find((entry) => entry.node.sid === sid))
    .filter((entry) => entry != null);
  const nodeOrder = nodes.map((entry) => entry.node.sid).join(",");
  const hasReadings = Boolean(cmp?.commonTargets.length && nodes.length);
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
          <span>多节点共同线路对比 ({sids.length} 台)</span>
        </div>
        <button type="button" className="aura-pill-btn" onClick={onClear}>
          <X size={13} />
          <span>退出对比</span>
        </button>
      </div>

      <ResourceNotice resource={res} />
      <FluidHeightBox
        morphKey={`${range}:${nodeOrder}:${cmp?.commonTargets.length ?? -1}`}
        pending={pending && !hasReadings}
        placeholderHeight={110}
      >
        {message ? (
          <div className="tone-muted">{message}</div>
        ) : !cmp || !hasReadings ? (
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
                  <span className="tone-gold" style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>
                    胜出 {entry.wins}
                  </span>
                </div>
                <div className="aura-nq-cmp-targets">
                  {cmp.commonTargets.map((t) => {
                    const r = entry.node.readings[t.id];
                    return (
                      <div key={t.id} className="aura-nq-cmp-row">
                        <span className="tone-muted">{t.name}</span>
                        <MetricValue
                          value={r?.latencyMs}
                          format={(v) => ds.format.latency(Math.max(0, v)).text}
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
          <span role="status" className="cw-fluid-pending">正在更新 {range} 对比 · 暂显示上次读数</span>
        )}
      </FluidHeightBox>
    </section>
  );
}

export function NetworkQualityPage({ query }: { query?: RouteParams["query"] }) {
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
  return <NetworkQualityBoard range={range} availRanges={available} />;
}

function NetworkQualityBoard({ range, availRanges }: {
  range: NetworkQualityRange;
  availRanges: NetworkQualityRange[];
}) {
  const ds = getDs();
  const fm = ds.format;
  const [groupBy, setGroupBy] = useState<"isp" | "target">("isp");
  const [search, setSearch] = useState("");
  const [issuesOnly, setIssuesOnly] = useState(false);
  const [peakMode, setPeakMode] = useState(false);
  const [sortCol, setSortCol] = useState<NetworkQualityQuery["sort"]>(undefined);
  const [subSort, setSubSort] = useState<{ targetId: string; dir: "asc" | "desc" } | null>(null);
  const [expandedSid, setExpandedSid] = useState<string | null>(null);
  const [expandedIspIds, setExpandedIspIds] = useState<string[]>([]);
  const [compareMode, setCompareMode] = useState(false);
  const [compareSids, setCompareSids] = useState<string[]>([]);
  const compareColors = useSeriesPalette("compare", compareSids);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const matrixRef = useRef<HTMLDivElement | null>(null);
  const columnAnimations = useRef(new Map<HTMLElement, Animation>());
  const prevColLeftRef = useRef<Map<string, number>>(new Map());
  const lastCompareRef = useRef<{
    sids: string[]; colors: Map<string, string>; range: NetworkQualityRange; endAt: number;
  } | null>(null);

  const options = useMemo<NetworkQualityQuery>(
    () => ({
      groupBy,
      search: search.trim() || undefined,
      issuesOnly,
      mode: peakMode ? { kind: "peak" } : { kind: "all" },
      sort: sortCol,
    }),
    [groupBy, search, issuesOnly, peakMode, sortCol],
  );
  const queryStore = useMemo(() => ds.networkQuality.query(range, options), [ds, range, options]);
  const res = useResource(queryStore);
  const result = res.availability === "ok" && res.data?.range === range ? res.data : null;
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
  const displayedIspIds = retained?.expandedIspIds ?? expandedIspIds;
  useLayoutEffect(() => {
    if (result) lastResult.current = { options, board: result, expandedIspIds, subSort };
    else if (!retained) lastResult.current = null;
  }, [options, result, retained, expandedIspIds, subSort]);

  const fleetPointer = useChartPointer(data?.fleetTrend.length ?? 0, "bucket", `${range}:${peakMode}:${groupBy}:${issuesOnly}:${search}`);
  const hoveredFleetIdx = fleetPointer.selected;
  const fleetBarsRef = fleetPointer.ref;

  const showCompareDrawer = Boolean(data && compareMode && compareSids.length >= 2);
  if (showCompareDrawer && data) {
    lastCompareRef.current = { sids: compareSids, colors: compareColors, range: data.range, endAt: data.endAt };
  }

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

  const sortedNodes = useMemo(() => {
    const list = data?.nodes ?? [];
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
  }, [data?.nodes, displayedSubSort]);

  const matrixStyle = useMemo(() => {
    const averageWidth = 130;
    const widths = displayColumns.map((col) => col.kind === "target" ? 144 : 134);
    const readingWidth = widths.reduce((total, width) => total + width, averageWidth);
    return {
      minWidth: `calc(var(--nq-node-width) + ${readingWidth}px)`,
      "--nq-columns": [
        "minmax(var(--nq-node-width), 1.55fr)",
        `minmax(${averageWidth}px, 0.95fr)`,
        ...widths.map((width) => `minmax(${width}px, 1fr)`),
      ].join(" "),
    } as CSSProperties;
  }, [displayColumns]);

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
    moveDuration: 380,
    enterDuration: 300,
    staggerMs: 20,
    maxStaggerItems: 10,
    enterScale: 1,
    enterY: 8,
    trackItemResizes: true,
  });

  const displayedRange = data?.range;

  // Horizontal GPU FLIP when expanding/collapsing ISP sub-columns or switching groupBy mode
  const colOrderKey = displayColumns.map((c) => `${c.kind}-${c.id}`).join(",");
  useLayoutEffect(() => {
    const running = columnAnimations.current;
    return () => {
      for (const animation of running.values()) animation.cancel();
      running.clear();
    };
  }, []);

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
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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
      const delay = entering ? Math.min(enterIdx++, 6) * 38 : 0;
      const cells = matrix.querySelectorAll<HTMLElement>(`[data-col-key="${CSS.escape(key)}"]`);
      for (const cell of cells) {
        const animation = entering
          ? cell.animate([
              { opacity: 0, transform: "translate3d(-16px, 0, 0) scaleX(0.92)", transformOrigin: "left center" },
              { opacity: 1, transform: "translate3d(0, 0, 0) scaleX(1)", transformOrigin: "left center" },
            ], { duration: 360, delay, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" })
          : cell.animate([
              { transform: `translate3d(${dx.toFixed(1)}px, 0, 0)` },
              { transform: "translate3d(0, 0, 0)" },
            ], { duration: 380, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
        running.set(cell, animation);
        animation.onfinish = () => {
          if (running.get(cell) === animation) running.delete(cell);
        };
      }
    }
  }, [colOrderKey]);

  return (
    <main className="aura-main">
      <div className="aura-beam-shell">
        <section className="aura-page-head">
          <div className="aura-page-head-row">
            <div>
              <div className="aura-page-eyebrow aura-nq-eyebrow">
                <span aria-hidden={Boolean(retained)}>NETWORK TELEMETRY · LATENCY MATRIX</span>
                <span role="status">{retained ? `正在更新 ${range} · 当前显示 ${retained.board.range}` : ""}</span>
              </div>
              <h1 className="aura-page-title">
                <Network size={20} className="tone-gold" />
                <span>网络质量延迟矩阵</span>
              </h1>
            </div>

            <SlidingPillGroup activeKey={range}>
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
                <span>全网 {data.fleetTrend.length} 段健康走势</span>
                <span className="tone-muted">
                  在线 <MetricValue value={data.summary.online} format={(v) => String(Math.round(v))} />/{data.summary.total} · 适用线路{" "}
                  <MetricValue value={data.summary.lineCount} format={(v) => String(Math.round(v))} />
                  {data.summary.issueLineCount > 0 ? (
                    <>
                      {" · 异常 "}
                      <MetricValue value={data.summary.issueLineCount} format={(v) => String(Math.round(v))} />
                    </>
                  ) : null}
                </span>
              </div>
              <div className="aura-nq-fleet-bars-wrap">
                <div ref={fleetBarsRef} className="aura-nq-fleet-bars" role="group"
                  inert={Boolean(retained)}
                  aria-label="全网健康走势，可用左右方向键读取各时段"
                  aria-describedby={hoveredFleetIdx != null ? "aura-fleet-tip" : undefined}
                  style={{ touchAction: "pan-y pinch-zoom" }}
                  {...fleetPointer.handlers}>
                  {data.fleetTrend.map((b, idx) => {
                    const cls =
                      b.state === "ok"
                        ? "is-good"
                        : b.state === "latency-spike" || b.state === "loss-warning"
                          ? "is-warn"
                          : b.state === "loss-critical"
                            ? "is-bad"
                            : "";
                    return (
                      <span
                        key={idx}
                        className={`aura-nq-fleet-bar ${cls} ${hoveredFleetIdx === idx ? "is-hovered" : ""}`}
                      />
                    );
                  })}
                </div>
                {hoveredFleetIdx != null && data.fleetTrend[hoveredFleetIdx] && (() => {
                  const b = data.fleetTrend[hoveredFleetIdx];
                  const pct = ((hoveredFleetIdx + 0.5) / data.fleetTrend.length) * 100;
                  return (
                    <div
                      id="aura-fleet-tip" role="status"
                      className="cw-bar-tip"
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
              <div className="aura-nq-fleet-axis">
                <span>
                  {fm.dateTime(
                    data.startAt,
                    data.range === "1h" || data.range === "6h" ? "time" : "datetime",
                  ).text}
                </span>
                <span>最新</span>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      <ResourceNotice resource={res} />
      <div className="aura-toolbar">
        <div className="aura-toolbar-left">
          <SlidingPillGroup activeKey={groupBy}>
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

          <div className="aura-pills">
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
                onClick={() => setPeakMode((v) => !v)}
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
            onClear={toggleCompareMode}
          />
        ) : null}
      </FluidCollapse>

      <FluidHeightBox
        morphKey={`${displayedRange}:${issuesOnly}:${search}:${sortedNodes.length}`}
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
          <div className="aura-nq-scroll" aria-busy={Boolean(retained)} inert={Boolean(retained)}>
            <div ref={matrixRef} className="aura-nq-matrix" style={matrixStyle}>
            <div className="aura-nq-head">
              <div className="aura-nq-cell aura-nq-sticky">节点</div>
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
            </div>

            {sortedNodes.map((node) => {
              const isOpen = expandedSid === node.sid;
              const isCompared = compareSids.includes(node.sid);
              const atCompareLimit = !isCompared && compareSids.length >= 6;
              const rowReadings = data.columnReadings[node.sid] ?? {};
              const toggleExpanded = () => setExpandedSid(isOpen ? null : node.sid);
              const toggleId = `aura-nq-toggle-${node.sid}`;
              return (
                <div key={node.sid} data-nq-sid={node.sid} className="aura-nq-group">
                  <div
                    className={`aura-nq-row ${isOpen ? "is-open" : ""}`}
                    onClick={toggleExpanded}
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

                    <div
                      className={`aura-nq-cell tone-${severityToTone(node.summary.reading.latencySeverity)}`}
                    >
                      <MetricValue
                        value={node.summary.reading.latencyMs}
                        format={(v) => fm.latency(Math.max(0, v)).text}
                      />
                      {node.summary.reading.lossPct != null ? (
                        <span className="tone-muted" style={{ fontSize: 10.5 }}>
                          {" "}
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
                          className={`aura-nq-cell ${isSub ? "is-subcol" : ""} tone-${severityToTone(r?.latencySeverity)}`}
                        >
                          <MetricValue
                            value={r?.latencyMs}
                            format={(v) => fm.latency(Math.max(0, v)).text}
                          />
                          {r?.lossPct != null && r.lossPct > 0 ? (
                            <span
                              className={`tone-${severityToTone(r.lossSeverity)}`}
                              style={{ fontSize: 10.5 }}
                            >
                              {" ("}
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
                  </div>

                  <FluidCollapse open={isOpen} returnFocusId={toggleId} unmountOnExit className="cw-collapse-zero aura-nq-row-detail">
                    <ExpandedNodeSeries
                      node={node}
                      range={data.range}
                      endAt={data.endAt}
                      groupBy={displayedGroup}
                      targets={data.targets}
                      targetNameById={targetNameById}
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
