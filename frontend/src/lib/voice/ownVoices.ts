/**
 * The owner's own voices for the narrator, made from short recordings. The engine imitates one clip
 * at a time, manner included, so a voice holds one or more speaking styles, each with its own clip
 * and exactly what is said in it. The clips stay in this device's media store and the list below in
 * this browser (or Mac app); neither is uploaded or put in the repository.
 *
 * Only the owner's own voice is accepted (`forbidUnauthorizedVoiceClone`), so every clip keeps the
 * time the owner confirmed that, and a record without it is dropped.
 */
import { bytesToBase64, encodeWav, resample, toMono } from "@/lib/audio/voicePreview";
import { getMediaStore } from "@/lib/media/localStore";
import type { VoiceModelKind } from "@/types/persona";
import type { VoiceReference } from "./engine";
import { NATURAL, parseSpeaking, sameSpeaking, type Speaking } from "./speaking";

export interface VoiceStyle {
  /** `style:` and a random part: this clip. A new clip is a new style, so its lines are made again. */
  id: string;
  /** What lessons remember, such as "Explaining"; unique in its voice, whatever the letter case. */
  name: string;
  /** Exactly what is said in the clip. */
  text: string;
  mediaId: string;
  sha256: string;
  durationMs: number;
  consent: { ownVoice: true; confirmedAt: string };
  /** Its own pace and pauses, for a style made from the settings with another style's clip. */
  speaking?: Speaking;
  /** Missing means speaking. A singing style is used with singing voices only. */
  kind?: VoiceModelKind;
}

export const styleKind = (style: Pick<VoiceStyle, "kind"> | null | undefined): VoiceModelKind => style?.kind ?? "speaking";

export interface OwnVoice {
  /** `own:` and a random part. It is also what a narration clip keeps as its voice. */
  id: string;
  name: string;
  /** At least one. The first is used when a lesson asks for a style this voice does not have. */
  styles: VoiceStyle[];
}

/** Whether a narration clip's or a saved choice's voice is one of the owner's, and not the engine's. */
export const isOwnVoice = (id: string): boolean => id.startsWith("own:");

/** Offered while naming a style; any other name is fine. */
export const STYLE_IDEAS = ["Explaining", "Storytelling", "Excited", "Serious", "Curious", "Summing up"];

export const OWN_VOICES_KEY = "learn-studio.own-voices.v1";
/** What the speech model works at. */
export const REFERENCE_SAMPLE_RATE = 24000;
/** Shorter gives the voice too little to follow; longer slows every line down. */
export const MIN_REFERENCE_SEC = 3;
export const MAX_REFERENCE_SEC = 15;
const MAX_NAME = 40;
const MAX_TEXT = 600;

const oneLine = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function parseStyle(raw: unknown): VoiceStyle | null {
  const v = (raw ?? {}) as Record<string, unknown>;
  const consent = (v.consent ?? {}) as Record<string, unknown>;
  const name = oneLine(v.name, MAX_NAME);
  const text = oneLine(v.text, MAX_TEXT);
  if (typeof v.id !== "string" || !/^style:[a-z0-9-]{1,64}$/.test(v.id) || !name || !text) return null;
  if (typeof v.mediaId !== "string" || typeof v.sha256 !== "string" || !Number.isFinite(v.durationMs)) return null;
  if (consent.ownVoice !== true || typeof consent.confirmedAt !== "string" || !consent.confirmedAt) return null;
  const speaking = parseSpeaking(v.speaking);
  return {
    id: v.id,
    name,
    text,
    mediaId: v.mediaId,
    sha256: v.sha256,
    durationMs: v.durationMs as number,
    consent: { ownVoice: true, confirmedAt: consent.confirmedAt },
    ...(sameSpeaking(speaking, NATURAL) ? {} : { speaking }),
    ...(v.kind === "singing" ? { kind: v.kind } : {}),
  };
}

export function parseOwnVoices(raw: unknown): OwnVoice[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x): OwnVoice[] => {
    const v = (x ?? {}) as Record<string, unknown>;
    const name = oneLine(v.name, MAX_NAME);
    if (typeof v.id !== "string" || !/^own:[a-z0-9-]{1,64}$/.test(v.id) || !name) return [];
    // The first version kept one clip on the voice itself.
    const list = Array.isArray(v.styles) ? v.styles : [{ ...v, id: `style:${v.id.slice(4)}`, name: STYLE_IDEAS[0] }];
    const styles: VoiceStyle[] = [];
    for (const s of list.map(parseStyle)) if (s && !styles.some((o) => o.id === s.id || sameName(o.name, s.name))) styles.push(s);
    return styles.length ? [{ id: v.id, name, styles }] : [];
  });
}

/** The voice's style with this name, else its first. */
export const styleNamed = (voice: OwnVoice, name: string | null | undefined): VoiceStyle => voice.styles.find((s) => sameName(s.name, name ?? "")) ?? voice.styles[0];

export function loadOwnVoices(): OwnVoice[] {
  try {
    return parseOwnVoices(JSON.parse(localStorage.getItem(OWN_VOICES_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveOwnVoices(voices: OwnVoice[]): void {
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

export interface NewVoiceStyle {
  /** The style's name. */
  style: string;
  text: string;
  /** The owner ticked that this is their own voice. */
  ownVoice: boolean;
  file: File;
  kind?: VoiceModelKind;
}

async function makeStyle(input: NewVoiceStyle, decode: typeof decodeClip): Promise<VoiceStyle> {
  const name = oneLine(input.style, MAX_NAME);
  const text = oneLine(input.text, MAX_TEXT);
  if (!input.ownVoice) throw new Error("Confirm that this is your own voice.");
  if (!name) throw new Error("Give the way of speaking a name.");
  if (!text) throw new Error("Write exactly what is said in the clip.");
  const { channels, sampleRate } = await decode(input.file);
  const { wav, durationMs } = referenceWav(channels, sampleRate);
  const rec = await getMediaStore().putMedia(new Blob([new Uint8Array(wav)], { type: "audio/wav" }), { name: `${name}.wav`, source: "upload", durationMs });
  return {
    id: `style:${crypto.randomUUID()}`,
    name,
    text,
    mediaId: rec.id,
    sha256: rec.sha256,
    durationMs,
    consent: { ownVoice: true, confirmedAt: new Date().toISOString() },
    ...(input.kind === "singing" ? { kind: input.kind } : {}),
  };
}

/** Adds a voice with its first speaking style. */
export async function addOwnVoice(input: NewVoiceStyle & { name: string }, decode = decodeClip): Promise<OwnVoice> {
  const name = oneLine(input.name, MAX_NAME);
  if (!name) throw new Error("Give the voice a name.");
  const voice: OwnVoice = { id: `own:${crypto.randomUUID()}`, name, styles: [await makeStyle(input, decode)] };
  saveOwnVoices([...loadOwnVoices(), voice]);
  return voice;
}

/** The voice, when a style with this name can be added to it. */
function voiceFor(voiceId: string, styleName: string): OwnVoice {
  const voice = loadOwnVoices().find((v) => v.id === voiceId);
  if (!voice) throw new Error("This voice is no longer on this device.");
  if (voice.styles.some((s) => sameName(s.name, oneLine(styleName, MAX_NAME)))) throw new Error("This voice already has a style with that name.");
  return voice;
}

function withStyle(voice: OwnVoice, style: VoiceStyle): OwnVoice {
  const next = { ...voice, styles: [...voice.styles, style] };
  saveOwnVoices(loadOwnVoices().map((v) => (v.id === voice.id ? next : v)));
  return next;
}

/** Adds another way of speaking to a voice, from another clip. */
export async function addVoiceStyle(voiceId: string, input: NewVoiceStyle, decode = decodeClip): Promise<OwnVoice> {
  voiceFor(voiceId, input.style);
  const style = await makeStyle(input, decode);
  // Read again: the list may have changed while the clip was read.
  return withStyle(voiceFor(voiceId, input.style), style);
}

/** Adds a way of speaking made from the settings: a clip the voice already has, with its own pace and pauses. */
export function addTunedStyle(voiceId: string, baseId: string, input: { style: string; speaking: Speaking }): OwnVoice {
  const name = oneLine(input.style, MAX_NAME);
  if (!name) throw new Error("Give the way of speaking a name.");
  const voice = voiceFor(voiceId, name);
  const base = voice.styles.find((s) => s.id === baseId);
  if (!base) throw new Error("The recording for this way of speaking is no longer on this device.");
  return withStyle(voice, { ...base, id: `style:${crypto.randomUUID()}`, name, speaking: parseSpeaking(input.speaking) });
}

/** Saves the list and deletes the clips nothing in it uses any more. */
async function keepOnly(before: OwnVoice[], after: OwnVoice[]): Promise<void> {
  saveOwnVoices(after);
  const used = new Set(after.flatMap((v) => v.styles.map((s) => s.mediaId)));
  const gone = new Set(before.flatMap((v) => v.styles.map((s) => s.mediaId)).filter((id) => !used.has(id)));
  for (const id of gone) await getMediaStore().deleteMedia(id);
}

/** Removes a style and its clip. A voice's last style stays: remove the voice instead. */
export async function removeVoiceStyle(voiceId: string, styleId: string): Promise<void> {
  const all = loadOwnVoices();
  await keepOnly(all, all.map((v) => (v.id === voiceId && v.styles.length > 1 ? { ...v, styles: v.styles.filter((s) => s.id !== styleId) } : v)));
}

/** Removes the voice with all its clips. */
export async function removeOwnVoice(id: string): Promise<void> {
  const all = loadOwnVoices();
  await keepOnly(all, all.filter((v) => v.id !== id));
}

/** What the engine needs to speak in this voice and style. */
export async function voiceReference(voice: OwnVoice, styleId: string): Promise<VoiceReference> {
  const style = voice.styles.find((s) => s.id === styleId) ?? voice.styles[0];
  const got = await getMediaStore().getMedia(style.mediaId);
  if (!got) throw new Error(`The recording of "${voice.name}, ${style.name}" is not on this device. Remove it and add it again.`);
  return { wavBase64: bytesToBase64(new Uint8Array(await got.blob.arrayBuffer())), text: style.text };
}
