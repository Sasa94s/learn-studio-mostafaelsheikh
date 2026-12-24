"use client";

/**
 * Draws a scene's recorded screen and camera clips on the stage at the playhead, in their layout
 * boxes. Audio clips (recorded mic and system audio included) are played by the audio mixer
 * (components/audio/AudioMixPlayer), with their levels, fades and effects. Files come from the local media
 * store; nothing is fetched from the network. Clips are drawn in track order, under the stage's
 * own layers (which stay in front), and never take pointer events.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Clip, Track } from "@/types/timeline";
import { getMediaStore } from "@/lib/media/localStore";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { recordedClipsAt } from "@/lib/recording/take";

const urlCache = new Map<string, Promise<string | null>>();

function mediaUrl(mediaId: string): Promise<string | null> {
  let p = urlCache.get(mediaId);
  if (!p) {
    p = getMediaStore()
      .getMedia(mediaId)
      .then((got) => (got ? URL.createObjectURL(got.blob) : null))
      .catch(() => null);
    urlCache.set(mediaId, p);
  }
  return p;
}

function useMediaUrl(mediaId: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void mediaUrl(mediaId).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [mediaId]);
  return url;
}

function Synced({ clip, track, sourceMs, playing }: { clip: Clip; track: Track; sourceMs: number; playing: boolean }) {
  const media = (clip.payload as { media: { mediaId: string } }).media;
  const url = useMediaUrl(media.mediaId);
  const ref = useRef<HTMLMediaElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !url) return;
    const want = sourceMs / 1000;
    el.playbackRate = clip.freeze ? 1 : clip.speed;
    if (clip.kind === "audio") el.volume = Math.min(1, (clip.payload as { volume: number }).volume);
    el.muted = clip.kind === "media" || track.muted;
    const run = playing && !clip.freeze;
    // Seek when paused, or when playback drifts from the playhead.
    if (!run || Math.abs(el.currentTime - want) > 0.25) el.currentTime = want;
    if (run && el.paused) void el.play().catch(() => {});
    if (!run && !el.paused) el.pause();
  }, [url, sourceMs, playing, clip, track.muted]);

  if (!url) return null;
  if (clip.kind === "audio") return <audio ref={(el) => void (ref.current = el)} src={url} preload="auto" />;
  const layout = clip.recordingLayout;
  const rect = layout ? layout.rect : { x: 0, y: 0, w: 100, h: 100 };
  if (!rect) return null;
  return (
    <div
      className="absolute overflow-hidden bg-black"
      style={{ left: `${rect.x}%`, top: `${rect.y}%`, width: `${rect.w}%`, height: `${rect.h}%`, borderRadius: layout?.radius ? `${layout.radius}%` : undefined }}
    >
      <video
        ref={(el) => void (ref.current = el)}
        src={url}
        preload="auto"
        playsInline
        className={`h-full w-full ${clip.recordingSource === "camera" ? "object-cover" : "object-contain"}`}
      />
    </div>
  );
}

export function RecordedMediaLayer() {
  const { scene, timeMs, playing } = useStudioScene();
  const active = useMemo(() => (scene ? recordedClipsAt(scene.tracks, timeMs).filter((a) => a.clip.kind !== "audio") : []), [scene, timeMs]);
  if (active.length === 0) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden" aria-hidden>
      {active.map(({ clip, track, sourceMs }) => (
        // One element per recording and track: at a join it jumps to the next part instead of loading again.
        <Synced key={`${track.id}:${(clip.payload as { media: { mediaId: string } }).media.mediaId}`} clip={clip} track={track} sourceMs={sourceMs} playing={playing} />
      ))}
    </div>
  );
}
