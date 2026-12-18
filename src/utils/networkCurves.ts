import type { ThemeConfig } from "../dstatus-theme";

interface Curve {
  label: string;
  group?: string | null;
  latency?: number | null;
  loss?: number | null;
}

// Apply display defaults only. Explicit picks retain click order and never disappear behind a limit.
export function defaultCurves<T extends Curve>(curves: T[], config: ThemeConfig["networkQuality"]): T[] {
  const { maxCurves, curvePriority } = config;
  const ordered = curves.slice();
  if (curvePriority && curvePriority !== "default") {
    ordered.sort((a, b) => {
      if (curvePriority === "name") return a.label.localeCompare(b.label, "zh");
      // Targets expose their configured group and name, not precise geographic coordinates.
      if (curvePriority === "region") return (a.group || a.label).localeCompare(b.group || b.label, "zh");
      if (curvePriority === "problem-first") {
        const loss = (b.loss ?? -1) - (a.loss ?? -1);
        if (loss) return loss;
      }
      if (a.latency == null || b.latency == null) return Number(a.latency == null) - Number(b.latency == null);
      return curvePriority === "latency-asc" ? a.latency - b.latency : b.latency - a.latency;
    });
  }
  return maxCurves && maxCurves > 0 ? ordered.slice(0, maxCurves) : ordered;
}
