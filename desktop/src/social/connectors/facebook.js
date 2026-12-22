"use strict";

const { GRAPH, publishFacebook, cancelFacebook } = require("../meta");
const { call, form } = require("../http");
const { bearer, count, query, str } = require("./shared");
const { LIBRARY } = require("../library");

/** Facebook Pages. Signing in is in auth.js, posting in meta.js, old posts in library.js. */

const auth = async (ctx) => bearer(await ctx.accessToken());

module.exports = {
  provider: "meta",
  rules: { max: 30, kinds: ["text", "photos", "video"] },
  textLimit: 63_206,
  /** Facebook refuses times closer than 10 minutes; its documented far limits differ (30 to 75 days), so stay under all. */
  hold: { near: 15 * 60_000, min: 11 * 60_000, far: 28 * 24 * 3600_000 },
  publish: publishFacebook,
  cancel: cancelFacebook,
  library: LIBRARY.facebook,
  async comments(ctx, post) {
    const one = "id,message,created_time,from{id,name},like_count,user_likes";
    const json = (await call(ctx.fetch, "Facebook comments", query(`${GRAPH}/${encodeURIComponent(post.id)}/comments`, { fields: `${one},comments.limit(50){${one}}`, order: "reverse_chronological", limit: 50 }), { headers: await auth(ctx) })).json || {};
    const read = (c, nested) => ({
      id: String(c.id),
      author: str(c.from && c.from.name) || "Facebook user",
      text: str(c.message),
      createdAt: str(c.created_time),
      likes: count(c.like_count),
      mine: !!c.from && String(c.from.id) === ctx.account.externalId,
      liked: !!c.user_likes,
      nested,
    });
    return (json.data || []).flatMap((c) => [read(c, false), ...((c.comments && c.comments.data) || []).map((r) => read(r, true))]);
  },
  async reply(ctx, post, comment, text) {
    await call(ctx.fetch, "Facebook comment", `${GRAPH}/${encodeURIComponent(comment ? comment.id : post.id)}/comments`, { method: "POST", headers: await auth(ctx), body: form({ message: text }) }, { commit: true });
  },
  async like(ctx, comment) {
    await call(ctx.fetch, "Facebook", `${GRAPH}/${encodeURIComponent(comment.id)}/likes`, { method: "POST", headers: await auth(ctx) });
  },
};
