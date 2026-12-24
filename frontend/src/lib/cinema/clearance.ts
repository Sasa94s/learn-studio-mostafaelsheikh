/**
 * Keeps the hands out of the head, the body and each other. The character is a few round shapes in
 * the units of arms.ts: an egg for the head, a rounded block for the chest and belly, and balls
 * along each hand and forearm. A hand that comes closer than its gap is moved out, more the deeper
 * it is, so a move stays smooth. A gesture that means to touch has no gap, and stops at the skin.
 */
import { armPlace, type HandValues, type V } from "./arms";

/** From a shoulder to the middle of the body. */
const HALF = 0.573;
const HEAD = { pivot: [0, 0.36, 0.01], centre: [0, 0.68, 0.05], size: [0.44, 0.58, 0.5] } as const;
const BODY = { top: 0.22, front: 0.1, wide: 0.66, deep: 0.47 };
/** How thick a palm, a finger and a forearm are, from the middle out. */
const PALM = 0.1;
const FINGER = 0.07;
const FOREARM = 0.13;
const ROUNDS = 8;
/** How much one hand passes in front of the other rather than over it. With less, two hands that meet have two ways apart and jump between them. */
const PASS = 0.4;

const spin = (a: number, b: number, angle: number): [number, number] => [a * Math.cos(angle) + b * Math.sin(angle), b * Math.cos(angle) - a * Math.sin(angle)];

/** How far a point is inside the head, and the way out. The head turns, nods and tilts on its neck. */
function inHead(p: V, turn: HeadTurn, room: number): { depth: number; way: V } {
  let [x, y, z] = [p[0], p[1] - HEAD.pivot[1], p[2] - HEAD.pivot[2]];
  [x, y] = spin(x, y, turn.roll);
  [y, z] = spin(y, z, turn.pitch);
  [z, x] = spin(z, x, turn.yaw);
  const [a, b, c] = HEAD.size.map((s) => s + room);
  const [u, v, w] = [(x - HEAD.centre[0]) / a, (y - HEAD.centre[1]) / b, (z - HEAD.centre[2]) / c];
  const far = Math.hypot(u, v, w);
  if (far >= 1) return NOWHERE;
  let way: V = [u / a, v / b, w / c];
  const steep = Math.hypot(...way) || 1e-6;
  const depth = Math.min((far * (1 - far)) / steep, Math.min(a, b, c));
  way = [way[0] / steep, way[1] / steep, way[2] / steep];
  [way[2], way[0]] = spin(way[2], way[0], -turn.yaw);
  [way[1], way[2]] = spin(way[1], way[2], -turn.pitch);
  [way[0], way[1]] = spin(way[0], way[1], -turn.roll);
  return { depth, way };
}

/** The same for the chest and belly, a block with round corners that ends at the shoulders. */
function inBody(p: V, room: number): { depth: number; way: V } {
  const over = p[1] - BODY.top;
  if (over > room) return NOWHERE;
  const [a, c] = [BODY.wide + room, BODY.deep + room];
  const [u, w] = [p[0] / a, (p[2] - BODY.front) / c];
  const far = (Math.abs(u) ** 3 + Math.abs(w) ** 3) ** (1 / 3);
  if (far >= 1) return NOWHERE;
  const way: V = [(Math.sign(u) * u * u) / a, 0, (Math.sign(w) * w * w) / c];
  const steep = Math.hypot(...way) || 1e-6;
  // Near the top it is as easy to pass over the shoulder.
  const depth = Math.min((far * far * (1 - far)) / steep, room - over, c);
  return { depth, way: [way[0] / steep, 0, way[2] / steep] };
}

const NOWHERE: { depth: number; way: V } = { depth: 0, way: [0, 0, 0] };

export interface HeadTurn {
  pitch: number;
  yaw: number;
  roll: number;
}

interface Push {
  sum: V;
  weight: number;
  /** The forearm's own depth in the body: the elbow swings out for it. */
  elbow: number;
}

function push(to: Push, depth: number, way: V, side: number, share = 1): void {
  if (depth <= 0) return;
  to.weight += depth;
  // Back to the arm's own axes, where "out" is away from the body on both sides.
  to.sum[0] += depth * depth * way[0] * side * share;
  to.sum[1] += depth * depth * way[1] * share;
  to.sum[2] += depth * depth * way[2] * share;
}

type Hands = Record<"L" | "R", HandValues>;

/**
 * Moves both hands to where they are clear. `front` says which hand passes in front of the other: 1 the
 * left one, -1 the right one, and between them while they change over, so they never swap in one frame.
 */
export const clearHands = (hands: Hands, turn: HeadTurn, front: number): Hands => moveOut(hands, turn, front, ROUNDS);

/** Only out of the head and the body, for hands that are nearly clear already. */
export const clearOfBody = (hands: Hands, turn: HeadTurn): Hands => moveOut(hands, turn, null, 2);

function moveOut(hands: Hands, turn: HeadTurn, front: number | null, rounds: number): Hands {
  const now = { L: { ...hands.L }, R: { ...hands.R } };
  for (let round = 0; round < rounds; round++) {
    const balls = {} as Record<"L" | "R", { at: V; size: number; fore: boolean }[]>;
    const pushes: Record<"L" | "R", Push> = { L: { sum: [0, 0, 0], weight: 0, elbow: 0 }, R: { sum: [0, 0, 0], weight: 0, elbow: 0 } };
    for (const side of ["L", "R"] as const) {
      const s = side === "L" ? 1 : -1;
      const place = armPlace(now[side]);
      balls[side] = [...place.hand.map((at, i) => ({ at, size: i < 3 ? PALM : FINGER, fore: false })), ...place.fore.map((at) => ({ at, size: FOREARM, fore: true }))].map((b) => ({ ...b, at: [(b.at[0] + HALF) * s, b.at[1], b.at[2]] }));
      for (const b of balls[side]) {
        const room = b.size + (b.fore ? 0 : now[side].gap);
        const head = inHead(b.at, turn, room);
        const body = inBody(b.at, room);
        push(pushes[side], head.depth, head.way, s);
        push(pushes[side], body.depth, body.way, s);
        if (b.fore) pushes[side].elbow = Math.max(pushes[side].elbow, body.depth);
      }
    }
    const gap = Math.min(now.L.gap, now.R.gap);
    if (front !== null) for (const l of balls.L) for (const r of balls.R) {
      const way: V = [l.at[0] - r.at[0], l.at[1] - r.at[1], l.at[2] - r.at[2]];
      const depth = l.size + r.size + gap - Math.hypot(...way);
      if (depth <= 0) continue;
      // While they change over, one goes around the other: apart to the sides, not through each other.
      way[2] += PASS * front;
      way[0] += PASS * Math.sqrt(1 - front * front);
      const long = Math.hypot(...way) || 1;
      const out: V = [way[0] / long, way[1] / long, way[2] / long];
      push(pushes.L, depth, out, 1, 0.6);
      push(pushes.R, depth, [-out[0], -out[1], -out[2]], -1, 0.6);
    }
    for (const side of ["L", "R"] as const) {
      const { sum, weight, elbow } = pushes[side];
      if (!weight) continue;
      now[side].out += sum[0] / weight;
      now[side].up += sum[1] / weight;
      now[side].front += sum[2] / weight;
      now[side].elbow += elbow * 0.5;
    }
  }
  return now;
}
