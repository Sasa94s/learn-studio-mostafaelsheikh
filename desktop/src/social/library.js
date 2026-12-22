"use strict";

const { PublishError, call, form } = require("./http");
const { GRAPH } = require("./meta");
const { API: X_API } = require("./x");

/**
 * The posts an account already has, whichever tool made them: reading them, changing what the
 * platform lets an app change, and deleting. What is possible differs, so every post says it in
 * `can`; the page shows only that.
 */

const YT = "https://www.googleapis.com/youtube/v3";
const PAGE_SIZE = 25;

const count = (v) => (v === undefined || v === null || !Number.isFinite(Number(v)) ? null : Number(v));
const str = (v) => (typeof v === "string" ? v : "");
const https = (v) => (/^https:\/\//.test(str(v)) ? v : null);
const auth = async (ctx) => ({ authorization: `Bearer ${await ctx.accessToken()}` });
const api = (base, query) => `${base}?${new URLSearchParams(query)}`;

// ---- Facebook ----

const facebook = {
  async list(ctx, cursor) {
    const fields = "id,message,created_time,permalink_url,full_picture,status_type,shares,application{id},reactions.limit(0).summary(total_count),comments.limit(0).summary(total_count)";
    const url = api(`${GRAPH}/${ctx.account.externalId}/published_posts`, { fields, limit: PAGE_SIZE, ...(cursor ? { after: cursor } : {}) });
    const json = (await call(ctx.fetch, "Facebook posts", url, { headers: await auth(ctx) })).json || {};
    const posts = (json.data || []).map((p) => ({
      id: String(p.id),
      kind: p.status_type === "added_video" ? "video" : p.full_picture ? "photo" : "text",
      text: str(p.message),
      createdAt: str(p.created_time),
      url: https(p.permalink_url) || `https://www.facebook.com/${p.id}`,
      image: https(p.full_picture),
      stats: { views: null, likes: count(p.reactions?.summary?.total_count), comments: count(p.comments?.summary?.total_count), shares: count(p.shares?.count) ?? 0 },
      // Facebook lets an app change only the posts that the same app made.
      can: { edit: p.application && String(p.application.id) === ctx.clientId ? ["text"] : [], remove: true },
    }));
    return { posts, next: (json.paging && json.paging.next && json.paging.cursors && json.paging.cursors.after) || null };
  },
  async update(ctx, post, patch) {
    await call(ctx.fetch, "Facebook", `${GRAPH}/${encodeURIComponent(post.id)}`, { method: "POST", headers: await auth(ctx), body: form({ message: patch.text }) });
    return { ...post, text: patch.text };
  },
  async remove(ctx, post) {
    await call(ctx.fetch, "Facebook", `${GRAPH}/${encodeURIComponent(post.id)}`, { method: "DELETE", headers: await auth(ctx) });
  },
};

// ---- Instagram ----

const instagram = {
  async list(ctx, cursor) {
    const fields = "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count";
    const url = api(`${GRAPH}/${ctx.account.externalId}/media`, { fields, limit: PAGE_SIZE, ...(cursor ? { after: cursor } : {}) });
    const json = (await call(ctx.fetch, "Instagram posts", url, { headers: await auth(ctx) })).json || {};
    const posts = (json.data || []).map((p) => ({
      id: String(p.id),
      kind: p.media_type === "VIDEO" ? "video" : p.media_type === "CAROUSEL_ALBUM" ? "album" : "photo",
      text: str(p.caption),
      createdAt: str(p.timestamp),
      url: https(p.permalink) || `https://www.instagram.com/${ctx.account.handle}`,
      image: https(p.thumbnail_url) || (p.media_type === "VIDEO" ? null : https(p.media_url)),
      stats: { views: null, likes: count(p.like_count), comments: count(p.comments_count), shares: null },
      // Meta's API cannot change a caption.
      can: { edit: [], remove: true },
    }));
    return { posts, next: (json.paging && json.paging.next && json.paging.cursors && json.paging.cursors.after) || null };
  },
  async remove(ctx, post) {
    await call(ctx.fetch, "Instagram", `${GRAPH}/${encodeURIComponent(post.id)}`, { method: "DELETE", headers: await auth(ctx) });
  },
};

// ---- X ----

const x = {
  async list(ctx, cursor) {
    const url = api(`${X_API}/users/${ctx.account.externalId}/tweets`, {
      max_results: PAGE_SIZE,
      exclude: "retweets",
      "tweet.fields": "created_at,public_metrics,attachments,edit_controls,note_tweet",
      expansions: "attachments.media_keys",
      "media.fields": "type,url,preview_image_url",
      ...(cursor ? { pagination_token: cursor } : {}),
    });
    const json = (await call(ctx.fetch, "X posts", url, { headers: await auth(ctx) })).json || {};
    const media = new Map(((json.includes && json.includes.media) || []).map((m) => [m.media_key, m]));
    const posts = (json.data || []).map((p) => {
      const files = ((p.attachments && p.attachments.media_keys) || []).map((k) => media.get(k)).filter(Boolean);
      const m = p.public_metrics || {};
      const e = p.edit_controls || {};
      const until = Date.parse(e.editable_until || "");
      const attached = !!(p.attachments && Object.keys(p.attachments).length);
      return {
        id: String(p.id),
        kind: files.some((f) => f.type !== "photo") ? "video" : files.length ? "photo" : "text",
        text: str(p.note_tweet && p.note_tweet.text) || str(p.text),
        createdAt: str(p.created_at),
        url: `https://x.com/${ctx.account.handle || "i"}/status/${p.id}`,
        image: files.length ? https(files[0].url) || https(files[0].preview_image_url) : null,
        stats: { views: count(m.impression_count), likes: count(m.like_count), comments: count(m.reply_count), shares: (count(m.retweet_count) || 0) + (count(m.quote_count) || 0) },
        // X edits for an hour, for Premium accounts. An edit sends the whole post again, so one with files would lose them.
        can: { edit: e.is_edit_eligible && Number(e.edits_remaining) > 0 && !attached && until > ctx.now() ? ["text"] : [], remove: true, ...(until ? { editUntil: until } : {}) },
      };
    });
    return { posts, next: (json.meta && json.meta.next_token) || null };
  },
  async update(ctx, post, patch) {
    const body = JSON.stringify({ text: patch.text, edit_options: { previous_post_id: post.id } });
    const { json } = await call(ctx.fetch, "X edit", `${X_API}/tweets`, { method: "POST", headers: { ...(await auth(ctx)), "content-type": "application/json" }, body }, { commit: true });
    // Every edit is a new post id on X.
    const id = json && json.data && json.data.id ? String(json.data.id) : post.id;
    return { ...post, id, text: patch.text, url: `https://x.com/${ctx.account.handle || "i"}/status/${id}` };
  },
  async remove(ctx, post) {
    await call(ctx.fetch, "X", `${X_API}/tweets/${encodeURIComponent(post.id)}`, { method: "DELETE", headers: await auth(ctx) });
  },
};

// ---- YouTube ----

const readVideos = async (ctx, ids) =>
  ((await call(ctx.fetch, "YouTube videos", api(`${YT}/videos`, { part: "snippet,status,statistics", id: ids.join(","), maxResults: 50 }), { headers: await auth(ctx) })).json || {}).items || [];

function youtubePost(v) {
  const s = v.snippet || {};
  const thumbs = s.thumbnails || {};
  const t = v.statistics || {};
  const status = v.status || {};
  return {
    id: String(v.id),
    kind: "video",
    title: str(s.title),
    text: str(s.description),
    tags: Array.isArray(s.tags) ? s.tags : [],
    createdAt: str(s.publishedAt),
    url: `https://www.youtube.com/watch?v=${v.id}`,
    image: https((thumbs.medium || thumbs.high || thumbs.default || {}).url),
    privacy: str(status.privacyStatus),
    publishAt: str(status.publishAt) || null,
    stats: { views: count(t.viewCount), likes: count(t.likeCount), comments: count(t.commentCount), shares: null },
    can: { edit: ["title", "text", "tags", "privacy"], remove: true },
  };
}

const youtube = {
  async list(ctx, cursor) {
    // A channel's uploads are a playlist whose id is the channel's with UU in place of UC.
    const playlistId = ctx.account.externalId.replace(/^UC/, "UU");
    const url = api(`${YT}/playlistItems`, { part: "contentDetails", playlistId, maxResults: PAGE_SIZE, ...(cursor ? { pageToken: cursor } : {}) });
    const json = (await call(ctx.fetch, "YouTube videos", url, { headers: await auth(ctx) })).json || {};
    const ids = (json.items || []).map((i) => i.contentDetails && i.contentDetails.videoId).filter(Boolean);
    const found = new Map((ids.length ? await readVideos(ctx, ids) : []).map((v) => [v.id, v]));
    return { posts: ids.filter((id) => found.has(id)).map((id) => youtubePost(found.get(id))), next: json.nextPageToken || null };
  },
  async update(ctx, post, patch) {
    const [video] = await readVideos(ctx, [post.id]);
    if (!video) throw new PublishError("This video is no longer on YouTube.");
    const body = { id: post.id };
    // YouTube clears or resets what an update leaves out, so what is there now is sent back with the change.
    if ("title" in patch || "text" in patch || "tags" in patch) {
      const { title, description, tags, categoryId, defaultLanguage, defaultAudioLanguage } = video.snippet;
      body.snippet = { title, description, tags, categoryId, defaultLanguage, defaultAudioLanguage };
      if ("title" in patch) body.snippet.title = patch.title;
      if ("text" in patch) body.snippet.description = patch.text;
      if ("tags" in patch) body.snippet.tags = patch.tags;
    }
    if ("privacy" in patch) {
      const { embeddable, license, publicStatsViewable, selfDeclaredMadeForKids, containsSyntheticMedia } = video.status;
      // Without publishAt a planned publish time is dropped, which is what picking a visibility means.
      body.status = { embeddable, license, publicStatsViewable, selfDeclaredMadeForKids, containsSyntheticMedia, privacyStatus: patch.privacy };
    }
    const part = Object.keys(body).filter((k) => k !== "id").join(",");
    const init = { method: "PUT", headers: { ...(await auth(ctx)), "content-type": "application/json" }, body: JSON.stringify(body) };
    const { json } = await call(ctx.fetch, "YouTube", `${YT}/videos?part=${part}`, init);
    return youtubePost({ ...video, snippet: { ...video.snippet, ...body.snippet }, status: { ...video.status, ...(body.status ? { publishAt: undefined, ...body.status } : {}), ...((json && json.status) || {}) } });
  },
  async remove(ctx, post) {
    await call(ctx.fetch, "YouTube", api(`${YT}/videos`, { id: post.id }), { method: "DELETE", headers: await auth(ctx) });
  },
};

const LIBRARY = { facebook, instagram, x, youtube };

const LIMITS = { facebook: 63_206, x: 25_000, youtube: 5000 };

/** The changes the platform allows for this post, checked; anything else is refused. */
function parsePatch(platform, post, value) {
  const patch = {};
  const v = value && typeof value === "object" ? value : {};
  for (const key of Object.keys(v)) {
    if (!post.can.edit.includes(key)) throw new Error("This platform does not let an app change that.");
    if (key === "tags") {
      if (!Array.isArray(v.tags) || v.tags.length > 60 || v.tags.some((t) => typeof t !== "string" || !t.trim() || t.length > 100)) throw new Error("The tags are not valid.");
      patch.tags = v.tags;
    } else if (key === "privacy") {
      if (!["public", "unlisted", "private"].includes(v.privacy)) throw new Error("Unknown visibility.");
      patch.privacy = v.privacy;
    } else if (key === "title") {
      if (typeof v.title !== "string" || !v.title.trim() || v.title.length > 100 || /[<>]/.test(v.title)) throw new Error("YouTube needs a title of up to 100 characters without < or >.");
      patch.title = v.title;
    } else {
      if (typeof v.text !== "string" || (platform === "youtube" ? Buffer.byteLength(v.text) : v.text.length) > LIMITS[platform]) throw new Error("The text is too long.");
      if (platform === "youtube" ? /[<>]/.test(v.text) : !v.text.trim()) throw new Error(platform === "youtube" ? "YouTube does not take < or > in a description." : "The text is empty.");
      patch.text = v.text;
    }
  }
  if (!Object.keys(patch).length) throw new Error("Nothing was changed.");
  return patch;
}

module.exports = { LIBRARY, PAGE_SIZE, parsePatch };
