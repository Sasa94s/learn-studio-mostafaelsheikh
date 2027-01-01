/**
 * Narration: the script's lines as speech on the timeline. Each script segment becomes one audio
 * clip on a voice track, starting where the segment starts. Speech that is longer than its place
 * pushes the rest of the scene back, so the pace stays natural and nothing overlaps. Script, audio
 * and captions stay separate tracks: a clip remembers which line, voice and text made it, so a
 * changed line can be made again on its own.
 *
 * Narration is always AI-generated (مولّد بالذكاء الاصطناعي).
 */
import type { Concept, Lesson, ScriptSegment } from "@/types/course";
import type { Clip, LocalMediaRef, Scene, Track } from "@/types/timeline";
import type { CaptionClipWord } from "@/lib/captions/timeline";
import type { Timeline } from "@/lib/stage/playback";
import { addClip, clipEnd, createTrack, newId, rippleInsertTime } from "@/lib/timeline";
import { defaultTrackSettings } from "@/lib/audio/mix";
import { trackAudioSettings, withTrackAudio } from "@/lib/audio/timelineAudio";
import { analyzeAudio } from "@/lib/cinema/audioAnalysis";
import { wordsInStep } from "@/lib/cinema/inStep";
import { decodeWav, encodeWav, pitchShift } from "@/lib/audio/voicePreview";
import { wavWithRange } from "@/lib/audio/intonation";
import { layoutSkit, lineSpans } from "@/lib/skits/scene";
import { layoutStory, shotSpans, storyNarration } from "@/lib/story/scene";
import { layoutWalk, walkSpans } from "@/lib/walk/scene";
import { plainSay } from "@/lib/walk/walk";
import type { PageWalk } from "@/types/pageWalk";
import { deliveryOf } from "@/lib/skits/skit";
import type { Skit, SkitVoice } from "@/types/skit";
import { recordedLines } from "@/lib/recording/captionTakes";
import { speakableText, speakableWords, type SpokenWord } from "./egyptianText";
import { DEFAULT_VOICE, alignWords, speak, type EngineTransport, type TimedWord, type VoiceReference } from "./engine";
import { isOwnVoice } from "./ownVoices";
import { NATURAL, combineSpeaking, sameSpeaking, type Speaking } from "./speaking";

export interface NarrationWord {
  /** The word as the script writes it. */
  text: string;
  /** From the start of the clip's audio. */
  startMs: number;
  endMs: number;
  /** Silences inside the word, when it is said in parts. */
  gaps?: [from: number, to: number][];
}

export interface NarrationInfo {
  segmentId: string;
  /** The text that was sent to the voice, to notice when the script changed. */
  spoken: string;
  /** The engine voice or the owner's own (`own:…`), or null for the engine's default. */
  voice: string | null;
  /** A voice of the engine that was picked instead of the default one. Missing on speech from before the default was settled. */
  voicePicked?: true;
  /** The owner's speaking style (`style:…`), when the voice is their own. */
  style?: string;
  /** Pace and pauses. Missing means Natural. */
  speaking?: Speaking;
  /** Semitones it was moved by, for a person in an acted scene. */
  pitch?: number;
  /** How wide its melody was made, for the exciting ending of an acted scene. */
  range?: number;
  /** The owner's trained voice it was said again with (trainer.ts): voice and version. */
  trained?: string;
  /** SHA-256 of the sung recording it was made from, in place of the narrator (lineVoice.ts). */
  sung?: string;
  contentSource: "ai-generated";
  /** Missing when the engine could not time the words. */
  words?: NarrationWord[];
  /** The word times were put in step with the sound (inStep.ts). Older speech gets it when it is drawn. */
  inStep?: true;
}

declare module "@/types/timeline" {
  interface ClipExtensions {
    narration?: NarrationInfo;
  }
}

export const NARRATION_TRACK_NAME = "Narration (AI voice)";
/** Quiet kept between one line's speech and the next line. */
export const LINE_GAP_MS = 150;

export interface NarrationLine {
  segmentId: string;
  shotCode: string;
  /** The script's text for the line. */
  written: string;
  words: SpokenWord[];
  spoken: string;
  /** The presenter's expression in the script, a hint for the way of speaking. */
  expression?: ScriptSegment["expression"];
  /** The voice of the person who says it, in an acted scene. */
  role?: SkitVoice & { pauses: number; /** How wide the melody is made. */ range: number; /** The presenter's own part. */ presenter?: true };
  /** The narrator's pace for this line, against the lesson's own, in a picture story. */
  pace?: number;
}

export interface NarrationTake {
  segmentId: string;
  media: LocalMediaRef;
  voice: string | null;
  style?: string;
  speaking?: Speaking;
  pitch?: number;
  range?: number;
  trained?: string;
  sung?: string;
  words?: NarrationWord[];
}

type NarrationClip = Clip<"audio"> & { narration: NarrationInfo };
const isNarration = (c: Clip): c is NarrationClip => c.kind === "audio" && !!c.narration;

/** The scene's narration clips, in time order. */
export function narrationClips(scene: Scene | null | undefined): NarrationClip[] {
  return (scene?.tracks ?? []).flatMap((t) => t.clips.filter(isNarration)).sort((a, b) => a.startMs - b.startMs);
}

/** True when any scene of the lesson (or only the one made from `conceptId`) has generated speech. */
export function hasAiNarration(lesson: Pick<Lesson, "video"> | null | undefined, conceptId?: string): boolean {
  return (lesson?.video?.scenes ?? []).some((s) => (conceptId === undefined || s.conceptId === conceptId) && narrationClips(s).length > 0);
}

/** The lines the scene's script has to say. Empty when the scene was not made from a script. */
export function narrationLines(scene: Scene | null, concepts: Concept[]): NarrationLine[] {
  if (scene?.skit) return skitNarration(scene.skit, scene.readings);
  if (scene?.story) return storyNarration(scene.story, scene.readings);
  if (scene?.walk) return walkNarration(scene.walk, scene.readings);
  const segments = concepts.find((c) => c.id === scene?.conceptId)?.videoMeta?.scriptSegments ?? [];
  return [...segments]
    .sort((a, b) => a.startSec - b.startSec)
    .map((s) => {
      const words = speakableWords(s.spokenText, scene?.readings?.[s.id]);
      return { segmentId: s.id, shotCode: s.shotCode, written: s.spokenText.trim(), words, spoken: speakableText(words), expression: s.expression };
    })
    .filter((l) => l.spoken);
}

/** An acted scene's lines, each in the voice of who says it and at the pace of who listens. */
function skitNarration(skit: Skit, readings: Scene["readings"]): NarrationLine[] {
  return skit.lines
    .map((l, i) => {
      const words = speakableWords(l.text, readings?.[l.id]);
      const { voice, look } = skit.cast.find((m) => m.id === l.who)!;
      const { pace, pauses, range } = deliveryOf(skit, l);
      return { segmentId: l.id, shotCode: `L${String(i + 1).padStart(2, "0")}`, written: l.text.trim(), words, spoken: speakableText(words), role: { ...voice, pace: voice.pace * pace, pauses, range, ...(look ? {} : { presenter: true as const }) } };
    })
    .filter((l) => l.spoken);
}

/** What a page walkthrough says, step by step, in the lesson's own narrator. */
function walkNarration(walk: PageWalk, readings: Scene["readings"]): NarrationLine[] {
  return walk.steps
    .map((s, i) => {
      const written = plainSay(s.say);
      const words = speakableWords(written, readings?.[s.id]);
      return { segmentId: s.id, shotCode: `W${String(i + 1).padStart(2, "0")}`, written, words, spoken: speakableText(words) };
    })
    .filter((l) => l.spoken);
}

type PerLine<T> = T | ((line: NarrationLine) => T);
const forLine = <T extends string | null | undefined>(v: PerLine<T>, line: NarrationLine): T => (typeof v === "function" ? v(line) : v);

const speakingOf = (v: Manner["speaking"], line: NarrationLine): Speaking => (typeof v === "function" ? v(line) : (v ?? NATURAL));

/** How the lines are to be said. All but the pace and pauses can differ from line to line. */
export interface Manner {
  voice: PerLine<string | null>;
  speaking?: Speaking | ((line: NarrationLine) => Speaking);
  /** Semitones for a line. */
  pitchOf?: (line: NarrationLine) => number;
  /** How wide a line's melody is, against the voice's own. */
  rangeOf?: (line: NarrationLine) => number;
  /** The style's id for a line, when the voice has styles. */
  styleOf?: (line: NarrationLine) => string | undefined;
  /** The trained voice and version that finishes every line. */
  trained?: PerLine<string | undefined>;
  /** The recording a sung line starts from. */
  sungOf?: (line: NarrationLine) => LocalMediaRef | undefined;
}

/** Remembers another style for one line of the scene, or with null the one picked for all lines. */
export function withLineStyle(scene: Scene, segmentId: string, style: string | null): Scene {
  const { [segmentId]: _old, ...rest } = scene.lineStyles ?? {};
  void _old;
  const { lineStyles: _all, ...bare } = scene;
  void _all;
  const lineStyles = style ? { ...rest, [segmentId]: style } : rest;
  return Object.keys(lineStyles).length ? { ...bare, lineStyles } : bare;
}

/** The lines with no speech yet, or whose text, voice or way of speaking changed since it was made. */
export function staleLines(scene: Scene, lines: NarrationLine[], { voice, speaking, pitchOf, rangeOf, styleOf, trained, sungOf }: Manner): NarrationLine[] {
  const clips = narrationClips(scene);
  const recorded = new Set(recordedLines(scene).map((l) => l.segmentId));
  return lines.filter((l) => {
    if (recorded.has(l.segmentId)) return false;
    const own = clips.filter((c) => c.narration.segmentId === l.segmentId);
    return !own.length || own.some((c) => c.narration.spoken !== l.spoken || c.narration.voice !== forLine(voice, l) || c.narration.style !== styleOf?.(l) || c.narration.trained !== forLine(trained, l) || c.narration.sung !== sungOf?.(l)?.sha256 || (c.narration.pitch ?? 0) !== (pitchOf?.(l) ?? 0) || (c.narration.range ?? 1) !== (rangeOf?.(l) ?? 1) || !sameSpeaking(c.narration.speaking ?? NATURAL, speakingOf(speaking, l)));
  });
}

/** True when the scene has a voice that is not the narrator's, such as the owner's own recording. A recording of one caption speaks for its line only. */
export const hasRecordedVoice = (scene: Scene): boolean =>
  scene.tracks.some((t) => t.clips.some((c) => c.kind === "audio" && !c.narration && !c.captionTake) && trackAudioSettings(t).role === "voice");

/**
 * The lines nobody says: no speech was made for them. None when the scene has another voice, such as
 * the owner's own recording, because that already says the script.
 */
export function unvoicedLines(scene: Scene, lines: NarrationLine[]): NarrationLine[] {
  if (hasRecordedVoice(scene)) return [];
  const said = new Set([...narrationClips(scene).map((c) => c.narration.segmentId), ...recordedLines(scene).map((l) => l.segmentId)]);
  return lines.filter((l) => !said.has(l.segmentId));
}

/** A spoken word shorter than this was not really timed. */
const MIN_WORD_MS = 40;
const LETTER_MS = 80;

const plain = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/**
 * True when the aligner did not find the words in the audio and only shared the time out by
 * spelling (each word's length is then the same fraction of its letters plus one). Those times
 * look fine but put the lips and the lit word in the wrong place, so they are not used.
 */
function onlyGuessed(timed: TimedWord[]): boolean {
  if (timed.length < 4) return false;
  const pace = timed.map((t) => (t.endMs - t.startMs) / ([...plain(t.text)].length + 1));
  const mean = pace.reduce((a, b) => a + b, 0) / pace.length;
  return pace.every((p) => Math.abs(p - mean) <= mean * 0.05 + 1);
}

/**
 * Puts the aligner's times back on the script's words. Both sides are compared letter by letter,
 * so it does not matter how the aligner split the text; when the letters differ the times cannot
 * be trusted and none are returned.
 */
export function timeWrittenWords(words: SpokenWord[], timed: TimedWord[]): NarrationWord[] | undefined {
  const owner: TimedWord[] = timed.flatMap((t) => [...plain(t.text)].map(() => t));
  const heard = timed.map((t) => plain(t.text)).join("");
  if (!heard || onlyGuessed(timed) || heard !== words.flatMap((w) => w.spoken.map(plain)).join("")) return undefined;
  let at = 0;
  let last = 0;
  const placed = words.map((w) => {
    const n = [...w.spoken.map(plain).join("")].length;
    // A bare symbol is not said: it gets a moment after the word before it.
    if (!n) return { text: w.text, startMs: last, endMs: last + 1 };
    const startMs = Math.max(last, owner[at].startMs);
    const endMs = Math.max(startMs + 1, owner[at + n - 1].endMs);
    at += n;
    last = endMs;
    return { text: w.text, startMs, endMs };
  });
  // The aligner can give a spoken word no length, mostly an English one next to Arabic. It gets the
  // quiet after it, or a share of the word before it, or it would never light up or move the lips.
  placed.forEach((w, i) => {
    const letters = words[i].spoken.map(plain).join("").length;
    if (!letters || w.endMs - w.startMs >= MIN_WORD_MS) return;
    w.endMs = Math.min(w.startMs + letters * LETTER_MS, placed[i + 1]?.startMs ?? Infinity);
    const before = placed[i - 1];
    if (w.endMs - w.startMs >= MIN_WORD_MS || !before) return;
    const share = letters / (letters + words[i - 1].spoken.map(plain).join("").length);
    w.startMs = Math.round(w.endMs - (w.endMs - before.startMs) * share);
    before.endMs = w.startMs;
  });
  return placed;
}

export interface MakeNarrationOptions extends Manner {
  /** The recording to imitate for a style, when the voice is the owner's own. */
  referenceFor?: (styleId: string) => Promise<VoiceReference>;
  /** A style's own pace and pauses, which go under the ones for all lines. */
  speakingFor?: (styleId: string) => Speaking | undefined;
  /** Says a line's speech again in the trained voice, when the line has one. */
  finish?: (wav: ArrayBuffer, signal: AbortSignal | undefined, line: NarrationLine) => Promise<ArrayBuffer>;
  /** A sung line's recording as a WAV. */
  readSung?: (ref: LocalMediaRef) => Promise<ArrayBuffer>;
  canAlign: boolean;
  transport?: EngineTransport;
  /** Saves a WAV on this device and returns its reference. */
  save: (wav: ArrayBuffer, name: string) => Promise<LocalMediaRef>;
  onProgress?: (step: "speaking" | "timing", done: number, total: number) => void;
  signal?: AbortSignal;
}

export interface MakeNarrationResult {
  takes: NarrationTake[];
  /** Lines whose words could not be timed. */
  untimed: number;
  /** Why it stopped early; the takes made before that are still returned. */
  error?: Error;
}

/** The speech higher or lower, as long as it was, so its words keep their times. */
function withPitch(wav: ArrayBuffer, semitones: number): ArrayBuffer {
  if (!semitones) return wav;
  const { samples, sampleRate } = decodeWav(new Uint8Array(wav));
  return encodeWav(pitchShift(samples, semitones), sampleRate).buffer as ArrayBuffer;
}

/**
 * What the narrator said for a trained voice to say again, and its word times. Another version of that
 * voice starts from the same speech, so only the last step is done again. Kept until the studio is closed.
 */
const before = new Map<string, { wav: ArrayBuffer; words?: NarrationWord[] }>();
const MAX_BEFORE = 80;
export const forgetSpoken = () => before.clear();

function beforeKey(line: NarrationLine, opts: Manner): string | null {
  if (!forLine(opts.trained, line) || opts.sungOf?.(line)) return null;
  return JSON.stringify([line.spoken, line.written, forLine(opts.voice, line), opts.styleOf?.(line) ?? "", speakingOf(opts.speaking, line), opts.rangeOf?.(line) ?? 1]);
}

function loudnessOf(wav: ArrayBuffer) {
  const { samples, sampleRate } = decodeWav(new Uint8Array(wav));
  return analyzeAudio([samples], sampleRate);
}

/** Exactly as long as the speech it was made from: every version of a voice then fits the same picture. */
function asLongAs(wav: ArrayBuffer, from: ArrayBuffer): ArrayBuffer {
  const [a, b] = [decodeWav(new Uint8Array(wav)), decodeWav(new Uint8Array(from))];
  const length = Math.round((b.samples.length * a.sampleRate) / b.sampleRate);
  // More than a tenth of a second is not the voice's own rounding, and is left alone.
  if (length === a.samples.length || Math.abs(length - a.samples.length) > a.sampleRate / 10) return wav;
  const samples = new Float32Array(length);
  samples.set(a.samples.subarray(0, length));
  return encodeWav(samples, a.sampleRate).buffer as ArrayBuffer;
}

/** One line's sound, the same for trying it and for the timeline. */
export async function sayLine(line: NarrationLine, opts: Omit<MakeNarrationOptions, "save" | "canAlign">): Promise<ArrayBuffer> {
  const style = opts.styleOf?.(line);
  const sung = opts.sungOf?.(line);
  const key = opts.finish ? beforeKey(line, opts) : null;
  const kept = key ? before.get(key) : undefined;
  let wav: ArrayBuffer;
  if (kept) wav = kept.wav;
  else if (sung && opts.readSung) wav = await opts.readSung(sung);
  else {
    const reference = style && opts.referenceFor ? await opts.referenceFor(style) : null;
    wav = await speak(line.spoken, { voice: forLine(opts.voice, line), speaking: combineSpeaking(speakingOf(opts.speaking, line), (style && opts.speakingFor?.(style)) || NATURAL), reference }, opts.transport, opts.signal);
  }
  // Before the trained voice, which then says the wider melody as its own.
  if (!kept) wav = wavWithRange(wav, opts.rangeOf?.(line) ?? 1);
  if (key && !kept) {
    before.set(key, { wav });
    if (before.size > MAX_BEFORE) before.delete(before.keys().next().value!);
  }
  if (opts.finish) {
    const said = await opts.finish(wav, opts.signal, line);
    wav = key ? asLongAs(said, wav) : said;
  }
  return withPitch(wav, opts.pitchOf?.(line) ?? 0);
}

/**
 * Speaks each line, then times the words of all of them, so the engine loads each model once.
 * Stopping or an error keeps what was already made.
 */
export async function makeNarration(lines: NarrationLine[], opts: MakeNarrationOptions): Promise<MakeNarrationResult> {
  const made: { line: NarrationLine; wav: ArrayBuffer; take: NarrationTake }[] = [];
  let error: Error | undefined;
  for (const line of lines) {
    if (opts.signal?.aborted) break;
    opts.onProgress?.("speaking", made.length, lines.length);
    try {
      const style = opts.styleOf?.(line);
      const trained = forLine(opts.trained, line);
      const sung = opts.sungOf?.(line)?.sha256;
      const speaking = opts.speaking && speakingOf(opts.speaking, line);
      const pitch = opts.pitchOf?.(line);
      const range = opts.rangeOf?.(line) ?? 1;
      const wav = await sayLine(line, opts);
      const media = await opts.save(wav, `${line.shotCode || line.segmentId}.wav`);
      made.push({ line, wav, take: { segmentId: line.segmentId, media, voice: forLine(opts.voice, line), ...(style ? { style } : {}), ...(speaking ? { speaking } : {}), ...(pitch ? { pitch } : {}), ...(range !== 1 ? { range } : {}), ...(trained ? { trained } : {}), ...(sung ? { sung } : {}) } });
    } catch (err) {
      if (!opts.signal?.aborted) error = err instanceof Error ? err : new Error(String(err));
      break;
    }
  }
  let untimed = 0;
  for (const [i, m] of made.entries()) {
    if (!opts.canAlign || error || opts.signal?.aborted) {
      untimed++;
      continue;
    }
    const key = beforeKey(m.line, opts);
    const said = key ? before.get(key) : undefined;
    // A trained voice keeps the time of every word.
    if (said?.words) {
      m.take.words = said.words;
      continue;
    }
    opts.onProgress?.("timing", i, made.length);
    try {
      const timed = timeWrittenWords(m.line.words, await alignWords(m.wav, m.line.spoken, opts.transport, opts.signal));
      m.take.words = timed && wordsInStep(timed, loudnessOf(m.wav));
      if (said) said.words = m.take.words;
    } catch {
      // The speech is good without word times; the caller says how many lines have none.
    }
    if (!m.take.words) untimed++;
  }
  return { takes: made.map((m) => m.take), untimed, error };
}

/** The track narration goes on: the one it is already on, or a new voice track. */
function narrationTrack(scene: Scene): { scene: Scene; track: Track } {
  const own = scene.tracks.find((t) => t.kind === "audio" && !t.locked && t.clips.some(isNarration));
  if (own) return { scene, track: own };
  const track = withTrackAudio(createTrack("audio", NARRATION_TRACK_NAME), defaultTrackSettings("voice"));
  return { scene: { ...scene, tracks: [...scene.tracks, track] }, track };
}

/** When each line is said, by the narrator, a recording of its caption, or both. */
function speechOf(scene: Scene): Map<string, { startMs: number; endMs: number }> {
  const out = new Map<string, { startMs: number; endMs: number }>();
  for (const s of [...narrationClips(scene).map((c) => ({ segmentId: c.narration.segmentId, startMs: c.startMs, endMs: clipEnd(c) })), ...recordedLines(scene)]) {
    const was = out.get(s.segmentId);
    out.set(s.segmentId, { startMs: Math.min(was?.startMs ?? Infinity, s.startMs), endMs: Math.max(was?.endMs ?? 0, s.endMs) });
  }
  return out;
}

/** Where each segment starts in the scene: its speech, else its marker, else null. */
function segmentStarts(scene: Scene, segments: { id: string; shotCode: string }[]): (number | null)[] {
  const speech = speechOf(scene);
  const used = new Set<string>();
  return segments.map((s) => {
    const marker = scene.markers.find((m) => !used.has(m.id) && m.kind === "marker" && m.label === s.shotCode);
    if (marker) used.add(marker.id);
    return speech.get(s.id)?.startMs ?? marker?.timeMs ?? null;
  });
}

function lineStarts(scene: Scene, lines: NarrationLine[], concept: Concept | undefined): number[] {
  return segmentStarts(scene, lines.map((l) => ({ id: l.segmentId, shotCode: l.shotCode }))).map(
    (at, i) => at ?? Math.round((concept?.videoMeta?.scriptSegments.find((s) => s.id === lines[i].segmentId)?.startSec ?? 0) * 1000)
  );
}

function withWords(scene: Scene, line: NarrationLine, startMs: number, take: NarrationTake): Scene {
  const same = (a: string) => a.replace(/\s+/g, " ").trim() === line.written.replace(/\s+/g, " ");
  return {
    ...scene,
    tracks: scene.tracks.map((t) => {
      if (t.kind !== "caption" || t.locked) return t;
      const i = t.clips.findIndex((c) => c.kind === "caption" && c.startMs === startMs && same((c as Clip<"caption">).payload.text));
      if (i < 0) return t;
      const c = t.clips[i] as Clip<"caption">;
      const room = i + 1 < t.clips.length ? t.clips[i + 1].startMs - c.startMs : Infinity;
      // Keep the caption up while its line is spoken.
      const durationMs = Math.min(room, Math.max(c.durationMs, take.media.durationMs));
      // The old take's times would be wrong for the new one.
      const { words: _old, ...payload } = c.payload;
      void _old;
      const words = take.words?.map(({ text, startMs, endMs }): CaptionClipWord => ({ id: newId("word"), text, startMs, endMs }));
      const next = { ...c, durationMs, payload: { ...payload, ...(words ? { words } : {}) } } as Clip;
      return { ...t, clips: t.clips.map((x, n) => (n === i ? next : x)) };
    }),
  };
}

/**
 * Puts the takes on the timeline as one edit. A line that already had speech is replaced where it
 * stands; lines without a new take are left alone.
 */
export function placeNarration(input: Scene, concepts: Concept[], takes: NarrationTake[]): Scene {
  if (!takes.length) return input;
  const lines = narrationLines(input, concepts);
  const spans = input.skit ? lineSpans(input) : input.story ? shotSpans(input) : input.walk ? walkSpans(input) : null;
  const starts = spans ? lines.map((l) => spans.find((s) => s.id === l.segmentId)?.startMs ?? input.durationMs) : lineStarts(input, lines, concepts.find((c) => c.id === input.conceptId));
  const byId = new Map(takes.map((t) => [t.segmentId, t]));
  const target = narrationTrack(input);
  const trackId = target.track.id;
  let scene: Scene = {
    ...target.scene,
    tracks: target.scene.tracks.map((t) => (t.locked ? t : { ...t, clips: t.clips.filter((c) => !(isNarration(c) && byId.has(c.narration.segmentId))) })),
  };
  lines.forEach((line, i) => {
    const take = byId.get(line.segmentId);
    if (!take) return;
    const startMs = starts[i];
    const end = startMs + take.media.durationMs + LINE_GAP_MS;
    // The next thing that must not be covered: the next line, or anything else on the voice track.
    const others = scene.tracks.find((t) => t.id === trackId)!.clips.filter((c) => c.startMs >= startMs).map((c) => c.startMs);
    const next = Math.min(...starts.slice(i + 1).filter((s) => s > startMs), ...others, scene.durationMs);
    if (end > next) {
      const gap = end - next;
      scene = rippleInsertTime(scene, next, gap);
      for (let n = i + 1; n < starts.length; n++) if (starts[n] >= next) starts[n] += gap;
    }
    const clip = {
      id: newId("clip"),
      kind: "audio",
      startMs,
      durationMs: take.media.durationMs,
      sourceInMs: 0,
      speed: 1,
      label: line.shotCode ? `${line.shotCode} (AI voice)` : "AI voice",
      payload: { media: take.media, volume: 1, fadeInMs: 0, fadeOutMs: 0 },
      narration: { segmentId: line.segmentId, spoken: line.spoken, voice: take.voice, ...(take.voice && take.voice !== DEFAULT_VOICE && !isOwnVoice(take.voice) ? { voicePicked: true } : {}), ...(take.style ? { style: take.style } : {}), ...(take.speaking ? { speaking: take.speaking } : {}), ...(take.pitch ? { pitch: take.pitch } : {}), ...(take.range ? { range: take.range } : {}), ...(take.trained ? { trained: take.trained } : {}), ...(take.sung ? { sung: take.sung } : {}), contentSource: "ai-generated", ...(take.words ? { words: take.words, inStep: true } : {}) },
    } as Clip<"audio">;
    scene = withWords(addClip(scene, trackId, clip), line, startMs, take);
  });
  // The people of an acted scene answer each other: every line is placed again after the one before it.
  if (scene.skit) scene = layoutSkit(scene, scene.skit);
  if (scene.story) scene = layoutStory(scene, scene.story);
  // A page walkthrough's steps follow each other: each moves to where its words now end.
  if (scene.walk) scene = layoutWalk(scene, scene.walk);
  const voiced = new Set([...(scene.voicedLines ?? []), ...takes.map((t) => t.segmentId)]);
  return { ...scene, voicedLines: [...voiced] };
}

/**
 * The lesson preview's timeline moved to where the scene's narration really is, so the subtitles,
 * the drone and the stage follow the speech. Without narration it is returned as it came.
 */
export function narratedTimeline(timeline: Timeline, scene: Scene | null | undefined): Timeline {
  if (!scene) return timeline;
  const speech = speechOf(scene);
  if (!speech.size) return timeline;
  let shift = 0;
  const placed = segmentStarts(scene, timeline.segments);
  const starts = timeline.segments.map((s, i) => {
    const at = placed[i];
    if (at !== null) shift = at / 1000 - s.startSec;
    return s.startSec + shift;
  });
  const segments = timeline.segments
    .map((s, i) => {
      const speechEnd = (speech.get(s.id)?.endMs ?? 0) / 1000;
      const next = i + 1 < starts.length ? starts[i + 1] : Infinity;
      const joined = i + 1 < starts.length && timeline.segments[i + 1].startSec <= s.endSec;
      const own = Math.max(starts[i] + (s.endSec - s.startSec), speechEnd);
      return { ...s, startSec: starts[i], endSec: next > starts[i] ? (joined ? next : Math.min(own, next)) : own };
    })
    .sort((a, b) => a.startSec - b.startSec);
  return { ...timeline, segments, durationSec: Math.max(scene.durationMs / 1000, ...segments.map((s) => s.endSec)) };
}
