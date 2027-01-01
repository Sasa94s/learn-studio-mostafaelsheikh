import type { AvatarDesign } from "@/lib/avatars/designer/settings";
import type { AvatarPersona } from "./persona";

/**
 * Which presenter slot an avatar fills on the stage, and which library section it is in:
 * "primary-human-3d" is a Real avatar (motion from recorded studio video),
 * "secondary-cartoon-3d" is a Cartoon avatar (generated or rigged animation).
 */
export type AvatarKind = "primary-human-3d" | "secondary-cartoon-3d";

/** Where an avatar's motion comes from. Fixed by its section. */
export type AvatarMotionSource = "recorded-video" | "generated-animation";

/** "brand" keeps the 12 tokens and forbids blue/purple; "neon" allows blue/purple neon accents. */
export type AvatarPalette = "brand" | "neon";

/** An uploaded portrait, downscaled in the browser and stored as a data URL. */
export interface AvatarPortrait {
  /** File name as the owner picked it; prompts and the preset refer to it by this name. */
  fileName: string;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  dataUrl: string;
  width: number;
  height: number;
  /** SHA-256 of the stored data URL, so a swapped portrait is visible in diffs. */
  sha256: string;
  uploadedAt: string;
}

/** How the portrait sits inside the presenter frame on the stage preview. */
export interface AvatarFraming {
  /** 1 fills the frame; larger values zoom in. */
  zoom: number; // 1.0 - 2.5
  /** Moves the visible part of the portrait, in percent of the image. */
  offsetXPercent: number; // -50 - 50
  offsetYPercent: number; // -50 - 50
}

export interface AvatarProfile {
  id: string;
  name: string;
  kind: AvatarKind;
  /**
   * True for the designs that came with the production kit. They are read-only sources:
   * edit a clone instead. Their ids start with "kit-".
   */
  locked: boolean;
  /** The avatar this one was cloned from, if any. */
  clonedFromId?: string;
  /** The portrait the 3D likeness is modeled on. Prompts name this file. */
  portraitReferenceFile: string;
  /** The uploaded image for portraitReferenceFile. Missing until the owner uploads one. */
  portrait?: AvatarPortrait;
  framing: AvatarFraming;
  /** Look notes that go with the portrait: style, wardrobe, mood. */
  lookDescription: string;
  garmentLabel: string;
  garmentColorHex: string;
  /** True: no glasses (the default). False: the presenter wears glasses by default. */
  noGlassesEnforced: boolean;
  /** Brand palette (default) or neon accents allowed. */
  palette?: AvatarPalette;
  /** Cut-out kit image under /brand-kit/derived/presenters/, drawn on the stage. Kit avatars and their clones. */
  imageUrl?: string;
  /** Made in the avatar designer: drawn from this recipe wherever it shows. An uploaded portrait goes before it. */
  design?: AvatarDesign;
  /**
   * Where the face is in the uploaded portrait, measured on the picture itself: the mouth, eyes,
   * head and chin, as a face map. Only a private avatar's own portrait has one. Kept on this device
   * with the avatar, never in the kit, and it lets the picture speak like a kit picture does.
   */
  faceMap?: import("@/lib/avatars/pictureFace").PictureFaceMap;
  /** Where the eyes are in imageUrl (percent of the image), for the stage's glasses overlay. */
  glassesAnchor?: { xPercent: number; yPercent: number; widthPercent: number };
  /** Theme this avatar came with, if any. */
  themeId?: string;
  /** How it speaks, teaches and performs. Missing means the defaults for its kind. */
  persona?: AvatarPersona;
  /**
   * Private avatars only: set while this record is in the owner's archive. `versionOf` names the
   * avatar it is an earlier version of; without it, the avatar itself was removed.
   */
  archive?: { at: string; versionOf?: string };
  updatedAt: string;
}

/** Which avatars a preset puts on the stage. Stored on the preset, outside the 5 domains. */
export interface PresetAvatarSelection {
  primaryId: string;
  secondaryId: string;
}
