import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

/** Shared mouse hover and persistent touch selection for sample plots and history buckets. */
export function useChartPointer(count: number, placement: "point" | "bucket", selectionKey?: string) {
  const ref = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number; axis: "x" | "y" | null } | null>(null);
  const [index, setIndex] = useState<number | null>(null);
  const selected = index !== null && index < count ? index : null;

  useLayoutEffect(() => {
    gesture.current = null;
    setIndex(null);
  }, [selectionKey]);

  const active = selected !== null;
  useEffect(() => {
    if (!active) return;
    const dismiss = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) setIndex(null);
    };
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [active]);

  function select(e: PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    if (!count || !box.width) return;
    const fraction = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
    setIndex(placement === "bucket"
      ? Math.min(count - 1, Math.floor(fraction * count))
      : Math.round(fraction * (count - 1)));
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.pointerType === "mouse") return;
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: null };
  }

  function track(e: PointerEvent<HTMLDivElement>) {
    const start = gesture.current;
    if (!start || start.id !== e.pointerId) return null;
    const dx = Math.abs(e.clientX - start.x);
    const dy = Math.abs(e.clientY - start.y);
    if (start.axis === null && Math.max(dx, dy) >= 6) start.axis = dx > dy ? "x" : "y";
    return start;
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" || track(e)?.axis === "x") select(e);
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    const start = track(e);
    if (!start) return;
    if (start.axis !== "y") select(e);
    gesture.current = null;
  }

  function onPointerCancel() {
    gesture.current = null;
    setIndex(null);
  }

  function onPointerLeave(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse") setIndex(null);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!count || e.altKey || e.ctrlKey || e.metaKey) return;
    switch (e.key) {
      case "ArrowRight": setIndex((i) => Math.min((i ?? -1) + 1, count - 1)); break;
      case "ArrowLeft": setIndex((i) => Math.max((i ?? count) - 1, 0)); break;
      case "Home": setIndex(0); break;
      case "End": setIndex(count - 1); break;
      case "Escape": setIndex(null); break;
      default: return;
    }
    e.preventDefault();
  }

  return { selected, ref, handlers: { tabIndex: count ? 0 : -1, onKeyDown, onBlur: () => setIndex(null), onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onPointerLeave } };
}
