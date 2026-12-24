import { describe, expect, it } from "vitest";
import type { Clip, LocalMediaRef, Scene } from "@/types/timeline";
import { addClip, clipEnd, createScene, createTrack } from "@/lib/timeline";
import { hasRecordedVoice, narratedTimeline, staleLines, unvoicedLines, type NarrationLine } from "@/lib/voice/narration";
import { linesToVoice } from "@/lib/voice/autoVoice";
import { captionBlocked, chosenParts, findCaption, inFile, inLayers, layerAbove, placeCaptionTake, recordedLines, removeCaptionTake, replacementsOf, takeNumbers, takesOfCaption, type TakePart } from "./captionTakes";
import { EMPTY_EDIT } from "./redo";
import { parseTakes, type RecordedTake } from "./take";

const ref = (id: string, durationMs: number): LocalMediaRef => ({ mediaId: id, sha256: "a".repeat(64), durationMs, mimeType: "audio/webm" });
const take = (id: string, durationMs: number, camera = false): RecordedTake => ({
  id,
  name: id,
  startedAt: `2026-12-23T20:00:0${id.slice(-1)}.000Z`,
  durationMs,
  media: [...(camera ? [{ kind: "camera" as const, ref: ref(`${id}-cam`, durationMs) }] : []), { kind: "mic" as const, ref: ref(`${id}-mic`, durationMs) }],
  cursor: null,
  caption: { id: "c1", text: "one two three four" },
  warnings: [],
});
const whole = (t: RecordedTake, startMs = 0, endMs = t.durationMs): TakePart => ({ takeId: t.id, words: [0, 4], range: { startMs, endMs } });

/** Three captions, two seconds each, said by the AI voice, with the avatar and music all through. */
function lesson(): Scene {
  let s = createScene({ durationMs: 6000 });
  const stage = { ...createTrack("stage-layer", "Stage"), id: "stage" };
  const voice = { ...createTrack("audio", "AI"), id: "voice" };
  const music = { ...createTrack("audio", "Music"), id: "music", audioTrack: { role: "music" } } as Scene["tracks"][number];
  const captions = { ...createTrack("caption", "Captions"), id: "captions" };
  s = { ...s, tracks: [stage, voice, music, captions] };
  const common = { sourceInMs: 0, speed: 1 };
  s = addClip(s, "stage", { id: "avatar", kind: "stage-layer", startMs: 0, durationMs: 6000, ...common, payload: { layerId: "presenter" } } as Clip);
  s = addClip(s, "music", { id: "song", kind: "audio", startMs: 0, durationMs: 6000, ...common, payload: { media: ref("song", 6000), volume: 1, fadeInMs: 0, fadeOutMs: 0 } } as Clip);
  for (let i = 0; i < 3; i++) {
    s = addClip(s, "captions", { id: `c${i + 1}`, kind: "caption", startMs: i * 2000, durationMs: 2000, ...common, payload: { text: i ? `caption ${i + 1}` : "one two three four", lang: "en" } } as Clip);
    s = addClip(s, "voice", { id: `ai${i + 1}`, kind: "audio", startMs: i * 2000, durationMs: 1800, ...common, payload: { media: ref(`ai${i}`, 1800), volume: 1, fadeInMs: 0, fadeOutMs: 0 }, narration: { segmentId: `s${i + 1}`, spoken: `caption ${i + 1}`, voice: null, contentSource: "ai-generated" } } as Clip);
  }
  return { ...s, voicedLines: ["s1", "s2", "s3"], markers: [{ id: "m", kind: "marker", label: "S3", timeMs: 4000, payload: {} }] };
}
const clip = (s: Scene, id: string) => s.tracks.flatMap((t) => t.clips).find((c) => c.id === id);
const mine = (s: Scene) => s.tracks.flatMap((t) => t.clips).filter((c) => c.captionTake);
const times = (c: Clip | undefined) => c && [c.startMs, clipEnd(c)];
const sound = (s: Scene) => s.tracks.map((t) => t.clips.map((c) => [c.id, c.startMs, c.durationMs]));

describe("a caption's takes on the timeline", () => {
  it("puts a longer take in the caption's place: the AI voice of that line goes and the rest moves back", () => {
    const a = take("a1", 3000);
    const s = placeCaptionTake(lesson(), "c1", [whole(a)], [a], { words: [{ text: "one", startMs: 100, endMs: 500 }] });
    expect(clip(s, "ai1")).toBeUndefined();
    expect(times(mine(s)[0])).toEqual([0, 3000]);
    expect(times(clip(s, "c1"))).toEqual([0, 3000]);
    expect((clip(s, "c1") as Clip<"caption">).payload.words).toMatchObject([{ text: "one", startMs: 100, endMs: 500 }]);
    expect(times(clip(s, "c2"))).toEqual([3150, 5150]);
    expect(clip(s, "ai2")!.startMs).toBe(3150);
    expect(s.markers[0].timeMs).toBe(5150);
    expect(times(clip(s, "avatar"))).toEqual([0, 7150]);
    expect(times(clip(s, "song"))).toEqual([0, 6000]);
    expect(chosenParts(s, "c1")).toEqual([{ takeId: "a1", words: [0, 4], range: { startMs: 0, endMs: 3000 } }]);
  });

  it("choosing a shorter take later takes the added time back, and removing it gives the scene back as it was", () => {
    const [a, b] = [take("a1", 3000), take("b2", 1500)];
    const first = placeCaptionTake(lesson(), "c1", [whole(a)], [a, b]);
    const second = placeCaptionTake(first, "c1", [whole(b)], [a, b]);
    expect(clip(second, "c2")!.startMs).toBe(2000);
    expect(mine(second)).toHaveLength(1);
    expect(second.durationMs).toBe(6000);
    const back = removeCaptionTake(second, "c1");
    const start = lesson();
    const without = { ...start, tracks: start.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.id !== "ai1") })) };
    expect(sound(back).slice(0, 4)).toEqual(sound(without));
    // The line is free to be said by the AI voice again.
    expect(back.voicedLines).toEqual(["s2", "s3"]);
  });

  it("joins parts of several takes end to end, with a short fade at each join and one level", () => {
    const [a, b] = [take("a1", 3000), take("b2", 2500)];
    const s = placeCaptionTake(
      lesson(),
      "c1",
      [
        { takeId: "a1", words: [0, 2], range: { startMs: 200, endMs: 1000 } },
        { takeId: "b2", words: [2, 4], range: { startMs: 1100, endMs: 2100 }, volume: 1.4 },
      ],
      [a, b]
    );
    const got = mine(s) as Clip<"audio">[];
    expect(got.map((c) => [c.payload.media.mediaId, c.startMs, c.durationMs, c.sourceInMs, c.payload.volume])).toEqual([
      ["a1-mic", 0, 800, 200, 1],
      ["b2-mic", 800, 1000, 1100, 1.4],
    ]);
    expect(got.map((c) => [c.payload.fadeInMs, c.payload.fadeOutMs])).toEqual([[0, 10], [10, 0]]);
    expect(new Set(s.tracks.filter((t) => t.clips.some((c) => c.captionTake)).map((t) => t.id)).size).toBe(1);
    expect(chosenParts(s, "c1").map((p) => p.takeId)).toEqual(["a1", "b2"]);
  });

  it("captions share one voice track, and what was said wrong inside a take stays out", () => {
    const a = { ...take("a1", 3000), edit: { ...EMPTY_EDIT, redos: [{ id: "r", tries: [{ startMs: 500, endMs: 1000 }, { startMs: 1500, endMs: null }], use: 1, dead: [{ startMs: 1000, endMs: 1500 }] }] } };
    const b = take("b2", 1000);
    let s = placeCaptionTake(lesson(), "c1", [whole(a, 0, 2000)], [a, b]);
    s = placeCaptionTake(s, "c3", [whole(b)], [a, b]);
    expect(mine(s).map((c) => [c.captionTake!.captionId, c.startMs, c.sourceInMs, c.durationMs])).toEqual([
      ["c1", 0, 0, 500],
      ["c1", 500, 1500, 1500],
      ["c3", 4150, 0, 1000],
    ]);
    expect(s.tracks.filter((t) => t.clips.some((c) => c.captionTake))).toHaveLength(1);
    expect(inFile({ startMs: 400, endMs: 700 }, [{ startMs: 0, endMs: 500 }, { startMs: 1500, endMs: 3000 }])).toEqual([{ startMs: 400, endMs: 500 }, { startMs: 1500, endMs: 1700 }]);
  });

  it("the avatar leaves only while the camera is on, and comes back whole", () => {
    const [cam, voice] = [take("a1", 1000, true), take("b2", 1000)];
    const s = placeCaptionTake(lesson(), "c2", [{ ...whole(cam), words: [0, 1] }, { ...whole(voice), words: [1, 2] }], [cam, voice], { hidePresenter: true });
    const avatar = s.tracks[0].clips.map((c) => [c.startMs, clipEnd(c)]);
    expect(avatar[0]).toEqual([0, 2000]);
    expect(avatar[1][0]).toBe(3000);
    const back = removeCaptionTake(s, "c2");
    expect(back.tracks[0].clips.map((c) => [c.startMs, clipEnd(c)])).toEqual([[0, 6000]]);
  });

  it("the AI voice leaves recorded lines alone and still says the others", () => {
    const a = take("a1", 1500);
    const s = placeCaptionTake(lesson(), "c1", [whole(a)], [a]);
    const lines = [1, 2, 3].map((n) => ({ segmentId: `s${n}`, shotCode: "", written: "", words: [], spoken: `caption ${n}` }) as NarrationLine);
    expect(hasRecordedVoice(s)).toBe(false);
    expect(unvoicedLines(s, lines)).toEqual([]);
    expect(staleLines(s, lines, { voice: "other" }).map((l) => l.segmentId)).toEqual(["s2", "s3"]);
    expect(linesToVoice(s, lines, () => false).map((l) => l.segmentId)).toEqual(["s2", "s3"]);
    expect(recordedLines(s)).toEqual([{ segmentId: "s1", startMs: 0, endMs: 1500 }]);
    const moved = narratedTimeline({ segments: [{ id: "s1", shotCode: "", startSec: 0, endSec: 1 }], durationSec: 6 } as never, s);
    expect(moved.segments[0]).toMatchObject({ startSec: 0, endSec: 1.5 });
  });

  it("a caption that is only part of a line cuts just its place out of the AI voice", () => {
    let s = lesson();
    s = { ...s, tracks: s.tracks.map((t) => (t.id === "captions" ? { ...t, clips: t.clips.map((c) => (c.id === "c1" ? ({ ...c, durationMs: 600 } as Clip) : c)) } : t)) };
    const a = take("a1", 900);
    const placed = placeCaptionTake(s, "c1", [whole(a)], [a]);
    const ai = placed.tracks[1].clips.filter((c) => c.narration?.segmentId === "s1");
    expect(ai.map((c) => [c.startMs, c.sourceInMs, c.durationMs])).toEqual([[1050, 600, 1200]]);
    // Taken off again, the whole line is made again in one piece.
    expect(removeCaptionTake(placed, "c1").tracks[1].clips.map((c) => c.narration!.segmentId)).toEqual(["s2", "s3"]);
  });

  it("finds a caption's takes, also after the captions were made again, and says when it cannot be changed", () => {
    const s = lesson();
    const c1 = findCaption(s, "c1")!.clip;
    const old = { ...take("b2", 1000), caption: { id: "gone", text: "One, two three four." } };
    const other = { ...take("c3", 1000), caption: { id: "c2", text: "one two three four" } };
    expect(takesOfCaption([other, old, take("a1", 1000)], s, c1).map((t) => t.id)).toEqual(["a1", "b2"]);
    expect(captionBlocked(s, "c1")).toBeNull();
    expect(captionBlocked(s, "nope")).toMatch(/not on the timeline/);
    const locked = { ...s, tracks: s.tracks.map((t) => (t.id === "voice" ? { ...t, locked: true } : t)) };
    expect(captionBlocked(locked, "c1")).toMatch(/locked/);
    const a = take("a1", 1000);
    expect(placeCaptionTake(locked, "c1", [whole(a)], [a])).toBe(locked);
  });
});

describe("layers of takes", () => {
  const said = (id: string, more: Partial<NonNullable<RecordedTake["caption"]>> = {}): RecordedTake => ({ ...take(id, 1000), caption: { id: "c1", text: "one two three four", ...more } });

  it("numbers takes by when they were made, and keeps the number", () => {
    expect([...takeNumbers([said("t1"), said("t2")])]).toEqual([["t1", 1], ["t2", 2]]);
    // The first two were deleted.
    expect([...takeNumbers([said("t3", { number: 3 }), said("t4", { number: 4 })])]).toEqual([["t3", 3], ["t4", 4]]);
  });

  it("puts a new take right above the one that was stood on", () => {
    const takes = [said("t1"), said("t2"), said("t3")];
    expect(inLayers(takes).map((t) => t.id)).toEqual(["t3", "t2", "t1"]);
    expect(layerAbove(takes, "t3")).toBeUndefined();
    expect(layerAbove([], null)).toBeUndefined();
    const more = [...takes, said("t4", { layer: layerAbove(takes, "t1") })];
    expect(inLayers(more).map((t) => t.id)).toEqual(["t3", "t2", "t4", "t1"]);
    const most = [...more, said("t5", { layer: layerAbove(more, "t1") })];
    expect(inLayers(most).map((t) => t.id)).toEqual(["t3", "t2", "t4", "t5", "t1"]);
  });

  it("keeps a part that was said again with its take, not as a take", () => {
    const again = said("t3", { replaces: { takeId: "t1", words: [1, 2] } });
    const all = [again, said("t2"), said("t1")];
    const s = lesson();
    const takes = takesOfCaption(all, s, findCaption(s, "c1")!.clip);
    expect(takes.map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(replacementsOf(all, takes)).toEqual([again]);
    expect(replacementsOf(all, [takes[1]])).toEqual([]);
    expect(parseTakes(JSON.stringify(all))).toEqual(all);
    expect(parseTakes(JSON.stringify([said("t4", { replaces: { takeId: "t1", words: [2, 2] } })]))[0].caption).toBeUndefined();
  });
});
