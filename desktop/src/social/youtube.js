"use strict";

const crypto = require("node:crypto");
const { PublishError, call, idFrom, jsonBody } = require("./http");

const API = "https://www.googleapis.com/youtube/v3";
const UPLOAD = "https://www.googleapis.com/upload/youtube/v3";
/** Google wants pieces in multiples of 256 KiB. */
const CHUNK = 16 * 1024 * 1024;

/** Subtitles for a video that is up. YouTube takes the details and the file as one body. */
async function addCaptions(ctx, headers, videoId, captions) {
  const mark = `ls-${crypto.randomUUID()}`;
  const details = JSON.stringify({ snippet: { videoId, language: captions.lang, name: "" } });
  const body = new Blob([`--${mark}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${details}\r\n--${mark}\r\ncontent-type: text/vtt\r\n\r\n`, await ctx.file(captions), `\r\n--${mark}--`]);
  await call(ctx.fetch, "YouTube subtitles", `${UPLOAD}/captions?uploadType=multipart&part=snippet`, { method: "POST", headers: { ...headers, "content-type": `multipart/related; boundary=${mark}` }, body });
}

/** One video. YouTube holds a scheduled one itself: it stays private until publishAt. */
async function publishYouTube(ctx, unit) {
  const y = unit.youtube || {};
  const file = await ctx.file(unit.media[0]);
  const at = ctx.mayBeScheduled() ? ctx.at : null;
  const meta = {
    snippet: { title: unit.title, description: unit.text, categoryId: y.categoryId || "27", ...(y.tags && y.tags.length ? { tags: y.tags } : {}) },
    status: {
      privacyStatus: at ? "private" : y.privacy || "public",
      selfDeclaredMadeForKids: !!y.madeForKids,
      containsSyntheticMedia: !!y.synthetic,
      ...(at ? { publishAt: new Date(at).toISOString() } : {}),
    },
  };
  const auth = async () => ({ authorization: `Bearer ${await ctx.accessToken()}` });
  const start = await call(ctx.fetch, "YouTube upload", `${UPLOAD}/videos?uploadType=resumable&part=snippet,status&notifySubscribers=${y.notify === false ? "false" : "true"}`, {
    method: "POST",
    headers: { ...(await auth()), "content-type": "application/json; charset=UTF-8", "x-upload-content-type": unit.media[0].mime, "x-upload-content-length": String(file.size) },
    body: JSON.stringify(meta),
  });
  const session = start.headers.get("location");
  if (!session || !/^https:\/\/[a-z0-9.-]+\.googleapis\.com\//.test(session)) throw new PublishError("YouTube upload: no upload address was returned.", { retryable: true });
  let sent = 0;
  let video = null;
  while (!video) {
    const end = Math.min(file.size, sent + CHUNK);
    const last = end === file.size;
    const res = await call(
      ctx.fetch,
      "YouTube upload",
      session,
      { method: "PUT", headers: { ...(await auth()), "content-range": `bytes ${sent}-${end - 1}/${file.size}` }, body: file.slice(sent, end) },
      // The last piece creates the video.
      { commit: last, accept: [308] }
    );
    if (res.status !== 308) {
      video = idFrom("YouTube upload", res.json && res.json.id, true);
      break;
    }
    const got = /bytes=0-(\d+)/.exec(res.headers.get("range") || "");
    const next = got ? Number(got[1]) + 1 : 0;
    if (next <= sent) throw new PublishError("YouTube upload: the upload stopped moving.", { retryable: true });
    sent = next;
    ctx.progress(sent / file.size);
  }
  // The video is up from here on: what cannot be added to it is reported, never a reason to upload it again.
  const missing = [];
  if (unit.thumbnail) {
    try {
      const image = await ctx.file(unit.thumbnail);
      await call(ctx.fetch, "YouTube thumbnail", `${UPLOAD}/thumbnails/set?videoId=${encodeURIComponent(video)}`, { method: "POST", headers: { ...(await auth()), "content-type": unit.thumbnail.mime }, body: image });
    } catch (err) {
      // A channel needs a verified phone for this.
      missing.push(`its thumbnail was not set. ${err.message}`);
    }
  }
  if (unit.media[0].captions) {
    try {
      await addCaptions(ctx, await auth(), video, unit.media[0].captions);
    } catch (err) {
      missing.push(`its subtitles were not added. ${err.message}`);
    }
  }
  if (y.playlistId) {
    try {
      const item = { snippet: { playlistId: y.playlistId, resourceId: { kind: "youtube#video", videoId: video } } };
      await call(ctx.fetch, "YouTube playlist", `${API}/playlistItems?part=snippet`, jsonBody(item, await auth()));
    } catch (err) {
      missing.push(`it was not added to the playlist. ${err.message}`);
    }
  }
  return { id: video, url: `https://www.youtube.com/watch?v=${video}`, scheduled: !!at && at > ctx.now(), ...(missing.length ? { warning: `The video is up, but ${missing.join(" Also, ")}` } : {}) };
}

module.exports = { UPLOAD, CHUNK, publishYouTube };
