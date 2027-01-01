/**
 * Whose voice the narrator has and how it speaks, as last chosen on this device, and what that means
 * for a line. The Audio panel, the timeline's notice and the voice made by itself all read it here.
 */
import { encodeWav } from "@/lib/audio/voicePreview";
import { getMediaStore } from "@/lib/media/localStore";
import type { LocalMediaRef, Scene } from "@/types/timeline";
import { AUTO_STYLE, autoStyle } from "./autoStyle";
import type { MakeNarrationOptions, NarrationLine } from "./narration";
import type { VoiceModelKind } from "@/types/persona";
import { isOwnVoice, loadOwnVoices, styleKind, styleNamed, voiceReference, type OwnVoice, type VoiceStyle } from "./ownVoices";
import { lineLacks } from "./lineVoice";
import { decodeRecording } from "./takes";
import { NATURAL, combineSpeaking, parseSpeaking, type Speaking } from "./speaking";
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
/** The voices the engine had when it was last seen running. */
export function engineVoices(): string[] {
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
  /** Lines may use the voice settings they have of their own, which are the owner's voice too. */
  owner?: boolean;
}

type LineSettings = Pick<Scene, "lineStyles" | "lineVoices">;

/** How one line is said. */
export interface SaidLine {
  voice: string;
  style: VoiceStyle | null;
  trained: TrainedChoice | null;
  /** The recording it starts from, in place of the narrator. */
  sung: LocalMediaRef | null;
  speaking: Speaking;
  /** Semitones, for a person in an acted scene. */
  pitch: number;
  /** How wide its melody is made: 1 is the voice's own. */
  range: number;
}

export interface Narrator {
  own: OwnVoice | null;
  /** All the owner's voices, for lines with a style of their own. */
  mine: OwnVoice[];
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
  styleFor: (scene: LineSettings | null, line: NarrationLine) => VoiceStyle | null;
  /** With the line's own voice settings, when it has any that are complete. */
  lineVoice: (scene: LineSettings | null, line: NarrationLine) => SaidLine;
}

export function narratorOf({ picked, pickedStyle, speaking, voices, mine, trained: pickedTrained, owner }: NarratorPicks): Narrator {
  const own = mine.find((v) => v.id === picked) ?? null;
  const auto = !!own && own.styles.length > 1 && (pickedStyle ?? AUTO_STYLE) === AUTO_STYLE;
  const manner = own ? styleNamed(own, pickedStyle) : null;
  const kind = auto ? "speaking" : styleKind(manner);
  const usualStyle = (line: NarrationLine) => (own && auto ? autoStyle(own, line) : manner);
  const voice = own ? own.id : picked && voices.includes(picked) ? picked : DEFAULT_VOICE;
  const ofKind = (choice: TrainedChoice | null, k: VoiceModelKind) => (choice && (choice.kind ?? "speaking") === k ? choice : null);
  const trained = ofKind(pickedTrained, kind);
  const styleFor: Narrator["styleFor"] = (scene, line) => {
    const asked = scene?.lineStyles?.[line.segmentId]?.toLowerCase();
    return own?.styles.find((s) => s.name.toLowerCase() === asked) ?? usualStyle(line);
  };
  const usualVoice = (scene: LineSettings | null, line: NarrationLine): Omit<SaidLine, "speaking" | "pitch" | "range"> => {
    const engine = line.role?.engine;
    // Another voice of the engine: the owner's styles and trained voice belong to the narrator.
    if (engine && voices.includes(engine) && engine !== voice) return { voice: engine, style: null, trained: null, sung: null };
    // In an acted scene the owner's own voice belongs to their part; everyone else has the studio's.
    if (line.role && !line.role.presenter && (own || trained) && voices.includes(DEFAULT_VOICE)) return { voice: DEFAULT_VOICE, style: null, trained: null, sung: null };
    // Their part is in their own voice, also when the lesson's narrator is another.
    if (line.role?.presenter && !own && !trained && mine.length && (!picked || picked === DEFAULT_VOICE)) return { voice: mine[0].id, style: autoStyle(mine[0], line), trained: null, sung: null };
    return { voice, style: styleFor(scene, line), trained, sung: null };
  };
  const spoken = ({ role, pace }: NarrationLine): Pick<SaidLine, "speaking" | "pitch" | "range"> => ({ speaking: role ? combineSpeaking(speaking, { pace: role.pace, pauses: role.pauses }) : pace ? combineSpeaking(speaking, { pace, pauses: 1 }) : speaking, pitch: role?.pitch ?? 0, range: role?.range ?? 1 });
  return {
    own,
    mine,
    voice,
    auto,
    manner,
    speaking,
    kind,
    trained,
    usualStyle,
    styleFor,
    lineVoice: (scene, line) => {
      const how = spoken(line);
      const usual: SaidLine = { ...usualVoice(scene, line), ...how };
      const set = owner ? scene?.lineVoices?.[line.segmentId] : undefined;
      if (!set || lineLacks(set)) return usual;
      const from = mine.find((v) => v.id === set.style?.voice);
      const style = from?.styles.find((s) => s.id === set.style?.id);
      const lineKind = style ? styleKind(style) : set.kind;
      const finish = ofKind(set.trained !== undefined ? set.trained : line.role && !line.role.presenter ? null : pickedTrained, lineKind);
      if (set.sung && finish) return { voice, style: null, trained: finish, sung: set.sung, ...how };
      return from && style ? { voice: from.id, style, trained: finish, sung: null, ...how } : { ...usual, trained: ofKind(finish, kind) };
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
    owner: canManageVoices,
  });

/** A sung recording as the trainer takes it: one channel, in a WAV. */
async function readSung(ref: LocalMediaRef): Promise<ArrayBuffer> {
  const got = await getMediaStore().getMedia(ref.mediaId);
  if (!got) throw new Error("The sung recording of this line is not on this device.");
  const { samples, sampleRate } = await decodeRecording(got.blob, 48_000);
  return encodeWav(samples, sampleRate).buffer as ArrayBuffer;
}

/** What `makeNarration` and `sayLine` need to say this scene's lines with this narrator. */
export function voiceOptions(
  narrator: Narrator,
  scene: LineSettings | null
): Pick<MakeNarrationOptions, "voice" | "speaking" | "pitchOf" | "rangeOf" | "styleOf" | "referenceFor" | "speakingFor" | "trained" | "finish" | "sungOf" | "readSung"> {
  const how = (line: NarrationLine) => narrator.lineVoice(scene, line);
  const withStyle = (id: string) => narrator.mine.find((v) => v.styles.some((s) => s.id === id));
  const references = new Map<string, Promise<VoiceReference>>();
  const finishers = new Map<string, ReturnType<typeof trainedFinish>>();
  return {
    voice: (line) => how(line).voice,
    speaking: (line) => how(line).speaking,
    pitchOf: (line) => how(line).pitch,
    // A melody that was sung stays as it was.
    rangeOf: (line) => (how(line).sung ? 1 : how(line).range),
    styleOf: (line) => how(line).style?.id,
    referenceFor: (id) => {
      const voice = withStyle(id);
      if (!voice) return Promise.reject(new Error("This way of speaking is not on this device."));
      const hit = references.get(id) ?? voiceReference(voice, id);
      references.set(id, hit);
      return hit;
    },
    speakingFor: (id) => withStyle(id)?.styles.find((s) => s.id === id)?.speaking,
    trained: (line) => {
      const { trained } = how(line);
      return trained ? trainedKey(trained) : undefined;
    },
    finish: async (wav, signal, line) => {
      const { trained, style, sung } = how(line);
      if (!trained) return wav;
      // The owner's own recordings are at their own pitch, and a melody stays where it was sung.
      const ownPitch = !!style || !!sung;
      const key = `${trainedKey(trained)} ${ownPitch}`;
      const finish = finishers.get(key) ?? trainedFinish(trained, ownPitch);
      finishers.set(key, finish);
      return finish(wav, signal);
    },
    sungOf: (line) => how(line).sung ?? undefined,
    readSung,
  };
}
