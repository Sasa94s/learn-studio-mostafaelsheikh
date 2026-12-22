/**
 * Audio files on this device, through the shared local media store
 * (`@/lib/media/localStore`: the Mac app's disk, else the browser's OPFS). Recordings, the
 * media bin and the Audio panel all use the same store, so a recorded mic track and an imported
 * narration are found the same way. Nothing is uploaded: the timeline only stores the file's
 * id, hash and length. Decoded samples are kept in memory for the session.
 */
import type { LocalMediaRef } from "@/types/timeline";
import { getMediaStore, type MediaSource } from "@/lib/media/localStore";
import type { DecodedMedia } from "./render";

const decoded = new Map<string, DecodedMedia>();
const pending = new Map<string, Promise<DecodedMedia | null>>();

export const ACCEPTED_AUDIO = "audio/*,.wav,.mp3,.m4a,.aac,.ogg,.oga,.flac,.webm,.weba";

async function decode(bytes: ArrayBuffer): Promise<DecodedMedia> {
  const Ctor = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  // decodeAudioData needs a context; an offline one does not touch the speakers.
  const ctx = new Ctor(1, 1, 48000);
  const buf = await ctx.decodeAudioData(bytes);
  const channels = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, i) => buf.getChannelData(i).slice());
  return { channels, sampleRate: buf.sampleRate };
}

export interface ImportedAudio {
  ref: LocalMediaRef;
  name: string;
  /** False when the store only keeps files in memory (no OPFS and no Mac app). */
  persisted: boolean;
}

export async function importAudioFile(file: File, source: MediaSource = "upload"): Promise<ImportedAudio> {
  const media = await decode(await file.arrayBuffer());
  const durationMs = Math.round(((media.channels[0]?.length ?? 0) / media.sampleRate) * 1000);
  const store = getMediaStore();
  const rec = await store.putMedia(file, { name: file.name, source, mime: file.type || "audio/wav", durationMs });
  decoded.set(rec.id, media);
  return {
    ref: { mediaId: rec.id, sha256: rec.sha256, durationMs, mimeType: rec.mime },
    name: file.name,
    persisted: store.kind !== "memory",
  };
}

/** The decoded samples of a local file, or null when this device does not have it. */
export function loadLocalAudio(ref: Pick<LocalMediaRef, "mediaId">): Promise<DecodedMedia | null> {
  const hit = decoded.get(ref.mediaId);
  if (hit) return Promise.resolve(hit);
  let p = pending.get(ref.mediaId);
  if (!p) {
    p = getMediaStore()
      .getMedia(ref.mediaId)
      .then(async (got) => {
        if (!got) return null;
        const m = await decode(await got.blob.arrayBuffer());
        decoded.set(ref.mediaId, m);
        return m;
      })
      .catch(() => null)
      .finally(() => pending.delete(ref.mediaId));
    pending.set(ref.mediaId, p);
  }
  return p;
}

/** Decoded media already in memory, for the mixer's synchronous lookup. */
export const cachedAudio = (mediaId: string) => decoded.get(mediaId);

/** Keeps the noise-removed samples next to the original for this session. */
export function setDenoised(mediaId: string, channels: Float32Array[]): void {
  const m = decoded.get(mediaId);
  if (m) decoded.set(mediaId, { ...m, denoised: channels });
}

/** Cleans a file with RNNoise once per session (see denoise.ts); false when it is not loaded. */
export async function ensureDenoised(mediaId: string): Promise<boolean> {
  const m = decoded.get(mediaId);
  if (!m) return false;
  if (m.denoised) return true;
  const { denoiseChannels, loadRnnoise } = await import("./denoise");
  const make = await loadRnnoise();
  // Let the page paint before the CPU work starts.
  await new Promise((r) => setTimeout(r, 30));
  setDenoised(mediaId, denoiseChannels(m.channels, m.sampleRate, make).channels);
  return true;
}

/** Loads every audio clip's file of a project, cleaning the ones marked for noise removal. */
export async function prepareProjectAudio(clips: { media: Pick<LocalMediaRef, "mediaId">; settings: { denoise: boolean } }[]): Promise<void> {
  for (const c of clips) {
    const m = await loadLocalAudio(c.media);
    if (m && c.settings.denoise && !m.denoised) await ensureDenoised(c.media.mediaId);
  }
}
