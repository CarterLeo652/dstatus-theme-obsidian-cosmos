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

/** Keep the selection aligned when labels resize, wrap or change during a glide. */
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

    const place = (glide: boolean) => {
      const next = measureActive();
      if (!next) {
        animRef.current?.cancel();
        animRef.current = null;
        prevBoxRef.current = null;
        thumb.style.opacity = "0";
        return;
      }

      const previous = prevBoxRef.current;
      if (previous && previous.x === next.x && previous.y === next.y &&
          previous.w === next.w && previous.h === next.h) return;

      let from = previous;
      const running = animRef.current;
      if (running) {
        // Read the interpolated local box before canceling, even if the group itself is moving.
        const style = getComputedStyle(thumb);
        const matrix = new DOMMatrixReadOnly(style.transform);
        from = { x: matrix.m41, y: matrix.m42, w: parseFloat(style.width), h: parseFloat(style.height) };
        running.cancel();
        animRef.current = null;
      }

      applyBox(next);
      prevBoxRef.current = next;
      if (!from || (!glide && !running) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const frame = (box: PillBox) => ({
        transform: `translate3d(${box.x}px, ${box.y}px, 0)`,
        width: `${box.w}px`,
        height: `${box.h}px`,
      });
      const animation = thumb.animate([frame(from), frame(next)], {
        duration: 340,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      });
      animRef.current = animation;
      animation.onfinish = () => {
        if (animRef.current !== animation) return;
        animRef.current = null;
        place(false);
      };
    };

    place(prevKeyRef.current !== activeKey);
    prevKeyRef.current = activeKey;
    const syncStatic = () => place(false);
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
