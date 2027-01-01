/**
 * Draws a simple figure at a time: `drawFigure(ctx, timeMs, params, box)`, a pure function, so the
 * stage and the export show the same picture. The figure always stands whole inside its box: its
 * size is set from everything it can reach in any pose, and a frame that would still pass an edge
 * is made smaller. See docs/Simple-Figures.md.
 */
import { drift, hashSeed, randomAt } from "@/lib/cinema/random";
import { boundsOf, buildFigure, type Bounds, type Built, type FigurePoints, type Shape } from "./build";
import type { FigureLook } from "./look";
import { MOVE_MS, POSES, blendFace, blendPose, feelingById, moveProgress, poseById, type Pt } from "./poses";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FigureState {
  look: FigureLook;
  pose: string;
  feeling?: string;
  /** The pose and feeling it had before; the move to the new ones starts at time 0. */
  from?: { pose?: string; feeling?: string };
  moveMs?: number;
  /** How open the mouth is from speech, 0 to 1. */
  talk?: number;
  /** No breathing, blinking or swaying: a still picture. */
  still?: boolean;
  mirrored?: boolean;
  noSupport?: boolean;
  /** Two figures with different seeds do not blink and sway together. */
  seed?: string;
}

const BLINK_EVERY = 3400;
const BLINK_MS = 150;

/** 1 with the eyes open, down to 0 in the middle of a blink. */
function blinkAt(seed: number, ms: number): number {
  const n = Math.floor(ms / BLINK_EVERY);
  const at = n * BLINK_EVERY + 400 + randomAt(seed, n) * (BLINK_EVERY - 800);
  const d = Math.abs(ms - at) / (BLINK_MS / 2);
  return d >= 1 ? 1 : d;
}

/** The figure at a time, in its own lengths, before it is placed in a box. */
export function figureFrame(timeMs: number, s: FigureState): Built {
  const look = s.look;
  const t = Math.max(0, timeMs);
  const to = poseById(s.pose).at(t);
  const feeling = feelingById(s.feeling ?? look.feeling).face;
  let pose = to;
  let face = feeling;
  if (s.from && timeMs < (s.moveMs ?? MOVE_MS)) {
    const p = moveProgress(timeMs, s.moveMs ?? MOVE_MS);
    const before = poseById(s.from.pose ?? s.pose).at(t);
    pose = blendPose(before, to, p.hands);
    // The weight goes down a little in the middle of a move.
    pose = { ...pose, hip: [pose.hip[0], pose.hip[1] - p.dip * 1.1] };
    face = blendFace(feelingById(s.from.feeling ?? s.feeling ?? look.feeling).face, feeling, p.body);
  }
  if (s.still) return buildFigure(look, pose, face, { talk: s.talk, timeMs: t, noSupport: s.noSupport });
  const seed = hashSeed(s.seed ?? "figure");
  const breath = Math.sin((t / 2100) * Math.PI * 2);
  const sway = drift(seed, t / 2600);
  pose = {
    ...pose,
    lift: pose.lift + breath * 0.28,
    turn: pose.turn + sway * 0.05,
    tilt: pose.tilt + drift(seed ^ 0x51f3, t / 3100) * 1.2,
    handL: [pose.handL[0], pose.handL[1] + breath * 0.18],
    handR: [pose.handR[0], pose.handR[1] + breath * 0.18],
  };
  return buildFigure(look, pose, face, { talk: s.talk, blink: blinkAt(seed, t), timeMs: t, noSupport: s.noSupport });
}

const reachOf = new WeakMap<FigureLook, Bounds>();

/**
 * Everything a look can reach in any pose of the library, the same on both sides. A figure is sized
 * from this, so it keeps one size whatever it does and never touches its box.
 */
export function figureReach(look: FigureLook): Bounds {
  const known = reachOf.get(look);
  if (known) return known;
  const all = { x0: 0, y0: 0, x1: 0, y1: 0 };
  for (const p of POSES) {
    for (let ms = 0; ms < 3200; ms += 275) {
      const b = boundsOf(buildFigure(look, p.at(ms), feelingById("dizzy").face, { timeMs: ms }).shapes);
      all.x0 = Math.min(all.x0, b.x0, -b.x1);
      all.y0 = Math.min(all.y0, b.y0);
      all.y1 = Math.max(all.y1, b.y1);
    }
  }
  const out = { x0: all.x0 - 0.6, x1: -all.x0 + 0.6, y0: all.y0 - 0.6, y1: all.y1 + 0.3 };
  reachOf.set(look, out);
  return out;
}

export interface Placement {
  /** Where the ground between the feet is, and how many pixels a length unit takes. */
  x: number;
  y: number;
  scale: number;
  mirrored: boolean;
}

/** Where a frame goes in a box: on the box's lower edge, in its middle, whole. */
export function placeFigure(look: FigureLook, shapes: readonly Shape[], box: Box, mirrored = false): Placement {
  const reach = figureReach(look);
  const now = boundsOf(shapes);
  // A move between two poses can pass the reach of both: that frame is made smaller, never cut.
  const halfW = Math.max(reach.x1, -now.x0, now.x1);
  const top = Math.min(reach.y0, now.y0);
  const bottom = Math.max(reach.y1, now.y1);
  const scale = Math.max(0, Math.min(box.w / (halfW * 2), box.h / (bottom - top)));
  return { x: box.x + box.w / 2, y: box.y + box.h - bottom * scale, scale, mirrored };
}

type Ctx = Pick<CanvasRenderingContext2D, "save" | "restore" | "translate" | "scale" | "beginPath" | "moveTo" | "lineTo" | "closePath" | "fill" | "stroke"> & {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
};

export function paintShapes(ctx: Ctx, shapes: readonly Shape[], at: Placement) {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(at.mirrored ? -at.scale : at.scale, at.scale);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const s of shapes) {
    ctx.beginPath();
    s.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (s.closed) ctx.closePath();
    if (s.fill) {
      ctx.fillStyle = s.fill;
      ctx.fill();
    }
    if (s.stroke) {
      ctx.strokeStyle = s.stroke;
      ctx.lineWidth = s.width ?? 1;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** The figure's points in the pixels of the box it was drawn in. */
export function placedPoints(points: FigurePoints, at: Placement): { head: Pt; headR: number; handL: Pt; handR: Pt; chest: Pt; footL: Pt; footR: Pt } {
  const p = ([x, y]: Pt): Pt => [at.x + (at.mirrored ? -x : x) * at.scale, at.y + y * at.scale];
  // Mirrored, the figure's left hand is on the other side of the picture, and is still its left hand.
  return { head: p(points.head), headR: points.headR * at.scale, handL: p(points.handL), handR: p(points.handR), chest: p(points.chest), footL: p(points.footL), footR: p(points.footR) };
}

/**
 * Draws the figure at a time, whole inside the box, standing on its lower edge. The same time gives
 * the same picture. Returns where its head, hands and feet are, for a prop or a phrase beside it.
 */
export function drawFigure(ctx: Ctx, timeMs: number, state: FigureState, box: Box) {
  const frame = figureFrame(timeMs, state);
  const mirrored = (state.mirrored ?? false) !== state.look.mirrored;
  const at = placeFigure(state.look, frame.shapes, box, mirrored);
  paintShapes(ctx, frame.shapes, at);
  return placedPoints(frame.points, at);
}

const r1 = (v: number) => String(Math.round(v * 100) / 100);

/** The same shapes as SVG, for the avatar library and for tests. */
export function shapesSvg(shapes: readonly Shape[], at: Placement): string {
  const art = shapes
    .map((s) => {
      const d = `M${s.pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join("L")}${s.closed ? "Z" : ""}`;
      return `<path d="${d}" fill="${s.fill ?? "none"}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${r1(s.width ?? 1)}"` : ""}/>`;
    })
    .join("");
  return `<g transform="translate(${r1(at.x)} ${r1(at.y)}) scale(${r1(at.mirrored ? -at.scale : at.scale)} ${r1(at.scale)})" stroke-linecap="round" stroke-linejoin="round">${art}</g>`;
}
