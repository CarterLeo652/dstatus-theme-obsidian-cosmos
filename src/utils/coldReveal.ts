import { useEffect, useRef, useState } from "react";

export type PageRevealMode = "cold" | "soft" | "off";

let coldRevealClaimed = false;

/** Cancel any pending cold-load opening ceremony once the visitor performs an in-app navigation. */
export function markColdRevealSpent() {
  coldRevealClaimed = true;
}

/**
 * Plays the unified 3-beat staggered entrance on BOTH cold refresh ("cw-cold-reveal")
 * and in-app navigation ("cw-soft-reveal"), starting synchronously on the exact frame
 * the page's real content becomes ready so skeletons never consume the animation.
 */
export function usePageReveal(
  ready: boolean,
  mode: PageRevealMode,
  releaseMs?: number,
): string {
  const claimedRef = useRef<"cold" | "soft" | null>(null);
  const [done, setDone] = useState(false);

  if (mode !== "off" && ready && claimedRef.current === null) {
    const reduced = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    if (mode === "cold") {
      if (!coldRevealClaimed) {
        coldRevealClaimed = true;
        if (!reduced) claimedRef.current = "cold";
      }
    } else if (!reduced) {
      claimedRef.current = "soft";
    }
  }

  const activeKind = !done && mode !== "off" ? claimedRef.current : null;
  const duration = releaseMs ?? (activeKind === "cold" ? 1500 : 920);

  useEffect(() => {
    if (!activeKind) return;
    const timer = window.setTimeout(() => setDone(true), duration);
    return () => window.clearTimeout(timer);
  }, [activeKind, duration]);

  return activeKind === "cold" ? "cw-cold-reveal" : activeKind === "soft" ? "cw-soft-reveal" : "";
}
