import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  buildScrollingSpline,
  buildSmoothSeries,
  invertNormalizedY,
  normalizeY,
  type SplineResult,
} from "../utils/spline";

interface ChartSeriesItem {
  label: string;
  color: string;
  data: (number | null)[] | null | undefined;
}

interface InteractiveChartProps {
  series: ChartSeriesItem[];
  timestamps?: number[];
  viewWidth?: number;
  height?: number;
  maxFixed?: number;
  minScale?: number;
  formatVal?: (v: number) => string;
  peakLabel?: string;
  compact?: boolean;
  /** Y-axis power scale exponent (< 1 compresses large spikes so low-end fluctuations stay visible). */
  yExponent?: number;
}

interface NormalizedSeries extends ChartSeriesItem {
  arr: (number | null)[];
  latest: number | null;
}

interface MorphState {
  initialized: boolean;
  active: boolean;
  startAt: number;
  durationMs: number;
  slideMode: boolean;
  slideShift: number;
  fromYMax: number;
  targetYMax: number;
  curYMax: number;
  fromYExp: number;
  targetYExp: number;
  curYExp: number;
  fromNormMap: Map<string, (number | null)[]>;
  targetNormMap: Map<string, (number | null)[]>;
  curNormMap: Map<string, (number | null)[]>;
  targetMap: Map<string, (number | null)[]>;
  curMap: Map<string, (number | null)[]>;
  slideCombinedMap: Map<string, (number | null)[]>;
  prevTimestamps: number[];
  lastTopTick: string;
  lastMidTick: string;
}

function toNormalizedSeries(
  arr: (number | null)[],
  yMax: number,
  yExp: number,
): (number | null)[] {
  const out = new Array<number | null>(arr.length);
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    out[i] = isFiniteNum(v) ? normalizeY(v, 0, yMax, yExp) : null;
  }
  return out;
}

function interpScale(from: number, to: number, ease: number): number {
  if (from > 0 && to > 0) {
    const ratio = Math.max(from, to) / Math.min(from, to);
    if (ratio > 3) {
      return from * Math.pow(to / from, ease);
    }
  }
  return from + (to - from) * ease;
}

function formatAxisTime(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

function isFiniteNum(v: number | null | undefined): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function resampleNullable(src: (number | null)[], targetLen: number): (number | null)[] {
  if (targetLen <= 0) return [];
  if (src.length === 0) return new Array<number | null>(targetLen).fill(null);
  if (src.length === targetLen) return src.slice();
  if (src.length === 1) return new Array<number | null>(targetLen).fill(src[0]);

  const out = new Array<number | null>(targetLen);
  const lastSrc = src.length - 1;
  const denom = Math.max(1, targetLen - 1);
  for (let i = 0; i < targetLen; i++) {
    const pos = (i / denom) * lastSrc;
    const lo = Math.floor(pos);
    const hi = Math.min(lastSrc, lo + 1);
    const frac = pos - lo;
    const a = src[lo];
    const b = src[hi];
    if (isFiniteNum(a) && isFiniteNum(b)) {
      out[i] = a + (b - a) * frac;
    } else {
      out[i] = frac < 0.5 ? a : b;
    }
  }
  return out;
}

function sampleShiftedNullable(
  combined: (number | null)[],
  targetLen: number,
  shiftFrac: number,
): (number | null)[] {
  const out = new Array<number | null>(targetLen);
  const maxIdx = combined.length - 1;
  for (let i = 0; i < targetLen; i++) {
    const pos = Math.max(0, Math.min(maxIdx, i + shiftFrac));
    const lo = Math.floor(pos);
    const hi = Math.min(maxIdx, lo + 1);
    const frac = pos - lo;
    const a = combined[lo];
    const b = combined[hi];
    if (isFiniteNum(a) && isFiniteNum(b)) {
      out[i] = a + (b - a) * frac;
    } else {
      out[i] = frac < 0.5 ? a : b;
    }
  }
  return out;
}

function detectTimeShift(prevT: number[], nextT: number[]): number {
  const n = nextT.length;
  if (n < 4 || prevT.length !== n) return 0;
  for (let shift = 1; shift <= 3 && shift < n - 1; shift++) {
    if (prevT[n - 1] === nextT[n - 1 - shift] && prevT[shift] === nextT[0]) {
      return shift;
    }
  }
  return 0;
}

function sameSeriesValues(
  prevMap: Map<string, (number | null)[]>,
  norm: NormalizedSeries[],
  prevYMax: number,
  nextYMax: number,
  prevYExp: number,
  nextYExp: number,
): boolean {
  if (Math.abs(prevYMax - nextYMax) > 1e-6) return false;
  if (Math.abs(prevYExp - nextYExp) > 1e-6) return false;
  if (prevMap.size !== norm.length) return false;
  for (const s of norm) {
    const prev = prevMap.get(s.label);
    if (!prev || prev.length !== s.arr.length) return false;
    for (let i = 0; i < prev.length; i++) {
      if (prev[i] !== s.arr[i]) return false;
    }
  }
  return true;
}

export const InteractiveChart = memo(function InteractiveChart({
  series,
  timestamps,
  viewWidth = 520,
  height = 132,
  maxFixed,
  minScale = 1,
  formatVal,
  peakLabel = "PEAK",
  compact = false,
  yExponent = 1,
}: InteractiveChartProps) {
  const uid = useId().replace(/:/g, "");
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const areaRefs = useRef<(SVGPathElement | null)[]>([]);
  const lineRefs = useRef<(SVGPathElement | null)[]>([]);
  const bloomRef = useRef<SVGPathElement | null>(null);
  const endRingRef = useRef<SVGCircleElement | null>(null);
  const endDotRefs = useRef<(SVGCircleElement | null)[]>([]);
  const yTopRef = useRef<HTMLSpanElement | null>(null);
  const yMidRef = useRef<HTMLSpanElement | null>(null);

  const viewHeight = 124;
  const padTop = 8;
  const padBottom = 6;
  const plotHeight = viewHeight - padTop - padBottom;

  const { norm, truePeak, yMax, pointCount } = useMemo(() => {
    let maxFound: number | null = null;
    let maxLen = timestamps?.length ?? 0;

    const normalized: NormalizedSeries[] = series.map((s) => {
      const arr = s.data ?? [];
      if (arr.length > maxLen) maxLen = arr.length;
      let latest: number | null = null;
      for (let i = 0; i < arr.length; i++) {
        const v = arr[i];
        if (isFiniteNum(v)) {
          if (maxFound == null || v > maxFound) maxFound = v;
          latest = v;
        }
      }
      return { ...s, arr, latest };
    });

    const scaleMax =
      maxFixed ?? Math.max(minScale, maxFound != null ? maxFound * 1.12 : minScale);

    return {
      norm: normalized,
      truePeak: maxFound,
      yMax: scaleMax,
      pointCount: maxLen,
    };
  }, [series, timestamps, maxFixed, minScale]);

  const fmt = useCallback(
    (v: number | null | undefined) =>
      v == null ? "—" : formatVal ? formatVal(v) : `${Math.round(v)}%`,
    [formatVal],
  );

  const initialTopTickRef = useRef<string | null>(null);
  const initialMidTickRef = useRef<string | null>(null);
  if (initialTopTickRef.current === null) {
    initialTopTickRef.current = fmt(yMax);
    initialMidTickRef.current = fmt(invertNormalizedY(0.5, 0, yMax, yExponent));
  }

  const normRef = useRef(norm);
  normRef.current = norm;

  const animRef = useRef<MorphState>({
    initialized: false,
    active: false,
    startAt: 0,
    durationMs: 480,
    slideMode: false,
    slideShift: 0,
    fromYMax: yMax,
    targetYMax: yMax,
    curYMax: yMax,
    fromYExp: yExponent,
    targetYExp: yExponent,
    curYExp: yExponent,
    fromNormMap: new Map(),
    targetNormMap: new Map(),
    curNormMap: new Map(),
    targetMap: new Map(),
    curMap: new Map(),
    slideCombinedMap: new Map(),
    prevTimestamps: [],
    lastTopTick: initialTopTickRef.current ?? "",
    lastMidTick: initialMidTickRef.current ?? "",
  });

  const paintAtEase = useCallback(
    (ease: number) => {
      const st = animRef.current;
      const curSeries = normRef.current;
      const curY = interpScale(st.fromYMax, st.targetYMax, ease);
      const curExp = st.fromYExp + (st.targetYExp - st.fromYExp) * ease;
      st.curYMax = curY;
      st.curYExp = curExp;

      const topText = fmt(curY);
      if (yTopRef.current && topText !== st.lastTopTick) {
        st.lastTopTick = topText;
        yTopRef.current.textContent = topText;
      }
      const midText = fmt(invertNormalizedY(0.5, 0, curY, curExp));
      if (yMidRef.current && midText !== st.lastMidTick) {
        st.lastMidTick = midText;
        yMidRef.current.textContent = midText;
      }

      for (let idx = 0; idx < curSeries.length; idx++) {
        const s = curSeries[idx];
        const targetArr = st.targetMap.get(s.label) ?? s.arr;
        let spline: SplineResult = { line: "", area: "", endPt: null };

        if (targetArr.length > 0) {
          if (st.slideMode && ease < 1) {
            const combined = st.slideCombinedMap.get(s.label);
            if (combined && combined.length === targetArr.length + st.slideShift) {
              const allFinite = combined.every(isFiniteNum);
              const sampled = sampleShiftedNullable(combined, targetArr.length, st.slideShift * ease);
              st.curMap.set(s.label, sampled);
              st.curNormMap.set(s.label, toNormalizedSeries(sampled, curY, curExp));

              if (allFinite && combined.length >= 2) {
                spline = buildScrollingSpline(combined as number[], {
                  width: viewWidth,
                  height: viewHeight,
                  visibleCount: targetArr.length,
                  scrollOffset: st.slideShift * (1 - ease),
                  padTop,
                  padBottom,
                  max: curY,
                  yExponent: curExp,
                });
              } else {
                spline = buildSmoothSeries(sampled, {
                  width: viewWidth,
                  height: viewHeight,
                  padTop,
                  padBottom,
                  min: 0,
                  max: curY,
                  yExponent: curExp,
                });
              }
            }
          } else {
            const targetNorm =
              st.targetNormMap.get(s.label) ??
              toNormalizedSeries(targetArr, st.targetYMax, st.targetYExp);
            const fromNorm = st.fromNormMap.get(s.label);
            let frameNorm: (number | null)[];
            if (ease >= 1 || !fromNorm || fromNorm.length !== targetNorm.length) {
              frameNorm = targetNorm;
            } else {
              frameNorm = new Array<number | null>(targetNorm.length);
              for (let i = 0; i < targetNorm.length; i++) {
                const tv = targetNorm[i];
                const fv = fromNorm[i];
                if (!isFiniteNum(tv)) {
                  frameNorm[i] = null;
                } else if (isFiniteNum(fv)) {
                  frameNorm[i] = fv + (tv - fv) * ease;
                } else {
                  frameNorm[i] = tv * ease;
                }
              }
            }
            st.curNormMap.set(s.label, frameNorm);
            if (ease >= 1) {
              st.curMap.set(s.label, targetArr);
            }
            // Symmetric screen-Y spline interpolation: switching latency <-> loss glides identically both ways
            spline = buildSmoothSeries(frameNorm, {
              width: viewWidth,
              height: viewHeight,
              padTop,
              padBottom,
              min: 0,
              max: 1,
              yExponent: 1,
            });
          }
        } else {
          st.curMap.set(s.label, []);
          st.curNormMap.set(s.label, []);
        }

        const areaEl = areaRefs.current[idx];
        if (areaEl) areaEl.setAttribute("d", spline.area);
        const lineEl = lineRefs.current[idx];
        if (lineEl) lineEl.setAttribute("d", spline.line);
        if (idx === 0 && bloomRef.current) {
          bloomRef.current.setAttribute("d", spline.line);
        }

        const dotEl = endDotRefs.current[idx];
        if (spline.endPt) {
          const xStr = spline.endPt.x.toFixed(2);
          const yStr = spline.endPt.y.toFixed(2);
          if (dotEl) {
            dotEl.setAttribute("cx", xStr);
            dotEl.setAttribute("cy", yStr);
            dotEl.setAttribute("opacity", "1");
          }
          if (idx === 0 && endRingRef.current) {
            endRingRef.current.setAttribute("cx", xStr);
            endRingRef.current.setAttribute("cy", yStr);
            endRingRef.current.setAttribute("opacity", "1");
          }
        } else {
          if (dotEl) dotEl.setAttribute("opacity", "0");
          if (idx === 0 && endRingRef.current) endRingRef.current.setAttribute("opacity", "0");
        }
      }
    },
    [fmt, padBottom, padTop, viewHeight, viewWidth, yExponent],
  );

  const rafRef = useRef<number>(0);

  useEffect(() => {
    const st = animRef.current;
    const nextT = timestamps ?? [];

    // While a new time range is loading (all series.data are null/undefined), hold the previous
    // rendered curve on screen so switching ranges morphs seamlessly instead of flashing blank.
    if (st.initialized && norm.length > 0 && norm.every((s) => s.data == null)) {
      return;
    }

    if (
      st.initialized &&
      sameSeriesValues(st.targetMap, norm, st.targetYMax, yMax, st.targetYExp, yExponent)
    ) {
      return;
    }

    const reducedMotion = Boolean(
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    );

    const nextTargetMap = new Map<string, (number | null)[]>();
    const nextTargetNormMap = new Map<string, (number | null)[]>();
    for (const s of norm) {
      const cloned = s.arr.slice();
      nextTargetMap.set(s.label, cloned);
      nextTargetNormMap.set(s.label, toNormalizedSeries(cloned, yMax, yExponent));
    }

    if (!st.initialized || reducedMotion) {
      st.initialized = true;
      st.active = false;
      st.slideMode = false;
      st.slideShift = 0;
      st.fromYMax = yMax;
      st.targetYMax = yMax;
      st.curYMax = yMax;
      st.fromYExp = yExponent;
      st.targetYExp = yExponent;
      st.curYExp = yExponent;
      st.fromNormMap = new Map(nextTargetNormMap);
      st.targetNormMap = nextTargetNormMap;
      st.curNormMap = new Map(nextTargetNormMap);
      st.targetMap = nextTargetMap;
      st.curMap = new Map(nextTargetMap);
      st.slideCombinedMap = new Map();
      st.prevTimestamps = nextT.slice();
      paintAtEase(1);
      return;
    }

    const shift = detectTimeShift(st.prevTimestamps, nextT);
    const sameExp = Math.abs(st.curYExp - yExponent) < 1e-6;
    const canSlide =
      sameExp &&
      shift > 0 &&
      norm.length > 0 &&
      norm.every((s) => {
        const cur = st.curMap.get(s.label);
        return cur != null && cur.length === s.arr.length;
      });

    st.fromYMax = st.curYMax;
    st.targetYMax = yMax;
    st.fromYExp = st.curYExp;
    st.targetYExp = yExponent;
    st.targetMap = nextTargetMap;
    st.targetNormMap = nextTargetNormMap;
    st.prevTimestamps = nextT.slice();

    if (canSlide) {
      st.slideMode = true;
      st.slideShift = shift;
      st.durationMs = Math.min(760, 560 + shift * 80);
      const combinedMap = new Map<string, (number | null)[]>();
      for (const s of norm) {
        const cur = st.curMap.get(s.label) ?? s.arr;
        combinedMap.set(s.label, [...cur, ...s.arr.slice(s.arr.length - shift)]);
      }
      st.slideCombinedMap = combinedMap;
    } else {
      st.slideMode = false;
      st.slideShift = 0;
      st.durationMs = 480;
      st.slideCombinedMap = new Map();
      const nextFromNormMap = new Map<string, (number | null)[]>();
      for (const s of norm) {
        const curNorm = st.curNormMap.get(s.label);
        if (curNorm && curNorm.length > 0) {
          nextFromNormMap.set(s.label, resampleNullable(curNorm, s.arr.length));
        } else {
          // Newly added series rises smoothly from the baseline instead of popping in
          nextFromNormMap.set(
            s.label,
            s.arr.map((v) => (isFiniteNum(v) ? 0 : null)),
          );
        }
      }
      st.fromNormMap = nextFromNormMap;
    }

    st.startAt = performance.now();
    st.active = true;

    cancelAnimationFrame(rafRef.current);
    const tick = (now: number) => {
      if (!st.active) return;
      if (document.hidden) {
        st.active = false;
        st.slideMode = false;
        st.fromYMax = st.targetYMax;
        st.fromYExp = st.targetYExp;
        st.fromNormMap = new Map(st.targetNormMap);
        paintAtEase(1);
        return;
      }

      const rawP = Math.min(1, Math.max(0, (now - st.startAt) / st.durationMs));
      // Smooth symmetric exponential-feel ease-out curve
      const ease = 1 - Math.pow(1 - rawP, 3.6);
      paintAtEase(ease);

      if (rawP < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        st.active = false;
        st.slideMode = false;
        st.fromYMax = st.targetYMax;
        st.fromYExp = st.targetYExp;
        st.fromNormMap = new Map(st.targetNormMap);
        paintAtEase(1);
      }
    };

    paintAtEase(0);
    rafRef.current = requestAnimationFrame(tick);
  }, [norm, timestamps, yMax, yExponent, paintAtEase]);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointCount < 2 || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const rel = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const idx = Math.round(rel * (pointCount - 1));
    setHoverIdx(idx);
  };

  const handlePointerLeave = () => setHoverIdx(null);

  const hoverPct = hoverIdx != null && pointCount > 1 ? (hoverIdx / (pointCount - 1)) * 100 : null;
  const hoverX =
    hoverIdx != null && pointCount > 1 ? (hoverIdx / (pointCount - 1)) * viewWidth : null;
  const hoverTime =
    hoverIdx != null && timestamps && timestamps[hoverIdx] != null
      ? formatAxisTime(timestamps[hoverIdx])
      : "";

  return (
    <div className={`chart-box ${compact ? "is-compact" : ""}`}>
      <div className="chart-legend-row">
        {norm.map((c) => {
          const val =
            hoverIdx != null && c.arr[hoverIdx] != null ? c.arr[hoverIdx] : c.latest;
          return (
            <span key={c.label} className="chart-leg-item" style={{ color: c.color }}>
              <span className="chart-leg-swatch" style={{ background: c.color }} />
              <span>{c.label}</span>
              <strong>{fmt(val)}</strong>
            </span>
          );
        })}
        {truePeak != null && (
          <span className="chart-leg-peak">
            {peakLabel} {fmt(truePeak)}
          </span>
        )}
      </div>

      <div
        ref={wrapRef}
        className="chart-plot-interactive"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        {/* Whisper-subtle Y-axis reference scale marks */}
        <span ref={yTopRef} className="chart-y-tick is-top" aria-hidden="true">
          {initialTopTickRef.current}
        </span>
        <span ref={yMidRef} className="chart-y-tick is-mid" aria-hidden="true">
          {initialMidTickRef.current}
        </span>

        <svg
          viewBox={`0 0 ${viewWidth} ${viewHeight}`}
          width="100%"
          height={height}
          preserveAspectRatio="none"
          className="chart-svg-hdr"
        >
          <defs>
            <clipPath id={`cClip-${uid}`}>
              <rect x="0" y="-8" width={viewWidth} height={viewHeight + 16} />
            </clipPath>
            {norm.map((c, idx) => (
              <linearGradient
                key={c.label}
                id={`cGrad-${uid}-${idx}`}
                gradientUnits="userSpaceOnUse"
                x1="0"
                y1={padTop}
                x2="0"
                y2={viewHeight - padBottom}
              >
                <stop offset="0%" stopColor={c.color} stopOpacity={idx === 0 ? "0.24" : "0.12"} />
                <stop offset="68%" stopColor={c.color} stopOpacity={idx === 0 ? "0.05" : "0.02"} />
                <stop offset="100%" stopColor={c.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>

          {/* Ultra-fine precision guide lines */}
          <line
            x1="0"
            y1={padTop}
            x2={viewWidth}
            y2={padTop}
            stroke="var(--chart-grid)"
            strokeWidth="0.75"
            strokeDasharray="2 5"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="0"
            y1={padTop + plotHeight * 0.5}
            x2={viewWidth}
            y2={padTop + plotHeight * 0.5}
            stroke="var(--chart-grid)"
            strokeWidth="0.75"
            strokeDasharray="2 5"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="0"
            y1={viewHeight - padBottom}
            x2={viewWidth}
            y2={viewHeight - padBottom}
            stroke="var(--chart-grid)"
            strokeWidth="0.85"
            vectorEffect="non-scaling-stroke"
          />

          <g clipPath={`url(#cClip-${uid})`}>
            {norm.map((c, idx) => (
              <path
                key={`a-${c.label}`}
                ref={(el) => {
                  areaRefs.current[idx] = el;
                }}
                fill={`url(#cGrad-${uid}-${idx})`}
              />
            ))}

            {/* Render secondary series underneath, primary series (idx 0) solid on top */}
            {norm.map((c, idx) =>
              idx === 0 ? null : (
                <path
                  key={`p-${c.label}`}
                  ref={(el) => {
                    lineRefs.current[idx] = el;
                  }}
                  fill="none"
                  stroke={c.color}
                  strokeWidth="1.5"
                  opacity="0.92"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              ),
            )}

            {/* Soft optical bloom pass on primary series */}
            {norm[0] && (
              <path
                ref={bloomRef}
                fill="none"
                stroke={norm[0].color}
                strokeOpacity="0.22"
                strokeWidth="4.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            )}

            {norm[0] && (
              <path
                key={`p-${norm[0].label}`}
                ref={(el) => {
                  lineRefs.current[0] = el;
                }}
                fill="none"
                stroke={norm[0].color}
                strokeWidth="1.85"
                opacity="1"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </g>

          <g className={`chart-end-group ${hoverX != null ? "is-hidden" : ""}`}>
            {norm.map((c, idx) => (
              <g key={`e-${c.label}`}>
                {idx === 0 && (
                  <circle
                    ref={endRingRef}
                    r="5.5"
                    fill={c.color}
                    fillOpacity="0.2"
                    className="cw-beacon-ring"
                  />
                )}
                <circle
                  ref={(el) => {
                    endDotRefs.current[idx] = el;
                  }}
                  r={idx === 0 ? "2.8" : "2.3"}
                  fill={c.color}
                  stroke="var(--chart-dot-stroke)"
                  strokeWidth="1.2"
                  className="chart-end-dot"
                />
              </g>
            ))}
          </g>

          {hoverX != null && (
            <>
              <line
                x1={hoverX}
                y1={padTop}
                x2={hoverX}
                y2={viewHeight - padBottom}
                stroke="var(--chart-cursor)"
                strokeWidth="1"
                strokeDasharray="2 3"
                vectorEffect="non-scaling-stroke"
              />
              {norm.map((c) => {
                const v = hoverIdx != null ? c.arr[hoverIdx] : null;
                if (!isFiniteNum(v)) return null;
                const y = viewHeight - padBottom - normalizeY(v, 0, yMax, yExponent) * plotHeight;
                return (
                  <g key={`h-${c.label}`}>
                    <circle cx={hoverX} cy={y} r="6.2" fill={c.color} fillOpacity="0.18" />
                    <circle
                      cx={hoverX}
                      cy={y}
                      r="3.2"
                      fill="var(--chart-dot-stroke)"
                      stroke={c.color}
                      strokeWidth="1.75"
                    />
                  </g>
                );
              })}
            </>
          )}
        </svg>

        {hoverIdx != null && hoverPct != null && (
          <div
            className={`chart-tooltip ${hoverPct > 68 ? "is-left" : ""}`}
            style={{ left: `${hoverPct}%` }}
          >
            {hoverTime && <div className="chart-tip-time">{hoverTime}</div>}
            {norm.map((c) => (
              <div key={c.label} className="chart-tip-row">
                <span className="chart-tip-dot" style={{ background: c.color }} />
                <span className="chart-tip-lbl">{c.label}</span>
                <strong style={{ color: c.color }}>{fmt(c.arr[hoverIdx])}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
