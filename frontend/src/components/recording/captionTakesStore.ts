"use client";

/** Which caption's takes are open. The timeline, the Captions panel and the Recording panel open them. */
import { useSyncExternalStore } from "react";

let open: string | null = null;
const listeners = new Set<() => void>();

export function openCaptionTakes(captionId: string | null) {
  open = captionId;
  for (const l of listeners) l();
}

export function useOpenCaption(): string | null {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => open,
    () => null
  );
}
