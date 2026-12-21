"use client";

/**
 * The caption on screen at the playhead, for the stage's captions layer. The stage draws it
 * pinned to the stage layout's `captionEdge`, right-to-left when `track.direction` is "rtl", and lights
 * `activeWord` when `track.style.highlightWords` is on (dynamic captions).
 */
import { useMemo } from "react";
import type { CaptionCue, CaptionTrack } from "@/types/captions";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { captionTracks } from "@/lib/captions/timeline";
import { activeWordIndex, cueAt } from "@/lib/captions/words";

export interface CurrentCaption {
  track: CaptionTrack;
  cue: CaptionCue;
  /** Index into `cue.words`, or -1. */
  activeWord: number;
}

/** The first visible caption track's cue at the playhead, or null. Pass a track id to pick one. */
export function useCurrentCaption(trackId?: string): CurrentCaption | null {
  const { scene, timeMs } = useStudioScene();
  const tracks = useMemo(
    () => (scene ? captionTracks({ ...scene, tracks: scene.tracks.filter((t) => !t.hidden) }) : []),
    [scene]
  );
  const track = tracks.find((t) => t.id === trackId) ?? tracks[0];
  if (!track) return null;
  const cue = cueAt(track.cues, timeMs / 1000);
  if (!cue) return null;
  return { track, cue, activeWord: track.style.highlightWords ? activeWordIndex(cue, timeMs / 1000) : -1 };
}
