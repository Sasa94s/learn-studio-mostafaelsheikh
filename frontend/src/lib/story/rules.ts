/**
 * The rules that turn a script into the shots of a picture story: where a sentence is cut, what a
 * shot does in the story, who is in it and how they stand, which things and which place, the key
 * phrase and the number. Pure: the same script gives the same shots. The author changes anything
 * by hand afterwards, and the rules leave those parts alone (`byHand`).
 *
 * The lists of figures, props, places, looks and numbers come from parts.ts, and their `words` say
 * which sentences pick them, so a piece that brings more drawings brings their words with them.
 */
import type { ShotFigure, ShotNumber, ShotPart, ShotPhrase, ShotProp, Story, StoryBeat, StoryFeeling, StoryOption, StoryParts, StoryShot } from "@/types/story";
import { STORY_PARTS } from "./parts";

// ------------------------------------------------------------------ words

/** A word as the rules compare it: no diacritics, no tatweel, one form of alef, lower case. */
export const plain = (word: string): string =>
  word
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/^[^\p{L}\p{N}%٪]+|[^\p{L}\p{N}%٪]+$/gu, "");

/** The words of a sentence, as they are written. The narrator's word times follow the same split. */
export const wordsOf = (text: string): string[] => text.trim().split(/\s+/).filter(Boolean);

const PREFIXES = ["وبال", "فبال", "وكال", "وال", "ولل", "فلل", "بال", "فال", "كال", "لل", "ال", "وب", "ول", "وك", "فب", "فل", "و", "ب", "ل", "ف", "ك"];

/** Whether a written word is this list word, also behind ال, و, ب, ل, ف or ك. */
function isWord(written: string, listed: string): boolean {
  if (written === listed) return true;
  if (!/[\u0600-\u06FF]/.test(written)) return false;
  return PREFIXES.some((p) => written.length > p.length + 1 && written.startsWith(p) && written.slice(p.length) === listed);
}

/** Where a sentence has one of these words: the index of its first word, or -1. A listed entry may be two words. */
export function findWord(words: string[], listed: readonly string[] | undefined): number {
  if (!listed?.length) return -1;
  const said = words.map(plain);
  let best = -1;
  for (const entry of listed) {
    const parts = wordsOf(entry).map(plain);
    for (let i = 0; i + parts.length <= said.length; i++) {
      if (parts.every((p, k) => isWord(said[i + k], p)) && (best < 0 || i < best)) best = i;
    }
  }
  return best;
}

const STOP = new Set(
  "في من على عن الى و او ثم بس لكن ان اللي الذي التي ده دي دا هو هي هم هما انت انتي انا احنا كان كانت يكون مع كل ما لا مش لم لن قد هذا هذه ذلك تلك بعد قبل عند لما لو هل يا كده علشان عشان لان حتى اي يعني بقى بقي جدا اوي قوي فيه فيها به بها له لها منه منها عليه عليها ليه ازاي the a an of to in on and or but is are was were it that this for with as at by be so very"
    .split(" ")
    .map(plain)
);
const isStop = (word: string) => STOP.has(plain(word)) || !plain(word);

// ------------------------------------------------------------------ cutting the script

const SOFT_BREAK = /[،,;؛:—–]$/;
const JOINERS = new Set(["و", "لكن", "بس", "عشان", "علشان", "لان", "ثم", "فـ", "and", "but", "because", "so", "then"].map(plain));

/** A sentence longer than `maxWords` in pieces no longer than it, cut at a comma, else before a joining word, else in the middle. */
function cutLong(words: string[], maxWords: number): string[][] {
  if (words.length <= maxWords) return [words];
  const mid = words.length / 2;
  // A cut needs at least three words on each side, so no shot is a scrap.
  const places = words.map((_, i) => i).filter((i) => i >= 3 && i <= words.length - 3);
  const nearest = (ok: (i: number) => boolean) => places.filter(ok).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
  const at = nearest((i) => SOFT_BREAK.test(words[i - 1])) ?? nearest((i) => JOINERS.has(plain(words[i]))) ?? Math.round(mid);
  return [...cutLong(words.slice(0, at), maxWords), ...cutLong(words.slice(at), maxWords)];
}

/**
 * The script in sentences, one for each shot: cut at the end of a line and of a sentence, a long one
 * cut again, and a scrap of one or two words joined to the sentence before it.
 */
export function splitScript(text: string, maxWords: number): string[] {
  const out: string[] = [];
  for (const row of text.split(/\r?\n/)) {
    // The closing quote or bracket stays with its sentence.
    const sentences = row.replace(/([.!?؟۔…]+["»”)\]]*)\s+/g, "$1\n").split("\n");
    let first = true;
    for (const s of sentences) {
      const words = wordsOf(s);
      if (!words.length) continue;
      if (words.length <= 2 && !first && out.length) out[out.length - 1] = `${out[out.length - 1]} ${words.join(" ")}`;
      else for (const piece of cutLong(words, maxWords)) out.push(piece.join(" "));
      first = false;
    }
  }
  return out;
}

// ------------------------------------------------------------------ what a shot does

const BEAT_WORDS: [StoryBeat, string[]][] = [
  ["steps", ["خطوة", "خطوات", "اولا", "ثانيا", "ثالثا", "تانيا", "اول حاجة", "تاني حاجة", "تالت حاجة", "اخر حاجة", "step", "steps", "first", "second", "third", "finally"]],
  ["groups", ["مجموعة", "مجموعتين", "المجموعتين", "فريق", "الفريقين", "group", "groups"]],
  ["rule", ["قاعدة", "شرط", "بشرط", "لازم", "ممنوع", "مسموح", "rule", "condition", "must", "allowed"]],
  ["story", ["زمان", "يحكى", "حكاية", "قصة", "القرن", "قديما", "once", "story", "centuries", "legend"]],
  ["metaphor", ["زي", "كأن", "كانه", "كانها", "تخيل", "يشبه", "عامل زي", "like", "imagine", "as if"]],
  ["viewer", ["انت", "انتي", "حياتك", "جرب", "نفسك", "عندك", "يومك", "you", "your", "yourself", "try"]],
  ["problem", ["مشكلة", "قلق", "خوف", "توتر", "صعب", "بيعاني", "معاناة", "ازمة", "تعب", "problem", "struggle", "worry", "fear", "anxiety"]],
];

const NUMBER = /(\d+(?:[.,]\d+)?|[٠-٩]+(?:[٫.,][٠-٩]+)?)/;
const toNumber = (digits: string) => Number(digits.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[٫,]/g, "."));

/**
 * What a sentence does in the story. The first opens it; a number is a number; words such as
 * "step", "group", "imagine" or "you" say the rest; and a sentence that says nothing goes on with
 * the part it is in.
 */
export function beatOf(text: string, index: number, before: StoryBeat | undefined): StoryBeat {
  if (index === 0) return "hook";
  const words = wordsOf(text);
  if (NUMBER.test(text)) return "number";
  for (const [beat, listed] of BEAT_WORDS) if (findWord(words, listed) >= 0) return beat;
  // The opening is short: the story's problem comes right after it.
  if (!before || before === "hook") return index < 2 ? "hook" : "problem";
  return before;
}

// ------------------------------------------------------------------ the parts of a shot

const BEAT_POSES: Record<StoryBeat, string[]> = {
  hook: ["explain", "point"],
  problem: ["hold-head", "slump", "shrug"],
  groups: ["stand", "push"],
  rule: ["present", "point"],
  number: ["point", "stand"],
  metaphor: ["push", "think"],
  story: ["explain", "sit"],
  viewer: ["hands-on-chest", "point"],
  steps: ["walk", "point", "cheer"],
};
const BEAT_FEELING: Record<StoryBeat, StoryFeeling> = { hook: "surprised", problem: "worried", groups: "calm", rule: "calm", number: "happy", metaphor: "thinking", story: "calm", viewer: "happy", steps: "proud" };
const BEAT_PROP: Partial<Record<StoryBeat, string>> = { problem: "cloud", groups: "boxes", rule: "scroll", metaphor: "brain", story: "scroll", steps: "boxes" };
const BEAT_PLACE: Partial<Record<StoryBeat, string>> = { story: "old-room", viewer: "stage" };
const BEAT_LOOK: Partial<Record<StoryBeat, string>> = { story: "figure-scholar" };
const BEAT_PHRASE: Record<StoryBeat, string> = { hook: "stamp", problem: "tag", groups: "tag", rule: "note", number: "two-tone", metaphor: "two-tone", story: "two-tone", viewer: "two-tone", steps: "note" };

const FEELING_WORDS: [StoryFeeling, string[]][] = [
  ["dizzy", ["دوخة", "دايخ", "تايه", "متلخبط", "dizzy", "lost", "confused"]],
  ["worried", ["قلق", "قلقان", "خايف", "خوف", "توتر", "worry", "worried", "afraid", "anxious"]],
  ["angry", ["غضب", "غضبان", "متعصب", "زهق", "angry", "furious"]],
  ["sad", ["حزين", "زعلان", "حزن", "فشل", "خسر", "sad", "failed", "lost"]],
  ["surprised", ["مفاجاة", "اتفاجئ", "غريب", "عجيب", "surprise", "surprising", "strange"]],
  ["proud", ["نجح", "نجاح", "فخور", "كسب", "success", "proud", "won"]],
  ["happy", ["مبسوط", "سعيد", "فرحان", "ارتاح", "راحة", "happy", "relief", "relaxed"]],
  ["thinking", ["يفكر", "فكر", "تفكير", "سؤال", "think", "wonder", "question"]],
];

const pick = <T extends StoryOption>(list: readonly T[], words: string[]): { item: T; at: number } | null => {
  let best: { item: T; at: number } | null = null;
  for (const item of list) {
    const at = findWord(words, item.words);
    if (at >= 0 && (!best || at < best.at)) best = { item, at };
  }
  return best;
};

const has = (list: readonly StoryOption[], id: string | undefined): id is string => !!id && list.some((o) => o.id === id);

/**
 * The key words of a sentence: two to four in a row that say the most, never starting or ending on
 * a small word. The author marks their own with « » in the script.
 */
export function keyPhrase(words: string[]): { text: string; word: number } | null {
  let best: { score: number; from: number; n: number } | null = null;
  const weight = (w: string) => (isStop(w) ? 0 : 1 + Math.min(Array.from(plain(w)).length, 8) / 8);
  for (let n = 2; n <= 4; n++) {
    for (let from = 0; from + n <= words.length; from++) {
      const win = words.slice(from, from + n);
      // Key words stay inside one clause: they never run over a comma or a full stop.
      if (isStop(win[0]) || isStop(win[n - 1]) || win.some((w) => NUMBER.test(w)) || win.slice(0, -1).some((w) => /[،,;؛:.!?؟—–]$/.test(w))) continue;
      // Every small word inside costs; three words is the best length to read at a glance.
      const score = win.reduce((s, w) => s + weight(w), 0) / n - win.filter(isStop).length * 0.4 - Math.abs(n - 3) * 0.12;
      if (!best || score > best.score + 1e-9) best = { score, from, n };
    }
  }
  if (!best) {
    const one = words.findIndex((w) => !isStop(w) && !NUMBER.test(w));
    return one < 0 ? null : { text: clean(words[one]), word: one };
  }
  return { text: clean(words.slice(best.from, best.from + best.n).join(" ")), word: best.from };
}

/** A phrase without the sentence's punctuation around it. */
const clean = (text: string) => text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}%٪!؟?]+$/gu, "");

/** The number a sentence says in digits, with what it counts. */
export function numberIn(words: string[], parts: StoryParts = STORY_PARTS): ShotNumber | null {
  const at = words.findIndex((w) => NUMBER.test(w));
  if (at < 0) return null;
  const value = toNumber(NUMBER.exec(words[at])![1]);
  if (!Number.isFinite(value)) return null;
  const next = words[at + 1] ? plain(words[at + 1]) : "";
  const percent = /[%٪]/.test(words[at]) || next === "%" || next === "٪" || findWord(words.slice(at + 1, at + 4), ["في المية", "بالمية", "في الميه", "بالمئة", "في المئة", "percent"]) === 0;
  const unit = percent ? "%" : next && !isStop(next) ? clean(words[at + 1]) : "";
  const rest = words.filter((_, i) => i !== at && !(unit && !percent && i === at + 1));
  const kind = percent ? "bar" : (pick(parts.numbers.kinds, words)?.item.id ?? "count");
  return { kind: has(parts.numbers.kinds, kind) ? kind : parts.numbers.kinds[0].id, value, unit, label: keyPhrase(rest)?.text ?? "", word: at };
}

const setByHand = (shot: Pick<StoryShot, "byHand">, part: ShotPart) => !!shot.byHand?.includes(part);

/**
 * Chooses the parts of a shot the author has not set by hand, from its sentence, the shot before it
 * and the story's own choices.
 */
export function chooseParts(story: Pick<Story, "lead" | "place">, shot: StoryShot, index: number, before: StoryShot | undefined, parts: StoryParts = STORY_PARTS): StoryShot {
  const words = wordsOf(shot.text);
  const beat = setByHand(shot, "beat") ? shot.beat : beatOf(shot.text, index, before?.beat === "number" ? undefined : before?.beat);
  const next: StoryShot = { ...shot, beat };

  if (!setByHand(shot, "number")) {
    const number = beat === "number" ? numberIn(words, parts) : null;
    if (number) next.number = number;
    else delete next.number;
  }

  if (!setByHand(shot, "props")) {
    const found: { item: StoryParts["props"]["items"][number]; at: number }[] = [];
    for (const item of parts.props.items) {
      const at = findWord(words, item.words);
      if (at >= 0) found.push({ item, at });
    }
    found.sort((a, b) => a.at - b.at);
    // A number fills the picture: one thing beside it is enough.
    const room = next.number ? 1 : 2;
    let chosen = found.slice(0, room);
    const usual = BEAT_PROP[beat];
    if (!chosen.length && !next.number && has(parts.props.items, usual)) chosen = [{ item: parts.props.items.find((p) => p.id === usual)!, at: 0 }];
    // What is named in the first words is there when the shot opens.
    next.props = chosen.map(({ item, at }): ShotProp => ({ prop: item.id, motion: item.motions[0].id, word: at <= 1 ? 0 : at, side: "left" }));
  }

  if (!setByHand(shot, "figures")) {
    // A number is shown alone, as in the reel; everything else is acted.
    if (next.number) next.figures = [];
    else {
      // One person plays the whole story, so the viewer never sees them swapped: words do not change
      // who it is. Only a story from the past has its own figure, in silhouette.
      const look = has(parts.figures.looks, BEAT_LOOK[beat]) ? BEAT_LOOK[beat]! : story.lead;
      const usual = BEAT_POSES[beat].filter((id) => has(parts.figures.poses, id));
      const last = before?.figures[0]?.pose;
      // The same part of the story does not repeat a pose from one shot to the next.
      const byBeat = usual.find((id) => id !== last) ?? usual[0] ?? parts.figures.poses[0].id;
      const pose = pick(parts.figures.poses, words)?.item.id ?? byBeat;
      const feeling = FEELING_WORDS.find(([, listed]) => findWord(words, listed) >= 0)?.[0] ?? BEAT_FEELING[beat];
      const figure: ShotFigure = { look: has(parts.figures.looks, look) ? look : parts.figures.looks[0].id, pose, feeling, side: next.props.length ? "right" : "middle" };
      next.figures = [figure];
    }
  }

  if (!setByHand(shot, "place")) {
    const named = pick(parts.places.items, words)?.item.id ?? BEAT_PLACE[beat];
    next.place = has(parts.places.items, named) ? named : has(parts.places.items, story.place) ? story.place : parts.places.items[0].id;
  }

  if (!setByHand(shot, "phrase")) {
    // The key words are a phrase on the picture, for a number too. A number then has no caption of its own, so
    // the words are not drawn twice and stay large at the top.
    const key = keyPhrase(words);
    if (key) {
      const look = pick(parts.phrases.looks, words)?.item.id ?? BEAT_PHRASE[beat];
      const phrase: ShotPhrase = { text: key.text, look: has(parts.phrases.looks, look) ? look : parts.phrases.looks[0].id, word: key.word, accent: wordsOf(key.text).length - 1 };
      next.phrase = phrase;
      if (next.number) next.number = { ...next.number, label: "" };
    } else delete next.phrase;
  }
  return next;
}

/** Every shot chosen again where the author left it to the rules, in order, since a shot looks at the one before it. */
export function applyRules<T extends Pick<Story, "lead" | "place" | "shots">>(story: T, parts: StoryParts = STORY_PARTS): T {
  const shots: StoryShot[] = [];
  story.shots.forEach((shot, i) => shots.push(chooseParts(story, shot, i, shots[i - 1], parts)));
  return { ...story, shots };
}
