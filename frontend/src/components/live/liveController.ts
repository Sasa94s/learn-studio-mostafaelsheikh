"use client";

/**
 * The one live that can run at a time, kept outside React so it survives the Live stream panel
 * being closed. The panel and the live bar read it with useSyncExternalStore.
 */

import { getDesktopBridge, type DesktopLiveBridge, type DesktopLiveOutputStatus, type LiveShape } from "@/lib/desktop";
import { LiveEngine, type LiveSources, type LiveStage } from "@/lib/live/engine";
import { adaptBitrate, liveQuality, liveRequest, liveShapes, type LiveSettings } from "@/lib/live/platforms";
import { DEFAULT_SCENE, type LiveScene } from "@/lib/live/scene";
import { requestDevicePermissions } from "@/components/recording/recordingController";

export type LivePhase = "idle" | "opening" | "preview" | "starting" | "live" | "ending";

export interface LiveSnapshot {
  phase: LivePhase;
  error: string | null;
  scene: LiveScene;
  micMuted: boolean;
  hasCamera: boolean;
  hasMic: boolean;
  hasScreen: boolean;
  lessonPlaying: boolean;
  startedAt: number;
  /** The shapes being drawn. */
  shapes: LiveShape[];
  outputs: DesktopLiveOutputStatus[];
  /** Where viewers watch, by platform. */
  watch: Record<string, string>;
  /** Platforms that did not start, and why. */
  failures: Record<string, string>;
  /** The picture is lighter than chosen because the internet is slow. */
  lighter: boolean;
}

const IDLE: LiveSnapshot = {
  phase: "idle",
  error: null,
  scene: DEFAULT_SCENE,
  micMuted: false,
  hasCamera: false,
  hasMic: false,
  hasScreen: false,
  lessonPlaying: false,
  startedAt: 0,
  shapes: [],
  outputs: [],
  watch: {},
  failures: {},
  lighter: false,
};

let snapshot = IDLE;
let engine: LiveEngine | null = null;
let stage: LiveStage | null = null;
let poll: ReturnType<typeof setInterval> | null = null;
let pollBusy = false;
const listeners = new Set<() => void>();

function set(patch: Partial<LiveSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  for (const l of listeners) l();
}

const words = (err: unknown) => (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

export function liveBridge(): DesktopLiveBridge | null {
  return getDesktopBridge()?.live ?? null;
}

function stopPolling() {
  if (poll) clearInterval(poll);
  poll = null;
}

/** Reads the platforms' state once a second and follows the internet speed. */
function startPolling(bridge: DesktopLiveBridge, full: number, shapes: LiveShape[]) {
  stopPolling();
  const rates = Object.fromEntries(shapes.map((s) => [s, { bitrate: full, calmSec: 0 }])) as Record<LiveShape, { bitrate: number; calmSec: number }>;
  poll = setInterval(async () => {
    if (pollBusy) return;
    pollBusy = true;
    try {
      const status = await bridge.call("status");
      if (snapshot.phase !== "live") return;
      if (!status.active) {
        // The app ended it (the window was frozen for too long).
        stopPolling();
        engine?.stopEncoding();
        return set({ phase: engine ? "preview" : "idle", outputs: [], error: "The live ended because the studio stopped sending." });
      }
      for (const shape of shapes) {
        const next = adaptBitrate(rates[shape], full, status.outputs.filter((o) => o.shape === shape));
        if (next.bitrate !== rates[shape].bitrate) {
          engine?.setBitrate(shape, next.bitrate);
          void bridge.call("setBitrate", shape, next.bitrate);
        }
        rates[shape] = next;
      }
      set({ outputs: status.outputs, lighter: shapes.some((s) => rates[s].bitrate < full) });
    } catch {
      // The next second asks again.
    } finally {
      pollBusy = false;
    }
  }, 1000);
}

export const liveController = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  getSnapshot: (): LiveSnapshot => snapshot,
  getServerSnapshot: (): LiveSnapshot => IDLE,

  /** The open project's stage; the live bar keeps it up to date. */
  setStage(next: LiveStage | null) {
    stage = next;
    if (engine) engine.stage = next;
  },
  picture: (shape: LiveShape) => engine?.picture(shape) ?? null,
  level: () => engine?.level() ?? 0,

  /** Opens the devices and shows the picture. Nothing leaves the Mac. */
  async open(sources: LiveSources, settings: LiveSettings) {
    if (snapshot.phase !== "idle") return;
    set({ ...IDLE, phase: "opening", scene: { ...snapshot.scene, holding: null, content: sources.screen ? snapshot.scene.content : "stage" } });
    const e = new LiveEngine();
    engine = e;
    try {
      const refused = await requestDevicePermissions({ camera: sources.camera, mic: sources.mic });
      if (refused) throw new Error(refused);
      if (engine !== e) return;
      const quality = liveQuality(settings.quality);
      const shapes = liveShapes(settings);
      e.stage = stage;
      e.onProblem = (message, fatal) => {
        if (engine !== e) return;
        set({ error: message, hasCamera: e.hasCamera, hasMic: e.hasMic, hasScreen: e.hasScreen });
        if (fatal) void liveController.end(message);
      };
      e.onLessonEnd = () => engine === e && set({ lessonPlaying: false });
      await e.open(sources, shapes, quality);
      if (engine !== e) return e.close();
      e.setScene(snapshot.scene);
      set({ phase: "preview", shapes: shapes.length ? shapes : ["landscape"], hasCamera: e.hasCamera, hasMic: e.hasMic, hasScreen: e.hasScreen });
    } catch (err) {
      e.close();
      if (engine !== e) return;
      engine = null;
      set({ phase: "idle", error: words(err) });
    }
  },

  /** Turns the devices off. While live, end it first. */
  close() {
    if (snapshot.phase !== "opening" && snapshot.phase !== "preview") return;
    const e = engine;
    engine = null;
    e?.close();
    set({ phase: "idle", outputs: [], lessonPlaying: false });
  },

  /** The picture follows a change of platforms or quality while nothing is live. */
  refresh(settings: LiveSettings) {
    if (snapshot.phase !== "preview" || !engine) return;
    const shapes = liveShapes(settings);
    engine.setPictures(shapes, liveQuality(settings.quality));
    set({ shapes: shapes.length ? shapes : ["landscape"] });
  },

  /** Starts sending to every chosen platform. */
  async goLive(settings: LiveSettings) {
    const bridge = liveBridge();
    const e = engine;
    if (!bridge || !e || snapshot.phase !== "preview") return;
    // Whatever the picture shows: a shared screen could show the stage too.
    if (stage?.blocked) return set({ error: stage.blocked });
    liveController.refresh(settings);
    set({ phase: "starting", error: null, failures: {}, watch: {}, outputs: [] });
    const quality = liveQuality(settings.quality);
    try {
      const configs = await e.encode(quality, (p) => bridge.packet(p));
      const result = await bridge.call("start", liveRequest(settings));
      for (const c of configs) bridge.packet(c);
      set({ phase: "live", startedAt: Date.now(), watch: result.watch, failures: result.failures });
      startPolling(bridge, quality.videoBitrate, snapshot.shapes);
    } catch (err) {
      e.stopEncoding();
      set({ phase: engine === e ? "preview" : "idle", error: words(err) });
    }
  },

  /** Ends the live on every platform. The picture stays on. */
  async end(reason: string | null = null) {
    const bridge = liveBridge();
    if (!bridge || snapshot.phase !== "live") return;
    set({ phase: "ending" });
    stopPolling();
    let problems: string[] = [];
    try {
      problems = (await bridge.call("stop")).problems;
    } catch (err) {
      problems = [words(err)];
    }
    engine?.stopEncoding();
    set({ phase: engine ? "preview" : "idle", outputs: [], lighter: false, error: [reason, ...problems].filter(Boolean).join(" ") || null });
  },

  stopOne: (id: string) => void liveBridge()?.call("stopOne", id),
  again: (id: string) => void liveBridge()?.call("again", id),

  setScene(patch: Partial<LiveScene>) {
    const scene = { ...snapshot.scene, ...patch };
    engine?.setScene(scene);
    set({ scene });
  },
  toggleMic() {
    engine?.setMicMuted(!snapshot.micMuted);
    set({ micMuted: !snapshot.micMuted });
  },
  async toggleLesson() {
    if (!engine) return;
    if (snapshot.lessonPlaying) return engine.stopLesson();
    try {
      set({ lessonPlaying: true });
      await engine.playLesson();
      if (!engine?.lessonPlaying) set({ lessonPlaying: false });
    } catch (err) {
      set({ lessonPlaying: false, error: `The lesson could not play: ${words(err)}` });
    }
  },
  clearError: () => set({ error: null }),
};
