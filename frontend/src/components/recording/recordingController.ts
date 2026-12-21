"use client";

/**
 * The one recording that can run at a time, kept outside React so it survives the Recording
 * panel being closed. The panel and the recording bar read it with useSyncExternalStore.
 */

import { getDesktopBridge } from "@/lib/desktop";
import { getMediaStore } from "@/lib/media/localStore";
import { RecordingSession, attachCursorRecorder, browserMediaEnv, type RecordingOptions } from "@/lib/recording/session";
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
const listeners = new Set<() => void>();

function set(patch: Partial<RecorderSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  for (const l of listeners) l();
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

  /** Counts down, then starts every source at once. */
  async start(options: RecordingOptions, countdownSeconds = 3) {
    if (snapshot.phase !== "idle") return;
    set({ error: null, lastTake: null, cursorOn: options.cursor });
    const bridge = getDesktopBridge()?.recording;
    if (bridge) {
      const kinds = [options.camera && "camera", options.mic && "microphone"].filter(Boolean) as ("camera" | "microphone")[];
      if (kinds.length) {
        const perms = await bridge.permissions(kinds);
        const refused = kinds.filter((k) => perms[k] !== "granted");
        if (refused.length) {
          set({ error: `macOS refused the ${refused.join(" and ")}. Allow Learn Studio in System Settings > Privacy & Security, then try again.` });
          return;
        }
      }
    }
    const s = new RecordingSession(browserMediaEnv(), options, { width: window.innerWidth, height: window.innerHeight, scale: window.devicePixelRatio || 1 });
    session = s;
    s.onEnded = () => void recordingController.stop();
    try {
      // Ask for the screen before the countdown so the browser's picker is not counted.
      await s.start();
      s.pause();
    } catch (err) {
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
      const take = await saveTake(getMediaStore(), result);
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
    set({ phase: "idle", countdown: 0 });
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
    saveTakes(snapshot.takes.filter((t) => t.id !== id));
  },
};
