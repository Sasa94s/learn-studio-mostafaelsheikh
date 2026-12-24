/**
 * Persona model: how an avatar speaks, how it teaches, and how it performs a script.
 *
 * A persona is not a trained model. It is rules, real examples of Mostafa's explanations
 * (used as few-shot examples for the script LLM), a voice version, and a gesture style.
 * See docs/Avatar-Persona.md.
 */
import type { StageLayerId } from "./blueprint";
import type { MotionPresetId, MotionStyle } from "./avatarMotion";
import type { EmotionSettings, VisibleParts } from "./animationScript";
import type { AvatarVoiceMotion } from "./voiceMotion";

/** Moods a performance beat can ask for. Same set the browser avatar runtime understands. */
export type PersonaMood = "neutral" | "happy" | "excited" | "serious" | "curious" | "concerned";

/**
 * Gestures a beat can ask for. Real avatars map each one to a recorded studio clip;
 * cartoon avatars play it as rigged animation.
 */
export type PersonaGesture =
  | "idle"
  | "point-at-target"
  | "count-on-fingers"
  | "open-hands"
  | "emphasis-beat"
  | "thinking"
  | "thumbs-up"
  | "shrug";

/** The avatar's part in a two-presenter dialogue. */
export type DialogueRole = "expert" | "curious-asker" | "summarizer";

export interface PersonaSpeaking {
  dialectStyle: "egyptian-arabic-tech-english" | "modern-standard-arabic-tech-english" | "english-concise";
  /** Share of words that may be English technical terms, 0 - 0.6. */
  englishTermsShare: number;
  sentenceLength: "short" | "medium" | "long";
  pacingWpm: number; // 115 - 165
  humor: "none" | "light";
  /** Phrases the avatar says often. The script LLM may use them, sparingly. */
  signaturePhrases: string[];
  /** Phrases the avatar never says. The style check flags them. */
  avoidPhrases: string[];
}

export interface PersonaTeaching {
  structure: "problem-why-example-result" | "concept-demo-pitfalls";
  analogyStyle: "everyday-life" | "engineering" | "none";
  /** How a technical term is introduced. */
  termIntro: "english-then-explain" | "arabic-first";
  checkUnderstanding: "every-step" | "end-of-section" | "never";
  dialogueRole: DialogueRole;
}

export interface PersonaDelivery {
  /** A version from the voice library. Missing means no voice picked yet. */
  voiceModelId?: string;
  /** Restyling on top of the voice version, in semitones (-12 - 12). The cartoon uses this. */
  pitchShiftSemitones: number;
  defaultMood: PersonaMood;
  /** 0 calm - 1 animated. Scales how often and how wide gestures are. */
  gestureIntensity: number;
  /** Points at the panel or diagram when the script names it. */
  pointAtPanels: boolean;
  /** How the avatar moves: blinks, breathing, head, face, gestures, eye contact, lips. */
  motion: MotionStyle;
  /** Where its head, torso, brows and eyes get their movement while it speaks, and how much. */
  voiceMotion?: AvatarVoiceMotion;
  /** What the avatar shows of its body; an animation script drives only these parts. */
  visibleParts: VisibleParts;
  /** Which emotions a generated performance may show, and how strong. */
  emotions: EmotionSettings;
}

/** A real explanation by Mostafa, used as a few-shot example of how this avatar talks. */
export interface PersonaExample {
  /** Where it came from: a video title, lesson id or recording name. */
  source: string;
  text: string;
}

export interface AvatarPersona {
  speaking: PersonaSpeaking;
  teaching: PersonaTeaching;
  delivery: PersonaDelivery;
  examples: PersonaExample[];
}

/**
 * A short clip Mostafa made with a voice version (in Applio), for the Preview button. Stored as
 * 16-bit mono WAV at 22.05 kHz, at most 10 seconds, inside the voice document.
 */
export interface VoiceSample {
  /** data:audio/wav;base64,... */
  dataUrl: string;
  durationSec: number;
  /** What the clip says, shown next to Preview. */
  text: string;
  sha256: string;
}

/** What a trained voice is for. A voice trained on songs is never used for a lesson's speech. */
export type VoiceModelKind = "speaking" | "singing";

/**
 * One version of Mostafa's own voice (an RVC model trained in Applio). Only metadata is
 * stored here; the .pth and .index files stay private and go to the voice worker later.
 * Owner only. No other person's voice is ever accepted.
 */
export interface VoiceModelVersion {
  id: string;
  name: string;
  /** Free label such as "v2" or "2026-12 studio mic". */
  versionLabel: string;
  engine: "rvc-applio";
  /** Missing on versions saved before kinds; those are not used for speech until the owner sets it. */
  kind?: VoiceModelKind;
  modelFileName: string;
  /** SHA-256 of the .pth file, computed in the browser. */
  modelSha256: string;
  indexFileName?: string;
  indexSha256?: string;
  /** The owner confirms this is their own voice. Required: forbidUnauthorizedVoiceClone. */
  consent: { ownVoice: true; confirmedAt: string };
  notes: string;
  /** Clip for the Preview button. Missing until the owner adds one. */
  previewSample?: VoiceSample;
  createdAt: string;
}

/** Things on the stage a beat can point at. */
export type PointTarget = Extract<StageLayerId, "diagram" | "drone" | "captions">;

/** One sentence of a performance: who says it, how, and what they do while saying it. */
export interface PerformanceBeat {
  speaker: "primary" | "secondary";
  text: string;
  mood: PersonaMood;
  gesture: PersonaGesture;
  /** Required when gesture is "point-at-target". */
  pointAt?: PointTarget;
  /** The word the gesture lands on (its first occurrence in text). Missing means the beat start. */
  gestureOnWord?: string;
  pauseAfterMs: number; // 0 - 3000
  /** A motion style for this line only, for example a bigger one on the key point. */
  motionPreset?: MotionPresetId;
}

/** The script plus its performance. Output of the script LLM, input of voice and animation. */
export interface PerformanceTrack {
  version: 1;
  beats: PerformanceBeat[];
}
