/**
 * Whose voice the narrator has and how it speaks, as last chosen on this device, and what that means
 * for a line. The Audio panel, the timeline's notice and the voice made by itself all read it here.
 */
import type { Scene } from "@/types/timeline";
import { AUTO_STYLE, autoStyle } from "./autoStyle";
import type { MakeNarrationOptions, NarrationLine } from "./narration";
import type { VoiceModelKind } from "@/types/persona";
import { isOwnVoice, loadOwnVoices, styleKind, styleNamed, voiceReference, type OwnVoice, type VoiceStyle } from "./ownVoices";
import { NATURAL, parseSpeaking, type Speaking } from "./speaking";
import { DEFAULT_VOICE, type VoiceReference } from "./engine";
import { loadTrainedChoice, trainedFinish, trainedKey, type TrainedChoice } from "./trainer";

export const VOICE_KEY = "learn-studio.narration-voice.v2";
/** Picked before the default voice was among the engine's voices. Only a pick of an own voice still counts. */
const OLD_VOICE_KEY = "learn-studio.narration-voice.v1";
export const STYLE_KEY = "learn-studio.narration-style.v1";
export const SPEAKING_KEY = "learn-studio.narration-speaking.v1";
/** "off" stops the studio from making the voice of open projects by itself. */
export const AUTO_KEY = "learn-studio.narration-auto.v1";
/** The engine's voices when it last answered, so speech that is already made is found while it is off. */
const ENGINE_VOICES_KEY = "learn-studio.narration-engine-voices.v1";
/** Tells the places that show the choice to read it again. */
export const CHOICE_CHANGED = "learn-studio:narration-choice";

export function savedChoice(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function keepChoice(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* the choice stays for this session */
  }
  window.dispatchEvent(new Event(CHOICE_CHANGED));
}

export function savedVoice(): string | null {
  const old = savedChoice(OLD_VOICE_KEY);
  return savedChoice(VOICE_KEY) ?? (old && isOwnVoice(old) ? old : null);
}

const json = (key: string): unknown => {
  try {
    return JSON.parse(savedChoice(key) ?? "null");
  } catch {
    return null;
  }
};

export const savedSpeaking = (): Speaking => (savedChoice(SPEAKING_KEY) ? parseSpeaking(json(SPEAKING_KEY)) : NATURAL);
export const autoVoiceOn = () => savedChoice(AUTO_KEY) !== "off";

export function rememberEngineVoices(voices: string[]) {
  if (savedChoice(ENGINE_VOICES_KEY) !== JSON.stringify(voices)) keepChoice(ENGINE_VOICES_KEY, JSON.stringify(voices));
}
function engineVoices(): string[] {
  const v = json(ENGINE_VOICES_KEY);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

export interface NarratorPicks {
  picked: string | null;
  pickedStyle: string | null;
  speaking: Speaking;
  /** The voices the engine has. */
  voices: string[];
  /** The owner's voices, when this person may speak with them. */
  mine: OwnVoice[];
  /** The owner's trained voice, under the same rule. */
  trained: TrainedChoice | null;
}

export interface Narrator {
  own: OwnVoice | null;
  /** The voice's name in the engine, or the own voice's id. */
  voice: string;
  /** The studio picks the style for each line. It does until the owner picks one for all of them. */
  auto: boolean;
  manner: VoiceStyle | null;
  speaking: Speaking;
  /** What the lesson's style is: it decides which trained voices fit. Automatic is always speaking. */
  kind: VoiceModelKind;
  /** The trained voice that finishes every line, when it is of the same kind. */
  trained: TrainedChoice | null;
  /** The style for a line that has none of its own. */
  usualStyle: (line: NarrationLine) => VoiceStyle | null;
  /** The line's own style when it has one this voice knows, else the usual one. */
  styleFor: (scene: Pick<Scene, "lineStyles"> | null, line: NarrationLine) => VoiceStyle | null;
}

export function narratorOf({ picked, pickedStyle, speaking, voices, mine, trained }: NarratorPicks): Narrator {
  const own = mine.find((v) => v.id === picked) ?? null;
  const auto = !!own && own.styles.length > 1 && (pickedStyle ?? AUTO_STYLE) === AUTO_STYLE;
  const manner = own ? styleNamed(own, pickedStyle) : null;
  const kind = auto ? "speaking" : styleKind(manner);
  const usualStyle = (line: NarrationLine) => (own && auto ? autoStyle(own, line) : manner);
  return {
    own,
    voice: own ? own.id : picked && voices.includes(picked) ? picked : DEFAULT_VOICE,
    auto,
    manner,
    speaking,
    kind,
    trained: trained && (trained.kind ?? "speaking") === kind ? trained : null,
    usualStyle,
    styleFor: (scene, line) => {
      const asked = scene?.lineStyles?.[line.segmentId]?.toLowerCase();
      return own?.styles.find((s) => s.name.toLowerCase() === asked) ?? usualStyle(line);
    },
  };
}

/** Why this narrator cannot speak with an engine that has these voices, or null. */
export const voiceMissing = (narrator: Pick<Narrator, "own" | "voice">, voices: string[]): string | null =>
  narrator.own || voices.includes(narrator.voice) ? null : `The voice ${narrator.voice} is not installed in the voice engine. Run voice-engine/setup.sh again.`;

/** The narrator as saved on this device. Only the owner may speak with their own voice. */
export const savedNarrator = (canManageVoices: boolean): Narrator =>
  narratorOf({
    picked: savedVoice(),
    pickedStyle: savedChoice(STYLE_KEY),
    speaking: savedSpeaking(),
    voices: engineVoices(),
    mine: canManageVoices ? loadOwnVoices() : [],
    trained: canManageVoices ? loadTrainedChoice() : null,
  });

/** What `makeNarration` needs to speak one batch of lines with this voice. */
export function voiceOptions(
  voice: string | OwnVoice | null,
  styleName: (line: NarrationLine) => string | null,
  trained: TrainedChoice | null
): Pick<MakeNarrationOptions, "voice" | "styleOf" | "referenceFor" | "speakingFor" | "trained" | "finish"> {
  const isOwn = typeof voice === "object" && voice !== null;
  const last = trained ? { trained: trainedKey(trained), finish: trainedFinish(trained, isOwn) } : {};
  if (!isOwn) return { voice, ...last };
  const references = new Map<string, Promise<VoiceReference>>();
  return {
    ...last,
    voice: voice.id,
    styleOf: (line) => styleNamed(voice, styleName(line)).id,
    referenceFor: (id) => {
      const hit = references.get(id) ?? voiceReference(voice, id);
      references.set(id, hit);
      return hit;
    },
    speakingFor: (id) => voice.styles.find((s) => s.id === id)?.speaking,
  };
}
