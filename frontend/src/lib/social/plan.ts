/**
 * Turns the post being written into what each account will get: which posts, with which files and
 * text, what is wrong, and what the person should know. Pure; the Mac app posts exactly these
 * units, so what the screen lists before publishing is what goes out.
 */
import type { DraftMedia, PostDraft, SocialAccount, SocialPostRequest, SocialUnit, StoredFile, TargetSettings, UnitMedia } from "@/types/social";
import {
  FACEBOOK_PHOTOS,
  INSTAGRAM_HASHTAGS,
  INSTAGRAM_ITEMS,
  MAX_UNITS,
  X_PHOTOS,
  X_PRICE,
  YOUTUBE_TAGS,
  YOUTUBE_TITLE,
  firstUrl,
  hasLink,
  parseTags,
  platformLabel,
  textCount,
} from "./limits";

export interface TargetPlan {
  account: SocialAccount;
  at: number | null;
  units: SocialUnit[];
  /** Any of these stops the whole post. */
  errors: string[];
  notes: string[];
  /** X only, in US dollars, before media processing changes. */
  cost: number;
}

export interface PlanContext {
  now: number;
  /** A linked cloud was picked to lend Instagram its pictures. */
  imageHost: boolean;
}

export function defaultTarget(): TargetSettings {
  return {
    on: true,
    text: null,
    without: [],
    at: null,
    captionsInText: false,
    shareToFeed: true,
    premium: false,
    privacy: "public",
    categoryId: "27",
    tags: "",
    madeForKids: false,
    synthetic: null,
    notify: true,
    thumbnailId: null,
  };
}

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `p${Date.now()}${Math.random().toString(36).slice(2)}`);

export function emptyDraft(): PostDraft {
  return { id: newId(), text: "", media: [], at: null, targets: {} };
}

const upload = (m: DraftMedia, file: StoredFile = m): UnitMedia => ({
  file: file.file,
  mime: file.mime,
  ...(m.caption.trim() ? { caption: m.caption.trim() } : {}),
  ...(m.kind === "image" && m.alt.trim() ? { alt: m.alt.trim() } : {}),
});

const chunk = <T>(list: T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const join = (...parts: string[]) => parts.map((p) => p.trim()).filter(Boolean).join("\n\n");
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const seconds = (m: DraftMedia) => (m.durationMs ?? 0) / 1000;

type Draft = Omit<SocialUnit, "id">;
interface Parts {
  units: Draft[];
  errors: string[];
  notes: string[];
}

function facebook(media: DraftMedia[], text: string): Parts {
  const photos = media.filter((m) => m.kind === "image");
  const videos = media.filter((m) => m.kind === "video");
  const units: Draft[] = chunk(photos, FACEBOOK_PHOTOS).map((group, i) => ({ kind: "photos", text: i ? "" : text, media: group.map((m) => upload(m, m.mime === "image/gif" ? m.instagram : undefined)) }));
  for (const v of videos) units.push({ kind: "video", text: v.caption.trim() || text, ...(v.title.trim() ? { title: v.title.trim().slice(0, 255) } : {}), media: [upload(v)] });
  const notes: string[] = [];
  if (videos.length && units.length > 1) notes.push(`A Facebook post holds pictures or one video, so this becomes ${units.length} posts.`);
  if (!media.length) {
    const link = firstUrl(text);
    units.push({ kind: "text", text, ...(link ? { link } : {}), media: [] });
  }
  return { units, errors: [], notes };
}

function instagram(media: DraftMedia[], text: string, s: TargetSettings, ctx: PlanContext): Parts {
  const errors: string[] = [];
  const notes: string[] = [];
  if (!media.length) return { units: [], errors: ["Instagram needs a picture or a video."], notes };
  const groups = chunk(media, INSTAGRAM_ITEMS);
  if (groups.length > 1) notes.push(`A carousel holds ${INSTAGRAM_ITEMS} items, so this becomes ${groups.length} posts.`);
  const units: Draft[] = groups.map((g, i) => {
    const captions = s.captionsInText ? g.map((m) => m.caption).join("\n") : "";
    const files = g.map((m) => upload(m, m.instagram));
    const body = join(i ? "" : text, captions);
    if (g.length === 1) return g[0].kind === "video" ? { kind: "video", text: body, media: files, shareToFeed: s.shareToFeed } : { kind: "photos", text: body, media: files };
    return { kind: g.every((m) => m.kind === "image") ? "photos" : "carousel", text: body, media: files };
  });
  if (media.some((m) => m.kind === "image") && !ctx.imageHost) errors.push("Instagram fetches pictures from a web address. Pick a linked cloud for that under Accounts.");
  for (const g of groups)
    for (const v of g.filter((m) => m.kind === "video")) {
      const max = g.length > 1 ? 60 : 15 * 60;
      if (v.durationMs && (seconds(v) < 3 || seconds(v) > max)) errors.push(`"${v.name}" is ${Math.round(seconds(v))} s long. Instagram takes 3 s to ${g.length > 1 ? "60 s in a carousel" : "15 minutes"}.`);
    }
  if ((text.match(/#[\p{L}\p{N}_]+/gu) ?? []).length > INSTAGRAM_HASHTAGS) errors.push(`Instagram takes up to ${INSTAGRAM_HASHTAGS} hashtags.`);
  if (firstUrl(text)) notes.push("Links in an Instagram caption cannot be clicked.");
  return { units, errors, notes };
}

function x(media: DraftMedia[], text: string, s: TargetSettings): Parts {
  // A post holds up to four pictures, or one GIF, or one video.
  const groups: DraftMedia[][] = [];
  for (const m of media) {
    const photo = m.kind === "image" && m.mime !== "image/gif";
    const last = groups[groups.length - 1];
    if (photo && last && last.length < X_PHOTOS && last[0].kind === "image" && last[0].mime !== "image/gif") last.push(m);
    else groups.push([m]);
  }
  const errors: string[] = [];
  const notes: string[] = [];
  if (groups.length > 1) notes.push(`A post on X holds ${X_PHOTOS} pictures or one video, so this becomes a thread of ${groups.length} posts.`);
  const units: Draft[] = (groups.length ? groups : [[]]).map((g, i) => ({
    kind: !g.length ? "text" : g[0].kind === "video" ? "video" : "photos",
    text: join(i ? "" : text, s.captionsInText ? g.map((m) => m.caption).join("\n") : ""),
    media: g.map((m) => upload(m)),
    ...(i ? { reply: true } : {}),
  }));
  for (const m of media) {
    if (m.kind === "video" && m.durationMs && seconds(m) > (s.premium ? 125 : 20) * 60) errors.push(`"${m.name}" is longer than X takes (${s.premium ? 125 : 20} minutes).`);
    if (m.mime === "image/gif" && m.bytes > 15 * 1024 ** 2) errors.push(`"${m.name}" is over X's 15 MB for a GIF.`);
  }
  return { units, errors, notes };
}

function youtube(media: DraftMedia[], text: string, s: TargetSettings, scheduled: boolean): Parts {
  const videos = media.filter((m) => m.kind === "video");
  const thumbnail = media.find((m) => m.id === s.thumbnailId && m.kind === "image");
  const errors: string[] = [];
  const notes: string[] = [];
  if (!videos.length) return { units: [], errors: ["YouTube's API takes videos only. Turn it off for this post, or add a video."], notes };
  const left = media.filter((m) => m.kind === "image" && m !== thumbnail).length;
  if (left) notes.push(`${plural(left, "picture")} will not go to YouTube.`);
  if (videos.length > 1) notes.push(`Each video is uploaded on its own: ${videos.length} videos.`);
  if (scheduled && s.privacy !== "public") notes.push("A scheduled video becomes public at its time.");
  if (videos.some((v) => seconds(v) > 15 * 60)) notes.push("Videos over 15 minutes need a channel with a verified phone.");
  const tags = parseTags(s.tags);
  if (tags.reduce((n, t) => n + t.length + (t.includes(" ") ? 2 : 0) + 1, 0) > YOUTUBE_TAGS) errors.push(`The tags are over YouTube's ${YOUTUBE_TAGS} characters.`);
  const units: Draft[] = videos.map((v) => {
    const title = v.title.trim();
    if (!title) errors.push(`"${v.name}" needs a title for YouTube.`);
    else if ([...title].length > YOUTUBE_TITLE) errors.push(`The title of "${v.name}" is over ${YOUTUBE_TITLE} characters.`);
    if (/[<>]/.test(title + text + v.caption)) errors.push("YouTube does not take < or > in a title or description.");
    return {
      kind: "video",
      title,
      text: join(v.caption, text),
      media: [upload(v)],
      ...(thumbnail ? { thumbnail: upload(thumbnail) } : {}),
      youtube: { privacy: s.privacy, categoryId: s.categoryId, tags, madeForKids: s.madeForKids, synthetic: s.synthetic ?? v.synthetic, notify: s.notify },
    };
  });
  return { units, errors, notes };
}

/** What one account gets. */
export function planTarget(draft: PostDraft, account: SocialAccount, settings: TargetSettings, ctx: PlanContext): TargetPlan {
  const { platform } = account;
  const text = (settings.text ?? draft.text).trim();
  const media = draft.media.filter((m) => !settings.without.includes(m.id));
  const at = settings.at ?? draft.at;
  const parts =
    platform === "facebook" ? facebook(media, text) : platform === "instagram" ? instagram(media, text, settings, ctx) : platform === "x" ? x(media, text, settings) : youtube(media, text, settings, at !== null);
  const errors = [...parts.errors];
  const notes = [...parts.notes];
  if (parts.units.length === 1 && parts.units[0].kind === "text" && !text) errors.push("Write a text, or add a picture or a video.");
  for (const u of parts.units) {
    const { used, max } = textCount(platform, u.text, settings.premium);
    if (used > max) errors.push(`The text is ${used - max} over ${platformLabel(platform)}'s ${max}${platform === "youtube" ? " bytes (an Arabic letter takes two)" : ""}. Write its own shorter text.`);
  }
  if (parts.units.length > MAX_UNITS) errors.push(`This would make ${parts.units.length} posts; one go takes up to ${MAX_UNITS}.`);
  if (at !== null && at < ctx.now) errors.push("The time has passed.");
  if (at !== null && (platform === "instagram" || platform === "x")) notes.push(`${platformLabel(platform)} has no scheduling for apps: the Mac app posts it at that time, so the Mac must be on, awake and online.`);
  const cost = platform === "x" ? parts.units.reduce((n, u) => n + (hasLink(u.text) ? X_PRICE.postWithLink : X_PRICE.post) + u.media.length * X_PRICE.media, 0) : 0;
  return { account, at, units: parts.units.map((u, i) => ({ id: `u${i + 1}`, ...u })), errors: [...new Set(errors)], notes, cost };
}

/** The accounts that are on, each with its plan. */
export function planPost(draft: PostDraft, accounts: SocialAccount[], ctx: PlanContext): TargetPlan[] {
  return accounts.filter((a) => draft.targets[a.id]?.on).map((a) => planTarget(draft, a, draft.targets[a.id], ctx));
}

/** A name for the queue: the first line of the text, or of a video's title. */
export function postTitle(draft: PostDraft): string {
  const line = [draft.text, ...draft.media.map((m) => m.title || m.name)].map((t) => t.trim().split("\n")[0]).find(Boolean) ?? "Post";
  return [...line].slice(0, 80).join("");
}

export function postRequest(draft: PostDraft, plans: TargetPlan[]): SocialPostRequest {
  return { postId: draft.id, title: postTitle(draft), targets: plans.map((p) => ({ accountId: p.account.id, at: p.at, units: p.units })) };
}

/** "3 pictures", "1 video": what a unit holds. */
export function describeUnit(u: SocialUnit): string {
  const videos = u.media.filter((m) => m.mime.startsWith("video/")).length;
  const pictures = u.media.length - videos;
  const files = [pictures ? plural(pictures, "picture") : "", videos ? plural(videos, "video") : ""].filter(Boolean).join(" and ");
  return files || "Text only";
}

const DRAFT_VERSION = 1;

export function serializeDraft(draft: PostDraft): string {
  return JSON.stringify({ version: DRAFT_VERSION, draft });
}

/** A saved draft, or null when it is missing or not one of ours. */
export function parseDraft(raw: string | null): PostDraft | null {
  if (!raw) return null;
  try {
    const { version, draft } = JSON.parse(raw) as { version: number; draft: PostDraft };
    if (version !== DRAFT_VERSION || typeof draft.id !== "string" || typeof draft.text !== "string" || !Array.isArray(draft.media)) return null;
    const media = draft.media.filter((m) => m && typeof m.id === "string" && /^[0-9a-f]{64}\.[a-z0-9]{2,5}$/.test(m.file) && (m.kind === "image" || m.kind === "video"));
    const targets = Object.fromEntries(Object.entries(draft.targets ?? {}).map(([id, t]) => [id, { ...defaultTarget(), ...t }]));
    return { id: draft.id, text: draft.text, media, at: typeof draft.at === "number" ? draft.at : null, targets };
  } catch {
    return null;
  }
}

