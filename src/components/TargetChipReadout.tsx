import { getDs } from "../sdk";

interface TargetChipReadoutProps {
  metric: "latency" | "loss";
  latency: number | null | undefined;
  loss: number | null | undefined;
  latencyTone: string;
  lossTone: string;
}

export function TargetChipReadout({ metric, latency, loss, latencyTone, lossTone }: TargetChipReadoutProps) {
  const { format } = getDs();
  const hasLatency = typeof latency === "number" && Number.isFinite(latency);
  const hasLoss = typeof loss === "number" && Number.isFinite(loss);
  const latencyText = format.latency(hasLatency ? Math.max(0, latency) : null);
  const lossText = format.loss(hasLoss ? Math.max(0, loss) : null);
  const latencyFirst = metric === "latency";

  // Stack both metric variants in the same grid cell so switching Latency <-> Loss keeps exact 0px width stability.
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
        className={`aura-nq-target-variant ${!latencyFirst ? "is-shown" : ""}`}
        aria-hidden={latencyFirst}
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
    </span>
  );
}
