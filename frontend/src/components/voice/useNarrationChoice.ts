"use client";

/**
 * The narrator as chosen on this device, with what that means for the open scene. The Audio panel's
 * Narration section changes it; the timeline's voice notice makes the voice with the same choice.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { engineStatus, startEngine, type EngineStatus } from "@/lib/voice/engine";
import { narrationLines, staleLines, type NarrationLine } from "@/lib/voice/narration";
import {
  AUTO_KEY,
  CHOICE_CHANGED,
  SPEAKING_KEY,
  STYLE_KEY,
  VOICE_KEY,
  autoVoiceOn,
  keepChoice,
  narratorOf,
  rememberEngineVoices,
  savedChoice,
  savedSpeaking,
  savedVoice,
  voiceMissing,
} from "@/lib/voice/narrator";
import { loadOwnVoices, type OwnVoice } from "@/lib/voice/ownVoices";
import type { Speaking } from "@/lib/voice/speaking";
import { loadTrainedChoice, saveTrainedChoice, trainedKey, type TrainedChoice } from "@/lib/voice/trainer";
import { startNarration } from "./NarrationHost";

export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The trained voice that finishes the narrator's lines from now on, or none. */
export function pickTrained(choice: TrainedChoice | null) {
  try {
    saveTrainedChoice(choice);
  } catch {
    /* no room to remember it */
  }
  window.dispatchEvent(new Event(CHOICE_CHANGED));
}

const NO_VOICES: string[] = [];

export function useNarrationChoice(canManageVoices: boolean) {
  const { lesson, scene } = useStudioScene();
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(() => savedVoice());
  const [pickedStyle, setPickedStyle] = useState<string | null>(() => savedChoice(STYLE_KEY));
  const [speaking, setSpeaking] = useState<Speaking>(savedSpeaking);
  const [byItself, setByItself] = useState(autoVoiceOn);
  const [mine, setMine] = useState<OwnVoice[]>([]);
  const [trainedPick, setTrainedPick] = useState<TrainedChoice | null>(loadTrainedChoice);
  // It is the owner's voice, so nobody else speaks with it.
  const trainedVoice = canManageVoices ? trainedPick : null;

  /** `start`: also start the engine, where this app can. */
  const check = useCallback(async (start = false) => {
    setProblem(null);
    try {
      if (start) await startEngine();
      const now = await engineStatus();
      if (now.state === "ready") rememberEngineVoices(now.voices);
      setStatus(now);
    } catch (err) {
      setStatus(null);
      setProblem(errorText(err));
    }
  }, []);
  useEffect(() => void check(), [check]);

  // Only the owner may speak with their own voice, so nobody else sees it here.
  const readMine = useCallback(() => setMine(canManageVoices ? loadOwnVoices() : []), [canManageVoices]);
  useEffect(readMine, [readMine]);
  useEffect(() => {
    const read = () => {
      setPicked((now) => savedVoice() ?? now);
      setPickedStyle((now) => savedChoice(STYLE_KEY) ?? now);
      setSpeaking((now) => (savedChoice(SPEAKING_KEY) ? savedSpeaking() : now));
      setByItself(autoVoiceOn());
      setTrainedPick(loadTrainedChoice());
      readMine();
    };
    window.addEventListener(CHOICE_CHANGED, read);
    return () => window.removeEventListener(CHOICE_CHANGED, read);
  }, [readMine]);

  const voices = status?.state === "ready" ? status.voices : NO_VOICES;
  const narrator = useMemo(() => narratorOf({ picked, pickedStyle, speaking, voices, mine, trained: trainedVoice }), [picked, pickedStyle, speaking, voices, mine, trainedVoice]);
  const { own, voice, auto, manner, usualStyle, kind, trained } = narrator;
  /** Why the engine that is running cannot speak with this voice. */
  const missingVoice = status?.state === "ready" ? voiceMissing(narrator, voices) : null;
  const canSpeak = status?.state === "ready" && !missingVoice;
  const lines = useMemo(() => narrationLines(scene, lesson?.concepts ?? []), [scene, lesson]);
  const styleFor = useCallback((line: NarrationLine) => narrator.styleFor(scene, line), [narrator, scene]);
  const stale = useMemo(
    () => (scene ? staleLines(scene, lines, { voice, speaking, styleOf: (l) => styleFor(l)?.id, trained: trained ? trainedKey(trained) : undefined }) : []),
    [scene, lines, voice, speaking, styleFor, trained]
  );

  return {
    status,
    check,
    problem: problem ?? missingVoice,
    setProblem,
    canSpeak,
    voices,
    mine,
    readMine,
    own,
    voice,
    auto,
    manner,
    usualStyle,
    speaking,
    kind,
    trained,
    lines,
    stale,
    styleFor,
    pickVoice: (id: string) => {
      setPicked(id);
      keepChoice(VOICE_KEY, id);
    },
    pickStyle: (name: string) => {
      setPickedStyle(name);
      keepChoice(STYLE_KEY, name);
    },
    pickTrained,
    speak: (next: Speaking) => {
      setSpeaking(next);
      keepChoice(SPEAKING_KEY, JSON.stringify(next));
    },
    /** Whether the studio makes the voice of every open project by itself. */
    byItself,
    setByItself: (on: boolean) => {
      setByItself(on);
      keepChoice(AUTO_KEY, on ? "on" : "off");
    },
    /** Makes these lines in the background with the current choice. */
    make: (which: NarrationLine[]) => {
      if (canSpeak && status?.state === "ready")
        startNarration({ lines: which, voice: own ?? voice, styleName: (l) => styleFor(l)?.name ?? null, speaking, trained, canAlign: status.canAlign });
    },
  };
}
