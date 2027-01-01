/**
 * Key phrases: a few words of the sentence, shown in the picture when they are said. Six looks,
 * each with its own way of coming in. This file is the list of looks and the check of stored
 * values; timing.ts says when and how a phrase moves, draw.ts draws it.
 * See docs/Cinematic-Animation.md#key-phrases.
 */
import type { CinemaColor } from "@/types/cinema";

export type PhraseLookId = "stamp" | "ribbon" | "tag" | "number" | "note" | "two-tone";
export type PhraseEntry = "slam" | "unroll" | "slide" | "pop" | "write" | "rise";
export type PhraseArrow = "none" | "down-left" | "down-right" | "up-left" | "up-right";

export interface PhraseLook {
  id: PhraseLookId;
  label: string;
  note: string;
  /** Words of a sentence that make a picture story's rules pick this look. */
  words: readonly string[];
  entry: PhraseEntry;
  /** How long it takes to come in, in ms. With words that come one by one, this is for each word. */
  ms: number;
  /** Ahead of the word, in ms, when a new phrase of this look starts: so its entry lands on the word. */
  lead?: number;
  /** The look's own colour: the box of a stamp, ribbon or tag, the letters of a number or a note, the second colour of two colours. */
  color: CinemaColor;
  /** The letters on a box; the first colour of two colours. */
  textColor: CinemaColor;
  /** Degrees; a minus leans the start of the line down. */
  tilt: number;
  weight: number;
  /** Written in the handwriting font. */
  hand: boolean;
  /** Letters in a line before it breaks. */
  maxChars: number;
  /** Size against the other looks. */
  scale: number;
  /** Where its middle goes when nobody chose, in percent of the picture. */
  x: number;
  y: number;
  /** Its words come one after the other, not all at once. */
  oneByOne: boolean;
}

export const PHRASE_LOOKS: readonly PhraseLook[] = [
  {
    id: "stamp", label: "Stamp", note: "A tilted red stamp that lands with a thud: a verdict on what is shown",
    words: ["ممنوع", "مرفوض", "غلط", "خطأ", "فشل", "قلب", "قلبت", "أبدا", "مستحيل", "never", "wrong", "failed", "forbidden"],
    entry: "slam", ms: 260, lead: 250, color: "danger", textColor: "white", tilt: -9, weight: 800, hand: false, maxChars: 12, scale: 1.15, x: 26, y: 26, oneByOne: false,
  },
  {
    id: "ribbon", label: "Ribbon", note: "A red ribbon that unrolls across a corner: the result in two words",
    words: ["نتيجة", "النتيجة", "نجح", "نجحت", "فاز", "خسر", "انتهى", "result", "won", "lost"],
    entry: "unroll", ms: 420, color: "danger", textColor: "white", tilt: -7, weight: 700, hand: false, maxChars: 18, scale: 0.95, x: 24, y: 24, oneByOne: false,
  },
  {
    id: "tag", label: "Tag with an arrow", note: "A small label in the ink's colour, and an arrow that draws itself toward what it names",
    words: ["مجموعة", "المجموعة", "اسمه", "اسمها", "يسمى", "تسمى", "هذا", "هذه", "ده", "دي", "group", "called", "this"],
    entry: "slide", ms: 560, color: "ink", textColor: "surface", tilt: 0, weight: 600, hand: false, maxChars: 24, scale: 0.72, x: 72, y: 20, oneByOne: false,
  },
  {
    id: "number", label: "Number with its unit", note: "A big number and what it counts, in one colour",
    words: ["%", "دقيقة", "دقايق", "دقائق", "ثانية", "ثواني", "ساعة", "يوم", "مرة", "مرات", "نسبة", "percent", "minutes", "seconds", "times"],
    entry: "pop", ms: 300, color: "danger", textColor: "ink", tilt: 0, weight: 800, hand: false, maxChars: 16, scale: 1.1, x: 50, y: 20, oneByOne: false,
  },
  {
    id: "note", label: "Handwritten note", note: "A green note written by hand as it is said, with a line under it",
    words: ["مسموح", "ممكن", "تمام", "صح", "ينفع", "الحل", "allowed", "right", "yes", "solution"],
    entry: "write", ms: 320, color: "ok", textColor: "ok", tilt: -4, weight: 700, hand: true, maxChars: 14, scale: 1, x: 76, y: 24, oneByOne: true,
  },
  {
    id: "two-tone", label: "Two colours", note: "Plain heavy words that rise one by one, with the key word in a second colour",
    words: [],
    entry: "rise", ms: 240, color: "danger", textColor: "ink", tilt: 0, weight: 800, hand: false, maxChars: 16, scale: 1.2, x: 50, y: 18, oneByOne: true,
  },
];

/** The ids a shot of a picture story may name (docs/Picture-Stories.md). */
export const PHRASE_LOOK_IDS: readonly PhraseLookId[] = PHRASE_LOOKS.map((l) => l.id);

/** A look by its id; an id nobody knows gets two colours, the plainest. */
export const phraseLook = (id: string): PhraseLook => PHRASE_LOOKS.find((l) => l.id === id) ?? PHRASE_LOOKS[PHRASE_LOOKS.length - 1];

export const PHRASE_ARROWS: readonly { id: PhraseArrow; label: string }[] = [
  { id: "down-left", label: "Down and left" },
  { id: "down-right", label: "Down and right" },
  { id: "up-left", label: "Up and left" },
  { id: "up-right", label: "Up and right" },
  { id: "none", label: "No arrow" },
];

export const PHRASE_COLORS: readonly { id: CinemaColor; label: string }[] = [
  { id: "danger", label: "Red" },
  { id: "ok", label: "Green" },
  { id: "marker", label: "Marker yellow" },
  { id: "accent", label: "Accent" },
  { id: "ink", label: "Ink" },
  { id: "surface", label: "Surface" },
  { id: "white", label: "White" },
  { id: "black", label: "Black" },
];

export const PHRASE_LIMITS = { text: 80, size: [0.5, 2.5], tilt: [-30, 30], leadMs: [-500, 1000], holdMs: 2600 } as const;

/** What the timeline keeps for one key phrase. Everything but the text and the look is a change to the look. */
export interface PhrasePayload {
  text: string;
  look: PhraseLookId;
  /** The spoken word that brings it in: its place among the words said in the scene, and the word itself, so a remade voice still finds it. Missing: it comes in when its clip starts. */
  cue?: { wordIndex: number; word: string };
  /** How long before that word it starts to come in, in ms; a minus is after. */
  leadMs: number;
  /** Its middle, in percent of the picture. Missing: the look's own place. */
  x?: number;
  y?: number;
  size: number;
  tilt?: number;
  color?: CinemaColor;
  textColor?: CinemaColor;
  /** Which of its words takes the second colour, from 0 (two colours). Missing: the last. */
  accent?: number;
  /** Where the arrow of a tag points. */
  arrow?: PhraseArrow;
  /** Its words come when the voice says them, when the voice says these words. Missing: as the look does. */
  oneByOne?: boolean;
}

/**
 * A phrase ready to draw. The first four fields are what a picture story gives
 * (`PhraseParams` in types/story.ts); the rest are the studio's own settings.
 */
export interface PhraseParams {
  text: string;
  look: string;
  accent?: number;
  /** How long it is shown from the moment it comes in, in ms. */
  showMs: number;
  x?: number;
  y?: number;
  size?: number;
  tilt?: number;
  color?: CinemaColor;
  textColor?: CinemaColor;
  arrow?: PhraseArrow;
  /** When each word comes, in ms from the moment the phrase comes in. Missing: as the look does. */
  wordMs?: number[];
  /** For the small unevenness of a stamp and a hand-drawn line. */
  seed?: number;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const range = (v: unknown, [lo, hi]: readonly [number, number], fallback: number) => (finite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const color = (v: unknown): CinemaColor | undefined => (PHRASE_COLORS.some((c) => c.id === v) ? (v as CinemaColor) : undefined);

/** The words of a phrase: no control characters, single spaces, at most 80 letters. */
export const cleanPhraseText = (v: unknown): string =>
  typeof v === "string"
    ? Array.from(v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim())
        .slice(0, PHRASE_LIMITS.text)
        .join("")
    : "";

export const phraseWords = (text: string): string[] => text.trim().split(/\s+/).filter(Boolean);

/** A stored phrase with every value in range; null when it is not a phrase. */
export function cleanPhrase(raw: unknown): PhrasePayload | null {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!o || !PHRASE_LOOK_IDS.includes(o.look as PhraseLookId)) return null;
  const text = cleanPhraseText(o.text);
  const cue = o.cue && typeof o.cue === "object" ? (o.cue as Record<string, unknown>) : null;
  const out: PhrasePayload = { text, look: o.look as PhraseLookId, leadMs: Math.round(range(o.leadMs, PHRASE_LIMITS.leadMs, 0)), size: range(o.size, PHRASE_LIMITS.size, 1) };
  if (cue && Number.isInteger(cue.wordIndex) && (cue.wordIndex as number) >= 0) out.cue = { wordIndex: cue.wordIndex as number, word: cleanPhraseText(cue.word).slice(0, 40) };
  if (finite(o.x) && finite(o.y)) {
    out.x = range(o.x, [0, 100], 50);
    out.y = range(o.y, [0, 100], 50);
  }
  if (finite(o.tilt)) out.tilt = range(o.tilt, PHRASE_LIMITS.tilt, 0);
  const main = color(o.color);
  if (main) out.color = main;
  const letters = color(o.textColor);
  if (letters) out.textColor = letters;
  if (Number.isInteger(o.accent) && (o.accent as number) >= 0 && (o.accent as number) < Math.max(1, phraseWords(text).length)) out.accent = o.accent as number;
  if (PHRASE_ARROWS.some((a) => a.id === o.arrow)) out.arrow = o.arrow as PhraseArrow;
  if (typeof o.oneByOne === "boolean") out.oneByOne = o.oneByOne;
  return out;
}

/** Whether a value is a phrase the drawing can take (the manifest's check). */
export function isPhraseParams(v: unknown): v is PhraseParams {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  return !!o && typeof o.text === "string" && typeof o.look === "string" && finite(o.showMs) && o.showMs >= 0 && (o.wordMs === undefined || (Array.isArray(o.wordMs) && o.wordMs.every(finite)));
}

const NUMBER = /^[+\-−]?[0-9\u0660-\u0669\u06F0-\u06F9]+([.,٫][0-9\u0660-\u0669\u06F0-\u06F9]+)?[%٪]?$/;

/** The number of a phrase and what it counts: "15 دقيقة فقط" is 15 and "دقيقة فقط". Without a number, the first word stands in. */
export function splitNumber(text: string): { number: string; unit: string } {
  const words = phraseWords(text);
  const at = Math.max(0, words.findIndex((w) => NUMBER.test(w)));
  return { number: words[at] ?? "", unit: words.filter((_, i) => i !== at).join(" ") };
}
