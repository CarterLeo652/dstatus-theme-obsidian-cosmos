import { LayoutGrid, List, Search, Wifi, X } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { CommandHero } from "../components/CommandHero";
import { NodeGrid } from "../components/NodeGrid";
import { TitaniumSelect, type SelectOption } from "../components/TitaniumSelect";
import type { HomeNetworkMode, OverviewValue, SortKey, ThemeConfig } from "../dstatus-theme";
import { getDs, useResource, useStore } from "../sdk";
import { getNodeRegion } from "../utils/metrics";

interface HomePageProps {
  overview: OverviewValue | null;
  config: ThemeConfig;
  viewMode: "cards" | "list";
  onSetView: (view: "cards" | "list") => void;
  netMode: HomeNetworkMode;
  onToggleNetMode: () => void;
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
  overview,
  config,
  viewMode,
  onSetView,
  netMode,
  onToggleNetMode,
  onOpenNode,
}: HomePageProps) {
  const ds = getDs();
  const query = useStore(ds.homeQuery);
  const queryRes = useResource(ds.homeQuery.results);
  const netRes = useResource(ds.network);
  const allNodesRes = useResource(ds.nodes);
  const pinnedList = useStore(ds.preferences.pinned);

  const [selectedRegion, setSelectedRegion] = useState<string>("");

  const queriedNodes = queryRes.data?.list ?? allNodesRes.data?.list ?? [];
  const allNodes = allNodesRes.data?.list ?? queriedNodes;
  const totalCount = queryRes.data?.counts.status.all ?? allNodes.length;
  const groups = queryRes.data?.groups ?? [];
  const networkMap = netRes.data ?? {};

  const pinnedSet = useMemo(() => new Set(pinnedList), [pinnedList]);

  const visibleNodes = useMemo(() => {
    const filtered = selectedRegion
      ? queriedNodes.filter((n) => getNodeRegion(n).key === selectedRegion)
      : queriedNodes;
    if (pinnedSet.size === 0) return filtered;
    const pinned: typeof filtered = [];
    const rest: typeof filtered = [];
    for (const n of filtered) {
      if (pinnedSet.has(n.sid)) pinned.push(n);
      else rest.push(n);
    }
    return [...pinned, ...rest];
  }, [queriedNodes, selectedRegion, pinnedSet]);

  const selectedRegionLabel = useMemo(() => {
    if (!selectedRegion) return "";
    const match = allNodes.find((n) => getNodeRegion(n).key === selectedRegion);
    return match ? getNodeRegion(match).label : selectedRegion;
  }, [allNodes, selectedRegion]);

  const activeGroup = query.groups?.[0] ?? "";
  const activeStatus = (query.status ?? "all") as "all" | "online" | "offline";
  const activeSortBy = (query.sort?.by ?? "default") as SortKey;
  const activeSortDir = (query.sort?.dir ?? "desc") as "asc" | "desc";

  const handleTogglePin = useCallback(
    (sid: string) => {
      ds.preferences.pinned.toggle(sid);
    },
    [ds],
  );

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

  return (
    <main className="aura-main">
      <CommandHero
        overview={overview}
        nodes={allNodes}
        siteName={config.site.name}
        selectedRegion={selectedRegion}
        onSelectRegion={setSelectedRegion}
      />

      <div className="aura-toolbar">
        <div className="aura-pills">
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

          {selectedRegion && (
            <button
              type="button"
              className="aura-pill-btn is-active"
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
              type="search"
              className="aura-search-input"
              placeholder="搜索节点..."
              value={query.search ?? ""}
              onChange={(e) => ds.homeQuery.set({ search: e.target.value })}
            />
            {query.search ? (
              <button
                type="button"
                className="aura-search-clear"
                aria-label="清除搜索"
                onClick={() => ds.homeQuery.set({ search: "" })}
              >
                <X size={12} />
              </button>
            ) : null}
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

            <button
              type="button"
              className={`aura-pill-btn ${netMode === "isp" ? "is-active" : ""}`}
              onClick={onToggleNetMode}
              title="切换综合延迟与三网延迟"
            >
              <Wifi size={13} />
              <span>{netMode === "isp" ? "三网" : "综合"}</span>
            </button>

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
      ) : (
        <div
          key={`${viewMode}:${activeGroup}:${selectedRegion}:${activeStatus}:${activeSortBy}`}
          className="cw-grid-morph"
        >
          <NodeGrid
            nodes={visibleNodes}
            networkMap={networkMap}
            viewMode={viewMode}
            netMode={netMode}
            fields={config.home.fields}
            tagsVisible={config.home.tagsVisible}
            pinnedSet={pinnedSet}
            sortBy={activeSortBy}
            sortDir={activeSortDir}
            onTogglePin={handleTogglePin}
            onSortColumn={handleSortColumn}
            onOpenNode={onOpenNode}
          />
        </div>
      )}
    </main>
  );
}
