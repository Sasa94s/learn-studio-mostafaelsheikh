import { describe, expect, it } from "vitest";
import { EMPTY_MONTAGE, montageFrom, montageLength, montageParts, montageWords, moveCut, openMontage, partsOf, saidAgain, sayWith, sourceOf, talkMs, toggleSplit, wholeTake, wordScale, type MontageTake } from "./montage";

const take = (id: string, word: number, level: number): MontageTake => ({
  id,
  heard: { durationMs: word * 4 + 500, phrases: [{ startMs: 100, endMs: 100 + word * 4 }], db: new Array(200).fill(level) },
  lined: { words: [0, 1, 2, 3].map((w) => ({ startMs: 100 + w * word, endMs: 100 + (w + 1) * word })), cuts: [0, 1, 2, 3, 4].map((w) => 100 + w * word) },
});
const A = take("a", 300, -20);
const B = take("b", 400, -26);
const WORDS = ["w0", "w1", "w2", "w3"];

describe("choosing between takes of a caption", () => {
  it("takes the newest take whole until something is picked", () => {
    expect(montageParts(EMPTY_MONTAGE, [A, B], 4)).toEqual([{ takeId: "b", words: [0, 4], range: { startMs: 100, endMs: 1700 } }]);
    expect(montageParts(EMPTY_MONTAGE, [], 4)).toEqual([]);
  });

  it("joins the start of one with the end of another, at one level", () => {
    const m = sayWith(sayWith(EMPTY_MONTAGE, "a", [0, 3], 4), "b", [3, 4], 4);
    const parts = montageParts(m, [A, B], 4);
    expect(parts.map((p) => [p.takeId, p.words, p.range.startMs, p.range.endMs, p.volume])).toEqual([
      ["a", [0, 3], 100, 1000, 1],
      ["b", [3, 4], 1300, 1700, 2],
    ]);
    expect(montageLength(parts)).toBe(1300);
    expect(montageWords(parts, [A, B], WORDS).map((w) => [w.startMs, w.endMs])).toEqual([[0, 300], [300, 600], [600, 900], [900, 1300]]);
  });

  it("splits and joins the caption, and keeps a split wherever the take changes", () => {
    expect(partsOf(EMPTY_MONTAGE, [0, 2], 4)).toEqual([[0, 2], [2, 4]]);
    let m = toggleSplit(EMPTY_MONTAGE, [0, 2], 3, 4);
    expect(partsOf(m, [0, 2], 4)).toEqual([[0, 2], [2, 3], [3, 4]]);
    m = sayWith(m, "a", [3, 4], 4);
    m = toggleSplit(m, [0, 2], 2, 4);
    expect(partsOf(m, [0, 2], 4)).toEqual([[0, 3], [3, 4]]);
    m = toggleSplit(m, [0, 2], 3, 4);
    expect(partsOf(m, [0, 2], 4)).toEqual([[0, 4]]);
    expect(montageParts(m, [A, B], 4)).toHaveLength(1);
  });

  it("says some words of a take with a newer recording, and nothing around them", () => {
    const part = (id: string, from: number): NonNullable<MontageTake["again"]>[number] => ({
      id,
      words: [1, 3],
      heard: { durationMs: 900, phrases: [{ startMs: from, endMs: from + 600 }], db: new Array(60).fill(-20) },
      lined: { span: [1, 3], words: [], cuts: [from, from, from + 300, from + 600, from + 600] },
    });
    const a = { ...A, again: [part("a1", 50), part("a2", 80)] };
    expect([0, 1, 2, 3].map((w) => sourceOf(a, w).id)).toEqual(["a", "a2", "a2", "a"]);
    const parts = wholeTake(a, 4);
    expect(parts.map((p) => [p.takeId, p.words, p.range.startMs, p.range.endMs])).toEqual([
      ["a", [0, 1], 100, 400],
      ["a2", [1, 3], 80, 680],
      ["a", [3, 4], 1000, 1300],
    ]);
    expect(montageFrom(parts, [a], 1.5, 3.5).map((p) => [p.takeId, p.range.startMs, p.range.endMs])).toEqual([["a2", 230, 680], ["a", 1000, 1150]]);
    expect(talkMs(montageFrom(parts, [a], 1, 3), [a])).toBe(600);
    // What is on the timeline opens as the take it belongs to.
    const again = openMontage(parts, 4, (id) => (id === "a2" ? "a" : id));
    expect(again.says).toEqual(["a", "a", "a", "a"]);
    expect(montageParts(again, [a, B], 4).map((p) => p.range)).toEqual(parts.map((p) => p.range));
  });

  it("knows when the words were said again", () => {
    const said = [{ startMs: 200, endMs: 700 }];
    expect(saidAgain([], 5000, 600)).toBe(false);
    expect(saidAgain(said, 1200, 600)).toBe(false);
    expect(saidAgain(said, 1700, 600)).toBe(true);
    // A breath in the middle of a longer part.
    expect(saidAgain(said, 1700, 2000)).toBe(false);
  });

  it("plays from a place in the caption, whichever take says it", () => {
    const parts = montageParts(sayWith(sayWith(EMPTY_MONTAGE, "a", [0, 2], 4), "b", [2, 4], 4), [A, B], 4);
    expect(montageFrom(parts, [A, B], 0)).toEqual(parts);
    expect(montageFrom(parts, [A, B], 1.5).map((p) => [p.takeId, p.range.startMs])).toEqual([["a", 550], ["b", 900]]);
    expect(montageFrom(parts, [A, B], 3).map((p) => [p.takeId, p.range.startMs, p.range.endMs])).toEqual([["b", 1300, 1700]]);
    expect(montageFrom(parts, [A, B], 4)).toEqual([]);
  });

  it("gives every word the same place across all takes, with room for its letters", () => {
    const scale = wordScale(["a", "extraordinary", "b"], [0, 1000, 1100, 2000]);
    expect([scale[0], scale[3]]).toEqual([0, 1]);
    expect(scale[2] - scale[1]).toBeGreaterThan(0.25);
  });

  it("moves a cut by hand, not past the other end, and opens again as it was placed", () => {
    let m = sayWith(sayWith(EMPTY_MONTAGE, "a", [0, 2], 4), "b", [2, 4], 4);
    const [first] = montageParts(m, [A, B], 4);
    m = moveCut(m, first, "end", 40, A.heard.durationMs);
    expect(montageParts(m, [A, B], 4)[0].range.endMs).toBe(740);
    m = moveCut(m, montageParts(m, [A, B], 4)[1], "start", 9999, B.heard.durationMs);
    const parts = montageParts(m, [A, B], 4);
    expect(parts[1].range.endMs - parts[1].range.startMs).toBe(80);
    expect(montageParts(openMontage(parts, 4), [A, B], 4)).toEqual(parts);
    // The caption was made shorter since: the old choice does not fit it.
    expect(openMontage(parts, 3)).toBe(EMPTY_MONTAGE);
  });
});
