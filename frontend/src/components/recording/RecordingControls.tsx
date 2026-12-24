"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Flag, Pause, Play, Square, Undo2 } from "lucide-react";
import type { GoingBack } from "./recordingController";
import { formatDuration, type useRecording } from "./useRecording";

/** The buttons of a running take, the same in the recording bar and the script reader. `keys` names the reader's single keys. */
export function RecordingControls({ rec, keys = false }: { rec: ReturnType<typeof useRecording>; keys?: boolean }) {
  const { controller, phase, goingBack } = rec;
  const hint = (key: string, global: string) => (keys ? key : global);
  const button = "flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent disabled:opacity-40";
  return (
    <>
      <span className={`h-2 w-2 rounded-full bg-danger ${phase === "recording" ? "animate-pulse" : ""}`} aria-hidden />
      <span className="font-semibold">{phase === "paused" ? "Paused" : "Recording"}</span>
      <span className="font-mono" role="timer" title="What will be used so far, without what you said again">
        {formatDuration(rec.elapsed)}
      </span>
      <button
        type="button"
        onClick={() => controller.again()}
        title={`Go back to the start of the last sentence and say it again. The recording does not stop. Press twice to go back one more. (${hint("R", "⌃⌥⌘R")})`}
        className="flex items-center gap-1 rounded bg-accent px-2.5 py-1 font-semibold text-white"
      >
        <Undo2 className="h-3.5 w-3.5" /> Say it again{rec.redone > 0 ? ` (${rec.redone})` : ""}
      </button>
      {phase === "paused" ? (
        <button type="button" aria-label="Resume recording" title={hint("Space", "⌃⌥⌘P")} onClick={() => controller.resume()} className={button}>
          <Play className="h-3.5 w-3.5" /> Resume
        </button>
      ) : (
        <button type="button" aria-label="Pause recording" title={hint("Space", "⌃⌥⌘P")} disabled={!!goingBack} onClick={() => controller.pause()} className={button}>
          <Pause className="h-3.5 w-3.5" /> Pause
        </button>
      )}
      <button type="button" title={`Mark this moment. It becomes a marker on the timeline. (${hint("M", "⌃⌥⌘M")})`} onClick={() => controller.mark()} className={button}>
        <Flag className="h-3.5 w-3.5" /> Mark{rec.marks > 0 ? ` (${rec.marks})` : ""}
      </button>
      <button type="button" aria-label="Stop recording" title={keys ? "Stop and review" : "⌃⌥⌘S"} onClick={() => void controller.stop()} className="flex items-center gap-1 rounded border border-danger px-2 py-1 text-danger">
        <Square className="h-3.5 w-3.5 fill-current" /> Stop
      </button>
      {rec.warning && (
        <span className="flex items-center gap-1 font-semibold text-danger" role="alert">
          <AlertTriangle className="h-3.5 w-3.5" /> {rec.warning}
        </span>
      )}
    </>
  );
}

/** Shown while going back: listen to the words before the mistake, then say the line again. */
export function GoingBackNotice({ goingBack }: { goingBack: GoingBack }) {
  const [left, setLeft] = useState(() => goingBack.readyAt - performance.now());
  useEffect(() => {
    const id = setInterval(() => setLeft(goingBack.readyAt - performance.now()), 100);
    return () => clearInterval(id);
  }, [goingBack]);
  return (
    <div className="pointer-events-none flex max-w-xl items-center gap-3 rounded-xl border border-accent bg-surface px-4 py-2 text-sm text-ink shadow-brand" role="status">
      <span className="w-6 text-center font-mono text-2xl font-bold text-accent">{Math.max(1, Math.ceil(left / 1000))}</span>
      <span className="min-w-0">
        <span className="block font-semibold">{goingBack.hearing ? "Listen, then carry on from there" : "Get ready to say it again"}</span>
        <span className="block truncate text-xs text-ink-muted" dir="auto">
          {goingBack.label ?? "Your last sentence. Press again to go back one more."}
        </span>
      </span>
    </div>
  );
}
