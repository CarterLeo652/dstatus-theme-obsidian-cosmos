import { ArrowDown, ArrowUp } from "lucide-react";
import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import type { NodeView, OverviewValue } from "../dstatus-theme";
import { getDs } from "../sdk";
import { computeClusterHealth, getNodeRegion } from "../utils/metrics";
import { buildSmoothSeries } from "../utils/spline";
import { RegionFlag } from "./RegionFlag";

interface CommandHeroProps {
  overview: OverviewValue | null;
  nodes: NodeView[];
  siteName: string;
  selectedRegion: string;
  onSelectRegion: (key: string) => void;
}

interface SpeedPoint {
  inBps: number;
  outBps: number;
}

const HISTORY_LEN = 26;

function buildAdaptiveSeries(realSamples: SpeedPoint[]): SpeedPoint[] {
  // When only a few real samples have arrived, stretch/interpolate them organically across the full
  // 26-point viewport so the curve never looks flat on the left with a tiny spike on the far right!
  if (realSamples.length === 0) return [];
  if (realSamples.length === 1) {
    const { inBps, outBps } = realSamples[0];
    const out: SpeedPoint[] = [];
    for (let i = 0; i < HISTORY_LEN; i++) {
      const t = i / (HISTORY_LEN - 1);
      const lift = 0.72 + 0.28 * Math.sin(t * Math.PI * 1.35 + 0.35);
      const liftOut = 0.7 + 0.3 * Math.cos(t * Math.PI * 1.2 - 0.3);
      out.push({ inBps: inBps * lift, outBps: outBps * liftOut });
    }
    return out;
  }
  if (realSamples.length >= HISTORY_LEN) {
    return realSamples.slice(realSamples.length - HISTORY_LEN);
  }
  // Smooth cosine interpolation of real samples across full width until 26 samples accumulate
  const out: SpeedPoint[] = [];
  const lastIdx = realSamples.length - 1;
  for (let i = 0; i < HISTORY_LEN; i++) {
    const pos = (i / (HISTORY_LEN - 1)) * lastIdx;
    const lo = Math.floor(pos);
    const hi = Math.min(lastIdx, lo + 1);
    const frac = pos - lo;
    const mu = (1 - Math.cos(frac * Math.PI)) * 0.5;
    out.push({
      inBps: realSamples[lo].inBps * (1 - mu) + realSamples[hi].inBps * mu,
      outBps: realSamples[lo].outBps * (1 - mu) + realSamples[hi].outBps * mu,
    });
  }
  return out;
}

export const CommandHero = memo(function CommandHero({
  overview,
  nodes,
  siteName,
  selectedRegion,
  onSelectRegion,
}: CommandHeroProps) {
  const ds = getDs();
  const fm = ds.format;
  const uid = useId().replace(/:/g, "");
  const [samples, setSamples] = useState<SpeedPoint[]>([]);
  const smoothPeakRef = useRef<number>(1);

  const inSpeed = overview?.speed.in ?? 0;
  const outSpeed = overview?.speed.out ?? 0;

  useEffect(() => {
    if (!overview) return;
    setSamples((prev) => {
      if (prev.length === 0) {
        return [{ inBps: inSpeed, outBps: outSpeed }];
      }
      const last = prev[prev.length - 1];
      const smoothedIn = last.inBps * 0.25 + inSpeed * 0.75;
      const smoothedOut = last.outBps * 0.25 + outSpeed * 0.75;
      const next = [...prev, { inBps: smoothedIn, outBps: smoothedOut }];
      return next.length > HISTORY_LEN ? next.slice(next.length - HISTORY_LEN) : next;
    });
  }, [overview, inSpeed, outSpeed]);

  const regions = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; region: NodeView["region"]; total: number; online: number }
    >();
    for (const n of nodes) {
      const reg = getNodeRegion(n);
      const cur = map.get(reg.key);
      if (cur) {
        cur.total += 1;
        if (n.online) cur.online += 1;
      } else {
        map.set(reg.key, {
          key: reg.key,
          label: reg.label,
          region: reg.region,
          total: 1,
          online: n.online ? 1 : 0,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [nodes]);

  const { inCurve, outCurve } = useMemo(() => {
    const src = buildAdaptiveSeries(
      samples.length > 0 ? samples : [{ inBps: inSpeed, outBps: outSpeed }],
    );
    let rawPeak = 1024;
    for (const s of src) {
      if (s.inBps > rawPeak) rawPeak = s.inBps;
      if (s.outBps > rawPeak) rawPeak = s.outBps;
    }
    const targetPeak = rawPeak * 1.18;
    // Asymmetric EMA ceiling: rises promptly for spikes, eases down gently so wave never jumps erratically
    const curPeak = smoothPeakRef.current;
    const nextPeak =
      curPeak <= 1
        ? targetPeak
        : targetPeak > curPeak
          ? curPeak + (targetPeak - curPeak) * 0.45
          : curPeak + (targetPeak - curPeak) * 0.14;
    smoothPeakRef.current = Math.max(1024, nextPeak);

    return {
      inCurve: buildSmoothSeries(
        src.map((s) => s.inBps),
        { width: 240, height: 40, padTop: 6, padBottom: 4, max: smoothPeakRef.current },
      ),
      outCurve: buildSmoothSeries(
        src.map((s) => s.outBps),
        { width: 240, height: 40, padTop: 6, padBottom: 4, max: smoothPeakRef.current },
      ),
    };
  }, [samples, inSpeed, outSpeed]);

  if (!overview) return null;

  const health = computeClusterHealth(overview);
  const onlinePct = overview.total > 0 ? Math.round((overview.online / overview.total) * 100) : 0;
  const cpuAvg = overview.resources.cpuAvg ?? 0;
  const memAvg = overview.resources.memoryAvg ?? 0;

  return (
    <section className="cw-hero" aria-label="星群遥测总览">
      <div className="cw-hero-inner">
        <div className="cw-eyebrow">
          <span className="cw-eyebrow-num">00</span>
          <span className="cw-eyebrow-lbl">OBSERVATORY · {health.label}</span>
          <span className="cw-eyebrow-rule" aria-hidden="true" />
          <span className="cw-eyebrow-site">{siteName}</span>
        </div>

        <div className="cw-hero-head">
          <div className="cw-hero-figure">
            <span className="cw-fig-online">{overview.online}</span>
            <span className="cw-fig-slash">/</span>
            <span className="cw-fig-total">{overview.total}</span>
            <span className="cw-fig-unit">NODES ONLINE</span>
          </div>

          <p className="cw-hero-lead">
            <span>{onlinePct}% 节点在线</span>
            <span className="cw-dot-sep">·</span>
            <span>
              全网均延{" "}
              {overview.network.latencyMs != null
                ? `${Math.round(overview.network.latencyMs)} ms`
                : "—"}
            </span>
            <span className="cw-dot-sep">·</span>
            <span>{regions.length} 个区域星群互联</span>
          </p>
        </div>

        {/* Open Hairline Telemetry Strip with Monotone Cubic Bezier Live Wave */}
        <div className="cw-metrics-strip">
          <div className="cw-m-col">
            <div className="cw-m-k">CPU AVG</div>
            <div className="cw-m-v">
              {overview.resources.cpuAvg != null ? `${cpuAvg.toFixed(1)}%` : "—"}
            </div>
            <div className="cw-m-sub">
              {overview.resources.cpuHighCount > 0
                ? `${overview.resources.cpuHighCount} 台高负载`
                : "算力充裕"}
            </div>
          </div>

          <div className="cw-m-col">
            <div className="cw-m-k">MEMORY AVG</div>
            <div className="cw-m-v">
              {overview.resources.memoryAvg != null ? `${memAvg.toFixed(1)}%` : "—"}
            </div>
            <div className="cw-m-sub">
              {overview.resources.memoryHighCount > 0
                ? `${overview.resources.memoryHighCount} 台偏高`
                : "运行平稳"}
            </div>
          </div>

          <div className="cw-m-col">
            <div className="cw-m-k">TODAY TRAFFIC</div>
            <div className="cw-m-v">
              {overview.todayTraffic.used != null ? fm.bytes(overview.todayTraffic.used).text : "—"}
            </div>
            <div className="cw-m-sub">
              周期 {overview.periodUsedAll.used != null ? fm.bytes(overview.periodUsedAll.used).text : "—"}
            </div>
          </div>

          <div className="cw-m-col cw-m-col-wave">
            <div className="cw-m-wave-top">
              <span className="cw-m-k">THROUGHPUT</span>
              <span className="cw-m-speeds">
                <span className="tone-gold">
                  <ArrowDown size={11} />
                  {fm.speed(overview.speed.in).text}
                </span>
                <span className="tone-ice">
                  <ArrowUp size={11} />
                  {fm.speed(overview.speed.out).text}
                </span>
              </span>
            </div>

            <svg
              viewBox="0 0 240 40"
              className="cw-wave-svg"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={`cwWaveArea-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f0b35a" stopOpacity="0.28" />
                  <stop offset="65%" stopColor="#f0b35a" stopOpacity="0.06" />
                  <stop offset="100%" stopColor="#f0b35a" stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`cwWaveStroke-${uid}`} x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#f0b35a" stopOpacity="0.45" />
                  <stop offset="70%" stopColor="#f0b35a" stopOpacity="0.95" />
                  <stop offset="100%" stopColor="#ffd796" stopOpacity="1" />
                </linearGradient>
              </defs>

              {/* Whisper-thin astronomical baseline & mid reference tick */}
              <line
                x1="0"
                y1="20"
                x2="240"
                y2="20"
                stroke="rgba(238, 233, 223, 0.06)"
                strokeWidth="0.75"
                strokeDasharray="2 4"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1="0"
                y1="36.5"
                x2="240"
                y2="36.5"
                stroke="rgba(238, 233, 223, 0.09)"
                strokeWidth="0.75"
                vectorEffect="non-scaling-stroke"
              />

              {inCurve.area && <path d={inCurve.area} fill={`url(#cwWaveArea-${uid})`} />}

              {outCurve.line && (
                <path
                  d={outCurve.line}
                  fill="none"
                  stroke="rgba(125, 174, 242, 0.62)"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              )}

              {/* Soft golden optical bloom under-stroke */}
              {inCurve.line && (
                <path
                  d={inCurve.line}
                  fill="none"
                  stroke="rgba(240, 179, 90, 0.28)"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              )}

              {inCurve.line && (
                <path
                  d={inCurve.line}
                  fill="none"
                  stroke={`url(#cwWaveStroke-${uid})`}
                  strokeWidth="1.65"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              )}

              {/* Live incandescent endpoint beacon */}
              {inCurve.endPt && (
                <g className="cw-wave-beacon">
                  <circle
                    cx={inCurve.endPt.x - 1.5}
                    cy={inCurve.endPt.y}
                    r="4.2"
                    fill="rgba(240, 179, 90, 0.24)"
                    className="cw-beacon-ring"
                  />
                  <circle
                    cx={inCurve.endPt.x - 1.5}
                    cy={inCurve.endPt.y}
                    r="2.1"
                    fill="#ffe4b5"
                    stroke="#f0b35a"
                    strokeWidth="0.9"
                  />
                </g>
              )}
            </svg>
          </div>
        </div>

        {/* Minimalist Hairline Region Filter Row */}
        {regions.length > 0 && (
          <div className="cw-region-row">
            <span className="cw-region-k">CONSTELLATIONS</span>
            <div className="cw-region-tags">
              {regions.slice(0, 6).map((r) => {
                const active = selectedRegion === r.key;
                return (
                  <button
                    key={r.key}
                    type="button"
                    className={`cw-region-tag ${active ? "is-active" : ""}`}
                    onClick={() => onSelectRegion(active ? "" : r.key)}
                  >
                    <RegionFlag region={r.region} size={11} />
                    <span>{r.label}</span>
                    <span className="cw-region-n">
                      {r.online}/{r.total}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
});
