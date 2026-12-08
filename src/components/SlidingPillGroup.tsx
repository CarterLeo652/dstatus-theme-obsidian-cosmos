import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

interface SlidingPillGroupProps {
  activeKey: string;
  className?: string;
  children: ReactNode;
  role?: string;
  ariaLabel?: string;
}

interface PillBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Container for mutually-exclusive pill/tab buttons with a gliding obsidian-gold indicator.
 * Driven directly by Web Animations API (zero extra React re-renders, zero CSS transition-ready
 * race conditions — guaranteed smooth glide from the very first click).
 */
export function SlidingPillGroup({
  activeKey,
  className = "aura-pills",
  children,
  role,
  ariaLabel,
}: SlidingPillGroupProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLSpanElement | null>(null);
  const prevBoxRef = useRef<PillBox | null>(null);
  const prevKeyRef = useRef<string>(activeKey);
  const animRef = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const thumb = thumbRef.current;
    if (!wrap || !thumb) return;

    const applyBox = (b: PillBox) => {
      thumb.style.transform = `translate3d(${b.x}px, ${b.y}px, 0)`;
      thumb.style.width = `${b.w}px`;
      thumb.style.height = `${b.h}px`;
      thumb.style.opacity = "1";
    };

    const measureActive = (): PillBox | null => {
      const activeEl = wrap.querySelector<HTMLElement>(".is-active");
      if (!activeEl) return null;
      return {
        x: activeEl.offsetLeft,
        y: activeEl.offsetTop,
        w: activeEl.offsetWidth,
        h: activeEl.offsetHeight,
      };
    };

    const next = measureActive();
    const keyChanged = prevKeyRef.current !== activeKey;
    prevKeyRef.current = activeKey;

    if (!next) {
      animRef.current?.cancel();
      animRef.current = null;
      thumb.style.opacity = "0";
      prevBoxRef.current = null;
      return;
    }

    const reduced = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    const prev = prevBoxRef.current;

    if (keyChanged && prev && !reduced) {
      let from = prev;
      if (animRef.current) {
        const wRect = wrap.getBoundingClientRect();
        const tRect = thumb.getBoundingClientRect();
        from = {
          x: tRect.left - wRect.left,
          y: tRect.top - wRect.top,
          w: tRect.width,
          h: tRect.height,
        };
        animRef.current.cancel();
        animRef.current = null;
      }

      applyBox(next);
      prevBoxRef.current = next;

      if (
        Math.abs(from.x - next.x) > 0.5 ||
        Math.abs(from.y - next.y) > 0.5 ||
        Math.abs(from.w - next.w) > 0.5 ||
        Math.abs(from.h - next.h) > 0.5
      ) {
        const anim = thumb.animate(
          [
            {
              transform: `translate3d(${from.x.toFixed(1)}px, ${from.y.toFixed(1)}px, 0)`,
              width: `${from.w.toFixed(1)}px`,
              height: `${from.h.toFixed(1)}px`,
            },
            {
              transform: `translate3d(${next.x.toFixed(1)}px, ${next.y.toFixed(1)}px, 0)`,
              width: `${next.w.toFixed(1)}px`,
              height: `${next.h.toFixed(1)}px`,
            },
          ],
          {
            duration: 340,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          },
        );
        animRef.current = anim;
        anim.onfinish = () => {
          if (animRef.current === anim) animRef.current = null;
        };
        anim.oncancel = () => {
          if (animRef.current === anim) animRef.current = null;
        };
      }
    } else if (!animRef.current) {
      applyBox(next);
      prevBoxRef.current = next;
    }

    const syncStatic = () => {
      if (animRef.current) return;
      const cur = measureActive();
      if (!cur) return;
      applyBox(cur);
      prevBoxRef.current = cur;
    };

    const ro = new ResizeObserver(syncStatic);
    ro.observe(wrap);
    for (const child of Array.from(wrap.children)) {
      if (child !== thumb) ro.observe(child);
    }
    let alive = true;
    document.fonts?.ready.then(() => {
      if (alive) syncStatic();
    });
    return () => {
      alive = false;
      ro.disconnect();
    };
  }, [activeKey]);

  useEffect(() => {
    return () => {
      animRef.current?.cancel();
      animRef.current = null;
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      className={`${className} cw-slide-group`}
      role={role}
      aria-label={ariaLabel}
    >
      <span ref={thumbRef} className="cw-pill-thumb" aria-hidden="true" />
      {children}
    </div>
  );
}
