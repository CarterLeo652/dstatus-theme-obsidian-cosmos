import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

interface FluidHeightBoxProps {
  /** Change this key whenever a tab/filter/search interaction may alter content height. */
  morphKey: string | number;
  durationMs?: number;
  className?: string;
  children: ReactNode;
}

/**
 * Smoothly animates container height transitions when tabs, filters, or search results change.
 *
 * - Captures mid-flight height seamlessly on rapid clicks
 * - Releases inline height & overflow immediately when settled so hover glows/tooltips never clip
 * - Respects prefers-reduced-motion
 */
export function FluidHeightBox({
  morphKey,
  durationMs = 420,
  className,
  children,
}: FluidHeightBoxProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const prevHeightRef = useRef<number | null>(null);
  const prevKeyRef = useRef<string | number>(morphKey);
  const animRef = useRef<Animation | null>(null);

  // Track true settled height passively when not animating
  useEffect(() => {
    const inner = innerRef.current;
    if (!inner || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (!animRef.current) {
        prevHeightRef.current = inner.offsetHeight;
      }
    });
    ro.observe(inner);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const keyChanged = prevKeyRef.current !== morphKey;
    prevKeyRef.current = morphKey;

    const toH = inner.offsetHeight;
    const reduced = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

    if (!keyChanged || prevHeightRef.current === null || reduced) {
      prevHeightRef.current = toH;
      return;
    }

    // If mid-animation, read the live animated outer height before cancelling
    const fromH = animRef.current
      ? outer.getBoundingClientRect().height
      : prevHeightRef.current;

    if (animRef.current) {
      animRef.current.cancel();
      animRef.current = null;
    }

    prevHeightRef.current = toH;

    if (Math.abs(toH - fromH) < 2) {
      outer.style.overflow = "";
      outer.style.height = "";
      return;
    }

    outer.style.overflow = "hidden";
    const anim = outer.animate(
      [{ height: `${fromH.toFixed(1)}px` }, { height: `${toH.toFixed(1)}px` }],
      {
        duration: durationMs,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
    );
    animRef.current = anim;

    const cleanup = () => {
      if (animRef.current === anim) {
        animRef.current = null;
        outer.style.overflow = "";
        outer.style.height = "";
        prevHeightRef.current = inner.offsetHeight;
      }
    };
    anim.onfinish = cleanup;
    anim.oncancel = cleanup;
  }, [morphKey, durationMs]);

  useEffect(() => {
    return () => {
      animRef.current?.cancel();
      animRef.current = null;
    };
  }, []);

  return (
    <div ref={outerRef} className={className ? `cw-fluid-box ${className}` : "cw-fluid-box"}>
      <div ref={innerRef} className="cw-fluid-box-inner">
        {children}
      </div>
    </div>
  );
}

interface FluidCollapseProps {
  open: boolean;
  /** Keep children mounted during the 360ms closing glide, then unmount cleanly. */
  unmountOnExit?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * CSS Grid-row 0fr <-> 1fr smooth collapsible section for search bars, banners, and drawers.
 */
export function FluidCollapse({
  open,
  unmountOnExit = false,
  className,
  children,
}: FluidCollapseProps) {
  const [rendered, setRendered] = useState(open);

  useEffect(() => {
    if (!unmountOnExit) {
      setRendered(true);
      return;
    }
    if (open) {
      setRendered(true);
      return;
    }
    const timer = window.setTimeout(() => setRendered(false), 360);
    return () => window.clearTimeout(timer);
  }, [open, unmountOnExit]);

  const showChildren = !unmountOnExit || open || rendered;

  return (
    <div
      className={`cw-collapse ${open ? "is-open" : ""} ${className || ""}`}
      aria-hidden={!open}
    >
      <div className="cw-collapse-inner">{showChildren ? children : null}</div>
    </div>
  );
}
