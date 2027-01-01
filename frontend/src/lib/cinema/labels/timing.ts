/**
 * When a key phrase comes in, and how it moves. Pure: the spoken words and a time go in, numbers
 * come out. The word that brings a phrase in is read from the voice's own word times.
 */
import type { SubtitleWord } from "@/types/cinema";
import type { Clip, Scene } from "@/types/timeline";
import { clipEnd } from "@/lib/timeline";
import { backOut, ease } from "@/lib/motion/easing";
import { narrationClips } from "@/lib/voice/narration";
import { clamp, smoothstep } from "../interpolate";
import { hashSeed } from "../random";
import { wordWeight } from "../subtitles";
import { phraseLook, phraseWords, type PhraseLook, type PhraseParams, type PhrasePayload } from "./looks";

/** A phrase fades out over its last moments. */
export const PHRASE_OUT_MS = 200;
/** It is always shown at least this long after its word, even when the clip ends sooner. */
const MIN_SHOW_MS = 400;

export const bareWord = (w: string) => w.toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[^\p{L}\p{N}%٪]/gu, "");

/**
 * The words said in a scene, in the scene's own time and in the order they are said. A cue's
 * `wordIndex` counts in this list.
 */
export function sceneWords(scene: Scene): SubtitleWord[] {
  const heard = new Set(scene.tracks.filter((t) => !t.hidden && !t.muted).flatMap((t) => t.clips.map((c) => c.id)));
  return narrationClips(scene).flatMap((c) => {
    if (!heard.has(c.id) || c.freeze) return [];
    const at = (ms: number) => Math.round(c.startMs + (ms - c.sourceInMs) / c.speed);
    return (c.narration.words ?? []).map((w) => ({ text: w.text, startMs: Math.max(c.startMs, at(w.startMs)), endMs: Math.min(clipEnd(c), at(w.endMs)) })).filter((w) => w.endMs > w.startMs);
  });
}

/** The word a cue means: the one at its place when it is still that word, otherwise the nearest place that says it. */
export function cueIndex(cue: NonNullable<PhrasePayload["cue"]>, words: readonly { text: string }[]): number {
  const want = bareWord(cue.word);
  if (!want) return cue.wordIndex < words.length ? cue.wordIndex : -1;
  if (words[cue.wordIndex] && bareWord(words[cue.wordIndex].text) === want) return cue.wordIndex;
  let best = -1;
  words.forEach((w, i) => {
    if (bareWord(w.text) === want && (best < 0 || Math.abs(i - cue.wordIndex) < Math.abs(best - cue.wordIndex))) best = i;
  });
  return best;
}

/** The words said while a clip is on, each with its place in the scene: what the panel offers as cues. */
export function cueChoices(scene: Scene, clip: Pick<Clip, "startMs" | "durationMs">): { wordIndex: number; word: string; startMs: number }[] {
  return sceneWords(scene).flatMap((w, wordIndex) => (w.startMs >= clip.startMs && w.startMs < clip.startMs + clip.durationMs ? [{ wordIndex, word: w.text, startMs: w.startMs }] : []));
}

export interface TimedPhrase {
  /** When the phrase starts to come in, in ms from the start of its clip. */
  inMs: number;
  phrase: PhraseParams;
}

/**
 * A phrase clip made ready to draw. `words` are the scene's words in the scene's time; `heard`
 * are the same words as the picture hears them (fitted to the sound), when that is known, so the
 * phrase lands where the lips do.
 */
export function timePhrase(clip: Pick<Clip, "id" | "startMs" | "durationMs">, payload: PhrasePayload, words: readonly SubtitleWord[], heard: readonly SubtitleWord[] = words): TimedPhrase {
  const look = phraseLook(payload.look);
  const fit = (w: SubtitleWord) => {
    const same = heard.filter((h) => bareWord(h.text) === bareWord(w.text) && Math.abs(h.startMs - w.startMs) <= 400);
    return same.reduce((best, h) => (Math.abs(h.startMs - w.startMs) < Math.abs(best.startMs - w.startMs) ? h : best), same[0] ?? w).startMs;
  };
  const at = payload.cue ? cueIndex(payload.cue, words) : -1;
  const cued = at >= 0 && words[at].startMs >= clip.startMs && words[at].startMs < clip.startMs + clip.durationMs;
  const wordAt = cued ? fit(words[at]) - clip.startMs : 0;
  const inMs = Math.round(clamp(cued ? wordAt - payload.leadMs : 0, 0, Math.max(0, clip.durationMs - MIN_SHOW_MS)));
  const own = phraseWords(payload.text);
  let wordMs: number[] | undefined;
  // One by one with the voice: only when the voice says the phrase's own words, from the cue on.
  if ((payload.oneByOne ?? look.oneByOne) && cued && own.every((w, i) => words[at + i] && bareWord(words[at + i].text) === bareWord(w))) {
    let last = 0;
    wordMs = own.map((_, i) => (last = Math.max(last, Math.round(fit(words[at + i]) - clip.startMs - payload.leadMs - inMs))));
  } else if (payload.oneByOne === false) wordMs = own.map(() => 0);
  const { text, accent, x, y, size, tilt, color, textColor, arrow } = payload;
  const phrase: PhraseParams = { text, look: payload.look, showMs: Math.max(0, clip.durationMs - inMs), size, seed: hashSeed(clip.id) };
  Object.assign(phrase, Object.fromEntries(Object.entries({ accent, x, y, tilt, color, textColor, arrow, wordMs }).filter(([, v]) => v !== undefined)));
  return { inMs, phrase };
}

/** When each word of a phrase comes when nothing timed them: at once, or one after the other at the look's own pace. */
export function ownWordMs(look: PhraseLook, words: readonly string[]): number[] {
  if (!look.oneByOne) return words.map(() => 0);
  let at = 0;
  return words.map((w) => {
    const from = at;
    at += look.entry === "write" ? 70 * wordWeight(w) : 120;
    return Math.round(from);
  });
}

export interface PhrasePose {
  /** Nothing is drawn. */
  hidden: boolean;
  /** The whole phrase. */
  alpha: number;
  scale: number;
  /** Added to the look's tilt, in degrees. */
  rotate: number;
  /** A shift in letter heights. */
  dx: number;
  dy: number;
  /** How much of the box is there: a ribbon unrolls from the side the reading starts on. */
  reveal: number;
  /** The letters on a box. */
  text: number;
  /** The arrow of a tag or the line under a note, drawn so far. */
  line: number;
  /** Each word; `since` is how long ago it came, in ms. */
  words: { alpha: number; dy: number; scale: number; reveal: number; since: number }[];
}

/** How a phrase looks `t` ms after it came in. Negative before it. */
export function phrasePose(p: Pick<PhraseParams, "look" | "showMs" | "wordMs">, t: number, wordCount: number, words?: readonly string[]): PhrasePose {
  const look = phraseLook(p.look);
  const list = words ?? Array.from({ length: wordCount }, () => "كلمة");
  const times = p.wordMs && p.wordMs.length === wordCount ? p.wordMs : ownWordMs(look, list);
  const still = { alpha: 1, dy: 0, scale: 1, reveal: 1, since: 0 };
  const pose: PhrasePose = { hidden: t < 0 || t >= p.showMs, alpha: 1, scale: 1, rotate: 0, dx: 0, dy: 0, reveal: 1, text: 1, line: 1, words: times.map((at) => ({ ...still, since: t - at })) };
  if (pose.hidden) return { ...pose, alpha: 0 };
  const out = smoothstep(p.showMs - PHRASE_OUT_MS, p.showMs, t);
  pose.alpha = 1 - out;
  pose.scale = 1 - 0.06 * out;
  const lastWord = times.length ? Math.max(...times) : 0;
  switch (look.entry) {
    case "slam": {
      // It falls from above the page, hits, and the page gives a little.
      const hit = 150;
      const fall = clamp(t / hit, 0, 1);
      pose.scale *= 1.9 - 0.9 * fall * fall;
      pose.alpha *= clamp(t / 60, 0, 1);
      pose.rotate = 7 * (1 - fall);
      if (t > hit) {
        const after = t - hit;
        pose.scale *= 1 - 0.09 * Math.exp(-after / 70) * Math.cos(after / 24);
        pose.dx = 0.07 * Math.exp(-after / 60) * Math.sin(after / 11);
      }
      break;
    }
    case "unroll":
      pose.reveal = ease("brand", t / look.ms);
      pose.text = clamp((t - look.ms * 0.45) / (look.ms * 0.4), 0, 1);
      break;
    case "slide": {
      const k = ease("ease-out", t / 240);
      pose.alpha *= k;
      pose.dy = -0.5 * (1 - k);
      pose.line = ease("ease-in-out", (t - 180) / (look.ms - 180));
      break;
    }
    case "pop":
      pose.scale *= 0.45 + 0.55 * backOut(t / look.ms);
      pose.alpha *= clamp(t / 80, 0, 1);
      break;
    case "write":
      pose.words = times.map((at, i) => ({ ...still, since: t - at, alpha: t >= at ? 1 : 0, reveal: clamp((t - at) / Math.max(120, 70 * wordWeight(list[i])), 0, 1) }));
      pose.line = ease("ease-in-out", (t - lastWord - 260) / look.ms);
      break;
    case "rise":
      pose.words = times.map((at) => {
        const k = ease("ease-out", (t - at) / look.ms);
        return { alpha: clamp((t - at) / (look.ms * 0.6), 0, 1), dy: 0.5 * (1 - k), scale: 1, reveal: 1, since: t - at };
      });
      break;
  }
  return pose;
}

/** The extra size of the coloured word of two colours, a moment after it comes: a small pop. */
export const accentPop = (sinceMs: number) => (sinceMs <= 0 ? 0 : 0.16 * Math.exp(-sinceMs / 160) * Math.sin(Math.min(Math.PI, sinceMs / 60)));

/** How long a phrase moves while it comes in, in ms: what a still-picture check counts as motion. */
export function phraseMoveMs(lookId: string, text: string): number {
  const look = phraseLook(lookId);
  const own = ownWordMs(look, phraseWords(text));
  return Math.round((own.length ? Math.max(...own) : 0) + look.ms + (look.entry === "write" ? 260 + look.ms : 0));
}
