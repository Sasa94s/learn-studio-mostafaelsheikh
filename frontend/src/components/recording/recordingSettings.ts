"use client";

/** The Recording panel's choices, kept in this browser and shared by the panel and the review after a take. */
import { useSyncExternalStore } from "react";
import { LAYOUT_PRESETS, type LayoutPresetId } from "@/lib/recording/layouts";
import { DEFAULT_OPTIONS, MODE_SOURCES, type RecordingMode, type RecordingOptions } from "@/lib/recording/session";

export interface RecordingSettings {
  mode: RecordingMode;
  options: RecordingOptions;
  /** Where a take of the camera alone goes, and whether the avatar leaves the stage for it. */
  ownLayout: LayoutPresetId;
  hidePresenter: boolean;
  /** Make captions from the script of a take that was read. */
  captions: boolean;
  /** Read the script while recording the camera or the voice. */
  readScript: boolean;
  layout: LayoutPresetId;
  mirror: boolean;
  /** Put a finished take on the timeline without the review. */
  skipReview: boolean;
  /** Takes of a caption: keep the devices open while its window is, and count down before a take. */
  keepReady: boolean;
  countIn: boolean;
}

const KEY = "learn-studio.recording-options.v1";
const DEFAULTS: RecordingSettings = { mode: "screen", options: DEFAULT_OPTIONS, ownLayout: "camera-only", hidePresenter: true, captions: false, readScript: true, layout: "screen-focused", mirror: false, skipReview: false, keepReady: true, countIn: false };

function load(): RecordingSettings {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    if (!raw || typeof raw !== "object") return DEFAULTS;
    const options = { ...DEFAULT_OPTIONS, ...(raw.options ?? {}) };
    return {
      mode: raw.mode === "camera" || raw.mode === "voice" || raw.mode === "screen" ? raw.mode : options.screen ? "screen" : options.camera ? "camera" : "voice",
      options,
      ownLayout: raw.ownLayout === "screen-focused" ? "screen-focused" : DEFAULTS.ownLayout,
      hidePresenter: raw.hidePresenter !== false,
      captions: raw.captions === true,
      readScript: raw.readScript !== false,
      layout: LAYOUT_PRESETS.some((p) => p.id === raw.layout) ? raw.layout : DEFAULTS.layout,
      mirror: raw.mirror === true,
      skipReview: raw.skipReview === true,
      keepReady: raw.keepReady !== false,
      countIn: raw.countIn === true,
    };
  } catch {
    return DEFAULTS;
  }
}

/** What the chosen kind of take records. A screen take keeps the sources that were switched on for it. */
export function optionsFor({ mode, options }: RecordingSettings): RecordingOptions {
  return mode === "screen" ? { ...options, screen: true } : { ...options, ...MODE_SOURCES[mode] };
}

let current: RecordingSettings | null = null;
const listeners = new Set<() => void>();
export const recordingSettings = (): RecordingSettings => (current ??= load());

export function changeRecordingSettings(patch: Partial<RecordingSettings>) {
  current = { ...recordingSettings(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Storage full or blocked: the choices still hold for this visit.
  }
  for (const l of listeners) l();
}

export function useRecordingSettings(): RecordingSettings {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    recordingSettings,
    () => DEFAULTS
  );
}
