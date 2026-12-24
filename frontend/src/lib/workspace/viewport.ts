/**
 * The canvas view: how big the stage is drawn (zoom) and where (pan), with the navigation
 * design tools use: Space or the hand tool to drag the view, Ctrl/Cmd + wheel or a trackpad
 * pinch to zoom toward the pointer, and Fit / 100% shortcuts.
 *
 * Zoom is the drawn stage's width over the video's width (1920 px for 16:9, 1080 px for 9:16 and
 * 1:1), so 100% shows the frame at its real pixel size. `null` means Fit: the stage follows the
 * free space between the panels and is centred.
 */

export interface Point {
  x: number;
  y: number;
}

export interface CanvasView {
  /** Drawn stage width / video width; null = fit to the free space. */
  zoom: number | null;
  /** Offset of the stage centre from the centre of the free space, in screen px. */
  pan: Point;
}

export const FIT_VIEW: CanvasView = { zoom: null, pan: { x: 0, y: 0 } };

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;
export const ZOOM_STEPS = [0.05, 0.1, 0.25, 1 / 3, 0.5, 2 / 3, 1, 1.5, 2, 3, 4, 6, 8];

/** Width of the rendered video for an aspect ratio, in px. */
export function videoWidth(aspectRatio: string): number {
  return aspectRatio === "16:9" || !["9:16", "1:1"].includes(aspectRatio) ? 1920 : 1080;
}

/** Share of its box the stage draws at (StagePreview limits 9:16 to 48% and 1:1 to 75%). */
export function drawnShare(aspectRatio: string): number {
  return aspectRatio === "9:16" ? 0.48 : aspectRatio === "1:1" ? 0.75 : 1;
}

/** The stage box width that fits the free space (zoom = Fit). */
export function fitBoxWidth(aspectRatio: string, width: number, height: number): number {
  const ratio = aspectRatio === "9:16" ? 9 / 16 : aspectRatio === "1:1" ? 1 : 16 / 9;
  return Math.max(0, Math.floor(Math.min(width, (height * ratio) / drawnShare(aspectRatio))));
}

export function boxWidthForZoom(aspectRatio: string, zoom: number): number {
  return (zoom * videoWidth(aspectRatio)) / drawnShare(aspectRatio);
}

export function zoomForBoxWidth(aspectRatio: string, boxWidth: number): number {
  return (boxWidth * drawnShare(aspectRatio)) / videoWidth(aspectRatio);
}

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function stepZoom(zoom: number, dir: 1 | -1): number {
  if (dir > 0) return ZOOM_STEPS.find((z) => z > zoom * 1.001) ?? MAX_ZOOM;
  return [...ZOOM_STEPS].reverse().find((z) => z < zoom * 0.999) ?? MIN_ZOOM;
}

/**
 * Zoom by `factor` keeping the point under `anchor` still. `anchor` is relative to the centre of
 * the free space, in screen px.
 */
export function zoomAt(view: { zoom: number; pan: Point }, factor: number, anchor: Point): CanvasView {
  const zoom = clampZoom(view.zoom * factor);
  const ratio = zoom / view.zoom;
  return {
    zoom,
    pan: {
      x: anchor.x - (anchor.x - view.pan.x) * ratio,
      y: anchor.y - (anchor.y - view.pan.y) * ratio,
    },
  };
}

/**
 * Wheel zoom factor. Mouse wheels send big steps and trackpad pinches small ones; capping the
 * delta keeps one wheel notch at about 1.4x and a pinch smooth.
 */
export function wheelZoomFactor(deltaY: number, deltaMode = 0): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  const d = Math.max(-60, Math.min(60, px));
  return Math.exp(-d * 0.006);
}

/** Keep at least `margin` px of the stage on the canvas so it cannot be lost. */
export function clampPan(pan: Point, stage: { width: number; height: number }, area: { width: number; height: number }, margin = 80): Point {
  const mx = Math.max(0, area.width / 2 + stage.width / 2 - margin);
  const my = Math.max(0, area.height / 2 + stage.height / 2 - margin);
  return { x: Math.max(-mx, Math.min(mx, pan.x)), y: Math.max(-my, Math.min(my, pan.y)) };
}

/** "37%" style label. */
export function zoomLabel(zoom: number): string {
  return `${Math.round(zoom * 100)}%`;
}

/** Canvas commands, from keys, the status bar or the Mac app's View menu. */
export type CanvasCommand = "zoom-in" | "zoom-out" | "zoom-fit" | "zoom-100";

export const CANVAS_COMMANDS: CanvasCommand[] = ["zoom-in", "zoom-out", "zoom-fit", "zoom-100"];

/** The canvas command for a key press, or null. Mod is Cmd on a Mac and Ctrl elsewhere. */
export function canvasKeyCommand(e: { key: string; code: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }): CanvasCommand | null {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && !e.altKey) {
    if (e.key === "=" || e.key === "+" || e.code === "NumpadAdd") return "zoom-in";
    if (e.key === "-" || e.key === "_" || e.code === "NumpadSubtract") return "zoom-out";
    if (e.code === "Digit0" || e.code === "Numpad0") return "zoom-fit";
    if (e.code === "Digit1" || e.code === "Numpad1") return "zoom-100";
  }
  // Figma and XD: Shift+1 fits, Shift+0 shows 100%.
  if (e.shiftKey && !mod && !e.altKey) {
    if (e.code === "Digit1") return "zoom-fit";
    if (e.code === "Digit0") return "zoom-100";
  }
  return null;
}

/** Elements where typing must not move the view or switch tools. */
export function isTypingTarget(el: { tagName?: string; isContentEditable?: boolean; type?: string } | null): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  if (el.tagName === "INPUT") return !["checkbox", "radio", "button", "range", "color", "file"].includes(el.type ?? "text");
  return false;
}

/** Inputs where a space is not part of what is typed, so Space keeps playing and pausing. */
const NO_SPACE_INPUTS = ["number", "checkbox", "radio", "button", "range", "color", "file"];

/**
 * True when Space belongs to the focused element and not to the studio (play, pause and pan):
 * text being typed, a media player's own controls, and anything in an open dialog or menu.
 */
export function spaceIsTaken(target: EventTarget | null): boolean {
  const el = target as (HTMLElement & { type?: string }) | null;
  if (!el?.tagName) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "VIDEO" || el.tagName === "AUDIO") return true;
  if (el.tagName === "INPUT" && !NO_SPACE_INPUTS.includes(el.type ?? "text")) return true;
  if (el.closest?.('[role="menu"], [role="alertdialog"]')) return true;
  // A modal dialog keeps its keys even when nothing in it has the focus.
  return !!el.ownerDocument?.querySelector('[aria-modal="true"]');
}
