import { useLayoutEffect, useRef, type RefObject } from "react";

/** Move the plotted data when a selected interval arrives. The controls and plot frame stay in place. */
export function useRangeLift(ref: RefObject<HTMLElement | null>, displayedRange?: string) {
  const motion = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    const previous = motion.current;
    const from = element && previous?.playState === "running" ? getComputedStyle(element).transform : "translateY(4px)";
    previous?.cancel();
    motion.current = null;
    if (!element || !displayedRange || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    motion.current = element.animate([{ transform: from }, { transform: "translateY(0)" }], {
      duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    });
  }, [displayedRange, ref]);
  useLayoutEffect(() => () => motion.current?.cancel(), []);
}
