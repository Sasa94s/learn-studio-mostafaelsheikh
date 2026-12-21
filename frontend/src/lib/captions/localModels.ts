/**
 * The AI models the captions panel runs **on this device**, with no network: Whisper for
 * transcription with word timings, M2M-100 for caption translation and a small instruct
 * model for the title, description and chapters. They run in a Web Worker with
 * Transformers.js (ONNX Runtime, WebGPU when the device has it, WebAssembly otherwise).
 *
 * The model files live in `frontend/public/models/` (not in git); `npm run models:fetch`
 * downloads them once. After that, nothing leaves the machine.
 */
import type { CaptionWord } from "@/types/captions";
import catalog from "./localModels.json";

export type LocalDevice = "webgpu" | "wasm";
export type LocalTask = "transcribe" | "translate" | "summarize";

/** A dtype per ONNX file, as Transformers.js takes it. */
export type ModelDtype = Record<string, string>;

export interface LocalModel {
  task: LocalTask;
  /** The Hugging Face repo id; also the folder under `public/models/`. */
  repo: string;
  label: string;
  /** Rough download size of the files for both devices. */
  sizeLabel: string;
  dtype: Record<LocalDevice, ModelDtype>;
  licence: string;
  /** Not fetched unless asked for (`npm run models:fetch -- --all`). */
  optional?: boolean;
}

/** The catalog is JSON so the fetch script reads the same list. */
export const LOCAL_MODELS = catalog.models as unknown as LocalModel[];

/** Transformers.js file suffix for each dtype. */
export const DTYPE_SUFFIX: Record<string, string> = catalog.suffix;

export function defaultModel(task: LocalTask): LocalModel {
  return LOCAL_MODELS.find((m) => m.task === task)!;
}

/** The ONNX file names a model needs on a device, such as `onnx/encoder_model_fp16.onnx`. */
export function onnxFiles(model: LocalModel, device: LocalDevice): string[] {
  return Object.entries(model.dtype[device]).map(([name, d]) => `onnx/${name}${DTYPE_SUFFIX[d] ?? ""}.onnx`);
}

/** Whisper language names (Transformers.js takes the English name) for our BCP 47 tags. */
const WHISPER_LANGUAGES: Record<string, string> = {
  ar: "arabic",
  en: "english",
  fr: "french",
  de: "german",
  es: "spanish",
  tr: "turkish",
  ur: "urdu",
};

export function whisperLanguage(tag: string): string | undefined {
  return WHISPER_LANGUAGES[tag.split("-")[0].toLowerCase()];
}

/** M2M-100 language codes for the translation targets the panel offers. */
const M2M_CODES = new Set(["ar", "en", "fr", "de", "es", "tr", "ur"]);

export function m2mCode(tag: string): string | undefined {
  const base = tag.split("-")[0].toLowerCase();
  return M2M_CODES.has(base) ? base : undefined;
}

/** The part of a Transformers.js speech-recognition answer with `return_timestamps: "word"`. */
export interface AsrOutput {
  text?: string;
  chunks?: { text?: string; timestamp?: [number | null, number | null] }[];
}

/**
 * Turns Whisper's word chunks into caption words. A missing end (the last word of a piece)
 * takes the next word's start, or a quarter second.
 */
export function wordsFromChunks(output: AsrOutput, offsetSec = 0, idPrefix = "w"): CaptionWord[] {
  const chunks = (output.chunks ?? []).filter((c) => typeof c.text === "string" && c.text.trim() && c.timestamp);
  const out: CaptionWord[] = [];
  chunks.forEach((c, i) => {
    const [rawStart, rawEnd] = c.timestamp!;
    const start = typeof rawStart === "number" && Number.isFinite(rawStart) ? rawStart : out[out.length - 1]?.endSec ?? 0;
    const nextStart = chunks[i + 1]?.timestamp?.[0];
    const end =
      typeof rawEnd === "number" && Number.isFinite(rawEnd)
        ? rawEnd
        : typeof nextStart === "number"
          ? nextStart
          : start + 0.25;
    out.push({
      id: `${idPrefix}-${out.length + 1}`,
      text: c.text!.trim(),
      startSec: round(start + offsetSec),
      endSec: round(Math.max(end, start) + offsetSec),
    });
  });
  return out;
}

function round(sec: number): number {
  return Math.round(sec * 1000) / 1000;
}

/** Sends the prompt that asks the local model for a title, description and chapters. */
export function summaryMessages(transcript: string, language: string): { role: "system" | "user"; content: string }[] {
  return [
    {
      role: "system",
      content:
        "You write the title, a two-sentence description and chapters for a lesson video from its " +
        "transcript. Each transcript line starts with [seconds]. Chapters start at a line's seconds, " +
        `the first at 0, at most 12. Write in the transcript's language (${language}); keep English ` +
        'technical terms as they are. Answer only with JSON: {"title": "...", "description": "...", ' +
        '"chapters": [{"startSec": 0, "title": "..."}]}',
    },
    { role: "user", content: transcript },
  ];
}

/** Pulls the first JSON object out of a model's answer, which may wrap it in prose or a code fence. */
export function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Whisper reads 16 kHz mono. */
export const WHISPER_SAMPLE_RATE = 16000;
