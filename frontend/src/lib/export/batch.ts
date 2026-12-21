/**
 * Batch export: several export presets, treatments (theme x presenter) and parts of a lesson in
 * one go. Jobs run one after another on the device, so a batch never runs two encoders at once.
 * Planning is pure and tested; running takes the renderer as an argument.
 */
import type { BlueprintPreset } from "@/types/blueprint";
import type { Lesson } from "@/types/course";
import { exportFileName, exportPreset, type VideoExportPreset } from "./presets";
import { exportSourceFor, lessonExportSource, timelineExportSource, videoConcepts, type ExportSource } from "./source";

export type Treatment = { theme: "light" | "dark"; presenter: "primary" | "secondary" };

export const ALL_TREATMENTS: Treatment[] = [
  { theme: "light", presenter: "primary" },
  { theme: "dark", presenter: "primary" },
  { theme: "light", presenter: "secondary" },
  { theme: "dark", presenter: "secondary" },
];

/** Whole lesson, or one file per concept (script segments) or per scene (timeline). */
export type BatchSplit = "lesson" | "parts";

export interface BatchPlanInput {
  preset: BlueprintPreset;
  lesson: Lesson | null;
  exportPresetIds: string[];
  treatments: Treatment[];
  split: BatchSplit;
}

export interface BatchJob {
  id: string;
  exportPreset: VideoExportPreset;
  treatment: Treatment;
  source: ExportSource;
  filename: string;
}

/** The sources a lesson splits into. */
export function batchSources(lesson: Lesson | null, split: BatchSplit): ExportSource[] {
  if (!lesson || split === "lesson") return [exportSourceFor(lesson)];
  if (lesson.video && lesson.video.scenes.length > 0) return lesson.video.scenes.map((s) => timelineExportSource(lesson, s.id));
  const concepts = videoConcepts(lesson);
  return concepts.length ? concepts.map((c) => lessonExportSource(lesson, c.id)) : [exportSourceFor(lesson)];
}

/**
 * Every job of a batch, in the order they run: by part, then treatment, then export preset.
 * The AI avatar treatments stay AI-labelled, and so do the primary ones of an unsigned lesson:
 * the badge comes from the source's governance, not from the treatment.
 */
export function planBatch(input: BatchPlanInput): BatchJob[] {
  const presets = [...new Set(input.exportPresetIds)].map(exportPreset);
  const treatments = input.treatments.filter((t, i, all) => all.findIndex((o) => o.theme === t.theme && o.presenter === t.presenter) === i);
  const jobs: BatchJob[] = [];
  const names = new Set<string>();
  for (const source of batchSources(input.lesson, input.split)) {
    for (const treatment of treatments) {
      for (const ep of presets) {
        let filename = exportFileName(
          {
            presetSlug: input.preset.slug,
            presetVersion: input.preset.version,
            lessonSlug: source.lessonSlug,
            conceptId: source.id.includes(":") ? source.id.split(":")[1] : null,
            theme: treatment.theme,
            presenter: treatment.presenter,
            exportPresetId: ep.id,
          },
          ep.format
        );
        for (let n = 2; names.has(filename); n++) filename = filename.replace(/(\.\w+)$/, `-${n}$1`);
        names.add(filename);
        jobs.push({ id: `${source.id}|${treatment.theme}-${treatment.presenter}|${ep.id}`, exportPreset: ep, treatment, source, filename });
      }
    }
  }
  return jobs;
}

export type JobState = "queued" | "running" | "done" | "failed" | "cancelled";

export interface JobStatus {
  id: string;
  state: JobState;
  progress: number;
  error?: string;
}

/**
 * Runs the jobs one at a time. A failed job is reported and the batch goes on; cancelling stops
 * the running job and marks the rest cancelled.
 */
export async function runBatch(
  jobs: BatchJob[],
  run: (job: BatchJob, onProgress: (fraction: number) => void, signal: AbortSignal) => Promise<Blob>,
  hooks: { signal: AbortSignal; onStatus: (s: JobStatus[]) => void; onFile: (job: BatchJob, blob: Blob) => void }
): Promise<JobStatus[]> {
  const status: JobStatus[] = jobs.map((j) => ({ id: j.id, state: "queued", progress: 0 }));
  const emit = () => hooks.onStatus(status.map((s) => ({ ...s })));
  emit();
  for (let i = 0; i < jobs.length; i++) {
    if (hooks.signal.aborted) {
      for (let k = i; k < jobs.length; k++) status[k].state = "cancelled";
      break;
    }
    status[i].state = "running";
    emit();
    try {
      const blob = await run(
        jobs[i],
        (f) => {
          status[i].progress = Math.max(0, Math.min(1, f));
          emit();
        },
        hooks.signal
      );
      if (hooks.signal.aborted) {
        status[i].state = "cancelled";
      } else {
        status[i] = { ...status[i], state: "done", progress: 1 };
        hooks.onFile(jobs[i], blob);
      }
    } catch (err) {
      const cancelled = hooks.signal.aborted || (err instanceof Error && err.name === "ExportCancelled");
      status[i] = { ...status[i], state: cancelled ? "cancelled" : "failed", error: cancelled ? undefined : err instanceof Error ? err.message : String(err) };
    }
    emit();
  }
  emit();
  return status;
}
