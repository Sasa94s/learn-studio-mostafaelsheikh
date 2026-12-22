"use client";

import React, { useEffect, useRef, useState } from "react";
import { Mic, Pause, Play, X } from "lucide-react";
import { getMediaStore } from "@/lib/media/localStore";
import { cursorAt, type CursorTrack } from "@/lib/recording/cursorTrack";
import { layoutPreset, mirrorRect, type LayoutPresetId, type StageRect } from "@/lib/recording/layouts";
import { loadCursorTrack, type RecordedTake } from "@/lib/recording/take";
import { formatDuration } from "./useRecording";

const box = (r: StageRect): React.CSSProperties => ({ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` });

/**
 * Plays a take from this device with the chosen layout: screen and camera on a 16:9 stage, mic
 * and system audio in sync, and the cursor track drawn as a dot over the screen.
 */
export function TakePreview({ take, layout, mirror, onClose, footer }: { take: RecordedTake; layout: LayoutPresetId; mirror: boolean; onClose: () => void; footer?: React.ReactNode }) {
  const [urls, setUrls] = useState<Partial<Record<string, string>>>({});
  const [cursor, setCursor] = useState<CursorTrack | null>(null);
  const [missing, setMissing] = useState(false);
  const [timeMs, setTimeMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const refs = useRef<Record<string, HTMLMediaElement | null>>({});

  useEffect(() => {
    const store = getMediaStore();
    const made: string[] = [];
    let cancelled = false;
    void (async () => {
      const next: Record<string, string> = {};
      for (const m of take.media) {
        const got = await store.getMedia(m.ref.mediaId);
        if (!got) {
          setMissing(true);
          continue;
        }
        const url = URL.createObjectURL(got.blob);
        made.push(url);
        next[m.kind] = url;
      }
      const track = take.cursor ? await loadCursorTrack(store, take.cursor) : null;
      if (!cancelled) {
        setUrls(next);
        setCursor(track);
      }
    })();
    return () => {
      cancelled = true;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [take]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // The screen (else the camera, else the mic) is the clock; the others follow it.
  const lead = urls.screen ? "screen" : urls.camera ? "camera" : "mic";
  const follow = () => {
    const leadEl = refs.current[lead];
    if (!leadEl) return;
    setTimeMs(leadEl.currentTime * 1000);
    setPlaying(!leadEl.paused);
    for (const [k, el] of Object.entries(refs.current)) {
      if (!el || k === lead) continue;
      if (Math.abs(el.currentTime - leadEl.currentTime) > 0.15) el.currentTime = leadEl.currentTime;
      if (leadEl.paused !== el.paused) void (leadEl.paused ? el.pause() : el.play().catch(() => {}));
    }
  };

  const soundOnly = !take.media.some((m) => m.kind === "screen" || m.kind === "camera");
  const p = layoutPreset(layout);
  const screenRect = mirror ? mirrorRect(p.screen) : p.screen;
  const cameraRect = mirror ? mirrorRect(p.camera) : p.camera;
  const dot = cursor && screenRect ? cursorAt(cursor, timeMs) : null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-6" role="dialog" aria-modal="true" aria-label={`Preview of ${take.name}`} onClick={onClose}>
      <div className="w-full max-w-4xl rounded-xl border border-edge bg-surface p-3 shadow-brand" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-semibold text-ink">{take.name}</span>
          <button type="button" aria-label="Close preview" onClick={onClose} className="rounded p-1 text-ink hover:bg-raised">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className={`relative w-full overflow-hidden rounded-lg bg-black ${soundOnly ? "h-24" : "aspect-video"}`}>
          {soundOnly && <Mic className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 text-white/60" aria-hidden />}
          {urls.screen && screenRect && (
            <div className="absolute" style={box(screenRect)}>
              <video
                ref={(el) => {
                  refs.current.screen = el;
                }}
                src={urls.screen}
                className="h-full w-full object-contain"
                                onTimeUpdate={follow}
                onPlay={follow}
                onPause={follow}
                onSeeked={follow}
              />
              {dot && cursor && (
                <span
                  className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-accent"
                  style={{ left: `${(dot.x / cursor.width) * 100}%`, top: `${(dot.y / cursor.height) * 100}%` }}
                  aria-hidden
                />
              )}
            </div>
          )}
          {urls.camera && cameraRect && (
            <div className="absolute overflow-hidden" style={{ ...box(cameraRect), borderRadius: `${p.cameraRadius}%` }}>
              <video
                ref={(el) => {
                  refs.current.camera = el;
                }}
                src={urls.camera}
                className="h-full w-full object-cover"
                muted
                onTimeUpdate={lead === "camera" ? follow : undefined}
                onPlay={lead === "camera" ? follow : undefined}
                onPause={lead === "camera" ? follow : undefined}
              />
            </div>
          )}
          {urls.mic && (
            <audio
              ref={(el) => {
                refs.current.mic = el;
              }}
              src={urls.mic}
              className="hidden"
              onTimeUpdate={lead === "mic" ? follow : undefined}
              onPlay={lead === "mic" ? follow : undefined}
              onPause={lead === "mic" ? follow : undefined}
            />
          )}
          {urls["system-audio"] && (
            <audio
              ref={(el) => {
                refs.current["system-audio"] = el;
              }}
              src={urls["system-audio"]}
              className="hidden"
            />
          )}
        </div>
        <div className="mt-2 flex items-center gap-2 text-xs">
          <button
            type="button"
            aria-label={playing ? "Pause" : "Play"}
            onClick={() => {
              const el = refs.current[lead];
              if (el) void (el.paused ? el.play().catch(() => {}) : el.pause());
            }}
            className="rounded border border-edge p-1 text-ink hover:border-accent"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <input
            type="range"
            aria-label="Position"
            className="flex-1"
            min={0}
            max={take.durationMs}
            step={10}
            value={Math.min(timeMs, take.durationMs)}
            onChange={(e) => {
              const el = refs.current[lead];
              if (el) el.currentTime = Number(e.target.value) / 1000;
              setTimeMs(Number(e.target.value));
            }}
          />
          <span className="w-24 text-right font-mono text-ink-muted">
            {formatDuration(timeMs)} / {formatDuration(take.durationMs)}
          </span>
        </div>
        {missing && <p className="mt-2 text-xs text-danger">Some files of this take are not on this device any more.</p>}
        {take.warnings.length > 0 && <p className="mt-2 text-xs text-ink-muted">{take.warnings.join(" ")}</p>}
        {footer}
      </div>
    </div>
  );
}
