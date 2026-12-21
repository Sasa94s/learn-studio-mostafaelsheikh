import { describe, expect, it } from "vitest";
import type { Clip, Scene } from "@/types/timeline";
import { addClip, createScene, createTrack, normalizeScene, updateTrack } from "@/lib/timeline";
import { DEFAULT_CURSOR_EFFECTS } from "./settings";
import { clipCursorEffects, generateKeystrokeTrack, keystrokeClips, recordingToTimeline, setClipCursorEffects } from "./timeline";
import type { CursorTrack } from "./types";

const SHA = "b".repeat(64);
const video = (extra: Partial<Clip> = {}): Clip =>
  ({
    id: "rec",
    kind: "media",
    payload: { media: { mediaId: "m", sha256: SHA, durationMs: 60_000, mimeType: "video/webm" }, mediaType: "video" },
    startMs: 1000,
    durationMs: 20_000,
    sourceInMs: 2000,
    speed: 1,
    ...extra,
  }) as Clip;

const cursor: CursorTrack = {
  version: 1,
  width: 1280,
  height: 720,
  samples: [{ t: 0, x: 0, y: 0 }],
  clicks: [],
  keys: [
    { t: 500, key: "a" }, // before the clip's source in point: not shown
    { t: 3000, key: "c", ctrl: true, code: "KeyC" },
    { t: 6000, key: "h" },
    { t: 6100, key: "i" },
  ],
};

function scene(): Scene {
  const t = createTrack("video");
  return addClip({ ...createScene({ durationMs: 30_000 }), tracks: [t] }, t.id, video());
}

describe("cursor effects on the timeline", () => {
  it("maps recording time to timeline time through trim and speed", () => {
    expect(recordingToTimeline(video(), 2000)).toBe(1000);
    expect(recordingToTimeline(video(), 500)).toBeNull();
    expect(recordingToTimeline(video({ speed: 2 }), 4000)).toBe(2000);
    expect(recordingToTimeline(video({ freeze: true }), 2000)).toBeNull();
  });

  it("stores cleaned cursor effects on a screen recording and can remove them", () => {
    let s = setClipCursorEffects(scene(), "rec", { ...DEFAULT_CURSOR_EFFECTS, scalePercent: 999 });
    const clip = s.tracks[s.tracks.length - 1].clips[0];
    expect(clipCursorEffects(clip)?.scalePercent).toBe(300);
    // The settings survive a store-and-load round trip.
    const loaded = normalizeScene(JSON.parse(JSON.stringify(s)))!;
    expect(clipCursorEffects(loaded.tracks[loaded.tracks.length - 1].clips[0])?.scalePercent).toBe(300);
    s = setClipCursorEffects(s, "rec", null);
    expect(clipCursorEffects(s.tracks[s.tracks.length - 1].clips[0])).toBeNull();
  });

  it("makes callout clips where the keys play", () => {
    const clips = keystrokeClips(video(), cursor, DEFAULT_CURSOR_EFFECTS);
    expect(clips.map((c) => [c.payload.label, c.startMs])).toEqual([
      ["⌃ C", 2000],
      ["hi", 5000],
    ]);
    expect(clips[1].durationMs).toBe(100 + DEFAULT_CURSOR_EFFECTS.keystrokes.holdMs);
  });

  it("puts callouts on a keystroke track and replaces them when made again", () => {
    let s = generateKeystrokeTrack(scene(), "rec", cursor, DEFAULT_CURSOR_EFFECTS);
    const kt = s.tracks.find((t) => t.kind === "keystroke")!;
    expect(kt.clips).toHaveLength(2);
    s = generateKeystrokeTrack(s, "rec", cursor, { ...DEFAULT_CURSOR_EFFECTS, keystrokes: { ...DEFAULT_CURSOR_EFFECTS.keystrokes, showTyping: false } });
    expect(s.tracks.filter((t) => t.kind === "keystroke")).toHaveLength(1);
    expect(s.tracks.find((t) => t.kind === "keystroke")!.clips.map((c) => c.label)).toEqual(["⌃ C"]);
    const locked = updateTrack(s, kt.id, { locked: true });
    expect(generateKeystrokeTrack(locked, "rec", cursor, DEFAULT_CURSOR_EFFECTS)).toBe(locked);
    expect(generateKeystrokeTrack(s, "missing", cursor, DEFAULT_CURSOR_EFFECTS)).toBe(s);
  });

  it("keeps a valid keystroke clip and drops a broken one when loading", () => {
    const s = generateKeystrokeTrack(scene(), "rec", cursor, DEFAULT_CURSOR_EFFECTS);
    const raw = JSON.parse(JSON.stringify(s));
    const kt = raw.tracks.find((t: { kind: string }) => t.kind === "keystroke");
    kt.clips[0].payload = { nope: true };
    const loaded = normalizeScene(raw)!;
    expect(loaded.tracks.find((t) => t.kind === "keystroke")!.clips.map((c) => c.label)).toEqual(["hi"]);
  });
});
