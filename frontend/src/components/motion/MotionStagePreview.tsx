"use client";

import React from "react";
import { StagePreview } from "@/components/blueprint/StagePreview";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { layerClipAt, sampleSceneMotion } from "@/lib/motion/timeline";
import { usePresenterPerformance } from "@/components/avatars/usePresenterPerformance";
import { KIT_AVATARS } from "@/lib/avatars/library";

type Props = React.ComponentProps<typeof StagePreview>;

const ASPECT: Record<string, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };

/**
 * The stage at the shared playhead: keyframes, behaviors, motion paths and zoom-and-pan of the
 * current scene are sampled and drawn on top of the preset. With motion off (Static) the stage
 * shows the still frame, as before.
 */
export function MotionStagePreview(props: Props) {
  const { scene, timeMs } = useStudioScene();
  const aspect = ASPECT[props.preset.primaryChar.aspectRatio] ?? 16 / 9;
  const frame = scene && !props.reducedMotion ? sampleSceneMotion(scene, timeMs, aspect) : null;
  const layer = props.selectedLayer ?? null;
  const path = scene && layer ? layerClipAt(scene, layer, timeMs)?.motion?.path : undefined;
  const onStage = props.previewSource === "human-supervised" ? props.primaryAvatar ?? KIT_AVATARS[0] : props.secondaryAvatar ?? KIT_AVATARS[1];
  const performance = usePresenterPerformance(scene, timeMs, onStage, !!props.reducedMotion);
  return (
    <StagePreview
      {...props}
      motionFrame={frame}
      motionPath={layer && path ? { layer, points: path.points } : null}
      presenterPerformance={performance}
    />
  );
}
