/**
 * Picks a way of speaking for each line by itself, from what the line says: a question is asked, a
 * story is told, the summary is calm. It only picks among the manners the voice really has, which
 * come from the owner's recordings; the ways' names say which manner each one is.
 */
import type { NarrationLine } from "./narration";
import { styleKind, type OwnVoice, type VoiceStyle } from "./ownVoices";

export type MannerKind = "explain" | "story" | "question" | "lively" | "calm";

/** Kept as the picked style's name when the studio picks for each line. No style can have it. */
export const AUTO_STYLE = "*auto";

const NAMES: [MannerKind, RegExp][] = [
  ["question", /question|curious|ask|سؤال|سوال|فضول|بيسأل/i],
  ["story", /story|tale|narrat|حكي|حكاي|قص[ةه]|سرد/i],
  ["lively", /lively|excit|energ|happy|fun|حيوي|حماس|طاق/i],
  ["calm", /calm|summ|serious|slow|quiet|هادي|هادئ|هدوء|تلخيص|ملخص|جد/i],
  ["explain", /expla|teach|natural|normal|شرح|عادي|طبيعي/i],
];

/** The manner a way of speaking stands for, by its name. */
export const kindOfName = (name: string): MannerKind | null => NAMES.find(([, re]) => re.test(name))?.[0] ?? null;

/** Words that open a story or set a scene. */
export const STORY_WORDS = /(^|\s)(تخي[ّ]?ل(وا|ي)?|نتخي[ّ]?ل|نفترض|افترض|كان في(ه)?|في يوم|حصل(ت|ي)?|مر[ّ]?ة واحد|imagine|once)(?=\s|$|[،,.])/i;
const CALM = /^\s*(الخلاصة|باختصار|يعني باختصار|في الآخر|في الاخر|خلينا نلخص|in short)/i;
const LIVELY = /!|^\s*(يلا|أهلا|اهلا|أهلاً|مبروك|برافو)/;

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** The manner that fits what a line says. */
export function kindOfLine(line: Pick<NarrationLine, "written" | "expression">): MannerKind {
  const sentences = line.written.match(/[^.!؟?\n]+[.!؟?]*/g) ?? [];
  const asked = sentences.filter((s) => /[؟?]\s*$/.test(s)).reduce((n, s) => n + words(s), 0);
  // One short question at the end does not turn a whole explanation into a question.
  if (asked && asked * 2 >= words(line.written)) return "question";
  if (STORY_WORDS.test(line.written)) return "story";
  if (CALM.test(line.written)) return "calm";
  if (LIVELY.test(line.written)) return "lively";
  return line.expression === "confident_solution" ? "lively" : line.expression === "focused_problem" ? "calm" : "explain";
}

/** What comes closest when the voice does not have the manner itself. */
const NEAREST: Record<MannerKind, MannerKind[]> = {
  explain: ["explain", "calm"],
  story: ["story", "explain"],
  question: ["question", "lively", "explain"],
  lively: ["lively", "explain"],
  calm: ["calm", "explain"],
};

/** The voice's way of speaking that fits the line best; its first one when none comes close. Never singing. */
export function autoStyle(voice: OwnVoice, line: Pick<NarrationLine, "written" | "expression">): VoiceStyle {
  const spoken = voice.styles.filter((s) => styleKind(s) === "speaking");
  for (const kind of NEAREST[kindOfLine(line)]) {
    const hit = spoken.find((s) => kindOfName(s.name) === kind);
    if (hit) return hit;
  }
  return spoken[0] ?? voice.styles[0];
}
