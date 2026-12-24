/** The motion model's movement at a time, as the studio's own channels. */
import type { VoiceMotion } from "@/types/voiceMotion";
import { clamp, lerp } from "@/lib/cinema/interpolate";
import network from "./network.json";

export interface MovesNow {
  head: { pitch: number; yaw: number; roll: number };
  body: { lean: number; side: number; twist: number };
  brow: { down: number; inner: number; outer: number };
  squint: number;
  gaze: { x: number; y: number };
  /** How shut the eyes are. */
  lids: number;
}

/** Eases the head off as it nears what a face holds, so it never stops dead at a wall. */
export function withinHead(name: keyof MovesNow["head"], v: number): number {
  const limit = (network.headRange[name] * Math.PI) / 180;
  const free = 0.6 * limit;
  const size = Math.abs(v);
  return size <= free ? v : Math.sign(v) * (free + (limit - free) * Math.tanh((size - free) / (limit - free)));
}

/** The movement at a time of the project; before and after it, its first and last moment. */
export function movesAt(m: VoiceMotion, timeMs: number): MovesNow {
  const x = clamp(((timeMs - m.startMs) * m.fps) / 1000, 0, m.lids.length - 1);
  const i = Math.floor(x);
  const read = (row: ArrayLike<number>) => lerp(row[i], row[Math.min(i + 1, row.length - 1)], x - i);
  const [pitch, yaw, roll, lean, side, twist, down, inner, outer, squint, gx, gy] = m.moves.map(read);
  return { head: { pitch, yaw, roll }, body: { lean, side, twist }, brow: { down, inner, outer }, squint, gaze: { x: gx, y: gy }, lids: read(m.lids) };
}
