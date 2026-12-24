"use client";

/**
 * Makes the voice of every open project by itself, so that Play has sound. `AutoVoiceMaker` is on the
 * page, above the tabs: it speaks the missing lines of each tab, the shown one first, and keeps the
 * speech on this device. `AutoVoiceLayer` is on the canvas and puts that speech on the timeline
 * (lib/voice/autoVoice.ts). Work the owner starts goes first: it stops this one, which goes on later.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { BlueprintPreset } from "@/types/blueprint";
import type { Lesson } from "@/types/course";
import { busyWork } from "@/components/project/busyWork";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { importAudioFile } from "@/lib/audio/localAudio";
import { getMediaStore } from "@/lib/media/localStore";
import { seedProjectVideo } from "@/lib/stage/scriptScenes";
import { KEPT_SPEECH_CHANGED, keepSpeech, linesToSpeak, withKeptSpeech } from "@/lib/voice/autoVoice";
import { engineStatus, holdEngine, releaseEngine, startEngine } from "@/lib/voice/engine";
import { makeNarration, type NarrationLine } from "@/lib/voice/narration";
import { CHOICE_CHANGED, autoVoiceOn, rememberEngineVoices, savedNarrator, voiceMissing, voiceOptions } from "@/lib/voice/narrator";
import { trainerStatus } from "@/lib/voice/trainer";
import type { Scene } from "@/types/timeline";

export interface AutoVoiceWork {
  state: "idle" | "working" | "off" | "waiting" | "failed";
  /** The lesson being spoken. */
  lessonId: string | null;
  message: string | null;
}

const IDLE: AutoVoiceWork = { state: "idle", lessonId: null, message: null };
let work: AutoVoiceWork = IDLE;
let abort: AbortController | null = null;
const listeners = new Set<() => void>();

function publish(next: AutoVoiceWork) {
  work = next;
  listeners.forEach((l) => l());
}

export function useAutoVoiceWork(): AutoVoiceWork {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => work,
    () => IDLE
  );
}

/** How much of the owner's own work is with the engine now. */
let owners = 0;

/**
 * Stops the line being spoken, for work the owner asked for, and speaks nothing until that work calls
 * the answer. It goes on by itself afterwards.
 */
export function yieldAutoVoice(): () => void {
  abort?.abort();
  owners++;
  let held = true;
  return () => {
    if (held) owners--;
    held = false;
  };
}

export interface OpenLesson {
  lesson: Lesson;
  preset: BlueprintPreset;
}

/** After an edit, before looking for lines to speak. */
const SETTLE_MS = 1500;
/** When something else is running, or the owner's work took the engine. */
const WAIT_MS = 5_000;
/** While the engine is not running. */
const OFF_MS = 15_000;
/** While a voice is being trained, which needs the graphics chip for itself, or the narrator's voice is not installed. */
const LONG_MS = 60_000;
/** After an error; it doubles each time. */
const FAILED_MS = 60_000;

/** `open`: the lesson of every open tab, the one shown first. */
export function AutoVoiceMaker({ open, canManageVoices }: { open: OpenLesson[]; canManageVoices: boolean }) {
  const latest = useRef({ open, canManageVoices });
  latest.current = { open, canManageVoices };
  const kick = useRef<(ms?: number) => void>(() => {});

  useEffect(() => {
    let gone = false;
    let running = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    /** Something changed while it was running, so it looks once more. */
    let again = false;
    /** The engine loaded a model for this round. */
    let spoke = false;

    const later = (ms = SETTLE_MS) => {
      clearTimeout(timer);
      if (!gone) timer = setTimeout(() => void round(), ms);
    };

    /** The next scene with lines to speak, in tab order. */
    const next = async (): Promise<{ lessonId: string; scene: Scene; lines: NarrationLine[] } | null> => {
      const files = new Set((await getMediaStore().listMedia()).map((m) => m.id));
      const narrator = savedNarrator(latest.current.canManageVoices);
      for (const { lesson, preset } of latest.current.open)
        for (const scene of seedProjectVideo(preset, lesson).scenes) {
          const lines = linesToSpeak(narrator, scene, lesson.concepts, (id) => files.has(id));
          if (lines.length) return { lessonId: lesson.id, scene, lines };
        }
      return null;
    };

    /** Speaks scenes until nothing is left. Answers when to look again, or null to wait for a change. */
    const speakAll = async (): Promise<number | null> => {
      for (;;) {
        if (gone || !autoVoiceOn()) return null;
        if (owners || busyWork()) return WAIT_MS;
        if (!(await next())) return null;
        const trainer = await trainerStatus().catch(() => null);
        if (trainer?.run?.state === "running") {
          publish({ state: "waiting", lessonId: null, message: "The voice of open projects waits until the training ends." });
          return LONG_MS;
        }
        let status = await engineStatus();
        if (status.state === "off" && (await startEngine())) status = await engineStatus();
        if (status.state !== "ready") {
          publish({ state: "off", lessonId: null, message: null });
          return OFF_MS;
        }
        rememberEngineVoices(status.voices);
        // Again, now that the engine's voices are known: the speech may be here already.
        const job = await next();
        if (!job || gone) return null;
        const { lessonId, scene, lines } = job;
        const narrator = savedNarrator(latest.current.canManageVoices);
        const missing = voiceMissing(narrator, status.voices);
        if (missing) {
          publish({ state: "failed", lessonId: null, message: missing });
          return LONG_MS;
        }
        // The owner may have started something while the engine was being asked.
        if (owners || busyWork()) return WAIT_MS;
        const own = new AbortController();
        abort = own;
        const say = (step: string, done: number, total: number) => publish({ state: "working", lessonId, message: `Making the voice by itself: ${step} ${done + 1} of ${total}…` });
        say("line", 0, lines.length);
        spoke = true;
        const { takes, error } = await makeNarration(lines, {
          ...voiceOptions(narrator, scene),
          canAlign: status.canAlign,
          signal: own.signal,
          save: async (wav, name) => (await importAudioFile(new File([wav], name, { type: "audio/wav" }), "ai-voice")).ref,
          onProgress: (step, done, total) => say(step === "speaking" ? "line" : "timing the words of line", done, total),
        });
        abort = null;
        if (takes.length) keepSpeech(narrator, scene, lines, takes);
        if (error) throw error;
        if (own.signal.aborted) return WAIT_MS;
        failures = 0;
      }
    };

    const round = async () => {
      if (running) return later(WAIT_MS);
      running = true;
      const done = holdEngine();
      let wait: number | null;
      try {
        wait = await speakAll();
        if (work.state === "working" || wait === null) publish(IDLE);
      } catch (err) {
        wait = FAILED_MS * 2 ** Math.min(failures++, 5);
        publish({ state: "failed", lessonId: null, message: err instanceof Error ? err.message : String(err) });
      }
      done();
      if (spoke) void releaseEngine();
      spoke = running = false;
      if (wait !== null) later(wait);
      else if (again) later();
      again = false;
    };

    kick.current = (ms) => {
      if (running) again = true;
      else later(ms);
    };
    const onChange = () => kick.current();
    window.addEventListener(CHOICE_CHANGED, onChange);
    later();
    return () => {
      gone = true;
      clearTimeout(timer);
      window.removeEventListener(CHOICE_CHANGED, onChange);
      abort?.abort();
      publish(IDLE);
    };
  }, []);

  const lessons = open.map((o) => o.lesson);
  const seen = useRef<Lesson[]>([]);
  useEffect(() => {
    if (lessons.length === seen.current.length && lessons.every((l, i) => l === seen.current[i])) return;
    seen.current = lessons;
    kick.current();
  });
  return null;
}

/** Puts the kept speech on the open project's timeline, while nothing plays or records from it. */
export function AutoVoiceLayer({ canManageVoices }: { canManageVoices: boolean }) {
  const { lesson, video, showVideo, canEdit, playing } = useStudioScene();
  const { state, lessonId } = useAutoVoiceWork();
  const [changes, setChanges] = useState(0);
  useEffect(() => {
    const more = () => setChanges((n) => n + 1);
    window.addEventListener(KEPT_SPEECH_CHANGED, more);
    window.addEventListener(CHOICE_CHANGED, more);
    return () => {
      window.removeEventListener(KEPT_SPEECH_CHANGED, more);
      window.removeEventListener(CHOICE_CHANGED, more);
    };
  }, []);

  /** A scene that is being spoken gets its lines together, not one by one under the owner's hands. */
  const partial = state !== "working" || lessonId !== lesson?.id;
  useEffect(() => {
    if (!lesson || !canEdit || playing) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const put = async () => {
      if (busyWork()) {
        timer = setTimeout(() => void put(), 2000);
        return;
      }
      const files = new Set((await getMediaStore().listMedia()).map((m) => m.id));
      if (gone || !autoVoiceOn()) return;
      const next = withKeptSpeech(video, lesson.concepts, savedNarrator(canManageVoices), (id) => files.has(id), partial);
      if (next !== video) showVideo(video, next);
    };
    void put().catch((err) => console.error("The voice could not be put on the timeline:", err));
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [lesson, video, showVideo, canEdit, playing, canManageVoices, partial, changes]);
  return null;
}
