"use strict";

const { GRAPH, publishInstagram } = require("../meta");
const { call, form } = require("../http");
const { bearer, count, query, str } = require("./shared");
const { LIBRARY } = require("../library");

/** Instagram professional accounts, signed in together with their Facebook Page (auth.js). */

const auth = async (ctx) => bearer(await ctx.accessToken());

module.exports = {
  provider: "meta",
  rules: { max: 10, kinds: ["photos", "video", "carousel"] },
  textLimit: 2200,
  /** Pictures have to be at a web address; videos are sent directly. */
  needsLink: "pictures",
  publish: publishInstagram,
  library: LIBRARY.instagram,
  async comments(ctx, post) {
    const one = "id,text,timestamp,username,like_count";
    const json = (await call(ctx.fetch, "Instagram comments", query(`${GRAPH}/${encodeURIComponent(post.id)}/comments`, { fields: `${one},replies{${one}}`, limit: 50 }), { headers: await auth(ctx) })).json || {};
    const read = (c, parent) => ({
      id: String(c.id),
      author: `@${str(c.username)}`,
      text: str(c.text),
      createdAt: str(c.timestamp),
      likes: count(c.like_count),
      mine: str(c.username) === ctx.account.handle,
      nested: !!parent,
      // Instagram has one level of replies: an answer to a reply goes under the same comment.
      ref: { thread: parent || String(c.id) },
    });
    return (json.data || []).flatMap((c) => [read(c), ...((c.replies && c.replies.data) || []).map((r) => read(r, String(c.id)))]);
  },
  async reply(ctx, post, comment, text) {
    const route = comment ? `${encodeURIComponent(comment.ref.thread)}/replies` : `${encodeURIComponent(post.id)}/comments`;
    await call(ctx.fetch, "Instagram comment", `${GRAPH}/${route}`, { method: "POST", headers: await auth(ctx), body: form({ message: text }) }, { commit: true });
  },
};
