/**
 * The hands never jump: at every change of pose they travel there. A jump is a wrist that is
 * somewhere else at once, measured in upper-arm lengths (an upper arm is about 26 cm).
 */
import { describe, expect, it } from "vitest";
import { TALK_STYLES, cartoonActing, posesFromWords, talkPreset } from "./talkStyles";

/** Phrases with short and long pauses, so the poses follow each other in every way they can. */
const WORDS = Array.from({ length: 70 }, (_, i) => {
  const startMs = i * 330 + Math.floor(i / 9) * 420 + Math.floor(i / 23) * 1500;
  return { text: "x", startMs, endMs: startMs + 290 };
});

const wrist = (c: Record<string, number>, side: "L" | "R") => {
  const a = (name: string) => c[`arm.${side}.${name}`];
  return [a("out") + 0.92 * a("foreOut"), -Math.cos(a("raise")) - 0.92 * a("foreDown"), a("forward") + 0.92 * a("foreForward")];
};

/** The furthest a wrist is moved at once, in a thousandth of a second. A quick move, however quick, is far under it. */
function jump(style: (typeof TALK_STYLES)[number], seed: number, live: number): { size: number; atMs: number } {
  const poses = posesFromWords(WORDS, style);
  const at = (t: number) => {
    const c = cartoonActing(poses, seed, t, live, () => 1, 0.06, style);
    return [wrist(c, "L"), wrist(c, "R")];
  };
  const far = (a: number[][], b: number[][]) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1], p[2] - b[i][2])));
  const out = { size: 0, atMs: 0 };
  const STEP = 32;
  let before = at(0);
  for (let t = STEP; t < WORDS[WORDS.length - 1].endMs; t += STEP) {
    const now = at(t);
    if (far(before, now) > 0.06) {
      // Closes in on the moment where most of it happens.
      let [from, to, a, b] = [t - STEP, t, before, now];
      while (to - from > 1) {
        const middle = at((from + to) / 2);
        if (far(a, middle) > far(middle, b)) [to, b] = [(from + to) / 2, middle];
        else [from, a] = [(from + to) / 2, middle];
      }
      const size = far(a, b);
      if (size > out.size) Object.assign(out, { size, atMs: Math.round(to) });
    }
    before = now;
  }
  return out;
}

describe("the hands never jump", () => {
  it.each(TALK_STYLES.filter((s) => !talkPreset(s).stepMs))("%s", (style) => {
    // At full strength, and calmer, where the resting pose shows through.
    for (const [live, seed] of [[0.6, 5], [0.35, 33]]) {
      const { size, atMs } = jump(style, seed, live);
      expect(size, `seed ${seed}, live ${live}, at ${atMs} ms`).toBeLessThan(0.07);
    }
  }, 60_000);
});
