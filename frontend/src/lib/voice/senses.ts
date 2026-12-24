/**
 * Words that are written the same and said in two ways, where only the meaning of the sentence tells
 * whether a letter is held: "الطلب يوصل للموقع" arrives, "أوصل طلبك" delivers (أوَصَّل). The words around
 * each one decide; when they do not, the word is reported as unsure and the author picks (the Audio
 * panel, "Words with two readings"). A mark the author writes always wins.
 *
 * SENSES is the one list of such words. Its examples are said by a test, and the Egyptian language
 * model learns from the same list (ml/egyptian-lm). Mistakes Mostafa hears still go to HEARD in
 * pronunciation.ts. Why: docs/Egyptian-Pronunciation.md, "The shadda comes from the meaning".
 */

import type { Scene } from "@/types/timeline";

const SHADDA = "\u0651";
const FATHA = "\u064E";
const KASRA = "\u0650";
/** After these the last vowel is open: رَجَّع, كَبَّر. */
const OPEN = "حعخغهرصضطظق";
/** Open too, because of the letters before: وَصَّل, خَرَّج, دَخَّل, عَرَّف. */
const OPEN_ROOTS = new Set("وصل خرج دخل عرف".split(" "));
/** The vowel under or over a held letter: طَلَّع but نَزِّل. */
export const heldVowel = (root: string) => (OPEN.includes(root[2]) || OPEN_ROOTS.has(root) ? FATHA : KASRA);

export interface Sense {
  /** The three letters both readings share. */
  word: string;
  /** What the narrator is given for the word in the example. */
  spoken: string;
  /** Whether the middle letter is held. */
  held: boolean;
  meaning: { ar: string; en: string };
  /** A sentence whose words are enough to tell. */
  example: string;
  /** The day Mostafa corrected it. Without it the reading is a rule he has not heard yet. */
  heard?: string;
}

export const SENSES: Sense[] = [
  { word: "خصم", spoken: "خَصَمْت", held: false, meaning: { ar: "شال من المبلغ", en: "deducted" }, example: "أنا خصمت المبلغ من حسابك", heard: "2026-12-24" },
  { word: "وصل", spoken: "يوصل", held: false, meaning: { ar: "جه المكان", en: "arrives" }, example: "الطلب يوصل للسيرفر" },
  { word: "وصل", spoken: "أوَصَّل", held: true, meaning: { ar: "ودّى حاجة لحد", en: "delivers" }, example: "بتطلب مني، أوصل طلبك للمطبخ" },
  { word: "رجع", spoken: "يرجع", held: false, meaning: { ar: "جه تاني", en: "comes back" }, example: "الرد يقع قبل ما يرجع" },
  { word: "رجع", spoken: "ويرَجَّع", held: true, meaning: { ar: "ادّى الحاجة تاني", en: "gives back" }, example: "السيرفر ينفذ العملية ويرجع رقم جديد" },
  { word: "نزل", spoken: "نزل", held: false, meaning: { ar: "راح لتحت", en: "goes down" }, example: "محمد نزل من العربية" },
  { word: "نزل", spoken: "بنَزِّل", held: true, meaning: { ar: "حمّل على الجهاز", en: "downloads" }, example: "أنا بنزل البرنامج على اللاب" },
  { word: "طلع", spoken: "بتطلع", held: false, meaning: { ar: "ظهر أو راح لفوق", en: "comes out" }, example: "النتيجة بتطلع في الآخر" },
  { word: "طلع", spoken: "طَلَّع", held: true, meaning: { ar: "خرّج حاجة", en: "takes out" }, example: "محمد طلع الفلوس من جيبه" },
  { word: "خلص", spoken: "يخلص", held: false, meaning: { ar: "انتهى", en: "ends" }, example: "استنى لحد ما يخلص" },
  { word: "خلص", spoken: "خَلَّص", held: true, meaning: { ar: "أنهى الشغل", en: "finishes something" }, example: "كريم خلص الشغل بدري" },
  { word: "كبر", spoken: "بيكبر", held: false, meaning: { ar: "بقى أكبر", en: "grows" }, example: "الجدول بيكبر مع الوقت" },
  { word: "كبر", spoken: "بنكَبَّر", held: true, meaning: { ar: "خلّى الحاجة أكبر", en: "makes bigger" }, example: "إحنا بنكبر الصورة" },
  { word: "دخل", spoken: "هيدخل", held: false, meaning: { ar: "راح جوه", en: "goes in" }, example: "المستخدم هيدخل على الموقع" },
  { word: "دخل", spoken: "ندَخَّل", held: true, meaning: { ar: "حط حاجة جوه", en: "puts in" }, example: "لازم ندخل البيانات الأول" },
  { word: "خرج", spoken: "بيخرج", held: false, meaning: { ar: "راح بره", en: "goes out" }, example: "الصوت بيخرج من السماعة" },
  { word: "خرج", spoken: "نخَرَّج", held: true, meaning: { ar: "طلّع بره", en: "takes outside" }, example: "عايزين نخرج الملف من الأرشيف" },
  { word: "فهم", spoken: "يفهم", held: false, meaning: { ar: "عرف المعنى", en: "understands" }, example: "عشان الطالب يفهم الدرس" },
  { word: "فهم", spoken: "بيفَهِّمني", held: true, meaning: { ar: "شرح لحد", en: "explains to" }, example: "المدرس بيفهمني الدرس" },
  { word: "عرف", spoken: "تعرف", held: false, meaning: { ar: "عنده معلومة", en: "knows" }, example: "إنت تعرف الإجابة" },
  { word: "عرف", spoken: "هيعَرَّفك", held: true, meaning: { ar: "قدّم حد أو معلومة", en: "introduces" }, example: "كريم هيعرفك الطريقة" },
  { word: "حمل", spoken: "بيحمل", held: false, meaning: { ar: "شال", en: "carries" }, example: "العامل بيحمل الشنطة" },
  { word: "حمل", spoken: "بيحَمِّل", held: true, meaning: { ar: "نزّل على الجهاز أو رفع", en: "loads" }, example: "الموقع بيحمل الصفحة" },
  { word: "علم", spoken: "بيعَلِّم", held: true, meaning: { ar: "درّس لحد", en: "teaches" }, example: "بابا بيعلم آدم السواقة" },
  { word: "درس", spoken: "بيدرس", held: false, meaning: { ar: "بيتعلم", en: "studies" }, example: "سلمى بيدرس هندسة" },
  { word: "درس", spoken: "بيدَرِّس", held: true, meaning: { ar: "بيعلّم غيره", en: "teaches a subject" }, example: "الدكتور بيدرس لنا الفيزيا" },
  { word: "قدم", spoken: "بيقَدِّم", held: true, meaning: { ar: "عرض أو طلب", en: "presents" }, example: "كريم بيقدم طلب شغل" },
  { word: "دور", spoken: "بندَوَّر", held: true, meaning: { ar: "بيفتّش عن حاجة", en: "searches" }, example: "إحنا بندور على السبب" },
];

const bare = (w: string) => w.replace(/[^\u0621-\u064A]/g, "");
const STOP = /[.،,؛;:!؟?…)"»”\]]$/;
/** Verbs of moving and changing: with something after them that they act on, they are held. */
const MOVES = "وصل نزل طلع رجع خلص كبر دخل خرج";
/** Verbs that take an object in both readings, so the object alone says nothing. */
const TAKES = "فهم عرف حمل علم درس قدم دور";
const ROOTS = `${MOVES} ${TAKES}`.split(" ");
const FORM = new RegExp(`^([وف]?)((?:ما)?[بهح]?[يتنأا]|ما|[وف]?[بهح])?(${ROOTS.join("|")})(ت|تي|نا|وا|و|ي)?(ني|ك|كم|ه|ها|هم)?(لي|لك|له|لها|لنا|لكم|لهم)?(ش)?$`);
/** Nouns when they stand without a prefix (درس, علم, قدم, حمل...), so they are never touched then. */
const ALSO_NOUNS = new Set("درس علم قدم دور حمل دخل كبر عرف فهم".split(" "));

/** Words that cannot be what a verb acts on: where, when, how, and joining words. */
const NOT_OBJECT = new Set(
  "من في على عن لحد لغاية مع عند قبل بعد قدام ورا تحت فوق بين حوالين حول جوه بره برا هنا هناك تاني تانية كتير قليل شوية بسرعة بشكل بنفس بدري متأخر بكرة النهارده النهاردة امبارح دلوقتي لسه لسة كمان بس برضو برضه خالص أوي قوي جدا مرة مرتين لوحده لوحدها سوا الأول الآخر عادة دايما ساعات حافي ساكن فاضي واقف جاهز يعني إزاي ازاي ليه امتى إمتى فين إيه ايه كام لو لما عشان علشان إن ان إلا الا غير أو او ولا زي هو هي هم إنت انت أنا انا إحنا احنا وهو وهي كده فجأة فعلا أكيد طبعا أبدا ابدا مباشرة لي لك له لها لنا لهم بيه بيها بيهم فيه فيها منه منها عليه عليها ليه ليها ده دي دول".split(" "),
);
/** Places are where you arrive, not what you deliver: وصل البيت, نزل الشغل. */
const PLACES = new Set("البيت الشغل المكتب المدرسة الجامعة الشارع المحطة المطار المطعم المستشفى المدينة القاهرة مصر السوق النادي السطح السلم الدور المطبخ الأوضة الفصل الموقع السيستم الاجتماع".split(" "));
const LOADED = /^(?:ال)?(?:برنامج|تطبيق|ملف|ملفات|صفحة|صور|صورة|فيديو|لعبة|نسخة|كتاب|بيانات|تحديث|موديل|مكتبة|كود)$/;
const SUBJECT = new Set("أنا انا إنت انت إنتي هو هي إحنا احنا هم إنتوا اللي".split(" "));
const VERB = /^[وف]?(?:ما)?[بهح]?[يتن]\p{L}{3,}$/u;

type Kind = "end" | "place" | "definite" | "thing" | "other" | "open";
/** What the word after the verb can be to it. */
function after(words: string[], i: number): Kind {
  if (STOP.test(words[i]) || words[i + 1] === undefined) return "end";
  const raw = words[i + 1];
  const w = bare(raw);
  if (!w) return /^[A-Za-z]/.test(raw) ? "definite" : "open";
  if (PLACES.has(w)) return "place";
  // "بال", "لل" and a joining و are never an object; a plain ل can be "for" or part of the noun.
  if (NOT_OBJECT.has(w) || /^(?:بال|لل|وال|فال|ك?زي)/.test(w) || /^(?:بعد|قبل|قدام|ورا|فوق|تحت|عند|مع|حوالي)(?:ي|ك|ه|ها|هم|نا)$/.test(w) || /^[وف]?[بهح][يتن]/.test(w)) return "other";
  if (/^(?:ل|ب)\p{L}{3,}/u.test(w) && !LOADED.test(w)) return "open";
  if (w === "ال" || /^ال/.test(w) || /(?:ك|ها|هم|نا)$/.test(w)) return "definite";
  return "thing";
}

/** Whether who does it is already named, so the noun after the verb is not the one who does it. */
function named(words: string[], i: number, joined: boolean, person: string, ending: string): boolean {
  if (/[أنبهح]$/.test(person) || ending === "نا") return true;
  const before: string[] = [];
  for (let k = i - 1; k >= 0 && !(STOP.test(words[k]) && !joined); k--) before.push(words[k]);
  if (joined && before.some((w) => VERB.test(bare(w)))) return true;
  return before.some((w) => {
    const b = bare(w).replace(/^و(?=\p{L}{2})/u, "");
    return /^[A-Za-z]/.test(w) || SUBJECT.has(b) || (/^ال/.test(b) && !NOT_OBJECT.has(b)) || (!!b && !NOT_OBJECT.has(b) && !VERB.test(b) && w === words[i - 1] && !/^(?:ما|لو|لما|لحد|لازم|ممكن|عايز|عايزين|بعدين|وبعدين|قبل|كان|كانت|وبعد|أول|هل|يا|نفس|راح|قام|قعد|مش)$/.test(b));
  });
}

export interface Reading {
  root: string;
  /** Null when the sentence does not tell. */
  held: boolean | null;
}

/** How `words[i]` is read here, or null when it has one reading or carries the author's own marks. */
export function readingOf(words: string[], i: number): Reading | null {
  const word = words[i];
  if (/\p{M}/u.test(word)) return null;
  const m = FORM.exec(bare(word));
  if (!m) return null;
  const [, joined, person = "", root, ending = "", object, to] = m;
  // "دوره" and "قدمه" are nouns too; "بدرس" and "بعلم" can be "with a lesson" and "with knowledge".
  if ((!person || /^[وف]?ب$/.test(person)) && object !== "ني" && !to && ALSO_NOUNS.has(root) && !(root === "دور" && /^(?:على|بيه|بيها)$/.test(bare(words[i + 1] ?? "")))) return null;
  const next = after(words, i);
  const thing = next === "definite" || next === "thing";
  const say = (held: boolean | null): Reading => ({ root, held });

  if (root === "دور") return say(!/^حوالين|^حول/.test(bare(words[i + 1] ?? "")));
  if (root === "قدم") return say(true);
  if (root === "علم") return say(person ? true : object ? null : false);
  if (root === "فهم" || root === "عرف") return say(!!object && ((thing && /^(?:ني|ك|كم|نا)$/.test(object)) || (root === "عرف" && bare(words[i + 1] ?? "") === "على")));
  if (root === "درس") return say(!!to || /^(?:لي|لنا|لك|لهم|لل\p{L}+)$/u.test(bare(words[i + 1] ?? "")));
  if (root === "حمل") return say(LOADED.test(bare(words[i + 1] ?? "")) ? true : thing && next === "definite" ? false : null);

  // Verbs of moving and changing.
  if (to) return say(thing);
  if (object) {
    // "وصلك" can be "reached you" or "took you"; the others cannot act on a person without being held.
    if (root !== "وصل") return say(true);
    return say(next === "place" ? true : next === "other" || next === "end" || thing ? false : null);
  }
  if (next === "place" && root !== "خلص" && root !== "كبر") return say(false);
  if (next === "end") return say(root === "وصل" && /^(?:أنا|انا|وأنا|إنت|انت|اللي)$/.test(bare(words[i - 1] ?? "")) ? null : false);
  if (next === "other") return say(false);
  if (next === "open") return say(null);
  // "طلع ساكن" is "turned out to be".
  if (root === "طلع" && (next === "thing" || /^[A-Za-z]/.test(words[i + 1]))) return say(false);
  // Without "the", what follows may only describe who moves: "البرق بينزل حافي".
  if (next === "thing" && !joined && !/[أن]$/.test(person) && ending !== "نا") return say(null);
  return say(named(words, i, !!joined, person, ending) ? true : null);
}

/** Picks the author made for a line: the written word, and whether it is held. */
export type Readings = Record<string, boolean>;

/** `words[i]` with the vowels of its meaning, or as it is when it needs none. */
export function bySense(words: string[], i: number, picked?: Readings): string {
  const word = words[i];
  const spelled = (from: string, root: string) => from.replace(root, `${root[0]}${FATHA}${root[1]}${heldVowel(root)}${SHADDA}${root[2]}`);
  if (/\p{M}/u.test(word)) {
    // The author's own ّ settles it, and gets the vowels the narrator needs: أوصّل.
    const plain = word.replace(SHADDA, "");
    const root = /\p{M}/u.test(plain) ? undefined : FORM.exec(bare(plain))?.[3];
    return root && word.includes(root.slice(0, 2) + SHADDA + root[2]) ? spelled(plain, root) : word;
  }
  const deducted = /^([^\p{L}]*[وف]?(?:ما)?)خصم(ت|نا|وا)(?=\P{L}*$|ها|ه|هم|لك|له|ش)/u.exec(word);
  // خصم is never held; the narrator held it after أنا.
  if (deducted) return word.replace("خصمت", `خ${FATHA}ص${FATHA}م${/^(?:أنا|انا|وأنا|إنت|انت|وإنت)$/.test(bare(words[i - 1] ?? "")) ? "\u0652" : ""}ت`).replace(/خصم(?=نا|وا)/, `خ${FATHA}ص${FATHA}م`);
  // يتخصم is "gets deducted": one ص too, and it was held as well.
  if (/(?:^|[^\p{L}])[وف]?(?:ما)?[بهح]?[يتن]تخصم/u.test(word)) return word.replace("خصم", `خ${KASRA}ص${KASRA}م`);
  const reading = readingOf(words, i);
  if (!reading) return word;
  const held = picked?.[bare(word)] ?? reading.held;
  if (!held) return word;
  return spelled(word, reading.root);
}

export interface Doubt {
  /** The word as the script writes it, without its punctuation. */
  word: string;
  plain: Sense["meaning"];
  held: Sense["meaning"];
  /** What the author picked, if they did. */
  picked?: boolean;
}

/** The words of a line whose reading the sentence does not settle, for the author to pick. */
export function doubtsIn(text: string, picked?: Readings): Doubt[] {
  const words = text.split(/\s+/).filter(Boolean);
  const found = new Map<string, Doubt>();
  words.forEach((w, i) => {
    const reading = readingOf(words, i);
    if (!reading || (reading.held !== null && picked?.[bare(w)] === undefined)) return;
    const meaning = (held: boolean) => SENSES.find((s) => s.word === reading.root && s.held === held)?.meaning;
    const [plain, held] = [meaning(false), meaning(true)];
    if (plain && held) found.set(bare(w), { word: bare(w), plain, held, ...(picked?.[bare(w)] !== undefined ? { picked: picked[bare(w)] } : {}) });
  });
  return [...found.values()];
}

export function parseReadings(raw: unknown): Record<string, Readings> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const kept = Object.entries(raw).flatMap(([id, line]) => {
    const words = line && typeof line === "object" && !Array.isArray(line) ? Object.entries(line).filter((e): e is [string, boolean] => typeof e[1] === "boolean") : [];
    return words.length ? [[id, Object.fromEntries(words)] as const] : [];
  });
  return kept.length ? Object.fromEntries(kept) : undefined;
}

/** Remembers how the author reads a word in one line of the scene. */
export function withReading(scene: Scene, segmentId: string, word: string, held: boolean): Scene {
  return { ...scene, readings: { ...scene.readings, [segmentId]: { ...scene.readings?.[segmentId], [word]: held } } };
}
