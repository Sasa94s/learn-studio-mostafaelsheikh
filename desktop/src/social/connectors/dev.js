"use strict";

const { call, idFrom, jsonBody } = require("../http");
const { count, https, plain, query, str, typed } = require("./shared");

/**
 * DEV (dev.to) through its official API with the person's own key (Settings, Extensions): free,
 * no review. Articles are Markdown. The API takes no picture files, has no scheduling, lets no
 * app write a comment, and cannot delete: an article is unpublished instead.
 */

const API = "https://dev.to/api";
const headers = (key) => ({ "api-key": key, accept: "application/vnd.forem.api-v1+json" });
const auth = async (ctx) => headers(await ctx.accessToken());

async function connect({ fields, fetch }) {
  const key = typed(fields, "key", "The API key", /^[A-Za-z0-9_-]{10,100}$/);
  const me = (await call(fetch, "DEV", `${API}/users/me`, { headers: headers(key) })).json || {};
  return [{ platform: "dev", externalId: idFrom("DEV", me.id), name: `@${me.username}`, handle: String(me.username), tokens: { accessToken: key, refreshToken: null, expiresAt: null } }];
}

async function publish(ctx, unit) {
  const a = unit.article;
  const article = {
    title: unit.title,
    body_markdown: unit.text,
    published: !a.draft,
    tags: a.tags,
    ...(a.series ? { series: a.series } : {}),
    ...(a.canonicalUrl ? { canonical_url: a.canonicalUrl } : {}),
  };
  const json = (await call(ctx.fetch, "DEV article", `${API}/articles`, jsonBody({ article }, await auth(ctx)), { commit: true })).json || {};
  // A draft has no public page yet.
  return { id: idFrom("DEV article", json.id, true), url: a.draft ? "https://dev.to/dashboard" : https(json.url) || `https://dev.to/${ctx.account.handle}`, scheduled: false };
}

const livePost = (p) => ({
  id: String(p.id),
  kind: p.cover_image ? "photo" : "text",
  title: str(p.title),
  text: str(p.body_markdown) || str(p.description),
  tags: Array.isArray(p.tag_list) ? p.tag_list : [],
  createdAt: str(p.published_timestamp) || str(p.published_at) || new Date(0).toISOString(),
  url: p.published ? https(p.url) || "" : "https://dev.to/dashboard",
  image: https(p.cover_image),
  privacy: p.published ? "public" : "draft",
  stats: { views: count(p.page_views_count), likes: count(p.public_reactions_count), comments: count(p.comments_count), shares: null },
  can: { edit: ["title", "text", "tags"], remove: !!p.published },
});

module.exports = {
  rules: { max: 0, kinds: ["article"] },
  textLimit: 200_000,
  tagLimit: 4,
  connect,
  publish,
  library: {
    async list(ctx, cursor) {
      const page = Number(cursor) || 1;
      const list = (await call(ctx.fetch, "DEV articles", query(`${API}/articles/me/all`, { per_page: 25, page }), { headers: await auth(ctx) })).json || [];
      return { posts: list.map(livePost), next: list.length === 25 ? String(page + 1) : null };
    },
    async update(ctx, post, patch) {
      const article = { ...("title" in patch ? { title: patch.title } : {}), ...("text" in patch ? { body_markdown: patch.text } : {}), ...("tags" in patch ? { tags: patch.tags } : {}) };
      await call(ctx.fetch, "DEV article", `${API}/articles/${encodeURIComponent(post.id)}`, jsonBody({ article }, await auth(ctx), "PUT"));
      return { ...post, ...patch };
    },
    /** DEV has no delete for apps: the article goes back to the person's drafts. */
    async remove(ctx, post) {
      await call(ctx.fetch, "DEV article", `${API}/articles/${encodeURIComponent(post.id)}`, jsonBody({ article: { published: false } }, await auth(ctx), "PUT"));
    },
  },
  async comments(ctx, post) {
    const json = (await call(ctx.fetch, "DEV comments", query(`${API}/comments`, { a_id: post.id }), { headers: await auth(ctx) })).json || [];
    const out = [];
    const walk = (list, nested) => {
      for (const c of list || []) {
        const user = (c.user && c.user.username) || "";
        out.push({ id: str(c.id_code), author: `@${user}`, text: plain(c.body_html), createdAt: str(c.created_at), likes: null, mine: user === ctx.account.handle, nested, url: `https://dev.to/${user}/comment/${str(c.id_code)}` });
        walk(c.children, true);
      }
    };
    walk(json, false);
    return out;
  },
};
