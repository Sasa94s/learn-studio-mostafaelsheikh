"use strict";

const { PublishError, call, idFrom, jsonBody } = require("../http");
const { bearer, fileName, isVideo, str, typed } = require("./shared");

/**
 * The person's own LinkedIn profile through the self-serve "Share on LinkedIn" product, free. The
 * token comes from LinkedIn's own token generator, because LinkedIn accepts only https return
 * addresses, and lasts 60 days. Reading posts and comments back is closed to self-serve apps, so
 * the studio lists what it sent.
 */

const API = "https://api.linkedin.com";
/** LinkedIn keeps each monthly version for about a year: move this on once a year. */
const VERSION = "202611";
const DAY = 24 * 3600_000;

const headers = async (ctx) => ({ ...bearer(await ctx.accessToken()), "linkedin-version": VERSION, "x-restli-protocol-version": "2.0.0" });
const author = (ctx) => `urn:li:person:${ctx.account.externalId}`;

/** LinkedIn's own text format: these signs mean something there, except # before a word, which is a hashtag. */
const littleText = (text) => text.replace(/[\\|{}@[\]()<>*_~]/g, "\\$&").replace(/#(?![\p{L}\p{N}])/gu, "\\#");

async function connect({ fields, fetch, now }) {
  const token = typed(fields, "token", "The access token", /^[A-Za-z0-9_-]{50,2000}$/);
  const me = (await call(fetch, "LinkedIn", `${API}/v2/userinfo`, { headers: bearer(token) })).json || {};
  return [{ platform: "linkedin", externalId: idFrom("LinkedIn", me.sub), name: String(me.name || "LinkedIn"), handle: "", tokens: { accessToken: token, refreshToken: null, expiresAt: now() + 60 * DAY } }];
}

/** The upload addresses LinkedIn hands out carry their own permission; the token goes to LinkedIn only. */
function uploadUrl(value) {
  if (!/^https:\/\/([a-z0-9-]+\.)*linkedin\.com\//.test(str(value))) throw new PublishError("LinkedIn upload: no upload address was returned.", { retryable: true });
  return value;
}

async function upload(ctx, m, kind) {
  const h = await headers(ctx);
  const file = await ctx.file(m);
  const start = async (extra) => ((await call(ctx.fetch, "LinkedIn upload", `${API}/rest/${kind}s?action=initializeUpload`, jsonBody({ initializeUploadRequest: { owner: author(ctx), ...extra } }, h))).json || {}).value || {};
  if (kind !== "video") {
    const v = await start({});
    await call(ctx.fetch, "LinkedIn upload", uploadUrl(v.uploadUrl), { method: "PUT", headers: { authorization: h.authorization, "content-type": m.mime }, body: file });
    const id = idFrom("LinkedIn upload", v[kind]);
    if (kind === "document") await ready(ctx, h, kind, id);
    return id;
  }
  const v = await start({ fileSizeBytes: file.size, uploadCaptions: false, uploadThumbnail: false });
  const id = idFrom("LinkedIn upload", v.video);
  const parts = [];
  for (const p of v.uploadInstructions || []) {
    const res = await call(ctx.fetch, "LinkedIn upload", uploadUrl(p.uploadUrl), { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: file.slice(p.firstByte, p.lastByte + 1) });
    parts.push(str(res.headers.get("etag")).replace(/^"|"$/g, ""));
    ctx.progress((p.lastByte + 1) / file.size);
  }
  await call(ctx.fetch, "LinkedIn upload", `${API}/rest/videos?action=finalizeUpload`, jsonBody({ finalizeUploadRequest: { video: id, uploadToken: str(v.uploadToken), uploadedPartIds: parts } }, h));
  await ready(ctx, h, kind, id);
  return id;
}

async function ready(ctx, h, kind, id) {
  for (let i = 0; i < 120; i++) {
    const { status } = (await call(ctx.fetch, "LinkedIn upload", `${API}/rest/${kind}s/${encodeURIComponent(id)}`, { headers: h })).json || {};
    if (status === "AVAILABLE") return;
    if (status === "PROCESSING_FAILED") throw new PublishError("LinkedIn could not use the file.");
    await ctx.sleep(Math.min(15_000, 2000 + i * 500));
  }
  throw new PublishError("LinkedIn is still processing the file. Try again in a few minutes.", { retryable: true });
}

async function publish(ctx, unit) {
  const kind = unit.kind === "document" ? "document" : unit.media[0] && isVideo(unit.media[0]) ? "video" : "image";
  const files = [];
  for (const m of unit.media) files.push({ id: await upload(ctx, m, kind), altText: m.alt || m.caption || undefined });
  let content;
  if (files.length > 1) content = { multiImage: { images: files } };
  else if (files.length) content = { media: { id: files[0].id, ...(kind === "image" ? { altText: files[0].altText } : { title: unit.title || fileName(unit.media[0]) }) } };
  else if (unit.link) content = { article: { source: unit.link, title: new URL(unit.link).host } };
  const body = {
    author: author(ctx),
    commentary: littleText(unit.text),
    visibility: unit.visibility === "private" ? "CONNECTIONS" : "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
    ...(content ? { content } : {}),
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };
  const res = await call(ctx.fetch, "LinkedIn post", `${API}/rest/posts`, jsonBody(body, await headers(ctx)), { commit: true });
  const id = idFrom("LinkedIn post", res.headers.get("x-restli-id"), true);
  return { id, url: `https://www.linkedin.com/feed/update/${id}/`, scheduled: false };
}

module.exports = {
  rules: { max: 20, kinds: ["text", "photos", "video", "document"] },
  textLimit: 3000,
  remembers: true,
  editable: ["text"],
  connect,
  publish,
  library: {
    async update(ctx, post, patch) {
      const init = jsonBody({ patch: { $set: { commentary: littleText(patch.text) } } }, { ...(await headers(ctx)), "x-restli-method": "PARTIAL_UPDATE" });
      await call(ctx.fetch, "LinkedIn", `${API}/rest/posts/${encodeURIComponent(post.id)}`, init);
      return { ...post, text: patch.text };
    },
    async remove(ctx, post) {
      await call(ctx.fetch, "LinkedIn", `${API}/rest/posts/${encodeURIComponent(post.id)}`, { method: "DELETE", headers: await headers(ctx) });
    },
  },
  littleText,
};
