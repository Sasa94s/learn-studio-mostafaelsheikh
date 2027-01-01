/**
 * What a picture story is drawn with. Each piece of picture stories registers here with one line:
 * simple figures (piece B), props and places (piece C), key-phrase looks (piece D) and number
 * beats (piece E). Until a piece is in, its stand-in from standins.ts draws in its place, with the
 * ids the piece is asked to keep, so a story made today keeps its shots. See docs/Picture-Stories.md.
 */
import type { StoryOption, StoryParts, StoryPlaces, StoryProps } from "@/types/story";
import { storyNumbers } from "@/lib/storyData/parts";
import { STORY_PLACES, STORY_PROPS, drawStoryPlace, drawStoryProp, type StoryPlaceId, type StoryPropId } from "@/lib/storyProps";
import { STAND_IN_FIGURES, STAND_IN_PHRASES } from "./standins";

/** The places where what is drawn over them stands on a dark ground. */
const DARK_PLACES: readonly string[] = ["board", "stage"];

const props: StoryProps = {
  items: STORY_PROPS,
  draw: (ctx, t, p, box) => drawStoryProp(ctx, t, { prop: p.prop as StoryPropId, motion: p.motion, ...(p.face ? { face: true as const } : {}) }, box),
};
const places: StoryPlaces = {
  items: STORY_PLACES.map((p) => (DARK_PLACES.includes(p.id) ? { ...p, dark: true as const } : p)),
  draw: (ctx, t, p, box) => drawStoryPlace(ctx, t, { place: p.place as StoryPlaceId }, box),
};

export const STORY_PARTS: StoryParts = {
  figures: STAND_IN_FIGURES,
  props,
  places,
  phrases: STAND_IN_PHRASES,
  numbers: storyNumbers,
};

/** The pieces still drawn by a stand-in, for the panel's note. */
export const standIns = (parts: StoryParts = STORY_PARTS): string[] => [...(parts.figures === STAND_IN_FIGURES ? ["figures"] : []), ...(parts.phrases === STAND_IN_PHRASES ? ["key phrases"] : [])];

/** The option with this id, or the first of the list: a story never fails to draw because a piece renamed something. */
export const optionOf = <T extends StoryOption>(list: readonly T[], id: string): T => list.find((o) => o.id === id) ?? list[0];
