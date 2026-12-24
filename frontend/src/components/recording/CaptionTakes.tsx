"use client";

/**
 * The takes of one caption: record it as many times as wanted, by voice or on camera, hear the takes
 * against each other word for word, then use one of them or the best parts of several. The text and the takes
 * share one scale, so one playhead crosses the text and every take at the same word.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Bot, Camera, Check, ChevronLeft, ChevronRight, Circle, Grid2x2, Layers, Mic, Minus, Pause, Play, Plus, RotateCcw, Scissors, Square, Trash2, X } from "lucide-react";
import { useBusyWork } from "@/components/project/busyWork";
import { captionBlocked, captionWords, chosenParts, findCaption, inLayers, layerAbove, placeCaptionTake, removeCaptionTake, replacementsOf, takeNumbers, takesOfCaption, type TakePart } from "@/lib/recording/captionTakes";
import { followStep } from "@/lib/recording/follow";
import { momentAt, naturalParts, placeOf, type HeardTake, type LinedUp } from "@/lib/recording/lineUp";
import { montageFrom, montageLength, montageParts, montageWords, moveCut, openMontage, partsOf, saidAgain, sayWith, sourceOf, talkMs, toggleSplit, wholeTake, wordScale, type Montage, type MontageTake } from "@/lib/recording/montage";
import type { RecordedTake } from "@/lib/recording/take";
import type { RecordingMode, TakeCaption } from "@/lib/recording/session";
import type { TakeRange } from "@/lib/recording/sound";
import { clipEnd } from "@/lib/timeline";
import { narrationLines } from "@/lib/voice/narration";
import { MediaBox, mediaBoxIsBig } from "@/components/workspace/MediaBox";
import { pointerIsTracked } from "@/components/workspace/ResizeHandles";
import type { WindowMode } from "@/components/workspace/WindowButtons";
import { WindowFrame } from "@/components/workspace/WindowFrame";
import { MicMeter } from "./MicMeter";
import { SourceCheck } from "./SourceCheck";
import { openCaptionTakes, useOpenCaption } from "./captionTakesStore";
import { changeRecordingSettings, optionsFor, useRecordingSettings } from "./recordingSettings";
import { useReadyDevices } from "./useReadyDevices";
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
  const { id, asked } = useOpenCaption();
  const { scene } = useStudioScene();
  const { takes: all, phase } = useRecording();
  const [mode, setMode] = useState<WindowMode>("normal");
  const found = id ? findCaption(scene, id) : null;
  const gone = !!id && !found;
  useEffect(() => {
    if (gone) openCaptionTakes(null);
  }, [gone]);
  if (!id || !found) return null;

  const captions = found.track.clips;
  const index = captions.findIndex((c) => c.id === id);
  const count = takesOfCaption(all, scene, found.clip).length;
  const idle = phase === "idle";
  const go = (step: 1 | -1) => {
    const next = captions[index + step];
    if (next) openCaptionTakes(next.id);
  };
  // The window is here and not in the takes, so it keeps its size from one caption to the next.
  return createPortal(
    <WindowFrame
      id="caption-takes"
      name="the takes"
      label="Takes of a caption"
      maxWidth={1152}
      atTop
      asked={asked}
      onMode={setMode}
      onClose={() => idle && openCaptionTakes(null)}
      closeTitle={idle ? "The takes stay on this device (Esc)" : "Stop the recording first"}
      title={
        <div className="flex items-center gap-2 text-ink">
          <button type="button" className={button} disabled={!idle || index <= 0} onClick={() => go(-1)} aria-label="Previous caption" title="Previous caption">
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="font-semibold">
            Caption {index + 1} of {captions.length}
          </span>
          <button type="button" className={button} disabled={!idle || index >= captions.length - 1} onClick={() => go(1)}>
            Next caption <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <span className="text-ink-muted">{count === 0 ? "No takes yet" : count === 1 ? "1 take" : `${count} takes`}</span>
        </div>
      }
    >
      <CaptionTakes key={id} captionId={id} minimized={mode === "min"} big={mode === "max" || mode === "full"} />
    </WindowFrame>,
    document.body
  );
}

/** Some words of one take, picked to be recorded again. */
interface Selected {
  takeId: string;
  words: [number, number];
}

/** What the sound is playing: a take, or the result. */
type Playing = { kind: "take"; takeId: string } | { kind: "result" } | { kind: "join"; index: number } | { kind: "each" };

function CaptionTakes({ captionId, minimized, big }: { captionId: string; minimized: boolean; big: boolean }) {
  const rec = useRecording();
  const { controller, phase, lastTake } = rec;
  const { scene, lesson, canEdit, editScene } = useStudioScene();
  const settings = useRecordingSettings();
  const mode: RecordingMode = settings.mode === "camera" ? "camera" : "voice";
  useBusyWork("The takes of a caption");

  const { clip: caption, track } = findCaption(scene, captionId)!;
  const text = caption.payload.text;
  const words = useMemo(() => captionWords(text), [text]);
  const { takes: allTakes } = rec;
  const takes = useMemo(() => takesOfCaption(allTakes, scene, caption), [allTakes, scene, caption]);
  const again = useMemo(() => replacementsOf(allTakes, takes), [allTakes, takes]);
  const recordings = useMemo(() => [...takes, ...again], [takes, again]);
  const { ready, lined, loading } = useHeardTakes(recordings, words);
  const numbers = useMemo(() => takeNumbers(takes), [takes]);
  const layers = useMemo(() => inLayers(takes), [takes]);
  /** The take a recording belongs to: itself, unless it only says a part of one again. */
  const wholeOf = (id: string) => again.find((t) => t.id === id)?.caption?.replaces?.takeId ?? id;

  const chosen = useMemo(() => chosenParts(scene, captionId), [scene, captionId]);
  const [montage, setMontage] = useState<Montage>(() => openMontage(chosen, words.length, wholeOf));
  const [picked, setPicked] = useState<Selected | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [at, setAt] = useState<PlayPlace | null>(null);
  /** The playhead while nothing plays, in words from the start of the caption. */
  const [head, setHead] = useState(0);
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [checking, setChecking] = useState(false);
  const [together, setTogether] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const mTakes = useMemo(() => {
    const of = (t: { id: string }) => {
      const r = ready.find((x) => x.take.id === t.id);
      const l = lined.get(t.id);
      return r && l ? [{ id: t.id, heard: r.heard, lined: l }] : [];
    };
    return takes.flatMap((t): MontageTake[] => of(t).map((m) => ({ ...m, again: again.filter((p) => p.caption!.replaces!.takeId === t.id).flatMap((p) => of(p).map((x) => ({ ...x, words: p.caption!.replaces!.words }))) })));
  }, [takes, again, ready, lined]);
  // Only the first take's pauses count, so the parts stay where they are when a take is added.
  const first = mTakes[0];
  const natural = useMemo(() => naturalParts(words, first ? [first.heard as HeardTake] : [], first ? [first.lined] : []), [words, first]);
  const parts = useMemo(() => partsOf(montage, natural, words.length), [montage, natural, words.length]);
  const result = useMemo(() => montageParts(montage, mTakes, words.length), [montage, mTakes, words.length]);
  const resultMs = montageLength(result);
  const numberOf = (id: string) => numbers.get(wholeOf(id)) ?? 0;
  const readyOf = (id: string | null) => ready.find((r) => r.take.id === id);
  const mTakeOf = (id: string) => mTakes.find((t) => t.id === id);
  /** The take someone is standing on: the one that plays, or the last one that was pressed or recorded. */
  const shown = readyOf(at && playing ? wholeOf(at.takeId) : current) ?? readyOf(takes[takes.length - 1]?.id ?? null);
  /** The picked words, while the caption is still split that way. */
  const selected = picked && takes.some((t) => t.id === picked.takeId) && parts.some(([a, b]) => a === picked.words[0] && b === picked.words[1]) ? picked : null;
  const placed = chosen.length > 0 && JSON.stringify(chosen) === JSON.stringify(result.map(({ takeId, words: w, range }) => ({ takeId, words: w, range })));
  const blocked = captionBlocked(scene, captionId);
  const isCamera = (t?: RecordedTake) => !!t?.media.some((m) => m.kind === "camera");
  const cameraTakes = takes.filter((t) => readyOf(t.id)?.video);
  const live = phase === "recording" || phase === "paused";
  const idle = phase === "idle";

  // ---- Playing

  const [player] = useState(() => new TakePlayer(() => setPlaying(null)));
  useEffect(() => () => player.close(), [player]);
  const part = (takeId: string, range: TakeRange, volume?: number): PlayPart => ({ takeId, ...range, sound: readyOf(takeId)?.sound ?? null, volume });
  const stopPlaying = () => {
    // It stays where it was stopped; at the end of what was played it goes back to where that began.
    const now = player.now();
    const l = now && lined.get(now.takeId);
    if (l) setHead(placeOf(now.ms, l));
    player.stop();
    setPlaying(null);
  };
  const quiet = useRef(stopPlaying);
  quiet.current = stopPlaying;
  useEffect(() => {
    if (minimized) quiet.current();
  }, [minimized]);
  /** Where playing starts: the playhead, or the start again when it is at the end. */
  const from = () => (head > words.length - 0.05 ? 0 : head);
  const playParts = (list: TakePart[]) => player.play(list.map((p) => part(p.takeId, p.range, p.volume)));
  /** Plays a take from the playhead, or only some of its words. */
  const playTake = (takeId: string, [a, b]: [number, number] = [from(), words.length]) => {
    const take = mTakeOf(takeId);
    if (!take) return;
    setCurrent(takeId);
    playParts(montageFrom(wholeTake(take, words.length), [take], a, b));
    setPlaying({ kind: "take", takeId });
  };
  const playResult = () => {
    playParts(montageFrom(result, mTakes, from()));
    setPlaying({ kind: "result" });
  };
  const playJoin = (i: number, all = result) => {
    const [a, b] = [all[i - 1], all[i]];
    setHead(b.words[0]);
    player.play([
      part(a.takeId, { startMs: Math.max(a.range.startMs, a.range.endMs - JOIN_MS), endMs: a.range.endMs }, a.volume),
      part(b.takeId, { startMs: b.range.startMs, endMs: Math.min(b.range.endMs, b.range.startMs + JOIN_MS) }, b.volume),
    ]);
    setPlaying({ kind: "join", index: i });
  };
  /** The same words from every take, one after the other. */
  const playEach = ([a, b]: [number, number]) => {
    setHead(a);
    playParts(mTakes.flatMap((t) => montageFrom(wholeTake(t, words.length), [t], a, b)));
    setPlaying({ kind: "each" });
  };
  /** Moves the playhead in the text and every take at once. */
  const moveHead = (place: number) => {
    if (playing) {
      player.stop();
      setPlaying(null);
    }
    setHead(Math.min(words.length, Math.max(0, place)));
  };
  /** Stands on a take, with no part of it picked. */
  const standOn = (takeId: string) => {
    setPicked(null);
    switchTo(takeId);
  };
  /** Shows a take; while one plays it carries on in the other from the same word. */
  const switchTo = (takeId: string) => {
    const now = player.now();
    const was = now && lined.get(now.takeId);
    if (playing && was) return playTake(takeId, [placeOf(now.ms, was), words.length]);
    setCurrent(takeId);
  };

  const videos = useRef(new Map<string, HTMLVideoElement>());
  const loop = useRef({ playing, ready, lined, together, head, mTakes, wholeOf });
  loop.current = { playing, ready, lined, together, head, mTakes, wholeOf };
  useEffect(() => {
    let raf = 0;
    let was: PlayPlace | null = null;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const l = loop.current;
      const now = l.playing ? player.now() : null;
      if (now?.ms !== was?.ms || now?.takeId !== was?.takeId) setAt(now);
      was = now;
      const heard = now && l.lined.get(now.takeId);
      const place = now && heard ? placeOf(now.ms, heard) : l.head;
      for (const r of l.ready) {
        const el = videos.current.get(r.take.id);
        const own = l.lined.get(r.take.id);
        const whole = l.mTakes.find((t) => t.id === l.wholeOf(r.take.id));
        if (!el || !own || !whole) continue;
        // A part that was said again is over the take it belongs to, and is seen for its own words only.
        const seen = now?.takeId === r.take.id || (now && l.wholeOf(now.takeId) === whole.id ? false : sourceOf(whole, Math.min(own.words.length - 1, Math.floor(place))).id === r.take.id);
        el.style.visibility = seen ? "" : "hidden";
        const follows = !!now && now.takeId !== r.take.id;
        // Side by side, every picture is at the same word as the take that is heard.
        const active = !!now && seen && (!follows || l.together);
        const ms = !follows && now ? now.ms : momentAt(place, own);
        const want = r.fileMs(ms) / 1000;
        if (!active) {
          if (!el.paused) el.pause();
          if (!l.playing && !el.seeking && Math.abs(el.currentTime - want) > 0.05) el.currentTime = want;
          continue;
        }
        if (follows && heard) {
          const wordMs = (t: LinedUp) => (t.cuts[t.cuts.length - 1] - t.cuts[0]) / (t.span ? t.span[1] - t.span[0] : t.words.length);
          const pace = wordMs(own) / Math.max(1, wordMs(heard));
          el.playbackRate = Math.min(2, Math.max(0.5, pace));
        } else el.playbackRate = 1;
        if (el.seeking) continue;
        const step = follows ? followStep(el.currentTime, want, el.paused) : Math.abs(el.currentTime - want) > 0.12 ? "jump" : "play";
        if (step === "wait") {
          if (!el.paused) el.pause();
          continue;
        }
        if (step === "jump") el.currentTime = want;
        if (el.paused) void el.play().catch(() => {});
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [player]);

  // ---- Recording

  // Its takes are shown here, not in the review that opens after a take.
  useEffect(() => {
    // Minimized, the studio's own recording bar and review are in use again.
    controller.setReading(!minimized);
    return () => controller.setReading(false);
  }, [controller, minimized]);
  useEffect(() => {
    if (!lastTake?.caption) return;
    setCurrent(lastTake.caption?.replaces?.takeId ?? lastTake.id);
    controller.clearLastTake();
  }, [lastTake, controller]);

  /** What the running recording is: a new take, or some words of a take said again. */
  const [job, setJob] = useState<{ number: number; replaces?: TakeCaption["replaces"]; talkMs: number } | null>(null);
  // Minimized, something else can be recorded, and that is not this caption's.
  useEffect(() => {
    if (minimized && idle) setJob(null);
  }, [minimized, idle]);
  const nextMode: RecordingMode = selected ? (isCamera(takes.find((t) => t.id === selected.takeId)) ? "camera" : "voice") : mode;
  const nextOptions = optionsFor({ ...settings, mode: nextMode });
  const devices = useReadyDevices(nextOptions, (!minimized || !idle) && settings.keepReady && canEdit && !blocked, phase !== "idle");

  /** Records the picked words again, or a new take in the layer above `standing`. */
  const record = async (replaces: Selected | null = selected, standing = shown?.take.id ?? null) => {
    stopPlaying();
    setChecking(false);
    controller.clearError();
    // The take that was just saved is there already, before the window is drawn again.
    const now = takesOfCaption(controller.getSnapshot().takes, scene, caption);
    const number = replaces ? numberOf(replaces.takeId) : Math.max(0, ...takeNumbers(now).values()) + 1;
    const layer = layerAbove(now, standing);
    const target = replaces && mTakeOf(replaces.takeId);
    setJob({ number, ...(replaces ? { replaces } : {}), talkMs: target ? talkMs(montageFrom(wholeTake(target, words.length), [target], ...replaces.words), [target]) : 0 });
    if (replaces) setHead(replaces.words[0]);
    await controller.start(nextOptions, settings.countIn ? 3 : 0, null, { id: captionId, text, ...(replaces ? { replaces: { takeId: replaces.takeId, words: replaces.words } } : { number, ...(layer !== undefined ? { layer } : {}) }) });
  };
  /** Ends this take and starts the next one, without a trip to the mouse. */
  const another = async () => {
    const replaces = job?.replaces ?? null;
    const take = await controller.stop();
    if (take) await record(replaces, take.id);
  };
  // Some words said again end by themselves once they are said, so nothing after them is recorded.
  useEffect(() => {
    if (phase !== "recording" || !job?.replaces) return;
    const timer = setInterval(() => {
      if (saidAgain(controller.phrases(), controller.elapsed(), job.talkMs)) void controller.stop();
    }, 100);
    return () => clearInterval(timer);
  }, [phase, job, controller]);
  const live2 = useRef<HTMLVideoElement>(null);
  const camera = !idle && phase !== "saving" ? controller.stream("camera") : idle && !shown?.video && nextMode === "camera" ? devices.camera : null;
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
    const next = placeCaptionTake(scene, captionId, result, recordings, {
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
    const own = again.filter((t) => t.caption!.replaces!.takeId === id);
    const used = chosen.some((p) => wholeOf(p.takeId) === id);
    if (!window.confirm(used ? `Delete take ${numberOf(id)} from this device? The lesson uses it here, so its place will have no sound or picture.` : `Delete take ${numberOf(id)} from this device?`)) return;
    stopPlaying();
    void (async () => {
      for (const t of [...own, { id }]) await controller.deleteTake(t.id);
    })();
  };
  /** The newest recording that says some of the picked words again. */
  const replacement = selected ? again.filter((t) => t.caption!.replaces!.takeId === selected.takeId && t.caption!.replaces!.words[0] < selected.words[1] && t.caption!.replaces!.words[1] > selected.words[0]).at(-1) : undefined;
  const undoReplacement = () => {
    if (!replacement || !window.confirm(`Delete what was recorded again here, and go back to what take ${numberOf(replacement.id)} had?`)) return;
    stopPlaying();
    void controller.deleteTake(replacement.id);
  };
  const close = () => openCaptionTakes(null);

  const dir = track.captions?.direction ?? (caption.payload.lang === "ar" ? "rtl" : "ltr");
  const playingTake = at && playing ? lined.get(at.takeId) : undefined;
  const place = playingTake ? placeOf(at!.ms, playingTake) : head;
  const nextWord = Math.min(words.length, Math.floor(place + 0.001) + 1);
  const previousWord = Math.max(0, Math.ceil(place - 0.001) - 1);
  /** The part the playhead is in. */
  const under = parts.find(([a, b]) => place >= a && place < b) ?? parts[parts.length - 1];
  /** The playhead cuts between words, at the nearest one. */
  const cutAt = Math.min(words.length - 1, Math.max(1, Math.round(place)));
  const isSplit = parts.some(([a]) => a === cutAt);
  const splitAtHead = () => {
    if (words.length < 2) return;
    setPicked(null);
    setMontage((m) => toggleSplit(m, natural, cutAt, words.length));
  };

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    // Minimized, the keys are the studio's. Esc first puts a big picture back, or calls a resize off.
    if (minimized || (e.key === "Escape" && (mediaBoxIsBig() || pointerIsTracked()))) return;
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName ?? "";
    if (e.code.startsWith("Arrow") && target?.closest("[data-resize]")) return;
    if (e.metaKey || e.ctrlKey || e.altKey || ["INPUT", "SELECT", "TEXTAREA"].includes(tag)) return;
    // Nothing reaches the canvas behind.
    e.stopImmediatePropagation();
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
    const act: Record<string, () => void> = {
      Space: () => (live ? void controller.stop() : !idle ? undefined : playing ? stopPlaying() : result.length ? playResult() : undefined),
      ArrowLeft: () => idle && moveHead(dir === "rtl" ? nextWord : previousWord),
      ArrowRight: () => idle && moveHead(dir === "rtl" ? previousWord : nextWord),
      Home: () => idle && moveHead(0),
      KeyS: () => idle && takes.length > 0 && splitAtHead(),
      KeyC: () => idle && under && (playing?.kind === "each" ? stopPlaying() : playEach(under)),
      KeyR: () => (idle && !blocked ? void record() : undefined),
      KeyN: () => (live ? void another() : undefined),
      Escape: () => (phase === "countdown" ? controller.cancel() : idle ? (selected ? setPicked(null) : close()) : undefined),
    };
    const numbered = digit && takes.find((t) => numbers.get(t.id) === Number(digit));
    const run = digit ? () => idle && numbered && standOn(numbered.id) : act[e.code];
    if (!run) return;
    e.preventDefault();
    if (!e.repeat || e.code.startsWith("Arrow")) run();
  };
  useEffect(() => {
    const fn = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", fn, true);
    return () => window.removeEventListener("keydown", fn, true);
  }, []);

  // ---- Drawing

  const slotMs = chosen.length ? null : caption.durationMs;
  // The words keep their width when takes are added, and the first take gives it.
  const lead = mTakes[0];
  const scale = useMemo(() => (lead ? wordScale(words, lead.lined.cuts) : null), [lead, words]);
  /** A place in the caption as a part of the width, from the side the text starts. */
  const across = (p: number) => {
    if (!scale) return 0;
    const i = Math.min(words.length - 1, Math.floor(p));
    return (scale[i] + (p - i) * (scale[i + 1] - scale[i])) * 100;
  };
  const span = (a: number, b: number) => ({ insetInlineStart: `${across(a)}%`, width: `${across(b) - across(a)}%` });
  const lanes = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const small = text.length > 110;
  const headAt = across(place);
  useEffect(() => {
    const [box, all] = [scroller.current?.getBoundingClientRect(), lanes.current?.getBoundingClientRect()];
    if (!box || !all || all.width <= box.width) return;
    const x = dir === "rtl" ? all.right - (headAt / 100) * all.width : all.left + (headAt / 100) * all.width;
    if (x < box.left + 8 || x > box.right - 8) scroller.current!.scrollLeft += dir === "rtl" ? x - box.right + 40 : x - box.left - 40;
  }, [headAt, dir]);
  const scrub = (e: React.PointerEvent) => {
    const box = lanes.current?.getBoundingClientRect();
    if (!box || !scale) return;
    const x = Math.min(1, Math.max(0, (dir === "rtl" ? box.right - e.clientX : e.clientX - box.left) / box.width));
    const i = Math.max(0, Math.min(words.length - 1, scale.findIndex((s) => s > x) - 1));
    moveHead(x >= 1 ? words.length : i + (x - scale[i]) / (scale[i + 1] - scale[i]));
  };
  const scrubbing = {
    onPointerDown: (e: React.PointerEvent) => {
      if (!idle || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      scrub(e);
    },
    onPointerMove: (e: React.PointerEvent) => void (idle && e.currentTarget.hasPointerCapture(e.pointerId) && scrub(e)),
  };
  const saidBy = (w: number) => {
    const p = result.find((x) => w >= x.words[0] && w < x.words[1]);
    return p && wholeOf(p.takeId);
  };
  /** The result as runs of one take, whichever recording of it says the words. */
  const runs = result.reduce<{ takeId: string; from: number }[]>((all, p) => (all[all.length - 1]?.takeId === wholeOf(p.takeId) ? all : [...all, { takeId: wholeOf(p.takeId), from: p.words[0] }]), []);
  const usesCamera = result.some((p) => readyOf(p.takeId)?.video);
  const mixed = usesCamera && result.some((p) => !readyOf(p.takeId)?.video);

  return (
    <div className="text-xs text-ink">
        {/* Large for reading it out; with takes it is the top row of the comparison. */}
        {(!idle || (!scale && !loading)) && (
          <p dir={dir} className="my-3 text-center text-2xl font-semibold leading-relaxed" aria-label="The caption">
            {job?.replaces && !idle
              ? words.map((w, i) => (
                  <span key={i} className={i >= job.replaces!.words[0] && i < job.replaces!.words[1] ? "text-accent" : "opacity-40"}>
                    {w}{" "}
                  </span>
                ))
              : text}
          </p>
        )}

        {/* In a big window the picture grows with it, and the takes keep the rest of the height. */}
        <div className="mt-1 grid gap-4 md:grid-cols-[minmax(0,var(--picture))_minmax(0,1fr)]" style={{ ["--picture" as string]: big ? "max(20rem, min(50%, calc(var(--frame-h) * 0.42 * 16 / 9)))" : "20rem" }}>
          <section aria-label="Record" className="space-y-2">
            <div className={nextMode === "camera" || takes.some(isCamera) ? "" : "hidden"}>
              <MediaBox name="the picture" id="caption-takes-picture">
              {camera && <video ref={live2} autoPlay muted playsInline aria-label="Your camera" className="absolute inset-0 h-full w-full -scale-x-100 object-cover" />}
              <div className={`absolute inset-0 ${camera ? "hidden" : ""} ${together ? "grid gap-0.5" : ""}`} style={together ? { gridTemplateColumns: `repeat(${Math.ceil(Math.sqrt(cameraTakes.length))}, 1fr)` } : undefined}>
                {cameraTakes.map((t) => (
                  <button key={t.id} type="button" onClick={() => standOn(t.id)} aria-label={`Picture of take ${numberOf(t.id)}`} className={`${together ? "relative min-h-0" : shown?.take === t ? "absolute inset-0" : "hidden"} overflow-hidden`}>
                    {ready
                      .filter((r) => r.video && wholeOf(r.take.id) === t.id)
                      .map((r) => (
                        <video
                          key={r.take.id}
                          ref={(el) => void (el ? videos.current.set(r.take.id, el) : videos.current.delete(r.take.id))}
                          src={r.video!}
                          muted
                          playsInline
                          preload="auto"
                          className="absolute inset-0 h-full w-full object-cover"
                        />
                      ))}
                    <span className={`absolute start-1 top-1 rounded px-1.5 py-0.5 font-semibold ${shown?.take === t ? "bg-accent text-accent-ink" : "bg-surface text-ink"}`}>{numberOf(t.id)}</span>
                  </button>
                ))}
              </div>
              {!camera && !together && !shown?.video && (
                <span className="absolute inset-0 flex items-center justify-center text-ink-muted">{shown ? <Mic className="h-8 w-8" aria-label="Voice only" /> : <Camera className="h-8 w-8" aria-hidden />}</span>
              )}
              </MediaBox>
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
                      aria-checked={nextMode === m}
                      disabled={!!selected}
                      title={selected ? "A part is recorded the way its take was" : undefined}
                      onClick={() => changeRecordingSettings({ mode: m })}
                      className={`flex items-center justify-center gap-1.5 rounded border px-2 py-1.5 font-semibold disabled:opacity-60 ${nextMode === m ? "border-accent bg-raised" : "border-line bg-ground hover:border-accent"}`}
                    >
                      {m === "voice" ? <Mic className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />} {m === "voice" ? "My voice" : "Me on camera"}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!canEdit || !!blocked}
                  onClick={() => void record()}
                  title={settings.countIn ? "R. Starts after a 3 second countdown" : "R. Starts at once"}
                  className="flex w-full items-center justify-center gap-1.5 rounded-full bg-danger px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
                >
                  <Circle className="h-3.5 w-3.5 fill-current" /> {selected ? `Replace this part of take ${numberOf(selected.takeId)}` : `Record take ${Math.max(0, ...numbers.values()) + 1}`}
                </button>
                {selected ? (
                  <div className="space-y-1.5 rounded border border-danger px-2 py-1.5" role="group" aria-label="The picked part">
                    <p>
                      Only <bdi className="font-semibold">{words.slice(...selected.words).join(" ")}</bdi> is recorded again. It stops by itself when you have said it.
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" className={button} onClick={() => setPicked(null)} title="Then recording adds a new take (Esc)">
                        <X className="h-3.5 w-3.5" /> Unselect
                      </button>
                      {replacement && (
                        <button type="button" className={button} onClick={undoReplacement}>
                          <RotateCcw className="h-3.5 w-3.5" /> Back to what it was
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  shown && <p className="text-ink-muted">It goes in a new layer above take {numberOf(shown.take.id)}. To record only a part again, press it below.</p>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <label className="flex items-center gap-1.5" title="They are open only while this window is, and nothing is recorded until you press Record. Off, they open when you record.">
                    <input type="checkbox" checked={settings.keepReady} onChange={(e) => changeRecordingSettings({ keepReady: e.target.checked })} /> Keep {nextMode === "camera" ? "camera and mic" : "the mic"} ready
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={settings.countIn} onChange={(e) => changeRecordingSettings({ countIn: e.target.checked })} /> Count 3, 2, 1
                  </label>
                  {settings.keepReady && (
                    <span className={`flex items-center gap-1 ${devices.state === "ready" ? "font-semibold text-ok" : "text-ink-muted"}`} role="status" aria-label="Devices">
                      <span className={`h-1.5 w-1.5 rounded-full bg-current ${devices.state === "opening" ? "animate-pulse" : ""}`} aria-hidden />
                      {devices.state === "ready" ? "Ready" : devices.state === "opening" ? "Opening…" : "Opens when you record"}
                    </span>
                  )}
                </div>
                {checking && <SourceCheck options={nextOptions} />}
                <button type="button" aria-expanded={checking} onClick={() => setChecking((c) => !c)} className="text-accent underline-offset-2 hover:underline">
                  {checking ? "Close the check" : nextMode === "camera" ? "Check my picture and sound" : "Check my sound"}
                </button>
              </>
            ) : phase === "countdown" ? (
              <div className="flex items-center gap-3">
                {rec.countdown > 0 ? (
                  <span className="font-mono text-4xl font-bold text-accent" role="status">
                    {rec.countdown}
                  </span>
                ) : (
                  <span role="status">Opening the {nextMode === "camera" ? "camera and microphone" : "microphone"}…</span>
                )}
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
                  <span className="font-semibold">{job?.replaces ? `A part of take ${job.number}` : `Take ${job?.number ?? ""}`}</span>
                  <span className="font-mono" role="timer">
                    {formatDuration(rec.elapsed)}
                  </span>
                </div>
                <MicMeter monitor={controller.monitor()} advice={false} />
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => void controller.stop()} title="Space" aria-label="Stop recording" className="flex flex-1 items-center justify-center gap-1 rounded border border-danger px-2 py-1.5 font-semibold text-danger">
                    <Square className="h-3.5 w-3.5 fill-current" /> Stop
                  </button>
                  <button type="button" onClick={() => void another()} title={job?.replaces ? "Starts these words again (N)" : "Keeps this take and starts the next one (N)"} className={`${main} flex-1 justify-center`}>
                    <Plus className="h-3.5 w-3.5" /> {job?.replaces ? "Say it again" : "Another take"}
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

          <div className="min-w-0">
            {takes.length === 0 ? (
              <p className="rounded-lg border border-dashed border-edge p-6 text-center text-ink-muted">Read the caption as many times as you like. The takes line up here word for word, and you can use one of them or the best part of each.</p>
            ) : result.length > 0 ? (
              <div className="rounded-lg border border-accent p-2" role="group" aria-label="The result">
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" disabled={!idle} aria-label={playing?.kind === "result" ? "Stop the result" : "Play the result"} title="Space" className={button} onClick={() => (playing?.kind === "result" ? stopPlaying() : playResult())}>
                    {playing?.kind === "result" ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  </button>
                  <span className="font-semibold">{runs.length === 1 ? `Take ${numberOf(runs[0].takeId)}, all of it` : `${runs.length} parts: ${runs.map((p) => `take ${numberOf(p.takeId)}`).join(" + ")}`}</span>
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
            ) : null}
          </div>

          {/* Across the whole width, so the whole caption is in view under one playhead. */}
          {takes.length > 0 && (
            <section aria-label="Compare" className="min-w-0 md:col-span-2">
              <p className="mb-2 text-ink-muted">
                The line is at the same word in every take. Drag it, or press a word. Press a part of a take to hear it, use it there, and pick it to be recorded again. Press it again to unselect it.
              </p>
              {scale && (
                <div className="mb-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="At the line">
                  <button type="button" className={button} disabled={!idle || words.length < 2} onClick={splitAtHead} title="Between the two words nearest to the line (S)">
                    <Scissors className="h-3.5 w-3.5" /> {isSplit ? "Join here" : "Split here"}
                  </button>
                  <button
                    type="button"
                    className={`${button} ${playing?.kind === "each" ? "border-accent text-accent" : ""}`}
                    disabled={!idle || mTakes.length < 2 || !under}
                    onClick={() => (playing?.kind === "each" ? stopPlaying() : playEach(under))}
                    title="Plays the part at the line from each take, one after the other (C)"
                  >
                    <Layers className="h-3.5 w-3.5" /> Compare this part
                  </button>
                  {takes.length > 1 && under && (
                    <span className="flex items-center gap-1" role="radiogroup" aria-label="Take for the part at the line">
                      Use here
                      {takes.map((t) => (
                        <button key={t.id} type="button" role="radio" aria-checked={saidBy(under[0]) === t.id} aria-label={`Use take ${numberOf(t.id)} here`} disabled={!idle || !lined.has(t.id)} onClick={() => pick(t.id, under)} className={saidBy(under[0]) === t.id ? "rounded border border-accent bg-accent px-2 py-1 font-semibold text-accent-ink" : button}>
                          {numberOf(t.id)}
                        </button>
                      ))}
                    </span>
                  )}
                  <span className="ms-auto text-ink-muted">Keys 1 to 9 change the take at the line</span>
                </div>
              )}
              <div className="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-2">
                {/* The names are one column and the lanes the other, so one line can cross every lane. */}
                <ol className="space-y-1.5 pt-11" aria-label="Takes">
                  {layers.map((t) => {
                    const n = numberOf(t.id);
                    const l = mTakeOf(t.id);
                    const heardNow = playing?.kind === "take" && playing.takeId === t.id;
                    const allHis = words.every((_, w) => saidBy(w) === t.id);
                    return (
                      <li key={t.id} className={`flex h-16 flex-col justify-center gap-1 rounded-lg border px-1.5 ${shown?.take.id === t.id ? "border-edge bg-raised" : "border-line bg-ground"}`}>
                        <span className="flex items-center gap-1">
                          <button type="button" className="rounded p-0.5 hover:text-accent disabled:opacity-40" disabled={!l || !idle} aria-label={heardNow ? `Stop take ${n}` : `Play take ${n}`} title="From the line" onClick={() => (heardNow ? stopPlaying() : playTake(t.id))}>
                            {heardNow ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                          </button>
                          <button type="button" className="font-semibold hover:text-accent" title="Stand on this take: a new one goes above it" onClick={() => standOn(t.id)}>
                            Take {n}
                          </button>
                          <button type="button" disabled={!idle} aria-label={`Delete take ${n}`} onClick={() => remove(t.id)} className="ms-auto rounded p-0.5 text-danger hover:bg-surface disabled:opacity-40">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </span>
                        <span className="flex items-center gap-1 text-ink-muted">
                          {t.media.some((m) => m.kind === "camera") ? <Camera className="h-3.5 w-3.5" aria-label="On camera" /> : <Mic className="h-3.5 w-3.5" aria-label="Voice only" />}
                          {l && seconds(montageLength(wholeTake(l, words.length)))}
                        {takes.length > 1 && (
                          <button type="button" disabled={!l || !idle} aria-pressed={allHis} onClick={() => {
                              setPicked(null);
                              pick(t.id, [0, words.length]);
                            }} className={`ms-auto rounded border px-1 text-[11px] text-ink hover:border-accent disabled:opacity-40 ${allHis ? "border-accent text-accent" : "border-edge"}`}>
                            Use all of it
                          </button>
                        )}
                        </span>
                      </li>
                    );
                  })}
                </ol>
                {/* Only a very long caption is wider than this; the playhead then stays in view. */}
                <div ref={scroller} dir={dir} className="overflow-x-auto overflow-y-hidden px-1.5">
                  <div ref={lanes} className="relative space-y-1.5" style={{ minWidth: `${text.length * (small ? 0.42 : 0.5)}rem` }}>
                    {scale && (
                      <div {...scrubbing} className="relative cursor-ew-resize touch-none select-none rounded border border-line bg-ground" style={{ height: "2.375rem" }} aria-label="The caption">
                        {words.map((w, i) => (
                          <span key={i} className={`absolute inset-y-0 flex items-center justify-center whitespace-nowrap ${small ? "text-xs" : "text-sm"} font-semibold ${place >= i && place < i + 1 ? "rounded bg-raised text-accent" : ""}`} style={span(i, i + 1)}>
                            {w}{" "}
                          </span>
                        ))}
                        {/* Which take says the words from here on. */}
                        {takes.length > 1 &&
                          runs.map((p) => (
                            <span key={p.from} className="pointer-events-none absolute top-0 px-0.5 text-[9px] font-bold leading-3 text-accent" style={{ insetInlineStart: `${across(p.from)}%` }} aria-hidden>
                              {numberOf(p.takeId)}
                            </span>
                          ))}
                      </div>
                    )}
                    {layers.map((t) => {
                      const n = numberOf(t.id);
                      const r = readyOf(t.id);
                      const l = mTakeOf(t.id);
                      const pieces = l ? wholeTake(l, words.length) : [];
                      return (
                        <div key={t.id} className="relative h-16" role="group" aria-label={`Parts of take ${n}`}>
                          {r && l && scale ? (
                            parts.map(([a, b]) => {
                              const on = saidBy(a) === t.id;
                              const said = words.slice(a, b).join(" ");
                              const isPicked = selected?.takeId === t.id && selected.words[0] === a;
                              const inside = pieces.filter((p) => p.words[0] < b && p.words[1] > a);
                              const redone = inside.some((p) => p.takeId !== t.id);
                              return (
                                <button
                                  key={a}
                                  type="button"
                                  disabled={!idle}
                                  aria-pressed={on}
                                  aria-label={`Take ${n}: ${said}${isPicked ? ", picked" : ""}${redone ? ", recorded again" : ""}`}
                                  title={`${said} (${seconds(montageLength(montageFrom(pieces, [l], a, b)))})`}
                                  onClick={() => {
                                    if (isPicked) {
                                      stopPlaying();
                                      return setPicked(null);
                                    }
                                    setPicked({ takeId: t.id, words: [a, b] });
                                    pick(t.id, [a, b]);
                                    setHead(a);
                                    playTake(t.id, [a, b]);
                                  }}
                                  style={span(a, b)}
                                  className={`absolute inset-y-0 overflow-hidden rounded border ${on ? "border-accent bg-raised text-accent" : "border-line bg-surface text-ink-muted hover:border-accent"} ${isPicked ? "ring-2 ring-inset ring-danger" : ""}`}
                                >
                                  {inside.map((p) => {
                                    const [from, to] = [Math.max(a, p.words[0]), Math.min(b, p.words[1])];
                                    const width = across(b) - across(a);
                                    return (
                                      <span key={p.words[0]} className="absolute inset-y-0" style={{ insetInlineStart: `${((across(from) - across(a)) / width) * 100}%`, width: `${((across(to) - across(from)) / width) * 100}%` }}>
                                        <Wave db={readyOf(p.takeId)!.heard.db} cuts={lined.get(p.takeId)!.cuts} words={[from, to]} scale={scale} mirror={dir === "rtl"} />
                                      </span>
                                    );
                                  })}
                                  <span className="absolute start-1 top-0.5 flex items-center gap-0.5 text-[10px] font-bold leading-3" aria-hidden>
                                    {n}
                                    {redone && <RotateCcw className="h-2.5 w-2.5" />}
                                  </span>
                                  {on && <Check className="absolute end-1 top-1 h-3 w-3" aria-hidden />}
                                </button>
                              );
                            })
                          ) : (
                            <p className="flex h-full items-center justify-center text-ink-muted">{loading ? "Reading the take…" : "This take has no sound that can be read."}</p>
                          )}
                          {r && (
                            <span className="pointer-events-none absolute bottom-0.5 start-1">
                              <Facts ready={r} />
                            </span>
                          )}
                        </div>
                      );
                    })}
                    {scale && (
                      <div
                        {...scrubbing}
                        role="slider"
                        tabIndex={0}
                        aria-label="Playhead"
                        aria-valuemin={0}
                        aria-valuemax={words.length}
                        aria-valuenow={Math.round(place * 10) / 10}
                        aria-valuetext={words[Math.min(words.length - 1, Math.floor(place))]}
                        className="group absolute inset-y-0 z-10 !mt-0 w-3 cursor-ew-resize touch-none"
                        style={{ insetInlineStart: `calc(${across(place)}% - 0.375rem)` }}
                      >
                        <span className="absolute inset-y-0 start-1/2 w-0.5 -translate-x-1/2 bg-danger rtl:translate-x-1/2" aria-hidden />
                        <span className="absolute inset-x-0 top-0 h-3 bg-danger" style={{ clipPath: "polygon(0 0, 100% 0, 50% 100%)" }} aria-hidden />
                      </div>
                    )}
                  </div>
              </div>
              </div>
            </section>
          )}
        </div>
    </div>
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

/** Bars across the whole width; a part draws its share of them. */
const BARS = 220;
/** The loudness of some words of a take, each word as wide as it is in the text above it. */
function Wave({ db, cuts, words: [a, b], scale, mirror }: { db: number[]; cuts: number[]; words: [number, number]; scale: number[]; mirror: boolean }) {
  const bars = Math.max(4, Math.round((scale[b] - scale[a]) * BARS));
  const path = useMemo(() => {
    let w = a;
    const momentOf = (i: number) => {
      const x = scale[a] + (i / bars) * (scale[b] - scale[a]);
      while (w < b - 1 && scale[w + 1] <= x) w++;
      return cuts[w] + Math.min(1, (x - scale[w]) / (scale[w + 1] - scale[w])) * (cuts[w + 1] - cuts[w]);
    };
    const edges = Array.from({ length: bars + 1 }, (_, i) => momentOf(i) / 20);
    return Array.from({ length: bars }, (_, i) => {
      let top = -100;
      for (let n = Math.floor(edges[i]); n < Math.max(edges[i] + 1, edges[i + 1]); n++) top = Math.max(top, db[n] ?? -100);
      const tall = Math.min(1, Math.max(0.04, (top + 60) / 54)) * 28;
      return `M${mirror ? bars - i - 0.5 : i + 0.5} ${16 - tall / 2}v${tall}`;
    }).join("");
  }, [db, cuts, a, b, scale, mirror, bars]);
  return (
    <svg viewBox={`0 0 ${bars} 32`} preserveAspectRatio="none" className="h-full w-full py-2" aria-hidden>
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
