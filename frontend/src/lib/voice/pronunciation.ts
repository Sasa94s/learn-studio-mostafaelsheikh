/**
 * How Egyptian words are written for the speech model, so it says them the Egyptian way. Every lesson
 * goes through here (egyptianText.ts); captions keep the script's own spelling.
 *
 * A mistake Mostafa hears is added to HEARD with the line it was heard in, and the rule that cures it
 * is widened to the whole family of words. The test says every line in HEARD again after each change,
 * so none of them comes back. The story of each rule: docs/Egyptian-Pronunciation.md.
 */

import { heldVowel } from "./senses";

const SHADDA = "\u0651";
const FATHA = "\u064E";
const KASRA = "\u0650";

export interface HeardMistake {
  /** Day it was heard. */
  on: string;
  /** The script's words, with enough around them to matter. */
  written: string;
  /** What was heard, and what it should be, for people. */
  wrong: string;
  right: string;
  /** What the model has to be given. */
  said: string;
}

export const HEARD: HeardMistake[] = [
  { on: "2026-12-24", written: "ودخلت تلاتة بالثانية.", wrong: "بالتانية", right: "بالسانية, with its weight on the first part: SAN-ya", said: "ودخلت تلاتة بِالسَّنْيَة." },
  { on: "2026-12-24", written: "السيستم بيخزن اللحظة", wrong: "بيخزن, one z", right: "بيخزّن, a held z", said: "السيستم بيخَزِّن اللحظة" },
  { on: "2026-12-24", written: "هي نفسها عشرة الصبح في البرازيل", wrong: "عشرةُ الصبح, formal, with the ت said; then عِشرا with a kasra, another word", right: "عَشرا الصبح, with an open ع", said: "هي نفسها عَشرا الصبح في البرازيل" },
  { on: "2026-12-24", written: "تخيّل! لحظة واحدة", wrong: "تُخَيِّل, after a rule for doubled verbs changed it", right: "تخيّل, as it was", said: "تخيّل! لحظة واحدة" },
  { on: "2026-12-24", written: "نفس اللحظة، بس برقمين مختلفين.", wrong: "مختلفِين, the plural", right: "مختلفَين, the dual: there are two numbers (grammar.ts)", said: "نفس اللحظة، بس برقمين مختلفَين." },
  { on: "2026-12-24", written: "أنا خصمت المبلغ", wrong: "خصَّمت, a held ص", right: "خَصَمْت, one ص: deducted (senses.ts)", said: "أنا خَصَمْت المبلغ" },
  { on: "2026-12-24", written: "من جهازك، يعدّي على شبكة الشركة", wrong: "a heavy ع, the vowel after it said far back", right: "a light ع, the held د as it was", said: "من جهازك، يِعَدّي على شبكة الشركة" },
];

/** Words with ث that Egyptians say with ت: numbers, "many", "second in order" and a few everyday ones. */
const THA_AS_TA = /ثلاث|ثلث|ثمان|اثن|كثير|كثر|ثقيل|ثلج|ثلاج|ثعل|ثعب|ثوم|ثاني(?![ةهات])/;

const letters = (w: string) => w.replace(/[^\p{L}\p{N}]/gu, "");

/** The unit of time with its article. */
const UNIT = /^([وف]?)(ال|بال|لل|كال)ثانية$/;

/**
 * Egyptian has no ث: a borrowed or formal word says it as س (ثانية is "سانية", مثلا is "مسلا"), and an
 * everyday one as ت (كثير is "كتير"). The model picks ت by itself, so the letter is settled here.
 * "الثانية" after a feminine noun is the second one ("المرة التانية"), not the unit of time.
 */
function tha(word: string, before: string | undefined): string {
  if (!word.includes("ث")) return word;
  const second = /^[وفبل]?الثانية$/.test(letters(word)) && !!before && /^[وفبلك]?ال?\p{L}+ة$/u.test(letters(before));
  // Written plainly after ال, the narrator puts the weight on "ni" as formal Arabic does.
  if (!second && UNIT.test(word)) return word.replace(UNIT, (_, and: string, to: string) => `${and}${to === "بال" ? "بِال" : to}سَّنْيَة`);
  return word.replace(/ث/g, second || THA_AS_TA.test(word) ? "ت" : "س");
}

const DAY_PART = /^ال(صبح|ضهر|ظهر|عصر|مغرب|عشا|عشاء|فجر|مسا|مساء)$/;
/**
 * "عشرة الصبح" and "سبعة الصبح" came out in their formal shape, with the ت said. An open ending keeps them
 * Egyptian. One, three, five, eight and nine were measured the same way and have no ت, so they stay.
 * The first letter needs its fatha then: "عشرا" alone was read as عِشرا, which is another word.
 */
function hour(word: string, next: string | undefined): string {
  return next && DAY_PART.test(letters(next)) ? word.replace(/^([وفبل]?)([عس])(شر|بع)ة$/, `$1$2${FATHA}$3ا`) : word;
}

/**
 * Verbs whose middle letter is held (فعّل), which most people write without the mark. Only those that
 * mean nothing else after ي ت ن أ: "بينزل" can be "goes down" too, so it is held only when marked.
 */
const HELD =
  "خزن حول غير سجل حمل شغل كلم فكر قرر كرر صلح عدل فعل حدد رتب ركز وضح قدم صمم طور حسن كمل وفر سلم علم فهم جهز حضر حقق حلل خطط خفض دمج ذكر رجع رحب شجع شخص صدق صدر صور ضيع طبق عبر علق غلف فتش فرق فسر فضل قلل قلب كبر كسر لخص لون مثل مول ميز نبه نسق نضف نظف نظم نفذ نور وثق وزع وصف وقع وقف برر بلغ بسط حذر حرك خبط خمن دعم رقم سرع سهل صغر ظبط عطل قيم لمع مرر نقح ودع وسع ولد نزل خلص دور دخل خرج بطل عرف وصل طلع كتر فرح خوف";
/** Held or not depending on the meaning: the sentence decides (senses.ts), or the script's own mark. */
const EITHER = new Set("رجع دعم فهم وصف خبط دمج شخص صدر صدق علم فضل فرق قلب كبر كسر مثل وقع وقف نور ودع ولد عبر ذكر رقم حسن حضر حمل سلم قدم حرك وسع حلل سهل صغر ضيع نزل خلص دور دخل خرج بطل عرف وصل طلع كتر فرح خوف".split(" "));
const held = new Set(HELD.split(" ").filter((r) => !EITHER.has(r)));

const MARKS = /[\u064B-\u0652\u0670]/;
const LONG = "اويىةآأإؤئء";
const VERB = /^([وف]?(?:ما)?[بهح]?[يتنأا])(\p{L})(\p{L})(\p{L})(ش|ها|ه|هم|ك|كم|ني|نا|لك|له|لها|لهم|لي|لنا|و|وا|ي|وه|وها|يه|يها)?$/u;

/**
 * Holds the doubled letter. The model ignores ّ alone ("بيخزّن" came out with a short z) and follows it
 * when the vowels around it are written too: بيخَزِّن.
 */
function doubled(word: string): string {
  const marked = word.includes(SHADDA);
  if (Array.from(word).some((c) => c !== SHADDA && MARKS.test(c))) return word;
  if (!marked) {
    const m = VERB.exec(word);
    // "أسرع" and "أوضح" are "faster" and "clearer", and "تغير" is also "it changed".
    return m && !/^[وف]?[أات]$/.test(m[1]) && held.has(m[2] + m[3] + m[4]) ? `${m[1]}${m[2]}${FATHA}${m[3]}${heldVowel(m[2] + m[3] + m[4])}${SHADDA}${m[4]}${m[5] ?? ""}` : word;
  }
  const at = word.indexOf(SHADDA);
  const [first, second, third] = [word[at - 2], word[at - 1], word[at + 1]];
  if (!first || !second || !third || LONG.includes(first) || LONG.replace(/[وي]/g, "").includes(second) || LONG.includes(third)) return word;
  const start = word.slice(0, at - 2);
  // "تخيّل" and "اتغيّر" are another verb shape with vowels of its own, and the narrator says it right by itself.
  if (/[تأا]$/.test(start) && !/^[وف]?(?:ما)?[بهح][تا]$/.test(start)) return word;
  const root = first + second + third;
  const verb = /^[وف]?(?:ما)?[بهح]?[يتنأا]$/.test(start);
  // A noun can have another vowel (سُكَّر), so only verbs and known roots are written out.
  if (!verb && !HELD.split(" ").includes(root)) return word;
  return `${word.slice(0, at - 1)}${FATHA}${second}${heldVowel(root)}${SHADDA}${word.slice(at + 1)}`;
}

/**
 * "يعدّي" (passes): with no vowels written, the one after ع came out dark and round, nearly "yo'oddi".
 * "يودّي" and "يغطّي" were measured the same way and are right as they are. Without its mark the word can
 * also be "infects", so then it needs على, من or its like after it.
 */
function passes(word: string, next: string | undefined): string {
  const m = /^([وف]?(?:ما)?[بهح]?)([يتن])عد(ّ?)ي(?=ش?[^\p{L}\p{M}]*$)/u.exec(word);
  if (!m || !(m[3] || /^(?:على|من|ع|عليه|عليها|عليك|عليا|عليهم|منه|منها)$/.test(letters(next ?? "")))) return word;
  return word.replace(m[0], `${m[1]}${m[2]}${/[بهح]$/.test(m[1]) ? "" : KASRA}ع${FATHA}د${SHADDA}ي`);
}

const FEW = /^و?(?:تلات|ثلاث|تلت|أربع|اربع|خمس|ست|سبع|تمن|ثمان|تسع|عشر|[3-9]|10)$/;
/** Three to ten days: the number's ت moves to the word, خمس تيام. */
function days(word: string, before: string | undefined): string {
  return /^[أا]يام$/.test(word) && before && FEW.test(before) ? "تيام" : word;
}

/** One word as the model needs it, with the words around it. */
export function egyptianWord(word: string, before: string | undefined, next: string | undefined): string {
  return passes(doubled(hour(days(tha(word, before), before), next)), next);
}
