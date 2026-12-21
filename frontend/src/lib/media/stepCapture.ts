/**
 * Step capture to video (Camtasia parity, PR N; Snagit's "create video from images"). A series of
 * screenshots becomes a run of image clips, each with a hold time and a transition, plus an
 * optional title at the start. Clips sit back to back (a timeline track never overlaps clips);
 * the transition plays over the start of the incoming clip. lib/media/timelineClips.ts puts the
 * plan on a scene.
 */
import type { MediaItem } from "@/types/media";

export type StepTransition = "none" | "fade" | "slide" | "zoom";

export const STEP_TRANSITIONS: { id: StepTransition; label: string }[] = [
  { id: "fade", label: "Fade" },
  { id: "slide", label: "Slide" },
  { id: "zoom", label: "Zoom" },
  { id: "none", label: "Cut" },
];

export interface StepCaptureOptions {
  /** How long each screenshot holds, in ms (1 to 20 s). */
  holdMs: number;
  transition: StepTransition;
  /** Transition length, in ms; never more than half the hold. */
  transitionMs: number;
  /** A title item id to open the sequence with, if any. */
  titleId?: string;
  titleMs?: number;
  /** Order: as picked, by name (Step 1, Step 2, ...), or by when they were taken. */
  order: "picked" | "name" | "taken";
}

export const DEFAULT_STEP_OPTIONS: StepCaptureOptions = {
  holdMs: 3000,
  transition: "fade",
  transitionMs: 400,
  order: "name",
};

export interface StepClip {
  /** The bin item: an image for steps, a title for the opening card. */
  itemId: string;
  kind: "image" | "title";
  startMs: number;
  durationMs: number;
  /** The transition into this clip; the first clip has none. */
  transitionIn: StepTransition;
  transitionMs: number;
}

export interface StepPlan {
  clips: StepClip[];
  totalMs: number;
  /** Items that were left out (not images). */
  skipped: string[];
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(n) ? n : min));

function ordered(items: MediaItem[], order: StepCaptureOptions["order"]): MediaItem[] {
  if (order === "picked") return items;
  if (order === "taken") return [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return [...items].sort((a, b) => a.name.localeCompare(b.name, ["ar", "en"], { numeric: true, sensitivity: "base" }));
}

/** The clips for a set of screenshots, back to back from 0. */
export function planStepCapture(items: MediaItem[], options: Partial<StepCaptureOptions> = {}): StepPlan {
  const o = { ...DEFAULT_STEP_OPTIONS, ...options };
  const holdMs = Math.round(clamp(o.holdMs, 1000, 20000));
  const transitionMs = o.transition === "none" ? 0 : Math.round(clamp(o.transitionMs, 0, holdMs / 2));
  const images = items.filter((i) => i.kind === "image");
  const skipped = items.filter((i) => i.kind !== "image").map((i) => i.id);
  const clips: StepClip[] = [];
  let at = 0;
  const push = (itemId: string, kind: StepClip["kind"], durationMs: number) => {
    const first = clips.length === 0;
    const start = at;
    clips.push({ itemId, kind, startMs: start, durationMs, transitionIn: first ? "none" : o.transition, transitionMs: first ? 0 : transitionMs });
    at = start + durationMs;
  };
  if (o.titleId) push(o.titleId, "title", Math.round(clamp(o.titleMs ?? 3000, 1000, 20000)));
  for (const img of ordered(images, o.order)) push(img.id, "image", holdMs);
  return { clips, totalMs: at, skipped };
}
