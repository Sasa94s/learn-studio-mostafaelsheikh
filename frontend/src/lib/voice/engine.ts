/**
 * The studio's side of the voice engine: a speech server running on this computer, on a fixed
 * loopback address, with an OpenAI-style API. Script text goes in and WAV audio comes out; nothing
 * leaves the machine. The page calls it directly; the Mac app's own pages (app://studio) go
 * through the app's main process, which only reaches this one address.
 */
import { getDesktopBridge } from "@/lib/desktop";
import { withLightEndings, withPauses, type Speaking } from "./speaking";

export const VOICE_ENGINE_URL = "http://127.0.0.1:8178";
/** Model names in the engine's config: the voice that reads the script, the word timer, and the writer of what is said. */
export const NARRATOR_MODEL = "narrator";
export const ALIGNER_MODEL = "aligner";
export const LISTENER_MODEL = "listener";
/** Egyptian Arabic, as the speech model names it. */
export const NARRATION_LANGUAGE = "arz";
/** Fixed, so the same line in the same voice gives the same take. */
export const NARRATION_SEED = 1234;

export interface EngineRequest {
  method: "GET" | "POST";
  path: string;
  json?: unknown;
  /** Multipart form: text fields and one WAV named `file`. */
  form?: { fields: Record<string, string>; file: ArrayBuffer };
}

export interface EngineResponse {
  status: number;
  body: ArrayBuffer;
}

export type EngineTransport = (request: EngineRequest, signal?: AbortSignal) => Promise<EngineResponse>;

export interface TimedWord {
  text: string;
  startMs: number;
  endMs: number;
}

export type EngineStatus = { state: "off" } | { state: "no-voice" } | { state: "ready"; voices: string[]; canAlign: boolean; canListen: boolean };

export class VoiceEngineOffError extends Error {
  constructor() {
    super("The voice engine is not running on this computer.");
    this.name = "VoiceEngineOffError";
  }
}

const fetchTransport: EngineTransport = async (req, signal) => {
  let body: BodyInit | undefined;
  const headers: Record<string, string> = {};
  if (req.form) {
    const form = new FormData();
    for (const [k, v] of Object.entries(req.form.fields)) form.append(k, v);
    form.append("file", new Blob([req.form.file], { type: "audio/wav" }), "narration.wav");
    body = form;
  } else if (req.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(req.json);
  }
  let res: Response;
  try {
    res = await fetch(VOICE_ENGINE_URL + req.path, { method: req.method, headers, body, signal });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new VoiceEngineOffError();
  }
  return { status: res.status, body: await res.arrayBuffer() };
};

/** The Mac app's bridge when it has one (its pages may not call the engine), else fetch. */
export const defaultTransport: EngineTransport = async (req, signal) => {
  const bridge = getDesktopBridge()?.voice;
  if (!bridge) return fetchTransport(req, signal);
  const res = await bridge.request(req);
  signal?.throwIfAborted();
  if (!res) throw new VoiceEngineOffError();
  return res;
};

const text = (b: ArrayBuffer) => new TextDecoder().decode(b);

function parse(b: ArrayBuffer): Record<string, unknown> {
  try {
    const v = JSON.parse(text(b));
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function failure(what: string, res: EngineResponse): Error {
  const err = parse(res.body).error;
  const detail = typeof err === "string" ? err : err && typeof err === "object" ? (err as { message?: unknown }).message : null;
  return new Error(`${what} (${res.status})${typeof detail === "string" && detail ? `: ${detail.slice(0, 300)}` : ""}`);
}

const BUSY_RETRY_MS = 1000;
/** Another window's whole lesson fits in this; after it the refusal is passed on. */
const BUSY_LIMIT_MS = 120_000;

/** True when the engine refused only because another request holds the one model it keeps in memory. */
const isBusy = (res: EngineResponse) => res.status === 503 && (parse(res.body).error as { type?: unknown } | undefined)?.type === "server_busy";

/**
 * Sends work to the engine, and sends it again while the engine is busy. The engine holds one model at
 * a time and refuses at once to change it while another window's request is using it, for example when
 * the Mac app reads a line as this page asks for word times.
 */
async function ask(transport: EngineTransport, request: EngineRequest, signal?: AbortSignal): Promise<EngineResponse> {
  const until = Date.now() + BUSY_LIMIT_MS;
  for (;;) {
    const res = await transport(request, signal);
    if (!isBusy(res) || Date.now() >= until) return res;
    await new Promise((done) => setTimeout(done, BUSY_RETRY_MS));
    signal?.throwIfAborted();
  }
}

/** Asks the Mac app to start the engine. False where it cannot: in a browser, or when it is not installed. */
export async function startEngine(): Promise<boolean> {
  return (await getDesktopBridge()?.voice?.start?.().catch(() => false)) ?? false;
}

export async function engineStatus(transport: EngineTransport = defaultTransport, signal?: AbortSignal): Promise<EngineStatus> {
  let models: EngineResponse;
  try {
    models = await transport({ method: "GET", path: "/v1/models" }, signal);
  } catch (err) {
    if (err instanceof VoiceEngineOffError) return { state: "off" };
    throw err;
  }
  if (models.status !== 200) throw failure("The voice engine did not list its models", models);
  const data = parse(models.body).data;
  const ids = Array.isArray(data) ? data.map((m) => (m as { id?: unknown })?.id) : [];
  if (!ids.includes(NARRATOR_MODEL)) return { state: "no-voice" };
  const res = await transport({ method: "GET", path: `/v1/audio/voices?model=${NARRATOR_MODEL}` }, signal);
  const list = res.status === 200 ? parse(res.body).voices : [];
  return {
    state: "ready",
    voices: Array.isArray(list) ? list.filter((v): v is string => typeof v === "string") : [],
    canAlign: ids.includes(ALIGNER_MODEL),
    canListen: ids.includes(LISTENER_MODEL),
  };
}

/**
 * The narrator's voice until the owner picks another: VoiceTut's speaker "Mostafa" (a stock speaker who
 * shares the name). Mostafa ElSheikh chose it by ear, so it changes only when they choose again, and no
 * other voice stands in when it is missing (docs/Voice-Engine.md#the-default-voice).
 */
export const DEFAULT_VOICE = "VoiceTut-Mostafa";

/** A recording to imitate, sent with each line: the engine keeps nothing. */
export interface VoiceReference {
  wavBase64: string;
  /** Exactly what is said in it. */
  text: string;
}

export interface SpeakOptions {
  /** A voice installed in the engine; null takes the engine's default. Not used with a reference. */
  voice: string | null;
  reference?: VoiceReference | null;
  speaking?: Speaking;
}

const isWav = (b: ArrayBuffer) => b.byteLength > 44 && text(b.slice(0, 4)) === "RIFF" && text(b.slice(8, 12)) === "WAVE";

export async function speak(input: string, { voice, reference, speaking }: SpeakOptions, transport: EngineTransport = defaultTransport, signal?: AbortSignal): Promise<ArrayBuffer> {
  const who = reference ? { voice_ref: { type: "base64", data: reference.wavBase64 }, reference_text: reference.text } : voice ? { voice } : {};
  const json = { model: NARRATOR_MODEL, input, language: NARRATION_LANGUAGE, seed: NARRATION_SEED, ...who, ...(speaking && speaking.pace !== 1 ? { speed: speaking.pace } : {}) };
  const res = await ask(transport, { method: "POST", path: "/v1/audio/speech", json }, signal);
  if (res.status !== 200) throw failure("The voice engine could not say this line", res);
  if (!isWav(res.body)) throw new Error("The voice engine answered with something that is not a WAV file.");
  return withPauses(withLightEndings(res.body), speaking?.pauses ?? 1);
}

/** When each spoken word starts and ends in the WAV. */
export async function alignWords(wav: ArrayBuffer, input: string, transport: EngineTransport = defaultTransport, signal?: AbortSignal): Promise<TimedWord[]> {
  const res = await ask(
    transport,
    { method: "POST", path: "/v1/audio/alignments", form: { fields: { model: ALIGNER_MODEL, text: input, language: "ar" }, file: wav } },
    signal
  );
  if (res.status !== 200) throw failure("The voice engine could not time the words", res);
  const words = parse(res.body).words;
  if (!Array.isArray(words)) return [];
  return words.flatMap((raw) => {
    const w = (raw ?? {}) as Record<string, unknown>;
    const start = Number(w.start);
    const end = Number(w.end);
    if (typeof w.word !== "string" || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start) return [];
    return [{ text: w.word, startMs: Math.round(start * 1000), endMs: Math.round(end * 1000) }];
  });
}

/** What is said in the WAV, in Egyptian Arabic with English words. */
export async function writeWords(wav: ArrayBuffer, transport: EngineTransport = defaultTransport, signal?: AbortSignal): Promise<string> {
  const res = await ask(transport, { method: "POST", path: "/v1/audio/transcriptions", form: { fields: { model: LISTENER_MODEL, language: "ar" }, file: wav } }, signal);
  if (res.status !== 200) throw failure("The voice engine could not write the words", res);
  const said = parse(res.body).text;
  return typeof said === "string" ? said.trim() : "";
}

let users = 0;

/** Says that a batch is using the engine. Call the answer when it is done. */
export function holdEngine(): () => void {
  users++;
  let held = true;
  return () => {
    if (held) users--;
    held = false;
  };
}

/** Gives the models' memory back once no batch uses them; a failure here does not matter to the user's work. */
export async function releaseEngine(transport: EngineTransport = defaultTransport): Promise<void> {
  if (users) return;
  await transport({ method: "POST", path: "/v1/tasks/unload_all_models", json: {} }).catch(() => undefined);
}
