import { describe, expect, it } from "vitest";
import { DEFAULT_COURSES, DEFAULT_PRESETS } from "@/lib/defaults";
import { lessonProject, newProject } from "@/lib/project/project";
import { projectOutputs, renderSource } from "./outputs";

describe("projectOutputs", () => {
  const lesson = DEFAULT_COURSES[0].lessons[0];
  it("offers the video, its scenes, a still of each, and what is on the stage", () => {
    const preset = structuredClone(DEFAULT_PRESETS[0]);
    preset.stageLayout = { ...preset.stageLayout!, assets: [{ id: "a1", kind: "image", name: "logo.png", mimeType: "image/png", xPercent: 50, yPercent: 50, widthPercent: 20, aspect: 1 }] };
    const got = projectOutputs(lessonProject(lesson, preset), DEFAULT_COURSES);
    const scenes = got.lesson.video!.scenes;
    expect(scenes.length).toBeGreaterThan(0);
    expect(got.outputs[0]).toMatchObject({ id: "video", kind: "video", durationSec: got.durationSec });
    expect(got.outputs.filter((o) => o.source.type === "still")).toHaveLength(scenes.length);
    expect(got.outputs.at(-1)).toMatchObject({ label: "logo.png", kind: "image" });
    // Every scene id still names a scene of the lesson that is rendered.
    for (const o of got.outputs) if (o.source.type === "render") expect(renderSource(got.lesson, o.source.sceneId).durationSec).toBeGreaterThan(0);
  });
  it("gives a blank project a picture of its stage, without sample words", () => {
    const blank = newProject({ name: "Blank", templateId: "blank", aspectRatio: "1:1", base: DEFAULT_PRESETS[0] });
    const got = projectOutputs(blank, []);
    expect(got.outputs.map((o) => o.kind)).toEqual(["image"]);
    expect(renderSource(got.lesson, null).captions).toEqual([]);
  });
});
