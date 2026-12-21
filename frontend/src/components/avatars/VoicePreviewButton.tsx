"use client";

import React, { useEffect, useState } from "react";
import { Play, Square } from "lucide-react";
import type { VoiceModelVersion } from "@/types/persona";
import { playVoicePreview, stopVoicePreview } from "@/lib/audio/voicePreview";

/**
 * Plays a voice version's preview clip with a pitch restyle, in the browser. Disabled with a
 * reason when there is no voice or no clip yet.
 */
export function VoicePreviewButton({ voice, semitones = 0 }: { voice?: VoiceModelVersion; semitones?: number }) {
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => stopVoicePreview(), []);
  const sample = voice?.previewSample;
  const reason = !voice ? "Pick a voice version first." : !sample ? "Add a preview clip to this voice version in the voice library." : null;
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        disabled={!!reason}
        title={reason ?? (sample?.text ? `Says: ${sample.text}` : undefined)}
        onClick={async () => {
          if (playing) {
            stopVoicePreview();
            setPlaying(false);
            return;
          }
          if (!sample) return;
          setError(null);
          setPlaying(true);
          try {
            await playVoicePreview(sample, semitones);
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          } finally {
            setPlaying(false);
          }
        }}
        className="inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-xs font-semibold text-ink hover:border-accent disabled:opacity-40"
      >
        {playing ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
        {playing ? "Stop" : `Preview${semitones ? ` (${semitones > 0 ? "+" : ""}${semitones} st)` : ""}`}
      </button>
      {reason && <span className="mt-0.5 text-[10px] text-ink-muted">{reason}</span>}
      {error && <span role="alert" className="mt-0.5 text-[10px] text-danger">{error}</span>}
    </span>
  );
}
