"use client";

import { DEFAULT_THEME_ID, THEMES } from "@/lib/themes/themes";
import React, { useState } from "react";
import { BookOpen, Code2, Download, Edit3, Eye, FolderGit2, GraduationCap, HelpCircle, PlayCircle, Plus, Trash2, Wrench } from "lucide-react";
import type { BlueprintPreset, ContentSourceType, RoleLensId } from "@/types/blueprint";
import type { Concept, ConceptType, Course, Lesson, LessonKind, ProjectSubmissionRecord } from "@/types/course";
import type { StudioUser } from "@/types/auth";
import { exportVideoGeneratorBundle } from "@/lib/bundleExporter";
import { applyLessonGovernance, NEW_LESSON_SOURCE } from "@/lib/governance";
import { CONCEPT_LABELS, defaultProjectSpec, ensureConceptShape, moveItem, newConcept, newId } from "@/lib/course";
import { HUMAN_BADGE_AR, AI_BADGE_AR } from "@/lib/bundle/compile";
import { InteractionsEditor } from "@/components/interactive/InteractionsEditor";
import { emptyInteractions } from "@/lib/interactive/player";
import { hasAiNarration } from "@/lib/voice/narration";
import { interactionsForConcept, interactionsFromScene } from "@/lib/interactive/timeline";
import { PrivateAvatarError } from "@/lib/avatars/privateAvatars";
import { exportScormPackage } from "@/lib/scorm/package";
import { CodeProblemEditor, ExerciseEditor, ProjectSpecEditor, QuizEditor, RowActions, VideoMetaEditor } from "./ConceptEditors";
import { CodeProblemRunner, ExerciseView, Markdown, ProjectSubmissionPortal, QuizRunner, VideoReadingPlayer } from "./LearnerViews";

interface Props {
  courses: Course[];
  presets: BlueprintPreset[];
  submissions: ProjectSubmissionRecord[];
  user: StudioUser;
  canWrite: boolean;
  canApproveHuman: boolean;
  canExport: boolean;
  onSaveCourse: (course: Course) => Promise<void>;
  onSaveSubmission: (record: ProjectSubmissionRecord) => Promise<void>;
  onSelectLessonForStudio: (lesson: Lesson) => void;
  /** Lessons a project on this device shows with a private avatar; they cannot be packaged. */
  privateLessonIds?: ReadonlySet<string>;
}

const CONCEPT_ICONS: Record<ConceptType, React.ComponentType<{ className?: string }>> = {
  reading: BookOpen,
  "video-reading": PlayCircle,
  exercise: Wrench,
  quiz: HelpCircle,
  "code-problem": Code2,
  "project-overview": FolderGit2,
};

const field = "mt-1 w-full rounded border border-edge bg-ground px-2 py-1.5 text-xs text-ink";

export function CourseWorkspace({
  courses,
  presets,
  submissions,
  user,
  canWrite,
  canApproveHuman,
  canExport,
  onSaveCourse,
  onSaveSubmission,
  onSelectLessonForStudio,
  privateLessonIds,
}: Props) {
  const [courseIdx, setCourseIdx] = useState(0);
  const activeCourse = courses[courseIdx] || courses[0];
  const [lessonId, setLessonId] = useState(activeCourse?.lessons[0]?.id || "");
  const activeLesson = activeCourse?.lessons.find((l) => l.id === lessonId) || activeCourse?.lessons[0];
  const [conceptId, setConceptId] = useState(activeLesson?.concepts[0]?.id || "");
  const activeConcept = activeLesson?.concepts.find((c) => c.id === conceptId) || activeLesson?.concepts[0];
  const [mode, setMode] = useState<"study" | "author">(canWrite ? "author" : "study");
  const [toast, setToast] = useState<string | null>(null);
  const [passMark, setPassMark] = useState("");

  if (!activeCourse) {
    return <div className="rounded-xl border border-line bg-surface p-6 text-sm text-ink-muted">No courses yet.</div>;
  }

  const authoring = mode === "author" && canWrite;
  const linkedPreset = (activeLesson && presets.find((p) => p.id === activeLesson.presetId)) || presets[0];

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  };

  const saveLessons = async (lessons: Lesson[]) => {
    await onSaveCourse({ ...activeCourse, lessons, updatedAt: new Date().toISOString() });
  };

  /** Every lesson write goes through review governance. */
  const updateLesson = async (next: Lesson) => {
    const prev = activeCourse.lessons.find((l) => l.id === next.id) ?? null;
    const { lesson, notice } = applyLessonGovernance(prev, next, user);
    await saveLessons(activeCourse.lessons.map((l) => (l.id === lesson.id ? lesson : l)));
    onSelectLessonForStudio(lesson);
    if (notice) notify(notice);
  };

  const updateConcept = async (next: Concept) => {
    if (!activeLesson) return;
    await updateLesson({ ...activeLesson, concepts: activeLesson.concepts.map((c) => (c.id === next.id ? next : c)) });
  };

  const handleAddLesson = async (kind: LessonKind) => {
    if (!canWrite) return;
    const base: Lesson = {
      id: newId("lesson"),
      slug: `${kind}-lesson-${Date.now().toString(36)}`,
      titleAr: kind === "project" ? "مشروع جديد" : "درس جديد",
      titleEn: kind === "project" ? "New project lesson" : "New lesson",
      kind,
      activeLens: "technical-lead",
      contentSource: NEW_LESSON_SOURCE,
      presetId: activeCourse.defaultPresetId,
      summary: "",
      projectConfig: kind === "project" ? defaultProjectSpec() : undefined,
      concepts: [],
    };
    base.concepts = [newConcept(kind === "project" ? "project-overview" : "reading", base)];
    const { lesson } = applyLessonGovernance(null, base, user);
    await saveLessons([...activeCourse.lessons, lesson]);
    setLessonId(lesson.id);
    setConceptId(lesson.concepts[0].id);
    notify(`Added a ${kind} lesson as an unreviewed draft (${AI_BADGE_AR}).`);
  };

  const handleAddConcept = async (type: ConceptType) => {
    if (!canWrite || !activeLesson) return;
    const concept = newConcept(type, activeLesson);
    await updateLesson({ ...activeLesson, concepts: [...activeLesson.concepts, concept] });
    setConceptId(concept.id);
  };

  const removeLesson = async (id: string) => {
    const lesson = activeCourse.lessons.find((l) => l.id === id);
    if (!lesson || !window.confirm(`Delete the lesson "${lesson.titleEn}" and its ${lesson.concepts.length} concepts?`)) return;
    const rest = activeCourse.lessons.filter((l) => l.id !== id);
    await saveLessons(rest);
    setLessonId(rest[0]?.id ?? "");
    setConceptId(rest[0]?.concepts[0]?.id ?? "");
  };

  const removeConcept = async (id: string) => {
    if (!activeLesson) return;
    const concept = activeLesson.concepts.find((c) => c.id === id);
    if (!concept || !window.confirm(`Delete the concept "${concept.title}"?`)) return;
    const rest = activeLesson.concepts.filter((c) => c.id !== id);
    await updateLesson({ ...activeLesson, concepts: rest });
    setConceptId(rest[0]?.id ?? "");
  };

  const lessonSubmissions = activeLesson ? submissions.filter((s) => s.lessonId === activeLesson.id) : [];
  const visibleSubmissions = canWrite ? lessonSubmissions : lessonSubmissions.filter((s) => s.learnerEmail === user.email);

  const projectSpec =
    activeLesson?.kind === "project" ? activeLesson.projectConfig : activeConcept?.type === "project-overview" ? activeConcept.projectSubmission : undefined;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Curriculum tree */}
      <aside className="space-y-4 lg:col-span-4">
        <nav className="rounded-xl border border-line bg-surface p-4" aria-label="Curriculum">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ink">Curriculum</h2>
            <select
              aria-label="Course"
              value={courseIdx}
              onChange={(e) => {
                const idx = Number(e.target.value);
                setCourseIdx(idx);
                const first = courses[idx]?.lessons[0];
                setLessonId(first?.id ?? "");
                setConceptId(first?.concepts[0]?.id ?? "");
              }}
              className="rounded border border-edge bg-ground px-2 py-1 text-xs text-ink"
            >
              {courses.map((c, i) => (
                <option key={c.id} value={i}>
                  {c.titleEn}
                </option>
              ))}
            </select>
          </div>

          <label className="mb-3 flex items-center justify-between gap-2 text-xs">
            <span className="text-ink-muted">Track theme</span>
            <select
              aria-label="Track theme"
              value={activeCourse.themeId ?? DEFAULT_THEME_ID}
              disabled={!canWrite}
              onChange={(e) => void onSaveCourse({ ...activeCourse, themeId: e.target.value, updatedAt: new Date().toISOString() })}
              className="rounded border border-edge bg-ground px-2 py-1 text-ink"
            >
              {THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>

          <ol className="space-y-2">
            {activeCourse.lessons.map((lesson, li) => {
              const selected = lesson.id === activeLesson?.id;
              const human = lesson.contentSource === "human-supervised";
              return (
                <li key={lesson.id} className={`rounded-lg border p-2.5 transition ${selected ? "border-accent bg-ground" : "border-line bg-surface"}`}>
                  <div className="flex items-start gap-2">
                    <button
                      type="button"
                      aria-current={selected ? "true" : undefined}
                      onClick={() => {
                        setLessonId(lesson.id);
                        setConceptId(lesson.concepts[0]?.id || "");
                        onSelectLessonForStudio(lesson);
                      }}
                      className="flex min-w-0 flex-1 items-start justify-between gap-2 text-start"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-raised px-1.5 py-0.5 font-mono text-[10px] uppercase text-accent">{lesson.kind}</span>
                          <span className="font-mono text-[10px] text-ink-muted">{lesson.activeLens}</span>
                        </div>
                        <div dir="rtl" className="mt-1 truncate text-xs font-bold text-ink">
                          {lesson.titleAr}
                        </div>
                      </div>
                      <span
                        dir="rtl"
                        title={human ? `Signed off by ${lesson.reviewerSignoff?.approvedBy}` : "Unreviewed or AI-generated"}
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${human ? "bg-accent text-accent-ink" : "border border-accent bg-raised text-ink"}`}
                      >
                        {human ? HUMAN_BADGE_AR : AI_BADGE_AR}
                      </span>
                    </button>
                    {authoring && (
                      <RowActions
                        index={li}
                        count={activeCourse.lessons.length}
                        label={`lesson ${lesson.titleEn}`}
                        onMove={(d) => saveLessons(moveItem(activeCourse.lessons, li, d))}
                        onRemove={() => removeLesson(lesson.id)}
                      />
                    )}
                  </div>

                  {selected && (
                    <ol className="mt-2.5 space-y-1 border-t border-line pt-2">
                      {lesson.concepts.map((c, ci) => {
                        const Icon = CONCEPT_ICONS[c.type];
                        return (
                          <li key={c.id} className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-current={c.id === activeConcept?.id ? "true" : undefined}
                              onClick={() => setConceptId(c.id)}
                              className={`flex min-w-0 flex-1 items-center gap-1.5 rounded px-2 py-1.5 text-start text-xs ${
                                c.id === activeConcept?.id ? "bg-raised font-semibold text-ink" : "text-ink-body hover:bg-raised"
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5 shrink-0 text-accent" />
                              <span dir="auto" className="truncate">
                                {c.title}
                              </span>
                            </button>
                            {authoring && (
                              <RowActions
                                index={ci}
                                count={lesson.concepts.length}
                                label={`concept ${c.title}`}
                                onMove={(d) => updateLesson({ ...lesson, concepts: moveItem(lesson.concepts, ci, d) })}
                                onRemove={() => removeConcept(c.id)}
                              />
                            )}
                          </li>
                        );
                      })}
                      {authoring && (
                        <li className="pt-2">
                          <select
                            aria-label="Add concept"
                            value=""
                            onChange={(e) => {
                              if (e.target.value) handleAddConcept(e.target.value as ConceptType);
                            }}
                            className="w-full rounded border border-dashed border-accent bg-surface px-2 py-1 text-xs text-accent"
                          >
                            <option value="">+ Add concept…</option>
                            {(Object.keys(CONCEPT_LABELS) as ConceptType[]).map((ct) => (
                              <option key={ct} value={ct}>
                                {CONCEPT_LABELS[ct]}
                              </option>
                            ))}
                          </select>
                        </li>
                      )}
                    </ol>
                  )}
                </li>
              );
            })}
          </ol>

          {authoring && (
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3">
              <button type="button" onClick={() => handleAddLesson("standard")} className="flex items-center justify-center gap-1 rounded border border-edge bg-raised px-2 py-1.5 text-xs font-medium text-ink hover:border-accent">
                <Plus className="h-3.5 w-3.5" /> Lesson
              </button>
              <button type="button" onClick={() => handleAddLesson("project")} className="flex items-center justify-center gap-1 rounded border border-edge bg-raised px-2 py-1.5 text-xs font-medium text-ink hover:border-accent">
                <FolderGit2 className="h-3.5 w-3.5" /> Project lesson
              </button>
            </div>
          )}
        </nav>
      </aside>

      {/* Workbench */}
      <section className="space-y-4 lg:col-span-8">
        {!activeLesson ? (
          <div className="rounded-xl border border-line bg-surface p-6 text-sm text-ink-muted">This course has no lessons yet.</div>
        ) : (
          <>
            <div className="rounded-xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-raised px-2 py-0.5 font-mono text-[11px] uppercase text-accent">
                      {activeLesson.kind === "project" ? "Project lesson" : "Lesson"}
                    </span>
                    <span className="font-mono text-xs text-ink-muted">{activeLesson.slug}</span>
                  </div>
                  <h2 dir="rtl" className="mt-1 text-lg font-bold text-ink">
                    {activeLesson.titleAr}
                  </h2>
                  {activeLesson.reviewerSignoff && (
                    <p className="text-[11px] text-ink-muted">
                      Signed off by {activeLesson.reviewerSignoff.approvedBy} on {activeLesson.reviewerSignoff.approvedAt.slice(0, 10)}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canWrite && (
                    <div className="flex rounded-md border border-edge bg-ground p-0.5 text-xs" role="group" aria-label="View">
                      <button type="button" aria-pressed={mode === "author"} onClick={() => setMode("author")} className={`flex items-center gap-1 rounded px-2.5 py-1 ${mode === "author" ? "bg-accent text-accent-ink" : "text-ink-body"}`}>
                        <Edit3 className="h-3.5 w-3.5" /> Author
                      </button>
                      <button type="button" aria-pressed={mode === "study"} onClick={() => setMode("study")} className={`flex items-center gap-1 rounded px-2.5 py-1 ${mode === "study" ? "bg-accent text-accent-ink" : "text-ink-body"}`}>
                        <Eye className="h-3.5 w-3.5" /> Learner view
                      </button>
                    </div>
                  )}
                  {canExport && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          if (privateLessonIds?.has(activeLesson.id)) throw new PrivateAvatarError();
                          const res = await exportVideoGeneratorBundle(linkedPreset, activeLesson);
                          notify(`Downloaded ${res.filename}`);
                        } catch (err) {
                          notify(err instanceof Error ? `Export failed: ${err.message}` : "Export failed.");
                        }
                      }}
                      className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink"
                    >
                      <Download className="h-3.5 w-3.5" /> Export lesson kit (.zip)
                    </button>
                  )}
                  {canExport && (
                    <div className="flex items-center gap-1 rounded-md border border-edge bg-ground p-0.5 text-xs">
                      <label className="flex items-center gap-1 px-1.5 text-ink-muted" title="Leave empty to report completed instead of passed or failed">
                        Pass mark
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={passMark}
                          placeholder="—"
                          onChange={(e) => setPassMark(e.target.value)}
                          className="w-12 rounded border border-edge bg-surface px-1 py-0.5 text-ink"
                          aria-label="SCORM pass mark in percent"
                        />
                        %
                      </label>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            if (privateLessonIds?.has(activeLesson.id)) throw new PrivateAvatarError();
                            const res = await exportScormPackage(activeLesson, { masteryScore: passMark.trim() ? Number(passMark) : undefined });
                            notify(`Downloaded ${res.filename}`);
                          } catch (err) {
                            notify(err instanceof Error ? `SCORM export failed: ${err.message}` : "SCORM export failed.");
                          }
                        }}
                        className="flex items-center gap-1.5 rounded bg-raised px-2.5 py-1 font-semibold text-ink hover:bg-accent hover:text-accent-ink"
                      >
                        <GraduationCap className="h-3.5 w-3.5" /> Export SCORM 1.2 (.zip)
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {authoring && (
                <div className="mt-4 grid grid-cols-1 gap-3 border-t border-line pt-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <label>
                    <span className="text-ink-muted">Title (Arabic)</span>
                    <input dir="rtl" value={activeLesson.titleAr} onChange={(e) => updateLesson({ ...activeLesson, titleAr: e.target.value })} className={field} />
                  </label>
                  <label>
                    <span className="text-ink-muted">Title (English)</span>
                    <input dir="ltr" value={activeLesson.titleEn} onChange={(e) => updateLesson({ ...activeLesson, titleEn: e.target.value })} className={field} />
                  </label>
                  <label>
                    <span className="text-ink-muted">Slug</span>
                    <input
                      dir="ltr"
                      value={activeLesson.slug}
                      onChange={(e) => updateLesson({ ...activeLesson, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-") })}
                      className={`${field} font-mono`}
                    />
                  </label>
                  <label>
                    <span className="text-ink-muted">Lesson type</span>
                    <select
                      value={activeLesson.kind}
                      onChange={(e) => {
                        const kind = e.target.value as LessonKind;
                        updateLesson({ ...activeLesson, kind, projectConfig: kind === "project" ? activeLesson.projectConfig ?? defaultProjectSpec() : activeLesson.projectConfig });
                      }}
                      className={field}
                    >
                      <option value="standard">Lesson</option>
                      <option value="project">Project lesson</option>
                    </select>
                  </label>
                  <label>
                    <span className="text-ink-muted">Role Lens</span>
                    <select value={activeLesson.activeLens} onChange={(e) => updateLesson({ ...activeLesson, activeLens: e.target.value as RoleLensId })} className={field}>
                      <option value="all">All</option>
                      <option value="technical-lead">Technical Lead</option>
                      <option value="solution-architect">Solution Architect</option>
                    </select>
                  </label>
                  <label>
                    <span className="text-ink-muted">Content source</span>
                    <select
                      value={activeLesson.contentSource}
                      onChange={(e) => updateLesson({ ...activeLesson, contentSource: e.target.value as ContentSourceType })}
                      className={field}
                    >
                      <option value="human-supervised" disabled={!canApproveHuman}>
                        {HUMAN_BADGE_AR} (owner or reviewer)
                      </option>
                      <option value="ai-generated">{AI_BADGE_AR}</option>
                    </select>
                  </label>
                  <label className="lg:col-span-2">
                    <span className="text-ink-muted">Blueprint preset</span>
                    <select value={activeLesson.presetId} onChange={(e) => updateLesson({ ...activeLesson, presetId: e.target.value })} className={field}>
                      {presets.map((pr) => (
                        <option key={pr.id} value={pr.id}>
                          {pr.name} (v{pr.version})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="sm:col-span-2 lg:col-span-4">
                    <span className="text-ink-muted">Summary</span>
                    <textarea dir="auto" rows={2} value={activeLesson.summary} onChange={(e) => updateLesson({ ...activeLesson, summary: e.target.value })} className={field} />
                  </label>
                  {activeLesson.kind === "project" && activeLesson.projectConfig && (
                    <div className="sm:col-span-2 lg:col-span-4">
                      <ProjectSpecEditor spec={activeLesson.projectConfig} onChange={(projectConfig) => updateLesson({ ...activeLesson, projectConfig })} />
                    </div>
                  )}
                </div>
              )}

              {toast && (
                <div role="status" className="mt-3 rounded-md border border-line bg-raised px-3 py-2 text-xs font-medium text-ink">
                  {toast}
                </div>
              )}
            </div>

            {activeConcept ? (
              <div className="space-y-5 rounded-xl border border-line bg-surface p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
                  <h3 dir="auto" className="flex items-center gap-2 text-base font-bold text-ink">
                    {React.createElement(CONCEPT_ICONS[activeConcept.type], { className: "h-4 w-4 text-accent" })}
                    {activeConcept.title}
                  </h3>
                  <span className="rounded-full border border-edge bg-ground px-2.5 py-0.5 font-mono text-[11px] text-ink-muted">
                    {CONCEPT_LABELS[activeConcept.type]} · {activeConcept.estimatedMinutes} min
                  </span>
                </div>

                {authoring ? (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <label className="sm:col-span-2">
                        <span className="text-ink-muted">Concept title</span>
                        <input dir="auto" value={activeConcept.title} onChange={(e) => updateConcept({ ...activeConcept, title: e.target.value })} className={field} />
                      </label>
                      <label>
                        <span className="text-ink-muted">Type</span>
                        <select
                          value={activeConcept.type}
                          onChange={(e) => updateConcept(ensureConceptShape({ ...activeConcept, type: e.target.value as ConceptType }, activeLesson))}
                          className={field}
                        >
                          {(Object.keys(CONCEPT_LABELS) as ConceptType[]).map((ct) => (
                            <option key={ct} value={ct}>
                              {CONCEPT_LABELS[ct]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span className="text-ink-muted">Minutes</span>
                        <input type="number" min={1} value={activeConcept.estimatedMinutes} onChange={(e) => updateConcept({ ...activeConcept, estimatedMinutes: Number(e.target.value) })} className={field} />
                      </label>
                    </div>
                    <label className="block">
                      <span className="text-ink-muted">
                        {activeConcept.type === "project-overview" ? "Project brief" : "Reading"} (Markdown: headings, lists, **bold**, `code`, ``` fenced code)
                      </span>
                      <textarea
                        dir="auto"
                        rows={8}
                        value={activeConcept.readingMarkdown}
                        onChange={(e) => updateConcept({ ...activeConcept, readingMarkdown: e.target.value })}
                        className="mt-1 w-full rounded-md border border-edge bg-ground p-3 font-arabic text-sm text-ink"
                      />
                    </label>
                    {activeConcept.videoMeta && (activeConcept.type === "video-reading" || activeConcept.type === "project-overview") && (
                      <VideoMetaEditor concept={activeConcept} onChange={updateConcept} />
                    )}
                    {activeConcept.videoMeta && (activeConcept.type === "video-reading" || activeConcept.type === "project-overview") && (
                      <ConceptInteractions lesson={activeLesson} concept={activeConcept} onChange={updateConcept} />
                    )}
                    {activeConcept.type === "exercise" && <ExerciseEditor concept={activeConcept} onChange={updateConcept} />}
                    {activeConcept.type === "quiz" && <QuizEditor concept={activeConcept} onChange={updateConcept} />}
                    {activeConcept.type === "code-problem" && activeConcept.codeProblem && <CodeProblemEditor concept={activeConcept} onChange={updateConcept} />}
                    {activeConcept.type === "project-overview" && activeLesson.kind !== "project" && activeConcept.projectSubmission && (
                      <ProjectSpecEditor spec={activeConcept.projectSubmission} onChange={(projectSubmission) => updateConcept({ ...activeConcept, projectSubmission })} />
                    )}
                    <div className="flex justify-end">
                      <button type="button" onClick={() => removeConcept(activeConcept.id)} className="flex items-center gap-1 text-xs font-medium text-danger">
                        <Trash2 className="h-3.5 w-3.5" /> Delete concept
                      </button>
                    </div>
                  </div>
                ) : (
                  <ConceptLearnerView concept={activeConcept} lesson={activeLesson} preset={linkedPreset} showSolution={canWrite} learnerEmail={user.email} />
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-line bg-surface p-6 text-sm text-ink-muted">This lesson has no concepts yet.</div>
            )}

            {!authoring && projectSpec && (activeLesson.kind === "project" || activeConcept?.type === "project-overview") && (
              <ProjectSubmissionPortal
                key={activeLesson.id}
                spec={projectSpec}
                learnerEmail={user.email}
                submissions={visibleSubmissions}
                onSubmit={async (partial) => {
                  await onSaveSubmission({
                    ...partial,
                    id: newId("sub"),
                    courseId: activeCourse.id,
                    lessonId: activeLesson.id,
                    submittedAt: new Date().toISOString(),
                    status: "submitted",
                  });
                }}
              />
            )}
          </>
        )}
      </section>
    </div>
  );
}

/** In-video interactions of a concept. Once the concept's scene on the canvas holds any, that scene is where they are edited. */
function ConceptInteractions({ lesson, concept, onChange }: { lesson: Lesson; concept: Concept; onChange: (c: Concept) => void }) {
  const vm = concept.videoMeta!;
  const scene = lesson.video?.scenes.find((s) => s.conceptId === concept.id);
  const fromScene = scene ? interactionsFromScene(scene) : null;
  const onCanvas = !!fromScene && fromScene.chapters.length + fromScene.quizzes.length + fromScene.hotspots.length > 0;
  return (
    <fieldset className="space-y-2 rounded-lg border border-line bg-ground p-3">
      <legend className="px-1 text-xs font-semibold text-ink">Interactive video: chapters, quizzes and hotspots</legend>
      {onCanvas && <p className="text-[11px] text-ink-muted">These come from the scene on the canvas. Edit them in its Interactions panel (Window menu).</p>}
      <InteractionsEditor
        value={onCanvas && fromScene ? fromScene : (vm.interactions ?? emptyInteractions())}
        onChange={(interactions) => onChange({ ...concept, videoMeta: { ...vm, interactions } })}
        durationSec={vm.durationSec}
        disabled={onCanvas}
      />
    </fieldset>
  );
}

function ConceptLearnerView({
  concept,
  lesson,
  preset,
  showSolution,
  learnerEmail,
}: {
  concept: Concept;
  lesson: Lesson;
  preset: BlueprintPreset;
  showSolution: boolean;
  learnerEmail?: string;
}) {
  const stagePreset = { ...preset, droneDesign: { ...preset.droneDesign, activeLens: concept.lensOverride ?? lesson.activeLens } };
  switch (concept.type) {
    case "video-reading":
    case "project-overview":
      return (
        <VideoReadingPlayer
          key={concept.id}
          concept={concept}
          preset={stagePreset}
          contentSource={lesson.contentSource}
          interactions={interactionsForConcept(lesson, concept)}
          learnerEmail={learnerEmail}
          lessonId={lesson.id}
          narrated={hasAiNarration(lesson, concept.id)}
        />
      );
    case "exercise":
      return <ExerciseView key={concept.id} concept={concept} />;
    case "quiz":
      return <QuizRunner key={concept.id} concept={concept} />;
    case "code-problem":
      return concept.codeProblem ? (
        <div className="space-y-4">
          {concept.readingMarkdown && <Markdown source={concept.readingMarkdown} />}
          <CodeProblemRunner problem={concept.codeProblem} showSolution={showSolution} />
        </div>
      ) : null;
    default:
      return (
        <div className="rounded-xl border border-line bg-ground p-4">
          <Markdown source={concept.readingMarkdown} />
        </div>
      );
  }
}
