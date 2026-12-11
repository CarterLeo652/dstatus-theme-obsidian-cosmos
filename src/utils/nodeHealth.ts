import type { HealthReason, NetworkView, NodeView, ThemeConfig } from "../dstatus-theme";
import { getDs } from "../sdk";

const REASON_ORDER = { offline: 0, critical: 1, warn: 2 };

export function visibleNodeHealthReasons(
  node: NodeView,
  fields: ThemeConfig["home"]["fields"],
  showNetwork: boolean,
) {
  return node.health.reasons.filter((reason) => {
    if (reason.kind === "latency") return showNetwork && fields.latency;
    if (reason.kind === "loss") return showNetwork && fields.packetLoss;
    return true;
  }).sort((a, b) => REASON_ORDER[a.level] - REASON_ORDER[b.level]);
}

export function describeNodeHealthReason(reason: HealthReason, network?: NetworkView) {
  const fm = getDs().format;
  const label = fm.healthReason(reason).text;
  const { kind, value, targetId } = reason;

  if (kind === "latency" || kind === "loss") {
    const target = targetId && network?.targets.find((entry) => entry.targetId === targetId)?.name;
    const currentValue = kind === "latency" ? network?.latencyMs : network?.lossPct;
    const aggregate = !targetId && value != null && network?.scope.mode === "aggregate" && currentValue === value;
    const source = target || (aggregate ? "综合" : "");
    const reading = value == null ? "" : kind === "latency" ? fm.latency(value).text : fm.loss(value).text;
    return { label: source ? `${label} · ${source}` : label, reading };
  }

  if ((kind === "cpu" || kind === "memory" || kind === "disk") && value != null) {
    return { label, reading: fm.percent(value).text };
  }
  return { label, reading: "" };
}

export function formatNodeHealthReason(reason: HealthReason, network?: NetworkView) {
  const { label, reading } = describeNodeHealthReason(reason, network);
  if (!reading) return label;
  const separator = reason.kind === "latency" || reason.kind === "loss" ? " " : " · ";
  return `${label}${separator}${reading}`;
}
