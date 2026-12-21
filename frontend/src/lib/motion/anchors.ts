/** Where each stage layer sits, for drawing motion paths and aiming the drone's delivery. */
import type { BlueprintPreset, StageLayerId } from "@/types/blueprint";
import { findAsset, resolveStageLayout } from "@/lib/stage/layout";

/** A layer's anchor point in percent of the stage (an approximation for drawing guides). */
export function layerAnchor(preset: BlueprintPreset, layer: StageLayerId): { x: number; y: number } {
  const layout = resolveStageLayout(preset);
  const bg = preset.background;
  switch (layer) {
    case "drone":
      return { x: preset.droneDesign.anchorXPercent, y: preset.droneDesign.anchorYPercent };
    case "presenter":
      return { x: preset.primaryChar.subjectCenterXPercent, y: preset.primaryChar.eyeLineYPercent };
    case "diagram":
      return { x: bg.diagramZoneXPercent + bg.diagramZoneWidthPercent / 2, y: layout.diagramTopPercent + 6 };
    case "captions":
      return { x: 50, y: 100 - layout.captionBottomPercent - 4 };
    default: {
      // An imported item: its own centre.
      const a = findAsset(layout, layer);
      return a ? { x: a.xPercent, y: a.yPercent } : { x: 50, y: 50 };
    }
  }
}

/**
 * The drone's drop-off point for "Deliver to the card": just above the diagram card's top-right
 * corner, as an offset from the drone's anchor. The canvas's "drone presents" style aims at the
 * same corner (presentPoint in lib/stage/templates.ts once that lands).
 */
export function deliverTarget(preset: BlueprintPreset): { x: number; y: number } {
  const layout = resolveStageLayout(preset);
  const bg = preset.background;
  const d = preset.droneDesign;
  const x = bg.diagramZoneXPercent + bg.diagramZoneWidthPercent - 2;
  const y = Math.max(bg.topChromeSafePercent + 4, layout.diagramTopPercent - 6);
  return { x: Number((x - d.anchorXPercent).toFixed(2)), y: Number((y - d.anchorYPercent).toFixed(2)) };
}
