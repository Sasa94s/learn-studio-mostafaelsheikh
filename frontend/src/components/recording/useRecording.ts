"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Scene } from "@/types/timeline";
import { createScene, newId } from "@/lib/timeline";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { newCaptionTrackId, writeCaptionTrack } from "@/lib/captions/timeline";
import { newCaptionTrack } from "@/lib/captions/track";
import { DEFAULT_CUE_RULES } from "@/lib/captions/words";
import { getMediaStore } from "@/lib/media/localStore";
import { cuesFromScript, cutScript, loadScriptTrack } from "@/lib/recording/prompter";
import type { TakeRange } from "@/lib/recording/sound";
import { loadKept, placeTake, type PlaceTakeOptions, type RecordedTake } from "@/lib/recording/take";
import { recordingController } from "./recordingController";
import { recordingSettings } from "./recordingSettings";

/** The recording state, the time that will be used so far, and placing takes on the current scene. */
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
    const id = setInterval(() => setElapsed(recordingController.usedMs()), 250);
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

  /** Puts a take on the timeline the way the settings say. `kept` is what the review left in; without it, it is worked out. */
  const addTake = useCallback(
    async (take: RecordedTake, maxCharsPerLine: number, kept?: TakeRange[]) => {
      const { layout, mirror, ownLayout, hidePresenter, captions } = recordingSettings();
      const store = getMediaStore();
      const parts = kept ?? (await loadKept(store, take));
      const track = captions && take.script ? await loadScriptTrack(store, take.script) : null;
      const has = (k: string) => take.media.some((m) => m.kind === k);
      const own = !has("screen");
      const opts: PlaceTakeOptions = own
        ? { kept: parts, layout: ownLayout, keepLayers: true, hidePresenter: has("camera") && hidePresenter }
        : { kept: parts, layout: has("camera") ? layout : "screen-only", mirror };
      return place(take, opts, (s, atMs) =>
        track
          ? writeCaptionTrack(
              s,
              newCaptionTrack({
                id: newCaptionTrackId(),
                language: track.language,
                label: track.language.startsWith("ar") ? "العربية (script)" : "English (script)",
                origin: "manual",
                cues: cuesFromScript(cutScript(track, parts), atMs, { ...DEFAULT_CUE_RULES, maxCharsPerLine }, newId("cue")),
              })
            )
          : s
      );
    },
    [place]
  );

  return { ...snap, elapsed, live, place, addTake, canPlace: canEdit && !!lesson, controller: recordingController };
}

export function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}
