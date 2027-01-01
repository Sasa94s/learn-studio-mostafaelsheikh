/**
 * The sounds of a page walkthrough: a whoosh between parts, a click, the keys of typing, a chime when
 * a page opens and a pop for a label. They come with the studio, made by scripts/walk/sounds.py from
 * plain maths, so they work offline and are nobody's recording. They are worked out from the steps and
 * put on a track of their own, where each can be turned down, moved aside by the author's own clips or
 * muted; one switch takes them all away.
 */
import type { PageWalk } from "@/types/pageWalk";
import type { Clip, LocalMediaRef, Scene, Track } from "@/types/timeline";
import { clipEnd, createTrack, newId } from "@/lib/timeline";
import "@/lib/audio/timelineAudio";
import type { StepTime } from "./play";
import type { WalkSoundKind } from "./walk";
import list from "./sounds.json";

declare module "@/types/timeline" {
  interface TrackExtensions {
    /** Holds the sounds made from the walkthrough's steps. */
    walkSounds?: true;
  }
  interface ClipExtensions {
    /** The step and the moment in it this sound belongs to. */
    walkSound?: string;
  }
}

export interface WalkSound {
  id: WalkSoundKind;
  label: string;
  arabic: string;
  file: string;
  sha256: string;
  durationMs: number;
}

export const WALK_SOUNDS = list as WalkSound[];
const MIME = "audio/wav";
const byId = new Map(WALK_SOUNDS.map((s) => [s.id, s]));
const mediaIdOf = (s: WalkSound) => `med_${s.sha256.slice(0, 24)}`;
const byMedia = new Map(WALK_SOUNDS.map((s) => [mediaIdOf(s), s]));

export const walkSoundUrl = (s: WalkSound): string => `/walk-sounds/${s.file}`;
export const walkSoundRef = (s: WalkSound): LocalMediaRef => ({ mediaId: mediaIdOf(s), sha256: s.sha256, durationMs: s.durationMs, mimeType: MIME });

/** The sound's file, from the studio itself. Null when the id is not one of these. */
export async function loadWalkSound(mediaId: string): Promise<{ sound: WalkSound; blob: Blob } | null> {
  const sound = byMedia.get(mediaId);
  if (!sound) return null;
  const res = await fetch(walkSoundUrl(sound));
  if (!res.ok) return null;
  return { sound, blob: new Blob([await res.arrayBuffer()], { type: MIME }) };
}

export const WALK_SOUNDS_TRACK = "Page sounds";
/** The end of the typing, where it is shorter than the recording of the keys. */
const FADE_MS = 60;

export interface PlacedSound {
  key: string;
  sound: WalkSound;
  startMs: number;
  durationMs: number;
}

/** Every sound of the walkthrough, in time. Two of a kind never start together. */
export function walkSounds(walk: PageWalk, times: readonly StepTime[]): PlacedSound[] {
  if (!walk.sounds) return [];
  const out: PlacedSound[] = [];
  for (const t of times) {
    t.cues.forEach((c, i) => {
      const sound = byId.get(c.kind);
      if (!sound) return;
      const startMs = Math.round(t.startMs + c.atMs);
      if (out.some((o) => o.sound.id === c.kind && Math.abs(o.startMs - startMs) < 40)) return;
      out.push({ key: `${t.id}:${i}:${c.kind}`, sound, startMs, durationMs: Math.round(Math.min(sound.durationMs, c.durationMs ?? sound.durationMs)) });
    });
  }
  return out;
}

/**
 * Puts the sounds on the scene's Page sounds track, or takes them away. A level set on one stays while
 * its step keeps that sound. What the author put on the track stays too, and so does a locked track.
 */
export function withWalkSounds(scene: Scene, walk: PageWalk, times: readonly StepTime[]): Scene {
  const old = scene.tracks.find((t) => t.walkSounds);
  if (old?.locked) return scene;
  const own = old?.clips.filter((c) => !c.walkSound) ?? [];
  const before = new Map(old?.clips.flatMap((c) => (c.kind === "audio" && c.walkSound ? [[c.walkSound, c as Clip<"audio">] as const] : [])) ?? []);
  const made = walkSounds(walk, times).flatMap((s): Clip[] => {
    const media = walkSoundRef(s.sound);
    const last = before.get(s.key);
    const same = last?.payload.media.mediaId === media.mediaId ? last : null;
    const fadeOutMs = s.durationMs < s.sound.durationMs ? FADE_MS : 0;
    const base: Clip<"audio"> = same ?? ({ id: newId("clip"), kind: "audio", sourceInMs: 0, speed: 1, startMs: 0, durationMs: 0, payload: { media, volume: walk.soundLevel, fadeInMs: 0, fadeOutMs } } as Clip<"audio">);
    // The level of all of them is one setting; a sound the author turned up or down by hand keeps its own.
    const volume = same && last && Math.abs(last.payload.volume - (old?.walkSoundLevel ?? walk.soundLevel)) > 0.005 ? last.payload.volume : walk.soundLevel;
    const clip = { ...base, payload: { ...base.payload, volume, fadeOutMs }, startMs: s.startMs, durationMs: s.durationMs, sourceInMs: 0, speed: 1, label: s.sound.label, walkSound: s.key } as Clip;
    return own.some((c) => c.startMs < clipEnd(clip) && clipEnd(c) > clip.startMs) ? [] : [clip];
  });
  // Clips on a track never overlap: a sound that would start inside the one before it waits for its end.
  const clips: Clip[] = [];
  for (const c of [...own, ...made].sort((a, b) => a.startMs - b.startMs)) {
    const prev = clips[clips.length - 1];
    if (prev && c.startMs < clipEnd(prev)) {
      if (!prev.walkSound) continue;
      clips[clips.length - 1] = { ...prev, durationMs: Math.max(20, c.startMs - prev.startMs) } as Clip;
    }
    clips.push(c);
  }
  const track = (t: Track): Track => ({ ...t, clips, walkSoundLevel: walk.soundLevel }) as Track;
  if (!old) return clips.length ? { ...scene, tracks: [...scene.tracks, track({ ...createTrack("audio", WALK_SOUNDS_TRACK), audioTrack: { role: "sfx", gainDb: 0, solo: false }, walkSounds: true as const } as Track)] } : scene;
  return { ...scene, tracks: clips.length ? scene.tracks.map((t) => (t.id === old.id ? track(old) : t)) : scene.tracks.filter((t) => t.id !== old.id) };
}

declare module "@/types/timeline" {
  interface TrackExtensions {
    /** The level the walkthrough's sounds were placed at, to tell which ones the author changed. */
    walkSoundLevel?: number;
  }
}
