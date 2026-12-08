import { ArrowDown, ArrowUp } from "lucide-react";
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { NodeView, ThemeConfig } from "../dstatus-theme";
import { getDs, useResource } from "../sdk";
import { computeClusterHealth, getNodeRegion } from "../utils/metrics";
import { buildScrollingSpline } from "../utils/spline";
import { RegionFlag } from "./RegionFlag";
import { SmoothValue } from "./SmoothTelemetry";
import { StarMapGlobe } from "./StarMapGlobe";

interface CommandHeroProps {
  nodes: NodeView[];
  siteName: string;
  showRegions: boolean;
  showLatency: boolean;
  regionMap: ThemeConfig["home"]["regionMap"];
  selectedRegion: string;
  onSelectRegion: (key: string) => void;
}

interface SpeedPoint {
  inBps: number;
  outBps: number;
}

const HISTORY_LEN = 26;
const BUFFER_LEN = HISTORY_LEN + 3;
const WAVE_W = 240;
const WAVE_H = 40;
const WAVE_Y_EXP = 0.42;

function seedInitialBuffer(inBps: number, outBps: number): SpeedPoint[] {
  const out: SpeedPoint[] = [];
  for (let i = 0; i < BUFFER_LEN; i++) {
    const progress = i / (BUFFER_LEN - 1);
    // Gentle organic undulation that tapers smoothly to the exact live sample on the right
    const settle = Math.max(0, 1 - Math.max(0, (progress - 0.72) / 0.28));
    const liftIn = 1 - 0.14 * settle * (0.5 + 0.5 * Math.sin(progress * Math.PI * 2.1 + 0.4));
    const liftOut = 1 - 0.16 * settle * (0.5 + 0.5 * Math.cos(progress * Math.PI * 1.8 - 0.3));
    out.push({ inBps: inBps * liftIn, outBps: outBps * liftOut });
  }
  return out;
}

interface WaveAnimState {
  buffer: SpeedPoint[];
  scrollOffset: number;
  displayPeak: number;
  targetIn: number;
  targetOut: number;
  dispIn: number;
  dispOut: number;
  lastTickAt: number;
  tickIntervalMs: number;
  lastInText: string;
  lastOutText: string;
  dirty: boolean;
}

export const CommandHero = memo(function CommandHero({
  nodes,
  siteName,
  showRegions,
  showLatency,
  regionMap,
  selectedRegion,
  onSelectRegion,
}: CommandHeroProps) {
  const ds = getDs();
  const fm = ds.format;
  const overviewRes = useResource(ds.overview);
  const overview = overviewRes.data;
  const uid = useId().replace(/:/g, "");
  const [hoveredRegion, setHoveredRegion] = useState("");
  const wakeWaveRef = useRef<(() => void) | null>(null);

  const waveRef = useRef<WaveAnimState>({
    buffer: [],
    scrollOffset: 0,
    displayPeak: 1024,
    targetIn: 0,
    targetOut: 0,
    dispIn: 0,
    dispOut: 0,
    lastTickAt: 0,
    tickIntervalMs: 1100,
    lastInText: "",
    lastOutText: "",
    dirty: true,
  });

  const inAreaRef = useRef<SVGPathElement | null>(null);
  const outLineRef = useRef<SVGPathElement | null>(null);
  const inBloomRef = useRef<SVGPathElement | null>(null);
  const inLineRef = useRef<SVGPathElement | null>(null);
  const beaconHaloRef = useRef<SVGCircleElement | null>(null);
  const beaconCoreRef = useRef<SVGCircleElement | null>(null);
  const inSpeedTextRef = useRef<HTMLSpanElement | null>(null);
  const outSpeedTextRef = useRef<HTMLSpanElement | null>(null);
  const initialInTextRef = useRef<string | null>(null);
  const initialOutTextRef = useRef<string | null>(null);

  const hasOverview = overview != null;
  const inSpeed = overview?.speed.in ?? 0;
  const outSpeed = overview?.speed.out ?? 0;

  if (overview && initialInTextRef.current === null) {
    initialInTextRef.current = fm.speed(overview.speed.in).text;
    initialOutTextRef.current = fm.speed(overview.speed.out).text;
  }

  const paintWave = useCallback(() => {
    const st = waveRef.current;
    if (st.buffer.length < 2) return;

    const inCurve = buildScrollingSpline(
      st.buffer.map((s) => s.inBps),
      {
        width: WAVE_W,
        height: WAVE_H,
        visibleCount: HISTORY_LEN,
        scrollOffset: st.scrollOffset,
        padTop: 6,
        padBottom: 4,
        max: st.displayPeak,
        yExponent: WAVE_Y_EXP,
      },
    );
    const outCurve = buildScrollingSpline(
      st.buffer.map((s) => s.outBps),
      {
        width: WAVE_W,
        height: WAVE_H,
        visibleCount: HISTORY_LEN,
        scrollOffset: st.scrollOffset,
        padTop: 6,
        padBottom: 4,
        max: st.displayPeak,
        yExponent: WAVE_Y_EXP,
      },
    );

    if (inAreaRef.current) inAreaRef.current.setAttribute("d", inCurve.area);
    if (outLineRef.current) outLineRef.current.setAttribute("d", outCurve.line);
    if (inBloomRef.current) inBloomRef.current.setAttribute("d", inCurve.line);
    if (inLineRef.current) inLineRef.current.setAttribute("d", inCurve.line);

    if (inCurve.endPt) {
      const yStr = inCurve.endPt.y.toFixed(2);
      if (beaconHaloRef.current) beaconHaloRef.current.setAttribute("cy", yStr);
      if (beaconCoreRef.current) beaconCoreRef.current.setAttribute("cy", yStr);
    }

    const inText = fm.speed(Math.max(0, st.dispIn)).text;
    if (inSpeedTextRef.current && inText !== st.lastInText) {
      st.lastInText = inText;
      inSpeedTextRef.current.textContent = inText;
    }

    const outText = fm.speed(Math.max(0, st.dispOut)).text;
    if (outSpeedTextRef.current && outText !== st.lastOutText) {
      st.lastOutText = outText;
      outSpeedTextRef.current.textContent = outText;
    }
  }, [fm]);

  useEffect(() => {
    if (!overview) return;
    const st = waveRef.current;
    const now = performance.now();

    if (st.buffer.length === 0) {
      st.buffer = seedInitialBuffer(inSpeed, outSpeed);
      st.scrollOffset = 0;
      st.targetIn = inSpeed;
      st.targetOut = outSpeed;
      st.dispIn = inSpeed;
      st.dispOut = outSpeed;
      st.displayPeak = Math.max(1024, Math.max(inSpeed, outSpeed) * 1.26);
      st.lastTickAt = now;
      st.dirty = true;
      paintWave();
      return;
    }

    const elapsed = now - st.lastTickAt;
    if (elapsed < 180 && inSpeed === st.targetIn && outSpeed === st.targetOut) {
      return;
    }

    if (elapsed >= 350 && elapsed <= 5000) {
      const clamped = Math.max(750, Math.min(2500, elapsed));
      st.tickIntervalMs = st.tickIntervalMs * 0.72 + clamped * 0.28;
    }

    const last = st.buffer[st.buffer.length - 1];
    const smoothedIn = last.inBps * 0.2 + inSpeed * 0.8;
    const smoothedOut = last.outBps * 0.2 + outSpeed * 0.8;

    st.buffer.shift();
    st.buffer.push({ inBps: smoothedIn, outBps: smoothedOut });
    st.scrollOffset = Math.min(2.6, st.scrollOffset + 1);
    st.targetIn = inSpeed;
    st.targetOut = outSpeed;
    st.lastTickAt = now;
    st.dirty = true;

    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      const lastIdx = st.buffer.length - 1;
      const leftIdx = Math.max(0, lastIdx - (HISTORY_LEN - 1));
      let rawPeak = 1024;
      for (let i = leftIdx; i <= lastIdx; i++) {
        const s = st.buffer[i];
        if (s.inBps > rawPeak) rawPeak = s.inBps;
        if (s.outBps > rawPeak) rawPeak = s.outBps;
      }
      st.scrollOffset = 0;
      st.displayPeak = rawPeak * 1.2;
      st.dispIn = inSpeed;
      st.dispOut = outSpeed;
      st.dirty = false;
      paintWave();
    } else {
      wakeWaveRef.current?.();
    }
  }, [overview, inSpeed, outSpeed, paintWave]);

  // Demand-driven rAF loop: sleeps automatically with 0 CPU once spline & speed digits settle
  useEffect(() => {
    if (!hasOverview) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      paintWave();
      return;
    }

    let rafId = 0;
    let lastFrame = performance.now();

    const step = (now: number) => {
      rafId = 0;
      if (document.hidden) {
        lastFrame = now;
        return;
      }

      const st = waveRef.current;
      if (st.buffer.length < 2) {
        lastFrame = now;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
      lastFrame = now;

      const lastIdx = st.buffer.length - 1;
      const leftIdx = Math.max(0, Math.floor(lastIdx - (HISTORY_LEN - 1) - st.scrollOffset));
      let rawPeak = 1024;
      for (let i = leftIdx; i <= lastIdx; i++) {
        const s = st.buffer[i];
        if (s.inBps > rawPeak) rawPeak = s.inBps;
        if (s.outBps > rawPeak) rawPeak = s.outBps;
      }
      const targetPeak = Math.max(1024, rawPeak * 1.2);

      const peakDiff = targetPeak - st.displayPeak;
      const inDiff = st.targetIn - st.dispIn;
      const outDiff = st.targetOut - st.dispOut;

      const moving =
        st.dirty ||
        st.scrollOffset > 0.0005 ||
        Math.abs(peakDiff) > Math.max(2, st.displayPeak * 0.0015) ||
        Math.abs(inDiff) > 0.5 ||
        Math.abs(outDiff) > 0.5;

      if (!moving) return;

      if (st.scrollOffset > 0.0005) {
        const baseRate = 1000 / Math.max(650, st.tickIntervalMs);
        let speed = baseRate;
        if (st.scrollOffset > 1.05) {
          speed *= 1 + (st.scrollOffset - 1.05) * 1.35;
        } else if (st.scrollOffset < 0.16) {
          speed *= Math.max(0.18, st.scrollOffset / 0.16);
        }
        st.scrollOffset = Math.max(0, st.scrollOffset - speed * dt);
        if (st.scrollOffset < 0.0005) st.scrollOffset = 0;
      }

      const peakRate = peakDiff > 0 ? 4.5 : 2.4;
      st.displayPeak += peakDiff * (1 - Math.exp(-dt * peakRate));
      if (Math.abs(targetPeak - st.displayPeak) <= Math.max(2, st.displayPeak * 0.0015)) {
        st.displayPeak = targetPeak;
      }

      const numAlpha = 1 - Math.exp(-dt * 7.2);
      st.dispIn += inDiff * numAlpha;
      st.dispOut += outDiff * numAlpha;
      if (Math.abs(st.targetIn - st.dispIn) <= 0.5) st.dispIn = st.targetIn;
      if (Math.abs(st.targetOut - st.dispOut) <= 0.5) st.dispOut = st.targetOut;

      st.dirty = false;
      paintWave();

      const stillMoving =
        st.scrollOffset > 0.0005 ||
        Math.abs(targetPeak - st.displayPeak) > Math.max(2, st.displayPeak * 0.0015) ||
        Math.abs(st.targetIn - st.dispIn) > 0.5 ||
        Math.abs(st.targetOut - st.dispOut) > 0.5;

      if (stillMoving) {
        rafId = requestAnimationFrame(step);
      }
    };

    const wake = () => {
      if (rafId || document.hidden) return;
      lastFrame = performance.now();
      rafId = requestAnimationFrame(step);
    };

    const onVisibility = () => {
      if (!document.hidden && waveRef.current.buffer.length >= 2) {
        wake();
      }
    };

    wakeWaveRef.current = wake;
    document.addEventListener("visibilitychange", onVisibility);
    paintWave();
    wake();

    return () => {
      wakeWaveRef.current = null;
      document.removeEventListener("visibilitychange", onVisibility);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [hasOverview, paintWave]);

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

  if (!overview) return null;

  const health = computeClusterHealth(overview);
  const onlinePct = overview.total > 0 ? Math.round((overview.online / overview.total) * 100) : 0;
  const showGlobe = showRegions && regionMap.enabled && regionMap.showMap && regions.length > 0;

  return (
    <section className="cw-hero" aria-label="星群遥测总览">
      <div className="cw-hero-inner">
        <div className={`cw-hero-top ${showGlobe ? "has-globe" : ""}`}>
          <div className="cw-hero-left">
            <div className="cw-eyebrow">
              <span className="cw-eyebrow-num">00</span>
              <span className="cw-eyebrow-lbl">OBSERVATORY · {health.label}</span>
              <span className="cw-eyebrow-rule" aria-hidden="true" />
              <span className="cw-eyebrow-site">{siteName}</span>
            </div>

            <div className="cw-hero-head">
              <div className="cw-hero-figure">
                <SmoothValue
                  value={overview.online}
                  format={(v) => String(Math.round(v))}
                  epsilon={0.08}
                  className="cw-fig-online"
                />
                <span className="cw-fig-slash">/</span>
                <SmoothValue
                  value={overview.total}
                  format={(v) => String(Math.round(v))}
                  epsilon={0.08}
                  className="cw-fig-total"
                />
                <span className="cw-fig-unit">NODES ONLINE</span>
              </div>

              <p className="cw-hero-lead">
                <span>
                  <SmoothValue
                    value={onlinePct}
                    format={(v) => `${Math.round(v)}%`}
                    epsilon={0.08}
                  />{" "}
                  节点在线
                </span>
                {showLatency && (
                  <>
                    <span className="cw-dot-sep">·</span>
                    <span>
                      全网均延{" "}
                      <SmoothValue
                        value={overview.network.latencyMs}
                        format={(v) => fm.latency(Math.max(0, v)).text}
                        epsilon={0.08}
                      />
                    </span>
                  </>
                )}
                {showRegions && regions.length > 0 && (
                  <>
                    <span className="cw-dot-sep">·</span>
                    <span>{regions.length} 个区域星群互联</span>
                  </>
                )}
              </p>
            </div>

            {/* Minimalist Hairline Region Filter Row */}
            {showRegions && regions.length > 0 && (
              <div className="cw-region-row">
                <span className="cw-region-k">CONSTELLATIONS</span>
                <div className="cw-region-tags">
                  {regions.map((r) => {
                    const active = selectedRegion === r.key;
                    return (
                      <button
                        key={r.key}
                        type="button"
                        className={`cw-region-tag ${active ? "is-active" : ""}`}
                        onClick={() => onSelectRegion(active ? "" : r.key)}
                        onPointerEnter={() => setHoveredRegion(r.key)}
                        onPointerLeave={() => setHoveredRegion("")}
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

          {showGlobe && (
            <StarMapGlobe
              nodes={nodes}
              regionMap={regionMap}
              selectedRegion={selectedRegion}
              hoveredRegion={hoveredRegion}
              onSelectRegion={onSelectRegion}
            />
          )}
        </div>

        {/* Open Hairline Telemetry Strip with Monotone Cubic Bezier Live Wave */}
        <div className="cw-metrics-strip">
          <div className="cw-m-col">
            <div className="cw-m-k">CPU AVG</div>
            <div className="cw-m-v">
              <SmoothValue
                value={overview.resources.cpuAvg}
                format={(v) => `${Math.max(0, v).toFixed(1)}%`}
                epsilon={0.03}
              />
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
              <SmoothValue
                value={overview.resources.memoryAvg}
                format={(v) => `${Math.max(0, v).toFixed(1)}%`}
                epsilon={0.03}
              />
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
              <SmoothValue
                value={overview.todayTraffic.used}
                format={(v) => fm.bytes(Math.max(0, v)).text}
                epsilon={1}
              />
            </div>
            <div className="cw-m-sub">
              周期{" "}
              <SmoothValue
                value={overview.periodUsedAll.used}
                format={(v) => fm.bytes(Math.max(0, v)).text}
                epsilon={1}
              />
            </div>
          </div>

          <div className="cw-m-col cw-m-col-wave">
            <div className="cw-m-wave-top">
              <span className="cw-m-k">THROUGHPUT</span>
              <span className="cw-m-speeds">
                <span className="tone-gold">
                  <ArrowDown size={11} />
                  <span ref={inSpeedTextRef}>{initialInTextRef.current}</span>
                </span>
                <span className="tone-ice">
                  <ArrowUp size={11} />
                  <span ref={outSpeedTextRef}>{initialOutTextRef.current}</span>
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
                <clipPath id={`cwWaveClip-${uid}`}>
                  <rect x="0" y="-8" width="240" height="56" />
                </clipPath>
                <linearGradient
                  id={`cwWaveArea-${uid}`}
                  gradientUnits="userSpaceOnUse"
                  x1="0"
                  y1="6"
                  x2="0"
                  y2="38"
                >
                  <stop offset="0%" stopColor="#f0b35a" stopOpacity="0.28" />
                  <stop offset="65%" stopColor="#f0b35a" stopOpacity="0.06" />
                  <stop offset="100%" stopColor="#f0b35a" stopOpacity="0" />
                </linearGradient>
                <linearGradient
                  id={`cwWaveStroke-${uid}`}
                  gradientUnits="userSpaceOnUse"
                  x1="0"
                  y1="0"
                  x2="240"
                  y2="0"
                >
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

              <g clipPath={`url(#cwWaveClip-${uid})`}>
                <path ref={inAreaRef} fill={`url(#cwWaveArea-${uid})`} />

                <path
                  ref={outLineRef}
                  fill="none"
                  stroke="#7daef2"
                  strokeOpacity="0.82"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />

                {/* Soft golden optical bloom under-stroke */}
                <path
                  ref={inBloomRef}
                  fill="none"
                  stroke="rgba(240, 179, 90, 0.28)"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />

                <path
                  ref={inLineRef}
                  fill="none"
                  stroke={`url(#cwWaveStroke-${uid})`}
                  strokeWidth="1.65"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </g>

              {/* Live incandescent endpoint beacon */}
              <g className="cw-wave-beacon">
                <circle
                  ref={beaconHaloRef}
                  cx={WAVE_W - 1.5}
                  cy={WAVE_H - 6}
                  r="4.2"
                  fill="rgba(240, 179, 90, 0.24)"
                  className="cw-beacon-ring"
                />
                <circle
                  ref={beaconCoreRef}
                  cx={WAVE_W - 1.5}
                  cy={WAVE_H - 6}
                  r="2.1"
                  fill="#ffe4b5"
                  stroke="#f0b35a"
                  strokeWidth="0.9"
                />
              </g>
            </svg>
          </div>
        </div>
      </div>
    </section>
  );
});
