"use client";

import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { type WinBox, keepInside, resizeBox } from "@/lib/workspace/windows";
import { ResizeHandles, trackPointer } from "./ResizeHandles";
import { WindowButtons, type WindowMode } from "./WindowButtons";
import { recallWindow, rememberWindow } from "./remember";
import { useWindowMode } from "./useWindowMode";

const MIN = { width: 420, height: 260 };
const KEYS = ["left", "top", "width", "height"] as const;

/**
 * A dialog that is a window: drag its title bar to move it, an edge or a corner to resize it,
 * minimize it to a small bar so the studio can be used, maximize it, or take it full screen. Its
 * size is kept in this browser. `--frame-h` is its height, for a picture that should grow with it.
 */
export function WindowFrame({
  id,
  name,
  label,
  title,
  onClose,
  closeLabel = `Close ${name}`,
  closeTitle = "Close (Esc)",
  onMode,
  asked,
  maxWidth = 896,
  atTop = false,
  className = "",
  children,
}: {
  /** Its size and place are kept under this name. */
  id: string;
  /** What the window is, for its buttons and its bar when it is minimized. */
  name: string;
  /** The dialog's accessible name. */
  label: string;
  title: React.ReactNode;
  onClose: () => void;
  closeLabel?: string;
  closeTitle?: string;
  onMode?: (mode: WindowMode) => void;
  /** Counts how often it was asked for: asked for again while it is minimized, it comes back. */
  asked?: number;
  /** Width before it is resized, in px. */
  maxWidth?: number;
  /** Until it is moved it opens at the top and not in the middle, so what is in it stays in place while it gets longer. */
  atTop?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const [mode, setMode] = useWindowMode();
  const [box, setBox] = useState<WinBox | null>(null);
  const [area, setArea] = useState({ width: 1280, height: 720 });
  const frame = useRef<HTMLDivElement>(null);
  const from = useRef<WinBox | null>(null);
  const latest = useRef<WinBox | null>(null);
  const big = mode === "max" || mode === "full";
  const min = mode === "min";
  const shown = box && keepInside(box, MIN, area);

  useEffect(() => {
    setBox(recallWindow(id, KEYS));
    const measure = () => setArea({ width: window.innerWidth, height: window.innerHeight });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [id]);

  const told = useRef(onMode);
  told.current = onMode;
  useEffect(() => told.current?.(mode), [mode]);

  const seen = useRef(asked);
  useEffect(() => {
    if (seen.current !== asked && min) setMode("normal");
    seen.current = asked;
  }, [asked, min, setMode]);

  const start = () => {
    const r = frame.current!.getBoundingClientRect();
    from.current = { left: r.left, top: r.top, width: r.width, height: r.height };
    latest.current = null;
  };
  const put = (next: WinBox) => {
    latest.current = next;
    setBox(next);
  };
  const end = (kept: boolean) => {
    if (kept && latest.current) rememberWindow(id, { ...latest.current });
    if (!kept) setBox(box);
  };
  const startMove = (e: React.PointerEvent) => {
    if (big || min || e.button !== 0 || (e.target as HTMLElement).closest("button, input, select")) return;
    e.preventDefault();
    start();
    trackPointer(
      e,
      (dx, dy) => {
        const b = from.current!;
        if (!latest.current && Math.hypot(dx, dy) < 4) return;
        put(keepInside({ ...b, left: b.left + dx, top: b.top + dy }, MIN, area));
      },
      end
    );
  };

  const style: React.CSSProperties = big
    ? { inset: 0, height: "100vh" }
    : min
      ? { right: 16, bottom: 16 }
      : shown
        ? { ...shown }
        : { left: "50%", top: atTop ? "1rem" : "50%", transform: atTop ? "translateX(-50%)" : "translate(-50%, -50%)", width: `min(${maxWidth}px, calc(100vw - 2rem))`, maxHeight: "calc(100vh - 2rem)" };

  return (
    <div className={`fixed inset-0 z-[170] ${min ? "pointer-events-none" : "bg-black/70"}`} role="dialog" aria-modal={!min} aria-label={label} data-no-record>
      <div
        ref={frame}
        data-window={mode}
        className={`pointer-events-auto absolute flex flex-col overflow-hidden border-edge bg-surface shadow-brand ${big ? "" : "rounded-xl border"} ${className}`}
        style={{ ...style, ["--frame-h" as string]: big || !shown ? "100vh" : `${shown.height}px` }}
      >
        <div className={`flex shrink-0 select-none items-center gap-1 px-3 py-2 text-xs ${big || min ? "" : "cursor-move touch-none"}`} onPointerDown={startMove} title={big || min ? undefined : "Drag to move"}>
          <div className="min-w-0 flex-1">{min ? <span className="block pe-3 font-semibold text-ink first-letter:uppercase">{name}</span> : title}</div>
          <WindowButtons name={name} mode={mode} onMode={setMode} className="rounded p-1 text-ink hover:bg-raised" />
          <button type="button" aria-label={closeLabel} title={closeTitle} onClick={onClose} className="rounded p-1 text-ink hover:bg-raised">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className={min ? "hidden" : "min-h-0 flex-1 overflow-y-auto px-3 pb-3"}>{children}</div>
        {!big && !min && <ResizeHandles onStart={start} onMove={(edge, dx, dy) => put(resizeBox(from.current!, edge, dx, dy, MIN, area))} onEnd={end} />}
      </div>
    </div>
  );
}
