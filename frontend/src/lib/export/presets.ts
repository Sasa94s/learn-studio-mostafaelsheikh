/**
 * Video export presets: what a render produces (container, codec, size, frame rate, quality).
 * Everything here is pure so the sizes, bitrates and file names can be tested without a browser.
 * The render itself runs on the author's device (lib/export/encode.ts): no server, no upload.
 */

export type ExportFormat = "mp4" | "webm" | "gif" | "png";
export type ExportQuality = "low" | "medium" | "high" | "very-high";
export type AspectRatio = "16:9" | "9:16" | "1:1";

export interface VideoExportPreset {
  id: string;
  label: string;
  /** Shown under the label in the export panel. */
  note: string;
  format: ExportFormat;
  /** Height of a 16:9 frame (or the short side for 9:16 and 1:1). */
  shortSide: number;
  fps: number;
  quality: ExportQuality;
  /** Renders in this shape whatever the preset's own is; the stage moves its parts to fit (lib/export/reflow.ts). */
  aspect?: AspectRatio;
}

export const EXPORT_PRESETS: VideoExportPreset[] = [
  { id: "mp4-1080p30", label: "MP4 1080p · 30 fps", note: "H.264, for YouTube and most players", format: "mp4", shortSide: 1080, fps: 30, quality: "high" },
  { id: "mp4-720p30", label: "MP4 720p · 30 fps", note: "Smaller file, fast to render", format: "mp4", shortSide: 720, fps: 30, quality: "medium" },
  { id: "mp4-1080p60", label: "MP4 1080p · 60 fps", note: "Smooth motion, twice the frames", format: "mp4", shortSide: 1080, fps: 60, quality: "high" },
  { id: "mp4-2160p30", label: "MP4 4K · 30 fps", note: "2160p master; slow on older Macs", format: "mp4", shortSide: 2160, fps: 30, quality: "very-high" },
  { id: "mp4-vertical", label: "MP4 vertical 9:16 · 30 fps", note: "1080 x 1920 for Shorts, Reels and TikTok; the stage and subtitles move to fit", format: "mp4", shortSide: 1080, fps: 30, quality: "high", aspect: "9:16" },
  { id: "webm-1080p30", label: "WebM 1080p · 30 fps", note: "VP9, open format for the web player", format: "webm", shortSide: 1080, fps: 30, quality: "high" },
  { id: "gif-480p10", label: "GIF 480p · 10 fps", note: "Short loops for docs and chat; no sound", format: "gif", shortSide: 480, fps: 10, quality: "medium" },
  { id: "png-thumbnail", label: "Thumbnail (PNG)", note: "One frame at the playhead, full size", format: "png", shortSide: 1080, fps: 1, quality: "very-high" },
];

export const DEFAULT_EXPORT_PRESET_ID = EXPORT_PRESETS[0].id;

/**
 * Longest GIF the studio renders; a GIF over this is huge (about 1 MB a second at 480p) and
 * better as MP4. 10 fps keeps frame delays exact: GIF counts time in hundredths of a second.
 */
export const GIF_MAX_SECONDS = 10;

export function exportPreset(id: string): VideoExportPreset {
  return EXPORT_PRESETS.find((p) => p.id === id) ?? EXPORT_PRESETS[0];
}

function even(n: number): number {
  const r = Math.round(n);
  return r % 2 === 0 ? r : r + 1;
}

/** Frame size in px. Encoders need even sizes, so both sides are rounded up to even. */
export function frameSize(aspect: string, shortSide: number): { width: number; height: number } {
  if (aspect === "9:16") return { width: even(shortSide), height: even((shortSide * 16) / 9) };
  if (aspect === "1:1") return { width: even(shortSide), height: even(shortSide) };
  return { width: even((shortSide * 16) / 9), height: even(shortSide) };
}

/** Number of frames for a duration; at least one, so a still always renders. */
export function frameCount(durationSec: number, fps: number): number {
  return Math.max(1, Math.ceil(Math.max(0, durationSec) * fps - 1e-9));
}

/**
 * Bits per second for a size, frame rate and quality: about 0.1 bit per pixel per frame at
 * "high" for H.264. VP9 gets the same number; it simply looks better at it.
 */
export function videoBitrate(width: number, height: number, fps: number, quality: ExportQuality): number {
  const bpp = { low: 0.04, medium: 0.07, high: 0.1, "very-high": 0.16 }[quality];
  return Math.round((width * height * fps * bpp) / 1000) * 1000;
}

export function fileExtension(format: ExportFormat): string {
  return format;
}

export function mimeType(format: ExportFormat): string {
  return { mp4: "video/mp4", webm: "video/webm", gif: "image/gif", png: "image/png" }[format];
}

/** Lowercase ASCII slug for file names; Arabic titles fall back to the given default. */
export function slugify(text: string, fallback = "video"): string {
  const s = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return s || fallback;
}

export interface ExportNameParts {
  presetSlug: string;
  presetVersion: string | number;
  lessonSlug?: string | null;
  conceptId?: string | null;
  theme: "light" | "dark";
  presenter: "primary" | "secondary";
  exportPresetId: string;
}

/** `<preset>_<lesson>[_<concept>]_v<version>_<theme>-<presenter>_<export preset>.<ext>` */
export function exportFileName(parts: ExportNameParts, format: ExportFormat): string {
  const pieces = [
    slugify(parts.presetSlug, "preset"),
    slugify(parts.lessonSlug ?? "", "stage"),
    parts.conceptId ? slugify(parts.conceptId, "concept") : null,
    `v${parts.presetVersion}`,
    `${parts.theme}-${parts.presenter}`,
    parts.exportPresetId,
  ].filter(Boolean);
  return `${pieces.join("_")}.${fileExtension(format)}`;
}
