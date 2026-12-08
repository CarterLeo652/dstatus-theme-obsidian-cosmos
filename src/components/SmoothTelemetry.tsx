import { memo, useEffect, useId, useRef } from "react";
import type { NetworkBucket } from "../dstatus-theme";
import { createArrayTween, createScalarTween, type ArrayTweenHandle, type ScalarTweenHandle } from "../utils/smoothMotion";
import { buildSmoothSeries } from "../utils/spline";

export type FluidTone = "gold" | "ice" | "nebula" | "warn" | "bad";

interface SmoothValueProps {
  value: number | null | undefined;
  format: (v: number) => string;
  fallback?: string;
  rate?: number;
  epsilon?: number;
  className?: string;
  prefix?: string;
  suffix?: string;
  resetKey?: string | number;
}

/**
 * 60fps exponentially-damped numeric readout with zero React re-renders per frame.
 * Matches CommandHero's THROUGHPUT rolling numeric motion language globally.
 */
export const SmoothValue = memo(function SmoothValue({
  value,
  format,
  fallback = "—",
  rate = 7.2,
  epsilon = 0.04,
  className,
  prefix = "",
  suffix = "",
  resetKey,
}: SmoothValueProps) {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const tweenRef = useRef<ScalarTweenHandle | null>(null);
  const lastTextRef = useRef<string>("");
  const hadValueRef = useRef<boolean>(false);
  const lastResetKeyRef = useRef<string | number | undefined>(resetKey);

  const fmtRef = useRef(format);
  fmtRef.current = format;
  const prefixRef = useRef(prefix);
  prefixRef.current = prefix;
  const suffixRef = useRef(suffix);
  suffixRef.current = suffix;

  const valid = typeof value === "number" && Number.isFinite(value);
  const initialText = valid ? `${prefix}${format(value)}${suffix}` : fallback;
  const initialTextRef = useRef<string>(initialText);

  useEffect(() => {
    const write = (v: number) => {
      const next = `${prefixRef.current}${fmtRef.current(v)}${suffixRef.current}`;
      if (spanRef.current && next !== lastTextRef.current) {
        lastTextRef.current = next;
        spanRef.current.textContent = next;
      }
    };
    const tween = createScalarTween({
      initial: valid ? value : 0,
      rate,
      epsilon,
      onUpdate: write,
    });
    tweenRef.current = tween;
    return () => {
      tween.destroy();
      tweenRef.current = null;
    };
    // rate / epsilon are static per usage site
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const resetChanged = lastResetKeyRef.current !== resetKey;
    lastResetKeyRef.current = resetKey;

    if (!valid) {
      hadValueRef.current = false;
      if (spanRef.current && lastTextRef.current !== fallback) {
        lastTextRef.current = fallback;
        spanRef.current.textContent = fallback;
      }
      return;
    }

    const snap = resetChanged || !hadValueRef.current;
    hadValueRef.current = true;
    tweenRef.current?.setTarget(value, snap);
  }, [valid, value, fallback, resetKey]);

  return (
    <span ref={spanRef} className={className}>
      {initialTextRef.current}
    </span>
  );
});

interface SmoothBarProps {
  pct: number | null | undefined;
  tone: FluidTone;
  variant?: "meter" | "quota" | "table" | "core";
  rate?: number;
  resetKey?: string | number;
  className?: string;
}

/**
 * 60fps continuous fluid optical telemetry bar with incandescent leading tip.
 * Replaces stepped/snapping bars with the same fluid motion language as THROUGHPUT.
 */
export const SmoothBar = memo(function SmoothBar({
  pct,
  tone,
  variant = "quota",
  rate = 6.8,
  resetKey,
  className,
}: SmoothBarProps) {
  const fillRef = useRef<HTMLDivElement | null>(null);
  const tipRailRef = useRef<HTMLSpanElement | null>(null);
  const tipRef = useRef<HTMLSpanElement | null>(null);
  const tweenRef = useRef<ScalarTweenHandle | null>(null);
  const hadValueRef = useRef<boolean>(false);
  const lastResetKeyRef = useRef<string | number | undefined>(resetKey);

  const clamped =
    typeof pct === "number" && Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  const initialPctRef = useRef<number>(clamped);

  useEffect(() => {
    const paint = (v: number) => {
      const safe = Math.max(0, Math.min(100, v));
      const ratio = safe / 100;
      if (fillRef.current) {
        fillRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }
      if (tipRailRef.current) {
        const shift = Math.max(-96, safe - 100);
        tipRailRef.current.style.transform = `translate3d(${shift.toFixed(2)}%, 0, 0)`;
      }
      if (tipRef.current) {
        const tipAlpha = safe <= 0.35 ? 0 : Math.min(1, safe / 2.2);
        tipRef.current.style.opacity = tipAlpha.toFixed(2);
      }
    };
    const tween = createScalarTween({
      initial: clamped,
      rate,
      epsilon: 0.05,
      onUpdate: paint,
    });
    tweenRef.current = tween;
    paint(clamped);
    return () => {
      tween.destroy();
      tweenRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const resetChanged = lastResetKeyRef.current !== resetKey;
    lastResetKeyRef.current = resetKey;
    const snap = resetChanged || !hadValueRef.current;
    hadValueRef.current = true;
    tweenRef.current?.setTarget(clamped, snap);
  }, [clamped, resetKey]);

  const trackCls =
    variant === "meter"
      ? "aura-fluid-track is-meter"
      : variant === "core"
        ? "aura-fluid-track is-core"
        : variant === "table"
          ? "aura-fluid-track is-table"
          : "aura-fluid-track is-quota";

  const initRatio = (initialPctRef.current / 100).toFixed(4);
  const initShift = Math.max(-96, initialPctRef.current - 100).toFixed(2);

  return (
    <div className={`${trackCls} ${className || ""}`} aria-hidden="true">
      <div
        ref={fillRef}
        className={`aura-fluid-fill is-${tone}`}
        style={{ transform: `scaleX(${initRatio})` }}
      />
      <span
        ref={tipRailRef}
        className={`aura-fluid-tip-rail is-${tone}`}
        style={{ transform: `translate3d(${initShift}%, 0, 0)` }}
      >
        <span
          ref={tipRef}
          className="aura-fluid-tip"
          style={{ opacity: initialPctRef.current <= 0.35 ? 0 : 1 }}
        />
      </span>
    </div>
  );
});

interface SmoothMeterProps {
  label: string;
  pct: number | null;
  tone: FluidTone;
  sub?: string | null;
}

/**
 * Unified 60fps card telemetry meter:
 * Rolling percentage + continuous glowing fluid optical gauge with etched precision ticks.
 */
export const SmoothMeter = memo(function SmoothMeter({
  label,
  pct,
  tone,
  sub,
}: SmoothMeterProps) {
  return (
    <div className="aura-m-cell">
      <div className="aura-m-head">
        <span className="aura-m-key">{label}</span>
        <SmoothValue
          value={pct}
          format={(v) => `${Math.round(v)}%`}
          rate={6.8}
          epsilon={0.08}
          className={`aura-m-val ${tone === "warn" ? "tone-warn" : tone === "bad" ? "tone-bad" : ""}`}
        />
      </div>
      <SmoothBar pct={pct} tone={tone} variant="meter" rate={6.8} />
      {sub ? <span className="aura-m-sub">{sub}</span> : null}
    </div>
  );
});

const SPARK_W = 84;
const SPARK_H = 18;
const SPARK_SAMPLES = 24;

function normalizeSparkTrend(trend: NetworkBucket[]): number[] | null {
  if (!trend.length) return null;
  const raw: (number | null)[] = trend.map((b) =>
    b.state === "no-data" || b.state === "unresponsive" || b.latencyMs == null
      ? null
      : b.latencyMs,
  );

  let minMs = Infinity;
  let maxMs = -Infinity;
  let lastValid: number | null = null;
  let firstValid: number | null = null;
  for (const v of raw) {
    if (v != null && Number.isFinite(v)) {
      if (firstValid === null) firstValid = v;
      lastValid = v;
      if (v < minMs) minMs = v;
      if (v > maxMs) maxMs = v;
    }
  }
  if (firstValid === null || lastValid === null) return null;

  // Fill sparse gaps gently for smooth continuous interpolation & resample to fixed length
  const filled: number[] = new Array(raw.length);
  let prev = firstValid;
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i];
    if (v != null && Number.isFinite(v)) {
      filled[i] = v;
      prev = v;
    } else {
      filled[i] = prev;
    }
  }

  const spread = maxMs - minMs;
  const pad = Math.max(spread * 0.38, Math.max(1.2, maxMs * 0.28));
  const scaleMin = Math.max(0, minMs - pad);
  const scaleMax = Math.max(scaleMin + 2, maxMs + pad);
  const span = Math.max(1e-6, scaleMax - scaleMin);

  const out: number[] = new Array(SPARK_SAMPLES);
  const n = filled.length;
  for (let i = 0; i < SPARK_SAMPLES; i++) {
    const pos = n > 1 ? (i / (SPARK_SAMPLES - 1)) * (n - 1) : 0;
    const i0 = Math.floor(pos);
    const i1 = Math.min(n - 1, i0 + 1);
    const f = pos - i0;
    const ms = filled[i0] * (1 - f) + filled[i1] * f;
    out[i] = Math.max(0, Math.min(1, (ms - scaleMin) / span));
  }
  return out;
}

interface SmoothSparklineProps {
  trend: NetworkBucket[];
  tone: "good" | "warn" | "bad" | "muted";
}

/**
 * 60fps morphing 24h micro-sparkline with glowing live beacon endpoint.
 */
export const SmoothSparkline = memo(function SmoothSparkline({
  trend,
  tone,
}: SmoothSparklineProps) {
  const sparkUid = useId().replace(/:/g, "");
  const areaRef = useRef<SVGPathElement | null>(null);
  const lineRef = useRef<SVGPathElement | null>(null);
  const haloRef = useRef<SVGCircleElement | null>(null);
  const dotRef = useRef<SVGCircleElement | null>(null);
  const tweenRef = useRef<ArrayTweenHandle | null>(null);

  const normalized = normalizeSparkTrend(trend);
  const hasData = normalized !== null;

  useEffect(() => {
    if (!hasData || !normalized) {
      tweenRef.current?.destroy();
      tweenRef.current = null;
      return;
    }

    const paint = (vals: number[]) => {
      const spline = buildSmoothSeries(vals, {
        width: SPARK_W,
        height: SPARK_H,
        padTop: 3,
        padBottom: 2.5,
        min: 0,
        max: 1,
      });
      if (areaRef.current) areaRef.current.setAttribute("d", spline.area);
      if (lineRef.current) lineRef.current.setAttribute("d", spline.line);
      if (spline.endPt) {
        const cx = spline.endPt.x.toFixed(2);
        const cy = spline.endPt.y.toFixed(2);
        if (haloRef.current) {
          haloRef.current.setAttribute("cx", cx);
          haloRef.current.setAttribute("cy", cy);
        }
        if (dotRef.current) {
          dotRef.current.setAttribute("cx", cx);
          dotRef.current.setAttribute("cy", cy);
        }
      }
    };

    if (!tweenRef.current) {
      tweenRef.current = createArrayTween({
        initial: normalized,
        rate: 6.4,
        epsilon: 0.002,
        onUpdate: paint,
      });
      paint(normalized);
    } else {
      tweenRef.current.setCallback(paint);
      tweenRef.current.setTarget(normalized);
    }
  }, [hasData, normalized]);

  useEffect(() => {
    return () => {
      tweenRef.current?.destroy();
      tweenRef.current = null;
    };
  }, []);

  return (
    <svg
      viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
      className={`aura-spark-svg is-${tone}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={`cardSpark-${sparkUid}`}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="2"
          x2="0"
          y2={SPARK_H}
        >
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.24" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      {hasData ? (
        <>
          <path ref={areaRef} fill={`url(#cardSpark-${sparkUid})`} />
          <path
            ref={lineRef}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <circle
            ref={haloRef}
            cx={SPARK_W - 1}
            cy={SPARK_H * 0.5}
            r="3.4"
            fill="currentColor"
            fillOpacity="0.22"
            className="cw-beacon-ring"
          />
          <circle
            ref={dotRef}
            cx={SPARK_W - 1}
            cy={SPARK_H * 0.5}
            r="1.7"
            fill="currentColor"
            className="aura-spark-dot"
          />
        </>
      ) : (
        <line
          x1="2"
          y1={SPARK_H * 0.56}
          x2={SPARK_W - 2}
          y2={SPARK_H * 0.56}
          stroke="rgba(238, 233, 223, 0.14)"
          strokeWidth="1"
          strokeDasharray="2 3"
        />
      )}
    </svg>
  );
});
