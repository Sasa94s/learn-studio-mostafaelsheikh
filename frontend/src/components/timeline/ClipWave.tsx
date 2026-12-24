"use client";

/** The waveform inside a sound clip on the timeline. A file is read once; each clip draws its part of it. */
import React, { memo, useEffect, useRef, useState } from "react";
import type { Clip } from "@/types/timeline";
import { waveformPeaks, type Peaks } from "@/lib/audio/analysis";
import { loadLocalAudio } from "@/lib/audio/localAudio";

const PER_SECOND = 100;
const files = new Map<string, Promise<Peaks | null>>();

function peaksOf(mediaId: string): Promise<Peaks | null> {
  let p = files.get(mediaId);
  if (!p) {
    p = loadLocalAudio({ mediaId })
      .then((m) => (m ? waveformPeaks(m.channels, Math.ceil((m.channels[0].length / m.sampleRate) * PER_SECOND)) : null))
      .catch(() => null);
    files.set(mediaId, p);
    // A file that is not here yet may still arrive.
    void p.then((r) => r ?? files.delete(mediaId));
  }
  return p;
}

/** A wide clip is drawn at this many columns at most and stretched. */
const MAX_COLS = 4000;

export const ClipWave = memo(function ClipWave({ clip, sourceInMs, widthPx }: { clip: Clip<"audio">; sourceInMs: number; widthPx: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [peaks, setPeaks] = useState<Peaks | null>(null);
  const { mediaId } = clip.payload.media;
  useEffect(() => {
    let live = true;
    void peaksOf(mediaId).then((p) => live && setPeaks(p));
    return () => {
      live = false;
    };
  }, [mediaId]);
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g || !peaks) return;
    const w = (cv.width = Math.max(1, Math.min(MAX_COLS, Math.round(widthPx))));
    const h = (cv.height = 32);
    g.fillStyle = getComputedStyle(cv).color;
    const from = (sourceInMs / 1000) * PER_SECOND;
    const span = ((clip.durationMs * clip.speed) / 1000) * PER_SECOND;
    for (let x = 0; x < w; x++) {
      const a = Math.floor(from + (x / w) * span);
      const b = Math.max(a + 1, Math.floor(from + ((x + 1) / w) * span));
      let top = 0;
      for (let i = a; i < b && i < peaks.buckets; i++) top = Math.max(top, peaks.data[i * 2 + 1], -peaks.data[i * 2]);
      const bar = Math.max(1, Math.min(1, top) * h);
      g.fillRect(x, (h - bar) / 2, 1, bar);
    }
  }, [peaks, widthPx, sourceInMs, clip.durationMs, clip.speed]);
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full text-ink-muted opacity-40" />;
});
