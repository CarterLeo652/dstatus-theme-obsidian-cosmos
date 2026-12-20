import { LayoutGrid, List, RotateCcw, Search, Wifi, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CommandHero } from "../components/CommandHero";
import { FluidHeightBox } from "../components/FluidHeightBox";
import { ResourceNotice } from "../components/ResourceNotice";
import { NodeGrid } from "../components/NodeGrid";
import { SlidingPillGroup } from "../components/SlidingPillGroup";
import { TitaniumSelect, type SelectOption } from "../components/TitaniumSelect";
import type { SortKey, ThemeConfig } from "../dstatus-theme";
import { getDs, useResource, useStore } from "../sdk";
import { usePageReveal, type PageRevealMode } from "../utils/coldReveal";

interface HomePageProps {
  config: ThemeConfig;
  onOpenNode: (sid: string) => void;
  revealMode?: PageRevealMode;
}

const STATUS_OPTIONS: SelectOption<"all" | "online" | "offline">[] = [
  { value: "all", label: "全部状态" },
  { value: "online", label: "仅在线" },
  { value: "offline", label: "仅离线" },
];

export function HomePage({
  config,
  onOpenNode,
  revealMode = "off",
}: HomePageProps) {
  const ds = getDs();
  const fm = ds.format;
  const coldClass = usePageReveal(true, revealMode);
  const query = useStore(ds.homeQuery);
  const queryRes = useResource(ds.homeQuery.results);
  const allGroupsStore = useMemo(
    () => query.groups?.length ? ds.nodes.query({ ...query, groups: [] }) : null,
    [ds, query],
  );
  const allGroupsRes = useResource(allGroupsStore);
  const netRes = useResource(ds.network);
  const prefView = useStore(ds.preferences.homeView);
  const prefNet = useStore(ds.preferences.homeNetwork);
  const pinnedSids = useStore(ds.preferences.pinned);
  const pinnedSet = useMemo(() => new Set(pinnedSids), [pinnedSids]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const filtersRef = useRef<HTMLDivElement>(null);

  // A remembered tag no longer matches any nodes once the host hides tags.
  useLayoutEffect(() => {
    if (!config.home.tagsVisible && query.tags?.length) {
      ds.homeQuery.set({ tags: [] });
    }
  }, [ds, config.home.tagsVisible, query.tags]);

  useEffect(() => {
    if (pinnedSids.length > 0 && !query.pinnedFirst) {
      ds.homeQuery.set({ pinnedFirst: true });
    }
  }, [ds, pinnedSids.length, query.pinnedFirst]);

  const onTogglePin = useCallback(
    (sid: string) => {
      const had = ds.preferences.pinned.get().includes(sid);
      ds.preferences.pinned.toggle(sid);
      if (!had) ds.homeQuery.set({ pinnedFirst: true });
    },
    [ds],
  );

  const viewMode: "cards" | "list" = prefView === "list" ? "list" : "cards";
  const netMode = prefNet;
  const [viewSwapped, setViewSwapped] = useState(false);

  const onSetView = useCallback(
    (next: "cards" | "list") => {
      if (next !== viewMode) setViewSwapped(true);
      ds.preferences.homeView.set(next === "list" ? "list" : "card");
    },
    [ds, viewMode],
  );

  const onToggleNetMode = useCallback(() => {
    const mode = ds.preferences.homeNetwork;
    mode.set(mode.get() === "isp" ? "aggregate" : "isp");
  }, [ds]);

  const selectedRegions = query.regions ?? [];
  const showRegions = config.home.region.enabled;
  const fields = config.home.fields;
  const showNetwork = config.home.networkEnabled && config.home.networkHasTargets &&
    (fields.latency || fields.packetLoss);
  const sortOptions = useMemo(() => ds.nodes.sortOptions.map(({ key }) => ({
    value: key, label: fm.sort(key).text,
  })), [ds, fm]);
  const selectRegion = useCallback((key: string) => {
    ds.homeQuery.set({ regions: key ? [key] : [] });
  }, [ds]);

  // Press "/" to quickly focus node search.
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

  const visibleNodes = queryRes.data?.list ?? [];
  const totalCount = (allGroupsStore ? allGroupsRes : queryRes).data?.list.length ?? 0;
  const groups = queryRes.data?.groups ?? [];
  const tags = config.home.tagsVisible ? (queryRes.data?.tags ?? []) : [];
  const networkMap = netRes.data ?? {};

  const activeGroup = query.groups?.[0] ?? "";
  const activeTag = query.tags?.[0] ?? "";
  const activeStatus = (query.status ?? "all") as "all" | "online" | "offline";
  const activeSortBy = (query.sort?.by ?? "default") as SortKey;
  const activeSortDir = (query.sort?.dir ?? "desc") as "asc" | "desc";
  const tagOptions = useMemo(
    () => [{ value: "", label: "全部标签" }, ...tags.map((t) => ({ value: t.id, label: `${t.name} (${t.matchedCount})` }))],
    [tags],
  );

  useLayoutEffect(() => {
    const strip = filtersRef.current?.querySelector<HTMLElement>(".aura-pills");
    const selected = strip?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!strip || !selected) return;
    // Keep the selected group in view when a region chip takes some of its space.
    const revealGroup = () => {
      if (strip.scrollWidth <= strip.clientWidth) return;
      const left = selected.offsetLeft - strip.scrollLeft;
      const right = left + selected.offsetWidth;
      if (left < 0) strip.scrollLeft += left;
      else if (right > strip.clientWidth) strip.scrollLeft += right - strip.clientWidth;
    };
    revealGroup();
    const observer = new ResizeObserver(revealGroup);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [activeGroup, groups.length]);

  const chooseSort = useCallback((by: SortKey, toggleDirection = false) => {
    const option = ds.nodes.sortOptions.find((entry) => entry.key === by);
    if (!option) return;
    const dir = toggleDirection && by === activeSortBy
      ? (activeSortDir === "asc" ? "desc" : "asc")
      : option.defaultDirection;
    ds.homeQuery.set({ sort: { by, dir } });
  }, [ds, activeSortBy, activeSortDir]);

  const isLoading = queryRes.phase === "loading" && !queryRes.data;
  const hasFilters = Boolean(
    activeGroup || selectedRegions.length || activeStatus !== "all" || query.search?.trim() ||
    query.tags?.length || query.health?.length || (query.expiry && query.expiry !== "all"),
  );
  const isDeniedOrUnavailable = !isLoading && queryRes.availability !== "ok";
  const isFatalError = !isLoading && queryRes.availability === "ok" && Boolean(queryRes.error) && visibleNodes.length === 0;
  const isHomeBlocked = isDeniedOrUnavailable || isFatalError;

  return (
    <main className={`aura-main ${coldClass}`.trim()}>
      {isHomeBlocked ? (
        <section className="aura-empty aura-home-blocked" role="status" aria-live="polite">
          <div>
            {isDeniedOrUnavailable
              ? fm.availability(queryRes.availability).text
              : fm.error(queryRes.error).text}
          </div>
          {isFatalError && (
            <button
              type="button"
              className="aura-pill-btn is-active"
              style={{ marginTop: 12 }}
              onClick={() => {
                void queryRes.refresh();
                void ds.overview.refresh();
              }}
            >
              <RotateCcw size={12} />
              <span>重新加载</span>
            </button>
          )}
        </section>
      ) : (
        <>
          {config.home.nodesEnabled && (
            <CommandHero
              config={config}
              showRegions={showRegions}
              showNetwork={showNetwork}
              networkMap={networkMap}
              selectedRegions={selectedRegions}
              onSelectRegion={selectRegion}
            />
          )}

          <div className="aura-toolbar">
        <div ref={filtersRef} className="aura-toolbar-left aura-home-filters">
          <SlidingPillGroup activeKey={activeGroup || "__all__"} role="group" ariaLabel="节点分组">
            <button
              type="button"
              className={`aura-pill-btn ${!activeGroup ? "is-active" : ""}`}
              aria-pressed={!activeGroup}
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
                aria-pressed={activeGroup === g.id}
                onClick={() => ds.homeQuery.set({ groups: activeGroup === g.id ? [] : [g.id] })}
              >
                <span>{g.name}</span>
                <span className="aura-pill-count">{g.matchedCount}</span>
              </button>
            ))}
          </SlidingPillGroup>

          {selectedRegions.length > 0 && (
            <div className="aura-home-regions" role="group" aria-label="已选地区">
              {selectedRegions.map((region) => (
                <button
                  type="button"
                  key={region}
                  className="aura-pill-btn is-active cw-chip-pop"
                  onClick={(event) => {
                    const chip = event.currentTarget;
                    if (document.activeElement === chip) {
                      const neighbor = chip.nextElementSibling ?? chip.previousElementSibling;
                      const nextFocus = neighbor instanceof HTMLButtonElement ? neighbor :
                        filtersRef.current?.querySelector<HTMLButtonElement>('.aura-pills [aria-pressed="true"]');
                      (nextFocus ?? searchInputRef.current)?.focus({ preventScroll: true });
                    }
                    ds.homeQuery.set({ regions: selectedRegions.filter((key) => key !== region) });
                  }}
                >
                  地区: {queryRes.data?.regions.find((entry) => entry.id === region)?.name ?? region} ✕
                </button>
              ))}
            </div>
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
              aria-label="搜索节点"
              value={query.search ?? ""}
              onChange={(e) => ds.homeQuery.set({ search: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Escape" && query.search) {
                  e.preventDefault();
                  ds.homeQuery.set({ search: "" });
                }
              }}
            />
            {query.search ? (
              <button
                type="button"
                className="aura-search-clear cw-chip-pop"
                aria-label="清除搜索"
                onClick={() => {
                  searchInputRef.current?.focus({ preventScroll: true });
                  ds.homeQuery.set({ search: "" });
                }}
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
            {tags.length > 0 && (
              <TitaniumSelect
                className="aura-ctrl-filter"
                value={activeTag}
                options={tagOptions}
                ariaLabel="标签筛选"
                onChange={(v) => ds.homeQuery.set({ tags: v ? [v] : [] })}
              />
            )}

            <TitaniumSelect
              className="aura-ctrl-filter"
              value={activeStatus}
              options={STATUS_OPTIONS}
              ariaLabel="状态筛选"
              onChange={(v) => ds.homeQuery.set({ status: v })}
            />

            <TitaniumSelect
              className="aura-ctrl-sort"
              value={activeSortBy}
              options={sortOptions}
              ariaLabel="排序方式"
              prefix="排序:"
              placement="below"
              onChange={(by) => chooseSort(by)}
            />

            {showNetwork && (
              <button
                type="button"
                className={`aura-pill-btn ${netMode === "isp" ? "is-active" : ""}`}
                onClick={onToggleNetMode}
                title="切换综合与三网读数"
                aria-label="综合与三网读数"
                aria-pressed={netMode === "isp"}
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
                aria-pressed={viewMode === "cards"}
              >
                <LayoutGrid size={13} />
              </button>
              <button
                type="button"
                className={`aura-seg-btn ${viewMode === "list" ? "is-active" : ""}`}
                onClick={() => onSetView("list")}
                title="列表视图"
                aria-label="列表视图"
                aria-pressed={viewMode === "list"}
              >
                <List size={13} />
              </button>
            </div>
          </div>
        </div>
      </div>

      <ResourceNotice resource={queryRes} label="节点列表" />
      {showNetwork && <ResourceNotice resource={netRes} label="网络探测" />}

      {isLoading ? (
        <div className="aura-grid" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="cw-skel-card" />
          ))}
        </div>
      ) : (
        <FluidHeightBox
          morphKey={`${viewMode}:${activeGroup}:${selectedRegions.join(",")}:${activeStatus}:${visibleNodes.length}`}
        >
          <div key={viewMode} className={viewSwapped ? "cw-grid-morph is-cascade" : undefined}>
            <NodeGrid
              nodes={visibleNodes}
              networkMap={networkMap}
              viewMode={viewMode}
              netMode={netMode}
              showNetwork={showNetwork}
              fields={config.home.fields}
              tagsVisible={config.home.tagsVisible}
              hasFilters={hasFilters}
              onResetFilters={() => ds.homeQuery.reset()}
              sortBy={activeSortBy}
              sortDir={activeSortDir}
              pinnedSet={pinnedSet}
              onTogglePin={onTogglePin}
              onSortColumn={(by) => chooseSort(by, true)}
              onOpenNode={onOpenNode}
            />
          </div>
        </FluidHeightBox>
      )}
        </>
      )}
    </main>
  );
}
