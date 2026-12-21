import { describe, expect, it } from "vitest";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { cascade, classifyFile, dragHasFiles, fitWidthPercent, parsePresetJson } from "./importFiles";
import { PROJECT_EXT } from "./projectFile";

describe("fast import", () => {
  it("sorts files by what they become", () => {
    expect(classifyFile("wall.PNG", "").kind).toBe("image");
    expect(classifyFile("logo.svg", "image/svg+xml").kind).toBe("svg");
    expect(classifyFile("clip.mov", "video/quicktime").kind).toBe("video");
    expect(classifyFile("Cairo.woff2", "").kind).toBe("font");
    expect(classifyFile("preset.json", "application/json").kind).toBe("preset");
    expect(classifyFile(`lesson${PROJECT_EXT}`, "").kind).toBe("project");
  });

  it("explains design files and files that are too big", () => {
    const psd = classifyFile("frame.psd", "image/vnd.adobe.photoshop");
    expect(psd.kind).toBeNull();
    expect(psd.reason).toMatch(/Photoshop.*PNG or SVG/);
    expect(classifyFile("doc.xd", "").reason).toMatch(/Adobe XD/);
    expect(classifyFile("huge.png", "image/png", 50 * 1024 * 1024).kind).toBeNull();
  });

  it("fits a dropped item into half the stage, never above its own size", () => {
    expect(fitWidthPercent(16 / 9, 16 / 9)).toBe(50);
    // A tall image is held by the height: 50% of the height.
    expect(fitWidthPercent(0.5, 16 / 9)).toBe(14.1);
    // A 384 px wide logo stays at its own size on a 1920 px stage.
    expect(fitWidthPercent(1, 16 / 9, 0.5, 384)).toBe(20);
  });

  it("cascades several files from the drop point and keeps them on the stage", () => {
    expect(cascade(3, { x: 90, y: 10 })).toEqual([
      { x: 90, y: 10 },
      { x: 94, y: 14 },
      { x: 95, y: 18 },
    ]);
  });

  it("reads preset files with a new id", () => {
    const ok = parsePresetJson(JSON.stringify(DEFAULT_PRESETS[0]), "p.json", new Date(5));
    expect("preset" in ok && ok.preset.id).toBe("preset_imp_5");
    expect(parsePresetJson("{", "p.json")).toEqual({ error: "p.json is not valid JSON." });
    expect(parsePresetJson("{}", "p.json")).toEqual({ error: "p.json is not a blueprint preset." });
  });

  it("only file drags open the drop target", () => {
    expect(dragHasFiles(["Files"])).toBe(true);
    expect(dragHasFiles(["text/plain"])).toBe(false);
  });
});
