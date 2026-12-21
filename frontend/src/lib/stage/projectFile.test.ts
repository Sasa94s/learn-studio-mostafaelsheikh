import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { addAssets } from "./layout";
import { PROJECT_EXT, buildProjectFile, parseProjectManifest, projectFileName, projectManifest, readProjectFile } from "./projectFile";
import { templateFromStage } from "./templates";

const preset = addAssets(DEFAULT_PRESETS[0], [
  { id: "logo", kind: "svg", name: "logo.svg", mimeType: "image/svg+xml", xPercent: 90, yPercent: 10, widthPercent: 8, aspect: 1 },
]);

describe("project file", () => {
  it("is named after the preset with the project extension", () => {
    expect(projectFileName(preset)).toBe(`${preset.slug}_v${preset.version}${PROJECT_EXT}`);
  });

  it("round-trips the preset, the template it uses and its files", async () => {
    const tpl = templateFromStage(preset, "Mine", [], new Date(1000));
    const used = { ...preset, stageLayout: { ...preset.stageLayout!, templateId: tpl.id } };
    const other = templateFromStage(preset, "Other", [], new Date(2000));
    const manifest = projectManifest(used, [tpl, other], new Date(0));
    expect(manifest.templates.map((t) => t.id)).toEqual([tpl.id]);
    expect(manifest.assets.map((a) => a.path)).toEqual(["assets/logo"]);

    const svg = new Blob(["<svg xmlns='http://www.w3.org/2000/svg'/>"], { type: "image/svg+xml" });
    const file = await buildProjectFile(manifest, new Map([["logo", svg]]));
    const project = await readProjectFile(file);
    expect(project.preset.id).toBe(used.id);
    expect(project.templates[0].name).toBe("Mine");
    expect(await project.files.get("logo")!.text()).toContain("<svg");
  });

  it("refuses files that are not projects, or are from a newer app", async () => {
    expect(() => parseProjectManifest({ format: "other" })).toThrow(/not a Learn Studio project/);
    expect(() => parseProjectManifest({ format: "learn-studio-project", version: 99, preset })).toThrow(/newer/);
    const zip = new JSZip();
    zip.file("readme.txt", "hi");
    await expect(readProjectFile(await zip.generateAsync({ type: "blob" }))).rejects.toThrow(/not a Learn Studio project/);
    await expect(readProjectFile(new Blob(["nope"]))).rejects.toThrow(/damaged/);
  });

  it("ignores asset paths outside assets/", () => {
    const m = parseProjectManifest({
      format: "learn-studio-project",
      version: 1,
      preset,
      assets: [{ id: "x", name: "x", mimeType: "", path: "../../etc/passwd" }],
    });
    expect(m.assets).toEqual([]);
  });
});
