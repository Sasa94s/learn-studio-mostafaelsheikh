import { describe, expect, it } from "vitest";
import { TakeJournal, discardUnfinished, recoverTake, unfinishedTakes } from "./journal";
import { memoryParts } from "./parts";
import { EMPTY_EDIT } from "./redo";

const KEY = "rec-1766500000000";
const none = async () => new Set<string>();

describe("a take on the disk while it records", () => {
  it("comes back after the app closed in the middle", async () => {
    const parts = memoryParts();
    const j = new TakeJournal(parts, KEY);
    j.write("mic", new Blob(["one "]));
    j.write("mic", new Blob(["two"]));
    j.note({ startedAt: "2026-12-23T10:00:00.000Z", durationMs: 9000, sources: [{ kind: "mic", mimeType: "audio/webm;codecs=opus", label: "Desk mic" }], edit: { ...EMPTY_EDIT, marks: [{ atMs: 100 }] }, script: null });
    await new Promise((r) => setTimeout(r, 0));

    expect(await unfinishedTakes(parts, async () => new Set([KEY]))).toEqual([]);
    const found = await unfinishedTakes(parts, none);
    expect(found).toMatchObject([{ key: KEY, bytes: 7 }]);
    const got = (await recoverTake(parts, KEY))!;
    expect(await got.sources[0].blob.text()).toBe("one two");
    expect(got).toMatchObject({ durationMs: 9000, startedAt: "2026-12-23T10:00:00.000Z", sources: [{ kind: "mic", mimeType: "audio/webm", label: "Desk mic", durationMs: 9000 }], edit: { marks: [{ atMs: 100 }] } });
    expect(got.warnings).toHaveLength(1);

    await discardUnfinished(parts, KEY);
    expect(await parts.list()).toEqual([]);
  });

  it("clears working files that hold no recording", async () => {
    const parts = memoryParts();
    await parts.put(`${KEY}.json`, "{");
    expect(await unfinishedTakes(parts, none)).toEqual([]);
    expect(await parts.list()).toEqual([]);
    expect(await recoverTake(parts, KEY)).toBeNull();
  });

  it("says once that the disk refused, and keeps what was written", async () => {
    const parts = memoryParts();
    const append = parts.append;
    let n = 0;
    parts.append = async (name, data) => {
      if (++n > 1) throw new Error("full");
      return append(name, data);
    };
    const j = new TakeJournal(parts, KEY);
    const said: string[] = [];
    j.onError = (m) => said.push(m);
    for (const t of ["a", "b", "c"]) j.write("mic", new Blob([t]));
    expect(await (await j.finish("mic", "audio/webm"))?.text()).toBe("a");
    expect(said).toEqual(["full"]);
  });
});
