"use client";

import React, { useMemo, useRef, useState } from "react";
import { Film, ImageIcon, Layers, Square, X } from "lucide-react";
import type { BlueprintPreset } from "@/types/blueprint";
import type { AvatarProfile } from "@/types/avatar";
import type { LocalMediaRef } from "@/types/timeline";
import type { StageTheme } from "@/types/theme";
import { PrivateAvatarNotice } from "@/components/avatars/PrivateAvatarNotice";
import { usesPrivateAvatar } from "@/lib/avatars/privateAvatars";
import { useBusyWork } from "@/components/project/busyWork";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { sceneStarts } from "@/lib/timeline";
import { DEFAULT_EXPORT_PRESET_ID, EXPORT_PRESETS, GIF_MAX_SECONDS, exportPreset } from "@/lib/export/presets";
import { actingClip } from "@/lib/cinema/timeline";
import { exportSourceFor, trimSource } from "@/lib/export/source";
import { loadStageAssets } from "@/lib/export/assets";
import type { PresenterPerformer } from "@/lib/export/frame";
import type { ExportSource } from "@/lib/export/source";
import { loadActor, loadPerformer } from "@/lib/avatars/loadPerformer";
import { cartoonActs, presenterActs } from "@/lib/skits/scene";
import { rigSourceFor } from "@/lib/avatars/rigStore";
import { lightingFor, lightingKey } from "@/lib/avatars/rigLighting";
import { getMediaStore } from "@/lib/media/localStore";
import { backgroundItem, withTone } from "@/lib/stage/componentTemplates";
import { resolveStageLayout } from "@/lib/stage/layout";
import { ExportCancelled, downloadBlob, renderExport, supportsVideoEncoding } from "@/lib/export/encode";
import { ALL_TREATMENTS, planBatch, runBatch, type BatchSplit, type JobStatus, type Treatment } from "@/lib/export/batch";
import type { StageAssets } from "@/lib/export/frame";

interface Props {
  preset: BlueprintPreset;
  primaryAvatar: AvatarProfile;
  secondaryAvatar: AvatarProfile;
  stageTheme: StageTheme;
  /** The studio's current preview choices, used as the single export's treatment. */
  previewTheme: "light" | "dark";
  previewPresenter: "primary" | "secondary";
  reducedMotion: boolean;
  canExport: boolean;
  /** Takes a private avatar off the stage from here; missing when the preset cannot be changed. */
  onChangePreset?: (preset: BlueprintPreset) => void;
  /** Looks up a file of the timeline; missing means this device's media store. */
  resolveMedia?: (ref: LocalMediaRef) => Promise<Blob | null>;
}

const treatmentLabel = (t: Treatment) => `${t.theme === "dark" ? "Dark" : "Light"} · ${t.presenter === "primary" ? "Primary" : "AI avatar"}`;

/**
 * The Video export panel: renders the lesson (its timeline, or its script segments) to MP4,
 * WebM, GIF or a PNG thumbnail on this device, one file or a batch. Nothing is uploaded.
 */
export function VideoExportPanel({
  preset,
  primaryAvatar,
  secondaryAvatar,
  stageTheme,
  previewTheme,
  previewPresenter,
  reducedMotion,
  canExport,
  onChangePreset,
  resolveMedia,
}: Props) {
  const studio = useStudioScene();
  const [presetId, setPresetId] = useState(DEFAULT_EXPORT_PRESET_ID);
  /** A short clip from the playhead instead of the whole video, in seconds. */
  const [clipSec, setClipSec] = useState<number | null>(null);
  const [batchMode, setBatchMode] = useState(false);
  const [batchPresets, setBatchPresets] = useState<string[]>([DEFAULT_EXPORT_PRESET_ID]);
  const [treatments, setTreatments] = useState<Treatment[]>([{ theme: previewTheme, presenter: previewPresenter }]);
  const [split, setSplit] = useState<BatchSplit>("lesson");
  const [statuses, setStatuses] = useState<JobStatus[]>([]);
  const [busy, setBusy] = useState(false);
  useBusyWork(busy ? "The video export" : null);
  const [message, setMessage] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  // The lesson as the timeline panel has it now (unsaved edits included).
  const lesson = useMemo(() => (studio.lesson ? { ...studio.lesson, video: studio.video } : null), [studio.lesson, studio.video]);
  const source = useMemo(() => {
    try {
      return exportSourceFor(lesson);
    } catch {
      return exportSourceFor(null);
    }
  }, [lesson]);
  /** Playhead in lesson time, for thumbnails and GIF loops. */
  const playheadSec = useMemo(() => {
    if (!studio.scene) return studio.timeMs / 1000;
    const i = studio.video.scenes.findIndex((s) => s.id === studio.scene!.id);
    return ((i >= 0 ? sceneStarts(studio.video)[i] : 0) + studio.timeMs) / 1000;
  }, [studio.scene, studio.timeMs, studio.video]);

  const webcodecs = supportsVideoEncoding();
  const single = exportPreset(presetId);
  const isVideo = single.format === "mp4" || single.format === "webm";
  /** Where the short clip starts: at the playhead, or earlier when the video ends first. */
  const clipHere = clipSec === null || batchMode || !isVideo ? null : Math.max(0, Math.min(playheadSec, source.durationSec - clipSec));
  const assetCache = useRef(new Map<string, Promise<StageAssets>>());
  /** In a batch, the light and dark treatments turn the stage's light or dark parts too. */
  const presetFor = (t: Treatment) => (batchMode ? withTone(preset, t.theme) : preset);
  const assetsKey = (t: Treatment) => {
    const avatar = t.presenter === "primary" ? primaryAvatar : secondaryAvatar;
    return `${preset.id}|${preset.version}|${avatar.id}|${t.theme}|${stageTheme.id}|${backgroundItem(preset)?.id ?? resolveStageLayout(presetFor(t)).components?.background ?? ""}`;
  };
  const assetsFor = (t: Treatment) => {
    const avatar = t.presenter === "primary" ? primaryAvatar : secondaryAvatar;
    const key = assetsKey(t);
    if (!assetCache.current.has(key)) assetCache.current.set(key, loadStageAssets(presetFor(t), avatar, t.theme, stageTheme));
    return assetCache.current.get(key)!;
  };

  /** The timeline's animation scripts on the job's presenter, with its rigged model when this device has one. */
  const performerCache = useRef(new Map<string, Promise<PresenterPerformer | null>>());
  const performerKey = (t: Treatment, src: ExportSource) => {
    const avatar = t.presenter === "primary" ? primaryAvatar : secondaryAvatar;
    const rig = rigSourceFor(avatar, getMediaStore);
    return `${avatar.id}|${rig?.key ?? ""}|${lightingKey(lightingFor(avatar.id))}|${[...new Set((src.performances ?? []).map((p) => p.media.mediaId))].sort().join(",")}|${!!src.cinema && (src.cinema.video.scenes.some(actingClip) || presenterActs(src.cinema.video))}`;
  };
  const performerFor = (t: Treatment, src: ExportSource): Promise<PresenterPerformer | null> => {
    const avatar = t.presenter === "primary" ? primaryAvatar : secondaryAvatar;
    const key = performerKey(t, src);
    if (!performerCache.current.has(key)) performerCache.current.set(key, loadPerformer(src, avatar, async () => (await assetsFor(t)).presenter, resolveMedia));
    return performerCache.current.get(key)!;
  };

  /** The presenter's Cartoon version, when an acted scene gives it a part. */
  const actorCache = useRef(new Map<string, ReturnType<typeof loadActor>>());
  const actorKey = (t: Treatment, src: ExportSource) => {
    const onStage = t.presenter === "primary" ? primaryAvatar : secondaryAvatar;
    return `${secondaryAvatar.id}|${secondaryAvatar.updatedAt}|${onStage.id}|${rigSourceFor(secondaryAvatar, getMediaStore)?.key ?? ""}|${lightingKey(lightingFor(secondaryAvatar.id))}|${(src.performances ?? []).map((p) => p.media.mediaId).join(",")}|${!!src.cinema && cartoonActs(src.cinema.video)}`;
  };
  const actorFor = (t: Treatment, src: ExportSource): ReturnType<typeof loadActor> => {
    const onStage = t.presenter === "primary" ? primaryAvatar : secondaryAvatar;
    const key = actorKey(t, src);
    if (!actorCache.current.has(key)) actorCache.current.set(key, loadActor(src, secondaryAvatar, onStage, resolveMedia));
    return actorCache.current.get(key)!;
  };

  const start = async () => {
    if (busy) return;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setMessage(null);
    const jobs = planBatch({
      preset,
      lesson,
      exportPresetIds: batchMode ? batchPresets : [presetId],
      treatments: batchMode ? treatments : [{ theme: previewTheme, presenter: previewPresenter }],
      split: batchMode ? split : "lesson",
    }).map((job) =>
      clipHere === null ? job : { ...job, source: trimSource(job.source, clipHere, clipHere + clipSec!), filename: job.filename.replace(/(\.\w+)$/, "-clip$1") }
    );
    let ready = 0;
    try {
      const result = await runBatch(
        jobs,
        async (job, onProgress, signal) =>
          renderExport(
            {
              preset: presetFor(job.treatment),
              source: job.source,
              exportPreset: job.exportPreset,
              frame: { theme: job.treatment.theme, presenter: job.treatment.presenter, reducedMotion },
              assets: { ...(await assetsFor(job.treatment)), performer: await performerFor(job.treatment, job.source), actor: await actorFor(job.treatment, job.source) },
              atSec: job.exportPreset.format === "png" || job.exportPreset.format === "gif" ? Math.min(playheadSec, job.source.durationSec) : 0,
              resolveMedia,
              assetsKey: [assetsKey(job.treatment), primaryAvatar.updatedAt, performerKey(job.treatment, job.source), actorKey(job.treatment, job.source), JSON.stringify([primaryAvatar, secondaryAvatar].map((a) => a.persona ?? null))].join("|"),
            },
            {
              signal,
              onProgress: (p) => {
                if (p.reused && p.frame === p.reused) ready += p.reused / p.frames;
                onProgress(p.frame / p.frames);
              },
            }
          ),
        { signal: controller.signal, onStatus: setStatuses, onFile: (job, blob) => downloadBlob(blob, job.filename) }
      );
      const done = result.filter((s) => s.state === "done").length;
      const failed = result.filter((s) => s.state === "failed");
      setMessage(
        failed.length
          ? `${done} of ${result.length} exported. ${failed.length} failed: ${failed[0].error}`
          : result.some((s) => s.state === "cancelled")
            ? `Cancelled after ${done} of ${result.length}.`
            : `Exported ${done} file${done === 1 ? "" : "s"}.${ready ? ` ${Math.round((ready / done) * 100)}% of the picture was ready from an earlier export.` : ""}`
      );
    } catch (err) {
      setMessage(err instanceof ExportCancelled ? "Cancelled." : err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  const toggle = <T,>(list: T[], item: T, eq: (a: T, b: T) => boolean) =>
    list.some((x) => eq(x, item)) ? list.filter((x) => !eq(x, item)) : [...list, item];
  const sameTreatment = (a: Treatment, b: Treatment) => a.theme === b.theme && a.presenter === b.presenter;
  const jobCount = batchMode
    ? planBatch({ preset, lesson, exportPresetIds: batchPresets, treatments, split }).length
    : 1;
  const running = statuses.find((s) => s.state === "running");
  const doneCount = statuses.filter((s) => s.state === "done").length;
  const needsWebCodecs = (batchMode ? batchPresets.map(exportPreset) : [single]).some((p) => p.format === "mp4" || p.format === "webm");

  return (
    <div className="space-y-3 text-xs">
      <PrivateAvatarNotice preset={preset} onChangePreset={onChangePreset} />
      <p className="text-ink-muted">
        <strong className="text-ink">{source.title}</strong> · {source.durationSec.toFixed(1)} s ·{" "}
        {lesson?.video?.scenes.length ? `${lesson.video.scenes.length} scene timeline` : lesson ? "script segments" : "stage sample"}. Rendered on
        this device; nothing is uploaded. Badge on every frame: <span dir="rtl">{source.badgeAr}</span>.
      </p>

      <div className="flex gap-1" role="tablist" aria-label="Export mode">
        {[false, true].map((b) => (
          <button
            key={String(b)}
            type="button"
            role="tab"
            aria-selected={batchMode === b}
            onClick={() => setBatchMode(b)}
            className={`flex-1 rounded-md border px-2 py-1.5 font-semibold ${batchMode === b ? "border-accent bg-raised text-ink" : "border-edge text-ink-muted"}`}
          >
            {b ? "Batch" : "One file"}
          </button>
        ))}
      </div>

      {!batchMode ? (
        <div className="space-y-2">
          <label className="block">
            <span className="mb-1 block font-medium text-ink-muted">Preset</span>
            <select value={presetId} onChange={(e) => setPresetId(e.target.value)} className="w-full rounded-md border border-edge bg-ground px-2 py-1.5 text-ink">
              {EXPORT_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-ink-muted">
              {single.note}. Treatment: {treatmentLabel({ theme: previewTheme, presenter: previewPresenter })} (the stage preview&apos;s).
              {single.format === "png" && ` Frame at ${playheadSec.toFixed(2)} s.`}
              {single.format === "gif" && ` Loop of up to ${GIF_MAX_SECONDS} s from ${playheadSec.toFixed(2)} s.`}
            </span>
          </label>
          {isVideo ? (
            <div className="flex flex-wrap items-center gap-2 text-ink">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={clipSec !== null} onChange={(e) => setClipSec(e.target.checked ? 10 : null)} />
                Only a short clip from the playhead
              </label>
              {clipSec !== null ? (
                <label className="flex items-center gap-1 text-ink-muted">
                  <input
                    type="number"
                    aria-label="Clip length in seconds"
                    min={1}
                    max={120}
                    value={clipSec}
                    onChange={(e) => setClipSec(Math.min(120, Math.max(1, Number(e.target.value) || 1)))}
                    className="w-16 rounded border border-edge bg-ground px-1.5 py-1 text-ink"
                  />
                  s
                </label>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2">
          <fieldset>
            <legend className="mb-1 font-medium text-ink-muted">Presets</legend>
            {EXPORT_PRESETS.map((p) => (
              <label key={p.id} className="flex items-center gap-2 py-0.5">
                <input type="checkbox" checked={batchPresets.includes(p.id)} onChange={() => setBatchPresets((l) => toggle(l, p.id, (a, b) => a === b))} />
                {p.label}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend className="mb-1 font-medium text-ink-muted">Treatments</legend>
            <div className="grid grid-cols-2 gap-x-2">
              {ALL_TREATMENTS.map((t) => (
                <label key={treatmentLabel(t)} className="flex items-center gap-2 py-0.5">
                  <input type="checkbox" checked={treatments.some((x) => sameTreatment(x, t))} onChange={() => setTreatments((l) => toggle(l, t, sameTreatment))} />
                  {treatmentLabel(t)}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={split === "parts"} onChange={(e) => setSplit(e.target.checked ? "parts" : "lesson")} disabled={!lesson} />
            One file per {lesson?.video?.scenes.length ? "scene" : "concept"}
          </label>
        </div>
      )}

      {needsWebCodecs && !webcodecs && (
        <p className="rounded-md border border-edge bg-raised p-2 text-ink">
          This browser has no video encoder (WebCodecs). Use Chrome, Edge, Safari 17+ or the Mac app; GIF and PNG still work here.
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={!canExport || busy || jobCount === 0 || usesPrivateAvatar(preset)}
          onClick={() => void start()}
          className="flex flex-1 items-center justify-center gap-2 rounded-md bg-accent px-3 py-2 font-semibold text-accent-ink disabled:opacity-40"
        >
          {batchMode ? <Layers className="h-4 w-4" /> : single.format === "png" ? <ImageIcon className="h-4 w-4" /> : <Film className="h-4 w-4" />}
          {batchMode ? `Export ${jobCount} file${jobCount === 1 ? "" : "s"}` : single.format === "png" ? "Save thumbnail" : "Export"}
        </button>
        {busy && (
          <button
            type="button"
            onClick={() => abort.current?.abort()}
            className="flex items-center gap-1 rounded-md border border-edge bg-raised px-3 py-2 font-semibold text-ink"
            aria-label="Cancel export"
          >
            <Square className="h-3.5 w-3.5" /> Cancel
          </button>
        )}
      </div>

      {busy && (
        <div aria-live="polite">
          <div className="h-1.5 w-full overflow-hidden rounded bg-raised">
            <div className="h-full bg-accent transition-[width]" style={{ width: `${(((doneCount + (running?.progress ?? 0)) / Math.max(1, statuses.length)) * 100).toFixed(1)}%` }} />
          </div>
          <p className="mt-1 text-ink-muted">
            File {Math.min(statuses.length, doneCount + 1)} of {statuses.length}
            {running ? ` · ${Math.round(running.progress * 100)}%` : ""}
          </p>
        </div>
      )}
      {message && (
        <p className="flex items-start justify-between gap-2 rounded-md border border-edge p-2 text-ink" role="status">
          {message}
          <button type="button" onClick={() => setMessage(null)} aria-label="Dismiss">
            <X className="h-3.5 w-3.5" />
          </button>
        </p>
      )}
    </div>
  );
}
