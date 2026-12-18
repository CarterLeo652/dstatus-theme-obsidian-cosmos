import { memo, useLayoutEffect, useRef, type CSSProperties } from "react";
import { createScalarTween, type ScalarTweenHandle } from "../utils/smoothMotion";

export type FluidTone = "gold" | "ice" | "nebula" | "warn" | "bad";

interface MetricValueProps {
  value: number | null | undefined;
  format: (v: number) => string;
  fallback?: string;
  className?: string;
  prefix?: string;
  suffix?: string;
}

export const MetricValue = memo(function MetricValue({
  value,
  format,
  fallback = "—",
  className,
  prefix = "",
  suffix = "",
}: MetricValueProps) {
  const text = typeof value === "number" && Number.isFinite(value)
    ? `${prefix}${format(value)}${suffix}`
    : fallback;
  return <span className={className}>{text}</span>;
});

interface SmoothValueProps extends Pick<MetricValueProps, "value" | "format" | "fallback"> {
  motion?: "growth" | "change";
  epsilon?: number;
  resetKey?: string | number;
}

/** Animated homepage counters. Cumulative traffic snaps on a reset or correction. */
export const SmoothValue = memo(function SmoothValue({
  value,
  format,
  fallback = "—",
  motion = "growth",
  epsilon = 1,
  resetKey,
}: SmoothValueProps) {
  const sample = typeof value === "number" && Number.isFinite(value) ? value : null;
  const text = sample === null ? fallback : format(sample);
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const tweenRef = useRef<ScalarTweenHandle | null>(null);
  const targetRef = useRef({ sample, text, resetKey });
  const initialTextRef = useRef(text);

  useLayoutEffect(() => {
    const span = spanRef.current!;
    const previous = targetRef.current;
    targetRef.current = { sample, text, resetKey };

    if (sample === null) {
      tweenRef.current?.destroy();
      tweenRef.current = null;
      if (span.textContent !== text) span.textContent = text;
      return;
    }

    const paint = (current: number) => {
      const next = format(current);
      if (span.textContent !== next) span.textContent = next;
    };
    const tween = tweenRef.current;
    if (!tween) {
      tweenRef.current = createScalarTween({
        initial: sample,
        epsilon,
        relativeEpsilon: motion === "change" ? 0 : undefined,
        onUpdate: paint,
      });
      paint(sample);
      return;
    }

    tween.setCallback(paint);
    const corrected = motion === "growth" && previous.sample !== null && sample < previous.sample;
    if (previous.resetKey !== resetKey || corrected) {
      tween.setTarget(sample, true);
    } else if (previous.text !== text) {
      tween.setTarget(sample, previous.sample === sample);
    }
  }, [sample, text, format, motion, epsilon, resetKey]);

  useLayoutEffect(() => {
    const preference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const onChange = (event: MediaQueryListEvent) => {
      const { sample } = targetRef.current;
      if (event.matches && sample !== null) tweenRef.current?.setTarget(sample, true);
    };
    preference?.addEventListener("change", onChange);
    return () => {
      preference?.removeEventListener("change", onChange);
      tweenRef.current?.destroy();
      tweenRef.current = null;
    };
  }, []);

  return <span ref={spanRef}>{initialTextRef.current}</span>;
});

interface SmoothBarProps {
  pct: number | null | undefined;
  tone: FluidTone;
  variant?: "meter" | "quota" | "table" | "core";
  rate?: number;
  resetKey?: string | number;
  className?: string;
}

// Keep offscreen meters current without interpolating each invisible frame.
// One shared observer covers all meters, including rows added by filters.
const offscreenBars = new WeakSet<Element>();
let barObserver: IntersectionObserver | undefined;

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
  const trackRef = useRef<HTMLDivElement | null>(null);
  const tweenRef = useRef<ScalarTweenHandle | null>(null);
  const hadValueRef = useRef(false);
  const lastResetKeyRef = useRef<string | number | undefined>(resetKey);

  const clamped =
    typeof pct === "number" && Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : null;
  const initialPctRef = useRef(clamped ?? 0);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track || typeof IntersectionObserver === "undefined") return;
    barObserver ??= new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) offscreenBars.delete(entry.target);
        else offscreenBars.add(entry.target);
      }
    }, { rootMargin: "64px" });
    barObserver.observe(track);
    return () => {
      barObserver?.unobserve(track);
      offscreenBars.delete(track);
    };
  }, []);

  useLayoutEffect(() => {
    tweenRef.current = createScalarTween({
      initial: initialPctRef.current,
      rate,
      epsilon: 0.05,
      onUpdate: (value) => {
        trackRef.current?.style.setProperty("--aura-bar-ratio", String(value / 100));
      },
    });
    return () => {
      tweenRef.current?.destroy();
      tweenRef.current = null;
      hadValueRef.current = false;
    };
  }, [rate]);

  useLayoutEffect(() => {
    const resetChanged = lastResetKeyRef.current !== resetKey;
    lastResetKeyRef.current = resetKey;
    const snap = resetChanged || clamped === null || !hadValueRef.current ||
      (trackRef.current !== null && offscreenBars.has(trackRef.current));
    hadValueRef.current = clamped !== null;
    tweenRef.current?.setTarget(clamped ?? 0, snap);
  }, [clamped, rate, resetKey]);

  return (
    <div ref={trackRef} className={`aura-fluid-track is-${variant} ${className || ""}`}
      style={{ "--aura-bar-ratio": initialPctRef.current / 100 } as CSSProperties} aria-hidden="true">
      <div className={`aura-fluid-fill is-${tone}`} />
      <span className={`aura-fluid-tip-rail is-${tone}`}>
        <span className="aura-fluid-tip" />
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
        <MetricValue
          value={pct}
          format={(v) => `${Math.round(v)}%`}
          className={`aura-m-val ${tone === "warn" ? "tone-warn" : tone === "bad" ? "tone-bad" : ""}`}
        />
      </div>
      <SmoothBar pct={pct} tone={tone} variant="meter" rate={6.8} />
      {sub ? <span className="aura-m-sub">{sub}</span> : null}
    </div>
  );
});
