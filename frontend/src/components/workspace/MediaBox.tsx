"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { keepInside, resizeBox } from "@/lib/workspace/windows";
import { enterElement, fullScreenElement, leaveElement } from "./fullScreen";
import { WindowButtons, type WindowMode } from "./WindowButtons";
import { trackPointer } from "./ResizeHandles";
import { recallWindow, rememberWindow } from "./remember";

interface Props {
  /** What the box shows, for its buttons: "your camera", "the take". */
  name: string;
  /** Its size and place are kept in this browser under this name. */
  id: string;
  /** Width divided by height. */
  aspect?: number;
  /**
   * `inline` sits in the page and only gets smaller or bigger; `float` lies over its parent, which
   * must be positioned, and is dragged around in it.
   */
  kind?: "inline" | "float";
  /** Width before it is resized, in px. An inline box fills its parent. */
  width?: number;
  /**
   * `behind`: maximized, it fills its parent behind what the parent shows over it (put that at
   * z-index 1), dimmed so text stays readable. Otherwise it fills the window.
   */
  maximize?: "window" | "behind";
  className?: string;
  children: React.ReactNode;
}

const MIN_W = 140;
const BAR_H = 26;
const overlay = "rounded bg-black/60 p-1 text-white hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-accent";

/**
 * A box that shows a camera, a take or a live picture: minimize it to its name, maximize it, take
 * it full screen, or drag its corner to resize it. What is inside stays in the page all along, so a
 * camera keeps running and a take keeps playing. The children fill the box.
 */
export function MediaBox({ name, id, aspect = 16 / 9, kind = "inline", width, maximize = "window", className = "", children }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<WindowMode>("normal");
  const [size, setSize] = useState<number | null>(null);
  const [at, setAt] = useState({ left: 12, top: 12 });
  const [area, setArea] = useState<{ width: number; height: number } | null>(null);
  const float = kind === "float";
  const full = mode === "full";
  const behind = mode === "max" && maximize === "behind";
  const top = mode === "max" && !behind;
  const big = full || top;

  useEffect(() => {
    const saved = recallWindow(id, ["width"]);
    const place = float ? recallWindow(id, ["left", "top"]) : null;
    if (saved) setSize(saved.width);
    if (place) setAt(place);
  }, [id, float]);

  // A floating box stays inside its parent when the window gets smaller.
  useEffect(() => {
    const parent = root.current?.parentElement;
    if (!float || !parent) return;
    const measure = () => setArea({ width: parent.clientWidth, height: parent.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [float]);

  // The browser's top layer, so the box leaves its panel without being taken out of it.
  useLayoutEffect(() => {
    const el = root.current;
    if (!top || !el?.showPopover) return;
    el.setAttribute("popover", "manual");
    el.showPopover();
    return () => el.removeAttribute("popover");
  }, [top]);

  const change = (next: WindowMode) => {
    if (next === "full") {
      const el = root.current;
      el?.removeAttribute("popover");
      // Where full screen is refused, the box still fills the window.
      if (!el?.requestFullscreen) return setMode("max");
      void enterElement(el).then((taken) => taken && setMode("full"), () => setMode("max"));
      return;
    }
    if (full && root.current && fullScreenElement() === root.current) void leaveElement(root.current).catch(() => {});
    setMode(next);
  };

  useEffect(() => {
    if (!full) return;
    const onChange = () => document.fullscreenElement !== root.current && setMode("normal");
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [full]);

  // Esc puts the box back before it reaches the dialog behind it (see `mediaBoxIsBig`).
  useEffect(() => {
    if (!top) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setMode("normal");
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [top]);

  const w = size ?? width;
  const min = { width: MIN_W, height: MIN_W / aspect };
  const box = (width: number, place = at) => {
    const fit = area ? Math.min(width, area.width, area.height * aspect) : width;
    const b = { ...place, width: fit, height: fit / aspect };
    return area ? keepInside(b, min, area) : b;
  };
  const floating = float ? box(w ?? 320) : null;

  const startMove = (e: React.PointerEvent) => {
    if (!floating || behind || big || e.button !== 0 || (e.target as HTMLElement).closest("button, [data-resize]")) return;
    e.preventDefault();
    const from = floating;
    let latest = at;
    trackPointer(
      e,
      (dx, dy) => {
        const next = box(from.width, { left: from.left + dx, top: from.top + dy });
        latest = { left: next.left, top: next.top };
        setAt(latest);
      },
      (kept) => {
        if (!kept) return setAt({ left: from.left, top: from.top });
        rememberWindow(id, { width: from.width, ...latest });
      }
    );
  };

  const place: Record<string, number> = floating ? { left: floating.left, top: floating.top } : {};
  const widest = () => (floating && area ? Math.min(area.width - floating.left, (area.height - floating.top) * aspect) : root.current?.parentElement?.clientWidth ?? 4000);
  const resizeTo = (width: number, keep = true) => {
    const next = Math.round(resizeBox({ left: 0, top: 0, width, height: 0 }, "e", 0, 0, { width: MIN_W, height: 0 }, { width: widest(), height: 0 }).width);
    setSize(next);
    if (keep) rememberWindow(id, { width: next, ...place });
  };
  const startResize = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const before = size;
    const from = root.current?.offsetWidth ?? MIN_W;
    let latest = from;
    trackPointer(
      e,
      // The corner follows whichever way the pointer went further.
      (dx, dy) => {
        latest = from + (Math.abs(dx) > Math.abs(dy * aspect) ? dx : dy * aspect);
        resizeTo(latest, false);
      },
      (kept) => (kept ? resizeTo(latest) : setSize(before))
    );
  };

  const style: React.CSSProperties = big
    ? { position: "fixed", inset: 0, width: "100vw", height: "100vh", maxWidth: "none", maxHeight: "none", margin: 0, padding: 0, border: 0, zIndex: 300, background: "#000", overflow: "hidden" }
    : behind
      ? { position: "absolute", inset: 0 }
      : mode === "min"
        ? { ...(floating ? { position: "absolute", left: floating.left, top: area ? Math.min(floating.top, Math.max(0, area.height - BAR_H)) : floating.top, zIndex: 20 } : { position: "relative" }), width: "fit-content" }
        : floating
          ? { position: "absolute", ...floating, zIndex: 20 }
          : { position: "relative", width: w ?? "100%", maxWidth: "100%", aspectRatio: aspect };

  return (
    <div
      ref={root}
      role="group"
      aria-label={name}
      data-media-box={mode}
      className={`${big || behind ? "" : `overflow-hidden rounded-lg ${mode === "min" ? "border border-edge bg-surface text-ink" : "bg-black"} ${className}`} ${behind ? "pointer-events-none bg-black" : ""} ${float && mode === "normal" ? "cursor-move touch-none border border-edge" : ""}`}
      style={style}
      onPointerDown={startMove}
    >
      <div
        className={mode === "min" ? "hidden" : big ? "absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" : "absolute inset-0"}
        style={big ? { width: `min(100vw, ${100 * aspect}vh)`, aspectRatio: aspect } : undefined}
      >
        {children}
      </div>
      {behind && <div className="absolute inset-0 bg-black/60" aria-hidden />}
      <div className={mode === "min" ? "flex cursor-default items-center gap-1 px-2 py-1 text-xs" : "pointer-events-auto absolute right-1.5 top-1.5 z-20 flex gap-1 opacity-70 transition-opacity focus-within:opacity-100 hover:opacity-100"}>
        {mode === "min" && <span className="me-1 first-letter:uppercase">{name}</span>}
        <WindowButtons name={name} mode={mode} onMode={change} className={mode === "min" ? "rounded p-0.5 hover:bg-raised" : overlay} />
      </div>
      {mode === "normal" && (
        <div
          role="slider"
          tabIndex={0}
          data-resize="se"
          aria-label={`Width of ${name}`}
          aria-valuemin={MIN_W}
          aria-valuenow={Math.round(floating?.width ?? size ?? 0)}
          title="Drag to resize"
          className="absolute bottom-0 right-0 z-20 h-4 w-4 cursor-nwse-resize touch-none opacity-80 focus-visible:ring-2 focus-visible:ring-accent"
          style={{ background: "linear-gradient(135deg, transparent 50%, rgb(255 255 255 / 0.7) 50%)" }}
          onPointerDown={startResize}
          onKeyDown={(e) => {
            const d = { ArrowRight: 20, ArrowDown: 20, ArrowLeft: -20, ArrowUp: -20 }[e.key];
            if (!d) return;
            e.preventDefault();
            e.stopPropagation();
            resizeTo((root.current?.offsetWidth ?? MIN_W) + d);
          }}
        />
      )}
    </div>
  );
}

/** Whether a media box fills the window now. Dialogs that close on Esc in the capture phase ask first. */
export function mediaBoxIsBig(): boolean {
  return !!document.querySelector('[data-media-box="max"][popover], [data-media-box="full"]');
}
