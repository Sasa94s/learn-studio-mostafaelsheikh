"use client";

/**
 * Where the timeline lives. It starts as a dock across the bottom of the canvas, as in video
 * editors, and can be dragged by its header to the left or right edge, where it is a column beside
 * the stage, and back. The stage and the panels keep to the room it leaves. The edge facing the
 * stage is a grip to resize it; double-click the grip to minimize it, or open it again. It can also
 * fill the canvas or the screen.
 */
import React, { useRef, useState } from "react";
import { DOCK, type TimelineEdge, clampDockHeight, clampDockWidth } from "@/lib/workspace/panels";
import { timelineEdgeAt } from "@/lib/workspace/windows";
import { trackPointer } from "@/components/workspace/ResizeHandles";

interface Props {
  edge: TimelineEdge;
  /** The size it takes now: its height at the bottom, its width at a side (the header alone when minimized). */
  size: number;
  canvas: { width: number; height: number };
  /** Width of the panel docks, which a timeline at a side leaves room for. */
  taken: number;
  /** It fills the canvas or the screen. */
  big: boolean;
  onResize: (size: number) => void;
  onMove: (edge: TimelineEdge) => void;
  onToggleCollapsed: () => void;
  children: React.ReactNode;
}

const PLACE: Record<TimelineEdge, string> = {
  bottom: "inset-x-0 bottom-0 border-t",
  left: "inset-y-0 left-0 border-r",
  right: "inset-y-0 right-0 border-l",
};
const GRIP: Record<TimelineEdge, string> = {
  bottom: "inset-x-0 -top-1 h-2 cursor-ns-resize",
  left: "inset-y-0 -right-1 w-2 cursor-ew-resize",
  right: "inset-y-0 -left-1 w-2 cursor-ew-resize",
};
/** The arrow key that makes the dock bigger, and the one that makes it smaller. */
const KEYS: Record<TimelineEdge, [string, string]> = {
  bottom: ["ArrowUp", "ArrowDown"],
  left: ["ArrowRight", "ArrowLeft"],
  right: ["ArrowLeft", "ArrowRight"],
};

export function TimelineDock({ edge, size, canvas, taken, big, onResize, onMove, onToggleCollapsed, children }: Props) {
  const [dragSize, setDragSize] = useState<number | null>(null);
  /** The edge the header is being dragged to: undefined when it is not dragged, null over no edge. */
  const [target, setTarget] = useState<TimelineEdge | null | undefined>(undefined);
  const root = useRef<HTMLElement>(null);
  const shown = dragSize ?? size;
  const side = edge !== "bottom";
  const clamp = (v: number, at = edge) => (at === "bottom" ? clampDockHeight(v, canvas.height) : clampDockWidth(v, canvas.width, taken));

  const startResize = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    let latest: number | null = null;
    trackPointer(
      e,
      (dx, dy) => {
        if (latest === null && Math.hypot(dx, dy) < 3) return;
        latest = clamp(size + (edge === "bottom" ? -dy : edge === "left" ? dx : -dx));
        setDragSize(latest);
      },
      (kept) => {
        setDragSize(null);
        if (kept && latest !== null) onResize(latest);
      }
    );
  };

  /** Drags the header out of the dock to another edge. Nothing happens until the pointer has left the dock. */
  const startMove = (e: React.PointerEvent) => {
    const el = e.target as HTMLElement;
    if (big || e.button !== 0 || !el.closest("[data-timeline-header]") || el.closest("button, input, select, label")) return;
    const area = root.current?.parentElement?.getBoundingClientRect();
    if (!area) return;
    let to: TimelineEdge | null | undefined;
    trackPointer(
      e,
      (dx, dy, ev) => {
        if (to === undefined && Math.hypot(dx, dy) < 6) return;
        const own = root.current!.getBoundingClientRect();
        const inside = ev.clientX >= own.left && ev.clientX <= own.right && ev.clientY >= own.top && ev.clientY <= own.bottom;
        to = inside ? null : timelineEdgeAt(ev.clientX - area.left, ev.clientY - area.top, area);
        setTarget(to);
      },
      (kept) => {
        setTarget(undefined);
        if (kept && to && to !== edge) onMove(to);
      }
    );
  };

  const onGripKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 60 : 20;
    if (e.key === KEYS[edge][0]) onResize(clamp(size + step));
    else if (e.key === KEYS[edge][1]) onResize(clamp(size - step));
    else if (e.key === "Enter") onToggleCollapsed();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <>
      <section
        ref={root}
        data-panel="timeline"
        data-dock={edge}
        aria-label="Timeline dock"
        className={`absolute flex flex-col border-edge bg-surface shadow-brand ${big ? "inset-0 z-[86]" : `z-30 ${PLACE[edge]}`} ${target !== undefined ? "select-none opacity-70" : ""}`}
        style={big ? undefined : side ? { width: shown } : { height: shown }}
        onPointerDown={(e) => {
          e.stopPropagation();
          startMove(e);
        }}
        onContextMenu={(e) => e.stopPropagation()}
      >
        {!big && (
          <div
            role="separator"
            aria-orientation={side ? "vertical" : "horizontal"}
            aria-label="Resize the timeline"
            aria-valuenow={Math.round(shown)}
            aria-valuemin={side ? DOCK.minWidth : DOCK.minHeight}
            tabIndex={0}
            title="Drag to resize, double-click to minimize"
            className={`absolute z-40 touch-none hover:bg-accent focus-visible:bg-accent ${GRIP[edge]}`}
            onPointerDown={startResize}
            onDoubleClick={onToggleCollapsed}
            onKeyDown={onGripKey}
          />
        )}
        <div className="min-h-0 flex-1">{children}</div>
      </section>
      {target && (
        <div
          aria-hidden
          data-drop-hint="timeline"
          className={`pointer-events-none absolute z-[90] rounded-md border-2 border-accent bg-accent/15 ${PLACE[target]}`}
          style={target === "bottom" ? { height: clamp(DOCK.defaultHeight, "bottom") } : { width: clamp(DOCK.defaultWidth, target) }}
        />
      )}
    </>
  );
}
