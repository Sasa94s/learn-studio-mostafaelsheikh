"use client";

import React, { useState } from "react";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { requestMotionCapture } from "@/lib/avatars/captureRequest";
import { LAYOUT_PRESETS, type LayoutPresetId } from "@/lib/recording/layouts";
import type { RecordedTake } from "@/lib/recording/take";
import { TakePreview } from "./TakePreview";
import { changeRecordingSettings, useRecordingSettings } from "./recordingSettings";
import { useRecording } from "./useRecording";

const field = "rounded border border-edge bg-ground px-2 py-1 text-ink";
const button = "flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent disabled:opacity-40";

/** What to do with a take: watch it, choose what stays in, then use it, record it again, keep it or delete it. */
export function TakeReview({ take, maxCharsPerLine, onAgain, onClose }: { take: RecordedTake; /** The preset's `maxCharsPerCaptionLine`. */ maxCharsPerLine: number; onAgain?: () => void; onClose: () => void }) {
  const rec = useRecording();
  const { layout, mirror, ownLayout, hidePresenter, captions } = useRecordingSettings();
  const [placing, setPlacing] = useState(false);
  const has = (k: string) => take.media.some((m) => m.kind === k);
  const own = !has("screen");

  return (
    <TakePreview
      key={take.id}
      take={take}
      layout={own ? "camera-only" : has("camera") ? layout : "screen-only"}
      mirror={mirror && !own}
      onClose={onClose}
      footer={(edited, kept) => (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-xs text-ink">
          {has("camera") && (
            <label className="flex items-center gap-1.5">
              On the stage
              <select
                className={field}
                value={own ? ownLayout : layout}
                onChange={(e) => {
                  const next = e.target.value as LayoutPresetId;
                  changeRecordingSettings(own ? { ownLayout: next, hidePresenter: next === "camera-only" } : { layout: next });
                }}
              >
                {own ? (
                  <>
                    <option value="camera-only">Fill the stage</option>
                    <option value="screen-focused">Small, in a corner</option>
                  </>
                ) : (
                  LAYOUT_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))
                )}
              </select>
            </label>
          )}
          {has("camera") && own && (
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={hidePresenter} onChange={(e) => changeRecordingSettings({ hidePresenter: e.target.checked })} /> Hide the avatar while I am on screen
            </label>
          )}
          {take.script && (
            <label className="flex items-center gap-1.5" title="Line times come from the scrolling, so check them in the Captions panel">
              <input type="checkbox" checked={captions} onChange={(e) => changeRecordingSettings({ captions: e.target.checked })} /> Add captions from the script (estimated times)
            </label>
          )}
          <div className="ms-auto flex flex-wrap gap-2">
            {has("camera") && (
              <button type="button" className={button} onClick={() => requestMotionCapture(take.id)}>
                Make animation script
              </button>
            )}
            <button
              type="button"
              className="flex items-center gap-1 rounded border border-edge px-2 py-1 text-danger hover:border-danger"
              onClick={() => {
                if (!window.confirm(`Delete "${take.name}" from this device? Clips that use it will have no media.`)) return;
                void rec.controller.deleteTake(take.id);
                onClose();
              }}
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
            {onAgain && (
              <button type="button" className={button} title="This take stays under Takes on this device" onClick={onAgain}>
                <RotateCcw className="h-3.5 w-3.5" /> Record again
              </button>
            )}
            <button type="button" className={button} title="The take stays under Takes on this device" onClick={onClose}>
              Keep for later
            </button>
            <button
              type="button"
              disabled={!rec.canPlace || placing || kept.length === 0}
              title={rec.canPlace ? "Add to the timeline at the playhead" : "Pick a lesson you can edit first"}
              onClick={() => {
                setPlacing(true);
                void rec.addTake(edited, maxCharsPerLine, kept).then((done) => (done ? onClose() : setPlacing(false)));
              }}
              className="flex items-center gap-1 rounded bg-accent px-3 py-1 font-semibold text-white disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" /> Add to the timeline
            </button>
          </div>
        </div>
      )}
    />
  );
}
