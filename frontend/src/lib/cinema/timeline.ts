/**
 * Cinematic work on the lesson timeline (docs/Timeline.md), added with module augmentation:
 *
 * - "vfx" clips on "vfx" tracks: one effect each (effects.ts);
 * - "acting" clips on "acting" tracks: the presenter speaks with the voice, blinks and breathes;
 * - "mood" markers: the presenter's expression from there on, for authors and AI scripts;
 * - a caption track's look, one caption's own place, and how a media clip is framed.
 */
import type { Clip, LocalMediaRef, Marker, Scene, Track } from "@/types/timeline";
import { TALK_STYLES } from "./talkStyles";
import type { AudioBand, EffectParams, MediaLook, Mood, PresenterFrame, SubtitleStyle, TalkStyle } from "@/types/cinema";
import type { ScriptSegment } from "@/types/course";
import type { VoiceMotionSettings } from "@/types/voiceMotion";
import { trackAudioSettings } from "@/lib/audio/timelineAudio";
import { cleanVoiceMotion } from "@/lib/voiceMotion/settings";
import { addClip, clipEnd, createTrack, newId, registerClipKind, sanitizeMediaRef, updateClip } from "@/lib/timeline";
import "@/lib/captions/timeline";
import "./labels/timeline";
import { AUDIO_BANDS, cleanVfxParams, vfxDef, type VfxType } from "./effects";

export interface VfxClipPayload {
  type: VfxType;
  params: EffectParams;
  react?: { band: AudioBand; amount: number };
  /** A .cube colour table on this device (grade only). */
  lut?: LocalMediaRef;
}

export interface ActingClipPayload {
  /** auto uses the narration's words when there are any, otherwise the loudness of the voice. */
  lipSync: "auto" | "viseme" | "amplitude";
  /** How the character moves while speaking. Clips saved before there was a choice are natural. */
  style: TalkStyle;
  /** The styles as they were before each got its own hands and face. One switch sets it for the whole lesson. */
  sharedMoves?: true;
  /** Blinks, breathing, small head moves: 0 still, 1 lively. */
  idle: number;
  frame: PresenterFrame;
  groundShadow: boolean;
  /** Where the head, torso, brows and eyes get their movement: the avatar's own settings, or this scene's. Clips saved before there was a choice have none, and move simply. */
  motion?: "avatar" | VoiceMotionSettings;
}

export interface MoodMarkerPayload {
  mood: Mood;
  /** 0 to 1. */
  intensity: number;
}

/** A caption track's look: a preset, with what the author changed. */
export type CaptionLook = Partial<SubtitleStyle> & { presetId: string };

declare module "@/types/timeline" {
  interface ClipPayloads {
    vfx: VfxClipPayload;
    acting: ActingClipPayload;
  }
  interface TrackKinds {
    vfx: true;
    acting: true;
  }
  interface MarkerPayloads {
    mood: MoodMarkerPayload;
  }
  interface TrackExtensions {
    captionLook?: CaptionLook;
  }
  interface ClipExtensions {
    /** Centre of this caption, in percent of the frame. */
    captionPlace?: { x: number; y: number };
    mediaLook?: MediaLook;
  }
}

export const MOODS: { id: Mood; label: string }[] = [
  { id: "neutral", label: "Calm" },
  { id: "happy", label: "Happy" },
  { id: "focused", label: "Focused" },
  { id: "surprised", label: "Surprised" },
  { id: "emphatic", label: "Emphatic" },
];
const FRAMES: PresenterFrame[] = ["none", "circle", "rounded"];
export const DEFAULT_ACTING: ActingClipPayload = { lipSync: "auto", style: "news", idle: 0.6, frame: "none", groundShadow: false, motion: "avatar" };

/** A caption track's look. "Word highlight" in the Captions panel is the karaoke look. */
export const captionLookOf = (track: Track): CaptionLook | undefined => track.captionLook ?? (track.captions?.style.highlightWords ? { presetId: "karaoke" } : undefined);

const unit = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000 : fallback);
const obj = (raw: unknown) => (raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null);

registerClipKind("vfx", {
  trackKinds: ["vfx"],
  sanitizePayload(raw) {
    const o = obj(raw);
    const def = o && typeof o.type === "string" ? vfxDef(o.type) : undefined;
    if (!o || !def) return null;
    const out: VfxClipPayload = { type: def.id, params: cleanVfxParams(def.id, o.params) };
    const react = obj(o.react);
    const amount = unit(react?.amount, 0);
    if (def.reacts && amount > 0 && AUDIO_BANDS.some((b) => b.id === react?.band)) out.react = { band: react!.band as AudioBand, amount };
    const lut = def.id === "grade" ? sanitizeMediaRef(o.lut) : null;
    if (lut) out.lut = lut;
    return out;
  },
});

registerClipKind("acting", {
  trackKinds: ["acting"],
  sanitizePayload(raw) {
    const o = obj(raw);
    if (!o) return null;
    const motion = o.motion === "avatar" ? o.motion : cleanVoiceMotion(o.motion);
    return {
      lipSync: o.lipSync === "viseme" || o.lipSync === "amplitude" ? o.lipSync : "auto",
      style: TALK_STYLES.includes(o.style as TalkStyle) ? (o.style as TalkStyle) : "natural",
      ...(o.sharedMoves === true ? { sharedMoves: true as const } : {}),
      idle: unit(o.idle, DEFAULT_ACTING.idle),
      frame: FRAMES.includes(o.frame as PresenterFrame) ? (o.frame as PresenterFrame) : "none",
      groundShadow: o.groundShadow === true,
      ...(motion ? { motion } : {}),
    };
  },
});

/** Adds a clip on the first unlocked track of its kind with room, or on a new track on top. */
function place(scene: Scene, clip: Clip, kind: "vfx" | "acting", name: string): Scene {
  for (const track of scene.tracks) {
    if (track.kind !== kind) continue;
    const next = addClip(scene, track.id, clip);
    if (next !== scene) return next;
  }
  const track = createTrack(kind, name);
  return addClip({ ...scene, tracks: [...scene.tracks, track] }, track.id, clip);
}

/** Puts an effect at `atMs`. Near the scene's end it starts earlier, so it never makes the scene longer. */
export function addVfx(scene: Scene, type: VfxType, atMs: number, params?: EffectParams): { scene: Scene; clipId: string } {
  const def = vfxDef(type)!;
  const durationMs = Math.min(def.defaultMs, scene.durationMs);
  const clip = {
    id: newId("clip"),
    kind: "vfx",
    label: def.label,
    startMs: Math.max(0, Math.min(Math.round(atMs), scene.durationMs - durationMs)),
    durationMs,
    sourceInMs: 0,
    speed: 1,
    payload: { type, params: cleanVfxParams(type, params) },
  } as Clip<"vfx">;
  return { scene: place(scene, clip, "vfx", "Effects"), clipId: clip.id };
}

export function setVfx(scene: Scene, clipId: string, fn: (p: VfxClipPayload) => VfxClipPayload): Scene {
  return updateClip(scene, clipId, (c) => {
    if (c.kind !== "vfx") return c;
    const next = fn(c.payload);
    return { ...c, payload: { ...next, params: cleanVfxParams(next.type, next.params) } } as Clip;
  });
}

export const vfxClips = (scene: Scene | null): Clip<"vfx">[] =>
  (scene?.tracks ?? []).flatMap((t) => t.clips.filter((c): c is Clip<"vfx"> => c.kind === "vfx")).sort((a, b) => a.startMs - b.startMs);

export const actingClips = (scene: Scene | null): Clip<"acting">[] => (scene?.tracks ?? []).filter((t) => !t.hidden).flatMap((t) => t.clips.filter((c): c is Clip<"acting"> => c.kind === "acting"));

export const actingClip = (scene: Scene | null): Clip<"acting"> | null =>
  (scene?.tracks ?? []).flatMap((t) => t.clips.filter((c): c is Clip<"acting"> => c.kind === "acting"))[0] ?? null;

/** The voices heard while a clip is on, in order of time. */
export const voiceClipsOver = (scene: Scene, clip: Clip): Clip<"audio">[] =>
  scene.tracks
    .filter((t) => t.kind === "audio" && !t.hidden && !t.muted && trackAudioSettings(t).role === "voice")
    .flatMap((t) => t.clips.filter((c): c is Clip<"audio"> => c.kind === "audio" && c.startMs < clipEnd(clip) && clipEnd(c) > clip.startMs))
    .sort((a, b) => a.startMs - b.startMs);

/** Turns live acting on for the whole scene, or off. */
export function setActing(scene: Scene, on: ActingClipPayload | null): Scene {
  const has = actingClip(scene);
  if (has && on) return updateClip(scene, has.id, (c) => ({ ...c, payload: on }) as Clip);
  if (has) return { ...scene, tracks: scene.tracks.filter((t) => t.kind !== "acting") };
  if (!on) return scene;
  const clip = { id: newId("clip"), kind: "acting", label: "Speaks with the voice", startMs: 0, durationMs: scene.durationMs, sourceInMs: 0, speed: 1, payload: on } as Clip<"acting">;
  return place(scene, clip, "acting", "Presenter acting");
}

/** Gives the presenter an acting style, and turns the acting on when it was off. The other choices stay. */
export const setTalkStyle = (scene: Scene, style: TalkStyle, start = DEFAULT_ACTING): Scene => setActing(scene, { ...(actingClip(scene)?.payload ?? start), style });

/** What a scene's acting starts with: the usual choices, and the same moves as the rest of the lesson. */
export function startActing(scenes: Scene[]): ActingClipPayload {
  return scenes.some((s) => actingClip(s)?.payload.sharedMoves) ? { ...DEFAULT_ACTING, sharedMoves: true } : DEFAULT_ACTING;
}

/** Every acting scene's styles move with their own hands and face, or with the gestures they shared before. */
export function setOwnMoves(scenes: Scene[], own: boolean): Scene[] {
  return scenes.map((scene) => {
    const acting = actingClip(scene)?.payload;
    if (!acting) return scene;
    return setActing(scene, { ...acting, sharedMoves: own ? undefined : true });
  });
}

export type MoodMarker = Marker<"mood">;

/** Mood markers in time order, with values in range. */
export function moodMarkers(scene: Scene): MoodMarker[] {
  return scene.markers
    .filter((m): m is MoodMarker => m.kind === "mood" && MOODS.some((x) => x.id === (m.payload as Partial<MoodMarkerPayload>).mood))
    .map((m) => ({ ...m, payload: { mood: m.payload.mood, intensity: unit(m.payload.intensity, 1) } }));
}

/** Sets the presenter's mood from `atMs` on; a mood marker already there is replaced. */
export function setMoodAt(scene: Scene, atMs: number, mood: Mood, intensity = 1): Scene {
  const timeMs = Math.max(0, Math.round(atMs));
  const label = MOODS.find((m) => m.id === mood)!.label;
  const marker = { id: newId("marker"), kind: "mood", timeMs, label, payload: { mood, intensity: unit(intensity, 1) } } as Marker;
  const rest = scene.markers.filter((m) => m.kind !== "mood" || Math.abs(m.timeMs - timeMs) > 40);
  return { ...scene, markers: [...rest, marker].sort((a, b) => a.timeMs - b.timeMs) };
}

export function removeMarker(scene: Scene, id: string): Scene {
  return { ...scene, markers: scene.markers.filter((m) => m.id !== id) };
}

const SCRIPT_MOOD: Record<ScriptSegment["expression"], Mood> = {
  neutral_approachable: "neutral",
  warm_explaining: "happy",
  focused_problem: "focused",
  confident_solution: "emphatic",
};

/** The script's expression of each line as mood markers, in place of the scene's own. */
export function moodsFromScript(scene: Scene, segments: Pick<ScriptSegment, "startSec" | "expression">[]): Scene {
  let next: Scene = { ...scene, markers: scene.markers.filter((m) => m.kind !== "mood") };
  let last: Mood | null = null;
  for (const s of [...segments].sort((a, b) => a.startSec - b.startSec)) {
    const mood = SCRIPT_MOOD[s.expression] ?? "neutral";
    const at = s.startSec * 1000;
    if (mood === last || at >= scene.durationMs) continue;
    next = setMoodAt(next, at, mood, 0.8);
    last = mood;
  }
  return next;
}

/** Whether a scene holds anything only the final picture shows. */
export function sceneIsCinematic(scene: Scene | null): boolean {
  if (!scene) return false;
  if (scene.skit || scene.story || scene.walk) return true;
  return scene.tracks.some((t) => !t.hidden && t.clips.length > 0 && (t.kind === "vfx" || t.kind === "acting" || t.kind === "phrase" || (t.kind === "caption" && !!captionLookOf(t))));
}
