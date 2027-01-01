import type { AvatarPortrait } from "@/types/avatar";
import { isFaceMap, type PictureFaceMap } from "./pictureFace";
import { PORTRAIT_MAX_SIDE, safePortraitFileName, sha256Hex } from "./portrait";

const MAX_FACE_PACK_BYTES = 20 * 1024 * 1024;

/**
 * A face pack is one JSON file that holds a private cartoon's picture and the map of its face,
 * so a picture can move its mouth, eyes and brows. The map was measured on this exact picture:
 * its width and height must be the picture's own, or the parts would land in the wrong place.
 */
export const FACE_PACK_FORMAT = "learn-studio-face-pack";
export const FACE_PACK_VERSION = 1;
export const FACE_PACK_ACCEPT = ".json,application/json";

export interface FacePack {
  image: { mimeType: "image/png" | "image/webp" | "image/jpeg"; dataUrl: string; width: number; height: number };
  faceMap: PictureFaceMap;
}

const IMAGE_TYPES = ["image/png", "image/webp", "image/jpeg"] as const;

/** Reads the parts of a parsed face pack, or says in plain words why it can't be used. */
export function checkFacePack(raw: unknown): FacePack | string {
  if (!raw || typeof raw !== "object") return "This file is not a face pack.";
  const pack = raw as Record<string, unknown>;
  if (pack.format !== FACE_PACK_FORMAT) return "This file is not a face pack.";
  if (pack.version !== FACE_PACK_VERSION) return `This face pack has version ${String(pack.version)}; this studio reads version ${FACE_PACK_VERSION}.`;
  const image = pack.image as Record<string, unknown> | undefined;
  if (!image || typeof image !== "object") return "The face pack has no picture.";
  const mimeType = image.mimeType;
  if (!(IMAGE_TYPES as readonly unknown[]).includes(mimeType)) return "The face pack's picture must be PNG, WebP or JPEG.";
  const dataUrl = image.dataUrl;
  if (typeof dataUrl !== "string" || !dataUrl.startsWith(`data:${String(mimeType)};base64,`)) return "The face pack's picture is not stored in the pack.";
  const width = image.width;
  const height = image.height;
  if (!Number.isInteger(width) || !Number.isInteger(height) || (width as number) < 1 || (height as number) < 1) {
    return "The face pack does not say the picture's size.";
  }
  if (!isFaceMap(pack.faceMap)) return "The face pack's face map is incomplete or damaged.";
  const faceMap = pack.faceMap;
  const fit = mapFitsPicture(faceMap, width as number, height as number);
  if (fit) return fit;
  return {
    image: { mimeType: mimeType as FacePack["image"]["mimeType"], dataUrl, width: width as number, height: height as number },
    faceMap,
  };
}

/**
 * The face map must have been measured on a picture of exactly this size, and the picture must
 * fit the studio's stored size without being scaled, because a scaled picture would move the parts.
 */
export function mapFitsPicture(map: PictureFaceMap, width: number, height: number): string | null {
  if (map.width !== width || map.height !== height) {
    return `The face map was measured on ${map.width}×${map.height}, but the picture is ${width}×${height}. Measure the face on this picture.`;
  }
  if (Math.max(width, height) > PORTRAIT_MAX_SIDE) {
    return `The picture is larger than ${PORTRAIT_MAX_SIDE} px on its longest side. Export the face pack at ${PORTRAIT_MAX_SIDE} px or less, so the studio does not scale the picture under its map.`;
  }
  return null;
}

/** Reads a picked face pack file into the portrait and face map a private avatar stores. Throws with the reason when it can't be used. */
export async function readFacePackFile(file: File): Promise<{ portrait: AvatarPortrait; faceMap: PictureFaceMap }> {
  if (file.size > MAX_FACE_PACK_BYTES) throw new Error("The face pack is larger than 20 MB.");
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error("This file is not a face pack (it is not valid JSON).");
  }
  const checked = checkFacePack(raw);
  if (typeof checked === "string") throw new Error(checked);
  const portrait: AvatarPortrait = {
    fileName: safePortraitFileName(file.name.replace(/\.json$/i, ".png")),
    mimeType: checked.image.mimeType,
    dataUrl: checked.image.dataUrl,
    width: checked.image.width,
    height: checked.image.height,
    sha256: await sha256Hex(checked.image.dataUrl),
    uploadedAt: new Date().toISOString(),
  };
  return { portrait, faceMap: checked.faceMap };
}
