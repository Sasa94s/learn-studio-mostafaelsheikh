"use strict";

const { PublishError, call, idFrom } = require("./http");

const API = "https://api.x.com/2";
/** X asks for pieces of 5 MB or less. */
const CHUNK = 4 * 1024 * 1024;

const jsonPost = (token, body) => ({
  method: "POST",
  headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  body: JSON.stringify(body),
});

function category(mime) {
  if (mime.startsWith("video/")) return "tweet_video";
  return mime === "image/gif" ? "tweet_gif" : "tweet_image";
}

async function uploadMedia(ctx, media, onPart) {
  const file = await ctx.file(media);
  const token = await ctx.accessToken();
  const auth = { authorization: `Bearer ${token}` };
  const init = await call(ctx.fetch, "X upload", `${API}/media/upload/initialize`, jsonPost(token, { media_type: media.mime, total_bytes: file.size, media_category: category(media.mime) }));
  const id = idFrom("X upload", init.json && init.json.data && init.json.data.id);
  for (let i = 0; i * CHUNK < file.size; i++) {
    const body = new FormData();
    body.set("segment_index", String(i));
    body.set("media", file.slice(i * CHUNK, (i + 1) * CHUNK), "chunk");
    await call(ctx.fetch, "X upload", `${API}/media/upload/${id}/append`, { method: "POST", headers: auth, body });
    onPart(Math.min(1, ((i + 1) * CHUNK) / file.size));
  }
  const done = await call(ctx.fetch, "X upload", `${API}/media/upload/${id}/finalize`, { method: "POST", headers: auth });
  let info = done.json && done.json.data && done.json.data.processing_info;
  for (let i = 0; info && info.state !== "succeeded"; i++) {
    if (info.state === "failed") throw new PublishError(`X could not use the file: ${(info.error && info.error.message) || "processing failed"}`);
    if (i >= 200) throw new PublishError("X is still processing the video. Try again in a few minutes.", { retryable: true });
    await ctx.sleep(Math.max(1, Math.min(60, Number(info.check_after_secs) || 5)) * 1000);
    const status = await call(ctx.fetch, "X upload", `${API}/media/upload?command=STATUS&media_id=${id}`, { headers: auth });
    info = status.json && status.json.data && status.json.data.processing_info;
  }
  if (media.alt && !media.mime.startsWith("video/")) {
    await call(ctx.fetch, "X alt text", `${API}/media/metadata`, jsonPost(token, { id, metadata: { alt_text: { text: media.alt.slice(0, 1000) } } }));
  }
  return id;
}

/** One post. `previous` is the post before it in the thread, when the plan needs more than one. */
async function publishX(ctx, unit, previous) {
  const ids = [];
  for (const media of unit.media) ids.push(await uploadMedia(ctx, media, (f) => ctx.progress((ids.length + f) / unit.media.length)));
  const token = await ctx.accessToken();
  const body = {
    ...(unit.text ? { text: unit.text } : {}),
    ...(ids.length ? { media: { media_ids: ids } } : {}),
    ...(unit.reply && previous ? { reply: { in_reply_to_tweet_id: previous.id } } : {}),
  };
  const { json } = await call(ctx.fetch, "X post", `${API}/tweets`, jsonPost(token, body), { commit: true });
  const id = idFrom("X post", json && json.data && json.data.id, true);
  return { id, url: `https://x.com/${ctx.account.handle || "i"}/status/${id}`, scheduled: false };
}

module.exports = { API, CHUNK, publishX };
