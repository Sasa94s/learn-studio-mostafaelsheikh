/**
 * Motion planner: turns a performance track, word timings and motion styles into keyframes for
 * each motion layer (idle, speech, mood, gesture, look). Plain TypeScript, no model, so it runs
 * offline in the studio. The same seed gives the same plan; another seed is another take.
 * See docs/Avatar-Motion.md#proposed-design.
 */
import type { PerformanceBeat, PerformanceTrack, PersonaGesture, PersonaMood } from "@/types/persona";
import type {
  BlinkKey,
  GestureKey,
  LookKey,
  MoodKey,
  MotionPlan,
  MotionStyleSettings,
  VisemeKey,
  WordTiming,
} from "@/types/avatarMotion";
import { visemesForWords } from "./arabicVisemes";
import { MOTION_PRESETS } from "./motionStyles";
import { wordsOf } from "./persona";

/** Small seeded random generator (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Words-per-minute of each speaker, from their personas. */
export interface SpeakerPacing {
  primary: number;
  secondary: number;
}

/**
 * Word timings made up from the text, for planning before the voice exists: each beat lasts
 * its word count at the speaker's pace, each word gets a share by its length, then the beat's
 * pause follows. Whisper's real timings replace these once the voice is made.
 */
export function estimateWordTimings(track: PerformanceTrack, pacing: SpeakerPacing): WordTiming[] {
  const out: WordTiming[] = [];
  let t = 0;
  track.beats.forEach((beat, b) => {
    const words = wordsOf(beat.text);
    const wpm = beat.speaker === "primary" ? pacing.primary : pacing.secondary;
    const beatMs = (words.length / Math.max(60, wpm)) * 60000;
    const letters = words.reduce((s, w) => s + Math.max(2, [...w].length), 0) || 1;
    for (const w of words) {
      const d = (Math.max(2, [...w].length) / letters) * beatMs;
      out.push({ word: w, startMs: Math.round(t), durationMs: Math.round(d * 0.9), beat: b });
      t += d;
    }
    t += beat.pauseAfterMs;
  });
  return out;
}

export interface PlanInput {
  track: PerformanceTrack;
  speaker: "primary" | "secondary";
  style: MotionStyleSettings;
  /** Mood when the avatar is listening or no beat says otherwise. */
  defaultMood: PersonaMood;
  /** Whether this avatar points at panels at all (persona delivery). */
  pointAtPanels: boolean;
  /** Timings for every word of the track, both speakers, in order. */
  words: WordTiming[];
  seed: number;
}

const GESTURE_MS: Record<PersonaGesture, number> = {
  idle: 0,
  "point-at-target": 1800,
  "count-on-fingers": 2200,
  "open-hands": 1600,
  "emphasis-beat": 900,
  thinking: 2000,
  "thumbs-up": 1400,
  shrug: 1300,
};

/** How far the gesture's stroke starts before its word, as people do. */
const GESTURE_LEAD_MS = 150;
const BLINK_MS = 150;
const MIN_GESTURE_GAP_MS = 1200;

function normalizeWord(w: string): string {
  return w.replace(/[\u064B-\u0652\u0640]/g, "").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
}

/** The beat's own style: a beat may name a preset; the main hand stays the avatar's. */
function beatStyle(beat: PerformanceBeat, base: MotionStyleSettings): MotionStyleSettings {
  return beat.motionPreset ? { ...MOTION_PRESETS[beat.motionPreset], dominantHand: base.dominantHand } : base;
}

interface BeatSpan {
  index: number;
  beat: PerformanceBeat;
  startMs: number;
  endMs: number;
  words: WordTiming[];
}

function beatSpans(track: PerformanceTrack, words: WordTiming[]): BeatSpan[] {
  let cursor = 0;
  return track.beats.map((beat, index) => {
    const ws = words.filter((w) => w.beat === index);
    const startMs = ws.length ? ws[0].startMs : cursor;
    const endMs = ws.length ? ws[ws.length - 1].startMs + ws[ws.length - 1].durationMs : startMs;
    cursor = endMs + beat.pauseAfterMs;
    return { index, beat, startMs, endMs, words: ws };
  });
}

function planBlinks(durationMs: number, style: MotionStyleSettings, spans: BeatSpan[], visemes: VisemeKey[], rnd: () => number): BlinkKey[] {
  const blinks: BlinkKey[] = [];
  const mean = 60000 / style.blinkPerMinute;
  const closed = visemes.filter((v) => v.viseme === "PP" || v.viseme === "FF");
  const clash = (t: number) => closed.some((v) => t < v.startMs + v.durationMs && t + BLINK_MS > v.startMs);
  const add = (t: number) => {
    let at = t;
    for (let tries = 0; tries < 4 && clash(at); tries++) at += 120;
    if (at >= 0 && at + BLINK_MS <= durationMs && !blinks.some((b) => Math.abs(b.startMs - at) < 400)) {
      blinks.push({ startMs: Math.round(at), durationMs: BLINK_MS });
    }
  };
  // People blink more at the start of a sentence.
  for (const s of spans) if (rnd() < 0.45) add(s.startMs - 80);
  // Then at random, about blinkPerMinute times a minute, sometimes twice in a row.
  let t = mean * (0.3 + rnd() * 0.7);
  while (t < durationMs) {
    add(t);
    if (rnd() < 0.1) add(t + 260);
    t += mean * (0.5 + rnd());
  }
  return blinks.sort((a, b) => a.startMs - b.startMs);
}

function wordTime(span: BeatSpan, word: string | undefined): number {
  if (!word) return span.startMs;
  const target = normalizeWord(word);
  const hit = span.words.find((w) => normalizeWord(w.word) === target) ?? span.words.find((w) => normalizeWord(w.word).includes(target));
  return hit ? hit.startMs : span.startMs;
}

/** A word worth a beat gesture: long words and English tech terms carry the stress. */
function isStressed(word: string): boolean {
  const w = normalizeWord(word);
  return /[a-z]/.test(w) ? w.length >= 3 : [...w].length >= 5;
}

export function planMotion(input: PlanInput): MotionPlan {
  const { track, speaker, style, defaultMood, pointAtPanels, words, seed } = input;
  const rnd = seededRandom(seed);
  const spans = beatSpans(track, words);
  const last = spans[spans.length - 1];
  const durationMs = last ? last.endMs + last.beat.pauseAfterMs : 0;
  const own = spans.filter((s) => s.beat.speaker === speaker);

  // Speech: visemes from the avatar's own words.
  const visemes: VisemeKey[] = own.flatMap((s) => visemesForWords(s.words, beatStyle(s.beat, style)));

  // Mood: the beat's mood while speaking, the default mood while listening.
  const moods: MoodKey[] = [];
  const pushMood = (mood: PersonaMood, startMs: number, st: MotionStyleSettings) => {
    const intensity = Math.round((0.3 + 0.7 * st.expressiveness) * 100) / 100;
    const prev = moods[moods.length - 1];
    if (prev && prev.mood === mood && prev.intensity === intensity) return;
    moods.push({ mood, startMs: Math.max(0, startMs), intensity });
  };
  pushMood(defaultMood, 0, style);
  for (const s of spans) {
    if (s.beat.speaker === speaker) pushMood(s.beat.mood, s.startMs - 200, beatStyle(s.beat, style));
    else pushMood(defaultMood, s.startMs, style);
  }

  // Gestures: the beat's gesture on its word, then beat gestures and nods from the style.
  const gestures: GestureKey[] = [];
  const looks: LookKey[] = [];
  const free = (t: number, d: number) => gestures.every((g) => t + d + MIN_GESTURE_GAP_MS / 2 < g.startMs || t > g.startMs + g.durationMs + MIN_GESTURE_GAP_MS / 2);
  for (const s of own) {
    const st = beatStyle(s.beat, style);
    const g = s.beat.gesture;
    if (g !== "idle" && !(g === "point-at-target" && !pointAtPanels)) {
      const at = Math.max(0, wordTime(s, s.beat.gestureOnWord) - GESTURE_LEAD_MS);
      const d = Math.round(GESTURE_MS[g] * (0.8 + 0.4 * st.gestureSize));
      gestures.push({
        gesture: g,
        startMs: at,
        durationMs: d,
        hand: st.dominantHand,
        size: st.gestureSize,
        pointAt: g === "point-at-target" ? s.beat.pointAt : undefined,
        fromTrack: true,
      });
      if (g === "point-at-target" && s.beat.pointAt) looks.push({ target: s.beat.pointAt, startMs: at, durationMs: Math.round(d * 0.7) });
    }
  }
  for (const s of own) {
    const st = beatStyle(s.beat, style);
    if (rnd() < st.headMotion * 0.6 && s.words.length) {
      const at = s.words[Math.min(s.words.length - 1, Math.floor(rnd() * s.words.length))].startMs;
      gestures.push({ gesture: "nod", startMs: at, durationMs: 500, hand: st.dominantHand, size: st.headMotion, fromTrack: false });
    }
    for (const w of s.words) {
      if (!isStressed(w.word) || rnd() >= st.gestureFrequency * 0.35) continue;
      const at = Math.max(0, w.startMs - GESTURE_LEAD_MS);
      if (!free(at, 700)) continue;
      gestures.push({ gesture: "beat", startMs: at, durationMs: 700, hand: rnd() < 0.75 ? st.dominantHand : st.dominantHand === "right" ? "left" : "right", size: st.gestureSize * 0.7, fromTrack: false });
    }
  }
  gestures.sort((a, b) => a.startMs - b.startMs);

  // Look: the camera while speaking (with short glances away), the other avatar while listening.
  for (const s of spans) {
    const span = Math.max(0, s.endMs - s.startMs);
    if (!span) continue;
    if (s.beat.speaker !== speaker) {
      looks.push({ target: "other-avatar", startMs: s.startMs, durationMs: span });
      continue;
    }
    const st = beatStyle(s.beat, style);
    if (rnd() < 1 - st.eyeContact && span > 1500) {
      const away = Math.round(400 + rnd() * 500);
      looks.push({ target: "away", startMs: s.startMs, durationMs: away });
      looks.push({ target: "camera", startMs: s.startMs + away, durationMs: span - away });
    } else {
      looks.push({ target: "camera", startMs: s.startMs, durationMs: span });
    }
  }
  // A look at a pointing target wins over the camera for its time.
  looks.sort((a, b) => a.startMs - b.startMs || (a.target === "camera" ? 1 : -1));

  return {
    speaker,
    durationMs,
    seed,
    style,
    visemes,
    blinks: planBlinks(durationMs, style, own, visemes, rnd),
    moods,
    gestures,
    looks,
    breath: {
      periodMs: Math.round(4200 - 1400 * style.idleEnergy),
      amplitude: Math.round((0.2 + 0.8 * style.idleEnergy) * 100) / 100,
    },
  };
}

/** The mood, viseme and other values at a time, for drawing a frame of the plan. */
export interface MotionFrame {
  viseme: VisemeKey["viseme"];
  visemeWeight: number;
  blink: number;
  mood: PersonaMood;
  moodIntensity: number;
  gesture?: GestureKey;
  /** 0 - 1 through the gesture: rises, holds, falls. */
  gestureAmount: number;
  look: LookKey["target"];
  breath: number;
}

export function frameAt(plan: MotionPlan, t: number): MotionFrame {
  const v = plan.visemes.find((k) => t >= k.startMs && t < k.startMs + k.durationMs);
  const b = plan.blinks.find((k) => t >= k.startMs && t < k.startMs + k.durationMs);
  const blink = b ? Math.sin(((t - b.startMs) / b.durationMs) * Math.PI) : 0;
  let mood = plan.moods[0] ?? { mood: "neutral" as PersonaMood, startMs: 0, intensity: 0.5 };
  for (const m of plan.moods) if (m.startMs <= t) mood = m;
  const g = [...plan.gestures].reverse().find((k) => t >= k.startMs && t < k.startMs + k.durationMs);
  let gestureAmount = 0;
  if (g) {
    const p = (t - g.startMs) / g.durationMs;
    gestureAmount = p < 0.25 ? p / 0.25 : p > 0.75 ? (1 - p) / 0.25 : 1;
  }
  const look = [...plan.looks].reverse().find((k) => t >= k.startMs && t < k.startMs + k.durationMs);
  return {
    viseme: v?.viseme ?? "sil",
    visemeWeight: v?.weight ?? 0,
    blink,
    mood: mood.mood,
    moodIntensity: mood.intensity,
    gesture: g,
    gestureAmount,
    look: look?.target ?? "camera",
    breath: Math.sin((t / plan.breath.periodMs) * 2 * Math.PI) * plan.breath.amplitude,
  };
}
