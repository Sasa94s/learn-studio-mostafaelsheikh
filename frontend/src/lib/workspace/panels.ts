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
  | "live"
  | "audio"
  | "mocap"
  | "captions"
  | "cinema"
  | "skit"
  | "story"
  | "walk"
  | "reactions"
  | "storyFrame";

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
    hint: "Animation style of the selected layer, with notes (also in the options bar)",
    key: "4",
    defaultOpen: false,
    defaultRect: { anchor: "left", x: 324, y: PANEL_GAP, w: 320, h: null },
  },
  {
    id: "typography",
    title: "Typography",
    hint: "Font library (add fonts from a file or a link) and every text setting; common ones are in the options bar",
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
    id: "live",
    title: "Live stream",
    hint: "Go live on YouTube, Facebook, Instagram, X and other platforms at once (Mac app)",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 420, h: null },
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
  {
    id: "cinema",
    title: "Cinema",
    hint: "Effects, moving subtitles, the presenter's acting and scene changes, with the final picture on the stage",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 360, h: null },
  },
  {
    id: "skit",
    title: "Acted scene",
    hint: "Teach through a scene that people act: templates, cast, voices, script, places and camera",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 420, h: null },
  },
  {
    id: "story",
    title: "Picture story",
    hint: "Turn a script into shots: a figure acts each sentence with props, a place, a key phrase and numbers",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 420, h: null },
  },
  {
    id: "walk",
    title: "Page walkthrough",
    hint: "Explain web pages that move: typed addresses, zooms, frames, clicks, cards and sounds, step by step",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 440, h: null },
  },
  {
    id: "reactions",
    title: "Reaction sounds",
    hint: "Laughs, gasps, sighs, cheers and applause by real people, to put on the timeline",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 360, h: null },
  },
  {
    id: "storyFrame",
    title: "Story frame",
    hint: "An upright frame around the video: series and episode names, a wide picture window and part tiles",
    defaultOpen: false,
    defaultRect: { anchor: "right", x: PANEL_GAP, y: PANEL_GAP, w: 380, h: null },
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
  /** The timeline's dock: which edge it sits at, its size there and whether only its header shows. */
  dock: DockState;
  /**
   * The left and right docks, as in Premiere Pro, After Effects and Photoshop: columns at the
   * canvas edges holding groups of tabbed panels. A panel in a group is docked; any other
   * panel floats over the canvas.
   */
  side: Record<DockSide, SideDock>;
}

export type DockSide = "left" | "right";

/** Panels sharing one frame of a side dock, shown as tabs; `active` is the tab in front. */
export interface PanelGroup {
  id: string;
  panels: PanelId[];
  active: PanelId;
  /** Only the tab row shows (double-click a tab, as in Photoshop). */
  collapsed: boolean;
  /** Its share of the dock's height next to the other open groups; 1 when never resized. */
  size?: number;
}

export interface SideDock {
  width: number;
  /** Collapsed to a strip of icons; a click opens one panel beside the strip (Photoshop). */
  iconsOnly: boolean;
  groups: PanelGroup[];
}

/** Side dock sizes, in px. */
export const SIDE = { minWidth: 240, maxWidth: 640, defaultWidth: 320, iconStrip: 44, minShare: 0.3 } as const;

/** The canvas edges the timeline docks at: under the stage, or as a column at its left or right. */
export const TIMELINE_EDGES = ["left", "bottom", "right"] as const;
export type TimelineEdge = (typeof TIMELINE_EDGES)[number];

export interface DockState {
  edge: TimelineEdge;
  /** Its height at the bottom. */
  height: number;
  /** Its width at the left or right. */
  width: number;
  collapsed: boolean;
  /** The panel dock folded to icons to make room for it, opened again when the timeline moves away. */
  folded?: DockSide;
}

/**
 * Sizes of the timeline's dock, in px. It never takes more than `maxShare` of the canvas, and at a
 * side it leaves the stage `minStage` between it and the panel docks while its own minimum allows.
 */
export const DOCK = { defaultHeight: 280, minHeight: 150, headerHeight: 36, maxShare: 0.7, defaultWidth: 440, minWidth: 280, minStage: 320, goodStage: 560 } as const;

/** Whether a panel lives in the timeline's dock instead of floating. */
export function isDocked(id: PanelId): boolean {
  return panelDef(id).docked === "bottom";
}

/** The dock height kept within its limits for this canvas. */
export function clampDockHeight(height: number, canvasHeight: number): number {
  const max = Math.max(DOCK.minHeight, Math.round(canvasHeight * DOCK.maxShare));
  return Math.round(Math.min(max, Math.max(DOCK.minHeight, Number.isFinite(height) ? height : DOCK.defaultHeight)));
}

/** The width of a timeline at a side, kept within its limits. `taken` is the width of the side docks. */
export function clampDockWidth(width: number, canvasWidth: number, taken = 0): number {
  const max = Math.max(DOCK.minWidth, Math.round(Math.min(canvasWidth * DOCK.maxShare, canvasWidth - taken - DOCK.minStage)));
  return Math.round(Math.min(max, Math.max(DOCK.minWidth, Number.isFinite(width) ? width : DOCK.defaultWidth)));
}

/** The room the timeline takes at each edge of the canvas now: at most one of them is not 0. */
export function timelineInsets(
  layout: WorkspaceLayout,
  available: PanelId[],
  canvas: { width: number; height: number }
): Record<TimelineEdge, number> {
  const none = { left: 0, right: 0, bottom: 0 };
  const { edge, width, collapsed } = layout.dock;
  if (edge === "bottom") return { ...none, bottom: dockInset(layout, available, canvas.height) };
  if (!available.some((id) => isDocked(id) && isPanelVisible(layout, id))) return none;
  const taken = sideInset(layout, "left", available) + sideInset(layout, "right", available);
  return { ...none, [edge]: collapsed ? DOCK.headerHeight : clampDockWidth(width, canvas.width, taken) };
}

/** How much of the canvas bottom the dock covers now: 0 when hidden or at a side, the header when collapsed. */
export function dockInset(layout: WorkspaceLayout, available: PanelId[], canvasHeight: number): number {
  const shown = available.some((id) => isDocked(id) && isPanelVisible(layout, id));
  if (!shown || layout.dock.edge !== "bottom") return 0;
  return layout.dock.collapsed ? DOCK.headerHeight : clampDockHeight(layout.dock.height, canvasHeight);
}

export function setDock(layout: WorkspaceLayout, patch: Partial<DockState>): WorkspaceLayout {
  return { ...layout, dock: { ...layout.dock, ...patch } };
}

/**
 * Moves the timeline to an edge and opens it. At a side, when the stage would be left narrower than
 * `goodStage`, the panel dock on that side folds to icons; it opens again when the timeline leaves.
 */
export function moveTimeline(layout: WorkspaceLayout, edge: TimelineEdge, available: PanelId[], canvasWidth: number): WorkspaceLayout {
  const { folded, ...dock } = layout.dock;
  if (edge === dock.edge) return setDock(layout, { collapsed: false });
  let next: WorkspaceLayout = { ...layout, dock: { ...dock, edge, collapsed: false } };
  if (folded && next.side[folded].iconsOnly) next = setSideDock(next, folded, { iconsOnly: false });
  if (edge === "bottom") return next;
  const [own, taken] = [sideInset(next, edge, available), sideInset(next, "left", available) + sideInset(next, "right", available)];
  if (own <= SIDE.iconStrip || canvasWidth - taken - next.dock.width >= DOCK.goodStage) return next;
  next = setSideDock(next, edge, { iconsOnly: true });
  return setDock(next, { folded: edge });
}

/** Every panel closed and floating at its default place, with empty side docks. */
export function floatingLayout(): WorkspaceLayout {
  return {
    open: Object.fromEntries(PANELS.map((p) => [p.id, p.defaultOpen])) as Record<PanelId, boolean>,
    rects: Object.fromEntries(PANELS.map((p) => [p.id, { ...p.defaultRect }])) as Record<PanelId, PanelRect>,
    order: [...PANEL_IDS],
    hideAll: false,
    dock: { edge: "bottom", height: DOCK.defaultHeight, width: DOCK.defaultWidth, collapsed: false },
    side: {
      left: { width: SIDE.defaultWidth, iconsOnly: false, groups: [] },
      right: { width: 380, iconsOnly: false, groups: [] },
    },
  };
}

/**
 * Builds a layout from docked groups: each inner list is one frame of tabs (the first tab in
 * front). Panels named here open docked; `alsoOpen` adds floating ones; the timeline stays open
 * unless `timeline` says otherwise.
 */
export function arrangedLayout(arrangement: {
  left: PanelId[][];
  right: PanelId[][];
  leftWidth?: number;
  rightWidth?: number;
  timeline?: "open" | "collapsed" | "closed";
  timelineHeight?: number;
}): WorkspaceLayout {
  const base = floatingLayout();
  const open = Object.fromEntries(PANEL_IDS.map((id) => [id, false])) as Record<PanelId, boolean>;
  const groups = (side: DockSide, lists: PanelId[][]): PanelGroup[] =>
    lists
      .filter((l) => l.length)
      .map((panels, i) => {
        panels.forEach((id) => (open[id] = true));
        return { id: `${side}-${i + 1}`, panels: [...panels], active: panels[0], collapsed: false };
      });
  const left = groups("left", arrangement.left);
  const right = groups("right", arrangement.right);
  for (const id of PANEL_IDS) if (isDocked(id)) open[id] = arrangement.timeline !== "closed";
  return {
    ...base,
    open,
    dock: { ...base.dock, height: arrangement.timelineHeight ?? DOCK.defaultHeight, collapsed: arrangement.timeline === "collapsed" },
    side: {
      left: { width: arrangement.leftWidth ?? SIDE.defaultWidth, iconsOnly: false, groups: left },
      right: { width: arrangement.rightWidth ?? 380, iconsOnly: false, groups: right },
    },
  };
}

/** The studio's first arrangement: the Edit workspace (see workspaces.ts). */
export const DEFAULT_ARRANGEMENT = {
  left: [["preset", "media"], ["layers"]] as PanelId[][],
  // Text styles and the animation style are in the options bar over the stage, so their
  // panels are not docked by default; the Window menu still opens them.
  right: [["parameters", "effects"]] as PanelId[][],
};

export function defaultLayout(): WorkspaceLayout {
  return arrangedLayout(DEFAULT_ARRANGEMENT);
}

/** Where a panel is docked, if it is. */
export function panelHome(layout: WorkspaceLayout, id: PanelId): { side: DockSide; group: PanelGroup } | null {
  for (const side of ["left", "right"] as DockSide[]) {
    const group = layout.side[side].groups.find((g) => g.panels.includes(id));
    if (group) return { side, group };
  }
  return null;
}

/** The panels of a group that show as tabs now: open, and allowed for this role. */
export function groupTabs(layout: WorkspaceLayout, group: PanelGroup, available: PanelId[]): PanelId[] {
  return group.panels.filter((id) => layout.open[id] && available.includes(id));
}

/** The tab in front of a group: its active tab, or the first that shows. */
export function groupFront(layout: WorkspaceLayout, group: PanelGroup, available: PanelId[]): PanelId | null {
  const tabs = groupTabs(layout, group, available);
  return tabs.includes(group.active) ? group.active : tabs[0] ?? null;
}

function mapSide(layout: WorkspaceLayout, fn: (dock: SideDock, side: DockSide) => SideDock): WorkspaceLayout {
  return { ...layout, side: { left: fn(layout.side.left, "left"), right: fn(layout.side.right, "right") } };
}

/** Takes a panel out of whatever group holds it; a group left empty goes away. */
function removeFromGroups(layout: WorkspaceLayout, id: PanelId): WorkspaceLayout {
  return mapSide(layout, (dock) => ({
    ...dock,
    groups: dock.groups
      .map((g) => {
        if (!g.panels.includes(id)) return g;
        const panels = g.panels.filter((p) => p !== id);
        return { ...g, panels, active: g.active === id ? panels[0] : g.active };
      })
      .filter((g) => g.panels.length > 0),
  }));
}

let groupSeq = 0;
function newGroupId(side: DockSide): string {
  groupSeq += 1;
  return `${side}-${Date.now().toString(36)}-${groupSeq}`;
}

/** Where a dragged panel can land in a side dock. */
export type DockTarget =
  | { kind: "tab"; side: DockSide; group: string }
  | { kind: "new-group"; side: DockSide; index: number };

/**
 * Docks a panel: as a tab of an existing group, or as a new group at `index` in a side dock.
 * The panel opens, comes to the front of its group, and the dock leaves icons-only mode.
 * The timeline keeps its own bottom dock.
 */
export function dockPanel(layout: WorkspaceLayout, id: PanelId, target: DockTarget): WorkspaceLayout {
  if (isDocked(id)) return layout;
  const prev = panelHome(layout, id);
  if (target.kind === "tab" && prev?.group.id === target.group) {
    return setActiveTab(setPanelOpen(layout, id, true), target.group, id);
  }
  let next = removeFromGroups(layout, id);
  next = mapSide(next, (dock, side) => {
    if (side !== target.side) return dock;
    if (target.kind === "tab") {
      if (!dock.groups.some((g) => g.id === target.group)) return dock;
      return {
        ...dock,
        iconsOnly: false,
        groups: dock.groups.map((g) => (g.id === target.group ? { ...g, panels: [...g.panels, id], active: id, collapsed: false } : g)),
      };
    }
    const groups = [...dock.groups];
    const at = Math.max(0, Math.min(target.index, groups.length));
    groups.splice(at, 0, { id: newGroupId(side), panels: [id], active: id, collapsed: false });
    return { ...dock, iconsOnly: false, groups };
  });
  // A tab target that no longer exists leaves the panel where it was.
  if (!panelHome(next, id)) return layout;
  return { ...next, open: { ...next.open, [id]: true }, hideAll: false };
}

/** Takes a panel out of its dock and floats it at `rect`. */
export function floatPanel(layout: WorkspaceLayout, id: PanelId, rect: PanelRect): WorkspaceLayout {
  if (isDocked(id)) return layout;
  const next = removeFromGroups(layout, id);
  return bringToFront({ ...next, open: { ...next.open, [id]: true }, rects: { ...next.rects, [id]: rect }, hideAll: false }, id);
}

export function setActiveTab(layout: WorkspaceLayout, groupId: string, id: PanelId): WorkspaceLayout {
  return mapSide(layout, (dock) => ({
    ...dock,
    groups: dock.groups.map((g) => (g.id === groupId && g.panels.includes(id) ? { ...g, active: id, collapsed: false } : g)),
  }));
}

export function setGroupCollapsed(layout: WorkspaceLayout, groupId: string, collapsed: boolean): WorkspaceLayout {
  return mapSide(layout, (dock) => ({ ...dock, groups: dock.groups.map((g) => (g.id === groupId ? { ...g, collapsed } : g)) }));
}

/** The smallest a group gets when the line between two groups is dragged, in px. */
export const GROUP_MIN_H = 90;

/**
 * Moves the line between two groups of a side dock by `dy` px. The two share the same room as
 * before, so the groups around them stay where they are.
 */
export function resizeGroups(
  layout: WorkspaceLayout,
  above: { id: string; height: number },
  below: { id: string; height: number },
  dy: number
): WorkspaceLayout {
  const room = above.height + below.height;
  const all = [...layout.side.left.groups, ...layout.side.right.groups];
  const shares = [above.id, below.id].map((id) => all.find((g) => g.id === id)?.size ?? 1);
  if (room <= 0) return layout;
  const min = Math.min(GROUP_MIN_H, room / 2);
  const top = Math.min(room - min, Math.max(min, above.height + dy));
  const share = shares[0] + shares[1];
  const next: Record<string, number> = { [above.id]: (share * top) / room, [below.id]: (share * (room - top)) / room };
  return mapSide(layout, (dock) => ({ ...dock, groups: dock.groups.map((g) => (g.id in next ? { ...g, size: next[g.id] } : g)) }));
}

/** Closes every tab of a group; the group keeps its place for when a panel of it opens again. */
export function closeGroup(layout: WorkspaceLayout, groupId: string): WorkspaceLayout {
  const group = [...layout.side.left.groups, ...layout.side.right.groups].find((g) => g.id === groupId);
  if (!group) return layout;
  return { ...layout, open: { ...layout.open, ...Object.fromEntries(group.panels.map((id) => [id, false])) } };
}

export function setSideDock(layout: WorkspaceLayout, side: DockSide, patch: Partial<Omit<SideDock, "groups">>): WorkspaceLayout {
  return mapSide(layout, (dock, s) => (s === side ? { ...dock, ...patch } : dock));
}

export function clampSideWidth(width: number): number {
  return Math.round(Math.min(SIDE.maxWidth, Math.max(SIDE.minWidth, Number.isFinite(width) ? width : SIDE.defaultWidth)));
}

/** How wide a side dock is now: 0 with nothing showing, the icon strip when collapsed to icons. */
export function sideInset(layout: WorkspaceLayout, side: DockSide, available: PanelId[]): number {
  if (layout.hideAll) return 0;
  const dock = layout.side[side];
  const shows = dock.groups.some((g) => groupTabs(layout, g, available).length > 0);
  if (!shows) return 0;
  return dock.iconsOnly ? SIDE.iconStrip : clampSideWidth(dock.width);
}

export function bringToFront(layout: WorkspaceLayout, id: PanelId): WorkspaceLayout {
  if (layout.order[layout.order.length - 1] === id) return layout;
  return { ...layout, order: [...layout.order.filter((p) => p !== id), id] };
}

/** Show or hide one panel. Showing a panel also brings the workspace out of hide-all. */
export function setPanelOpen(layout: WorkspaceLayout, id: PanelId, open: boolean): WorkspaceLayout {
  let next: WorkspaceLayout = { ...layout, open: { ...layout.open, [id]: open }, hideAll: open ? false : layout.hideAll };
  if (!open) return next;
  const home = panelHome(next, id);
  if (home) {
    next = setActiveTab(next, home.group.id, id);
    if (next.side[home.side].iconsOnly) next = setSideDock(next, home.side, { iconsOnly: false });
  }
  return bringToFront(next, id);
}

/**
 * Shows or hides a panel. A docked panel that is open behind another tab comes to the front
 * instead of closing, as the Window menu does in Premiere Pro.
 */
export function togglePanel(layout: WorkspaceLayout, id: PanelId): WorkspaceLayout {
  const visible = layout.open[id] && !layout.hideAll;
  const home = panelHome(layout, id);
  if (visible && home && home.group.active !== id) return setPanelOpen(layout, id, true);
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
      edge: TIMELINE_EDGES.includes(k.edge as TimelineEdge) ? (k.edge as TimelineEdge) : base.dock.edge,
      width: typeof k.width === "number" && Number.isFinite(k.width) ? Math.max(DOCK.minWidth, Math.round(k.width)) : base.dock.width,
      height: typeof k.height === "number" && Number.isFinite(k.height) ? Math.max(DOCK.minHeight, Math.round(k.height)) : base.dock.height,
      collapsed: k.collapsed === true,
      ...(k.folded === "left" || k.folded === "right" ? { folded: k.folded } : {}),
    };
  } else {
    for (const id of PANEL_IDS) if (isDocked(id)) open[id] = base.open[id];
  }
  // Layouts saved before the side docks existed open in the Edit workspace's arrangement,
  // keeping the timeline's height.
  if (!d.side || typeof d.side !== "object") {
    return { ...defaultLayout(), dock: { ...dock, collapsed: false } };
  }
  const side = parseSide(d.side as Record<string, unknown>, base);
  return { open, rects, order, hideAll: d.hideAll === true, dock, side };
}

function parseSide(raw: Record<string, unknown>, base: WorkspaceLayout): Record<DockSide, SideDock> {
  const seen = new Set<PanelId>();
  const one = (side: DockSide): SideDock => {
    const r = raw[side] as Partial<SideDock> | undefined;
    if (!r || typeof r !== "object") return base.side[side];
    const groups: PanelGroup[] = [];
    if (Array.isArray(r.groups)) {
      for (const g of r.groups as Partial<PanelGroup>[]) {
        if (!g || typeof g !== "object" || typeof g.id !== "string" || !Array.isArray(g.panels)) continue;
        const panels = (g.panels as unknown[]).filter(
          (id): id is PanelId => PANEL_IDS.includes(id as PanelId) && !isDocked(id as PanelId) && !seen.has(id as PanelId)
        );
        panels.forEach((id) => seen.add(id));
        if (!panels.length) continue;
        const active = panels.includes(g.active as PanelId) ? (g.active as PanelId) : panels[0];
        const size = typeof g.size === "number" && g.size > 0 && Number.isFinite(g.size) ? { size: g.size } : {};
        groups.push({ id: g.id.slice(0, 80), panels, active, collapsed: g.collapsed === true, ...size });
      }
    }
    return {
      width: clampSideWidth(typeof r.width === "number" ? r.width : base.side[side].width),
      iconsOnly: r.iconsOnly === true,
      groups,
    };
  };
  return { left: one("left"), right: one("right") };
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
  if (layout.hideAll) return { left: 0, right: 0 };
  const sideLeft = sideInset(layout, "left", ids);
  const sideRight = sideInset(layout, "right", ids);
  let left = sideLeft;
  let right = sideRight;
  const dock = canvasWidth * dockShare;
  for (const id of ids) {
    if (!isPanelVisible(layout, id) || isDocked(id) || panelHome(layout, id)) continue;
    const r = layout.rects[id];
    const l = rectLeft(r, canvasWidth);
    if (l + r.w <= dock) left = Math.max(left, l + r.w + PANEL_GAP);
    else if (canvasWidth - l <= dock) right = Math.max(right, canvasWidth - l + PANEL_GAP);
  }
  // Side docks always keep their room; floating panels give theirs up when the stage gets too small.
  if (canvasWidth - left - right < canvasWidth * minShare) return { left: sideLeft, right: sideRight };
  return { left, right };
}

/** Commands the Mac app's native Window and View menus send to the page. */
export type PanelCommand =
  | { type: "toggle"; id: PanelId }
  | { type: "hide-all" }
  | { type: "show-all" }
  | { type: "reset" }
  | { type: "workspace"; id: string }
  | { type: "canvas"; command: CanvasCommand }
  | { type: "file"; command: FileCommand; id?: string };

/** File menu commands about the project as a whole; the page runs them on any tab. */
export const PROJECT_COMMANDS = [
  "new-project",
  "open-project",
  "open-recent",
  "close-project",
  "close-all-projects",
  "next-project",
  "previous-project",
  "save-project",
  "save-project-as",
  "rename-project",
  "revert-project",
  "export-project",
  "publish-social",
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
  if (v.type === "workspace" && typeof v.id === "string" && /^[a-z0-9-]{1,60}$/.test(v.id)) return { type: "workspace", id: v.id };
  const c = (value as { command?: unknown }).command;
  if (v.type === "canvas" && CANVAS_COMMANDS.includes(c as CanvasCommand)) return { type: "canvas", command: c as CanvasCommand };
  if (v.type === "file" && FILE_COMMANDS.includes(c as FileCommand)) {
    if (c !== "open-recent") return { type: "file", command: c as FileCommand };
    return typeof v.id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(v.id) ? { type: "file", command: c, id: v.id } : null;
  }
  return null;
}
