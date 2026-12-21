"use client";

import React, { useState } from "react";
import {
  BookOpen,
  Code2,
  Download,
  FileUp,
  FolderGit2,
  HelpCircle,
  PlayCircle,
  Plus,
  CheckCircle2,
  XCircle,
  Wrench,
  Edit3,
  Eye,
} from "lucide-react";
import { BlueprintPreset, ContentSourceType, RoleLensId } from "@/types/blueprint";
import {
  Concept,
  ConceptType,
  Course,
  Lesson,
  LessonKind,
  ProjectSubmissionRecord,
} from "@/types/course";
import { StudioUser } from "@/types/auth";
import { evaluateCodeSubmission, EvaluationReport } from "@/lib/evaluator";
import { exportVideoGeneratorBundle } from "@/lib/bundleExporter";
import { StagePreview } from "@/components/blueprint/StagePreview";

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
}

const CONCEPT_LABELS: Record<ConceptType, string> = {
  reading: "Reading",
  "video-reading": "Video + Reading Side-by-Side",
  exercise: "Guided Exercise",
  quiz: "Multi-Choice Quiz",
  "code-problem": "Code Problem (Auto-Eval)",
  "project-overview": "Project Overview & Submission",
};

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
}: Props) {
  const [courseIdx, setCourseIdx] = useState(0);
  const activeCourse = courses[courseIdx] || courses[0];
  const [lessonId, setLessonId] = useState(activeCourse?.lessons[0]?.id || "");
  const activeLesson =
    activeCourse?.lessons.find((l) => l.id === lessonId) || activeCourse?.lessons[0];
  const [conceptId, setConceptId] = useState(activeLesson?.concepts[0]?.id || "");
  const activeConcept =
    activeLesson?.concepts.find((c) => c.id === conceptId) || activeLesson?.concepts[0];

  const [mode, setMode] = useState<"study" | "author">(canWrite ? "author" : "study");
  const [codeDraft, setCodeDraft] = useState<string>("");
  const [evalReport, setEvalReport] = useState<EvaluationReport | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string[]>>({});
  const [quizChecked, setQuizChecked] = useState(false);

  // Project submission states
  const [projSubmitMode, setProjSubmitMode] = useState<"coding-workspace" | "manual-upload">(
    "coding-workspace"
  );
  const [projCode, setProjCode] = useState("");
  const [projRepoUrl, setProjRepoUrl] = useState("");
  const [projFile, setProjFile] = useState<{ name: string; size: number } | null>(null);
  const [projNotes, setProjNotes] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  if (!activeCourse || !activeLesson || !activeConcept) {
    return <div className="rounded-xl border border-line bg-surface p-6 text-sm text-ink-muted">No courses available.</div>;
  }

  const linkedPreset =
    presets.find((p) => p.id === activeLesson.presetId) || presets[0];

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const updateLesson = async (updatedLesson: Lesson) => {
    const nextCourse: Course = {
      ...activeCourse,
      lessons: activeCourse.lessons.map((l) => (l.id === updatedLesson.id ? updatedLesson : l)),
    };
    await onSaveCourse(nextCourse);
    onSelectLessonForStudio(updatedLesson);
  };

  const updateConcept = async (updatedConcept: Concept) => {
    const nextLesson: Lesson = {
      ...activeLesson,
      concepts: activeLesson.concepts.map((c) => (c.id === updatedConcept.id ? updatedConcept : c)),
    };
    await updateLesson(nextLesson);
  };

  const handleAddLesson = async (kind: LessonKind) => {
    if (!canWrite) return;
    const id = `lesson_${Date.now()}`;
    const newLesson: Lesson = {
      id,
      slug: `${kind}-lesson-${Date.now().toString().slice(-4)}`,
      titleAr: kind === "project" ? "مشروع جديد" : "درس جديد",
      titleEn: kind === "project" ? "New Project Lesson" : "New Standard Lesson",
      kind,
      activeLens: "technical-lead",
      contentSource: canApproveHuman ? "human-supervised" : "ai-generated",
      presetId: activeCourse.defaultPresetId,
      summary: "Describe the concrete problem and engineering outcome here.",
      projectConfig:
        kind === "project"
          ? {
              mode: "both",
              deliverableChecklist: ["Working endpoint or architecture diagram", "Verification tests"],
              acceptedFileExtensions: [".zip", ".pdf", ".md"],
              maxUploadMb: 25,
              rubricNotes: "Evaluated for clarity, correctness, and failure handling.",
              starterWorkspaceCode: "// Start your project solution here\n",
            }
          : undefined,
      concepts: [
        {
          id: `concept_${Date.now()}`,
          title: kind === "project" ? "ملخص المشروع" : "مفهوم جديد",
          type: kind === "project" ? "project-overview" : "reading",
          estimatedMinutes: 5,
          readingMarkdown: "### اكتب الشرح هنا\nابدأ بمشكلة عملية، اشرح سبب أهميتها، ثم قدّم مثالاً صغيراً.",
        },
      ],
    };
    await onSaveCourse({ ...activeCourse, lessons: [...activeCourse.lessons, newLesson] });
    setLessonId(id);
    setConceptId(newLesson.concepts[0].id);
    notify(`Added ${kind} lesson.`);
  };

  const handleAddConcept = async (type: ConceptType) => {
    if (!canWrite) return;
    const id = `concept_${Date.now()}`;
    const base: Concept = {
      id,
      title: `New ${CONCEPT_LABELS[type]}`,
      type,
      estimatedMinutes: 4,
      readingMarkdown: "### Concept Explanation\nWrite concise Arabic/English technical guidance here.",
    };
    if (type === "video-reading" || type === "project-overview") {
      base.videoMeta = {
        durationSec: 50,
        audioPath: activeLesson.contentSource === "ai-generated" ? "path-b-synthesized-script" : "path-a-human-recording",
        diagramSnippet: "Client -> Service -> Store",
        scriptSegments: [
          {
            id: `seg_${Date.now()}`,
            shotCode: "S01",
            startSec: 0,
            endSec: 12,
            spokenText: "خلّينا نبدأ بالمشكلة العملية الأول...",
            visualNote: "Presenter waist-up + clean diagram on left",
            droneCue: "calm_idle",
            expression: "warm_explaining",
          },
        ],
      };
    }
    if (type === "exercise") {
      base.exerciseSteps = ["Step 1: Define the schema", "Step 2: Validate edge cases"];
      base.exerciseHints = ["Think about concurrent requests."];
      base.exerciseSolution = "-- Sample solution";
    }
    if (type === "quiz") {
      base.quizQuestions = [
        {
          id: `q_${Date.now()}`,
          prompt: "اختر الإجابة الصحيحة:",
          multiSelect: false,
          correctOptionIds: ["a"],
          options: [
            { id: "a", text: "الخيار الصحيح", explanation: "إجابة دقيقة ومباشرة." },
            { id: "b", text: "خيار مشتت", explanation: "يؤدي إلى خطأ في الإنتاج." },
          ],
        },
      ];
    }
    if (type === "code-problem") {
      base.codeProblem = {
        language: "javascript",
        instructions: "Write function `solve(x)` that returns `x * 2`.",
        starterCode: "function solve(x) {\n  return x;\n}",
        solutionCode: "function solve(x) {\n  return x * 2;\n}",
        criteria: [
          {
            id: `c_${Date.now()}`,
            label: "solve(21) returns 42",
            kind: "js-assertion",
            expression: "return solve(21) === 42;",
            weight: 100,
          },
        ],
      };
    }
    await updateLesson({ ...activeLesson, concepts: [...activeLesson.concepts, base] });
    setConceptId(id);
    notify(`Added ${CONCEPT_LABELS[type]} concept.`);
  };

  const handleRunAutoEval = () => {
    if (!activeConcept.codeProblem) return;
    const source = codeDraft || activeConcept.codeProblem.starterCode;
    const report = evaluateCodeSubmission(
      source,
      activeConcept.codeProblem.language,
      activeConcept.codeProblem.criteria
    );
    setEvalReport(report);
  };

  const handleSubmitProject = async () => {
    const rec: ProjectSubmissionRecord = {
      id: `sub_${Date.now()}`,
      courseId: activeCourse.id,
      lessonId: activeLesson.id,
      learnerEmail: user.email,
      mode: projSubmitMode,
      codeSnapshot: projSubmitMode === "coding-workspace" ? projCode || activeLesson.projectConfig?.starterWorkspaceCode : undefined,
      uploadedFileName: projSubmitMode === "manual-upload" ? projFile?.name : undefined,
      uploadedFileSizeBytes: projSubmitMode === "manual-upload" ? projFile?.size : undefined,
      repoUrl: projRepoUrl || undefined,
      notes: projNotes,
      submittedAt: new Date().toISOString(),
      status: "submitted",
    };
    await onSaveSubmission(rec);
    notify("Project submission recorded!");
    setProjNotes("");
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* LEFT SIDEBAR: Course -> Lessons -> Concepts Tree */}
      <aside className="space-y-4 lg:col-span-4">
        <div className="rounded-xl border border-line bg-surface p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-ink">Curriculum Tree</h2>
            <select
              value={courseIdx}
              onChange={(e) => {
                const idx = Number(e.target.value);
                setCourseIdx(idx);
                const firstL = courses[idx]?.lessons[0];
                if (firstL) {
                  setLessonId(firstL.id);
                  setConceptId(firstL.concepts[0]?.id || "");
                }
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

          <div className="space-y-2">
            {activeCourse.lessons.map((lesson) => {
              const selected = lesson.id === activeLesson.id;
              return (
                <div
                  key={lesson.id}
                  className={`rounded-lg border p-2.5 transition ${
                    selected ? "border-accent bg-ground" : "border-line bg-surface"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setLessonId(lesson.id);
                      setConceptId(lesson.concepts[0]?.id || "");
                      setEvalReport(null);
                      setCodeDraft("");
                      onSelectLessonForStudio(lesson);
                    }}
                    className="flex w-full items-start justify-between gap-2 text-left"
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-raised px-1.5 py-0.5 font-mono text-[10px] uppercase text-accent">
                          {lesson.kind}
                        </span>
                        <span className="font-mono text-[10px] text-ink-muted">{lesson.activeLens}</span>
                      </div>
                      <div dir="rtl" className="mt-1 text-xs font-bold text-ink">
                        {lesson.titleAr}
                      </div>
                    </div>
                    <span
                      dir="rtl"
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        lesson.contentSource === "human-supervised"
                          ? "bg-accent text-accent-ink"
                          : "border border-accent bg-raised text-ink"
                      }`}
                    >
                      {lesson.contentSource === "human-supervised" ? "بإشراف مصطفى" : "AI"}
                    </span>
                  </button>

                  {selected && (
                    <div className="mt-2.5 space-y-1 border-t border-line pt-2">
                      {lesson.concepts.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setConceptId(c.id);
                            setEvalReport(null);
                            setCodeDraft(c.codeProblem?.starterCode || "");
                            setQuizChecked(false);
                          }}
                          className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs ${
                            c.id === activeConcept.id
                              ? "bg-accent/15 font-semibold text-ink"
                              : "text-ink-body hover:bg-raised"
                          }`}
                        >
                          <span className="truncate">{c.title}</span>
                          <span className="ml-2 shrink-0 font-mono text-[10px] text-ink-muted">
                            {c.type}
                          </span>
                        </button>
                      ))}

                      {canWrite && (
                        <div className="pt-2">
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              if (e.target.value) {
                                handleAddConcept(e.target.value as ConceptType);
                                e.target.value = "";
                              }
                            }}
                            className="w-full rounded border border-dashed border-accent bg-surface px-2 py-1 text-xs text-accent"
                          >
                            <option value="">+ Add Concept to Lesson...</option>
                            {(Object.keys(CONCEPT_LABELS) as ConceptType[]).map((ct) => (
                              <option key={ct} value={ct}>
                                {CONCEPT_LABELS[ct]}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {canWrite && (
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3">
              <button
                type="button"
                onClick={() => handleAddLesson("standard")}
                className="flex items-center justify-center gap-1 rounded border border-edge bg-raised px-2 py-1.5 text-xs font-medium text-ink hover:border-accent"
              >
                <Plus className="h-3.5 w-3.5" /> Normal Lesson
              </button>
              <button
                type="button"
                onClick={() => handleAddLesson("project")}
                className="flex items-center justify-center gap-1 rounded border border-edge bg-raised px-2 py-1.5 text-xs font-medium text-ink hover:border-accent"
              >
                <FolderGit2 className="h-3.5 w-3.5" /> Project Lesson
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* RIGHT WORKBENCH: Lesson Header + Polymorphic Concept Editor/Runner */}
      <section className="space-y-4 lg:col-span-8">
        {/* Lesson Governance & Blueprint Binding Bar */}
        <div className="rounded-xl border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-raised px-2 py-0.5 font-mono text-[11px] uppercase text-accent">
                  {activeLesson.kind === "project" ? "Project Lesson" : "Standard Lesson"}
                </span>
                <span className="font-mono text-xs text-ink-muted">{activeLesson.slug}</span>
              </div>
              <h2 dir="rtl" className="mt-1 text-lg font-bold text-ink">
                {activeLesson.titleAr}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canWrite && (
                <div className="flex rounded-md border border-edge bg-ground p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setMode("author")}
                    className={`flex items-center gap-1 rounded px-2.5 py-1 ${
                      mode === "author" ? "bg-accent text-accent-ink" : "text-ink-body"
                    }`}
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Author
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("study")}
                    className={`flex items-center gap-1 rounded px-2.5 py-1 ${
                      mode === "study" ? "bg-accent text-accent-ink" : "text-ink-body"
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" /> Learner View
                  </button>
                </div>
              )}

              {canExport && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await exportVideoGeneratorBundle(linkedPreset, activeLesson);
                      notify(`Downloaded ${res.filename}`);
                    } catch (err) {
                      notify(err instanceof Error ? `Export failed: ${err.message}` : "Export failed.");
                    }
                  }}
                  className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink"
                >
                  <Download className="h-3.5 w-3.5" /> Export Lesson Kit (.zip)
                </button>
              )}
            </div>
          </div>

          {/* Lesson Metadata Controls (when Authoring) */}
          {mode === "author" && canWrite && (
            <div className="mt-4 grid grid-cols-1 gap-3 border-t border-line pt-3 text-xs sm:grid-cols-4">
              <label>
                <span className="text-ink-muted">Lesson Type</span>
                <select
                  value={activeLesson.kind}
                  onChange={(e) => updateLesson({ ...activeLesson, kind: e.target.value as LessonKind })}
                  className="mt-1 w-full rounded border border-edge bg-ground px-2 py-1.5 text-ink"
                >
                  <option value="standard">Normal Lesson</option>
                  <option value="project">Project Lesson</option>
                </select>
              </label>
              <label>
                <span className="text-ink-muted">Active Role Lens</span>
                <select
                  value={activeLesson.activeLens}
                  onChange={(e) =>
                    updateLesson({ ...activeLesson, activeLens: e.target.value as RoleLensId })
                  }
                  className="mt-1 w-full rounded border border-edge bg-ground px-2 py-1.5 text-ink"
                >
                  <option value="all">ALL (Orbital Sweep)</option>
                  <option value="technical-lead">Technical Lead (Hard Hat)</option>
                  <option value="solution-architect">Solution Architect (Blueprint)</option>
                </select>
              </label>
              <label>
                <span className="text-ink-muted">Content Governance</span>
                <select
                  value={activeLesson.contentSource}
                  onChange={(e) => {
                    const nextSource = e.target.value as ContentSourceType;
                    if (nextSource === "human-supervised" && !canApproveHuman) {
                      notify("Only Owner or Reviewer can approve بإشراف مصطفى.");
                      return;
                    }
                    updateLesson({ ...activeLesson, contentSource: nextSource });
                  }}
                  className="mt-1 w-full rounded border border-edge bg-ground px-2 py-1.5 text-ink"
                >
                  <option value="human-supervised" disabled={!canApproveHuman}>
                    بإشراف مصطفى (Human-supervised)
                  </option>
                  <option value="ai-generated">مولّد بالذكاء الاصطناعي (AI-generated)</option>
                </select>
              </label>
              <label>
                <span className="text-ink-muted">Blueprint Preset</span>
                <select
                  value={activeLesson.presetId}
                  onChange={(e) => updateLesson({ ...activeLesson, presetId: e.target.value })}
                  className="mt-1 w-full rounded border border-edge bg-ground px-2 py-1.5 text-ink"
                >
                  {presets.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {toast && (
            <div className="mt-3 rounded-md border border-ok/40 bg-raised px-3 py-2 text-xs font-medium text-ok">
              {toast}
            </div>
          )}
        </div>

        {/* CONCEPT BODY */}
        <div className="rounded-xl border border-line bg-surface p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
            <div className="flex items-center gap-2">
              {activeConcept.type === "video-reading" && <PlayCircle className="h-4 w-4 text-accent" />}
              {activeConcept.type === "reading" && <BookOpen className="h-4 w-4 text-accent" />}
              {activeConcept.type === "exercise" && <Wrench className="h-4 w-4 text-accent" />}
              {activeConcept.type === "quiz" && <HelpCircle className="h-4 w-4 text-accent" />}
              {activeConcept.type === "code-problem" && <Code2 className="h-4 w-4 text-accent" />}
              {activeConcept.type === "project-overview" && <FolderGit2 className="h-4 w-4 text-accent" />}
              <h3 dir="rtl" className="text-base font-bold text-ink">
                {activeConcept.title}
              </h3>
            </div>
            <span className="rounded-full border border-edge bg-ground px-2.5 py-0.5 font-mono text-[11px] text-ink-muted">
              {CONCEPT_LABELS[activeConcept.type]} · {activeConcept.estimatedMinutes} min
            </span>
          </div>

          {/* AUTHOR MODE: Direct Read/Write Fields */}
          {mode === "author" && canWrite && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                <label className="sm:col-span-2">
                  <span className="text-ink-muted">Concept Title</span>
                  <input
                    dir="rtl"
                    value={activeConcept.title}
                    onChange={(e) => updateConcept({ ...activeConcept, title: e.target.value })}
                    className="mt-1 w-full rounded border border-edge bg-ground px-3 py-1.5 text-sm text-ink"
                  />
                </label>
                <label>
                  <span className="text-ink-muted">Concept Type</span>
                  <select
                    value={activeConcept.type}
                    onChange={(e) =>
                      updateConcept({ ...activeConcept, type: e.target.value as ConceptType })
                    }
                    className="mt-1 w-full rounded border border-edge bg-ground px-2.5 py-1.5 text-xs text-ink"
                  >
                    {(Object.keys(CONCEPT_LABELS) as ConceptType[]).map((ct) => (
                      <option key={ct} value={ct}>
                        {CONCEPT_LABELS[ct]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block text-xs">
                <span className="text-ink-muted">Concept Reading / Explanation (Markdown, RTL/LTR)</span>
                <textarea
                  dir="auto"
                  rows={5}
                  value={activeConcept.readingMarkdown}
                  onChange={(e) =>
                    updateConcept({ ...activeConcept, readingMarkdown: e.target.value })
                  }
                  className="mt-1 w-full rounded-md border border-edge bg-ground p-3 font-arabic text-sm text-ink"
                />
              </label>

              {activeConcept.videoMeta && (
                <div className="space-y-2 rounded-lg border border-line bg-ground p-3">
                  <div className="flex items-center justify-between text-xs font-semibold text-ink">
                    <span>Timed Video Script Segments ({activeConcept.videoMeta.scriptSegments.length})</span>
                    <span className="font-mono text-ink-muted">
                      Audio: {activeConcept.videoMeta.audioPath}
                    </span>
                  </div>
                  {activeConcept.videoMeta.scriptSegments.map((seg, i) => (
                    <div key={seg.id} className="rounded border border-line bg-surface p-2.5 text-xs">
                      <div className="mb-1 flex items-center justify-between font-mono text-[11px] text-ink-muted">
                        <span>
                          {seg.shotCode} ({seg.startSec}s–{seg.endSec}s) · Drone: {seg.droneCue}
                        </span>
                        <span>Expr: {seg.expression}</span>
                      </div>
                      <textarea
                        dir="rtl"
                        rows={2}
                        value={seg.spokenText}
                        onChange={(e) => {
                          const nextSegs = activeConcept.videoMeta!.scriptSegments.map((x, idx) =>
                            idx === i ? { ...x, spokenText: e.target.value } : x
                          );
                          updateConcept({
                            ...activeConcept,
                            videoMeta: { ...activeConcept.videoMeta!, scriptSegments: nextSegs },
                          });
                        }}
                        className="w-full rounded border border-edge bg-ground p-2 text-xs text-ink"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* STUDY / INTERACTIVE PREVIEW FOR EACH CONCEPT TYPE */}
          {(activeConcept.type === "video-reading" || activeConcept.type === "project-overview") && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-ink-muted">
                  Video Explanation Stage ({linkedPreset.name})
                </div>
                <StagePreview
                  preset={{
                    ...linkedPreset,
                    droneDesign: { ...linkedPreset.droneDesign, activeLens: activeLesson.activeLens },
                  }}
                  previewTheme="light"
                  previewSource={activeLesson.contentSource}
                  reducedMotion={false}
                  sampleCaption={activeConcept.videoMeta?.scriptSegments[0]?.spokenText}
                />
              </div>
              <div
                dir="rtl"
                className="whitespace-pre-wrap rounded-xl border border-line bg-ground p-4 text-sm leading-relaxed text-ink-body"
              >
                {activeConcept.readingMarkdown}
              </div>
            </div>
          )}

          {activeConcept.type === "reading" && (
            <div
              dir="rtl"
              className="whitespace-pre-wrap rounded-xl border border-line bg-ground p-4 text-sm leading-relaxed text-ink-body"
            >
              {activeConcept.readingMarkdown}
            </div>
          )}

          {activeConcept.type === "exercise" && (
            <div className="space-y-3">
              <div dir="rtl" className="text-sm text-ink-body">{activeConcept.readingMarkdown}</div>
              <ol dir="rtl" className="list-decimal space-y-1.5 pr-5 text-sm text-ink">
                {(activeConcept.exerciseSteps || []).map((st, idx) => (
                  <li key={idx}>{st}</li>
                ))}
              </ol>
              {activeConcept.exerciseSolution && (
                <details className="rounded-lg border border-line bg-ground p-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-accent">
                    Show Reference Solution
                  </summary>
                  <pre className="mt-2 overflow-x-auto font-mono text-xs text-ink">
                    {activeConcept.exerciseSolution}
                  </pre>
                </details>
              )}
            </div>
          )}

          {activeConcept.type === "quiz" && activeConcept.quizQuestions && (
            <div className="space-y-4">
              {activeConcept.quizQuestions.map((q) => {
                const picked = quizAnswers[q.id] || [];
                return (
                  <div key={q.id} dir="rtl" className="rounded-lg border border-line bg-ground p-4">
                    <div className="mb-3 text-sm font-bold text-ink">{q.prompt}</div>
                    <div className="space-y-2">
                      {q.options.map((opt) => {
                        const isPicked = picked.includes(opt.id);
                        const isCorrect = q.correctOptionIds.includes(opt.id);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setQuizChecked(false);
                              setQuizAnswers({
                                ...quizAnswers,
                                [q.id]: q.multiSelect
                                  ? isPicked
                                    ? picked.filter((x) => x !== opt.id)
                                    : [...picked, opt.id]
                                  : [opt.id],
                              });
                            }}
                            className={`block w-full rounded-md border p-2.5 text-right text-xs transition ${
                              isPicked
                                ? "border-accent bg-accent/15 font-semibold text-ink"
                                : "border-edge bg-surface text-ink-body hover:border-accent"
                            }`}
                          >
                            <div>{opt.text}</div>
                            {quizChecked && (isPicked || isCorrect) && (
                              <div className={`mt-1 text-[11px] ${isCorrect ? "text-ok" : "text-danger"}`}>
                                {opt.explanation}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => setQuizChecked(true)}
                className="rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-ink"
              >
                Check Quiz Answers
              </button>
            </div>
          )}

          {activeConcept.type === "code-problem" && activeConcept.codeProblem && (
            <div className="space-y-3">
              <div dir="rtl" className="rounded-lg border border-line bg-ground p-3 text-xs leading-relaxed text-ink-body whitespace-pre-wrap">
                {activeConcept.codeProblem.instructions}
              </div>
              <textarea
                rows={10}
                value={codeDraft || activeConcept.codeProblem.starterCode}
                onChange={(e) => setCodeDraft(e.target.value)}
                className="w-full rounded-lg border border-edge bg-[#171814] p-3 font-mono text-xs text-[#f2f3ee]"
                spellCheck={false}
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRunAutoEval}
                  className="rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-ink"
                >
                  Run Auto-Evaluator ({activeConcept.codeProblem.criteria.length} Criteria)
                </button>
                <button
                  type="button"
                  onClick={() => setCodeDraft(activeConcept.codeProblem!.solutionCode)}
                  className="rounded-md border border-edge bg-raised px-3 py-2 text-xs text-ink"
                >
                  Load Reference Solution
                </button>
              </div>
              {evalReport && (
                <div className="rounded-lg border border-line bg-ground p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className={evalReport.passedAll ? "text-ok" : "text-danger"}>
                      {evalReport.passedAll ? "All Completion Criteria Passed" : "Some Criteria Failed"}
                    </span>
                    <span className="font-mono text-ink">Score: {evalReport.scorePercent}%</span>
                  </div>
                  {evalReport.results.map((r) => (
                    <div key={r.criterionId} className="flex items-start gap-2 text-xs">
                      {r.passed ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
                      ) : (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                      )}
                      <div>
                        <div className="font-medium text-ink">
                          {r.label} ({r.weight}%)
                        </div>
                        <div className="text-[11px] text-ink-muted">{r.message}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* PROJECT SUBMISSION WORKSPACE OR MANUAL UPLOAD (when lesson.kind === 'project') */}
          {activeLesson.kind === "project" && activeLesson.projectConfig && (
            <div className="rounded-xl border border-accent/40 bg-ground p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-ink">Project Submission Portal</h4>
                <div className="flex gap-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setProjSubmitMode("coding-workspace")}
                    className={`rounded px-2.5 py-1 ${
                      projSubmitMode === "coding-workspace"
                        ? "bg-accent text-accent-ink"
                        : "border border-edge bg-surface text-ink"
                    }`}
                  >
                    <Code2 className="mr-1 inline h-3.5 w-3.5" /> Coding Workspace
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjSubmitMode("manual-upload")}
                    className={`rounded px-2.5 py-1 ${
                      projSubmitMode === "manual-upload"
                        ? "bg-accent text-accent-ink"
                        : "border border-edge bg-surface text-ink"
                    }`}
                  >
                    <FileUp className="mr-1 inline h-3.5 w-3.5" /> Manual Upload / Repo
                  </button>
                </div>
              </div>

              <ul className="list-disc space-y-1 pl-5 text-xs text-ink-body">
                {activeLesson.projectConfig.deliverableChecklist.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>

              {projSubmitMode === "coding-workspace" ? (
                <textarea
                  rows={7}
                  value={projCode || activeLesson.projectConfig.starterWorkspaceCode || ""}
                  onChange={(e) => setProjCode(e.target.value)}
                  className="w-full rounded-md border border-edge bg-[#171814] p-3 font-mono text-xs text-[#f2f3ee]"
                  spellCheck={false}
                />
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <label className="block">
                    <span className="text-ink-muted">
                      Upload Archive ({activeLesson.projectConfig.acceptedFileExtensions.join(", ")})
                    </span>
                    <input
                      type="file"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) setProjFile({ name: f.name, size: f.size });
                      }}
                      className="mt-1 block w-full rounded border border-edge bg-surface p-1.5 text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="text-ink-muted">Or GitHub Repository / PR URL</span>
                    <input
                      type="url"
                      placeholder="https://github.com/..."
                      value={projRepoUrl}
                      onChange={(e) => setProjRepoUrl(e.target.value)}
                      className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 text-xs text-ink"
                    />
                  </label>
                </div>
              )}

              <input
                placeholder="Submission notes or architecture tradeoffs..."
                value={projNotes}
                onChange={(e) => setProjNotes(e.target.value)}
                className="w-full rounded border border-edge bg-surface px-3 py-1.5 text-xs text-ink"
              />

              <button
                type="button"
                onClick={handleSubmitProject}
                className="rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-ink"
              >
                Submit Project ({projSubmitMode})
              </button>

              {submissions.filter((s) => s.lessonId === activeLesson.id).length > 0 && (
                <div className="border-t border-line pt-2 text-xs">
                  <div className="mb-1 font-semibold text-ink">Recent Submissions</div>
                  {submissions
                    .filter((s) => s.lessonId === activeLesson.id)
                    .map((sub) => (
                      <div key={sub.id} className="flex items-center justify-between py-1 text-ink-muted">
                        <span>
                          {sub.learnerEmail} · <strong className="text-ink">{sub.mode}</strong>{" "}
                          {sub.uploadedFileName ? `(${sub.uploadedFileName})` : ""}
                        </span>
                        <span className="font-mono text-[10px]">{sub.submittedAt.slice(0, 16)}</span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
