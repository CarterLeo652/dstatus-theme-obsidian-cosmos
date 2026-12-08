/**
 * Zero-twitch damped smooth wheel scrolling for desktop pages.
 *
 * - Always uses `behavior: "instant"` on programmatic steps so host `scroll-behavior: smooth` never fights rAF
 * - Never yields to native wheel scroll while an active tween is still approaching top/bottom bounds
 * - Tracks exact written scroll offsets instead of fragile wall-clock timers (immune to frame spikes)
 * - Leaves nested scrollable containers, pinch-zoom, touch, scrollbar drag, and keyboard scroll native
 */

let targetY = 0;
let currentY = 0;
let lastWrittenY = 0;
let prevWrittenY = 0;
let rafId = 0;
let lastNow = 0;
let active = false;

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
    if (
      (oy === "auto" || oy === "scroll" || oy === "overlay") &&
      cur.scrollHeight > cur.clientHeight + 1
    ) {
      if (deltaY > 0 && cur.scrollTop + cur.clientHeight < cur.scrollHeight - 1) return true;
      if (deltaY < 0 && cur.scrollTop > 1) return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function writeScroll(y: number) {
  const rounded = Math.round(y);
  prevWrittenY = lastWrittenY;
  lastWrittenY = rounded;
  window.scrollTo({ top: rounded, behavior: "instant" as ScrollBehavior });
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
  if (Math.abs(diff) <= 0.45) {
    currentY = targetY;
    writeScroll(currentY);
    active = false;
    return;
  }

  // Crisp, responsive exponential damping (fast flicks track immediately, ends velvet-smooth)
  const alpha = 1 - Math.exp(-dt * 13.2);
  currentY += diff * alpha;
  writeScroll(currentY);
  rafId = requestAnimationFrame(step);
}

export function syncSmoothScroll(y?: number) {
  cancelTween();
  const next = y ?? window.scrollY;
  currentY = next;
  targetY = next;
  lastWrittenY = Math.round(next);
  prevWrittenY = lastWrittenY;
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

    // Only hand off to native overscroll bounce when ALREADY settled physically at the boundary
    const curPos = active ? currentY : window.scrollY;
    if (!active && ((curPos <= 0 && delta < 0) || (curPos >= limit - 1 && delta > 0))) {
      return;
    }

    e.preventDefault();

    if (!active) {
      currentY = window.scrollY;
      targetY = currentY;
      lastWrittenY = Math.round(currentY);
      prevWrittenY = lastWrittenY;
      active = true;
      lastNow = performance.now();
    }

    // If user reverses direction mid-glide, drop residual opposite momentum immediately
    if ((targetY - currentY) * delta < 0) {
      targetY = currentY;
    }
    targetY = Math.max(0, Math.min(limit, targetY + delta));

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

  // Detect external programmatic jumps (anchor links, browser find-in-page, scrollbar drag)
  // without ever misidentifying our own rAF scroll writes during heavy frames
  const onScroll = () => {
    if (!active) return;
    const actual = Math.round(window.scrollY);
    if (Math.abs(actual - lastWrittenY) > 3 && Math.abs(actual - prevWrittenY) > 3) {
      // Only cancel if the jump is large enough to clearly be external (not subpixel/DPR clamp)
      if (Math.abs(actual - currentY) > 24) {
        syncSmoothScroll(actual);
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
