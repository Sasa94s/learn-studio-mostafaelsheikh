import { describe, expect, it } from "vitest";
import {
  audibleTrackIds,
  clipGainAt,
  defaultClipSettings,
  defaultTrackSettings,
  emptyProject,
  parseProject,
  PITCH_LIMIT,
  sanitizeClipSettings,
  setVolumePoint,
  volumeDbAt,
  type AudioClip,
  type AudioProject,
  type AudioRole,
} from "./mix";
import { biquadGainDb, compress, eqFilters, gate, highPass, peaking, rmsDb } from "./dsp";
import { integratedLoudness, levelGainDb, measureLoudness, truePeakDb } from "./loudness";
import { autoSync, duckingPoints, speechSegments, visualizerBars, waveformPeaks } from "./analysis";
import { denoiseChannels, RNNOISE_FRAME, type FrameDenoiser } from "./denoise";
import { encodeWavChannels, renderProject, type DecodedMedia } from "./render";

const FS = 48000;
const sine = (hz: number, amp: number, seconds: number, fs = FS) =>
  Float32Array.from({ length: Math.round(seconds * fs) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / fs));
const db = (x: number) => 10 ** (x / 20);

/** Deterministic noise. */
function noise(seconds: number, amp: number, seed = 1, fs = FS) {
  let s = seed;
  return Float32Array.from({ length: Math.round(seconds * fs) }, () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return amp * (s / 4294967296 - 0.5) * 2;
  });
}

describe("clip gain", () => {
  it("fades in and out with the chosen curve", () => {
    const s = { ...defaultClipSettings(), fadeInS: 1, fadeOutS: 2, fadeCurve: "linear" as const };
    expect(clipGainAt(s, 10, 0)).toBe(0);
    expect(clipGainAt(s, 10, 0.5)).toBeCloseTo(0.5);
    expect(clipGainAt(s, 10, 5)).toBeCloseTo(1);
    expect(clipGainAt(s, 10, 9)).toBeCloseTo(0.5);
    const ep = { ...s, fadeCurve: "equal-power" as const };
    expect(clipGainAt(ep, 10, 0.5)).toBeCloseTo(Math.SQRT1_2);
  });

  it("follows volume points and clip gain, and mutes", () => {
    let pts = setVolumePoint([], { t: 2, gainDb: -6 });
    pts = setVolumePoint(pts, { t: 0, gainDb: 0 });
    pts = setVolumePoint(pts, { t: 2, gainDb: -12 });
    expect(pts).toEqual([{ t: 0, gainDb: 0 }, { t: 2, gainDb: -12 }]);
    expect(volumeDbAt(pts, 1)).toBeCloseTo(-6);
    const s = { ...defaultClipSettings(), gainDb: 6, volume: pts };
    expect(clipGainAt(s, 4, 3)).toBeCloseTo(db(-6));
    expect(clipGainAt({ ...s, muted: true }, 4, 3)).toBe(0);
  });

  it("lets solo win and never plays a muted track", () => {
    const p = emptyProject();
    const tr = (id: string, muted = false, solo = false) => ({ id, name: id, settings: { ...defaultTrackSettings(), muted, solo }, clips: [] });
    p.tracks = [tr("a"), tr("b", true), tr("c")];
    expect([...audibleTrackIds(p)]).toEqual(["a", "c"]);
    p.tracks = [tr("a", false, true), tr("b", true, true), tr("c")];
    expect([...audibleTrackIds(p)]).toEqual(["a"]);
  });

  it("keeps loaded settings within bounds", () => {
    const s = sanitizeClipSettings({ gainDb: 99, pitchSemitones: 40, fadeInS: -3, eq: { lowDb: 50 } as never });
    expect(s.gainDb).toBe(24);
    expect(s.pitchSemitones).toBe(PITCH_LIMIT);
    expect(s.fadeInS).toBe(0);
    expect(s.eq.lowDb).toBe(18);
    expect(() => parseProject({ schema: "other" })).toThrow();
  });
});

describe("filters and dynamics", () => {
  it("shapes the EQ bands where they should be", () => {
    expect(biquadGainDb(peaking(FS, 2500, 6), FS, 2500)).toBeCloseTo(6, 1);
    expect(biquadGainDb(highPass(FS, 80), FS, 80)).toBeCloseTo(-3, 0);
    expect(biquadGainDb(highPass(FS, 80), FS, 20)).toBeLessThan(-20);
    expect(eqFilters(defaultClipSettings().eq, FS)).toHaveLength(0);
  });

  it("compresses loud sound and leaves quiet sound alone", () => {
    const c = { enabled: true, thresholdDb: -20, ratio: 4, attackMs: 1, releaseMs: 50, makeupDb: 0 };
    const loud = sine(440, db(-6), 1);
    const quiet = sine(440, db(-40), 1);
    const [l] = compress([loud], c, FS);
    const [q] = compress([quiet], c, FS);
    // A peak 14 dB over the threshold comes out about 14 * (1 - 1/4) = 10.5 dB lower.
    expect(rmsDb(loud) - rmsDb(l.subarray(FS / 2))).toBeGreaterThan(8);
    expect(rmsDb(quiet) - rmsDb(q)).toBeLessThan(0.1);
  });

  it("gates room noise between words", () => {
    const g = { enabled: true, thresholdDb: -40, reductionDb: -30, attackMs: 2, holdMs: 50, releaseMs: 50 };
    const sig = new Float32Array(FS * 2);
    sig.set(sine(300, 0.3, 0.5), 0);
    sig.set(noise(1.5, db(-55)), FS / 2);
    const [out] = gate([sig], g, FS);
    expect(rmsDb(out.subarray(0, FS / 4)) - rmsDb(sig.subarray(0, FS / 4))).toBeGreaterThan(-0.5);
    expect(rmsDb(out.subarray(FS)) - rmsDb(sig.subarray(FS))).toBeLessThan(-25);
  });
});

describe("loudness (EBU R128)", () => {
  it("reads a stereo 1 kHz sine at −23 dBFS as −23 LUFS (EBU Tech 3341 case 1)", () => {
    const s = sine(1000, db(-23), 20);
    expect(integratedLoudness([s, s], FS)).toBeCloseTo(-23, 1);
    expect(integratedLoudness([sine(1000, db(-23), 5, 44100), sine(1000, db(-23), 5, 44100)], 44100)).toBeCloseTo(-23, 1);
  });

  it("gates out silence and treats pure silence as −∞", () => {
    const s = new Float32Array(FS * 20);
    s.set(sine(1000, db(-23), 10));
    // EBU Tech 3341 allows ±0.1 LU.
    expect(Math.abs(integratedLoudness([s, s], FS) + 23)).toBeLessThan(0.1);
    expect(integratedLoudness([new Float32Array(FS)], FS)).toBe(-Infinity);
  });

  it("finds inter-sample peaks and levels to the target under the ceiling", () => {
    // A sine at fs/4 with a 45° phase only hits ±0.707 on the samples; its real peak is 1.
    const x = Float32Array.from({ length: 4800 }, (_, i) => Math.sin((Math.PI / 2) * i + Math.PI / 4));
    expect(truePeakDb([x])).toBeGreaterThan(-0.5);
    const r = measureLoudness([sine(1000, db(-30), 5)], FS);
    expect(levelGainDb(r, -16, -1)).toBeCloseTo(Math.min(-16 - r.integratedLufs, -1 - r.truePeakDbtp), 1);
    expect(levelGainDb({ ...r, integratedLufs: -Infinity }, -16, -1)).toBe(0);
  });
});

describe("analysis", () => {
  it("draws waveform peaks", () => {
    const p = waveformPeaks([Float32Array.from([0, 0.5, -0.25, 1, -1, 0])], 3);
    expect(Array.from(p.data)).toEqual([0, 0.5, -0.25, 1, -1, 0]);
  });

  it("finds speech and ducks music under it with editable points", () => {
    const v = new Float32Array(FS * 6);
    v.set(sine(220, 0.3, 1), FS * 1);
    v.set(sine(220, 0.3, 1), FS * 4);
    const segs = speechSegments(v, FS);
    expect(segs).toHaveLength(2);
    expect(segs[0].start).toBeCloseTo(1, 1);
    expect(segs[1].end).toBeCloseTo(5, 1);
    const pts = duckingPoints(segs, { enabled: true, amountDb: -12, attackMs: 100, releaseMs: 400, holdMs: 200, includeSfx: false });
    expect(pts[0]).toEqual({ t: 0, gainDb: 0 });
    expect(pts.find((p) => p.gainDb === -12)?.t).toBeCloseTo(1, 1);
    expect(pts[pts.length - 1].gainDb).toBe(0);
    // Two segments 2 s apart stay separate; close ones merge.
    expect(pts.filter((p) => p.gainDb === -12)).toHaveLength(4);
    const close = duckingPoints([{ start: 1, end: 2 }, { start: 2.3, end: 3 }], { enabled: true, amountDb: -12, attackMs: 100, releaseMs: 400, holdMs: 200, includeSfx: false });
    expect(close.filter((p) => p.gainDb === -12)).toHaveLength(2);
  });

  it("auto-syncs two recordings of the same claps", () => {
    const claps = (offset: number, fs: number, amp: number) => {
      const x = noise(8, 0.002, 7, fs);
      for (const t of [1, 1.7, 2.9, 4.2, 5.05]) {
        const at = Math.round((t + offset) * fs);
        for (let i = 0; i < fs * 0.03; i++) x[at + i] += amp * Math.sin(i * 0.3) * Math.exp(-i / (fs * 0.008));
      }
      return x;
    };
    const mic = claps(0, 48000, 0.8);
    const camera = claps(0.85, 44100, 0.3); // camera started 0.85 s earlier
    const r = autoSync(mic, 48000, camera, 44100, 3);
    expect(r.offsetS).toBeCloseTo(-0.85, 1);
    expect(r.confidence).toBeGreaterThan(1.2);
  });

  it("makes visualizer bars that follow the pitch", () => {
    const lowBars = visualizerBars(sine(100, 0.5, 1), FS, 0.5, 8);
    const highBars = visualizerBars(sine(5000, 0.5, 1), FS, 0.5, 8);
    expect(lowBars.indexOf(Math.max(...lowBars))).toBeLessThan(2);
    expect(highBars.indexOf(Math.max(...highBars))).toBeGreaterThan(5);
  });
});

describe("noise removal plumbing", () => {
  /** A stand-in for RNNoise: delays by two frames, like the real one, and halves the level. */
  function fakeState(): FrameDenoiser {
    const queue = [new Float32Array(RNNOISE_FRAME), new Float32Array(RNNOISE_FRAME)];
    return {
      processFrame(frame) {
        queue.push(frame.slice());
        frame.set(queue.shift()!.map((v) => v * 0.5));
        return 0.9;
      },
      destroy() {},
    };
  }

  it("frames at 48 kHz, undoes the two-frame delay and keeps the length", () => {
    const x = sine(440, 0.5, 0.5);
    const r = denoiseChannels([x], FS, fakeState);
    expect(r.channels[0].length).toBe(x.length);
    expect(r.channels[0][1234]).toBeCloseTo(x[1234] * 0.5, 4);
    expect(r.voiceShare).toBeGreaterThan(0.8);
  });

  it("resamples other rates and blends with `mix`", () => {
    const x = sine(300, 0.5, 0.5, 22050);
    const r = denoiseChannels([x], 22050, fakeState, { mix: 0.5 });
    expect(r.channels[0].length).toBe(x.length);
    expect(rmsDb(r.channels[0]) - rmsDb(x)).toBeCloseTo(20 * Math.log10(0.75), 0);
  });
});

describe("mixer", () => {
  const media: Record<string, DecodedMedia> = {};
  function clip(id: string, mediaId: string, start: number, seconds: number): AudioClip {
    return {
      id,
      media: { mediaId, sha256: "0".repeat(64), name: id, durationMs: seconds * 1000, mimeType: "audio/wav" },
      start,
      sourceIn: 0,
      sourceOut: seconds,
      settings: defaultClipSettings(),
    };
  }
  function project(): AudioProject {
    const voice = new Float32Array(FS * 4);
    voice.set(sine(220, 0.3, 1.5), FS * 2);
    media.voice = { channels: [voice], sampleRate: FS };
    media.music = { channels: [sine(660, 0.1, 4)], sampleRate: FS };
    const p = emptyProject();
    const track = (id: string, role: AudioRole, c: AudioClip) => ({ id, name: id, settings: { ...defaultTrackSettings(role), gainDb: 0 }, clips: [c] });
    p.tracks = [track("v", "voice", clip("cv", "voice", 0, 4)), track("m", "music", clip("cm", "music", 0, 4))];
    return p;
  }

  it("ducks the music only while the voice speaks", () => {
    const p = project();
    const r = renderProject(p, (id) => media[id], { levelMaster: false });
    expect(r.speech).toHaveLength(1);
    const before = rmsDb(r.channels[0].subarray(0, FS)); // music alone
    const p2 = { ...p, tracks: [p.tracks[1]] };
    const alone = renderProject(p2, (id) => media[id], { levelMaster: false });
    const musicDuring = rmsDb(alone.channels[0].subarray(Math.round(FS * 2.5), FS * 3));
    expect(before).toBeCloseTo(rmsDb(media.music.channels[0]), 0);
    expect(musicDuring).toBeCloseTo(before, 0); // no voice, no ducking
    // With the voice, the music part during speech is 12 dB lower: check the duck curve.
    expect(r.ducking.some((d) => d.gainDb === -12)).toBe(true);
    // Mix with ducking minus mix without it is the music's lost part: 1 − 10^(−12/20) of it.
    const flat = renderProject({ ...p, ducking: { ...p.ducking, enabled: false } }, (id) => media[id], { levelMaster: false });
    const a = Math.round(FS * 2.6), b = Math.round(FS * 3.2);
    const diff = r.channels[0].subarray(a, b).map((x, i) => flat.channels[0][a + i] - x);
    expect(rmsDb(diff) - rmsDb(media.music.channels[0])).toBeCloseTo(20 * Math.log10(1 - db(-12)), 0);
    const quiet = r.channels[0].subarray(0, FS).map((x, i) => flat.channels[0][i] - x);
    expect(rmsDb(quiet)).toBeLessThan(-90);
  });

  it("levels the master to the target under the ceiling", () => {
    const r = renderProject(project(), (id) => media[id]);
    expect(r.loudness.integratedLufs).toBeCloseTo(-16, 0);
    expect(r.loudness.truePeakDbtp).toBeLessThanOrEqual(-1 + 0.05);
  });

  it("reports clips whose media is not on this device", () => {
    const r = renderProject(project(), (id) => (id === "voice" ? media.voice : undefined), { levelMaster: false });
    expect(r.missing).toEqual(["cm"]);
  });

  it("writes a stereo 16-bit WAV", () => {
    const wav = encodeWavChannels([new Float32Array(10), new Float32Array(10)], FS);
    const v = new DataView(wav.buffer);
    expect(wav.length).toBe(44 + 40);
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(FS);
  });
});
