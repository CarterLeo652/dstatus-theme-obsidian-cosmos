import { useMemo, useSyncExternalStore } from "react";
import type { Resource, ResourceStore, Store } from "./dstatus-theme";

export function getDs() {
  return window.DStatusTheme;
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

export function useResource<T>(
  store: ResourceStore<T>,
): Resource<T> & { refresh: () => Promise<Resource<T>> } {
  const r = useStore(store);
  return useMemo(() => ({ ...r, refresh: () => store.refresh() }), [r, store]);
}
