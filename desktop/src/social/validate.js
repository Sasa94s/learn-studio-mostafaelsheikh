"use strict";

/**
 * Checks what the page asks to post. The page plans the posts and explains the platforms' limits;
 * this keeps anything malformed out of the queue, which survives restarts and posts on its own.
 */

const PLATFORMS = ["facebook", "instagram", "x", "youtube"];
const FILE = /^[0-9a-f]{64}\.[a-z0-9]{2,5}$/;
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const MIMES = ["image/jpeg", "image/png", "image/gif", "image/webp", "video/mp4", "video/quicktime", "video/webm"];
const PRIVACY = ["public", "unlisted", "private"];
/** How many files one post takes. */
const MAX_MEDIA = { facebook: 30, instagram: 10, x: 4, youtube: 1 };
const MAX_UNITS = 25;
const YEAR = 366 * 24 * 3600 * 1000;

const refuse = (why) => {
  throw new Error(`Refused: ${why}.`);
};
const text = (v, max, what) => (v === undefined || v === null ? "" : typeof v === "string" && v.length <= max ? v : refuse(`${what} is not valid`));

function media(m) {
  if (!m || typeof m !== "object" || !FILE.test(String(m.file)) || !MIMES.includes(m.mime)) refuse("a file is not from the media store");
  return { file: m.file, mime: m.mime, caption: text(m.caption, 2200, "a caption"), alt: text(m.alt, 1000, "an image description") };
}

function unit(u, platform) {
  if (!u || typeof u !== "object" || !ID.test(String(u.id))) refuse("a post has no id");
  if (!["text", "photos", "video", "carousel"].includes(u.kind)) refuse("a post has an unknown kind");
  const files = (Array.isArray(u.media) ? u.media : []).map(media);
  if (files.length > MAX_MEDIA[platform]) refuse("a post has too many files");
  const videos = files.filter((f) => f.mime.startsWith("video/")).length;
  const body = text(u.text, 63_206, "the text");
  if (u.kind === "text" && (files.length || !body.trim())) refuse("a text post needs text and no files");
  if (u.kind !== "text" && !files.length) refuse("a post has no files");
  if (u.kind === "photos" && videos) refuse("a picture post holds a video");
  if (u.kind === "video" && (files.length !== 1 || !videos)) refuse("a video post needs one video");
  if (u.kind === "carousel" && platform !== "instagram") refuse("only Instagram has carousels");
  if (platform === "youtube" && u.kind !== "video") refuse("YouTube takes videos only");
  if (platform === "instagram" && u.kind === "text") refuse("Instagram needs a picture or a video");
  const out = { id: u.id, kind: u.kind, text: body, media: files };
  if (u.title) out.title = text(u.title, 255, "the title");
  if (u.link) out.link = /^https?:\/\/\S{1,2000}$/.test(u.link) ? u.link : refuse("the link is not valid");
  if (u.reply === true) out.reply = true;
  if (u.shareToFeed === false) out.shareToFeed = false;
  if (u.thumbnail) out.thumbnail = media(u.thumbnail);
  if (platform === "youtube") {
    const y = u.youtube || {};
    if (!out.title || !out.title.trim() || out.title.length > 100 || /[<>]/.test(out.title)) refuse("YouTube needs a title of up to 100 characters without < or >");
    out.youtube = {
      privacy: PRIVACY.includes(y.privacy) ? y.privacy : "private",
      categoryId: /^\d{1,3}$/.test(String(y.categoryId)) ? String(y.categoryId) : "27",
      tags: (Array.isArray(y.tags) ? y.tags : []).filter((t) => typeof t === "string" && t.trim()).map((t) => t.slice(0, 100)).slice(0, 60),
      madeForKids: y.madeForKids === true,
      synthetic: y.synthetic === true,
      notify: y.notify !== false,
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
    if (!account || !PLATFORMS.includes(account.platform)) refuse("an account is not connected");
    if (seen.has(account.id)) refuse("an account is listed twice");
    seen.add(account.id);
    const units = (Array.isArray(t.units) ? t.units : []).map((u) => unit(u, account.platform));
    if (!units.length || units.length > MAX_UNITS) refuse("an account has nothing to post, or too much");
    return { postId: value.postId, title: text(value.title, 200, "the name"), platform: account.platform, accountId: account.id, accountName: account.name, at: when(t.at, now), units };
  });
}

module.exports = { PLATFORMS, FILE, ID, parsePost, when };
