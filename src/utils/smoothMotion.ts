/**
 * Centralized 60fps exponential-damping animation scheduler.
 *
 * - Single shared requestAnimationFrame loop across the entire app
 * - Direct DOM mutations inside callbacks (zero React re-renders per frame)
 * - Auto-sleeps when all active targets settle (0% idle CPU)
 * - Auto-pauses when document.hidden & respects prefers-reduced-motion
 */

export interface ScalarTweenOptions {
  initial: number;
  rate?: number;
  epsilon?: number;
  relativeEpsilon?: number;
  onUpdate: (value: number) => void;
}

export interface ScalarTweenHandle {
  setTarget: (next: number, snap?: boolean) => void;
  setCallback: (onUpdate: (value: number) => void) => void;
  getCurrent: () => number;
  destroy: () => void;
}

export interface ArrayTweenOptions {
  initial: number[];
  rate?: number;
  epsilon?: number;
  onUpdate: (values: number[]) => void;
}

export interface ArrayTweenHandle {
  setTarget: (next: number[], snap?: boolean) => void;
  setCallback: (onUpdate: (values: number[]) => void) => void;
  destroy: () => void;
}

interface ActiveTask {
  step: (dt: number) => boolean; // returns true while still moving
}

const activeTasks = new Set<ActiveTask>();
let rafId = 0;
let lastFrame = 0;
let listenersBound = false;

function prefersReducedMotion(): boolean {
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

function bindVisibilityReset() {
  if (listenersBound || typeof document === "undefined") return;
  listenersBound = true;
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      lastFrame = performance.now();
    }
  });
}

function scheduleTick() {
  if (rafId !== 0 || activeTasks.size === 0) return;
  bindVisibilityReset();
  lastFrame = performance.now();
  rafId = requestAnimationFrame(frame);
}

function frame(now: number) {
  rafId = 0;
  if (document.hidden) {
    lastFrame = now;
    if (activeTasks.size > 0) {
      rafId = requestAnimationFrame(frame);
    }
    return;
  }

  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now;

  // Iterate over a snapshot in case a callback unsubscribes itself
  const snapshot = Array.from(activeTasks);
  for (let i = 0; i < snapshot.length; i++) {
    const task = snapshot[i];
    if (!activeTasks.has(task)) continue;
    const stillMoving = task.step(dt);
    if (!stillMoving) {
      activeTasks.delete(task);
    }
  }

  if (activeTasks.size > 0) {
    rafId = requestAnimationFrame(frame);
  }
}

export function createScalarTween(opts: ScalarTweenOptions): ScalarTweenHandle {
  let current = Number.isFinite(opts.initial) ? opts.initial : 0;
  let target = current;
  const rate = opts.rate ?? 7.2;
  const baseEps = opts.epsilon ?? 0.04;
  const relativeEps = opts.relativeEpsilon ?? 0.00045;
  let onUpdate = opts.onUpdate;
  let destroyed = false;

  const task: ActiveTask = {
    step(dt: number) {
      if (destroyed) return false;
      const diff = target - current;
      const eps = Math.max(baseEps, Math.abs(target) * relativeEps);
      if (Math.abs(diff) <= eps) {
        current = target;
        onUpdate(current);
        return false;
      }
      const alpha = 1 - Math.exp(-dt * rate);
      current += diff * alpha;
      if (Math.abs(target - current) <= eps) {
        current = target;
        onUpdate(current);
        return false;
      }
      onUpdate(current);
      return true;
    },
  };

  return {
    setTarget(next: number, snap = false) {
      if (destroyed || !Number.isFinite(next)) return;
      target = next;
      if (snap || prefersReducedMotion()) {
        current = target;
        activeTasks.delete(task);
        onUpdate(current);
        return;
      }
      const eps = Math.max(baseEps, Math.abs(target) * relativeEps);
      if (Math.abs(target - current) <= eps) {
        current = target;
        activeTasks.delete(task);
        onUpdate(current);
        return;
      }
      activeTasks.add(task);
      scheduleTick();
    },
    setCallback(cb: (value: number) => void) {
      onUpdate = cb;
    },
    getCurrent() {
      return current;
    },
    destroy() {
      destroyed = true;
      activeTasks.delete(task);
    },
  };
}

export function createArrayTween(opts: ArrayTweenOptions): ArrayTweenHandle {
  let current = opts.initial.slice();
  let target = opts.initial.slice();
  const rate = opts.rate ?? 6.8;
  const baseEps = opts.epsilon ?? 0.06;
  let onUpdate = opts.onUpdate;
  let destroyed = false;

  const task: ActiveTask = {
    step(dt: number) {
      if (destroyed) return false;
      const alpha = 1 - Math.exp(-dt * rate);
      let moving = false;
      for (let i = 0; i < target.length; i++) {
        const t = target[i];
        const c = current[i] ?? t;
        const diff = t - c;
        const eps = Math.max(baseEps, Math.abs(t) * 0.0008);
        if (Math.abs(diff) <= eps) {
          current[i] = t;
        } else {
          current[i] = c + diff * alpha;
          if (Math.abs(t - current[i]) <= eps) {
            current[i] = t;
          } else {
            moving = true;
          }
        }
      }
      onUpdate(current);
      return moving;
    },
  };

  return {
    setTarget(next: number[], snap = false) {
      if (destroyed) return;
      if (snap || prefersReducedMotion() || next.length !== current.length) {
        current = next.slice();
        target = next.slice();
        activeTasks.delete(task);
        onUpdate(current);
        return;
      }
      target = next.slice();
      let differs = false;
      for (let i = 0; i < target.length; i++) {
        const eps = Math.max(baseEps, Math.abs(target[i]) * 0.0008);
        if (Math.abs(target[i] - current[i]) > eps) {
          differs = true;
          break;
        }
      }
      if (!differs) {
        current = target.slice();
        activeTasks.delete(task);
        onUpdate(current);
        return;
      }
      activeTasks.add(task);
      scheduleTick();
    },
    setCallback(cb: (values: number[]) => void) {
      onUpdate = cb;
    },
    destroy() {
      destroyed = true;
      activeTasks.delete(task);
    },
  };
}
