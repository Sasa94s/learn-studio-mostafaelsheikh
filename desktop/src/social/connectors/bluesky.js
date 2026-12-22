"use strict";

const { PublishError, call, idFrom, jsonBody } = require("../http");
const { bearer, count, https, query, str, typed, webAddress } = require("./shared");

/**
 * Bluesky through the AT Protocol, with an app password (Settings, Privacy and security), which
 * cannot change the account and can be revoked there. No review and no cost. A post cannot be
 * edited or scheduled, so the Mac keeps the time.
 */

const HOME = "https://bsky.social";
const VIDEO = "https://video.bsky.app/xrpc";
const POST = "app.bsky.feed.post";

const xrpc = (server, method) => `${server}/xrpc/${method}`;

/** When a session token ends: written inside it. Two hours when it does not say. */
function endOf(jwt, now) {
  try {
    const { exp } = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8"));
    if (Number.isFinite(exp)) return exp * 1000;
  } catch {
    // Not readable: use the default.
  }
  return now + 2 * 3600_000;
}

async function session(fetch, server, identifier, password, now) {
  const s = (await call(fetch, "Bluesky sign-in", xrpc(server, "com.atproto.server.createSession"), jsonBody({ identifier, password }))).json || {};
  if (!s.accessJwt || !s.did) throw new Error("Bluesky did not return a sign-in.");
  const services = (s.didDoc && Array.isArray(s.didDoc.service) && s.didDoc.service) || [];
  const pds = services.find((x) => x && x.type === "AtprotoPersonalDataServer");
  // The person's data server; the service sends requests for it on, but video needs its real name.
  const home = pds && https(pds.serviceEndpoint) ? new URL(pds.serviceEndpoint).origin : server;
  return { s, tokens: { accessToken: s.accessJwt, refreshToken: null, expiresAt: endOf(s.accessJwt, now), password, server, home } };
}

async function connect({ fields, fetch, now }) {
  const handle = typed(fields, "handle", "The handle").replace(/^@/, "");
  const password = typed(fields, "password", "The app password");
  // The account's own password would give this app far more than it needs.
  if (!/^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/i.test(password)) throw new Error("Use an app password (it looks like xxxx-xxxx-xxxx-xxxx), not the account's own password.");
  const server = fields.server && String(fields.server).trim() ? webAddress(String(fields.server).trim(), "The server").origin : HOME;
  const { s, tokens } = await session(fetch, server, handle, password, now());
  return [{ platform: "bluesky", externalId: s.did, name: `@${s.handle}`, handle: String(s.handle), tokens }];
}

const base = (ctx) => ctx.account.tokens.home;
const auth = async (ctx) => bearer(await ctx.accessToken());

const LINK = /https?:\/\/[^\s<>"]+/g;
const TAG = /(^|\s)(#[\p{L}\p{N}_]{1,64})(?=$|[^\p{L}\p{N}_])/gu;

/** Bluesky links only what the post marks, by byte position. */
function facets(text) {
  const bytes = (n) => Buffer.byteLength(text.slice(0, n));
  const out = [];
  const add = (start, end, feature) => out.push({ index: { byteStart: bytes(start), byteEnd: bytes(end) }, features: [feature] });
  for (const m of text.matchAll(LINK)) {
    const uri = m[0].replace(/[.,;:!?)\]}»،؛؟]+$/, "");
    add(m.index, m.index + uri.length, { $type: "app.bsky.richtext.facet#link", uri });
  }
  for (const m of text.matchAll(TAG)) add(m.index + m[1].length, m.index + m[0].length, { $type: "app.bsky.richtext.facet#tag", tag: m[2].slice(1) });
  return out;
}

const ratio = (m) => (m.width && m.height ? { aspectRatio: { width: Math.round(m.width), height: Math.round(m.height) } } : {});

async function blob(ctx, media) {
  const { json } = await call(ctx.fetch, "Bluesky upload", xrpc(base(ctx), "com.atproto.repo.uploadBlob"), { method: "POST", headers: { ...(await auth(ctx)), "content-type": media.mime }, body: await ctx.file(media) });
  if (!json || !json.blob) throw new PublishError("Bluesky kept no file from the upload.", { retryable: true });
  return json.blob;
}

/** Videos go to Bluesky's video service, which prepares them before the post is made. */
async function video(ctx, media) {
  const file = await ctx.file(media);
  const pass = (await call(ctx.fetch, "Bluesky video", query(xrpc(base(ctx), "com.atproto.server.getServiceAuth"), { aud: `did:web:${new URL(base(ctx)).host}`, lxm: "com.atproto.repo.uploadBlob", exp: Math.floor(ctx.now() / 1000) + 1800 }), { headers: await auth(ctx) })).json || {};
  const sent = await call(ctx.fetch, "Bluesky video", query(`${VIDEO}/app.bsky.video.uploadVideo`, { did: ctx.account.externalId, name: media.file }), { method: "POST", headers: { ...bearer(pass.token), "content-type": "video/mp4" }, body: file }, { accept: [409] });
  // 409: the same video was sent before; its job is in the answer.
  let job = (sent.json && (sent.json.jobStatus || sent.json)) || {};
  for (let i = 0; !job.blob; i++) {
    if (job.state === "JOB_STATE_FAILED") throw new PublishError(`Bluesky could not use the video: ${str(job.message) || str(job.error) || "processing failed"}`);
    if (!job.jobId || i >= 400) throw new PublishError("Bluesky is still processing the video. Try again in a few minutes.", { retryable: true });
    await ctx.sleep(Math.min(10_000, 1000 + i * 250));
    job = ((await call(ctx.fetch, "Bluesky video", query(`${VIDEO}/app.bsky.video.getJobStatus`, { jobId: job.jobId }))).json || {}).jobStatus || job;
    if (Number.isFinite(job.progress)) ctx.progress(job.progress / 100);
  }
  return job.blob;
}

async function create(ctx, collection, record) {
  const { json } = await call(ctx.fetch, "Bluesky", xrpc(base(ctx), "com.atproto.repo.createRecord"), jsonBody({ repo: ctx.account.externalId, collection, record: { $type: collection, createdAt: new Date(ctx.now()).toISOString(), ...record } }, await auth(ctx)), { commit: true });
  return { uri: idFrom("Bluesky", json && json.uri, true), cid: str(json.cid) };
}

const webUrl = (account, uri) => `https://bsky.app/profile/${account.handle}/post/${uri.split("/").pop()}`;

async function publish(ctx, unit, previous) {
  let embed;
  if (unit.kind === "video") {
    const [m] = unit.media;
    const captions = m.captions ? [{ lang: m.captions.lang, file: await blob(ctx, m.captions) }] : [];
    embed = { $type: "app.bsky.embed.video", video: await video(ctx, m), ...(captions.length ? { captions } : {}), ...(m.alt || m.caption ? { alt: m.alt || m.caption } : {}), ...ratio(m) };
  } else if (unit.media.length) {
    const images = [];
    for (const m of unit.media) {
      images.push({ image: await blob(ctx, m), alt: m.alt || m.caption || "", ...ratio(m) });
      ctx.progress(images.length / unit.media.length);
    }
    embed = { $type: "app.bsky.embed.images", images };
  } else if (unit.link) {
    // Bluesky makes no preview of a link by itself.
    embed = { $type: "app.bsky.embed.external", external: { uri: unit.link, title: new URL(unit.link).host, description: "" } };
  }
  const f = facets(unit.text);
  const root = previous && previous.ref && (previous.ref.root || previous.ref.self);
  const self = await create(ctx, POST, {
    text: unit.text,
    ...(f.length ? { facets: f } : {}),
    ...(unit.lang ? { langs: [unit.lang] } : {}),
    ...(embed ? { embed } : {}),
    ...(unit.reply && root ? { reply: { root, parent: previous.ref.self } } : {}),
  });
  return { id: self.uri, url: webUrl(ctx.account, self.uri), scheduled: false, ref: { self, ...(root ? { root } : {}) } };
}

function livePost(account, p) {
  const r = p.record || {};
  const e = p.embed || {};
  const media = e.media || e;
  const images = media.images || [];
  return {
    id: String(p.uri),
    kind: media.playlist ? "video" : images.length > 1 ? "album" : images.length ? "photo" : "text",
    text: str(r.text),
    createdAt: str(r.createdAt),
    url: webUrl(account, p.uri),
    image: https(images[0] && images[0].thumb) || https(media.thumbnail) || https(media.external && media.external.thumb),
    stats: { views: null, likes: count(p.likeCount), comments: count(p.replyCount), shares: (count(p.repostCount) || 0) + (count(p.quoteCount) || 0) },
    can: { edit: [], remove: true },
    ref: { self: { uri: p.uri, cid: p.cid }, root: (r.reply && r.reply.root) || { uri: p.uri, cid: p.cid } },
  };
}

module.exports = {
  rules: { max: 4, kinds: ["text", "photos", "video"] },
  textLimit: 300,
  connect,
  async refresh({ account, fetch, now }) {
    const { password, server } = account.tokens;
    return (await session(fetch, server, account.externalId, password, now())).tokens;
  },
  publish,
  library: {
    async list(ctx, cursor) {
      const url = query(xrpc(base(ctx), "app.bsky.feed.getAuthorFeed"), { actor: ctx.account.externalId, limit: 25, filter: "posts_and_author_threads", cursor });
      const json = (await call(ctx.fetch, "Bluesky posts", url, { headers: await auth(ctx) })).json || {};
      // Reposts are other people's posts.
      const own = (json.feed || []).filter((f) => !f.reason && f.post && f.post.author && f.post.author.did === ctx.account.externalId);
      return { posts: own.map((f) => livePost(ctx.account, f.post)), next: json.cursor || null };
    },
    async remove(ctx, post) {
      const rkey = post.id.split("/").pop();
      await call(ctx.fetch, "Bluesky", xrpc(base(ctx), "com.atproto.repo.deleteRecord"), jsonBody({ repo: ctx.account.externalId, collection: POST, rkey }, await auth(ctx)));
    },
  },
  async comments(ctx, post) {
    const json = (await call(ctx.fetch, "Bluesky replies", query(xrpc(base(ctx), "app.bsky.feed.getPostThread"), { uri: post.id, depth: 4, parentHeight: 0 }), { headers: await auth(ctx) })).json || {};
    const out = [];
    const walk = (list, nested) => {
      for (const t of list || []) {
        // A blocked or deleted reply comes without a post.
        if (!t.post) continue;
        out.push({
          id: String(t.post.uri),
          author: `@${t.post.author.handle}`,
          text: str(t.post.record && t.post.record.text),
          createdAt: str(t.post.record && t.post.record.createdAt),
          likes: count(t.post.likeCount),
          mine: t.post.author.did === ctx.account.externalId,
          liked: !!(t.post.viewer && t.post.viewer.like),
          nested,
          ref: { uri: t.post.uri, cid: t.post.cid },
        });
        walk(t.replies, true);
      }
    };
    walk(json.thread && json.thread.replies, false);
    return out;
  },
  async reply(ctx, post, comment, text) {
    const f = facets(text);
    await create(ctx, POST, { text, ...(f.length ? { facets: f } : {}), reply: { root: post.ref.root, parent: comment ? comment.ref : post.ref.self } });
  },
  async like(ctx, comment) {
    await create(ctx, "app.bsky.feed.like", { subject: comment.ref });
  },
  facets,
};
