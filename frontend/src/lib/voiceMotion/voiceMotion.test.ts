import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as ort from "onnxruntime-web/wasm";
import { beforeAll, describe, expect, it } from "vitest";
import type { AvatarTrackData } from "@/types/cinema";
import type { VoiceMotion, VoiceMotionSettings } from "@/types/voiceMotion";
import { avatarStateAt } from "@/lib/cinema/avatar";
import heard from "./heard.fixture.json";
import { RATE, addVoice, hear } from "./hear";
import { movesAt, withinHead } from "./moves";
import network from "./network.json";
import { lidsFrom, perform, type Run } from "./perform";
import { avatarVoiceMotion, cleanVoiceMotion, nextTake, STRENGTHS, strengthOf } from "./settings";

/** Two notes with a gap: the same sound as sound_example() in ml/motion-model/motion_model/export.py. */
function notes(rate = RATE): Float32Array {
  let phase = 0;
  return Float32Array.from({ length: rate * 1.6 }, (_, i) => {
    const t = i / rate;
    phase += (2 * Math.PI * (t < 0.8 ? 120 + 40 * t : 210 - 30 * t)) / rate;
    const size = t > 0.2 && t < 0.7 ? 1 : t > 0.95 && t < 1.4 ? 0.5 : 0;
    let v = 0;
    if (size) for (let k = 1; k < 12; k++) v += Math.sin(k * phase) / k;
    return v * 0.12 * size;
  });
}

const SETTINGS: VoiceMotionSettings = { source: "model", head: 1, body: 1, brow: 1, eyes: 1, blinks: 15, take: 0 };
const nets = new Map<string, Promise<ort.InferenceSession>>();
const run: Run = async (which, inputs) => {
  const file = which === "motion" ? "motion.onnx" : "motion-blinks.onnx";
  if (!nets.has(file)) nets.set(file, ort.InferenceSession.create(new Uint8Array(readFileSync(join(process.cwd(), "public/motion-model", file)))));
  const { out } = await (await nets.get(file)!).run(Object.fromEntries(Object.entries(inputs).map(([k, t]) => [k, new ort.Tensor("float32", t.data, t.dims)])));
  return out.data as Float32Array;
};
beforeAll(() => {
  // In the app the bundler serves this file; here it is read from the package.
  const wasm = readFileSync(join(process.cwd(), "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm"));
  ort.env.wasm.wasmBinary = wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer;
  ort.env.wasm.numThreads = 1;
});
const spread = (v: ArrayLike<number>) => {
  const a = Array.from(v);
  const mean = a.reduce((s, x) => s + x, 0) / a.length;
  return Math.sqrt(a.reduce((s, x) => s + (x - mean) ** 2, 0) / a.length);
};
/** The two notes again and again, a few seconds of them. */
const line = (() => {
  const one = notes();
  const all = new Float32Array(one.length * 6);
  for (let i = 0; i < 6; i++) all.set(one, i * one.length);
  return all;
})();
const FRAMES = Math.floor((line.length / RATE) * network.fps);

describe("what the motion model hears", () => {
  it("is what it heard in training", () => {
    const frames = heard.heard.length;
    const got = hear(notes(), frames)!;
    let worst = 0;
    heard.heard.forEach((row, i) => row.forEach((v, k) => (worst = Math.max(worst, Math.abs(v - got[k * frames + i])))));
    expect(worst).toBeLessThan(0.02);
  });

  it("is the same from a 48 kHz file with two channels, cut and moved on the timeline", () => {
    const tone = (rate: number) => Float32Array.from({ length: rate * 1.6 }, (_, i) => 0.1 * Math.sin((600 * Math.PI * i) / rate) + 0.05 * Math.sin((6000 * Math.PI * i) / rate));
    const file = tone(48000);
    const track = new Float32Array(RATE * 1.6);
    addVoice(track, [file, file], 48000, { startMs: 0, fromMs: 0, durationMs: 1600, speed: 1 });
    const want = tone(RATE);
    expect(spread(track.map((v, i) => v - want[i]))).toBeLessThan(0.02 * spread(want));
    const later = new Float32Array(RATE * 1.6);
    addVoice(later, [file], 48000, { startMs: 500, fromMs: 200, durationMs: 400, speed: 1 });
    expect(spread(later.subarray(0, RATE / 2))).toBe(0);
    expect(spread(later.subarray(RATE * 0.9))).toBe(0);
    expect(Math.abs(later[RATE * 0.7] - track[RATE * 0.4])).toBeLessThan(1e-3);
  });

  it("is nothing when nobody speaks", () => expect(hear(new Float32Array(RATE), 30)).toBeNull());
});

describe("the motion model in the studio", () => {
  const sound = hear(line, FRAMES)!;

  it("moves head, torso, brows and eyes, the same each time, and another way for another take", async () => {
    const a = await perform(run, sound, FRAMES, SETTINGS, 1);
    const again = await perform(run, sound, FRAMES, SETTINGS, 1);
    const other = await perform(run, sound, FRAMES, SETTINGS, 2);
    expect(again.moves).toEqual(a.moves);
    for (const row of a.moves) expect(spread(row)).toBeGreaterThan(0.002);
    // Head angles of a calm person who talks: a few degrees.
    expect(spread(a.moves[1])).toBeLessThan(0.2);
    expect(spread(a.moves[1].map((v, i) => v - other.moves[1][i]))).toBeGreaterThan(0.01);
    // No jumps: under 3 degrees from one picture to the next.
    for (const row of a.moves.slice(0, 3)) for (let i = 1; i < row.length; i++) expect(Math.abs(row[i] - row[i - 1])).toBeLessThan(0.052);
  }, 60_000);

  it("moves more or less as asked, and a part set to 0 is still", async () => {
    const calm = await perform(run, sound, FRAMES, { ...SETTINGS, head: 0.3, brow: 0 }, 1);
    const lively = await perform(run, sound, FRAMES, { ...SETTINGS, head: 2 }, 1);
    const size = (p: typeof calm) => spread(p.moves[0]) + spread(p.moves[1]) + spread(p.moves[2]);
    expect(size(lively)).toBeGreaterThan(size(calm) * 2);
    for (const row of calm.moves.slice(6, 9)) expect(spread(row)).toBe(0);
  }, 60_000);

  it("blinks as often as asked", () => {
    const count = (lids: Float32Array) => lids.reduce((n, v) => n + (v === 1 ? 1 : 0), 0);
    const minutes = 10;
    const likely = Float32Array.from({ length: minutes * 60 * network.fps }, (_, i) => -4 + Math.sin(i / 40));
    for (const rate of [6, 15, 30]) {
      const n = count(lidsFrom(likely, rate, 3)) / minutes;
      expect(n).toBeGreaterThan(rate * 0.8);
      expect(n).toBeLessThan(rate * 1.2);
    }
  });
});

describe("the presenter with the motion model", () => {
  const N = 90;
  const wave = (size: number) => Array.from({ length: N }, (_, i) => Math.sin(i / 9) * size);
  const motion: VoiceMotion = { startMs: 1000, fps: 30, moves: [0.05, 0.1, 0.05, 0.05, 0.05, 0.05, 0.2, 0.2, 0.2, 0.2, 0.3, 0.3].map(wave), lids: Array.from({ length: N }, (_, i) => (i === 30 ? 1 : 0)) };
  const data = (over: Partial<AvatarTrackData> = {}): AvatarTrackData => ({ avatarId: "presenter", audioClipId: null, audioClipIds: [], lipSyncMode: "viseme", visemes: [], expressions: [], blinkSeed: 7, idleMotionIntensity: 0.6, frame: "none", groundShadow: false, motion, ...over });
  const at = (t: number, over?: Partial<AvatarTrackData>) => avatarStateAt("c", data(over), t, () => 0.3).channels;

  it("plays the movement at its time, between its pictures too", () => {
    expect(movesAt(motion, 1000 + (10 * 1000) / 30).head.yaw).toBeCloseTo(Math.sin(10 / 9) * 0.1, 6);
    expect(at(1500)["head.yaw"]).toBeCloseTo(withinHead("yaw", movesAt(motion, 1500).head.yaw), 6);
    expect(at(2000)["face.eyeBlinkLeft"]).toBeCloseTo(1, 6);
    expect(at(1400)["face.eyeBlinkLeft"] ?? 0).toBe(0);
  });

  it("keeps the hands and the lips of the simple movement", () => {
    const simple = at(1500, { motion: undefined });
    for (const [name, v] of Object.entries(simple)) if (name.startsWith("arm.") || name.startsWith("face.jaw")) expect(at(1500)[name]).toBe(v);
  });

  it("goes on top of a style's poses, and leaves its hands alone", () => {
    const news = { talkStyle: "news" as const, poses: [] };
    const [plain, moved] = [at(1500, { ...news, motion: undefined }), at(1500, news)];
    // The newsreader's own head turns give way, or the model would hardly show.
    const poseYaw = plain["head.yaw"];
    expect(moved["head.yaw"] - plain["head.yaw"]).toBeCloseTo(withinHead("yaw", movesAt(motion, 1500).head.yaw) - 0.7 * poseYaw, 6);
    // A drawn picture poses softly, and gets the same movement.
    const soft = (m: typeof motion | undefined) => avatarStateAt("a", data({ ...news, motion: m }), 1500, () => 0.3).soft!;
    expect(soft(motion)["head.yaw"] - 0.3 * soft(undefined)["head.yaw"]).toBeCloseTo(withinHead("yaw", movesAt(motion, 1500).head.yaw), 6);
    for (const name of Object.keys(plain)) if (name.startsWith("arm.")) expect(moved[name]).toBe(plain[name]);
    expect(at(2000, news)["face.eyeBlinkLeft"]).toBeCloseTo(1, 6);
  });

  it("stands still when the movement is turned down to nothing", () => {
    expect(at(1500, { idleMotionIntensity: 0 })["head.yaw"] ?? 0).toBe(0);
  });

  it("never turns the head further than a face holds", () => {
    expect(withinHead("yaw", 0.1)).toBe(0.1);
    expect((withinHead("yaw", 2) * 180) / Math.PI).toBeLessThanOrEqual(15);
    expect((withinHead("pitch", -2) * 180) / Math.PI).toBeGreaterThanOrEqual(-12);
  });
});

describe("motion settings", () => {
  it("cleans what was stored", () => {
    expect(cleanVoiceMotion(undefined)).toBeNull();
    expect(cleanVoiceMotion({ source: "x", head: 9, body: -1, blinks: 500, take: 2.4 })).toEqual({ source: "simple", head: 2, body: 0, brow: 1, eyes: 1, blinks: 40, take: 2 });
    expect(nextTake(SETTINGS).take).toBe(1);
  });

  it("knows its strengths, and when a part was set by hand", () => {
    for (const s of STRENGTHS) expect(strengthOf({ ...SETTINGS, ...s.amounts })?.id).toBe(s.id);
    expect(strengthOf({ ...SETTINGS, ...STRENGTHS[1].amounts, head: 1.75 })).toBeUndefined();
  });

  it("starts an avatar that never chose with the simple movement, and its own blinks", () => {
    expect(avatarVoiceMotion({ kind: "primary-human-3d" })).toMatchObject({ source: "simple", head: 1, take: 0 });
  });
});
