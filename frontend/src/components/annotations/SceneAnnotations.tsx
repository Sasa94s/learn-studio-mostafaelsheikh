"use client";

/**
 * The annotations of the scene being edited, connected to the studio's timeline: the stage
 * overlay and the Annotations panel. Both read the scene and playhead from useStudioScene()
 * and save every change through editScene, so it can be undone.
 */
import React, { useState } from "react";
import type { StageAnnotation } from "@/types/annotation";
import type { Scene } from "@/types/timeline";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import {
  addAnnotation,
  applyStageEdit,
  duplicateAnnotation,
  removeAnnotation,
  restackAnnotation,
  sceneAnnotations,
  setAnnotationTiming,
  updateAnnotation,
} from "@/lib/annotations/timeline";
import { AnnotationLayer } from "./AnnotationLayer";
import { AnnotationsPanel } from "./AnnotationsPanel";

type Tokens = React.ComponentProps<typeof AnnotationLayer>["tokens"];

export function StageAnnotations({
  tokens,
  aspect,
  still,
  interactive,
  selectedId,
  onSelect,
}: {
  tokens: Tokens;
  aspect: number;
  still: boolean;
  interactive: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { scene, timeMs, playing, editScene, canEdit } = useStudioScene();
  // The annotation being dragged, drawn from here until the drag ends and is saved.
  const [draft, setDraft] = useState<StageAnnotation | null>(null);
  const list = sceneAnnotations(scene).map((a) => (draft && a.id === draft.id ? draft : a));
  const editable = interactive && canEdit;
  return (
    <AnnotationLayer
      annotations={list}
      timeMs={timeMs}
      tokens={tokens}
      aspect={aspect}
      // Paused, the stage shows each annotation finished so it can be edited; Play shows the fades and sketch motion.
      still={still || !playing}
      interactive={editable}
      selectedId={selectedId}
      onSelect={onSelect}
      onChange={editable ? setDraft : undefined}
      onCommit={(a) => {
        setDraft(null);
        editScene((s) => applyStageEdit(s, a));
      }}
      onDelete={(id) => {
        editScene((s) => removeAnnotation(s, id));
        onSelect(null);
      }}
    />
  );
}

export function SceneAnnotationsPanel({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string | null) => void }) {
  const { lesson, scene, timeMs, setTimeMs, playing, setPlaying, editScene, ensureScene, canEdit } = useStudioScene();
  if (!lesson) return <p className="text-xs text-ink-muted">Pick a lesson in Courses to annotate its video.</p>;
  if (!scene)
    return (
      <div className="space-y-2 text-xs text-ink-muted">
        <p>This lesson has no video scenes yet. Annotations live on a scene&apos;s timeline.</p>
        <button
          type="button"
          disabled={!canEdit}
          onClick={ensureScene}
          className="rounded border border-edge bg-raised px-2 py-1 text-ink hover:border-accent disabled:opacity-40"
        >
          Add the first scene
        </button>
      </div>
    );

  const span = scene.durationMs;
  /** Runs an edit that makes a new annotation and selects it. */
  const create = (fn: (s: Scene) => { scene: Scene; id: string | null }) => {
    let id: string | null = null;
    editScene((s) => {
      const r = fn(s);
      id = r.id;
      return r.scene;
    });
    if (id) onSelect(id);
  };

  return (
    <AnnotationsPanel
      annotations={sceneAnnotations(scene)}
      sceneTitle={scene.title}
      onAdd={(kind) => create((s) => addAnnotation(s, kind, timeMs))}
      onUpdate={(id, patch) => editScene((s) => updateAnnotation(s, id, patch))}
      onTiming={(id, startMs, durationMs) => editScene((s) => setAnnotationTiming(s, id, startMs, durationMs))}
      onRemove={(id) => editScene((s) => removeAnnotation(s, id))}
      onDuplicate={(id) => create((s) => duplicateAnnotation(s, id))}
      onRestack={(id, dir) => editScene((s) => restackAnnotation(s, id, dir))}
      selectedId={selectedId}
      onSelect={onSelect}
      timeMs={timeMs}
      spanMs={span}
      onTime={(ms) => {
        setPlaying(false);
        setTimeMs(ms);
      }}
      playing={playing}
      onPlay={setPlaying}
      canWrite={canEdit}
    />
  );
}
