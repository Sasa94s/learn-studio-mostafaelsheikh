/**
 * Social publishing (docs/Social-Publishing.md). The page plans posts; the Mac app's main process
 * holds the accounts and the queue and does the posting (desktop/src/social/).
 */
export type SocialPlatform = "facebook" | "instagram" | "x" | "youtube";
/** One sign-in each. Meta's brings Facebook Pages and Instagram accounts. */
export type SocialProvider = "meta" | "x" | "youtube";
export type VideoPrivacy = "public" | "unlisted" | "private";

export interface SocialAccount {
  id: string;
  platform: SocialPlatform;
  name: string;
  connectedAt: string;
}

/** A file in the local media store, `<sha256>.<ext>`. */
export interface UnitMedia {
  file: string;
  mime: string;
  caption?: string;
  alt?: string;
}

/** One post on one platform. */
export interface SocialUnit {
  id: string;
  kind: "text" | "photos" | "video" | "carousel";
  text: string;
  title?: string;
  /** Facebook's link preview, for a post without files. */
  link?: string;
  /** X: answers the unit before it, which makes a thread. */
  reply?: boolean;
  /** Instagram: false keeps a Reel out of the profile grid's feed. */
  shareToFeed?: boolean;
  media: UnitMedia[];
  thumbnail?: UnitMedia;
  youtube?: { privacy: VideoPrivacy; categoryId: string; tags: string[]; madeForKids: boolean; synthetic: boolean; notify: boolean };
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
  /** How late an Instagram or X post may go out by itself. */
  lateMinutes: number;
  keepAwake: boolean;
  /** The linked cloud that lends Instagram its pictures. */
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
  can: { edit: EditableField[]; remove: boolean; editUntil?: number };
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
  kind: "image" | "video";
  /** Where it came from, shown under it. */
  name: string;
  durationMs: number | null;
  /** Optional. Facebook shows it under the picture; the other platforms cannot. */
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
  /** X Premium: longer posts. */
  premium: boolean;
  privacy: VideoPrivacy;
  categoryId: string;
  tags: string;
  madeForKids: boolean;
  /** null: as the video's own badge says. */
  synthetic: boolean | null;
  notify: boolean;
  /** YouTube: a picture of this post used as the video's thumbnail. */
  thumbnailId: string | null;
}

export interface PostDraft {
  id: string;
  text: string;
  media: DraftMedia[];
  /** ms; null posts at once. */
  at: number | null;
  /** By account id. */
  targets: Record<string, TargetSettings>;
}
