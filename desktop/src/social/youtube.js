"use strict";

const { PublishError, call, idFrom } = require("./http");

const UPLOAD = "https://www.googleapis.com/upload/youtube/v3";
/** Google wants pieces in multiples of 256 KiB. */
const CHUNK = 16 * 1024 * 1024;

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
  let warning;
  if (unit.thumbnail) {
    try {
      const image = await ctx.file(unit.thumbnail);
      await call(ctx.fetch, "YouTube thumbnail", `${UPLOAD}/thumbnails/set?videoId=${encodeURIComponent(video)}`, { method: "POST", headers: { ...(await auth()), "content-type": unit.thumbnail.mime }, body: image });
    } catch (err) {
      // The video is up; only its picture is missing (a channel needs a verified phone for this).
      warning = `The video is up, but its thumbnail was not set. ${err.message}`;
    }
  }
  return { id: video, url: `https://www.youtube.com/watch?v=${video}`, scheduled: !!at && at > ctx.now(), ...(warning ? { warning } : {}) };
}

module.exports = { UPLOAD, CHUNK, publishYouTube };
