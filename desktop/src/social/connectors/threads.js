"use strict";

const { PublishError, call, form, idFrom } = require("../http");
const { count, https, isVideo, query, str, typed } = require("./shared");

/**
 * Threads through Meta's own Threads API, free. It works without a review for people added to the
 * Meta app as Threads testers. Meta accepts only https return addresses, which an app on a Mac
 * does not have, so the person pastes the long-lived token made for them; it is renewed here for
 * as long as the app is used once in 60 days. Threads takes files from a web address only.
 */

const API = "https://graph.threads.net/v1.0";
const DAY = 24 * 3600_000;

const life = (json, now) => now + (Number(json.expires_in) || 60 * 86_400) * 1000;

async function connect({ fields, fetch, now }) {
  const token = typed(fields, "token", "The access token", /^[A-Za-z0-9_-]{20,1000}$/);
  const me = (await call(fetch, "Threads", query(`${API}/me`, { fields: "id,username", access_token: token }))).json || {};
  // A token of less than a day cannot be renewed yet; it is renewed later, well before its end.
  return [{ platform: "threads", externalId: idFrom("Threads", me.id), name: `@${me.username || me.id}`, handle: String(me.username || ""), tokens: { accessToken: token, refreshToken: null, expiresAt: now() + 59 * DAY } }];
}

const get = async (ctx, route, fields) => (await call(ctx.fetch, "Threads", query(`${API}/${route}`, { ...fields, access_token: await ctx.accessToken() }))).json || {};
const post = async (ctx, route, fields, options) => idFrom("Threads", ((await call(ctx.fetch, "Threads", `${API}/${route}`, { method: "POST", body: form({ ...fields, access_token: await ctx.accessToken() }) }, options)).json || {}).id, !!(options && options.commit));

/** Threads fetches the file and prepares it; publishing earlier fails. */
async function ready(ctx, id) {
  for (let i = 0; i < 100; i++) {
    const { status, error_message } = await get(ctx, id, { fields: "status,error_message" });
    if (status === "FINISHED" || status === "PUBLISHED") return;
    if (status === "ERROR" || status === "EXPIRED") throw new PublishError(`Threads refused the post: ${str(error_message) || status}`);
    await ctx.sleep(Math.min(30_000, 2000 + i * 1000));
  }
  throw new PublishError("Threads is still processing the file. Try again in a few minutes.", { retryable: true });
}

async function item(ctx, m, extra) {
  const kind = isVideo(m) ? { media_type: "VIDEO", video_url: await ctx.publicUrl(m) } : { media_type: "IMAGE", image_url: await ctx.publicUrl(m) };
  return post(ctx, "me/threads", { ...kind, alt_text: m.alt, ...extra });
}

async function send(ctx, fields, media) {
  let id;
  if (!media.length) id = await post(ctx, "me/threads", { media_type: "TEXT", ...fields });
  else if (media.length === 1) id = await item(ctx, media[0], fields);
  else {
    const children = [];
    for (const m of media) {
      children.push(await item(ctx, m, { is_carousel_item: "true" }));
      ctx.progress(children.length / (media.length + 1));
    }
    for (const child of children) await ready(ctx, child);
    id = await post(ctx, "me/threads", { media_type: "CAROUSEL", children: children.join(","), ...fields });
  }
  await ready(ctx, id);
  return post(ctx, "me/threads_publish", { creation_id: id }, { commit: true });
}

async function publish(ctx, unit, previous) {
  const id = await send(ctx, { text: unit.text, topic_tag: unit.topic, link_attachment: unit.media.length ? "" : unit.link, ...(unit.reply && previous ? { reply_to_id: previous.id } : {}) }, unit.media);
  let url = `https://www.threads.com/@${ctx.account.handle}`;
  try {
    url = https((await get(ctx, id, { fields: "permalink" })).permalink) || url;
  } catch {
    // The post is up; the profile is shown instead.
  }
  return { id, url, scheduled: false };
}

module.exports = {
  rules: { max: 20, kinds: ["text", "photos", "video", "carousel"] },
  textLimit: 500,
  needsLink: true,
  /** Renewed when half its life is over. */
  refreshEarly: 30 * DAY,
  connect,
  async refresh({ account, fetch, now }) {
    const { accessToken } = account.tokens;
    if (account.tokens.expiresAt < now()) throw new Error(`Connect ${account.name} again: its token ran out after 60 days without use.`);
    const json = (await call(fetch, "Threads sign-in", query("https://graph.threads.net/refresh_access_token", { grant_type: "th_refresh_token", access_token: accessToken }))).json || {};
    if (!json.access_token) throw new Error("Threads did not renew the sign-in.");
    return { accessToken: json.access_token, refreshToken: null, expiresAt: life(json, now()) };
  },
  publish,
  library: {
    async list(ctx, cursor) {
      const json = await get(ctx, "me/threads", { fields: "id,text,media_type,media_url,thumbnail_url,permalink,timestamp", limit: 25, after: cursor });
      const posts = (json.data || [])
        .filter((p) => p.media_type !== "REPOST_FACADE")
        .map((p) => ({
          id: String(p.id),
          kind: p.media_type === "VIDEO" ? "video" : p.media_type === "CAROUSEL_ALBUM" ? "album" : p.media_type === "IMAGE" ? "photo" : "text",
          text: str(p.text),
          createdAt: str(p.timestamp),
          url: https(p.permalink) || `https://www.threads.com/@${ctx.account.handle}`,
          image: https(p.thumbnail_url) || (p.media_type === "VIDEO" ? null : https(p.media_url)),
          stats: { views: null, likes: null, comments: null, shares: null },
          can: { edit: [], remove: true },
        }));
      return { posts, next: (json.paging && json.paging.cursors && json.paging.cursors.after) || null };
    },
    async remove(ctx, p) {
      await call(ctx.fetch, "Threads", query(`${API}/${encodeURIComponent(p.id)}`, { access_token: await ctx.accessToken() }), { method: "DELETE" });
    },
  },
  async comments(ctx, p) {
    const json = await get(ctx, `${encodeURIComponent(p.id)}/conversation`, { fields: "id,text,username,timestamp,replied_to,is_reply_owned_by_me", reverse: "false" });
    return (json.data || []).map((c) => ({
      id: String(c.id),
      author: `@${c.username || ""}`,
      text: str(c.text),
      createdAt: str(c.timestamp),
      likes: count(undefined),
      mine: !!c.is_reply_owned_by_me,
      nested: !!(c.replied_to && String(c.replied_to.id) !== p.id),
    }));
  },
  async reply(ctx, p, comment, text) {
    await send(ctx, { text, reply_to_id: comment ? comment.id : p.id }, []);
  },
};
