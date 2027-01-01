/**
 * A page walkthrough on the timeline. The steps (`scene.walk`) are what the author edits; this places
 * them one after the other: each lasts as long as its movement or its speech, whichever is longer, then
 * its quiet. Every spoken step is a caption clip that remembers its step, and its speech starts with it.
 * The window, the pages and the pointer are not clips: they are worked out from the steps when the
 * picture is drawn (play.ts), so they follow every change by themselves.
 */
import type { PageWalk } from "@/types/pageWalk";
import type { Clip, LessonVideo, Scene, Track } from "@/types/timeline";
import { newCaptionTrack } from "@/lib/captions/track";
import { writeCaptionTrack } from "@/lib/captions/timeline";
import { clipEnd, createScene, newId } from "@/lib/timeline";
import { narrationClips } from "@/lib/voice/narration";
import { walkTimes, type StepTime } from "./play";
import { withWalkSounds } from "./sounds";
import { plainSay } from "./walk";

declare module "@/types/timeline" {
  interface TrackExtensions {
    /** The captions made from the walkthrough's steps. The walkthrough shows the words itself, so the track is not drawn. */
    walkLines?: true;
  }
  interface ClipExtensions {
    /** The walkthrough's step this caption shows. */
    walkStep?: string;
  }
}

/** When every step of the scene plays, with the speech that is on its timeline. */
export function sceneWalkTimes(scene: Scene, walk: PageWalk | undefined = scene.walk): { steps: StepTime[]; durationMs: number } {
  if (!walk) return { steps: [], durationMs: scene.durationMs };
  return walkTimes(walk, new Map(narrationClips(scene).map((c) => [c.narration.segmentId, c.durationMs])));
}

/** Where the spoken steps are in the scene, for the narrator. */
export const walkSpans = (scene: Scene): { id: string; startMs: number; endMs: number }[] => sceneWalkTimes(scene).steps.filter((t) => t.sayTo > t.sayFrom).map((t) => ({ id: t.id, startMs: t.sayFrom, endMs: t.sayTo }));

/**
 * Puts the walkthrough on the timeline, or places it again after a change. What the author added
 * (music, titles) moves with the step it was put on. Locked tracks stay as they are.
 */
export function layoutWalk(scene: Scene, walk: PageWalk): Scene {
  const before = new Map(sceneWalkTimes(scene).steps.map((t) => [t.id, t]));
  const ids = new Set(walk.steps.map((s) => s.id));
  // Speech of a step that is gone leaves with it.
  const kept: Scene = { ...scene, tracks: scene.tracks.map((t) => (t.locked ? t : { ...t, clips: t.clips.filter((c) => !(c.kind === "audio" && c.narration && !ids.has(c.narration.segmentId))) })) };
  const { steps, durationMs } = sceneWalkTimes(kept, walk);
  const timeOf = new Map(steps.map((t) => [t.id, t]));

  // Where a moment of the old timeline is on the new one: as far into the same step as it was.
  const old = [...before.values()].filter((b) => timeOf.has(b.id)).sort((a, b) => a.startMs - b.startMs);
  const moved = (ms: number) => {
    const step = old.filter((b) => b.startMs <= ms).pop();
    return Math.max(0, step ? ms + timeOf.get(step.id)!.startMs - step.startMs : ms);
  };
  const tracks = kept.tracks
    .filter((t) => !t.walkLines)
    .map((t): Track => {
      if (t.locked || t.walkSounds) return t;
      let end = 0;
      const clips = t.clips.flatMap((c): Clip[] => {
        if (c.kind === "audio" && c.narration) {
          const at = timeOf.get(c.narration.segmentId);
          return at ? [{ ...c, startMs: at.sayFrom } as Clip] : [];
        }
        // What covered the whole scene still does.
        if (c.startMs === 0 && clipEnd(c) >= scene.durationMs && (c.kind === "stage-layer" || c.kind === "vfx" || c.kind === "acting")) return [{ ...c, durationMs } as Clip];
        const startMs = Math.max(end, moved(c.startMs));
        end = startMs + c.durationMs;
        return [{ ...c, startMs } as Clip];
      });
      return { ...t, clips: clips.sort((a, b) => a.startMs - b.startMs) };
    });
  const lines = scene.tracks.find((t) => t.walkLines);
  const id = lines?.id ?? newId("captions");
  const cues = walk.steps.flatMap((s) => {
    const at = timeOf.get(s.id);
    const text = plainSay(s.say);
    return at && text ? [{ id: `${id}-${s.id}`, startSec: at.sayFrom / 1000, endSec: Math.max(at.sayTo, at.sayFrom + 1) / 1000, text }] : [];
  });
  const base: Scene = {
    ...kept,
    walk,
    durationMs,
    tracks: lines ? [...tracks, { ...lines, locked: false, clips: [] }] : tracks,
    markers: scene.markers.map((m) => ({ ...m, timeMs: Math.min(durationMs, moved(m.timeMs)) })).sort((a, b) => a.timeMs - b.timeMs),
  };
  const stepOf = new Map(walk.steps.map((s) => [`${id}-${s.id}`, s.id]));
  const speech = new Map(narrationClips(kept).map((c) => [c.narration.segmentId, c]));
  const next = cues.length || lines ? writeCaptionTrack(base, { ...newCaptionTrack({ id, language: "ar-EG", label: "العربية (page walkthrough)", origin: "manual", cues }), ...lines?.captions }) : base;
  const laid: Scene = {
    ...next,
    durationMs: Math.max(durationMs, ...next.tracks.flatMap((t) => t.clips.map(clipEnd))),
    tracks: next.tracks.map((t) =>
      t.id !== id
        ? t
        : {
            ...t,
            walkLines: true as const,
            locked: lines?.locked ?? false,
            clips: t.clips.map((c) => {
              // The words' times come with the speech.
              const words = speech.get(stepOf.get(c.id)!)?.narration.words;
              const payload = words ? { ...(c as Clip<"caption">).payload, words: words.map(({ text, startMs, endMs }, i) => ({ id: `w${i}`, text, startMs, endMs })) } : c.payload;
              return { ...c, payload, walkStep: stepOf.get(c.id) } as Clip;
            }),
          }
    ),
  };
  return withWalkSounds(laid, walk, steps);
}

/** A new scene that plays this walkthrough. The stage's own presenter, drone and board leave the frame to it. */
export function sceneFromWalk(walk: PageWalk, opts: { title: string; presetId?: string }): Scene {
  const scene = createScene(opts);
  return layoutWalk({ ...scene, tracks: scene.tracks.map((t) => (t.name === "captions" ? t : { ...t, hidden: true })) }, walk);
}

/** Changes the walkthrough and places it again. The same walkthrough gives the same scene. */
export function editWalk(scene: Scene, fn: (walk: PageWalk) => PageWalk): Scene {
  if (!scene.walk) return scene;
  const next = fn(scene.walk);
  return next === scene.walk ? scene : layoutWalk(scene, next);
}

/** Whether a walkthrough of the video has somebody presenting it. */
export const presenterWalks = (video: LessonVideo): boolean => video.scenes.some((s) => !!s.walk && s.walk.presenter !== "none");
/** Whether that is the presenter's Cartoon version. */
export const cartoonWalks = (video: LessonVideo): boolean => video.scenes.some((s) => s.walk?.presenter === "cartoon");
