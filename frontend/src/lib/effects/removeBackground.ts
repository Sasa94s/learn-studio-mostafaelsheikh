/**
 * Background removal in the browser and the Mac app, offline and without a server:
 * - "chroma": keys out a screen color with lib/effects/chromaKey on a canvas;
 * - "ai": MediaPipe's selfie segmenter (Apache-2.0). The library is bundled from the pinned npm
 *   package, its WebAssembly is copied into public/vendor/mediapipe/wasm by
 *   scripts/copy-mediapipe.mjs, and the 250 KB model is committed in
 *   public/vendor/mediapipe/models. Everything loads from the app itself, so it works with no
 *   network. NEXT_PUBLIC_MEDIAPIPE_WASM_URL and NEXT_PUBLIC_MEDIAPIPE_SELFIE_MODEL_URL can
 *   point elsewhere if ever needed.
 *
 * Works on still images today (presenter portraits); recorded camera video (PR F) calls
 * `removeBackgroundFromFrame` per frame with the same options.
 */
import type { BackgroundRemovalEffect } from "@/types/effects";
import { applyMask, chromaKey } from "./chromaKey";

const WASM_URL = (process.env.NEXT_PUBLIC_MEDIAPIPE_WASM_URL || "/vendor/mediapipe/wasm").replace(/\/+$/, "");
const MODEL_URL = process.env.NEXT_PUBLIC_MEDIAPIPE_SELFIE_MODEL_URL || "/vendor/mediapipe/models/selfie_segmenter.tflite";

/** Largest side processed, so a big portrait does not stall the page. */
export const MAX_PROCESS_SIDE = 1280;

interface Segmenter {
  segment(image: CanvasImageSource): { confidenceMasks?: { getAsFloat32Array(): Float32Array; close(): void }[] };
}

let segmenter: Promise<Segmenter> | null = null;

async function loadSegmenter(): Promise<Segmenter> {
  if (!segmenter) {
    segmenter = (async () => {
      // Loaded only when AI removal is first used, so the studio's first page stays small.
      const vision = await import("@mediapipe/tasks-vision");
      const fileset = await vision.FilesetResolver.forVisionTasks(new URL(WASM_URL, window.location.href).href);
      const seg = await vision.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: new URL(MODEL_URL, window.location.href).href, delegate: "CPU" },
        runningMode: "IMAGE",
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      });
      return seg as unknown as Segmenter;
    })().catch((e) => {
      segmenter = null;
      throw new Error(`The AI background removal model could not load (${e instanceof Error ? e.message : String(e)}). Use Green screen, or rebuild the app so public/vendor/mediapipe is in place.`);
    });
  }
  return segmenter;
}

/** Removes the background of a canvas in place. */
export async function removeBackgroundFromFrame(canvas: HTMLCanvasElement, effect: BackgroundRemovalEffect): Promise<void> {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser cannot process images.");
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  if (effect.mode === "chroma") {
    chromaKey(img.data, effect);
  } else {
    const seg = await loadSegmenter();
    const result = seg.segment(canvas);
    const mask = result.confidenceMasks?.[0];
    if (!mask) throw new Error("The segmenter returned no mask.");
    applyMask(img.data, mask.getAsFloat32Array(), effect.softness);
    mask.close();
  }
  ctx.putImageData(img, 0, 0);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The image could not be read."));
    img.src = src;
  });
}

const cache = new Map<string, Promise<string>>();

/** The settings that change the result, so equal settings share one cached image. */
export function removalKey(src: string, e: BackgroundRemovalEffect): string {
  const opts = e.mode === "chroma" ? [e.keyColorHex, e.tolerance, e.softness, e.spillSuppression] : [e.softness];
  return `${e.mode}|${opts.join("|")}|${src.length}|${src.slice(0, 64)}|${src.slice(-64)}`;
}

/** An image with its background removed, as a PNG data URL. Results are cached per setting. */
export function removeBackgroundFromImage(src: string, effect: BackgroundRemovalEffect): Promise<string> {
  const key = removalKey(src, effect);
  if (!cache.has(key)) {
    const job = (async () => {
      const img = await loadImage(src);
      const scale = Math.min(1, MAX_PROCESS_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      await removeBackgroundFromFrame(canvas, effect);
      return canvas.toDataURL("image/png");
    })();
    job.catch(() => cache.delete(key));
    cache.set(key, job);
    if (cache.size > 24) cache.delete(cache.keys().next().value as string);
  }
  return cache.get(key)!;
}
