"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, Check, Mic, Monitor, Play, Volume2 } from "lucide-react";
import { MediaBox } from "@/components/workspace/MediaBox";
import { cameraRequest, micRequest, readyDevices } from "@/lib/recording/devices";
import { PICTURE_ADVICE, pictureVerdict, type PictureVerdict } from "@/lib/recording/picture";
import { SOURCE_LABELS, describeCaptureError, type RecordingOptions, type SourceKind } from "@/lib/recording/session";
import { MicMeter, useMicMonitor } from "./MicMeter";
import { requestDevicePermissions } from "./recordingController";
import type { ScreenTest } from "./useScreenTest";

const ICONS: Record<SourceKind, typeof Monitor> = { screen: Monitor, camera: Camera, mic: Mic, "system-audio": Volume2 };
const TEST_MS = 5000;
/** Quieter than this at its loudest, nothing was played. */
const HEARD_DB = -60;

/** null while a test has nothing to say yet. */
type Result = "works" | "problem" | null;

const button = "rounded border border-edge px-2 py-1 text-ink hover:border-accent disabled:opacity-40";

/** Opens the camera or the microphone for its test, the way a recording opens it. */
function useDeviceTest(kind: "camera" | "mic", on: boolean, options: RecordingOptions): { stream: MediaStream | null; error: string | null } {
  const [got, setGot] = useState<{ stream: MediaStream | null; error: string | null }>({ stream: null, error: null });
  const request = JSON.stringify(kind === "camera" ? cameraRequest(options) : micRequest(options));
  useEffect(() => {
    if (!on) return;
    let live = true;
    let opened: MediaStream | null = null;
    const label = SOURCE_LABELS[kind];
    void (async () => {
      try {
        const refused = await requestDevicePermissions({ camera: kind === "camera", mic: kind === "mic" });
        if (!live) return;
        if (refused) return setGot({ stream: null, error: refused });
        opened = (await readyDevices().take(JSON.parse(request))) as unknown as MediaStream;
        if (!live) return opened.getTracks().forEach((t) => t.stop());
        opened.getTracks()[0]?.addEventListener("ended", () => live && setGot({ stream: null, error: `${label}: the device was disconnected.` }));
        setGot({ stream: opened, error: null });
      } catch (err) {
        if (live) setGot({ stream: null, error: describeCaptureError(err, label) });
      }
    })();
    return () => {
      live = false;
      opened?.getTracks().forEach((t) => t.stop());
      setGot({ stream: null, error: null });
    };
  }, [kind, on, request]);
  return got;
}

function Advice({ bad, good, children }: { bad: boolean; good: boolean; children: React.ReactNode }) {
  return (
    <p role="status" className={`flex items-start gap-1 text-[11px] ${bad ? "text-danger" : good ? "text-ok" : "text-ink-muted"}`}>
      {bad ? <AlertTriangle className="mt-px h-3 w-3 shrink-0" aria-hidden /> : good ? <Check className="mt-px h-3 w-3 shrink-0" aria-hidden /> : null}
      {children}
    </p>
  );
}

/** The live picture of the camera or the shared screen, and whether it can be used. */
function PictureTest({ kind, stream, onResult }: { kind: "camera" | "screen"; stream: MediaStream | null; onResult: (r: Result) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [verdict, setVerdict] = useState<PictureVerdict>("waiting");
  const [size, setSize] = useState("");

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.srcObject = stream;
    setVerdict("waiting");
    setSize("");
    if (!stream) return;
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [32, 18];
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const look = setInterval(() => {
      if (!ctx || el.readyState < 2 || !el.videoWidth) return;
      ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
      setVerdict(pictureVerdict(ctx.getImageData(0, 0, canvas.width, canvas.height).data, kind));
      setSize(`${el.videoWidth} × ${el.videoHeight}`);
    }, 400);
    return () => clearInterval(look);
  }, [stream, kind]);

  const told = useRef(onResult);
  told.current = onResult;
  useEffect(() => void told.current(verdict === "waiting" ? null : verdict === "good" ? "works" : "problem"), [verdict]);

  return (
    <>
      <MediaBox name={kind === "camera" ? "your camera" : "the shared screen"} id={`check-${kind}`}>
        <video ref={video} autoPlay muted playsInline aria-label={kind === "camera" ? "Your camera" : "What will be recorded"} className={`h-full w-full bg-black ${kind === "camera" ? "-scale-x-100 object-cover" : "object-contain"}`} />
      </MediaBox>
      <div className="flex items-start justify-between gap-2">
        <Advice bad={verdict === "black" || verdict === "dark"} good={verdict === "good"}>
          {PICTURE_ADVICE[kind][verdict]}
        </Advice>
        <span className="shrink-0 text-[10px] text-ink-muted" dir="ltr">
          {size}
        </span>
      </div>
    </>
  );
}

/** A short sound of our own, so there is something for the system audio to hear. */
function beep() {
  const ctx = new AudioContext();
  const tone = new OscillatorNode(ctx, { frequency: 440 });
  const gain = new GainNode(ctx, { gain: 0 });
  gain.gain.linearRampToValueAtTime(0.15, ctx.currentTime + 0.05);
  gain.gain.setValueAtTime(0.15, ctx.currentTime + 1);
  gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.1);
  tone.connect(gain).connect(ctx.destination);
  tone.start();
  tone.stop(ctx.currentTime + 1.2);
  tone.onended = () => void ctx.close();
}

/** The live level of the microphone or the system audio, and a short recording that is played back. */
function SoundTest({ kind, stream, canBeep, onResult }: { kind: "mic" | "system-audio"; stream: MediaStream | null; canBeep?: boolean; onResult: (r: Result) => void }) {
  const monitor = useMicMonitor(stream);
  const [step, setStep] = useState<"idle" | "recording" | "playing">("idle");
  const [left, setLeft] = useState(0);
  const [clip, setClip] = useState<AudioBuffer | null>(null);
  const [heard, setHeard] = useState(false);
  const told = useRef(onResult);
  told.current = onResult;
  const mic = kind === "mic";

  useEffect(() => {
    setStep("idle");
    setClip(null);
    setHeard(false);
    if (!monitor || mic) return;
    const id = setInterval(() => {
      if (!monitor.readings.some((r) => r.peakDb > HEARD_DB)) return;
      clearInterval(id);
      setHeard(true);
      told.current("works");
    }, 200);
    return () => clearInterval(id);
  }, [monitor, mic]);

  // The test records for five seconds, then plays by itself.
  useEffect(() => {
    if (step !== "recording" || !monitor) return;
    const endAt = performance.now() + TEST_MS;
    setLeft(TEST_MS / 1000);
    const id = setInterval(() => {
      const ms = endAt - performance.now();
      if (ms > 0) return setLeft(Math.ceil(ms / 1000));
      const made = monitor.lastClip(TEST_MS);
      setClip(made);
      setStep(made ? "playing" : "idle");
    }, 100);
    return () => clearInterval(id);
  }, [step, monitor]);
  useEffect(() => {
    if (step !== "playing" || !clip || !monitor) return;
    const id = setTimeout(() => setStep("idle"), monitor.play(clip));
    return () => {
      clearTimeout(id);
      monitor.stopPlaying();
    };
  }, [step, clip, monitor]);

  return (
    <>
      <MicMeter monitor={monitor} advice={mic} onVerdict={mic ? (v) => onResult(v === "waiting" ? null : v === "good" ? "works" : "problem") : undefined} />
      {!mic && (
        <Advice bad={false} good={heard}>
          {heard ? "The computer's sound is coming in." : canBeep ? "No sound yet. Play something, or press Play a test sound." : "No sound yet. Play something in what you shared."}
        </Advice>
      )}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={button} disabled={!monitor || step !== "idle"} onClick={() => setStep("recording")}>
          {step === "recording" ? `Recording the test… ${left}` : step === "playing" ? "Playing your test…" : mic ? "Record a 5 second test" : "Record 5 seconds of it"}
        </button>
        <button type="button" className={`${button} flex items-center gap-1`} disabled={!clip || step !== "idle"} onClick={() => setStep("playing")}>
          <Play className="h-3 w-3" aria-hidden /> Play it again
        </button>
        {canBeep && (
          <button type="button" className={button} disabled={!monitor} onClick={beep}>
            Play a test sound
          </button>
        )}
      </div>
    </>
  );
}

function DeviceTest({ kind, options, onResult, onError }: { kind: "camera" | "mic"; options: RecordingOptions; onResult: (r: Result) => void; onError: () => void }) {
  const { stream, error } = useDeviceTest(kind, true, options);
  const told = useRef(onError);
  told.current = onError;
  useEffect(() => void (error && told.current()), [error]);
  if (error) return <p className="text-danger" role="alert">{error}</p>;
  return kind === "camera" ? <PictureTest kind="camera" stream={stream} onResult={onResult} /> : <SoundTest kind="mic" stream={stream} onResult={onResult} />;
}

interface Props {
  options: RecordingOptions;
  /** How the screen is shared for its test; without one the screen is not tested here. */
  screen?: ScreenTest;
  /** The screen or window picked in the Mac app. */
  screenId?: string | null;
  /** In the Mac app the system audio hears the studio too. */
  hearsStudio?: boolean;
  /** Something records, or is about to: every test closes. */
  disabled?: boolean;
}

/**
 * A test for every input the recording uses, before it starts: the screen and the camera are seen live, the microphone and the
 * system audio are heard back. Nothing opens by itself and nothing is saved.
 */
export function InputTests({ options, screen, screenId, hearsStudio, disabled = false }: Props) {
  const kinds = (["screen", "camera", "mic", "system-audio"] as const).filter((k) => (k === "screen" ? options.screen && screen : k === "system-audio" ? options.systemAudio && options.screen && screen : options[k]));
  const [on, setOn] = useState<SourceKind[]>([]);
  // What each test found, for the device it was found with.
  const [found, setFound] = useState<Partial<Record<SourceKind, { of: string; result: Exclude<Result, null> }>>>({});
  const of: Record<SourceKind, string> = { screen: screenId ?? "", "system-audio": screenId ?? "", camera: options.cameraId ?? "", mic: `${options.micId ?? ""} ${!!options.micCleanup}` };
  const sharing = screen?.state === "on" || screen?.state === "opening";
  const isOn = (k: SourceKind) => (k === "screen" || k === "system-audio" ? sharing : on.includes(k));
  const result = (k: SourceKind) => (r: Result) => r && setFound((f) => (f[k]?.of === of[k] && f[k]?.result === r ? f : { ...f, [k]: { of: of[k], result: r } }));

  const list = kinds.join(" ");
  useEffect(() => setOn((now) => (disabled ? [] : now.filter((k) => list.split(" ").includes(k)))), [list, disabled]);
  const closeScreen = screen?.close;
  useEffect(() => {
    if (disabled) closeScreen?.();
  }, [disabled, closeScreen]);

  const start = (which: readonly SourceKind[]) => {
    setOn((now) => [...new Set([...now, ...which.filter((k) => k === "camera" || k === "mic")])]);
    if (which.some((k) => k === "screen" || k === "system-audio") && !sharing) screen?.open();
  };
  const stop = (which: readonly SourceKind[]) => {
    setOn((now) => now.filter((k) => !which.includes(k)));
    if (which.some((k) => k === "screen" || k === "system-audio")) screen?.close();
  };
  const all = kinds.every(isOn);
  const noSystemAudio = screen?.state === "on" && !screen.stream?.getAudioTracks().length;

  if (!kinds.length) return null;
  return (
    <section aria-label="Test before recording" className="rounded-lg border border-line bg-ground">
      <div className="flex items-center justify-between gap-2 px-2 py-1.5">
        <h3 className="font-semibold text-ink">Test before recording</h3>
        {kinds.length > 1 && (
          <button type="button" className={button} disabled={disabled} onClick={() => (all ? stop(kinds) : start(kinds))}>
            {all ? "Stop all" : "Test all"}
          </button>
        )}
      </div>
      <ul className="divide-y divide-line border-t border-line">
        {kinds.map((k) => {
          const Icon = ICONS[k];
          const label = SOURCE_LABELS[k];
          const was = found[k]?.of === of[k] ? found[k]!.result : null;
          const error = k === "screen" ? screen?.error : k === "system-audio" && noSystemAudio ? (hearsStudio ? "macOS did not share the computer's sound. Allow Learn Studio in System Settings > Privacy & Security > Screen & System Audio Recording." : "No sound was shared. Share again and tick Share audio.") : null;
          const bad = was === "problem" || !!error;
          return (
            <li key={k} aria-label={label} className="space-y-2 px-2 py-1.5">
              <div className="flex items-center gap-2">
                <Icon className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-ink">{label}</span>
                <span className={`flex items-center gap-1 text-[10px] ${bad ? "text-danger" : was ? "text-ok" : "text-ink-muted"}`}>
                  {bad ? <AlertTriangle className="h-3 w-3" aria-hidden /> : was ? <Check className="h-3 w-3" aria-hidden /> : null}
                  {bad ? "Needs a look" : was ? "Works" : isOn(k) ? "Testing…" : "Not tested"}
                </span>
                <button type="button" className={button} disabled={disabled} aria-label={`${isOn(k) ? "Stop testing" : "Test"} the ${label.toLowerCase()}`} onClick={() => (isOn(k) ? stop([k]) : start([k]))}>
                  {isOn(k) ? "Stop" : "Test"}
                </button>
              </div>
              {error && (
                <p className="text-danger" role="alert">
                  {error}
                </p>
              )}
              {isOn(k) && !error && (k === "screen" ? <PictureTest kind="screen" stream={screen!.stream} onResult={result(k)} /> : k === "system-audio" ? <SoundTest kind={k} stream={screen!.stream} canBeep={hearsStudio} onResult={result(k)} /> : <DeviceTest kind={k} options={options} onResult={result(k)} onError={() => result(k)("problem")} />)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
