"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Scene } from "@/types/timeline";
import { createScene } from "@/lib/timeline";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { placeTake, type PlaceTakeOptions, type RecordedTake } from "@/lib/recording/take";
import { recordingController } from "./recordingController";

/** The recording state, the elapsed time, and placing takes on the current scene. */
export function useRecording() {
  const snap = useSyncExternalStore(recordingController.subscribe, recordingController.getSnapshot, recordingController.getServerSnapshot);
  const studio = useStudioScene();
  const [elapsed, setElapsed] = useState(0);
  const live = snap.phase === "recording" || snap.phase === "paused";

  useEffect(() => {
    if (!live) {
      setElapsed(0);
      return;
    }
    const id = setInterval(() => setElapsed(recordingController.elapsed()), 250);
    return () => clearInterval(id);
  }, [live]);

  const { canEdit, scene, video, lesson, editScene, setVideo, timeMs } = studio;

  /** Puts a take on the current scene at the playhead (or on a new first scene). `extra` edits the scene in the same undo step. */
  const place = useCallback(
    (take: RecordedTake, opts: PlaceTakeOptions = {}, extra: (scene: Scene, atMs: number) => Scene = (s) => s) => {
      if (!canEdit || !lesson) return false;
      const at = { atMs: timeMs, ...opts };
      if (scene) editScene((s) => extra(placeTake(s, take, at), at.atMs));
      else setVideo({ ...video, scenes: [extra(placeTake(createScene({ title: "Scene 1", presetId: lesson.presetId }), take, { ...at, atMs: 0 }), 0)] });
      return true;
    },
    [canEdit, lesson, scene, video, editScene, setVideo, timeMs]
  );

  return { ...snap, elapsed, live, place, canPlace: canEdit && !!lesson, controller: recordingController };
}

export function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}
