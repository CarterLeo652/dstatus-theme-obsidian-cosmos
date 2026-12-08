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
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { FluidCollapse, FluidHeightBox } from "../components/FluidHeightBox";
import { InteractiveChart } from "../components/InteractiveChart";
import { RegionFlag } from "../components/RegionFlag";
import { SlidingPillGroup } from "../components/SlidingPillGroup";
import { SmoothValue } from "../components/SmoothTelemetry";
import type {
  NetworkQualityNode,
  NetworkQualityQuery,
  NetworkQualityQueryValue,
  NetworkQualityRange,
  NetworkQualityReading,
  NetworkTarget,
} from "../dstatus-theme";
import { getDs, useResource, useStore } from "../sdk";
import { useFlipGrid } from "../utils/flipGrid";
import { pingTone } from "../utils/metrics";

const LINE_COLORS = ["#f0b35a", "#7daef2", "#a994e8", "#7ec9a9", "#ff8a3d", "#ff4d12"];

interface DisplayColumn {
  kind: "isp" | "target";
  id: string;
  name: string;
  parentId?: string;
  targetIds?: string[];
  expandable?: boolean;
  expanded?: boolean;
}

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
  const lastSeriesRef = useRef<{ sid: string; data: typeof res.data }>({
    sid: node.sid,
    data: null,
  });
  if (lastSeriesRef.current.sid !== node.sid) {
    lastSeriesRef.current = { sid: node.sid, data: null };
  }
  if (res.availability === "ok" && res.data) {
    lastSeriesRef.current = { sid: node.sid, data: res.data };
  }
  const series =
    res.data ?? (res.phase === "loading" && res.availability === "ok" ? lastSeriesRef.current.data : null);

  const nodeTargets = useMemo(
    () =>
      targets
        .map((t) => ({ target: t, reading: node.readings[t.id] }))
        .filter((item) => item.reading != null),
    [targets, node.readings],
  );

  useFlipGrid(
    chipsRef,
    `${metric}:${focusedTargetIds.length > 0 ? "1" : "0"}:${nodeTargets.map((t) => t.target.id).join(",")}`,
    {
      dataAttr: "nq-chip",
      resetKey: node.sid,
      moveDuration: 300,
      enterDuration: 220,
      staggerMs: 10,
      maxStaggerItems: 8,
      enterScale: 0.94,
      enterY: 4,
    },
  );

  const focusedColorMap = useMemo(() => {
    const map = new Map<string, string>();
    focusedTargetIds.forEach((tid, idx) => {
      map.set(tid, LINE_COLORS[idx % LINE_COLORS.length]);
    });
    return map;
  }, [focusedTargetIds]);

  const toggleFocusTarget = (tid: string) => {
    setFocusedTargetIds((prev) => {
      if (prev.includes(tid)) return prev.filter((id) => id !== tid);
      if (prev.length >= 6) return prev;
      return [...prev, tid];
    });
  };

  let chartCurves: { label: string; color: string; data: (number | null)[] }[] = [];
  if (series) {
    if (focusedTargetIds.length > 0) {
      for (const tid of focusedTargetIds) {
        const line = series.lines.find((l) => String(l.targetId) === String(tid));
        if (!line) continue;
        const dataArr = metric === "loss" ? line.lossPct : line.latencyMs;
        if (dataArr.some((v) => typeof v === "number" && Number.isFinite(v))) {
          chartCurves.push({
            label: targetNameById[line.targetId] || line.targetId,
            color: focusedColorMap.get(tid) ?? LINE_COLORS[0],
            data: dataArr,
          });
        }
      }
    } else {
      const rawCurves =
        groupBy === "isp" && series.ispLines.length > 0
          ? series.ispLines.map((l) => ({
              label: l.isp,
              data: metric === "loss" ? l.lossPct : l.latencyMs,
            }))
          : series.lines.map((l) => ({
              label: targetNameById[l.targetId] || l.targetId,
              data: metric === "loss" ? l.lossPct : l.latencyMs,
            }));
      chartCurves = rawCurves
        .filter((c) => c.data.some((v) => typeof v === "number" && Number.isFinite(v)))
        .slice(0, 6)
        .map((c, idx) => ({
          label: c.label,
          color: LINE_COLORS[idx % LINE_COLORS.length],
          data: c.data,
        }));
    }
  }

  return (
    <FluidHeightBox
      morphKey={
        series
          ? `ready:${metric}:${focusedTargetIds.join(",")}:${chartCurves.length}`
          : res.phase === "loading"
            ? "loading"
            : "empty"
      }
    >
      {!series ? (
        <div className="aura-nq-expand tone-muted">
          {res.phase === "loading" ? "正在加载历史延迟曲线..." : "暂无历史曲线数据"}
        </div>
      ) : (
        <div className="aura-nq-expand">
          <div className="aura-nq-expand-bar">
            <span className="tone-muted" style={{ fontSize: 11.5 }}>
              {focusedTargetIds.length > 0
                ? `已选 ${focusedTargetIds.length} 条线路对比`
                : "点击下方线路可多选同屏对比（最多 6 条）"}
            </span>
            <SlidingPillGroup activeKey={metric}>
              <button
                type="button"
                className={`aura-pill-btn ${metric === "latency" ? "is-active" : ""}`}
                onClick={() => setMetric("latency")}
              >
                延迟
              </button>
              <button
                type="button"
                className={`aura-pill-btn ${metric === "loss" ? "is-active" : ""}`}
                onClick={() => setMetric("loss")}
              >
                丢包
              </button>
            </SlidingPillGroup>
          </div>

          {chartCurves.length > 0 ? (
            <InteractiveChart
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
          ) : (
            <div className="aura-net-empty tone-muted cw-chip-pop">
              当前范围暂无{metric === "loss" ? "丢包" : "延迟"}曲线样本
            </div>
          )}

          {nodeTargets.length > 0 && (
            <div ref={chipsRef} className="aura-nq-expand-targets">
              {focusedTargetIds.length > 0 && (
                <button
                  type="button"
                  data-nq-chip="__reset__"
                  className="aura-nq-target-chip is-reset"
                  onClick={() => setFocusedTargetIds([])}
                >
                  <span>全部线路 ({nodeTargets.length})</span>
                </button>
              )}
              {nodeTargets.map(({ target, reading }) => {
                const active = focusedTargetIds.includes(target.id);
                const dotColor = focusedColorMap.get(target.id);
                const hasLoss = reading.lossPct != null && reading.lossPct >= 0.1;
                const lossTone =
                  reading.lossPct == null
                    ? "tone-muted"
                    : reading.lossPct >= 5
                      ? "tone-bad"
                      : reading.lossPct >= 0.1
                        ? "tone-warn"
                        : "tone-good";
                const atLimit = !active && focusedTargetIds.length >= 6;
                return (
                  <button
                    key={target.id}
                    type="button"
                    data-nq-chip={target.id}
                    className={`aura-nq-target-chip ${active ? "is-active" : ""}`}
                    disabled={atLimit}
                    onClick={() => toggleFocusTarget(target.id)}
                    title={
                      atLimit
                        ? "最多同时对比 6 条线路"
                        : active
                          ? "点击取消对比该线路"
                          : "点击加入多线路对比"
                    }
                  >
                    {dotColor && (
                      <span
                        className="aura-nq-target-dot"
                        style={{ background: dotColor }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="aura-nq-target-name">{target.name}</span>
                    {metric === "loss" ? (
                      <>
                        <strong className={`aura-nq-target-ms ${lossTone}`}>
                          <SmoothValue
                            value={reading.lossPct}
                            format={(v) => fm.loss(Math.max(0, v)).text}
                            epsilon={0.05}
                          />
                        </strong>
                        {reading.latencyMs != null && (
                          <SmoothValue
                            value={reading.latencyMs}
                            format={(v) => fm.latency(Math.max(0, v)).text}
                            epsilon={0.08}
                            className="tone-muted"
                          />
                        )}
                      </>
                    ) : (
                      <>
                        <strong
                          className={`aura-nq-target-ms tone-${pingTone(reading.latencyMs, reading.latencySeverity)}`}
                        >
                          <SmoothValue
                            value={reading.latencyMs}
                            format={(v) => fm.latency(Math.max(0, v)).text}
                            epsilon={0.08}
                          />
                        </strong>
                        {hasLoss && (
                          <SmoothValue
                            value={reading.lossPct}
                            format={(v) => fm.loss(Math.max(0, v)).text}
                            epsilon={0.05}
                            className={reading.lossPct! >= 5 ? "tone-bad" : "tone-warn"}
                          />
                        )}
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </FluidHeightBox>
  );
}

function CompareDrawer({
  sids,
  range,
  endAt,
  onClear,
}: {
  sids: string[];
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
  const cmp = res.data;

  const lastCmpRef = useRef<typeof cmp>(null);
  if (cmp) lastCmpRef.current = cmp;
  const shownCmp = cmp ?? lastCmpRef.current;
  const cmpGridRef = useRef<HTMLDivElement | null>(null);
  useFlipGrid(
    cmpGridRef,
    (shownCmp?.nodes ?? []).map((e) => e.node.sid).join(","),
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

      <FluidHeightBox
        morphKey={`${sids.join(",")}:${shownCmp?.commonTargets.length ?? -1}`}
      >
        {res.phase === "loading" && !shownCmp ? (
          <div className="cw-skel-panel" style={{ height: 110 }} />
        ) : !shownCmp || shownCmp.commonTargets.length === 0 ? (
          <div className="tone-muted" style={{ fontSize: 12.5 }}>
            所选节点之间暂无共同探测线路可供横向对比
          </div>
        ) : (
          <div ref={cmpGridRef} className="aura-nq-cmp-grid">
            {shownCmp.nodes.map((entry, idx) => (
              <div key={entry.node.sid} data-cmp-sid={entry.node.sid} className="aura-kv-item">
                <div className="aura-nq-cmp-head">
                  <span
                    className="aura-nq-cmp-dot"
                    style={{ background: LINE_COLORS[idx % LINE_COLORS.length] }}
                  />
                  <strong className="aura-nq-node-name">{entry.node.name}</strong>
                  <span className="tone-gold" style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>
                    胜出 {entry.wins}
                  </span>
                </div>
                <div className="aura-nq-cmp-targets">
                  {shownCmp.commonTargets.map((t) => {
                    const r = entry.node.readings[t.id];
                    return (
                      <div key={t.id} className="aura-nq-cmp-row">
                        <span className="tone-muted">{t.name}</span>
                        <SmoothValue
                          value={r?.latencyMs}
                          format={(v) => ds.format.latency(Math.max(0, v)).text}
                          epsilon={0.08}
                          className={`tone-${pingTone(r?.latencyMs, r?.latencySeverity)}`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </FluidHeightBox>
    </section>
  );
}

// Module-level stale-while-revalidate cache so revisiting NetworkQualityPage never flashes a skeleton or shifts layout
let cachedNqData: NetworkQualityQueryValue | null = null;

export function NetworkQualityPage() {
  const ds = getDs();
  const fm = ds.format;
  const rangesVal = useStore(ds.networkQuality.ranges);
  const availRanges = rangesVal.available.length
    ? rangesVal.available
    : (["1h", "6h", "24h"] as NetworkQualityRange[]);

  const [range, setRange] = useState<NetworkQualityRange>(
    availRanges.includes("24h") ? "24h" : availRanges[0],
  );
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
  const [hoveredFleetIdx, setHoveredFleetIdx] = useState<number | null>(null);
  const matrixRef = useRef<HTMLDivElement | null>(null);
  const fleetBarsRef = useRef<HTMLDivElement | null>(null);
  const prevFleetSigRef = useRef<string>("");
  const prevColLeftRef = useRef<Map<string, number>>(new Map());
  const lastDataRef = useRef<NetworkQualityQueryValue | null>(cachedNqData);
  const lastCompareRef = useRef<{ sids: string[]; range: NetworkQualityRange; endAt: number } | null>(null);

  const queryStore = useMemo(
    () =>
      ds.networkQuality.query(range, {
        groupBy,
        search: search.trim() || undefined,
        issuesOnly,
        mode: peakMode ? { kind: "peak" } : { kind: "all" },
        sort: sortCol,
      }),
    [ds, range, groupBy, search, issuesOnly, peakMode, sortCol],
  );
  const res = useResource(queryStore);
  if (res.availability === "ok" && res.data) {
    lastDataRef.current = res.data;
    cachedNqData = res.data;
  }
  const data = res.data ?? (res.phase === "loading" && res.availability === "ok" ? lastDataRef.current : null);

  const showCompareDrawer = Boolean(data && compareMode && compareSids.length >= 2);
  if (showCompareDrawer && data) {
    lastCompareRef.current = { sids: compareSids, range, endAt: data.endAt };
  }

  const targetNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const t of data?.targets ?? []) map[t.id] = t.name;
    return map;
  }, [data?.targets]);

  const expandedIspSet = useMemo(() => new Set(expandedIspIds), [expandedIspIds]);

  const displayColumns = useMemo<DisplayColumn[]>(() => {
    const baseCols = data?.columns ?? [];
    if (groupBy === "target") {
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
  }, [data?.columns, groupBy, expandedIspSet, targetNameById]);

  const sortedNodes = useMemo(() => {
    const list = data?.nodes ?? [];
    if (!subSort) return list;
    const copy = list.slice();
    copy.sort((a, b) => {
      const la = a.readings[subSort.targetId]?.latencyMs;
      const lb = b.readings[subSort.targetId]?.latencyMs;
      const aNull = la == null;
      const bNull = lb == null;
      if (aNull && bNull) return 0;
      if (aNull) return 1;
      if (bNull) return -1;
      return subSort.dir === "asc" ? la - lb : lb - la;
    });
    return copy;
  }, [data?.nodes, subSort]);

  const gridTemplateColumns = useMemo(
    () =>
      `var(--nq-col1, minmax(226px, 1.55fr)) var(--nq-col2, minmax(130px, 0.95fr)) ${displayColumns
        .map((col) =>
          col.kind === "target"
            ? "var(--nq-colx, minmax(144px, 1fr))"
            : "var(--nq-colx, minmax(134px, 1fr))",
        )
        .join(" ")}`,
    [displayColumns],
  );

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
  });

  // Horizontal GPU FLIP when expanding/collapsing ISP sub-columns or switching groupBy mode
  const colOrderKey = displayColumns.map((c) => `${c.kind}-${c.id}`).join(",");
  useLayoutEffect(() => {
    const matrix = matrixRef.current;
    if (!matrix) {
      prevColLeftRef.current.clear();
      return;
    }

    const reduced = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    const matrixLeft = matrix.getBoundingClientRect().left;
    const headCells = Array.from(
      matrix.querySelectorAll<HTMLElement>(".aura-nq-head [data-col-key]"),
    );

    const nextLeft = new Map<string, number>();
    for (const el of headCells) {
      const key = el.dataset.colKey;
      if (!key) continue;
      nextLeft.set(key, el.getBoundingClientRect().left - matrixLeft);
    }

    const prevLeft = prevColLeftRef.current;
    if (prevLeft.size > 0 && !reduced) {
      let enterIdx = 0;
      for (const el of headCells) {
        const key = el.dataset.colKey;
        if (!key) continue;
        const curX = nextLeft.get(key);
        if (curX == null) continue;
        const oldX = prevLeft.get(key);
        const colEls = Array.from(
          matrix.querySelectorAll<HTMLElement>(`[data-col-key="${CSS.escape(key)}"]`),
        );

        if (oldX != null) {
          const dx = oldX - curX;
          if (Math.abs(dx) > 1.5) {
            for (const cell of colEls) {
              cell.animate(
                [
                  { transform: `translate3d(${dx.toFixed(1)}px, 0, 0)` },
                  { transform: "translate3d(0, 0, 0)" },
                ],
                {
                  duration: 380,
                  easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                },
              );
            }
          }
        } else {
          const delay = Math.min(enterIdx, 6) * 38;
          enterIdx++;
          for (const cell of colEls) {
            cell.animate(
              [
                {
                  opacity: 0,
                  transform: "translate3d(-16px, 0, 0) scaleX(0.92)",
                  transformOrigin: "left center",
                },
                {
                  opacity: 1,
                  transform: "translate3d(0, 0, 0) scaleX(1)",
                  transformOrigin: "left center",
                },
              ],
              {
                duration: 360,
                delay,
                easing: "cubic-bezier(0.16, 1, 0.3, 1)",
                fill: "backwards",
              },
            );
          }
        }
      }
    }

    prevColLeftRef.current = nextLeft;
  }, [colOrderKey]);

  // Data-keyed left-to-right wave cascade on the 24-segment fleet health strip
  const fleetSig = data?.fleetTrend?.length
    ? `${data.startAt}:${data.endAt}:${data.fleetTrend.map((b) => b.state).join(",")}`
    : "";
  useLayoutEffect(() => {
    const wrap = fleetBarsRef.current;
    if (!wrap || !fleetSig) return;
    const prev = prevFleetSigRef.current;
    prevFleetSigRef.current = fleetSig;
    if (!prev || prev === fleetSig) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const bars = Array.from(wrap.children) as HTMLElement[];
    const n = bars.length;
    const spread = Math.min(180, n * 7);
    for (let i = 0; i < n; i++) {
      const delay = n > 1 ? (i / (n - 1)) * spread : 0;
      bars[i].animate(
        [
          { opacity: 0.2, transform: "scaleY(0.25)", transformOrigin: "center bottom" },
          { opacity: 1, transform: "scaleY(1)", transformOrigin: "center bottom" },
        ],
        {
          duration: 340,
          delay,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "backwards",
        },
      );
    }
  }, [fleetSig]);

  return (
    <main className="aura-main">
      <div className="aura-beam-shell">
        <section className="aura-page-head">
          <div className="aura-page-head-row">
            <div>
              <div className="aura-page-eyebrow">NETWORK TELEMETRY · LATENCY MATRIX</div>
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
                  onClick={() => {
                    setRange(r);
                    if (r === "1h") setPeakMode(false);
                  }}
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
                <span>全网 24 段健康走势</span>
                <span className="tone-muted">
                  在线 <SmoothValue value={data.summary.online} format={(v) => String(Math.round(v))} epsilon={0.08} />/{data.summary.total} · 适用线路{" "}
                  <SmoothValue value={data.summary.lineCount} format={(v) => String(Math.round(v))} epsilon={0.08} />
                  {data.summary.issueLineCount > 0 ? (
                    <>
                      {" · 异常 "}
                      <SmoothValue value={data.summary.issueLineCount} format={(v) => String(Math.round(v))} epsilon={0.08} />
                    </>
                  ) : null}
                </span>
              </div>
              <div
                className="aura-nq-fleet-bars-wrap"
                onPointerLeave={() => setHoveredFleetIdx(null)}
              >
                <div ref={fleetBarsRef} className="aura-nq-fleet-bars" role="img" aria-label="全网 24 段健康走势">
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
                        onPointerEnter={() => setHoveredFleetIdx(idx)}
                      />
                    );
                  })}
                </div>
                {hoveredFleetIdx != null && data.fleetTrend[hoveredFleetIdx] && (() => {
                  const b = data.fleetTrend[hoveredFleetIdx];
                  const pct = ((hoveredFleetIdx + 0.5) / data.fleetTrend.length) * 100;
                  const alignCls = pct > 76 ? "is-right" : pct < 24 ? "is-left" : "";
                  return (
                    <div
                      className={`cw-bar-tip ${alignCls}`}
                      style={
                        alignCls === "is-right"
                          ? { right: `${Math.max(0, 100 - pct).toFixed(2)}%` }
                          : { left: `${pct.toFixed(2)}%` }
                      }
                    >
                      {b.baselineMs != null ? (
                        <>
                          <span className="tone-gold">基线 {fm.latency(b.baselineMs).text}</span>
                          <span className="cw-bar-tip-sep">·</span>
                          <span>丢包节点 {b.lossCount}</span>
                          <span className="cw-bar-tip-sep">·</span>
                          <span>突增 {b.spikeCount}</span>
                        </>
                      ) : (
                        <span className="tone-muted">该时段暂无探测样本</span>
                      )}
                    </div>
                  );
                })()}
              </div>
              <div className="aura-nq-fleet-axis">
                <span>
                  {fm.dateTime(
                    data.startAt,
                    range === "1h" || range === "6h" ? "time" : "datetime",
                  ).text}
                </span>
                <span>最新</span>
              </div>
            </div>
          ) : null}
        </section>
      </div>

      <div className="aura-toolbar">
        <div className="aura-toolbar-left">
          <SlidingPillGroup activeKey={groupBy}>
            <button
              type="button"
              className={`aura-pill-btn ${groupBy === "isp" ? "is-active" : ""}`}
              onClick={() => {
                setGroupBy("isp");
                setSubSort(null);
              }}
            >
              按运营商合并
            </button>
            <button
              type="button"
              className={`aura-pill-btn ${groupBy === "target" ? "is-active" : ""}`}
              onClick={() => {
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
              onClick={() => setIssuesOnly((v) => !v)}
            >
              仅看异常节点
            </button>
            {peakSupported && (
              <button
                type="button"
                className={`aura-pill-btn ${peakMode ? "is-active" : ""}`}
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
              onClick={toggleCompareMode}
              title="开启后勾选 2~6 台节点进行横向延迟对比"
            >
              <GitCompare size={12} />
              <span>{compareMode ? `对比 (${compareSids.length}/6)` : "对比"}</span>
            </button>
          </div>
        </div>

        <div className="aura-search-wrap">
          <Search size={13} className="aura-search-icon" />
          <input
            type="search"
            className="aura-search-input"
            placeholder="搜索节点或线路..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search ? (
            <button
              type="button"
              className="aura-search-clear cw-chip-pop"
              aria-label="清除搜索"
              onClick={() => setSearch("")}
            >
              <X size={12} />
            </button>
          ) : null}
        </div>
      </div>

      <FluidCollapse open={compareMode && compareSids.length < 2} className="cw-collapse-main">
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
        unmountOnExit
        className="cw-collapse-main"
      >
        {lastCompareRef.current ? (
          <CompareDrawer
            sids={lastCompareRef.current.sids}
            range={lastCompareRef.current.range}
            endAt={lastCompareRef.current.endAt}
            onClear={toggleCompareMode}
          />
        ) : null}
      </FluidCollapse>

      {res.phase === "loading" && !data ? (
        <div className="cw-skel-panel" style={{ height: 340 }} />
      ) : res.availability !== "ok" ? (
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
        <FluidHeightBox morphKey={`${issuesOnly}:${search}:${sortedNodes.length}`}>
          <div className="aura-nq-scroll">
            <div ref={matrixRef} className="aura-nq-matrix">
            <div className="aura-nq-head" style={{ gridTemplateColumns }}>
              <div className="aura-nq-cell aura-nq-sticky">节点</div>
              <button
                type="button"
                className={`aura-nq-cell aura-nq-sort ${!subSort && sortCol?.by === "latency" && !sortCol.id ? "is-sorted" : ""}`}
                onClick={() => toggleSort(undefined)}
              >
                <span>综合延迟</span>
                {!subSort && sortCol?.by === "latency" && !sortCol.id && (
                  <ArrowDown
                    size={11}
                    className={`tone-gold cw-sort-arrow ${sortCol.dir === "asc" ? "is-asc" : ""}`}
                  />
                )}
              </button>
              {displayColumns.map((col) => {
                const isSub = Boolean(col.parentId);
                const active = isSub
                  ? subSort?.targetId === col.id
                  : !subSort && sortCol?.by === "latency" && sortCol.id === col.id;
                const dir = isSub ? subSort?.dir : sortCol?.dir;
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
                      {active && (
                        <ArrowDown
                          size={11}
                          className={`tone-gold cw-sort-arrow ${dir === "asc" ? "is-asc" : ""}`}
                        />
                      )}
                    </button>
                    {col.expandable && (
                      <button
                        type="button"
                        className={`aura-nq-exp-btn ${col.expanded ? "is-open" : ""}`}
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
              const rowReadings = data.columnReadings[node.sid] ?? {};
              return (
                <div key={node.sid} data-nq-sid={node.sid} className="aura-nq-group">
                  <div
                    className={`aura-nq-row ${isOpen ? "is-open" : ""}`}
                    style={{ gridTemplateColumns }}
                    onClick={() => setExpandedSid(isOpen ? null : node.sid)}
                  >
                    <div className="aura-nq-cell aura-nq-sticky aura-nq-node">
                      <span className={`aura-nq-chk-slot ${compareMode ? "is-open" : ""}`}>
                        <button
                          type="button"
                          tabIndex={compareMode ? 0 : -1}
                          className={`aura-nq-chk ${isCompared ? "is-checked" : ""}`}
                          aria-label={isCompared ? "取消勾选对比" : "勾选加入对比"}
                          title="勾选 2~6 台节点进行横向对比"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCompare(node.sid);
                          }}
                        />
                      </span>
                      <ChevronRight
                        size={13}
                        className={`aura-nq-chev ${isOpen ? "is-open" : ""}`}
                      />
                      <RegionFlag region={node.region} size={13} />
                      <span className="aura-nq-node-name" title={node.name}>
                        {node.name}
                      </span>
                    </div>

                    <div
                      className={`aura-nq-cell tone-${pingTone(node.summary.reading.latencyMs, node.summary.reading.latencySeverity)}`}
                    >
                      <SmoothValue
                        value={node.summary.reading.latencyMs}
                        format={(v) => fm.latency(Math.max(0, v)).text}
                        epsilon={0.08}
                      />
                      {node.summary.reading.lossPct != null ? (
                        <span className="tone-muted" style={{ fontSize: 10.5 }}>
                          {" "}
                          <SmoothValue
                            value={node.summary.reading.lossPct}
                            format={(v) => fm.loss(Math.max(0, v)).text}
                            epsilon={0.05}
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
                          className={`aura-nq-cell ${isSub ? "is-subcol" : ""} tone-${pingTone(r?.latencyMs, r?.latencySeverity)}`}
                        >
                          <SmoothValue
                            value={r?.latencyMs}
                            format={(v) => fm.latency(Math.max(0, v)).text}
                            epsilon={0.08}
                          />
                          {r?.lossPct != null && r.lossPct >= 0.1 ? (
                            <span
                              className={r.lossPct >= 5 ? "tone-bad" : "tone-warn"}
                              style={{ fontSize: 10.5 }}
                            >
                              {" ("}
                              <SmoothValue
                                value={r.lossPct}
                                format={(v) => fm.loss(Math.max(0, v)).text}
                                epsilon={0.05}
                              />
                              {")"}
                            </span>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  <FluidCollapse open={isOpen} unmountOnExit className="cw-collapse-zero">
                    <ExpandedNodeSeries
                      node={node}
                      range={range}
                      endAt={data.endAt}
                      groupBy={groupBy}
                      targets={data.targets}
                      targetNameById={targetNameById}
                    />
                  </FluidCollapse>
                </div>
              );
            })}
            </div>
          </div>
        </FluidHeightBox>
      )}
    </main>
  );
}
