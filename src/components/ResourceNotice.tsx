import { useEffect, useState } from "react";
import type { Resource } from "../dstatus-theme";
import { getDs, useStore } from "../sdk";

interface ResourceNoticeProps {
  resource: Resource<unknown> & { refresh: () => Promise<unknown> };
  label?: string;
}

export function ResourceNotice({ resource, label }: ResourceNoticeProps) {
  if (resource.availability !== "ok" || resource.data == null ||
      (resource.freshness !== "stale" && !resource.error)) return null;

  return <CachedResourceNotice resource={resource} label={label} />;
}

function CachedResourceNotice({ resource, label }: ResourceNoticeProps) {
  const ds = getDs();
  const connection = useStore(ds.connection);
  const disconnected = connection.state === "offline" || connection.state === "reconnecting";
  const checking = connection.state === "connecting" || resource.phase === "loading";

  // The first SDK snapshot and short background revalidations can both be marked stale.
  const awaitingFreshData = !resource.error && !connection.paused && !disconnected && !checking;
  const [showLastReading, setShowLastReading] = useState(false);
  useEffect(() => {
    setShowLastReading(false);
    if (!awaitingFreshData) return;
    const timer = window.setTimeout(() => setShowLastReading(true), 2000);
    return () => window.clearTimeout(timer);
  }, [awaitingFreshData, resource.receivedAt]);

  if (disconnected || connection.paused || (!resource.error && !(awaitingFreshData && showLastReading))) {
    return null;
  }

  return (
    <div className="aura-resource-notice" role="status">
      <span>
        {label && `${label} · `}
        {resource.error ? `${ds.format.error(resource.error).text}，显示上次结果` : "显示上次结果"}
        {resource.receivedAt != null && ` · 上次更新 ${ds.format.dateTime(resource.receivedAt, "datetime").text}`}
      </span>
      {resource.error && (
        <button
          type="button"
          className="aura-pill-btn"
          disabled={resource.phase === "loading"}
          onClick={() => void resource.refresh()}
        >
          重试
        </button>
      )}
    </div>
  );
}
