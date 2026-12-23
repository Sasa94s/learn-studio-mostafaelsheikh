/**
 * What a project can give to a post: its video, each scene as a video, a still of each scene, and
 * the pictures and videos that were put on its stage or timeline. Pure.
 */
import type { StageAsset } from "@/types/blueprint";
import type { Course, Lesson } from "@/types/course";
import type { StudioProject } from "@/types/project";
import type { LocalMediaRef } from "@/types/timeline";
import { exportSourceFor, timelineExportSource } from "@/lib/export/source";
import { projectLesson } from "@/lib/project/project";
import { resolveStageLayout } from "@/lib/stage/layout";
import { seedProjectVideo } from "@/lib/stage/scriptScenes";
import { timelineMedia } from "@/lib/stage/projectFile";
import { lessonDuration, sceneStarts } from "@/lib/timeline";

export type OutputSource =
  | { type: "render"; sceneId: string | null }
  | { type: "still"; atSec: number }
  | { type: "asset"; asset: StageAsset }
  | { type: "media"; ref: LocalMediaRef };

export interface ProjectOutput {
  id: string;
  kind: "video" | "image";
  label: string;
  durationSec?: number;
  /** Where to take its small preview from. */
  previewSec?: number;
  source: OutputSource;
}

export interface ProjectOutputs {
  /** The lesson with the timeline these outputs were read from; renders must use this one. */
  lesson: Lesson;
  durationSec: number;
  outputs: ProjectOutput[];
}

/** `voiced` adds the speech the studio made for the project and no edit saved yet. */
export function projectOutputs(project: StudioProject, courses: Course[], voiced: (project: StudioProject, lesson: Lesson) => Lesson = (_, l) => l): ProjectOutputs {
  const own = voiced(project, projectLesson(project, courses));
  // A project that was never edited has its scenes made here, once: their ids are new each time.
  const lesson: Lesson = { ...own, video: seedProjectVideo(project.preset, own) };
  const scenes = lesson.video!.scenes;
  const outputs: ProjectOutput[] = [];
  let durationSec = 0;
  if (scenes.length) {
    const starts = sceneStarts(lesson.video!);
    durationSec = lessonDuration(lesson.video!) / 1000;
    outputs.push({ id: "video", kind: "video", label: "Whole video", durationSec, previewSec: Math.min(1, durationSec / 2), source: { type: "render", sceneId: null } });
    scenes.forEach((scene, i) => {
      const mid = (starts[i] + scene.durationMs / 2) / 1000;
      const name = scene.title || `Scene ${i + 1}`;
      if (scenes.length > 1) outputs.push({ id: `scene-${i}`, kind: "video", label: `Scene: ${name}`, durationSec: scene.durationMs / 1000, previewSec: mid, source: { type: "render", sceneId: scene.id } });
      outputs.push({ id: `still-${i}`, kind: "image", label: `Picture: ${name}`, previewSec: mid, source: { type: "still", atSec: mid } });
    });
  } else {
    outputs.push({ id: "still-0", kind: "image", label: "The stage", previewSec: 0, source: { type: "still", atSec: 0 } });
  }
  for (const asset of resolveStageLayout(project.preset).assets ?? []) outputs.push({ id: `asset-${asset.id}`, kind: asset.kind === "video" ? "video" : "image", label: asset.name, source: { type: "asset", asset } });
  for (const ref of timelineMedia(lesson.video)) {
    const kind = ref.mimeType.startsWith("video/") ? "video" : ref.mimeType.startsWith("image/") ? "image" : null;
    if (kind) outputs.push({ id: `media-${ref.sha256}`, kind, label: kind === "video" ? "Video on the timeline" : "Picture on the timeline", ...(kind === "video" ? { durationSec: ref.durationMs / 1000 } : {}), source: { type: "media", ref } });
  }
  return { lesson, durationSec, outputs };
}

/** What to render for a lesson, or one of its scenes. */
export const renderSource = (lesson: Lesson, sceneId: string | null) =>
  !lesson.video?.scenes.length
    ? // An empty stage: a still of it, without the sample words.
      { ...exportSourceFor({ ...lesson, video: undefined }), captions: [] }
    : timelineExportSource(lesson, sceneId);
