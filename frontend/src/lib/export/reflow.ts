/**
 * The stage in another shape, for an export only: the preset itself never changes. A tall frame is
 * read on a phone, so the text box goes to the top, the presenter stands large in the middle, and
 * the subtitles sit above the buttons that short-video apps draw over the bottom.
 */
import type { BlueprintPreset } from "@/types/blueprint";
import type { TextLayerId } from "@/types/typography";
import type { AspectRatio } from "./presets";

/** A tall frame is 1080 px wide where the stage was drawn for 1920, so its text has to grow. */
const TEXT_GROWTH: Record<TextLayerId, number> = { captions: 1.9, diagram: 1.7, badge: 1.6, lockup: 1.6 };

/** A framed portrait is sized by the frame's width; a cut-out figure by its height, which grew already. */
const PORTRAIT_GROWTH = 1.6;

export function reflowForAspect(preset: BlueprintPreset, aspect: AspectRatio, cutout = true): BlueprintPreset {
  if (preset.primaryChar.aspectRatio === aspect) return preset;
  const sized = { ...preset, primaryChar: { ...preset.primaryChar, aspectRatio: aspect } };
  if (aspect !== "9:16") return sized;
  const layers = Object.keys(TEXT_GROWTH) as TextLayerId[];
  return {
    ...sized,
    primaryChar: { ...sized.primaryChar, subjectCenterXPercent: 50, eyeLineYPercent: 44, focalLengthMm: preset.primaryChar.focalLengthMm * (cutout ? 1 : PORTRAIT_GROWTH) },
    background: { ...preset.background, diagramZoneXPercent: 8, diagramZoneWidthPercent: 84, topChromeSafePercent: 8 },
    droneDesign: { ...preset.droneDesign, anchorXPercent: 82, anchorYPercent: 34, scalePercentOfFrame: Math.min(24, preset.droneDesign.scalePercentOfFrame * 1.8) },
    typography: {
      ...preset.typography,
      ...Object.fromEntries(layers.map((id) => [id, { ...preset.typography?.[id], fontSizeScale: (preset.typography?.[id]?.fontSizeScale ?? 1) * TEXT_GROWTH[id] }])),
    },
    stageLayout: { ...preset.stageLayout, diagramTopPercent: 14, captionEdge: "bottom", captionBottomPercent: 16, captionAlongPercent: 50, captionWidthPercent: 86 } as BlueprintPreset["stageLayout"],
  };
}
