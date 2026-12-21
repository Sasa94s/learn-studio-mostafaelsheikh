import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { stageGeometry } from "@/lib/export/frame";
import { addAssets, applyStagePatch, resolveStageLayout, setAssetBackground } from "./layout";
import {
  COMPONENT_SLOTS,
  COMPONENT_TEMPLATES,
  STUDIO_BACKGROUNDS,
  applyComponentTemplate,
  applyOwnBackground,
  backgroundItem,
  isComponentActive,
  parseOwnBackgrounds,
  withTone,
  type OwnBackground,
} from "./componentTemplates";
import { STAGE_TEMPLATES, applyTemplate, fitToZone, zoneChecks } from "./templates";

const preset = DEFAULT_PRESETS[0];
const get = (id: string) => COMPONENT_TEMPLATES.find((t) => t.id === id)!;
const parts = (p: typeof preset) => resolveStageLayout(p).components;
const mine = (id: string): OwnBackground => ({ id, name: "Office", kind: "image", mimeType: "image/png", aspect: 16 / 9 });

describe("component templates", () => {
  it("has templates for every part and ships the studio backgrounds", () => {
    for (const s of COMPONENT_SLOTS) expect(COMPONENT_TEMPLATES.some((t) => t.slot === s.id)).toBe(true);
    for (const url of Object.values(STUDIO_BACKGROUNDS)) expect(existsSync(join(process.cwd(), "public", url))).toBe(true);
  });

  it("changes one part and leaves the others", () => {
    const dark = applyTemplate(preset, "studio-dark-real");
    const mixed = applyComponentTemplate(dark, get("box-light"));
    expect(parts(mixed)).toEqual({ background: "studio-dark", box: "light", chrome: "dark" });
    expect(isComponentActive(mixed, get("box-light"), "human-supervised", "kit-drone-sphere")).toBe(true);
    const wall = applyComponentTemplate(mixed, get("background-wall"));
    expect(parts(wall)).toEqual({ box: "light", chrome: "dark" });
    expect(applyComponentTemplate(mixed, get("drone-crown")).droneDesign.activeLens).toBe("all");
  });

  it("never stores the presenter or grants the badge", () => {
    expect(applyComponentTemplate(preset, get("presenter-real"))).toEqual(preset);
  });

  it("turns the toned parts with Light/Dark and leaves the rest following the theme", () => {
    expect(parts(withTone(applyTemplate(preset, "studio-dark-cartoon"), "light"))).toEqual({ background: "studio-light", box: "light", chrome: "light" });
    expect(parts(withTone(applyComponentTemplate(preset, get("box-dark")), "light"))).toEqual({ box: "light" });
    expect(withTone(preset, "dark")).toEqual(preset);
  });

  it("drops unknown values from a stored preset", () => {
    const bad = { ...preset, stageLayout: { ...resolveStageLayout(preset), components: { background: "x", box: "dark" } } } as unknown as typeof preset;
    expect(parts(bad)).toEqual({ box: "dark" });
  });
});

describe("the four lesson frames", () => {
  const frames = STAGE_TEMPLATES.filter((t) => t.frame);
  it("cover both tones with both presenters, with every layer in its zone", () => {
    expect(frames.map((t) => t.id).sort()).toEqual(["studio-dark-cartoon", "studio-dark-real", "studio-light-cartoon", "studio-light-real"]);
    for (const t of frames) {
      const p = applyTemplate(preset, t.id);
      expect(parts(p)).toEqual({ background: `studio-${t.frame!.tone}`, box: t.frame!.tone, chrome: t.frame!.tone });
      expect(zoneChecks(p).every((c) => c.ok)).toBe(true);
    }
  });

  it("fits a moved drone back to the frame's own place", () => {
    const p = applyTemplate(preset, "studio-light-real");
    const moved = applyStagePatch(p, { droneDesign: { anchorXPercent: 79 } });
    expect(fitToZone(moved, "drone").droneDesign.anchorXPercent).toBe(p.droneDesign.anchorXPercent);
  });

  it("clears the parts when another template starts the stage", () => {
    expect(parts(applyTemplate(applyTemplate(preset, "studio-dark-real"), "lesson-frame"))).toBeUndefined();
  });

  it("exports the large box at the frames' height", () => {
    const g = stageGeometry(applyTemplate(preset, "studio-dark-real"), { width: 1920, height: 1080 }, { presenter: "primary" }, { presenter: null, presenterIsCutout: true, drone: null });
    expect(g.diagram.h / g.height).toBeGreaterThan(0.24);
    expect(g.diagram.h / g.height).toBeLessThan(0.29);
  });
});

describe("own backgrounds", () => {
  it("replace each other and go behind every layer", () => {
    const one = applyOwnBackground(preset, mine("bg-one"));
    const two = applyOwnBackground(one, mine("bg-two"));
    const layout = resolveStageLayout(two);
    expect(layout.assets?.map((a) => a.id)).toEqual(["bg-two"]);
    expect(layout.layerOrder[0]).toBe("asset:bg-two");
    expect(backgroundItem(two)?.id).toBe("bg-two");
    const studio = applyComponentTemplate(two, get("background-studio-dark"));
    expect(backgroundItem(studio)).toBeUndefined();
    expect(parts(studio)?.background).toBe("studio-dark");
  });

  it("hide, and do not delete, a background the user placed by hand", () => {
    const placed = setAssetBackground(
      addAssets(preset, [{ id: "pic", kind: "image", name: "pic.png", mimeType: "image/png", xPercent: 50, yPercent: 50, widthPercent: 20, aspect: 1 }]),
      "asset:pic",
      true
    );
    const next = resolveStageLayout(applyOwnBackground(placed, mine("bg-one")));
    expect(next.assets?.map((a) => a.id).sort()).toEqual(["bg-one", "pic"]);
    expect(next.hiddenLayers).toContain("asset:pic");
  });

  it("reads only well-formed entries", () => {
    expect(parseOwnBackgrounds([mine("bg-one"), { id: "../x" }, null])).toEqual([mine("bg-one")]);
    expect(parseOwnBackgrounds("no")).toEqual([]);
  });
});
