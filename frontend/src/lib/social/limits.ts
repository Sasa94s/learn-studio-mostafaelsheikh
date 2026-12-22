/**
 * What each platform takes, as of December 2026 (docs/Social-Publishing.md lists the sources).
 * The platforms check again; these catch a refusal before anything is sent.
 */
import type { SocialPlatform } from "@/types/social";

export const PLATFORMS: { id: SocialPlatform; label: string }[] = [
  { id: "facebook", label: "Facebook" },
  { id: "instagram", label: "Instagram" },
  { id: "x", label: "X" },
  { id: "youtube", label: "YouTube" },
];
export const platformLabel = (id: SocialPlatform) => PLATFORMS.find((p) => p.id === id)!.label;

/** Characters, except YouTube's description, which is counted in bytes: an Arabic letter takes two. */
export const TEXT_LIMIT = { facebook: 63_206, instagram: 2200, x: 280, xPremium: 25_000, youtube: 5000 };
export const YOUTUBE_TITLE = 100;
export const YOUTUBE_TAGS = 500;
export const INSTAGRAM_HASHTAGS = 30;

export const FACEBOOK_PHOTOS = 30;
export const INSTAGRAM_ITEMS = 10;
export const X_PHOTOS = 4;
export const MAX_UNITS = 25;

/** Width / height that Instagram's feed takes. */
export const INSTAGRAM_ASPECT = { min: 0.8, max: 1.91 };

/** US dollars per request, X's own price list. */
export const X_PRICE = { post: 0.015, postWithLink: 0.2, media: 0.005, read: 0.001, remove: 0.01 };
/** How many posts one page of old posts holds (desktop/src/social/library.js). */
export const LIBRARY_PAGE = 25;

export const YOUTUBE_CATEGORIES: { id: string; label: string }[] = [
  { id: "27", label: "Education" },
  { id: "28", label: "Science & Technology" },
  { id: "26", label: "Howto & Style" },
  { id: "22", label: "People & Blogs" },
  { id: "24", label: "Entertainment" },
  { id: "25", label: "News & Politics" },
];

const HTTP_URL = /https?:\/\/[^\s<>"]+/gi;
/** X also links bare domains such as example.com. */
const ANY_URL = /https?:\/\/[^\s<>"]+|(?<![\w@.-])(?:[a-z0-9-]+\.)+(?:com|org|net|io|dev|ai|co|me|edu|gov|app|info|tv|ly|gg|eg|sa|ae|uk|de|fr)(?:\/[^\s<>"]*)?(?![\w-])/gi;

export const hasLink = (text: string): boolean => text.search(ANY_URL) >= 0;

/** The first web address in a text, for Facebook's link preview. */
export function firstUrl(text: string): string | null {
  const m = text.match(HTTP_URL);
  return m ? m[0].replace(/[.,;:!?)\]}»،؛؟]+$/, "") : null;
}

/** X's length: a link is 23, most letters (Latin, Arabic) are 1, emoji and the rest are 2. */
export function xLength(text: string): number {
  let n = 0;
  const rest = text.normalize("NFC").replace(ANY_URL, () => {
    n += 23;
    return "";
  });
  const parts = typeof Intl !== "undefined" && "Segmenter" in Intl ? [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(rest)].map((s) => s.segment) : [...rest];
  for (const g of parts) {
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g)) {
      n += 2;
      continue;
    }
    for (const c of g) {
      const p = c.codePointAt(0)!;
      n += p <= 4351 || (p >= 8192 && p <= 8205) || (p >= 8208 && p <= 8223) || (p >= 8242 && p <= 8247) ? 1 : 2;
    }
  }
  return n;
}

export const utf8Bytes = (text: string) => new TextEncoder().encode(text).length;

/** A text's length as its platform counts it, with the limit. */
export function textCount(platform: SocialPlatform, text: string, premium = false): { used: number; max: number } {
  if (platform === "x") return { used: xLength(text), max: premium ? TEXT_LIMIT.xPremium : TEXT_LIMIT.x };
  if (platform === "youtube") return { used: utf8Bytes(text), max: TEXT_LIMIT.youtube };
  return { used: [...text].length, max: TEXT_LIMIT[platform] };
}

/** Tags typed with commas or new lines, without repeats. */
export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split(/[,،\n]+/)
    .map((t) => t.trim().replace(/^#/, ""))
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()));
}
