"use strict";

const crypto = require("node:crypto");
const { PublishError, call, idFrom, jsonBody } = require("../http");
const { bearer, count, https, fileName, plain, query, str, typed, webAddress } = require("./shared");

/**
 * Any Mastodon server. The app registers itself on the server the person names, so they only press
 * Connect and allow access in the browser. Mastodon holds scheduled posts itself.
 */

const SCOPES = "read:accounts read:statuses write:statuses write:media write:favourites";

async function connect({ fields, fetch, browser }) {
  const server = webAddress(typed(fields, "server", "The server"), "The server").origin;
  let app;
  const verifier = crypto.randomBytes(32).toString("base64url");
  return browser({
    what: "Mastodon sign-in",
    async open(redirect, state) {
      app = (await call(fetch, "Mastodon", `${server}/api/v1/apps`, jsonBody({ client_name: "Learn Studio", redirect_uris: redirect, scopes: SCOPES }))).json || {};
      if (!app.client_id || !app.client_secret) throw new Error("This address does not answer like a Mastodon server.");
      app.redirect = redirect;
      const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
      return query(`${server}/oauth/authorize`, { response_type: "code", client_id: app.client_id, redirect_uri: redirect, scope: SCOPES, state, code_challenge: challenge, code_challenge_method: "S256" });
    },
    async onCode(code) {
      const token = (await call(fetch, "Mastodon sign-in", `${server}/oauth/token`, jsonBody({ grant_type: "authorization_code", code, client_id: app.client_id, client_secret: app.client_secret, redirect_uri: app.redirect, code_verifier: verifier, scope: SCOPES }))).json || {};
      if (!token.access_token) throw new Error("Mastodon did not return a sign-in.");
      const me = (await call(fetch, "Mastodon account", `${server}/api/v1/accounts/verify_credentials`, { headers: bearer(token.access_token) })).json || {};
      const c = ((await call(fetch, "Mastodon server", `${server}/api/v2/instance`)).json || {}).configuration || {};
      const s = c.statuses || {};
      const m = c.media_attachments || {};
      return [
        {
          platform: "mastodon",
          externalId: `${server}/${idFrom("Mastodon", me.id)}`,
          name: `@${me.acct}@${new URL(server).host}`,
          handle: str(me.url),
          // Every server sets its own.
          limits: { text: count(s.max_characters) || 500, media: count(s.max_media_attachments) || 4, link: count(s.characters_reserved_per_url) || 23, imageBytes: count(m.image_size_limit), videoBytes: count(m.video_size_limit) },
          tokens: { accessToken: token.access_token, refreshToken: null, expiresAt: null },
        },
      ];
    },
  });
}

const serverOf = (account) => new URL(account.externalId).origin;
const ownId = (account) => account.externalId.split("/").pop();
const auth = async (ctx) => bearer(await ctx.accessToken());

async function upload(ctx, media) {
  const server = serverOf(ctx.account);
  const body = new FormData();
  body.set("file", await ctx.file(media), fileName(media));
  if (media.alt || media.caption) body.set("description", media.alt || media.caption);
  const res = await call(ctx.fetch, "Mastodon upload", `${server}/api/v2/media`, { method: "POST", headers: await auth(ctx), body });
  const id = idFrom("Mastodon upload", res.json && res.json.id);
  // 202 and 206: the server is still working on the file.
  for (let i = 0, status = res.status; status !== 200; i++) {
    if (i >= 150) throw new PublishError("Mastodon is still processing the file. Try again in a few minutes.", { retryable: true });
    await ctx.sleep(Math.min(10_000, 1000 + i * 500));
    status = (await call(ctx.fetch, "Mastodon upload", `${server}/api/v1/media/${id}`, { headers: await auth(ctx) })).status;
  }
  return id;
}

async function publish(ctx, unit, previous) {
  const media_ids = [];
  for (const m of unit.media) {
    media_ids.push(await upload(ctx, m));
    ctx.progress(media_ids.length / unit.media.length);
  }
  const at = await ctx.publishTime();
  const body = {
    status: unit.text,
    visibility: unit.visibility || "public",
    ...(unit.lang ? { language: unit.lang } : {}),
    ...(unit.spoiler ? { spoiler_text: unit.spoiler, sensitive: true } : {}),
    ...(media_ids.length ? { media_ids } : {}),
    ...(unit.reply && previous ? { in_reply_to_id: previous.id } : {}),
    ...(at ? { scheduled_at: new Date(at).toISOString() } : {}),
  };
  const { json } = await call(ctx.fetch, "Mastodon post", `${serverOf(ctx.account)}/api/v1/statuses`, jsonBody(body, { ...(await auth(ctx)), "idempotency-key": ctx.key }), { commit: true });
  const id = idFrom("Mastodon post", json && json.id, true);
  return { id, url: https(json.url) || ctx.account.handle, scheduled: !!at };
}

function livePost(s) {
  const files = s.media_attachments || [];
  return {
    id: String(s.id),
    kind: files.some((f) => f.type !== "image") ? "video" : files.length > 1 ? "album" : files.length ? "photo" : "text",
    text: plain(s.content),
    createdAt: str(s.created_at),
    url: https(s.url) || "",
    image: files.length ? https(files[0].preview_url) : null,
    ...(s.visibility && s.visibility !== "public" ? { privacy: s.visibility === "private" ? "followers" : s.visibility } : {}),
    stats: { views: null, likes: count(s.favourites_count), comments: count(s.replies_count), shares: count(s.reblogs_count) },
    can: { edit: ["text"], remove: true },
  };
}

module.exports = {
  rules: { max: 32, kinds: ["text", "photos", "video", "carousel"] },
  textLimit: 100_000,
  hold: { near: 10 * 60_000, min: 5.5 * 60_000, single: true },
  connect,
  publish,
  async cancel(ctx, result) {
    await call(ctx.fetch, "Mastodon", `${serverOf(ctx.account)}/api/v1/scheduled_statuses/${encodeURIComponent(result.id)}`, { method: "DELETE", headers: await auth(ctx) });
  },
  library: {
    async list(ctx, cursor) {
      const url = query(`${serverOf(ctx.account)}/api/v1/accounts/${ownId(ctx.account)}/statuses`, { limit: 25, exclude_reblogs: "true", max_id: cursor });
      const list = (await call(ctx.fetch, "Mastodon posts", url, { headers: await auth(ctx) })).json || [];
      return { posts: list.map(livePost), next: list.length ? String(list.at(-1).id) : null };
    },
    async update(ctx, post, patch) {
      const at = `${serverOf(ctx.account)}/api/v1/statuses/${encodeURIComponent(post.id)}`;
      const headers = await auth(ctx);
      // An edit replaces the whole post, so what the text does not hold is read and sent back.
      const now = (await call(ctx.fetch, "Mastodon", at, { headers })).json || {};
      const media = now.media_attachments || [];
      const body = {
        status: patch.text,
        spoiler_text: str(now.spoiler_text),
        sensitive: !!now.sensitive,
        ...(now.language ? { language: now.language } : {}),
        media_ids: media.map((m) => m.id),
        media_attributes: media.map((m) => ({ id: m.id, description: str(m.description) })),
      };
      return livePost((await call(ctx.fetch, "Mastodon", at, jsonBody(body, headers, "PUT"))).json || { ...now, content: patch.text });
    },
    async remove(ctx, post) {
      await call(ctx.fetch, "Mastodon", `${serverOf(ctx.account)}/api/v1/statuses/${encodeURIComponent(post.id)}`, { method: "DELETE", headers: await auth(ctx) });
    },
  },
  async comments(ctx, post) {
    const json = (await call(ctx.fetch, "Mastodon replies", `${serverOf(ctx.account)}/api/v1/statuses/${encodeURIComponent(post.id)}/context`, { headers: await auth(ctx) })).json || {};
    const mine = ownId(ctx.account);
    return (json.descendants || []).map((s) => ({
      id: String(s.id),
      author: `@${(s.account && s.account.acct) || ""}`,
      text: plain(s.content),
      createdAt: str(s.created_at),
      likes: count(s.favourites_count),
      mine: String(s.account && s.account.id) === mine,
      nested: String(s.in_reply_to_id) !== post.id,
      liked: !!s.favourited,
      ref: { visibility: str(s.visibility) },
    }));
  },
  async reply(ctx, post, comment, text) {
    // Mastodon tells people about a reply only when their name is in it.
    const to = comment && !comment.mine && !text.includes(comment.author) ? `${comment.author} ` : "";
    const visibility = (comment && comment.ref.visibility) || "public";
    await call(ctx.fetch, "Mastodon reply", `${serverOf(ctx.account)}/api/v1/statuses`, jsonBody({ status: to + text, in_reply_to_id: comment ? comment.id : post.id, visibility }, await auth(ctx)), { commit: true });
  },
  async like(ctx, comment) {
    await call(ctx.fetch, "Mastodon", `${serverOf(ctx.account)}/api/v1/statuses/${encodeURIComponent(comment.id)}/favourite`, { method: "POST", headers: await auth(ctx) });
  },
};
