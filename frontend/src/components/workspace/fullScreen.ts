"use client";

import { getDesktopBridge } from "@/lib/desktop";
import { fullScreenQueue } from "@/lib/workspace/fullScreenQueue";

/**
 * Full screen for a window of the studio. The whole page goes full screen and the window fills
 * it, so menus, dialogs and the recording bar still show over it; asking for one element alone
 * would hide them. Where the browser refuses, the window still fills the page.
 *
 * Every way in and out goes through one queue: in the Mac app each move waits until the window has
 * stopped moving (desktop/src/fullScreen.js).
 */
const queue = fullScreenQueue<Element>({
  current: () => document.fullscreenElement,
  request: async (el) => {
    // On the way in, Esc comes to the page (below) and does not leave by itself.
    if (getDesktopBridge()?.fullScreenSettled) await keyboard()?.lock?.(["Escape"]).catch(() => {});
    await el.requestFullscreen();
  },
  exit: () => document.exitFullscreen(),
  settled: async (on) => {
    const wait = getDesktopBridge()?.fullScreenSettled;
    if (!wait) return;
    await wait(on).finally(() => keyboard()?.unlock?.());
  },
});

/** The keyboard lock, which only Chromium has. */
const keyboard = () => (navigator as Navigator & { keyboard?: { lock?: (keys: string[]) => Promise<void>; unlock?: () => void } }).keyboard;

const onEnd = new Set<() => void>();
const ended = () => {
  if (!document.fullscreenElement && !queue.next()) onEnd.forEach((fn) => fn());
};

if (typeof window !== "undefined") {
  document.addEventListener("fullscreenchange", () => {
    queue.changed();
    ended();
  });
  window.addEventListener(
    "keydown",
    (e) => {
      const el = queue.next();
      if (e.key !== "Escape" || !el || !queue.moving() || !getDesktopBridge()?.fullScreenSettled) return;
      // As when the browser takes the key: it leaves full screen and does nothing else.
      e.preventDefault();
      e.stopImmediatePropagation();
      // Called off before it began, there is nothing for the browser to report.
      void queue.leave(el).then(ended, ended);
    },
    true
  );
}

/** Takes one element full screen. Rejects where the browser refuses, and answers false when it was called off first. */
export const enterElement = (el: Element): Promise<boolean> => queue.enter(el);
export const leaveElement = (el: Element): Promise<boolean> => queue.leave(el);

/** What is full screen, counting what is still waiting for its turn. */
export const fullScreenElement = (): Element | null => queue.next();

/** Returns whether this call is the one that went full screen, and so the one to leave it. */
export function enterFullScreen(): boolean {
  if (fullScreenElement()) return false;
  void enterElement(document.documentElement).catch(() => {});
  return true;
}

export function leaveFullScreen(): void {
  if (fullScreenElement() === document.documentElement) void leaveElement(document.documentElement).catch(() => {});
}

/** Runs `fn` when full screen ends, by Esc or by a button, also when it is called off on its way in. */
export function onFullScreenEnd(fn: () => void): () => void {
  onEnd.add(fn);
  return () => void onEnd.delete(fn);
}
