import type { NodeView, OverviewValue, Severity } from "../dstatus-theme";

const REGION_ZH: Record<string, string> = {
  CN: "中国",
  HK: "中国香港",
  TW: "中国台湾",
  MO: "中国澳门",
  JP: "日本",
  KR: "韩国",
  SG: "新加坡",
  US: "美国",
  CA: "加拿大",
  GB: "英国",
  UK: "英国",
  DE: "德国",
  FR: "法国",
  NL: "荷兰",
  RU: "俄罗斯",
  AU: "澳大利亚",
  IN: "印度",
  MY: "马来西亚",
  TH: "泰国",
  VN: "越南",
  PH: "菲律宾",
  ID: "印度尼西亚",
  CH: "瑞士",
  SE: "瑞典",
  FI: "芬兰",
  NO: "挪威",
  IT: "意大利",
  ES: "西班牙",
  PL: "波兰",
  TR: "土耳其",
  AE: "阿联酋",
  BR: "巴西",
  ZA: "南非",
  GLOBAL: "全球节点",
};

export function getNodeRegion(node: Pick<NodeView, "region">) {
  const rawCode = (node.region.code || "").trim().toUpperCase();
  const rawName = (node.region.name || "").trim();
  const key = rawCode || rawName.toUpperCase() || "GLOBAL";
  const label = REGION_ZH[rawCode] || rawName || rawCode || "未分区";
  return { key, label, region: node.region };
}

export function computeClusterHealth(ov: OverviewValue | null) {
  if (!ov) return { tone: "muted" as const, label: "暂无节点概况" };
  if (ov.total === 0) return { tone: "muted" as const, label: "暂无节点" };
  if (ov.online === 0) return { tone: "bad" as const, label: "节点全部离线" };
  const criticalCount = ov.healthCounts?.critical ?? 0;
  const warnCount = ov.healthCounts?.warn ?? 0;
  const offlineRatio = ov.offline / ov.total;

  if (offlineRatio >= 0.3 || criticalCount >= Math.max(2, Math.ceil(ov.total * 0.25))) {
    return { tone: "bad" as const, label: "高危告警" };
  }
  if (ov.offline >= 1 || criticalCount >= 1 || warnCount >= 1) {
    return { tone: "warn" as const, label: "部分告警" };
  }
  if (!ov.healthCounts?.ok && ov.resources.cpuAvg == null && ov.resources.memoryAvg == null) {
    return { tone: "muted" as const, label: "等待监测数据" };
  }
  return { tone: "good" as const, label: "全网正常" };
}

export function severityToTone(
  sev?: Severity | null,
  fallback?: "good" | "warn" | "bad" | "muted",
): "good" | "warn" | "bad" | "muted" {
  if (sev === "critical") return "bad";
  if (sev === "warn") return "warn";
  if (sev === "ok") return "good";
  return fallback ?? "muted";
}

export function pingTone(
  ms?: number | null,
  severity?: Severity | null,
): "good" | "warn" | "bad" | "muted" {
  if (severity && severity !== "unknown") {
    return severityToTone(severity);
  }
  if (ms == null || Number.isNaN(ms) || ms <= 0) return "muted";
  if (ms < 80) return "good";
  if (ms < 180) return "warn";
  return "bad";
}

export function loadTone(
  pct?: number | null,
  severity?: Severity | null,
): "good" | "warn" | "bad" {
  if (severity && severity !== "unknown") {
    const t = severityToTone(severity, "good");
    return t === "muted" ? "good" : t;
  }
  const v = pct ?? 0;
  if (v >= 90) return "bad";
  if (v >= 80) return "warn";
  return "good";
}
