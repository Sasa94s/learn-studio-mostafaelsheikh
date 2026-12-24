"use client";

import React, { useMemo } from "react";
import type { StudioUser } from "@/types/auth";
import type { Lesson } from "@/types/course";
import type { ReviewStore } from "@/lib/review/store";
import { lessonReviewTimeline, spanAt } from "@/lib/review/comments";
import { sceneStarts } from "@/lib/timeline";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { ReviewPanel } from "./ReviewPanel";

interface Props {
  user: StudioUser;
  store: ReviewStore | undefined;
  onApprove?: (lesson: Lesson, note: string) => Promise<void>;
  onRequestChanges?: (lesson: Lesson, note: string) => Promise<void>;
  shareBlocked?: string;
}

/**
 * The review panel on the canvas. It follows the shared scene and playhead (useStudioScene):
 * clicking a comment's time selects its scene and moves the playhead there, and new comments
 * pin to the scene and clip under the playhead. The lesson's unsaved timeline edits count.
 */
export function CanvasReviewPanel({ user, store, onApprove, onRequestChanges, shareBlocked }: Props) {
  const studio = useStudioScene();
  const lesson = useMemo(
    () => (studio.lesson ? { ...studio.lesson, video: studio.video.scenes.length ? studio.video : studio.lesson.video } : null),
    [studio.lesson, studio.video]
  );

  if (!store) return <p className="text-xs text-ink-muted">Review comments need Firebase sign-in or demo mode.</p>;
  if (!lesson) return <p className="text-xs text-ink-muted">Pick a lesson to review.</p>;

  const scenes = studio.video.scenes;
  const index = scenes.findIndex((s) => s.id === studio.scene?.id);
  const starts = sceneStarts(studio.video);
  const playheadMs = scenes.length && index >= 0 ? starts[index] + studio.timeMs : undefined;

  const onSeek = (ms: number) => {
    if (!scenes.length) return;
    const span = spanAt(lessonReviewTimeline(lesson), ms);
    const i = span?.sceneId ? scenes.findIndex((s) => s.id === span.sceneId) : -1;
    if (i < 0) return;
    studio.selectScene(scenes[i].id);
    studio.setTimeMs(ms - starts[i]);
  };

  return (
    <ReviewPanel
      user={user}
      lesson={lesson}
      store={store}
      playheadMs={playheadMs}
      onSeek={onSeek}
      onApprove={onApprove}
      onRequestChanges={onRequestChanges}
      shareBlocked={shareBlocked}
    />
  );
}
