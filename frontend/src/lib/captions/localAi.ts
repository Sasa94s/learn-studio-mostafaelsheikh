/**
 * The studio side of the on-device captions models: decodes audio to 16 kHz mono, sends jobs
 * to the Web Worker and turns the answers into caption data. Nothing goes over the network.
 */
import type { CaptionWord } from "@/types/captions";
import type { TranslationLine } from "@/lib/captions/track";
import {
  defaultModel,
  extractJson,
  m2mCode,
  summaryMessages,
  whisperLanguage,
  wordsFromChunks,
  WHISPER_SAMPLE_RATE,
  type AsrOutput,
  type LocalDevice,
  type LocalModel,
} from "@/lib/captions/localModels";
import type { WorkerRequest, WorkerResponse } from "@/lib/captions/localAi.worker";

export type Progress = (message: string, fraction?: number) => void;

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; onProgress?: Progress }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./localAi.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
    const msg = e.data;
    const job = pending.get(msg.id);
    if (!job) return;
    if (msg.type === "progress") job.onProgress?.(msg.message, msg.fraction);
    else {
      pending.delete(msg.id);
      if (msg.type === "done") job.resolve(msg.result);
      else job.reject(new Error(msg.message));
    }
  };
  worker.onerror = (e) => {
    for (const job of pending.values()) job.reject(new Error(e.message || "The on-device model stopped."));
    pending.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

type JobBody = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

function runJob(body: JobBody, onProgress?: Progress, transfer: Transferable[] = []): Promise<unknown> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    getWorker().postMessage({ ...body, id } as WorkerRequest, transfer);
  });
}

/** WebGPU when the browser or the Mac app has it, WebAssembly otherwise. */
export async function pickDevice(): Promise<LocalDevice> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (!gpu) return "wasm";
  try {
    return (await gpu.requestAdapter()) ? "webgpu" : "wasm";
  } catch {
    return "wasm";
  }
}

/**
 * Decodes any audio or video file the browser can play into 16 kHz mono samples. The offline
 * audio context mixes down and resamples with proper filtering.
 */
export async function decodeForWhisper(file: Blob): Promise<Float32Array> {
  const ctx = new AudioContext();
  let buf: AudioBuffer;
  try {
    buf = await ctx.decodeAudioData(await file.arrayBuffer());
  } finally {
    void ctx.close();
  }
  const length = Math.max(1, Math.ceil(buf.duration * WHISPER_SAMPLE_RATE));
  const offline = new OfflineAudioContext(1, length, WHISPER_SAMPLE_RATE);
  const src = offline.createBufferSource();
  src.buffer = buf;
  src.connect(offline.destination);
  src.start();
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0).slice();
}

export async function transcribeLocally(
  file: Blob,
  options: { language?: string; model?: LocalModel; onProgress?: Progress } = {}
): Promise<CaptionWord[]> {
  const model = options.model ?? defaultModel("transcribe");
  const device = await pickDevice();
  options.onProgress?.("Reading the audio");
  const audio = await decodeForWhisper(file);
  const result = (await runJob(
    {
      type: "transcribe",
      repo: model.repo,
      dtype: model.dtype[device],
      device,
      audio,
      language: options.language ? whisperLanguage(options.language) : undefined,
    },
    options.onProgress,
    [audio.buffer]
  )) as AsrOutput;
  return wordsFromChunks(result);
}

export async function translateLocally(
  lines: TranslationLine[],
  source: string,
  target: string,
  onProgress?: Progress
): Promise<Record<string, string>> {
  const src = m2mCode(source);
  const tgt = m2mCode(target);
  if (!src || !tgt) throw new Error(`The on-device translator does not know ${src ? target : source}.`);
  const model = defaultModel("translate");
  const device = await pickDevice();
  const out = (await runJob(
    { type: "translate", repo: model.repo, dtype: model.dtype[device], device, lines, source: src, target: tgt },
    onProgress
  )) as TranslationLine[];
  return Object.fromEntries(out.map((l) => [l.id, l.text]));
}

export async function summarizeLocally(transcript: string, language: string, onProgress?: Progress): Promise<unknown> {
  const model = defaultModel("summarize");
  const device = await pickDevice();
  const text = (await runJob(
    {
      type: "summarize",
      repo: model.repo,
      dtype: model.dtype[device],
      device,
      messages: summaryMessages(transcript.slice(0, 24_000), language),
    },
    onProgress
  )) as string;
  return extractJson(text);
}
