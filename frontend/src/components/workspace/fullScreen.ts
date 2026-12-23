"use client";

/**
 * Full screen for a window of the studio. The whole page goes full screen and the window fills
 * it, so menus, dialogs and the recording bar still show over it; asking for one element alone
 * would hide them. Where the browser refuses, the window still fills the page.
 */

/** Returns whether this call is the one that went full screen, and so the one to leave it. */
export function enterFullScreen(): boolean {
  if (document.fullscreenElement) return false;
  void document.documentElement.requestFullscreen?.().catch(() => {});
  return true;
}

export function leaveFullScreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
}

/** Runs `fn` when the browser leaves full screen, by Esc or by a button. */
export function onFullScreenEnd(fn: () => void): () => void {
  const onChange = () => {
    if (!document.fullscreenElement) fn();
  };
  document.addEventListener("fullscreenchange", onChange);
  return () => document.removeEventListener("fullscreenchange", onChange);
}
