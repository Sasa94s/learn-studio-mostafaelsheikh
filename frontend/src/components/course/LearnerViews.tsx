"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Code2, FileUp, HelpCircle, Lightbulb, ListOrdered, Pause, Play, Search, XCircle } from "lucide-react";
import type { BlueprintPreset, ContentSourceType } from "@/types/blueprint";
import type {
  CodeProblemSpec,
  Concept,
  ProjectSubmissionRecord,
  ProjectSubmissionSpec,
  QuizQuestion,
  VideoHotspot,
  VideoInteractions,
  VideoQuizCheckpoint,
} from "@/types/course";
import {
  activeHotspots,
  chapterAt,
  checkpointToStopAt,
  formatClock,
  gradeQuiz,
  interactionsOf,
  overallPercent,
  resolveHotspot,
  searchTranscript,
  seekLimit,
  sortedChapters,
} from "@/lib/interactive/player";
import type { CheckpointResult, QuizGrade } from "@/lib/interactive/player";
import { loadCheckpointResults, saveCheckpointResult } from "@/lib/interactive/results";
import type { EvaluationReport } from "@/lib/evaluator";
import { redactForLearner } from "@/lib/evaluator";
import { runEvaluation } from "@/lib/runners/client";
import { fileAccepted, repoUrlProblem } from "@/lib/course";
import { StagePreview } from "@/components/blueprint/StagePreview";

/* ------------------------------------------------------------------ Markdown */

function inline(text: string, keyBase: string): React.ReactNode[] {
  // `code` and **bold**; everything else stays plain text (no HTML is ever injected).
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) => {
    const key = `${keyBase}-${i}`;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 1) {
      return (
        <code key={key} dir="ltr" className="rounded bg-raised px-1 py-0.5 font-mono text-[0.85em] text-ink">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 3) return <strong key={key}>{part.slice(2, -2)}</strong>;
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

/** Small, safe Markdown renderer: headings, paragraphs, lists, fenced code, inline code, bold. */
export function Markdown({ source }: { source: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = /^```(\w*)\s*$/.exec(line);
    if (fence) {
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) code.push(lines[i++]);
      i += 1;
      blocks.push(
        <pre key={`c${i}`} dir="ltr" className="overflow-x-auto rounded-lg border border-line bg-[#171814] p-3 font-mono text-xs leading-relaxed text-[#f2f3ee]">
          {fence[1] && <span className="mb-1 block text-[10px] uppercase text-[#9aa094]">{fence[1]}</span>}
          <code>{code.join("\n")}</code>
        </pre>
      );
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const cls = level <= 2 ? "text-base font-bold" : "text-sm font-bold";
      blocks.push(
        <p key={`h${i}`} dir="auto" role="heading" aria-level={level + 2} className={`${cls} text-ink`}>
          {inline(heading[2], `h${i}`)}
        </p>
      );
      i += 1;
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ""));
      const List = ordered ? "ol" : "ul";
      blocks.push(
        <List key={`l${i}`} dir="auto" className={`${ordered ? "list-decimal" : "list-disc"} space-y-1 ps-5`}>
          {items.map((it, j) => (
            <li key={j}>{inline(it, `l${i}-${j}`)}</li>
          ))}
        </List>
      );
      continue;
    }
    if (!line.trim()) {
      i += 1;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(```|#{1,4}\s|\s*([-*]|\d+\.)\s)/.test(lines[i])) para.push(lines[i++]);
    blocks.push(
      <p key={`p${i}`} dir="auto">
        {inline(para.join(" "), `p${i}`)}
      </p>
    );
  }
  return <div className="space-y-3 text-sm leading-relaxed text-ink-body">{blocks}</div>;
}

/* ------------------------------------------------------------------ Results */

export function EvaluationResults({ report }: { report: EvaluationReport }) {
  return (
    <ul className="space-y-1.5" aria-label="Criteria results">
      {report.results.map((r) => (
        <li key={r.criterionId} className="flex items-start gap-2 text-xs">
          {r.passed ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-label="Passed" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-label="Failed" />}
          <div>
            <div className="font-medium text-ink">
              {r.label} <span className="font-normal text-ink-muted">({r.weight})</span>
            </div>
            <div className="text-[11px] text-ink-muted">{r.message}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ Video + reading */

export function VideoReadingPlayer({
  concept,
  preset,
  contentSource,
  interactions,
  learnerEmail,
  lessonId,
  narrated = false,
}: {
  concept: Concept;
  preset: BlueprintPreset;
  contentSource: ContentSourceType;
  /** Chapters, quizzes and hotspots; missing means the concept's own. */
  interactions?: VideoInteractions;
  /** Where quiz results are kept; without them, results last for this view only. */
  learnerEmail?: string;
  lessonId?: string;
  /** The video speaks with a generated voice, whatever the script's audio path says. */
  narrated?: boolean;
}) {
  const vm = concept.videoMeta;
  const ix = interactions ?? interactionsOf(concept);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [results, setResults] = useState<Record<string, CheckpointResult>>(() =>
    learnerEmail && lessonId ? loadCheckpointResults(learnerEmail, lessonId, concept.id) : {}
  );
  const [asking, setAsking] = useState<VideoQuizCheckpoint | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const duration = vm?.durationSec ?? 0;
  const tRef = useRef(0);
  tRef.current = t;
  const quizRef = useRef<HTMLElement>(null);

  const answered = new Set([...Object.keys(results), ...skipped]);
  const answeredRef = useRef(answered);
  answeredRef.current = answered;
  const limit = seekLimit(ix.quizzes, duration, answered);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
  }, []);

  useEffect(() => {
    if (asking) quizRef.current?.focus();
  }, [asking]);

  const goTo = useCallback(
    (to: number, fromPlayback = false) => {
      const prev = tRef.current;
      const cap = seekLimit(ix.quizzes, duration, answeredRef.current);
      const next = Math.max(0, Math.min(to, cap));
      const stop = checkpointToStopAt(ix.quizzes, prev, next, answeredRef.current);
      if (!fromPlayback) setNotice(to > cap ? "Answer the quiz first to go further." : null);
      if (stop) {
        setT(stop.atSec);
        setPlaying(false);
        setAsking(stop);
        return;
      }
      if (fromPlayback && ix.hotspots.some((h) => h.pauseUntilClicked && prev < h.startSec && next >= h.startSec)) {
        setPlaying(false);
      }
      if (next >= duration) setPlaying(false);
      setT(next);
    },
    [ix.quizzes, ix.hotspots, duration]
  );

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => goTo(Math.min(duration, tRef.current + 0.25), true), 250);
    return () => clearInterval(id);
  }, [playing, duration, goTo]);

  const segments = vm?.scriptSegments ?? [];
  const current = segments.find((s) => t >= s.startSec && t < s.endSec) ?? null;
  const chapters = sortedChapters(ix.chapters);
  const chapter = chapterAt(chapters, t);
  const hits = query.trim() ? searchTranscript(segments, query) : null;
  const shown = hits ? segments.filter((s) => hits.some((h) => h.segmentId === s.id)) : segments;
  const hotspots = asking ? [] : activeHotspots(ix.hotspots, t);
  const percent = overallPercent(ix.quizzes, results);

  const startPlaying = () => {
    if (asking) return;
    if (t >= duration) setT(0);
    if (t === 0 && !answered.size) {
      const first = checkpointToStopAt(ix.quizzes, 0, 0.25, answered);
      if (first && first.atSec === 0) {
        setAsking(first);
        return;
      }
    }
    setPlaying(true);
  };

  const clickHotspot = (h: VideoHotspot) => {
    const r = resolveHotspot(h, chapters);
    if (!r) return;
    if ("openUrl" in r) {
      window.open(r.openUrl, "_blank", "noopener,noreferrer");
      return;
    }
    goTo(r.seekTo);
    setPlaying(true);
  };

  const overlay =
    hotspots.length || asking ? (
      <div className="absolute inset-0 z-[70]">
        {hotspots.map((h) => (
          <button
            key={h.id}
            type="button"
            onClick={() => clickHotspot(h)}
            dir="auto"
            className="absolute flex items-center justify-center rounded-md border-2 border-accent px-1 text-[11px] font-semibold text-ink hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            style={{
              left: `${h.x * 100}%`,
              top: `${h.y * 100}%`,
              width: `${h.w * 100}%`,
              height: `${h.h * 100}%`,
              background: "color-mix(in srgb, var(--accent) 18%, transparent)",
            }}
          >
            {h.label}
          </button>
        ))}
        {asking && (
          <div className="absolute inset-0 flex items-center justify-center p-3" style={{ background: "color-mix(in srgb, var(--ground) 85%, transparent)" }}>
            <p className="flex items-center gap-1.5 rounded-md border border-edge bg-surface px-3 py-1.5 text-xs font-semibold text-ink" dir="auto">
              <HelpCircle className="h-4 w-4 text-accent" /> {asking.title || "Quiz"}: answer below to go on
            </p>
          </div>
        )}
      </div>
    ) : undefined;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <div className="space-y-2">
        <StagePreview
          preset={preset}
          previewTheme="light"
          previewSource={contentSource}
          reducedMotion={reduced || !playing}
          sampleCaption={current?.spokenText ?? segments[0]?.spokenText ?? ""}
          overlay={overlay}
        />
        {vm && (
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => (playing ? setPlaying(false) : startPlaying())}
              disabled={!!asking}
              className="flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-ink hover:border-accent disabled:opacity-40"
              aria-label={playing ? "Pause" : "Play"}
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>
            <div className="relative w-full">
              <input
                type="range"
                min={0}
                max={duration}
                step={0.25}
                value={t}
                aria-label="Playback position"
                aria-valuetext={`${formatClock(t)}${chapter ? `, ${chapter.title}` : ""}`}
                onChange={(e) => goTo(Number(e.target.value))}
                className="w-full accent-[var(--accent)]"
              />
              {duration > 0 &&
                ix.quizzes.map((q) => (
                  <span
                    key={q.id}
                    aria-hidden="true"
                    title={q.title}
                    className={`pointer-events-none absolute top-0 h-1.5 w-1.5 -translate-x-1/2 rounded-full ${results[q.id] ? "bg-ok" : "bg-accent"}`}
                    style={{ left: `${(q.atSec / duration) * 100}%` }}
                  />
                ))}
            </div>
            <span className="w-24 text-right font-mono text-ink-muted" dir="ltr">
              {formatClock(t)} / {formatClock(duration)}
            </span>
          </div>
        )}
        {asking && (
          <section ref={quizRef} tabIndex={-1} aria-label={asking.title || "Quiz"} className="rounded-xl border-2 border-accent bg-surface p-4 shadow-brand">
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-ink" dir="auto">
                <HelpCircle className="h-4 w-4 text-accent" /> {asking.title || "Quiz"}
              </p>
              <QuestionSet
                key={asking.id}
                idPrefix={asking.id}
                questions={asking.questions}
                onChecked={(g) => {
                  const result: CheckpointResult = { checkpointId: asking.id, score: g.score, total: g.total, answeredAt: new Date().toISOString() };
                  setResults((r) => ({ ...r, [asking.id]: result }));
                  if (learnerEmail && lessonId) saveCheckpointResult(learnerEmail, lessonId, concept.id, result);
                }}
              />
              <div className="mt-3 flex justify-end gap-2">
                {!asking.required && !results[asking.id] && (
                  <button
                    type="button"
                    onClick={() => {
                      setSkipped((x) => [...x, asking.id]);
                      setAsking(null);
                      setPlaying(true);
                    }}
                    className="rounded-md border border-edge px-3 py-1.5 text-xs text-ink-body"
                  >
                    Skip
                  </button>
                )}
                <button
                  type="button"
                  disabled={!results[asking.id]}
                  onClick={() => {
                    setAsking(null);
                    setPlaying(true);
                  }}
                  className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink disabled:opacity-40"
                >
                  Continue the video
                </button>
              </div>
            </div>
          </section>
        )}
        {(notice || limit < duration) && (
          <p className="text-[11px] text-ink-muted" role="status">
            {notice ?? `Answer the quiz at ${formatClock(limit)} to unlock the rest.`}
          </p>
        )}
        {vm && (
          <p className="flex flex-wrap gap-x-3 text-[11px] text-ink-muted">
            <span>Audio: {vm.audioPath === "path-a-human-recording" && !narrated ? "human recording" : "synthesized narration (disclosed)"}</span>
            {ix.quizzes.length > 0 && (
              <span>
                In-video quizzes: {Object.keys(results).filter((id) => ix.quizzes.some((q) => q.id === id)).length}/{ix.quizzes.length} answered, score {percent}%
              </span>
            )}
          </p>
        )}
        {chapters.length > 0 && (
          <nav aria-label="Chapters" className="rounded-lg border border-line bg-ground p-2">
            <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-ink">
              <ListOrdered className="h-3.5 w-3.5" /> Chapters
            </p>
            <ol className="space-y-0.5">
              {chapters.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => goTo(c.atSec)}
                    aria-current={chapter?.id === c.id ? "true" : undefined}
                    className={`w-full rounded px-2 py-1 text-start text-xs ${chapter?.id === c.id ? "bg-raised font-semibold text-ink" : "text-ink-body hover:bg-raised"}`}
                  >
                    <span className="me-2 font-mono text-[10px] text-ink-muted" dir="ltr">
                      {formatClock(c.atSec)}
                    </span>
                    <span dir="auto">{c.title}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        )}
        <label className="flex items-center gap-1.5 rounded border border-edge bg-ground px-2 py-1 text-xs">
          <Search className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
          <span className="sr-only">Search the transcript</span>
          <input
            type="search"
            dir="auto"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the transcript"
            className="w-full bg-transparent text-ink outline-none"
          />
        </label>
        {hits && (
          <p className="text-[11px] text-ink-muted" role="status">
            {hits.length ? `${hits.length} match${hits.length === 1 ? "" : "es"}` : "No match."}
          </p>
        )}
        <ol className="space-y-1" aria-label="Script segments">
          {shown.map((s) => {
            const active = current?.id === s.id;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => goTo(s.startSec)}
                  aria-current={active ? "true" : undefined}
                  className={`w-full rounded border px-2.5 py-1.5 text-start text-xs ${active ? "border-accent bg-raised text-ink" : "border-line bg-ground text-ink-body hover:border-accent"}`}
                >
                  <span className="me-2 font-mono text-[10px] text-ink-muted" dir="ltr">
                    {s.shotCode} · {s.startSec}–{s.endSec}s
                  </span>
                  <span dir="rtl">{s.spokenText}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="rounded-xl border border-line bg-ground p-4">
        <Markdown source={concept.readingMarkdown} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Exercise */

export function ExerciseView({ concept }: { concept: Concept }) {
  const [hintsShown, setHintsShown] = useState(0);
  const hints = concept.exerciseHints ?? [];
  return (
    <div className="space-y-3">
      <Markdown source={concept.readingMarkdown} />
      <ol dir="auto" className="list-decimal space-y-1.5 ps-5 text-sm text-ink">
        {(concept.exerciseSteps ?? []).map((st, idx) => (
          <li key={idx}>{st}</li>
        ))}
      </ol>
      {hints.length > 0 && (
        <div className="space-y-1.5">
          {hints.slice(0, hintsShown).map((h, i) => (
            <p key={i} dir="auto" className="flex items-start gap-1.5 rounded border border-line bg-ground p-2 text-xs text-ink-body">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" /> {h}
            </p>
          ))}
          {hintsShown < hints.length && (
            <button type="button" onClick={() => setHintsShown(hintsShown + 1)} className="text-xs font-medium text-accent">
              Show hint {hintsShown + 1} of {hints.length}
            </button>
          )}
        </div>
      )}
      {concept.exerciseSolution && (
        <details className="rounded-lg border border-line bg-ground p-3 text-xs">
          <summary className="cursor-pointer font-semibold text-accent">Show reference solution</summary>
          <pre dir="ltr" className="mt-2 overflow-x-auto font-mono text-xs text-ink">
            {concept.exerciseSolution}
          </pre>
        </details>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Quiz */

export { gradeQuiz } from "@/lib/interactive/player";

export function QuizRunner({ concept }: { concept: Concept }) {
  return <QuestionSet questions={concept.quizQuestions ?? []} />;
}

/** Questions with a Check button; `onChecked` gets the grade each time the learner checks. */
export function QuestionSet({ questions, onChecked, idPrefix = "quiz" }: { questions: QuizQuestion[]; onChecked?: (grade: QuizGrade) => void; idPrefix?: string }) {
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [checked, setChecked] = useState(false);
  const grade = gradeQuiz(questions, answers);

  return (
    <div className="space-y-4">
      {questions.map((q, qi) => {
        const picked = answers[q.id] ?? [];
        const qResult = grade.perQuestion[qi];
        return (
          <fieldset key={q.id} dir="auto" className="rounded-lg border border-line bg-ground p-4">
            <legend className="sr-only">Question {qi + 1}</legend>
            <p className="mb-1 text-sm font-bold text-ink">{q.prompt}</p>
            <p className="mb-3 text-[11px] text-ink-muted">{q.multiSelect ? "Choose all that apply." : "Choose one."}</p>
            <div className="space-y-2">
              {q.options.map((opt) => {
                const isPicked = picked.includes(opt.id);
                const isCorrect = q.correctOptionIds.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    className={`block cursor-pointer rounded-md border p-2.5 text-xs transition ${isPicked ? "border-accent bg-raised font-semibold text-ink" : "border-edge bg-surface text-ink-body hover:border-accent"}`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type={q.multiSelect ? "checkbox" : "radio"}
                        name={`${idPrefix}-${q.id}`}
                        checked={isPicked}
                        onChange={() => {
                          setChecked(false);
                          setAnswers({
                            ...answers,
                            [q.id]: q.multiSelect ? (isPicked ? picked.filter((x) => x !== opt.id) : [...picked, opt.id]) : [opt.id],
                          });
                        }}
                        className="accent-[var(--accent)]"
                      />
                      {opt.text}
                    </span>
                    {checked && (isPicked || isCorrect) && opt.explanation && (
                      <span className={`mt-1 block text-[11px] font-normal ${isCorrect ? "text-ok" : "text-danger"}`}>
                        {isCorrect ? "Correct: " : "Not quite: "}
                        {opt.explanation}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
            {checked && (
              <p className={`mt-2 text-xs font-semibold ${qResult.correct ? "text-ok" : "text-danger"}`} role="status">
                {qResult.correct ? "Correct" : "Not correct yet"}
              </p>
            )}
          </fieldset>
        );
      })}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            setChecked(true);
            onChecked?.(grade);
          }}
          className="rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-ink"
        >
          Check answers
        </button>
        {checked && (
          <span className="font-mono text-xs text-ink" role="status">
            Score: {grade.score}/{grade.total} ({grade.percent}%)
          </span>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Code problem */

export function CodeProblemRunner({ problem, showSolution }: { problem: CodeProblemSpec; showSolution: boolean }) {
  const [code, setCode] = useState(problem.starterCode);
  const [report, setReport] = useState<EvaluationReport | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    setCode(problem.starterCode);
    setReport(null);
  }, [problem]);

  const run = async () => {
    setRunning(true);
    try {
      setReport(redactForLearner(await runEvaluation(problem, code)));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-line bg-ground p-3">
        <Markdown source={problem.instructions} />
      </div>
      <label className="block">
        <span className="sr-only">Your code</span>
        <textarea
          dir="ltr"
          rows={12}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Tab" && !e.shiftKey) {
              e.preventDefault();
              const el = e.currentTarget;
              const { selectionStart: s, selectionEnd: end } = el;
              const next = `${code.slice(0, s)}  ${code.slice(end)}`;
              setCode(next);
              requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2));
            }
          }}
          className="w-full rounded-lg border border-edge bg-[#171814] p-3 font-mono text-xs text-[#f2f3ee]"
          spellCheck={false}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={run} disabled={running} className="rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-ink disabled:opacity-60">
          {running ? (problem.language === "python" ? "Running (first run loads Python)…" : "Running…") : `Run tests (${problem.criteria.length})`}
        </button>
        <button type="button" onClick={() => setCode(problem.starterCode)} className="rounded-md border border-edge bg-raised px-3 py-2 text-xs text-ink">
          Reset
        </button>
        {showSolution && (
          <button type="button" onClick={() => setCode(problem.solutionCode)} className="rounded-md border border-edge bg-raised px-3 py-2 text-xs text-ink">
            Load reference solution
          </button>
        )}
        <span className="font-mono text-[11px] text-ink-muted">{problem.language}</span>
      </div>
      {report && (
        <div className="space-y-2 rounded-lg border border-line bg-ground p-3" role="status">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className={report.passedAll ? "text-ok" : "text-danger"}>{report.passedAll ? "All tests passed" : "Some tests failed"}</span>
            <span className="font-mono text-ink">Score: {report.scorePercent}%</span>
          </div>
          <EvaluationResults report={report} />
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Project submission */

export function ProjectSubmissionPortal({
  spec,
  learnerEmail,
  submissions,
  onSubmit,
}: {
  spec: ProjectSubmissionSpec;
  learnerEmail: string;
  submissions: ProjectSubmissionRecord[];
  onSubmit: (rec: Omit<ProjectSubmissionRecord, "id" | "courseId" | "lessonId" | "submittedAt" | "status">) => Promise<void>;
}) {
  const allowWorkspace = spec.mode !== "manual-upload";
  const allowUpload = spec.mode !== "coding-workspace";
  const [mode, setMode] = useState<"coding-workspace" | "manual-upload">(allowWorkspace ? "coding-workspace" : "manual-upload");
  const [code, setCode] = useState(spec.starterWorkspaceCode ?? "");
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [repoUrl, setRepoUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [done, setDone] = useState<Record<number, boolean>>({});
  const [status, setStatus] = useState<string | null>(null);

  const repoError = repoUrlProblem(repoUrl);
  const canSubmit =
    mode === "coding-workspace" ? code.trim().length > 0 : (Boolean(file) && !fileError) || (Boolean(repoUrl) && !repoError);

  return (
    <div className="space-y-3 rounded-xl border border-accent bg-ground p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-ink">Submit your project</h4>
        {allowWorkspace && allowUpload && (
          <div className="flex gap-1 text-xs" role="group" aria-label="Submission method">
            <button
              type="button"
              aria-pressed={mode === "coding-workspace"}
              onClick={() => setMode("coding-workspace")}
              className={`rounded px-2.5 py-1 ${mode === "coding-workspace" ? "bg-accent text-accent-ink" : "border border-edge bg-surface text-ink"}`}
            >
              <Code2 className="me-1 inline h-3.5 w-3.5" /> Coding workspace
            </button>
            <button
              type="button"
              aria-pressed={mode === "manual-upload"}
              onClick={() => setMode("manual-upload")}
              className={`rounded px-2.5 py-1 ${mode === "manual-upload" ? "bg-accent text-accent-ink" : "border border-edge bg-surface text-ink"}`}
            >
              <FileUp className="me-1 inline h-3.5 w-3.5" /> Upload or repo link
            </button>
          </div>
        )}
      </div>

      <fieldset>
        <legend className="mb-1 text-xs font-semibold text-ink">Deliverables</legend>
        <ul className="space-y-1">
          {spec.deliverableChecklist.map((d, i) => (
            <li key={i}>
              <label className="flex items-center gap-2 text-xs text-ink-body" dir="auto">
                <input type="checkbox" checked={Boolean(done[i])} onChange={(e) => setDone({ ...done, [i]: e.target.checked })} className="accent-[var(--accent)]" />
                {d}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      {mode === "coding-workspace" ? (
        <textarea
          dir="ltr"
          aria-label="Project workspace"
          rows={8}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="w-full rounded-md border border-edge bg-[#171814] p-3 font-mono text-xs text-[#f2f3ee]"
          spellCheck={false}
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <label className="block">
            <span className="text-ink-muted">
              Upload ({spec.acceptedFileExtensions.join(", ")}, up to {spec.maxUploadMb} MB)
            </span>
            <input
              type="file"
              accept={spec.acceptedFileExtensions.join(",")}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const err = fileAccepted(f.name, f.size, spec);
                setFileError(err);
                setFile(err ? null : { name: f.name, size: f.size });
              }}
              className="mt-1 block w-full rounded border border-edge bg-surface p-1.5 text-xs"
            />
            {fileError && <span className="mt-1 block text-[11px] text-danger">{fileError}</span>}
          </label>
          <label className="block">
            <span className="text-ink-muted">Or a repository / pull request link</span>
            <input
              type="url"
              dir="ltr"
              placeholder="https://github.com/..."
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value.trim())}
              className="mt-1 w-full rounded border border-edge bg-surface px-2.5 py-1.5 text-xs text-ink"
            />
            {repoError && <span className="mt-1 block text-[11px] text-danger">{repoError}</span>}
          </label>
        </div>
      )}

      <input
        dir="auto"
        aria-label="Notes"
        placeholder="Notes or trade-offs for the reviewer"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        className="w-full rounded border border-edge bg-surface px-3 py-1.5 text-xs text-ink"
      />

      <button
        type="button"
        disabled={!canSubmit}
        onClick={async () => {
          await onSubmit({
            learnerEmail,
            mode,
            codeSnapshot: mode === "coding-workspace" ? code : undefined,
            uploadedFileName: mode === "manual-upload" ? file?.name : undefined,
            uploadedFileSizeBytes: mode === "manual-upload" ? file?.size : undefined,
            repoUrl: mode === "manual-upload" && repoUrl ? repoUrl : undefined,
            notes,
          });
          setStatus("Submitted. A reviewer will look at it.");
          setNotes("");
        }}
        className="rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-ink disabled:opacity-40"
      >
        Submit project
      </button>
      {status && (
        <p className="text-xs font-medium text-ok" role="status">
          {status}
        </p>
      )}

      {submissions.length > 0 && (
        <div className="border-t border-line pt-2 text-xs">
          <div className="mb-1 font-semibold text-ink">Submissions</div>
          {submissions.map((sub) => (
            <div key={sub.id} className="flex items-center justify-between py-1 text-ink-muted">
              <span>
                {sub.learnerEmail} · <strong className="text-ink">{sub.mode}</strong> {sub.uploadedFileName ? `(${sub.uploadedFileName})` : sub.repoUrl ? `(${sub.repoUrl})` : ""}
              </span>
              <span className="font-mono text-[10px]">{sub.submittedAt.slice(0, 16)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
