/**
 * Remembers the encoded picture of an export in two-second parts, so that exporting again draws only the
 * parts that look different: a line said again in another version of a voice needs a new sound and the
 * same picture. A part is known by everything that is drawn in it, so an edit can never bring back an old
 * picture. Kept in memory until the studio is closed. See docs/Video-Export.md#exporting-again.
 */
import type { EncodedPacket } from "mediabunny";
import type { AudioAnalysis } from "@/types/cinema";
import type { ExportSource } from "./source";

/** Also the distance between key frames, so each part can be used on its own. */
export const PART_SEC = 2;
const MAX_BYTES = 400 * 1024 * 1024;

export interface EncodedPart {
  packets: EncodedPacket[];
  meta: EncodedVideoChunkMetadata;
}

/** Encoded parts by what they show. The ones used least recently go first. */
export class PartStore {
  private parts = new Map<string, EncodedPart>();
  private bytes = 0;
  constructor(private maxBytes = MAX_BYTES) {}
  private sizeOf = (p: EncodedPart) => p.packets.reduce((n, k) => n + k.byteLength, 0);

  get(key: string): EncodedPart | undefined {
    const hit = this.parts.get(key);
    if (hit) {
      this.parts.delete(key);
      this.parts.set(key, hit);
    }
    return hit;
  }
  set(key: string, part: EncodedPart): void {
    const old = this.parts.get(key);
    if (old) this.bytes -= this.sizeOf(old);
    this.parts.delete(key);
    this.parts.set(key, part);
    this.bytes += this.sizeOf(part);
    for (const [k, p] of this.parts) {
      if (this.bytes <= this.maxBytes) break;
      this.parts.delete(k);
      this.bytes -= this.sizeOf(p);
    }
  }
  clear(): void {
    this.parts.clear();
    this.bytes = 0;
  }
}

export const exportedParts = new PartStore();

export async function digest(text: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The loudness that can change the picture. Speech whose words are timed moves the mouth by its words, and
 * its loudness only leans the head a little, so a version of a trained voice does not count as a new
 * picture. An effect that follows the sound does need the sound itself.
 */
export function loudnessThatShows(source: ExportSource, analysis: ReadonlyMap<string, AudioAnalysis>): ReadonlyMap<string, AudioAnalysis> {
  const clips = (source.cinema?.video.scenes ?? []).flatMap((s) => s.tracks.flatMap((t) => t.clips));
  if (clips.some((c) => c.kind === "vfx" && c.payload.react)) return analysis;
  const voiced = new Set(clips.flatMap((c) => (c.kind === "audio" && c.narration?.trained && c.narration.inStep && c.narration.words?.length ? [c.payload.media.mediaId] : [])));
  return new Map([...analysis].filter(([id]) => !voiced.has(id)));
}

/** Two encoders set up alike write the same header; parts of different ones cannot be in one file. */
export function sameEncoder(a: EncodedVideoChunkMetadata, b: EncodedVideoChunkMetadata): boolean {
  const bytes = (m: EncodedVideoChunkMetadata) => {
    const d = m.decoderConfig?.description;
    if (!d) return "";
    return Array.from(ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d as ArrayBuffer)).join();
  };
  return a.decoderConfig?.codec === b.decoderConfig?.codec && bytes(a) === bytes(b);
}
