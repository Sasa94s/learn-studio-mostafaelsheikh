/**
 * Effects on timeline clips. Adds `effects?: EffectStack` to every clip through the timeline's
 * ClipExtensions (no edit to the timeline module), and gives the helpers that read and write
 * it. A stage-layer clip draws the preset's stack for its layer first, then its own.
 */
import type { StageLayerId } from "@/types/blueprint";
import type { EffectStack, PresetEffects } from "@/types/effects";
import type { Clip, Scene } from "@/types/timeline";
import { clipsAt } from "@/lib/timeline/model";
import { updateClip } from "@/lib/timeline/edit";
import { cleanStack, layerEffects } from "./effects";

declare module "@/types/timeline" {
  interface ClipExtensions {
    /** Visual effects on this clip, applied in order (lib/effects). */
    effects?: EffectStack;
  }
}

function clipLayer(clip: Clip): StageLayerId | undefined {
  return clip.kind === "stage-layer" ? (clip.payload as { layerId: StageLayerId }).layerId : undefined;
}

/** The clip's own effects, cleaned. Background removal only stays on presenter or media clips. */
export function clipEffects(clip: Clip): EffectStack {
  const layer = clipLayer(clip);
  // Recorded media (camera, screen) takes every effect; a stage layer takes its layer's set.
  return cleanStack(clip.effects, layer);
}

/** Sets a clip's effects; an empty stack removes the field. */
export function setClipEffects<C extends Clip>(clip: C, stack: EffectStack): C {
  const effects = cleanStack(stack, clipLayer(clip));
  const next: C = { ...clip, effects };
  if (!effects.length) delete next.effects;
  return next;
}

/** What the stage draws for a clip: the preset's stack for a stage layer, then the clip's own. */
export function effectiveClipEffects(clip: Clip, preset: { effects?: PresetEffects }): EffectStack {
  const layer = clipLayer(clip);
  const base = layer ? layerEffects(preset, layer) : [];
  const own = clipEffects(clip).map((e) => (base.some((b) => b.id === e.id) ? { ...e, id: `clip-${e.id}` } : e));
  return [...base, ...own];
}

/** A stage-layer clip playing at `timeMs` for a layer, if any. */
export function layerClipAt(scene: Scene | null, layer: StageLayerId, timeMs: number): Clip | null {
  if (!scene) return null;
  const hit = clipsAt(scene, timeMs).find(({ clip }) => clipLayer(clip) === layer);
  return hit?.clip ?? null;
}

/** The clip effects of every stage layer at the playhead, for the stage to draw after the preset's. */
export function sceneLayerEffects(scene: Scene | null, timeMs: number): Partial<Record<StageLayerId, EffectStack>> {
  const out: Partial<Record<StageLayerId, EffectStack>> = {};
  if (!scene) return out;
  for (const { clip } of clipsAt(scene, timeMs)) {
    const layer = clipLayer(clip);
    if (!layer) continue;
    const stack = clipEffects(clip);
    if (stack.length) out[layer] = stack.map((e) => ({ ...e, id: `clip-${e.id}` }));
  }
  return out;
}

/** Sets the effects of one clip in a scene, as a scene edit for `editScene` (undoable). */
export function setSceneClipEffects(scene: Scene, clipId: string, stack: EffectStack): Scene {
  return updateClip(scene, clipId, (c) => setClipEffects(c, stack));
}
