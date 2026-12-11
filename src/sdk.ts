import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { Resource, ResourceStore, Store } from "./dstatus-theme";

export function getDs() {
  return window.DStatusTheme;
}

/** A pending time-range request can show the last confirmed window for this entity, with its original label. */
export function useDisplayedWindow<T>(scope: string, result: T | null, pending: boolean): T | null {
  const last = useRef<{ scope: string; value: T } | null>(null);
  useLayoutEffect(() => {
    if (!pending || last.current?.scope !== scope) last.current = result === null ? null : { scope, value: result };
  }, [scope, result, pending]);
  return result ?? (pending && last.current?.scope === scope ? last.current.value : null);
}

export function useStore<T>(store: Store<T>): T {
  // Some SDK projections allocate a fresh object on get(), even when denied.
  // Subscribe synchronously delivers the latest value, including changes since render.
  const source = useMemo(() => {
    let snapshot = store.get();
    return {
      read: () => snapshot,
      subscribe: (notify: () => void) => store.subscribe((next) => {
        if (!Object.is(snapshot, next)) {
          snapshot = next;
          notify();
        }
      }),
    };
  }, [store]);
  return useSyncExternalStore(source.subscribe, source.read, source.read);
}

const inactiveResource: Resource<never> = {
  data: null, phase: "ready", freshness: "live", availability: "disabled", error: null, receivedAt: null,
};
const inactiveStore: ResourceStore<never> = {
  get: () => inactiveResource,
  subscribe(listener) {
    const unsubscribe = () => {};
    listener(inactiveResource, unsubscribe);
    return unsubscribe;
  },
  refresh: async () => inactiveResource,
};

export function useResource<T>(
  store: ResourceStore<T> | null,
): Resource<T> & { refresh: () => Promise<Resource<T>> } {
  const source = store ?? inactiveStore;
  const r = useStore(source);
  return useMemo(() => ({ ...r, refresh: () => source.refresh() }), [r, source]);
}
