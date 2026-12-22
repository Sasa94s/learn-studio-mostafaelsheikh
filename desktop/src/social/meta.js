"use strict";

const { PublishError, call, form, idFrom } = require("./http");

/**
 * Facebook Pages and Instagram professional accounts, both through Meta's Graph API with the
 * Page's token. A `unit` is one post on the platform (see frontend/src/lib/social/plan.ts).
 */

const VERSION = "v26.0";
const GRAPH = `https://graph.facebook.com/${VERSION}`;
const GRAPH_VIDEO = `https://graph-video.facebook.com/${VERSION}`;
const RUPLOAD = `https://rupload.facebook.com/ig-api-upload/${VERSION}`;

const bearer = (token) => ({ authorization: `Bearer ${token}` });

// ---- Facebook ----

/** Fields that make Facebook hold a post until its time. */
function scheduleFields(at) {
  return at ? { published: "false", scheduled_publish_time: Math.floor(at / 1000) } : {};
}

async function facebookVideo(ctx, unit) {
  const page = ctx.account.externalId;
  const token = await ctx.accessToken();
  const media = unit.media[0];
  const file = await ctx.file(media);
  const url = `${GRAPH_VIDEO}/${page}/videos`;
  const start = (await call(ctx.fetch, "Facebook video", url, { method: "POST", headers: bearer(token), body: form({ upload_phase: "start", file_size: file.size }) })).json || {};
  const session = idFrom("Facebook video", start.upload_session_id);
  const videoId = idFrom("Facebook video", start.video_id);
  let from = Number(start.start_offset);
  let to = Number(start.end_offset);
  while (from < to) {
    const body = new FormData();
    body.set("upload_phase", "transfer");
    body.set("upload_session_id", session);
    body.set("start_offset", String(from));
    body.set("video_file_chunk", file.slice(from, to), "chunk");
    const next = (await call(ctx.fetch, "Facebook video", url, { method: "POST", headers: bearer(token), body })).json || {};
    const nextFrom = Number(next.start_offset);
    if (!Number.isFinite(nextFrom) || nextFrom <= from) throw new PublishError("Facebook video: the upload stopped moving.", { retryable: true });
    from = nextFrom;
    to = Number(next.end_offset);
    ctx.progress(from / file.size);
  }
  const at = await ctx.publishTime();
  await call(
    ctx.fetch,
    "Facebook video",
    url,
    { method: "POST", headers: bearer(token), body: form({ upload_phase: "finish", upload_session_id: session, title: unit.title, description: unit.text, ...scheduleFields(at) }) },
    { commit: true }
  );
  return { id: videoId, url: `https://www.facebook.com/${page}/videos/${videoId}`, scheduled: !!at };
}

async function publishFacebook(ctx, unit) {
  if (unit.kind === "video") return facebookVideo(ctx, unit);
  const page = ctx.account.externalId;
  const token = await ctx.accessToken();
  const later = ctx.mayBeScheduled();
  const photos = [];
  for (const media of unit.media) {
    const body = new FormData();
    body.set("published", "false");
    if (later) body.set("temporary", "true");
    if (media.caption) body.set("caption", media.caption);
    if (media.alt) body.set("alt_text_custom", media.alt);
    body.set("source", await ctx.file(media), media.file);
    const { json } = await call(ctx.fetch, "Facebook photo", `${GRAPH}/${page}/photos`, { method: "POST", headers: bearer(token), body });
    photos.push(idFrom("Facebook photo", json && json.id));
    ctx.progress(photos.length / unit.media.length);
  }
  const at = await ctx.publishTime();
  const fields = { message: unit.text, link: photos.length ? "" : unit.link, ...scheduleFields(at) };
  if (at) fields.unpublished_content_type = "SCHEDULED";
  photos.forEach((id, i) => (fields[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id })));
  const { json } = await call(ctx.fetch, "Facebook post", `${GRAPH}/${page}/feed`, { method: "POST", headers: bearer(token), body: form(fields) }, { commit: true });
  const id = idFrom("Facebook post", json && json.id, true);
  return { id, url: `https://www.facebook.com/${id}`, scheduled: !!at };
}

/** Takes back a post Facebook is holding for later. */
async function cancelFacebook(ctx, result) {
  await call(ctx.fetch, "Facebook", `${GRAPH}/${encodeURIComponent(result.id)}`, { method: "DELETE", headers: bearer(await ctx.accessToken()) });
}

// ---- Instagram ----

/** Meta reads the container on its side; it is ready when FINISHED. */
async function waitForContainer(ctx, token, id) {
  for (let i = 0; i < 90; i++) {
    const { json } = await call(ctx.fetch, "Instagram", `${GRAPH}/${id}?fields=status_code,status`, { headers: bearer(token) });
    const status = json && json.status_code;
    if (status === "FINISHED" || status === "PUBLISHED") return;
    if (status === "ERROR" || status === "EXPIRED") throw new PublishError(`Instagram refused the file: ${String((json && json.status) || status).slice(0, 300)}`);
    await ctx.sleep(Math.min(30_000, 3000 + i * 1000));
  }
  throw new PublishError("Instagram is still processing the file. Try again in a few minutes.", { retryable: true });
}

async function instagramContainer(ctx, token, media, fields, child) {
  const user = ctx.account.externalId;
  const create = async (extra) => {
    const { json } = await call(ctx.fetch, "Instagram", `${GRAPH}/${user}/media`, {
      method: "POST",
      headers: bearer(token),
      body: form({ ...fields, ...extra, ...(child ? { is_carousel_item: "true" } : {}) }),
    });
    return idFrom("Instagram", json && json.id);
  };
  if (!media.mime.startsWith("video/")) {
    // Instagram takes pictures only from a public address, so the file is lent to it through the user's own cloud.
    const id = await create({ image_url: await ctx.publicUrl(media), alt_text: media.alt });
    await waitForContainer(ctx, token, id);
    return id;
  }
  const file = await ctx.file(media);
  const id = await create({ media_type: child ? "VIDEO" : "REELS", upload_type: "resumable" });
  await call(ctx.fetch, "Instagram video", `${RUPLOAD}/${id}`, {
    method: "POST",
    headers: { authorization: `OAuth ${token}`, offset: "0", file_size: String(file.size) },
    body: file,
  });
  await waitForContainer(ctx, token, id);
  return id;
}

async function publishInstagram(ctx, unit) {
  const user = ctx.account.externalId;
  const token = await ctx.accessToken();
  let creation;
  if (unit.media.length === 1) {
    const reel = unit.kind === "video" ? { share_to_feed: unit.shareToFeed === false ? "false" : "true" } : {};
    creation = await instagramContainer(ctx, token, unit.media[0], { caption: unit.text, ...reel }, false);
  } else {
    const children = [];
    for (const media of unit.media) {
      children.push(await instagramContainer(ctx, token, media, {}, true));
      ctx.progress(children.length / (unit.media.length + 1));
    }
    const { json } = await call(ctx.fetch, "Instagram", `${GRAPH}/${user}/media`, {
      method: "POST",
      headers: bearer(token),
      body: form({ media_type: "CAROUSEL", children: children.join(","), caption: unit.text }),
    });
    creation = idFrom("Instagram", json && json.id);
    await waitForContainer(ctx, token, creation);
  }
  const { json } = await call(ctx.fetch, "Instagram post", `${GRAPH}/${user}/media_publish`, { method: "POST", headers: bearer(token), body: form({ creation_id: creation }) }, { commit: true });
  const id = idFrom("Instagram post", json && json.id, true);
  // The post is live whatever this answers; without a link the profile is shown.
  let url = `https://www.instagram.com/${ctx.account.handle || ""}`;
  try {
    const link = (await call(ctx.fetch, "Instagram", `${GRAPH}/${id}?fields=permalink`, { headers: bearer(token) })).json;
    if (link && typeof link.permalink === "string" && link.permalink.startsWith("https://www.instagram.com/")) url = link.permalink;
  } catch {
    // Keep the profile link.
  }
  return { id, url, scheduled: false };
}

module.exports = { VERSION, GRAPH, publishFacebook, cancelFacebook, publishInstagram };
