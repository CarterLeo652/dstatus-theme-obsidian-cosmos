import { Activity, ChevronDown, ChevronRight } from "lucide-react";
import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import type { NetworkView, NodeView, OverviewValue, ThemeConfig } from "../dstatus-theme";
import { getDs, useResource } from "../sdk";
import { computeClusterHealth } from "../utils/metrics";
import { describeNodeHealthReason, formatNodeHealthReason, visibleNodeHealthReasons } from "../utils/nodeHealth";
import { usePopupPosition } from "../utils/popupPosition";
import { FluidCollapse } from "./FluidHeightBox";
import { ResourceNotice } from "./ResourceNotice";

const HEALTH_ORDER = { offline: 0, critical: 1, warn: 2, ok: 3 };

export function getOverviewHealth(overview: OverviewValue | null) {
  const health = computeClusterHealth(overview);
  const issueCount =
    (overview?.offline ?? 0) +
    (overview?.healthCounts?.critical ?? 0) +
    (overview?.healthCounts?.warn ?? 0);
  const allClear = health.tone === "good" && issueCount === 0;
  return { health, allClear };
}

export const HomeHealth = memo(function HomeHealth({ overview, config, networkMap, showNetwork, returnFocusId }: {
  overview: OverviewValue | null;
  config: ThemeConfig;
  networkMap: Record<string, NetworkView>;
  showNetwork: boolean;
  returnFocusId: string;
}) {
  const ds = getDs();
  const [open, setOpen] = useState(false);
  const { health, allClear: overviewAllClear } = getOverviewHealth(overview);
  // Subscribe to ds.nodes only when there are active alerts or the details popover is open.
  const nodesRes = useResource(!overviewAllClear || open ? ds.nodes : null);
  const nodes = nodesRes.availability === "ok" ? nodesRes.data?.list : undefined;
  const issueNodes = useMemo(() => (nodes ?? [])
    .filter((node) => node.health.level !== "ok")
    .sort((a, b) => HEALTH_ORDER[a.health.level] - HEALTH_ORDER[b.health.level]), [nodes]);
  const allClear = overviewAllClear && issueNodes.length === 0;
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = usePopupPosition(open, 8, "auto", "start");
  const panelId = useId();
  const showBar = !allClear || open;

  const first = issueNodes[0];
  const toReasons = (node: NodeView) =>
    visibleNodeHealthReasons(node, config.home.fields, showNetwork);
  const reason = first && toReasons(first)[0];
  const preview = reason ? describeNodeHealthReason(reason, networkMap[first.sid]) : null;
  const canViewTrends = config.nodePage.networkQuality && config.nodePage.tabs.some((tab) =>
    tab.id === "network-quality" && tab.visible && tab.availability === "ok",
  );
  const label = first ? `${issueNodes.length} 台节点需关注` : allClear && open ? "节点健康详情" : health.label;
  const tone = first ? (health.tone === "bad" ? "bad" : "warn") : health.tone;

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrap.current?.contains(event.target)) setOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (panel.current?.contains(document.activeElement)) trigger.current?.focus({ preventScroll: true });
      setOpen(false);
    };
    const onFocusIn = (event: FocusEvent) => {
      if (event.target instanceof Node && !wrap.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onEscape);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onEscape);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [open, panel]);

  return (
    <div className="cw-home-health" ref={wrap}>
      <FluidCollapse open={showBar} unmountOnExit returnFocusId={returnFocusId} className="cw-collapse-zero">
        <button
          type="button"
          ref={trigger}
          className={`cw-home-health-trigger${showBar ? "" : " is-clear"}`}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-disabled={!first && !open}
          tabIndex={first || open ? undefined : -1}
          onClick={() => { if (first || open) setOpen(!open); }}
        >
          <span className={`cw-home-health-status tone-${tone}`}>
            <Activity size={14} aria-hidden="true" />
            {label}
          </span>
          {first && (
            <span className="cw-home-health-preview">
              <span className="cw-home-health-preview-name">{first.name}</span>{" "}
              {preview && <span className="cw-home-health-preview-reason">{preview.label}</span>}{" "}
              {preview?.reading && <span className="cw-home-health-preview-reading">{preview.reading}</span>}
            </span>
          )}
          {(first || open) && <ChevronDown size={14} aria-hidden="true" className="cw-home-health-caret" />}
        </button>
      </FluidCollapse>

      {open && (
        <div id={panelId} ref={panel} className="aura-popover cw-home-health-report" aria-label="节点健康详情" role="region">
          <div className="aura-popover-head"><span className="aura-popover-title">节点健康详情</span></div>
          <ResourceNotice resource={nodesRes} label="节点" />
          {issueNodes.length === 0 && <p className="cw-home-health-note">{health.label}</p>}
          {issueNodes.map((node) => {
            const reasons = toReasons(node);
            const trends = canViewTrends && reasons.some((entry) => entry.kind === "latency" || entry.kind === "loss");
            const href = node.detailAvailability === "ok"
              ? ds.router.href("node", { sid: node.sid, tab: trends ? "network-quality" : undefined })
              : undefined;
            return (
              <div className="cw-home-health-entry" key={node.sid}>
                <div>
                  <div className="cw-home-health-node">{node.name}</div>
                  {reasons.length ? reasons.map((entry) => (
                    <div key={`${entry.kind}:${entry.targetId ?? ""}`} className={`cw-home-health-reason tone-${entry.level === "warn" ? "warn" : "bad"}`}>
                      {formatNodeHealthReason(entry, networkMap[node.sid])}
                    </div>
                  )) : (
                    <div className="cw-home-health-reason">{ds.format.state("health", node.health.level).text}</div>
                  )}
                </div>
                {href && (
                  <a
                    href={href}
                    className="cw-home-health-link"
                    aria-label={`${trends ? "查看网络趋势" : "查看节点详情"} ${node.name}`}
                    onClick={(event) => {
                      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      void ds.router.navigate(href);
                    }}
                  >
                    {trends ? "网络趋势" : "节点详情"}
                    <ChevronRight size={12} aria-hidden="true" />
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
