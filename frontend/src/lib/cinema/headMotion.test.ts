/** The head of an avatar made in the designer: a picture's head slides and tilts, so it goes to each pose softly. */
import { describe, expect, it } from "vitest";
import { TALK_STYLES, cartoonActing, posesFromWords, softMoves, talkPreset } from "./talkStyles";

/** Phrases with short and long pauses, so the poses follow each other in every way they can. */
const WORDS = Array.from({ length: 70 }, (_, i) => {
  const startMs = i * 330 + Math.floor(i / 9) * 420 + Math.floor(i / 23) * 1500;
  return { text: "x", startMs, endMs: startMs + 290 };
});

describe("the head of a drawn picture that poses", () => {
  const HEAD = ["head.yaw", "head.pitch", "head.roll"];
  const degrees = (a: Record<string, number>, b: Record<string, number>, names = HEAD) => (Math.hypot(...names.map((k) => a[k] - b[k])) * 180) / Math.PI;

  it.each(TALK_STYLES.filter((s) => s !== "natural" && !talkPreset(s).stepMs))("%s: moves softly and never jumps", (style) => {
    const poses = posesFromWords(WORDS, style);
    const end = WORDS[WORDS.length - 1].endMs;
    const BODY = ["body.side", "body.lean", "body.twist"];
    let [soft, jump] = [0, 0];
    for (let t = 0; t < end; t += 33) {
      const [a, b, c] = [t, t + 1, t + 33].map((at) => softMoves(poses, 5, at, 0.6, () => 1, 0.06, style));
      jump = Math.max(jump, degrees(a, b), degrees(a, b, BODY));
      soft = Math.max(soft, degrees(a, c) / 0.033);
    }
    // In one thousandth of a second. A quick move is far under a jump, which is a degree or more.
    expect(jump).toBeLessThan(0.3);
    // The default style: slower than the eye reads as a jerk.
    if (style === "news") expect(soft).toBeLessThan(35);
  });

  it("reaches the same poses", () => {
    const poses = posesFromWords(WORDS, "news");
    for (const [i, p] of poses.entries()) {
      const before = (poses[i + 1]?.timeMs ?? p.timeMs + 3000) - 220;
      expect(degrees(softMoves(poses, 5, before, 0.6, () => 1, 0.06, "news"), cartoonActing(poses, 5, before, 0.6, () => 1, 0.06, "news"))).toBeLessThan(0.5);
    }
  });
});
