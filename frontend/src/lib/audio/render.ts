/**
 * The offline mixer: renders an audio project to a stereo buffer, deterministically, in plain
 * TypeScript. Chain per clip: trim → resample → pitch → EQ → gate → compressor → gain
 * (clip gain, volume points, fades) → track gain → ducking. Voice tracks are rendered first so
 * music can duck under them. The master is then levelled to the project's loudness target and
 * kept under its true-peak ceiling.
 *
 * Noise removal is not done here: it is slow and needs WebAssembly, so the editor cleans a
 * clip once and hands the cleaned samples in through `media` (see denoise.ts).
 */
import type { AudioClip, AudioProject, AudioTrack, VolumePoint } from "./mix";
import { audibleTrackIds, clipDuration, clipGainAt, dbToGain, projectDuration } from "./mix";
import { applyEq, compress, gate } from "./dsp";
import { duckDbAt, duckingPoints, speechSegments, type Segment } from "./analysis";
import { measureLoudness, levelGainDb, type LoudnessReport } from "./loudness";
import { pitchShift, resample, timeStretch } from "./voicePreview";

export const MIX_RATE = 48000;

/** Decoded samples of a local media file. `denoised` is filled once the clip was cleaned. */
export interface DecodedMedia {
  channels: Float32Array[];
  sampleRate: number;
  denoised?: Float32Array[];
}

export type MediaLookup = (mediaId: string) => DecodedMedia | undefined;

export interface RenderOptions {
  sampleRate?: number;
  /** Level the master to `project.masterTargetLufs`. On by default. */
  levelMaster?: boolean;
  /** Render only this range of the timeline, in seconds. */
  from?: number;
  to?: number;
}

export interface RenderResult {
  channels: [Float32Array, Float32Array];
  sampleRate: number;
  /** Ducking points used for the music, per timeline second, for drawing. */
  ducking: VolumePoint[];
  speech: Segment[];
  masterGainDb: number;
  loudness: LoudnessReport;
  /** Clips whose media was not found on this device. */
  missing: string[];
}

/** The processed samples of one clip, at `fs`, before timeline gain. */
export function processClip(clip: AudioClip, media: DecodedMedia, fs: number): Float32Array[] {
  const s = clip.settings;
  const src = s.denoise && media.denoised ? media.denoised : media.channels;
  const a = Math.max(0, Math.floor(clip.sourceIn * media.sampleRate));
  const b = Math.min(src[0]?.length ?? 0, Math.ceil(clip.sourceOut * media.sampleRate));
  let chans: Float32Array[] = src.map((ch) => ch.slice(a, Math.max(a, b)));
  if (media.sampleRate !== fs) chans = chans.map((ch) => resample(ch, media.sampleRate / fs));
  const speed = clip.speed ?? 1;
  if (Math.abs(speed - 1) > 1e-3) chans = chans.map((ch) => timeStretch(ch, 1 / speed));
  if (s.pitchSemitones) chans = chans.map((ch) => pitchShift(ch, s.pitchSemitones));
  chans = chans.map((ch) => applyEq(ch, s.eq, fs));
  chans = gate(chans, s.gate, fs);
  chans = compress(chans, s.compressor, fs);
  return chans;
}

function addClip(
  bus: [Float32Array, Float32Array],
  clip: AudioClip,
  chans: Float32Array[],
  trackGain: number,
  fs: number,
  offsetS: number,
  duck: VolumePoint[]
) {
  const dur = clipDuration(clip);
  const startIdx = Math.round((clip.start - offsetS) * fs);
  const n = Math.min(chans[0]?.length ?? 0, Math.round(dur * fs));
  for (let i = 0; i < n; i++) {
    const o = startIdx + i;
    if (o < 0 || o >= bus[0].length) continue;
    const t = i / fs;
    let g = clipGainAt(clip.settings, dur, t) * trackGain;
    if (duck.length) g *= dbToGain(duckDbAt(duck, clip.start + t));
    if (g === 0) continue;
    const l = chans[0][i];
    const r = chans.length > 1 ? chans[1][i] : l;
    bus[0][o] += l * g;
    bus[1][o] += r * g;
  }
}

/** Tracks that duck under the voice. */
const ducks = (t: AudioTrack, project: AudioProject) =>
  t.settings.role === "music" || (project.ducking.includeSfx && t.settings.role === "sfx");

export function renderProject(project: AudioProject, media: MediaLookup, opts: RenderOptions = {}): RenderResult {
  const fs = opts.sampleRate ?? MIX_RATE;
  const from = Math.max(0, opts.from ?? 0);
  const to = Math.max(from, opts.to ?? projectDuration(project));
  const len = Math.max(1, Math.round((to - from) * fs));
  const audible = audibleTrackIds(project);
  const missing: string[] = [];
  const voiceBus: [Float32Array, Float32Array] = [new Float32Array(len), new Float32Array(len)];
  const otherBus: [Float32Array, Float32Array] = [new Float32Array(len), new Float32Array(len)];
  const ducked: { clip: AudioClip; chans: Float32Array[]; gain: number }[] = [];

  for (const track of project.tracks) {
    if (!audible.has(track.id)) continue;
    const tg = dbToGain(track.settings.gainDb);
    for (const clip of track.clips) {
      if (clip.start >= to || clip.start + clipDuration(clip) <= from) continue;
      const m = media(clip.media.mediaId);
      if (!m) {
        missing.push(clip.id);
        continue;
      }
      const chans = processClip(clip, m, fs);
      if (ducks(track, project)) ducked.push({ clip, chans, gain: tg });
      else addClip(track.settings.role === "voice" ? voiceBus : otherBus, clip, chans, tg, fs, from, []);
    }
  }

  // Speech is found on the voice bus; its times are timeline seconds.
  const voiceMono = new Float32Array(len);
  for (let i = 0; i < len; i++) voiceMono[i] = (voiceBus[0][i] + voiceBus[1][i]) / 2;
  const speech = speechSegments(voiceMono, fs).map((s) => ({ start: s.start + from, end: s.end + from }));
  const duck = project.ducking.enabled ? duckingPoints(speech, project.ducking) : [];
  for (const d of ducked) addClip(otherBus, d.clip, d.chans, d.gain, fs, from, duck);

  const out: [Float32Array, Float32Array] = [new Float32Array(len), new Float32Array(len)];
  for (let i = 0; i < len; i++) {
    out[0][i] = voiceBus[0][i] + otherBus[0][i];
    out[1][i] = voiceBus[1][i] + otherBus[1][i];
  }
  let report = measureLoudness(out, fs);
  let masterGainDb = 0;
  if (opts.levelMaster !== false) {
    masterGainDb = levelGainDb(report, project.masterTargetLufs, project.ceilingDbtp);
    if (masterGainDb !== 0) {
      const g = dbToGain(masterGainDb);
      for (const ch of out) for (let i = 0; i < ch.length; i++) ch[i] *= g;
      report = measureLoudness(out, fs);
    }
  }
  return { channels: out, sampleRate: fs, ducking: duck, speech, masterGainDb, loudness: report, missing };
}

/** Stereo or mono 16-bit PCM WAV. */
export function encodeWavChannels(channels: Float32Array[], fs: number): Uint8Array {
  const nch = channels.length;
  const n = channels[0]?.length ?? 0;
  const buf = new ArrayBuffer(44 + n * nch * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + n * nch * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, nch, true);
  v.setUint32(24, fs, true);
  v.setUint32(28, fs * nch * 2, true);
  v.setUint16(32, nch * 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, n * nch * 2, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < nch; c++) {
      const x = Math.max(-1, Math.min(1, channels[c][i]));
      v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true);
      o += 2;
    }
  }
  return new Uint8Array(buf);
}
