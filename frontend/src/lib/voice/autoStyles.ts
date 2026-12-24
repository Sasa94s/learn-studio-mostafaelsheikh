/**
 * Makes ways of speaking from a recording by itself: cuts it between the phrases, keeps the clean
 * clips that differ most in delivery, writes their words with the on-device speech model, and names
 * each one. Nothing is saved here: the owner hears the drafts, corrects them and confirms that the
 * voice is their own, and only then does `addVoiceStyle` keep one.
 */
import type { VoiceModelKind } from "@/types/persona";
import { encodeWav } from "@/lib/audio/voicePreview";
import type { MannerKind } from "./autoStyle";
import { engineStatus, writeWords } from "./engine";
import { freeName, kindOfClip, measureManner, type MannerMeasure } from "./manner";
import { REFERENCE_SAMPLE_RATE } from "./ownVoices";
import { checkTake, cutClips, decodeRecording, levelled, noiseFloor, type Pcm } from "./takes";

export interface StyleDraft {
  kind: MannerKind;
  /** Suggested; the owner can change it. */
  name: string;
  /** What the speech model heard. It has to match the clip, so the owner reads it over. */
  text: string;
  /** 24 kHz mono WAV, ready for `addVoiceStyle`. */
  file: File;
  measure: MannerMeasure;
  /** Too few or too many words for its length: the speech model probably misheard it. */
  doubtful: boolean;
}

export interface AutoStylesOptions {
  /** Names the voice already uses, so a new one gets a number. */
  taken?: string[];
  /** What the owner says the recording is. A song's clips are named as songs, not by how they are spoken. */
  recorded?: VoiceModelKind;
  onProgress?: (message: string) => void;
  signal?: AbortSignal;
  /** Both can be replaced in tests. */
  decode?: (data: Blob, sampleRate: number) => Promise<Pcm>;
  transcribe?: (wav: Blob) => Promise<string>;
}

/** The narrator copies a clip of 5 to 10 seconds best; the engine takes 3 to 15. */
const CLIP = { minSec: 3, maxSec: 11 };
const BEST_SEC = 7;

/** The voice engine's Whisper when it has one (it knows Egyptian and is faster), else the studio's own. */
async function listener(signal?: AbortSignal): Promise<(wav: Blob) => Promise<string>> {
  const status = await engineStatus(undefined, signal).catch(() => null);
  signal?.throwIfAborted();
  if (status?.state === "ready" && status.canListen) return async (wav) => writeWords(await wav.arrayBuffer(), undefined, signal);
  // Loaded when needed: it brings the speech model's worker with it.
  const { transcribeLocally } = await import("@/lib/captions/localAi");
  return async (wav) => {
    try {
      return (await transcribeLocally(wav, { language: "ar-EG" })).map((w) => w.text.trim()).join(" ");
    } catch (err) {
      throw new Error(`The words could not be written. Start the voice engine with its Whisper, or go line by line. ${err instanceof Error ? err.message : ""}`.trim());
    }
  };
}

interface Clip {
  pcm: Pcm;
  snrDb: number;
  measure: MannerMeasure;
}

/** The clips worth listening to: the most typical of each delivery, before their words are known. */
function mostDifferent(clips: Clip[]): Clip[] {
  const top = (score: (c: Clip) => number) => clips.reduce((a, b) => (score(b) > score(a) ? b : a));
  return [
    ...new Set([
      top((c) => c.snrDb - 3 * Math.abs(c.measure.seconds - BEST_SEC)),
      top((c) => c.measure.endRise),
      top((c) => c.measure.pitchSpread),
      top((c) => -c.measure.pauseShare),
      top((c) => c.measure.pauseShare - c.measure.pitchSpread / 10),
    ]),
  ];
}

export async function stylesFromRecording(recording: Blob, options: AutoStylesOptions = {}): Promise<StyleDraft[]> {
  const { taken = [], recorded = "speaking", onProgress, signal, decode = decodeRecording } = options;
  onProgress?.("Looking for the clearest parts…");
  const pcm = await decode(recording, REFERENCE_SAMPLE_RATE);
  const floor = noiseFloor(pcm);
  const clips = cutClips(pcm, CLIP).flatMap((raw): Clip[] => {
    const check = checkTake(raw, CLIP, floor);
    if (check.problems.length) return [];
    const clip = levelled(raw);
    return [{ pcm: clip, snrDb: check.snrDb ?? 0, measure: measureManner(clip, "") }];
  });
  if (!clips.length) throw new Error("No clear part of 3 seconds or more was found. Use a recording of one person, without music or noise.");

  const picked = mostDifferent(clips);
  const transcribe = options.transcribe ?? (await listener(signal));
  const drafts: StyleDraft[] = [];
  for (const [i, { pcm: clip }] of picked.entries()) {
    signal?.throwIfAborted();
    onProgress?.(`Writing the words, part ${i + 1} of ${picked.length}…`);
    const wav = new Uint8Array(encodeWav(clip.samples, clip.sampleRate));
    const text = (await transcribe(new Blob([wav], { type: "audio/wav" }))).replace(/\s+/g, " ").trim();
    const measure = measureManner(clip, text);
    const kind = kindOfClip(measure, text);
    const name = freeName(recorded === "singing" ? recorded : kind, [...taken, ...drafts.map((d) => d.name)]);
    // Sung words are held longer.
    const doubtful = measure.wordsPerSec < (recorded === "singing" ? 0.3 : 0.8) || measure.wordsPerSec > 6;
    drafts.push({ kind, name, text, measure, doubtful, file: new File([wav], `${name}.wav`, { type: "audio/wav" }) });
  }
  signal?.throwIfAborted();
  // The surest first: another clip of the same kind, or one whose words look wrong, comes later.
  const again = (d: StyleDraft) => recorded === "speaking" && drafts.findIndex((o) => o.kind === d.kind) !== drafts.indexOf(d);
  const rank = new Map(drafts.map((d) => [d, Number(d.doubtful) * 2 + Number(again(d))]));
  return drafts.sort((a, b) => rank.get(a)! - rank.get(b)!);
}
