import { describe, expect, it } from "vitest";
import type { Lesson } from "@/types/course";
import { DEFAULT_COURSES, DEFAULT_PRESETS } from "@/lib/defaults";
import { resolveStageLayout } from "@/lib/stage/layout";
import { createScene } from "@/lib/timeline";
import {
  cleanProjectName,
  copyProject,
  importedProject,
  isStoredProject,
  lessonProject,
  newProject,
  projectLesson,
  renameProject,
  sortRecent,
  uniqueProjectName,
} from "./project";
import { memoryProjectStore } from "./store";

const base = DEFAULT_PRESETS[0];
const lesson = DEFAULT_COURSES[0].lessons[0];

describe("projects", () => {
  it("starts from a template in the chosen size, without touching the preset it came from", () => {
    const before = JSON.stringify(base);
    const p = newProject({ name: "  Shorts   one ", templateId: "blank", aspectRatio: "9:16", base });
    expect(p.name).toBe("Shorts one");
    expect(p.preset.primaryChar.aspectRatio).toBe("9:16");
    expect(resolveStageLayout(p.preset).templateId).toBe("blank");
    expect(p.linked).toBe(false);
    expect(p.lesson.concepts).toEqual([]);
    expect(JSON.stringify(base)).toBe(before);
  });

  it("opens a studio frame in the frame's own tone and presenter", () => {
    const p = newProject({ name: "A", templateId: "studio-dark-cartoon", aspectRatio: "16:9", base });
    expect(p.view).toEqual({ tone: "dark", source: "ai-generated" });
  });

  it("uses the course's live lesson while it exists, then its own snapshot", () => {
    const p = lessonProject(lesson, base);
    const live = { ...lesson, summary: "changed in the course" };
    expect(projectLesson(p, [{ ...DEFAULT_COURSES[0], lessons: [live] }])).toBe(live);
    expect(projectLesson(p, [])).toBe(p.lesson);
  });

  it("copies into an independent project with an unreviewed lesson of its own", () => {
    const signed: Lesson = { ...lesson, contentSource: "human-supervised", reviewerSignoff: { approvedBy: "r", approvedAt: "t" } };
    const p = lessonProject(signed, base);
    const c = copyProject(p, "Copy");
    expect(c.linked).toBe(false);
    expect(c.id).not.toBe(p.id);
    expect(c.lesson.id).not.toBe(signed.id);
    expect(c.lesson.contentSource).toBe("ai-generated");
    expect(c.lesson.reviewerSignoff).toBeUndefined();
  });

  it("renames its own lesson with it, but never a course lesson", () => {
    const own = renameProject(newProject({ name: "A", templateId: "blank", aspectRatio: "16:9", base }), "B");
    expect([own.name, own.lesson.titleEn]).toEqual(["B", "B"]);
    const linked = renameProject(lessonProject(lesson, base), "B");
    expect(linked.lesson.titleEn).toBe(lesson.titleEn);
  });

  it("names: cleans, falls back, and finds a free one", () => {
    expect(cleanProjectName("   ")).toBe("Untitled project");
    expect(uniqueProjectName("A", ["a", "A 2"])).toBe("A 3");
    expect(uniqueProjectName("x".repeat(80), ["x".repeat(80)])).toHaveLength(80);
  });
});

describe("a project from a file", () => {
  it("never grants a review, and applies the guardrails", () => {
    const forged: Lesson = { ...lesson, contentSource: "human-supervised", reviewerSignoff: { approvedBy: "me", approvedAt: "t" } };
    const preset = { ...base, primaryChar: { ...base.primaryChar, glasses: true } } as typeof base;
    const p = importedProject({ name: "F", preset, lesson: forged });
    expect(p.lesson.contentSource).toBe("ai-generated");
    expect(p.lesson.reviewerSignoff).toBeUndefined();
    expect(p.lesson.id).not.toBe(lesson.id);
    expect(p.linked).toBe(false);
    expect(p.lesson.concepts).toHaveLength(lesson.concepts.length);
  });

  it("drops broken concepts and keeps the timeline", () => {
    const scene = createScene({ title: "Scene 1" });
    const bad = { ...lesson, concepts: [null, { id: 1 }, { id: "a", title: "A", type: "reading", videoMeta: {} }], video: { version: 1, scenes: [scene] } } as unknown as Lesson;
    const p = importedProject({ preset: base, lesson: bad });
    expect(p.lesson.concepts).toEqual([]);
    expect(p.lesson.video?.scenes[0].id).toBe(scene.id);
    expect(p.name).toBe(base.name);
  });
});

describe("project store", () => {
  it("lists the latest saved first and keeps the session apart from the library", async () => {
    const s = memoryProjectStore();
    const a = { ...newProject({ name: "A", templateId: "blank", aspectRatio: "16:9", base }, new Date(1000)) };
    const b = { ...newProject({ name: "B", templateId: "blank", aspectRatio: "16:9", base }, new Date(2000)) };
    await s.save(a);
    await s.save(b);
    expect((await s.list()).map((p) => p.name)).toEqual(["B", "A"]);
    expect(await s.loadSession()).toBeNull();
    await s.saveSession({ tabs: [{ project: { ...a, name: "A edited" }, dirty: true }], activeId: a.id });
    expect((await s.loadSession())?.tabs[0].project.name).toBe("A edited");
    expect((await s.list()).map((p) => p.name)).toEqual(["B", "A"]);
    await s.remove(a.id);
    expect(await s.list()).toHaveLength(1);
  });

  it("recognises records the canvas can open", () => {
    const p = newProject({ name: "A", templateId: "blank", aspectRatio: "16:9", base });
    expect(isStoredProject(JSON.parse(JSON.stringify(p)))).toBe(true);
    expect(isStoredProject({ ...p, lesson: undefined })).toBe(false);
    expect(isStoredProject(null)).toBe(false);
    expect(sortRecent([])).toEqual([]);
  });
});
