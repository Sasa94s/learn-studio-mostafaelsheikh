import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import {
  KIT_AVATARS,
  KIT_PORTRAIT_FILE,
  KIT_PRIMARY_AVATAR_ID,
  assignAvatar,
  clampFraming,
  cloneAvatar,
  createAvatar,
  mergeWithKit,
  normalizeAvatar,
  presetsUsingAvatar,
  resolveAvatar,
  stageSwitchChanges,
  validateAvatar,
} from "./library";
import { fitWithin, portraitFileProblem, safePortraitFileName } from "./portrait";

const preset = DEFAULT_PRESETS[0];

describe("avatar library", () => {
  it("ships read-only kit originals; the themes' presenters name the kit portrait", () => {
    expect(KIT_AVATARS.map((a) => a.kind)).toEqual([
      "primary-human-3d", "secondary-cartoon-3d", "primary-human-3d", "secondary-cartoon-3d", // the two themes
      ...Array(14).fill("secondary-cartoon-3d"), // the original looks, the last one made in the avatar designer
    ]);
    expect(KIT_AVATARS.every((a) => (a.design ? !a.imageUrl : a.imageUrl?.startsWith("/brand-kit/derived/presenters/")))).toBe(true);
    for (const a of KIT_AVATARS) {
      expect(a.locked).toBe(true);
      if (a.design) {
        expect(validateAvatar(cloneAvatar(a))).toEqual([]);
        expect(cloneAvatar(a).design).toEqual(a.design);
        continue;
      }
      expect(existsSync(`public${a.imageUrl}`)).toBe(true);
      if (a.themeId) expect(a.portraitReferenceFile).toBe(KIT_PORTRAIT_FILE);
      else expect(existsSync(`../scripts/looks/${a.portraitReferenceFile}`)).toBe(true);
      expect(a.portrait).toBeUndefined();
      expect(validateAvatar(a)).toContain("Kit originals are read-only. Clone it and edit the clone.");
    }
    expect(preset.primaryChar.portraitReferenceFile).toBe(KIT_PORTRAIT_FILE);
  });

  it("clones into an editable avatar and leaves the source alone", () => {
    const source = KIT_AVATARS[0];
    const copy = cloneAvatar(source, "2026-12-21T10:00:00Z");
    expect(copy.id).not.toBe(source.id);
    expect(copy.locked).toBe(false);
    expect(copy.clonedFromId).toBe(KIT_PRIMARY_AVATAR_ID);
    expect(copy.name).toBe("Primary presenter (copy)");
    expect(validateAvatar(copy)).toEqual([]);
    copy.framing.zoom = 2;
    expect(source.framing.zoom).toBe(1);
  });

  it("creates new avatars of either kind", () => {
    const a = createAvatar("secondary-cartoon-3d");
    expect(a.kind).toBe("secondary-cartoon-3d");
    expect(a.locked).toBe(false);
    expect(validateAvatar(a)).toEqual([]);
  });

  it("allows blue or purple wardrobe only with the neon palette, and glasses as a setting", () => {
    const a = createAvatar("primary-human-3d");
    expect(validateAvatar({ ...a, garmentColorHex: "#3b5bff" }).join(" ")).toMatch(/blue or purple/);
    expect(validateAvatar({ ...a, garmentColorHex: "#3b5bff", palette: "neon" })).toEqual([]);
    expect(validateAvatar({ ...a, noGlassesEnforced: false })).toEqual([]);
    expect(normalizeAvatar({ ...a, noGlassesEnforced: false }).noGlassesEnforced).toBe(false);
    expect(validateAvatar({ ...a, imageUrl: "https://evil.example.test/x.webp" }).join(" ")).toMatch(/kit image/);
  });

  it("putting an avatar on stage copies its glasses and palette into the preset", () => {
    const glasses = { ...createAvatar("primary-human-3d"), noGlassesEnforced: false, palette: "neon" as const };
    const next = assignAvatar(preset, glasses);
    expect(next.primaryChar.noGlassesEnforced).toBe(false);
    expect(next.background.forbidBluePurpleNeon).toBe(false);
    const back = assignAvatar(next, KIT_AVATARS[0]);
    expect(back.primaryChar.noGlassesEnforced).toBe(true);
    expect(back.background.forbidBluePurpleNeon).toBe(true);
  });

  it("never lets a stored copy replace a kit original", () => {
    const fake = { ...KIT_AVATARS[0], name: "Hacked", locked: false };
    const custom = createAvatar("primary-human-3d");
    const merged = mergeWithKit([fake, custom]);
    expect(merged[0]).toBe(KIT_AVATARS[0]);
    expect(merged.filter((a) => a.id === KIT_PRIMARY_AVATAR_ID)).toHaveLength(1);
    expect(merged.map((a) => a.id)).toContain(custom.id);
  });

  it("puts an avatar on stage and carries its portrait and wardrobe into the prompts", () => {
    const a = { ...createAvatar("primary-human-3d"), portraitReferenceFile: "me.png", garmentColorHex: "#3A3D34" };
    const next = assignAvatar(preset, a);
    expect(next.avatars?.primaryId).toBe(a.id);
    expect(next.primaryChar.portraitReferenceFile).toBe("me.png");
    expect(next.primaryChar.garmentColorHex).toBe("#3A3D34");
    expect(resolveAvatar(next, "primary-human-3d", [...KIT_AVATARS, a]).id).toBe(a.id);
    expect(presetsUsingAvatar([next, preset], a.id)).toEqual([next]);
  });

  it("falls back to the kit original when the chosen avatar is gone", () => {
    const next = { ...preset, avatars: { primaryId: "deleted", secondaryId: "deleted" } };
    expect(resolveAvatar(next, "primary-human-3d", KIT_AVATARS).id).toBe(KIT_PRIMARY_AVATAR_ID);
    expect(resolveAvatar(next, "secondary-cartoon-3d", KIT_AVATARS).kind).toBe("secondary-cartoon-3d");
  });

  it("clamps portrait framing", () => {
    expect(clampFraming({ zoom: 9, offsetXPercent: -90, offsetYPercent: 3 })).toEqual({ zoom: 2.5, offsetXPercent: -50, offsetYPercent: 3 });
  });
});

describe("portrait files", () => {
  it("accepts PNG, JPEG and WebP up to 15 MB", () => {
    expect(portraitFileProblem({ type: "image/png", size: 1000 })).toBeNull();
    expect(portraitFileProblem({ type: "image/svg+xml", size: 1000 })).toMatch(/PNG, JPEG or WebP/);
    expect(portraitFileProblem({ type: "image/jpeg", size: 16 * 1024 * 1024 })).toMatch(/15 MB/);
  });
  it("scales down to 768px on the long side and never up", () => {
    expect(fitWithin(3024, 4032)).toEqual({ width: 576, height: 768 });
    expect(fitWithin(400, 300)).toEqual({ width: 400, height: 300 });
  });
  it("keeps file names safe for prompts", () => {
    expect(safePortraitFileName("My Photo (1).PNG")).toBe("My-Photo-1-.PNG");
    expect(safePortraitFileName("88433858-F163-4683-85C2-78B6DB00058B.png")).toBe("88433858-F163-4683-85C2-78B6DB00058B.png");
    expect(safePortraitFileName("<script>")).toBe("script");
  });
});

describe("stageSwitchChanges", () => {
  const real = KIT_AVATARS.find((a) => a.id === KIT_PRIMARY_AVATAR_ID)!;
  const cartoon = KIT_AVATARS.find((a) => a.id === "kit-ai-avatar")!;
  const conceptCartoon = KIT_AVATARS.find((a) => a.id === "kit-concept-ai-avatar")!;
  const conceptHost = KIT_AVATARS.find((a) => a.id === "kit-concept-host")!;

  it("lists the preview, presenter, motion and badge when switching Real to Cartoon", () => {
    const rows = stageSwitchChanges(preset, real, cartoon, cartoon);
    const labels = rows.map((r) => r.label);
    expect(labels).toEqual(
      expect.arrayContaining(["Stage preview", "Presenter on stage", "Motion", "Content badge in the preview"])
    );
    expect(rows.find((r) => r.label === "Stage preview")).toEqual({ label: "Stage preview", from: "Real avatar", to: "Cartoon avatar" });
    expect(labels).not.toContain("Cartoon slot of this preset");
  });

  it("names the avatar it replaces in the other slot", () => {
    const rows = stageSwitchChanges(preset, real, conceptCartoon, cartoon);
    expect(rows).toContainEqual({ label: "Cartoon slot of this preset", from: cartoon.name, to: conceptCartoon.name });
    expect(rows).toContainEqual({ label: "Glasses", from: "No glasses", to: "Glasses" });
    expect(rows).toContainEqual({ label: "Palette", from: "Brand", to: "Neon" });
  });

  it("shows the neon background change when a neon real presenter goes on stage", () => {
    const rows = stageSwitchChanges(preset, cartoon, conceptHost, real);
    expect(rows).toContainEqual({ label: "Blue or purple neon in the background", from: "Not allowed", to: "Allowed" });
  });

  it("returns nothing when the target is already shown", () => {
    expect(stageSwitchChanges(preset, real, real, real)).toEqual([]);
  });
});
