/**
 * A recording as the browser writes it has no length and no index, so a player cannot jump in a
 * long one without reading it from the start. This copies the same pictures and sound, untouched, into a file
 * that has both.
 */
import type { PartStore } from "./parts";

export async function makeSeekable(blob: Blob, parts: PartStore, name: string): Promise<{ blob: Blob; durationMs: number } | null> {
  const mb = await import("mediabunny");
  const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
  try {
    const format = /mp4/.test(blob.type) ? new mb.Mp4OutputFormat({ fastStart: false }) : new mb.WebMOutputFormat();
    const writable = new WritableStream<{ data: Uint8Array<ArrayBuffer>; position: number }>({ write: (c) => parts.writeAt(name, c.position, c.data) });
    const output = new mb.Output({ format, target: new mb.StreamTarget(writable, { chunked: true, chunkSize: 4 * 1024 * 1024 }) });
    const conversion = await mb.Conversion.init({ input, output });
    // Only a plain copy is wanted: a track it would drop means the file stays as it was recorded.
    if (!conversion.isValid || conversion.discardedTracks.length) return null;
    await conversion.execute();
    const out = await parts.read(name, blob.type);
    return out && out.size > 0 ? { blob: out, durationMs: Math.round((await input.computeDuration()) * 1000) } : null;
  } catch {
    return null;
  } finally {
    input.dispose();
  }
}
