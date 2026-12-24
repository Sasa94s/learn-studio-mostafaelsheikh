/**
 * One performance of a voice: random numbers (the take) carried by the network, in a few steps, to
 * movements that fit what is heard. The same as ml/motion-model/motion_model/take.py.
 */
import type { MotionAmounts, VoiceMotionSettings } from "@/types/voiceMotion";
import { hashSeed, randomAt } from "@/lib/cinema/random";
import network from "./network.json";

export type Tensor = { data: Float32Array; dims: number[] };
/** Runs one of the two networks. */
export type Run = (net: "motion" | "blinks", inputs: Record<string, Tensor>) => Promise<Float32Array>;

const STEPS = 8;
const MOVES = network.moves.length;
const GROUPS = Object.entries(network.groups) as [keyof MotionAmounts, [number, number]][];

/** Normal random numbers. Each belongs to its own moment, so a longer line keeps the movement it had. */
function noise(seed: number, frames: number): Float32Array {
  const out = new Float32Array(MOVES * frames);
  for (let m = 0; m < MOVES; m++) {
    const [a, b] = [hashSeed(`${seed}|${m}|a`), hashSeed(`${seed}|${m}|b`)];
    for (let i = 0; i < frames; i++) out[m * frames + i] = Math.sqrt(-2 * Math.log(1 - randomAt(a, i))) * Math.cos(2 * Math.PI * randomAt(b, i));
  }
  return out;
}

/** The person to be: the average of the people it learned from, more or less lively in each part. */
export function styleOf(s: Pick<VoiceMotionSettings, keyof MotionAmounts | "blinks">): Float32Array {
  const out = Float32Array.from(network.person);
  GROUPS.forEach(([name], i) => {
    out[i] = Math.log(Math.max(0.02, (Math.exp(out[i]) - 0.05) * network.usual[name] * s[name]) + 0.05);
  });
  out[network.style.indexOf("blinks")] = Math.log(s.blinks + 1);
  return out;
}

/** Smooths away the finest shake. */
function tidy(row: Float32Array): Float32Array {
  const at = (i: number) => row[Math.min(row.length - 1, Math.max(0, i))];
  return row.map((_, i) => (at(i - 2) + 4 * at(i - 1) + 6 * at(i) + 4 * at(i + 1) + at(i + 2)) / 16);
}

/**
 * How shut the eyes are. The network says when a blink is likely; a blink comes once enough
 * likelihood has passed since the last one, so there are as many a minute as were asked for.
 */
export function lidsFrom(likely: Float32Array, perMinute: number, seed: number): Float32Array {
  const p = likely.map((v) => 1 / (1 + Math.exp(-v)));
  const mean = Math.max(1e-6, p.reduce((a, b) => a + b, 0) / p.length);
  // The rest after each blink is made up for in the time that is left.
  const often = perMinute / 60 / (1 - (perMinute / 60) * network.blinkGapSec);
  const scale = often / network.fps / mean;
  // Uneven gaps, about one unit on average, never very short ones in a row.
  const salt = hashSeed(`${seed}|blinks`);
  const need = (n: number) => 0.35 + 0.65 * -Math.log(1 - randomAt(salt, n) * 0.95) * 1.18;
  const lids = new Float32Array(p.length);
  let passed = 0;
  let n = 0;
  let wanted = need(0) * randomAt(salt, -1);
  let since = Infinity;
  p.forEach((q, i) => {
    since++;
    if (since < network.blinkGapSec * network.fps) return;
    passed += q * scale;
    if (passed < wanted) return;
    network.blink.forEach((v, k) => {
      const at = i - network.blinkPeak + k;
      if (at >= 0 && at < lids.length) lids[at] = Math.max(lids[at], v);
    });
    [passed, since, wanted] = [0, 0, need(++n)];
  });
  return lids;
}

/** The movements for what was heard (hear.ts), in the studio's units. */
export async function perform(run: Run, sound: Float32Array, frames: number, settings: VoiceMotionSettings, seed: number): Promise<{ moves: Float32Array[]; lids: Float32Array }> {
  const emotion = new Float32Array(network.emotions);
  emotion[0] = 1;
  const given = {
    sound: { data: sound, dims: [1, network.sound, frames] },
    style: { data: styleOf(settings), dims: [1, network.style.length] },
    emotion: { data: emotion, dims: [1, network.emotions] },
  };
  const toward = (x: Float32Array, time: number) => run("motion", { x: { data: x, dims: [1, MOVES, frames] }, time: { data: Float32Array.of(time), dims: [1] }, ...given });
  let x = noise(seed, frames);
  for (let i = 0; i < STEPS; i++) {
    const v = await toward(x, i / STEPS);
    // The last step is a plain one: there is nothing after the end to look at.
    const w = i + 1 < STEPS ? await toward(x.map((a, k) => a + v[k] / STEPS), (i + 1) / STEPS) : v;
    x = x.map((a, k) => a + (v[k] + w[k]) / 2 / STEPS);
  }
  const still = new Set(GROUPS.flatMap(([name, [a, b]]) => (settings[name] > 0 ? [] : Array.from({ length: b - a }, (_, k) => a + k))));
  const moves = network.size.map((size, m) => tidy(x.slice(m * frames, (m + 1) * frames)).map((v) => (still.has(m) ? 0 : v * size)));
  return { moves, lids: lidsFrom(await run("blinks", given), settings.blinks, seed) };
}
