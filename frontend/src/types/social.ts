/**
 * Social publishing (docs/Social-Publishing.md). The page plans posts; the Mac app's main process
 * holds the accounts and the queue and does the posting (desktop/src/social/).
 */
export type SocialPlatform = "facebook" | "instagram" | "youtube" | "linkedin" | "threads" | "telegram" | "discord" | "mastodon" | "bluesky" | "wordpress" | "dev";
/** Sign-ins that need an app the studio's owner registers. Meta's brings Facebook Pages and Instagram accounts. */
export type SocialProvider = "meta" | "youtube";
/** What Connect takes: one of those, or a platform that needs nothing registered. */
export type ConnectTarget = SocialProvider | Exclude<SocialPlatform, "facebook" | "instagram" | "youtube">;
export type VideoPrivacy = "public" | "unlisted" | "private";

export interface SocialAccount {
  id: string;
  platform: SocialPlatform;
  name: string;
  connectedAt: string;
  /** What this account's own server allows (Mastodon). */
  limits?: { text: number; media: number; link: number; imageBytes: number | null; videoBytes: number | null };
  /** When a sign-in that cannot be renewed by itself ends, in ms. */
  endsAt?: number;
}

export interface CaptionFile {
  file: string;
  mime: string;
  /** Its language, such as "ar". */
  lang: string;
}

/** A file in the local media store, `<sha256>.<ext>`. */
export interface UnitMedia {
  file: string;
  mime: string;
  caption?: string;
  alt?: string;
  name?: string;
  width?: number;
  height?: number;
  /** A video's subtitles. */
  captions?: CaptionFile;
}

/** One post on one platform. */
export interface SocialUnit {
  id: string;
  kind: "text" | "photos" | "video" | "carousel" | "document" | "article";
  text: string;
  title?: string;
  /** The link to show a preview of, for a post without files. */
  link?: string;
  /** Answers the unit before it, which makes a thread. */
  reply?: boolean;
  /** Instagram: false keeps a Reel out of the profile grid's feed. */
  shareToFeed?: boolean;
  media: UnitMedia[];
  thumbnail?: UnitMedia;
  youtube?: { privacy: VideoPrivacy; categoryId: string; tags: string[]; madeForKids: boolean; synthetic: boolean; notify: boolean; playlistId: string };
  /** Telegram and Discord: arrives without a sound. */
  silent?: boolean;
  /** Mastodon and LinkedIn. "private" is followers or connections only. */
  visibility?: VideoPrivacy;
  /** Mastodon: hides the post behind this line. */
  spoiler?: string;
  lang?: string;
  /** Threads' topic. */
  topic?: string;
  /** WordPress and DEV. */
  article?: { draft: boolean; cover: boolean; tags: string[]; series: string; canonicalUrl: string };
}

export interface SocialPostRequest {
  postId: string;
  title: string;
  targets: { accountId: string; at: number | null; units: SocialUnit[] }[];
}

export type SocialJobState = "waiting" | "running" | "scheduled" | "published" | "failed" | "check" | "missed";

export interface SocialJob {
  id: string;
  postId: string;
  title: string;
  platform: SocialPlatform;
  accountId: string;
  accountName: string;
  at: number | null;
  units: SocialUnit[];
  state: SocialJobState;
  results: { unitId: string; id: string; url: string; scheduled: boolean; warning?: string }[];
  error: string | null;
  attempts: number;
  nextTryAt: number;
  progress: number | null;
  createdAt: number;
  finishedAt?: number;
}

export interface SocialPrefs {
  /** How late a post that this Mac sends may go out by itself. */
  lateMinutes: number;
  keepAwake: boolean;
  /** The linked cloud that lends Instagram its pictures and Threads its files. */
  imageHost: { connectionId: string; clientId: string } | null;
}

export interface SocialApp {
  clientId: string;
  hasSecret: boolean;
  configId: string;
  /** The build brings its own sign-in, so nothing has to be entered. */
  builtIn: boolean;
  redirectUri: string;
}

export interface SocialSnapshot {
  apps: Record<SocialProvider, SocialApp>;
  accounts: SocialAccount[];
  jobs: SocialJob[];
  prefs: SocialPrefs;
  openAtLogin: boolean;
}

export type EditableField = "title" | "text" | "tags" | "privacy";

/** A post that is already on a platform, whichever tool made it. */
export interface LivePost {
  id: string;
  kind: "text" | "photo" | "album" | "video";
  title?: string;
  text: string;
  tags?: string[];
  createdAt: string;
  url: string;
  image: string | null;
  privacy?: string;
  publishAt?: string | null;
  /** null: the platform does not say. */
  stats: { views: number | null; likes: number | null; comments: number | null; shares: number | null };
  can: { edit: EditableField[]; remove: boolean };
  /** The longest text an edit may have, when it is not the platform's usual one. */
  maxText?: number;
}

/** A comment or a reply under a post. */
export interface PostComment {
  id: string;
  author: string;
  text: string;
  createdAt: string;
  likes: number | null;
  mine: boolean;
  /** An answer to another comment. */
  nested: boolean;
  liked?: boolean;
  can: { reply: boolean; like: boolean };
}

export interface Playlist {
  id: string;
  title: string;
}

export interface LivePostPatch {
  title?: string;
  text?: string;
  tags?: string[];
  privacy?: VideoPrivacy;
}

/** By account id. */
export type LiveLibrary = Record<string, { posts: LivePost[]; next: string | null; fetchedAt: number }>;

// ---- The post being written ----

export interface StoredFile {
  file: string;
  mime: string;
  bytes: number;
  width: number | null;
  height: number | null;
}

export interface DraftMedia extends StoredFile {
  id: string;
  kind: "image" | "video" | "document";
  /** Where it came from, shown under it. */
  name: string;
  durationMs: number | null;
  /** Optional. Facebook, Telegram and WordPress show it with the picture. */
  caption: string;
  /** Describes a picture for people who cannot see it. */
  alt: string;
  /** A video's title on YouTube and Facebook. */
  title: string;
  /** Carries the AI badge, so YouTube's "altered or synthetic content" starts ticked. */
  synthetic: boolean;
  thumb: string | null;
  /** A JPEG for Instagram, when this file is not one it takes (GIF, too wide or too tall). */
  instagram?: StoredFile;
  /** A JPEG under 2 MB for Bluesky, when this picture is larger or a GIF. */
  small?: StoredFile;
  /** A video's subtitles, for YouTube and Bluesky. */
  captions?: CaptionFile & { name: string };
}

export interface TargetSettings {
  on: boolean;
  /** Its own text; null uses the post's. */
  text: string | null;
  /** Media left out on this account. */
  without: string[];
  /** Its own time in ms; null uses the post's. */
  at: number | null;
  /** Adds the pictures' captions to the text, where the platform has no captions of its own. */
  captionsInText: boolean;
  shareToFeed: boolean;
  privacy: VideoPrivacy;
  categoryId: string;
  tags: string;
  madeForKids: boolean;
  /** null: as the video's own badge says. */
  synthetic: boolean | null;
  notify: boolean;
  /** YouTube: a picture of this post used as the video's thumbnail. */
  thumbnailId: string | null;
  /** YouTube. */
  playlistId: string;
  /** WordPress and DEV; null takes the text's first line. */
  title: string | null;
  draft: boolean;
  /** WordPress: the first picture is the article's own, not part of its body. */
  cover: boolean;
  /** DEV. */
  series: string;
  canonicalUrl: string;
  /** Mastodon. */
  spoiler: string;
  /** Threads. */
  topic: string;
  /** Telegram and Discord. */
  silent: boolean;
}

export interface PostDraft {
  id: string;
  text: string;
  media: DraftMedia[];
  /** ms; null posts at once. */
  at: number | null;
  /** By account id. */
  targets: Record<string, TargetSettings>;
  /** Its own text for X, which gets it through a share link; null uses the post's. */
  xText: string | null;
}
