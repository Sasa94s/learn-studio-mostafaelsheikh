/**
 * Audio editing model (Camtasia parity, group J). An audio project is a set of tracks; each track
 * holds clips that point at a local media file by id and SHA-256, trimmed and placed in time.
 *
 * The media itself never leaves the user's device (see docs/Audio-Editing.md#where-the-audio-lives):
 * this model only holds the settings. On the shared lesson timeline the same settings ride on
 * audio clips and tracks (see timelineAudio.ts).
 *
 * Editing audio never changes where the narration came from: script, audio, captions and lip
 * sync stay separate, and AI narration keeps its `مولّد بالذكاء الاصطناعي` source after any edit.
 */
import type { LocalMediaRef } from "@/types/timeline";


/** What a track carries. Ducking lowers `music` (and `sfx` when asked) under `voice`. */
export type AudioRole = "voice" | "music" | "sfx" | "other";
export const AUDIO_ROLES: AudioRole[] = ["voice", "music", "sfx", "other"];

/** One volume point on a clip: `t` in seconds from the clip's start on the timeline. */
export interface VolumePoint {
  t: number;
  gainDb: number;
}

export type FadeCurve = "linear" | "equal-power";

export interface EqSettings {
  /** Low shelf at 120 Hz. */
  lowDb: number;
  /** Peaking band; 2.5 kHz by default, where speech is clearest. */
  midDb: number;
  midHz: number;
  /** High shelf at 8 kHz. */
  highDb: number;
  /** High-pass filter cutoff in Hz, 0 for off. Takes out rumble under a voice. */
  highPassHz: number;
}

export interface CompressorSettings {
  enabled: boolean;
  thresholdDb: number;
  ratio: number;
  attackMs: number;
  releaseMs: number;
  makeupDb: number;
}

export interface GateSettings {
  enabled: boolean;
  /** Below this level the gate closes. */
  thresholdDb: number;
  /** How far a closed gate lowers the sound. */
  reductionDb: number;
  attackMs: number;
  holdMs: number;
  releaseMs: number;
}

export interface AudioClipSettings {
  /** Clip gain in dB, applied before the track gain (the timeline's `payload.volume`). */
  gainDb: number;
  /** Gain from levelling, kept apart from the clip gain so levelling again replaces it. */
  levelGainDb: number;
  muted: boolean;
  fadeInS: number;
  fadeOutS: number;
  fadeCurve: FadeCurve;
  /** Volume points, sorted by `t`. Empty means a flat line at 0 dB. */
  volume: VolumePoint[];
  /** RNNoise background-noise removal, run in the browser. */
  denoise: boolean;
  gate: GateSettings;
  eq: EqSettings;
  compressor: CompressorSettings;
  /** Pitch change in semitones, kept within ±PITCH_LIMIT. A restyle, never a different voice. */
  pitchSemitones: number;
  /** Loudness target in LUFS when the clip was levelled; null when it was not. */
  levelTargetLufs: number | null;
}

export interface AudioTrackSettings {
  role: AudioRole;
  gainDb: number;
  muted: boolean;
  solo: boolean;
}

export interface DuckingSettings {
  enabled: boolean;
  /** How far music drops while someone speaks. */
  amountDb: number;
  attackMs: number;
  releaseMs: number;
  /** How long a pause between words keeps the music down. */
  holdMs: number;
  /** Duck sound effects as well as music. */
  includeSfx: boolean;
}

/** A local media file (the timeline's `LocalMediaRef`) plus the name shown in the editor. */
export type MediaRef = LocalMediaRef & { name?: string };

export interface AudioClip {
  id: string;
  media: MediaRef;
  /** Where the clip starts on the timeline, in seconds. */
  start: number;
  /** Trim: the part of the media that plays, in seconds of the media. */
  sourceIn: number;
  sourceOut: number;
  /** Playback speed; the pitch is kept. Timeline length is (sourceOut − sourceIn) / speed. */
  speed?: number;
  settings: AudioClipSettings;
}

export interface AudioTrack {
  id: string;
  name: string;
  settings: AudioTrackSettings;
  clips: AudioClip[];
}

export interface AudioProject {
  schema: "learn-studio.audio.v1";
  tracks: AudioTrack[];
  ducking: DuckingSettings;
  /** Loudness target for the whole mix, in LUFS. */
  masterTargetLufs: number;
  /** Highest peak allowed in the mix, in dBTP. */
  ceilingDbtp: number;
}

export const PITCH_LIMIT = 6;
/** Online learning and podcast loudness. Broadcast (EBU R128) is −23. */
export const DEFAULT_TARGET_LUFS = -16;
export const DEFAULT_CEILING_DBTP = -1;
export const MAX_FADE_S = 30;

export function defaultClipSettings(): AudioClipSettings {
  return {
    gainDb: 0,
    levelGainDb: 0,
    muted: false,
    fadeInS: 0,
    fadeOutS: 0,
    fadeCurve: "equal-power",
    volume: [],
    denoise: false,
    gate: { enabled: false, thresholdDb: -45, reductionDb: -30, attackMs: 5, holdMs: 120, releaseMs: 150 },
    eq: { lowDb: 0, midDb: 0, midHz: 2500, highDb: 0, highPassHz: 0 },
    compressor: { enabled: false, thresholdDb: -20, ratio: 3, attackMs: 10, releaseMs: 120, makeupDb: 0 },
    pitchSemitones: 0,
    levelTargetLufs: null,
  };
}

/** A starting point for narration: rumble filter, a little presence, gentle compression. */
export function voiceClarityPreset(base: AudioClipSettings): AudioClipSettings {
  return {
    ...base,
    eq: { lowDb: -2, midDb: 2, midHz: 3000, highDb: 1, highPassHz: 80 },
    compressor: { enabled: true, thresholdDb: -22, ratio: 3, attackMs: 8, releaseMs: 120, makeupDb: 2 },
    gate: { ...base.gate, enabled: true },
  };
}

export function defaultTrackSettings(role: AudioRole = "voice"): AudioTrackSettings {
  return { role, gainDb: role === "music" ? -12 : 0, muted: false, solo: false };
}

export function defaultDucking(): DuckingSettings {
  return { enabled: true, amountDb: -12, attackMs: 80, releaseMs: 400, holdMs: 300, includeSfx: false };
}

export function emptyProject(): AudioProject {
  return {
    schema: "learn-studio.audio.v1",
    tracks: [],
    ducking: defaultDucking(),
    masterTargetLufs: DEFAULT_TARGET_LUFS,
    ceilingDbtp: DEFAULT_CEILING_DBTP,
  };
}

export const dbToGain = (db: number) => (db <= -120 ? 0 : Math.pow(10, db / 20));
export const gainToDb = (g: number) => (g <= 1e-6 ? -120 : 20 * Math.log10(g));

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Length of a clip on the timeline. */
export function clipDuration(clip: AudioClip): number {
  return Math.max(0, clip.sourceOut - clip.sourceIn) / (clip.speed ?? 1);
}

export function clipEnd(clip: AudioClip): number {
  return clip.start + clipDuration(clip);
}

export function projectDuration(project: AudioProject): number {
  let end = 0;
  for (const t of project.tracks) for (const c of t.clips) end = Math.max(end, clipEnd(c));
  return end;
}

/** Fade shape at `x` in [0, 1]: 0 is silent, 1 is full. */
export function fadeShape(x: number, curve: FadeCurve): number {
  const v = clamp(x, 0, 1);
  return curve === "equal-power" ? Math.sin((v * Math.PI) / 2) : v;
}

/** Volume-point gain in dB at `t` seconds into the clip; linear between points, flat outside. */
export function volumeDbAt(points: VolumePoint[], t: number): number {
  if (points.length === 0) return 0;
  if (t <= points[0].t) return points[0].gainDb;
  const last = points[points.length - 1];
  if (t >= last.t) return last.gainDb;
  for (let i = 1; i < points.length; i++) {
    const b = points[i];
    if (t <= b.t) {
      const a = points[i - 1];
      const f = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
      return a.gainDb + (b.gainDb - a.gainDb) * f;
    }
  }
  return last.gainDb;
}

/**
 * The clip's linear gain at `t` seconds into the clip: clip gain, volume points and fades.
 * (Track gain, mute, solo and ducking are applied by the mixer.)
 */
export function clipGainAt(settings: AudioClipSettings, duration: number, t: number): number {
  if (settings.muted || t < 0 || t > duration) return 0;
  let g = dbToGain(settings.gainDb + settings.levelGainDb + volumeDbAt(settings.volume, t));
  const fi = Math.min(settings.fadeInS, duration);
  const fo = Math.min(settings.fadeOutS, duration);
  if (fi > 0 && t < fi) g *= fadeShape(t / fi, settings.fadeCurve);
  if (fo > 0 && t > duration - fo) g *= fadeShape((duration - t) / fo, settings.fadeCurve);
  return g;
}

/** Adds or moves a volume point, keeping the list sorted and one point per time. */
export function setVolumePoint(points: VolumePoint[], point: VolumePoint): VolumePoint[] {
  const p = { t: Math.max(0, point.t), gainDb: clamp(point.gainDb, -60, 12) };
  return [...points.filter((q) => Math.abs(q.t - p.t) > 1e-3), p].sort((a, b) => a.t - b.t);
}

export function removeVolumePoint(points: VolumePoint[], t: number): VolumePoint[] {
  return points.filter((q) => Math.abs(q.t - t) > 1e-3);
}

/** Which tracks are heard: solo wins over everything else; a muted track is never heard. */
export function audibleTrackIds(project: AudioProject): Set<string> {
  const soloed = project.tracks.filter((t) => t.settings.solo && !t.settings.muted);
  const pool = soloed.length ? soloed : project.tracks.filter((t) => !t.settings.muted);
  return new Set(pool.map((t) => t.id));
}

/** Keeps settings within safe bounds. Used on load, so a hand-edited file cannot break the mixer. */
export function sanitizeClipSettings(s: Partial<AudioClipSettings> | undefined): AudioClipSettings {
  const d = defaultClipSettings();
  const v = { ...d, ...(s ?? {}) };
  return {
    gainDb: clamp(Number(v.gainDb) || 0, -60, 24),
    levelGainDb: clamp(Number(v.levelGainDb) || 0, -40, 40),
    muted: !!v.muted,
    fadeInS: clamp(Number(v.fadeInS) || 0, 0, MAX_FADE_S),
    fadeOutS: clamp(Number(v.fadeOutS) || 0, 0, MAX_FADE_S),
    fadeCurve: v.fadeCurve === "linear" ? "linear" : "equal-power",
    volume: (Array.isArray(v.volume) ? v.volume : [])
      .filter((p) => Number.isFinite(p?.t) && Number.isFinite(p?.gainDb))
      .reduce<VolumePoint[]>((acc, p) => setVolumePoint(acc, p), []),
    denoise: !!v.denoise,
    gate: { ...d.gate, ...(v.gate ?? {}), enabled: !!v.gate?.enabled },
    eq: {
      lowDb: clamp(Number(v.eq?.lowDb) || 0, -18, 18),
      midDb: clamp(Number(v.eq?.midDb) || 0, -18, 18),
      midHz: clamp(Number(v.eq?.midHz) || d.eq.midHz, 200, 8000),
      highDb: clamp(Number(v.eq?.highDb) || 0, -18, 18),
      highPassHz: clamp(Number(v.eq?.highPassHz) || 0, 0, 400),
    },
    compressor: {
      ...d.compressor,
      ...(v.compressor ?? {}),
      enabled: !!v.compressor?.enabled,
      ratio: clamp(Number(v.compressor?.ratio) || d.compressor.ratio, 1, 20),
    },
    pitchSemitones: clamp(Math.round(Number(v.pitchSemitones) || 0), -PITCH_LIMIT, PITCH_LIMIT),
    levelTargetLufs: v.levelTargetLufs == null ? null : clamp(Number(v.levelTargetLufs), -36, -6),
  };
}

/** Parses a saved project (settings only; the media is re-linked by SHA-256). */
export function parseProject(json: unknown): AudioProject {
  const raw = (json ?? {}) as Partial<AudioProject>;
  if (raw.schema !== "learn-studio.audio.v1") throw new Error("Not a Learn Studio audio project.");
  const base = emptyProject();
  return {
    ...base,
    ducking: { ...base.ducking, ...(raw.ducking ?? {}) },
    masterTargetLufs: clamp(Number(raw.masterTargetLufs ?? base.masterTargetLufs), -36, -6),
    ceilingDbtp: clamp(Number(raw.ceilingDbtp ?? base.ceilingDbtp), -9, 0),
    tracks: (raw.tracks ?? []).map((t) => ({
      id: String(t.id),
      name: String(t.name ?? "Track"),
      settings: {
        ...defaultTrackSettings(AUDIO_ROLES.includes(t.settings?.role) ? t.settings.role : "other"),
        gainDb: clamp(Number(t.settings?.gainDb ?? 0), -60, 24),
        muted: !!t.settings?.muted,
        solo: !!t.settings?.solo,
      },
      clips: (t.clips ?? []).map((c) => ({
        id: String(c.id),
        media: { ...c.media },
        start: Math.max(0, Number(c.start) || 0),
        sourceIn: Math.max(0, Number(c.sourceIn) || 0),
        sourceOut: Math.max(Number(c.sourceIn) || 0, Number(c.sourceOut) || 0),
        speed: clamp(Number(c.speed) || 1, 0.1, 10),
        settings: sanitizeClipSettings(c.settings),
      })),
    })),
  };
}
