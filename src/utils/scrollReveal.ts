import { useEffect, type RefObject } from "react";

/**
 * Scroll-triggered entrance choreography for below-the-fold cards and panels.
 *
 * - Elements already in or above the viewport on mount reveal immediately (zero flash)
 * - Elements below the fold glide smoothly into place with per-row stagger as you scroll
 * - Safe fallback when IntersectionObserver is unavailable or prefers-reduced-motion is enabled
 */
export function useScrollReveal(
  containerRef: RefObject<HTMLElement | null>,
  selector: string,
  depKey: string | number,
) {
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    const els = Array.from(root.querySelectorAll<HTMLElement>(selector));
    if (els.length === 0) return;

    const reduced =
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) ||
      typeof IntersectionObserver === "undefined";

    if (reduced) {
      for (const el of els) {
        el.removeAttribute("data-reveal");
        el.style.removeProperty("--reveal-delay");
      }
      return;
    }

    const vh = window.innerHeight || 900;
    const pending: HTMLElement[] = [];

    for (const el of els) {
      if (el.dataset.reveal === "in") continue;
      const rect = el.getBoundingClientRect();
      if (rect.top < vh * 0.96) {
        el.dataset.reveal = "in";
      } else {
        el.dataset.reveal = "wait";
        pending.push(el);
      }
    }

    if (pending.length === 0) return;

    const io = new IntersectionObserver(
      (entries) => {
        let batchIdx = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          if (el.dataset.reveal !== "in") {
            el.style.setProperty("--reveal-delay", `${Math.min(batchIdx, 5) * 52}ms`);
            el.dataset.reveal = "in";
            batchIdx++;
          }
          io.unobserve(el);
        }
      },
      { rootMargin: "0px 0px -28px 0px", threshold: 0.04 },
    );

    for (const el of pending) {
      io.observe(el);
    }

    return () => {
      io.disconnect();
    };
  }, [containerRef, selector, depKey]);
}
