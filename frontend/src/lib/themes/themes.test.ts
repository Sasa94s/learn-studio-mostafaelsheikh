import { describe, expect, it } from "vitest";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { KIT_AVATARS, KIT_CONCEPT_PRIMARY_ID, createAvatar } from "@/lib/avatars/library";
import { DEFAULT_THEME_ID, DRONE_STYLES, THEMES, droneImageFor, resolveDroneStyle, resolveTheme, stageDroneStyle, themeAvatar } from "./themes";

const preset = DEFAULT_PRESETS[0];

describe("themes", () => {
  it("defaults to the Studio theme with the brand palette", () => {
    expect(resolveTheme(undefined).id).toBe(DEFAULT_THEME_ID);
    expect(resolveTheme("missing").id).toBe(DEFAULT_THEME_ID);
    expect(resolveTheme(DEFAULT_THEME_ID).palette).toBe("brand");
    expect(THEMES.every((t) => t.locked)).toBe(true);
  });

  it("every theme points at kit avatars and a drone style that exist", () => {
    for (const t of THEMES) {
      expect(KIT_AVATARS.find((a) => a.id === t.primaryAvatarId)?.kind).toBe("primary-human-3d");
      expect(KIT_AVATARS.find((a) => a.id === t.secondaryAvatarId)?.kind).toBe("secondary-cartoon-3d");
      expect(DRONE_STYLES.some((d) => d.id === t.droneStyleId)).toBe(true);
    }
  });

  it("uses the theme's avatars unless the preset chose its own", () => {
    const concept = resolveTheme("kit-theme-concept");
    expect(themeAvatar(preset, concept, "primary-human-3d", KIT_AVATARS).id).toBe(KIT_CONCEPT_PRIMARY_ID);
    const mine = createAvatar("primary-human-3d");
    const chosen = { ...preset, avatars: { primaryId: mine.id, secondaryId: "gone" } };
    expect(themeAvatar(chosen, concept, "primary-human-3d", [...KIT_AVATARS, mine]).id).toBe(mine.id);
    expect(themeAvatar(chosen, concept, "secondary-cartoon-3d", KIT_AVATARS).id).toBe(concept.secondaryAvatarId);
  });

  it("drone styles give one image per lens, falling back to the 'all' image", () => {
    const sphere = resolveDroneStyle("kit-drone-sphere");
    expect(droneImageFor(sphere, "technical-lead")).toMatch(/studio-drone-technical-lead\.webp$/);
    expect(droneImageFor(resolveDroneStyle("kit-drone-quadcopter"), "solution-architect")).toMatch(/concept-drone\.webp$/);
    expect(droneImageFor(resolveDroneStyle("kit-drone-vector"), "all")).toBeNull();
    const override = { ...preset, stageLayout: { ...(preset.stageLayout ?? {}), droneStyleId: "kit-drone-vector" } } as typeof preset;
    expect(stageDroneStyle(override, resolveTheme(undefined)).id).toBe("kit-drone-vector");
  });
});
