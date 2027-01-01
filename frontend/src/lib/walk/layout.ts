/** Where a page walkthrough puts its parts in the frame. Everything is a share of the frame, so it fits any size. */
import type { PageWalk } from "@/types/pageWalk";

/** A share of the frame's width and height, 0 to 1. */
export interface Share {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WalkPlaces {
  reel: boolean;
  /** The whole window, with its bar. */
  window: Share;
  /** The page inside it. */
  page: Share;
  /** The address bar; null for a page shown alone. */
  bar: Share | null;
  /** The title, and the numbers of the parts. */
  head: Share;
  /** The presenter, from head to feet; null when nobody presents. */
  presenter: Share | null;
  caption: Share;
  /** The line that fills as the video goes on. */
  progress: Share;
}

/** The stand-in page's size, and a picture's when it does not say its own. */
export const PAGE_SIZE = { width: 1280, height: 2000 } as const;

export function walkPlaces(walk: Pick<PageWalk, "layout" | "window" | "presenter">, aspect: number): WalkPlaces {
  const reel = walk.layout === "reel" || (walk.layout === "auto" && aspect < 1);
  const who = walk.presenter !== "none";
  let window: Share;
  let head: Share;
  let presenter: Share | null = null;
  let caption: Share;
  let progress: Share;
  if (reel) {
    // Under the lockup and the badge; the bottom stays clear for what a phone puts there.
    const tall = aspect < 0.8;
    head = { x: 0.06, y: tall ? 0.068 : 0.09, w: 0.88, h: tall ? 0.1 : 0.12 };
    const top = head.y + head.h + 0.012;
    const bottom = tall ? 0.575 : 0.6;
    window = { x: 0.045, y: top, w: 0.91, h: bottom - top };
    const under = bottom + 0.02;
    const room = (tall ? 0.925 : 0.97) - under;
    // The presenter stands on the bottom edge: a model that ends at the knees is never seen to end.
    if (who) presenter = { x: 0.02, y: under, w: tall ? 0.4 : 0.26, h: 1 - under };
    caption = who ? { x: (tall ? 0.42 : 0.3), y: under + room * 0.12, w: tall ? 0.535 : 0.655, h: room * 0.7 } : { x: 0.07, y: under + room * 0.1, w: 0.86, h: room * 0.6 };
    progress = { x: 0.045, y: bottom + 0.006, w: 0.91, h: 0.004 };
  } else {
    head = { x: 0.05, y: 0.085, w: 0.9, h: 0.065 };
    const left = who ? 0.215 : 0.07;
    window = { x: left, y: 0.165, w: 0.955 - left - (who ? 0 : 0.025), h: 0.665 };
    if (who) presenter = { x: 0.012, y: 0.24, w: 0.2, h: 0.76 };
    caption = { x: left, y: 0.852, w: window.w, h: 0.112 };
    progress = { x: 0, y: 0.988, w: 1, h: 0.012 };
  }
  const barH = walk.window === "browser" ? (reel ? 0.03 : 0.052) : 0;
  return {
    reel,
    window,
    bar: barH ? { x: window.x, y: window.y, w: window.w, h: barH } : null,
    page: { x: window.x, y: window.y + barH, w: window.w, h: window.h - barH },
    head,
    presenter,
    caption,
    progress,
  };
}

/** Width over height of the page's part of the window. */
export const pageAspect = (places: WalkPlaces, aspect: number) => (places.page.w * aspect) / places.page.h;
