import { getDs } from "../sdk";

interface TargetChipReadoutProps {
  metric: "latency" | "loss" | "retrans";
  retrans?: number | null;
  latency: number | null | undefined;
  loss: number | null | undefined;
  latencyTone: string;
  lossTone: string;
}

export function TargetChipReadout({ metric, latency, loss, retrans, latencyTone, lossTone }: TargetChipReadoutProps) {
  const { format } = getDs();
  const hasLatency = typeof latency === "number" && Number.isFinite(latency);
  const hasLoss = typeof loss === "number" && Number.isFinite(loss);
  const latencyText = format.latency(hasLatency ? Math.max(0, latency) : null);
  const lossText = format.loss(hasLoss ? Math.max(0, loss) : null);
  const latencyFirst = metric === "latency";

  // Stack the variants to keep chip widths stable when switching metrics.
  return (
    <span className="aura-nq-target-readings">
      <span
        className={`aura-nq-target-variant ${latencyFirst ? "is-shown" : ""}`}
        aria-hidden={!latencyFirst}
      >
        <span className={`aura-nq-target-reading ${latencyTone}`}>
          <span className="aura-nq-target-ms">{hasLatency ? latencyText.text : "—"}</span>
        </span>
        {hasLoss && loss > 0 && (
          <span className={`aura-nq-target-reading ${lossTone}`}>
            <span>{lossText.text}</span>
          </span>
        )}
      </span>
      <span
        className={`aura-nq-target-variant ${metric === "loss" ? "is-shown" : ""}`}
        aria-hidden={metric !== "loss"}
      >
        <span className={`aura-nq-target-reading ${lossTone}`}>
          <span className="aura-nq-target-ms">{hasLoss ? lossText.text : "—"}</span>
        </span>
        {hasLatency && (
          <span className="aura-nq-target-reading tone-muted">
            <span>{latencyText.text}</span>
          </span>
        )}
      </span>
      {metric === "retrans" && (
        <span className="aura-nq-target-variant is-shown" title="最近有效首包重传率">
          <span className="aura-nq-target-reading">
            {retrans == null ? "—" : format.percent(retrans).text}
          </span>
        </span>
      )}
    </span>
  );
}
