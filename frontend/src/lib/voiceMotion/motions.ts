/**
 * The movement of every acting clip that uses the motion model, worked out once from its voice and
 * kept for the session. The preview shows the simple movement until it is ready; an export waits.
 */
import type { LocalMediaRef } from "@/types/timeline";
import type { Motions, VoiceMotion, VoiceMotionSettings } from "@/types/voiceMotion";
import { loadLocalAudio } from "@/lib/audio/localAudio";
import { hashSeed } from "@/lib/cinema/random";
import { actingClips, voiceClipsOver } from "@/lib/cinema/timeline";
import type { ExportSource } from "@/lib/export/source";
import network from "./network.json";
import type { MotionAnswer, MotionJob, VoicePiece } from "./worker";

interface Plan {
  clipId: string;
  settings: VoiceMotionSettings;
  durationMs: number;
  pieces: (Omit<VoicePiece, "channels" | "sampleRate"> & { media: LocalMediaRef })[];
}

/** The acting clips that ask for the model, each with its settings and the voices it moves with. */
export function motionPlans(source: ExportSource, avatar: VoiceMotionSettings): Plan[] {
  const c = source.cinema;
  return (c?.video.scenes ?? [])
    .filter((s) => !c!.sceneId || s.id === c!.sceneId)
    .flatMap((scene) =>
      actingClips(scene).flatMap((clip): Plan[] => {
        const { motion } = clip.payload;
        const settings = motion === "avatar" ? avatar : motion;
        if (settings?.source !== "model") return [];
        const pieces = voiceClipsOver(scene, clip).flatMap((v) =>
          v.freeze ? [] : [{ media: v.payload.media, startMs: v.startMs - clip.startMs, fromMs: v.sourceInMs, durationMs: v.durationMs, speed: v.speed }]
        );
        return pieces.length ? [{ clipId: clip.id, settings, durationMs: clip.durationMs, pieces }] : [];
      })
    );
}

const keyOf = (p: Plan) => JSON.stringify([p.clipId, p.settings, p.durationMs, p.pieces.map((v) => [v.media.mediaId, v.startMs, v.fromMs, v.durationMs, v.speed])]);

/** Changes when any movement has to be worked out again. */
export const motionsKey = (source: ExportSource, avatar: VoiceMotionSettings): string => motionPlans(source, avatar).map(keyOf).join("\n");

let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, { resolve: (a: MotionAnswer) => void; reject: (e: Error) => void }>();

function ask(job: Omit<MotionJob, "id">): Promise<MotionAnswer> {
  if (!worker) {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<MotionAnswer>) => {
      waiting.get(e.data.id)?.resolve(e.data);
      waiting.delete(e.data.id);
    };
    worker.onerror = (e) => {
      for (const w of waiting.values()) w.reject(new Error(e.message || "The motion model stopped."));
      waiting.clear();
      worker?.terminate();
      worker = null;
    };
  }
  const id = nextId++;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker!.postMessage({ ...job, id });
  });
}

/** Null when nobody is heard in it. */
async function work(p: Plan): Promise<Omit<VoiceMotion, "startMs"> | null> {
  const sounds = await Promise.all(p.pieces.map(async ({ media, ...piece }) => ({ piece, sound: await loadLocalAudio(media) })));
  const pieces = sounds.flatMap(({ piece, sound }) => (sound ? [{ ...piece, channels: sound.channels, sampleRate: sound.sampleRate }] : []));
  if (!pieces.length) return null;
  const got = await ask({ pieces, durationMs: p.durationMs, settings: p.settings, seed: hashSeed(`${p.clipId}|${p.settings.take}`) });
  if ("error" in got) throw new Error(got.error);
  return "silent" in got ? null : { fps: network.fps, moves: got.moves, lids: got.lids };
}

const KEEP = 60;
const made = new Map<string, ReturnType<typeof work>>();

export type MotionStatus = { state: "ready" | "working" } | { state: "failed"; message: string };
let status: MotionStatus = { state: "ready" };
let running = 0;
const listeners = new Set<() => void>();
function tell(next: MotionStatus) {
  status = next;
  for (const l of listeners) l();
}
export const motionStatus = {
  get: () => status,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};

function motionOf(p: Plan): ReturnType<typeof work> {
  const key = keyOf(p);
  let m = made.get(key);
  if (!m) {
    running++;
    tell({ state: "working" });
    m = work(p);
    made.set(key, m);
    m.then(
      (value) => {
        // A file that is not here yet may still arrive.
        if (!value) made.delete(key);
        if (!--running && status.state === "working") tell({ state: "ready" });
      },
      (e: unknown) => {
        made.delete(key);
        running--;
        tell({ state: "failed", message: e instanceof Error ? e.message : String(e) });
      }
    );
    for (const old of made.keys()) {
      if (made.size <= KEEP) break;
      made.delete(old);
    }
  }
  return m;
}

/** The movements by acting clip. Fails when the model cannot run, so an export never differs from the preview in silence. */
export async function loadMotions(source: ExportSource, avatar: VoiceMotionSettings): Promise<Motions> {
  const all = await Promise.all(motionPlans(source, avatar).map(async (p) => [p.clipId, await motionOf(p)] as const));
  return new Map(all.flatMap(([id, m]) => (m ? [[id, m] as const] : [])));
}
