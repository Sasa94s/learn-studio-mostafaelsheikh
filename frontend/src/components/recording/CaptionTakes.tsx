"use client";

/**
 * The takes of one caption: record it as many times as wanted, by voice or on camera, hear the takes
 * against each other word for word, then use one of them or the best parts of several. The words are the
 * columns and the takes are the rows, so the same words of every take sit under each other.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Bot, Camera, Check, ChevronLeft, ChevronRight, Circle, Grid2x2, Mic, Minus, Pause, Play, Plus, Scissors, Square, Trash2, X } from "lucide-react";
import { useBusyWork } from "@/components/project/busyWork";
import { captionBlocked, captionWords, chosenParts, findCaption, placeCaptionTake, removeCaptionTake, takesOfCaption, type TakePart } from "@/lib/recording/captionTakes";
import { naturalParts, samePlace, type HeardTake } from "@/lib/recording/lineUp";
import { montageLength, montageParts, montageWords, moveCut, openMontage, partsOf, sayWith, toggleSplit, type Montage, type MontageTake } from "@/lib/recording/montage";
import type { RecordingMode } from "@/lib/recording/session";
import type { TakeRange } from "@/lib/recording/sound";
import { clipEnd } from "@/lib/timeline";
import { narrationLines } from "@/lib/voice/narration";
import { MicMeter } from "./MicMeter";
import { SourceCheck } from "./SourceCheck";
import { openCaptionTakes, useOpenCaption } from "./captionTakesStore";
import { changeRecordingSettings, optionsFor, useRecordingSettings } from "./recordingSettings";
import { TakePlayer, type PlayPart, type PlayPlace } from "./takePlayer";
import { useHeardTakes, type ReadyTake } from "./useHeardTakes";
import { formatDuration, useRecording } from "./useRecording";
import { useStudioScene } from "@/components/timeline/useStudioScene";

const button = "flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent disabled:opacity-40";
const main = "flex items-center gap-1 rounded bg-accent px-3 py-1 font-semibold text-accent-ink disabled:opacity-40";
/** One press on a join's buttons moves the cut by this. */
const NUDGE_MS = 40;
/** What is played on each side of a join to hear it. */
const JOIN_MS = 1200;

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** Opens the takes of the caption that was asked for, from anywhere in the studio. */
export function CaptionTakesHost() {
  const id = useOpenCaption();
  const { scene } = useStudioScene();
  const gone = !!id && !findCaption(scene, id);
  useEffect(() => {
    if (gone) openCaptionTakes(null);
  }, [gone]);
  return id && !gone ? <CaptionTakes key={id} captionId={id} /> : null;
}

/** What the sound is playing: a take, or the result. */
type Playing = { kind: "take"; takeId: string; toMs: number } | { kind: "result" } | { kind: "join"; index: number };

function CaptionTakes({ captionId }: { captionId: string }) {
  const rec = useRecording();
  const { controller, phase, lastTake } = rec;
  const { scene, lesson, canEdit, editScene } = useStudioScene();
  const settings = useRecordingSettings();
  const mode: RecordingMode = settings.mode === "camera" ? "camera" : "voice";
  useBusyWork("The takes of a caption");

  const { clip: caption, track } = findCaption(scene, captionId)!;
  const text = caption.payload.text;
  const words = useMemo(() => captionWords(text), [text]);
  const captions = track.clips;
  const index = captions.findIndex((c) => c.id === captionId);
  const { takes: allTakes } = rec;
  const takes = useMemo(() => takesOfCaption(allTakes, scene, caption), [allTakes, scene, caption]);
  const { ready, lined, loading } = useHeardTakes(takes, words);

  const chosen = useMemo(() => chosenParts(scene, captionId), [scene, captionId]);
  const [montage, setMontage] = useState<Montage>(() => openMontage(chosen, words.length));
  const [current, setCurrent] = useState<string | null>(null);
  const [at, setAt] = useState<PlayPlace | null>(null);
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [checking, setChecking] = useState(false);
  const [together, setTogether] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const mTakes = useMemo(() => ready.flatMap((r): MontageTake[] => (lined.has(r.take.id) ? [{ id: r.take.id, heard: r.heard, lined: lined.get(r.take.id)! }] : [])), [ready, lined]);
  const natural = useMemo(() => naturalParts(words, mTakes.map((t) => t.heard as HeardTake), mTakes.map((t) => t.lined)), [words, mTakes]);
  const parts = useMemo(() => partsOf(montage, natural, words.length), [montage, natural, words.length]);
  const result = useMemo(() => montageParts(montage, mTakes, words.length), [montage, mTakes, words.length]);
  const resultMs = montageLength(result);
  const numberOf = (id: string) => takes.findIndex((t) => t.id === id) + 1;
  const readyOf = (id: string | null) => ready.find((r) => r.take.id === id);
  const shown = readyOf(at && playing ? at.takeId : current) ?? ready[ready.length - 1];
  const placed = chosen.length > 0 && JSON.stringify(chosen) === JSON.stringify(result.map(({ takeId, words: w, range }) => ({ takeId, words: w, range })));
  const blocked = captionBlocked(scene, captionId);
  const cameraTakes = ready.filter((r) => r.video);
  const live = phase === "recording" || phase === "paused";
  const idle = phase === "idle";

  // ---- Playing

  const [player] = useState(() => new TakePlayer(() => setPlaying(null)));
  useEffect(() => () => player.close(), [player]);
  const part = (takeId: string, range: TakeRange, volume?: number): PlayPart => ({ takeId, ...range, sound: readyOf(takeId)?.sound ?? null, volume });
  const stopPlaying = () => {
    player.stop();
    setPlaying(null);
  };
  const playTake = (takeId: string, range?: TakeRange) => {
    const cuts = lined.get(takeId)?.cuts;
    if (!cuts) return;
    const r = range ?? { startMs: cuts[0], endMs: cuts[cuts.length - 1] };
    setCurrent(takeId);
    player.play([part(takeId, r)]);
    setPlaying({ kind: "take", takeId, toMs: r.endMs });
  };
  const playResult = () => {
    player.play(result.map((p) => part(p.takeId, p.range, p.volume)));
    setPlaying({ kind: "result" });
  };
  const playJoin = (i: number, from = result) => {
    const [a, b] = [from[i - 1], from[i]];
    player.play([
      part(a.takeId, { startMs: Math.max(a.range.startMs, a.range.endMs - JOIN_MS), endMs: a.range.endMs }, a.volume),
      part(b.takeId, { startMs: b.range.startMs, endMs: Math.min(b.range.endMs, b.range.startMs + JOIN_MS) }, b.volume),
    ]);
    setPlaying({ kind: "join", index: i });
  };
  /** Shows a take; while one plays it carries on in the other from the same word. */
  const switchTo = (takeId: string) => {
    const now = player.now();
    const [from, to] = [now && lined.get(now.takeId), lined.get(takeId)];
    if (playing && now && from && to) return playTake(takeId, { startMs: samePlace(now.ms, from, to), endMs: to.cuts[to.cuts.length - 1] });
    setCurrent(takeId);
  };

  const videos = useRef(new Map<string, HTMLVideoElement>());
  const loop = useRef({ playing, ready, lined, together, shown });
  loop.current = { playing, ready, lined, together, shown };
  useEffect(() => {
    let raf = 0;
    let was: PlayPlace | null = null;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const l = loop.current;
      const now = l.playing ? player.now() : null;
      if (now?.ms !== was?.ms || now?.takeId !== was?.takeId) setAt(now);
      was = now;
      for (const r of l.ready) {
        const el = videos.current.get(r.take.id);
        const own = l.lined.get(r.take.id);
        if (!el || !own) continue;
        const from = now && l.lined.get(now.takeId);
        const follows = !!now && now.takeId !== r.take.id;
        // Side by side, every picture is at the same word as the take that is heard.
        const active = !!now && (!follows || l.together);
        const ms = !now ? own.cuts[0] : !follows ? now.ms : from ? samePlace(now.ms, from, own) : own.cuts[0];
        const want = r.fileMs(ms) / 1000;
        if (!active) {
          if (!el.paused) el.pause();
          if (!l.playing && !el.seeking && Math.abs(el.currentTime - want) > 0.05) el.currentTime = want;
          continue;
        }
        if (follows && from) {
          const pace = (own.cuts[own.cuts.length - 1] - own.cuts[0]) / Math.max(1, from.cuts[from.cuts.length - 1] - from.cuts[0]);
          el.playbackRate = Math.min(2, Math.max(0.5, pace));
        } else el.playbackRate = 1;
        if (!el.seeking && Math.abs(el.currentTime - want) > (follows ? 0.35 : 0.12)) el.currentTime = want;
        if (el.paused) void el.play().catch(() => {});
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [player]);

  // ---- Recording

  // Its takes are shown here, not in the review that opens after a take.
  useEffect(() => {
    controller.setReading(true);
    return () => controller.setReading(false);
  }, [controller]);
  useEffect(() => {
    if (!lastTake) return;
    setCurrent(lastTake.id);
    controller.clearLastTake();
  }, [lastTake, controller]);

  const record = async (countdown = 3) => {
    stopPlaying();
    setChecking(false);
    controller.clearError();
    await controller.start(optionsFor({ ...settings, mode }), countdown, null, { id: captionId, text });
  };
  /** Ends this take and starts the next one, without a trip to the mouse. */
  const another = async () => {
    if (await controller.stop()) await record(2);
  };
  const live2 = useRef<HTMLVideoElement>(null);
  const camera = !idle && phase !== "saving" ? controller.stream("camera") : null;
  useEffect(() => {
    if (live2.current && live2.current.srcObject !== camera) live2.current.srcObject = camera;
  }, [camera]);

  // ---- Choosing

  const pick = (takeId: string, w: [number, number]) => setMontage((m) => sayWith(m, takeId, w, words.length));
  const nudge = (i: number, edge: "start" | "end", by: number) => {
    const p = edge === "end" ? result[i - 1] : result[i];
    const next = moveCut(montage, p, edge, by, readyOf(p.takeId)?.durationMs ?? p.range.endMs);
    setMontage(next);
    playJoin(i, montageParts(next, mTakes, words.length));
  };
  const use = () => {
    if (!scene || !result.length) return;
    const line = narrationLines(scene, lesson?.concepts ?? []).find((l) => l.written.replace(/\s+/g, " ") === text.replace(/\s+/g, " ").trim());
    const next = placeCaptionTake(scene, captionId, result, takes, {
      layout: settings.ownLayout,
      hidePresenter: settings.hidePresenter,
      words: montageWords(result, mTakes, words),
      ...(line ? { segmentId: line.segmentId } : {}),
    });
    if (next === scene) return setProblem("This could not be put in the caption's place. Check that its track is not locked.");
    setProblem(null);
    editScene(() => next);
  };
  const remove = (id: string) => {
    const used = chosen.some((p) => p.takeId === id);
    if (!window.confirm(used ? `Delete take ${numberOf(id)} from this device? The lesson uses it here, so its place will have no sound or picture.` : `Delete take ${numberOf(id)} from this device?`)) return;
    stopPlaying();
    void controller.deleteTake(id);
  };
  const go = (step: 1 | -1) => {
    const next = captions[index + step];
    if (next) openCaptionTakes(next.id);
  };
  const close = () => openCaptionTakes(null);

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName ?? "";
    if (e.metaKey || e.ctrlKey || e.altKey || ["INPUT", "SELECT", "TEXTAREA"].includes(tag)) return;
    // Nothing reaches the canvas behind.
    e.stopImmediatePropagation();
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
    const act: Record<string, () => void> = {
      Space: () => (live ? void controller.stop() : !idle ? undefined : playing ? stopPlaying() : result.length ? playResult() : undefined),
      KeyR: () => (idle && !blocked ? void record() : undefined),
      KeyN: () => (live ? void another() : undefined),
      Escape: () => (phase === "countdown" ? controller.cancel() : idle ? close() : undefined),
    };
    const run = digit ? () => idle && takes[Number(digit) - 1] && switchTo(takes[Number(digit) - 1].id) : act[e.code];
    if (!run) return;
    e.preventDefault();
    if (!e.repeat) run();
  };
  useEffect(() => {
    const fn = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", fn, true);
    return () => window.removeEventListener("keydown", fn, true);
  }, []);

  // ---- Drawing

  const slotMs = chosen.length ? null : caption.durationMs;
  const lead = mTakes[0];
  const columns = lead ? parts.map(([a, b]) => `minmax(4.5rem, ${Math.max(1, Math.round(lead.lined.cuts[b] - lead.lined.cuts[a]))}fr)`).join(" ") : "1fr";
  const saidBy = (w: number) => result.find((p) => w >= p.words[0] && w < p.words[1])?.takeId;
  const dir = track.captions?.direction ?? (caption.payload.lang === "ar" ? "rtl" : "ltr");
  const usesCamera = result.some((p) => readyOf(p.takeId)?.video);
  const mixed = usesCamera && result.some((p) => !readyOf(p.takeId)?.video);
  const starts = new Set(parts.map((p) => p[0]));

  return createPortal(
    <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Takes of a caption" data-no-record>
      <div className="flex max-h-full w-full max-w-6xl flex-col overflow-y-auto rounded-xl border border-edge bg-surface p-4 text-xs text-ink shadow-brand">
        <header className="flex items-center gap-2">
          <button type="button" className={button} disabled={!idle || index <= 0} onClick={() => go(-1)} aria-label="Previous caption" title="Previous caption">
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="font-semibold">
            Caption {index + 1} of {captions.length}
          </span>
          <button type="button" className={button} disabled={!idle || index >= captions.length - 1} onClick={() => go(1)}>
            Next caption <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <span className="text-ink-muted">{takes.length === 0 ? "No takes yet" : takes.length === 1 ? "1 take" : `${takes.length} takes`}</span>
          <button type="button" aria-label="Close the takes" title="The takes stay on this device (Esc)" disabled={!idle} onClick={close} className="ms-auto rounded p-1 hover:bg-raised disabled:opacity-40">
            <X className="h-4 w-4" />
          </button>
        </header>

        <p dir={dir} className="my-3 text-center text-2xl font-semibold leading-relaxed" aria-label="The caption">
          {words.map((w, i) => (
            <React.Fragment key={i}>
              {i > 0 &&
                (takes.length > 1 && idle ? (
                  <button
                    type="button"
                    onClick={() => setMontage((m) => toggleSplit(m, natural, i, words.length))}
                    aria-label={starts.has(i) ? `Join before “${w}”` : `Split before “${w}”`}
                    title={starts.has(i) ? "Join these two parts" : "Split here, to choose a take for each side"}
                    className={`group inline-flex h-7 w-3 items-center justify-center rounded align-middle ${starts.has(i) ? "text-accent" : "text-transparent hover:text-ink-muted focus-visible:text-ink-muted"}`}
                  >
                    {starts.has(i) ? <span className="h-6 w-0.5 rounded bg-accent" aria-hidden /> : <Scissors className="h-3 w-3" aria-hidden />}
                  </button>
                ) : (
                  " "
                ))}
              <span>{w}</span>
            </React.Fragment>
          ))}
        </p>

        <div className="grid gap-4 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <section aria-label="Record" className="space-y-2">
            <div className={`relative overflow-hidden rounded-lg bg-black ${mode === "camera" || cameraTakes.length ? "aspect-video" : "hidden"}`}>
              {camera && <video ref={live2} autoPlay muted playsInline aria-label="Your camera" className="absolute inset-0 h-full w-full -scale-x-100 object-cover" />}
              <div className={`absolute inset-0 ${camera ? "hidden" : ""} ${together ? "grid gap-0.5" : ""}`} style={together ? { gridTemplateColumns: `repeat(${Math.ceil(Math.sqrt(cameraTakes.length))}, 1fr)` } : undefined}>
                {cameraTakes.map((r) => (
                  <button key={r.take.id} type="button" onClick={() => switchTo(r.take.id)} aria-label={`Picture of take ${numberOf(r.take.id)}`} className={`${together ? "relative min-h-0" : shown === r ? "absolute inset-0" : "hidden"} overflow-hidden`}>
                    <video
                      ref={(el) => void (el ? videos.current.set(r.take.id, el) : videos.current.delete(r.take.id))}
                      src={r.video!}
                      muted
                      playsInline
                      preload="auto"
                      className="h-full w-full object-cover"
                    />
                    <span className={`absolute start-1 top-1 rounded px-1.5 py-0.5 font-semibold ${shown === r ? "bg-accent text-accent-ink" : "bg-surface text-ink"}`}>{numberOf(r.take.id)}</span>
                  </button>
                ))}
              </div>
              {!camera && !together && !shown?.video && (
                <span className="absolute inset-0 flex items-center justify-center text-ink-muted">{shown ? <Mic className="h-8 w-8" aria-label="Voice only" /> : <Camera className="h-8 w-8" aria-hidden />}</span>
              )}
            </div>
            {cameraTakes.length > 1 && idle && (
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={together} onChange={(e) => setTogether(e.target.checked)} /> <Grid2x2 className="h-3.5 w-3.5" aria-hidden /> Watch the takes side by side
              </label>
            )}

            {idle ? (
              <>
                <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="What to record">
                  {(["voice", "camera"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={mode === m}
                      onClick={() => changeRecordingSettings({ mode: m })}
                      className={`flex items-center justify-center gap-1.5 rounded border px-2 py-1.5 font-semibold ${mode === m ? "border-accent bg-raised" : "border-line bg-ground hover:border-accent"}`}
                    >
                      {m === "voice" ? <Mic className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />} {m === "voice" ? "My voice" : "Me on camera"}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!canEdit || !!blocked}
                  onClick={() => void record()}
                  title="R. Starts after a 3 second countdown"
                  className="flex w-full items-center justify-center gap-1.5 rounded-full bg-danger px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
                >
                  <Circle className="h-3.5 w-3.5 fill-current" /> Record take {takes.length + 1}
                </button>
                {checking && <SourceCheck options={optionsFor({ ...settings, mode })} />}
                <button type="button" aria-expanded={checking} onClick={() => setChecking((c) => !c)} className="text-accent underline-offset-2 hover:underline">
                  {checking ? "Close the check" : mode === "camera" ? "Check my picture and sound" : "Check my sound"}
                </button>
              </>
            ) : phase === "countdown" ? (
              <div className="flex items-center gap-3">
                <span className="font-mono text-4xl font-bold text-accent" role="status">
                  {rec.countdown}
                </span>
                <button type="button" className={button} onClick={() => controller.cancel()}>
                  Cancel
                </button>
              </div>
            ) : phase === "saving" ? (
              <p role="status">Saving the take on this device…</p>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-danger" aria-hidden />
                  <span className="font-semibold">Take {takes.length + 1}</span>
                  <span className="font-mono" role="timer">
                    {formatDuration(rec.elapsed)}
                  </span>
                </div>
                <MicMeter monitor={controller.monitor()} advice={false} />
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => void controller.stop()} title="Space" aria-label="Stop recording" className="flex flex-1 items-center justify-center gap-1 rounded border border-danger px-2 py-1.5 font-semibold text-danger">
                    <Square className="h-3.5 w-3.5 fill-current" /> Stop
                  </button>
                  <button type="button" onClick={() => void another()} title="Keeps this take and starts the next one (N)" className={`${main} flex-1 justify-center`}>
                    <Plus className="h-3.5 w-3.5" /> Another take
                  </button>
                </div>
                {rec.warning && (
                  <p className="font-semibold text-danger" role="alert">
                    {rec.warning}
                  </p>
                )}
              </div>
            )}
            {(rec.error ?? blocked) && (
              <p className="rounded border border-danger px-2 py-1 text-danger" role="alert">
                {rec.error ?? blocked}
              </p>
            )}
          </section>

          <section aria-label="Compare" className="min-w-0">
            {takes.length === 0 ? (
              <p className="rounded-lg border border-dashed border-edge p-6 text-center text-ink-muted">Read the caption as many times as you like. The takes line up here word for word, and you can use one of them or the best part of each.</p>
            ) : (
              <>
                <p className="mb-2 text-ink-muted">
                  {takes.length > 1
                    ? "Press a part to hear it and use it. Split the caption between any two words above. Keys 1 to 9 switch the take while it plays, at the same word."
                    : "Record another take to compare it with this one, or use this one."}
                </p>
                <ol className="space-y-1.5" aria-label="Takes">
                  {takes.map((t, i) => {
                    const r = readyOf(t.id);
                    const l = lined.get(t.id);
                    const heardNow = playing && at?.takeId === t.id;
                    const allHis = words.every((_, w) => saidBy(w) === t.id);
                    const length = l ? l.cuts[l.cuts.length - 1] - l.cuts[0] : 0;
                    return (
                      <li key={t.id} className={`rounded-lg border p-1.5 ${shown?.take.id === t.id ? "border-edge bg-raised" : "border-line bg-ground"}`}>
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            className="rounded p-1 hover:text-accent disabled:opacity-40"
                            disabled={!r || !idle}
                            aria-label={heardNow && playing.kind === "take" ? `Stop take ${i + 1}` : `Play take ${i + 1}`}
                            onClick={() => (heardNow && playing.kind === "take" ? stopPlaying() : playTake(t.id))}
                          >
                            {heardNow && playing.kind === "take" ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                          </button>
                          <button type="button" className="font-semibold hover:text-accent" onClick={() => switchTo(t.id)}>
                            Take {i + 1}
                          </button>
                          {t.media.some((m) => m.kind === "camera") ? <Camera className="h-3.5 w-3.5 text-ink-muted" aria-label="On camera" /> : <Mic className="h-3.5 w-3.5 text-ink-muted" aria-label="Voice only" />}
                          {l && <span className="text-ink-muted">{seconds(length)}</span>}
                          {r && <Facts ready={r} />}
                          <span className="ms-auto flex items-center gap-1">
                            {takes.length > 1 && (
                              <button type="button" disabled={!l || !idle} aria-pressed={allHis} onClick={() => pick(t.id, [0, words.length])} className={`${button} ${allHis ? "border-accent text-accent" : ""}`}>
                                {allHis && <Check className="h-3 w-3" />} Use all of it
                              </button>
                            )}
                            <button type="button" disabled={!idle} aria-label={`Delete take ${i + 1}`} onClick={() => remove(t.id)} className="rounded p-1 text-danger hover:bg-surface disabled:opacity-40">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        </div>
                        {r && l ? (
                          <div className="grid gap-1" dir="ltr" style={{ gridTemplateColumns: columns }}>
                            {parts.map(([a, b]) => {
                              const range = { startMs: l.cuts[a], endMs: l.cuts[b] };
                              const on = saidBy(a) === t.id;
                              const said = words.slice(a, b).join(" ");
                              const along = heardNow && at.ms >= range.startMs && at.ms <= range.endMs ? (at.ms - range.startMs) / Math.max(1, range.endMs - range.startMs) : null;
                              return (
                                <button
                                  key={a}
                                  type="button"
                                  disabled={!idle}
                                  aria-pressed={on}
                                  aria-label={`Take ${i + 1}: ${said}`}
                                  title={`${said} (${seconds(range.endMs - range.startMs)})`}
                                  onClick={() => {
                                    pick(t.id, [a, b]);
                                    playTake(t.id, range);
                                  }}
                                  className={`relative overflow-hidden rounded border px-1 pt-1 ${on ? "border-accent bg-accent/15 text-accent" : "border-line bg-surface text-ink-muted hover:border-accent"}`}
                                >
                                  <Wave db={r.heard.db} range={range} />
                                  <span className="block truncate pb-0.5 text-[10px]" dir={dir}>
                                    {said}
                                  </span>
                                  {on && <Check className="absolute end-0.5 top-0.5 h-3 w-3" aria-hidden />}
                                  {along !== null && <span className="absolute inset-y-0 w-0.5 bg-danger" style={{ left: `${along * 100}%` }} aria-hidden />}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="py-3 text-center text-ink-muted">{loading ? "Reading the take…" : "This take has no sound that can be read."}</p>
                        )}
                      </li>
                    );
                  })}
                </ol>

                {result.length > 0 && (
                  <div className="mt-3 rounded-lg border border-accent p-2" role="group" aria-label="The result">
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" disabled={!idle} aria-label={playing?.kind === "result" ? "Stop the result" : "Play the result"} title="Space" className={button} onClick={() => (playing?.kind === "result" ? stopPlaying() : playResult())}>
                        {playing?.kind === "result" ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                      </button>
                      <span className="font-semibold">{result.length === 1 ? `Take ${numberOf(result[0].takeId)}, all of it` : `${result.length} parts: ${result.map((p) => `take ${numberOf(p.takeId)}`).join(" + ")}`}</span>
                      <span className="text-ink-muted" role="status">
                        {seconds(resultMs)}
                        {slotMs !== null && resultMs > slotMs + 100 ? `, ${seconds(resultMs - slotMs)} more than its place. The rest of the scene moves back.` : ""}
                      </span>
                      <span className="ms-auto flex items-center gap-1.5">
                        {chosen.length > 0 && (
                          <button type="button" className={button} disabled={!canEdit || !idle || !!blocked} title="Takes the recording off the timeline. The takes stay here." onClick={() => editScene((s) => removeCaptionTake(s, captionId))}>
                            <Bot className="h-3.5 w-3.5" /> Back to the AI voice
                          </button>
                        )}
                        {placed ? (
                          <span className="flex items-center gap-1 font-semibold text-ok" role="status">
                            <Check className="h-3.5 w-3.5" /> In the lesson
                          </span>
                        ) : (
                          <button type="button" className={main} disabled={!canEdit || !idle || !!blocked} onClick={use}>
                            <Check className="h-3.5 w-3.5" /> {chosen.length ? "Use this instead" : "Use it in the lesson"}
                          </button>
                        )}
                      </span>
                    </div>
                    {result.length > 1 && (
                      <ul className="mt-2 space-y-1 border-t border-line pt-2" aria-label="Joins">
                        {result.slice(1).map((p, n) => (
                          <Join key={p.words[0]} before={result[n]} after={p} words={words} numberOf={numberOf} dir={dir} playing={playing?.kind === "join" && playing.index === n + 1} disabled={!idle} onHear={() => playJoin(n + 1)} onMove={(edge, by) => nudge(n + 1, edge, by)} />
                        ))}
                      </ul>
                    )}
                    {usesCamera && (
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-2">
                        <label className="flex items-center gap-1.5">
                          On the stage
                          <select className="rounded border border-edge bg-ground px-2 py-1" value={settings.ownLayout} onChange={(e) => changeRecordingSettings({ ownLayout: e.target.value as typeof settings.ownLayout, hidePresenter: e.target.value === "camera-only" })}>
                            <option value="camera-only">Fill the stage</option>
                            <option value="screen-focused">Small, in a corner</option>
                          </select>
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input type="checkbox" checked={settings.hidePresenter} onChange={(e) => changeRecordingSettings({ hidePresenter: e.target.checked })} /> Hide the avatar while I am on screen
                        </label>
                        {mixed && <span className="text-ink-muted">Where only your voice was recorded, the stage shows as usual.</span>}
                      </div>
                    )}
                    {problem && (
                      <p className="mt-2 text-danger" role="alert">
                        {problem}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** What is worth knowing about a take before listening to it. */
function Facts({ ready }: { ready: ReadyTake }) {
  const say = ready.missing ? "Its file is not on this device" : ready.crackles ? "Too loud, it crackles" : !ready.heard.phrases.length ? "No voice was heard" : null;
  return say ? (
    <span className="flex items-center gap-1 text-danger">
      <AlertTriangle className="h-3 w-3" aria-hidden /> {say}
    </span>
  ) : null;
}

const BARS = 48;
/** The loudness of a stretch of a take as bars that fill the width. */
function Wave({ db, range }: { db: number[]; range: TakeRange }) {
  const path = useMemo(() => {
    const from = range.startMs / 20;
    const step = (range.endMs - range.startMs) / 20 / BARS;
    return Array.from({ length: BARS }, (_, i) => {
      let top = -100;
      for (let n = Math.floor(from + i * step); n < Math.max(from + i * step + 1, from + (i + 1) * step); n++) top = Math.max(top, db[n] ?? -100);
      const tall = Math.min(1, Math.max(0.04, (top + 60) / 54)) * 28;
      return `M${i + 0.5} ${16 - tall / 2}v${tall}`;
    }).join("");
  }, [db, range.startMs, range.endMs]);
  return (
    <svg viewBox={`0 0 ${BARS} 32`} preserveAspectRatio="none" className="h-8 w-full" aria-hidden>
      <path d={path} stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke" fill="none" />
    </svg>
  );
}

/** One join between two takes: hear it, and move either side of the cut a little. */
function Join({ before, after, words, numberOf, dir, playing, disabled, onHear, onMove }: { before: TakePart; after: TakePart; words: string[]; numberOf: (id: string) => number; dir: "rtl" | "ltr"; playing: boolean; disabled: boolean; onHear: () => void; onMove: (edge: "start" | "end", byMs: number) => void }) {
  const small = "rounded border border-edge p-0.5 hover:border-accent disabled:opacity-40";
  const side = (label: string, edge: "start" | "end") => (
    <span className="flex items-center gap-1">
      {label}
      <button type="button" className={small} disabled={disabled} aria-label={`${label} earlier`} title="Earlier" onClick={() => onMove(edge, -NUDGE_MS)}>
        <Minus className="h-3 w-3" />
      </button>
      <button type="button" className={small} disabled={disabled} aria-label={`${label} later`} title="Later" onClick={() => onMove(edge, NUDGE_MS)}>
        <Plus className="h-3 w-3" />
      </button>
    </span>
  );
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <button type="button" className={`${button} ${playing ? "border-accent text-accent" : ""}`} disabled={disabled} onClick={onHear}>
        <Play className="h-3 w-3" /> Hear the join
      </button>
      <span dir={dir} className="text-ink-muted">
        … {words[before.words[1] - 1]} <b className="text-accent">|</b> {words[after.words[0]]} …
      </span>
      {side(`Take ${numberOf(before.takeId)} ends`, "end")}
      {side(`Take ${numberOf(after.takeId)} starts`, "start")}
    </li>
  );
}

/** The caption at a moment of the scene, or the nearest one. */
export function captionNear(clips: { id: string; startMs: number; durationMs: number }[], timeMs: number): string | null {
  const far = (c: { startMs: number; durationMs: number }) => (timeMs < c.startMs ? c.startMs - timeMs : timeMs >= clipEnd(c) ? timeMs - clipEnd(c) + 1 : 0);
  return clips.reduce<{ id: string; startMs: number; durationMs: number } | null>((best, c) => (!best || far(c) < far(best) ? c : best), null)?.id ?? null;
}
