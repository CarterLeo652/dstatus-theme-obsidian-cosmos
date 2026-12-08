import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { MapCoordinate, MapOutline, NodeView, ThemeConfig } from "../dstatus-theme";
import { getDs } from "../sdk";
import { getNodeRegion } from "../utils/metrics";
import { SmoothValue } from "./SmoothTelemetry";

interface GlobeRegionSummary {
  key: string;
  label: string;
  total: number;
  online: number;
  inSpeed: number;
  outSpeed: number;
}

interface StarMapGlobeProps {
  nodes: NodeView[];
  regionMap: ThemeConfig["home"]["regionMap"];
  selectedRegion: string;
  hoveredRegion: string;
  onSelectRegion: (key: string) => void;
}

const FALLBACK_ANCHORS: Record<string, MapCoordinate> = {
  CN: [104.2, 35.8],
  HK: [114.17, 22.32],
  TW: [121.0, 23.7],
  MO: [113.54, 22.2],
  JP: [138.25, 36.2],
  KR: [127.77, 35.9],
  SG: [103.82, 1.35],
  US: [-98.58, 39.83],
  CA: [-106.35, 56.13],
  GB: [-3.44, 55.38],
  UK: [-3.44, 55.38],
  DE: [10.45, 51.17],
  FR: [2.21, 46.23],
  NL: [5.29, 52.13],
  RU: [95.0, 61.5],
  AU: [133.78, -25.27],
  IN: [78.96, 20.59],
  MY: [101.98, 4.21],
  TH: [100.99, 15.87],
  VN: [108.28, 14.06],
  PH: [121.77, 12.88],
  ID: [113.92, -0.79],
  CH: [8.23, 46.82],
  SE: [18.64, 60.13],
  FI: [25.75, 61.92],
  NO: [8.47, 60.47],
  IT: [12.57, 41.87],
  ES: [-3.75, 40.46],
  PL: [19.15, 51.92],
  TR: [35.24, 38.96],
  AE: [53.85, 23.42],
  BR: [-51.93, -14.24],
  ZA: [22.94, -30.56],
};

const DEG = Math.PI / 180;

function lonLatToVec(lon: number, lat: number): [number, number, number] {
  const la = lat * DEG;
  const lo = lon * DEG;
  const cosLa = Math.cos(la);
  return [cosLa * Math.sin(lo), Math.sin(la), cosLa * Math.cos(lo)];
}

function projectOrtho(
  lon: number,
  lat: number,
  rotLon: number,
  rotLat: number,
  cx: number,
  cy: number,
  radius: number,
  alt = 1,
): { x: number; y: number; z: number } {
  const la = lat * DEG;
  const dLo = (lon - rotLon) * DEG;
  const rLa = rotLat * DEG;

  const cosLa = Math.cos(la);
  const sinLa = Math.sin(la);
  const cosDLo = Math.cos(dLo);
  const sinDLo = Math.sin(dLo);
  const cosRLa = Math.cos(rLa);
  const sinRLa = Math.sin(rLa);

  const x3 = cosLa * sinDLo;
  const y3 = cosRLa * sinLa - sinRLa * cosLa * cosDLo;
  const z3 = sinRLa * sinLa + cosRLa * cosLa * cosDLo;

  const r = radius * alt;
  return { x: cx + x3 * r, y: cy - y3 * r, z: z3 };
}

interface SlerpArc {
  va: [number, number, number];
  vb: [number, number, number];
  omega: number;
  sinO: number;
}

function createSlerpArc(a: MapCoordinate, b: MapCoordinate): SlerpArc {
  const va = lonLatToVec(a[0], a[1]);
  const vb = lonLatToVec(b[0], b[1]);
  const dot = Math.max(-1, Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
  const omega = Math.acos(dot);
  return { va, vb, omega, sinO: Math.sin(omega) };
}

function evalSlerpArc(arc: SlerpArc, t: number): { lon: number; lat: number } {
  const { va, vb, omega, sinO } = arc;
  let x: number;
  let y: number;
  let z: number;
  if (sinO < 1e-4) {
    x = va[0] * (1 - t) + vb[0] * t;
    y = va[1] * (1 - t) + vb[1] * t;
    z = va[2] * (1 - t) + vb[2] * t;
  } else {
    const s0 = Math.sin((1 - t) * omega) / sinO;
    const s1 = Math.sin(t * omega) / sinO;
    x = va[0] * s0 + vb[0] * s1;
    y = va[1] * s0 + vb[1] * s1;
    z = va[2] * s0 + vb[2] * s1;
  }
  const len = Math.hypot(x, y, z) || 1;
  x /= len;
  y /= len;
  z /= len;
  return {
    lon: Math.atan2(x, z) / DEG,
    lat: Math.asin(Math.max(-1, Math.min(1, y))) / DEG,
  };
}

function evalQuadBezier(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  t: number,
): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * x0 + 2 * u * t * cx + t * t * x1,
    y: u * u * y0 + 2 * u * t * cy + t * t * y1,
  };
}

function shortestLonDelta(from: number, to: number): number {
  let d = ((to - from + 540) % 360) - 180;
  if (d < -180) d += 360;
  return d;
}

interface ScreenPin {
  key: string;
  label: string;
  x: number;
  y: number;
  z: number;
  total: number;
  online: number;
  inSpeed: number;
  outSpeed: number;
}

export const StarMapGlobe = memo(function StarMapGlobe({
  nodes,
  regionMap,
  selectedRegion,
  hoveredRegion,
  onSelectRegion,
}: StarMapGlobeProps) {
  const ds = getDs();
  const fm = ds.format;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapModRef = useRef<Awaited<ReturnType<typeof ds.load<"map">>> | null>(null);
  const outlineRef = useRef<MapOutline | null>(null);
  const pinsRef = useRef<ScreenPin[]>([]);
  const [tipPin, setTipPin] = useState<ScreenPin | null>(null);

  const is3D = regionMap.view !== "2d";

  // Aggregate active regions & live speed per region
  const activeRegions = useMemo<GlobeRegionSummary[]>(() => {
    const map = new Map<string, GlobeRegionSummary>();
    for (const n of nodes) {
      const reg = getNodeRegion(n);
      if (reg.key === "GLOBAL") continue;
      const cur = map.get(reg.key);
      if (cur) {
        cur.total += 1;
        if (n.online) cur.online += 1;
        cur.inSpeed += n.net.inSpeed ?? 0;
        cur.outSpeed += n.net.outSpeed ?? 0;
      } else {
        map.set(reg.key, {
          key: reg.key,
          label: reg.label,
          total: 1,
          online: n.online ? 1 : 0,
          inSpeed: n.net.inSpeed ?? 0,
          outSpeed: n.net.outSpeed ?? 0,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [nodes]);

  const activeRegionsRef = useRef(activeRegions);
  activeRegionsRef.current = activeRegions;

  const selectedRef = useRef(selectedRegion);
  selectedRef.current = selectedRegion;

  const hoveredRef = useRef(hoveredRegion);
  hoveredRef.current = hoveredRegion;

  const localHoverKeyRef = useRef<string>("");

  const rotRef = useRef({
    lon: 118,
    lat: 24,
    velLon: 0,
    velLat: 0,
    dragging: false,
    moved: false,
    lastX: 0,
    lastY: 0,
    initialized: false,
  });

  // Load SDK lazy map outline once
  useEffect(() => {
    let alive = true;
    ds.load("map")
      .then(async (mod) => {
        if (!alive) return;
        mapModRef.current = mod;
        const outline = await mod.outline();
        if (!alive) return;
        outlineRef.current = outline;
      })
      .catch(() => {
        // Sphere, graticule, beacons, and arcs still render cleanly even if outline fails
      });
    return () => {
      alive = false;
    };
  }, [ds]);

  // Helper to resolve country anchor coordinate
  const resolveAnchor = (code: string): MapCoordinate | null => {
    const mod = mapModRef.current;
    const fromSdk = mod?.anchor(code);
    if (fromSdk) return fromSdk;
    return FALLBACK_ANCHORS[code] ?? null;
  };

  // Focus initial longitude on primary active region once ready
  useEffect(() => {
    if (rotRef.current.initialized || activeRegions.length === 0) return;
    const firstAnchor = resolveAnchor(activeRegions[0].key);
    if (firstAnchor) {
      rotRef.current.lon = firstAnchor[0];
      rotRef.current.lat = Math.max(-28, Math.min(36, firstAnchor[1] * 0.65));
      rotRef.current.initialized = true;
    }
  }, [activeRegions]);

  // Main render loop (3D Orthographic Celestial Globe / 2D Star-Chart)
  useEffect(() => {
    if (!canvasRef.current || !wrapRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = Boolean(
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    );

    let visible = true;
    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.02 },
    );
    io.observe(wrapRef.current);

    let w = 360;
    let h = 216;
    const resize = () => {
      const rect = wrapRef.current?.getBoundingClientRect();
      if (!rect || rect.width < 40 || rect.height < 40) return;
      w = rect.width;
      h = rect.height;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrapRef.current);

    let rafId = 0;
    let lastNow = performance.now();
    let elapsedSec = 0;
    const focusWeights = new Map<string, number>();

    const stepFocusWeight = (code: string, isTarget: boolean, dt: number): number => {
      const prev = focusWeights.get(code) ?? (isTarget ? 1 : 0);
      const goal = isTarget ? 1 : 0;
      const next = prev + (goal - prev) * (1 - Math.exp(-dt * 8.5));
      const settled = Math.abs(goal - next) < 0.004 ? goal : next;
      if (settled === 0) focusWeights.delete(code);
      else focusWeights.set(code, settled);
      return settled;
    };

    const draw3D = (dt: number) => {
      const outline = outlineRef.current;

      const rot = rotRef.current;
      const focusKey = localHoverKeyRef.current || hoveredRef.current || selectedRef.current;
      const focusAnchor = focusKey ? resolveAnchor(focusKey) : null;

      if (!rot.dragging) {
        if (focusAnchor) {
          const targetLon = focusAnchor[0];
          const targetLat = Math.max(-34, Math.min(42, focusAnchor[1] * 0.72));
          const ease = 1 - Math.exp(-dt * 4.2);
          rot.lon += shortestLonDelta(rot.lon, targetLon) * ease;
          rot.lat += (targetLat - rot.lat) * ease;
          rot.velLon *= 0.82;
          rot.velLat *= 0.82;
        } else {
          if (Math.abs(rot.velLon) > 0.01 || Math.abs(rot.velLat) > 0.01) {
            rot.lon += rot.velLon * dt;
            rot.lat = Math.max(-45, Math.min(48, rot.lat + rot.velLat * dt));
            const damp = Math.exp(-dt * 4.5);
            rot.velLon *= damp;
            rot.velLat *= damp;
          } else if (!reducedMotion) {
            rot.lon = ((rot.lon + dt * 5.2 + 180) % 360) - 180;
            rot.lat += (22 - rot.lat) * (1 - Math.exp(-dt * 0.6));
          }
        }
      }

      ctx.clearRect(0, 0, w, h);

      const cx = w * 0.52;
      const cy = h * 0.5;
      const R = Math.min(w * 0.44, h * 0.45);

      // Subtle radial obsidian-gold atmospheric aura behind sphere
      const halo = ctx.createRadialGradient(cx, cy, R * 0.52, cx, cy, R * 1.18);
      halo.addColorStop(0, "rgba(10, 10, 11, 0.36)");
      halo.addColorStop(0.76, "rgba(240, 179, 90, 0.045)");
      halo.addColorStop(0.88, "rgba(240, 179, 90, 0.11)");
      halo.addColorStop(1, "rgba(240, 179, 90, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.18, 0, Math.PI * 2);
      ctx.fill();

      // Delicate oblique astronomical armillary ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.28);
      ctx.scale(1, 0.27);
      ctx.strokeStyle = "rgba(240, 179, 90, 0.13)";
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Clip interior of sphere for graticule + continents
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.clip();

      // Soft dark core shading
      const sphereBg = ctx.createRadialGradient(
        cx - R * 0.3,
        cy - R * 0.3,
        R * 0.1,
        cx,
        cy,
        R,
      );
      sphereBg.addColorStop(0, "rgba(24, 21, 18, 0.32)");
      sphereBg.addColorStop(0.75, "rgba(10, 10, 11, 0.52)");
      sphereBg.addColorStop(1, "rgba(240, 179, 90, 0.09)");
      ctx.fillStyle = sphereBg;
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

      // Whisper-thin graticule (parallels & meridians)
      ctx.lineWidth = 0.65;
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.strokeStyle =
          lat === 0 ? "rgba(240, 179, 90, 0.13)" : "rgba(238, 233, 223, 0.055)";
        ctx.beginPath();
        let pen = false;
        for (let lon = -180; lon <= 180; lon += 6) {
          const pt = projectOrtho(lon, lat, rot.lon, rot.lat, cx, cy, R);
          if (pt.z >= 0) {
            if (!pen) {
              ctx.moveTo(pt.x, pt.y);
              pen = true;
            } else {
              ctx.lineTo(pt.x, pt.y);
            }
          } else {
            pen = false;
          }
        }
        ctx.stroke();
      }

      for (let lon = -180; lon < 180; lon += 30) {
        ctx.strokeStyle = "rgba(238, 233, 223, 0.05)";
        ctx.beginPath();
        let pen = false;
        for (let lat = -84; lat <= 84; lat += 6) {
          const pt = projectOrtho(lon, lat, rot.lon, rot.lat, cx, cy, R);
          if (pt.z >= 0) {
            if (!pen) {
              ctx.moveTo(pt.x, pt.y);
              pen = true;
            } else {
              ctx.lineTo(pt.x, pt.y);
            }
          } else {
            pen = false;
          }
        }
        ctx.stroke();
      }

      // Draw countries when outline is ready
      const activeSet = new Set(activeRegionsRef.current.map((r) => r.key));
      for (const country of outline?.countries ?? []) {
        const code = country.code.toUpperCase();
        const isActive = activeSet.has(code);
        const fw = isActive ? stepFocusWeight(code, focusKey === code, dt) : 0;

        ctx.beginPath();
        let hasVisible = false;
        for (const poly of country.polygons) {
          for (const ring of poly) {
            let pen = false;
            for (let i = 0; i < ring.length; i++) {
              const [lo, la] = ring[i];
              const pt = projectOrtho(lo, la, rot.lon, rot.lat, cx, cy, R);
              if (pt.z >= -0.02) {
                hasVisible = true;
                if (!pen) {
                  ctx.moveTo(pt.x, pt.y);
                  pen = true;
                } else {
                  ctx.lineTo(pt.x, pt.y);
                }
              } else {
                pen = false;
              }
            }
          }
        }

        if (!hasVisible) continue;
        if (isActive) {
          const fillA = 0.16 + fw * 0.15;
          const strokeA = 0.46 + fw * 0.28;
          ctx.fillStyle = `rgba(240, 179, 90, ${fillA.toFixed(3)})`;
          ctx.strokeStyle =
            fw > 0.35
              ? `rgba(255, 224, 166, ${strokeA.toFixed(3)})`
              : `rgba(240, 179, 90, ${strokeA.toFixed(3)})`;
          ctx.lineWidth = 0.85 + fw * 0.25;
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = "rgba(238, 233, 223, 0.035)";
          ctx.strokeStyle = "rgba(238, 233, 223, 0.15)";
          ctx.lineWidth = 0.65;
          ctx.fill();
          ctx.stroke();
        }
      }

      ctx.restore();

      // Crisp outer sphere limb rim
      const rimGrad = ctx.createLinearGradient(cx + R, cy - R, cx - R, cy + R);
      rimGrad.addColorStop(0, "rgba(255, 232, 186, 0.55)");
      rimGrad.addColorStop(0.45, "rgba(240, 179, 90, 0.22)");
      rimGrad.addColorStop(1, "rgba(238, 233, 223, 0.08)");
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      // Active region coordinates
      const anchored = activeRegionsRef.current
        .map((r) => ({ region: r, coord: resolveAnchor(r.key) }))
        .filter((x): x is { region: GlobeRegionSummary; coord: MapCoordinate } => x.coord != null);

      // Draw 3D lifted great-circle arcs + continuous sub-pixel 60fps starlight comets
      if (regionMap.arcs && anchored.length >= 2) {
        const hub = anchored[0];
        const basePhase = (elapsedSec * 0.32) % 1;
        const arcSteps = 48;
        const trailSteps = 12;
        const trailSpan = 0.17;

        for (let i = 1; i < anchored.length; i++) {
          const peer = anchored[i];
          const arc = createSlerpArc(hub.coord, peer.coord);
          const liftScale = Math.min(0.2, 0.08 + (arc.omega / Math.PI) * 0.14);

          ctx.beginPath();
          let pen = false;
          for (let s = 0; s <= arcSteps; s++) {
            const t = s / arcSteps;
            const geo = evalSlerpArc(arc, t);
            const alt = 1 + liftScale * Math.sin(t * Math.PI);
            const pt = projectOrtho(geo.lon, geo.lat, rot.lon, rot.lat, cx, cy, R, alt);
            if (pt.z >= -0.06) {
              if (!pen) {
                ctx.moveTo(pt.x, pt.y);
                pen = true;
              } else {
                ctx.lineTo(pt.x, pt.y);
              }
            } else {
              pen = false;
            }
          }
          ctx.strokeStyle = "rgba(240, 179, 90, 0.28)";
          ctx.lineWidth = 1;
          ctx.stroke();

          // Continuous sub-pixel starlight comet with tapered luminous tail & soft bloom
          if (!reducedMotion) {
            const beadT = (basePhase + i * 0.31) % 1;
            const env = Math.pow(Math.sin(beadT * Math.PI), 0.52);

            // Tapered luminous tail
            let prevPt: { x: number; y: number; z: number } | null = null;
            for (let k = 0; k <= trailSteps; k++) {
              const frac = k / trailSteps;
              const tt = Math.max(0, beadT - (1 - frac) * trailSpan);
              const geo = evalSlerpArc(arc, tt);
              const alt = 1 + liftScale * Math.sin(tt * Math.PI);
              const pt = projectOrtho(geo.lon, geo.lat, rot.lon, rot.lat, cx, cy, R, alt);
              if (prevPt && pt.z >= -0.04 && prevPt.z >= -0.04) {
                const limbFade = Math.max(0, Math.min(1, (pt.z + 0.04) / 0.16));
                const segAlpha = env * limbFade * frac * frac * 0.85;
                if (segAlpha > 0.015) {
                  ctx.strokeStyle = `rgba(255, 228, 170, ${segAlpha.toFixed(3)})`;
                  ctx.lineWidth = 0.65 + frac * 1.45;
                  ctx.lineCap = "round";
                  ctx.beginPath();
                  ctx.moveTo(prevPt.x, prevPt.y);
                  ctx.lineTo(pt.x, pt.y);
                  ctx.stroke();
                }
              }
              prevPt = pt;
            }

            // Incandescent comet head at exact continuous beadT
            if (prevPt && prevPt.z >= -0.03) {
              const limbFade = Math.max(0, Math.min(1, (prevPt.z + 0.03) / 0.16));
              const headAlpha = env * limbFade;
              if (headAlpha > 0.02) {
                const glowR = 5.4;
                const cometGlow = ctx.createRadialGradient(
                  prevPt.x,
                  prevPt.y,
                  0.4,
                  prevPt.x,
                  prevPt.y,
                  glowR,
                );
                cometGlow.addColorStop(0, `rgba(255, 240, 206, ${(0.78 * headAlpha).toFixed(3)})`);
                cometGlow.addColorStop(0.45, `rgba(240, 179, 90, ${(0.34 * headAlpha).toFixed(3)})`);
                cometGlow.addColorStop(1, "rgba(240, 179, 90, 0)");
                ctx.fillStyle = cometGlow;
                ctx.beginPath();
                ctx.arc(prevPt.x, prevPt.y, glowR, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = `rgba(255, 248, 232, ${(0.96 * headAlpha).toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(prevPt.x, prevPt.y, 1.7, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }
      }

      // Draw glowing star beacons & collect hit targets
      const nextPins: ScreenPin[] = [];
      const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 2.6);
      for (const { region, coord } of anchored) {
        const pt = projectOrtho(coord[0], coord[1], rot.lon, rot.lat, cx, cy, R, 1.01);
        const fw = stepFocusWeight(region.key, focusKey === region.key, dt);
        const pin: ScreenPin = {
          key: region.key,
          label: region.label,
          x: pt.x,
          y: pt.y,
          z: pt.z,
          total: region.total,
          online: region.online,
          inSpeed: region.inSpeed,
          outSpeed: region.outSpeed,
        };
        nextPins.push(pin);

        if (pt.z < 0) {
          // Smoothly faded rear-hemisphere ghost marker
          const backAlpha = Math.max(0.05, 0.14 * (1 + pt.z));
          ctx.fillStyle = `rgba(240, 179, 90, ${backAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 1.5, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        const limbVis = Math.max(0.25, Math.min(1, pt.z / 0.18));
        const haloR = (6.2 + fw * 2.6) + pulse * 2.1;
        const glow = ctx.createRadialGradient(pt.x, pt.y, 0.8, pt.x, pt.y, haloR);
        glow.addColorStop(
          0,
          `rgba(255, 232, 184, ${((0.52 + fw * 0.24) * limbVis).toFixed(3)})`,
        );
        glow.addColorStop(1, "rgba(240, 179, 90, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, haloR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = fw > 0.4 ? "#fff4dc" : "#f5c470";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.45 + fw * 0.8, 0, Math.PI * 2);
        ctx.fill();

        if (pt.z > 0.18) {
          const textVis = Math.min(1, (pt.z - 0.18) / 0.22);
          ctx.font = `500 10px "JetBrains Mono", ui-monospace, monospace`;
          ctx.fillStyle =
            fw > 0.4
              ? `rgba(255, 240, 210, ${(0.96 * textVis).toFixed(3)})`
              : `rgba(238, 233, 223, ${((0.46 + pt.z * 0.38) * textVis).toFixed(3)})`;
          ctx.fillText(region.key, pt.x + 6, pt.y + 3.5);
        }
      }
      pinsRef.current = nextPins;
    };

    const draw2D = (dt: number) => {
      const outline = outlineRef.current;
      const mod = mapModRef.current;
      if (!outline || !mod) return;

      ctx.clearRect(0, 0, w, h);

      const padX = 8;
      const padY = 12;
      const mw = Math.max(40, w - padX * 2);
      const mh = Math.max(40, h - padY * 2);

      // Subtle map reticle lines
      ctx.strokeStyle = "rgba(238, 233, 223, 0.05)";
      ctx.lineWidth = 0.65;
      for (let i = 1; i <= 3; i++) {
        const y = padY + (mh * i) / 4;
        ctx.beginPath();
        ctx.moveTo(padX, y);
        ctx.lineTo(padX + mw, y);
        ctx.stroke();
      }

      const activeSet = new Set(activeRegionsRef.current.map((r) => r.key));
      const focusKey = localHoverKeyRef.current || hoveredRef.current || selectedRef.current;

      for (const country of outline.countries) {
        const code = country.code.toUpperCase();
        const isActive = activeSet.has(code);
        const fw = isActive ? stepFocusWeight(code, focusKey === code, dt) : 0;

        ctx.beginPath();
        for (const poly of country.polygons) {
          for (const ring of poly) {
            for (let i = 0; i < ring.length; i++) {
              const [px, py] = mod.project(ring[i][0], ring[i][1], mw, mh);
              if (i === 0) ctx.moveTo(padX + px, padY + py);
              else ctx.lineTo(padX + px, padY + py);
            }
            ctx.closePath();
          }
        }
        if (isActive) {
          ctx.fillStyle = `rgba(240, 179, 90, ${(0.14 + fw * 0.15).toFixed(3)})`;
          ctx.strokeStyle =
            fw > 0.35
              ? `rgba(255, 224, 166, ${(0.44 + fw * 0.28).toFixed(3)})`
              : `rgba(240, 179, 90, ${(0.44 + fw * 0.26).toFixed(3)})`;
          ctx.lineWidth = 0.75 + fw * 0.25;
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = "rgba(238, 233, 223, 0.03)";
          ctx.strokeStyle = "rgba(238, 233, 223, 0.13)";
          ctx.lineWidth = 0.6;
          ctx.fill();
          ctx.stroke();
        }
      }

      const anchored = activeRegionsRef.current
        .map((r) => {
          const coord = resolveAnchor(r.key);
          if (!coord) return null;
          const [px, py] = mod.project(coord[0], coord[1], mw, mh);
          return { region: r, x: padX + px, y: padY + py };
        })
        .filter((x): x is { region: GlobeRegionSummary; x: number; y: number } => x != null);

      if (regionMap.arcs && anchored.length >= 2) {
        const hub = anchored[0];
        const basePhase = (elapsedSec * 0.32) % 1;
        const trailSteps = 12;
        const trailSpan = 0.17;

        for (let i = 1; i < anchored.length; i++) {
          const peer = anchored[i];
          const mx = (hub.x + peer.x) / 2;
          const my = Math.min(hub.y, peer.y) - Math.min(34, Math.hypot(peer.x - hub.x, peer.y - hub.y) * 0.2);

          ctx.strokeStyle = "rgba(240, 179, 90, 0.28)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(hub.x, hub.y);
          ctx.quadraticCurveTo(mx, my, peer.x, peer.y);
          ctx.stroke();

          // Continuous sub-pixel 2D comet + tapered tail
          if (!reducedMotion) {
            const beadT = (basePhase + i * 0.31) % 1;
            const env = Math.pow(Math.sin(beadT * Math.PI), 0.52);

            let prevPt: { x: number; y: number } | null = null;
            for (let k = 0; k <= trailSteps; k++) {
              const frac = k / trailSteps;
              const tt = Math.max(0, beadT - (1 - frac) * trailSpan);
              const pt = evalQuadBezier(hub.x, hub.y, mx, my, peer.x, peer.y, tt);
              if (prevPt) {
                const segAlpha = env * frac * frac * 0.85;
                if (segAlpha > 0.015) {
                  ctx.strokeStyle = `rgba(255, 228, 170, ${segAlpha.toFixed(3)})`;
                  ctx.lineWidth = 0.65 + frac * 1.4;
                  ctx.lineCap = "round";
                  ctx.beginPath();
                  ctx.moveTo(prevPt.x, prevPt.y);
                  ctx.lineTo(pt.x, pt.y);
                  ctx.stroke();
                }
              }
              prevPt = pt;
            }

            if (prevPt && env > 0.02) {
              const glowR = 5.2;
              const cometGlow = ctx.createRadialGradient(prevPt.x, prevPt.y, 0.4, prevPt.x, prevPt.y, glowR);
              cometGlow.addColorStop(0, `rgba(255, 240, 206, ${(0.78 * env).toFixed(3)})`);
              cometGlow.addColorStop(0.45, `rgba(240, 179, 90, ${(0.34 * env).toFixed(3)})`);
              cometGlow.addColorStop(1, "rgba(240, 179, 90, 0)");
              ctx.fillStyle = cometGlow;
              ctx.beginPath();
              ctx.arc(prevPt.x, prevPt.y, glowR, 0, Math.PI * 2);
              ctx.fill();

              ctx.fillStyle = `rgba(255, 248, 232, ${(0.96 * env).toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(prevPt.x, prevPt.y, 1.65, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }

      const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 2.6);
      const nextPins: ScreenPin[] = [];
      for (const { region, x, y } of anchored) {
        const fw = stepFocusWeight(region.key, focusKey === region.key, dt);
        nextPins.push({
          key: region.key,
          label: region.label,
          x,
          y,
          z: 1,
          total: region.total,
          online: region.online,
          inSpeed: region.inSpeed,
          outSpeed: region.outSpeed,
        });

        const haloR = (5.8 + fw * 2.4) + pulse * 2;
        const glow = ctx.createRadialGradient(x, y, 0.8, x, y, haloR);
        glow.addColorStop(0, `rgba(255, 232, 184, ${(0.54 + fw * 0.24).toFixed(3)})`);
        glow.addColorStop(1, "rgba(240, 179, 90, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, haloR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = fw > 0.4 ? "#fff4dc" : "#f5c470";
        ctx.beginPath();
        ctx.arc(x, y, 2.4 + fw * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
      pinsRef.current = nextPins;
    };

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (document.hidden || !visible) {
        lastNow = now;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      if (!reducedMotion) elapsedSec += dt;
      if (is3D) draw3D(dt);
      else draw2D(dt);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      ro.disconnect();
    };
  }, [is3D, regionMap.arcs]);

  const hitTestPin = (clientX: number, clientY: number): ScreenPin | null => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    let best: ScreenPin | null = null;
    let bestDist = 18;
    for (const p of pinsRef.current) {
      if (p.z < 0) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!is3D) return;
    const rot = rotRef.current;
    rot.dragging = true;
    rot.moved = false;
    rot.lastX = e.clientX;
    rot.lastY = e.clientY;
    rot.velLon = 0;
    rot.velLat = 0;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rot = rotRef.current;
    if (is3D && rot.dragging) {
      const dx = e.clientX - rot.lastX;
      const dy = e.clientY - rot.lastY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) rot.moved = true;
      rot.lon = ((rot.lon - dx * 0.45 + 180) % 360) - 180;
      rot.lat = Math.max(-45, Math.min(48, rot.lat + dy * 0.35));
      rot.velLon = -dx * 10;
      rot.velLat = dy * 8;
      rot.lastX = e.clientX;
      rot.lastY = e.clientY;
      setTipPin(null);
      localHoverKeyRef.current = "";
      return;
    }

    const hit = hitTestPin(e.clientX, e.clientY);
    localHoverKeyRef.current = hit ? hit.key : "";
    setTipPin((prev) => {
      if (!hit && !prev) return prev;
      if (hit && prev && hit.key === prev.key && Math.abs(hit.x - prev.x) < 2) return prev;
      return hit;
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rot = rotRef.current;
    const wasMoved = rot.moved;
    rot.dragging = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!wasMoved) {
      const hit = hitTestPin(e.clientX, e.clientY);
      if (hit) {
        onSelectRegion(selectedRegion === hit.key ? "" : hit.key);
      }
    }
  };

  const handlePointerLeave = () => {
    rotRef.current.dragging = false;
    localHoverKeyRef.current = "";
    setTipPin(null);
  };

  const liveTipRegion = tipPin
    ? activeRegions.find((r) => r.key === tipPin.key) ?? null
    : null;

  return (
    <div
      ref={wrapRef}
      className={`cw-globe-stage ${is3D ? "is-3d" : "is-2d"} ${regionMap.hideMobile ? "is-hide-mob" : ""}`}
    >
      <canvas
        ref={canvasRef}
        className={`cw-globe-canvas ${tipPin ? "is-pointer" : is3D ? "is-grab" : ""}`}
        aria-label="全球节点星盘视图"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
      />

      {tipPin && (
        <div
          className="cw-globe-tip"
          style={{
            left: `${Math.min(Math.max(tipPin.x, 76), 290)}px`,
            top: `${Math.max(12, tipPin.y - 14)}px`,
          }}
        >
          <div className="cw-globe-tip-top">
            <strong>{tipPin.label}</strong>
            <span className="tone-gold">
              {liveTipRegion?.online ?? tipPin.online}/{liveTipRegion?.total ?? tipPin.total}
            </span>
          </div>
          {regionMap.speed && (
            <div className="cw-globe-tip-spd">
              <SmoothValue
                value={liveTipRegion?.inSpeed ?? tipPin.inSpeed}
                format={(v) => fm.speed(Math.max(0, v)).text}
                prefix="↓ "
                epsilon={0.5}
                resetKey={tipPin.key}
                className="tone-gold"
              />
              <SmoothValue
                value={liveTipRegion?.outSpeed ?? tipPin.outSpeed}
                format={(v) => fm.speed(Math.max(0, v)).text}
                prefix="↑ "
                epsilon={0.5}
                resetKey={tipPin.key}
                className="tone-ice"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
});
