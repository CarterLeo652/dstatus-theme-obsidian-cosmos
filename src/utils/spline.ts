export interface SplinePoint {
  x: number;
  y: number;
}

export interface SplineResult {
  line: string;
  area: string;
  endPt: SplinePoint | null;
}

/**
 * Fritsch-Carlson Monotone Cubic Hermite Spline -> SVG Cubic Bezier ("C") path.
 * - Guaranteed C1 smooth with ZERO overshoot / undershoot (never dips below baseline).
 * - Faithfully breaks on `null` gaps so missing samples are never faked.
 */
function segmentToBezier(pts: SplinePoint[]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) {
    const p = pts[0];
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.8).toFixed(1)} ${p.y.toFixed(1)}`;
  }
  if (n === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }

  const dx: number[] = new Array(n - 1);
  const dy: number[] = new Array(n - 1);
  const m: number[] = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(1e-4, pts[i + 1].x - pts[i].x);
    dy[i] = pts[i + 1].y - pts[i].y;
    m[i] = dy[i] / dx[i];
  }

  const tangents: number[] = new Array(n);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      tangents[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]);
    }
  }

  // Enforce strict monotonicity (Fritsch-Carlson alpha/beta clamp)
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }
    const alpha = tangents[i] / m[i];
    const beta = tangents[i + 1] / m[i];
    const sq = alpha * alpha + beta * beta;
    if (sq > 9) {
      const tau = 3 / Math.sqrt(sq);
      tangents[i] = tau * alpha * m[i];
      tangents[i + 1] = tau * beta * m[i];
    }
  }

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    const c1x = pts[i].x + h;
    const c1y = pts[i].y + tangents[i] * h;
    const c2x = pts[i + 1].x - h;
    const c2y = pts[i + 1].y - tangents[i + 1] * h;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
  }
  return d;
}

export function buildSmoothSeries(
  values: (number | null)[],
  opts: {
    width: number;
    height: number;
    padTop?: number;
    padBottom?: number;
    min?: number;
    max: number;
  },
): SplineResult {
  const n = values.length;
  if (n === 0) return { line: "", area: "", endPt: null };

  const padTop = opts.padTop ?? 4;
  const padBottom = opts.padBottom ?? 3;
  const minVal = opts.min ?? 0;
  const span = Math.max(1e-6, opts.max - minVal);
  const usableH = Math.max(4, opts.height - padTop - padBottom);
  const stepX = n > 1 ? opts.width / (n - 1) : 0;

  const segments: SplinePoint[][] = [];
  let cur: SplinePoint[] = [];
  let lastValid: SplinePoint | null = null;

  for (let i = 0; i < n; i++) {
    const v = values[i];
    if (typeof v === "number" && Number.isFinite(v)) {
      const clamped = Math.max(minVal, Math.min(opts.max, v));
      const x = i * stepX;
      const y = opts.height - padBottom - ((clamped - minVal) / span) * usableH;
      const pt = { x, y };
      cur.push(pt);
      lastValid = pt;
    } else if (cur.length > 0) {
      segments.push(cur);
      cur = [];
    }
  }
  if (cur.length > 0) segments.push(cur);

  const lineParts: string[] = [];
  const areaParts: string[] = [];
  const baseY = opts.height.toFixed(1);

  for (const seg of segments) {
    const segPath = segmentToBezier(seg);
    if (!segPath) continue;
    lineParts.push(segPath);
    if (seg.length >= 2) {
      const firstX = seg[0].x.toFixed(1);
      const lastX = seg[seg.length - 1].x.toFixed(1);
      areaParts.push(`${segPath} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`);
    }
  }

  return {
    line: lineParts.join(" "),
    area: areaParts.join(" "),
    endPt: lastValid,
  };
}
