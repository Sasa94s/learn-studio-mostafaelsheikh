"use client";

import React, { useState } from "react";
import { ArrowDown, ArrowUp, EyeOff, Plus, Trash2, FlaskConical } from "lucide-react";
import type {
  CodeProblemSpec,
  CompletionCriterion,
  Concept,
  CriterionKind,
  ProjectSubmissionSpec,
  QuizQuestion,
  ScriptSegment,
} from "@/types/course";
import {
  criterionProblem,
  defaultCriterion,
  defaultQuestion,
  defaultSegment,
  moveItem,
  newId,
  quizQuestionProblem,
  segmentProblems,
  totalCriteriaWeight,
} from "@/lib/course";
import { runEvaluation } from "@/lib/runners/client";
import type { EvaluationReport } from "@/lib/evaluator";
import { EvaluationResults } from "./LearnerViews";

const input = "mt-1 w-full rounded border border-edge bg-ground px-2.5 py-1.5 text-xs text-ink";
const mono = "mt-1 w-full rounded border border-edge bg-[#171814] p-2.5 font-mono text-xs text-[#f2f3ee]";
const card = "rounded-lg border border-line bg-ground p-3";
const iconBtn = "rounded border border-edge bg-surface p-1 text-ink-muted hover:border-accent hover:text-ink disabled:opacity-30";

export function RowActions({
  index,
  count,
  onMove,
  onRemove,
  label,
}: {
  index: number;
  count: number;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
  label: string;
}) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={iconBtn} disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Move ${label} up`}>
        <ArrowUp className="h-3 w-3" />
      </button>
      <button type="button" className={iconBtn} disabled={index === count - 1} onClick={() => onMove(1)} aria-label={`Move ${label} down`}>
        <ArrowDown className="h-3 w-3" />
      </button>
      <button type="button" className={iconBtn} onClick={onRemove} aria-label={`Remove ${label}`}>
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  );
}

function Problem({ text }: { text: string | null }) {
  if (!text) return null;
  return <p className="mt-1 text-[11px] font-medium text-danger">{text}</p>;
}

/** Editable list of strings (steps, hints, checklist items). */
export function StringListEditor({
  label,
  items,
  onChange,
  placeholder,
  dir = "auto",
}: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder?: string;
  dir?: "auto" | "rtl" | "ltr";
}) {
  return (
    <fieldset className={card}>
      <legend className="px-1 text-xs font-semibold text-ink">{label}</legend>
      <div className="space-y-1.5">
        {items.map((item, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <span className="w-5 text-right font-mono text-[10px] text-ink-muted">{i + 1}.</span>
            <input
              dir={dir}
              aria-label={`${label} ${i + 1}`}
              value={item}
              placeholder={placeholder}
              onChange={(e) => onChange(items.map((x, idx) => (idx === i ? e.target.value : x)))}
              className="w-full rounded border border-edge bg-surface px-2 py-1 text-xs text-ink"
            />
            <RowActions
              index={i}
              count={items.length}
              label={`${label} ${i + 1}`}
              onMove={(d) => onChange(moveItem(items, i, d))}
              onRemove={() => onChange(items.filter((_, idx) => idx !== i))}
            />
          </div>
        ))}
      </div>
      <button type="button" onClick={() => onChange([...items, ""])} className="mt-2 flex items-center gap-1 text-xs font-medium text-accent">
        <Plus className="h-3 w-3" /> Add
      </button>
    </fieldset>
  );
}

const DRONE_CUES: ScriptSegment["droneCue"][] = ["calm_idle", "intro_lens_pulse", "concept_cue", "subtle_nod", "lens_switch_preview"];
const EXPRESSIONS: ScriptSegment["expression"][] = ["neutral_approachable", "warm_explaining", "focused_problem", "confident_solution"];

export function VideoMetaEditor({ concept, onChange }: { concept: Concept; onChange: (c: Concept) => void }) {
  const vm = concept.videoMeta!;
  const set = (patch: Partial<NonNullable<Concept["videoMeta"]>>) => onChange({ ...concept, videoMeta: { ...vm, ...patch } });
  const setSeg = (i: number, patch: Partial<ScriptSegment>) =>
    set({ scriptSegments: vm.scriptSegments.map((s, idx) => (idx === i ? { ...s, ...patch } : s)) });
  const problems = segmentProblems(vm.scriptSegments, vm.durationSec);

  return (
    <fieldset className={`${card} space-y-3`}>
      <legend className="px-1 text-xs font-semibold text-ink">Video and timed script</legend>
      <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
        <label>
          <span className="text-ink-muted">Duration (s)</span>
          <input type="number" min={1} value={vm.durationSec} onChange={(e) => set({ durationSec: Number(e.target.value) })} className={input} />
        </label>
        <label>
          <span className="text-ink-muted">Audio path</span>
          <select value={vm.audioPath} onChange={(e) => set({ audioPath: e.target.value as typeof vm.audioPath })} className={input}>
            <option value="path-a-human-recording">Path A: human recording</option>
            <option value="path-b-synthesized-script">Path B: synthesized narration (disclosed)</option>
          </select>
        </label>
        <label>
          <span className="text-ink-muted">Diagram snippet</span>
          <input dir="ltr" value={vm.diagramSnippet} onChange={(e) => set({ diagramSnippet: e.target.value })} className={`${input} font-mono`} />
        </label>
      </div>

      {vm.scriptSegments.map((seg, i) => (
        <div key={seg.id} className="rounded border border-line bg-surface p-2.5 text-xs">
          <div className="mb-2 flex flex-wrap items-end gap-2">
            <label className="w-16">
              <span className="text-ink-muted">Shot</span>
              <input value={seg.shotCode} onChange={(e) => setSeg(i, { shotCode: e.target.value })} className={`${input} font-mono`} />
            </label>
            <label className="w-20">
              <span className="text-ink-muted">Start (s)</span>
              <input type="number" step={0.1} min={0} value={seg.startSec} onChange={(e) => setSeg(i, { startSec: Number(e.target.value) })} className={input} />
            </label>
            <label className="w-20">
              <span className="text-ink-muted">End (s)</span>
              <input type="number" step={0.1} min={0} value={seg.endSec} onChange={(e) => setSeg(i, { endSec: Number(e.target.value) })} className={input} />
            </label>
            <label className="min-w-32 flex-1">
              <span className="text-ink-muted">Drone cue</span>
              <select value={seg.droneCue} onChange={(e) => setSeg(i, { droneCue: e.target.value as ScriptSegment["droneCue"] })} className={input}>
                {DRONE_CUES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="min-w-32 flex-1">
              <span className="text-ink-muted">Expression</span>
              <select value={seg.expression} onChange={(e) => setSeg(i, { expression: e.target.value as ScriptSegment["expression"] })} className={input}>
                {EXPRESSIONS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <RowActions
              index={i}
              count={vm.scriptSegments.length}
              label={`segment ${seg.shotCode}`}
              onMove={(d) => set({ scriptSegments: moveItem(vm.scriptSegments, i, d) })}
              onRemove={() => set({ scriptSegments: vm.scriptSegments.filter((_, idx) => idx !== i) })}
            />
          </div>
          <label className="block">
            <span className="text-ink-muted">Spoken text</span>
            <textarea dir="rtl" rows={2} value={seg.spokenText} onChange={(e) => setSeg(i, { spokenText: e.target.value })} className={input} />
          </label>
          <label className="mt-1 block">
            <span className="text-ink-muted">Visual note</span>
            <input dir="auto" value={seg.visualNote} onChange={(e) => setSeg(i, { visualNote: e.target.value })} className={input} />
          </label>
        </div>
      ))}
      {problems.map((p) => (
        <Problem key={p} text={p} />
      ))}
      <button
        type="button"
        onClick={() => {
          const last = vm.scriptSegments[vm.scriptSegments.length - 1];
          const seg = defaultSegment(last ? last.endSec : 0);
          seg.shotCode = `S${String(vm.scriptSegments.length + 1).padStart(2, "0")}`;
          set({ scriptSegments: [...vm.scriptSegments, seg] });
        }}
        className="flex items-center gap-1 text-xs font-medium text-accent"
      >
        <Plus className="h-3 w-3" /> Add segment
      </button>
    </fieldset>
  );
}

export function ExerciseEditor({ concept, onChange }: { concept: Concept; onChange: (c: Concept) => void }) {
  return (
    <div className="space-y-3">
      <StringListEditor label="Steps" items={concept.exerciseSteps ?? []} onChange={(exerciseSteps) => onChange({ ...concept, exerciseSteps })} />
      <StringListEditor label="Hints" items={concept.exerciseHints ?? []} onChange={(exerciseHints) => onChange({ ...concept, exerciseHints })} />
      <label className="block text-xs">
        <span className="text-ink-muted">Reference solution (shown collapsed to learners)</span>
        <textarea
          dir="ltr"
          rows={6}
          spellCheck={false}
          value={concept.exerciseSolution ?? ""}
          onChange={(e) => onChange({ ...concept, exerciseSolution: e.target.value })}
          className={mono}
        />
      </label>
    </div>
  );
}

export function QuizEditor({ concept, onChange }: { concept: Concept; onChange: (c: Concept) => void }) {
  const questions = concept.quizQuestions ?? [];
  const setQuestions = (quizQuestions: QuizQuestion[]) => onChange({ ...concept, quizQuestions });
  const setQ = (i: number, patch: Partial<QuizQuestion>) => setQuestions(questions.map((q, idx) => (idx === i ? { ...q, ...patch } : q)));

  return (
    <div className="space-y-3">
      {questions.map((q, i) => (
        <fieldset key={q.id} className={card}>
          <legend className="px-1 text-xs font-semibold text-ink">Question {i + 1}</legend>
          <div className="flex items-start gap-2">
            <label className="flex-1 text-xs">
              <span className="text-ink-muted">Prompt</span>
              <textarea dir="auto" rows={2} value={q.prompt} onChange={(e) => setQ(i, { prompt: e.target.value })} className={input} />
            </label>
            <RowActions
              index={i}
              count={questions.length}
              label={`question ${i + 1}`}
              onMove={(d) => setQuestions(moveItem(questions, i, d))}
              onRemove={() => setQuestions(questions.filter((_, idx) => idx !== i))}
            />
          </div>
          <label className="mt-2 flex items-center gap-2 text-xs text-ink">
            <input
              type="checkbox"
              checked={q.multiSelect}
              onChange={(e) => setQ(i, { multiSelect: e.target.checked, correctOptionIds: e.target.checked ? q.correctOptionIds : q.correctOptionIds.slice(0, 1) })}
              className="accent-[var(--accent)]"
            />
            Multiple answers can be correct
          </label>
          <div className="mt-2 space-y-2">
            {q.options.map((opt, oi) => {
              const correct = q.correctOptionIds.includes(opt.id);
              const setOpt = (patch: Partial<typeof opt>) =>
                setQ(i, { options: q.options.map((o, idx) => (idx === oi ? { ...o, ...patch } : o)) });
              return (
                <div key={opt.id} className="rounded border border-line bg-surface p-2">
                  <div className="flex items-center gap-2">
                    <input
                      type={q.multiSelect ? "checkbox" : "radio"}
                      name={`correct-${q.id}`}
                      aria-label={`Option ${oi + 1} is correct`}
                      checked={correct}
                      onChange={(e) =>
                        setQ(i, {
                          correctOptionIds: q.multiSelect
                            ? e.target.checked
                              ? [...q.correctOptionIds, opt.id]
                              : q.correctOptionIds.filter((id) => id !== opt.id)
                            : [opt.id],
                        })
                      }
                      className="accent-[var(--accent)]"
                    />
                    <input
                      dir="auto"
                      aria-label={`Option ${oi + 1} text`}
                      placeholder="Option text"
                      value={opt.text}
                      onChange={(e) => setOpt({ text: e.target.value })}
                      className="w-full rounded border border-edge bg-ground px-2 py-1 text-xs text-ink"
                    />
                    <RowActions
                      index={oi}
                      count={q.options.length}
                      label={`option ${oi + 1}`}
                      onMove={(d) => setQ(i, { options: moveItem(q.options, oi, d) })}
                      onRemove={() =>
                        setQ(i, {
                          options: q.options.filter((_, idx) => idx !== oi),
                          correctOptionIds: q.correctOptionIds.filter((id) => id !== opt.id),
                        })
                      }
                    />
                  </div>
                  <input
                    dir="auto"
                    aria-label={`Option ${oi + 1} explanation`}
                    placeholder="Why this is right or wrong (shown after checking)"
                    value={opt.explanation}
                    onChange={(e) => setOpt({ explanation: e.target.value })}
                    className="mt-1.5 w-full rounded border border-edge bg-ground px-2 py-1 text-[11px] text-ink-body"
                  />
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setQ(i, { options: [...q.options, { id: newId("opt"), text: "", explanation: "" }] })}
            className="mt-2 flex items-center gap-1 text-xs font-medium text-accent"
          >
            <Plus className="h-3 w-3" /> Add option
          </button>
          <Problem text={quizQuestionProblem(q)} />
        </fieldset>
      ))}
      <button type="button" onClick={() => setQuestions([...questions, defaultQuestion()])} className="flex items-center gap-1 text-xs font-medium text-accent">
        <Plus className="h-3 w-3" /> Add question
      </button>
    </div>
  );
}

const KIND_LABELS: Record<CriterionKind, string> = {
  "io-case": "Test case (input → expected output)",
  "js-assertion": "JavaScript assertion",
  "py-assertion": "Python assertion",
  "regex-required": "Code must match pattern",
  "regex-forbidden": "Code must not match pattern",
};

export function CodeProblemEditor({ concept, onChange }: { concept: Concept; onChange: (c: Concept) => void }) {
  const cp = concept.codeProblem!;
  const set = (patch: Partial<CodeProblemSpec>) => onChange({ ...concept, codeProblem: { ...cp, ...patch } });
  const setCrit = (i: number, patch: Partial<CompletionCriterion>) =>
    set({ criteria: cp.criteria.map((c, idx) => (idx === i ? { ...c, ...patch } : c)) });
  const [check, setCheck] = useState<{ solution: EvaluationReport; starter: EvaluationReport } | null>(null);
  const [checking, setChecking] = useState(false);
  const total = totalCriteriaWeight(cp.criteria);

  const runCheck = async () => {
    setChecking(true);
    try {
      const [solution, starter] = [await runEvaluation(cp, cp.solutionCode), await runEvaluation(cp, cp.starterCode)];
      setCheck({ solution, starter });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label>
          <span className="text-ink-muted">Language</span>
          <select value={cp.language} onChange={(e) => set({ language: e.target.value as CodeProblemSpec["language"] })} className={input}>
            <option value="javascript">JavaScript (Web Worker)</option>
            <option value="python">Python (Pyodide, in browser)</option>
            <option value="typescript">TypeScript (runs as JS, no type syntax)</option>
            <option value="sql">SQL (backend grader, not yet)</option>
          </select>
        </label>
        <label className="sm:col-span-2">
          <span className="text-ink-muted">Instructions</span>
          <textarea dir="auto" rows={3} value={cp.instructions} onChange={(e) => set({ instructions: e.target.value })} className={input} />
        </label>
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <label>
          <span className="text-ink-muted">Starter code</span>
          <textarea dir="ltr" rows={8} spellCheck={false} value={cp.starterCode} onChange={(e) => set({ starterCode: e.target.value })} className={mono} />
        </label>
        <label>
          <span className="text-ink-muted">Reference solution (hidden from learners)</span>
          <textarea dir="ltr" rows={8} spellCheck={false} value={cp.solutionCode} onChange={(e) => set({ solutionCode: e.target.value })} className={mono} />
        </label>
      </div>

      <fieldset className={`${card} space-y-2`}>
        <legend className="px-1 text-xs font-semibold text-ink">
          Completion criteria · total weight {total}
          {total !== 100 && <span className="ml-1 font-normal text-ink-muted">(scores are normalized; 100 is easiest to read)</span>}
        </legend>
        {cp.criteria.map((c, i) => (
          <div key={c.id} className="rounded border border-line bg-surface p-2.5">
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-40 flex-1">
                <span className="text-ink-muted">Label</span>
                <input dir="auto" value={c.label} onChange={(e) => setCrit(i, { label: e.target.value })} className={input} />
              </label>
              <label className="min-w-48">
                <span className="text-ink-muted">Kind</span>
                <select value={c.kind} onChange={(e) => setCrit(i, { kind: e.target.value as CriterionKind })} className={input}>
                  {(Object.keys(KIND_LABELS) as CriterionKind[]).map((k) => (
                    <option key={k} value={k}>
                      {KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="w-20">
                <span className="text-ink-muted">Weight</span>
                <input type="number" min={1} value={c.weight} onChange={(e) => setCrit(i, { weight: Number(e.target.value) })} className={input} />
              </label>
              <label className="flex items-center gap-1.5 pb-1.5 text-ink" title="Learners see only pass/fail, never the label, input or message.">
                <input type="checkbox" checked={Boolean(c.hidden)} onChange={(e) => setCrit(i, { hidden: e.target.checked })} className="accent-[var(--accent)]" />
                <EyeOff className="h-3 w-3" /> Hidden
              </label>
              <RowActions
                index={i}
                count={cp.criteria.length}
                label={`criterion ${i + 1}`}
                onMove={(d) => set({ criteria: moveItem(cp.criteria, i, d) })}
                onRemove={() => set({ criteria: cp.criteria.filter((_, idx) => idx !== i) })}
              />
            </div>
            {c.kind === "io-case" ? (
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label>
                  <span className="text-ink-muted">Function</span>
                  <input dir="ltr" value={c.functionName ?? ""} onChange={(e) => setCrit(i, { functionName: e.target.value })} className={`${input} font-mono`} />
                </label>
                <label>
                  <span className="text-ink-muted">Arguments (JSON array)</span>
                  <input dir="ltr" value={c.argsJson ?? "[]"} onChange={(e) => setCrit(i, { argsJson: e.target.value })} className={`${input} font-mono`} />
                </label>
                <label>
                  <span className="text-ink-muted">Expected (JSON)</span>
                  <input dir="ltr" value={c.expectedJson ?? ""} onChange={(e) => setCrit(i, { expectedJson: e.target.value })} className={`${input} font-mono`} />
                </label>
              </div>
            ) : (
              <label className="mt-2 block">
                <span className="text-ink-muted">
                  {c.kind.startsWith("regex") ? "Pattern (multiline regex)" : "Function body that returns true when the criterion is met"}
                </span>
                <textarea dir="ltr" rows={c.kind.startsWith("regex") ? 1 : 3} spellCheck={false} value={c.expression} onChange={(e) => setCrit(i, { expression: e.target.value })} className={mono} />
              </label>
            )}
            <Problem text={criterionProblem(c, cp.language)} />
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => set({ criteria: [...cp.criteria, defaultCriterion(cp.language)] })} className="flex items-center gap-1 font-medium text-accent">
            <Plus className="h-3 w-3" /> Add criterion
          </button>
          <button
            type="button"
            disabled={checking}
            onClick={runCheck}
            className="flex items-center gap-1 rounded border border-edge bg-raised px-2.5 py-1 font-medium text-ink hover:border-accent disabled:opacity-50"
          >
            <FlaskConical className="h-3 w-3" /> {checking ? "Running…" : "Check against solution and starter"}
          </button>
        </div>
        {check && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div>
              <p className={`mb-1 font-semibold ${check.solution.passedAll ? "text-ok" : "text-danger"}`}>
                Reference solution: {check.solution.scorePercent}% {check.solution.passedAll ? "(all pass)" : "(should pass everything)"}
              </p>
              <EvaluationResults report={check.solution} />
            </div>
            <div>
              <p className={`mb-1 font-semibold ${check.starter.passedAll ? "text-danger" : "text-ok"}`}>
                Starter code: {check.starter.scorePercent}% {check.starter.passedAll ? "(passes everything: tests too weak)" : ""}
              </p>
              <EvaluationResults report={check.starter} />
            </div>
          </div>
        )}
      </fieldset>
    </div>
  );
}

export function ProjectSpecEditor({ spec, onChange }: { spec: ProjectSubmissionSpec; onChange: (s: ProjectSubmissionSpec) => void }) {
  return (
    <fieldset className={`${card} space-y-3 text-xs`}>
      <legend className="px-1 text-xs font-semibold text-ink">Project submission</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label>
          <span className="text-ink-muted">Learners submit via</span>
          <select value={spec.mode} onChange={(e) => onChange({ ...spec, mode: e.target.value as ProjectSubmissionSpec["mode"] })} className={input}>
            <option value="both">Coding workspace or upload</option>
            <option value="coding-workspace">Coding workspace only</option>
            <option value="manual-upload">Upload or repo link only</option>
          </select>
        </label>
        <label>
          <span className="text-ink-muted">Accepted extensions</span>
          <input
            dir="ltr"
            value={spec.acceptedFileExtensions.join(", ")}
            onChange={(e) =>
              onChange({
                ...spec,
                acceptedFileExtensions: e.target.value
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean)
                  .map((x) => (x.startsWith(".") ? x : `.${x}`)),
              })
            }
            className={`${input} font-mono`}
          />
        </label>
        <label>
          <span className="text-ink-muted">Max upload (MB)</span>
          <input type="number" min={1} value={spec.maxUploadMb} onChange={(e) => onChange({ ...spec, maxUploadMb: Number(e.target.value) })} className={input} />
        </label>
      </div>
      <StringListEditor label="Deliverables checklist" items={spec.deliverableChecklist} onChange={(deliverableChecklist) => onChange({ ...spec, deliverableChecklist })} />
      <label className="block">
        <span className="text-ink-muted">Rubric notes (reviewers)</span>
        <textarea dir="auto" rows={2} value={spec.rubricNotes} onChange={(e) => onChange({ ...spec, rubricNotes: e.target.value })} className={input} />
      </label>
      {spec.mode !== "manual-upload" && (
        <label className="block">
          <span className="text-ink-muted">Starter workspace code</span>
          <textarea dir="ltr" rows={5} spellCheck={false} value={spec.starterWorkspaceCode ?? ""} onChange={(e) => onChange({ ...spec, starterWorkspaceCode: e.target.value })} className={mono} />
        </label>
      )}
    </fieldset>
  );
}
