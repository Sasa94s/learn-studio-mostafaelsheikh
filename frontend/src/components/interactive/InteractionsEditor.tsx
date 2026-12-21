"use client";

import React from "react";
import { Bookmark, HelpCircle, MousePointerClick, Plus, Trash2 } from "lucide-react";
import type { Concept, HotspotAction, VideoHotspot, VideoInteractions, VideoQuizCheckpoint } from "@/types/course";
import { defaultQuestion, newId } from "@/lib/course";
import { formatClock, interactionProblems, sortedChapters } from "@/lib/interactive/player";
import { QuizEditor } from "@/components/course/ConceptEditors";

const input = "mt-1 w-full rounded border border-edge bg-ground px-2 py-1 text-xs text-ink disabled:opacity-60";
const card = "rounded-lg border border-line bg-surface p-2.5";
const addBtn = "flex items-center gap-1 text-xs font-medium text-accent disabled:opacity-40";
const removeBtn = "rounded border border-edge bg-surface p-1 text-ink-muted hover:border-accent hover:text-ink";

const round = (n: number) => Math.round(n * 100) / 100;

function NumberField({ label, value, onChange, min = 0, max, step = 0.1, disabled }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; disabled?: boolean }) {
  return (
    <label className="w-20">
      <span className="text-ink-muted">{label}</span>
      <input type="number" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className={input} />
    </label>
  );
}

/**
 * Chapters, quiz checkpoints and hotspots of one video, in seconds. Used for a concept's video
 * in the course editor and for the current scene in the canvas Interactions panel.
 */
export function InteractionsEditor({
  value,
  onChange,
  durationSec,
  playheadSec = 0,
  disabled = false,
}: {
  value: VideoInteractions;
  onChange: (next: VideoInteractions) => void;
  durationSec: number;
  /** New items start here (the playhead on the canvas, 0 in the course editor). */
  playheadSec?: number;
  disabled?: boolean;
}) {
  const at = round(Math.min(Math.max(0, playheadSec), durationSec));
  const problems = interactionProblems(value, durationSec);
  const chapters = sortedChapters(value.chapters);

  const setChapter = (id: string, patch: Partial<VideoInteractions["chapters"][number]>) =>
    onChange({ ...value, chapters: value.chapters.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const setQuiz = (id: string, patch: Partial<VideoQuizCheckpoint>) => onChange({ ...value, quizzes: value.quizzes.map((q) => (q.id === id ? { ...q, ...patch } : q)) });
  const setHotspot = (id: string, patch: Partial<VideoHotspot>) => onChange({ ...value, hotspots: value.hotspots.map((h) => (h.id === id ? { ...h, ...patch } : h)) });

  return (
    <div className="space-y-3 text-xs">
      {/* Chapters */}
      <fieldset className="space-y-2">
        <legend className="flex items-center gap-1 font-semibold text-ink">
          <Bookmark className="h-3.5 w-3.5 text-accent" /> Chapters
        </legend>
        {chapters.map((c) => (
          <div key={c.id} className="flex items-end gap-2">
            <NumberField label="At (s)" value={c.atSec} max={durationSec} disabled={disabled} onChange={(atSec) => setChapter(c.id, { atSec })} />
            <label className="flex-1">
              <span className="text-ink-muted">Title</span>
              <input dir="auto" value={c.title} disabled={disabled} onChange={(e) => setChapter(c.id, { title: e.target.value })} className={input} />
            </label>
            <button type="button" disabled={disabled} className={removeBtn} aria-label={`Remove chapter ${c.title}`} onClick={() => onChange({ ...value, chapters: value.chapters.filter((x) => x.id !== c.id) })}>
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        ))}
        <button type="button" disabled={disabled} className={addBtn} onClick={() => onChange({ ...value, chapters: [...value.chapters, { id: newId("chapter"), atSec: at, title: `Chapter ${value.chapters.length + 1}` }] })}>
          <Plus className="h-3 w-3" /> Add chapter at {formatClock(at)}
        </button>
      </fieldset>

      {/* Quizzes */}
      <fieldset className="space-y-2">
        <legend className="flex items-center gap-1 font-semibold text-ink">
          <HelpCircle className="h-3.5 w-3.5 text-accent" /> Quizzes in the video
        </legend>
        {value.quizzes.map((q) => (
          <div key={q.id} className={card}>
            <div className="mb-2 flex flex-wrap items-end gap-2">
              <NumberField label="Pause at (s)" value={q.atSec} max={durationSec} disabled={disabled} onChange={(atSec) => setQuiz(q.id, { atSec })} />
              <label className="min-w-32 flex-1">
                <span className="text-ink-muted">Title</span>
                <input dir="auto" value={q.title} disabled={disabled} onChange={(e) => setQuiz(q.id, { title: e.target.value })} className={input} />
              </label>
              <label className="flex items-center gap-1 pb-1.5">
                <input type="checkbox" checked={q.required} disabled={disabled} onChange={(e) => setQuiz(q.id, { required: e.target.checked })} className="accent-[var(--accent)]" />
                <span className="text-ink-body">Required</span>
              </label>
              <button type="button" disabled={disabled} className={removeBtn} aria-label={`Remove quiz ${q.title}`} onClick={() => onChange({ ...value, quizzes: value.quizzes.filter((x) => x.id !== q.id) })}>
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
            <fieldset disabled={disabled}>
              <QuizEditor
                concept={{ id: q.id, title: q.title, type: "quiz", estimatedMinutes: 1, readingMarkdown: "", quizQuestions: q.questions } as Concept}
                onChange={(c) => setQuiz(q.id, { questions: c.quizQuestions ?? [] })}
              />
            </fieldset>
          </div>
        ))}
        <button
          type="button"
          disabled={disabled}
          className={addBtn}
          onClick={() => onChange({ ...value, quizzes: [...value.quizzes, { id: newId("vquiz"), atSec: at, title: `Quiz ${value.quizzes.length + 1}`, required: true, questions: [defaultQuestion()] }] })}
        >
          <Plus className="h-3 w-3" /> Add quiz at {formatClock(at)}
        </button>
      </fieldset>

      {/* Hotspots */}
      <fieldset className="space-y-2">
        <legend className="flex items-center gap-1 font-semibold text-ink">
          <MousePointerClick className="h-3.5 w-3.5 text-accent" /> Hotspots
        </legend>
        {value.hotspots.map((h) => (
          <div key={h.id} className={card}>
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-32 flex-1">
                <span className="text-ink-muted">Label</span>
                <input dir="auto" value={h.label} disabled={disabled} onChange={(e) => setHotspot(h.id, { label: e.target.value })} className={input} />
              </label>
              <NumberField label="From (s)" value={h.startSec} max={durationSec} disabled={disabled} onChange={(startSec) => setHotspot(h.id, { startSec })} />
              <NumberField label="To (s)" value={h.endSec} max={durationSec} disabled={disabled} onChange={(endSec) => setHotspot(h.id, { endSec })} />
              <button type="button" disabled={disabled} className={removeBtn} aria-label={`Remove hotspot ${h.label}`} onClick={() => onChange({ ...value, hotspots: value.hotspots.filter((x) => x.id !== h.id) })}>
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              {(["x", "y", "w", "h"] as const).map((k) => (
                <NumberField key={k} label={`${{ x: "Left", y: "Top", w: "Width", h: "Height" }[k]} %`} value={Math.round(h[k] * 100)} min={0} max={100} step={1} disabled={disabled} onChange={(v) => setHotspot(h.id, { [k]: v / 100 })} />
              ))}
              <label className="flex items-center gap-1 pb-1.5">
                <input type="checkbox" checked={h.pauseUntilClicked} disabled={disabled} onChange={(e) => setHotspot(h.id, { pauseUntilClicked: e.target.checked })} className="accent-[var(--accent)]" />
                <span className="text-ink-body">Pause until clicked</span>
              </label>
            </div>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="w-32">
                <span className="text-ink-muted">On click</span>
                <select
                  value={h.action.kind}
                  disabled={disabled}
                  onChange={(e) => {
                    const kind = e.target.value as HotspotAction["kind"];
                    const action: HotspotAction =
                      kind === "seek" ? { kind, toSec: 0 } : kind === "chapter" ? { kind, chapterId: chapters[0]?.id ?? "" } : { kind, url: "https://" };
                    setHotspot(h.id, { action });
                  }}
                  className={input}
                >
                  <option value="seek">Jump to a time</option>
                  <option value="chapter">Jump to a chapter</option>
                  <option value="link">Open a link</option>
                </select>
              </label>
              {h.action.kind === "seek" && <NumberField label="Time (s)" value={h.action.toSec} max={durationSec} disabled={disabled} onChange={(toSec) => setHotspot(h.id, { action: { kind: "seek", toSec } })} />}
              {h.action.kind === "chapter" && (
                <label className="min-w-32 flex-1">
                  <span className="text-ink-muted">Chapter</span>
                  <select value={h.action.chapterId} disabled={disabled} onChange={(e) => setHotspot(h.id, { action: { kind: "chapter", chapterId: e.target.value } })} className={input}>
                    <option value="">Choose…</option>
                    {chapters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {formatClock(c.atSec)} {c.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {h.action.kind === "link" && (
                <label className="min-w-40 flex-1">
                  <span className="text-ink-muted">Link (opens in a new tab)</span>
                  <input dir="ltr" value={h.action.url} disabled={disabled} onChange={(e) => setHotspot(h.id, { action: { kind: "link", url: e.target.value } })} className={`${input} font-mono`} />
                </label>
              )}
            </div>
          </div>
        ))}
        <button
          type="button"
          disabled={disabled}
          className={addBtn}
          onClick={() =>
            onChange({
              ...value,
              hotspots: [
                ...value.hotspots,
                {
                  id: newId("hotspot"),
                  startSec: at,
                  endSec: round(Math.min(durationSec, at + 5)),
                  label: "Click here",
                  x: 0.35,
                  y: 0.35,
                  w: 0.3,
                  h: 0.2,
                  pauseUntilClicked: false,
                  action: { kind: "seek", toSec: 0 },
                },
              ],
            })
          }
        >
          <Plus className="h-3 w-3" /> Add hotspot at {formatClock(at)}
        </button>
      </fieldset>

      {problems.map((p) => (
        <p key={p} className="text-[11px] font-medium text-danger">
          {p}
        </p>
      ))}
    </div>
  );
}
