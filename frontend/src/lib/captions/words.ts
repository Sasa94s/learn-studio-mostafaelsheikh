/**
 * Word timings: grouping Whisper's words into caption cues, finding filler
 * words and the word to highlight in a dynamic caption.
 */
import type { CaptionCue, CaptionWord } from "@/types/captions";

export interface CueRules {
  /** The preset's `maxCharsPerCaptionLine`. */
  maxCharsPerLine: number;
  /** Lines per cue on screen; two is the subtitle norm. */
  maxLines: number;
  maxDurationSec: number;
  /** A pause at least this long always starts a new cue. */
  breakOnPauseSec: number;
}

export const DEFAULT_CUE_RULES: Omit<CueRules, "maxCharsPerLine"> = {
  maxLines: 2,
  maxDurationSec: 6,
  breakOnPauseSec: 0.7,
};

const SENTENCE_END = /[.!?؟。…]$/;

function chars(text: string): number {
  return Array.from(text).length;
}

/** Groups words into cues by length, duration, pauses and sentence ends. */
export function cuesFromWords(words: CaptionWord[], rules: CueRules, idPrefix = "cue"): CaptionCue[] {
  const maxChars = rules.maxCharsPerLine * rules.maxLines;
  const cues: CaptionCue[] = [];
  let current: CaptionWord[] = [];
  const flush = () => {
    if (current.length === 0) return;
    cues.push({
      id: `${idPrefix}-${cues.length + 1}`,
      startSec: current[0].startSec,
      endSec: current[current.length - 1].endSec,
      text: current.map((w) => w.text).join(" "),
      words: current,
    });
    current = [];
  };
  for (const word of words) {
    if (current.length > 0) {
      const last = current[current.length - 1];
      const text = [...current, word].map((w) => w.text).join(" ");
      const tooLong = chars(text) > maxChars;
      const tooSlow = word.endSec - current[0].startSec > rules.maxDurationSec;
      const pause = word.startSec - last.endSec >= rules.breakOnPauseSec;
      if (tooLong || tooSlow || pause || SENTENCE_END.test(last.text)) flush();
    }
    current.push(word);
  }
  flush();
  return cues;
}

/**
 * Common Egyptian Arabic and English fillers and hesitations, compared after normalizing.
 * "آه" (yes) and "إيه" (what) are left out on purpose: in Egyptian Arabic they are real words.
 */
export const FILLER_WORDS: readonly string[] = [
  "يعني",
  "اممم",
  "امم",
  "ااه",
  "بقى",
  "um",
  "umm",
  "uh",
  "uhh",
  "erm",
  "hmm",
  "like",
];

/** Lower-cases, drops punctuation and Arabic diacritics and tatweel, and squeezes repeated letters to two. */
export function normalizeWord(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .replace(/(.)\1{2,}/gu, "$1$1");
}

const FILLER_SET = new Set(FILLER_WORDS.map(normalizeWord));

/** Words that are fillers. "like" and "يعني" are only fillers between pauses, not in a sentence. */
export function markFillers(words: CaptionWord[], pauseSec = 0.25): CaptionWord[] {
  const context = new Set(["like", "يعني", "بقى"].map(normalizeWord));
  return words.map((w, i) => {
    const norm = normalizeWord(w.text);
    if (!FILLER_SET.has(norm)) return { ...w, filler: false };
    if (!context.has(norm)) return { ...w, filler: true };
    const prev = words[i - 1];
    const next = words[i + 1];
    const pauseBefore = !prev || w.startSec - prev.endSec >= pauseSec;
    const pauseAfter = !next || next.startSec - w.endSec >= pauseSec;
    return { ...w, filler: pauseBefore || pauseAfter };
  });
}

/** The index of the word being spoken at `timeSec` in a cue, or -1 between words. */
export function activeWordIndex(cue: CaptionCue, timeSec: number): number {
  const words = cue.words ?? [];
  for (let i = 0; i < words.length; i++) {
    if (timeSec >= words[i].startSec && timeSec < words[i].endSec) return i;
  }
  // Keep the last word lit through a short gap so the highlight doesn't flicker.
  for (let i = words.length - 1; i >= 0; i--) {
    if (timeSec >= words[i].endSec) return i;
  }
  return -1;
}

/** The cue on screen at `timeSec`, if any. */
export function cueAt(cues: CaptionCue[], timeSec: number): CaptionCue | undefined {
  return cues.find((c) => timeSec >= c.startSec && timeSec < c.endSec);
}
