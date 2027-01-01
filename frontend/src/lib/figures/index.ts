/**
 * Simple figures: what the rest of the studio uses. A figure is a look (made in the avatar
 * designer, base "figure"), a pose and a feeling, drawn whole inside a box at a time.
 * See docs/Simple-Figures.md.
 */
import { designOf, type AvatarDesign } from "@/lib/avatars/designer/settings";
import type { FigureParams, StoryFigures, StoryOption } from "@/types/story";
import { drawFigure } from "./draw";
import { figureLookOf, lookOnDark, type FigureLook } from "./look";
import { FEELINGS, MOVE_MS, POSES } from "./poses";
import { FIGURE_STARTER_VALUES } from "./settings";

export { drawFigure, figureFrame, figureReach, placeFigure, placedPoints, shapesSvg, type Box, type FigureState, type Placement } from "./draw";
export { figureLookOf, lookOnDark, type FigureLook } from "./look";
export { FEELINGS as FIGURE_FEELINGS, MOVE_MS as FIGURE_MOVE_MS, POSES as FIGURE_POSES } from "./poses";

/** The ready figures, as designs that open in the avatar designer. */
export const FIGURE_STARTERS: readonly { id: string; name: string; design: AvatarDesign }[] = FIGURE_STARTER_VALUES.map(({ id, name, values }) => ({ id, name, design: designOf(values, "figure") }));

/** A look from the id of a ready figure, or from a design made in the avatar designer. Unknown ids give the first figure. */
export function figureLook(look: string | AvatarDesign): FigureLook {
  const design = typeof look === "string" ? (FIGURE_STARTERS.find((s) => s.id === look) ?? FIGURE_STARTERS[0]).design : look;
  return figureLookOf(design);
}

// ------------------------------------------------------------------ for picture stories
// `StoryFigures` of types/story.ts (piece F of docs/Picture-Stories.md). lib/story/parts.ts registers STORY_FIGURES in one line.

const LOOK_WORDS: Record<string, string[]> = {
  "figure-professor": ["professor", "teacher", "lecture", "دكتور", "أستاذ", "استاذ", "مدرس", "محاضرة"],
  "figure-student": ["student", "learner", "طالب", "تلميذ", "شاب"],
  "figure-researcher": ["researcher", "scientist", "study", "lab", "باحث", "باحثة", "عالم", "دراسة", "تجربة", "معمل"],
  "figure-worker": ["worker", "job", "work", "عامل", "موظف", "شغل"],
  "figure-child": ["child", "kid", "طفل", "ولد", "بنت", "ابن"],
  "figure-elder": ["elder", "grandfather", "old", "جد", "شيخ", "عجوز"],
  "figure-scholar": ["scholar", "history", "heritage", "ancient", "تراث", "قديم", "تاريخ", "فقيه", "إمام", "امام"],
};
const POSE_WORDS: Record<string, string[]> = {
  explain: ["explain", "means", "because", "يشرح", "يعني", "لأن", "لان"],
  point: ["this", "here", "look", "هذا", "هنا", "ده", "دي", "شوف", "انظر"],
  present: ["chart", "board", "result", "showed", "لوحة", "سبورة", "نتيجة", "النتائج", "أظهرت"],
  push: ["push", "resist", "suppress", "fight", "يقاوم", "مقاومة", "قمع", "يدفع", "زق", "صراع"],
  "hold-head": ["worry", "stress", "overwhelmed", "headache", "قلق", "توتر", "ضغط", "صداع", "هم"],
  "hands-on-chest": ["you", "yourself", "heart", "feel", "أنت", "انت", "نفسك", "قلبك", "تشعر", "حاسس"],
  sit: ["sit", "chair", "wait", "rest", "يجلس", "كرسي", "اقعد", "انتظر", "استرخ"],
  "at-desk": ["desk", "office", "write", "مكتب", "يكتب", "يذاكر", "مذاكرة"],
  walk: ["walk", "go", "leave", "move", "يمشي", "امش", "يذهب", "روح", "تحرك"],
  wave: ["hello", "welcome", "goodbye", "أهلا", "اهلا", "مرحبا", "سلام"],
  think: ["think", "wonder", "why", "how", "يفكر", "فكر", "ليه", "لماذا", "كيف", "ازاي"],
  cheer: ["success", "won", "worked", "great", "نجح", "نجاح", "فاز", "ممتاز", "برافو"],
  shrug: ["maybe", "unknown", "whatever", "ربما", "يمكن", "مش عارف", "لا أعرف"],
  slump: ["tired", "failed", "sad", "gave up", "تعب", "فشل", "حزين", "استسلم", "إرهاق"],
};

/** The mouth of a figure that speaks without a voice track: open and shut a few times a second, the same for the same time. */
const flap = (t: number) => Math.max(0, Math.sin(t / 88) * 0.5 + Math.sin(t / 37) * 0.2) * 0.8;

/** Simple figures for picture stories: the lists a shot picks from, and the drawing. */
export const STORY_FIGURES: StoryFigures & { feelings: readonly StoryOption[] } = {
  looks: FIGURE_STARTER_VALUES.map(({ id, name }): StoryOption => ({ id, label: name, words: LOOK_WORDS[id] })),
  poses: POSES.map(({ id, label }): StoryOption => ({ id, label, words: POSE_WORDS[id] })),
  feelings: FEELINGS.map(({ id, label }): StoryOption => ({ id, label })),
  moveMs: MOVE_MS,
  /** Draws the whole figure inside the box, `t` ms after the shot began. A figure at a side faces the middle. */
  draw(ctx, t, params: FigureParams, box) {
    const look = figureLook(params.look);
    drawFigure(ctx, t, {
      look: params.ground === "dark" ? lookOnDark(look) : look,
      pose: params.pose,
      feeling: params.feeling,
      from: params.from ? { pose: params.from } : undefined,
      talk: params.speaking ? flap(t) : 0,
      mirrored: params.side === "right",
      seed: `${params.look}-${params.side}`,
    }, box);
  },
};
