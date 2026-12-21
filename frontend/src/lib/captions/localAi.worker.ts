/// <reference lib="webworker" />
/**
 * Runs the captions models on this device, off the main thread. Models and the ONNX Runtime
 * files load only from this app's own `/models/` folder: remote downloads are off, so nothing
 * leaves the machine.
 */
import { env, pipeline } from "@huggingface/transformers";
import type { LocalDevice, ModelDtype } from "./localModels";

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = "/models/";
env.useBrowserCache = false;
if (env.backends.onnx.wasm) env.backends.onnx.wasm.wasmPaths = "/models/ort/";

export type WorkerRequest =
  | { id: number; type: "transcribe"; repo: string; dtype: ModelDtype; device: LocalDevice; audio: Float32Array; language?: string }
  | { id: number; type: "translate"; repo: string; dtype: ModelDtype; device: LocalDevice; lines: { id: string; text: string }[]; source: string; target: string }
  | { id: number; type: "summarize"; repo: string; dtype: ModelDtype; device: LocalDevice; messages: { role: string; content: string }[] };

export type WorkerResponse =
  | { id: number; type: "progress"; message: string; fraction?: number }
  | { id: number; type: "done"; result: unknown }
  | { id: number; type: "error"; message: string };

type AnyPipeline = (input: unknown, options?: Record<string, unknown>) => Promise<unknown>;
const loaded = new Map<string, Promise<AnyPipeline>>();

function load(task: string, repo: string, dtype: ModelDtype, device: LocalDevice, id: number): Promise<AnyPipeline> {
  const key = `${task}|${repo}|${device}`;
  let p = loaded.get(key);
  if (!p) {
    p = (pipeline as unknown as (t: string, m: string, o: Record<string, unknown>) => Promise<AnyPipeline>)(task, repo, {
      device,
      dtype,
      progress_callback: (info: { status?: string; file?: string; progress?: number }) => {
        if (info.status === "progress" && typeof info.progress === "number") {
          post({ id, type: "progress", message: `Loading ${info.file ?? "model"}`, fraction: info.progress / 100 });
        }
      },
    });
    p.catch(() => loaded.delete(key));
    loaded.set(key, p);
  }
  return p;
}

function post(msg: WorkerResponse) {
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg);
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    if (req.type === "transcribe") {
      const asr = await load("automatic-speech-recognition", req.repo, req.dtype, req.device, req.id);
      post({ id: req.id, type: "progress", message: "Transcribing" });
      const result = await asr(req.audio, {
        return_timestamps: "word",
        chunk_length_s: 30,
        stride_length_s: 5,
        task: "transcribe",
        ...(req.language ? { language: req.language } : {}),
      });
      post({ id: req.id, type: "done", result });
    } else if (req.type === "translate") {
      const tr = await load("translation", req.repo, req.dtype, req.device, req.id);
      const out: { id: string; text: string }[] = [];
      for (let i = 0; i < req.lines.length; i++) {
        const line = req.lines[i];
        const r = line.text.trim()
          ? ((await tr(line.text, { src_lang: req.source, tgt_lang: req.target, max_new_tokens: 256 })) as { translation_text?: string }[])
          : [];
        out.push({ id: line.id, text: r[0]?.translation_text ?? "" });
        post({ id: req.id, type: "progress", message: `Translating ${i + 1} of ${req.lines.length}`, fraction: (i + 1) / req.lines.length });
      }
      post({ id: req.id, type: "done", result: out });
    } else {
      const gen = await load("text-generation", req.repo, req.dtype, req.device, req.id);
      post({ id: req.id, type: "progress", message: "Writing the title and chapters" });
      const r = (await gen(req.messages, { max_new_tokens: 900, do_sample: false })) as {
        generated_text?: { role: string; content: string }[] | string;
      }[];
      const g = r[0]?.generated_text;
      const text = Array.isArray(g) ? (g[g.length - 1]?.content ?? "") : (g ?? "");
      post({ id: req.id, type: "done", result: text });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    post({
      id: req.id,
      type: "error",
      message: /local|not found|404|Could not locate/i.test(message)
        ? `The model files are not on this device yet. Run "npm run models:fetch" in frontend/ once. (${message})`
        : message,
    });
  }
};
