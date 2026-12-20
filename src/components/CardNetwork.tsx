import { memo, useId, type CSSProperties } from "react";
import type {
  Formatted,
  HomeNetworkMode,
  NetworkBucket,
  NetworkIspCurrent,
  NetworkView,
  Severity,
  ThemeConfig,
} from "../dstatus-theme";
import { useThemeSettings } from "../themeSettings";
import { getDs } from "../sdk";
import { severityToTone } from "../utils/metrics";
import { buildSmoothSeries, normalizeY } from "../utils/spline";
import "./card-network.css";

type Tone = "good" | "warn" | "bad" | "muted";
type LossTone = "zero" | "mild" | "warn" | "bad" | "muted";
type RibbonGrade = "missing" | "good" | "mild" | "warn" | "bad";

const EMPTY_HISTORY: NetworkBucket[] = [];
const WAVE_W = 160;
const WAVE_H = 22;
const WAVE_PAD_TOP = 3.5;
const WAVE_PAD_BOTTOM = 3.5;

const THRESHOLDS = {
  latencyMs: { warning: 200, critical: 400 },
  lossPct: { mild: 0.1, warning: 3, critical: 10 },
} as const;

function validNum(v: number | null | undefined): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
}

function resolveLatencyTone(ms: number | null | undefined, severity?: Severity | null): Tone {
  if (severity && severity !== "unknown") return severityToTone(severity);
  const v = validNum(ms);
  if (v === null) return "muted";
  if (v >= THRESHOLDS.latencyMs.critical) return "bad";
  if (v >= THRESHOLDS.latencyMs.warning) return "warn";
  return "good";
}

function resolveLossTone(lossPct: number | null | undefined, severity?: Severity | null): LossTone {
  const v = validNum(lossPct);
  if (severity === "critical") return "bad";
  if (severity === "warn") return "warn";
  if (v === null) return "muted";
  if (v >= THRESHOLDS.lossPct.critical) return "bad";
  if (v >= THRESHOLDS.lossPct.warning) return "warn";
  if (v >= THRESHOLDS.lossPct.mild) return "mild";
  return "zero";
}

function resolveRibbonGrade(
  bucket: NetworkBucket,
  fields: ThemeConfig["home"]["fields"],
): RibbonGrade {
  if (bucket.state === "no-data") return "missing";
  if (bucket.state === "unresponsive") return "bad";

  const lat = fields.latency ? validNum(bucket.latencyMs) : null;
  const loss = fields.packetLoss ? validNum(bucket.lossPct) : null;
  if (lat === null && loss === null) return "missing";

  if (
    (loss !== null && loss >= THRESHOLDS.lossPct.critical) ||
    (lat !== null && lat >= THRESHOLDS.latencyMs.critical)
  ) {
    return "bad";
  }
  if (
    (loss !== null && loss >= THRESHOLDS.lossPct.warning) ||
    (lat !== null && lat >= THRESHOLDS.latencyMs.warning)
  ) {
    return "warn";
  }
  if (loss !== null && loss >= THRESHOLDS.lossPct.mild) {
    return "mild";
  }
  return "good";
}

function PrimaryReading({
  value,
  tone,
  title,
}: {
  value: Formatted;
  tone: Tone | LossTone;
  title: string;
}) {
  const showUnit = Boolean(value.unit && value.text !== value.num);
  return (
    <span className="cw-cn-val" data-tone={tone} title={title}>
      <span className="cw-cn-num">{value.num}</span>
      {showUnit && <span className="cw-cn-unit">{value.unit}</span>}
    </span>
  );
}

/**
 * 24-hour monotone cubic micro-waveform for aggregate card footer.
 * Echoes CommandHero's optical spline language with glowing live beacon & packet-loss overlay dots.
 */
function AggregateWaveform({
  trend,
  tone,
  showLatency,
  showLoss,
}: {
  trend: NetworkBucket[];
  tone: Tone;
  showLatency: boolean;
  showLoss: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const gradId = `cwCnArea-${uid}`;

  const rawValues: (number | null)[] = trend.map((b) => {
    if (b.state === "no-data") return null;
    if (b.state === "unresponsive") {
      return showLatency ? null : (validNum(b.lossPct) ?? 100);
    }
    return showLatency ? validNum(b.latencyMs) : validNum(b.lossPct);
  });

  const hasUnresponsive = trend.some((b) => b.state === "unresponsive");

  let minV = Infinity;
  let maxV = -Infinity;
  let validCount = 0;
  for (const v of rawValues) {
    if (v !== null) {
      validCount++;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
  }

  if (validCount === 0 && !hasUnresponsive) {
    return (
      <svg
        className="cw-cn-wave"
        data-tone="muted"
        role="img"
        aria-label="近 24 小时暂无探测趋势"
      >
        <line
          x1="0"
          y1="56%"
          x2="100%"
          y2="56%"
          stroke="rgba(238, 233, 223, 0.14)"
          strokeWidth="1"
          strokeDasharray="2 3"
        />
      </svg>
    );
  }

  let scaleMin: number;
  let scaleMax: number;
  if (showLatency) {
    const spread = validCount > 0 ? maxV - minV : 0;
    const pad = Math.max(spread * 0.42, Math.max(1.8, (validCount > 0 ? maxV : 10) * 0.34));
    scaleMin = validCount > 0 ? Math.max(0, minV - pad) : 0;
    scaleMax = validCount > 0 ? Math.max(scaleMin + 2.5, maxV + pad) : 10;
  } else {
    scaleMin = 0;
    scaleMax = Math.max(5, validCount > 0 ? maxV * 1.15 : 100);
  }

  const spline = validCount > 0
    ? buildSmoothSeries(rawValues, {
        width: WAVE_W,
        height: WAVE_H,
        padTop: WAVE_PAD_TOP,
        padBottom: WAVE_PAD_BOTTOM,
        min: scaleMin,
        max: scaleMax,
      })
    : { line: "", area: "", endPt: null };

  // Collect packet-loss / unresponsive overlay dots when plotting latency
  const lossDots: { key: number; xPct: number; y: number; severity: "mild" | "warn" | "bad" }[] = [];
  if (showLatency && (showLoss || hasUnresponsive) && trend.length > 0) {
    const usableH = Math.max(4, WAVE_H - WAVE_PAD_TOP - WAVE_PAD_BOTTOM);
    const denom = Math.max(1, trend.length - 1);
    for (let i = 0; i < trend.length; i++) {
      const b = trend[i];
      if (b.state === "no-data") continue;
      const loss = showLoss ? validNum(b.lossPct) : null;
      const isBad = b.state === "unresponsive" || (loss !== null && loss >= THRESHOLDS.lossPct.critical);
      const isWarn = !isBad && loss !== null && loss >= THRESHOLDS.lossPct.warning;
      const isMild = !isBad && !isWarn && loss !== null && loss >= 0.5;
      if (!isBad && !isWarn && !isMild) continue;

      const xPct = trend.length > 1 ? (i / denom) * 100 : 50;
      const v = rawValues[i];
      const y =
        v !== null
          ? WAVE_H - WAVE_PAD_BOTTOM - normalizeY(v, scaleMin, scaleMax) * usableH
          : WAVE_H - WAVE_PAD_BOTTOM - 1.5;
      lossDots.push({
        key: b.startAt,
        xPct,
        y,
        severity: isBad ? "bad" : isWarn ? "warn" : "mild",
      });
    }
  }

  return (
    <svg
      className="cw-cn-wave"
      data-tone={tone}
      role="img"
      aria-label={showLatency ? "最近 24 小时综合延迟走势" : "最近 24 小时综合丢包走势"}
    >
      <svg
        viewBox={`0 0 ${WAVE_W} ${WAVE_H}`}
        width="100%"
        height="100%"
        preserveAspectRatio="none"
        overflow="visible"
      >
        <defs>
          <linearGradient id={gradId} gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2={WAVE_H}>
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.24" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>

        <line
          x1="0"
          y1={WAVE_H - 0.75}
          x2={WAVE_W}
          y2={WAVE_H - 0.75}
          stroke="rgba(238, 233, 223, 0.08)"
          strokeWidth="0.75"
          vectorEffect="non-scaling-stroke"
        />

        {spline.area && <path d={spline.area} fill={`url(#${gradId})`} />}
        {spline.line && (
          <path
            d={spline.line}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>

      {lossDots.map((dot) => (
        <svg
          key={dot.key}
          x={`${dot.xPct}%`}
          y={dot.y}
          width="1"
          height="1"
          overflow="visible"
          aria-hidden="true"
        >
          <circle r={dot.severity === "bad" ? 2.7 : 2.3} fill="var(--chart-dot-stroke, #0a0a0b)" />
          <circle
            r={dot.severity === "bad" ? 1.9 : 1.5}
            className={`cw-cn-loss-dot is-${dot.severity}`}
          />
        </svg>
      ))}

      {spline.endPt && (
        <svg
          x={`${(spline.endPt.x / WAVE_W) * 100}%`}
          y={spline.endPt.y}
          width="1"
          height="1"
          overflow="visible"
          aria-hidden="true"
        >
          <circle r="4.2" fill="currentColor" fillOpacity="0.22" />
          <circle r="2.65" fill="var(--chart-dot-stroke, #0a0a0b)" />
          <circle r="1.7" fill="currentColor" />
        </svg>
      )}
    </svg>
  );
}

/**
 * 3px 24-segment optical health ribbon for compact 3-column ISP channels.
 */
function StatusRibbon({
  trend,
  fields,
  label,
}: {
  trend: NetworkBucket[];
  fields: ThemeConfig["home"]["fields"];
  label: string;
}) {
  const slots = trend.length > 0 ? trend : null;
  const count = slots ? slots.length : 24;

  return (
    <div
      className="cw-cn-ribbon"
      role="img"
      aria-label={`${label}最近 24 小时质量状态带`}
      style={{ "--cn-hours": count } as CSSProperties}
    >
      {slots
        ? slots.map((bucket) => (
            <span
              key={bucket.startAt}
              className="cw-cn-seg"
              data-grade={resolveRibbonGrade(bucket, fields)}
              aria-hidden="true"
            />
          ))
        : Array.from({ length: 24 }, (_, i) => (
            <span key={i} className="cw-cn-seg" data-grade="missing" aria-hidden="true" />
          ))}
    </div>
  );
}

function IspChannel({
  isp,
  fields,
}: {
  isp: NetworkIspCurrent;
  fields: ThemeConfig["home"]["fields"];
}) {
  const format = getDs().format;
  const { showRoutes } = useThemeSettings();
  const unconfigured = isp.targetCount === 0 && isp.state === "no-data";
  const trend = isp.trend24h ?? EMPTY_HISTORY;
  const latencyFmt = format.latency(isp.latencyMs);
  const lossFmt = format.loss(isp.lossPct);
  const latTone = resolveLatencyTone(isp.latencyMs, isp.latencySeverity);
  const lossTone = resolveLossTone(isp.lossPct, isp.lossSeverity);
  const lossOnly = !fields.latency && fields.packetLoss;

  return (
    <div className="cw-cn-isp" data-configured={!unconfigured}>
      <div className="cw-cn-isp-top">
        <span className="cw-cn-label">{isp.isp}</span>
        {!unconfigured && fields.latency && fields.packetLoss && (
          <span className="cw-cn-loss" data-tone={lossTone} title={`${isp.isp}丢包率 ${lossFmt.fullText}`}>
            {lossFmt.text}
          </span>
        )}
      </div>

      <div className="cw-cn-isp-mid">
        {unconfigured ? (
          <span className="cw-cn-unset" title={`${isp.isp}未配置探测`}>—</span>
        ) : lossOnly ? (
          <PrimaryReading
            value={lossFmt}
            tone={lossTone}
            title={`${isp.isp}丢包率 ${lossFmt.fullText}`}
          />
        ) : (
          <PrimaryReading
            value={latencyFmt}
            tone={latTone}
            title={`${isp.isp}延迟 ${latencyFmt.fullText}`}
          />
        )}
        {showRoutes && !unconfigured && isp.route && (
          <span
            className="cw-cn-route"
            data-tier={isp.route.tier}
            title={`${isp.isp}回程 · ${isp.route.label}`}
          >
            {isp.route.short || isp.route.label}
          </span>
        )}
      </div>

      <StatusRibbon trend={unconfigured ? EMPTY_HISTORY : trend} fields={fields} label={isp.isp} />
    </div>
  );
}

export const CardNetwork = memo(function CardNetwork({
  net,
  mode,
  fields,
}: {
  net: NetworkView | undefined;
  mode: HomeNetworkMode;
  fields: ThemeConfig["home"]["fields"];
}) {
  const format = getDs().format;
  const isps = net?.isps ?? [];
  const useIsp = mode === "isp" && isps.some((isp) => isp.targetCount > 0);
  const combined = net?.trend24h ?? EMPTY_HISTORY;

  const latencyFmt = format.latency(net?.latencyMs);
  const lossFmt = format.loss(net?.lossPct);
  const latTone = resolveLatencyTone(net?.latencyMs, net?.latencySeverity);
  const lossTone = resolveLossTone(net?.lossPct, net?.lossSeverity);
  const lossOnly = !fields.latency && fields.packetLoss;

  // Overall waveform tone reflects worst of enabled latency/loss severities
  const allUnresponsive =
    combined.length > 0 &&
    combined.some((b) => b.state === "unresponsive") &&
    !combined.some((b) => b.state === "measured");
  const waveTone: Tone = (() => {
    if (allUnresponsive) return "bad";
    if (lossOnly) {
      if (lossTone === "bad") return "bad";
      if (lossTone === "warn" || lossTone === "mild") return "warn";
      return lossTone === "muted" ? "muted" : "good";
    }
    if (latTone === "bad" || (fields.packetLoss && lossTone === "bad")) return "bad";
    if (latTone === "warn" || (fields.packetLoss && lossTone === "warn")) return "warn";
    return latTone;
  })();

  const aggTitle =
    mode === "isp" && !useIsp
      ? "未配置国内三网探测，自动展示综合读数"
      : undefined;
  const dual = fields.latency && fields.packetLoss;

  return (
    <div className="aura-card-foot">
      {useIsp ? (
        <div key="isp" className="cw-card-network cw-card-network-isps cw-foot-swap" data-layout="isp">
          {isps.map((isp) => (
            <IspChannel key={isp.code} isp={isp} fields={fields} />
          ))}
        </div>
      ) : (
        <div
          key="aggregate"
          className="cw-card-network cw-card-network-aggregate cw-foot-swap"
          data-layout="aggregate"
          data-dual={dual}
          title={aggTitle}
        >
          {fields.latency && (
            <div className="cw-cn-agg-col">
              <span className="cw-cn-label">综合延迟</span>
              <PrimaryReading
                value={latencyFmt}
                tone={latTone}
                title={`综合延迟 ${latencyFmt.fullText}`}
              />
            </div>
          )}

          {fields.packetLoss && (
            <div className="cw-cn-agg-col">
              <span className="cw-cn-label">{dual ? "丢包" : "综合丢包"}</span>
              <PrimaryReading
                value={lossFmt}
                tone={lossTone}
                title={`综合丢包率 ${lossFmt.fullText}`}
              />
            </div>
          )}

          <div className="cw-cn-agg-wave">
            <span className="cw-cn-label cw-cn-wave-lbl">24h 趋势</span>
            <div className="cw-cn-wave-slot">
              <AggregateWaveform
                trend={combined}
                tone={waveTone}
                showLatency={fields.latency}
                showLoss={fields.packetLoss}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
