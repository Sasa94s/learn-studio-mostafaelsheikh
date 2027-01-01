/**
 * Picture-story props and places (piece C of docs/Picture-Stories.md): drawn props with their own
 * motions, props as characters, and five places. Each drawing is a pure function of the time,
 * `draw(ctx, t, params, box)`, so the stage and the export show the same picture. A prop's `t` is
 * in ms from its own start, and it draws nothing before that.
 */
import type { Ctx } from "@/lib/cinema/canvas";
import { MOTIONS, durationOf, motionAt, type StoryMotionId } from "./motions";
import { PROPS, drawProp } from "./props";
import { PLACES, drawStoryPlace as paintPlace } from "./places";
import { PLACE_IDS, PROP_IDS, type StoryBox, type StoryPlaceId, type StoryPlaceParams, type StoryPropId, type StoryPropParams } from "./types";

export { MOTIONS, PROPS, PLACES, PROP_IDS, PLACE_IDS, motionAt, durationOf };
export type { StoryBox, StoryPlaceId, StoryPlaceParams, StoryPropId, StoryPropParams, StoryMotionId };

/** One choice a shot can store. `words` are the sentence words that make the rules pick it. */
export interface StoryOption {
  id: string;
  label: string;
  words?: readonly string[];
}
/** A move of a prop: how long it takes, in ms. None of these loops. */
export interface StoryMotion extends StoryOption {
  ms: number;
  loops?: true;
}
/** A prop as the picture-story rules read it. Same shape as F's StoryOption and StoryMotion. */
export interface StoryPropOption extends StoryOption {
  motions: readonly StoryMotion[];
}

/** The props, each with the motions that suit it. */
export const STORY_PROPS: readonly StoryPropOption[] = PROP_IDS.map((id) => ({
  id,
  label: PROPS[id].label,
  words: PROPS[id].words,
  motions: PROPS[id].motions.map((m) => {
    const def = MOTIONS.find((x) => x.id === m)!;
    return { id: def.id, label: def.label, ms: def.ms };
  }),
}));

/** The five places, for the rules to pick from. */
export const STORY_PLACES: readonly StoryOption[] = PLACE_IDS.map((id) => ({ id, label: PLACES[id].label, words: PLACES[id].words }));

/**
 * Draws one prop at `t` ms from its start, inside `box` (the side the shot gives it). It is drawn
 * as a square of 80% of the box's shorter side, in the box's middle. Nothing is drawn before `t` 0.
 */
export function drawStoryProp(ctx: Ctx, t: number, params: StoryPropParams, box: StoryBox): void {
  if (t < 0) return;
  const id = params.prop;
  if (!PROPS[id].motions.includes(params.motion as StoryMotionId)) return;
  const m = motionAt(params.motion as StoryMotionId, t);
  if (m.alpha <= 0) return;
  const size = Math.min(box.w, box.h) * 0.8;
  const cx = box.x + box.w / 2 + m.dx * size;
  const cy = box.y + box.h / 2 + m.dy * size;
  ctx.save();
  ctx.globalAlpha *= m.alpha;
  ctx.translate(cx, cy);
  ctx.rotate((m.rot * Math.PI) / 180);
  const k = (size / 100) * m.scale;
  ctx.scale(k, k);
  // The reveal and the draw-on clip the prop from its left and its top, in its own units.
  ctx.beginPath();
  ctx.rect(-50, -50, 100 * m.reveal, 100 * m.drawn);
  ctx.clip();
  drawProp(ctx, id, m, !!params.face);
  ctx.restore();
}

/** Paints a place over the whole box. It does not depend on the time. */
export function drawStoryPlace(ctx: Ctx, _t: number, params: StoryPlaceParams, box: StoryBox): void {
  paintPlace(ctx, params.place, box);
}

/** The library as the picker and the checks read it. The same list is in public/story/catalogue.json. */
export function storyCatalogue() {
  return {
    props: STORY_PROPS.map((p) => ({ id: p.id, label: p.label, labelAr: PROPS[p.id as StoryPropId].labelAr, words: p.words, motions: p.motions.map((m) => m.id) })),
    places: STORY_PLACES.map((p) => ({ id: p.id, label: p.label, labelAr: PLACES[p.id as StoryPlaceId].labelAr, words: p.words })),
    motions: MOTIONS.map((m) => ({ id: m.id, label: m.label, labelAr: m.labelAr, ms: m.ms })),
  };
}
