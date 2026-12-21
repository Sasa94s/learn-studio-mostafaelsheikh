/**
 * Audio files on this device. An imported file is hashed (SHA-256), kept in the browser's
 * private file storage (OPFS, also inside the Mac app) and decoded once per session. Nothing
 * is uploaded: the timeline only stores the file's id, hash and length.
 *
 * When OPFS is not available the file stays in memory for this session only, and the editor
 * says so; re-importing the same file later relinks it by its hash.
 */
import type { LocalMediaRef } from "@/types/timeline";
import type { DecodedMedia } from "./render";

const DIR = "learn-studio-audio";
const decoded = new Map<string, DecodedMedia>();
const memoryFiles = new Map<string, Uint8Array>();

export const ACCEPTED_AUDIO = "audio/*,.wav,.mp3,.m4a,.aac,.ogg,.oga,.flac,.webm";

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The local id for a file: stable for the same bytes, so a re-import relinks. */
export const mediaIdFor = (sha: string) => `aud_${sha.slice(0, 20)}`;

async function opfsDir(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.getDirectory) return null;
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(DIR, { create: true });
  } catch {
    return null;
  }
}

async function writeLocal(mediaId: string, bytes: Uint8Array): Promise<boolean> {
  const dir = await opfsDir();
  if (!dir) {
    memoryFiles.set(mediaId, bytes);
    return false;
  }
  const fh = await dir.getFileHandle(mediaId, { create: true });
  const w = await fh.createWritable();
  await w.write(bytes as BufferSource);
  await w.close();
  return true;
}

async function readLocal(mediaId: string): Promise<Uint8Array | null> {
  const mem = memoryFiles.get(mediaId);
  if (mem) return mem;
  const dir = await opfsDir();
  if (!dir) return null;
  try {
    const fh = await dir.getFileHandle(mediaId);
    return new Uint8Array(await (await fh.getFile()).arrayBuffer());
  } catch {
    return null;
  }
}

async function decode(bytes: Uint8Array): Promise<DecodedMedia> {
  const Ctor = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  // decodeAudioData needs a context; an offline one does not touch the speakers.
  const ctx = new Ctor(1, 1, 48000);
  const buf = await ctx.decodeAudioData(bytes.slice().buffer as ArrayBuffer);
  const channels = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, i) => buf.getChannelData(i).slice());
  return { channels, sampleRate: buf.sampleRate };
}

export interface ImportedAudio {
  ref: LocalMediaRef;
  name: string;
  /** False when the file is only kept in memory for this session. */
  persisted: boolean;
}

export async function importAudioFile(file: File): Promise<ImportedAudio> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sha = await sha256Hex(bytes);
  const mediaId = mediaIdFor(sha);
  const media = await decode(bytes);
  decoded.set(mediaId, media);
  const persisted = await writeLocal(mediaId, bytes);
  const durationMs = Math.round(((media.channels[0]?.length ?? 0) / media.sampleRate) * 1000);
  return { ref: { mediaId, sha256: sha, durationMs, mimeType: file.type || "audio/wav" }, name: file.name, persisted };
}

/** The decoded samples of a local file, or null when this device does not have it. */
export async function loadLocalAudio(ref: Pick<LocalMediaRef, "mediaId">): Promise<DecodedMedia | null> {
  const hit = decoded.get(ref.mediaId);
  if (hit) return hit;
  const bytes = await readLocal(ref.mediaId);
  if (!bytes) return null;
  const media = await decode(bytes);
  decoded.set(ref.mediaId, media);
  return media;
}

/** Decoded media already in memory, for the mixer's synchronous lookup. */
export const cachedAudio = (mediaId: string) => decoded.get(mediaId);

/** Keeps the noise-removed samples next to the original for this session. */
export function setDenoised(mediaId: string, channels: Float32Array[]): void {
  const m = decoded.get(mediaId);
  if (m) decoded.set(mediaId, { ...m, denoised: channels });
}
