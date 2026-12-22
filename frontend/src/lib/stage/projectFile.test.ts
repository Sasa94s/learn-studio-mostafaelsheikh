import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { DEFAULT_COURSES, DEFAULT_PRESETS } from "@/lib/defaults";
import type { Lesson } from "@/types/course";
import { addAssets } from "./layout";
import { PROJECT_EXT, buildProjectFile, parseProjectManifest, projectFileName, projectManifest, readProjectFile } from "./projectFile";
import { templateFromStage } from "./templates";

const preset = addAssets(DEFAULT_PRESETS[0], [
  { id: "logo", kind: "svg", name: "logo.svg", mimeType: "image/svg+xml", xPercent: 90, yPercent: 10, widthPercent: 8, aspect: 1 },
]);

const lesson = DEFAULT_COURSES[0].lessons[0];

describe("project file", () => {
  it("is named after the project, keeping Arabic and dropping characters a disk refuses", () => {
    expect(projectFileName("درس الـ APIs: 1/2")).toBe(`درس الـ APIs- 1-2${PROJECT_EXT}`);
    expect(projectFileName("///")).toBe(`project${PROJECT_EXT}`);
  });

  it("round-trips the preset, the template it uses and its files", async () => {
    const tpl = templateFromStage(preset, "Mine", [], new Date(1000));
    const used = { ...preset, stageLayout: { ...preset.stageLayout!, templateId: tpl.id } };
    const other = templateFromStage(preset, "Other", [], new Date(2000));
    const manifest = projectManifest({ name: "My project", preset: used, lesson, themeId: "studio" }, [tpl, other], new Date(0));
    expect(manifest.templates.map((t) => t.id)).toEqual([tpl.id]);
    expect(manifest.assets.map((a) => a.path)).toEqual(["assets/logo"]);

    const svg = new Blob(["<svg xmlns='http://www.w3.org/2000/svg'/>"], { type: "image/svg+xml" });
    const file = await buildProjectFile(manifest, new Map([["logo", svg]]));
    const project = await readProjectFile(file);
    expect(project.manifest.preset.id).toBe(used.id);
    expect(project.manifest.name).toBe("My project");
    expect(project.manifest.templates[0].name).toBe("Mine");
    expect(await project.files.get("logo")!.text()).toContain("<svg");
  });

  it("carries the timeline's recordings once each, and never a review sign-off", async () => {
    const sha = "a".repeat(64);
    const media = { mediaId: "med_1", sha256: sha, durationMs: 1000, mimeType: "video/webm" };
    const video = { version: 1, scenes: [{ tracks: [{ clips: [{ payload: { media } }, { payload: { media } }] }] }] } as unknown as Lesson["video"];
    const signed: Lesson = { ...lesson, video, contentSource: "human-supervised", reviewerSignoff: { approvedBy: "x@example.com", approvedAt: "2026-01-01" } };
    const manifest = projectManifest({ name: "Rec", preset, lesson: signed }, []);
    expect(manifest.media).toEqual([{ sha256: sha, mimeType: "video/webm", path: `media/${sha}` }]);
    expect(JSON.stringify(manifest)).not.toContain("x@example.com");
    const read = await readProjectFile(await buildProjectFile(manifest, new Map(), new Map([[sha, new Blob(["clip"])]])));
    expect(await read.media.get(sha)!.text()).toBe("clip");
    expect(read.manifest.lesson?.contentSource).toBe("ai-generated");
  });

  it("opens a version 1 file, which has no name, lesson or media", () => {
    const m = parseProjectManifest({ format: "learn-studio-project", version: 1, preset, assets: [] });
    expect(m.name).toBeUndefined();
    expect(m.lesson).toBeUndefined();
    expect(m.media).toEqual([]);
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
