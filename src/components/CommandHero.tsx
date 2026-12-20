import { reduceMotion, resolveMapDisplay, useThemeSettings } from "../themeSettings";
import { ArrowDown, ArrowUp } from "lucide-react";
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import type { DStatusTheme, NetworkView, OverviewValue, ThemeConfig } from "../dstatus-theme";
import { getDs, useResource, useStore } from "../sdk";
import { getNodeRegion } from "../utils/metrics";
import { buildScrollingSpline } from "../utils/spline";
import { ChartPoint } from "./ChartPoint";
import { getOverviewHealth, HomeHealth } from "./HomeHealth";
import { ResourceNotice } from "./ResourceNotice";
import { RegionFlag } from "./RegionFlag";
import { MetricValue, SmoothValue } from "./SmoothTelemetry";
import { StarMapGlobe } from "./StarMapGlobe";

const mobileLayout = window.matchMedia("(max-width: 780px)");
function subscribeLayout(notify: () => void) {
  mobileLayout.addEventListener("change", notify);
  return () => mobileLayout.removeEventListener("change", notify);
}

interface CommandHeroProps {
  config: ThemeConfig;
  showRegions: boolean;
  showNetwork: boolean;
  networkMap: Record<string, NetworkView>;
  selectedRegions: string[];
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
const REGION_HOVER_MS = 150;
const REGION_LEAVE_MS = 200;
const REGION_HOVER_TOLERANCE = 4;

function initialPeak(inSpeed: number, outSpeed: number) {
  return Math.max(1024, Math.max(inSpeed, outSpeed) * 1.26);
}

interface WaveAnimState {
  buffer: SpeedPoint[];
  scrollOffset: number;
  displayPeak: number;
  lastReceivedAt: number | null;
  cachedSample: { receivedAt: number | null; data: OverviewValue | null } | null;
  lastTickAt: number;
  tickIntervalMs: number;
  dirty: boolean;
}

function targetWavePeak(st: WaveAnimState) {
  const left = Math.max(0, Math.floor(st.buffer.length - HISTORY_LEN - st.scrollOffset));
  let peak = 1024;
  for (let i = left; i < st.buffer.length; i++) {
    const sample = st.buffer[i];
    peak = Math.max(peak, sample.inBps, sample.outBps);
  }
  return peak * 1.2;
}

// The SDK store outlives the routed homepage. Only actual samples are retained.
const waveSessions = new WeakMap<DStatusTheme["overview"], WaveAnimState>();

function getWaveSession(store: DStatusTheme["overview"]): WaveAnimState {
  let session = waveSessions.get(store);
  if (!session) {
    session = {
      buffer: [], scrollOffset: 0, displayPeak: 1024, lastReceivedAt: null,
      cachedSample: null, lastTickAt: 0, tickIntervalMs: 1100, dirty: true,
    };
    waveSessions.set(store, session);
  }
  return session;
}

function OnlineCount({ count }: { count: number }) {
  const previous = useRef(count);
  const numberRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (previous.current === count) return;
    previous.current = count;
    if (reduceMotion()) return;
    const node = numberRef.current!;
    node.classList.add("cw-online-roll");
    const clear = () => node.classList.remove("cw-online-roll");
    node.addEventListener("animationend", clear, { once: true });
    node.addEventListener("animationcancel", clear, { once: true });
    return () => {
      node.removeEventListener("animationend", clear);
      node.removeEventListener("animationcancel", clear);
    };
  }, [count]);
  return <span key={count} ref={numberRef} className="cw-fig-online">{count}</span>;
}

export const CommandHero = memo(function CommandHero({
  config,
  showRegions,
  showNetwork,
  networkMap,
  selectedRegions,
  onSelectRegion,
}: CommandHeroProps) {
  const ds = getDs();
  const fm = ds.format;
  const settings = useThemeSettings();
  const mobile = useSyncExternalStore(subscribeLayout, () => mobileLayout.matches);
  const regionMap = useMemo(() => resolveMapDisplay(config.home, settings, mobile), [config.home, settings, mobile]);
  const showWave = settings.showMetrics && settings.showThroughput;
  const overviewRes = useResource(ds.overview);
  const overview = overviewRes.data;
  const homeHealth = getOverviewHealth(overview);
  const connection = useStore(ds.connection);
  const wave = useMemo(() => getWaveSession(ds.overview), [ds.overview]);
  const live = (connection.state === "live" || connection.state === "fallback-http")
    && !connection.paused && overviewRes.freshness === "live";
  // Reconnecting may re-emit cached values; receivedAt only has second precision.
  const cached = wave.cachedSample;
  const hasLiveSample = live && overview !== null && (!cached
    || overviewRes.receivedAt !== cached.receivedAt
    || overview.online !== cached.data?.online
    || overview.total !== cached.data?.total
    || overview.todayTraffic.used !== cached.data?.todayTraffic.used
    || overview.speed.in !== cached.data?.speed.in
    || overview.speed.out !== cached.data?.speed.out);
  useLayoutEffect(() => {
    if (!live) wave.cachedSample = { receivedAt: overviewRes.receivedAt, data: overview };
    else if (hasLiveSample) wave.cachedSample = null;
  }, [wave, live, hasLiveSample, overviewRes.receivedAt, overview]);
  const LiveValue = hasLiveSample ? SmoothValue : MetricValue;
  const uid = useId().replace(/:/g, "");
  const healthLabelId = `cw-health-${uid}`;
  const selectedRegion = selectedRegions[0] ?? "";
  const [hoveredRegion, setHoveredRegion] = useState("");
  const regionHoverTimer = useRef<number | undefined>(undefined);
  const regionHoverPoint = useRef<{ x: number; y: number } | null>(null);
  const wakeWaveRef = useRef<(() => void) | null>(null);

  const waveSvgRef = useRef<SVGSVGElement | null>(null);
  const inAreaRef = useRef<SVGPathElement | null>(null);
  const outLineRef = useRef<SVGPathElement | null>(null);
  const inBloomRef = useRef<SVGPathElement | null>(null);
  const inLineRef = useRef<SVGPathElement | null>(null);
  const beaconRef = useRef<SVGSVGElement | null>(null);

  const hasOverview = overview != null;
  const inSpeed = overview?.speed.in;
  const outSpeed = overview?.speed.out;

  const cancelRegionTimer = useCallback(() => {
    window.clearTimeout(regionHoverTimer.current);
    regionHoverPoint.current = null;
  }, []);

  const clearRegionPreview = useCallback(() => {
    cancelRegionTimer();
    setHoveredRegion("");
  }, [cancelRegionTimer]);

  useLayoutEffect(() => {
    clearRegionPreview();
  }, [clearRegionPreview, hasOverview, selectedRegion, regionMap?.view, settings.hoverRegion]);

  useEffect(() => {
    window.addEventListener("blur", clearRegionPreview);
    return () => {
      window.removeEventListener("blur", clearRegionPreview);
      cancelRegionTimer();
    };
  }, [cancelRegionTimer, clearRegionPreview]);

  const selectRegion = useCallback((key: string) => {
    clearRegionPreview();
    onSelectRegion(key);
  }, [clearRegionPreview, onSelectRegion]);

  function previewRegion(event: PointerEvent<HTMLButtonElement>, key: string) {
    if (!settings.hoverRegion || !regionMap) return;
    if (event.pointerType !== "mouse" || event.buttons !== 0 || key === hoveredRegion) return;
    if (regionMap.view === "2d") {
      setHoveredRegion(key);
      return;
    }
    const anchor = regionHoverPoint.current;
    const { clientX: x, clientY: y, currentTarget: button } = event;
    if (anchor && Math.hypot(x - anchor.x, y - anchor.y) < REGION_HOVER_TOLERANCE) return;
    cancelRegionTimer();
    regionHoverPoint.current = { x, y };
    regionHoverTimer.current = window.setTimeout(() => {
      if (button.isConnected && button.matches(":hover")) setHoveredRegion(key);
    }, REGION_HOVER_MS);
  }

  const paintWave = useCallback((samples = wave.buffer, peak = wave.displayPeak) => {
    const st = wave;
    // Extend the first observed level to the left edge while real history accumulates.
    const padding = Math.max(0, HISTORY_LEN + Math.ceil(st.scrollOffset) - samples.length);
    const points = samples.length && padding
      ? [...Array<SpeedPoint>(padding).fill(samples[0]), ...samples]
      : samples;
    const inCurve = buildScrollingSpline(
      points.map((s) => s.inBps),
      {
        width: WAVE_W,
        height: WAVE_H,
        visibleCount: HISTORY_LEN,
        scrollOffset: st.scrollOffset,
        padTop: 6,
        padBottom: 4,
        max: peak,
        yExponent: WAVE_Y_EXP,
      },
    );
    const outCurve = buildScrollingSpline(
      points.map((s) => s.outBps),
      {
        width: WAVE_W,
        height: WAVE_H,
        visibleCount: HISTORY_LEN,
        scrollOffset: st.scrollOffset,
        padTop: 6,
        padBottom: 4,
        max: peak,
        yExponent: WAVE_Y_EXP,
      },
    );

    if (inAreaRef.current) inAreaRef.current.setAttribute("d", inCurve.area);
    if (outLineRef.current) outLineRef.current.setAttribute("d", outCurve.line);
    if (inBloomRef.current) inBloomRef.current.setAttribute("d", inCurve.line);
    if (inLineRef.current) inLineRef.current.setAttribute("d", inCurve.line);

    if (inCurve.endPt) {
      beaconRef.current?.setAttribute("y", `${100 * inCurve.endPt.y / WAVE_H}%`);
    }
  }, [wave]);

  useLayoutEffect(() => {
    const st = wave;
    if (overviewRes.availability !== "ok" || (hasOverview && (inSpeed == null || outSpeed == null))) {
      st.buffer = [];
      st.scrollOffset = 0;
      st.lastReceivedAt = null;
      paintWave();
      return;
    }
    if (inSpeed == null || outSpeed == null) return;
    if (!hasLiveSample) {
      // A cached reading is a static reference until the SDK delivers a live sample.
      if (st.buffer.length) paintWave();
      else paintWave([{ inBps: inSpeed, outBps: outSpeed }], initialPeak(inSpeed, outSpeed));
      return;
    }
    const latest = st.buffer[st.buffer.length - 1];
    if (latest && st.lastReceivedAt === overviewRes.receivedAt
      && latest.inBps === inSpeed && latest.outBps === outSpeed) {
      paintWave();
      return;
    }
    const now = performance.now();
    st.lastReceivedAt = overviewRes.receivedAt;

    if (st.buffer.length === 0) {
      st.buffer = [{ inBps: inSpeed, outBps: outSpeed }];
      st.scrollOffset = 0;
      st.displayPeak = initialPeak(inSpeed, outSpeed);
      st.lastTickAt = now;
      st.dirty = true;
      paintWave();
      return;
    }

    const elapsed = now - st.lastTickAt;
    if (elapsed >= 350 && elapsed <= 5000) {
      const clamped = Math.max(750, Math.min(2500, elapsed));
      st.tickIntervalMs = st.tickIntervalMs * 0.72 + clamped * 0.28;
    }

    if (st.buffer.length >= BUFFER_LEN) st.buffer.shift();
    st.buffer.push({ inBps: inSpeed, outBps: outSpeed });
    st.scrollOffset = Math.min(2.6, st.scrollOffset + 1);
    st.lastTickAt = now;
    st.dirty = true;

    if (wakeWaveRef.current) wakeWaveRef.current();
    else paintWave();
  }, [wave, showWave, hasOverview, hasLiveSample, overviewRes.availability, overviewRes.receivedAt, inSpeed, outSpeed, paintWave]);

  // Keep receiving samples offscreen, but only animate while the plot is visible.
  useEffect(() => {
    const svg = waveSvgRef.current;
    if (!svg || !hasOverview || !hasLiveSample) return;

    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let inView = true;
    let rafId = 0;
    let lastFrame = performance.now();

    const step = (now: number) => {
      rafId = 0;
      if (document.hidden || !inView) return;

      const st = wave;
      if (st.buffer.length < 2) {
        lastFrame = now;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
      lastFrame = now;

      const targetPeak = targetWavePeak(st);

      const peakDiff = targetPeak - st.displayPeak;

      const moving =
        st.dirty ||
        st.scrollOffset > 0.0005 ||
        Math.abs(peakDiff) > Math.max(2, st.displayPeak * 0.0015);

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

      st.dirty = false;
      paintWave();

      const stillMoving =
        st.scrollOffset > 0.0005 ||
        Math.abs(targetPeak - st.displayPeak) > Math.max(2, st.displayPeak * 0.0015);

      if (stillMoving) {
        rafId = requestAnimationFrame(step);
      }
    };

    const wake = (resume = false) => {
      if (rafId || document.hidden || !inView || wave.buffer.length < 2) return;
      // Don't replay a backlog of missed frames when scrolling back to the plot.
      if (settings.staticMotion || motion?.matches || (resume && wave.dirty)) {
        wave.scrollOffset = 0;
        wave.displayPeak = targetWavePeak(wave);
        wave.dirty = false;
        paintWave();
        return;
      }
      lastFrame = performance.now();
      rafId = requestAnimationFrame(step);
    };

    const onVisibility = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      wake(true);
    };

    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
      const visible = entries[entries.length - 1].isIntersecting;
      if (visible === inView) return;
      inView = visible;
      onVisibility();
    });
    observer?.observe(svg);
    wakeWaveRef.current = wake;
    document.addEventListener("visibilitychange", onVisibility);
    motion?.addEventListener("change", onVisibility);
    wake();

    return () => {
      wakeWaveRef.current = null;
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      motion?.removeEventListener("change", onVisibility);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [wave, hasOverview, hasLiveSample, paintWave, showWave, settings.staticMotion]);

  const regions = useMemo(() => (overview?.regions ?? []).map((region) => ({
    ...getNodeRegion({ region }),
    total: region.total,
    online: region.online,
    inSpeed: region.speed.in,
    outSpeed: region.speed.out,
  })).sort((a, b) => b.total - a.total), [overview?.regions]);

  if (!overview) {
    let message = overviewRes.phase === "loading" ? "正在读取节点概况…" : "暂无节点概况";
    if (overviewRes.availability !== "ok") message = fm.availability(overviewRes.availability).text;
    else if (overviewRes.error) message = fm.error(overviewRes.error).text;
    return <section className="aura-empty" aria-label="节点概况" role="status">{message}
      {overviewRes.availability === "ok" && overviewRes.error && <button type="button" className="aura-pill-btn" onClick={() => void overviewRes.refresh()}>重试</button>}
    </section>;
  }

  const onlinePct = overview.total > 0 ? Math.round((overview.online / overview.total) * 100) : 0;
  const showGlobe = regionMap && regions.length > 0;

  return (
    <section className="cw-hero" aria-label="星群遥测总览">
      <ResourceNotice resource={overviewRes} label="节点概况" />
      <div className="cw-hero-inner">
        <div className={`cw-hero-top ${showGlobe ? "has-globe" : ""}`}>
          <div className="cw-hero-left">
            <div className="cw-eyebrow">
              <span className="cw-eyebrow-num">00</span>
              <span className="cw-eyebrow-lbl">OBSERVATORY</span>
              {homeHealth.allClear && <span id={healthLabelId} className="cw-eyebrow-health" tabIndex={-1}>{homeHealth.health.label}</span>}
              <span className="cw-eyebrow-rule" aria-hidden="true" />
              <span className="cw-eyebrow-site">{config.site.name}</span>
            </div>

            <div className="cw-hero-head">
              <div className="cw-hero-figure">
                {hasLiveSample ? (
                  <OnlineCount key={overview.total} count={overview.online} />
                ) : (
                  <span className="cw-fig-online">{overview.online}</span>
                )}
                <span className="cw-fig-slash">/</span>
                <span className="cw-fig-total">{overview.total}</span>
                <span className="cw-fig-unit">NODES ONLINE</span>
              </div>

              <p className="cw-hero-lead">
                <span>
                  {overview.total ? `${onlinePct}% 节点在线` : "暂无在线率数据"}
                </span>
                {showNetwork && config.home.fields.latency && (
                  <>
                    <span className="cw-dot-sep">·</span>
                    <span>
                      全网均延{" "}
                      <MetricValue
                        value={overview.network.latencyMs}
                        format={(v) => fm.latency(Math.max(0, v)).text}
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
              <HomeHealth overview={overview} config={config} networkMap={networkMap} showNetwork={showNetwork} returnFocusId={healthLabelId} />
            </div>

            {/* Minimalist Hairline Region Filter Row */}
            {showRegions && regions.length > 0 && (
              <div className="cw-region-row">
                <span className="cw-region-k">CONSTELLATIONS</span>
                <div
                  className="cw-region-tags"
                  onPointerEnter={(event) => {
                    if (event.pointerType === "mouse") cancelRegionTimer();
                  }}
                  onPointerLeave={(event) => {
                    if (event.pointerType !== "mouse") return;
                    cancelRegionTimer();
                    regionHoverTimer.current = window.setTimeout(clearRegionPreview, REGION_LEAVE_MS);
                  }}
                  onPointerCancel={clearRegionPreview}
                >
                  {regions.map((r) => {
                    const active = selectedRegions.includes(r.key);
                    return (
                      <button
                        key={r.key}
                        type="button"
                        aria-pressed={active}
                        className={`cw-region-tag ${active ? "is-active" : ""}`}
                        onClick={() => selectRegion(active ? "" : r.key)}
                        onPointerEnter={(event) => previewRegion(event, r.key)}
                        onPointerMove={(event) => previewRegion(event, r.key)}
                        onPointerDown={cancelRegionTimer}
                        onPointerLeave={(event) => {
                          if (event.pointerType !== "mouse") return;
                          // Crossing a gap cancels the pending target but keeps the current preview.
                          cancelRegionTimer();
                          if (regionMap?.view === "2d") setHoveredRegion("");
                        }}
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
              key={regionMap.view}
              regions={regions}
              regionMap={regionMap}
              selectedRegion={selectedRegion}
              hoveredRegion={settings.hoverRegion && regions.some((region) => region.key === hoveredRegion) ? hoveredRegion : ""}
              onInteractionStart={clearRegionPreview}
              onSelectRegion={selectRegion}
            />
          )}
        </div>

        {/* Open Hairline Telemetry Strip with Monotone Cubic Bezier Live Wave */}
        {settings.showMetrics && <div className={showWave ? "cw-metrics-strip" : "cw-metrics-strip no-wave"}>
          <div className="cw-m-col">
            <div className="cw-m-k">CPU AVG</div>
            <div className="cw-m-v">
              <MetricValue
                value={overview.resources.cpuAvg}
                format={(v) => `${Math.max(0, v).toFixed(1)}%`}
              />
            </div>
            <div className="cw-m-sub">
              {overview.resources.cpuAvg == null ? "暂无在线样本" : overview.resources.cpuHighCount > 0
                ? `${overview.resources.cpuHighCount} 台高负载`
                : "算力充裕"}
            </div>
          </div>

          <div className="cw-m-col">
            <div className="cw-m-k">MEMORY AVG</div>
            <div className="cw-m-v">
              <MetricValue
                value={overview.resources.memoryAvg}
                format={(v) => `${Math.max(0, v).toFixed(1)}%`}
              />
            </div>
            <div className="cw-m-sub">
              {overview.resources.memoryAvg == null ? "暂无在线样本" : overview.resources.memoryHighCount > 0
                ? `${overview.resources.memoryHighCount} 台偏高`
                : "运行平稳"}
            </div>
          </div>

          <div className="cw-m-col">
            <div className="cw-m-k">TODAY TRAFFIC</div>
            <div className="cw-m-v">
              <LiveValue
                value={overview.todayTraffic.used}
                format={(v) => fm.bytes(Math.max(0, v)).text}
              />
            </div>
            <div className="cw-m-sub">
              周期{" "}
              <MetricValue
                value={overview.periodUsedAll.used}
                format={(v) => fm.bytes(Math.max(0, v)).text}
              />
            </div>
          </div>

          {showWave && <div className="cw-m-col cw-m-col-wave">
            <div className="cw-m-wave-top">
              <span className="cw-m-k">THROUGHPUT</span>
              <span className="cw-m-speeds">
                <span className="tone-gold">
                  <ArrowDown size={11} />
                  <LiveValue
                    value={overview.speed.in}
                    format={(v) => fm.speed(Math.max(0, v)).text}
                    fallback={fm.speed(null).text}
                    motion="change"
                    epsilon={0.5}
                  />
                </span>
                <span className="tone-ice">
                  <ArrowUp size={11} />
                  <LiveValue
                    value={overview.speed.out}
                    format={(v) => fm.speed(Math.max(0, v)).text}
                    fallback={fm.speed(null).text}
                    motion="change"
                    epsilon={0.5}
                  />
                </span>
              </span>
            </div>

            <svg ref={waveSvgRef} className="cw-wave-svg" aria-hidden="true">
              <svg viewBox="0 0 240 40" width="100%" height="100%" preserveAspectRatio="none" overflow="visible">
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

              </svg>
              <g className="cw-wave-beacon" visibility={hasLiveSample && inSpeed != null && outSpeed != null ? "visible" : "hidden"}>
                <ChartPoint ref={beaconRef} color="#f0b35a" x="100%" pulse />
              </g>
            </svg>
          </div>}
        </div>}
      </div>
    </section>
  );
});
