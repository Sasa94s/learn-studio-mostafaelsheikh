import { describe, expect, it } from "vitest";
import type { Clip } from "@/types/timeline";
import { createScene, createTrack, normalizeScene, splitClip, trimClip } from "@/lib/timeline";
import { defaultClipSettings, defaultTrackSettings } from "./mix";
import { sceneAudioProject, sliceVolume, updateSceneClipAudio, withClipAudio, withTrackAudio } from "./timelineAudio";

const SHA = "a".repeat(64);

function audioClip(id: string, startMs: number, durationMs: number, speed = 1): Clip<"audio"> {
  return {
    id,
    kind: "audio",
    startMs,
    durationMs,
    sourceInMs: 500,
    speed,
    label: "narration.wav",
    payload: { media: { mediaId: "m1", sha256: SHA, durationMs: 60_000, mimeType: "audio/wav" }, volume: 0.5, fadeInMs: 250, fadeOutMs: 1000 },
  };
}

function scene() {
  const s = createScene({ durationMs: 20_000 });
  const voice = { ...createTrack("audio", "Voice"), clips: [audioClip("c1", 1000, 4000)] };
  const music = withTrackAudio({ ...createTrack("audio", "Music"), clips: [audioClip("c2", 0, 8000, 2)] }, { ...defaultTrackSettings("music"), solo: true });
  return { ...s, tracks: [...s.tracks, voice, music] };
}

describe("audio on the lesson timeline", () => {
  it("reads timeline clips into the mixer, with the timeline's volume, fades, trim and speed", () => {
    const p = sceneAudioProject(scene());
    expect(p.tracks.map((t) => t.settings.role)).toEqual(["voice", "music"]);
    const [c1] = p.tracks[0].clips;
    expect(c1.start).toBe(1);
    expect(c1.sourceIn).toBe(0.5);
    expect(c1.sourceOut).toBe(4.5);
    expect(c1.settings.gainDb).toBeCloseTo(-6.02, 1);
    expect(c1.settings.fadeInS).toBe(0.25);
    expect(p.tracks[1].clips[0].sourceOut).toBe(16.5); // 8 s at 2× speed reads 16 s of source
    expect(p.tracks[1].settings.solo).toBe(true);
  });

  it("writes edits back and survives the timeline's own normalising", () => {
    let s = scene();
    s = updateSceneClipAudio(s, "c1", (a) => ({ ...a, gainDb: 10, denoise: true, volume: [{ t: 1, gainDb: -3 }], fadeOutS: 2 }));
    const stored = normalizeScene(JSON.parse(JSON.stringify(s)))!;
    const clip = stored.tracks.flatMap((t) => t.clips).find((c) => c.id === "c1") as Clip<"audio">;
    expect(clip.payload.volume).toBe(2);
    expect(clip.payload.fadeOutMs).toBe(2000);
    expect(clip.audio?.denoise).toBe(true);
    expect(clip.audio?.levelGainDb).toBeCloseTo(10 - 6.02, 1); // the part over +6 dB
    const back = sceneAudioProject(stored).tracks[0].clips[0].settings;
    expect(back.volume).toEqual([{ t: 1, gainDb: -3 }]);
    expect(stored.tracks.find((t) => t.name === "Music")?.audioTrack?.role).toBe("music");
  });

  it("keeps mute on the timeline track", () => {
    const t = withTrackAudio(createTrack("audio"), { ...defaultTrackSettings("sfx"), muted: true });
    expect(t.muted).toBe(true);
    expect(t.audioTrack).toEqual({ role: "sfx", gainDb: 0, solo: false });
    expect(withClipAudio(audioClip("x", 0, 1000), defaultClipSettings()).payload.volume).toBe(1);
  });

  it("keeps volume points in place through splits and front trims", () => {
    const pts = [{ t: 0, gainDb: 0 }, { t: 2, gainDb: -12 }];
    expect(sliceVolume(pts, 1)).toEqual([{ t: 0, gainDb: -6 }, { t: 1, gainDb: -12 }]);
    let s = updateSceneClipAudio(scene(), "c1", (a) => ({ ...a, volume: pts }));
    const { scene: split, rightId } = splitClip(s, "c1", 2000); // 1 s into the clip
    const all = split.tracks.flatMap((t) => t.clips);
    expect(all.find((c) => c.id === "c1")?.audio?.volume).toEqual([{ t: 0, gainDb: 0 }, { t: 1, gainDb: -6 }]);
    expect(all.find((c) => c.id === rightId)?.audio?.volume).toEqual([{ t: 0, gainDb: -6 }, { t: 1, gainDb: -12 }]);
    s = trimClip(s, "c1", "start", 1500, 60_000);
    expect(s.tracks.flatMap((t) => t.clips).find((c) => c.id === "c1")?.audio?.volume).toEqual([{ t: 0, gainDb: -3 }, { t: 1.5, gainDb: -12 }]);
  });
});
