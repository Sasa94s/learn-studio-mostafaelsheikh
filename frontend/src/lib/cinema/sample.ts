/** A small lesson video with a voice, subtitles, live acting, moods and effects: for tests and for trying the feature. */
import type { LessonVideo, LocalMediaRef, Scene } from "@/types/timeline";
import type { AudioAnalysis } from "@/types/cinema";
import { addClip, createScene, createTrack } from "@/lib/timeline";
import { DEFAULT_ACTING, addVfx, setActing, setMoodAt } from "./timeline";

export const SAMPLE_VOICE: LocalMediaRef = { mediaId: "sample-voice", sha256: "0".repeat(64), durationMs: 6000, mimeType: "audio/wav" };

/** Loudness that rises and falls with syllables, for a sound file that is not read. */
export function sampleAnalysis(ms = 6000): AudioAnalysis {
  const list = Array.from({ length: Math.ceil(ms / 20) }, (_, i) => Math.round(Math.abs(Math.sin(i / 5)) * 1000) / 1000);
  return { hopMs: 20, rms: list, low: list, mid: list, high: list.map((v) => v / 2) };
}

const LINES: { text: string; at: number; ms: number }[] = [
  { text: "لو نفس الـ request اتبعت مرتين", at: 200, ms: 2300 },
  { text: "إزاي نضمن إن المبلغ ما يتخصمش مرتين؟", at: 2700, ms: 2900 },
];

function firstScene(): Scene {
  let s = { ...createScene({ title: "Idempotency", durationMs: 6000 }), id: "scene-1", tracks: [], markers: [] } as Scene;
  const add = (kind: Parameters<typeof createTrack>[0], name: string, clips: unknown[], extra: object = {}) => {
    const track = { ...createTrack(kind, name), id: `track-${name}`, ...extra };
    s = { ...s, tracks: [...s.tracks, track] };
    for (const c of clips) s = addClip(s, track.id, { sourceInMs: 0, speed: 1, ...(c as object) } as never);
  };
  for (const layerId of ["diagram", "presenter", "drone", "captions"]) add("stage-layer", layerId, [{ id: `clip-${layerId}`, kind: "stage-layer", startMs: 0, durationMs: 6000, payload: { layerId } }]);
  add("audio", "voice", [
    {
      id: "clip-voice", kind: "audio", startMs: 0, durationMs: 6000, payload: { media: SAMPLE_VOICE, volume: 1, fadeInMs: 0, fadeOutMs: 0 },
    },
  ]);
  add("caption", "captions-ar", LINES.map((l, i) => ({ id: `cue-${i + 1}`, kind: "caption", startMs: l.at, durationMs: l.ms, payload: { text: l.text, lang: "ar" } })), { captionLook: { presetId: "karaoke" } });
  s = setActing(s, { ...DEFAULT_ACTING, lipSync: "viseme" });
  s = setMoodAt(s, 0, "happy");
  s = setMoodAt(s, 2700, "focused", 0.8);
  for (const [type, at] of [["ken-burns", 0], ["grade", 0], ["lower-third", 500], ["punch-in", 3200], ["confetti", 2500]] as const) s = addVfx(s, type, at).scene;
  return withFixedIds(s);
}

/** New clips get random ids; the sample names them by their place so it is the same every time. */
function withFixedIds(s: Scene): Scene {
  return {
    ...s,
    markers: s.markers.map((m, i) => ({ ...m, id: `marker-${i}` })),
    tracks: s.tracks.map((t, i) => (t.kind === "vfx" || t.kind === "acting" ? { ...t, id: `track-${i}`, clips: t.clips.map((c, k) => ({ ...c, id: `clip-${i}-${k}` })) } : t)),
  };
}

export function sampleVideo(): LessonVideo {
  const first = firstScene();
  const second = { ...first, id: "scene-2", title: "Result", transitionIn: { type: "whip-pan", durationMs: 600, scope: "scene" }, tracks: first.tracks.map((t) => ({ ...t, id: `${t.id}-b`, clips: t.clips.map((c) => ({ ...c, id: `${c.id}-b` })) })) } as Scene;
  return { version: 1, scenes: [first, second] };
}
