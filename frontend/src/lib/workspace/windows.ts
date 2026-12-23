/**
 * Moving, resizing and docking math shared by the studio's windows: floating panels, dialogs,
 * media boxes and the timeline's dock. Pure, in px relative to the area the window lives in.
 */

import type { TimelineEdge } from "./panels";

export interface WinBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Area {
  width: number;
  height: number;
}

/** Which edges follow the pointer: a side, or two sides for a corner. */
export type ResizeEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export const RESIZE_EDGES: ResizeEdge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

const between = (v: number, min: number, max: number) => Math.min(Math.max(min, max), Math.max(min, v));

/** The box after dragging an edge or corner by (dx, dy). The opposite edges stay where they are. */
export function resizeBox(box: WinBox, edge: ResizeEdge, dx: number, dy: number, min: Area, area: Area): WinBox {
  const right = box.left + box.width;
  const bottom = box.top + box.height;
  let { left, top, width, height } = box;
  if (edge.includes("e")) width = between(width + dx, min.width, area.width - left);
  if (edge.includes("s")) height = between(height + dy, min.height, area.height - top);
  if (edge.includes("w")) {
    width = between(width - dx, min.width, right);
    left = right - width;
  }
  if (edge.includes("n")) {
    height = between(height - dy, min.height, bottom);
    top = bottom - height;
  }
  return { left, top, width, height };
}

/** Keeps a box inside its area, making it smaller when the area is smaller than it. */
export function keepInside(box: WinBox, min: Area, area: Area): WinBox {
  const width = between(box.width, Math.min(min.width, area.width), area.width);
  const height = between(box.height, Math.min(min.height, area.height), area.height);
  return { width, height, left: between(box.left, 0, area.width - width), top: between(box.top, 0, area.height - height) };
}

/** The edge a timeline dragged to (x, y) would dock at, or null in the middle of the canvas. */
export function timelineEdgeAt(x: number, y: number, area: Area): TimelineEdge | null {
  const fx = x / area.width;
  const fy = y / area.height;
  if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return null;
  if (fy > 0.7 && fx > 0.15 && fx < 0.85) return "bottom";
  if (fx < 0.25) return "left";
  if (fx > 0.75) return "right";
  return fy > 0.55 ? "bottom" : null;
}
