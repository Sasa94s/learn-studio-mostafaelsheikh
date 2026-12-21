"use client";

import React from "react";
import { MotionStagePreview } from "@/components/motion/MotionStagePreview";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { sceneLayerEffects } from "@/lib/effects/timeline";

/**
 * The canvas stage at the playhead: motion (MotionStagePreview) plus the effects of the timeline
 * clips playing there. Use inside StudioSceneProvider.
 */
export function SceneStagePreview(props: Omit<React.ComponentProps<typeof MotionStagePreview>, "clipEffects">) {
  const { scene, timeMs } = useStudioScene();
  const clipEffects = React.useMemo(() => sceneLayerEffects(scene, timeMs), [scene, timeMs]);
  return <MotionStagePreview {...props} clipEffects={clipEffects} />;
}
