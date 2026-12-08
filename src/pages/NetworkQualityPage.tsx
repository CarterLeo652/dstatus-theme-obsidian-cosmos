import { ArrowDown, ArrowUp, ChevronRight, GitCompare, Moon, Network, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { InteractiveChart } from "../components/InteractiveChart";
import { RegionFlag } from "../components/RegionFlag";
import type { NetworkQualityQuery, NetworkQualityRange } from "../dstatus-theme";
import { getDs, useResource, useStore } from "../sdk";
import { pingTone } from "../utils/metrics";

const LINE_COLORS = ["#f0b35a", "#7daef2", "#a994e8", "#6bc4d6", "#ff8a3d", "#ff4d12"];

function ExpandedNodeSeries({
  sid,
  range,
  endAt,
  groupBy,
  targetNameById,
}: {
  sid: string;
  range: NetworkQualityRange;
  endAt: number;
  groupBy: "isp" | "target";
  targetNameById: Record<string, string>;
}) {
  const ds = getDs();
  const store = useMemo(
    () => ds.networkQuality.series(sid, range, endAt),
    [ds, sid, range, endAt],
  );
  const res = useResource(store);

  if (res.phase === "loading" && !res.data) {
    return <div className="aura-nq-expand tone-muted">正在加载历史延迟曲线...</div>;
  }
  const series = res.data;
  if (!series) {
    return <div className="aura-nq-expand tone-muted">暂无历史曲线数据</div>;
  }

  const curves =
    groupBy === "isp" && series.ispLines.length > 0
      ? series.ispLines.map((l) => ({ label: l.isp, data: l.latencyMs }))
      : series.lines.map((l) => ({
          label: targetNameById[l.targetId] || l.targetId,
          data: l.latencyMs,
        }));

  const topCurves = curves.slice(0, 6).map((c, idx) => ({
    label: c.label,
    color: LINE_COLORS[idx % LINE_COLORS.length],
    data: c.data,
  }));

  return (
    <div className="aura-nq-expand">
      <InteractiveChart
        series={topCurves}
        timestamps={series.t}
        viewWidth={760}
        height={126}
        minScale={50}
        peakLabel="峰值"
        formatVal={(v) => `${Math.round(v)} ms`}
        compact
      />
    </div>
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

  return (
    <section className="aura-panel aura-nq-cmp cw-panel-swap" aria-label="多节点延迟对比">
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

      {res.phase === "loading" && !cmp ? (
        <div className="cw-skel-panel" style={{ height: 110 }} />
      ) : !cmp || cmp.commonTargets.length === 0 ? (
        <div className="tone-muted" style={{ fontSize: 12.5 }}>
          所选节点之间暂无共同探测线路可供横向对比
        </div>
      ) : (
        <div className="aura-nq-cmp-grid">
          {cmp.nodes.map((entry, idx) => (
            <div key={entry.node.sid} className="aura-kv-item">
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
                {cmp.commonTargets.slice(0, 6).map((t) => {
                  const r = entry.node.readings[t.id];
                  return (
                    <div key={t.id} className="aura-nq-cmp-row">
                      <span className="tone-muted">{t.name}</span>
                      <span className={`tone-${pingTone(r?.latencyMs, r?.latencySeverity)}`}>
                        {r?.latencyMs != null ? `${Math.round(r.latencyMs)}ms` : "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function NetworkQualityPage() {
  const ds = getDs();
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
  const [expandedSid, setExpandedSid] = useState<string | null>(null);
  const [compareSids, setCompareSids] = useState<string[]>([]);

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
  const data = res.data;

  const targetNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const t of data?.targets ?? []) map[t.id] = t.name;
    return map;
  }, [data?.targets]);

  const columns = data?.columns ?? [];
  const gridTemplateColumns = useMemo(
    () =>
      `var(--nq-col1, minmax(236px, 1.6fr)) var(--nq-col2, minmax(112px, 0.9fr)) ${columns
        .map(() => "var(--nq-colx, minmax(118px, 1fr))")
        .join(" ")}`,
    [columns],
  );

  const toggleSort = (id?: string) => {
    setSortCol((prev) => {
      if (prev && prev.by === "latency" && prev.id === id) {
        return { by: "latency", id, dir: prev.dir === "asc" ? "desc" : "asc" };
      }
      return { by: "latency", id, dir: "asc" };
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

            <div className="aura-pills">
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
            </div>
          </div>

          {/* 24-Slot Fleet Health Trend Strip */}
          {data?.fleetTrend && data.fleetTrend.length > 0 && (
            <div className="aura-nq-fleet">
              <div className="aura-nq-fleet-meta">
                <span>全网 24 段健康走势</span>
                <span className="tone-muted">
                  在线 {data.summary.online}/{data.summary.total} · 适用线路 {data.summary.lineCount}
                  {data.summary.issueLineCount > 0 ? ` · 异常 ${data.summary.issueLineCount}` : ""}
                </span>
              </div>
              <div className="aura-nq-fleet-bars" aria-hidden="true">
                {data.fleetTrend.map((b, idx) => {
                  const cls =
                    b.state === "ok"
                      ? "is-good"
                      : b.state === "latency-spike" || b.state === "loss-warning"
                        ? "is-warn"
                        : b.state === "loss-critical"
                          ? "is-bad"
                          : "";
                  const tip =
                    b.baselineMs != null
                      ? `基线 ${Math.round(b.baselineMs)}ms · 丢包节点 ${b.lossCount} · 突增 ${b.spikeCount}`
                      : "暂无样本";
                  return <span key={idx} className={`aura-nq-fleet-bar ${cls}`} title={tip} />;
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="aura-toolbar">
        <div className="aura-pills">
          <button
            type="button"
            className={`aura-pill-btn ${groupBy === "isp" ? "is-active" : ""}`}
            onClick={() => setGroupBy("isp")}
          >
            按运营商合并
          </button>
          <button
            type="button"
            className={`aura-pill-btn ${groupBy === "target" ? "is-active" : ""}`}
            onClick={() => setGroupBy("target")}
          >
            按全部探测点展开
          </button>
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
              className="aura-search-clear"
              aria-label="清除搜索"
              onClick={() => setSearch("")}
            >
              <X size={12} />
            </button>
          ) : null}
        </div>
      </div>

      {data && compareSids.length >= 2 && (
        <CompareDrawer
          sids={compareSids}
          range={range}
          endAt={data.endAt}
          onClear={() => setCompareSids([])}
        />
      )}

      {res.phase === "loading" && !data ? (
        <div className="cw-skel-panel" style={{ height: 340 }} />
      ) : !data || data.nodes.length === 0 ? (
        <div className="aura-empty">当前筛选条件下暂无网络质量数据</div>
      ) : (
        <div
          key={`${range}:${groupBy}:${issuesOnly ? "1" : "0"}:${peakMode ? "p" : "a"}`}
          className="aura-nq-scroll cw-panel-swap"
        >
          <div className="aura-nq-matrix">
            <div className="aura-nq-head" style={{ gridTemplateColumns }}>
              <div className="aura-nq-cell aura-nq-sticky">节点</div>
              <button
                type="button"
                className={`aura-nq-cell aura-nq-sort ${sortCol?.by === "latency" && !sortCol.id ? "is-sorted" : ""}`}
                onClick={() => toggleSort(undefined)}
              >
                <span>综合延迟</span>
                {sortCol?.by === "latency" && !sortCol.id &&
                  (sortCol.dir === "asc" ? (
                    <ArrowUp size={11} className="tone-gold" />
                  ) : (
                    <ArrowDown size={11} className="tone-gold" />
                  ))}
              </button>
              {columns.map((col) => {
                const active = sortCol?.by === "latency" && sortCol.id === col.id;
                return (
                  <button
                    key={col.id}
                    type="button"
                    className={`aura-nq-cell aura-nq-sort ${active ? "is-sorted" : ""}`}
                    onClick={() => toggleSort(col.id)}
                  >
                    <span>{col.name}</span>
                    {active &&
                      (sortCol?.dir === "asc" ? (
                        <ArrowUp size={11} className="tone-gold" />
                      ) : (
                        <ArrowDown size={11} className="tone-gold" />
                      ))}
                  </button>
                );
              })}
            </div>

            {data.nodes.map((node) => {
              const isOpen = expandedSid === node.sid;
              const isCompared = compareSids.includes(node.sid);
              const rowReadings = data.columnReadings[node.sid] ?? {};
              return (
                <div key={node.sid} className="aura-nq-group">
                  <div
                    className={`aura-nq-row ${isOpen ? "is-open" : ""}`}
                    style={{ gridTemplateColumns }}
                    onClick={() => setExpandedSid(isOpen ? null : node.sid)}
                  >
                    <div className="aura-nq-cell aura-nq-sticky aura-nq-node">
                      <button
                        type="button"
                        className={`aura-nq-chk ${isCompared ? "is-checked" : ""}`}
                        aria-label={isCompared ? "取消勾选对比" : "勾选加入对比"}
                        title="勾选 2~6 台节点进行横向对比"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCompare(node.sid);
                        }}
                      />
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
                      {node.summary.reading.latencyMs != null
                        ? `${Math.round(node.summary.reading.latencyMs)}ms`
                        : "—"}
                      {node.summary.reading.lossPct != null ? (
                        <span className="tone-muted" style={{ fontSize: 10.5 }}>
                          {" "}
                          {node.summary.reading.lossPct.toFixed(1)}%
                        </span>
                      ) : null}
                    </div>

                    {columns.map((col) => {
                      const r = rowReadings[col.id];
                      return (
                        <div
                          key={col.id}
                          className={`aura-nq-cell tone-${pingTone(r?.latencyMs, r?.latencySeverity)}`}
                        >
                          {r?.latencyMs != null ? `${Math.round(r.latencyMs)}ms` : "—"}
                          {r?.lossPct != null && r.lossPct >= 0.1 ? (
                            <span
                              className={r.lossPct >= 5 ? "tone-bad" : "tone-warn"}
                              style={{ fontSize: 10.5 }}
                            >
                              {" "}
                              ({r.lossPct.toFixed(1)}%)
                            </span>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  <div className={`aura-nq-accordion ${isOpen ? "is-open" : ""}`}>
                    <div className="aura-nq-accordion-inner">
                      {isOpen && (
                        <ExpandedNodeSeries
                          sid={node.sid}
                          range={range}
                          endAt={data.endAt}
                          groupBy={groupBy}
                          targetNameById={targetNameById}
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </main>
  );
}
