/**
 * An acted scene on the timeline. The script (`scene.skit`) is what the author edits; this places
 * its lines one after the other: each lasts as long as its speech, or as long as it would take to
 * say while there is none yet, then its pause. Every line is a caption clip that remembers which
 * line it is, so what is seen, heard and read stays together. Camera, acting and the card are not
 * clips: they are worked out from the lines when the picture is drawn (acting.ts), so they follow
 * every change by themselves.
 */
import type { Skit } from "@/types/skit";
import type { Clip, LessonVideo, Scene, Track } from "@/types/timeline";
import { newCaptionTrack } from "@/lib/captions/track";
import { writeCaptionTrack } from "@/lib/captions/timeline";
import { clipEnd, createScene, newId } from "@/lib/timeline";
import { openingMs, soundRoomMs, withSkitSounds } from "@/lib/reactions/skitSounds";
import { narrationClips } from "@/lib/voice/narration";
import { deliveryOf, estimateMs } from "./skit";

declare module "@/types/timeline" {
  interface TrackExtensions {
    /** The captions made from the acted scene's lines. */
    skitLines?: true;
  }
  interface ClipExtensions {
    /** The acted scene's line this caption shows. */
    skitLine?: string;
  }
}

/** A breath before the first line, and a moment after the last. */
export const LEAD_MS = 600;
const TAIL_MS = 700;

export interface LineSpan {
  id: string;
  startMs: number;
  endMs: number;
}

/** Where the lines are in the scene: at their caption, for as long as they are said. */
export function lineSpans(scene: Scene): LineSpan[] {
  const speech = new Map(narrationClips(scene).map((c) => [c.narration.segmentId, c]));
  const captions = new Map(scene.tracks.filter((t) => t.skitLines).flatMap((t) => t.clips.flatMap((c) => (c.skitLine ? [[c.skitLine, c] as const] : []))));
  return (scene.skit?.lines ?? [])
    .flatMap((l) => {
      const c = speech.get(l.id) ?? captions.get(l.id);
      return c ? [{ id: l.id, startMs: c.startMs, endMs: clipEnd(c) }] : [];
    })
    .sort((a, b) => a.startMs - b.startMs);
}

/**
 * Puts the acted scene on the timeline, or places it again after a change. What the author added
 * (music, sounds, titles) moves with the line it was put on. Locked tracks stay as they are.
 */
export function layoutSkit(scene: Scene, skit: Skit): Scene {
  const before = lineSpans(scene);
  const speech = new Map(narrationClips(scene).map((c) => [c.narration.segmentId, c]));
  const lines = skit.lines.filter((l) => l.text.trim());
  let at = Math.max(LEAD_MS, openingMs({ ...skit, lines }));
  const spans = new Map<string, LineSpan>();
  for (const [i, l] of lines.entries()) {
    const said = speech.get(l.id);
    const voice = skit.cast.find((m) => m.id === l.who)!.voice;
    const durationMs = said?.durationMs ?? estimateMs(l, deliveryOf(skit, l).pace * voice.pace);
    spans.set(l.id, { id: l.id, startMs: at, endMs: at + durationMs });
    at += durationMs + Math.max(l.pauseMs, soundRoomMs({ ...skit, lines }, i));
  }
  const durationMs = at + TAIL_MS;

  // Where a moment of the old timeline is on the new one: as far into the same line as it was.
  const kept = before.filter((b) => spans.has(b.id));
  const moved = (ms: number) => {
    const line = kept.filter((b) => b.startMs <= ms).pop();
    return Math.max(0, line ? ms + spans.get(line.id)!.startMs - line.startMs : ms);
  };
  const tracks = scene.tracks
    .filter((t) => !t.skitLines)
    .map((t): Track => {
      if (t.locked) return t;
      let end = 0;
      const clips = t.clips.flatMap((c): Clip[] => {
        if (c.kind === "audio" && c.narration) {
          const span = spans.get(c.narration.segmentId);
          return span ? [{ ...c, startMs: span.startMs } as Clip] : [];
        }
        // Made again below, from the lines.
        if (c.skitSound) return [c];
        // What covered the whole scene still does.
        if (c.startMs === 0 && clipEnd(c) >= scene.durationMs && (c.kind === "stage-layer" || c.kind === "vfx" || c.kind === "acting")) return [{ ...c, durationMs } as Clip];
        const startMs = Math.max(end, moved(c.startMs));
        end = startMs + c.durationMs;
        return [{ ...c, startMs } as Clip];
      });
      return { ...t, clips: clips.sort((a, b) => a.startMs - b.startMs) };
    });
  const old = scene.tracks.find((t) => t.skitLines);
  const id = old?.id ?? newId("captions");
  const cues = skit.lines.flatMap((l) => {
    const span = spans.get(l.id);
    return span ? [{ id: `${id}-${l.id}`, startSec: span.startMs / 1000, endSec: span.endMs / 1000, text: l.text.trim() }] : [];
  });
  const base: Scene = {
    ...scene,
    skit,
    durationMs,
    tracks: old ? [...tracks, { ...old, locked: false, clips: [] }] : tracks,
    markers: scene.markers.map((m) => ({ ...m, timeMs: Math.min(durationMs, moved(m.timeMs)) })).sort((a, b) => a.timeMs - b.timeMs),
  };
  const lineOf = new Map(skit.lines.map((l) => [`${id}-${l.id}`, l.id]));
  const next = writeCaptionTrack(base, { ...newCaptionTrack({ id, language: "ar-EG", label: "العربية (acted scene)", origin: "manual", cues }), ...old?.captions });
  const places = new Map(old?.clips.map((c) => [c.id, c.captionPlace]) ?? []);
  const laid: Scene = {
    ...next,
    durationMs: Math.max(durationMs, ...next.tracks.flatMap((t) => t.clips.map(clipEnd))),
    tracks: next.tracks.map((t) =>
      t.id !== id
        ? t
        : {
            ...t,
            skitLines: true as const,
            locked: old?.locked ?? false,
            captionLook: old ? old.captionLook : { presetId: skit.audience === "kids" ? "pop" : "karaoke" },
            clips: t.clips.map((c) => {
              const place = places.get(c.id);
              // The words' times come with the speech.
              const words = speech.get(lineOf.get(c.id)!)?.narration.words;
              const payload = words ? { ...(c as Clip<"caption">).payload, words: words.map(({ text, startMs, endMs }, i) => ({ id: `w${i}`, text, startMs, endMs })) } : c.payload;
              return { ...c, payload, skitLine: lineOf.get(c.id), ...(place ? { captionPlace: place } : {}) } as Clip;
            }),
          }
    ),
  };
  return withSkitSounds(laid, skit, spans, durationMs);
}

/** A new scene that plays this skit. The presenter, the drone and the board leave the stage to the cast. */
export function sceneFromSkit(skit: Skit, opts: { title: string; presetId?: string }): Scene {
  const scene = createScene(opts);
  return layoutSkit({ ...scene, tracks: scene.tracks.map((t) => (t.name === "captions" ? t : { ...t, hidden: true })) }, skit);
}

/** Changes the skit and places it again. The same skit gives the same scene. */
export function editSkit(scene: Scene, fn: (skit: Skit) => Skit): Scene {
  if (!scene.skit) return scene;
  const next = fn(scene.skit);
  return next === scene.skit ? scene : layoutSkit(withoutOldVoices(scene, next), next);
}

const voiceOf = (skit: Skit, lineId: string) => {
  const line = skit.lines.find((l) => l.id === lineId);
  if (!line) return undefined;
  const who = skit.cast.find((m) => m.id === line.who)!;
  return JSON.stringify([who.voice, !who.look, deliveryOf(skit, line)]);
};

/** Takes away speech in a voice its line no longer has, so the studio makes it again by itself. */
function withoutOldVoices(scene: Scene, next: Skit): Scene {
  const changed = new Set(next.lines.filter((l) => voiceOf(scene.skit!, l.id) !== undefined && voiceOf(scene.skit!, l.id) !== voiceOf(next, l.id)).map((l) => l.id));
  if (!changed.size) return scene;
  return {
    ...scene,
    voicedLines: scene.voicedLines?.filter((id) => !changed.has(id)),
    tracks: scene.tracks.map((t) => (t.locked ? t : { ...t, clips: t.clips.filter((c) => !(c.kind === "audio" && c.narration && changed.has(c.narration.segmentId))) })),
  };
}

export const hasSkit = (video: LessonVideo): boolean => video.scenes.some((s) => !!s.skit);
/** Whether the presenter on the stage has a part in one of the scenes, or presents a page walkthrough. */
export const presenterActs = (video: LessonVideo): boolean => video.scenes.some((s) => s.skit?.cast.some((m) => !m.look) || (!!s.walk && s.walk.presenter !== "none"));

/** Whether one of those is played by the presenter's Cartoon version. */
export const cartoonActs = (video: LessonVideo): boolean => video.scenes.some((s) => s.skit?.cast.some((m) => !m.look && !m.asOnStage) || s.walk?.presenter === "cartoon");
