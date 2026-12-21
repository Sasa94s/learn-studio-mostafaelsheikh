/**
 * Audio on the shared lesson timeline (frontend/src/lib/timeline, docs/Timeline.md).
 *
 * The timeline owns where a clip is and its basic level: `startMs`, `durationMs`, `sourceInMs`,
 * `speed`, and the audio payload's `volume` (0 to 2) and fades. This module adds the rest with
 * module augmentation, so the timeline's files stay untouched:
 *
 * - `clip.audio`: volume points, levelling, noise removal, gate, EQ, compressor, pitch;
 * - `track.audioTrack`: role (voice, music, sfx), track gain and solo. Mute is the timeline's
 *   own `track.muted`.
 *
 * `sceneAudioProject` reads a scene into the mixer's model; `withClipAudio` and
 * `withTrackAudio` write edits back. Where both could hold a value, the timeline's field wins.
 */
import type { Clip, Scene, Track } from "@/types/timeline";
import {
  dbToGain,
  defaultTrackSettings,
  emptyProject,
  gainToDb,
  sanitizeClipSettings,
  AUDIO_ROLES,
  type AudioClip,
  type AudioClipSettings,
  type AudioProject,
  type AudioTrackSettings,
} from "./mix";

/** The clip settings the timeline does not already hold. */
export type AudioClipExtras = Omit<AudioClipSettings, "gainDb" | "fadeInS" | "fadeOutS" | "muted">;
/** The track settings the timeline does not already hold. */
export type AudioTrackExtras = Omit<AudioTrackSettings, "muted">;

declare module "@/types/timeline" {
  interface ClipExtensions {
    audio?: AudioClipExtras;
  }
  interface TrackExtensions {
    audioTrack?: AudioTrackExtras;
  }
}

/** The payload's volume holds at most 2 (+6 dB). */
export const MAX_TIMELINE_VOLUME = 2;

function extrasOf(s: AudioClipSettings): AudioClipExtras {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { gainDb, fadeInS, fadeOutS, muted, ...rest } = s;
  return rest;
}

/** The mixer's clip settings for a timeline audio clip. */
export function clipAudioSettings(clip: Clip<"audio">): AudioClipSettings {
  const p = clip.payload;
  return sanitizeClipSettings({
    ...(clip.audio ?? {}),
    gainDb: Math.max(-60, gainToDb(p.volume)),
    fadeInS: p.fadeInMs / 1000,
    fadeOutS: p.fadeOutMs / 1000,
    muted: false,
  });
}

export function trackAudioSettings(track: Track): AudioTrackSettings {
  const x = track.audioTrack;
  const role = x && AUDIO_ROLES.includes(x.role) ? x.role : "voice";
  return { ...defaultTrackSettings(role), ...(x ?? {}), role, muted: track.muted };
}

const isAudioClip = (c: Clip): c is Clip<"audio"> => c.kind === "audio";

/** The scene's audio tracks as a mixer project. Scene-wide settings come from `base`. */
export function sceneAudioProject(scene: Scene, base: Pick<AudioProject, "ducking" | "masterTargetLufs" | "ceilingDbtp"> = emptyProject()): AudioProject {
  return {
    ...emptyProject(),
    ducking: base.ducking,
    masterTargetLufs: base.masterTargetLufs,
    ceilingDbtp: base.ceilingDbtp,
    tracks: scene.tracks
      .filter((t) => t.kind === "audio")
      .map((t) => ({
        id: t.id,
        name: t.name,
        settings: trackAudioSettings(t),
        clips: t.clips.filter(isAudioClip).map(
          (c): AudioClip => ({
            id: c.id,
            media: { ...c.payload.media, name: c.label },
            start: c.startMs / 1000,
            sourceIn: c.sourceInMs / 1000,
            sourceOut: (c.sourceInMs + c.durationMs * (c.freeze ? 0 : c.speed)) / 1000,
            speed: c.speed,
            settings: clipAudioSettings(c),
          })
        ),
      })),
  };
}

/**
 * Writes mixer settings back onto a timeline audio clip. Clip gain above +6 dB does not fit the
 * payload's volume, so the rest goes into the levelling gain.
 */
export function withClipAudio(clip: Clip<"audio">, s: AudioClipSettings): Clip<"audio"> {
  const maxDb = gainToDb(MAX_TIMELINE_VOLUME);
  const over = Math.max(0, s.gainDb - maxDb);
  const extras = extrasOf(sanitizeClipSettings(s));
  return {
    ...clip,
    payload: {
      ...clip.payload,
      volume: Math.min(MAX_TIMELINE_VOLUME, Math.round(dbToGain(Math.min(s.gainDb, maxDb)) * 1000) / 1000),
      fadeInMs: Math.round(s.fadeInS * 1000),
      fadeOutMs: Math.round(s.fadeOutS * 1000),
    },
    audio: { ...extras, levelGainDb: extras.levelGainDb + over },
  };
}

export function withTrackAudio(track: Track, s: AudioTrackSettings): Track {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { muted, ...rest } = s;
  return { ...track, muted: s.muted, audioTrack: rest };
}

/** Applies an edit of one clip's mixer settings to the scene. */
export function updateSceneClipAudio(scene: Scene, clipId: string, fn: (s: AudioClipSettings) => AudioClipSettings): Scene {
  return {
    ...scene,
    tracks: scene.tracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => (c.id === clipId && isAudioClip(c) ? withClipAudio(c, fn(clipAudioSettings(c))) : c)),
    })),
  };
}
