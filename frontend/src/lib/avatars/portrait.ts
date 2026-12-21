import type { AvatarPortrait } from "@/types/avatar";
import { MAX_PORTRAIT_DATA_URL_CHARS } from "./library";

export const ACCEPTED_PORTRAIT_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const MAX_PORTRAIT_UPLOAD_BYTES = 15 * 1024 * 1024;
/** Longest side of the stored portrait, in pixels. Enough for the stage and as a likeness reference. */
export const PORTRAIT_MAX_SIDE = 768;

/** Keeps letters, digits, dot, dash and underscore, so the name is safe in prompts and paths. */
export function safePortraitFileName(name: string): string {
  const cleaned = name.trim().replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return (cleaned || "portrait.png").slice(0, 120);
}

/** Why a picked file can't be used, or null when it can. */
export function portraitFileProblem(file: { type: string; size: number }): string | null {
  if (!(ACCEPTED_PORTRAIT_TYPES as readonly string[]).includes(file.type)) {
    return "Pick a PNG, JPEG or WebP image.";
  }
  if (file.size > MAX_PORTRAIT_UPLOAD_BYTES) return "The image is larger than 15 MB.";
  return null;
}

/** Size that fits inside maxSide on the longest edge, never upscaled. */
export function fitWithin(width: number, height: number, maxSide = PORTRAIT_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The image could not be read."));
    img.src = url;
  });
}

/**
 * Reads a picked image, scales it down in the browser and returns it ready to store.
 * Nothing leaves the browser except through the studio's own storage.
 */
export async function readPortraitFile(file: File): Promise<AvatarPortrait> {
  const problem = portraitFileProblem(file);
  if (problem) throw new Error(problem);
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const size = fitWithin(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser cannot process images.");
    ctx.drawImage(img, 0, 0, size.width, size.height);
    // PNG keeps transparency for cut-out portraits; photos are smaller as WebP.
    let mimeType: AvatarPortrait["mimeType"] = file.type === "image/png" ? "image/png" : "image/webp";
    let dataUrl = canvas.toDataURL(mimeType, 0.88);
    if (dataUrl.length > MAX_PORTRAIT_DATA_URL_CHARS || !dataUrl.startsWith(`data:${mimeType}`)) {
      mimeType = "image/webp";
      dataUrl = canvas.toDataURL(mimeType, 0.82);
    }
    if (!dataUrl.startsWith(`data:${mimeType}`)) {
      mimeType = "image/jpeg";
      dataUrl = canvas.toDataURL(mimeType, 0.82);
    }
    if (dataUrl.length > MAX_PORTRAIT_DATA_URL_CHARS) throw new Error("The image is still too large after scaling down.");
    return {
      fileName: safePortraitFileName(file.name),
      mimeType,
      dataUrl,
      width: size.width,
      height: size.height,
      sha256: await sha256Hex(dataUrl),
      uploadedAt: new Date().toISOString(),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
