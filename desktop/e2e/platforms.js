"use strict";

/**
 * Stand-ins for the platforms, for the end-to-end tests. Each keeps the posts it was sent, checks
 * the sign-in, and answers in the shape its real API documents. An address nobody here knows is an
 * error, so a test can never reach a real platform.
 */

const TOKENS = {
  telegram: "123456789:AAtelegram-token-for-the-tests-0000",
  discord: "discord-webhook-token-for-the-tests",
  dev: "dev-key-for-the-tests",
  linkedin: "linkedin-token-for-the-tests-0123456789-0123456789-0123456789",
  threads: "threads-token-for-the-tests",
  bluesky: "aaaa-bbbb-cccc-dddd",
  wordpress: "wp-pass-for-the-tests",
  mastodon: "mastodon-token-for-the-tests",
  page: "page-token-for-the-tests",
  google: "google-token-for-the-tests",
};
const BLUESKY_SESSION = "bluesky-session-for-the-tests";

const answer = (body, status = 200, headers = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers });

/** A request's body as something a test can look at: fields, with files as { size, type, name }. */
function readBody(body) {
  const value = (v) => (v instanceof Blob ? { size: v.size, type: v.type, name: v.name } : v);
  if (body instanceof FormData || body instanceof URLSearchParams) return Object.fromEntries([...body].map(([k, v]) => [k, value(v)]));
  if (typeof body !== "string") return body ? value(body) : {};
  try {
    return JSON.parse(body);
  } catch {
    return Object.fromEntries(new URLSearchParams(body));
  }
}

function createPlatforms({ now }) {
  /** What each platform holds. */
  const posts = Object.fromEntries(["facebook", "instagram", "youtube", "telegram", "discord", "mastodon", "bluesky", "wordpress", "dev", "linkedin", "threads"].map((p) => [p, []]));
  const uploads = [];
  const replies = [];
  const lent = new Map();
  const playlists = [{ id: "PL-old", title: "Kafka" }];
  /** The next call to this host is refused with this message. */
  let refusal = null;
  let n = 100;
  const id = () => String(++n);
  const iso = () => new Date(now()).toISOString();
  const add = (platform, post) => {
    const saved = { id: id(), createdAt: iso(), ...post };
    posts[platform].unshift(saved);
    return saved;
  };
  const drop = (platform, postId) => {
    posts[platform] = posts[platform].filter((p) => p.id !== postId);
  };
  const upload = (platform, body, more = {}) => {
    const saved = { platform, id: id(), ...more, ...(body instanceof Blob ? { size: body.size, type: body.type } : body) };
    uploads.push(saved);
    return saved;
  };
  const containers = new Map();
  let youtubeDraft = null;

  /** Routes by host. Each gets { url, path, method, body, raw, bearer } and returns a Response or undefined. */
  const hosts = {
    "graph.facebook.com"({ url, path, method, body, bearer }) {
      if (path === "/oauth/access_token") return answer({ access_token: body.grant_type ? "long" : "short" });
      if (path === "/me/accounts") return answer({ data: [{ id: "111", name: "Learn with Mostafa", access_token: TOKENS.page, instagram_business_account: { id: "222", username: "learn.mostafa" } }] });
      if (bearer !== TOKENS.page) return answer({ error: { message: "Invalid OAuth access token", code: 190 } }, 401);
      if (path === "/111/photos") return answer({ id: upload("facebook", body.source, { caption: body.caption }).id });
      if (path === "/111/feed") return answer({ id: add("facebook", { text: body.message, at: Number(body.scheduled_publish_time) || null }).id });
      if (path === "/111/published_posts") return answer({ data: posts.facebook.filter((p) => !p.at).map((p) => ({ id: p.id, message: p.text, created_time: p.createdAt, application: { id: "100200300" }, reactions: { summary: { total_count: 7 } }, comments: { summary: { total_count: 1 } } })) });
      if (path === "/222/media" && method === "GET") return answer({ data: posts.instagram.map((p) => ({ id: p.id, caption: p.text, media_type: "IMAGE", timestamp: p.createdAt, permalink: `https://www.instagram.com/p/${p.id}` })) });
      if (path === "/222/media") {
        // Instagram fetches a picture itself, so the link has to work at this moment.
        if (body.image_url && !lent.has(new URL(body.image_url).pathname)) return answer({ error: { message: "The image could not be fetched", code: 9004 } }, 400);
        const c = id();
        containers.set(c, body);
        return answer({ id: c });
      }
      if (path === "/222/media_publish") {
        const c = containers.get(body.creation_id);
        return answer({ id: add("instagram", { text: c.caption, kind: c.media_type || "IMAGE", items: c.children ? c.children.split(",").length : 1 }).id });
      }
      if (url.searchParams.get("fields")?.startsWith("status_code")) return answer({ status_code: "FINISHED" });
      if (url.searchParams.get("fields") === "permalink") return answer({ permalink: `https://www.instagram.com/p${path}` });
      if (method === "DELETE") return drop("facebook", path.slice(1)), drop("instagram", path.slice(1)), answer({ success: true });
    },
    "graph-video.facebook.com"({ body }) {
      if (body.upload_phase === "start") return answer({ upload_session_id: "s1", video_id: id(), start_offset: "0", end_offset: String(body.file_size) });
      if (body.upload_phase === "transfer") return answer({ start_offset: String(upload("facebook", body.video_file_chunk).size), end_offset: String(body.video_file_chunk.size) });
      add("facebook", { text: body.description, title: body.title, at: Number(body.scheduled_publish_time) || null });
      return answer({ success: true });
    },
    "rupload.facebook.com": ({ raw }) => (upload("instagram", raw), answer({ success: true })),
    "oauth2.googleapis.com": () => answer({ access_token: TOKENS.google, refresh_token: "google-refresh", expires_in: 3600 }),
    "www.googleapis.com"({ url, path, method, body, raw, bearer }) {
      if (bearer !== TOKENS.google) return answer({ error: { message: "Invalid Credentials" } }, 401);
      const find = () => posts.youtube.find((p) => p.id === (url.searchParams.get("id") || body.id));
      if (path === "/youtube/v3/channels") return answer({ items: [{ id: "UC123", snippet: { title: "Mostafa ElSheikh" } }] });
      if (path === "/youtube/v3/playlists" && method === "GET") return answer({ items: playlists.map((p) => ({ id: p.id, snippet: { title: p.title } })) });
      if (path === "/youtube/v3/playlists") {
        const made = { id: `PL-${id()}`, title: body.snippet.title };
        playlists.push(made);
        return answer({ id: made.id });
      }
      if (path === "/upload/youtube/v3/videos" && method === "POST") {
        youtubeDraft = body;
        return answer({}, 200, { location: "https://www.googleapis.com/upload/youtube/v3/videos?upload_id=1" });
      }
      if (path === "/upload/youtube/v3/videos") {
        upload("youtube", raw);
        return answer({ id: add("youtube", { ...youtubeDraft.snippet, status: youtubeDraft.status }).id });
      }
      if (path === "/upload/youtube/v3/captions") return raw.text().then((t) => (upload("youtube", {}, { captions: t }), answer({ id: id() })));
      if (path === "/youtube/v3/playlistItems" && method === "POST") {
        posts.youtube.find((p) => p.id === body.snippet.resourceId.videoId).playlistId = body.snippet.playlistId;
        return answer({ id: id() });
      }
      if (path === "/youtube/v3/playlistItems") return answer({ items: posts.youtube.map((p) => ({ contentDetails: { videoId: p.id } })) });
      if (path === "/youtube/v3/videos" && method === "GET") {
        const ids = url.searchParams.get("id").split(",");
        return answer({ items: posts.youtube.filter((p) => ids.includes(p.id)).map((p) => ({ id: p.id, snippet: { title: p.title, description: p.description, categoryId: "27", publishedAt: p.createdAt }, status: p.status, statistics: { viewCount: "20" } })) });
      }
      if (path === "/youtube/v3/videos" && method === "PUT") return Object.assign(find(), { title: body.snippet.title }), answer({ id: body.id, snippet: body.snippet, status: body.status || {} });
      if (path === "/youtube/v3/videos") return drop("youtube", url.searchParams.get("id")), answer(null, 204);
    },
    "api.telegram.org"({ path, body }) {
      const [, token, method] = /^\/bot([^/]+)\/(\w+)$/.exec(path) || [];
      if (token !== TOKENS.telegram) return answer({ ok: false, description: "Unauthorized" }, 401);
      const ok = (result) => answer({ ok: true, result });
      if (method === "getMe") return ok({ id: 1, username: "learn_bot" });
      if (method === "getChat") return ok({ id: -1001234567890, type: "channel", title: "Learn with Mostafa", username: "learn_mostafa" });
      if (method === "getChatMember") return ok({ status: "administrator", can_post_messages: true });
      if (method === "deleteMessages") return body.message_ids.forEach((m) => drop("telegram", String(m))), ok(true);
      if (method.startsWith("editMessage")) return Object.assign(posts.telegram.find((p) => p.id === String(body.message_id)), { text: body.text ?? body.caption }), ok({});
      const media = body.media ? JSON.parse(body.media) : null;
      const files = Object.values(body).filter((v) => v && typeof v === "object" && v.size);
      const saved = add("telegram", { method, text: body.text ?? body.caption ?? media?.[0].caption ?? "", files, silent: String(body.disable_notification) === "true" });
      const one = { message_id: Number(saved.id) };
      return ok(media ? media.map((_, i) => ({ message_id: one.message_id + i })) : one);
    },
    "discord.com"({ path, method, body }) {
      if (!path.startsWith(`/api/v10/webhooks/998877665544/${TOKENS.discord}`)) return answer({ message: "Unknown Webhook" }, 404);
      if (method === "GET") return answer({ id: "998877665544", name: "Lessons", guild_id: "1", channel_id: "2" });
      const message = path.split("/messages/")[1];
      if (method === "DELETE") return drop("discord", message), answer(null, 204);
      if (method === "PATCH") return Object.assign(posts.discord.find((p) => p.id === message), { text: body.content }), answer({ id: message });
      const payload = body.payload_json ? JSON.parse(body.payload_json) : body;
      return answer({ id: add("discord", { text: payload.content, files: Object.values(body).filter((v) => v && v.size) }).id });
    },
    "social.example"({ path, method, body, bearer }) {
      if (path === "/api/v1/apps") return answer({ client_id: "m-id", client_secret: "m-secret" });
      if (path === "/oauth/token") return answer(body.code === "granted" && body.code_verifier ? { access_token: TOKENS.mastodon } : { error: "invalid_grant" }, body.code === "granted" ? 200 : 400);
      if (path === "/api/v2/instance") return answer({ configuration: { statuses: { max_characters: 500, max_media_attachments: 4, characters_reserved_per_url: 23 }, media_attachments: { image_size_limit: 16_000_000, video_size_limit: 99_000_000 } } });
      if (bearer !== TOKENS.mastodon) return answer({ error: "The access token is invalid" }, 401);
      const status = (p) => ({ id: p.id, content: `<p>${p.text}</p>`, created_at: p.createdAt, url: `https://social.example/@mostafa/${p.id}`, visibility: p.visibility, favourites_count: p.likes || 0, media_attachments: [], account: { id: "42", acct: "mostafa" } });
      if (path === "/api/v1/accounts/verify_credentials") return answer({ id: "42", acct: "mostafa", url: "https://social.example/@mostafa" });
      if (path === "/api/v2/media") return answer({ id: upload("mastodon", body.file, { description: body.description }).id });
      if (path === "/api/v1/accounts/42/statuses") return answer(posts.mastodon.map(status));
      if (path === "/api/v1/statuses") {
        if (body.in_reply_to_id && !posts.mastodon.some((p) => p.id === body.in_reply_to_id)) return replies.push({ to: body.in_reply_to_id, text: body.status }), answer({ id: id() });
        return answer(status(add("mastodon", { text: body.status, visibility: body.visibility, lang: body.language, media: body.media_ids, spoiler: body.spoiler_text })));
      }
      const [, postId, action] = /^\/api\/v1\/statuses\/(\w+)(?:\/(\w+))?$/.exec(path) || [];
      if (action === "context") {
        const comment = { id: "c1", content: "<p>إيه الفرق عن الـ retry؟</p>", created_at: iso(), in_reply_to_id: postId, account: { id: "7", acct: "sara" }, visibility: "public", favourites_count: 1, favourited: false };
        return answer({ descendants: [comment, ...replies.map((r, i) => ({ ...comment, id: `r${i}`, content: `<p>${r.text}</p>`, in_reply_to_id: r.to, account: { id: "42", acct: "mostafa" } }))] });
      }
      if (action === "favourite") return replies.push({ to: postId, text: "", like: true }) && answer({ id: postId });
      if (method === "DELETE") return drop("mastodon", postId), answer({});
    },
    "bsky.social"({ path, body, raw, bearer }) {
      const method = path.replace("/xrpc/", "");
      if (method === "com.atproto.server.createSession") return body.password === TOKENS.bluesky ? answer({ did: "did:plc:me", handle: "mostafa.bsky.social", accessJwt: BLUESKY_SESSION }) : answer({ message: "Invalid identifier or password" }, 401);
      if (bearer !== BLUESKY_SESSION) return answer({ message: "Token could not be verified" }, 401);
      if (method === "com.atproto.server.getServiceAuth") return answer({ token: "video-pass" });
      if (method === "com.atproto.repo.uploadBlob") return answer({ blob: { $type: "blob", ref: { $link: upload("bluesky", raw).id } } });
      if (method === "com.atproto.repo.createRecord") return answer({ uri: `at://did:plc:me/app.bsky.feed.post/${add("bluesky", { text: body.record.text, record: body.record }).id}`, cid: "cid" });
      if (method === "com.atproto.repo.deleteRecord") return drop("bluesky", body.rkey), answer({});
      if (method === "app.bsky.feed.getAuthorFeed") return answer({ feed: posts.bluesky.map((p) => ({ post: { uri: `at://did:plc:me/app.bsky.feed.post/${p.id}`, cid: "cid", author: { did: "did:plc:me", handle: "mostafa.bsky.social" }, record: p.record, likeCount: 3 } })) });
    },
    "video.bsky.app"({ path, raw, bearer }) {
      if (path.endsWith("getJobStatus")) return answer({ jobStatus: { jobId: "j1", state: "JOB_STATE_COMPLETED", blob: { $type: "blob", ref: { $link: "video" } } } });
      if (bearer !== "video-pass") return answer({ message: "Unauthorized" }, 401);
      upload("bluesky", raw);
      return answer({ jobStatus: { jobId: "j1", state: "JOB_STATE_ENCODING", progress: 40 } });
    },
    "blog.example"({ url, path, method, body, raw, authorization }) {
      const route = path.replace(/^\/wp-json\//, "");
      if (path === "/wp-json/") return answer({ name: "Mostafa&#8217;s blog", namespaces: ["wp/v2"], authentication: { "application-passwords": { endpoints: { authorization: "https://blog.example/wp-admin/authorize-application.php" } } } });
      if (authorization !== `Basic ${Buffer.from(`mostafa:${TOKENS.wordpress}`).toString("base64")}`) return answer({ message: "Sorry, you are not allowed to do that." }, 401);
      if (route === "wp/v2/users/me") return answer({ id: 5, capabilities: { publish_posts: true } });
      if (route === "wp/v2/media") return answer({ id: Number(upload("wordpress", raw).id), source_url: "https://blog.example/f" });
      if (route.startsWith("wp/v2/media/")) return answer({});
      if (route === "wp/v2/tags") return method === "GET" ? answer([]) : answer({ id: Number(id()), name: body.name });
      if (route === "wp/v2/posts" && method === "GET") return answer(posts.wordpress.map((p) => ({ id: Number(p.id), title: { raw: p.title }, excerpt: { rendered: "" }, status: p.status, date_gmt: p.createdAt.slice(0, 19), link: `https://blog.example/${p.id}` })), 200, { "x-wp-totalpages": "1" });
      if (route === "wp/v2/posts") {
        const saved = add("wordpress", body);
        return answer({ id: Number(saved.id), link: `https://blog.example/${saved.id}` });
      }
      if (method === "DELETE") return drop("wordpress", route.split("/").pop()), answer({});
      void url;
    },
    "dev.to"({ path, method, body, headers }) {
      if (headers.get("api-key") !== TOKENS.dev) return answer({ error: "unauthorized" }, 401);
      if (path === "/api/users/me") return answer({ id: 9, username: "mostafa" });
      if (path === "/api/articles/me/all") return answer(posts.dev.map((p) => ({ id: Number(p.id), title: p.title, body_markdown: p.body_markdown, published: p.published, published_at: p.createdAt, url: `https://dev.to/mostafa/${p.id}`, tag_list: p.tags })));
      if (path === "/api/articles") {
        const saved = add("dev", body.article);
        return answer({ id: Number(saved.id), url: `https://dev.to/mostafa/${saved.id}` }, 201);
      }
      if (method === "PUT") return Object.assign(posts.dev.find((p) => path.endsWith(`/${p.id}`)), body.article), answer({});
    },
    "api.linkedin.com"({ url, path, method, body, bearer }) {
      if (bearer !== TOKENS.linkedin) return answer({ message: "Invalid access token" }, 401);
      if (path === "/v2/userinfo") return answer({ sub: "li1", name: "Mostafa ElSheikh" });
      const [, kind, one] = /^\/rest\/(image|document|video)s(?:\/(.+))?$/.exec(path) || [];
      if (kind && one) return answer({ status: "AVAILABLE" });
      if (kind && url.searchParams.get("action") === "finalizeUpload") return answer({});
      if (kind) {
        const size = body.initializeUploadRequest.fileSizeBytes;
        const at = "https://www.linkedin.com/dms-uploads/1";
        return answer({ value: { [kind]: `urn:li:${kind}:${id()}`, uploadUrl: at, ...(size ? { uploadToken: "", uploadInstructions: [{ uploadUrl: at, firstByte: 0, lastByte: size - 1 }] } : {}) } });
      }
      if (path === "/rest/posts") return answer(null, 201, { "x-restli-id": `urn:li:share:${add("linkedin", { text: body.commentary, content: body.content, visibility: body.visibility }).id}` });
      const postId = decodeURIComponent(path).split(":").pop();
      if (method === "DELETE") return drop("linkedin", postId), answer(null, 204);
      return Object.assign(posts.linkedin.find((p) => p.id === postId), { text: body.patch.$set.commentary }), answer(null, 204);
    },
    "www.linkedin.com": ({ raw }) => (upload("linkedin", raw), answer(null, 201, { etag: '"e1"' })),
    "graph.threads.net"({ url, path, method, body }) {
      if ((url.searchParams.get("access_token") || body.access_token) !== TOKENS.threads) return answer({ error: { message: "Invalid OAuth access token" } }, 401);
      if (path === "/me") return answer({ id: "t1", username: "mostafa" });
      if (path === "/me/threads" && method === "GET") return answer({ data: posts.threads.map((p) => ({ id: p.id, text: p.text, media_type: p.kind, timestamp: p.createdAt, permalink: `https://www.threads.com/@mostafa/post/${p.id}` })) });
      if (path === "/me/threads") {
        const file = body.image_url || body.video_url;
        if (file && !lent.has(new URL(file).pathname)) return answer({ error: { message: "The media could not be fetched" } }, 400);
        const c = id();
        containers.set(c, body);
        return answer({ id: c });
      }
      if (path === "/me/threads_publish") {
        const c = containers.get(body.creation_id);
        return answer({ id: add("threads", { text: c.text, kind: c.media_type, topic: c.topic_tag, items: c.children ? c.children.split(",").length : 0 }).id });
      }
      if (method === "DELETE") return drop("threads", path.slice(1)), answer({ success: true });
      return answer({ status: "FINISHED", permalink: `https://www.threads.com/@mostafa/post${path}` });
    },
    /** The person's own cloud, which lends files to Instagram and Threads. */
    "lessons.s3.example"({ path, method, raw }) {
      if (method === "PUT") lent.set(path, raw.size);
      if (method === "DELETE") lent.delete(path);
      return answer(null, method === "DELETE" ? 204 : 200);
    },
  };

  async function fetch(address, init = {}) {
    const url = new URL(address);
    const headers = new Headers(init.headers);
    const authorization = headers.get("authorization") || "";
    const method = init.method || "GET";
    if (refusal && refusal.host === url.host && method !== "GET") {
      const { message } = refusal;
      refusal = null;
      return answer({ message, description: message, error: { message } }, 403);
    }
    const route = hosts[url.host];
    const path = url.pathname.replace(/^\/v\d+\.\d+(?=\/)/, "");
    const res = route && (await route({ url, path, method, headers, body: readBody(init.body), raw: init.body, authorization, bearer: authorization.replace(/^Bearer /, "") }));
    if (!res) throw new Error(`The tests know no answer to ${method} ${url.host}${url.pathname.replace(/bot[^/]+/, "bot…")}`);
    return res;
  }

  return { fetch, posts, uploads, replies, lent, playlists, refuse: (host, message) => void (refusal = { host, message }) };
}

module.exports = { TOKENS, BLUESKY_SESSION, createPlatforms };
