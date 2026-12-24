import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_CLIP_SECONDS, clipsOf, deleteClipsOf, memoryClipStore, newClip, saveClip } from "./referenceClips";

const file = (type = "audio/mpeg", name = "scene one.mp3") => new File([new Uint8Array([1, 2, 3])], name, { type });

describe("reference voice clips", () => {
  it("keeps a clip with its notes next to its private avatar", async () => {
    const store = memoryClipStore();
    const clip = newClip("private-a", file(), 12, "2026-12-23T10:00:00Z");
    await saveClip(store, clip);
    await saveClip(store, { ...clip, notes: "Fast, then a long pause." });
    await saveClip(store, newClip("private-b", file(), 5));
    const mine = await clipsOf(store, "private-a");
    expect(mine.map((c) => [c.name, c.notes])).toEqual([["scene one", "Fast, then a long pause."]]);
  });

  it("refuses shared avatars, other files and long clips", async () => {
    const store = memoryClipStore();
    await expect(saveClip(store, newClip("avatar-1", file(), 5))).rejects.toThrow("private avatar");
    await expect(saveClip(store, newClip("private-a", file("image/png"), null))).rejects.toThrow("audio or video");
    await expect(saveClip(store, newClip("private-a", file(), MAX_CLIP_SECONDS + 1))).rejects.toThrow("longer than");
    expect(await store.list()).toEqual([]);
  });

  it("deletes the clips of one avatar only", async () => {
    const store = memoryClipStore();
    await saveClip(store, newClip("private-a", file(), 5));
    await saveClip(store, newClip("private-b", file(), 5));
    await deleteClipsOf(store, "private-a");
    expect((await store.list()).map((c) => c.avatarId)).toEqual(["private-b"]);
  });

  it("is read only by its own panel and the avatar's deletion, never by voice, media or export code", () => {
    const src = path.resolve(__dirname, "../..");
    const users = (readdirSync(src, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !/referenceClips(\.test)?\.ts$/.test(f))
      .filter((f) => /referenceClips|learn-studio-reference-clips/.test(readFileSync(path.join(src, f), "utf8")))
      .map((f) => f.replaceAll("\\", "/"))
      .sort();
    expect(users).toEqual(["app/page.tsx", "components/avatars/ReferenceClips.tsx"]);
  });
});
