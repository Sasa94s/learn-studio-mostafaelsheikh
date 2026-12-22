"use client";

import { useEffect, useId } from "react";
import { liveController } from "@/components/live/liveController";
import { recordingController } from "@/components/recording/recordingController";

/**
 * Work that belongs to the project on the canvas and would be cut off, or land in the wrong
 * project, if another tab were shown: a recording, a live, a video export, captions being made.
 */
const running = new Map<string, string>();

/** Marks work as running while `label` is set, such as "The video export". */
export function useBusyWork(label: string | null): void {
  const id = useId();
  useEffect(() => {
    if (!label) return;
    running.set(id, label);
    return () => void running.delete(id);
  }, [id, label]);
}

/** What is running on the canvas now, or null when it is free to show another project. */
export function busyWork(): string | null {
  if (recordingController.getSnapshot().phase !== "idle") return "The recording";
  if (liveController.getSnapshot().phase !== "idle") return "The live stream";
  return running.values().next().value ?? null;
}
