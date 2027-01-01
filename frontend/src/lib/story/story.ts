/** Reading, checking and changing a picture story. Pure; the timeline side is in scene.ts and the picture in play.ts and draw.ts. */
import type { ShotFigure, ShotNumber, ShotPart, ShotPhrase, ShotProp, Story, StoryBeat, StoryChange, StoryFeeling, StoryShot, StorySide } from "@/types/story";
import { STORY_PARTS } from "./parts";
import { applyRules, chooseParts, plain, splitScript, wordsOf } from "./rules";

type Options<T extends string> = readonly { id: T; label: string }[];

/** What a shot does, with the word that marks it in a script: `[رقم] القلق قل 60%`. */
export const BEATS: readonly { id: StoryBeat; label: string; tag: string }[] = [
  { id: "hook", label: "Hook", tag: "هوك" },
  { id: "problem", label: "The problem", tag: "مشكلة" },
  { id: "groups", label: "Two groups", tag: "مجموعتين" },
  { id: "rule", label: "The rule", tag: "قاعدة" },
  { id: "number", label: "A number", tag: "رقم" },
  { id: "metaphor", label: "A metaphor", tag: "تشبيه" },
  { id: "story", label: "A story", tag: "حكاية" },
  { id: "viewer", label: "To the viewer", tag: "للمشاهد" },
  { id: "steps", label: "Steps", tag: "خطوات" },
];
export const FEELINGS: Options<StoryFeeling> = [
  { id: "calm", label: "Calm" }, { id: "happy", label: "Happy" }, { id: "surprised", label: "Surprised" }, { id: "worried", label: "Worried" }, { id: "sad", label: "Sad" },
  { id: "angry", label: "Angry" }, { id: "thinking", label: "Thinking" }, { id: "proud", label: "Proud" }, { id: "dizzy", label: "Dizzy" },
];
export const SIDES: Options<StorySide> = [
  { id: "right", label: "Right" },
  { id: "middle", label: "Middle" },
  { id: "left", label: "Left" },
];
export const CHANGES: Options<StoryChange> = [
  { id: "cut", label: "Cut" },
  { id: "fade", label: "Short fade" },
];

export const MAX_SHOTS = 160;
export const MAX_FIGURES = 2;
export const MAX_PROPS = 3;
export const MAX_TEXT = 400;
export const MAX_PHRASE = 60;
/** The longest sentence in one shot, in words. Ten words are about four seconds. */
export const SHOT_WORDS = { min: 5, max: 20, usual: 10 };
/** How long nothing may move, in ms. The reel changes its picture every 2 to 4 seconds. */
export const STILL_MS = { min: 1000, max: 6000, usual: 2500 };
export const STORY_PACE = { min: 0.8, max: 1.2 };
/** The quiet between two sentences. The narrator hardly stops. */
export const SHOT_PAUSE = { min: 0, max: 3000, usual: 150 };
/** A good length for one idea, upright, in seconds. */
export const STORY_SECONDS = { min: 45, max: 150 };

const ID = /^[A-Za-z0-9_-]{1,60}$/;
const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === "string" ? Array.from(v.replace(/[\u0000-\u001f\u007f]/g, " ")).slice(0, max).join("").trim() : "");
const within = (v: unknown, r: { min: number; max: number }, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, v)) : fallback);
const whole = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : 0);
const oneOf = <T extends string>(options: Options<T>, v: unknown, fallback: T): T => (options.some((o) => o.id === v) ? (v as T) : fallback);
const PARTS: ShotPart[] = ["beat", "figures", "props", "place", "phrase", "number"];

function cleanShot(raw: unknown): StoryShot | null {
  if (!isObject(raw) || !isId(raw.id)) return null;
  const said = text(raw.text, MAX_TEXT);
  const words = wordsOf(said).length;
  const figures = (Array.isArray(raw.figures) ? raw.figures : []).flatMap((f): ShotFigure[] => (isObject(f) && isId(f.look) && isId(f.pose) ? [{ look: f.look, pose: f.pose, feeling: oneOf(FEELINGS, f.feeling, "calm"), side: oneOf(SIDES, f.side, "middle") }] : []));
  const props = (Array.isArray(raw.props) ? raw.props : []).flatMap((p): ShotProp[] =>
    isObject(p) && isId(p.prop) && isId(p.motion) ? [{ prop: p.prop, motion: p.motion, word: whole(p.word, Math.max(0, words - 1)), side: oneOf(SIDES, p.side, "left"), ...(p.face === true ? { face: true as const } : {}) }] : []
  );
  const shot: StoryShot = {
    id: raw.id,
    text: said,
    beat: BEATS.some((b) => b.id === raw.beat) ? (raw.beat as StoryBeat) : "problem",
    figures: figures.slice(0, MAX_FIGURES),
    props: props.slice(0, MAX_PROPS),
    place: isId(raw.place) ? raw.place : STORY_PARTS.places.items[0].id,
    pauseMs: Math.round(within(raw.pauseMs, SHOT_PAUSE, SHOT_PAUSE.usual)),
  };
  const ph = raw.phrase;
  if (isObject(ph) && isId(ph.look) && text(ph.text, MAX_PHRASE)) {
    const phrase: ShotPhrase = { text: text(ph.text, MAX_PHRASE), look: ph.look, word: whole(ph.word, Math.max(0, words - 1)) };
    if (typeof ph.accent === "number") phrase.accent = whole(ph.accent, wordsOf(phrase.text).length - 1);
    shot.phrase = phrase;
  }
  const n = raw.number;
  if (isObject(n) && isId(n.kind) && typeof n.value === "number" && Number.isFinite(n.value)) {
    const number: ShotNumber = { kind: n.kind, value: Math.min(1e9, Math.max(-1e9, n.value)), unit: text(n.unit, 20), label: text(n.label, MAX_PHRASE), word: whole(n.word, Math.max(0, words - 1)) };
    shot.number = number;
  }
  const byHand = Array.isArray(raw.byHand) ? PARTS.filter((p) => (raw.byHand as unknown[]).includes(p)) : [];
  if (byHand.length) shot.byHand = byHand;
  return shot;
}

/**
 * A stored story made safe to use, or null when it is not one. Ids of figures, props, places and
 * looks are kept as they are, also unknown ones: a story made with a piece this build does not have
 * still opens, and draws the first of the list in its place.
 */
export function cleanStory(raw: unknown): Story | null {
  if (!isObject(raw) || raw.version !== 1 || !Array.isArray(raw.shots)) return null;
  const ids = new Set<string>();
  const shots = raw.shots.flatMap((s) => {
    const shot = cleanShot(s);
    if (!shot || ids.has(shot.id)) return [];
    ids.add(shot.id);
    return [shot];
  });
  return {
    version: 1,
    idea: text(raw.idea, 240),
    lead: isId(raw.lead) ? raw.lead : STORY_PARTS.figures.looks[0].id,
    place: isId(raw.place) ? raw.place : STORY_PARTS.places.items[0].id,
    maxWords: Math.round(within(raw.maxWords, SHOT_WORDS, SHOT_WORDS.usual)),
    maxStillMs: Math.round(within(raw.maxStillMs, STILL_MS, STILL_MS.usual)),
    change: oneOf(CHANGES, raw.change, "cut"),
    pace: Math.round(within(raw.pace, STORY_PACE, 1) * 100) / 100,
    subtitles: raw.subtitles === true,
    shots: shots.slice(0, MAX_SHOTS),
  };
}

/** An empty story, to write from nothing. */
export const newStory = (): Story => ({ version: 1, idea: "", lead: STORY_PARTS.figures.looks[0].id, place: STORY_PARTS.places.items[0].id, maxWords: SHOT_WORDS.usual, maxStillMs: STILL_MS.usual, change: "cut", pace: 1, subtitles: false, shots: [] });

// ------------------------------------------------------------------ the script as text

const TAG = new Map(BEATS.flatMap((b) => [[plain(b.tag), b.id] as const, [plain(b.label), b.id] as const, [b.id, b.id] as const]));
const sameText = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();

interface ScriptRow {
  text: string;
  beat?: StoryBeat;
  /** The words the author put between « ». */
  phrase?: string;
}

/**
 * Reads a script. One sentence is one shot; a long one is cut by the rules. A word in square
 * brackets at the start says what the shot does, and « » around some words makes them the key
 * phrase: `[قاعدة] مسموح لك تقلق «ربع ساعة بس» كل يوم`. Both are optional.
 */
export function parseStoryScript(script: string, maxWords: number): ScriptRow[] {
  const out: ScriptRow[] = [];
  for (const row of script.split(/\r?\n/)) {
    let line = row.replace(/[*_`#]+/g, "").replace(/^\s*(?:[-•]|\d+[.)-]\s)\s*/, "").trim();
    if (!line) continue;
    let beat: StoryBeat | undefined;
    const tag = /^\[([^\]]{1,30})\]\s*/.exec(line);
    if (tag) {
      beat = TAG.get(plain(tag[1]));
      line = line.slice(tag[0].length);
    }
    const marked = /«([^«»]{1,60})»/.exec(line)?.[1].trim();
    const pieces = splitScript(line.replace(/[«»]/g, " ").replace(/\s+/g, " "), maxWords);
    pieces.forEach((piece, i) => {
      // The mark belongs to the piece that holds its words; the beat to every piece of the line.
      const mine = marked && plainText(piece).includes(plainText(marked)) ? marked : undefined;
      out.push({ text: piece, ...(beat ? { beat } : {}), ...(mine ? { phrase: mine } : {}), ...(i > 0 && !beat ? {} : {}) });
    });
  }
  return out;
}

const plainText = (s: string) => wordsOf(s).map(plain).join(" ");

/** The story as a script that `parseStoryScript` reads back: what the author set by hand is marked, the rest is left to the rules. */
export function storyScript(story: Story): string {
  return story.shots
    .map((s) => {
      const tag = s.byHand?.includes("beat") ? `[${BEATS.find((b) => b.id === s.beat)!.tag}] ` : "";
      const phrase = s.byHand?.includes("phrase") && s.phrase ? s.phrase.text : "";
      const at = phrase ? s.text.indexOf(phrase) : -1;
      return `${tag}${at >= 0 ? `${s.text.slice(0, at)}«${phrase}»${s.text.slice(at + phrase.length)}` : s.text}`;
    })
    .join("\n");
}

/** Where a phrase starts in a sentence, as a word index; 0 when the sentence does not hold it. */
export function phraseWord(sentence: string, phrase: string): number {
  const words = wordsOf(sentence).map(plain);
  const want = wordsOf(phrase).map(plain);
  for (let i = 0; i + want.length <= words.length; i++) if (want.every((w, k) => words[i + k] === w)) return i;
  return 0;
}

/**
 * Puts a script in the story. A sentence that was already there stays the same shot, with what the
 * author set on it and its speech; a new one gets its parts from the rules. Returns why it cannot,
 * when it cannot.
 */
export function withStoryScript(story: Story, script: string, newShotId: () => string): { story: Story } | { problem: string } {
  const rows = parseStoryScript(script, story.maxWords);
  if (!rows.length) return { problem: "No sentences were found. Write or paste what the narrator says." };
  if (rows.length > MAX_SHOTS) return { problem: `The script makes ${rows.length} shots. A story holds ${MAX_SHOTS}: split it into parts of a series.` };
  const spare = [...story.shots];
  const shots = rows.map((row): StoryShot => {
    const at = spare.findIndex((s) => sameText(s.text, row.text));
    const old = at >= 0 ? spare.splice(at, 1)[0] : null;
    let shot: StoryShot = old ?? { id: newShotId(), text: row.text.slice(0, MAX_TEXT), beat: "problem", figures: [], props: [], place: story.place, pauseMs: SHOT_PAUSE.usual };
    const byHand = new Set(shot.byHand ?? []);
    if (row.beat) {
      shot = { ...shot, beat: row.beat };
      byHand.add("beat");
    }
    if (row.phrase) {
      const look = shot.phrase?.look ?? STORY_PARTS.phrases.looks[0].id;
      shot = { ...shot, phrase: { text: row.phrase, look, word: phraseWord(row.text, row.phrase), accent: wordsOf(row.phrase).length - 1 } };
      byHand.add("phrase");
    }
    return byHand.size ? { ...shot, byHand: PARTS.filter((p) => byHand.has(p)) } : shot;
  });
  const next = applyRules({ ...story, shots });
  // A phrase the author marked keeps its words; the rules still pick how it looks the first time.
  return {
    story: {
      ...next,
      shots: next.shots.map((s, i) => {
        const row = rows[i];
        if (!row.phrase || story.shots.some((o) => o.id === s.id && o.phrase?.text === row.phrase)) return s;
        const { byHand: _set, ...free } = s;
        void _set;
        const look = chooseParts(next, { ...free, byHand: s.byHand?.filter((p) => p !== "phrase") }, i, next.shots[i - 1]).phrase?.look;
        return look && s.phrase ? { ...s, phrase: { ...s.phrase, look } } : s;
      }),
    },
  };
}

// ------------------------------------------------------------------ changes, for the panel

const swap = <T extends { id: string }>(list: T[], id: string, by: -1 | 1): T[] => {
  const i = list.findIndex((x) => x.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};

/** A choice for the whole story. The shots the rules chose follow it. */
export const setStory = (story: Story, patch: Partial<Omit<Story, "shots" | "version">>): Story => applyRules({ ...story, ...patch });

/** A new sentence for a shot. Its parts are chosen again, apart from those set by hand. */
export const setShotText = (story: Story, id: string, said: string): Story => applyRules({ ...story, shots: story.shots.map((s) => (s.id === id ? { ...s, text: said.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT) } : s)) });

/** Sets one part of a shot by hand. The rules leave it alone from then on. */
export function setShotPart(story: Story, id: string, part: ShotPart, patch: Partial<Pick<StoryShot, "beat" | "figures" | "props" | "place" | "phrase" | "number">>): Story {
  const shots = story.shots.map((s) => {
    if (s.id !== id) return s;
    const next: StoryShot = { ...s, ...patch, byHand: PARTS.filter((p) => p === part || s.byHand?.includes(p)) };
    if ("phrase" in patch && !patch.phrase) delete next.phrase;
    if ("number" in patch && !patch.number) delete next.number;
    return next;
  });
  // What a shot does decides the rest of it, and the shots after it.
  return part === "beat" ? applyRules({ ...story, shots }) : { ...story, shots };
}

export const setShotPause = (story: Story, id: string, pauseMs: number): Story => ({ ...story, shots: story.shots.map((s) => (s.id === id ? { ...s, pauseMs: Math.round(within(pauseMs, SHOT_PAUSE, SHOT_PAUSE.usual)) } : s)) });

/** Hands a shot back to the rules: one part of it, or all of it. */
export function chooseAgain(story: Story, id: string, part?: ShotPart): Story {
  return applyRules({
    ...story,
    shots: story.shots.map((s) => {
      if (s.id !== id) return s;
      const { byHand, ...rest } = s;
      const kept = part ? (byHand ?? []).filter((p) => p !== part) : [];
      return kept.length ? { ...rest, byHand: kept } : rest;
    }),
  });
}

export const moveShot = (story: Story, id: string, by: -1 | 1): Story => applyRules({ ...story, shots: swap(story.shots, id, by) });
export const removeShot = (story: Story, id: string): Story => applyRules({ ...story, shots: story.shots.filter((s) => s.id !== id) });

/** A new empty shot after another, or at the end. */
export function addShot(story: Story, newShotId: () => string, after?: string): Story {
  if (story.shots.length >= MAX_SHOTS) return story;
  const at = after ? story.shots.findIndex((s) => s.id === after) + 1 : story.shots.length;
  const shot: StoryShot = { id: newShotId(), text: "", beat: story.shots[at - 1]?.beat ?? "hook", figures: [], props: [], place: story.place, pauseMs: SHOT_PAUSE.usual };
  return applyRules({ ...story, shots: [...story.shots.slice(0, at), shot, ...story.shots.slice(at)] });
}

/** Cuts a shot in two after a word, so a long picture becomes two. Both halves go back to the rules. */
export function splitShot(story: Story, id: string, afterWord: number, newShotId: () => string): Story {
  const at = story.shots.findIndex((s) => s.id === id);
  const words = at < 0 ? [] : wordsOf(story.shots[at].text);
  if (afterWord < 1 || afterWord >= words.length || story.shots.length >= MAX_SHOTS) return story;
  const s = story.shots[at];
  const keep = (s.byHand ?? []).filter((p) => p === "beat" || p === "place");
  const first: StoryShot = { ...s, text: words.slice(0, afterWord).join(" "), pauseMs: SHOT_PAUSE.min, ...(keep.length ? { byHand: keep } : { byHand: undefined }) };
  const second: StoryShot = { ...s, id: newShotId(), text: words.slice(afterWord).join(" "), ...(keep.length ? { byHand: keep } : { byHand: undefined }) };
  if (!keep.length) {
    delete first.byHand;
    delete second.byHand;
  }
  return applyRules({ ...story, shots: [...story.shots.slice(0, at), first, second, ...story.shots.slice(at + 1)] });
}

// ------------------------------------------------------------------ help with the writing

/** A brief for any writing assistant: it answers with a script that `parseStoryScript` reads. The studio sends nothing itself. */
export function storyBrief(story: Story, topic: string): string {
  return [
    "اكتب سكريبت لفيديو قصير بالعامية المصرية، راوي واحد بيحكي فكرة واحدة من غير ما يقف، وكل جملة ليها صورة.",
    `الموضوع: ${topic.trim() || "[اكتب الموضوع هنا]"}`,
    `الفكرة اللي لازم توصل: ${story.idea.trim() || "[اكتب الفكرة هنا]"}`,
    `المدة من ${STORY_SECONDS.min} لـ ${STORY_SECONDS.max} ثانية. كل جملة في سطر لوحدها، وأقصى طول للجملة ${story.maxWords} كلمات.`,
    "الترتيب: ابدأ بنتيجة مفاجئة مش بالموضوع، بعدها المشكلة، بعدها التجربة أو القاعدة بأرقامها، بعدها تشبيه يتحكي، بعدها كلّم المشاهد عن حياته، واختم بخطوات مرقّمة من غير خاتمة.",
    `في أول كل سطر اكتب نوعه بين قوسين مربعين: ${BEATS.map((b) => `[${b.tag}]`).join(" ")}.`,
    "حط أهم كلمتين أو تلاتة في الجملة بين « »، ودي اللي هتظهر على الصورة. الأرقام اكتبها أرقام (15 دقيقة، 60%).",
    "ما تكتبش أي حاجة غير السطور دي: من غير عناوين ولا شرح.",
  ].join("\n");
}
