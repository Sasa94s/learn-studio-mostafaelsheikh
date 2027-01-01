/**
 * How a picture-story prop moves: eight motions, each a pure function of the time since the prop
 * started. Nothing is kept between frames, so a frame is the same however the playhead got there.
 */
import { clamp, smoothstep } from "@/lib/cinema/interpolate";

/** The eight motions. `ms` is how long each takes: the still-picture check counts a picture as moving for that long. */
export const MOTIONS = [
  { id: "appear", label: "Appears", labelAr: "يظهر", note: "Grows in from a little smaller and fades in", ms: 600 },
  { id: "unroll", label: "Unrolls", labelAr: "يتفرد", note: "Opens from its left edge, as a scroll does", ms: 1200 },
  { id: "fill", label: "Fills", labelAr: "يتملى", note: "A sector fills up, as time runs", ms: 2000 },
  { id: "grow", label: "Grows", labelAr: "يكبر", note: "Rises from its base, one block at a time", ms: 1000 },
  { id: "turn", label: "Turns", labelAr: "يلف", note: "Leans a little to one side, then back", ms: 1400 },
  { id: "burst", label: "Bursts", labelAr: "يتفرقع", note: "Pushes its pieces out and fades", ms: 900 },
  { id: "fly-away", label: "Flies away", labelAr: "يطير بعيد", note: "Drifts up and out of the picture", ms: 2200 },
  { id: "draw", label: "Draws itself", labelAr: "يترسم بنفسه", note: "Is drawn from the top down", ms: 1600 },
] as const;

export type StoryMotionId = (typeof MOTIONS)[number]["id"];
export const MOTION_IDS = MOTIONS.map((m) => m.id) as StoryMotionId[];

/** What a prop shows at one moment: each value is its rest value when the motion does not use it. */
export interface MotionState {
  /** 0 to 1. */
  alpha: number;
  scale: number;
  /** Moves, as a share of the prop's size. */
  dx: number;
  dy: number;
  /** Degrees. */
  rot: number;
  /** 0 to 1: how much of the prop's width is shown, from its left edge. */
  reveal: number;
  /** 0 to 1: how full a sector of the prop is, as a share of a turn. */
  fill: number;
  /** 0 to 1: how much of the prop's height is up, from its base. */
  grow: number;
  /** 0 to 1: how far the pieces have left the middle. */
  burst: number;
  /** 0 to 1: how much of the prop's height is drawn, from its top. */
  drawn: number;
}

const REST: MotionState = { alpha: 1, scale: 1, dx: 0, dy: 0, rot: 0, reveal: 1, fill: 1, grow: 1, burst: 0, drawn: 1 };

export function durationOf(id: StoryMotionId): number {
  return MOTIONS.find((m) => m.id === id)!.ms;
}

/** The motion `t` ms after the prop started. It holds its end state after `ms`; it does not loop. */
export function motionAt(id: StoryMotionId, t: number): MotionState {
  const p = clamp(t / durationOf(id), 0, 1);
  const e = 1 - (1 - p) ** 3;
  const s: MotionState = { ...REST };
  switch (id) {
    case "appear":
      s.scale = 0.6 + 0.4 * e;
      s.alpha = e;
      break;
    case "unroll":
      s.reveal = e;
      break;
    case "fill":
      s.fill = e;
      break;
    case "grow":
      s.grow = e;
      break;
    case "turn":
      s.rot = Math.sin(p * Math.PI) * 14;
      break;
    case "burst":
      s.burst = e;
      s.scale = 1 + 0.12 * e;
      s.alpha = 1 - smoothstep(0.55, 1, p);
      break;
    case "fly-away":
      s.dy = -0.9 * e;
      s.dx = 0.06 * Math.sin(p * Math.PI * 2);
      s.alpha = 1 - smoothstep(0.55, 1, p);
      break;
    case "draw":
      s.drawn = e;
      break;
  }
  return s;
}
