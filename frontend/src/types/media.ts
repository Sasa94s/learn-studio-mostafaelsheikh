/**
 * Media bin and asset library (Camtasia parity, PR N). Only metadata lives here and in
 * Firestore; the files themselves stay on the user's device (the Mac app's disk or the
 * browser's OPFS), keyed by their SHA-256, through lib/media/localStore.ts.
 */

/** What a bin item is. "title" items are text-only title templates with no file. */
export type MediaKind = "video" | "audio" | "image" | "title";

/** Where an item came from. */
export type MediaOrigin =
  | "upload"
  | "recording"
  | "step-capture"
  | "ai-image"
  | "sound-library"
  | "title-template";

/**
 * The licence an item is used under. Music and sound effects must come from a source whose
 * licence allows reuse in published lessons; the licence travels with the item.
 */
export type MediaLicenceKind = "own" | "cc0" | "cc-by" | "pixabay" | "unknown";

export interface MediaLicence {
  kind: MediaLicenceKind;
  /** Who made it (needed for cc-by). */
  author?: string;
  /** Where it was downloaded from (https). */
  sourceUrl?: string;
  /** Credit line shown in the lesson credits (needed for cc-by). */
  attribution?: string;
}

/** The text of a title item, filled into one of the title templates. */
export interface TitleContent {
  templateId: string;
  heading: string;
  subheading?: string;
  direction: "rtl" | "ltr";
}

export interface MediaItem {
  /** The file's SHA-256 for file items; "title-<random>" for title items. */
  id: string;
  kind: MediaKind;
  name: string;
  origin: MediaOrigin;
  /** File items only. */
  sha256?: string;
  mime?: string;
  bytes?: number;
  durationMs?: number;
  width?: number;
  height?: number;
  /** Small preview image (webp data URL), at most MAX_THUMB_CHARS. */
  thumbDataUrl?: string;
  title?: TitleContent;
  /** The preset (project) whose bin holds the item; null when it is only in the library. */
  projectId: string | null;
  /** Kept in the shared library so every project can reuse it. */
  inLibrary: boolean;
  favorite: boolean;
  /** Folder path inside the bin, "" for the top level, e.g. "Intro/Screens". */
  folder: string;
  tags: string[];
  licence: MediaLicence;
  /** AI-made media (AI images, items the AI pipeline saved) is always labelled مولّد بالذكاء الاصطناعي. */
  aiGenerated: boolean;
  createdAt: string;
  updatedAt: string;
}
