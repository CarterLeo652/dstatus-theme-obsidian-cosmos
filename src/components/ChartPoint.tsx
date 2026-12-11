import { useId, type Ref } from "react";

interface ChartPointProps {
  ref?: Ref<SVGSVGElement>;
  color: string;
  className?: string;
  x?: string;
  y?: string;
  pulse?: boolean;
}

// Place the point in the outer SVG viewport so only its position scales with the plot.
export function ChartPoint({ ref, color, className = "", x, y, pulse }: ChartPointProps) {
  const glowId = `point-glow-${useId().replace(/:/g, "")}`;
  return (
    <svg ref={ref} className={`chart-point ${className}`} x={x} y={y} width="1" height="1"
      overflow="visible" color={color} pointerEvents="none" aria-hidden="true">
      <defs>
        <radialGradient id={glowId}>
          <stop offset="0%" stopColor="currentColor" stopOpacity=".95" />
          <stop offset="27%" stopColor="currentColor" stopOpacity=".72" />
          <stop offset="53%" stopColor="currentColor" stopOpacity=".32" />
          <stop offset="78%" stopColor="currentColor" stopOpacity=".09" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle r="9" fill={`url(#${glowId})`} className={pulse ? "chart-point-glow is-live" : "chart-point-glow"} />
      <circle r="2.4" fill="currentColor" />
      <circle r="1.25" fill="white" fillOpacity=".82" />
    </svg>
  );
}
