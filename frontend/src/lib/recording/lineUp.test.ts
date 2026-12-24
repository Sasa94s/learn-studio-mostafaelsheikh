import { describe, expect, it } from "vitest";
import { guessWords, hear, lineUp, lineUpPart, naturalParts, placeOf, samePlace, speechDb } from "./lineUp";

const RATE = 16_000;
/** Five "words", each a sound of its own (two tones), with a pause after the third. */
const SOUNDS = [[300, 900], [500, 2200], [700, 1400], [250, 3000], [900, 1800]];
const WORDS = ["one", "two", "three,", "four", "five"];

/** Says the words: `ms` is how long each takes, `gaps` the quiet before each. */
function say(ms: number[], gaps: number[], level = 0.2) {
  const parts: number[] = [];
  const truth: { startMs: number; endMs: number }[] = [];
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.0008;
  const quiet = (n: number) => { for (let i = 0; i < (n * RATE) / 1000; i++) parts.push(noise()); };
  ms.forEach((len, w) => {
    quiet(gaps[w]);
    const startMs = (parts.length / RATE) * 1000;
    const n = (len * RATE) / 1000;
    for (let i = 0; i < n; i++) {
      const t = i / RATE;
      const edge = Math.min(1, i / 160, (n - i) / 160);
      parts.push(edge * level * (Math.sin(2 * Math.PI * SOUNDS[w][0] * t) + Math.sin(2 * Math.PI * SOUNDS[w][1] * t)) / 2 + noise());
    }
    truth.push({ startMs, endMs: (parts.length / RATE) * 1000 });
  });
  quiet(400);
  return { heard: hear({ samples: Float32Array.from(parts), sampleRate: RATE }), truth };
}

describe("lining up takes", () => {
  const a = say([300, 400, 350, 300, 400], [500, 0, 0, 500, 0]);
  const b = say([450, 380, 520, 420, 300], [1400, 40, 0, 900, 30], 0.05);

  it("lines up a recording of only some words with the same words of its take", () => {
    const [lined] = lineUp(WORDS, [a.heard], 0, a.truth);
    // The last two words, slower, after a long wait.
    const all = say([0, 0, 0, 450, 520], [0, 0, 0, 1200, 0]);
    const part = lineUpPart(WORDS, [3, 5], all.heard, a.heard, lined);
    expect(part.span).toEqual([3, 5]);
    expect(part.cuts).toHaveLength(6);
    expect(part.cuts.slice(0, 3)).toEqual([part.cuts[3], part.cuts[3], part.cuts[3]]);
    expect(Math.abs(part.cuts[4] - all.truth[4].startMs)).toBeLessThan(100);
    expect(part.cuts[3]).toBeGreaterThan(1000);
    expect(placeOf(0, part)).toBe(3);
    expect(placeOf(99_999, part)).toBe(5);
  });

  it("finds each word of one take in another said at another pace, later and quieter", () => {
    const [, other] = lineUp(WORDS, [a.heard, b.heard], 0, a.truth);
    other.words.forEach((w, i) => {
      expect(Math.abs(w.startMs - b.truth[i].startMs), `start of ${WORDS[i]}`).toBeLessThan(80);
      expect(Math.abs(w.endMs - b.truth[i].endMs), `end of ${WORDS[i]}`).toBeLessThan(80);
    });
    for (let w = 1; w < 5; w++) {
      expect(other.cuts[w]).toBeGreaterThan(b.truth[w - 1].endMs - 100);
      expect(other.cuts[w]).toBeLessThan(b.truth[w].startMs + 100);
    }
    // A pause is shared by both sides, and the wait before the first word is left out.
    expect(Math.abs(other.cuts[3] - (b.truth[2].endMs + 450))).toBeLessThan(60);
    expect(other.cuts[0]).toBeGreaterThan(1200);
  });

  it("the same place is as far into the same word", () => {
    const [first, second] = lineUp(WORDS, [a.heard, b.heard], 0, a.truth);
    const middle = (a.truth[3].startMs + a.truth[3].endMs) / 2;
    const there = samePlace(middle, first, second);
    expect(there).toBeGreaterThan(b.truth[3].startMs - 60);
    expect(there).toBeLessThan(b.truth[3].endMs);
    expect(samePlace(-5, first, second)).toBe(second.cuts[0]);
    expect(samePlace(1e9, first, second)).toBe(second.cuts[5]);
  });

  it("without times it shares the words over what was heard, with the comma on the pause", () => {
    const words = guessWords(WORDS, a.heard);
    expect(Math.abs(words[2].endMs - a.truth[2].endMs)).toBeLessThan(60);
    expect(Math.abs(words[3].startMs - a.truth[3].startMs)).toBeLessThan(60);
    expect(words.every((w, i) => w.endMs >= w.startMs && (i === 0 || w.startMs >= words[i - 1].endMs))).toBe(true);
    expect(guessWords(["a", "b"], { phrases: [], durationMs: 1000 })).toHaveLength(2);
  });

  it("splits the caption where it is written and said in parts", () => {
    const heard = [a.heard, b.heard];
    expect(naturalParts(["one", "two", "three", "four", "five"], heard, lineUp(WORDS, heard, 0, a.truth))).toEqual([0, 3]);
    expect(naturalParts(WORDS, [a.heard], lineUp(WORDS, [a.heard]))).toEqual([0, 3]);
  });

  it("tells how loud the talking is", () => {
    expect(speechDb(a.heard)! - speechDb(b.heard)!).toBeCloseTo(12, 0);
    expect(speechDb({ db: [-90, -90], phrases: [] })).toBeNull();
  });

  it("a silent take still has every cut in order", () => {
    const silent = hear({ samples: new Float32Array(RATE), sampleRate: RATE });
    const [, l] = lineUp(WORDS, [a.heard, silent]);
    expect(l.cuts).toHaveLength(6);
    expect(l.cuts.every((c, i) => Number.isFinite(c) && (i === 0 || c >= l.cuts[i - 1]))).toBe(true);
  });
});
