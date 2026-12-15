import { useSyncExternalStore } from "react";
import type { NodeTab, RouteValue } from "../dstatus-theme";
import { getDs } from "../sdk";

interface RangeSelection {
  sourceUrl: string;
  range?: string;
  clearRange?: boolean;
  tab?: NodeTab;
}

let selection: RangeSelection | null = null;
const listeners = new Set<() => void>();

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

function publish(next: RangeSelection | null) {
  if (selection === next) return;
  selection = next;
  for (const listener of listeners) listener();
}

const snapshot = () => selection;

// A configuration update may republish the same SDK URL while the visitor is filtering this page.
export function useRangeParams(route: RouteValue) {
  const local = useSyncExternalStore(subscribe, snapshot);
  if (!local || local.sourceUrl !== route.url) return route.params;
  const nextQuery = local.clearRange
    ? (() => {
        const rest = { ...route.params.query };
        delete rest.range;
        return rest;
      })()
    : local.range
      ? { ...route.params.query, range: local.range }
      : route.params.query;
  return {
    ...route.params,
    query: nextQuery,
    tab: local.tab ?? route.params.tab,
  };
}

// A genuine SDK navigation supplies new route params, including on Back and Forward.
export function clearRouteRange() {
  publish(null);
}

export function setRouteTab(tab: NodeTab, range?: string | null) {
  const { router } = getDs();
  const route = router.route.get();
  const url = new URL(location.href);
  if (route.page !== "node" || new URL(route.url, url).pathname !== url.pathname) return;

  const baseQuery = { ...route.params.query };
  if (range === null) {
    delete baseQuery.range;
  } else if (typeof range === "string" && range) {
    baseQuery.range = range;
  } else if (selection?.sourceUrl === route.url && selection.range) {
    baseQuery.range = selection.range;
  }

  const href = router.href("node", {
    ...route.params,
    tab: tab === "overview" ? undefined : tab,
    query: baseQuery,
  });
  const link = new URL(href, url);
  const publicRange = link.searchParams.get("range");
  if (range === null) {
    url.searchParams.delete("range");
  } else if (publicRange) {
    url.searchParams.set("range", publicRange);
  }
  url.hash = tab === "overview" ? "" : link.hash;

  if (url.href !== location.href) {
    history.replaceState(history.state, "", url);
  }
  publish({
    sourceUrl: route.url,
    range: range === null ? undefined : (publicRange ?? (selection?.sourceUrl === route.url ? selection.range : undefined)),
    clearRange: range === null,
    tab,
  });
}

export function setRouteRange(range: string, tab?: NodeTab) {
  const { router } = getDs();
  const route = router.route.get();
  const url = new URL(location.href);
  if (route.page === "other" || new URL(route.url, url).pathname !== url.pathname) return;

  const href = router.href(route.page, { ...route.params, tab, query: { ...route.params.query, range } });
  const link = new URL(href, url);
  const publicRange = link.searchParams.get("range");
  if (!publicRange) return;
  url.searchParams.set("range", publicRange);
  if (tab) url.hash = tab === "overview" ? "" : link.hash;

  // Filter the current history entry. Preserve preview parameters, SDK scroll metadata and the document.
  if (url.href === location.href) return;
  history.replaceState(history.state, "", url);
  publish({ sourceUrl: route.url, range: publicRange, tab });
}
