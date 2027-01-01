"use client";

/**
 * The one recording that can run at a time, kept outside React so it survives the Recording
 * panel being closed. The panel and the recording bar read it with useSyncExternalStore.
 */

import { getDesktopBridge } from "@/lib/desktop";
import { getMediaStore } from "@/lib/media/localStore";
import { TakeJournal, discardUnfinished, holdTake, recoverTake, unfinishedTakes, type UnfinishedTake } from "@/lib/recording/journal";
import { readyDevices } from "@/lib/recording/devices";
import { MicMonitor } from "@/lib/recording/micMonitor";
import { getPartStore } from "@/lib/recording/parts";
import { RedoLog, lastPhraseStart, lengthOf, type TakeEdit } from "@/lib/recording/redo";
import { RecordingSession, SOURCE_LABELS, attachCursorRecorder, browserMediaEnv, type RecordingOptions, type SourceKind, type StreamLike, type TakeCaption } from "@/lib/recording/session";
import { SoundLog, phrasesOf, type TakeRange } from "@/lib/recording/sound";
import type { ScriptTrack } from "@/lib/recording/prompter";
import { TAKES_STORAGE_KEY, parseTakes, saveTake, type RecordedTake } from "@/lib/recording/take";

export type RecorderPhase = "idle" | "countdown" | "recording" | "paused" | "saving";

/** The script reader's side of a take: it knows which line is being read. */
export interface TakeScript {
  finish(durationMs: number): ScriptTrack | null;
  /** Moves the text back to the start of the line (or the one before, when `further`) and says when that line began. */
  goBack(further: boolean, phrases: TakeRange[]): { fromMs: number; label: string } | null;
  /** The new try starts now. */
  restart(takeMs: number): void;
}

/** Going back to say something again: the words before it play, then the new try starts. */
export interface GoingBack {
  /** The line that is said again, when there is a script. */
  label?: string;
  /** True while the words before the mistake play. */
  hearing: boolean;
  /** When the new try starts, by performance.now(). */
  readyAt: number;
}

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
  goingBack: GoingBack | null;
  /** Times something was said again in the running take. */
  redone: number;
  marks: number;
  /** Something is going wrong while recording, such as a silent microphone. */
  warning: string | null;
  /** Takes that were cut off when the app closed. */
  unfinished: UnfinishedTake[];
  /** The script reader or the takes of a caption are open, and show their takes themselves. */
  reading: boolean;
}

let snapshot: RecorderSnapshot = { phase: "idle", countdown: 0, error: null, takes: [], lastTake: null, cursorOn: false, goingBack: null, redone: 0, marks: 0, warning: null, unfinished: [], reading: false };
let loaded = false;
let session: RecordingSession | null = null;
let detachCursor: (() => void) | null = null;
let countdownTimer: ReturnType<typeof setInterval> | null = null;
let desktopCursor = false;
let script: TakeScript | null = null;
/** The caption the running take says. */
let caption: TakeCaption | null = null;
let journal: TakeJournal | null = null;
let letGo: (() => void) | null = null;
let monitor: MicMonitor | null = null;
let sound = new SoundLog();
let redo = new RedoLog();
let backTimer: ReturnType<typeof setTimeout> | null = null;
let watchTimer: ReturnType<typeof setInterval> | null = null;
let detachCommands: (() => void) | null = null;
/** The options of the last take, to record it again. */
let lastOptions: RecordingOptions | null = null;
/** When the last try started, in take time: pressing again before a word is said goes back further. */
let lastTryAt = 0;
const listeners = new Set<() => void>();

function set(patch: Partial<RecorderSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  for (const l of listeners) l();
}

/** What macOS has already allowed. It asks nothing, and saves asking again before every take. */
const allowed = new Set<string>();

/** Whether the devices can be opened without anyone being asked, so a window may open them by itself. */
export async function devicesAllowed(options: { camera: boolean; mic: boolean }): Promise<boolean> {
  const kinds = [options.camera && "camera", options.mic && "microphone"].filter(Boolean) as ("camera" | "microphone")[];
  const status = await getDesktopBridge()?.recording?.permissionStatus?.().catch(() => null);
  if (status) return kinds.every((k) => status[k] === "granted");
  if (getDesktopBridge()) return kinds.every((k) => allowed.has(k));
  const states = await Promise.all(kinds.map((name) => navigator.permissions?.query({ name: name as PermissionName }).then((p) => p.state, () => "prompt")));
  return states.every((s) => s === "granted");
}

/** Asks macOS for the camera and microphone (Mac app only). Returns what to tell the user when one is refused. */
export async function requestDevicePermissions(options: { camera: boolean; mic: boolean }): Promise<string | null> {
  const bridge = getDesktopBridge()?.recording;
  const kinds = [options.camera && "camera", options.mic && "microphone"].filter(Boolean) as ("camera" | "microphone")[];
  if (!bridge || kinds.every((k) => allowed.has(k))) return null;
  const perms = await bridge.permissions(kinds);
  const refused = kinds.filter((k) => perms[k] !== "granted");
  for (const k of kinds) if (perms[k] === "granted") allowed.add(k);
  return refused.length ? `macOS refused the ${refused.join(" and ")}. Allow Learn Studio in System Settings > Privacy & Security, then try again.` : null;
}

/** Where someone talks in the last minutes of the running take. */
const RECENT_MS = 120_000;
function recentPhrases(nowMs: number): TakeRange[] {
  const from = Math.max(0, Math.floor((nowMs - RECENT_MS) / 1000) * 1000);
  return phrasesOf(sound.levels(from), { offsetMs: from });
}

const HEAR_KEY = "learn-studio.recording-hear-before.v1";
const HEAR_MS = 3000;
/** The wait before a new try when nothing is played first. */
const BREATH_MS = 1200;
const LONGEST_SENTENCE_MS = 20_000;
/** A microphone this long without any sound is worth a warning. */
const SILENT_MS = 8000;
const LOW_DISK = 2_000_000_000;
const FULL_DISK = 300_000_000;

/** Whether going back plays the words before the mistake. Without headphones it is played into the room, but never into the take. */
export function hearsBefore(): boolean {
  return typeof window !== "undefined" && window.localStorage.getItem(HEAR_KEY) !== "off";
}
export function setHearsBefore(on: boolean) {
  window.localStorage.setItem(HEAR_KEY, on ? "on" : "off");
}

/** Once a second while a take runs: the note on the disk, the Mac's menu bar, the microphone and the room left. */
function watch(s: RecordingSession) {
  const bridge = getDesktopBridge()?.recording;
  const startedAt = new Date().toISOString();
  let ticks = 0;
  let free: number | null = null;
  let quietSince: number | null = null;
  const tick = () => {
    if (session !== s) return;
    const now = s.elapsed();
    if (ticks % 5 === 0) journal?.note({ startedAt, durationMs: Math.round(now), sources: s.sources(), edit: liveEdit(now), script: script?.finish(now) ?? null, ...(caption ? { caption } : {}) });
    if (ticks % 15 === 0) void getPartStore().free().then((f) => (free = f), () => undefined);
    ticks++;
    let warning: string | null = null;
    if (monitor && snapshot.phase === "recording" && monitor.readings.length) {
      const last = monitor.readings.slice(-20);
      if (last.some((r) => r.peakDb > -70)) quietSince = null;
      else quietSince ??= performance.now();
      if (quietSince !== null && performance.now() - quietSince > SILENT_MS) warning = "No sound is coming from the microphone.";
    }
    if (free !== null && free < FULL_DISK) {
      s.warn("The disk was almost full, so the take was stopped to keep it safe.");
      void recordingController.stop();
      return;
    }
    if (free !== null && free < LOW_DISK) warning = `Little room is left on this device: ${(free / 1e9).toFixed(1)} GB.`;
    if (warning !== snapshot.warning) set({ warning });
    void bridge?.status?.({ paused: snapshot.phase === "paused", elapsedMs: recordingController.usedMs(), warning })?.catch(() => undefined);
  };
  watchTimer = setInterval(tick, 1000);
  tick();
}

/** The redos so far, for the note on the disk. */
function liveEdit(now: number): TakeEdit {
  return { redos: redo.groups, marks: redo.marks, trimEnds: false, maxPauseMs: null, ...(redo.isBack ? { redos: [...redo.groups, { id: "open", tries: [{ startMs: redo.cuts(now).at(-1)!.startMs, endMs: Math.round(now) }], use: -1, dead: [] }] } : {}) };
}

/** Lets go of everything a take used, except its files. */
function release() {
  if (countdownTimer) clearInterval(countdownTimer);
  if (watchTimer) clearInterval(watchTimer);
  if (backTimer) clearTimeout(backTimer);
  countdownTimer = watchTimer = backTimer = null;
  detachCursor?.();
  detachCommands?.();
  detachCursor = detachCommands = null;
  monitor?.close();
  monitor = null;
  letGo?.();
  letGo = null;
  void getDesktopBridge()?.recording?.status?.(null)?.catch(() => undefined);
}

/** The recording shortcuts: from any app through the Mac app, or on this page. */
function attachCommands(): () => void {
  const run = { pause: () => (snapshot.phase === "paused" ? recordingController.resume() : recordingController.pause()), again: () => recordingController.again(), mark: () => recordingController.mark(), stop: () => void recordingController.stop() };
  const off = getDesktopBridge()?.recording?.onCommand?.((c) => run[c]?.());
  const onKey = (e: KeyboardEvent) => {
    if (!e.ctrlKey || !e.altKey || !e.metaKey || e.repeat) return;
    const act = ({ KeyP: run.pause, KeyR: run.again, KeyM: run.mark, KeyS: run.stop } as Record<string, () => void>)[e.code];
    if (!act) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    act();
  };
  window.addEventListener("keydown", onKey, true);
  return () => {
    off?.();
    window.removeEventListener("keydown", onKey, true);
  };
}

function loadTakes() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  void findUnfinished();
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

async function findUnfinished() {
  const unfinished = await unfinishedTakes(getPartStore()).catch(() => []);
  if (unfinished.length || snapshot.unfinished.length) set({ unfinished });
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

  /** ms of the take that will be used so far, without what was said again. */
  usedMs(): number {
    const now = session?.elapsed() ?? 0;
    return Math.max(0, now - lengthOf(redo.cuts(now)));
  },

  /** The running take's microphone, for a meter. */
  monitor(): MicMonitor | null {
    return monitor;
  },

  /** The live stream of a source from the countdown on, for a self view or a level meter. */
  stream(kind: SourceKind): MediaStream | null {
    return (session?.streamFor(kind) as unknown as MediaStream | null | undefined) ?? null;
  },

  /** Where someone has talked in the running take. */
  phrases(): TakeRange[] {
    return session ? recentPhrases(session.elapsed()) : [];
  },

  /** Counts down, then starts every source at once. The devices open during the countdown, and with none the take starts as soon as they are open. `takeScript` is the script reader's side of the take, `says` the caption it is a take of, `shared` a screen that is shared already, which the take owns from here on. */
  async start(options: RecordingOptions, countdownSeconds = 3, takeScript: TakeScript | null = null, says: TakeCaption | null = null, shared: MediaStream | null = null) {
    const unshare = () => shared?.getTracks().forEach((t) => t.stop());
    if (snapshot.phase !== "idle" || session) return unshare();
    lastOptions = options;
    set({ error: null, lastTake: null, cursorOn: options.cursor, redone: 0, marks: 0, warning: null, goingBack: null });
    const bridge = getDesktopBridge()?.recording;
    const refused = await requestDevicePermissions(options);
    if (refused) {
      unshare();
      return set({ error: refused });
    }
    if (session) return unshare();
    const files = new TakeJournal(getPartStore());
    const env = browserMediaEnv();
    const s = new RecordingSession({ ...env, getUserMedia: (c) => readyDevices().take(c), getDisplayMedia: (c) => (shared?.getVideoTracks()[0]?.readyState === "live" ? Promise.resolve(shared as unknown as StreamLike) : env.getDisplayMedia(c)) }, options, { width: window.innerWidth, height: window.innerHeight, scale: window.devicePixelRatio || 1 }, files);
    session = s;
    script = takeScript;
    caption = says;
    journal = files;
    sound = new SoundLog();
    redo = new RedoLog();
    lastTryAt = 0;
    letGo = holdTake(files.key);
    files.onError = (message) => {
      s.warn(`The take was stopped because it could not be written any more: ${message}`);
      void recordingController.stop();
    };
    s.onEnded = (kind) => {
      if (kind !== "screen" && kind !== "system-audio") s.warn(`${SOURCE_LABELS[kind]}: the device was disconnected, so the take ended there.`);
      if (snapshot.phase === "countdown") {
        recordingController.cancel();
        set({ error: `${SOURCE_LABELS[kind]}: the source stopped before the recording started.` });
      } else void recordingController.stop();
    };
    const begin = async () => {
      if (session !== s) return;
      s.beginNow();
      detachCursor = attachCursorRecorder(window, s);
      detachCommands = attachCommands();
      set({ phase: "recording", countdown: 0 });
      watch(s);
      const cursor = !!(bridge && options.cursor && options.screen && (await bridge.cursorStart().catch(() => false)));
      // Stopped while the Mac was finding the screen.
      if (session === s) desktopCursor = cursor;
      else if (cursor) void bridge?.cursorStop();
    };
    let [opened, counted] = [false, countdownSeconds <= 0];
    const count = () => {
      set({ phase: "countdown", countdown: Math.max(0, countdownSeconds) });
      if (counted) return;
      countdownTimer = setInterval(() => {
        const left = snapshot.countdown - 1;
        set({ countdown: left });
        if (left > 0) return;
        if (countdownTimer) clearInterval(countdownTimer);
        countdownTimer = null;
        counted = true;
        if (opened) void begin();
      }, 1000);
    };
    // The browser's picker for the screen is not counted.
    if (!options.screen) count();
    try {
      await s.start({ hold: true });
      // Cancelled while the browser was still asking for permission.
      if (session !== s) return s.cancel();
      const mic = s.streamFor("mic");
      if (mic)
        monitor = new MicMonitor(
          mic as unknown as MediaStream,
          () => (s.capturing ? s.elapsed() : null),
          (atMs, rms) => sound.add(atMs, rms)
        );
    } catch (err) {
      if (session !== s) return;
      session = null;
      release();
      set({ phase: "idle", error: err instanceof Error ? err.message : String(err) });
      return;
    }
    opened = true;
    if (options.screen) count();
    if (counted) void begin();
    // The picture from the camera is there now.
    else set({});
  },

  /**
   * "Say it again": goes back to the start of the line or the last sentence without stopping. The
   * words before it play, then the new try starts by itself. Pressed again before a word is said, it
   * goes back one more. The take keeps the first try too.
   */
  again() {
    const s = session;
    if (!s || (snapshot.phase !== "recording" && snapshot.phase !== "paused")) return;
    if (snapshot.phase === "paused") recordingController.resume();
    const now = s.elapsed();
    const phrases = recentPhrases(now);
    const further = redo.isBack || (snapshot.redone > 0 && !phrases.some((p) => p.endMs > lastTryAt + 200));
    const cuts = redo.cuts(now);
    // Only what is still in the take counts as a sentence to go back to.
    const inTake = phrases.filter((p) => !cuts.some((c) => p.startMs >= c.startMs - 50 && p.endMs <= c.endMs + 50));
    const line = script?.goBack(further, inTake) ?? null;
    let fromMs: number;
    if (line) fromMs = line.fromMs;
    else {
      const before = redo.isBack ? cuts[cuts.length - 1].startMs : now;
      // No sentence to be found (no microphone, or silence): a few seconds. In steady noise, not minutes.
      fromMs = inTake.length ? Math.max(lastPhraseStart(inTake, before), before - LONGEST_SENTENCE_MS) : Math.max(0, before - 5000);
    }
    // Never into the middle of something already left out.
    const inside = cuts.find((c) => fromMs > c.startMs && fromMs < c.endMs && !redo.isBack);
    if (inside) fromMs = inside.endMs;
    redo.back(Math.min(fromMs, now), now, line?.label);
    if (backTimer) clearTimeout(backTimer);
    const heard = hearsBefore() ? (monitor?.playBefore(fromMs, HEAR_MS, redo.cuts(now)) ?? 0) : 0;
    const wait = heard || BREATH_MS;
    set({ goingBack: { ...(line ? { label: line.label } : {}), hearing: heard > 0, readyAt: performance.now() + wait } });
    backTimer = setTimeout(() => {
      backTimer = null;
      if (session !== s) return;
      lastTryAt = s.elapsed();
      redo.ready(lastTryAt);
      script?.restart(lastTryAt);
      set({ goingBack: null, redone: redo.groups.reduce((n, g) => n + g.tries.length - 1, 0) });
    }, wait);
  },

  /** The line that was said again is done, so its last try ends here. */
  lineDone() {
    if (session) redo.closeLast(session.elapsed());
  },

  /** Marks this moment; it becomes a marker on the timeline. */
  mark() {
    if (!session || (snapshot.phase !== "recording" && snapshot.phase !== "paused")) return;
    redo.mark(session.elapsed());
    set({ marks: redo.marks.length });
  },

  pause() {
    if (!session || snapshot.phase !== "recording" || snapshot.goingBack) return;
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
    const takeScript = script;
    script = null;
    const said = caption;
    const files = journal;
    journal = null;
    const cursorRuns = desktopCursor;
    desktopCursor = false;
    const hadMic = monitor !== null;
    const hold = letGo;
    // Until the files are saved they are still this window's.
    letGo = null;
    release();
    set({ phase: "saving", goingBack: null, warning: null });
    try {
      const screenCursor = cursorRuns ? await getDesktopBridge()?.recording?.cursorStop().catch(() => null) : null;
      const result = await s.stop(screenCursor ?? null);
      if (result.sources.length === 0) {
        await files?.discard();
        set({ phase: "idle", error: result.warnings[0] ?? "Nothing was recorded." });
        return null;
      }
      const levels = hadMic ? sound.finish() : null;
      const edit = redo.finish(result.durationMs, levels ? phrasesOf(levels.db) : [], { trimEnds: !s.options.screen });
      const take = await saveTake(getMediaStore(), { ...result, edit, sound: levels, script: takeScript?.finish(result.durationMs) ?? null, ...(said ? { caption: said } : {}) });
      saveTakes([take, ...snapshot.takes]);
      set({ phase: "idle", lastTake: take, error: result.warnings[0] ?? null });
      await files?.discard().catch(() => undefined);
      return take;
    } catch (err) {
      set({ phase: "idle", error: `The take could not be saved: ${err instanceof Error ? err.message : String(err)} What was recorded is still on this device.` });
      return null;
    } finally {
      hold?.();
      void findUnfinished();
    }
  },

  /** Stops every device and keeps nothing. */
  cancel() {
    if (desktopCursor) void getDesktopBridge()?.recording?.cursorStop();
    desktopCursor = false;
    session?.cancel();
    session = null;
    script = null;
    release();
    void journal?.discard().catch(() => undefined);
    journal = null;
    set({ phase: "idle", countdown: 0, goingBack: null, warning: null });
  },

  /** Puts a take that was cut off together again and adds it to the list. */
  async recover(key: string): Promise<RecordedTake | null> {
    if (snapshot.phase !== "idle") return null;
    set({ phase: "saving", error: null });
    const parts = getPartStore();
    try {
      const result = await recoverTake(parts, key);
      if (!result) throw new Error("nothing in it can be played.");
      const take = await saveTake(getMediaStore(), result);
      saveTakes([take, ...snapshot.takes]);
      await discardUnfinished(parts, key);
      set({ phase: "idle", lastTake: take });
      return take;
    } catch (err) {
      set({ phase: "idle", error: `The cut-off take could not be recovered: ${err instanceof Error ? err.message : String(err)}` });
      return null;
    } finally {
      void findUnfinished();
    }
  },

  async discardUnfinished(key: string) {
    await discardUnfinished(getPartStore(), key).catch(() => undefined);
    await findUnfinished();
  },

  /** Changes what a take leaves out. */
  editTake(id: string, edit: TakeEdit) {
    saveTakes(snapshot.takes.map((t) => (t.id === id ? { ...t, edit } : t)));
  },

  renameTake(id: string, name: string) {
    if (name.trim()) saveTakes(snapshot.takes.map((t) => (t.id === id ? { ...t, name: name.trim() } : t)));
  },

  /** Records again with the same sources. */
  async startAgain() {
    if (lastOptions) await recordingController.start(lastOptions);
  },

  canStartAgain: () => lastOptions !== null,

  setReading(reading: boolean) {
    set({ reading });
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
    if (take.sound) await store.deleteMedia(take.sound.mediaId);
    saveTakes(snapshot.takes.filter((t) => t.id !== id));
  },
};
