"use client";

import React from "react";
import { RESIZE_EDGES, type ResizeEdge } from "@/lib/workspace/windows";

const PLACE: Record<ResizeEdge, string> = {
  n: "inset-x-2 top-0 h-1.5 cursor-ns-resize",
  s: "inset-x-2 bottom-0 h-1.5 cursor-ns-resize",
  e: "inset-y-2 right-0 w-1.5 cursor-ew-resize",
  w: "inset-y-2 left-0 w-1.5 cursor-ew-resize",
  ne: "right-0 top-0 h-2.5 w-2.5 cursor-nesw-resize",
  nw: "left-0 top-0 h-2.5 w-2.5 cursor-nwse-resize",
  se: "bottom-0 right-0 h-3.5 w-3.5 cursor-nwse-resize",
  sw: "bottom-0 left-0 h-2.5 w-2.5 cursor-nesw-resize",
};

let tracking = false;

/** Whether a window is being dragged or resized: Esc then calls that off, and must not close the dialog under it. */
export function pointerIsTracked(): boolean {
  return tracking;
}

/** Follows the pointer from a press until it is let go, wherever it goes. `onEnd` gets false when Esc called it off. */
export function trackPointer(e: React.PointerEvent, onMove: (dx: number, dy: number, ev: PointerEvent) => void, onEnd: (kept: boolean, ev?: PointerEvent) => void) {
  const { clientX, clientY } = e;
  const move = (ev: PointerEvent) => onMove(ev.clientX - clientX, ev.clientY - clientY, ev);
  const stop = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("selectstart", noSelection);
    tracking = false;
  };
  const noSelection = (ev: Event) => ev.preventDefault();
  const up = (ev: PointerEvent) => (stop(), onEnd(true, ev));
  const cancel = () => (stop(), onEnd(false));
  const key = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape") return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    cancel();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", key, true);
  window.addEventListener("selectstart", noSelection);
  tracking = true;
}

/** Grips on every edge and corner of a window. The window must be positioned. */
export function ResizeHandles({ onStart, onMove, onEnd }: { onStart?: () => void; onMove: (edge: ResizeEdge, dx: number, dy: number) => void; onEnd: (kept: boolean) => void }) {
  return (
    <>
      {RESIZE_EDGES.map((edge) => (
        <div
          key={edge}
          aria-hidden
          data-resize={edge}
          title="Drag to resize"
          className={`absolute z-10 touch-none ${PLACE[edge]}`}
          style={edge === "se" ? { background: "linear-gradient(135deg, transparent 50%, var(--edge) 50%)" } : undefined}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            onStart?.();
            trackPointer(e, (dx, dy) => onMove(edge, dx, dy), onEnd);
          }}
        />
      ))}
    </>
  );
}
