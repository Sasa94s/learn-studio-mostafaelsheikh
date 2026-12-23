"use client";

/** Which caption's takes are open. The timeline, the Captions panel and the Recording panel open them. */
import { useSyncExternalStore } from "react";

import { recordingController } from "./recordingController";

let open: { id: string | null; asked: number } = { id: null, asked: 0 };
const listeners = new Set<() => void>();

/** Opens a caption's takes, or closes them. While a take is recorded its own window comes back instead. */
export function openCaptionTakes(captionId: string | null) {
  const busy = !!captionId && !!open.id && recordingController.getSnapshot().phase !== "idle";
  open = { id: busy ? open.id : captionId, asked: open.asked + 1 };
  for (const l of listeners) l();
}

const NONE = { id: null, asked: 0 };
/** The caption whose takes are open, and how often they were asked for. */
export function useOpenCaption(): { id: string | null; asked: number } {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => open,
    () => NONE
  );
}
