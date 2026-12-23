/**
 * Recordings for making a voice: cleaning up the edges and level, checking that a take is good
 * enough to copy, and cutting long recordings into clips. Plain functions over sample arrays, so
 * they run the same in the browser, the Mac app and the tests.
 */
import { frameLevels, speechSegments, type Segment } from "@/lib/audio/analysis";
import { levelGainDb, measureLoudness, samplePeakDb } from "@/lib/audio/loudness";
import { toMono } from "@/lib/audio/voicePreview";

/** Quiet kept around the speech, so the first and last sounds are whole. */
const EDGE_SEC = 0.15;
/** Where a finished clip is brought to; its peaks stay under -3 dBTP. */
const TARGET_LUFS = -20;
const CEILING_DBTP = -3;
/** Speech this far above the room's noise is clean enough to copy. */
export const MIN_SNR_DB = 20;
/** Quieter than this and raising the level raises the room with it. */
const TOO_QUIET_LUFS = -42;

export type TakeProblem = "silent" | "short" | "long" | "clipped" | "noisy" | "quiet";

export interface TakeCheck {
  /** Length once the quiet ends are cut. */
  seconds: number;
  /** Speech level above the noise between the words, in dB. Null when it could not be measured. */
  snrDb: number | null;
  problems: TakeProblem[];
}

export const PROBLEM_TEXT: Record<TakeProblem, string> = {
  silent: "No speech was heard. Check the microphone.",
  short: "Too short. Read the whole line.",
  long: "Too long. Read a little faster, or pick a shorter part.",
  clipped: "Too loud, the sound is distorted. Move back from the microphone.",
  noisy: "There is noise behind your voice. Turn off fans and close the window.",
  quiet: "Too quiet. Move closer to the microphone.",
};

export interface Pcm {
  samples: Float32Array;
  sampleRate: number;
}

/** A recording as one channel at `sampleRate`. The browser's decoder does the resampling. */
export async function decodeRecording(data: Blob, sampleRate: number): Promise<Pcm> {
  const ctx = new OfflineAudioContext(1, 1, sampleRate);
  try {
    const buffer = await ctx.decodeAudioData(await data.arrayBuffer());
    return { samples: toMono(Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))), sampleRate: buffer.sampleRate };
  } catch {
    throw new Error("This audio could not be read. Try WAV or MP3.");
  }
}

const slice = ({ samples, sampleRate }: Pcm, from: number, to: number): Pcm => ({
  samples: samples.slice(Math.max(0, Math.round(from * sampleRate)), Math.min(samples.length, Math.round(to * sampleRate))),
  sampleRate,
});

/** Cuts the quiet before the first word and after the last one. */
export function trimEnds(pcm: Pcm): Pcm {
  const speech = speechSegments(pcm.samples, pcm.sampleRate);
  if (!speech.length) return { ...pcm, samples: new Float32Array(0) };
  return slice(pcm, speech[0].start - EDGE_SEC, speech[speech.length - 1].end + EDGE_SEC);
}

/** Brings the clip to one level, so every clip of a voice is equally loud. */
export function levelled(pcm: Pcm): Pcm {
  const gain = 10 ** (levelGainDb(measureLoudness([pcm.samples], pcm.sampleRate), TARGET_LUFS, CEILING_DBTP) / 20);
  return { ...pcm, samples: pcm.samples.map((s) => s * gain) };
}

const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

/** Frame levels in order. A digitally silent gap counts as a very quiet room. */
const sortedLevels = (pcm: Pcm) => Array.from(frameLevels(pcm.samples, pcm.sampleRate), (l) => Math.max(l, -90)).sort((a, b) => a - b);

/** The level of the room when nobody speaks, in dBFS. Null when the recording is too short to tell. */
export function noiseFloor(pcm: Pcm): number | null {
  const levels = sortedLevels(pcm);
  return levels.length < 10 ? null : percentile(levels, 0.03);
}

/** Three samples in a row at the top of the range: the microphone was overloaded there. */
function isClipped(samples: Float32Array): boolean {
  if (samplePeakDb([samples]) < -0.1) return false;
  let run = 0;
  let hits = 0;
  for (const s of samples) {
    run = Math.abs(s) >= 0.985 ? run + 1 : 0;
    if (run === 3 && ++hits >= 3) return true;
  }
  return false;
}

/**
 * Judges a take as it was recorded, before its ends are cut and its level is changed. A clip cut
 * from a longer recording may hold no pause of its own, so it is given that recording's floor.
 */
export function checkTake(raw: Pcm, range: { minSec: number; maxSec: number }, floorDb = noiseFloor(raw)): TakeCheck {
  const trimmed = trimEnds(raw);
  const seconds = trimmed.samples.length / trimmed.sampleRate;
  if (!seconds || samplePeakDb([trimmed.samples]) < -50) return { seconds: 0, snrDb: null, problems: ["silent"] };
  const snrDb = floorDb === null ? null : percentile(sortedLevels(raw), 0.9) - floorDb;
  const problems: TakeProblem[] = [];
  if (seconds < range.minSec) problems.push("short");
  if (seconds > range.maxSec) problems.push("long");
  if (isClipped(raw.samples)) problems.push("clipped");
  if (snrDb !== null && snrDb < MIN_SNR_DB) problems.push("noisy");
  // Loudness needs 0.4 s; anything shorter is already reported as short.
  if (measureLoudness([trimmed.samples], trimmed.sampleRate, { truePeak: false }).integratedLufs < TOO_QUIET_LUFS) problems.push("quiet");
  return { seconds, snrDb, problems };
}

/** The quietest moment of a stretch, looking only where both sides stay long enough. */
function quietestCut(pcm: Pcm, from: number, to: number, minSec: number, maxSec: number): number {
  const frame = 0.02;
  const levels = frameLevels(slice(pcm, from, Math.min(to, from + maxSec)).samples, pcm.sampleRate, frame);
  const last = Math.min(levels.length - 1, Math.floor((to - from - minSec) / frame));
  let best = Math.floor(minSec / frame);
  for (let i = best; i <= last; i++) if (levels[i] <= levels[best]) best = i;
  return from + best * frame;
}

/** Cuts a long recording into clips between the phrases. Leftovers shorter than `minSec` are dropped. */
export function cutClips(pcm: Pcm, range: { minSec: number; maxSec: number }): Pcm[] {
  const { minSec, maxSec } = range;
  const clips: Segment[] = [];
  for (const s of speechSegments(pcm.samples, pcm.sampleRate, { holdS: 0.4 })) {
    const open = clips[clips.length - 1];
    // Phrases join into one clip while it stays short enough and the pause between them is natural.
    if (open && s.start - open.end < 1.2 && s.end - open.start <= maxSec) open.end = s.end;
    else clips.push({ ...s });
  }
  const parts = clips.flatMap((c) => {
    const out: Segment[] = [];
    let { start } = c;
    while (c.end - start > maxSec) {
      const cut = quietestCut(pcm, start, c.end, minSec, maxSec);
      out.push({ start, end: cut });
      start = cut;
    }
    return [...out, { start, end: c.end }];
  });
  return parts.filter((p) => p.end - p.start >= minSec).map((p, i, all) => {
    // Room around the speech, without reaching into the neighbouring clip.
    const before = i ? Math.min(EDGE_SEC, Math.max(0, (p.start - all[i - 1].end) / 2)) : EDGE_SEC;
    const after = i + 1 < all.length ? Math.min(EDGE_SEC, Math.max(0, (all[i + 1].start - p.end) / 2)) : EDGE_SEC;
    return slice(pcm, p.start - before, p.end + after);
  });
}
