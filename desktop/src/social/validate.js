"use strict";

/**
 * Checks what the page asks to post. The page plans the posts and explains the platforms' limits;
 * this keeps anything malformed out of the queue, which survives restarts and posts on its own.
 */

const { connector } = require("./connectors");

const FILE = /^[0-9a-f]{64}\.[a-z0-9]{2,5}$/;
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const MIMES = ["image/jpeg", "image/png", "image/gif", "image/webp", "video/mp4", "video/quicktime", "video/webm", "application/pdf"];
const KINDS = ["text", "photos", "video", "carousel", "document", "article"];
const PRIVACY = ["public", "unlisted", "private"];
const MAX_UNITS = 25;
const YEAR = 366 * 24 * 3600 * 1000;

const refuse = (why) => {
  throw new Error(`Refused: ${why}.`);
};
const text = (v, max, what) => (v === undefined || v === null ? "" : typeof v === "string" && v.length <= max ? v : refuse(`${what} is not valid`));

const LANG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;
const size = (n) => (Number.isFinite(n) && n > 0 && n < 100_000 ? n : undefined);

function media(m) {
  if (!m || typeof m !== "object" || !FILE.test(String(m.file)) || !MIMES.includes(m.mime)) refuse("a file is not from the media store");
  const out = { file: m.file, mime: m.mime, caption: text(m.caption, 2200, "a caption"), alt: text(m.alt, 1500, "an image description") };
  if (m.name) out.name = text(m.name, 200, "a file's name");
  if (size(m.width) && size(m.height)) Object.assign(out, { width: m.width, height: m.height });
  if (m.captions) {
    if (!FILE.test(String(m.captions.file)) || m.captions.mime !== "text/vtt" || !LANG.test(String(m.captions.lang))) refuse("the subtitles are not valid");
    out.captions = { file: m.captions.file, mime: "text/vtt", lang: m.captions.lang };
  }
  return out;
}

const web = (value, what) => (/^https?:\/\/\S{1,2000}$/.test(String(value)) && URL.canParse(value) ? value : refuse(`${what} is not valid`));
const tagList = (tags, max) => (Array.isArray(tags) ? tags : []).filter((t) => typeof t === "string" && t.trim()).map((t) => t.trim().slice(0, 100)).slice(0, max);

function unit(u, platform) {
  const { rules, textLimit, tagLimit } = connector(platform);
  if (!u || typeof u !== "object" || !ID.test(String(u.id))) refuse("a post has no id");
  if (!KINDS.includes(u.kind)) refuse("a post has an unknown kind");
  if (!rules.kinds.includes(u.kind)) refuse(`${platform} does not take this kind of post`);
  const files = (Array.isArray(u.media) ? u.media : []).map(media);
  if (files.length > rules.max) refuse("a post has too many files");
  const videos = files.filter((f) => f.mime.startsWith("video/")).length;
  const documents = files.filter((f) => f.mime === "application/pdf").length;
  // Each platform counts in its own way (letters, graphemes, bytes), so this only stops what cannot be meant.
  const body = text(u.text, textLimit * 8, "the text");
  if (u.kind === "text" && (files.length || !body.trim())) refuse("a text post needs text and no files");
  if (!["text", "article"].includes(u.kind) && !files.length) refuse("a post has no files");
  if (u.kind === "photos" && videos) refuse("a picture post holds a video");
  if (u.kind === "video" && (files.length !== 1 || !videos)) refuse("a video post needs one video");
  if (u.kind === "document" ? documents !== files.length : documents && u.kind !== "article") refuse("a document has to be posted on its own");
  const out = { id: u.id, kind: u.kind, text: body, media: files };
  if (u.title) out.title = text(u.title, 255, "the title");
  if (u.link) out.link = web(u.link, "the link");
  if (u.reply === true) out.reply = true;
  if (u.shareToFeed === false) out.shareToFeed = false;
  if (u.silent === true) out.silent = true;
  if (PRIVACY.includes(u.visibility)) out.visibility = u.visibility;
  if (u.spoiler) out.spoiler = text(u.spoiler, 500, "the content warning");
  if (u.lang) out.lang = LANG.test(String(u.lang)) ? u.lang : refuse("the language is not valid");
  if (u.topic) out.topic = /^[^.&\n]{1,50}$/.test(String(u.topic)) ? u.topic : refuse("the topic is not valid");
  if (u.thumbnail) out.thumbnail = media(u.thumbnail);
  if (u.kind === "article") {
    const a = u.article || {};
    if (!out.title || !out.title.trim()) refuse("an article needs a title");
    if (!body.trim() && !files.length) refuse("an article is empty");
    out.article = { draft: a.draft === true, cover: a.cover !== false, tags: tagList(a.tags, tagLimit || 30), series: text(a.series, 100, "the series"), canonicalUrl: a.canonicalUrl ? web(a.canonicalUrl, "the original address") : "" };
  }
  if (platform === "youtube") {
    const y = u.youtube || {};
    if (!out.title || !out.title.trim() || out.title.length > 100 || /[<>]/.test(out.title)) refuse("YouTube needs a title of up to 100 characters without < or >");
    out.youtube = {
      privacy: PRIVACY.includes(y.privacy) ? y.privacy : "private",
      categoryId: /^\d{1,3}$/.test(String(y.categoryId)) ? String(y.categoryId) : "27",
      tags: tagList(y.tags, 60),
      madeForKids: y.madeForKids === true,
      synthetic: y.synthetic === true,
      notify: y.notify !== false,
      playlistId: ID.test(String(y.playlistId || "")) ? y.playlistId : "",
    };
  }
  return out;
}

/** A time to post at in ms, or null for now. */
function when(at, now) {
  if (at === null || at === undefined) return null;
  if (typeof at !== "number" || !Number.isFinite(at) || at < now - 60_000 || at > now + YEAR) refuse("the time is in the past or more than a year away");
  return Math.round(at);
}

/** The jobs of one post, one per account. `accounts` are the connected ones. */
function parsePost(value, accounts, now) {
  if (!value || typeof value !== "object" || !ID.test(String(value.postId))) refuse("the post has no id");
  const targets = Array.isArray(value.targets) ? value.targets : [];
  if (!targets.length || targets.length > 20) refuse("no account was picked");
  const seen = new Set();
  return targets.map((t) => {
    const account = accounts.find((a) => a.id === (t && t.accountId));
    if (!account || !connector(account.platform)) refuse("an account is not connected");
    if (seen.has(account.id)) refuse("an account is listed twice");
    seen.add(account.id);
    const units = (Array.isArray(t.units) ? t.units : []).map((u) => unit(u, account.platform));
    if (!units.length || units.length > MAX_UNITS) refuse("an account has nothing to post, or too much");
    return { postId: value.postId, title: text(value.title, 200, "the name"), platform: account.platform, accountId: account.id, accountName: account.name, at: when(t.at, now), units };
  });
}

module.exports = { FILE, ID, parsePost, when };
