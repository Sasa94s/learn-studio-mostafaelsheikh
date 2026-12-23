import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_COURSES, DEFAULT_PRESETS } from "@/lib/defaults";
import { resumeTimeline } from "@/lib/project/canvasMemory";
import { projectOutputs } from "@/lib/social/outputs";
import { lessonProject } from "@/lib/project/project";
import { seedProjectVideo } from "@/lib/stage/scriptScenes";
import { createHistory, normalizeLessonVideo, pushHistory } from "@/lib/timeline";
import type { Scene } from "@/types/timeline";
import { keepSpeech, linesToSpeak, linesToVoice, voicedLesson, withKeptSpeech } from "./autoVoice";
import { narrationClips, narrationLines, placeNarration, timeWrittenWords, type NarrationTake } from "./narration";
import { STYLE_KEY, VOICE_KEY, narratorOf, savedNarrator, type NarratorPicks } from "./narrator";
import { NATURAL } from "./speaking";
import { saveTrainedChoice } from "./trainer";

const lesson = DEFAULT_COURSES[0].lessons[0];
const preset = DEFAULT_PRESETS[0];
const everything = () => true;
const picks = (o: Partial<NarratorPicks> = {}): NarratorPicks => ({ picked: null, pickedStyle: null, speaking: NATURAL, voices: ["Ahmed", "Karim"], mine: [], trained: null, ...o });
const ahmed = narratorOf(picks());
const take = (segmentId: string, mediaId = `med_${segmentId}`): NarrationTake => ({
  segmentId,
  voice: "Ahmed",
  media: { mediaId, sha256: "0".repeat(64), mimeType: "audio/wav", durationMs: 2000 },
});

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  vi.stubGlobal("window", new EventTarget());
});

/** Speaks every line that still has to be spoken, as the studio does in the background. */
function speakAll(narrator = ahmed, video = seedProjectVideo(preset, lesson), here = everything) {
  let n = 0;
  for (const scene of video.scenes) {
    const lines = linesToSpeak(narrator, scene, lesson.concepts, here);
    keepSpeech(narrator, scene, lines, lines.map((l) => ({ ...take(l.segmentId), voice: narrator.voice })));
    n += lines.length;
  }
  return n;
}
const spokenIn = (scene: Scene) => narrationClips(scene).map((c) => c.narration.segmentId);

describe("the voice of open projects", () => {
  it("speaks each line once and shows it in every tab with that script, without changing the lesson", () => {
    const before = JSON.stringify(lesson);
    const video = seedProjectVideo(preset, lesson);
    const lines = narrationLines(video.scenes[0], lesson.concepts);
    expect(speakAll()).toBeGreaterThanOrEqual(lines.length);
    // Another tab, or the same one after a reload: its scenes are made anew and nothing is spoken again.
    const again = seedProjectVideo(preset, lesson);
    expect(speakAll(ahmed, again)).toBe(0);
    const shown = withKeptSpeech(again, lesson.concepts, ahmed, everything);
    expect(spokenIn(shown.scenes[0])).toEqual(lines.map((l) => l.segmentId));
    expect(withKeptSpeech(shown, lesson.concepts, ahmed, everything)).toBe(shown);
    expect(JSON.stringify(lesson)).toBe(before);
  });

  it("waits for a whole scene while it is being spoken", () => {
    const video = seedProjectVideo(preset, lesson);
    const [first] = linesToSpeak(ahmed, video.scenes[0], lesson.concepts, everything);
    keepSpeech(ahmed, video.scenes[0], [first], [take(first.segmentId)]);
    expect(withKeptSpeech(video, lesson.concepts, ahmed, everything, false)).toBe(video);
    expect(spokenIn(withKeptSpeech(video, lesson.concepts, ahmed, everything).scenes[0])).toEqual([first.segmentId]);
  });

  it("speaks again only what changed: the text, the voice, or a file that is not here", () => {
    speakAll();
    const video = withKeptSpeech(seedProjectVideo(preset, lesson), lesson.concepts, ahmed, everything);
    const scene = video.scenes[0];
    const lines = narrationLines(scene, lesson.concepts);
    const edited = lines.map((l, i) => (i ? l : { ...l, spoken: "كلام جديد" }));
    expect(linesToVoice(scene, edited, everything).map((l) => l.segmentId)).toEqual([lines[0].segmentId]);
    expect(linesToVoice(scene, lines, (id) => id !== `med_${lines[1].segmentId}`).map((l) => l.segmentId)).toEqual([lines[1].segmentId]);
    // A new choice of voice is for new speech; what is on the timeline stays until it is updated.
    const karim = narratorOf(picks({ picked: "Karim" }));
    expect(linesToSpeak(karim, scene, lesson.concepts, everything)).toEqual([]);
    expect(linesToSpeak(karim, seedProjectVideo(preset, lesson).scenes[0], lesson.concepts, everything)).toHaveLength(lines.length);
  });

  it("leaves alone speech that was deleted, a recorded voice and a locked track", () => {
    speakAll();
    const video = withKeptSpeech(seedProjectVideo(preset, lesson), lesson.concepts, ahmed, everything);
    const scene = video.scenes[0];
    const lines = narrationLines(scene, lesson.concepts);
    const gone = lines[1].segmentId;
    const deleted: Scene = { ...scene, tracks: scene.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.narration?.segmentId !== gone) })) };
    const saved = normalizeLessonVideo(JSON.parse(JSON.stringify({ version: 1, scenes: [deleted] })));
    expect(spokenIn(withKeptSpeech(saved, lesson.concepts, ahmed, everything).scenes[0])).not.toContain(gone);

    const recorded: Scene = { ...scene, tracks: scene.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.narration ? { ...c, narration: undefined } : c)) })) };
    expect(linesToVoice(recorded, lines, everything)).toEqual([]);
    const locked: Scene = { ...scene, tracks: scene.tracks.map((t) => (t.kind === "audio" ? { ...t, locked: true } : t)) };
    expect(linesToVoice(locked, lines, () => false)).toEqual([]);
  });

  it("learns from older projects which lines had speech, so that deleting one holds", () => {
    const seeded = seedProjectVideo(preset, lesson).scenes[0];
    const lines = narrationLines(seeded, lesson.concepts);
    const { voicedLines: _old, ...older } = placeNarration(seeded, lesson.concepts, lines.map((l) => take(l.segmentId)));
    void _old;
    expect(withKeptSpeech({ version: 1, scenes: [older] }, lesson.concepts, ahmed, everything).scenes[0].voicedLines).toEqual(lines.map((l) => l.segmentId));
  });

  it("keeps undo when a tab is left with speech that no edit saved", () => {
    speakAll();
    const saved = seedProjectVideo(preset, lesson);
    const edited = { ...lesson, video: saved };
    const history = pushHistory(createHistory(normalizeLessonVideo(undefined)), saved);
    const shown = { ...history, present: withKeptSpeech(saved, lesson.concepts, ahmed, everything) };
    expect(shown.present).not.toBe(saved);
    expect(resumeTimeline({ lessonId: lesson.id, history: shown, saved, sceneId: null, timeMs: 0 }, edited)?.history).toBe(shown);
    expect(resumeTimeline({ lessonId: lesson.id, history: shown, saved, sceneId: null, timeMs: 0 }, { ...lesson, video: { version: 1, scenes: saved.scenes.slice(1) } })).toBeNull();
  });

  it("gives a post the speech its project plays, and an untouched lesson when there is none", () => {
    const project = lessonProject(lesson, preset);
    expect(voicedLesson(lesson, seedProjectVideo(preset, lesson), ahmed)).toBe(lesson);
    speakAll();
    const { lesson: posted } = projectOutputs(project, [], (p, l) => voicedLesson(l, seedProjectVideo(p.preset, l), ahmed));
    expect(narrationClips(posted.video!.scenes[0]).length).toBeGreaterThan(0);
  });

  it("speaks again for a trained voice, and the clip remembers it", () => {
    speakAll();
    const trained = narratorOf(picks({ trained: { id: "Me-1234-v1", epoch: 200, label: "Me", medianHz: 120 } }));
    expect(linesToSpeak(trained, seedProjectVideo(preset, lesson).scenes[0], lesson.concepts, everything).length).toBeGreaterThan(0);
    speakAll(trained);
    const shown = withKeptSpeech(seedProjectVideo(preset, lesson), lesson.concepts, trained, everything);
    expect(narrationClips(shown.scenes[0]).map((c) => c.narration.trained)).toEqual(narrationClips(shown.scenes[0]).map(() => "Me-1234-v1@200"));
  });

  it("speaks with the owner's own voice only for the owner", () => {
    localStorage.setItem(VOICE_KEY, "own:me");
    localStorage.setItem(STYLE_KEY, "Explaining");
    const style = { id: "style:a", name: "Explaining", text: "أهلاً", mediaId: "med_a", sha256: "a", durationMs: 5000, consent: { ownVoice: true, confirmedAt: "2026-12-23T00:00:00Z" } };
    localStorage.setItem("learn-studio.own-voices.v1", JSON.stringify([{ id: "own:me", name: "صوتي", styles: [style] }]));
    expect(savedNarrator(true).voice).toBe("own:me");
    expect(savedNarrator(false).own).toBeNull();
    saveTrainedChoice({ id: "Me-1234-v1", epoch: 200, label: "Me", medianHz: 120 });
    expect(savedNarrator(true).trained?.id).toBe("Me-1234-v1");
    expect(savedNarrator(false).trained).toBeNull();
  });
});

describe("a spoken word the aligner gave no time", () => {
  const word = (text: string) => ({ text, spoken: [text] });
  it("takes the quiet after it, or a share of the word before it", () => {
    const words = ["نداء", "API", "جديد"].map(word);
    const times = (gap: number) => [
      { text: "نداء", startMs: 0, endMs: 800 },
      { text: "API", startMs: 800, endMs: 800 },
      { text: "جديد", startMs: 800 + gap, endMs: 1500 },
    ];
    expect(timeWrittenWords(words, times(300))?.[1]).toEqual({ text: "API", startMs: 800, endMs: 1040 });
    const [before, api, after] = timeWrittenWords(words, times(0))!;
    expect(api.endMs - api.startMs).toBeGreaterThan(200);
    expect(before.endMs).toBe(api.startMs);
    expect(api.endMs).toBe(after.startMs);
  });
});
