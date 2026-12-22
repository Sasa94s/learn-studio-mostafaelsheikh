/**
 * The owner's own voice for the narrator, from a short recording: the engine imitates one clip and
 * needs to know what is said in it. The clip stays in this device's media store and the list below
 * in this browser (or Mac app); neither is uploaded or put in the repository.
 *
 * Only the owner's own voice is accepted (`forbidUnauthorizedVoiceClone`), so each voice keeps the
 * time the owner confirmed that, and a record without it is dropped.
 */
import { bytesToBase64, encodeWav, resample, toMono } from "@/lib/audio/voicePreview";
import { getMediaStore } from "@/lib/media/localStore";
import type { VoiceReference } from "./engine";

export interface OwnVoice {
  /** `own:` and a random part. It is also what a narration clip keeps as its voice. */
  id: string;
  name: string;
  /** Exactly what is said in the clip. */
  text: string;
  mediaId: string;
  sha256: string;
  durationMs: number;
  consent: { ownVoice: true; confirmedAt: string };
}

export const OWN_VOICES_KEY = "learn-studio.own-voices.v1";
/** What the speech model works at. */
export const REFERENCE_SAMPLE_RATE = 24000;
/** Shorter gives the voice too little to follow; longer slows every line down. */
export const MIN_REFERENCE_SEC = 3;
export const MAX_REFERENCE_SEC = 15;
const MAX_NAME = 40;
const MAX_TEXT = 600;

const oneLine = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

export function parseOwnVoices(raw: unknown): OwnVoice[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x): OwnVoice[] => {
    const v = (x ?? {}) as Record<string, unknown>;
    const consent = (v.consent ?? {}) as Record<string, unknown>;
    const name = oneLine(v.name, MAX_NAME);
    const text = oneLine(v.text, MAX_TEXT);
    if (typeof v.id !== "string" || !/^own:[a-z0-9-]{1,64}$/.test(v.id) || !name || !text) return [];
    if (typeof v.mediaId !== "string" || typeof v.sha256 !== "string" || !Number.isFinite(v.durationMs)) return [];
    if (consent.ownVoice !== true || typeof consent.confirmedAt !== "string" || !consent.confirmedAt) return [];
    return [{ id: v.id, name, text, mediaId: v.mediaId, sha256: v.sha256, durationMs: v.durationMs as number, consent: { ownVoice: true, confirmedAt: consent.confirmedAt } }];
  });
}

export function loadOwnVoices(): OwnVoice[] {
  try {
    return parseOwnVoices(JSON.parse(localStorage.getItem(OWN_VOICES_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

function saveOwnVoices(voices: OwnVoice[]): void {
  localStorage.setItem(OWN_VOICES_KEY, JSON.stringify(voices));
}

/** The clip as the engine takes it: mono, 16-bit, 24 kHz. Throws when its length does not suit. */
export function referenceWav(channels: Float32Array[], sampleRate: number): { wav: Uint8Array; durationMs: number } {
  const seconds = (channels[0]?.length ?? 0) / sampleRate;
  if (seconds < MIN_REFERENCE_SEC || seconds > MAX_REFERENCE_SEC)
    throw new Error(`Pick a clip of ${MIN_REFERENCE_SEC} to ${MAX_REFERENCE_SEC} seconds. This one is ${seconds.toFixed(1)}.`);
  const mono = toMono(channels);
  const samples = sampleRate === REFERENCE_SAMPLE_RATE ? mono : resample(mono, sampleRate / REFERENCE_SAMPLE_RATE);
  if (!samples.some((s) => Math.abs(s) > 0.01)) throw new Error("This clip is silent.");
  return { wav: encodeWav(samples, REFERENCE_SAMPLE_RATE), durationMs: Math.round(seconds * 1000) };
}

async function decodeClip(file: File): Promise<{ channels: Float32Array[]; sampleRate: number }> {
  if (file.size > 50 * 1024 * 1024) throw new Error("Pick a clip under 50 MB.");
  // Decoding at the engine's rate lets the browser do the resampling, with its own filter.
  const ctx = new OfflineAudioContext(1, 1, REFERENCE_SAMPLE_RATE);
  try {
    const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
    return { channels: Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)), sampleRate: buffer.sampleRate };
  } catch {
    throw new Error("The browser could not read this audio file. Try WAV or MP3.");
  }
}

export interface NewOwnVoice {
  name: string;
  text: string;
  /** The owner ticked that this is their own voice. */
  ownVoice: boolean;
  file: File;
}

export async function addOwnVoice(input: NewOwnVoice, decode = decodeClip): Promise<OwnVoice> {
  const name = oneLine(input.name, MAX_NAME);
  const text = oneLine(input.text, MAX_TEXT);
  if (!input.ownVoice) throw new Error("Confirm that this is your own voice.");
  if (!name) throw new Error("Give the voice a name.");
  if (!text) throw new Error("Write exactly what is said in the clip.");
  const { channels, sampleRate } = await decode(input.file);
  const { wav, durationMs } = referenceWav(channels, sampleRate);
  const rec = await getMediaStore().putMedia(new Blob([new Uint8Array(wav)], { type: "audio/wav" }), { name: `${name}.wav`, source: "upload", durationMs });
  const voice: OwnVoice = {
    id: `own:${crypto.randomUUID()}`,
    name,
    text,
    mediaId: rec.id,
    sha256: rec.sha256,
    durationMs,
    consent: { ownVoice: true, confirmedAt: new Date().toISOString() },
  };
  saveOwnVoices([...loadOwnVoices(), voice]);
  return voice;
}

/** Removes the voice, and its clip unless another voice uses the same one. */
export async function removeOwnVoice(id: string): Promise<void> {
  const all = loadOwnVoices();
  const gone = all.find((v) => v.id === id);
  if (!gone) return;
  const left = all.filter((v) => v.id !== id);
  saveOwnVoices(left);
  if (!left.some((v) => v.mediaId === gone.mediaId)) await getMediaStore().deleteMedia(gone.mediaId);
}

/** What the engine needs to speak in this voice. */
export async function voiceReference(voice: OwnVoice): Promise<VoiceReference> {
  const got = await getMediaStore().getMedia(voice.mediaId);
  if (!got) throw new Error(`The recording of "${voice.name}" is not on this device. Remove the voice and add it again.`);
  return { wavBase64: bytesToBase64(new Uint8Array(await got.blob.arrayBuffer())), text: voice.text };
}
