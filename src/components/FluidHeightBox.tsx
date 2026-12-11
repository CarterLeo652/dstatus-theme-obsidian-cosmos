import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

interface FluidHeightBoxProps {
  /** Change this key whenever a tab/filter/search interaction may alter content height. */
  morphKey: string | number;
  durationMs?: number;
  className?: string;
  /** Reserve the measured result height while the newly selected resource is loading. */
  pending?: boolean;
  placeholderHeight?: number;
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
  pending = false,
  placeholderHeight = 160,
  children,
}: FluidHeightBoxProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const prevHeightRef = useRef<number | null>(null);
  const animRef = useRef<Animation | null>(null);
  const resize = useCallback((toH: number) => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const previous = prevHeightRef.current;
    prevHeightRef.current = toH;
    const reduced = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    if (previous === null || (previous === toH && !reduced)) return;
    const fromH = animRef.current ? outer.getBoundingClientRect().height : previous;
    animRef.current?.cancel();
    animRef.current = null;
    if (reduced || Math.abs(toH - fromH) < 2) {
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
  }, [durationMs]);

  useLayoutEffect(() => {
    if (innerRef.current) resize(innerRef.current.offsetHeight);
  }, [morphKey, pending, resize]);

  useLayoutEffect(() => {
    const inner = innerRef.current;
    if (!inner || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (animRef.current) resize(inner.offsetHeight);
      else prevHeightRef.current = inner.offsetHeight;
    });
    observer.observe(inner);
    return () => observer.disconnect();
  }, [resize]);

  useEffect(() => {
    return () => {
      animRef.current?.cancel();
      animRef.current = null;
    };
  }, []);

  return (
    <div ref={outerRef} className={className ? `cw-fluid-box ${className}` : "cw-fluid-box"}>
      <div ref={innerRef} className="cw-fluid-box-inner" aria-busy={pending || undefined}>
        {pending ? (
          <div className="cw-skel-panel" aria-label="正在加载" aria-busy="true"
            style={{ height: prevHeightRef.current || placeholderHeight }} />
        ) : children}
      </div>
    </div>
  );
}

interface FluidCollapseProps {
  open: boolean;
  returnFocusId?: string;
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
  returnFocusId,
  className,
  children,
}: FluidCollapseProps) {
  const [rendered, setRendered] = useState(open);
  const collapseRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const panel = collapseRef.current;
    if (!panel) return;
    if (!open && returnFocusId && panel.contains(document.activeElement)) {
      document.getElementById(returnFocusId)?.focus({ preventScroll: true });
    }
    panel.inert = !open;
    panel.setAttribute("aria-hidden", String(!open));
  }, [open, returnFocusId]);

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
      ref={collapseRef}
    >
      <div className="cw-collapse-inner">{showChildren ? children : null}</div>
    </div>
  );
}
