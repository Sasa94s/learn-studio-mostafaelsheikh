/**
 * A recording session: screen, camera, microphone and system audio, each recorded on its own
 * MediaRecorder so every source becomes its own timeline track, plus the cursor track. Runs in
 * the browser and in the Mac app; nothing leaves the device.
 *
 * The browser APIs are passed in (MediaEnv), so the session logic is tested without a browser.
 */

import { CursorRecorder, buttonName, isSensitiveField, type CursorTrack } from "./cursorTrack";
import type { ScriptTrack } from "./prompter";
import type { TakeEdit } from "./redo";
import type { TakeSound } from "./sound";

export type SourceKind = "screen" | "camera" | "mic" | "system-audio";

export const SOURCE_LABELS: Record<SourceKind, string> = {
  screen: "Screen",
  camera: "Camera",
  mic: "Microphone",
  "system-audio": "System audio",
};

export interface RecordingOptions {
  screen: boolean;
  camera: boolean;
  mic: boolean;
  /** Tab or system audio: the browser offers it for a tab or screen; the Mac app on macOS 14.2+. */
  systemAudio: boolean;
  /** Record the cursor track (position, clicks, keys). */
  cursor: boolean;
  cameraId?: string;
  micId?: string;
  /** Let the browser clean the voice as it does in calls (echo, noise, level). Off records the voice as it is. */
  micCleanup?: boolean;
  /** Frames per second for the screen. */
  fps?: number;
}

export const DEFAULT_OPTIONS: RecordingOptions = { screen: true, camera: false, mic: true, systemAudio: false, cursor: true, fps: 30 };

/** What the take is about; the panel starts from it, and every source can still be switched. */
export type RecordingMode = "screen" | "camera" | "voice";

export const MODE_SOURCES: Record<RecordingMode, Pick<RecordingOptions, "screen" | "camera" | "mic" | "systemAudio" | "cursor">> = {
  screen: { screen: true, camera: false, mic: true, systemAudio: false, cursor: true },
  camera: { screen: false, camera: true, mic: true, systemAudio: false, cursor: false },
  voice: { screen: false, camera: false, mic: true, systemAudio: false, cursor: false },
};

/** What is wrong with the options, or null when they can be recorded. */
export function optionsProblem(o: RecordingOptions): string | null {
  if (!o.screen && !o.camera && !o.mic) return "Turn on at least one of screen, camera or microphone.";
  if (o.systemAudio && !o.screen) return "System audio is recorded with the screen. Turn the screen on, or system audio off.";
  return null;
}

export interface RecorderLike {
  state: "inactive" | "recording" | "paused";
  ondataavailable: ((e: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  start(timesliceMs?: number): void;
  stop(): void;
  pause(): void;
  resume(): void;
}

export interface TrackLike {
  kind: string;
  readyState?: string;
  stop(): void;
  getSettings?(): { width?: number; height?: number; deviceId?: string };
  addEventListener?(type: "ended", fn: () => void): void;
  label?: string;
}

export interface StreamLike {
  getTracks(): TrackLike[];
  getVideoTracks(): TrackLike[];
  getAudioTracks(): TrackLike[];
}

export interface MediaEnv {
  getDisplayMedia(constraints: Record<string, unknown>): Promise<StreamLike>;
  getUserMedia(constraints: Record<string, unknown>): Promise<StreamLike>;
  /** A stream holding just this track. */
  streamOf(track: TrackLike): StreamLike;
  createRecorder(stream: StreamLike, mimeType: string | undefined, videoBitsPerSecond?: number): RecorderLike;
  isTypeSupported(mimeType: string): boolean;
  now(): number;
}

export const VIDEO_TYPES = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
export const AUDIO_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

export function pickMimeType(candidates: string[], isTypeSupported: (t: string) => boolean): string | undefined {
  return candidates.find((t) => {
    try {
      return isTypeSupported(t);
    } catch {
      return false;
    }
  });
}

export interface RecordedSource {
  kind: SourceKind;
  blob: Blob;
  mimeType: string;
  durationMs: number;
  width?: number;
  height?: number;
  /** The device or window the source came from, as the browser names it. */
  label?: string;
}

/** Where the pieces of each source go as they are recorded, so they are on the disk and not in memory. */
export interface TakeSink {
  write(kind: SourceKind, data: Blob): void;
  /** The whole source once its recorder has stopped, or null when nothing of it was kept. */
  finish(kind: SourceKind, mimeType: string): Promise<Blob | null>;
}

export interface RecordingResult {
  startedAt: string;
  durationMs: number;
  sources: RecordedSource[];
  cursor: CursorTrack | null;
  /** Things the user should know, such as "the browser did not share system audio". */
  warnings: string[];
  /** What to leave out: the mistakes said again while recording. */
  edit?: TakeEdit;
  /** The microphone's level over time. */
  sound?: TakeSound | null;
  /** Which script line was read when. */
  script?: ScriptTrack | null;
  /** The caption that was said, when the take is one of its takes. */
  caption?: TakeCaption;
}

/** The caption clip a take says, with its text at the time. */
export interface TakeCaption {
  id: string;
  text: string;
  /** Its number among the caption's takes, by when it was made. It keeps it when others are deleted. */
  number?: number;
  /** Where it lies among the layers of takes, higher on top. Without one it lies where it was made: above the older ones. */
  layer?: number;
  /** It says only these words again, as [from, to), in place of that part of another take. */
  replaces?: { takeId: string; words: [number, number] };
}

export type SessionState = "idle" | "starting" | "recording" | "paused" | "stopping" | "done";

interface Running {
  kind: SourceKind;
  stream: StreamLike;
  recorder: RecorderLike;
  chunks: Blob[];
  mimeType: string;
  width?: number;
  height?: number;
  label?: string;
  stopped: Promise<void>;
}

/** What to ask for when a screen is shared. The test before recording asks the same, so a take can carry on with what was shared for it. */
export function screenRequest(o: Pick<RecordingOptions, "fps" | "systemAudio">): Record<string, unknown> {
  return {
    video: { frameRate: o.fps ?? 30, cursor: "always" },
    audio: o.systemAudio ? { suppressLocalAudioPlayback: false } : false,
    ...(o.systemAudio ? { systemAudio: "include" } : {}),
    selfBrowserSurface: "include",
    surfaceSwitching: "exclude",
  };
}

/** What to ask the camera for: 1080p at 30 frames a second when it can. */
export function cameraConstraints(deviceId?: string, height = 1080): Record<string, unknown> {
  return { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), width: { ideal: Math.round((height * 16) / 9) }, height: { ideal: height }, frameRate: { ideal: 30 } };
}

/**
 * The voice as it is, unless `cleanup` asks for call processing: that eats the ends of words and
 * pumps the level, and cannot be undone. The Audio panel can clean the clip later and take it back.
 */
export function micConstraints(deviceId?: string, cleanup = false): Record<string, unknown> {
  return { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), echoCancellation: cleanup, noiseSuppression: cleanup, autoGainControl: cleanup };
}

/** Enough for sharp text at the recorded size: 6 Mbit/s up to 1080p, more for larger screens, 16 at most. */
export function videoBitrate(width = 1920, height = 1080): number {
  return Math.round(Math.min(16_000_000, Math.max(6_000_000, width * height * 2.9)));
}

/** Maps a getUserMedia/getDisplayMedia failure to a sentence for the user. */
export function describeCaptureError(err: unknown, what: string): string {
  const name = err && typeof err === "object" && "name" in err ? String((err as { name: unknown }).name) : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return `${what}: permission was refused. Allow it in the browser's site settings (or System Settings > Privacy & Security on a Mac) and try again.`;
  if (name === "NotFoundError" || name === "OverconstrainedError") return `${what}: no such device was found.`;
  if (name === "NotReadableError") return `${what}: the device is in use by another app.`;
  if (name === "AbortError") return `${what}: the request was cancelled.`;
  return `${what}: ${err instanceof Error ? err.message : "could not start."}`;
}

export class RecordingSession {
  state: SessionState = "idle";
  private running: Running[] = [];
  private streams: StreamLike[] = [];
  private startTime = 0;
  private pausedAt = 0;
  private pausedTotal = 0;
  private startedAt = "";
  private warnings: string[] = [];
  readonly cursor: CursorRecorder | null;
  /** Called when a source ends by itself (Stop sharing in the browser, or a device that was unplugged). */
  onEnded: ((kind: SourceKind) => void) | null = null;

  constructor(
    private readonly env: MediaEnv,
    readonly options: RecordingOptions,
    cursorSurface: { width: number; height: number; scale?: number } | null = null,
    private readonly sink: TakeSink | null = null
  ) {
    this.cursor = options.cursor && cursorSurface ? new CursorRecorder(cursorSurface.width, cursorSurface.height, "window", cursorSurface.scale) : null;
  }

  /** ms recorded so far, pauses left out. */
  elapsed(): number {
    if (this.state === "idle" || this.state === "starting") return 0;
    const now = this.state === "paused" ? this.pausedAt : this.env.now();
    return Math.max(0, now - this.startTime - this.pausedTotal);
  }

  /** The live stream of a source while it records, for a self view or a level meter. */
  streamFor(kind: SourceKind): StreamLike | null {
    return this.running.find((r) => r.kind === kind)?.stream ?? null;
  }

  /** True while events should go into the cursor track. */
  get capturing(): boolean {
    return this.state === "recording";
  }

  /** What each source is, once the devices are open. */
  sources(): { kind: SourceKind; mimeType: string; width?: number; height?: number; label?: string }[] {
    return this.running.map(({ kind, mimeType, width, height, label }) => ({ kind, mimeType, ...(width ? { width } : {}), ...(height ? { height } : {}), ...(label ? { label } : {}) }));
  }

  /** Something to tell the user with the take. */
  warn(text: string) {
    if (!this.warnings.includes(text)) this.warnings.push(text);
  }

  /** Opens the devices and records. With `hold` it waits for beginNow(), so a countdown is not in the take. */
  async start({ hold = false }: { hold?: boolean } = {}): Promise<void> {
    if (this.state !== "idle") throw new Error("This session has already started.");
    const problem = optionsProblem(this.options);
    if (problem) throw new Error(problem);
    this.state = "starting";
    const o = this.options;
    const sources: { kind: SourceKind; track: TrackLike }[] = [];
    try {
      if (o.screen) {
        let display: StreamLike;
        try {
          display = await this.env.getDisplayMedia(screenRequest(o));
        } catch (err) {
          throw new Error(describeCaptureError(err, "Screen"));
        }
        this.streams.push(display);
        const v = display.getVideoTracks()[0];
        if (v) sources.push({ kind: "screen", track: v });
        const a = display.getAudioTracks()[0];
        if (o.systemAudio && a && a.readyState !== "ended") sources.push({ kind: "system-audio", track: a });
        else if (o.systemAudio) this.warnings.push("System audio was not shared, so the take has no system audio track. In Chrome, tick Share audio; on a Mac, allow System Audio Recording for the app.");
      }
      // The camera and the microphone open together, so the wait is only the slower of the two.
      const open = async (kind: "camera" | "mic", request: Record<string, unknown>) => {
        try {
          const stream = await this.env.getUserMedia(request);
          this.streams.push(stream);
          return { kind, track: kind === "camera" ? stream.getVideoTracks()[0] : stream.getAudioTracks()[0] };
        } catch (err) {
          throw new Error(describeCaptureError(err, SOURCE_LABELS[kind]));
        }
      };
      const opened = await Promise.allSettled([...(o.camera ? [open("camera", { video: cameraConstraints(o.cameraId), audio: false })] : []), ...(o.mic ? [open("mic", { audio: micConstraints(o.micId, o.micCleanup), video: false })] : [])]);
      for (const r of opened) {
        if (r.status === "rejected") throw r.reason;
        if (r.value.track) sources.push(r.value);
      }
    } catch (err) {
      this.release();
      this.state = "idle";
      throw err;
    }

    const videoType = pickMimeType(VIDEO_TYPES, this.env.isTypeSupported);
    const audioType = pickMimeType(AUDIO_TYPES, this.env.isTypeSupported);
    for (const { kind, track } of sources) {
      const isVideo = kind === "screen" || kind === "camera";
      const mimeType = (isVideo ? videoType : audioType) ?? (isVideo ? "video/webm" : "audio/webm");
      const stream = this.env.streamOf(track);
      const s = track.getSettings?.() ?? {};
      const recorder = this.env.createRecorder(stream, isVideo ? videoType : audioType, isVideo ? videoBitrate(s.width, s.height) : undefined);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (!e.data || e.data.size === 0) return;
        if (this.sink) this.sink.write(kind, e.data);
        else chunks.push(e.data);
      };
      const stopped = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
      });
      this.running.push({ kind, stream, recorder, chunks, mimeType, width: s.width, height: s.height, label: track.label, stopped });
      track.addEventListener?.("ended", () => {
        if (this.state === "starting" || this.state === "recording" || this.state === "paused") this.onEnded?.(kind);
      });
    }
    if (!hold) this.beginNow();
  }

  /** Starts every recorder. Called after the countdown of a start() with `hold`. */
  beginNow() {
    if (this.state !== "starting") return;
    this.startTime = this.env.now();
    this.startedAt = new Date().toISOString();
    for (const r of this.running) r.recorder.start(1000);
    this.state = "recording";
  }

  pause() {
    if (this.state !== "recording") return;
    for (const r of this.running) if (r.recorder.state === "recording") r.recorder.pause();
    this.pausedAt = this.env.now();
    this.state = "paused";
  }

  resume() {
    if (this.state !== "paused") return;
    this.pausedTotal += this.env.now() - this.pausedAt;
    for (const r of this.running) if (r.recorder.state === "paused") r.recorder.resume();
    this.state = "recording";
  }

  async stop(screenCursor?: { width: number; height: number; scale?: number; samples: { t: number; x: number; y: number }[] } | null): Promise<RecordingResult> {
    if (this.state !== "recording" && this.state !== "paused") throw new Error("Nothing is recording.");
    const durationMs = Math.round(this.elapsed());
    this.state = "stopping";
    for (const r of this.running) if (r.recorder.state !== "inactive") r.recorder.stop();
    await Promise.all(this.running.map((r) => r.stopped));
    this.release();
    if (this.cursor && screenCursor && screenCursor.samples.length) {
      this.cursor.useScreenSamples(screenCursor.width, screenCursor.height, screenCursor.samples, screenCursor.scale);
    }
    const blobs = await Promise.all(this.running.map((r) => (this.sink ? this.sink.finish(r.kind, r.mimeType) : new Blob(r.chunks, { type: r.mimeType }))));
    const sources: RecordedSource[] = this.running
      .map((r, i) => ({
        kind: r.kind,
        blob: blobs[i] ?? new Blob(),
        mimeType: r.mimeType.split(";")[0],
        durationMs,
        ...(r.width ? { width: r.width } : {}),
        ...(r.height ? { height: r.height } : {}),
        ...(r.label ? { label: r.label } : {}),
      }))
      .filter((s) => s.blob.size > 0);
    this.state = "done";
    return { startedAt: this.startedAt, durationMs, sources, cursor: this.cursor ? this.cursor.finish(durationMs) : null, warnings: [...this.warnings] };
  }

  /** Stops every device without keeping anything. */
  cancel() {
    for (const r of this.running) {
      r.recorder.ondataavailable = null;
      if (r.recorder.state !== "inactive") r.recorder.stop();
    }
    this.release();
    this.state = "done";
  }

  private release() {
    for (const s of this.streams) for (const t of s.getTracks()) t.stop();
    this.streams = [];
  }
}

/** The browser's media APIs as a MediaEnv. */
export function browserMediaEnv(): MediaEnv {
  return {
    getDisplayMedia: (c) => navigator.mediaDevices.getDisplayMedia(c as DisplayMediaStreamOptions) as Promise<StreamLike>,
    getUserMedia: (c) => navigator.mediaDevices.getUserMedia(c as MediaStreamConstraints) as Promise<StreamLike>,
    streamOf: (track) => new MediaStream([track as unknown as MediaStreamTrack]) as unknown as StreamLike,
    createRecorder: (stream, mimeType, videoBitsPerSecond) =>
      new MediaRecorder(stream as unknown as MediaStream, {
        ...(mimeType ? { mimeType } : {}),
        ...(videoBitsPerSecond ? { videoBitsPerSecond } : {}),
        audioBitsPerSecond: 192_000,
      }) as unknown as RecorderLike,
    isTypeSupported: (t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t),
    now: () => performance.now(),
  };
}

/** True when this browser can record at all. */
export function canRecord(): boolean {
  return typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;
}

/** True when this browser can record the camera or the microphone, even if it cannot record the screen. */
export function canRecordSelf(): boolean {
  return typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

/**
 * Feeds the cursor recorder from the page's own pointer and keyboard events. Events are taken in
 * the capture phase and never stopped or changed. Returns a function that detaches.
 */
export function attachCursorRecorder(win: Window, session: RecordingSession): () => void {
  const rec = session.cursor;
  if (!rec) return () => {};
  const sensitive = (target: EventTarget | null) => {
    const el = target as HTMLElement | null;
    if (!el || typeof el.closest !== "function") return false;
    return isSensitiveField({
      tagName: el.tagName,
      type: (el as HTMLInputElement).type,
      autocomplete: el.getAttribute("autocomplete") ?? "",
      noRecord: !!el.closest("[data-no-record]"),
    });
  };
  const onMove = (e: PointerEvent) => session.capturing && rec.move(session.elapsed(), e.clientX, e.clientY);
  const onDown = (e: PointerEvent) => session.capturing && rec.press(session.elapsed(), e.clientX, e.clientY, buttonName(e.button));
  const onUp = (e: PointerEvent) => session.capturing && rec.release(session.elapsed(), buttonName(e.button));
  const onDbl = () => session.capturing && rec.markDouble();
  // The studio's own recording shortcuts (Control+Option+Command) are not part of the lesson.
  const onKey = (e: KeyboardEvent) => session.capturing && !(e.ctrlKey && e.altKey && e.metaKey) && rec.key(session.elapsed(), e, sensitive(e.target));
  const opts = { capture: true, passive: true } as const;
  win.addEventListener("pointermove", onMove, opts);
  win.addEventListener("pointerdown", onDown, opts);
  win.addEventListener("pointerup", onUp, opts);
  win.addEventListener("dblclick", onDbl, opts);
  win.addEventListener("keydown", onKey, opts);
  return () => {
    win.removeEventListener("pointermove", onMove, opts);
    win.removeEventListener("pointerdown", onDown, opts);
    win.removeEventListener("pointerup", onUp, opts);
    win.removeEventListener("dblclick", onDbl, opts);
    win.removeEventListener("keydown", onKey, opts);
  };
}
