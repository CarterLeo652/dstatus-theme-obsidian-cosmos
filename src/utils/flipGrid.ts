import { useLayoutEffect, useRef, type RefObject } from "react";

interface FlipGridOptions {
  /** Data attribute name without `data-`, e.g. `"node-sid"` or `"platform-id"`. */
  dataAttr: string;
  /** Reset tracked rects without animating when this changes (e.g. viewMode or entity sid). */
  resetKey?: string | number;
  /** Duration in ms for FLIP position glide. */
  moveDuration?: number;
  /** Duration in ms for newly entering items. */
  enterDuration?: number;
  /** Per-item entrance stagger in ms. */
  staggerMs?: number;
  /** Max staggered items so large grids feel brisk. */
  maxStaggerItems?: number;
  /** Subtle scale on enter (1 for table rows, ~0.97 for cards). */
  enterScale?: number;
  /** Y offset in px on enter. */
  enterY?: number;
  /** Direct children of a positioned grid may change size between reorderings. */
  trackItemResizes?: boolean;
}

/**
 * Shared GPU FLIP + staggered entrance choreography for grids and lists.
 * Keeps items mounted across filter/tab/sort/search changes so surviving items glide
 * to their new coordinates while newly entering items rise smoothly into place.
 */
export function useFlipGrid(
  containerRef: RefObject<HTMLElement | null>,
  orderKey: string,
  opts: FlipGridOptions,
) {
  const prevPosRef = useRef<Map<string, { left: number; top: number }>>(new Map());
  const animations = useRef(new Map<HTMLElement, Animation>());
  const prevResetRef = useRef<string | number | undefined>(opts.resetKey);

  const {
    dataAttr,
    resetKey,
    moveDuration = 400,
    enterDuration = 360,
    staggerMs = 26,
    maxStaggerItems = 10,
    enterScale = 0.972,
    enterY = 12,
    trackItemResizes = false,
  } = opts;

  useLayoutEffect(() => {
    const running = animations.current;
    return () => {
      for (const animation of running.values()) animation.cancel();
      running.clear();
    };
  }, []);

  useLayoutEffect(() => {
    const running = animations.current;
    const container = containerRef.current;
    const resetChanged = prevResetRef.current !== resetKey;
    prevResetRef.current = resetKey;

    if (!container) {
      for (const animation of running.values()) animation.cancel();
      running.clear();
      prevPosRef.current.clear();
      return;
    }

    const reduced = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    const selector = `[data-${dataAttr}]`;
    const items = Array.from(container.querySelectorAll<HTMLElement>(selector));
    // React has already reordered the DOM. Capture each interrupted animation's
    // visual rect before canceling, then measure true transform-free layout slots
    // so CSS transforms like [data-reveal="wait"] translateY(24px) are never mistaken for layout moves.
    const animatedRects = new Map<HTMLElement, DOMRect>();
    for (const el of items) {
      if (running.has(el)) animatedRects.set(el, el.getBoundingClientRect());
    }
    for (const animation of running.values()) animation.cancel();
    running.clear();

    const gridRect = container.getBoundingClientRect();
    const originX = gridRect.left - container.scrollLeft;
    const originY = gridRect.top - container.scrollTop;
    const visibleOffsets = new Map<HTMLElement, { x: number; y: number }>();
    const nextPos = new Map<string, { left: number; top: number }>();

    for (const el of items) {
      const id = el.getAttribute(`data-${dataAttr}`);
      if (!id) continue;
      const animated = animatedRects.get(el);
      const direct = el.offsetParent === container;
      if (direct) nextPos.set(id, { left: el.offsetLeft, top: el.offsetTop });
      if (direct && !animated) continue;

      const r = el.getBoundingClientRect();
      if (animated) visibleOffsets.set(el, { x: animated.left - r.left, y: animated.top - r.top });
      if (!direct) {
        const style = getComputedStyle(el);
        let tx = 0;
        let ty = 0;
        if (style.transform && style.transform !== "none") {
          const m = new DOMMatrixReadOnly(style.transform);
          tx = m.m41;
          ty = m.m42;
        }
        nextPos.set(id, { left: r.left - tx - originX, top: r.top - ty - originY });
      }
    }

    const prevPos = prevPosRef.current;
    const hadPrevious = !resetChanged && prevPos.size > 0;

    if (hadPrevious && !reduced) {
      function track(el: HTMLElement, animation: Animation) {
        running.set(el, animation);
        animation.onfinish = () => {
          if (running.get(el) === animation) running.delete(el);
        };
      }

      let enterIdx = 0;
      const vh = window.innerHeight || 900;

      for (const el of items) {
        const id = el.getAttribute(`data-${dataAttr}`);
        if (!id) continue;
        const cur = nextPos.get(id);
        if (!cur) continue;
        const prev = prevPos.get(id);

        if (prev) {
          const offset = visibleOffsets.get(el);
          const dx = prev.left + (offset?.x ?? 0) - cur.left;
          const dy = prev.top + (offset?.y ?? 0) - cur.top;
          if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) {
            if (el.dataset.reveal === "wait") el.dataset.reveal = "in";
            track(el, el.animate(
              [
                { translate: `${dx.toFixed(1)}px ${dy.toFixed(1)}px` },
                { translate: "0 0" },
              ],
              {
                duration: moveDuration,
                easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              },
            ));
          }
        } else {
          const rectTop = cur.top + originY;
          if (rectTop > -120 && rectTop < vh * 1.2) {
            if (el.dataset.reveal === "wait") el.dataset.reveal = "in";
            const delay = Math.min(enterIdx, maxStaggerItems) * staggerMs;
            enterIdx++;
            track(el, el.animate(
              [
                {
                  opacity: 0,
                  translate: `0 ${enterY}px`,
                  scale: enterScale,
                },
                {
                  opacity: 1,
                  translate: "0 0",
                  scale: 1,
                },
              ],
              {
                duration: enterDuration,
                delay,
                easing: "cubic-bezier(0.16, 1, 0.3, 1)",
                fill: "backwards",
              },
            ));
          }
        }
      }
    }

    prevPosRef.current = nextPos;
  }, [
    containerRef,
    orderKey,
    dataAttr,
    resetKey,
    moveDuration,
    enterDuration,
    staggerMs,
    maxStaggerItems,
    enterScale,
    enterY,
  ]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!trackItemResizes || !container || typeof ResizeObserver === "undefined") return;
    const items = Array.from(container.querySelectorAll<HTMLElement>(`[data-${dataAttr}]`));
    const observer = new ResizeObserver(() => {
      // offsetLeft/Top reflect layout, even while a FLIP translation is in flight.
      // Opening one row and closing another can move siblings without resizing the grid.
      for (const el of items) {
        const id = el.getAttribute(`data-${dataAttr}`);
        if (id && el.offsetParent === container) {
          prevPosRef.current.set(id, { left: el.offsetLeft, top: el.offsetTop });
        }
      }
    });
    observer.observe(container);
    for (const item of items) observer.observe(item);
    return () => observer.disconnect();
  }, [containerRef, dataAttr, orderKey, trackItemResizes]);
}
