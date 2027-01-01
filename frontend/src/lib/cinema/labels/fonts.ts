/**
 * The handwriting font of a note ships inside the app (Fontsource, SIL Open Font License), so it
 * loads with no network. Its CSS is its own chunk, fetched the first time a lesson has a phrase.
 */
import type { LessonVideo } from "@/types/timeline";
import { HAND_FONT } from "./draw";
import { PHRASE_LOOKS, phraseLook } from "./looks";

const hasPhrase = (video: LessonVideo | undefined) => !!video?.scenes.some((s) => s.tracks.some((t) => t.kind === "phrase" && t.clips.length > 0));

/** What changes when a lesson's phrases need other fonts: part of the key the stage loads fonts by. */
export const phraseFontKey = (video: LessonVideo | undefined): string => (hasPhrase(video) ? "phrases" : "");

let css: Promise<unknown> | null = null;

/** Waits for every font and weight a phrase is written in. Canvas text drawn before a weight arrives would differ after a seek. */
export async function loadPhraseFonts(video: LessonVideo | undefined, families: readonly string[], force = false): Promise<void> {
  if (typeof document === "undefined" || !document.fonts || (!force && !hasPhrase(video))) return;
  css ??= Promise.all([
    import("@fontsource/playpen-sans-arabic/arabic-700.css"),
    import("@fontsource/playpen-sans-arabic/latin-700.css"),
  ]).catch(() => null);
  await css;
  const weights = [...new Set(PHRASE_LOOKS.filter((l) => !l.hand).map((l) => l.weight))];
  const hand = [...new Set(PHRASE_LOOKS.filter((l) => l.hand).map((l) => phraseLook(l.id).weight))];
  const sample = "مسموح 15% Learn";
  await Promise.all([...hand.map((w) => document.fonts.load(`${w} 32px "${HAND_FONT}"`, sample)), ...families.flatMap((f) => weights.map((w) => document.fonts.load(`${w} 32px "${f}"`, sample)))].map((p) => p.catch(() => [])));
}
