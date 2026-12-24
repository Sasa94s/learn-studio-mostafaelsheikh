/**
 * Draws one stage frame at a time t onto a 2D canvas, for video export and the final-picture
 * preview. It is deterministic: the same preset, source, assets and t always draw the same frame,
 * whatever the device's clock or frame rate. A lesson with a timeline is drawn by the cinematic
 * compositor from the project's state at that time; without one, the stage plays the script.
 */
import type { BlueprintPreset, BuiltinLayerId, StageLayerId } from "@/types/blueprint";
import { drawCinemaFrame } from "@/lib/cinema/compositor";
import { STAGE_LAYERS, layerAnimation, resolveStageLayout } from "@/lib/stage/layout";
import { layerMotion, layerPainters, paintChrome, paintVignette, paintWall, stageGeometry, type Paint, type StageAssets, type StageFrameOptions } from "./painters";
import { captionAt, layerClipAt, type ExportSource } from "./source";

export * from "./painters";

/** One-shot animations (fade in, slide in) begin with the caption on screen, or with their clip. */
export function drawStageFrame(
  ctx: CanvasRenderingContext2D,
  preset: BlueprintPreset,
  source: ExportSource,
  assets: StageAssets,
  t: number,
  opts: StageFrameOptions
): void {
  if (source.cinema) return drawCinemaFrame(ctx, preset, source, assets, t, opts);
  const g = stageGeometry(preset, { width: ctx.canvas.width, height: ctx.canvas.height }, opts, assets);
  const paint: Paint = { ctx, preset, g, assets, opts };
  const layout = resolveStageLayout(preset);
  const caption = captionAt(source, t);
  const beatT = caption ? t - caption.startSec : t;
  /** With a layer timeline, the clip playing for the layer; null means the layer is off now. */
  const clipFor = (layer: StageLayerId) => (source.layerClips ? layerClipAt(source, layer, t) : undefined);

  paintWall(paint);
  const draw = layerPainters(paint, {
    caption: caption?.text ?? null,
    act: (seen) => assets.performer?.at(source, t, { ...g.presenter, seen: seen() }) ?? null,
    motion: (layer) => {
      const clip = clipFor(layer);
      const style = clip?.animation ?? layerAnimation(layout, layer);
      // Loops run on the video clock; one-shots (fade in, slide in) start with their clip or beat.
      const localT = style === "idle" || style === "float" || style === "pulse" ? t : clip ? t - clip.startSec : beatT;
      return layerMotion(layer, style, localT, {
        reducedMotion: opts.reducedMotion,
        unit: g.unit,
        hoverAmpPx: preset.droneDesign.idleHoverAmplitudePx,
        hoverPeriodSec: preset.droneDesign.idleHoverPeriodSec,
      });
    },
  });
  for (const layer of g.layerOrder) {
    if (g.hidden.includes(layer) || clipFor(layer) === null) continue;
    // Imported asset layers are drawn from a timeline only.
    if (!(STAGE_LAYERS as StageLayerId[]).includes(layer)) continue;
    draw[layer as BuiltinLayerId]();
  }
  paintVignette(paint);
  paintChrome(paint, source);
}
