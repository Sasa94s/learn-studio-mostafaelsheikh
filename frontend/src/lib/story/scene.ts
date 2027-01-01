/**
 * A picture story on the timeline. The shots (`scene.story`) are what the author edits; this places
 * them one after the other: each lasts as long as its speech, or as long as it would take to say
 * while there is none yet, then its short pause. Every shot is a caption clip that remembers which
 * shot it is, so what is seen, heard and read stays together. The pictures are not clips: they are
 * worked out from the shots when the picture is drawn (play.ts), so they follow every change.
 */
import type { Story, StoryShot } from "@/types/story";
import type { Clip, LessonVideo, Scene, Track } from "@/types/timeline";
import { newCaptionTrack } from "@/lib/captions/track";
import { writeCaptionTrack } from "@/lib/captions/timeline";
import { estimateMs } from "@/lib/skits/skit";
import { clipEnd, createScene, newId } from "@/lib/timeline";
import { narrationClips, type NarrationLine } from "@/lib/voice/narration";
import { speakableText, speakableWords } from "@/lib/voice/egyptianText";

declare module "@/types/timeline" {
  interface TrackExtensions {
    /** The captions made from the picture story's shots. */
    storyLines?: true;
  }
  interface ClipExtensions {
    /** The picture story's shot this caption shows. */
    storyShot?: string;
  }
}

/** A breath before the first sentence, and a moment after the last. */
export const STORY_LEAD_MS = 300;
const TAIL_MS = 600;

export interface ShotSpan {
  id: string;
  startMs: number;
  /** The end of the speech. */
  endMs: number;
}

const said = (story: Story): StoryShot[] => story.shots.filter((s) => s.text.trim());

/** Where the shots are in the scene: at their speech, else at their caption. */
export function shotSpans(scene: Scene): ShotSpan[] {
  const speech = new Map(narrationClips(scene).map((c) => [c.narration.segmentId, c]));
  const captions = new Map(scene.tracks.filter((t) => t.storyLines).flatMap((t) => t.clips.flatMap((c) => (c.storyShot ? [[c.storyShot, c] as const] : []))));
  return (scene.story?.shots ?? [])
    .flatMap((s) => {
      const c = speech.get(s.id) ?? captions.get(s.id);
      return c ? [{ id: s.id, startMs: c.startMs, endMs: clipEnd(c) }] : [];
    })
    .sort((a, b) => a.startMs - b.startMs);
}

/**
 * Puts the story on the timeline, or places it again after a change. What the author added (music,
 * sounds, titles) moves with the shot it was put on. Locked tracks stay as they are.
 */
export function layoutStory(scene: Scene, story: Story): Scene {
  const before = shotSpans(scene);
  const speech = new Map(narrationClips(scene).map((c) => [c.narration.segmentId, c]));
  let at = STORY_LEAD_MS;
  const spans = new Map<string, ShotSpan>();
  for (const s of said(story)) {
    const durationMs = speech.get(s.id)?.durationMs ?? estimateMs(s, story.pace);
    spans.set(s.id, { id: s.id, startMs: at, endMs: at + durationMs });
    at += durationMs + s.pauseMs;
  }
  const durationMs = at + TAIL_MS;

  // Where a moment of the old timeline is on the new one: as far into the same shot as it was.
  const kept = before.filter((b) => spans.has(b.id));
  const moved = (ms: number) => {
    const shot = kept.filter((b) => b.startMs <= ms).pop();
    return Math.max(0, shot ? ms + spans.get(shot.id)!.startMs - shot.startMs : ms);
  };
  const tracks = scene.tracks
    .filter((t) => !t.storyLines)
    .map((t): Track => {
      if (t.locked) return t;
      let end = 0;
      const clips = t.clips.flatMap((c): Clip[] => {
        if (c.kind === "audio" && c.narration) {
          const span = spans.get(c.narration.segmentId);
          return span ? [{ ...c, startMs: span.startMs } as Clip] : [];
        }
        // What covered the whole scene still does.
        if (c.startMs === 0 && clipEnd(c) >= scene.durationMs && (c.kind === "stage-layer" || c.kind === "vfx" || c.kind === "acting")) return [{ ...c, durationMs } as Clip];
        const startMs = Math.max(end, moved(c.startMs));
        end = startMs + c.durationMs;
        return [{ ...c, startMs } as Clip];
      });
      return { ...t, clips: clips.sort((a, b) => a.startMs - b.startMs) };
    });
  const old = scene.tracks.find((t) => t.storyLines);
  const id = old?.id ?? newId("captions");
  const cues = story.shots.flatMap((s) => {
    const span = spans.get(s.id);
    return span ? [{ id: `${id}-${s.id}`, startSec: span.startMs / 1000, endSec: span.endMs / 1000, text: s.text.trim() }] : [];
  });
  const base: Scene = {
    ...scene,
    story,
    durationMs,
    tracks: old ? [...tracks, { ...old, locked: false, clips: [] }] : tracks,
    markers: scene.markers.map((m) => ({ ...m, timeMs: Math.min(durationMs, moved(m.timeMs)) })).sort((a, b) => a.timeMs - b.timeMs),
  };
  const shotOf = new Map(story.shots.map((s) => [`${id}-${s.id}`, s.id]));
  const arabic = story.shots.some((s) => /[\u0600-\u06FF]/.test(s.text)) || !cues.length;
  const next = writeCaptionTrack(base, { ...newCaptionTrack({ id, language: arabic ? "ar-EG" : "en", label: arabic ? "العربية (picture story)" : "English (picture story)", origin: "manual", cues }), ...old?.captions });
  const places = new Map(old?.clips.map((c) => [c.id, c.captionPlace]) ?? []);
  return {
    ...next,
    durationMs: Math.max(durationMs, ...next.tracks.flatMap((t) => t.clips.map(clipEnd))),
    tracks: next.tracks.map((t) =>
      t.id !== id
        ? t
        : {
            ...t,
            storyLines: true as const,
            locked: old?.locked ?? false,
            // The sentences are on the timeline to be read, searched and saved as a file. The picture shows them only when asked.
            hidden: !story.subtitles,
            captionLook: old ? old.captionLook : { presetId: "karaoke" },
            clips: t.clips.map((c) => {
              const place = places.get(c.id);
              // The words' times come with the speech.
              const words = speech.get(shotOf.get(c.id)!)?.narration.words;
              const payload = words ? { ...(c as Clip<"caption">).payload, words: words.map(({ text, startMs, endMs }, i) => ({ id: `w${i}`, text, startMs, endMs })) } : c.payload;
              return { ...c, payload, storyShot: shotOf.get(c.id), ...(place ? { captionPlace: place } : {}) } as Clip;
            }),
          }
    ),
  };
}

/** A new scene that plays this story. The presenter, the drone and the board leave the picture to it. */
export function sceneFromStory(story: Story, opts: { title: string; presetId?: string }): Scene {
  const scene = createScene(opts);
  return layoutStory({ ...scene, tracks: scene.tracks.map((t) => ({ ...t, hidden: true })) }, story);
}

/** Changes the story and places it again. The same story gives the same scene. */
export function editStory(scene: Scene, fn: (story: Story) => Story): Scene {
  if (!scene.story) return scene;
  const next = fn(scene.story);
  if (next === scene.story) return scene;
  // Speech made at another pace is made again by itself.
  const stale = next.pace !== scene.story.pace;
  const cleared: Scene = stale ? { ...scene, voicedLines: scene.voicedLines?.filter((id) => !next.shots.some((s) => s.id === id)), tracks: scene.tracks.map((t) => (t.locked ? t : { ...t, clips: t.clips.filter((c) => !(c.kind === "audio" && c.narration && next.shots.some((s) => s.id === c.narration!.segmentId))) })) } : scene;
  return layoutStory(cleared, next);
}

/** The story's sentences for the narrator: the lesson's own voice tells all of them, at the story's pace. */
export function storyNarration(story: Story, readings: Scene["readings"]): NarrationLine[] {
  return story.shots
    .map((s, i): NarrationLine => {
      const words = speakableWords(s.text, readings?.[s.id]);
      return { segmentId: s.id, shotCode: `P${String(i + 1).padStart(2, "0")}`, written: s.text.trim(), words, spoken: speakableText(words), ...(story.pace !== 1 ? { pace: story.pace } : {}) };
    })
    .filter((l) => l.spoken);
}

export const hasStory = (video: LessonVideo): boolean => video.scenes.some((s) => !!s.story);
