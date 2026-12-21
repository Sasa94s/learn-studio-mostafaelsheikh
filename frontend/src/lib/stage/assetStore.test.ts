import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function fakeLocalStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe("stage asset store", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("localStorage", fakeLocalStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps stage files in the local media store, keyed by SHA-256", async () => {
    const assets = await import("./assetStore");
    const media = await import("@/lib/media/localStore");
    const file = new Blob(["<svg/>"], { type: "image/svg+xml" });
    const sha = await assets.putAssetFile("asset_1", file);
    expect(sha).toMatch(/^[0-9a-f]{64}$/);
    expect(assets.assetSha256("asset_1")).toBe(sha);
    expect((await media.getMediaStore().listMedia()).map((r) => r.sha256)).toContain(sha);

    // A fresh page (empty memory cache) reads it back from the media store.
    vi.resetModules();
    const again = await import("./assetStore");
    const sameStore = (await import("@/lib/media/localStore")).getMediaStore();
    expect(sameStore).toBeDefined();
    expect(again.assetSha256("asset_1")).toBe(sha);
  });

  it("returns nothing for an asset this device does not have", async () => {
    const assets = await import("./assetStore");
    expect(await assets.getAssetFile("missing")).toBeUndefined();
    expect(assets.assetSha256("missing")).toBeUndefined();
  });
});
