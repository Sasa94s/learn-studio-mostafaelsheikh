/**
 * Licences for media in the bin. Music and sound effects only enter the library from a source
 * whose licence allows reuse in published lessons, and the licence stays with the file
 * (docs/Media-Library.md#music-and-sound-effects). No audio is bundled with the app.
 */
import type { MediaItem, MediaLicence, MediaLicenceKind } from "@/types/media";

export const LICENCE_LABELS: Record<MediaLicenceKind, string> = {
  own: "Our own (made or recorded by the team)",
  cc0: "CC0 (public domain)",
  "cc-by": "CC BY (credit the author)",
  pixabay: "Pixabay Content License",
  unknown: "Not set",
};

/** Licences that allow reuse in a published lesson. CC BY-NC and the like are not accepted. */
export const REUSABLE_LICENCES: MediaLicenceKind[] = ["own", "cc0", "cc-by", "pixabay"];

/** Free sources whose licences fit, shown next to the music and sound import. */
export const SOUND_SOURCES: { name: string; url: string; licences: MediaLicenceKind[]; note: string }[] = [
  {
    name: "Pixabay Music and Sound Effects",
    url: "https://pixabay.com/music/",
    licences: ["pixabay"],
    note: "Free to use in videos without credit. Keep the page link.",
  },
  {
    name: "Freesound",
    url: "https://freesound.org/",
    licences: ["cc0", "cc-by"],
    note: "Pick only CC0 or CC BY sounds (filter by licence); CC BY needs the credit line.",
  },
];

function isHttps(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** Reasons the item's licence is not good enough for where it came from. */
export function licenceProblems(item: Pick<MediaItem, "origin" | "licence">): string[] {
  const l: MediaLicence = item.licence;
  const problems: string[] = [];
  if (l.sourceUrl && !isHttps(l.sourceUrl)) problems.push("The licence source link must start with https://.");
  if (item.origin === "sound-library") {
    if (!REUSABLE_LICENCES.includes(l.kind) || l.kind === "own") {
      problems.push("Music and sound effects need a CC0, CC BY or Pixabay licence.");
    }
    if (!l.sourceUrl) problems.push("Keep the page the sound came from (https link).");
  }
  if (l.kind === "cc-by" && (!l.author || !l.attribution)) problems.push("CC BY needs the author and the credit line.");
  return problems;
}

/** Whether the item may go into a published lesson without a licence question. */
export function isCleared(item: Pick<MediaItem, "origin" | "licence">): boolean {
  return REUSABLE_LICENCES.includes(item.licence.kind) && licenceProblems(item).length === 0;
}

/** The credit lines for the items a lesson uses, one per item that needs credit. */
export function creditLines(items: MediaItem[]): string[] {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const it of items) {
    if (it.licence.kind !== "cc-by" || !it.licence.attribution) continue;
    const line = it.licence.attribution;
    if (!seen.has(line)) {
      seen.add(line);
      lines.push(line);
    }
  }
  return lines;
}
