"use client";

/**
 * Captions, transcript and translation for the current scene. Caption tracks live on the
 * scene's timeline (track kind "caption"), so every edit here goes through `editScene` and
 * can be undone. Whisper, translation and the title and chapters draft run on this device
 * (`localAi.ts`), with no network; everything they make is `مولّد بالذكاء الاصطناعي` until an
 * owner or reviewer approves it.
 */
import React, { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Download, Languages, Merge, Mic, Scissors, Sparkles, Trash2, Upload, Wand2 } from "lucide-react";
import type { StudioUser } from "@/types/auth";
import type { CaptionTrack, TranscriptSummary } from "@/types/captions";
import type { Scene } from "@/types/timeline";
import { useBusyWork } from "@/components/project/busyWork";
import { openCaptionTakes } from "@/components/recording/captionTakesStore";
import { recordingController } from "@/components/recording/recordingController";
import "@/lib/recording/captionTakes";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { createScene, newId } from "@/lib/timeline";
import { exportCaptions, parseCaptions, type CaptionFileFormat } from "@/lib/captions/format";
import { parseWordTranscript } from "@/lib/cinema/subtitles";
import { activeWordIndex, cueAt, cuesFromWords, DEFAULT_CUE_RULES, markFillers } from "@/lib/captions/words";
import { deleteCue, deleteWords, fillerWordIds, insertCue, mergeWithNext, setCueText, setCueTiming, splitCue } from "@/lib/captions/edit";
import {
  applyTrackGovernance,
  applyTranslation,
  newCaptionTrack,
  parseSummary,
  transcriptText,
  translationLines,
} from "@/lib/captions/track";
import { applyCutsToScene, captionTracks, newCaptionTrackId, writeCaptionTrack } from "@/lib/captions/timeline";
import { summarizeLocally, transcribeLocally, translateLocally, type Progress } from "@/lib/captions/localAi";
import { LOCAL_MODELS } from "@/lib/captions/localModels";
import { canApproveHuman } from "@/lib/governance";

export const TRANSLATION_TARGETS: { code: string; label: string }[] = [
  { code: "en", label: "English" },
  { code: "ar", label: "العربية" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
  { code: "es", label: "Español" },
  { code: "tr", label: "Türkçe" },
  { code: "ur", label: "اردو" },
];

interface Props {
  user: StudioUser;
  /** The preset's `maxCharsPerCaptionLine`. */
  maxCharsPerLine: number;
}

type Mode = "cues" | "transcript";

function fmt(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(2).padStart(5, "0");
  return `${m}:${s}`;
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CaptionsPanel({ user, maxCharsPerLine }: Props) {
  const { lesson, video, scene, timeMs, setTimeMs, editScene, setVideo, canEdit } = useStudioScene();
  const tracks = useMemo(() => (scene ? captionTracks(scene) : []), [scene]);
  const [trackId, setTrackId] = useState<string | null>(null);
  const track = tracks.find((t) => t.id === trackId) ?? tracks[0] ?? null;
  const [mode, setMode] = useState<Mode>("cues");
  const [selectedWords, setSelectedWords] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  useBusyWork(busy ? "Work on the captions" : null);
  const [message, setMessage] = useState<string | null>(null);
  const [target, setTarget] = useState("en");
  const [summary, setSummary] = useState<TranscriptSummary | null>(null);
  const whisperModels = LOCAL_MODELS.filter((m) => m.task === "transcribe");
  const [whisperRepo, setWhisperRepo] = useState(whisperModels[0].repo);
  const importRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);
  const timeSec = timeMs / 1000;
  const { takes } = useSyncExternalStore(recordingController.subscribe, recordingController.getSnapshot, recordingController.getServerSnapshot);
  const takeCount = useMemo(() => {
    const count = new Map<string, number>();
    for (const t of takes) if (t.caption) count.set(t.caption.id, (count.get(t.caption.id) ?? 0) + 1);
    return count;
  }, [takes]);
  /** Captions said by a recording. */
  const recorded = useMemo(() => new Set((scene?.tracks ?? []).flatMap((t) => t.clips.flatMap((c) => c.captionTake?.captionId ?? []))), [scene]);
  const approver = canApproveHuman(user);
  const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-ink hover:border-accent disabled:opacity-40";

  /** Saves a changed track through governance, as one undoable scene edit. */
  const saveTrack = (next: CaptionTrack, extra?: (s: Scene) => Scene) => {
    const prev = tracks.find((t) => t.id === next.id) ?? null;
    const { track: governed, notice } = applyTrackGovernance(prev, next, user);
    if (scene) editScene((s) => writeCaptionTrack(extra ? extra(s) : s, governed));
    else setVideo({ ...video, scenes: [writeCaptionTrack(createScene({ title: "Scene 1", presetId: lesson?.presetId }), governed)] });
    setTrackId(governed.id);
    if (notice) setMessage(notice);
  };

  const progress: Progress = (msg, fraction) =>
    setBusy(fraction === undefined ? msg : `${msg} ${Math.round(fraction * 100)}%`);

  const run = async (label: string, job: () => Promise<void>) => {
    setBusy(label);
    setMessage(null);
    try {
      await job();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const rules = { ...DEFAULT_CUE_RULES, maxCharsPerLine };
  /** The script of the scene's concept, or of the lesson's first video concept. */
  const concepts = lesson?.concepts ?? [];
  const scriptSegments =
    (concepts.find((c) => c.id === scene?.conceptId && c.videoMeta) ?? concepts.find((c) => c.videoMeta))?.videoMeta
      ?.scriptSegments ?? [];

  const addFromScript = () => {
    const segments = scriptSegments;
    if (segments.length === 0) {
      setMessage("This lesson has no script segments yet.");
      return;
    }
    saveTrack(
      newCaptionTrack({
        id: newCaptionTrackId(),
        language: "ar-EG",
        label: "العربية (script)",
        origin: "manual",
        cues: segments.map((s) => ({ id: newId("cue"), startSec: s.startSec, endSec: s.endSec, text: s.spokenText })),
      })
    );
  };

  const importFile = (file: File) =>
    run("Importing", async () => {
      const text = await file.text();
      // A word-level transcript (Whisper and most speech services write one) keeps its word times.
      const read = /\.json$/i.test(file.name) ? parseWordTranscript(text, newId("cue")) : { words: [], ...parseCaptions(text, newId("cue")) };
      const { skipped } = read;
      const cues = read.cues.length ? read.cues : cuesFromWords(read.words, rules, newId("cue"));
      if (cues.length === 0) throw new Error("No captions found in that file.");
      const english = /\.en\.|[-_]en\./i.test(file.name);
        saveTrack(
        newCaptionTrack({
          id: newCaptionTrackId(),
          language: english ? "en" : "ar-EG",
          label: file.name,
          origin: "import",
          cues,
        })
      );
      setMessage(`Imported ${cues.length} captions${skipped ? `, skipped ${skipped} unreadable blocks` : ""}.`);
    });

  const transcribeFile = (file: File) =>
    run("Transcribing with Whisper", async () => {
      const words = markFillers(await transcribeLocally(file, { language: "ar-EG", onProgress: progress, model: whisperModels.find((m) => m.repo === whisperRepo) }));
      if (words.length === 0) throw new Error("Whisper heard no speech in that file.");
        saveTrack(
        newCaptionTrack({
          id: newCaptionTrackId(),
          language: "ar-EG",
          label: "العربية (Whisper)",
          origin: "whisper",
          cues: cuesFromWords(words, rules, newId("cue")),
        })
      );
      setMessage(`Whisper heard ${words.length} words. Review them before approving.`);
    });

  const translateTrack = () =>
    track &&
    run("Translating", async () => {
      const label = TRANSLATION_TARGETS.find((t) => t.code === targetCode)?.label ?? targetCode;
      const answer = await translateLocally(translationLines(track), track.language, targetCode, progress);
      const { track: translated, missing } = applyTranslation(track, targetCode, label, answer);
      saveTrack({ ...translated, id: newCaptionTrackId() });
      setMessage(
        missing.length ? `${missing.length} lines came back empty and keep the original text.` : `Translated to ${label}.`
      );
    });

  const draftSummary = () =>
    track &&
    run("Drafting title and chapters", async () => {
      const duration = (scene?.durationMs ?? 0) / 1000;
      const parsed = parseSummary(await summarizeLocally(transcriptText(track), track.language.split("-")[0], progress), duration);
      if (!parsed) throw new Error("The draft came back without a title. Try again.");
      setSummary(parsed);
    });

  const addChapters = () => {
    if (!summary) return;
    editScene((s) => ({
      ...s,
      markers: [
        ...s.markers.filter((m) => m.kind !== "chapter"),
        ...summary.chapters.map((c) => ({
          id: newId("marker"),
          timeMs: Math.round(c.startSec * 1000),
          label: c.title,
          kind: "chapter" as const,
          payload: { title: c.title },
        })),
      ].sort((a, b) => a.timeMs - b.timeMs),
    }));
    setMessage(`Added ${summary.chapters.length} chapter markers.`);
  };

  const cutWords = (ids: Set<string>) => {
    if (!track || ids.size === 0) return;
    const { track: edited, cuts } = deleteWords(track, ids);
    saveTrack(edited, (s) => applyCutsToScene(s, cuts));
    setSelectedWords(new Set());
    const cutSec = cuts.reduce((sum, c) => sum + c.endSec - c.startSec, 0);
    setMessage(`Cut ${ids.size} words (${cutSec.toFixed(2)} s) from every track.`);
  };

  const toggleWord = (id: string) =>
    setSelectedWords((sel) => {
      const next = new Set(sel);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const active = track ? cueAt(track.cues, timeSec) : undefined;
  const targets = TRANSLATION_TARGETS.filter((t) => t.code !== track?.language.split("-")[0]);
  const targetCode = targets.some((t) => t.code === target) ? target : (targets[0]?.code ?? "en");
  const hasWords = !!track?.cues.some((c) => c.words?.length);
  const readOnly = !canEdit;

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <select
          aria-label="Caption track"
          className="min-w-0 flex-1 rounded border border-edge bg-ground px-2 py-1 text-ink"
          value={track?.id ?? ""}
          onChange={(e) => setTrackId(e.target.value)}
          disabled={tracks.length === 0}
        >
          {tracks.length === 0 ? <option value="">No caption tracks</option> : null}
          {tracks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label} · {t.language}
            </option>
          ))}
        </select>
        {track ? (
          <span
            className={`rounded px-1.5 py-0.5 font-medium ${
              track.contentSource === "human-supervised" ? "bg-ok/15 text-ok" : "bg-accent/15 text-accent"
            }`}
            dir="rtl"
          >
            {track.contentSource === "human-supervised" ? "بإشراف مصطفى" : "مولّد بالذكاء الاصطناعي"}
          </span>
        ) : null}
      </div>

      {!readOnly ? (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={btn} onClick={addFromScript}>
            <Wand2 className="h-3.5 w-3.5" /> From script
          </button>
          <button type="button" className={btn} onClick={() => importRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" /> Import VTT / SRT / JSON
          </button>
          <button
            type="button"
            className={btn}
            disabled={!!busy}
            title="Transcribe an audio or video file with Whisper on this device"
            onClick={() => audioRef.current?.click()}
          >
            <Sparkles className="h-3.5 w-3.5" /> Transcribe audio
          </button>
          <select
            aria-label="Whisper model"
            className="rounded border border-edge bg-ground px-1 py-0.5 text-ink"
            value={whisperRepo}
            onChange={(e) => setWhisperRepo(e.target.value)}
          >
            {whisperModels.map((m) => (
              <option key={m.repo} value={m.repo}>
                {m.label}
              </option>
            ))}
          </select>
          <input
            ref={importRef}
            type="file"
            accept=".vtt,.srt,.json,text/vtt,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
              e.target.value = "";
            }}
          />
          <input
            ref={audioRef}
            type="file"
            accept="audio/*,video/mp4"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void transcribeFile(f);
              e.target.value = "";
            }}
          />
        </div>
      ) : null}

      {busy ? <p role="status" className="text-ink-muted">{busy}…</p> : null}
      {message ? <p role="status" className="text-accent">{message}</p> : null}

      {track ? (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <div role="tablist" className="flex rounded border border-edge">
              {(["cues", "transcript"] as Mode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  className={`px-2 py-1 ${mode === m ? "bg-accent text-accent-ink" : "text-ink"}`}
                  onClick={() => setMode(m)}
                >
                  {m === "cues" ? "Captions" : "Transcript"}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1 text-ink-muted" title={hasWords ? "" : "Needs word timings from Whisper"}>
              <input
                type="checkbox"
                checked={track.style.highlightWords && hasWords}
                disabled={readOnly || !hasWords}
                onChange={(e) => saveTrack({ ...track, style: { ...track.style, highlightWords: e.target.checked } })}
              />
              Word highlight
            </label>
          </div>

          {mode === "cues" ? (
            <ol className="max-h-80 divide-y divide-line overflow-auto rounded-lg border border-line bg-ground" aria-label="Captions">
              {track.cues.map((c, i) => {
                const isActive = active?.id === c.id;
                const lit = isActive && track.style.highlightWords ? activeWordIndex(c, timeSec) : -1;
                return (
                  <li key={c.id} className={`space-y-1 p-2 ${isActive ? "bg-raised" : ""}`}>
                    <div className="flex items-center gap-1 font-mono text-[11px] text-ink-muted">
                      <button type="button" className="hover:text-accent" onClick={() => setTimeMs(Math.round(c.startSec * 1000))} title="Go to this caption">
                        {i + 1}
                      </button>
                      <input
                        aria-label="Start (seconds)"
                        type="number"
                        step={0.05}
                        min={0}
                        className="w-16 rounded border border-edge bg-surface px-1"
                        defaultValue={c.startSec}
                        key={`s${c.id}${c.startSec}`}
                        disabled={readOnly}
                        onBlur={(e) => saveTrack(setCueTiming(track, c.id, Number(e.target.value), c.endSec))}
                      />
                      →
                      <input
                        aria-label="End (seconds)"
                        type="number"
                        step={0.05}
                        min={0}
                        className="w-16 rounded border border-edge bg-surface px-1"
                        defaultValue={c.endSec}
                        key={`e${c.id}${c.endSec}`}
                        disabled={readOnly}
                        onBlur={(e) => saveTrack(setCueTiming(track, c.id, c.startSec, Number(e.target.value)))}
                      />
                      <span className="flex-1" />
                      {!readOnly ? (
                        <>
                          <button
                            type="button"
                            aria-label={`Takes of caption ${i + 1}`}
                            title="Record this caption several times, compare the takes, and use one or the best part of each"
                            className="flex items-center gap-0.5 p-0.5 hover:text-accent"
                            onClick={() => openCaptionTakes(c.id)}
                          >
                            <Mic className={`h-3.5 w-3.5 ${recorded.has(c.id) ? "text-ok" : ""}`} />
                            {takeCount.get(c.id) ?? ""}
                          </button>
                          <button type="button" aria-label="Split at playhead" title="Split at the playhead" className="p-0.5 hover:text-accent" disabled={!isActive} onClick={() => saveTrack(splitCue(track, c.id, timeSec))}>
                            <Scissors className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" aria-label="Merge with next" title="Merge with the next caption" className="p-0.5 hover:text-accent" onClick={() => saveTrack(mergeWithNext(track, c.id))}>
                            <Merge className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" aria-label="Delete caption" title="Delete this caption (keeps the video)" className="p-0.5 hover:text-accent" onClick={() => saveTrack(deleteCue(track, c.id))}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : null}
                    </div>
                    {lit >= 0 && c.words ? (
                      <p dir={track.direction} className="text-sm text-ink">
                        {c.words.map((w, wi) => (
                          <span key={w.id} className={wi === lit ? "text-accent" : undefined}>
                            {w.text}{" "}
                          </span>
                        ))}
                      </p>
                    ) : (
                      <textarea
                        aria-label={`Caption ${i + 1}`}
                        dir={track.direction}
                        rows={2}
                        className="w-full resize-y rounded border border-edge bg-surface px-1.5 py-1 text-sm text-ink"
                        defaultValue={c.text}
                        key={`t${c.id}${c.text}`}
                        disabled={readOnly}
                        onBlur={(e) => e.target.value.trim() !== c.text && saveTrack(setCueText(track, c.id, e.target.value))}
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="space-y-2">
              {hasWords ? (
                <>
                  <p className="text-ink-muted">
                    Click words to select them, then cut: the same time leaves the video, audio and every other track.
                    Fillers are underlined.
                  </p>
                  <p dir={track.direction} className="max-h-72 overflow-auto rounded-lg border border-line bg-ground p-2 text-sm leading-7 text-ink">
                    {track.cues.flatMap((c) =>
                      (c.words ?? []).map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          disabled={readOnly}
                          onClick={() => toggleWord(w.id)}
                          onDoubleClick={() => setTimeMs(Math.round(w.startSec * 1000))}
                          className={`mx-0.5 rounded px-0.5 ${selectedWords.has(w.id) ? "bg-accent text-accent-ink line-through" : ""} ${
                            w.filler ? "underline decoration-accent decoration-dotted" : ""
                          } ${timeSec >= w.startSec && timeSec < w.endSec ? "text-accent" : ""}`}
                        >
                          {w.text}
                        </button>
                      ))
                    )}
                  </p>
                  {!readOnly ? (
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" className={btn} disabled={selectedWords.size === 0} onClick={() => cutWords(selectedWords)}>
                        <Scissors className="h-3.5 w-3.5" /> Cut {selectedWords.size || ""} selected
                      </button>
                      <button type="button" className={btn} onClick={() => saveTrack({ ...track, cues: track.cues.map((c) => ({ ...c, words: c.words && markFillers(c.words) })) })}>
                        Find fillers
                      </button>
                      <button type="button" className={btn} disabled={fillerWordIds(track).size === 0} onClick={() => cutWords(fillerWordIds(track))}>
                        Remove {fillerWordIds(track).size} fillers
                      </button>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="text-ink-muted">Text-based editing needs word timings: transcribe the audio with Whisper.</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {!readOnly ? (
              <button type="button" className={btn} onClick={() => saveTrack(insertCue(track, timeSec, "…"))}>
                + Caption at playhead
              </button>
            ) : null}
            {(["vtt", "srt"] as CaptionFileFormat[]).map((f) => (
              <button
                key={f}
                type="button"
                className={btn}
                onClick={() =>
                  download(`captions.${track.language.split("-")[0]}.${f}`, exportCaptions(track.cues, f, maxCharsPerLine), f === "vtt" ? "text/vtt" : "application/x-subrip")
                }
              >
                <Download className="h-3.5 w-3.5" /> {f.toUpperCase()}
              </button>
            ))}
          </div>

          {!readOnly ? (
            <div className="space-y-1.5 rounded-lg border border-line p-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Languages className="h-3.5 w-3.5 text-accent" />
                <select aria-label="Translate to" className="rounded border border-edge bg-ground px-1 py-0.5 text-ink" value={targetCode} onChange={(e) => setTarget(e.target.value)}>
                  {targets.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <button type="button" className={btn} disabled={!!busy} onClick={() => void translateTrack()}>
                  Translate
                </button>
                <button type="button" className={btn} disabled={!!busy} onClick={() => void draftSummary()}>
                  <Sparkles className="h-3.5 w-3.5" /> Title & chapters
                </button>
              </div>
              <p className="text-ink-muted">Runs on this device with no network. The models load once from the app&apos;s model folder.</p>
              {summary ? (
                <div className="space-y-1" dir={track.direction}>
                  <p className="font-medium text-ink">{summary.title}</p>
                  <p className="text-ink-muted">{summary.description}</p>
                  <ul className="font-mono text-[11px]">
                    {summary.chapters.map((c) => (
                      <li key={c.startSec}>
                        {fmt(c.startSec)} {c.title}
                      </li>
                    ))}
                  </ul>
                  <p className="text-accent" dir="rtl">مولّد بالذكاء الاصطناعي</p>
                  {summary.chapters.length ? (
                    <button type="button" className={btn} onClick={addChapters}>
                      Add as chapter markers
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {approver && !readOnly ? (
            <div className="flex items-center gap-2">
              {track.contentSource === "human-supervised" ? (
                <span className="text-ink-muted">
                  Approved by {track.reviewerSignoff?.reviewerName ?? "a reviewer"}.
                </span>
              ) : (
                <button type="button" className={btn} onClick={() => saveTrack({ ...track, contentSource: "human-supervised" })}>
                  Approve captions
                </button>
              )}
            </div>
          ) : null}
        </>
      ) : (
        <p className="text-ink-muted">
          Make captions from the lesson script, import a VTT or SRT file, or transcribe the narration with Whisper.
        </p>
      )}
    </div>
  );
}
