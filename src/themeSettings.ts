import { createContext, useContext } from "react";
import type { ThemeConfig } from "./dstatus-theme";

function mapMode(value: unknown) {
  if (value === "3D 地球" || value === "2D 地图" || value === "关闭") return value;
  return null;
}

// The host merges schema defaults. Keep the original appearance on older hosts and partial snapshots.
export function readSettings(values: ThemeConfig["themeSettings"] = {}, showRoutes = true) {
  return {
    showRoutes,
    accent: values.accent === "冰蓝" ? "ice" : values.accent === "星紫" ? "violet" : "gold",
    staticMotion: values.motion === "静止",
    quiet: values.motion === "静止" || values.motion === "精简",
    stars: values.starfield !== "关闭",
    sparse: values.starfield === "稀疏",
    brightness: values.starBrightness === "微光" ? 0.35 : values.starBrightness === "柔和" ? 0.65 : 1,
    drift: values.starSpeed === "缓慢" ? 0.45 : 1,
    eco: values.ecoMode === true,
    // Leave mapMode without a schema default so an explicit “跟随系统” overrides the v1.0.0 toggle.
    mapMode: values.mapMode === undefined && values.showGlobe === false ? "关闭" : mapMode(values.mapMode),
    mobileMapMode: mapMode(values.mobileMapMode),
    mapArcs: values.mapArcs !== false,
    mapSpeed: values.mapSpeed !== false,
    rotation: values.globeRotation === "关闭" ? 0 : values.globeRotation === "缓慢" ? 2 : 5.2,
    hoverRegion: values.hoverRegion !== false,
    showMetrics: values.showMetrics !== false,
    showThroughput: values.showThroughput !== false,
    cardGlow: values.cardGlow !== false,
    compactCards: values.compactCards === true,
  };
}

export type MapDisplay = Pick<ThemeConfig["home"]["regionMap"], "view" | "arcs" | "speed">;

export function resolveMapDisplay(
  home: ThemeConfig["home"],
  settings: ReturnType<typeof readSettings>,
  mobile: boolean,
): MapDisplay | null {
  if (!home.region.enabled) return null;
  const mode = (mobile && settings.mobileMapMode) || settings.mapMode;
  if (mode === "关闭") return null;
  if (mode) {
    return { view: mode === "2D 地图" ? "2d" : "3d", arcs: settings.mapArcs, speed: settings.mapSpeed };
  }
  const system = home.regionMap;
  return system.enabled && system.showMap && !(mobile && system.hideMobile) ? system : null;
}

export const ThemeSettings = createContext(readSettings());
export const useThemeSettings = () => useContext(ThemeSettings);

export function applySettings(settings: ReturnType<typeof readSettings>) {
  const root = document.documentElement;
  root.dataset.accent = settings.accent;
  root.toggleAttribute("data-static-motion", settings.staticMotion);
  root.toggleAttribute("data-compact-cards", settings.compactCards);
  root.style.setProperty("--star-brightness", String(settings.brightness));
}

export function reduceMotion() {
  return document.documentElement.hasAttribute("data-static-motion") ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
