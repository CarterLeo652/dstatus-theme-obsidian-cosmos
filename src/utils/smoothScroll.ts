/**
 * Lenis-style damped smooth wheel scrolling for desktop pages.
 *
 * - Converts stepped mouse-wheel notches into 60fps liquid inertia matching CosmicWebGL
 * - Leaves nested scrollable containers, pinch-zoom, touch, scrollbar drag, and keyboard scroll native
 * - Auto-sleeps when settled (0% idle CPU) & respects prefers-reduced-motion
 */

let targetY = 0;
let currentY = 0;
let rafId = 0;
let lastNow = 0;
let active = false;
let programmaticUntil = 0;

function maxScrollY(): number {
  const doc = document.documentElement;
  return Math.max(0, doc.scrollHeight - window.innerHeight);
}

function prefersReducedMotion(): boolean {
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

function hasScrollableAncestor(el: HTMLElement | null, deltaY: number): boolean {
  let cur: HTMLElement | null = el;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const style = window.getComputedStyle(cur);
    const oy = style.overflowY;
    if ((oy === "auto" || oy === "scroll" || oy === "overlay") && cur.scrollHeight > cur.clientHeight + 1) {
      if (deltaY > 0 && cur.scrollTop + cur.clientHeight < cur.scrollHeight - 1) return true;
      if (deltaY < 0 && cur.scrollTop > 1) return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function cancelTween() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  active = false;
}

function step(now: number) {
  rafId = 0;
  if (!active || document.hidden) {
    active = false;
    return;
  }

  const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;

  const limit = maxScrollY();
  targetY = Math.max(0, Math.min(limit, targetY));

  const diff = targetY - currentY;
  if (Math.abs(diff) <= 0.4) {
    currentY = targetY;
    programmaticUntil = performance.now() + 32;
    window.scrollTo(0, currentY);
    active = false;
    return;
  }

  // Responsive exponential inertia (snappy start, velvety deceleration)
  const alpha = 1 - Math.exp(-dt * 10.8);
  currentY += diff * alpha;
  programmaticUntil = performance.now() + 32;
  window.scrollTo(0, currentY);
  rafId = requestAnimationFrame(step);
}

export function syncSmoothScroll(y?: number) {
  cancelTween();
  const next = y ?? window.scrollY;
  currentY = next;
  targetY = next;
}

export function installSmoothScroll(): () => void {
  if (typeof window === "undefined") return () => {};

  const onWheel = (e: WheelEvent) => {
    if (prefersReducedMotion()) return;
    if (e.ctrlKey || e.metaKey || e.defaultPrevented) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.15) return;

    const targetEl = e.target as HTMLElement | null;
    let delta = e.deltaY;
    if (e.deltaMode === 1) delta *= 34;
    else if (e.deltaMode === 2) delta *= window.innerHeight * 0.85;
    if (Math.abs(delta) < 0.01) return;

    if (hasScrollableAncestor(targetEl, delta)) return;

    const limit = maxScrollY();
    if (limit <= 1) return;

    // Allow browser overscroll bounce only when already pinned at bounds
    const base = active ? targetY : window.scrollY;
    if ((base <= 0 && delta < 0) || (base >= limit && delta > 0)) {
      return;
    }

    e.preventDefault();

    if (!active) {
      currentY = window.scrollY;
      targetY = currentY;
      active = true;
      lastNow = performance.now();
    }

    // Clamp single-event impulse slightly so giant wheel spikes stay silky
    const clampedDelta = Math.max(-420, Math.min(420, delta));
    targetY = Math.max(0, Math.min(limit, targetY + clampedDelta));

    if (!rafId) {
      lastNow = performance.now();
      rafId = requestAnimationFrame(step);
    }
  };

  const onNativeInterrupt = () => {
    if (active) {
      syncSmoothScroll(window.scrollY);
    }
  };

  const onScroll = () => {
    if (active && performance.now() > programmaticUntil) {
      // User grabbed scrollbar or browser jumped natively
      if (Math.abs(window.scrollY - currentY) > 6) {
        syncSmoothScroll(window.scrollY);
      }
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (
      active &&
      (e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        e.key === "PageDown" ||
        e.key === "PageUp" ||
        e.key === "Home" ||
        e.key === "End" ||
        e.key === " ")
    ) {
      syncSmoothScroll(window.scrollY);
    }
  };

  window.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("touchstart", onNativeInterrupt, { passive: true });
  window.addEventListener("mousedown", onNativeInterrupt, { passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("keydown", onKeyDown, { passive: true });

  return () => {
    cancelTween();
    window.removeEventListener("wheel", onWheel);
    window.removeEventListener("touchstart", onNativeInterrupt);
    window.removeEventListener("mousedown", onNativeInterrupt);
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("keydown", onKeyDown);
  };
}
