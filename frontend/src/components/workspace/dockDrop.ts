import type { DockSide, DockTarget } from "@/lib/workspace/panels";

/** How close to the canvas's left or right edge a dragged panel docks into that side. */
export const EDGE_DROP_PX = 56;

export interface DropHint {
  target: DockTarget;
  /** Where to draw the drop highlight, in px relative to the canvas. */
  box: { left: number; top: number; width: number; height: number };
}

/**
 * Where a panel dragged to (x, y) would dock, as in Premiere Pro's drop zones: on a group's tab
 * row it joins that group as a tab; elsewhere in a side dock it becomes a new group between the
 * others; near the canvas's left or right edge it becomes a new group at the end of that side.
 * Anywhere else it floats.
 */
export function dockHintAt(x: number, y: number, canvas: HTMLElement, bottomInset: number): DropHint | null {
  const c = canvas.getBoundingClientRect();
  if (x < c.left || x > c.right || y < c.top || y > c.bottom - bottomInset) return null;
  const rel = (r: DOMRect) => ({ left: r.left - c.left, top: r.top - c.top, width: r.width, height: r.height });
  const hits = typeof document.elementsFromPoint === "function" ? document.elementsFromPoint(x, y) : [];
  const tabs = hits.map((el) => (el as HTMLElement).closest<HTMLElement>("[data-dock-tabs]")).find(Boolean);
  if (tabs) {
    const side = tabs.closest<HTMLElement>("[data-side-dock]")?.dataset.sideDock as DockSide | undefined;
    const group = tabs.closest<HTMLElement>("[data-dock-group]");
    if (side && group) return { target: { kind: "tab", side, group: tabs.dataset.dockTabs! }, box: rel(group.getBoundingClientRect()) };
  }
  const dockEl = hits.map((el) => (el as HTMLElement).closest<HTMLElement>("[data-side-dock]")).find(Boolean);
  const edge: DockSide | null = x - c.left < EDGE_DROP_PX ? "left" : c.right - x < EDGE_DROP_PX ? "right" : null;
  const side = (dockEl?.dataset.sideDock as DockSide | undefined) ?? edge;
  if (!side) return null;
  const dock = dockEl ?? canvas.querySelector<HTMLElement>(`[data-side-dock="${side}"]`);
  const groups = dock ? [...dock.querySelectorAll<HTMLElement>("[data-dock-group]")] : [];
  const index = groups.filter((g) => {
    const r = g.getBoundingClientRect();
    return r.top + r.height / 2 < y;
  }).length;
  // A thin bar where the new group goes: between groups, or a strip along the edge.
  const d = dock?.getBoundingClientRect();
  const width = d && d.width > 60 ? d.width : 300;
  const left = side === "left" ? 0 : c.width - width;
  let top: number;
  if (!groups.length) top = 0;
  else if (index >= groups.length) top = groups[groups.length - 1].getBoundingClientRect().bottom - c.top - 4;
  else top = groups[index].getBoundingClientRect().top - c.top - 4;
  const box = groups.length ? { left, top, width, height: 8 } : { left, top: 0, width, height: c.height - bottomInset };
  return { target: { kind: "new-group", side, index }, box };
}
