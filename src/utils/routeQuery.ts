import { useSyncExternalStore } from "react";
import type { NodeTab, RouteValue } from "../dstatus-theme";
import { getDs } from "../sdk";

interface RangeSelection {
  sourceUrl: string;
  range: string;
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
  return {
    ...route.params,
    query: { ...route.params.query, range: local.range },
    tab: local.tab ?? route.params.tab,
  };
}

// A genuine SDK navigation supplies new route params, including on Back and Forward.
export function clearRouteRange() {
  publish(null);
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
  if (tab) url.hash = link.hash;

  // Filter the current history entry. Preserve preview parameters, SDK scroll metadata and the document.
  if (url.href === location.href) return;
  history.replaceState(history.state, "", url);
  publish({ sourceUrl: route.url, range: publicRange, tab });
}
