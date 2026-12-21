/**
 * What the stage shows at a moment of a scene. Stage layers with no clip playing at that time
 * are hidden, and a clip's own animation style replaces the preset's. Only the preview uses
 * this; the preset itself and the kit export do not change.
 */
import type { BlueprintPreset, StageLayerId } from "@/types/blueprint";
import type { Clip, Scene } from "@/types/timeline";
import { STAGE_LAYERS, resolveStageLayout } from "@/lib/stage/layout";
import { clipEnd } from "./model";

export function stageLayersAt(scene: Scene, timeMs: number): Map<StageLayerId, Clip<"stage-layer">> {
  const out = new Map<StageLayerId, Clip<"stage-layer">>();
  for (const track of scene.tracks) {
    if (track.hidden || track.kind !== "stage-layer") continue;
    for (const c of track.clips) {
      if (c.kind !== "stage-layer" || timeMs < c.startMs || timeMs >= clipEnd(c)) continue;
      out.set((c as Clip<"stage-layer">).payload.layerId, c as Clip<"stage-layer">);
    }
  }
  return out;
}

export function stagePresetAt(preset: BlueprintPreset, scene: Scene | null, timeMs: number): BlueprintPreset {
  if (!scene) return preset;
  const showing = stageLayersAt(scene, timeMs);
  const layout = resolveStageLayout(preset);
  const hiddenLayers = [...new Set([...layout.hiddenLayers, ...STAGE_LAYERS.filter((l) => !showing.has(l))])];
  const animations = { ...layout.animations };
  for (const [layer, clip] of showing) if (clip.payload.animation) animations[layer] = clip.payload.animation;
  return { ...preset, stageLayout: { ...layout, hiddenLayers, animations } };
}
