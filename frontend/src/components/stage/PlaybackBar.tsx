"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, SkipBack, Square } from "lucide-react";
import { playbackHeld } from "@/lib/audio/playbackGate";
import { formatClock, segmentIndexAt, type Timeline } from "@/lib/stage/playback";

/** A clock for the lesson preview, driven by animation frames. */
export function useLessonPlayback(timeline: Timeline | null) {
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const last = useRef<number | null>(null);
  const duration = timeline?.durationSec ?? 0;

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      // Not the frame's own time, which can be from before the page was busy mixing the sound.
      const now = performance.now();
      const prev = playbackHeld() ? now : (last.current ?? now);
      last.current = now;
      setTime((t) => {
        const next = t + (now - prev) / 1000;
        if (next >= duration) {
          setPlaying(false);
          return duration;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      last.current = null;
    };
  }, [playing, duration]);

  const play = useCallback(() => {
    setOpen(true);
    setTime((t) => (t >= duration ? 0 : t));
    setPlaying(true);
  }, [duration]);
  const pause = useCallback(() => setPlaying(false), []);
  const stop = useCallback(() => {
    setPlaying(false);
    setTime(0);
    setOpen(false);
  }, []);
  const seek = useCallback((t: number) => setTime(Math.max(0, Math.min(duration, t))), [duration]);
  const index = timeline ? segmentIndexAt(timeline.segments, time) : -1;
  return { open, playing, time, duration, index, play, pause, stop, seek, toggle: playing ? pause : play };
}

export type LessonPlayback = ReturnType<typeof useLessonPlayback>;

interface Props {
  playback: LessonPlayback;
  timelines: Timeline[];
  timeline: Timeline;
  onPickTimeline: (id: string) => void;
}

/** Transport and timeline for the lesson preview: segments as blocks, click one to jump to it. */
export function PlaybackBar({ playback, timelines, timeline, onPickTimeline }: Props) {
  const { playing, time, duration, index } = playback;
  const seg = index >= 0 ? timeline.segments[index] : null;
  const track = useRef<HTMLDivElement>(null);

  const scrub = (e: React.PointerEvent) => {
    const el = track.current;
    if (!el) return;
    const at = (x: number) => {
      const r = el.getBoundingClientRect();
      playback.seek(((x - r.left) / r.width) * duration);
    };
    at(e.clientX);
    const move = (ev: PointerEvent) => at(ev.clientX);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div
      role="region"
      aria-label="Lesson preview"
      className="pointer-events-auto w-[min(760px,100%)] rounded-xl border border-edge bg-surface px-3 py-2 text-[11px] text-ink-muted shadow-brand"
    >
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => playback.seek(0)} aria-label="Back to start" title="Back to start" className="rounded p-1 text-ink hover:bg-raised">
          <SkipBack className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={playback.toggle}
          aria-label={playing ? "Pause preview" : "Play preview"}
          title={playing ? "Pause (K)" : "Play (K)"}
          className="rounded bg-accent p-1.5 text-accent-ink"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
        <button type="button" onClick={playback.stop} aria-label="Stop preview" title="Stop and close" className="rounded p-1 text-ink hover:bg-raised">
          <Square className="h-3.5 w-3.5" />
        </button>
        <span className="font-mono text-ink" aria-live="off">
          {formatClock(time)} / {formatClock(duration)}
        </span>
        {timelines.length > 1 ? (
          <select
            aria-label="Video to preview"
            value={timeline.id}
            onChange={(e) => onPickTimeline(e.target.value)}
            className="max-w-[16rem] rounded border border-edge bg-raised px-1.5 py-0.5 text-ink"
          >
            {timelines.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        ) : (
          <span className="truncate" dir="auto">
            {timeline.title}
          </span>
        )}
        <span className="ms-auto truncate" role="status">
          {seg ? `${seg.shotCode} · ${seg.droneCue.replace(/_/g, " ")} · ${seg.visualNote}` : "Between segments"}
        </span>
      </div>
      <div
        ref={track}
        onPointerDown={scrub}
        role="slider"
        tabIndex={0}
        aria-label="Preview time"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(time)}
        aria-valuetext={formatClock(time)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") playback.seek(time + (e.shiftKey ? 5 : 1));
          if (e.key === "ArrowLeft") playback.seek(time - (e.shiftKey ? 5 : 1));
        }}
        className="relative mt-2 h-7 cursor-pointer rounded bg-ground"
      >
        {timeline.segments.map((s, i) => (
          <button
            key={s.id}
            type="button"
            title={`${s.shotCode}: ${s.spokenText}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              playback.seek(s.startSec);
            }}
            className={`absolute top-1 bottom-1 overflow-hidden rounded border px-1 text-start font-mono text-[10px] ${
              i === index ? "border-accent bg-raised text-ink" : "border-line bg-surface text-ink-muted hover:border-accent"
            }`}
            style={{ left: `${(s.startSec / duration) * 100}%`, width: `${((s.endSec - s.startSec) / duration) * 100}%` }}
          >
            {s.shotCode}
          </button>
        ))}
        <span aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 bg-accent" style={{ left: `${(time / Math.max(duration, 0.001)) * 100}%` }} />
      </div>
    </div>
  );
}
