"use client";

/**
 * Shows the stage as it is at the playhead of the current scene: layers with no clip there
 * are hidden, and clip animation styles apply. With no scene, the preset is shown as it is.
 */
import React, { useMemo } from "react";
import type { BlueprintPreset } from "@/types/blueprint";
import { stagePresetAt } from "@/lib/timeline/stage";
import { useStudioScene } from "./useStudioScene";

export function SceneStage({ preset, children }: { preset: BlueprintPreset; children: (preset: BlueprintPreset) => React.ReactNode }) {
  const { scene, timeMs } = useStudioScene();
  const shown = useMemo(() => stagePresetAt(preset, scene, timeMs), [preset, scene, timeMs]);
  return <>{children(shown)}</>;
}
