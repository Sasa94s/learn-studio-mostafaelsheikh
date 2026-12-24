/**
 * Persona model for avatars: defaults, checks, the voice library rules, the script prompt
 * and the style check for performance tracks. See docs/Avatar-Persona.md.
 */
import type { AvatarKind, AvatarProfile } from "@/types/avatar";
import { AVATAR_VOICE_MOTION, cleanAvatarVoiceMotion } from "@/lib/voiceMotion/settings";
import { AUTO_EMOTIONS, sanitizeEmotionSettings } from "./emotions";
import { MAX_PREVIEW_DATA_URL_CHARS, MAX_PREVIEW_SECONDS, PREVIEW_DATA_URL } from "@/lib/audio/voicePreview";
import type { StageLayerId } from "@/types/blueprint";
import { VISIBLE_PARTS_IDS } from "./animationScript";
import { MOTION_PRESET_IDS, defaultMotionStyle, normalizeMotionStyle, validateMotionStyle } from "./motionStyles";
import type {
  AvatarPersona,
  PerformanceBeat,
  PerformanceTrack,
  PersonaGesture,
  PersonaMood,
  PointTarget,
  VoiceModelVersion,
} from "@/types/persona";

export const PERSONA_MOODS: PersonaMood[] = ["neutral", "happy", "excited", "serious", "curious", "concerned"];
export const PERSONA_GESTURES: PersonaGesture[] = [
  "idle",
  "point-at-target",
  "count-on-fingers",
  "open-hands",
  "emphasis-beat",
  "thinking",
  "thumbs-up",
  "shrug",
];
export const POINT_TARGETS: PointTarget[] = ["diagram", "drone", "captions"];

export const PERSONA_LIMITS = {
  englishTermsShare: { min: 0, max: 0.6 },
  pacingWpm: { min: 115, max: 165 },
  pitchShiftSemitones: { min: -12, max: 12 },
  gestureIntensity: { min: 0, max: 1 },
  maxPhrases: 20,
  maxPhraseChars: 80,
  maxExamples: 10,
  maxExampleChars: 1500,
  maxSourceChars: 120,
  maxPauseMs: 3000,
  maxBeats: 400,
  maxBeatChars: 600,
} as const;

/** Words most sentences should stay under, by sentence length setting. */
const SENTENCE_WORD_LIMIT = { short: 14, medium: 22, long: 32 } as const;

/** Real avatars explain; cartoon avatars ask and sum up, in a restyled version of the same voice. */
export function defaultPersona(kind: AvatarKind): AvatarPersona {
  const real = kind === "primary-human-3d";
  return {
    speaking: {
      dialectStyle: "egyptian-arabic-tech-english",
      englishTermsShare: 0.25,
      sentenceLength: real ? "medium" : "short",
      pacingWpm: real ? 138 : 145,
      humor: real ? "none" : "light",
      signaturePhrases: [],
      avoidPhrases: [],
    },
    teaching: {
      structure: "problem-why-example-result",
      analogyStyle: real ? "engineering" : "everyday-life",
      termIntro: "english-then-explain",
      checkUnderstanding: real ? "end-of-section" : "every-step",
      dialogueRole: real ? "expert" : "curious-asker",
    },
    delivery: {
      voiceModelId: undefined,
      pitchShiftSemitones: real ? 0 : 3,
      defaultMood: real ? "neutral" : "curious",
      gestureIntensity: real ? 0.4 : 0.7,
      pointAtPanels: true,
      motion: defaultMotionStyle(real),
      voiceMotion: AVATAR_VOICE_MOTION,
      visibleParts: "upper-body",
      emotions: AUTO_EMOTIONS,
    },
    examples: [],
  };
}

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  const v = typeof n === "number" && Number.isFinite(n) ? n : fallback;
  return Math.min(max, Math.max(min, v));
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

function cleanPhrases(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((p): p is string => typeof p === "string")
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, PERSONA_LIMITS.maxPhrases);
}

/** Fills missing persona fields from the defaults for the avatar's kind and clamps numbers. */
export function normalizePersona(raw: Partial<AvatarPersona> | undefined, kind: AvatarKind): AvatarPersona {
  const d = defaultPersona(kind);
  const s = { ...d.speaking, ...(raw?.speaking ?? {}) };
  const t = { ...d.teaching, ...(raw?.teaching ?? {}) };
  const v = { ...d.delivery, ...(raw?.delivery ?? {}) };
  const L = PERSONA_LIMITS;
  return {
    speaking: {
      dialectStyle: oneOf(s.dialectStyle, ["egyptian-arabic-tech-english", "modern-standard-arabic-tech-english", "english-concise"], d.speaking.dialectStyle),
      englishTermsShare: clamp(s.englishTermsShare, L.englishTermsShare.min, L.englishTermsShare.max, d.speaking.englishTermsShare),
      sentenceLength: oneOf(s.sentenceLength, ["short", "medium", "long"], d.speaking.sentenceLength),
      pacingWpm: Math.round(clamp(s.pacingWpm, L.pacingWpm.min, L.pacingWpm.max, d.speaking.pacingWpm)),
      humor: oneOf(s.humor, ["none", "light"], d.speaking.humor),
      signaturePhrases: cleanPhrases(s.signaturePhrases),
      avoidPhrases: cleanPhrases(s.avoidPhrases),
    },
    teaching: {
      structure: oneOf(t.structure, ["problem-why-example-result", "concept-demo-pitfalls"], d.teaching.structure),
      analogyStyle: oneOf(t.analogyStyle, ["everyday-life", "engineering", "none"], d.teaching.analogyStyle),
      termIntro: oneOf(t.termIntro, ["english-then-explain", "arabic-first"], d.teaching.termIntro),
      checkUnderstanding: oneOf(t.checkUnderstanding, ["every-step", "end-of-section", "never"], d.teaching.checkUnderstanding),
      dialogueRole: oneOf(t.dialogueRole, ["expert", "curious-asker", "summarizer"], d.teaching.dialogueRole),
    },
    delivery: {
      voiceModelId: typeof v.voiceModelId === "string" && v.voiceModelId ? v.voiceModelId : undefined,
      pitchShiftSemitones: Math.round(clamp(v.pitchShiftSemitones, L.pitchShiftSemitones.min, L.pitchShiftSemitones.max, d.delivery.pitchShiftSemitones)),
      defaultMood: oneOf(v.defaultMood, PERSONA_MOODS, d.delivery.defaultMood),
      gestureIntensity: clamp(v.gestureIntensity, L.gestureIntensity.min, L.gestureIntensity.max, d.delivery.gestureIntensity),
      pointAtPanels: v.pointAtPanels !== false,
      motion: normalizeMotionStyle(raw?.delivery?.motion, kind === "primary-human-3d"),
      voiceMotion: cleanAvatarVoiceMotion(v.voiceMotion),
      visibleParts: oneOf(v.visibleParts, VISIBLE_PARTS_IDS, d.delivery.visibleParts),
      emotions: sanitizeEmotionSettings(v.emotions) ?? d.delivery.emotions,
    },
    examples: Array.isArray(raw?.examples)
      ? raw!.examples
          .filter((e) => e && typeof e.text === "string" && e.text.trim())
          .map((e) => ({ source: String(e.source ?? "").trim(), text: e.text.trim() }))
      : [],
  };
}

/** Problems that stop a persona from being saved. */
export function validatePersona(p: AvatarPersona, voiceModels?: VoiceModelVersion[]): string[] {
  const L = PERSONA_LIMITS;
  const problems: string[] = [];
  for (const [label, list] of [
    ["Signature phrases", p.speaking.signaturePhrases],
    ["Phrases to avoid", p.speaking.avoidPhrases],
  ] as const) {
    if (list.length > L.maxPhrases) problems.push(`${label}: at most ${L.maxPhrases}.`);
    if (list.some((x) => x.length > L.maxPhraseChars)) problems.push(`${label}: each at most ${L.maxPhraseChars} characters.`);
  }
  if (p.examples.length > L.maxExamples) problems.push(`Keep at most ${L.maxExamples} examples.`);
  if (p.examples.some((e) => e.text.length > L.maxExampleChars)) {
    problems.push(`Each example is at most ${L.maxExampleChars} characters. Split a long one.`);
  }
  if (p.examples.some((e) => e.source.length > L.maxSourceChars)) problems.push("An example's source label is too long.");
  problems.push(...validateMotionStyle(p.delivery.motion).map((m) => `Motion style: ${m}`));
  if (voiceModels && p.delivery.voiceModelId && !voiceModels.some((v) => v.id === p.delivery.voiceModelId)) {
    problems.push("The picked voice version is no longer in the voice library.");
  }
  const picked = voiceModels?.find((v) => v.id === p.delivery.voiceModelId);
  if (picked && picked.kind !== "speaking") {
    problems.push("The picked voice version is not a speaking voice. Pick another, or set what it is for in the voice library.");
  }
  return problems;
}

/** The persona an avatar speaks with: its own, or the defaults for its kind. */
export function personaFor(avatar: Pick<AvatarProfile, "kind" | "persona">): AvatarPersona {
  return normalizePersona(avatar.persona, avatar.kind);
}

// ---------------------------------------------------------------- voice library

const SHA256 = /^[0-9a-f]{64}$/;
export const VOICE_MODEL_FILE = /^[^/\\]{1,120}\.pth$/i;
export const VOICE_INDEX_FILE = /^[^/\\]{1,120}\.index$/i;

/** Problems that stop a voice version from being saved. */
export function validateVoiceModel(v: VoiceModelVersion): string[] {
  const problems: string[] = [];
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(v.id)) problems.push("Bad voice id.");
  if (!v.name.trim() || v.name.length > 120) problems.push("Give the voice a name (up to 120 characters).");
  if (!v.versionLabel.trim() || v.versionLabel.length > 40) problems.push("Give the version a label like v2 (up to 40 characters).");
  if (v.engine !== "rvc-applio") problems.push("Only RVC models from Applio are supported.");
  if (v.kind !== "speaking" && v.kind !== "singing") problems.push("Say if the voice is for speaking or for singing.");
  if (!VOICE_MODEL_FILE.test(v.modelFileName) || !SHA256.test(v.modelSha256)) problems.push("Pick the voice's .pth model file.");
  if ((v.indexFileName || v.indexSha256) && !(v.indexFileName && VOICE_INDEX_FILE.test(v.indexFileName) && v.indexSha256 && SHA256.test(v.indexSha256))) {
    problems.push("The .index file is not valid. Pick it again or leave it out.");
  }
  if (!v.consent || v.consent.ownVoice !== true || !v.consent.confirmedAt) {
    problems.push("Confirm this is your own voice. Other people's voices are never accepted.");
  }
  if (v.notes.length > 1000) problems.push("Notes are at most 1000 characters.");
  const s = v.previewSample;
  if (s) {
    if (!PREVIEW_DATA_URL.test(s.dataUrl) || s.dataUrl.length > MAX_PREVIEW_DATA_URL_CHARS) {
      problems.push("The preview clip must be a stored WAV of at most 10 seconds. Pick it again.");
    }
    if (!(s.durationSec > 0 && s.durationSec <= MAX_PREVIEW_SECONDS)) problems.push("The preview clip is at most 10 seconds.");
    if (s.text.length > 300) problems.push("The preview clip's line is at most 300 characters.");
    if (!SHA256.test(s.sha256)) problems.push("The preview clip has no valid hash. Pick it again.");
  }
  return problems;
}

/** SHA-256 of a file, in hex, computed in the browser. The file itself is not uploaded. */
export async function sha256OfFile(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function newVoiceModelId(): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `voice_${Date.now().toString(36)}_${rand}`;
}

/** Avatars that speak with a voice version, so a delete can say what it affects. */
export function avatarsUsingVoice(avatars: AvatarProfile[], voiceId: string): AvatarProfile[] {
  return avatars.filter((a) => a.persona?.delivery?.voiceModelId === voiceId);
}

// ---------------------------------------------------------------- performance track

// Marks (\p{M}) keep Arabic vowel signs and shadda inside their word.
const WORD = /[\p{L}\p{M}\p{N}_'-]+/gu;
const LATIN_WORD = /^[A-Za-z][A-Za-z0-9_'-]*$/;

export function wordsOf(text: string): string[] {
  return text.match(WORD) ?? [];
}

/** Seconds a track takes at each speaker's pace, pauses included. */
export function estimateDurationSec(track: PerformanceTrack, primary: AvatarPersona, secondary: AvatarPersona): number {
  let sec = 0;
  for (const b of track.beats) {
    const wpm = (b.speaker === "primary" ? primary : secondary).speaking.pacingWpm;
    sec += (wordsOf(b.text).length / wpm) * 60 + b.pauseAfterMs / 1000;
  }
  return Math.round(sec * 10) / 10;
}

export interface PerformanceIssue {
  beat: number;
  severity: "error" | "warning";
  message: string;
}

/**
 * Style check for a performance track: structure errors that stop voice and animation,
 * and warnings where the script drifts from the speaker's persona.
 */
export function lintPerformanceTrack(
  track: PerformanceTrack,
  primary: AvatarPersona,
  secondary: AvatarPersona,
  hiddenLayers: StageLayerId[] = []
): PerformanceIssue[] {
  const L = PERSONA_LIMITS;
  const issues: PerformanceIssue[] = [];
  if (track.version !== 1) issues.push({ beat: -1, severity: "error", message: "Unknown performance track version." });
  if (!track.beats.length) issues.push({ beat: -1, severity: "error", message: "The track has no beats." });
  if (track.beats.length > L.maxBeats) issues.push({ beat: -1, severity: "error", message: `At most ${L.maxBeats} beats.` });
  track.beats.forEach((b: PerformanceBeat, i) => {
    const err = (message: string) => issues.push({ beat: i, severity: "error", message });
    const warn = (message: string) => issues.push({ beat: i, severity: "warning", message });
    const persona = b.speaker === "primary" ? primary : secondary;
    if (b.speaker !== "primary" && b.speaker !== "secondary") err("Speaker must be primary or secondary.");
    if (!b.text.trim()) err("Empty line.");
    if (b.text.length > L.maxBeatChars) err(`A line is at most ${L.maxBeatChars} characters. Split it.`);
    if (!PERSONA_MOODS.includes(b.mood)) err(`Unknown mood "${b.mood}".`);
    if (!PERSONA_GESTURES.includes(b.gesture)) err(`Unknown gesture "${b.gesture}".`);
    if (!(b.pauseAfterMs >= 0 && b.pauseAfterMs <= L.maxPauseMs)) err(`Pause must be 0 - ${L.maxPauseMs} ms.`);
    if (b.motionPreset !== undefined && !MOTION_PRESET_IDS.includes(b.motionPreset)) err(`Unknown motion style "${b.motionPreset}".`);
    if (b.gesture === "point-at-target") {
      if (!b.pointAt || !POINT_TARGETS.includes(b.pointAt)) err("A pointing gesture needs a target: diagram, drone or captions.");
      else if (hiddenLayers.includes(b.pointAt)) err(`Points at the ${b.pointAt}, which is hidden on this stage.`);
      if (!persona.delivery.pointAtPanels) warn("This avatar is set not to point at panels.");
    } else if (b.pointAt) {
      warn("pointAt is ignored unless the gesture is point-at-target.");
    }
    if (b.gestureOnWord && !b.text.includes(b.gestureOnWord)) err(`The gesture word "${b.gestureOnWord}" is not in the line.`);
    const words = wordsOf(b.text);
    const lower = b.text.toLowerCase();
    for (const phrase of persona.speaking.avoidPhrases) {
      if (phrase && lower.includes(phrase.toLowerCase())) warn(`Uses "${phrase}", which this avatar avoids.`);
    }
    const sentences = b.text.split(/[.!?؟]+/).map(wordsOf).filter((w) => w.length);
    if (sentences.some((s) => s.length > SENTENCE_WORD_LIMIT[persona.speaking.sentenceLength])) {
      warn(`A sentence is longer than this avatar's ${persona.speaking.sentenceLength} sentences.`);
    }
    if (words.length >= 8) {
      const english = words.filter((w) => LATIN_WORD.test(w)).length / words.length;
      if (persona.speaking.dialectStyle !== "english-concise" && english > persona.speaking.englishTermsShare + 0.1) {
        warn(`${Math.round(english * 100)}% English words; this avatar aims for about ${Math.round(persona.speaking.englishTermsShare * 100)}%.`);
      }
    }
  });
  return issues;
}

/** Reads a performance track from the script LLM's answer. Throws if it is not one. */
export function parsePerformanceTrack(answer: string): PerformanceTrack {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The answer has no JSON performance track.");
  const raw = JSON.parse(answer.slice(start, end + 1)) as Partial<PerformanceTrack>;
  if (raw.version !== 1 || !Array.isArray(raw.beats)) throw new Error("Not a version 1 performance track.");
  return {
    version: 1,
    beats: raw.beats.map((b) => ({
      speaker: b.speaker,
      text: String(b.text ?? ""),
      mood: b.mood,
      gesture: b.gesture,
      ...(b.pointAt ? { pointAt: b.pointAt } : {}),
      ...(b.gestureOnWord ? { gestureOnWord: String(b.gestureOnWord) } : {}),
      pauseAfterMs: Number(b.pauseAfterMs ?? 0),
      ...(b.motionPreset ? { motionPreset: b.motionPreset } : {}),
    })),
  };
}

// ---------------------------------------------------------------- script prompt

const ROLE_TEXT = {
  expert: "the expert who explains",
  "curious-asker": "the curious learner who asks the questions a learner would ask",
  summarizer: "the one who sums up each step in one or two lines",
} as const;

const DIALECT_TEXT = {
  "egyptian-arabic-tech-english": "Egyptian Arabic, with technical terms kept in English",
  "modern-standard-arabic-tech-english": "Modern Standard Arabic, with technical terms kept in English",
  "english-concise": "concise English",
} as const;

function describePersona(label: string, name: string, p: AvatarPersona): string {
  const s = p.speaking;
  const t = p.teaching;
  const lines = [
    `${label} (${name}) is ${ROLE_TEXT[t.dialogueRole]}.`,
    `- Speaks ${DIALECT_TEXT[s.dialectStyle]}; about ${Math.round(s.englishTermsShare * 100)}% of words may be English terms.`,
    `- ${s.sentenceLength} sentences, about ${s.pacingWpm} words a minute, ${s.humor === "light" ? "light humor allowed" : "no jokes"}.`,
    `- Teaching structure: ${t.structure}. Analogies: ${t.analogyStyle}. Terms: ${t.termIntro === "english-then-explain" ? "say the English term, then explain it" : "explain in Arabic first, then name the English term"}. Checks understanding: ${t.checkUnderstanding}.`,
    `- Default mood ${p.delivery.defaultMood}; gestures ${p.delivery.gestureIntensity >= 0.6 ? "lively" : p.delivery.gestureIntensity >= 0.3 ? "moderate" : "calm"}; ${p.delivery.pointAtPanels ? "points at the diagram when talking about it" : "never points"}.`,
    ...(p.delivery.motion.prompt ? [`- Movement: ${p.delivery.motion.prompt}`] : []),
  ];
  if (s.signaturePhrases.length) lines.push(`- Phrases this speaker uses (sparingly): ${s.signaturePhrases.map((x) => `"${x}"`).join(", ")}.`);
  if (s.avoidPhrases.length) lines.push(`- Never say: ${s.avoidPhrases.map((x) => `"${x}"`).join(", ")}.`);
  if (p.examples.length) {
    lines.push(`- How ${label} really talks (match the voice, not the content):`);
    for (const e of p.examples) lines.push(`  <example source="${e.source.replace(/"/g, "'")}">\n${e.text}\n  </example>`);
  }
  return lines.join("\n");
}

/**
 * The instructions the script LLM gets. The answer must be a performance track (JSON), so
 * voice, lip-sync and gestures come from the same source as the words.
 */
export function buildScriptPrompt(input: {
  lessonNotes: string;
  primary: { name: string; persona: AvatarPersona };
  secondary: { name: string; persona: AvatarPersona };
  forbidSalesFiller: boolean;
}): string {
  return [
    "Write a two-presenter lesson script and its performance as JSON.",
    "",
    describePersona("primary", input.primary.name, input.primary.persona),
    "",
    describePersona("secondary", input.secondary.name, input.secondary.persona),
    "",
    "Rules:",
    "- Teach only what the lesson notes say. Do not invent facts, numbers or APIs.",
    input.forbidSalesFiller ? "- No sales filler, hype or calls to action." : null,
    "- One beat is one or two sentences by one speaker.",
    `- mood is one of: ${PERSONA_MOODS.join(", ")}.`,
    `- gesture is one of: ${PERSONA_GESTURES.join(", ")}.`,
    `- When a line talks about what is on the panel, use gesture "point-at-target" with pointAt one of ${POINT_TARGETS.join(", ")}, and gestureOnWord the word the hand should land on.`,
    "- pauseAfterMs is 0 to 3000; use pauses after questions and before key results.",
    `- Optional motionPreset (${MOTION_PRESET_IDS.join(", ")}) changes how the speaker moves for that line only, for example "energetic" on the lesson's key point. Leave it out on most lines.`,
    "",
    'Answer with JSON only: {"version":1,"beats":[{"speaker":"primary","text":"...","mood":"neutral","gesture":"idle","pauseAfterMs":300}]}',
    "",
    "<lesson-notes>",
    input.lessonNotes,
    "</lesson-notes>",
  ]
    .filter((l): l is string => l !== null)
    .join("\n");
}
