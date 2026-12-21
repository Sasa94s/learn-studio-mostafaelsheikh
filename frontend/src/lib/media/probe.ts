/**
 * Reads what the media bin needs from a file in the browser: its size in pixels, its length and
 * a small preview image. Nothing leaves the device. Each step gives up quietly when the browser
 * cannot decode the file; the item is still added without that detail.
 */
import { MAX_THUMB_CHARS, kindFromMime } from "./bin";

export interface Probe {
  durationMs?: number;
  width?: number;
  height?: number;
  thumbDataUrl?: string;
}

const THUMB_W = 192;

function drawThumb(source: CanvasImageSource, w: number, h: number): string | undefined {
  if (!w || !h) return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = THUMB_W;
  canvas.height = Math.max(1, Math.round((THUMB_W * h) / w));
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  for (const q of [0.7, 0.5, 0.3]) {
    const url = canvas.toDataURL("image/webp", q);
    if (url.startsWith("data:image/webp") && url.length <= MAX_THUMB_CHARS) return url;
    const jpg = canvas.toDataURL("image/jpeg", q);
    if (jpg.length <= MAX_THUMB_CHARS) return jpg;
  }
  return undefined;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  return Promise.race([p, new Promise<undefined>((r) => setTimeout(() => r(undefined), ms))]);
}

async function probeImage(file: Blob): Promise<Probe> {
  const bmp = await createImageBitmap(file);
  try {
    return { width: bmp.width, height: bmp.height, thumbDataUrl: drawThumb(bmp, bmp.width, bmp.height) };
  } finally {
    bmp.close();
  }
}

function probeTimed(file: Blob, video: boolean): Promise<Probe> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(video ? "video" : "audio") as HTMLVideoElement;
    el.preload = "metadata";
    el.muted = true;
    const done = (p: Probe) => {
      URL.revokeObjectURL(url);
      el.removeAttribute("src");
      resolve(p);
    };
    el.onerror = () => done({});
    el.onloadedmetadata = () => {
      // Recorded WebM often reports Infinity until it is read to the end.
      const durationMs = Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : undefined;
      if (!video) return done({ durationMs });
      const width = el.videoWidth || undefined;
      const height = el.videoHeight || undefined;
      el.onseeked = () => done({ durationMs, width, height, thumbDataUrl: drawThumb(el, el.videoWidth, el.videoHeight) });
      el.currentTime = Math.min(1, (el.duration || 2) / 2);
    };
    el.src = url;
  });
}

export async function probeMedia(file: Blob): Promise<Probe> {
  const kind = kindFromMime(file.type);
  try {
    if (kind === "image") return (await withTimeout(probeImage(file), 8000)) ?? {};
    if (kind === "video" || kind === "audio") return (await withTimeout(probeTimed(file, kind === "video"), 8000)) ?? {};
  } catch {
    // The bin still takes the file; it just has no preview.
  }
  return {};
}
