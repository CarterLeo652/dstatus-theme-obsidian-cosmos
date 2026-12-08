import { LayoutGrid, List, RotateCcw, Search, Wifi, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CommandHero } from "../components/CommandHero";
import { FluidHeightBox } from "../components/FluidHeightBox";
import { NodeGrid } from "../components/NodeGrid";
import { SlidingPillGroup } from "../components/SlidingPillGroup";
import { TitaniumSelect, type SelectOption } from "../components/TitaniumSelect";
import type { SortKey, ThemeConfig } from "../dstatus-theme";
import { getDs, useResource, useStore } from "../sdk";
import { getNodeRegion } from "../utils/metrics";

interface HomePageProps {
  config: ThemeConfig;
  onOpenNode: (sid: string) => void;
}

const STATUS_OPTIONS: SelectOption<"all" | "online" | "offline">[] = [
  { value: "all", label: "全部状态" },
  { value: "online", label: "仅在线" },
  { value: "offline", label: "仅离线" },
];

const SORT_OPTIONS: SelectOption<SortKey>[] = [
  { value: "default", label: "默认顺序" },
  { value: "name", label: "节点名称" },
  { value: "cpu", label: "CPU 负载" },
  { value: "memory", label: "内存占用" },
  { value: "disk", label: "硬盘占用" },
  { value: "inSpeed", label: "下行速度" },
  { value: "outSpeed", label: "上行速度" },
  { value: "traffic", label: "开机总流量" },
  { value: "todayTraffic", label: "今日流量" },
  { value: "remainingTraffic", label: "剩余流量" },
  { value: "latency", label: "网络延迟" },
  { value: "loss", label: "丢包率" },
  { value: "expiry", label: "到期时间" },
  { value: "uptime", label: "在线时长" },
];

const ASC_DEFAULT_KEYS = new Set<SortKey>(["name", "latency", "expiry", "remainingTraffic"]);

export function HomePage({
  config,
  onOpenNode,
}: HomePageProps) {
  const ds = getDs();
  const fm = ds.format;
  const query = useStore(ds.homeQuery);
  const queryRes = useResource(ds.homeQuery.results);
  const netRes = useResource(ds.network);
  const allNodesRes = useResource(ds.nodes);
  const prefView = useStore(ds.preferences.homeView);
  const prefNet = useStore(ds.preferences.homeNetwork);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const viewMode: "cards" | "list" = prefView === "list" ? "list" : "cards";
  const netMode = prefNet;

  const onSetView = useCallback(
    (next: "cards" | "list") => {
      ds.preferences.homeView.set(next === "list" ? "list" : "card");
    },
    [ds],
  );

  const onToggleNetMode = useCallback(() => {
    ds.preferences.homeNetwork.set(prefNet === "isp" ? "aggregate" : "isp");
  }, [ds, prefNet]);

  const [selectedRegion, setSelectedRegion] = useState<string>("");

  const showRegions = config.home.region.enabled;
  const showNetwork =
    config.home.networkEnabled && config.home.networkHasTargets && config.home.fields.latency;

  useEffect(() => {
    if (!showRegions && selectedRegion) {
      setSelectedRegion("");
    }
  }, [showRegions, selectedRegion]);

  // Press "/" to quickly focus node search, "Escape" to clear/blur
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement | null)?.isContentEditable) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const queriedNodes = queryRes.data?.list ?? allNodesRes.data?.list ?? [];
  const allNodes = allNodesRes.data?.list ?? queriedNodes;
  const totalCount = queryRes.data?.counts.status.all ?? allNodes.length;
  const groups = queryRes.data?.groups ?? [];
  const networkMap = netRes.data ?? {};

  const visibleNodes = useMemo(() => {
    return showRegions && selectedRegion
      ? queriedNodes.filter((n) => getNodeRegion(n).key === selectedRegion)
      : queriedNodes;
  }, [queriedNodes, selectedRegion, showRegions]);

  const selectedRegionLabel = useMemo(() => {
    if (!selectedRegion) return "";
    const match = allNodes.find((n) => getNodeRegion(n).key === selectedRegion);
    return match ? getNodeRegion(match).label : selectedRegion;
  }, [allNodes, selectedRegion]);

  const activeGroup = query.groups?.[0] ?? "";
  const activeStatus = (query.status ?? "all") as "all" | "online" | "offline";
  const activeSortBy = (query.sort?.by ?? "default") as SortKey;
  const activeSortDir = (query.sort?.dir ?? "desc") as "asc" | "desc";

  const handleSortColumn = useCallback(
    (by: SortKey) => {
      if (activeSortBy === by) {
        ds.homeQuery.set({ sort: { by, dir: activeSortDir === "asc" ? "desc" : "asc" } });
      } else {
        ds.homeQuery.set({ sort: { by, dir: ASC_DEFAULT_KEYS.has(by) ? "asc" : "desc" } });
      }
    },
    [ds, activeSortBy, activeSortDir],
  );

  const isLoading = queryRes.phase === "loading" && allNodes.length === 0;
  const hasFilters = Boolean(
    activeGroup || selectedRegion || activeStatus !== "all" || (query.search ?? "").trim(),
  );

  const resetFilters = useCallback(() => {
    setSelectedRegion("");
    ds.homeQuery.set({ groups: [], status: "all", search: "" });
  }, [ds]);

  const homeAvailability =
    queryRes.availability !== "ok"
      ? queryRes.availability
      : allNodesRes.availability !== "ok"
        ? allNodesRes.availability
        : "ok";
  const homeError = queryRes.error ?? allNodesRes.error ?? null;

  return (
    <main className="aura-main">
      {config.home.nodesEnabled && (
        <CommandHero
          nodes={allNodes}
          siteName={config.site.name}
          showRegions={showRegions}
          showLatency={showNetwork}
          regionMap={config.home.regionMap}
          selectedRegion={selectedRegion}
          onSelectRegion={setSelectedRegion}
        />
      )}

      <div className="aura-toolbar">
        <div className="aura-toolbar-left">
          <SlidingPillGroup activeKey={activeGroup || "__all__"}>
            <button
              type="button"
              className={`aura-pill-btn ${!activeGroup ? "is-active" : ""}`}
              onClick={() => ds.homeQuery.set({ groups: [] })}
            >
              <span>全部</span>
              <span className="aura-pill-count">{totalCount}</span>
            </button>

            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`aura-pill-btn ${activeGroup === g.id ? "is-active" : ""}`}
                onClick={() => ds.homeQuery.set({ groups: activeGroup === g.id ? [] : [g.id] })}
              >
                <span>{g.name}</span>
                <span className="aura-pill-count">{g.catalogCount}</span>
              </button>
            ))}
          </SlidingPillGroup>

          {selectedRegion && (
            <button
              type="button"
              className="aura-pill-btn is-active cw-chip-pop"
              onClick={() => setSelectedRegion("")}
            >
              地区: {selectedRegionLabel} ✕
            </button>
          )}
        </div>

        <div className="aura-filter-controls">
          <div className="aura-search-wrap">
            <Search size={13} className="aura-search-icon" />
            <input
              ref={searchInputRef}
              type="search"
              className="aura-search-input"
              placeholder="搜索节点..."
              value={query.search ?? ""}
              onChange={(e) => ds.homeQuery.set({ search: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  if (query.search) ds.homeQuery.set({ search: "" });
                  e.currentTarget.blur();
                }
              }}
            />
            {query.search ? (
              <button
                type="button"
                className="aura-search-clear cw-chip-pop"
                aria-label="清除搜索"
                onClick={() => ds.homeQuery.set({ search: "" })}
              >
                <X size={12} />
              </button>
            ) : (
              <kbd className="aura-search-kbd" aria-hidden="true">
                /
              </kbd>
            )}
          </div>

          <div className="aura-control-row">
            <TitaniumSelect
              value={activeStatus}
              options={STATUS_OPTIONS}
              ariaLabel="状态筛选"
              onChange={(v) => ds.homeQuery.set({ status: v })}
            />

            <TitaniumSelect
              value={activeSortBy}
              options={SORT_OPTIONS}
              ariaLabel="排序方式"
              prefix="排序:"
              onChange={(by) =>
                ds.homeQuery.set({
                  sort: { by, dir: ASC_DEFAULT_KEYS.has(by) ? "asc" : "desc" },
                })
              }
            />

            {showNetwork && (
              <button
                type="button"
                className={`aura-pill-btn ${netMode === "isp" ? "is-active" : ""}`}
                onClick={onToggleNetMode}
                title="切换综合延迟与三网延迟"
              >
                <Wifi size={13} />
                <span key={netMode} className="cw-val-flip">
                  {netMode === "isp" ? "三网" : "综合"}
                </span>
              </button>
            )}

            <div className="aura-seg" role="group" aria-label="视图切换">
              <span
                className={`aura-seg-thumb ${viewMode === "list" ? "is-right" : ""}`}
                aria-hidden="true"
              />
              <button
                type="button"
                className={`aura-seg-btn ${viewMode === "cards" ? "is-active" : ""}`}
                onClick={() => onSetView("cards")}
                title="卡片视图"
                aria-label="卡片视图"
              >
                <LayoutGrid size={13} />
              </button>
              <button
                type="button"
                className={`aura-seg-btn ${viewMode === "list" ? "is-active" : ""}`}
                onClick={() => onSetView("list")}
                title="列表视图"
                aria-label="列表视图"
              >
                <List size={13} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="aura-grid" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="cw-skel-card" />
          ))}
        </div>
      ) : homeAvailability !== "ok" ? (
        <div className="aura-empty">
          <div>{fm.availability(homeAvailability).text}</div>
        </div>
      ) : homeError && visibleNodes.length === 0 ? (
        <div className="aura-empty">
          <div>{fm.error(homeError).text}</div>
          <button
            type="button"
            className="aura-pill-btn is-active"
            style={{ marginTop: 12 }}
            onClick={() => {
              void queryRes.refresh();
              void allNodesRes.refresh();
            }}
          >
            <RotateCcw size={12} />
            <span>重新加载</span>
          </button>
        </div>
      ) : (
        <FluidHeightBox
          morphKey={`${viewMode}:${activeGroup}:${selectedRegion}:${activeStatus}:${visibleNodes.length}`}
        >
          <div key={viewMode} className="cw-grid-morph">
            <NodeGrid
              nodes={visibleNodes}
              networkMap={networkMap}
              viewMode={viewMode}
              netMode={netMode}
              showNetwork={showNetwork}
              fields={config.home.fields}
              tagsVisible={config.home.tagsVisible}
              hasFilters={hasFilters}
              onResetFilters={resetFilters}
              sortBy={activeSortBy}
              sortDir={activeSortDir}
              onSortColumn={handleSortColumn}
              onOpenNode={onOpenNode}
            />
          </div>
        </FluidHeightBox>
      )}
    </main>
  );
}
