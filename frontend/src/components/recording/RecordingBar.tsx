"use client";

import React from "react";
import { Pause, Play, Square } from "lucide-react";
import { formatDuration, useRecording } from "./useRecording";

/**
 * Always on screen while a recording runs, even with the Recording panel closed or the
 * interface hidden: keys are only recorded while this bar shows. It is marked data-no-record
 * so pressing its buttons never shows up in the cursor track's keys.
 */
export function RecordingBar() {
  const rec = useRecording();
  if (rec.phase === "idle") return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-14 z-[90] flex justify-center" data-no-record>
      <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-danger bg-surface px-3 py-1 text-xs text-ink shadow-brand" role="status" aria-live="polite">
        {rec.phase === "countdown" ? (
          <>
            <span className="font-semibold">Recording starts in {rec.countdown}</span>
            <button type="button" onClick={() => rec.controller.cancel()} className="rounded px-1.5 text-ink-muted hover:text-ink">
              Cancel
            </button>
          </>
        ) : rec.phase === "saving" ? (
          <span>Saving the take on this device…</span>
        ) : (
          <>
            <span className={`h-2 w-2 rounded-full bg-danger ${rec.phase === "recording" ? "animate-pulse" : ""}`} aria-hidden />
            <span className="font-semibold">{rec.phase === "paused" ? "Paused" : "Recording"}</span>
            <span className="font-mono">{formatDuration(rec.elapsed)}</span>
            {rec.cursorOn && <span className="text-ink-muted">Cursor and keys are recorded</span>}
            {rec.phase === "recording" ? (
              <button type="button" aria-label="Pause recording" onClick={() => rec.controller.pause()} className="rounded p-0.5 hover:bg-raised">
                <Pause className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button type="button" aria-label="Resume recording" onClick={() => rec.controller.resume()} className="rounded p-0.5 hover:bg-raised">
                <Play className="h-3.5 w-3.5" />
              </button>
            )}
            <button type="button" aria-label="Stop recording" onClick={() => void rec.controller.stop()} className="rounded p-0.5 text-danger hover:bg-raised">
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
