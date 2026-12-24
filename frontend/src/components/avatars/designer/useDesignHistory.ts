import { useCallback, useState } from "react";
import type { AvatarDesign } from "@/lib/avatars/designer/settings";

interface History {
  past: AvatarDesign[];
  now: AvatarDesign;
  future: AvatarDesign[];
  /** The slider or color being dragged; all of one drag is one step. */
  drag?: string;
}

const STEPS = 200;

/** A change to the design. With the same `drag` as the last one, it goes on with that step. */
export function changed(h: History, next: AvatarDesign, drag?: string): History {
  if (next === h.now) return h;
  if (drag && h.drag === drag) return { ...h, now: next, future: [] };
  return { past: [...h.past, h.now].slice(-STEPS), now: next, future: [], drag };
}
export const undone = (h: History): History => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] } : h);
export const redone = (h: History): History => (h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h);

/** The design with undo and redo. */
export function useDesignHistory(first: AvatarDesign) {
  const [h, setH] = useState<History>({ past: [], now: first, future: [] });
  return {
    design: h.now,
    canUndo: h.past.length > 0,
    canRedo: h.future.length > 0,
    change: useCallback((next: AvatarDesign, drag?: string) => setH((x) => changed(x, next, drag)), []),
    undo: useCallback(() => setH(undone), []),
    redo: useCallback(() => setH(redone), []),
  };
}
