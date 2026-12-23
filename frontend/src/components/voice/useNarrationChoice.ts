"use client";

/**
 * Whose voice the narrator has and how it speaks, as last chosen on this device, with what that
 * means for the open scene. The Audio panel's Narration section changes it; the timeline's voice
 * notice makes the voice with the same choice.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { AUTO_STYLE, autoStyle } from "@/lib/voice/autoStyle";
import { engineStatus, type EngineStatus } from "@/lib/voice/engine";
import { narrationLines, staleLines, type NarrationLine } from "@/lib/voice/narration";
import { loadOwnVoices, styleNamed, type OwnVoice } from "@/lib/voice/ownVoices";
import { NATURAL, parseSpeaking, type Speaking } from "@/lib/voice/speaking";
import { loadTrainedChoice, saveTrainedChoice, trainedKey, type TrainedChoice } from "@/lib/voice/trainer";
import { startNarration } from "./NarrationHost";

const VOICE_KEY = "learn-studio.narration-voice.v1";
const STYLE_KEY = "learn-studio.narration-style.v1";
const SPEAKING_KEY = "learn-studio.narration-speaking.v1";
/** Tells the other places that show the choice to read it again. */
const CHANGED = "learn-studio:narration-choice";

function saved(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function keep(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* the choice stays for this session */
  }
  window.dispatchEvent(new Event(CHANGED));
}

function savedSpeaking(): Speaking {
  try {
    return parseSpeaking(JSON.parse(saved(SPEAKING_KEY) ?? "null"));
  } catch {
    return NATURAL;
  }
}

export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The trained voice that finishes the narrator's lines from now on, or none. */
export function pickTrained(choice: TrainedChoice | null) {
  try {
    saveTrainedChoice(choice);
  } catch {
    /* no room to remember it */
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function useNarrationChoice(canManageVoices: boolean) {
  const { lesson, scene } = useStudioScene();
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(() => saved(VOICE_KEY));
  const [pickedStyle, setPickedStyle] = useState<string | null>(() => saved(STYLE_KEY));
  const [speaking, setSpeaking] = useState<Speaking>(savedSpeaking);
  const [mine, setMine] = useState<OwnVoice[]>([]);
  const [trainedPick, setTrainedPick] = useState<TrainedChoice | null>(loadTrainedChoice);
  // It is the owner's voice, so nobody else speaks with it.
  const trained = canManageVoices ? trainedPick : null;

  const check = useCallback(async () => {
    setProblem(null);
    try {
      setStatus(await engineStatus());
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
      setPicked((now) => saved(VOICE_KEY) ?? now);
      setPickedStyle((now) => saved(STYLE_KEY) ?? now);
      setSpeaking((now) => (saved(SPEAKING_KEY) ? savedSpeaking() : now));
      setTrainedPick(loadTrainedChoice());
      readMine();
    };
    window.addEventListener(CHANGED, read);
    return () => window.removeEventListener(CHANGED, read);
  }, [readMine]);

  const voices = status?.state === "ready" ? status.voices : [];
  const own = mine.find((v) => v.id === picked) ?? null;
  const voice = own ? own.id : picked && voices.includes(picked) ? picked : (voices[0] ?? null);
  /** The studio picks the style for each line. It does until the owner picks one for all of them. */
  const auto = !!own && own.styles.length > 1 && (pickedStyle ?? AUTO_STYLE) === AUTO_STYLE;
  const manner = own ? styleNamed(own, pickedStyle) : null;
  const lines = useMemo(() => narrationLines(scene, lesson?.concepts ?? []), [scene, lesson]);
  /** The style for a line that has none of its own. */
  const usualStyle = useCallback((line: NarrationLine) => (own && auto ? autoStyle(own, line) : manner), [own, auto, manner]);
  /** The line's own style when it has one this voice knows, else the usual one. */
  const styleFor = useCallback(
    (line: NarrationLine) => {
      const asked = scene?.lineStyles?.[line.segmentId]?.toLowerCase();
      return own?.styles.find((s) => s.name.toLowerCase() === asked) ?? usualStyle(line);
    },
    [scene, own, usualStyle]
  );
  const stale = useMemo(
    () => (scene ? staleLines(scene, lines, { voice, speaking, styleOf: (l) => styleFor(l)?.id, trained: trained ? trainedKey(trained) : undefined }) : []),
    [scene, lines, voice, speaking, styleFor, trained]
  );

  return {
    status,
    check,
    problem,
    setProblem,
    voices,
    mine,
    readMine,
    own,
    voice,
    auto,
    manner,
    usualStyle,
    speaking,
    trained,
    lines,
    stale,
    styleFor,
    pickVoice: (id: string) => {
      setPicked(id);
      keep(VOICE_KEY, id);
    },
    pickStyle: (name: string) => {
      setPickedStyle(name);
      keep(STYLE_KEY, name);
    },
    pickTrained,
    speak: (next: Speaking) => {
      setSpeaking(next);
      keep(SPEAKING_KEY, JSON.stringify(next));
    },
    /** Makes these lines in the background with the current choice. */
    make: (which: NarrationLine[]) => {
      if (status?.state === "ready")
        startNarration({ lines: which, voice: own ?? voice, styleName: (l) => styleFor(l)?.name ?? null, speaking, trained, canAlign: status.canAlign });
    },
  };
}
