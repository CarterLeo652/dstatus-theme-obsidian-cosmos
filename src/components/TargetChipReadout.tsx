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
  const showLoss = metric === "loss" || (hasLoss && loss > 0);
  const showLatency = metric === "latency" || hasLatency;
  const latencyFirst = metric === "latency";

  return (
    <span className="aura-nq-target-readings">
      <span
        className={`aura-nq-target-reading ${latencyFirst ? latencyTone : "tone-muted"}`}
        data-placeholder={latencyText.placeholder.text}
        data-unshown={!showLatency || undefined}
        aria-hidden={!showLatency || undefined}
        style={{ order: latencyFirst ? 0 : 1 }}
      >
        <span className={latencyFirst ? "aura-nq-target-ms" : undefined}>
          {hasLatency ? latencyText.text : "—"}
        </span>
      </span>
      <span
        className={`aura-nq-target-reading ${lossTone}`}
        data-placeholder={lossText.placeholder.text}
        data-unshown={!showLoss || undefined}
        aria-hidden={!showLoss || undefined}
        style={{ order: latencyFirst ? 1 : 0 }}
      >
        <span className={latencyFirst ? undefined : "aura-nq-target-ms"}>
          {hasLoss ? lossText.text : "—"}
        </span>
      </span>
    </span>
  );
}
