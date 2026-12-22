/** Projects: pure functions to make, copy, check and describe them. Storage is in store.ts. */
import type { BlueprintPreset } from "@/types/blueprint";
import type { Concept, Course, Lesson } from "@/types/course";
import type { ProjectView, StudioProject } from "@/types/project";
import { applyGuardrails } from "@/lib/blueprint/schema";
import { DEFAULT_PRESETS } from "@/lib/defaults";
import { NEW_LESSON_SOURCE, stripReview } from "@/lib/governance";
import { applyTemplate, findTemplate, type CustomTemplate } from "@/lib/stage/templates";
import { normalizeLessonVideo } from "@/lib/timeline";
import "@/lib/timeline/kinds";

export const MAX_PROJECT_NAME = 80;
export const RECENT_LIMIT = 8;
/** The project the app opens the first time, before the user has made one. */
export const FIRST_PROJECT_NAME = "Experimental project";

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function cleanProjectName(name: unknown, fallback = "Untitled project"): string {
  const s = typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, MAX_PROJECT_NAME).trim() : "";
  return s || fallback;
}

/** "Untitled project", then "Untitled project 2" and so on, whichever is free. */
export function uniqueProjectName(base: string, taken: string[]): string {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  const clean = cleanProjectName(base);
  if (!used.has(clean.toLowerCase())) return clean;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const name = clean.slice(0, MAX_PROJECT_NAME - suffix.length) + suffix;
    if (!used.has(name.toLowerCase())) return name;
  }
}

/** The lesson of a project that is in no course: no concepts, and an unreviewed draft. */
function ownLesson(name: string, preset: BlueprintPreset): Lesson {
  const id = newId("project-lesson");
  return {
    id,
    slug: id,
    titleAr: name,
    titleEn: name,
    kind: "standard",
    activeLens: preset.droneDesign.activeLens,
    contentSource: NEW_LESSON_SOURCE,
    presetId: preset.id,
    summary: "",
    concepts: [],
  };
}

export interface NewProjectOptions {
  name: string;
  templateId: string;
  aspectRatio: BlueprintPreset["primaryChar"]["aspectRatio"];
  /** Looks, lighting and voices come from here; the template sets the layout. */
  base: BlueprintPreset;
  templates?: CustomTemplate[];
  themeId?: string;
}

export function newProject(o: NewProjectOptions, now = new Date()): StudioProject {
  const templates = o.templates ?? [];
  const base = copy(o.base);
  base.primaryChar.aspectRatio = o.aspectRatio;
  const preset = applyTemplate(base, o.templateId, templates);
  const frame = findTemplate(o.templateId, templates)?.frame;
  const name = cleanProjectName(o.name);
  return {
    id: newId("project"),
    name,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    temporary: false,
    preset,
    lesson: ownLesson(name, preset),
    linked: false,
    ...(o.themeId ? { themeId: o.themeId } : {}),
    ...(frame ? { view: { tone: frame.tone, source: frame.source } satisfies ProjectView } : {}),
  };
}

/** A project over a course lesson: its timeline is the lesson's video. */
export function lessonProject(lesson: Lesson, preset: BlueprintPreset, name = lesson.titleEn || lesson.titleAr, now = new Date()): StudioProject {
  return {
    id: newId("project"),
    name: cleanProjectName(name),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    temporary: true,
    preset: copy(preset),
    lesson: copy(lesson),
    linked: true,
  };
}

/** The course's live copy of a lesson, or null when no course has it. */
export function courseLesson(courses: Course[], lessonId: string): Lesson | null {
  for (const c of courses) {
    const l = c.lessons.find((x) => x.id === lessonId);
    if (l) return l;
  }
  return null;
}

/** The lesson the canvas edits: the course's live one for a linked project, else the project's own. */
export function projectLesson(project: StudioProject, courses: Course[]): Lesson {
  return (project.linked && courseLesson(courses, project.lesson.id)) || project.lesson;
}

/**
 * An independent copy. It gets its own lesson, so editing the copy's timeline never changes the
 * course lesson or the first project, and it starts as an unreviewed draft again.
 */
export function copyProject(project: StudioProject, name: string, lesson: Lesson = project.lesson, now = new Date()): StudioProject {
  const id = newId("project-lesson");
  return {
    ...copy(project),
    id: newId("project"),
    name: cleanProjectName(name),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    temporary: false,
    lesson: { ...stripReview(copy(lesson)), id, slug: id },
    linked: false,
  };
}

/** Renames a project, and its own lesson with it while the lesson still carries the old name. */
export function renameProject(project: StudioProject, name: string): StudioProject {
  const next = cleanProjectName(name, project.name);
  const l = project.lesson;
  if (project.linked) return { ...project, name: next };
  const title = (t: string) => (t === project.name ? next : t);
  return { ...project, name: next, lesson: { ...l, titleAr: title(l.titleAr), titleEn: title(l.titleEn) } };
}

function isConcept(c: unknown): c is Concept {
  const x = c as Partial<Concept> | null;
  if (!x || typeof x.id !== "string" || typeof x.title !== "string" || typeof x.type !== "string") return false;
  if (x.videoMeta === undefined) return true;
  const segments = x.videoMeta?.scriptSegments;
  return (
    Array.isArray(segments) &&
    segments.every((s) => s && typeof s.id === "string" && Number.isFinite(s.startSec) && Number.isFinite(s.endSec) && typeof s.spokenText === "string")
  );
}

/**
 * A project from a file someone may have edited. Guardrails are applied to the preset, and the
 * lesson always comes in as an unreviewed draft: a file can never grant بإشراف مصطفى.
 */
export function importedProject(
  file: { name?: string; preset: BlueprintPreset; lesson?: Lesson; themeId?: string; view?: ProjectView },
  now = new Date()
): StudioProject {
  const preset = applyGuardrails(file.preset, DEFAULT_PRESETS[0]).preset;
  const name = cleanProjectName(file.name, cleanProjectName(preset.name));
  const own = ownLesson(name, preset);
  const l = file.lesson;
  const text = (v: unknown, fallback: string) => (typeof v === "string" ? v : fallback);
  const lesson: Lesson = l
    ? {
        ...own,
        titleAr: text(l.titleAr, own.titleAr),
        titleEn: text(l.titleEn, own.titleEn),
        summary: text(l.summary, ""),
        concepts: Array.isArray(l.concepts) ? copy(l.concepts.filter(isConcept)) : [],
        ...(l.video ? { video: normalizeLessonVideo(l.video) } : {}),
      }
    : own;
  return {
    id: newId("project"),
    name,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    temporary: false,
    preset,
    lesson,
    linked: false,
    ...(file.themeId ? { themeId: file.themeId } : {}),
    ...(file.view ? { view: file.view } : {}),
  };
}

/** The most recently saved first. */
export function sortRecent(projects: StudioProject[]): StudioProject[] {
  return [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Whether a stored value still has the parts the canvas needs (an older or damaged record may not). */
export function isStoredProject(v: unknown): v is StudioProject {
  const p = v as Partial<StudioProject> | null;
  return (
    !!p &&
    typeof p.id === "string" &&
    typeof p.name === "string" &&
    typeof p.updatedAt === "string" &&
    !!p.preset?.primaryChar &&
    !!p.preset?.droneDesign &&
    typeof p.lesson?.id === "string" &&
    Array.isArray(p.lesson?.concepts)
  );
}
