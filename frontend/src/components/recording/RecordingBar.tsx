"use client";

import React, { useEffect, useState } from "react";
import { useBusyWork } from "@/components/project/busyWork";
import { GoingBackNotice, RecordingControls } from "./RecordingControls";
import { TakeReview } from "./TakeReview";
import { useOpenCaption } from "./captionTakesStore";
import { useRecordingSettings } from "./recordingSettings";
import { useRecording } from "./useRecording";

/**
 * Always on screen while a recording runs, even with the Recording panel closed or the
 * interface hidden: keys are only recorded while this bar shows. It is marked data-no-record
 * so pressing its buttons never shows up in the cursor track's keys. When the take ends its review
 * opens from here, and a take that was cut off by a crash is offered back.
 */
export function RecordingBar({ maxCharsPerLine }: { /** The preset's `maxCharsPerCaptionLine`, for captions made from the script. */ maxCharsPerLine: number }) {
  const rec = useRecording();
  const { skipReview } = useRecordingSettings();
  const [later, setLater] = useState(false);
  const { reading, phase, controller, addTake, canPlace } = rec;
  // A caption's take shows in its takes window, also when that is minimized.
  const inTakes = !!useOpenCaption().id;
  const lastTake = rec.lastTake?.caption && inTakes ? null : rec.lastTake;
  // The script reader shows its own takes.
  const review = phase === "idle" && !reading && !(skipReview && canPlace) ? lastTake : null;
  useBusyWork(review ? "The review of a take" : null);

  useEffect(() => {
    if (!lastTake || reading || !skipReview || !canPlace) return;
    controller.clearLastTake();
    void addTake(lastTake, maxCharsPerLine);
  }, [lastTake, reading, skipReview, canPlace, controller, addTake, maxCharsPerLine]);

  if (review)
    return (
      <TakeReview
        take={review}
        maxCharsPerLine={maxCharsPerLine}
        onClose={() => controller.clearLastTake()}
        onAgain={controller.canStartAgain() ? () => void controller.startAgain() : undefined}
      />
    );

  // The script reader has the same controls.
  if (reading) return null;
  const cutOff = phase === "idle" && !later ? rec.unfinished[0] : undefined;
  if (phase === "idle" && !cutOff) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-14 z-[90] flex flex-col items-center gap-2" data-no-record>
      {rec.goingBack && <GoingBackNotice goingBack={rec.goingBack} />}
      <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-full border border-danger bg-surface px-3 py-1 text-xs text-ink shadow-brand" role="status" aria-live={rec.live ? "off" : "polite"}>
        {cutOff ? (
          <>
            <span>A recording from {new Date(cutOff.startedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} was cut off. It is still on this device.</span>
            <button type="button" onClick={() => void controller.recover(cutOff.key)} className="rounded bg-accent px-2 py-0.5 font-semibold text-white">
              Recover it
            </button>
            <button type="button" onClick={() => setLater(true)} title="It stays in the Recording panel" className="rounded px-1.5 text-ink-muted hover:text-ink">
              Later
            </button>
          </>
        ) : phase === "countdown" ? (
          <>
            <span className="font-semibold">Recording starts in {rec.countdown}</span>
            <button type="button" onClick={() => controller.cancel()} className="rounded px-1.5 text-ink-muted hover:text-ink">
              Cancel
            </button>
          </>
        ) : phase === "saving" ? (
          <span>Saving the take on this device…</span>
        ) : (
          <>
            <RecordingControls rec={rec} />
            {rec.cursorOn && <span className="text-ink-muted">Cursor and keys are recorded</span>}
          </>
        )}
      </div>
    </div>
  );
}
