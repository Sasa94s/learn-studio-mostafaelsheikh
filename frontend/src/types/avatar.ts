/** Which presenter slot an avatar fills on the stage. */
export type AvatarKind = "primary-human-3d" | "secondary-cartoon-3d";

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
  /** Portrait lock: the presenter never wears glasses. Always true. */
  noGlassesEnforced: true;
  updatedAt: string;
}

/** Which avatars a preset puts on the stage. Stored on the preset, outside the 5 domains. */
export interface PresetAvatarSelection {
  primaryId: string;
  secondaryId: string;
}
