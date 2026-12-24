/**
 * Arabic lip-sync: letters to Oculus visemes, for Egyptian Arabic with English tech terms.
 *
 * TalkingHead ships lip-sync for English, German, French, Finnish and a few other languages,
 * but not Arabic, so the studio makes the visemes itself and hands them to the player
 * (TalkingHead's `speakAudio` accepts ready visemes). See docs/Avatar-Motion.md.
 *
 * Written Arabic usually leaves out short vowels. Between two consonants with no vowel mark,
 * a short neutral vowel ("E") is inserted, so the mouth does not stay shut through a word.
 */
import type { MotionStyleSettings, VisemeKey, Viseme, WordTiming } from "@/types/avatarMotion";

type Dialect = "egyptian" | "msa";

/** What the lips say: a viseme, or two that Oculus has no name for: the open breath of ه and ح, and ل, whose tongue is seen. */
export type LipSound = Viseme | "HH" | "LL";

const ARABIC_CONSONANTS: Record<string, LipSound> = {
  "ب": "PP",
  "م": "PP",
  "ف": "FF",
  "ث": "TH",
  "ذ": "TH",
  "ظ": "TH",
  "ت": "DD",
  "د": "DD",
  "ط": "DD",
  "ض": "DD",
  "ن": "nn",
  "ل": "LL",
  "س": "SS",
  "ص": "SS",
  "ز": "SS",
  "ش": "CH",
  "ج": "CH",
  "ر": "RR",
  "ك": "kk",
  "ق": "kk",
  "غ": "kk",
  "خ": "kk",
  "ه": "HH",
  "ح": "HH",
  "ع": "HH",
  "ء": "HH",
  "ئ": "I",
  "ؤ": "U",
  "پ": "PP",
  "ڤ": "FF",
  "چ": "CH",
  "گ": "kk",
};

/** Egyptian speech has no tongue between the teeth: "الثانية" is said "السانية". */
const EGYPTIAN: Record<string, LipSound> = { "ج": "kk", "ث": "SS", "ذ": "SS", "ظ": "SS" };

/** Letters that are vowels (or vowel-like) on their own. */
const ARABIC_VOWEL_LETTERS: Record<string, Viseme> = {
  "ا": "aa",
  "أ": "aa",
  "إ": "I",
  "آ": "aa",
  "ى": "aa",
  "ة": "aa",
  "و": "U",
  "ي": "I",
};

const HARAKAT: Record<string, Viseme | "none" | "double"> = {
  "\u064E": "aa", // fatha
  "\u0650": "I", // kasra
  "\u064F": "U", // damma
  "\u0652": "none", // sukun
  "\u0651": "double", // shadda
  "\u064B": "aa", // fathatan
  "\u064D": "I", // kasratan
  "\u064C": "U", // dammatan
  "\u0670": "aa", // dagger alif
};

const TANWEEN = new Set(["\u064B", "\u064C", "\u064D"]);

const ENGLISH_DIGRAPHS: [string, Viseme][] = [
  ["th", "TH"],
  ["sh", "CH"],
  ["ch", "CH"],
  ["ph", "FF"],
  ["ck", "kk"],
  ["ng", "nn"],
  ["oo", "U"],
  ["ee", "I"],
  ["ea", "I"],
  ["ou", "aa"],
  ["ow", "O"],
];

const ENGLISH_LETTERS: Record<string, LipSound> = {
  a: "aa",
  e: "E",
  i: "I",
  o: "O",
  u: "U",
  y: "I",
  b: "PP",
  m: "PP",
  p: "PP",
  f: "FF",
  v: "FF",
  t: "DD",
  d: "DD",
  k: "kk",
  c: "kk",
  g: "kk",
  q: "kk",
  x: "SS",
  h: "HH",
  j: "CH",
  s: "SS",
  z: "SS",
  n: "nn",
  l: "LL",
  r: "RR",
  w: "U",
};

/** Egyptian digit names, so numbers move the mouth too. */
const DIGITS: Record<string, string> = {
  "0": "صفر",
  "1": "واحد",
  "2": "اتنين",
  "3": "تلاتة",
  "4": "اربعة",
  "5": "خمسة",
  "6": "ستة",
  "7": "سبعة",
  "8": "تمانية",
  "9": "تسعة",
};

const ARABIC_INDIC: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
};

/** Relative length of each mouth shape (1 = average), from TalkingHead's measured tables. */
export const VISEME_DURATION: Record<Viseme, number> = {
  sil: 1,
  aa: 0.95,
  E: 0.9,
  I: 0.92,
  O: 0.96,
  U: 0.95,
  PP: 1.08,
  FF: 1,
  TH: 1,
  DD: 1.05,
  kk: 1.21,
  CH: 1.2,
  SS: 1.23,
  nn: 0.88,
  RR: 0.88,
};

const VOWELS = new Set<LipSound>(["aa", "E", "I", "O", "U"]);

/** Shapes where the lips touch or the teeth meet the lip; always fully formed. */
const CLOSED = new Set<Viseme>(["PP", "FF"]);

/** Spells digits as words. */
function expandDigits(word: string): string {
  const latin = [...word].map((c) => ARABIC_INDIC[c] ?? c).join("");
  if (!/[0-9]/.test(latin)) return word;
  return latin.replace(/[0-9]/g, (d) => ` ${DIGITS[d]} `).trim();
}

interface Segment {
  viseme: LipSound;
  vowel: boolean;
  /** Vowel mark on a consonant, or "none" for sukun. */
  mark?: Viseme | "none";
  doubled: boolean;
  tanween: boolean;
}

function arabicWordVisemes(word: string, dialect: Dialect): LipSound[] {
  const segs: Segment[] = [];
  for (const ch of word) {
    const mark = HARAKAT[ch];
    const last = segs[segs.length - 1];
    if (mark) {
      if (!last) continue;
      if (mark === "double") last.doubled = true;
      else {
        last.mark = mark;
        if (TANWEEN.has(ch)) last.tanween = true;
      }
      continue;
    }
    const consonant = (dialect === "egyptian" ? EGYPTIAN[ch] : undefined) ?? ARABIC_CONSONANTS[ch];
    if (consonant) {
      segs.push({ viseme: consonant, vowel: VOWELS.has(consonant), doubled: false, tanween: false });
      continue;
    }
    const vowel = ARABIC_VOWEL_LETTERS[ch];
    if (vowel) {
      // A long vowel after a short one of the same shape just lengthens it.
      if (last && last.vowel && last.viseme === vowel) continue;
      segs.push({ viseme: vowel, vowel: true, doubled: false, tanween: false });
    }
  }
  const out: LipSound[] = [];
  segs.forEach((seg, i) => {
    out.push(seg.viseme);
    if (seg.doubled && !seg.vowel) out.push(seg.viseme);
    if (seg.vowel) return;
    if (seg.mark && seg.mark !== "none") {
      out.push(seg.mark);
      if (seg.tanween) out.push("nn");
      return;
    }
    // No written vowel: a short neutral vowel before another consonant, except after sukun.
    const next = segs[i + 1];
    if (seg.mark !== "none" && next && !next.vowel) out.push("E");
  });
  return out;
}

function englishWordVisemes(word: string): LipSound[] {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  const out: LipSound[] = [];
  let i = 0;
  while (i < w.length) {
    const pair = ENGLISH_DIGRAPHS.find(([g]) => w.startsWith(g, i));
    if (pair) {
      out.push(pair[1]);
      i += pair[0].length;
      continue;
    }
    const v = ENGLISH_LETTERS[w[i]];
    // A final silent "e" ("code", "cache") does not open the mouth.
    if (v && !(w[i] === "e" && i === w.length - 1 && w.length > 2)) {
      if (out[out.length - 1] !== v) out.push(v);
    }
    i++;
  }
  return out;
}

const oculus = (sound: LipSound): Viseme => (sound === "HH" ? "kk" : sound === "LL" ? "nn" : sound);

/** Mouth shapes for one word, Arabic or English, in the names TalkingHead knows. */
export function wordToVisemes(word: string, dialect: Dialect = "egyptian"): Viseme[] {
  return wordToLipSounds(word, dialect).map(oculus);
}

function wordToLipSounds(word: string, dialect: Dialect): LipSound[] {
  const expanded = expandDigits(word.trim());
  const parts = expanded.split(/\s+/).filter(Boolean);
  const out: LipSound[] = [];
  for (const part of parts) {
    if (/[\u0600-\u06FF]/.test(part)) out.push(...arabicWordVisemes(part.replace(/\u0640/g, ""), dialect));
    else out.push(...englishWordVisemes(part));
  }
  return out;
}

/**
 * The sounds of timed words. Each word's sounds share its duration by their relative lengths; a
 * word that is long for its letters is spoken at most 200 ms a sound and the rest is held as the
 * last one, as TalkingHead does.
 */
export function lipSoundsForWords(words: Pick<WordTiming, "word" | "startMs" | "durationMs">[], dialect: Dialect = "egyptian"): { sound: LipSound; startMs: number; durationMs: number }[] {
  const out: { sound: LipSound; startMs: number; durationMs: number }[] = [];
  for (const w of words) {
    const sounds = wordToLipSounds(w.word, dialect);
    if (!sounds.length || w.durationMs <= 0) continue;
    const spoken = Math.min(w.durationMs, sounds.length * 200);
    const total = sounds.reduce((s, v) => s + VISEME_DURATION[oculus(v)], 0);
    let t = w.startMs;
    for (const sound of sounds) {
      const d = (VISEME_DURATION[oculus(sound)] / total) * spoken;
      out.push({ sound, startMs: Math.round(t), durationMs: Math.max(20, Math.round(d)) });
      t += d;
    }
  }
  return out;
}

/** Viseme keyframes for timed words, for TalkingHead. */
export function visemesForWords(words: WordTiming[], style: Pick<MotionStyleSettings, "lipStrength">, dialect: Dialect = "egyptian"): VisemeKey[] {
  const level = 0.35 + 0.65 * style.lipStrength;
  return lipSoundsForWords(words, dialect).map(({ sound, startMs, durationMs }) => {
    const viseme = oculus(sound);
    return { viseme, startMs, durationMs, weight: CLOSED.has(viseme) ? 0.9 : Math.round(level * 100) / 100 };
  });
}
