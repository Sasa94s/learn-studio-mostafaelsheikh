import { describe, expect, it } from "vitest";
import { DEMO_USERS } from "@/lib/auth";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { exportVideoGeneratorBundle } from "@/lib/bundleExporter";
import { renderExport, type RenderRequest } from "@/lib/export/encode";
import { EXPORT_PRESETS } from "@/lib/export/presets";
import { FastApiRepository, assertSavableAvatar, assertSavablePrivateAvatar, assertSharablePreset, getDemoRepository } from "@/lib/storage";
import { prepareOutput, type ProjectRender } from "@/lib/social/prepare";
import type { ProjectOutput } from "@/lib/social/outputs";
import type { AvatarPortrait, AvatarProfile } from "@/types/avatar";
import { DEFAULT_AVATAR_SELECTION, assignAvatar, cloneAvatar, createAvatar, mergeWithKit } from "./library";
import { copyRig, deleteRig, readRigs, rigFor, RIGS_STORAGE_KEY } from "./rigStore";
import { sceneFromSkit } from "@/lib/skits/scene";
import { skitFromTemplate, skitTemplate } from "@/lib/skits/templates";
import type { MediaStore } from "@/lib/media/localStore";
import {
  PrivateAvatarError,
  createPrivateAvatar,
  isPrivateAvatarId,
  removeChange,
  restoreChange,
  saveChange,
  splitPrivate,
  usesPrivateAvatar,
  validatePrivateAvatar,
  withoutPrivateAvatars,
  type PrivateChange,
} from "./privateAvatars";

const picture = (name: string): AvatarPortrait => ({
  fileName: `${name}.png`,
  mimeType: "image/png",
  dataUrl: `data:image/png;base64,${name}`,
  width: 1,
  height: 1,
  sha256: "a".repeat(64),
  uploadedAt: "2026-12-23T00:00:00Z",
});
const apply = (all: AvatarProfile[], c: PrivateChange) => [...all.filter((a) => !c.writes.some((w) => w.id === a.id)), ...c.writes];
const toon = createPrivateAvatar(picture("one"));
const onStage = assignAvatar(DEFAULT_PRESETS[0], toon);

describe("private avatars", () => {
  it("are cartoons with their own picture, and a copy stays private", () => {
    expect(validatePrivateAvatar(toon)).toEqual([]);
    expect(validatePrivateAvatar(createPrivateAvatar()).join(" ")).toMatch(/picture/);
    expect(validatePrivateAvatar({ ...toon, kind: "primary-human-3d" }).join(" ")).toMatch(/Cartoon/);
    expect(isPrivateAvatarId(cloneAvatar(toon).id)).toBe(true);
    expect(isPrivateAvatarId(cloneAvatar(createAvatar("secondary-cartoon-3d")).id)).toBe(false);
  });

  it("never mix with the shared library", () => {
    expect(() => assertSavableAvatar(toon)).toThrow(/private/i);
    expect(() => assertSavablePrivateAvatar(createAvatar("secondary-cartoon-3d"))).toThrow(/not a private avatar/);
    expect(mergeWithKit([toon]).some((a) => a.id === toon.id)).toBe(false);
  });

  it("are listed and changed by the owner only", async () => {
    const owner = getDemoRepository(DEMO_USERS.owner);
    expect((await owner.savePrivateAvatars([toon])).map((a) => a.id)).toEqual([toon.id]);
    for (const role of ["reviewer", "author", "ai_pipeline", "learner"] as const) {
      const other = getDemoRepository(DEMO_USERS[role]);
      expect(await other.listPrivateAvatars()).toEqual([]);
      await expect(other.savePrivateAvatars([toon])).rejects.toThrow(/owner/);
      await expect(other.deletePrivateAvatar(toon.id)).rejects.toThrow(/owner/);
      expect(await new FastApiRepository(DEMO_USERS[role]).listPrivateAvatars()).toEqual([]);
    }
  });
});

describe("the avatar archive", () => {
  it("keeps the version before each edit, and nothing when nothing changed", () => {
    expect(saveChange([toon], { ...toon }).writes).toHaveLength(1);
    const c = saveChange([toon], { ...toon, portrait: picture("two") });
    const { current, archived } = splitPrivate(apply([toon], c));
    expect(current.map((a) => a.portrait?.fileName)).toEqual(["two.png"]);
    expect(archived.map((a) => [a.portrait?.fileName, a.archive?.versionOf])).toEqual([["one.png", toon.id]]);
    expect(c.models).toEqual([{ from: toon.id, to: archived[0].id }]);
    expect(archived.concat(current).flatMap(validatePrivateAvatar)).toEqual([]);
  });

  it("brings an earlier version back and archives the one it replaces", () => {
    let all = apply([toon], saveChange([toon], { ...toon, portrait: picture("two") }));
    const old = splitPrivate(all).archived[0];
    const change = restoreChange(all, old.id);
    all = apply(all, change);
    const data: Record<string, string> = {
      [RIGS_STORAGE_KEY]: JSON.stringify({ [toon.id]: { mediaId: "new", sha256: "n", name: "n" }, [old.id]: { mediaId: "old", sha256: "o", name: "o" } }),
    };
    const storage = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
    for (const m of change.models) copyRig(m.from, m.to, storage);
    expect(Object.fromEntries(Object.entries(readRigs(storage)).map(([id, r]) => [id, r.mediaId]))).toEqual({ [toon.id]: "old", [old.id]: "new" });
    const { current, archived } = splitPrivate(all);
    expect(current.map((a) => [a.id, a.portrait?.fileName])).toEqual([[toon.id, "one.png"]]);
    expect(archived.map((a) => a.portrait?.fileName)).toEqual(["two.png"]);
  });

  it("removes into the archive and brings back as it was", () => {
    const gone = apply([toon], removeChange([toon], toon.id));
    expect(splitPrivate(gone).current).toEqual([]);
    const back = apply(gone, restoreChange(gone, toon.id));
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ id: toon.id, name: toon.name });
    expect(back[0].archive).toBeUndefined();
  });

  it("moves the 3D model along, and deletes the file only with the last one that plays it", async () => {
    const data: Record<string, string> = { [RIGS_STORAGE_KEY]: JSON.stringify({ a: { mediaId: "med_1", sha256: "x", name: "toon.glb" } }) };
    const storage = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
    const deleted: string[] = [];
    const store = { deleteMedia: async (id: string) => (deleted.push(id), true) } as unknown as MediaStore;
    copyRig("a", "old", storage);
    expect(rigFor("old", storage)?.mediaId).toBe("med_1");
    await deleteRig(store, "old", storage);
    expect(deleted).toEqual([]);
    await deleteRig(store, "a", storage);
    expect(deleted).toEqual(["med_1"]);
    copyRig("none", "a", storage);
    expect(rigFor("a", storage)).toBeNull();
  });
});

describe("nothing with a private avatar leaves the studio", () => {
  it("refuses an acted scene whose presenter's Cartoon version is private, also while the Real one is on stage", async () => {
    const preset = { ...DEFAULT_PRESETS[0], avatars: { ...DEFAULT_AVATAR_SELECTION, secondaryId: createPrivateAvatar(picture("a")).id } };
    const skit = skitFromTemplate(skitTemplate("know-it-all")!);
    expect(skit.cast.some((m) => !m.look && !m.asOnStage)).toBe(true);
    const source = { cinema: { video: { scenes: [sceneFromSkit(skit, { title: "Scene" })] } } };
    for (const exportPreset of EXPORT_PRESETS) {
      await expect(renderExport({ preset, source, exportPreset, frame: { theme: "light", presenter: "primary" } } as unknown as RenderRequest)).rejects.toThrow(PrivateAvatarError);
    }
  });

  it("is refused by every export format, the kit, social posts and the shared vault", async () => {
    expect(usesPrivateAvatar(onStage)).toBe(true);
    for (const exportPreset of EXPORT_PRESETS) {
      await expect(renderExport({ preset: onStage, exportPreset } as RenderRequest)).rejects.toThrow(PrivateAvatarError);
    }
    await expect(exportVideoGeneratorBundle(onStage)).rejects.toThrow(PrivateAvatarError);
    const render = { project: { preset: onStage } } as ProjectRender;
    for (const type of ["render", "still", "asset", "media"]) {
      await expect(prepareOutput(render, { source: { type } } as ProjectOutput)).rejects.toThrow(PrivateAvatarError);
    }
    expect(() => assertSharablePreset(onStage)).toThrow(/vault/);
    await expect(getDemoRepository(DEMO_USERS.owner).savePreset(onStage)).rejects.toThrow(/vault/);
    await expect(new FastApiRepository(DEMO_USERS.owner).savePreset(onStage)).rejects.toThrow(/vault/);
  });

  it("is free again once the private avatar is off the stage", () => {
    const free = withoutPrivateAvatars(onStage);
    expect(usesPrivateAvatar(free)).toBe(false);
    expect(free.avatars).toBeUndefined();
    const custom = createAvatar("primary-human-3d");
    expect(withoutPrivateAvatars(assignAvatar(onStage, custom)).avatars?.primaryId).toBe(custom.id);
    expect(withoutPrivateAvatars(DEFAULT_PRESETS[0])).toBe(DEFAULT_PRESETS[0]);
  });
});
