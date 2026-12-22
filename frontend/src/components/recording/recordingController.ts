"use client";

/**
 * The one recording that can run at a time, kept outside React so it survives the Recording
 * panel being closed. The panel and the recording bar read it with useSyncExternalStore.
 */

import { getDesktopBridge } from "@/lib/desktop";
import { getMediaStore } from "@/lib/media/localStore";
import { RecordingSession, attachCursorRecorder, browserMediaEnv, type RecordingOptions, type SourceKind } from "@/lib/recording/session";
import type { ScriptLog } from "@/lib/recording/prompter";
import { TAKES_STORAGE_KEY, parseTakes, saveTake, type RecordedTake } from "@/lib/recording/take";

export type RecorderPhase = "idle" | "countdown" | "recording" | "paused" | "saving";

export interface RecorderSnapshot {
  phase: RecorderPhase;
  /** Seconds left in the countdown. */
  countdown: number;
  error: string | null;
  takes: RecordedTake[];
  /** The last take saved, until it is placed on the timeline. */
  lastTake: RecordedTake | null;
  /** The running take records the cursor track (and so the keys). */
  cursorOn: boolean;
}

let snapshot: RecorderSnapshot = { phase: "idle", countdown: 0, error: null, takes: [], lastTake: null, cursorOn: false };
let loaded = false;
let session: RecordingSession | null = null;
let detachCursor: (() => void) | null = null;
let countdownTimer: ReturnType<typeof setInterval> | null = null;
let desktopCursor = false;
let scriptLog: ScriptLog | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<RecorderSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  for (const l of listeners) l();
}

/** Asks macOS for the camera and microphone (Mac app only). Returns what to tell the user when one is refused. */
export async function requestDevicePermissions(options: { camera: boolean; mic: boolean }): Promise<string | null> {
  const bridge = getDesktopBridge()?.recording;
  const kinds = [options.camera && "camera", options.mic && "microphone"].filter(Boolean) as ("camera" | "microphone")[];
  if (!bridge || !kinds.length) return null;
  const perms = await bridge.permissions(kinds);
  const refused = kinds.filter((k) => perms[k] !== "granted");
  return refused.length ? `macOS refused the ${refused.join(" and ")}. Allow Learn Studio in System Settings > Privacy & Security, then try again.` : null;
}

function loadTakes() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  snapshot = { ...snapshot, takes: parseTakes(window.localStorage.getItem(TAKES_STORAGE_KEY)) };
}

function saveTakes(takes: RecordedTake[]) {
  try {
    window.localStorage.setItem(TAKES_STORAGE_KEY, JSON.stringify(takes));
  } catch {
    // Storage full: the files are still in the media store.
  }
  set({ takes });
}

export const recordingController = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  getSnapshot(): RecorderSnapshot {
    loadTakes();
    return snapshot;
  },
  getServerSnapshot(): RecorderSnapshot {
    return snapshot;
  },
  /** ms recorded so far. */
  elapsed(): number {
    return session?.elapsed() ?? 0;
  },

  /** The live stream of a source from the countdown on, for a self view or a level meter. */
  stream(kind: SourceKind): MediaStream | null {
    return (session?.streamFor(kind) as unknown as MediaStream | null | undefined) ?? null;
  },

  /** Counts down, then starts every source at once. `script` is saved with the take when it stops. */
  async start(options: RecordingOptions, countdownSeconds = 3, script: ScriptLog | null = null) {
    if (snapshot.phase !== "idle" || session) return;
    set({ error: null, lastTake: null, cursorOn: options.cursor });
    const bridge = getDesktopBridge()?.recording;
    const refused = await requestDevicePermissions(options);
    if (refused) return set({ error: refused });
    if (session) return;
    const s = new RecordingSession(browserMediaEnv(), options, { width: window.innerWidth, height: window.innerHeight, scale: window.devicePixelRatio || 1 });
    session = s;
    scriptLog = script;
    s.onEnded = () => void recordingController.stop();
    try {
      // Ask for the screen before the countdown so the browser's picker is not counted.
      await s.start();
      // Cancelled while the browser was still asking for permission.
      if (session !== s) return s.cancel();
      s.pause();
    } catch (err) {
      if (session !== s) return;
      session = null;
      set({ phase: "idle", error: err instanceof Error ? err.message : String(err) });
      return;
    }
    const begin = async () => {
      if (session !== s) return;
      s.beginNow();
      detachCursor = attachCursorRecorder(window, s);
      desktopCursor = !!(bridge && options.cursor && options.screen && (await bridge.cursorStart().catch(() => false)));
      set({ phase: "recording", countdown: 0 });
    };
    if (countdownSeconds <= 0) return void begin();
    set({ phase: "countdown", countdown: countdownSeconds });
    countdownTimer = setInterval(() => {
      const left = snapshot.countdown - 1;
      if (left > 0) return set({ countdown: left });
      if (countdownTimer) clearInterval(countdownTimer);
      countdownTimer = null;
      void begin();
    }, 1000);
  },

  pause() {
    if (!session || snapshot.phase !== "recording") return;
    session.pause();
    if (desktopCursor) void getDesktopBridge()?.recording?.cursorPause();
    set({ phase: "paused" });
  },

  resume() {
    if (!session || snapshot.phase !== "paused") return;
    session.resume();
    if (desktopCursor) void getDesktopBridge()?.recording?.cursorResume();
    set({ phase: "recording" });
  },

  /** Stops, saves every source to this device and returns the take. */
  async stop(): Promise<RecordedTake | null> {
    const s = session;
    if (!s) return null;
    if (snapshot.phase === "countdown") {
      recordingController.cancel();
      return null;
    }
    if (snapshot.phase !== "recording" && snapshot.phase !== "paused") return null;
    session = null;
    const script = scriptLog;
    scriptLog = null;
    detachCursor?.();
    detachCursor = null;
    set({ phase: "saving" });
    try {
      const screenCursor = desktopCursor ? await getDesktopBridge()?.recording?.cursorStop().catch(() => null) : null;
      desktopCursor = false;
      const result = await s.stop(screenCursor ?? null);
      if (result.sources.length === 0) {
        set({ phase: "idle", error: "Nothing was recorded." });
        return null;
      }
      const take = await saveTake(getMediaStore(), result, undefined, script?.finish(result.durationMs) ?? null);
      saveTakes([take, ...snapshot.takes]);
      set({ phase: "idle", lastTake: take, error: result.warnings[0] ?? null });
      return take;
    } catch (err) {
      set({ phase: "idle", error: `The take could not be saved: ${err instanceof Error ? err.message : String(err)}` });
      return null;
    }
  },

  /** Stops every device and keeps nothing. */
  cancel() {
    if (countdownTimer) clearInterval(countdownTimer);
    countdownTimer = null;
    detachCursor?.();
    detachCursor = null;
    if (desktopCursor) void getDesktopBridge()?.recording?.cursorStop();
    desktopCursor = false;
    session?.cancel();
    session = null;
    scriptLog = null;
    set({ phase: "idle", countdown: 0 });
  },

  clearError() {
    set({ error: null });
  },

  clearLastTake() {
    set({ lastTake: null });
  },

  /** Deletes a take's files from this device. */
  async deleteTake(id: string) {
    const take = snapshot.takes.find((t) => t.id === id);
    if (!take) return;
    const store = getMediaStore();
    for (const m of take.media) await store.deleteMedia(m.ref.mediaId);
    if (take.cursor) await store.deleteMedia(take.cursor.mediaId);
    if (take.script) await store.deleteMedia(take.script.mediaId);
    saveTakes(snapshot.takes.filter((t) => t.id !== id));
  },
};
