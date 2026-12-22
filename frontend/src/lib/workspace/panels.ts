/**
 * The canvas workspace: the stage fills the screen and every setting lives in a floating panel
 * that the Window menu shows and hides. This module holds the panel list and the layout state
 * (which panels are open, where they sit, which is on top). It is pure so it can be tested and
 * kept in localStorage.
 */

import { CANVAS_COMMANDS, type CanvasCommand } from "./viewport";

export type PanelId =
  | "preset"
  | "parameters"
  | "layers"
  | "animation"
  | "typography"
  | "effects"
  | "avatars"
  | "voices"
  | "versions"
  | "timeline"
  | "cloud"
  | "annotations"
  | "export"
  | "motion"
  | "cursor"
  | "interactions"
  | "media"
  | "review"
  | "recording"
  | "audio"
  | "mocap"
  | "captions";

/** Which edge a panel's x is measured from, so panels stay put when the window resizes. */
export type PanelAnchor = "left" | "right";

export interface PanelRect {
  anchor: PanelAnchor;
  /** Distance from the anchor edge of the canvas, in px. */
  x: number;
  y: number;
  w: number;
  /** Height in px; null lets the panel grow with its content up to the canvas height. */
  h: number | null;
}

export interface PanelDef {
  id: PanelId;
  title: string;
  /** What the panel holds, shown in the Window menu. */
  hint: string;
  /**
   * Alt + this digit toggles the panel. Only the first nine panels have one; panels added
   * later are opened from the Window menu.
   */
  key?: string;
  defaultOpen: boolean;
  defaultRect: PanelRect;
  /** Only shown to roles that can use it. */
  needs?: "voices" | "review";
  /**
   * Docked to the bottom edge across the whole canvas, like the timeline of a video editor,
   * instead of floating. The Window menu shows and hides it like any panel.
   */
  docked?: "bottom";
}

export const PANEL_MIN_W = 260;
export const PANEL_MIN_H = 160;
/** Gap between panels and the canvas edges. */
export const PANEL_GAP = 12;
/** Space at the top of the canvas kept for the stage toolbar (centred between the panels). */
export const TOOLBAR_H = 56;

export const PANELS: PanelDef[] = [
  {
    id: "preset",
    title: "Preset & export",
    hint: "Pick, save and clone presets; download the video kit",
    key: "1",
    defaultOpen: true,
    defaultRect: { anchor: "left", x: PANEL_GAP, y: PANEL_GAP, w: 300, h: null },
  },
  {
    id: "layers",
    title: "Layers",
    hint: "Stage layers, order, visibility and lock",
    key: "2",
    defaultOpen: true,
    defaultRect: { anchor: "left", x: PANEL_GAP, y: 372, w: 300, h: null },
  },
  {
    id: "parameters",
    title: "Parameters",
    hint: "The 5-domain parameter inspector",
    key: "3",
    defaultOpen: true,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 400, h: null },
  },
  {
    id: "animation",
    title: "Animation",
    hint: "Animation style of the selected layer",
    key: "4",
    defaultOpen: false,
    defaultRect: { anchor: "left", x: 324, y: PANEL_GAP, w: 320, h: null },
  },
  {
    id: "typography",
    title: "Typography",
    hint: "Fonts and text styles of the stage text",
    key: "5",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: 424, y: PANEL_GAP, w: 380, h: null },
  },
  {
    id: "effects",
    title: "Effects",
    hint: "Color, filters, background removal, frames, shadows and animated backgrounds",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: 424, y: PANEL_GAP, w: 360, h: null },
  },
  {
    id: "avatars",
    title: "Avatars",
    hint: "Real and Cartoon avatar library",
    key: "6",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 560, h: null },
  },
  {
    id: "voices",
    title: "Voices",
    hint: "Your voice model versions (owner only)",
    key: "7",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 480, h: null },
    needs: "voices",
  },
  {
    id: "versions",
    title: "Versions",
    hint: "Compare two preset versions side by side",
    key: "8",
    defaultOpen: false,
    defaultRect: { anchor: "left", x: PANEL_GAP, y: PANEL_GAP, w: 720, h: null },
  },
  {
    id: "timeline",
    title: "Timeline",
    hint: "The lesson video's scenes, tracks and clips, docked under the stage",
    key: "9",
    defaultOpen: true,
    defaultRect: { anchor: "left", x: 0, y: 0, w: 900, h: 280 },
    docked: "bottom",
  },
  {
    id: "cloud",
    title: "Cloud storage",
    hint: "Link OneDrive, Google Drive, Dropbox, S3 or WebDAV and save media copies there",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 420, h: null },
  },
  {
    id: "annotations",
    title: "Annotations",
    hint: "Callouts, arrows, shapes, highlights and blur over the stage",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: 424, y: PANEL_GAP, w: 340, h: null },
  },
  {
    id: "export",
    title: "Video export",
    hint: "Render MP4, WebM, GIF and thumbnails on this device; batch export",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 380, h: null },
  },
  {
    id: "motion",
    title: "Motion",
    hint: "Keyframes, behaviors, motion paths, zoom and pan, SmartFocus",
    defaultOpen: false,
    defaultRect: { anchor: "left", x: 324, y: PANEL_GAP, w: 360, h: null },
  },
  {
    id: "cursor",
    title: "Cursor effects",
    hint: "Cursor highlight, click effects, smoothing and keystroke callouts",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 380, h: null },
  },
  {
    id: "interactions",
    title: "Interactions",
    hint: "Chapters, quizzes in the video and hotspots of the scene",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 420, h: null },
  },
  {
    id: "media",
    title: "Media bin",
    hint: "The project's video, audio, images and titles, and the shared library",
    defaultOpen: false,
    defaultRect: { anchor: "left", x: 324, y: PANEL_GAP, w: 420, h: 560 },
  },
  {
    id: "review",
    title: "Review",
    hint: "Comments pinned to a time, review links and the verdict",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 380, h: null },
    needs: "review",
  },
  {
    id: "recording",
    title: "Recording",
    hint: "Record the screen, camera, microphone and cursor",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 380, h: null },
  },
  {
    id: "audio",
    title: "Audio",
    hint: "Audio tracks: waveforms, fades, levelling, noise removal, ducking",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 420, h: null },
  },
  {
    id: "mocap",
    title: "Motion capture",
    hint: "Read your face, hands and body from a video into an animation script for any avatar",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 460, h: null },
  },
  {
    id: "captions",
    title: "Captions",
    hint: "Captions, transcript editing and translation",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 440, h: null },
  },
];

export const PANEL_IDS = PANELS.map((p) => p.id);

export function panelDef(id: PanelId): PanelDef {
  return PANELS.find((p) => p.id === id)!;
}

export interface WorkspaceLayout {
  open: Record<PanelId, boolean>;
  rects: Record<PanelId, PanelRect>;
  /** Panel ids from back to front. */
  order: PanelId[];
  /** Hide every panel and the toolbar at once (Cmd/Ctrl + \), keeping which ones were open. */
  hideAll: boolean;
  /** The bottom dock (the timeline): its height in px and whether only its header shows. */
  dock: DockState;
}

export interface DockState {
  height: number;
  collapsed: boolean;
}

/** Sizes of the bottom dock, in px. It never takes more than `maxShare` of the canvas height. */
export const DOCK = { defaultHeight: 280, minHeight: 150, headerHeight: 36, maxShare: 0.7 } as const;

/** Whether a panel lives in the bottom dock instead of floating. */
export function isDocked(id: PanelId): boolean {
  return panelDef(id).docked === "bottom";
}

/** The dock height kept within its limits for this canvas. */
export function clampDockHeight(height: number, canvasHeight: number): number {
  const max = Math.max(DOCK.minHeight, Math.round(canvasHeight * DOCK.maxShare));
  return Math.round(Math.min(max, Math.max(DOCK.minHeight, Number.isFinite(height) ? height : DOCK.defaultHeight)));
}

/** How much of the canvas bottom the dock covers now: 0 when hidden, the header when collapsed. */
export function dockInset(layout: WorkspaceLayout, available: PanelId[], canvasHeight: number): number {
  const shown = available.some((id) => isDocked(id) && isPanelVisible(layout, id));
  if (!shown) return 0;
  return layout.dock.collapsed ? DOCK.headerHeight : clampDockHeight(layout.dock.height, canvasHeight);
}

export function setDock(layout: WorkspaceLayout, patch: Partial<DockState>): WorkspaceLayout {
  return { ...layout, dock: { ...layout.dock, ...patch } };
}

export function defaultLayout(): WorkspaceLayout {
  return {
    open: Object.fromEntries(PANELS.map((p) => [p.id, p.defaultOpen])) as Record<PanelId, boolean>,
    rects: Object.fromEntries(PANELS.map((p) => [p.id, { ...p.defaultRect }])) as Record<PanelId, PanelRect>,
    order: [...PANEL_IDS],
    hideAll: false,
    dock: { height: DOCK.defaultHeight, collapsed: false },
  };
}

export function bringToFront(layout: WorkspaceLayout, id: PanelId): WorkspaceLayout {
  if (layout.order[layout.order.length - 1] === id) return layout;
  return { ...layout, order: [...layout.order.filter((p) => p !== id), id] };
}

/** Show or hide one panel. Showing a panel also brings the workspace out of hide-all. */
export function setPanelOpen(layout: WorkspaceLayout, id: PanelId, open: boolean): WorkspaceLayout {
  const next = { ...layout, open: { ...layout.open, [id]: open }, hideAll: open ? false : layout.hideAll };
  return open ? bringToFront(next, id) : next;
}

export function togglePanel(layout: WorkspaceLayout, id: PanelId): WorkspaceLayout {
  const visible = layout.open[id] && !layout.hideAll;
  return setPanelOpen(layout, id, !visible);
}

export function setAllPanels(layout: WorkspaceLayout, ids: PanelId[], open: boolean): WorkspaceLayout {
  const changed = Object.fromEntries(ids.map((id) => [id, open]));
  return { ...layout, open: { ...layout.open, ...changed }, hideAll: false };
}

export function toggleHideAll(layout: WorkspaceLayout): WorkspaceLayout {
  return { ...layout, hideAll: !layout.hideAll };
}

export function isPanelVisible(layout: WorkspaceLayout, id: PanelId): boolean {
  return !layout.hideAll && layout.open[id];
}

/** Keep a panel on the canvas: at least its title bar stays reachable. */
export function clampRect(rect: PanelRect, canvas: { width: number; height: number }): PanelRect {
  const w = Math.round(Math.min(Math.max(rect.w, PANEL_MIN_W), Math.max(PANEL_MIN_W, canvas.width - 2 * PANEL_GAP)));
  const maxX = Math.max(0, canvas.width - w);
  const x = Math.round(Math.min(Math.max(rect.x, 0), maxX));
  const y = Math.round(Math.min(Math.max(rect.y, 0), Math.max(0, canvas.height - 40)));
  const h = rect.h === null ? null : Math.round(Math.max(PANEL_MIN_H, Math.min(rect.h, canvas.height - y)));
  return { anchor: rect.anchor, x, y, w, h };
}

/** The panel's left edge in canvas px. */
export function rectLeft(rect: PanelRect, canvasWidth: number): number {
  return rect.anchor === "left" ? rect.x : canvasWidth - rect.x - rect.w;
}

/**
 * A panel dropped at `left` (canvas px). It anchors to the nearer edge, so a panel parked on the
 * right stays on the right when the window gets wider.
 */
export function placeRect(rect: PanelRect, left: number, y: number, canvas: { width: number; height: number }): PanelRect {
  const center = left + rect.w / 2;
  const anchor: PanelAnchor = center <= canvas.width / 2 ? "left" : "right";
  const x = anchor === "left" ? left : canvas.width - left - rect.w;
  return clampRect({ ...rect, anchor, x, y }, canvas);
}

export function moveRect(layout: WorkspaceLayout, id: PanelId, rect: PanelRect): WorkspaceLayout {
  return { ...layout, rects: { ...layout.rects, [id]: rect } };
}

export const LAYOUT_STORAGE_KEY = "learn-studio.workspace.v1";

/** Reads a stored layout; anything missing or malformed falls back to the default for that panel. */
export function parseLayout(raw: string | null): WorkspaceLayout {
  const base = defaultLayout();
  if (!raw) return base;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return base;
  }
  if (!data || typeof data !== "object") return base;
  const d = data as Partial<Record<keyof WorkspaceLayout, unknown>>;
  const open = { ...base.open };
  const rects = { ...base.rects };
  if (d.open && typeof d.open === "object") {
    for (const id of PANEL_IDS) {
      const v = (d.open as Record<string, unknown>)[id];
      if (typeof v === "boolean") open[id] = v;
    }
  }
  if (d.rects && typeof d.rects === "object") {
    for (const id of PANEL_IDS) {
      const r = (d.rects as Record<string, unknown>)[id] as Partial<PanelRect> | undefined;
      if (
        r &&
        (r.anchor === "left" || r.anchor === "right") &&
        [r.x, r.y, r.w].every((n) => typeof n === "number" && Number.isFinite(n)) &&
        (r.h === null || (typeof r.h === "number" && Number.isFinite(r.h)))
      ) {
        rects[id] = { anchor: r.anchor, x: r.x!, y: r.y!, w: Math.max(PANEL_MIN_W, r.w!), h: r.h ?? null };
      }
    }
  }
  let order = base.order;
  if (Array.isArray(d.order)) {
    const known = (d.order as unknown[]).filter((id): id is PanelId => PANEL_IDS.includes(id as PanelId));
    order = [...new Set([...PANEL_IDS.filter((id) => !known.includes(id)), ...known])];
  }
  // Layouts saved before the timeline was docked had it closed as a floating panel; it now
  // starts open under the stage, like a video editor's timeline.
  let dock = base.dock;
  if (d.dock && typeof d.dock === "object") {
    const k = d.dock as Partial<DockState>;
    dock = {
      height: typeof k.height === "number" && Number.isFinite(k.height) ? Math.max(DOCK.minHeight, Math.round(k.height)) : base.dock.height,
      collapsed: k.collapsed === true,
    };
  } else {
    for (const id of PANEL_IDS) if (isDocked(id)) open[id] = base.open[id];
  }
  return { open, rects, order, hideAll: d.hideAll === true, dock };
}

export function serializeLayout(layout: WorkspaceLayout): string {
  return JSON.stringify(layout);
}

/**
 * Room the open panels take at each side of the canvas, so Fit puts the stage in the space
 * between them. Only panels docked near an edge count: their far edge is within `dockShare` of
 * the canvas width from that edge. Panels further in, and all panels when they would leave the
 * stage less than `minShare` of the width, float over the stage instead.
 */
export function panelInsets(
  layout: WorkspaceLayout,
  ids: PanelId[],
  canvasWidth: number,
  { dockShare = 0.4, minShare = 0.3 }: { dockShare?: number; minShare?: number } = {}
): { left: number; right: number } {
  let left = 0;
  let right = 0;
  const dock = canvasWidth * dockShare;
  for (const id of ids) {
    if (!isPanelVisible(layout, id) || isDocked(id)) continue;
    const r = layout.rects[id];
    const l = rectLeft(r, canvasWidth);
    if (l + r.w <= dock) left = Math.max(left, l + r.w + PANEL_GAP);
    else if (canvasWidth - l <= dock) right = Math.max(right, canvasWidth - l + PANEL_GAP);
  }
  if (canvasWidth - left - right < canvasWidth * minShare) return { left: 0, right: 0 };
  return { left, right };
}

/** Commands the Mac app's native Window and View menus send to the page. */
export type PanelCommand =
  | { type: "toggle"; id: PanelId }
  | { type: "hide-all" }
  | { type: "show-all" }
  | { type: "reset" }
  | { type: "canvas"; command: CanvasCommand }
  | { type: "file"; command: FileCommand; id?: string };

/** File menu commands about the project as a whole; the page runs them on any tab. */
export const PROJECT_COMMANDS = [
  "new-project",
  "open-project",
  "open-recent",
  "close-project",
  "save-project",
  "save-project-as",
  "rename-project",
  "revert-project",
  "export-project",
] as const;
export type ProjectCommand = (typeof PROJECT_COMMANDS)[number];

/** File menu commands about the open stage; the canvas runs them. */
export const STAGE_COMMANDS = ["new-from-template", "save-template", "import", "export-video", "play-preview"] as const;
export type StageCommand = (typeof STAGE_COMMANDS)[number];

/** The File menu, in the studio's top bar and in the Mac app's menu bar. */
export const FILE_COMMANDS = [...PROJECT_COMMANDS, ...STAGE_COMMANDS] as const;
export type FileCommand = (typeof FILE_COMMANDS)[number];

/** Detail of the window event that carries a File menu command. `id` is the project for open-recent. */
export interface FileCommandDetail {
  command: FileCommand;
  id?: string;
}

export function parsePanelCommand(value: unknown): PanelCommand | null {
  if (!value || typeof value !== "object") return null;
  const v = value as { type?: unknown; id?: unknown };
  if (v.type === "toggle" && PANEL_IDS.includes(v.id as PanelId)) return { type: "toggle", id: v.id as PanelId };
  if (v.type === "hide-all" || v.type === "show-all" || v.type === "reset") return { type: v.type };
  const c = (value as { command?: unknown }).command;
  if (v.type === "canvas" && CANVAS_COMMANDS.includes(c as CanvasCommand)) return { type: "canvas", command: c as CanvasCommand };
  if (v.type === "file" && FILE_COMMANDS.includes(c as FileCommand)) {
    if (c !== "open-recent") return { type: "file", command: c as FileCommand };
    return typeof v.id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(v.id) ? { type: "file", command: c, id: v.id } : null;
  }
  return null;
}
