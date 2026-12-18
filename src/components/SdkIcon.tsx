import { memo, useEffect, useState } from "react";
import { getDs } from "../sdk";

const svgCache = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();

function loadSdkIcon(name: string, size: number): Promise<string | null> {
  if (!getDs().hasCapability("icons")) return Promise.resolve(null);
  const key = `${name}:${size}`;
  if (svgCache.has(key)) return Promise.resolve(svgCache.get(key) ?? null);
  const existing = inflight.get(key);
  if (existing) return existing;

  const task = getDs()
    .load("icons")
    .then((mod) => mod.svg(name, { size }))
    .then((raw) => {
      const safe = raw && raw.trim().startsWith("<svg") ? raw : null;
      svgCache.set(key, safe);
      inflight.delete(key);
      return safe;
    })
    .catch(() => {
      svgCache.set(key, null);
      inflight.delete(key);
      return null;
    });

  inflight.set(key, task);
  return task;
}

export const SdkIcon = memo(function SdkIcon({
  name,
  size = 13,
  className = "",
}: {
  name: string | null | undefined;
  size?: number;
  className?: string;
}) {
  if (!getDs().hasCapability("icons")) return Promise.resolve(null);
  const key = name ? `${name}:${size}` : "";
  const [state, setState] = useState<{ resolved: boolean; svg: string | null }>(() =>
    key && svgCache.has(key)
      ? { resolved: true, svg: svgCache.get(key) ?? null }
      : { resolved: false, svg: null },
  );

  useEffect(() => {
    if (!name) {
      setState({ resolved: true, svg: null });
      return;
    }
    const cacheKey = `${name}:${size}`;
    if (svgCache.has(cacheKey)) {
      setState({ resolved: true, svg: svgCache.get(cacheKey) ?? null });
      return;
    }
    setState({ resolved: false, svg: null });
    let alive = true;
    void loadSdkIcon(name, size).then((res) => {
      if (alive) setState({ resolved: true, svg: res });
    });
    return () => {
      alive = false;
    };
  }, [name, size]);

  if (!name || (state.resolved && !state.svg)) return null;

  return (
    <span
      className={`aura-sdk-ico ${state.svg ? "" : "is-pending"} ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
      dangerouslySetInnerHTML={state.svg ? { __html: state.svg } : undefined}
    />
  );
});
