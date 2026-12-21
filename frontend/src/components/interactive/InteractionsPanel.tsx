"use client";

import React from "react";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { interactionsFromScene, sceneWithInteractions } from "@/lib/interactive/timeline";
import { InteractionsEditor } from "./InteractionsEditor";

/**
 * The canvas Interactions panel: chapters, quizzes in the video and hotspots of the current
 * scene. New items start at the playhead. Every change is one undoable scene edit.
 */
export function InteractionsPanel() {
  const { scene, timeMs, editScene, ensureScene, canEdit, lesson } = useStudioScene();
  if (!lesson) return <p className="text-xs text-ink-muted">Pick a lesson to add quizzes, chapters and hotspots to its video.</p>;
  if (!scene) {
    return (
      <div className="space-y-2 text-xs text-ink-muted">
        <p>This lesson has no scenes yet.</p>
        {canEdit && (
          <button type="button" onClick={ensureScene} className="rounded-md bg-accent px-3 py-1.5 font-semibold text-accent-ink">
            Add the first scene
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-[11px] text-ink-muted" dir="auto">
        {scene.title}: learners see these in the player and in the SCORM package.
      </p>
      <InteractionsEditor
        value={interactionsFromScene(scene)}
        onChange={(next) => editScene((s) => sceneWithInteractions(s, next))}
        durationSec={scene.durationMs / 1000}
        playheadSec={timeMs / 1000}
        disabled={!canEdit}
      />
    </div>
  );
}
