/**
 * What each platform takes, as of December 2026 (docs/Social-Publishing.md lists the sources).
 * The platforms check again; these catch a refusal before anything is sent.
 */
import type { SocialAccount, SocialPlatform } from "@/types/social";

interface PlatformInfo {
  id: SocialPlatform;
  label: string;
  /** Letters rather than the platform's logo, whose brand rules limit how it may be drawn. */
  mark: string;
  /** Who keeps a scheduled post: the platform, the platform unless it is a thread, or this Mac. */
  holds: boolean | "single";
  /** What an app may do with the comments under a post. */
  comments: "answer" | "read" | null;
  /** Whether an app can read the account's older posts. Otherwise the studio lists what it sent. */
  lists: boolean;
  /** Shows a caption with each picture. Elsewhere captions can be added to the text. */
  captions: boolean;
  documents: boolean;
}

export const PLATFORMS: PlatformInfo[] = [
  { id: "facebook", label: "Facebook", mark: "f", holds: true, comments: "answer", lists: true, captions: true, documents: false },
  { id: "instagram", label: "Instagram", mark: "ig", holds: false, comments: "answer", lists: true, captions: false, documents: false },
  { id: "youtube", label: "YouTube", mark: "yt", holds: true, comments: "answer", lists: true, captions: true, documents: false },
  { id: "linkedin", label: "LinkedIn", mark: "in", holds: false, comments: null, lists: false, captions: false, documents: true },
  { id: "threads", label: "Threads", mark: "@", holds: false, comments: "answer", lists: true, captions: false, documents: false },
  { id: "telegram", label: "Telegram", mark: "tg", holds: false, comments: null, lists: false, captions: true, documents: true },
  { id: "discord", label: "Discord", mark: "dc", holds: false, comments: null, lists: false, captions: false, documents: true },
  { id: "mastodon", label: "Mastodon", mark: "m", holds: "single", comments: "answer", lists: true, captions: false, documents: false },
  { id: "bluesky", label: "Bluesky", mark: "bs", holds: false, comments: "answer", lists: true, captions: false, documents: false },
  { id: "wordpress", label: "WordPress", mark: "wp", holds: true, comments: "answer", lists: true, captions: true, documents: true },
  { id: "dev", label: "DEV", mark: "dev", holds: false, comments: "read", lists: true, captions: false, documents: false },
];
export const platformInfo = (id: SocialPlatform): PlatformInfo => PLATFORMS.find((p) => p.id === id)!;
export const platformLabel = (id: SocialPlatform) => platformInfo(id).label;

/** Characters, except YouTube's description, which is counted in bytes: an Arabic letter takes two. */
export const TEXT_LIMIT: Record<SocialPlatform, number> = {
  facebook: 63_206,
  instagram: 2200,
  youtube: 5000,
  linkedin: 3000,
  threads: 500,
  telegram: 4096,
  discord: 2000,
  mastodon: 500,
  bluesky: 300,
  wordpress: 200_000,
  dev: 200_000,
};
/** Telegram's text next to a file; a longer one is sent before the files as its own message. */
export const TELEGRAM_CAPTION = 1024;
export const X_TEXT = 280;
export const YOUTUBE_TITLE = 100;
export const YOUTUBE_TAGS = 500;
export const INSTAGRAM_HASHTAGS = 30;

export const FACEBOOK_PHOTOS = 30;
export const INSTAGRAM_ITEMS = 10;
/** Telegram and Discord. */
export const ALBUM_ITEMS = 10;
export const TELEGRAM_FILE_MB = 50;
/** A Discord server without boosts. */
export const DISCORD_FILE_MB = 10;
export const MASTODON_ITEMS = 4;
export const BLUESKY_PHOTOS = 4;
export const LINKEDIN_PHOTOS = 20;
export const THREADS_ITEMS = 20;
export const DEV_TAGS = 4;
export const MAX_UNITS = 25;

/** Width / height that Instagram's feed takes. */
export const INSTAGRAM_ASPECT = { min: 0.8, max: 1.91 };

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

/** The first web address in a text, for a link preview. */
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

const graphemes = (text: string) => (typeof Intl !== "undefined" && "Segmenter" in Intl ? [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text)].length : [...text].length);

/** A text's length as its platform counts it, with the limit. */
export function textCount(account: Pick<SocialAccount, "platform" | "limits">, text: string): { used: number; max: number } {
  const { platform, limits } = account;
  const max = limits?.text ?? TEXT_LIMIT[platform];
  if (platform === "youtube") return { used: utf8Bytes(text), max };
  if (platform === "bluesky") return { used: graphemes(text), max };
  // Mastodon counts every link the same, whatever its length.
  if (platform === "mastodon") return { used: graphemes(text.replace(HTTP_URL, "x".repeat(limits?.link ?? 23))), max };
  return { used: [...text].length, max };
}

/**
 * X's own share page with the text ready: the person looks and presses Post. It is the free,
 * official way; X's API charges for every post (docs/Social-X.md).
 */
export const xShareUrl = (text: string) => `https://x.com/intent/tweet?${new URLSearchParams({ text })}`;

/** The language of a text, for the platforms that ask. Arabic lessons are full of English terms, so Arabic counts more. */
export function textLanguage(text: string): string | undefined {
  const arabic = text.match(/\p{Script=Arabic}/gu)?.length ?? 0;
  const latin = text.replace(HTTP_URL, "").match(/\p{Script=Latin}/gu)?.length ?? 0;
  return arabic || latin ? (arabic * 4 >= latin ? "ar" : "en") : undefined;
}

/** Tags typed with commas or new lines, without repeats. */
export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split(/[,،\n]+/)
    .map((t) => t.trim().replace(/^#/, ""))
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()));
}
