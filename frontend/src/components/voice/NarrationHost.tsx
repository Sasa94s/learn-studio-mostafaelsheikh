"use client";

/**
 * Makes the scene's narration in the background. It is mounted once on the canvas, so the work goes
 * on when the Audio panel is closed; the panel's section (NarrationSection) starts it, stops it and
 * shows how far it is through the small store below.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useBusyWork } from "@/components/project/busyWork";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { importAudioFile } from "@/lib/audio/localAudio";
import { VoiceEngineOffError, releaseEngine } from "@/lib/voice/engine";
import { makeNarration, placeNarration, type NarrationLine } from "@/lib/voice/narration";

export interface NarrationJob {
  running: boolean;
  /** What is happening, or how the last run ended. */
  message: string | null;
  failed: boolean;
}

interface NarrationRequest {
  lines: NarrationLine[];
  voice: string | null;
  canAlign: boolean;
}

const IDLE: NarrationJob = { running: false, message: null, failed: false };
let job: NarrationJob = IDLE;
let abort: AbortController | null = null;
let runner: ((request: NarrationRequest, signal: AbortSignal) => Promise<NarrationJob>) | null = null;
const listeners = new Set<() => void>();

function publish(next: NarrationJob) {
  job = next;
  listeners.forEach((l) => l());
}

export function useNarrationJob(): NarrationJob {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => job,
    () => IDLE
  );
}

export function startNarration(request: NarrationRequest): void {
  if (abort || !runner) return;
  const own = new AbortController();
  abort = own;
  publish({ running: true, message: "Starting the voice…", failed: false });
  void runner(request, own.signal)
    .catch((err): NarrationJob => ({ running: false, message: err instanceof Error ? err.message : String(err), failed: true }))
    .then((end) => {
      abort = null;
      publish(end);
    });
}

export function stopNarration(): void {
  abort?.abort();
}

const count = (n: number) => `${n} line${n === 1 ? "" : "s"}`;

export function NarrationHost() {
  const studio = useStudioScene();
  // The work takes minutes: it must land on the timeline as it is at the end, not at the start.
  const latest = useRef(studio);
  latest.current = studio;
  const { running } = useNarrationJob();
  useBusyWork(running ? "Making the narration" : null);

  useEffect(() => {
    runner = async ({ lines, voice, canAlign }, signal) => {
      const { sceneId, lesson } = latest.current;
      const { takes, untimed, error } = await makeNarration(lines, {
        voice,
        canAlign,
        signal,
        save: async (wav, name) => (await importAudioFile(new File([wav], name, { type: "audio/wav" }), "ai-voice")).ref,
        onProgress: (step, done, total) =>
          publish({ running: true, failed: false, message: step === "speaking" ? `Speaking line ${done + 1} of ${total}…` : `Timing the words, line ${done + 1} of ${total}…` }),
      });
      if (!(error instanceof VoiceEngineOffError)) void releaseEngine();
      const now = latest.current;
      if (takes.length) {
        if (now.lesson?.id !== lesson?.id || !now.video.scenes.some((s) => s.id === sceneId))
          return { running: false, failed: true, message: "The scene is no longer open, so its narration was not added." };
        const concepts = now.lesson?.concepts ?? [];
        now.setVideo({ ...now.video, scenes: now.video.scenes.map((s) => (s.id === sceneId ? placeNarration(s, concepts, takes) : s)) });
      }
      const added = `${count(takes.length)} of ${lines.length} added to the timeline`;
      if (error) return { running: false, failed: true, message: `${error.message} ${takes.length ? `${added}.` : ""}`.trim() };
      if (signal.aborted) return { running: false, failed: false, message: takes.length ? `Stopped. ${added}.` : "Stopped." };
      return { running: false, failed: false, message: `${added}.${untimed && canAlign ? ` ${count(untimed)} without word times.` : ""}` };
    };
    return () => {
      runner = null;
      stopNarration();
    };
  }, []);
  return null;
}
