import { describe, expect, it } from "vitest";
import {
  MEDIA_FILE_PATTERN,
  createMediaStore,
  desktopBackend,
  extensionFor,
  memoryBackend,
  mediaIdFor,
  parseMediaRecord,
  sha256Hex,
} from "./localStore";

const clock = () => new Date("2026-12-21T12:00:00.000Z");

describe("local media store", () => {
  it("hashes with SHA-256", async () => {
    expect(await sha256Hex(new Blob(["abc"]))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("maps MIME types to file extensions, ignoring codecs", () => {
    expect(extensionFor("video/webm;codecs=vp9,opus")).toBe("webm");
    expect(extensionFor("audio/webm")).toBe("weba");
    expect(extensionFor("image/svg+xml")).toBe("bin");
  });

  it("stores, lists, reads and deletes a file with its record", async () => {
    const backend = memoryBackend();
    const store = createMediaStore(backend, clock);
    const rec = await store.putMedia(new Blob(["frame"], { type: "video/webm;codecs=vp9" }), {
      name: "Screen 1.webm",
      source: "recording",
      durationMs: 1500,
      width: 1920,
      height: 1080,
    });
    expect(rec).toMatchObject({ mime: "video/webm", bytes: 5, durationMs: 1500, width: 1920, height: 1080, source: "recording", createdAt: "2026-12-21T12:00:00.000Z" });
    expect(rec.id).toBe(mediaIdFor(rec.sha256));
    const names = await backend.list();
    expect(names.sort()).toEqual([`${rec.sha256}.meta.json`, `${rec.sha256}.webm`].sort());
    expect(names.every((n) => MEDIA_FILE_PATTERN.test(n) || n.endsWith(".meta.json"))).toBe(true);

    const got = await store.getMedia(rec.id);
    expect(got?.record).toEqual(rec);
    expect(await got?.blob.text()).toBe("frame");
    expect(await store.listMedia()).toEqual([rec]);

    expect(await store.deleteMedia(rec.id)).toBe(true);
    expect(await store.listMedia()).toEqual([]);
    expect(await backend.list()).toEqual([]);
    expect(await store.getMedia(rec.id)).toBeNull();
  });

  it("stores the same bytes once", async () => {
    const store = createMediaStore(memoryBackend(), clock);
    const a = await store.putMedia(new Blob(["same"], { type: "image/png" }), { name: "a.png", source: "upload" });
    const b = await store.putMedia(new Blob(["same"], { type: "image/png" }), { name: "b.png", source: "upload" });
    expect(b).toEqual(a);
    expect(await store.listMedia()).toHaveLength(1);
  });

  it("lists newest first and skips unfinished writes", async () => {
    const backend = memoryBackend();
    let t = 0;
    const store = createMediaStore(backend, () => new Date(Date.UTC(2026, 11, 21, 12, 0, t++)));
    const first = await store.putMedia(new Blob(["1"], { type: "audio/ogg" }), { name: "1", source: "recording" });
    const second = await store.putMedia(new Blob(["2"], { type: "audio/ogg" }), { name: "2", source: "recording" });
    await backend.write(`${"f".repeat(64)}.webm`, new Blob(["half"]));
    expect((await store.listMedia()).map((r) => r.id)).toEqual([second.id, first.id]);
  });

  it("refuses bad ids and malformed sidecars", async () => {
    const store = createMediaStore(memoryBackend(), clock);
    expect(await store.getMedia("../../etc/passwd")).toBeNull();
    expect(await store.deleteMedia("med_zz")).toBe(false);
    expect(parseMediaRecord({ sha256: "x", bytes: 1 })).toBeNull();
    expect(parseMediaRecord({ sha256: "a".repeat(64), bytes: 1, mime: "video/webm", name: "n", createdAt: "t", source: "hack" })).toBeNull();
    await expect(store.putMedia(new Blob(["x"]), { name: "x", source: "nope" as never })).rejects.toThrow();
  });

  it("writes through the Mac app's bridge", async () => {
    const files = new Map<string, ArrayBuffer>();
    const store = createMediaStore(
      desktopBackend({
        write: async (n, d) => void files.set(n, d),
        read: async (n) => files.get(n) ?? null,
        remove: async (n) => void files.delete(n),
        list: async () => [...files.keys()],
      }),
      clock
    );
    const rec = await store.putMedia(new Blob(["mic"], { type: "audio/webm" }), { name: "Mic.weba", source: "recording" });
    expect(files.has(`${rec.sha256}.weba`)).toBe(true);
    const got = await store.getMedia(rec.id);
    expect(got?.blob.type).toBe("audio/webm");
    expect(await got?.blob.text()).toBe("mic");
  });
});
