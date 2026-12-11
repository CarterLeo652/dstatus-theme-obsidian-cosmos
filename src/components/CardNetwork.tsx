import { memo, type CSSProperties } from "react";
import type { Formatted, HomeNetworkMode, NetworkBucket, NetworkView, ThemeConfig } from "../dstatus-theme";
import { getDs } from "../sdk";
import { severityToTone } from "../utils/metrics";
import { FluidHeightBox } from "./FluidHeightBox";
import "./card-network.css";

type Metric = "latencyMs" | "lossPct";
type Tone = ReturnType<typeof severityToTone>;

const metricLabels: Record<Metric, string> = { latencyMs: "延迟", lossPct: "丢包率" };
const emptyHistory: NetworkBucket[] = [];

// SDK buckets expose combined severity. The official mini charts grade each metric separately.
const historyThresholds = {
  latencyMs: { warning: 200, critical: 400 },
  lossPct: { warning: 3, critical: 10 },
} satisfies Record<Metric, { warning: number; critical: number }>;

function historyGrade(metric: Metric, value: number | null) {
  if (value === null) return "missing";
  const { warning, critical } = historyThresholds[metric];
  if (value >= critical) return "bad";
  return value >= warning ? "warn" : "good";
}

function bucketValue(bucket: NetworkBucket, metric: Metric) {
  // A bucket without latency can still carry a loss sample.
  const value = bucket[metric];
  return value != null && Number.isFinite(value) && value >= 0 ? value : null;
}

function historyCeiling(trends: readonly NetworkBucket[][], metric: Metric, floor: number) {
  let ceiling = floor;
  for (const trend of trends) {
    for (const bucket of trend) ceiling = Math.max(ceiling, bucketValue(bucket, metric) ?? 0);
  }
  return ceiling;
}

function MetricHistory({ trend, metric, ceiling, solid = false }: {
  trend: NetworkBucket[];
  metric: Metric;
  ceiling: number;
  solid?: boolean;
}) {
  const latency = metric === "latencyMs";
  return (
    <div
      className="cw-network-history"
      data-history={latency ? "latency" : "loss"}
      data-style={solid ? "solid" : "tracked"}
      role="img"
      aria-label={`最近 24 个完整小时的${metricLabels[metric]}`}
      style={{ "--network-hours": trend.length || 24 } as CSSProperties}
    >
      {trend.map((bucket) => {
        const value = bucketValue(bucket, metric);
        const fill = value === null || value === 0 ? 0 : Math.max(16, 88 * value / ceiling);
        const grade = historyGrade(metric, value);
        const lossMark = !latency && !solid && value !== null
          ? value < 0.1 ? "none" : grade === "good" ? "light" : "strong"
          : undefined;
        return (
          <span
            key={bucket.startAt}
            className="cw-network-hour"
            data-grade={grade}
            data-loss-mark={lossMark}
            style={{ "--network-fill": `${fill}%` } as CSSProperties}
            aria-hidden="true"
          />
        );
      })}
    </div>
  );
}

function NetworkReading({ value, tone, metric }: {
  value: Formatted;
  tone: Tone;
  metric: Metric;
}) {
  return (
    <span className="cw-card-network-reading" data-tone={tone} title={`${metricLabels[metric]} ${value.fullText}`}>
      <span className="cw-card-network-number">{value.num}</span>
      {value.unit && value.text !== value.num && <>{" "}<span className="cw-card-network-unit">{value.unit}</span></>}
    </span>
  );
}

export const CardNetwork = memo(function CardNetwork({ net, mode, fields }: {
  net: NetworkView | undefined;
  mode: HomeNetworkMode;
  fields: ThemeConfig["home"]["fields"];
}) {
  const format = getDs().format;
  const isps = net?.isps ?? [];
  const useIsp = mode === "isp" && isps.some((isp) => isp.targetCount > 0);
  const combined = net?.trend24h ?? emptyHistory;
  const displayedTrends = useIsp ? isps.map((isp) => isp.trend24h ?? emptyHistory) : [combined];
  const latencyMax = historyCeiling(displayedTrends, "latencyMs", 120);
  const lossMax = historyCeiling(displayedTrends, "lossPct", 8);
  const dual = fields.latency && fields.packetLoss;

  return (
    <div className="aura-card-foot">
      <FluidHeightBox morphKey={useIsp ? "isp" : mode} durationMs={220}>
        {useIsp ? (
          <div key="isp" className="cw-card-network cw-card-network-isps" data-layout="isp">
            {isps.map((isp) => {
              const unconfigured = isp.targetCount === 0 && isp.state === "no-data";
              const trend = isp.trend24h ?? emptyHistory;
              return (
                <div key={isp.code} className="cw-card-network-isp" data-configured={!unconfigured}>
                  <span className="cw-card-network-isp-name">{isp.isp}</span>
                  {unconfigured ? (
                    <span className="cw-card-network-unset" title={`${isp.isp}未配置探测`}>—</span>
                  ) : (
                    <>
                      <div className="cw-card-network-isp-values">
                        {fields.latency && <NetworkReading metric="latencyMs" value={format.latency(isp.latencyMs)} tone={severityToTone(isp.latencySeverity)} />}
                        {fields.packetLoss && <NetworkReading metric="lossPct" value={format.loss(isp.lossPct)} tone={severityToTone(isp.lossSeverity)} />}
                      </div>
                      <div className="cw-card-network-isp-trends" data-dual={dual}>
                        {fields.latency && <MetricHistory trend={trend} metric="latencyMs" ceiling={latencyMax} />}
                        {fields.packetLoss && <MetricHistory trend={trend} metric="lossPct" ceiling={lossMax} />}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div key="aggregate" className="cw-card-network cw-card-network-aggregate" data-layout="aggregate" data-dual={dual}>
            {fields.latency && (
              <div className="cw-card-network-metric">
                <NetworkReading metric="latencyMs" value={format.latency(net?.latencyMs)} tone={severityToTone(net?.latencySeverity)} />
                <MetricHistory trend={combined} metric="latencyMs" ceiling={latencyMax} solid={mode === "aggregate"} />
              </div>
            )}
            {fields.packetLoss && (
              <div className="cw-card-network-metric">
                <NetworkReading metric="lossPct" value={format.loss(net?.lossPct)} tone={severityToTone(net?.lossSeverity)} />
                <MetricHistory trend={combined} metric="lossPct" ceiling={lossMax} solid={mode === "aggregate"} />
              </div>
            )}
          </div>
        )}
      </FluidHeightBox>
    </div>
  );
});
