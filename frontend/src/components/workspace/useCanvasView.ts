"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  FIT_VIEW,
  type CanvasCommand,
  type CanvasView,
  type Point,
  boxWidthForZoom,
  canvasKeyCommand,
  clampPan,
  drawnShare,
  fitBoxWidth,
  isTypingTarget,
  spaceIsTaken,
  stepZoom,
  wheelZoomFactor,
  zoomAt,
  zoomForBoxWidth,
} from "@/lib/workspace/viewport";
import { CANVAS_COMMAND_EVENT } from "./useWorkspaceLayout";

export type CanvasTool = "select" | "hand";

interface Options {
  canvasRef: React.RefObject<HTMLDivElement | null>;
  aspectRatio: string;
  canvasSize: { width: number; height: number };
  /** The free space between the panels, toolbar and status bar, in canvas px. */
  free: { left: number; right: number; top: number; bottom: number };
  /** Off while the stage is full screen. */
  enabled: boolean;
  /** Where the zoom and position are kept while another project's tab is shown. */
  memory?: { view?: CanvasView };
}

const RATIO: Record<string, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };

/**
 * Design-tool navigation for the stage canvas: Space (or the H tool, or the middle button) and
 * drag to pan, Ctrl/Cmd + wheel or a pinch to zoom toward the pointer, the wheel alone to scroll
 * the view, and Cmd/Ctrl + = - 0 1 (or Shift+1, Shift+0) for zoom in, out, fit and 100%.
 */
export function useCanvasView({ canvasRef, aspectRatio, canvasSize, free, enabled, memory }: Options) {
  const [view, setView] = useState<CanvasView>(memory?.view ?? FIT_VIEW);
  useEffect(() => {
    if (memory) memory.view = view;
  }, [memory, view]);
  const [tool, setTool] = useState<CanvasTool>("select");
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);

  const area = { width: Math.max(0, canvasSize.width - free.left - free.right), height: Math.max(0, canvasSize.height - free.top - free.bottom) };
  const center = { x: free.left + area.width / 2, y: free.top + area.height / 2 };
  const fitWidth = Math.max(240, fitBoxWidth(aspectRatio, area.width - 48, area.height - 24));
  const zoom = view.zoom ?? zoomForBoxWidth(aspectRatio, fitWidth);
  const boxWidth = view.zoom === null ? fitWidth : boxWidthForZoom(aspectRatio, view.zoom);
  const stageSize = { width: boxWidth * drawnShare(aspectRatio), height: (boxWidth * drawnShare(aspectRatio)) / (RATIO[aspectRatio] ?? 16 / 9) };
  const pan = view.zoom === null ? { x: 0, y: 0 } : clampPan(view.pan, stageSize, area);

  // Live values for the listeners below, which are attached once.
  const live = useRef({ zoom, pan, center, stageSize, area, enabled });
  live.current = { zoom, pan, center, stageSize, area, enabled };

  const zoomTo = useCallback((factor: number, anchor?: Point) => {
    const { zoom: z, pan: p } = live.current;
    setView(zoomAt({ zoom: z, pan: p }, factor, anchor ?? { x: 0, y: 0 }));
  }, []);

  const command = useCallback((cmd: CanvasCommand) => {
    const { zoom: z, pan: p } = live.current;
    if (cmd === "zoom-fit") setView(FIT_VIEW);
    else if (cmd === "zoom-100") setView({ zoom: 1, pan: { x: 0, y: 0 } });
    else setView(zoomAt({ zoom: z, pan: p }, stepZoom(z, cmd === "zoom-in" ? 1 : -1) / z, { x: 0, y: 0 }));
  }, []);

  /** Starts a pan from a pointer press (hand tool, Space, or the middle button). */
  const startPan = useCallback((e: React.PointerEvent | PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const start = { x: e.clientX, y: e.clientY, pan: live.current.pan, zoom: live.current.zoom };
    setPanning(true);
    const onMove = (ev: PointerEvent) => {
      setView({ zoom: start.zoom, pan: { x: start.pan.x + ev.clientX - start.x, y: start.pan.y + ev.clientY - start.y } });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      setPanning(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }, []);

  // Wheel: zoom with Ctrl/Cmd or a pinch, otherwise scroll the view. Panels keep their own scroll.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!live.current.enabled) return;
      const target = e.target as HTMLElement;
      if (target.closest("[data-panel], [role=menu], [role=dialog], [role=toolbar]")) return;
      e.preventDefault();
      const { zoom: z, pan: p, center: c } = live.current;
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        setView(zoomAt({ zoom: z, pan: p }, wheelZoomFactor(e.deltaY, e.deltaMode), { x: e.clientX - r.left - c.x, y: e.clientY - r.top - c.y }));
        return;
      }
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      const dx = (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit;
      const dy = (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * unit;
      setView({ zoom: z, pan: { x: p.x - dx, y: p.y - dy } });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [canvasRef]);

  // Keys: Space to pan, H and V for the tools, and the zoom shortcuts.
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (!live.current.enabled) return;
      if (e.code === "Space" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (spaceIsTaken(e.target)) return;
        // Holding Space must not press a focused button or scroll the page. A tap plays and
        // pauses the timeline (SpacePlayback).
        e.preventDefault();
        if (!e.repeat) setSpaceHeld(true);
        return;
      }
      if (isTypingTarget(e.target as HTMLElement)) return;
      const cmd = canvasKeyCommand(e);
      if (cmd) {
        e.preventDefault();
        command(cmd);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (e.key === "h" || e.key === "H") setTool("hand");
      else if (e.key === "v" || e.key === "V") setTool("select");
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        if (!spaceIsTaken(e.target)) e.preventDefault();
        setSpaceHeld(false);
      }
    };
    const onBlur = () => setSpaceHeld(false);
    const onCommand = (e: Event) => command((e as CustomEvent<CanvasCommand>).detail);
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    window.addEventListener(CANVAS_COMMAND_EVENT, onCommand);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener(CANVAS_COMMAND_EVENT, onCommand);
    };
  }, [command]);

  return {
    zoom,
    fit: view.zoom === null,
    boxWidth,
    /** Where the stage box goes on the canvas (its centre), in canvas px. */
    stageCenter: { x: center.x + pan.x, y: center.y + pan.y },
    tool,
    setTool,
    /** The hand is active: pointer presses pan instead of selecting. */
    handActive: tool === "hand" || spaceHeld,
    panning,
    startPan,
    zoomTo,
    command,
  };
}
