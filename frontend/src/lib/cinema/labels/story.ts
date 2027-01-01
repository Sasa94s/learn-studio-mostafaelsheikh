/**
 * What key phrases give a picture story (docs/Picture-Stories.md): the looks a shot may name, and
 * the drawing, in the shape the story scenes own (`StoryPhrases` in types/story.ts).
 */
import type { StoryPhrases } from "@/types/story";
import { BRAND_TOKENS } from "@/lib/bundle/compile";
import { DEFAULT_PHRASE_FONTS, drawPhrase } from "./draw";
import { PHRASE_LOOKS } from "./looks";
import { phraseMoveMs } from "./timing";

const GENERIC = /^(serif|sans-serif|monospace|cursive|system-ui|ui-[a-z-]+)$/i;
/** Family names out of a CSS list; the generic ones come back at the end of every font anyway. */
export const familiesOf = (css: string | undefined): string[] => (css ?? "").split(",").map((f) => f.trim().replace(/^["']|["']$/g, "")).filter((f) => f && !GENERIC.test(f));

/**
 * A shot's phrase: its `look` is one of these ids, and it is drawn `t` ms after its word is said.
 * The colours are the brand's for what is behind the phrase (`ground`), not for the app's theme.
 */
export const STORY_PHRASES: StoryPhrases = {
  looks: PHRASE_LOOKS.map((l) => ({ id: l.id, label: l.label, words: l.words, ms: phraseMoveMs(l.id, "كلمة كلمة كلمة") })),
  draw: (ctx, t, { font, ground, ...params }, box) => {
    const fonts = familiesOf(font);
    drawPhrase(ctx, t, params, box, { tok: BRAND_TOKENS[ground ?? "light"], fonts: fonts.length ? fonts : DEFAULT_PHRASE_FONTS });
  },
};
