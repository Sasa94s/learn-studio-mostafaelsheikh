/**
 * What the canvas remembers about a project while another tab is shown: undo and redo, the scene,
 * the playhead, and the zoom. Kept in memory only; the project itself is in the saved session.
 */
import type { Lesson } from "@/types/course";
import type { LessonVideo } from "@/types/timeline";
import type { CanvasView } from "@/lib/workspace/viewport";
import { stableStringify } from "@/lib/lessonContent";
import { normalizeLessonVideo, type History } from "@/lib/timeline";

export interface TimelineMemory {
  lessonId: string | null;
  history: History<LessonVideo>;
  /** The video as last saved in the lesson. What is shown can have more: speech that no edit saved yet. */
  saved?: LessonVideo;
  sceneId: string | null;
  timeMs: number;
}

/** Filled in by the canvas as it is used. */
export interface CanvasMemory {
  timeline?: TimelineMemory;
  view?: CanvasView;
}

const text = (v: LessonVideo) => stableStringify(normalizeLessonVideo(v));

/**
 * The remembered timeline, if it still matches the lesson. The lesson can change while its tab is
 * hidden (in Course & Concepts, or by a review); undo from an older state would then bring the
 * old timeline back over it, so the canvas starts fresh instead.
 */
export function resumeTimeline(memory: TimelineMemory | undefined, lesson: Lesson | null): TimelineMemory | null {
  if (!memory || memory.lessonId !== (lesson?.id ?? null)) return null;
  const { past, present, future } = memory.history;
  const saved = memory.saved ?? present;
  const own = normalizeLessonVideo(lesson?.video);
  // A timeline made from the script is shown without being saved until the first edit.
  if (!own.scenes.length && !past.length && !future.length) return memory;
  return text(own) === text(saved) ? memory : null;
}
