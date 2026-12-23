import { describe, expect, it } from "vitest";
import { EMPTY_EDIT, RedoLog, keptRanges, lastPhraseStart, lengthOf, parseEdit, snapToPhrase, takeCuts, toKept } from "./redo";

describe("saying it again", () => {
  it("leaves out the first try and the going back, and keeps the rest", () => {
    const log = new RedoLog();
    log.back(4000, 6000, "Line two");
    expect(log.cuts(6500)).toEqual([{ startMs: 4000, endMs: 6500 }]);
    log.ready(9000);
    const edit = log.finish(15_000, [], { trimEnds: false });
    expect(edit.redos).toHaveLength(1);
    expect(edit.redos[0]).toMatchObject({ label: "Line two", use: 1 });
    expect(keptRanges(15_000, takeCuts(edit, 15_000))).toEqual([
      { startMs: 0, endMs: 4000 },
      { startMs: 9000, endMs: 15_000 },
    ]);
  });

  it("keeps every try of the same line together, and any one of them can be used", () => {
    const log = new RedoLog();
    log.back(4000, 6000);
    log.ready(9000);
    log.back(9100, 11_000);
    log.ready(12_000);
    log.closeLast(14_000);
    const edit = log.finish(20_000, [], { trimEnds: false });
    expect(edit.redos).toHaveLength(1);
    expect(edit.redos[0].tries).toHaveLength(3);
    const used = (use: number) => keptRanges(20_000, takeCuts({ ...edit, redos: [{ ...edit.redos[0], use }] }, 20_000));
    expect(used(2)).toEqual([{ startMs: 0, endMs: 4000 }, { startMs: 12_000, endMs: 20_000 }]);
    expect(used(0)).toEqual([{ startMs: 0, endMs: 6000 }, { startMs: 14_000, endMs: 20_000 }]);
  });

  it("goes further back over an earlier redo without bringing its mistakes back", () => {
    const log = new RedoLog();
    log.back(4000, 6000);
    log.ready(7000);
    log.back(2000, 10_000);
    log.ready(11_000);
    const edit = log.finish(15_000, [], { trimEnds: false });
    expect(edit.redos).toHaveLength(1);
    expect(keptRanges(15_000, takeCuts(edit, 15_000))).toEqual([{ startMs: 0, endMs: 2000 }, { startMs: 11_000, endMs: 15_000 }]);
    const first = { ...edit, redos: [{ ...edit.redos[0], use: 0 }] };
    expect(takeCuts(first, 15_000)).toContainEqual({ startMs: 4000, endMs: 7000 });
  });

  it("leaves out what was gone back over when the take stops before the new try", () => {
    const log = new RedoLog();
    log.back(4000, 6000);
    expect(keptRanges(7000, takeCuts(log.finish(7000, [], { trimEnds: false }), 7000))).toEqual([{ startMs: 0, endMs: 4000 }]);
  });

  it("does not keep the wait before the new try starts speaking", () => {
    const log = new RedoLog();
    log.back(4000, 6000);
    log.ready(9000);
    const edit = log.finish(15_000, [{ startMs: 500, endMs: 6000 }, { startMs: 11_000, endMs: 14_000 }], { trimEnds: false });
    expect(keptRanges(15_000, takeCuts(edit, 15_000))[1].startMs).toBe(10_750);
  });
});

describe("silence", () => {
  const phrases = [{ startMs: 2000, endMs: 4000 }, { startMs: 9000, endMs: 10_000 }];
  it("cuts the ends and shortens long pauses in their middle", () => {
    const kept = keptRanges(15_000, takeCuts({ ...EMPTY_EDIT, trimEnds: true, maxPauseMs: 1000 }, 15_000, phrases));
    expect(kept).toEqual([{ startMs: 1700, endMs: 4500 }, { startMs: 8500, endMs: 10_500 }]);
    expect(lengthOf(kept)).toBe(4800);
  });
  it("cuts nothing when nobody was heard", () => {
    expect(takeCuts({ ...EMPTY_EDIT, trimEnds: true }, 15_000, [])).toEqual([]);
  });
});

it("maps a moment of the recording to where it plays", () => {
  const kept = [{ startMs: 0, endMs: 4000 }, { startMs: 9000, endMs: 15_000 }];
  expect([1000, 6000, 10_000].map((t) => toKept(t, kept))).toEqual([1000, 4000, 5000]);
});

it("finds the start of the sentence, with room for its first sound", () => {
  const phrases = [{ startMs: 1000, endMs: 2000 }, { startMs: 5000, endMs: 7000 }];
  expect(lastPhraseStart(phrases, 7500)).toBe(4880);
  expect(lastPhraseStart(phrases, 4880)).toBe(880);
  expect(lastPhraseStart([], 4880)).toBe(0);
  expect(snapToPhrase(5600, phrases)).toBe(4880);
  expect(snapToPhrase(3400, phrases)).toBe(3400);
});

it("repairs a stored edit", () => {
  expect(parseEdit("no")).toEqual(EMPTY_EDIT);
  expect(parseEdit({ redos: [{ id: "a", use: 1, tries: [{ startMs: "x" }], dead: [] }], marks: [{ atMs: 5 }, {}], maxPauseMs: -1 })).toEqual({ ...EMPTY_EDIT, marks: [{ atMs: 5 }] });
});
