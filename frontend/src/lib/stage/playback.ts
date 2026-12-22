/**
 * Lesson playback on the canvas: plays a video concept's script segments on the stage, so the
 * subtitles, drone cues and layer animations can be checked in time before export. The
 * clock runs on its own; when the lesson's scene has audio, the preview plays that too, and
 * narration moves the segments to where they are spoken (lib/voice/narration.ts).
 */
import type { StageAnimationStyle, StageLayerId, StageLayout } from "@/types/blueprint";
import type { Lesson, ScriptSegment } from "@/types/course";
import { DEFAULT_COURSES } from "@/lib/defaults";

export interface Timeline {
  id: string;
  title: string;
  durationSec: number;
  segments: ScriptSegment[];
}

function timelineOf(id: string, title: string, durationSec: number, segments: ScriptSegment[]): Timeline {
  const sorted = [...segments].sort((a, b) => a.startSec - b.startSec);
  const end = sorted.reduce((m, s) => Math.max(m, s.endSec), 0);
  return { id, title, durationSec: Math.max(durationSec || 0, end), segments: sorted };
}

/** The video concepts of a lesson that have script segments. */
export function lessonTimelines(lesson: Lesson | null | undefined): Timeline[] {
  if (!lesson) return [];
  return lesson.concepts
    .filter((c) => c.videoMeta && c.videoMeta.scriptSegments.length)
    .map((c) => timelineOf(c.id, c.title, c.videoMeta!.durationSec, c.videoMeta!.scriptSegments));
}

/** The sample lesson's timeline, so the preview works before a lesson is picked. */
export function sampleTimeline(): Timeline | null {
  for (const course of DEFAULT_COURSES) {
    for (const lesson of course.lessons) {
      const t = lessonTimelines(lesson)[0];
      if (t) return { ...t, title: `${t.title} (sample lesson)` };
    }
  }
  return null;
}

/** Index of the segment playing at a time, or -1 between segments. */
export function segmentIndexAt(segments: ScriptSegment[], t: number): number {
  return segments.findIndex((s) => t >= s.startSec && t < s.endSec);
}

const ONE_SHOT: StageAnimationStyle[] = ["fade-in", "slide-in", "drone-presents"];

/** The drone's motion for a segment's cue. */
export function droneCueStyle(cue: ScriptSegment["droneCue"]): StageAnimationStyle {
  if (cue === "intro_lens_pulse" || cue === "lens_switch_preview") return "pulse";
  if (cue === "subtle_nod") return "float";
  return "idle";
}

/**
 * Every layer's animation for the segment at `index`. Loops keep running; one-shot styles
 * (fade in, slide in, drone presents) play when the first segment starts and hold after.
 * A "concept_cue" segment plays the drone's box again: the drone presents it, or it fades in.
 */
export function playbackStyles(layout: StageLayout, segments: ScriptSegment[], index: number): Partial<Record<StageLayerId, StageAnimationStyle>> {
  const out: Partial<Record<StageLayerId, StageAnimationStyle>> = {};
  const seg = segments[index];
  const first = index === 0;
  for (const layer of layout.layerOrder) {
    const style = layout.animations[layer] ?? "idle";
    out[layer] = ONE_SHOT.includes(style) && !first ? "none" : style;
  }
  if (seg) {
    const cue = droneCueStyle(seg.droneCue);
    if (cue !== "idle" || !out.drone || out.drone === "none") out.drone = cue;
    if (seg.droneCue === "concept_cue") {
      const box = layout.droneLink ?? "diagram";
      out[box] = layout.animations[box] && ONE_SHOT.includes(layout.animations[box]!) ? layout.animations[box] : layout.droneLink ? "drone-presents" : "fade-in";
    }
  }
  return out;
}

export function formatClock(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, "0")}`;
}
