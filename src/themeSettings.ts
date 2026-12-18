import { createContext, useContext } from "react";
import type { ThemeConfig } from "./dstatus-theme";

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
    showGlobe: values.showGlobe !== false,
    rotation: values.globeRotation === "关闭" ? 0 : values.globeRotation === "缓慢" ? 2 : 5.2,
    hoverRegion: values.hoverRegion !== false,
    showMetrics: values.showMetrics !== false,
    showThroughput: values.showThroughput !== false,
    cardGlow: values.cardGlow !== false,
    compactCards: values.compactCards === true,
  };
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
