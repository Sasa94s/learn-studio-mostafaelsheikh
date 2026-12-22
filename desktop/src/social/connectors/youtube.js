"use strict";

const { publishYouTube } = require("../youtube");
const { call, idFrom, jsonBody } = require("../http");
const { bearer, count, query, str } = require("./shared");
const { LIBRARY } = require("../library");

/** A YouTube channel. Signing in is in auth.js, uploading in ../youtube.js, old videos in library.js. */

const API = "https://www.googleapis.com/youtube/v3";
const auth = async (ctx) => bearer(await ctx.accessToken());

module.exports = {
  provider: "youtube",
  rules: { max: 1, kinds: ["video"] },
  textLimit: 5000,
  /** Uploaded at once and kept private until its time. */
  hold: { near: 1, min: 0 },
  publish: publishYouTube,
  // YouTube holds a scheduled post as an uploaded private video, so taking it back deletes that.
  cancel: LIBRARY.youtube.remove,
  library: LIBRARY.youtube,
  async comments(ctx, post) {
    const json = (await call(ctx.fetch, "YouTube comments", query(`${API}/commentThreads`, { part: "snippet,replies", videoId: post.id, maxResults: 50, order: "time", textFormat: "plainText" }), { headers: await auth(ctx) })).json || {};
    const read = (c, parent) => {
      const s = c.snippet || {};
      return {
        id: String(c.id),
        author: str(s.authorDisplayName),
        text: str(s.textDisplay),
        createdAt: str(s.publishedAt),
        likes: count(s.likeCount),
        mine: !!s.authorChannelId && s.authorChannelId.value === ctx.account.externalId,
        nested: !!parent,
        ref: { thread: parent || String(c.id) },
      };
    };
    return (json.items || []).flatMap((t) => {
      const top = t.snippet.topLevelComment;
      return [read(top), ...((t.replies && t.replies.comments) || []).map((r) => read(r, String(top.id)))];
    });
  },
  async reply(ctx, post, comment, text) {
    const init = comment ? { snippet: { parentId: comment.ref.thread, textOriginal: text } } : { snippet: { videoId: post.id, channelId: ctx.account.externalId, topLevelComment: { snippet: { textOriginal: text } } } };
    await call(ctx.fetch, "YouTube comment", `${API}/${comment ? "comments" : "commentThreads"}?part=snippet`, jsonBody(init, await auth(ctx)), { commit: true });
  },
  async playlists(ctx) {
    const out = [];
    let pageToken = "";
    for (let i = 0; i < 10; i++) {
      const json = (await call(ctx.fetch, "YouTube playlists", query(`${API}/playlists`, { part: "snippet", mine: "true", maxResults: 50, pageToken }), { headers: await auth(ctx) })).json || {};
      for (const p of json.items || []) out.push({ id: String(p.id), title: str(p.snippet && p.snippet.title) });
      pageToken = json.nextPageToken;
      if (!pageToken) break;
    }
    return out;
  },
  async createPlaylist(ctx, title) {
    const { json } = await call(ctx.fetch, "YouTube playlist", `${API}/playlists?part=snippet,status`, jsonBody({ snippet: { title }, status: { privacyStatus: "public" } }, await auth(ctx)));
    return { id: idFrom("YouTube playlist", json && json.id), title };
  },
};
