/// <reference lib="webworker" />
/**
 * Runs the motion model on this device, off the main thread. The two networks are the app's own
 * files (public/motion-model/) and ONNX Runtime is part of the app, so nothing comes from outside.
 */
import * as ort from "onnxruntime-web/wasm";
import type { VoiceMotionSettings } from "@/types/voiceMotion";
import { RATE, addVoice, hear } from "./hear";
import network from "./network.json";
import { perform, type Run } from "./perform";

export interface VoicePiece {
  channels: Float32Array[];
  sampleRate: number;
  /** From the start of the stretch. */
  startMs: number;
  fromMs: number;
  durationMs: number;
  speed: number;
}
export interface MotionJob {
  id: number;
  pieces: VoicePiece[];
  durationMs: number;
  settings: VoiceMotionSettings;
  seed: number;
}
export type MotionAnswer = { id: number; moves: Float32Array[]; lids: Float32Array } | { id: number; silent: true } | { id: number; error: string };

const nets = new Map<string, Promise<ort.InferenceSession>>();
function net(name: string): Promise<ort.InferenceSession> {
  let s = nets.get(name);
  if (!s) {
    s = fetch(`/motion-model/${name}.onnx`).then(async (r) => {
      if (!r.ok) throw new Error(`The motion model's file is missing (${r.status}).`);
      return ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()));
    });
    s.catch(() => nets.delete(name));
    nets.set(name, s);
  }
  return s;
}

const run: Run = async (which, inputs) => {
  const session = await net(which === "motion" ? "motion" : "motion-blinks");
  const { out } = await session.run(Object.fromEntries(Object.entries(inputs).map(([k, t]) => [k, new ort.Tensor("float32", t.data, t.dims)])));
  return out.data as Float32Array;
};

async function answer(job: MotionJob): Promise<MotionAnswer> {
  const track = new Float32Array(Math.ceil((job.durationMs * RATE) / 1000));
  for (const p of job.pieces) addVoice(track, p.channels, p.sampleRate, p);
  const frames = Math.max(1, Math.ceil((job.durationMs * network.fps) / 1000) + 1);
  const sound = hear(track, frames);
  return sound ? { id: job.id, ...(await perform(run, sound, frames, job.settings, job.seed)) } : { id: job.id, silent: true };
}

const scope = self as unknown as DedicatedWorkerGlobalScope;
// One at a time: they share the processor, and the first is the scene being looked at.
let last: Promise<void> = Promise.resolve();
scope.onmessage = (e: MessageEvent<MotionJob>) => {
  last = last.then(async () => {
    try {
      scope.postMessage(await answer(e.data));
    } catch (err) {
      scope.postMessage({ id: e.data.id, error: err instanceof Error ? err.message : String(err) });
    }
  });
};
