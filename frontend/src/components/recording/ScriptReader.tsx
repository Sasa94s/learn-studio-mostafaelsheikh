"use client";

/**
 * The script reader (teleprompter): shows the lesson's script full screen while the camera and
 * microphone, or the microphone alone, record. The text scrolls at a set pace, waits while the
 * reader is silent, or moves line by line. When the take stops it can be watched, recorded
 * again, or put on the timeline, with captions made from the script if wanted.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Circle, Pause, Play, Plus, RotateCcw, Square, X } from "lucide-react";
import { requestMotionCapture } from "@/lib/avatars/captureRequest";
import { useBusyWork } from "@/components/project/busyWork";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { newCaptionTrackId, writeCaptionTrack } from "@/lib/captions/timeline";
import { newCaptionTrack } from "@/lib/captions/track";
import { DEFAULT_CUE_RULES } from "@/lib/captions/words";
import { getMediaStore } from "@/lib/media/localStore";
import { newId } from "@/lib/timeline";
import {
  MAX_FONT_PX,
  MAX_WPM,
  MIN_FONT_PX,
  MIN_WPM,
  ScriptLog,
  VoiceGate,
  advance,
  clampPosition,
  clampWpm,
  cuesFromScript,
  defaultSource,
  lineAt,
  linesFromText,
  loadScriptTrack,
  measureScript,
  parsePrompterSettings,
  remainingMs,
  scriptDirection,
  scriptSources,
  stepLine,
  type FollowMode,
  type Framing,
  type PrompterSettings,
} from "@/lib/recording/prompter";
import { cameraConstraints, describeCaptureError, micConstraints } from "@/lib/recording/session";
import type { RecordedTake } from "@/lib/recording/take";
import type { LayoutPresetId } from "@/lib/recording/layouts";
import { TakePreview } from "./TakePreview";
import { requestDevicePermissions } from "./recordingController";
import { formatDuration, useRecording } from "./useRecording";

export type ReaderMode = "video" | "voice";

const SETTINGS_KEY = "learn-studio.prompter.v1";
const OWN_TEXT = "own";
/** Where the line being read sits, from the top of the text area: high, so the eyes stay near the camera. */
const READ_AT = 0.24;

interface Props {
  mode: ReaderMode;
  cameraId?: string;
  micId?: string;
  devices: MediaDeviceInfo[];
  onDevices: (patch: { cameraId?: string; micId?: string }) => void;
  /** The preset's `maxCharsPerCaptionLine`. */
  maxCharsPerLine: number;
  onClose: () => void;
}

const stopStream = (s: MediaStream | null) => s?.getTracks().forEach((t) => t.stop());

const isField = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  return !!el && ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
};

export function ScriptReader({ mode, cameraId, micId, devices, onDevices, maxCharsPerLine, onClose }: Props) {
  const rec = useRecording();
  useBusyWork("The script reader");
  const { controller, phase, lastTake } = rec;
  const { lesson, scene } = useStudioScene();
  const [settings, setSettings] = useState<PrompterSettings>(() => parsePrompterSettings(window.localStorage.getItem(SETTINGS_KEY)));
  const sources = useMemo(() => scriptSources(lesson), [lesson]);
  const [sourceId, setSourceId] = useState<string>(() => defaultSource(sources, scene) ?? OWN_TEXT);
  const ownText = settings.ownText[lesson?.id ?? ""] ?? "";
  const [editing, setEditing] = useState(sourceId === OWN_TEXT && !ownText);
  const source = sources.find((s) => s.id === sourceId);
  const script = useMemo(() => measureScript(source ? source.lines : linesFromText(ownText)), [source, ownText]);
  const dir = scriptDirection(script.lines);
  const [take, setTake] = useState<RecordedTake | null>(null);
  const [layout, setLayout] = useState<LayoutPresetId>("camera-only");
  const [hidePresenter, setHidePresenter] = useState(mode === "video");
  const [rehearsing, setRehearsing] = useState(false);
  const [current, setCurrent] = useState(0);
  const [preview, setPreview] = useState<MediaStream | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);

  const live = phase === "countdown" || phase === "recording" || phase === "paused";
  const idle = phase === "idle" && !take;
  const camera = live ? controller.stream("camera") : preview;
  const mic = live ? controller.stream("mic") : preview;

  const position = useRef(0);
  const log = useRef<ScriptLog | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const lineEls = useRef<(HTMLElement | null)[]>([]);
  const levelBar = useRef<HTMLSpanElement>(null);
  const analyser = useRef<AnalyserNode | null>(null);
  const video = useRef<HTMLVideoElement>(null);

  const setOpt = (patch: Partial<PrompterSettings>) => setSettings((s) => ({ ...s, ...patch }));

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      /* storage full or blocked: the settings still work for this visit */
    }
  }, [settings]);

  // Another script starts from its beginning.
  useEffect(() => {
    position.current = 0;
    setRehearsing(false);
  }, [script]);

  // The self view and level meter before recording. The recording opens its own streams.
  const wantsPreview = !take && !live && phase !== "saving";
  useEffect(() => {
    if (!wantsPreview) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    void (async () => {
      const refused = await requestDevicePermissions({ camera: mode === "video", mic: true });
      if (cancelled) return;
      if (refused) return setDeviceError(refused);
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: mode === "video" ? (cameraConstraints(cameraId) as MediaTrackConstraints) : false,
          audio: micConstraints(micId) as MediaTrackConstraints,
        });
        if (cancelled) return stopStream(stream);
        setDeviceError(null);
        setPreview(stream);
      } catch (err) {
        if (!cancelled) setDeviceError(describeCaptureError(err, mode === "video" ? "Camera and microphone" : "Microphone"));
      }
    })();
    return () => {
      cancelled = true;
      stopStream(stream);
      setPreview(null);
    };
  }, [wantsPreview, mode, cameraId, micId]);

  useEffect(() => {
    if (video.current && video.current.srcObject !== camera) video.current.srcObject = camera;
  }, [camera]);

  useEffect(() => {
    if (!mic || mic.getAudioTracks().length === 0) return;
    const ctx = new AudioContext();
    const node = ctx.createAnalyser();
    node.fftSize = 1024;
    ctx.createMediaStreamSource(mic).connect(node);
    analyser.current = node;
    return () => {
      analyser.current = null;
      void ctx.close();
    };
  }, [mic]);

  // One loop moves the text, notes the line being read and draws the mic level.
  const moving = phase === "recording" || (idle && rehearsing);
  const loop = useRef({ script, settings, phase, moving });
  loop.current = { script, settings, phase, moving };
  useEffect(() => {
    const gate = new VoiceGate();
    const samples = new Float32Array(1024);
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const { script: s, settings: o, phase: p, moving: m } = loop.current;
      const dt = now - last;
      last = now;
      let level = 0;
      if (analyser.current) {
        analyser.current.getFloatTimeDomainData(samples);
        level = Math.sqrt(samples.reduce((n, v) => n + v * v, 0) / samples.length);
      }
      const speaking = gate.feed(level, now);
      if (levelBar.current) levelBar.current.style.width = `${Math.min(100, Math.sqrt(level) * 180)}%`;
      if (m && (o.follow === "steady" || (o.follow === "voice" && speaking))) {
        position.current = advance(s, position.current, dt, o.wpm);
        if (p !== "recording" && position.current >= s.total) setRehearsing(false);
      }
      if (p === "recording") log.current?.mark(position.current, controller.elapsed());
      const { index, fraction } = lineAt(s, position.current);
      setCurrent(index);
      const el = lineEls.current[index];
      if (el && viewport.current && strip.current) {
        const y = viewport.current.clientHeight * READ_AT - (el.offsetTop + fraction * el.offsetHeight);
        strip.current.style.transform = `translateY(${y}px)`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [controller]);

  // A finished take is shown here first, also when a device stopped by itself.
  useEffect(() => {
    if (!lastTake) return;
    setTake(lastTake);
    controller.clearLastTake();
  }, [lastTake, controller]);

  const start = () => {
    if (!idle || script.total === 0) return;
    setRehearsing(false);
    setEditing(false);
    if (position.current >= script.total) position.current = 0;
    log.current = new ScriptLog(script, { wordsPerMinute: settings.wpm, conceptId: source?.conceptId });
    void controller.start({ screen: false, camera: mode === "video", mic: true, systemAudio: false, cursor: false, cameraId, micId }, 3, log.current);
  };

  const recordAgain = () => {
    position.current = 0;
    setTake(null);
  };

  const move = (step: 1 | -1) => {
    position.current = stepLine(script, position.current, step);
  };

  const togglePlay = () => {
    if (phase === "recording") controller.pause();
    else if (phase === "paused") controller.resume();
    else if (idle) {
      if (position.current >= script.total) position.current = 0;
      setRehearsing((r) => !r);
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (take || isField(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    const act: Record<string, () => void> = {
      Space: togglePlay,
      ArrowDown: () => move(1),
      ArrowUp: () => move(-1),
      Equal: () => setOpt({ wpm: clampWpm(settings.wpm + 5) }),
      NumpadAdd: () => setOpt({ wpm: clampWpm(settings.wpm + 5) }),
      Minus: () => setOpt({ wpm: clampWpm(settings.wpm - 5) }),
      NumpadSubtract: () => setOpt({ wpm: clampWpm(settings.wpm - 5) }),
      // Escape never ends a running take.
      Escape: () => (phase === "countdown" ? controller.cancel() : idle ? onClose() : undefined),
    };
    // Keep every key away from the canvas behind; Tab and Enter still work the buttons.
    e.stopImmediatePropagation();
    if (!act[e.code]) return;
    e.preventDefault();
    if (!e.repeat || e.code !== "Space") act[e.code]();
  };
  const keyHandler = useRef(onKey);
  keyHandler.current = onKey;
  useEffect(() => {
    const fn = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener("keydown", fn, true);
    return () => window.removeEventListener("keydown", fn, true);
  }, []);

  const onWheel = (e: React.WheelEvent) => {
    const el = lineEls.current[current];
    if (!el || current < 0) return;
    const words = script.offsets[current + 1] - script.offsets[current];
    position.current = clampPosition(script, position.current + (e.deltaY * words) / Math.max(1, el.offsetHeight));
  };

  const addToTimeline = async () => {
    if (!take) return;
    setPlacing(true);
    const track = settings.captions && take.script ? await loadScriptTrack(getMediaStore(), take.script) : null;
    rec.place(take, { layout, keepLayers: true, hidePresenter }, (s, atMs) =>
      track
        ? writeCaptionTrack(
            s,
            newCaptionTrack({
              id: newCaptionTrackId(),
              language: track.language,
              label: track.language.startsWith("ar") ? "العربية (script)" : "English (script)",
              origin: "manual",
              cues: cuesFromScript(track, atMs, { ...DEFAULT_CUE_RULES, maxCharsPerLine }, newId("cue")),
            })
          )
        : s
    );
    onClose();
  };

  const cameras = devices.filter((d) => d.kind === "videoinput");
  const mics = devices.filter((d) => d.kind === "audioinput");
  const error = rec.error ?? deviceError;
  const field = "rounded border border-edge bg-ground px-2 py-1 text-ink";
  const button = "flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent disabled:opacity-40";

  const deviceMenu = (label: string, list: MediaDeviceInfo[], value: string | undefined, onChange: (id: string | undefined) => void) =>
    list.length > 1 ? (
      <select aria-label={label} className={`${field} max-w-44`} value={value ?? ""} disabled={!idle} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">Default {label.toLowerCase()}</option>
        {list.map((d, i) => (
          <option key={d.deviceId || i} value={d.deviceId}>
            {d.label || `${label} ${i + 1}`}
          </option>
        ))}
      </select>
    ) : null;

  return createPortal(
    <div className="fixed inset-0 z-[160] flex flex-col bg-black text-xs" role="dialog" aria-modal="true" aria-label="Script reader" data-no-record>
      <header className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2 text-ink">
        <span className="font-semibold">{mode === "video" ? "Record me on video" : "Record my voice"}</span>
        <select
          aria-label="Script"
          className={`${field} max-w-80`}
          value={sourceId}
          disabled={!idle}
          onChange={(e) => {
            setSourceId(e.target.value);
            setEditing(e.target.value === OWN_TEXT && !ownText);
          }}
        >
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
          <option value={OWN_TEXT}>My own text</option>
        </select>
        {sourceId === OWN_TEXT && (
          <button type="button" className={button} disabled={!idle} onClick={() => setEditing((e) => !e)}>
            {editing ? "Done" : "Edit text"}
          </button>
        )}
        {mode === "video" && deviceMenu("Camera", cameras, cameraId, (id) => onDevices({ cameraId: id }))}
        {deviceMenu("Microphone", mics, micId, (id) => onDevices({ micId: id }))}
        <span className="flex items-center gap-1 text-ink-muted" title="Microphone level">
          Mic
          <span className="h-1.5 w-20 overflow-hidden rounded-full bg-line">
            <span ref={levelBar} className="block h-full bg-ok" style={{ width: 0 }} />
          </span>
        </span>
        <button type="button" aria-label="Close the script reader" title={idle ? "Close (Esc)" : "Stop the recording first"} disabled={!idle} onClick={onClose} className="ms-auto rounded p-1 text-ink hover:bg-raised disabled:opacity-40">
          <X className="h-4 w-4" />
        </button>
      </header>

      <div className="relative min-h-0 flex-1">
        {editing ? (
          <div className="mx-auto flex h-full max-w-3xl flex-col gap-2 p-6">
            <label htmlFor="prompter-own-text" className="text-white/80">
              {sources.length ? "Your own text. " : "This lesson has no script yet. Write it in the lesson editor, or put your own text here. "}
              Each line break starts a new line to read. It is kept in this browser.
            </label>
            <textarea
              id="prompter-own-text"
              dir="auto"
              autoFocus
              className="min-h-0 flex-1 resize-none rounded-lg border border-edge bg-surface p-3 text-base text-ink"
              value={ownText}
              onChange={(e) => setOpt({ ownText: { ...settings.ownText, [lesson?.id ?? ""]: e.target.value } })}
            />
          </div>
        ) : (
          <div ref={viewport} className="absolute inset-0 overflow-hidden" onWheel={onWheel} style={{ transform: settings.mirrorText ? "scaleX(-1)" : undefined }}>
            <div className="pointer-events-none absolute inset-x-0 z-10 flex justify-between px-2 text-accent" style={{ top: `${READ_AT * 100}%` }} aria-hidden>
              <span>▶</span>
              <span>◀</span>
            </div>
            <div ref={strip} dir={dir} className="relative mx-auto max-w-4xl px-10 text-white will-change-transform">
              {script.lines.map((l, i) => (
                <button
                  key={i}
                  type="button"
                  ref={(el) => {
                    lineEls.current[i] = el;
                  }}
                  aria-current={i === current ? "true" : undefined}
                  title="Read from here"
                  onClick={(e) => {
                    position.current = script.offsets[i];
                    e.currentTarget.blur();
                  }}
                  className={`block w-full pb-[0.6em] text-start font-semibold leading-relaxed transition-opacity ${i === current ? "" : i < current ? "opacity-30" : "opacity-60"}`}
                  style={{ fontSize: settings.fontPx }}
                >
                  {settings.showNotes && l.note && (
                    <span dir="auto" className="block text-sm font-normal text-white/70">
                      {l.label ? `${l.label}: ` : ""}
                      {l.note}
                    </span>
                  )}
                  {l.text}
                </button>
              ))}
            </div>
          </div>
        )}

        {mode === "video" && !take && (
          <div className={`absolute left-3 top-3 overflow-hidden rounded-lg border border-edge bg-black ${settings.framing === "none" ? "w-56" : "w-80"}`}>
            <video ref={video} autoPlay muted playsInline className="block aspect-video w-full -scale-x-100 object-cover" aria-label="Your camera" />
            {settings.framing !== "none" && <FramingGuide framing={settings.framing} />}
          </div>
        )}
        {phase === "countdown" && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/50 text-9xl font-bold text-white" role="status">
            {rec.countdown}
          </div>
        )}
      </div>

      {/* Room on the left: the development preview draws its own button in that corner. */}
      <footer className="space-y-2 border-t border-line bg-surface py-2 pe-3 ps-16 text-ink">
        {error && (
          <p className="rounded border border-danger px-2 py-1 text-danger" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2">
            {idle && (
              <>
                <button
                  type="button"
                  onClick={start}
                  disabled={script.total === 0 || editing || !!deviceError}
                  title={script.total === 0 ? "There is no text to read yet" : "Start after a 3 second countdown"}
                  className="flex items-center gap-1.5 rounded-full bg-danger px-3 py-1.5 font-semibold text-white disabled:opacity-40"
                >
                  <Circle className="h-3.5 w-3.5 fill-current" /> Record
                </button>
                <button type="button" onClick={togglePlay} disabled={script.total === 0 || editing} title="Scroll without recording (Space)" className={button}>
                  {rehearsing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {rehearsing ? "Pause" : "Rehearse"}
                </button>
                <button type="button" onClick={() => (position.current = 0)} className={button}>
                  <RotateCcw className="h-3.5 w-3.5" /> From the start
                </button>
              </>
            )}
            {phase === "countdown" && (
              <button type="button" onClick={() => controller.cancel()} className={button}>
                Cancel
              </button>
            )}
            {rec.live && (
              <>
                <span className={`h-2 w-2 rounded-full bg-danger ${phase === "recording" ? "animate-pulse" : ""}`} aria-hidden />
                <span className="font-semibold">{phase === "paused" ? "Paused" : "Recording"}</span>
                <span className="font-mono" role="timer">
                  {formatDuration(rec.elapsed)}
                </span>
                <button type="button" onClick={togglePlay} title="Space" className={button}>
                  {phase === "recording" ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {phase === "recording" ? "Pause" : "Resume"}
                </button>
                <button type="button" onClick={() => void controller.stop()} className="flex items-center gap-1 rounded border border-danger px-2 py-1 text-danger">
                  <Square className="h-3.5 w-3.5 fill-current" /> Stop
                </button>
              </>
            )}
            {phase === "saving" && <span className="text-ink-muted">Saving the take on this device…</span>}
          </div>

          <label className="flex items-center gap-1.5">
            Text moves
            <select className={field} value={settings.follow} onChange={(e) => setOpt({ follow: e.target.value as FollowMode })}>
              <option value="steady">At a steady pace</option>
              <option value="voice">Only while I speak</option>
              <option value="manual">When I press ↓</option>
            </select>
          </label>
          {settings.follow !== "manual" && (
            <label className="flex items-center gap-1.5" title="+ and - change the pace">
              Pace
              <input type="range" min={MIN_WPM} max={MAX_WPM} step={5} value={settings.wpm} onChange={(e) => setOpt({ wpm: clampWpm(Number(e.target.value)) })} />
              <span className="w-44 whitespace-nowrap text-ink-muted">
                {settings.wpm} words/min · {formatDuration(remainingMs(script, script.offsets[Math.max(0, current)] ?? 0, settings.wpm))} left
              </span>
            </label>
          )}
          <label className="flex items-center gap-1.5">
            Size
            <input type="range" min={MIN_FONT_PX} max={MAX_FONT_PX} step={2} value={settings.fontPx} onChange={(e) => setOpt({ fontPx: Number(e.target.value) })} />
          </label>
          {mode === "video" && (
            <label className="flex items-center gap-1.5" title="A guide over your self view. It is not recorded.">
              Framing guide
              <select className={field} value={settings.framing} onChange={(e) => setOpt({ framing: e.target.value as Framing })}>
                <option value="none">None</option>
                <option value="waist">Waist up, with hands</option>
                <option value="full">Full body</option>
              </select>
            </label>
          )}
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={settings.showNotes} onChange={(e) => setOpt({ showNotes: e.target.checked })} /> Visual notes
          </label>
          <label className="flex items-center gap-1.5" title="For a glass prompter in front of the camera">
            <input type="checkbox" checked={settings.mirrorText} onChange={(e) => setOpt({ mirrorText: e.target.checked })} /> Mirror text
          </label>
          <span className="text-ink-muted">Space {live ? "pauses" : "rehearses"} · ↑ ↓ change line · click a line to read from it</span>
        </div>
      </footer>

      {take && (
        <TakePreview
          take={take}
          layout={layout}
          mirror={false}
          onClose={recordAgain}
          footer={
            <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3 text-xs text-ink">
              {mode === "video" && (
                <label className="flex items-center gap-1.5">
                  On the stage
                  <select className={field} value={layout} onChange={(e) => {
                      const next = e.target.value as LayoutPresetId;
                      setLayout(next);
                      setHidePresenter(next === "camera-only");
                    }}>
                    <option value="camera-only">Fill the stage</option>
                    <option value="screen-focused">Small, in a corner</option>
                  </select>
                </label>
              )}
              {mode === "video" && (
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={hidePresenter} onChange={(e) => setHidePresenter(e.target.checked)} /> Hide the avatar while I am on screen
                </label>
              )}
              {take.script && (
                <label className="flex items-center gap-1.5" title="Line times come from the scrolling, so check them in the Captions panel">
                  <input type="checkbox" checked={settings.captions} onChange={(e) => setOpt({ captions: e.target.checked })} /> Add captions from the script (estimated times)
                </label>
              )}
              <div className="ms-auto flex gap-2">
                {take.media.some((m) => m.kind === "camera") && (
                  <button type="button" className={button} onClick={() => requestMotionCapture(take.id)}>
                    Make animation script
                  </button>
                )}
                <button type="button" className={button} onClick={recordAgain}>
                  <RotateCcw className="h-3.5 w-3.5" /> Record again
                </button>
                <button type="button" className={button} title="The take stays under Takes on this device" onClick={onClose}>
                  Keep for later
                </button>
                <button
                  type="button"
                  disabled={!rec.canPlace || placing}
                  title={rec.canPlace ? "Add to the timeline at the playhead" : "Pick a lesson you can edit first"}
                  onClick={() => void addToTimeline()}
                  className="flex items-center gap-1 rounded bg-accent px-3 py-1 font-semibold text-white disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" /> Add to the timeline
                </button>
              </div>
            </div>
          }
        />
      )}
    </div>,
    document.body
  );
}

/** Where the head and body should be, drawn over the self view. Only a guide: it is never recorded. */
function FramingGuide({ framing }: { framing: Exclude<Framing, "none"> }) {
  return (
    <svg viewBox="0 0 160 90" className="pointer-events-none absolute inset-0 h-full w-full text-white" fill="none" stroke="currentColor" strokeWidth={0.8} strokeDasharray="3 2" aria-hidden>
      {framing === "waist" ? (
        <>
          <ellipse cx={80} cy={24} rx={11} ry={14} />
          <path d="M50 90 V58 Q50 44 80 42 Q110 44 110 58 V90" />
          <rect x={28} y={42} width={104} height={46} rx={4} opacity={0.6} />
        </>
      ) : (
        <>
          <ellipse cx={80} cy={13} rx={5} ry={6.5} />
          <path d="M68 50 V28 Q68 22 80 21 Q92 22 92 28 V50 M73 48 V84 M87 48 V84" />
          <rect x={46} y={4} width={68} height={82} rx={4} opacity={0.6} />
        </>
      )}
    </svg>
  );
}
