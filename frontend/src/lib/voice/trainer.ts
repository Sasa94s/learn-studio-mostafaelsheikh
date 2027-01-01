/**
 * The studio's side of the voice trainer (voice-engine/trainer.mjs): a small server on this computer
 * that trains the owner's voice with Applio and says a finished line again in the trained voice.
 * Recordings go to this one loopback address and nowhere else.
 */
import { decodeWav } from "@/lib/audio/voicePreview";
import { getDesktopBridge } from "@/lib/desktop";
import { getMediaStore } from "@/lib/media/localStore";
import { parseTrainedChoice } from "./lineVoice";
import { measureManner } from "./manner";
import type { VoiceModelKind } from "@/types/persona";
import { trainingMs, type TrainingSet } from "./trainingSet";

export const VOICE_TRAINER_URL = "http://127.0.0.1:8179";
/** Rounds over all the recordings. A copy is kept every ten, and the best one is picked by ear. */
export const TRAINING_LENGTHS = [
  { rounds: 100, label: "First try" },
  { rounds: 200, label: "Full" },
  { rounds: 400, label: "Long" },
] as const;

export interface TrainerRequest {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  json?: unknown;
  /** One WAV as the whole body. */
  wav?: ArrayBuffer;
}
export type TrainerTransport = (request: TrainerRequest, signal?: AbortSignal) => Promise<{ status: number; body: ArrayBuffer }>;

export interface TrainingRun {
  voice: string;
  state: "running" | "done" | "stopped" | "failed";
  stage: "preparing" | "listening" | "learning" | null;
  epoch: number;
  epochs: number;
  secondsPerEpoch: number | null;
  message: string | null;
  /** It ends as soon as the copy being written is whole. */
  stopping: boolean;
}

export interface TrainedModel {
  id: string;
  label: string;
  /** A trainer from before kinds sends none; its voices were all recorded speech. */
  kind?: VoiceModelKind;
  setId: string;
  /** Which recordings it learned from. */
  fingerprint: string;
  minutes: number;
  /** The owner's usual pitch, to bring another voice's line near it. */
  medianHz: number | null;
  /** The rounds at which a copy was kept, in order. */
  epochs: number[];
  canContinue: boolean;
  /** The trainer has all it needs from the recordings. */
  prepared: boolean;
}

/** A voice that is in Applio but was not made in the studio. Listed only; its folder is never changed. */
export interface OtherModel {
  id: string;
  /** null until the owner says what it is for. */
  kind: VoiceModelKind | null;
  epochs: number[];
}

export interface TrainerStatus {
  ready: boolean;
  problem: string | null;
  freeMb: number | null;
  needMb: number;
  run: TrainingRun | null;
  voices: TrainedModel[];
  others?: OtherModel[];
}

/** The trained voices for speech, or for singing. One that nobody has sorted yet is in neither. */
export function modelsFor(status: TrainerStatus | null, kind: VoiceModelKind): Pick<TrainedModel, "id" | "label" | "kind" | "epochs" | "medianHz">[] {
  if (!status) return [];
  return [
    ...status.voices.filter((v) => (v.kind ?? "speaking") === kind),
    ...(status.others ?? []).filter((v) => v.kind === kind).map((v) => ({ id: v.id, label: v.id, kind, epochs: v.epochs, medianHz: null })),
  ];
}

export class VoiceTrainerOffError extends Error {
  constructor() {
    super("The voice trainer is not running on this computer. Start it with voice-engine/start.sh.");
    this.name = "VoiceTrainerOffError";
  }
}

const fetchTransport: TrainerTransport = async (req, signal) => {
  let res: Response;
  try {
    res = await fetch(VOICE_TRAINER_URL + req.path, {
      method: req.method,
      signal,
      ...(req.wav ? { headers: { "Content-Type": "audio/wav" }, body: req.wav } : req.json !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(req.json) } : {}),
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new VoiceTrainerOffError();
  }
  return { status: res.status, body: await res.arrayBuffer() };
};

const defaultTransport: TrainerTransport = async (req, signal) => {
  const bridge = getDesktopBridge()?.voice;
  if (!bridge) return fetchTransport(req, signal);
  // An app from before the trainer has no such call.
  if (!bridge.trainer) throw new Error("Update the Learn Studio app to train a voice.");
  const res = await bridge.trainer(req);
  signal?.throwIfAborted();
  if (!res) throw new VoiceTrainerOffError();
  return res;
};

async function call(req: TrainerRequest, transport: TrainerTransport, signal?: AbortSignal): Promise<ArrayBuffer> {
  const res = await transport(req, signal);
  if (res.status === 200) return res.body;
  let why: unknown;
  try {
    why = JSON.parse(new TextDecoder().decode(res.body)).error;
  } catch {
    /* not the trainer's own answer */
  }
  throw new Error(typeof why === "string" && why ? why : `The voice trainer refused (${res.status}).`);
}
const json = async <T>(req: TrainerRequest, transport: TrainerTransport, signal?: AbortSignal) => JSON.parse(new TextDecoder().decode(await call(req, transport, signal))) as T;
const at = (id: string, rest = "") => `/v1/voices/${encodeURIComponent(id)}${rest}`;

/** What the trainer is doing and has made, or null when it is not running. */
export async function trainerStatus(transport: TrainerTransport = defaultTransport): Promise<TrainerStatus | null> {
  try {
    return await json<TrainerStatus>({ method: "GET", path: "/v1/status" }, transport);
  } catch (err) {
    if (err instanceof VoiceTrainerOffError) return null;
    throw err;
  }
}

/** Tells one collection of clips from another, whatever their order. */
export async function fingerprintOf(set: TrainingSet): Promise<string> {
  const all = set.clips.map((c) => c.sha256).sort().join("\n");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(all));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * How long a training takes, in hours, before the first round has been timed. From the one long
 * training measured on the Mac mini (M4 Pro): 36 minutes of speech took 24 minutes for ten rounds.
 */
export const guessHours = (speechMs: number, rounds: number) => ((speechMs / 60_000) * 4 * rounds) / 3600;

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? null;

function pitchOf(wav: ArrayBuffer): number | null {
  const { pitchHz } = measureManner(decodeWav(new Uint8Array(wav)), "");
  return pitchHz > 1 ? pitchHz : null;
}

/**
 * Hands the recordings to the trainer and starts. Recordings added since the last training make a
 * new voice beside the old one, so a version that was good stays as it is.
 */
export async function startTraining(set: TrainingSet, rounds: number, voices: TrainedModel[], onProgress?: (done: number, total: number) => void, transport: TrainerTransport = defaultTransport, kind: VoiceModelKind = "speaking"): Promise<string> {
  const fingerprint = await fingerprintOf(set);
  const mine = voices.filter((v) => v.setId === set.id);
  const same = mine.find((v) => v.fingerprint === fingerprint);
  if (same && (same.canContinue || (same.prepared && !same.epochs.length))) {
    await call({ method: "POST", path: at(same.id, "/train"), json: { epochs: rounds } }, transport);
    return same.id;
  }
  // What an earlier try with other recordings left behind before it had a voice.
  for (const v of mine) if (v !== same && !v.epochs.length) await call({ method: "DELETE", path: at(v.id) }, transport);
  const slug = set.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "Voice";
  const version = Math.max(0, ...mine.map((v) => Number(/-v(\d+)$/.exec(v.id)?.[1] ?? 0)));
  // The same recordings again: their upload or preparation did not finish.
  const id = same && !same.epochs.length ? same.id : `${slug}-${set.id.slice(4, 8)}-v${version + 1}`;
  const wavs: ArrayBuffer[] = [];
  for (const c of set.clips) {
    const got = await getMediaStore().getMedia(c.mediaId);
    if (!got) throw new Error("Some of these recordings are not on this device.");
    wavs.push(await got.blob.arrayBuffer());
  }
  const hz = median(wavs.filter((_, i) => i % Math.ceil(wavs.length / 12) === 0).flatMap((w) => pitchOf(w) ?? []));
  await call({ method: "POST", path: "/v1/voices", json: { id, label: set.name, setId: set.id, fingerprint, minutes: Math.round(trainingMs(set) / 6000) / 10, medianHz: hz, ownVoice: true, kind } }, transport);
  for (const [i, wav] of wavs.entries()) {
    onProgress?.(i, wavs.length);
    await call({ method: "PUT", path: at(id, `/clips/${String(i + 1).padStart(4, "0")}.wav`), wav }, transport);
  }
  await call({ method: "POST", path: at(id, "/train"), json: { epochs: rounds } }, transport);
  return id;
}

export const continueTraining = (id: string, rounds: number, transport: TrainerTransport = defaultTransport) => call({ method: "POST", path: at(id, "/train"), json: { epochs: rounds } }, transport);
export const stopTraining = (transport: TrainerTransport = defaultTransport) => call({ method: "POST", path: "/v1/stop", json: {} }, transport);
/** Deletes the other versions and what only training needs. The voice cannot be trained further after it. */
export const keepVersion = (id: string, epoch: number, transport: TrainerTransport = defaultTransport) => call({ method: "POST", path: at(id, "/keep"), json: { epoch } }, transport);
/** Tells open lists that a voice changed its kind. */
export const VOICES_SORTED = "learn-studio:voices-sorted";
/** `ownVoice`: the owner's word, needed before a voice the studio did not record may be used. */
export const setVoiceKind = (id: string, kind: VoiceModelKind, ownVoice: boolean, transport: TrainerTransport = defaultTransport) => call({ method: "POST", path: at(id, "/kind"), json: { kind, ownVoice } }, transport);
export const removeTrained = (id: string, transport: TrainerTransport = defaultTransport) => call({ method: "DELETE", path: at(id) }, transport);

// ---- the version the narrator uses

export interface TrainedChoice {
  id: string;
  epoch: number;
  label: string;
  medianHz: number | null;
  /** Missing means speaking. */
  kind?: VoiceModelKind;
}

const TRAINED_KEY = "learn-studio.narration-trained.v1";
/** What a narration clip remembers. */
export const trainedKey = (c: TrainedChoice) => `${c.id}@${c.epoch}`;

export function loadTrainedChoice(): TrainedChoice | null {
  try {
    return parseTrainedChoice(JSON.parse(localStorage.getItem(TRAINED_KEY) ?? "null"));
  } catch {
    return null;
  }
}
export function saveTrainedChoice(choice: TrainedChoice | null): void {
  if (choice) localStorage.setItem(TRAINED_KEY, JSON.stringify(choice));
  else localStorage.removeItem(TRAINED_KEY);
}

/** Semitones to the owner's pitch. Voices already near it stay: a line's own melody moves that much. */
export function pitchShift(fromHz: number | null, toHz: number | null): number {
  if (!fromHz || !toHz) return 0;
  const steps = 12 * Math.log2(toHz / fromHz);
  return Math.abs(steps) < 4 ? 0 : Math.round(Math.max(-24, Math.min(24, steps)));
}

/**
 * How a version was made when Mostafa heard it and called it good, so the studio's lines sound like those:
 * semitones above the narrator, and how much of the index (the recordings' own colour) is used.
 */
const HEARD_AS: Record<string, { pitch: number; index: number }> = {
  "MostafaV2@150": { pitch: 4, index: 0 },
  "MostafaV2@200": { pitch: 0, index: 0.4 },
};
/** Of the versions he heard, the one he called better (2027-01-01). It is offered first, never chosen for him. */
const PREFERRED = "MostafaV2@150";

/** Every version of the trained voices of one kind: the preferred one, the others he called good, then the newest first. */
export function versionsFor(trainer: TrainerStatus | null, kind: VoiceModelKind): TrainedChoice[] {
  const all = modelsFor(trainer, kind).flatMap((m) => m.epochs.map((epoch): TrainedChoice => ({ id: m.id, epoch, label: m.label, medianHz: m.medianHz, kind })).reverse());
  const rank = (v: TrainedChoice) => (trainedKey(v) === PREFERRED ? 0 : HEARD_AS[trainedKey(v)] ? 1 : 2);
  return all.sort((a, b) => rank(a) - rank(b));
}

/** A version as the lists show it. */
export const versionName = (v: TrainedChoice) => `${v.label}, ${v.epoch} rounds${trainedKey(v) === PREFERRED ? " (preferred)" : ""}`;

/**
 * Says finished lines again in the trained voice: words, pace and tone stay the line's own.
 * `ownPitch`: the lines already imitate the owner, so their pitch is right. For another voice the
 * first line sets the shift for all, so it does not jump between lines.
 */
export function trainedFinish(choice: TrainedChoice, ownPitch: boolean, transport: TrainerTransport = defaultTransport): (wav: ArrayBuffer, signal?: AbortSignal) => Promise<ArrayBuffer> {
  const heard = HEARD_AS[trainedKey(choice)];
  let shift: number | null = ownPitch ? 0 : (heard?.pitch ?? null);
  return (wav, signal) => {
    shift ??= pitchShift(pitchOf(wav), choice.medianHz);
    return call({ method: "POST", path: at(choice.id, `/speak?epoch=${choice.epoch}&pitch=${shift}${heard ? `&index=${heard.index}` : ""}${choice.kind === "singing" ? "&kind=singing" : ""}`), wav }, transport, signal);
  };
}
