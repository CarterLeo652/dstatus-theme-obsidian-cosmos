import { memo, useId, useMemo, useRef, useState } from "react";
import { buildSmoothSeries } from "../utils/spline";

interface ChartSeriesItem {
  label: string;
  color: string;
  data: (number | null)[] | null | undefined;
}

interface InteractiveChartProps {
  series: ChartSeriesItem[];
  timestamps?: number[];
  viewWidth?: number;
  height?: number;
  maxFixed?: number;
  minScale?: number;
  formatVal?: (v: number) => string;
  peakLabel?: string;
  compact?: boolean;
}

function formatAxisTime(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

export const InteractiveChart = memo(function InteractiveChart({
  series,
  timestamps,
  viewWidth = 520,
  height = 132,
  maxFixed,
  minScale = 1,
  formatVal,
  peakLabel = "PEAK",
  compact = false,
}: InteractiveChartProps) {
  const uid = useId().replace(/:/g, "");
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const viewHeight = 124;
  const padTop = 8;
  const padBottom = 6;
  const plotHeight = viewHeight - padTop - padBottom;

  const { curves, truePeak, yMax, pointCount } = useMemo(() => {
    let maxFound: number | null = null;
    let maxLen = timestamps?.length ?? 0;

    const norm = series.map((s) => {
      const arr = s.data ?? [];
      if (arr.length > maxLen) maxLen = arr.length;
      let latest: number | null = null;
      for (let i = 0; i < arr.length; i++) {
        const v = arr[i];
        if (typeof v === "number" && Number.isFinite(v)) {
          if (maxFound == null || v > maxFound) maxFound = v;
          latest = v;
        }
      }
      return { ...s, arr, latest };
    });

    const scaleMax =
      maxFixed ?? Math.max(minScale, maxFound != null ? maxFound * 1.12 : minScale);

    const built = norm.map((s) => {
      const spline = s.arr.length
        ? buildSmoothSeries(s.arr, {
            width: viewWidth,
            height: viewHeight,
            padTop,
            padBottom,
            min: 0,
            max: scaleMax,
          })
        : { line: "", area: "", endPt: null };
      return {
        ...s,
        path: spline.line,
        area: spline.area,
        endPt: spline.endPt,
      };
    });

    return {
      curves: built,
      truePeak: maxFound,
      yMax: scaleMax,
      pointCount: maxLen,
    };
  }, [series, timestamps, viewWidth, maxFixed, minScale]);

  const fmt = (v: number | null | undefined) =>
    v == null ? "—" : formatVal ? formatVal(v) : `${Math.round(v)}%`;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointCount < 2 || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const rel = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const idx = Math.round(rel * (pointCount - 1));
    setHoverIdx(idx);
  };

  const handlePointerLeave = () => setHoverIdx(null);

  const hoverPct = hoverIdx != null && pointCount > 1 ? (hoverIdx / (pointCount - 1)) * 100 : null;
  const hoverX =
    hoverIdx != null && pointCount > 1 ? (hoverIdx / (pointCount - 1)) * viewWidth : null;
  const hoverTime =
    hoverIdx != null && timestamps && timestamps[hoverIdx] != null
      ? formatAxisTime(timestamps[hoverIdx])
      : "";

  return (
    <div className={`chart-box ${compact ? "is-compact" : ""}`}>
      <div className="chart-legend-row">
        {curves.map((c) => {
          const val =
            hoverIdx != null && c.arr[hoverIdx] != null ? c.arr[hoverIdx] : c.latest;
          return (
            <span key={c.label} className="chart-leg-item" style={{ color: c.color }}>
              <span className="chart-leg-swatch" style={{ background: c.color }} />
              <span>{c.label}</span>
              <strong>{fmt(val)}</strong>
            </span>
          );
        })}
        {truePeak != null && (
          <span className="chart-leg-peak">
            {peakLabel} {fmt(truePeak)}
          </span>
        )}
      </div>

      <div
        ref={wrapRef}
        className="chart-plot-interactive"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        {/* Whisper-subtle Y-axis reference scale marks */}
        <span className="chart-y-tick is-top" aria-hidden="true">
          {fmt(yMax)}
        </span>
        <span className="chart-y-tick is-mid" aria-hidden="true">
          {fmt(yMax * 0.5)}
        </span>

        <svg
          viewBox={`0 0 ${viewWidth} ${viewHeight}`}
          width="100%"
          height={height}
          preserveAspectRatio="none"
          className="chart-svg-hdr"
        >
          <defs>
            {curves.map((c, idx) => (
              <linearGradient key={c.label} id={`cGrad-${uid}-${idx}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={c.color} stopOpacity={idx === 0 ? "0.24" : "0.12"} />
                <stop offset="68%" stopColor={c.color} stopOpacity={idx === 0 ? "0.05" : "0.02"} />
                <stop offset="100%" stopColor={c.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>

          {/* Ultra-fine precision guide lines */}
          <line
            x1="0"
            y1={padTop}
            x2={viewWidth}
            y2={padTop}
            stroke="var(--chart-grid)"
            strokeWidth="0.75"
            strokeDasharray="2 5"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="0"
            y1={padTop + plotHeight * 0.5}
            x2={viewWidth}
            y2={padTop + plotHeight * 0.5}
            stroke="var(--chart-grid)"
            strokeWidth="0.75"
            strokeDasharray="2 5"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="0"
            y1={viewHeight - padBottom}
            x2={viewWidth}
            y2={viewHeight - padBottom}
            stroke="var(--chart-grid)"
            strokeWidth="0.85"
            vectorEffect="non-scaling-stroke"
          />

          {curves.map((c, idx) =>
            c.area ? <path key={`a-${c.label}`} d={c.area} fill={`url(#cGrad-${uid}-${idx})`} /> : null,
          )}

          {/* Soft optical bloom pass on primary series */}
          {curves[0]?.path && (
            <path
              d={curves[0].path}
              fill="none"
              stroke={curves[0].color}
              strokeOpacity="0.22"
              strokeWidth="4.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}

          {curves.map((c, idx) =>
            c.path ? (
              <path
                key={`p-${c.label}`}
                d={c.path}
                fill="none"
                stroke={c.color}
                strokeWidth={idx === 0 ? "1.85" : "1.45"}
                opacity={idx === 0 ? "1" : "0.82"}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ) : null,
          )}

          {hoverX == null &&
            curves.map((c, idx) =>
              c.endPt ? (
                <g key={`e-${c.label}`}>
                  {idx === 0 && (
                    <circle
                      cx={c.endPt.x}
                      cy={c.endPt.y}
                      r="5.5"
                      fill={c.color}
                      fillOpacity="0.2"
                      className="cw-beacon-ring"
                    />
                  )}
                  <circle
                    cx={c.endPt.x}
                    cy={c.endPt.y}
                    r={idx === 0 ? "2.8" : "2.3"}
                    fill={c.color}
                    stroke="var(--chart-dot-stroke)"
                    strokeWidth="1.2"
                    className="chart-end-dot"
                  />
                </g>
              ) : null,
            )}

          {hoverX != null && (
            <>
              <line
                x1={hoverX}
                y1={padTop}
                x2={hoverX}
                y2={viewHeight - padBottom}
                stroke="var(--chart-cursor)"
                strokeWidth="1"
                strokeDasharray="2 3"
                vectorEffect="non-scaling-stroke"
              />
              {curves.map((c) => {
                const v = hoverIdx != null ? c.arr[hoverIdx] : null;
                if (typeof v !== "number" || !Number.isFinite(v)) return null;
                const y =
                  viewHeight -
                  padBottom -
                  (Math.max(0, Math.min(yMax, v)) / Math.max(1e-6, yMax)) * plotHeight;
                return (
                  <g key={`h-${c.label}`}>
                    <circle cx={hoverX} cy={y} r="6.2" fill={c.color} fillOpacity="0.18" />
                    <circle
                      cx={hoverX}
                      cy={y}
                      r="3.2"
                      fill="var(--chart-dot-stroke)"
                      stroke={c.color}
                      strokeWidth="1.75"
                    />
                  </g>
                );
              })}
            </>
          )}
        </svg>

        {hoverIdx != null && hoverPct != null && (
          <div
            className={`chart-tooltip ${hoverPct > 68 ? "is-left" : ""}`}
            style={{ left: `${hoverPct}%` }}
          >
            {hoverTime && <div className="chart-tip-time">{hoverTime}</div>}
            {curves.map((c) => (
              <div key={c.label} className="chart-tip-row">
                <span className="chart-tip-dot" style={{ background: c.color }} />
                <span className="chart-tip-lbl">{c.label}</span>
                <strong style={{ color: c.color }}>{fmt(c.arr[hoverIdx])}</strong>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
