/**
 * The voice of open projects, ready before Play. The studio speaks the lines nobody says in the
 * background and keeps the speech on this device, by what was said and how. A project then shows
 * that speech on its timeline, the way a script shows its scenes: it is not an edit, so the project
 * is not marked as changed and a reviewed lesson keeps its review. The next edit saves it.
 */
import type { Concept, Lesson } from "@/types/course";
import type { LessonVideo, LocalMediaRef, Scene } from "@/types/timeline";
import { recordedLines } from "@/lib/recording/captionTakes";
import { DEFAULT_VOICE } from "./engine";
import type { Narrator } from "./narrator";
import { hasRecordedVoice, narrationClips, narrationLines, placeNarration, type NarrationInfo, type NarrationLine, type NarrationTake, type NarrationWord } from "./narration";
import { isOwnVoice } from "./ownVoices";
import { NATURAL } from "./speaking";
import { trainedKey } from "./trainer";

interface KeptSpeech {
  media: LocalMediaRef;
  words?: NarrationWord[];
}

export const KEPT_SPEECH_KEY = "learn-studio.kept-speech.v1";
export const KEPT_SPEECH_CHANGED = "learn-studio:kept-speech";
/** The oldest go first. A lesson has a few dozen lines at most. */
const MAX_KEPT = 600;

const keyOf = (narrator: Narrator, scene: Scene, line: NarrationLine) => {
  const { voice, style, trained, sung, speaking, pitch, range } = narrator.lineVoice(scene, line);
  return JSON.stringify([line.spoken, voice, style?.id ?? "", speaking.pace, speaking.pauses, trained ? trainedKey(trained) : "", ...(sung ? [sung.sha256] : []), ...(pitch ? [`${pitch} st`] : []), ...(range !== 1 ? [`${range} wide`] : [])]);
};

type Kept = [key: string, speech: KeptSpeech][];
let read: { raw: string | null; kept: Map<string, KeptSpeech> } | null = null;

function keptSpeech(): Map<string, KeptSpeech> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEPT_SPEECH_KEY);
  } catch {
    return new Map();
  }
  if (read && read.raw === raw) return read.kept;
  let kept = new Map<string, KeptSpeech>();
  try {
    const list = JSON.parse(raw ?? "[]") as Kept;
    kept = new Map(list.filter(([k, s]) => typeof k === "string" && typeof s?.media?.mediaId === "string" && s.media.durationMs > 0));
  } catch {
    /* unreadable: the lines are made again */
  }
  read = { raw, kept };
  return kept;
}

/** Keeps the speech made for these lines. */
export function keepSpeech(narrator: Narrator, scene: Scene, lines: NarrationLine[], takes: NarrationTake[]): void {
  const kept = new Map(keptSpeech());
  for (const take of takes) {
    const line = lines.find((l) => l.segmentId === take.segmentId);
    if (!line) continue;
    const key = keyOf(narrator, scene, line);
    kept.delete(key);
    kept.set(key, { media: take.media, ...(take.words ? { words: take.words } : {}) });
  }
  localStorage.setItem(KEPT_SPEECH_KEY, JSON.stringify([...kept].slice(-MAX_KEPT)));
  window.dispatchEvent(new Event(KEPT_SPEECH_CHANGED));
}

/** Whether a media file is on this device. */
export type MediaHere = (mediaId: string) => boolean;

/** Speech from before the owner's choice of default voice, when the studio took a stock voice nobody had picked. */
const nobodyChose = ({ voice, voicePicked }: NarrationInfo) => !voicePicked && voice !== DEFAULT_VOICE && !(voice && isOwnVoice(voice));

/**
 * The lines the studio gives a voice by itself: never spoken, spoken before their text changed, in a
 * voice nobody chose, or in a file that is not on this device. Not those whose speech was deleted from the timeline,
 * nor a scene with a recorded voice, which already says the script, nor a line whose caption was recorded.
 */
export function linesToVoice(scene: Scene, lines: NarrationLine[], here: MediaHere): NarrationLine[] {
  if (hasRecordedVoice(scene)) return [];
  const clips = narrationClips(scene);
  const locked = new Set(scene.tracks.filter((t) => t.locked).flatMap((t) => t.clips.map((c) => c.id)));
  const recorded = new Set(recordedLines(scene).map((l) => l.segmentId));
  return lines.filter((l) => {
    if (recorded.has(l.segmentId)) return false;
    const own = clips.filter((c) => c.narration.segmentId === l.segmentId);
    if (!own.length) return !scene.voicedLines?.includes(l.segmentId);
    return !own.some((c) => locked.has(c.id)) && own.some((c) => c.narration.spoken !== l.spoken || nobodyChose(c.narration) || !here(c.payload.media.mediaId));
  });
}

function speechFor(narrator: Narrator, scene: Scene, line: NarrationLine, here: MediaHere): NarrationTake | null {
  const speech = keptSpeech().get(keyOf(narrator, scene, line));
  if (!speech || !here(speech.media.mediaId)) return null;
  const { voice, style, trained, sung, speaking, pitch, range } = narrator.lineVoice(scene, line);
  return {
    segmentId: line.segmentId,
    voice,
    ...speech,
    ...(style ? { style: style.id } : {}),
    ...(speaking.pace !== NATURAL.pace || speaking.pauses !== NATURAL.pauses ? { speaking } : {}),
    ...(pitch ? { pitch } : {}),
    ...(range !== 1 ? { range } : {}),
    ...(trained ? { trained: trainedKey(trained) } : {}),
    ...(sung ? { sung: sung.sha256 } : {}),
  };
}

/** The speech that is already on this device for these lines, said the way this narrator says them. */
export const keptTakes = (narrator: Narrator, scene: Scene, lines: NarrationLine[], here: MediaHere): NarrationTake[] => lines.flatMap((l) => speechFor(narrator, scene, l, here) ?? []);

/** The lines that still have to be spoken for this scene. */
export const linesToSpeak = (narrator: Narrator, scene: Scene, concepts: Concept[], here: MediaHere): NarrationLine[] =>
  linesToVoice(scene, narrationLines(scene, concepts), here).filter((l) => {
    const { sung } = narrator.lineVoice(scene, l);
    // A song that is on another device cannot be made here.
    return !speechFor(narrator, scene, l, here) && (!sung || here(sung.mediaId));
  });

/**
 * The video with the kept speech on its timeline. While a scene still waits for some of its lines it
 * is left as it is, unless `partial`. Returns the same video when there is nothing to add.
 */
export function withKeptSpeech(video: LessonVideo, concepts: Concept[], narrator: Narrator, here: MediaHere, partial = true): LessonVideo {
  let changed = false;
  const scenes = video.scenes.map((scene) => {
    const need = linesToVoice(scene, narrationLines(scene, concepts), here);
    const takes = need.flatMap((l) => speechFor(narrator, scene, l, here) ?? []);
    const next = takes.length && (partial || takes.length === need.length) ? placeNarration(scene, concepts, takes) : rememberVoiced(scene);
    if (next !== scene) changed = true;
    return next;
  });
  return changed ? { ...video, scenes } : video;
}

/** Remembers which lines have speech, so that one deleted later is not brought back. */
export function rememberVoiced(scene: Scene): Scene {
  const known = scene.voicedLines ?? [];
  const added = [...new Set(narrationClips(scene).map((c) => c.narration.segmentId))].filter((id) => !known.includes(id));
  return added.length ? { ...scene, voicedLines: [...known, ...added] } : scene;
}

/**
 * The lesson with the speech its project plays, for a file or a post made from the project.
 * `video` is what the project shows. Without kept speech the same lesson is returned.
 */
export function voicedLesson(lesson: Lesson, video: LessonVideo, narrator: Narrator): Lesson {
  const next = withKeptSpeech(video, lesson.concepts, narrator, () => true);
  return next === video ? lesson : { ...lesson, video: next };
}
