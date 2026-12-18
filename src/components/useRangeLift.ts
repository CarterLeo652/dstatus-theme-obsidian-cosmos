import { reduceMotion } from "../themeSettings";
import { useLayoutEffect, useRef, type RefObject } from "react";

/** Expressive staggered baseline bloom for bar strips when a new interval arrives. */
export function useRangeLift(ref: RefObject<HTMLElement | null>, displayedRange?: string) {
  const animations = useRef<Animation[]>([]);
  const prevRangeRef = useRef<string | undefined>(displayedRange);

  useLayoutEffect(() => {
    for (const anim of animations.current) anim.cancel();
    animations.current = [];
    const element = ref.current;
    const isSwitch = prevRangeRef.current !== undefined && prevRangeRef.current !== displayedRange;
    prevRangeRef.current = displayedRange;
    if (!element || !displayedRange || !isSwitch || reduceMotion()) {
      return;
    }

    const bars = Array.from(element.children) as HTMLElement[];
    if (bars.length > 1) {
      bars.forEach((bar, idx) => {
        const anim = bar.animate(
          [
            { opacity: 0.25, transform: "scaleY(0.28)", transformOrigin: "center bottom" },
            { opacity: 1, transform: "scaleY(1)", transformOrigin: "center bottom" },
          ],
          {
            duration: 340,
            delay: Math.min(idx, 28) * 10,
            easing: "cubic-bezier(0.22, 1.12, 0.36, 1)",
            fill: "backwards",
          },
        );
        animations.current.push(anim);
      });
    } else {
      animations.current.push(
        element.animate(
          [
            { opacity: 0.2, transform: "translateY(8px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          { duration: 320, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
        ),
      );
    }
    return () => {
      for (const anim of animations.current) anim.cancel();
      animations.current = [];
    };
  }, [displayedRange, ref]);
}
