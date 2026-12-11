import { useEffect, useState } from "react";

export function ChartPendingStatus({ pending }: { pending: boolean }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!pending) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), 250);
    return () => window.clearTimeout(timer);
  }, [pending]);

  const updating = pending && visible;
  return (
    <span className="aura-chart-pending" role="status" title={updating ? "更新完成前显示上次曲线" : undefined}>
      {updating ? "更新中" : ""}
    </span>
  );
}
