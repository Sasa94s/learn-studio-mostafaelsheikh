import { describe, expect, it } from "vitest";
import { followStep } from "./follow";

/** Plays a picture for `seconds` against the moments its word is at, and returns where it was in each frame. */
function follow(want: (t: number) => number, rate: number, seconds: number): number[] {
  const seen: number[] = [];
  let at = want(0);
  let waiting = false;
  for (let t = 0; t < seconds; t += 1 / 60) {
    const step = followStep(at, want(t), waiting);
    if (step === "jump") at = want(t);
    waiting = step === "wait";
    if (!waiting) at += rate / 60;
    seen.push(at);
  }
  return seen;
}

describe("a picture that follows the take that is heard", () => {
  it("never goes back while the other take pauses, and goes on after it", () => {
    // Its word stands still for two seconds in the middle.
    const want = (t: number) => (t < 1 ? t : t < 3 ? 1 : t - 2);
    const seen = follow(want, 1, 5);
    expect(seen.every((v, i) => !i || v >= seen[i - 1])).toBe(true);
    expect(Math.max(...seen.map((v, i) => Math.abs(v - want(i / 60))))).toBeLessThan(0.4);
    expect(seen[seen.length - 1]).toBeCloseTo(3, 0);
  });

  it("jumps when it is behind, or when the playhead was moved back", () => {
    expect(followStep(1, 1.5, false)).toBe("jump");
    expect(followStep(5, 1, false)).toBe("jump");
    expect(followStep(5, 1, true)).toBe("jump");
  });

  it("does not stop and start around its word", () => {
    expect(followStep(1.1, 1, false)).toBe("play");
    expect(followStep(1.1, 1, true)).toBe("wait");
    expect(followStep(1, 1, true)).toBe("play");
  });
});
