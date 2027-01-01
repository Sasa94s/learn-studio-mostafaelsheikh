/**
 * Draws a picture story at a moment: the place, the figures, the props, the number and the key
 * phrase of the shot, each by the piece that owns it (parts.ts), each at its own time. This file
 * only decides where every part stands. The stage and the export both come here.
 */
import type { ManifestStory, ShotFigure, ShotProp, StoryBox, StoryGround, StoryParts, StoryShot, StorySide, StoryState, TimedShot } from "@/types/story";
import { optionOf, STORY_PARTS } from "./parts";
import { wordTime } from "./play";

type Ctx = CanvasRenderingContext2D;

export interface ShotLayout {
  figures: StoryBox[];
  props: StoryBox[];
  number?: StoryBox;
  phrase?: StoryBox;
}

const SIDE_X: Record<StorySide, number> = { left: 0.2, middle: 0.5, right: 0.8 };
const SIDES: StorySide[] = ["left", "middle", "right"];

/**
 * Where the parts of a shot stand inside the picture. The phrase has the band at the top; under it
 * the picture has three sides. A figure has its whole side, so nothing of it is ever cut; things on
 * a side share it, and sit over a figure's head when it is there. A number takes the sides that
 * are free.
 */
export function shotLayout(shot: Pick<StoryShot, "figures" | "props" | "number" | "phrase">, box: StoryBox): ShotLayout {
  const top = box.y + box.h * (shot.phrase ? 0.27 : 0.08);
  const bottom = box.y + box.h * 0.95;
  const sideW = box.w * 0.36;
  const sideBox = (side: StorySide): StoryBox => ({ x: box.x + box.w * SIDE_X[side] - sideW / 2, y: top, w: sideW, h: bottom - top });
  const out: ShotLayout = { figures: [], props: [] };
  // One figure with a few things beside it: the figure is big and centred, and each thing sits close
  // to it on its own side, so nothing is small or far away. Things on the middle go above its head.
  if (shot.figures.length === 1 && !shot.number && shot.props.length <= 3) {
    const overHead = shot.props.some((p) => p.side === "middle");
    const headH = overHead ? (bottom - top) * 0.3 : 0;
    const figW = shot.props.length ? box.w * 0.5 : box.w * 0.7;
    const figTop = top + headH;
    out.figures[0] = { x: box.x + (box.w - figW) / 2, y: figTop, w: figW, h: bottom - figTop };
    const propW = box.w * 0.3;
    const propH = Math.min(propW * 1.1, (bottom - top) * 0.4);
    const figMidY = figTop + (bottom - figTop) * 0.3;
    shot.props.forEach((p, i) => {
      if (p.side === "middle") {
        const n = shot.props.filter((q) => q.side === "middle").length;
        const slot = shot.props.filter((q) => q.side === "middle").indexOf(p);
        const w = Math.min(box.w * 0.5, box.w * 0.6 / n);
        out.props[i] = { x: box.x + box.w / 2 - w / 2 + (slot - (n - 1) / 2) * w * 0.6, y: top, w, h: headH };
      } else {
        const x = p.side === "left" ? box.x + box.w * 0.03 : box.x + box.w * 0.97 - propW;
        const sameSide = shot.props.filter((q) => q.side === p.side && q.side !== "middle");
        const slot = sameSide.indexOf(p);
        const y = Math.min(bottom - propH, Math.max(top, figMidY - propH / 2 + slot * (propH + box.h * 0.02)));
        out.props[i] = { x, y, w: propW, h: propH };
      }
    });
    if (shot.phrase) out.phrase = { x: box.x + box.w * 0.06, y: box.y + box.h * 0.05, w: box.w * 0.88, h: box.h * 0.2 };
    return out;
  }
  const used = new Set<StorySide>([...shot.figures.map((f) => f.side), ...shot.props.map((p) => p.side)]);
  const free = SIDES.filter((s) => !used.has(s));
  let numberBox: StoryBox | null = null;
  if (shot.number) {
    if (free.length === 3) numberBox = { x: box.x + box.w * 0.14, y: top, w: box.w * 0.72, h: bottom - top };
    else if (free.length) {
      // The free sides next to each other, as one box.
      const run = free.includes("middle") ? free : [free[0]];
      const from = sideBox(run[0]);
      const to = sideBox(run[run.length - 1]);
      numberBox = { x: from.x, y: top, w: to.x + to.w - from.x, h: bottom - top };
    }
  }
  for (const side of SIDES) {
    const b = sideBox(side);
    const figures = shot.figures.map((f, i) => ({ f, i })).filter(({ f }) => f.side === side);
    const things: ({ prop: number } | { number: true })[] = shot.props.flatMap((p, i) => (p.side === side ? [{ prop: i }] : []));
    if (shot.number && !numberBox && side === "middle") things.push({ number: true });
    // Things over a figure's head have the upper part of the side; the figure stands whole under them.
    const over = figures.length && things.length ? b.h * 0.36 : 0;
    figures.forEach(({ i }, k) => {
      const w = b.w / figures.length;
      out.figures[i] = { x: b.x + k * w, y: b.y + over, w, h: b.h - over };
    });
    const room: StoryBox = figures.length ? { ...b, h: over } : b;
    // Over a head the room is low and wide, so things stand side by side, in two rows when they are many.
    const cols = figures.length ? (things.length > 2 ? Math.ceil(things.length / 2) : things.length) : 1;
    const rows = Math.ceil(things.length / Math.max(1, cols));
    things.forEach((thing, k) => {
      const w = room.w / cols;
      const h = room.h / rows;
      const place = { x: room.x + (k % cols) * w, y: room.y + Math.floor(k / cols) * h, w, h };
      if ("prop" in thing) out.props[thing.prop] = place;
      else out.number = place;
    });
  }
  if (numberBox) out.number = numberBox;
  if (shot.phrase) out.phrase = { x: box.x + box.w * 0.06, y: box.y + box.h * 0.05, w: box.w * 0.88, h: box.h * 0.2 };
  return out;
}

export interface StoryPaint {
  theme: "light" | "dark";
  /** The open preset's font families, as CSS. */
  font: string;
}

/** The same figure in the shot before, to move from its pose. */
const poseBefore = (before: TimedShot | undefined, f: ShotFigure, i: number): string | undefined => {
  const was = before?.figures[i];
  return was && was.look === f.look ? was.pose : undefined;
};

function drawShot(ctx: Ctx, story: ManifestStory, index: number, t: number, box: StoryBox, paint: StoryPaint, parts: StoryParts) {
  const shot = story.shots[index];
  const place = optionOf(parts.places.items, shot.place);
  const ground: StoryGround = place.dark ? "dark" : "light";
  const layout = shotLayout(shot, box);
  const part = (draw: () => void) => {
    ctx.save();
    draw();
    ctx.restore();
  };
  part(() => parts.places.draw(ctx, t - shot.startMs, { place: place.id, theme: paint.theme }, box));
  shot.props.forEach((p: ShotProp, i) => {
    const kind = optionOf(parts.props.items, p.prop);
    const from = wordTime(shot, p.word);
    part(() => parts.props.draw(ctx, t - from, { prop: kind.id, motion: optionOf(kind.motions, p.motion).id, face: !!p.face, showMs: shot.untilMs - from, ground }, layout.props[i]));
  });
  shot.figures.forEach((f, i) => {
    const look = optionOf(parts.figures.looks, f.look).id;
    const pose = optionOf(parts.figures.poses, f.pose).id;
    const from = poseBefore(story.shots[index - 1], f, i);
    part(() => parts.figures.draw(ctx, t - shot.startMs, { ...f, look, pose, ...(from ? { from: optionOf(parts.figures.poses, from).id } : {}), speaking: false, ground }, layout.figures[i]));
  });
  if (shot.number && layout.number) {
    const n = shot.number;
    const from = wordTime(shot, n.word);
    part(() => parts.numbers.draw(ctx, t - from, { kind: optionOf(parts.numbers.kinds, n.kind).id, value: n.value, unit: n.unit, label: n.label, showMs: shot.untilMs - from, font: paint.font, ground }, layout.number!));
  }
  if (shot.phrase && layout.phrase) {
    const ph = shot.phrase;
    const from = wordTime(shot, ph.word);
    part(() => parts.phrases.draw(ctx, t - from, { text: ph.text, look: optionOf(parts.phrases.looks, ph.look).id, ...(ph.accent !== undefined ? { accent: ph.accent } : {}), showMs: shot.untilMs - from, font: paint.font, ground }, layout.phrase!));
  }
}

/** The whole picture of a story at `t` ms of the project, inside `box`. Nothing is drawn outside the box. */
export function drawStory(ctx: Ctx, story: ManifestStory, state: StoryState, t: number, box: StoryBox, paint: StoryPaint, parts: StoryParts = STORY_PARTS): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  if (state.shot < 0) {
    // Before the first sentence: the place the story opens in.
    const first = story.shots[0];
    parts.places.draw(ctx, 0, { place: optionOf(parts.places.items, first?.place ?? story.place).id, theme: paint.theme }, box);
  } else {
    if (state.fade !== undefined && state.shot > 0) {
      drawShot(ctx, story, state.shot - 1, t, box, paint, parts);
      ctx.globalAlpha *= state.fade;
    }
    drawShot(ctx, story, state.shot, t, box, paint, parts);
  }
  ctx.restore();
}
