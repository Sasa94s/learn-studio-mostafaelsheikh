/**
 * Turns the post being written into what each account will get: which posts, with which files and
 * text, what is wrong, and what the person should know. Pure; the Mac app posts exactly these
 * units, so what the screen lists before publishing is what goes out.
 */
import type { DraftMedia, PostDraft, SocialAccount, SocialPlatform, SocialPostRequest, SocialUnit, StoredFile, TargetSettings, UnitMedia } from "@/types/social";
import {
  ALBUM_ITEMS,
  BLUESKY_PHOTOS,
  DEV_TAGS,
  DISCORD_FILE_MB,
  FACEBOOK_PHOTOS,
  INSTAGRAM_HASHTAGS,
  INSTAGRAM_ITEMS,
  LINKEDIN_PHOTOS,
  MASTODON_ITEMS,
  MAX_UNITS,
  TELEGRAM_CAPTION,
  TELEGRAM_FILE_MB,
  THREADS_ITEMS,
  YOUTUBE_TAGS,
  YOUTUBE_TITLE,
  firstUrl,
  parseTags,
  platformInfo,
  textCount,
  textLanguage,
} from "./limits";

export interface TargetPlan {
  account: SocialAccount;
  at: number | null;
  units: SocialUnit[];
  /** Any of these stops the whole post. */
  errors: string[];
  notes: string[];
}

export interface PlanContext {
  now: number;
  /** A linked cloud was picked to lend files to Instagram and Threads. */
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
    privacy: "public",
    categoryId: "27",
    tags: "",
    madeForKids: false,
    synthetic: null,
    notify: true,
    thumbnailId: null,
    playlistId: "",
    title: null,
    draft: false,
    cover: true,
    series: "",
    canonicalUrl: "",
    spoiler: "",
    topic: "",
    silent: false,
  };
}

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `p${Date.now()}${Math.random().toString(36).slice(2)}`);

export function emptyDraft(): PostDraft {
  return { id: newId(), text: "", media: [], at: null, targets: {}, xText: null };
}

const upload = (m: DraftMedia, file: StoredFile = m): UnitMedia => ({
  file: file.file,
  mime: file.mime,
  ...(m.caption.trim() ? { caption: m.caption.trim() } : {}),
  ...(m.kind === "image" && m.alt.trim() ? { alt: m.alt.trim() } : {}),
  ...(m.kind === "document" ? { name: m.name } : {}),
  ...(file.width && file.height ? { width: file.width, height: file.height } : {}),
  ...(m.captions ? { captions: { file: m.captions.file, mime: m.captions.mime, lang: m.captions.lang } } : {}),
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

interface Shape {
  /** Files one post holds. */
  max: number;
  /** Pictures and videos may share a post. */
  mixed: boolean;
  /** An animated GIF cannot share a post with others. */
  gifAlone: boolean;
  /** Posts after the first answer it. */
  thread: boolean;
  /** Sends another file than the usual one. */
  file?: (m: DraftMedia) => StoredFile | undefined;
}

/** Splits files into the posts a platform makes of them, in their order. */
function split(media: DraftMedia[], text: string, s: TargetSettings, shape: Shape): Draft[] {
  const type = (m: DraftMedia) => (m.kind === "document" ? "document" : shape.gifAlone && m.mime === "image/gif" ? "gif" : shape.mixed ? "file" : m.kind);
  const groups: DraftMedia[][] = [];
  for (const m of media) {
    const last = groups[groups.length - 1];
    const joins = last && last.length < shape.max && type(last[0]) === type(m) && type(m) !== "gif" && (shape.mixed || m.kind !== "video");
    if (joins) last.push(m);
    else groups.push([m]);
  }
  if (!groups.length) {
    const link = firstUrl(text);
    return [{ kind: "text", text, ...(link ? { link } : {}), media: [] }];
  }
  return groups.map((g, i) => ({
    kind: g[0].kind === "document" ? "document" : g.every((m) => m.kind === "image") ? "photos" : g.length === 1 ? "video" : "carousel",
    text: join(i ? "" : text, s.captionsInText ? g.map((m) => m.caption).join("\n") : ""),
    media: g.map((m) => upload(m, shape.file?.(m))),
    ...(i && shape.thread ? { reply: true } : {}),
  }));
}

const tooBig = (media: DraftMedia[], mb: number) => media.filter((m) => m.bytes > mb * 1024 ** 2);
const notMp4 = (media: DraftMedia[], label: string) => media.filter((m) => m.kind === "video" && m.mime !== "video/mp4").map((m) => `"${m.name}" is not an MP4, which is all ${label} takes. Export it as MP4 and add that.`);

function telegram(media: DraftMedia[], text: string, s: TargetSettings): Parts {
  const units = split(media, text, s, { max: ALBUM_ITEMS, mixed: true, gifAlone: true, thread: false });
  const errors = tooBig(media, TELEGRAM_FILE_MB).map((m) => `"${m.name}" is over the ${TELEGRAM_FILE_MB} MB a Telegram bot may send.`);
  const notes: string[] = [];
  if (media.length) {
    const [first] = units;
    const captioned = first.media.some((m) => m.caption);
    if (first.media.length === 1 && captioned) first.text = join(text, first.media[0].caption ?? "");
    // Under an album one text shows; with captions on its pictures the post's text needs a message of its own.
    if ((first.media.length > 1 && captioned && text) || [...first.text].length > TELEGRAM_CAPTION) {
      if (first.media.length > 1) first.text = "";
      else first.text = first.media[0].caption ?? "";
      if (text) units.unshift({ kind: "text", text, media: [] });
      notes.push("The text goes first as its own message, and the files follow.");
    }
    for (const m of media) if ([...m.caption.trim()].length > TELEGRAM_CAPTION) errors.push(`The caption of "${m.name}" is over Telegram's ${TELEGRAM_CAPTION} characters.`);
  }
  return { units: units.map((u) => ({ ...u, ...(s.silent ? { silent: true } : {}) })), errors, notes };
}

function discord(media: DraftMedia[], text: string, s: TargetSettings): Parts {
  const units = split(media, text, s, { max: ALBUM_ITEMS, mixed: true, gifAlone: false, thread: false });
  const notes = tooBig(media, DISCORD_FILE_MB).map((m) => `"${m.name}" is over ${DISCORD_FILE_MB} MB. Discord takes it only on a server with boosts.`);
  return { units: units.map((u) => ({ ...u, ...(s.silent ? { silent: true } : {}) })), errors: [], notes };
}

function mastodon(media: DraftMedia[], text: string, s: TargetSettings, account: SocialAccount): Parts {
  const { limits } = account;
  const units = split(media, text, s, { max: limits?.media ?? MASTODON_ITEMS, mixed: false, gifAlone: true, thread: true });
  const errors = media
    .filter((m) => m.bytes > ((m.kind === "video" || m.mime === "image/gif" ? limits?.videoBytes : limits?.imageBytes) ?? Infinity))
    .map((m) => `"${m.name}" is larger than your Mastodon server takes.`);
  const lang = textLanguage(text);
  const extra = { ...(lang ? { lang } : {}), visibility: s.privacy, ...(s.spoiler.trim() ? { spoiler: s.spoiler.trim() } : {}) };
  return { units: units.map((u) => ({ ...u, ...extra })), errors, notes: [] };
}

function bluesky(media: DraftMedia[], text: string, s: TargetSettings): Parts {
  const units = split(media, text, s, { max: BLUESKY_PHOTOS, mixed: false, gifAlone: false, thread: true, file: (m) => m.small });
  const lang = textLanguage(text);
  const notes = media.some((m) => m.mime === "image/gif") ? ["Bluesky has no GIFs: the first picture of it is sent."] : [];
  return { units: units.map((u) => ({ ...u, ...(lang ? { lang } : {}) })), errors: notMp4(media, "Bluesky"), notes };
}

function linkedin(media: DraftMedia[], text: string, s: TargetSettings): Parts {
  const units = split(media, text, s, { max: LINKEDIN_PHOTOS, mixed: false, gifAlone: true, thread: false });
  units.forEach((u, i) => {
    u.visibility = s.privacy === "public" ? "public" : "private";
    // Every LinkedIn document and video is a post of its own, so none is left without words.
    if (i && !u.text) u.text = text;
  });
  const single = units.flatMap((u) => (u.kind === "document" ? u.media.map((m) => ({ ...u, title: m.name, media: [m] })) : [u.kind === "video" ? { ...u, title: media.find((m) => m.file === u.media[0].file)?.title.trim() || undefined } : u]));
  return { units: single, errors: notMp4(media, "LinkedIn"), notes: [] };
}

function threads(media: DraftMedia[], text: string, s: TargetSettings, ctx: PlanContext): Parts {
  const units = split(media, text, s, { max: THREADS_ITEMS, mixed: true, gifAlone: false, thread: true, file: (m) => (m.mime === "image/gif" ? m.instagram : undefined) });
  const topic = s.topic.trim();
  const errors: string[] = [];
  if (topic && !/^[^.&\n]{1,50}$/.test(topic)) errors.push("A Threads topic is up to 50 characters, without a full stop or &.");
  if (media.length && !ctx.imageHost) errors.push("Threads fetches files from a web address. Pick a linked cloud for that under Accounts.");
  for (const m of media) if (seconds(m) > 300) errors.push(`"${m.name}" is longer than the 5 minutes Threads takes.`);
  if (topic) units[0].topic = topic;
  return { units, errors, notes: [] };
}

/** An article's title and what is left of the text. The first line is the title unless one was written. */
export function articleParts(text: string, title: string | null): { title: string; body: string } {
  if (title !== null) return { title: title.trim(), body: text };
  const [first, ...rest] = text.split("\n");
  return { title: [...first.replace(/^#+\s*/, "").trim()].slice(0, 200).join(""), body: rest.join("\n").trim() || text };
}

function article(media: DraftMedia[], text: string, s: TargetSettings, platform: "wordpress" | "dev"): Parts {
  const { title, body } = articleParts(text, s.title);
  const errors: string[] = [];
  const notes: string[] = [];
  const tags = parseTags(s.tags);
  if (!title) errors.push("Write a title for the article.");
  if ([...title].length > (platform === "dev" ? 128 : 250)) errors.push("The title is too long.");
  if (platform === "dev") {
    if (tags.length > DEV_TAGS) errors.push(`DEV takes up to ${DEV_TAGS} tags.`);
    if (tags.some((t) => !/^[\p{L}\p{N}]+$/u.test(t))) errors.push("A tag on DEV is one word of letters and digits.");
    if (s.canonicalUrl.trim() && firstUrl(s.canonicalUrl) !== s.canonicalUrl.trim()) errors.push("The original address must be a full web address.");
    if (media.length) notes.push(`DEV's API takes no files, so ${plural(media.length, "file")} will not go there. Put pictures in the text by their web address.`);
    if (!body.trim()) errors.push("Write a text for the article.");
  }
  const files = platform === "dev" ? [] : media.map((m) => upload(m));
  return { units: [{ kind: "article", title, text: body, media: files, article: { draft: s.draft, cover: s.cover, tags, series: s.series.trim(), canonicalUrl: s.canonicalUrl.trim() } }], errors, notes };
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
      youtube: { privacy: s.privacy, categoryId: s.categoryId, tags, madeForKids: s.madeForKids, synthetic: s.synthetic ?? v.synthetic, notify: s.notify, playlistId: s.playlistId },
    };
  });
  return { units, errors, notes };
}

/** What one account gets. */
export function planTarget(draft: PostDraft, account: SocialAccount, settings: TargetSettings, ctx: PlanContext): TargetPlan {
  const { platform } = account;
  const text = (settings.text ?? draft.text).trim();
  const { label, holds, documents } = platformInfo(platform);
  const picked = draft.media.filter((m) => !settings.without.includes(m.id));
  const media = documents || platform === "dev" ? picked : picked.filter((m) => m.kind !== "document");
  const at = settings.at ?? draft.at;
  const makers: Record<SocialPlatform, () => Parts> = {
    facebook: () => facebook(media, text),
    instagram: () => instagram(media, text, settings, ctx),
    youtube: () => youtube(media, text, settings, at !== null),
    linkedin: () => linkedin(media, text, settings),
    threads: () => threads(media, text, settings, ctx),
    telegram: () => telegram(media, text, settings),
    discord: () => discord(media, text, settings),
    mastodon: () => mastodon(media, text, settings, account),
    bluesky: () => bluesky(media, text, settings),
    wordpress: () => article(media, text, settings, "wordpress"),
    dev: () => article(media, text, settings, "dev"),
  };
  const parts = makers[platform]();
  const errors = [...parts.errors];
  const notes = [...parts.notes];
  if (picked.length > media.length) notes.push(`${label} takes no documents, so ${plural(picked.length - media.length, "document")} will not go there.`);
  if (parts.units.length === 1 && parts.units[0].kind === "text" && !text) errors.push("Write a text, or add a picture or a video.");
  if (parts.units.length > 1 && parts.units.some((u) => u.reply)) notes.push(`This becomes a thread of ${parts.units.length} posts on ${label}.`);
  else if (parts.units.length > 1 && ["telegram", "discord", "linkedin"].includes(platform)) notes.push(`This becomes ${parts.units.length} ${platform === "linkedin" ? "posts" : "messages"} on ${label}.`);
  for (const u of parts.units) {
    const { used, max } = textCount(account, u.text);
    if (used > max) errors.push(`The text is ${used - max} over ${label}'s ${max}${platform === "youtube" ? " bytes (an Arabic letter takes two)" : ""}. Write its own shorter text.`);
  }
  if (parts.units.length > MAX_UNITS) errors.push(`This would make ${parts.units.length} posts; one go takes up to ${MAX_UNITS}.`);
  if (at !== null && at < ctx.now) errors.push("The time has passed.");
  if (at !== null && (!holds || (holds === "single" && parts.units.length > 1))) notes.push(`${label} ${holds ? "does not schedule a thread" : "has no scheduling for apps"}: the Mac app posts it at that time, so the Mac must be on, awake and online.`);
  return { account, at, units: parts.units.map((u, i) => ({ id: `u${i + 1}`, ...u })), errors: [...new Set(errors)], notes };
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
  const documents = u.media.filter((m) => m.mime === "application/pdf").length;
  const pictures = u.media.length - videos - documents;
  const files = [pictures ? plural(pictures, "picture") : "", videos ? plural(videos, "video") : "", documents ? plural(documents, "document") : ""].filter(Boolean).join(" and ");
  if (u.kind === "article") return `${u.article?.draft ? "Draft article" : "Article"}${files ? ` with ${files}` : ""}`;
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
    const media = draft.media.filter((m) => m && typeof m.id === "string" && /^[0-9a-f]{64}\.[a-z0-9]{2,5}$/.test(m.file) && ["image", "video", "document"].includes(m.kind));
    const targets = Object.fromEntries(Object.entries(draft.targets ?? {}).map(([id, t]) => [id, { ...defaultTarget(), ...t }]));
    return { id: draft.id, text: draft.text, media, at: typeof draft.at === "number" ? draft.at : null, targets, xText: typeof draft.xText === "string" ? draft.xText : null };
  } catch {
    return null;
  }
}

