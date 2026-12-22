"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { browserFor } = require("../src/social/auth");
const { CONNECTORS, connector } = require("../src/social/connectors");
const { facets } = require("../src/social/connectors/bluesky");
const { littleText } = require("../src/social/connectors/linkedin");
const { MINUTE, DAY } = require("../src/social/queue");
const { T0, json, post, settle, setup } = require("./helpers/social");

const text = (t, over) => [{ id: "u1", kind: "text", text: t, ...over }];
const jpg = (s, over) => ({ file: s.put(`pic${Math.random()}`, "jpg"), mime: "image/jpeg", ...over });
const mp4 = (s, over) => ({ file: s.put("clip", "mp4"), mime: "video/mp4", ...over });
const body = (c) => JSON.parse(c.body);
const plan = { now: () => T0 };

// ---- Telegram ----

const telegram = (over = {}) => (c) => {
  const method = c.url.split("/").pop();
  const r = { getMe: { id: 9, username: "studio_bot" }, getChat: { id: -1001234567890, title: "قناة", username: "kanat", type: "channel" }, getChatMember: { status: "administrator", can_post_messages: true }, sendMediaGroup: [{ message_id: 5 }, { message_id: 6 }], ...over }[method];
  return json({ ok: true, result: r === undefined ? { message_id: 5 } : r });
};

test("Telegram: connects a channel the bot may post to, and says what to change when it may not", async () => {
  const fetch = (over) => async (url, init = {}) => telegram(over)({ url, ...init });
  const fields = { token: `12345678:${"A".repeat(35)}`, channel: "https://t.me/kanat" };
  const [a] = await CONNECTORS.telegram.connect({ fields, fetch: fetch() });
  assert.deepEqual([a.externalId, a.name, a.handle], ["-1001234567890", "قناة", "kanat"]);
  await assert.rejects(CONNECTORS.telegram.connect({ fields, fetch: fetch({ getChatMember: { status: "administrator", can_post_messages: false } }) }), /@studio_bot an administrator/);
  await assert.rejects(CONNECTORS.telegram.connect({ fields: { ...fields, token: "12/../getMe" }, fetch: () => assert.fail("no request") }), /bot token/);
});

test("Telegram: an album keeps a caption per picture, is remembered, and is edited and deleted whole", async () => {
  const s = setup({ answer: telegram({ deleteMessages: true }) });
  await s.service.publish(post("telegram", [{ id: "u1", kind: "carousel", text: "Two", silent: true, media: [jpg(s, { caption: "One" }), mp4(s, { caption: "Two b" })] }]));
  await settle(s);
  const sent = s.calls[0].body;
  assert.equal(sent.disable_notification, "true");
  assert.deepEqual(JSON.parse(sent.media), [{ type: "photo", media: "attach://f0", caption: "Two" }, { type: "video", media: "attach://f1", caption: "Two b" }]);
  assert.equal(s.job().results[0].url, "https://t.me/mostafa/5");
  s.clock.t += 60 * DAY;
  await s.service.libraryRead("acc-telegram");
  const [old] = s.service.library()["acc-telegram"].posts;
  assert.deepEqual([old.text, old.kind, old.maxText], ["Two", "album", 1024]);
  await s.service.libraryUpdate("acc-telegram", "5", { text: "Better" });
  assert.match(s.calls.at(-1).url, /editMessageCaption$/);
  await assert.rejects(s.service.libraryUpdate("acc-telegram", "5", { text: "x".repeat(1025) }), /too long/);
  await s.service.libraryRemove("acc-telegram", "5");
  assert.deepEqual(body(s.calls.at(-1)).message_ids, [5, 6]);
  assert.equal(s.service.library()["acc-telegram"].posts.length, 0);
});

test("Telegram: a PDF goes as a document, and an error never shows the token", async () => {
  const s = setup({ answer: (c) => (c.url.endsWith("/sendDocument") ? json({ ok: false, description: "Bad Request: chat not found" }, 400) : json({ ok: true })) });
  await s.service.publish(post("telegram", [{ id: "u1", kind: "document", text: "Notes", media: [{ file: s.put("%PDF", "pdf"), mime: "application/pdf", name: "درس.pdf" }] }]));
  await settle(s, "failed");
  assert.equal(s.job().error, "Telegram: Bad Request: chat not found");
  assert.equal(s.calls[0].body.document.name, "درس.pdf");
});

// ---- Discord ----

test("Discord: posts through the webhook without pinging anyone, then edits and deletes", async () => {
  const s = setup({ answer: () => json({ id: "77" }) });
  await s.service.publish(post("discord", [{ id: "u1", kind: "photos", text: "@everyone new lesson", media: [jpg(s, { alt: "A diagram" })] }]));
  await settle(s);
  assert.match(s.calls[0].url, /webhooks\/998877\/tok-discord\?wait=true$/);
  const payload = JSON.parse(s.calls[0].body.payload_json);
  assert.deepEqual(payload.allowed_mentions, { parse: [] });
  assert.equal(payload.attachments[0].description, "A diagram");
  assert.equal(payload.content, "@everyone new lesson");
  assert.equal(s.job().results[0].url, "https://discord.com/channels/g1/c1/77");
  assert.equal(s.service.library()["acc-discord"].posts[0].text, payload.content);
  await s.service.libraryUpdate("acc-discord", "77", { text: "Fixed" });
  assert.equal(s.calls.at(-1).method, "PATCH");
  await s.service.libraryRemove("acc-discord", "77");
  assert.equal(s.calls.at(-1).method, "DELETE");
  await assert.rejects(CONNECTORS.discord.connect({ fields: { webhook: "https://evil.example/api/webhooks/123456/aaaaaaaaaaaaaaaaaaaaaaaa" }, fetch: () => assert.fail("no request") }), /webhook address/);
});

// ---- Mastodon ----

test("Mastodon: registers itself on the server and signs in through the browser", async () => {
  const seen = [];
  const [a] = await CONNECTORS.mastodon.connect({
    fields: { server: "social.example" },
    browser: browserFor({
      port: 53712,
      openExternal: async (u) => {
        const url = new URL(u);
        assert.equal(url.origin, "https://social.example");
        assert.equal(url.searchParams.get("code_challenge_method"), "S256");
        void fetch(`${url.searchParams.get("redirect_uri")}?code=C&state=${url.searchParams.get("state")}`);
      },
    }),
    fetch: async (url, init = {}) => {
      seen.push([url, init.body && JSON.parse(init.body)]);
      if (url.endsWith("/apps")) return json({ client_id: "cid", client_secret: "sec" });
      if (url.endsWith("/token")) return json({ access_token: "tok" });
      if (url.endsWith("verify_credentials")) return json({ id: "42", acct: "mostafa", url: "https://social.example/@mostafa" });
      return json({ configuration: { statuses: { max_characters: 1000, max_media_attachments: 8 } } });
    },
  });
  assert.equal(seen[1][1].code, "C");
  assert.deepEqual([a.name, a.limits.text, a.limits.media, a.limits.link], ["@mostafa@social.example", 1000, 8, 23]);
  await assert.rejects(CONNECTORS.mastodon.connect({ fields: { server: "http://social.example" } }), /https/);
});

test("Mastodon: holds a scheduled post itself and cancels it there; an edit keeps the pictures", async () => {
  const s = setup({
    answer: (c) => {
      if (c.url.endsWith("/api/v2/media")) return json({ id: "m1" }, 202);
      if (c.url.endsWith("/media/m1")) return json({ id: "m1" }, s.calls.filter((x) => x.url.endsWith("/media/m1")).length > 1 ? 200 : 206);
      if (c.url.includes("/accounts/42/statuses")) return json([{ id: "8", content: "<p>Old &amp; <b>good</b></p>", visibility: "public", created_at: "2026-01-01", url: "https://social.example/8", media_attachments: [{ id: "m9", type: "image", preview_url: "https://x/p.png", description: "D" }] }]);
      if (c.url.endsWith("/statuses/8")) return json({ id: "8", content: "<p>New</p>", media_attachments: [{ id: "m9", type: "image", description: "D" }] });
      return json({ id: "sched1" });
    },
  });
  await s.service.publish(post("mastodon", [{ id: "u1", kind: "photos", text: "Hi", lang: "ar", spoiler: "Answer", media: [jpg(s, { alt: "Alt" })] }], T0 + DAY));
  await settle(s, "scheduled");
  const sent = s.calls.find((c) => c.url.endsWith("/api/v1/statuses"));
  assert.deepEqual(body(sent), { status: "Hi", visibility: "public", language: "ar", spoiler_text: "Answer", sensitive: true, media_ids: ["m1"], scheduled_at: "2026-12-23T12:00:00.000Z" });
  assert.ok(sent.headers.get("idempotency-key"));
  await s.service.remove(s.job().id);
  assert.match(s.calls.at(-1).url, /scheduled_statuses\/sched1$/);
  await s.service.libraryRead("acc-mastodon");
  assert.equal(s.service.library()["acc-mastodon"].posts[0].text, "Old & good");
  await s.service.libraryUpdate("acc-mastodon", "8", { text: "New" });
  assert.deepEqual([body(s.calls.at(-1)).media_ids, body(s.calls.at(-1)).media_attributes], [["m9"], [{ id: "m9", description: "D" }]]);
});

test("Mastodon: a thread is posted from this Mac at its time, each answering the last", async () => {
  let n = 0;
  const s = setup({ answer: () => json({ id: `s${++n}`, url: "https://social.example/s" }) });
  await s.service.publish(post("mastodon", [...text("One"), { id: "u2", kind: "text", text: "Two", reply: true }], T0 + DAY));
  assert.equal(s.calls.length, 0);
  s.clock.t = T0 + DAY + 1;
  await s.service.tick();
  await settle(s);
  assert.equal(body(s.calls[1]).in_reply_to_id, "s1");
  assert.equal(body(s.calls[1]).scheduled_at, undefined);
});

// ---- Bluesky ----

test("Bluesky: links and hashtags are marked by byte position, also after Arabic", () => {
  const t = "درس #kafka هنا https://a.dev/x، تمام";
  const bytes = Buffer.from(t);
  assert.deepEqual(facets(t).map((f) => bytes.subarray(f.index.byteStart, f.index.byteEnd).toString()), ["https://a.dev/x", "#kafka"]);
  assert.equal(facets("https://a.dev/#part").length, 1);
});

test("Bluesky: pictures, a thread, and a session renewed with the app password", async () => {
  const jwt = (exp) => `h.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.s`;
  let n = 0;
  const s = setup({
    answer: (c) => {
      if (c.url.endsWith("createSession")) return json({ did: "did:plc:me", handle: "me.bsky.social", accessJwt: jwt(T0 / 1000 + 7200), didDoc: { service: [{ type: "AtprotoPersonalDataServer", serviceEndpoint: "https://pds.example" }] } });
      if (c.url.endsWith("uploadBlob")) return json({ blob: { ref: "b" } });
      return json({ uri: `at://did:plc:me/app.bsky.feed.post/r${++n}`, cid: `c${n}` });
    },
  });
  const accounts = JSON.parse(s.secrets.data.me_learn_studio_social_accounts_v1);
  accounts.find((a) => a.platform === "bluesky").tokens.expiresAt = T0 - 1;
  s.secrets.data.me_learn_studio_social_accounts_v1 = JSON.stringify(accounts);
  await s.service.publish(post("bluesky", [{ id: "u1", kind: "photos", text: "One", media: [jpg(s, { alt: "Alt", width: 4, height: 3 })] }, { id: "u2", kind: "text", text: "Two", reply: true }]));
  await settle(s);
  assert.equal(s.calls.filter((c) => c.url.endsWith("createSession")).length, 1);
  const [first, second] = s.calls.filter((c) => c.url.endsWith("createRecord")).map((c) => body(c).record);
  assert.deepEqual(first.embed.images[0], { image: { ref: "b" }, alt: "Alt", aspectRatio: { width: 4, height: 3 } });
  assert.deepEqual(second.reply, { root: { uri: "at://did:plc:me/app.bsky.feed.post/r1", cid: "c1" }, parent: { uri: "at://did:plc:me/app.bsky.feed.post/r1", cid: "c1" } });
  assert.equal(s.job().results[1].url, "https://bsky.app/profile/me.bsky.social/post/r2");
  assert.equal(JSON.stringify(s.service.snapshot()).includes("aaaa-bbbb"), false);
});

test("Bluesky: a video goes through the video service with its subtitles; the account's own password is refused", async () => {
  let polls = 0;
  const s = setup({
    answer: (c) => {
      if (c.url.includes("getServiceAuth")) return json({ token: "svc" });
      if (c.url.includes("uploadVideo")) return json({ jobId: "j1", state: "JOB_STATE_CREATED" });
      if (c.url.includes("getJobStatus")) return json({ jobStatus: ++polls < 3 ? { jobId: "j1", state: "JOB_STATE_ENCODING", progress: 40 } : { jobId: "j1", blob: { ref: "v" } } });
      if (c.url.endsWith("uploadBlob")) return json({ blob: { ref: "vtt" } });
      return json({ uri: "at://did:plc:me/app.bsky.feed.post/r", cid: "c" });
    },
  });
  await s.service.publish(post("bluesky", [{ id: "u1", kind: "video", text: "", media: [mp4(s, { width: 16, height: 9, captions: { file: s.put("WEBVTT", "vtt"), mime: "text/vtt", lang: "ar" } })] }]));
  await settle(s);
  assert.equal(new URL(s.calls.find((c) => c.url.includes("getServiceAuth")).url).searchParams.get("aud"), "did:web:pds.example");
  assert.equal(s.calls.find((c) => c.url.includes("uploadVideo")).headers.get("authorization"), "Bearer svc");
  assert.deepEqual(body(s.calls.at(-1)).record.embed, { $type: "app.bsky.embed.video", video: { ref: "v" }, captions: [{ lang: "ar", file: { ref: "vtt" } }], aspectRatio: { width: 16, height: 9 } });
  await assert.rejects(CONNECTORS.bluesky.connect({ fields: { handle: "me.bsky.social", password: "MyRealPassword" }, ...plan }), /app password/);
});

// ---- WordPress ----

test("WordPress: the site itself makes the password, after its own page asks", async () => {
  const seen = [];
  const wp = (over = {}) => async (url, init = {}) => {
    seen.push([url, init.headers]);
    if (url === "https://blog.example/wp-json/") return new Response(null, { status: 301, headers: { location: "https://www.blog.example/wp-json/" } });
    if (url.endsWith("/wp-json/")) return json({ name: "Mostafa&#039;s blog", namespaces: ["wp/v2"], authentication: { "application-passwords": { endpoints: { authorization: "https://www.blog.example/wp-admin/authorize-application.php" } } }, ...over });
    return json({ id: 5, capabilities: { publish_posts: true } });
  };
  const browser = browserFor({
    port: 53713,
    openExternal: async (u) => {
      const url = new URL(u);
      assert.equal(url.searchParams.get("app_name"), "Learn Studio");
      void fetch(`${url.searchParams.get("success_url")}&site_url=x&user_login=mo&password=abcd%20efgh`);
    },
  });
  const [a] = await CONNECTORS.wordpress.connect({ fields: { site: "blog.example/wp-admin/" }, fetch: wp(), browser });
  assert.deepEqual([a.name, a.externalId, a.tokens.root], ["Mostafa's blog", "https://www.blog.example/wp-json/#5", "https://www.blog.example/wp-json/"]);
  assert.equal(seen.at(-1)[1].authorization, `Basic ${Buffer.from("mo:abcd efgh").toString("base64")}`);
  await assert.rejects(CONNECTORS.wordpress.connect({ fields: { site: "blog.example" }, fetch: wp({ authentication: {} }), browser }), /switched off/);
  await assert.rejects(CONNECTORS.wordpress.connect({ fields: { site: "blog.example" }, fetch: wp({ authentication: { "application-passwords": { endpoints: { authorization: "https://evil.example/" } } } }), browser }), /another address/);
});

test("WordPress: a scheduled article with a cover, blocks and tags; only the title is edited", async () => {
  let id = 10;
  const s = setup({
    answer: (c) => {
      if (c.url.includes("/tags?")) return json([{ id: 3, name: "Kafka" }]);
      if (c.url.endsWith("/media")) return json({ id: ++id, source_url: `https://blog.example/${id}.jpg` });
      if (c.url.includes("/posts?")) return json([{ id: 7, title: { raw: "T" }, excerpt: { rendered: "<p>E</p>" }, date_gmt: "2026-01-01T00:00:00", status: "future", link: "https://blog.example/t" }], 200, { "x-wp-totalpages": "2" });
      return json({ id: 7, link: "https://blog.example/t" });
    },
  });
  await s.service.publish(post("wordpress", [{ id: "u1", kind: "article", title: "درس", text: "A < B\nsee https://a.dev.\n\nTwo", media: [jpg(s, { alt: "Cover" }), jpg(s, { caption: "<b>" })], article: { tags: ["kafka", "New"] } }], T0 + DAY));
  await settle(s, "scheduled");
  const sent = body(s.calls.at(-1));
  assert.deepEqual([sent.status, sent.date_gmt, sent.featured_media, sent.tags], ["future", "2026-12-23T12:00:00", 11, [3, 7]]);
  assert.match(sent.content, /<p>A &lt; B<br>see <a href="https:\/\/a\.dev">https:\/\/a\.dev<\/a>\.<\/p>/);
  assert.match(sent.content, /wp-image-12.*&lt;b&gt;/);
  assert.equal(sent.content.includes("wp-image-11"), false);
  await s.service.libraryRead("acc-wordpress");
  assert.equal(s.service.library()["acc-wordpress"].next, "2");
  assert.equal(s.service.library()["acc-wordpress"].posts[0].publishAt, "2026-01-01T00:00:00Z");
  await s.service.libraryUpdate("acc-wordpress", "7", { title: "New title" });
  assert.deepEqual(body(s.calls.at(-1)), { title: "New title" });
  await assert.rejects(s.service.libraryUpdate("acc-wordpress", "7", { text: "x" }), /does not let/);
});

// ---- DEV ----

test("DEV: an article with four tags at most, unpublished instead of deleted", async () => {
  const s = setup({ answer: (c) => (c.url.includes("/me/all") ? json([{ id: 3, title: "T", body_markdown: "B", tag_list: ["a"], published: true, url: "https://dev.to/m/t", page_views_count: 9 }]) : json({ id: 3, url: "https://dev.to/m/t" })) });
  await s.service.publish(post("dev", [{ id: "u1", kind: "article", title: "T", text: "# B", article: { tags: ["a", "b", "c", "d", "e"], series: "S", canonicalUrl: "https://blog.example/t" } }]));
  await settle(s);
  assert.deepEqual(body(s.calls[0]).article, { title: "T", body_markdown: "# B", published: true, tags: ["a", "b", "c", "d"], series: "S", canonical_url: "https://blog.example/t" });
  assert.equal(s.calls[0].headers.get("api-key"), "tok-dev");
  await s.service.libraryRead("acc-dev");
  await assert.rejects(s.service.libraryUpdate("acc-dev", "3", { tags: ["a", "b", "c", "d", "e"] }), /tags/);
  await s.service.libraryRemove("acc-dev", "3");
  assert.deepEqual([s.calls.at(-1).method, body(s.calls.at(-1))], ["PUT", { article: { published: false } }]);
});

// ---- LinkedIn ----

test("LinkedIn: text is escaped but hashtags stay; two pictures, and a video in parts", async () => {
  assert.equal(littleText("a (b) #tag # x_y"), "a \\(b\\) #tag \\# x\\_y");
  let img = 0;
  const s = setup({
    answer: (c) => {
      if (c.url.includes("images?action")) return json({ value: { uploadUrl: "https://www.linkedin.com/dms-uploads/i", image: `urn:li:image:${++img}` } });
      if (c.url.includes("videos?action=init")) return json({ value: { video: "urn:li:video:1", uploadToken: "", uploadInstructions: [{ uploadUrl: "https://www.linkedin.com/dms-uploads/1", firstByte: 0, lastByte: 1 }, { uploadUrl: "https://www.linkedin.com/dms-uploads/2", firstByte: 2, lastByte: 3 }] } });
      if (c.url.endsWith("urn%3Ali%3Avideo%3A1")) return json({ status: "AVAILABLE" });
      if (c.url.endsWith("/rest/posts")) return new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:9" } });
      return new Response(null, { status: 200, headers: { etag: `"e${c.url.at(-1)}"` } });
    },
  });
  await s.service.publish(post("linkedin", [{ id: "u1", kind: "photos", text: "Hi", visibility: "private", media: [jpg(s), jpg(s, { alt: "Alt" })] }, { id: "u2", kind: "video", text: "Clip", title: "T", media: [mp4(s)] }]));
  await settle(s);
  const [pics, clip] = s.calls.filter((c) => c.url.endsWith("/rest/posts")).map(body);
  assert.deepEqual(pics.content, { multiImage: { images: [{ id: "urn:li:image:1" }, { id: "urn:li:image:2", altText: "Alt" }] } });
  assert.deepEqual([pics.author, pics.visibility], ["urn:li:person:linkedin-1", "CONNECTIONS"]);
  assert.deepEqual(clip.content, { media: { id: "urn:li:video:1", title: "T" } });
  assert.deepEqual(body(s.calls.find((c) => c.url.includes("finalizeUpload"))).finalizeUploadRequest.uploadedPartIds, ["e1", "e2"]);
  assert.equal(s.calls.find((c) => c.url.endsWith("/2")).headers.get("authorization"), null);
  await s.service.libraryUpdate("acc-linkedin", "urn:li:share:9", { text: "New" });
  assert.equal(s.calls.at(-1).headers.get("x-restli-method"), "PARTIAL_UPDATE");
});

test("LinkedIn: a sign-in that nothing can renew shows its end, and says to connect again after it", async () => {
  const s = setup({ tokens: { linkedin: { expiresAt: T0 + MINUTE } }, answer: () => assert.fail("no request") });
  assert.equal(s.service.snapshot().accounts.find((a) => a.platform === "linkedin").endsAt, T0 + MINUTE);
  s.clock.t = T0 + 2 * MINUTE;
  await assert.rejects(s.service.accessToken("acc-linkedin"), /Connect linkedin again/);
});

// ---- Threads ----

test("Threads: files are lent through the user's cloud, and nothing is published before it is ready", async () => {
  let id = 0;
  const s = setup({
    cloud: [{ id: "c1", provider: "s3", endpoint: "https://r2.example.com", region: "auto", bucket: "b", prefix: "", accessKeyId: "AK", secretAccessKey: "SK", pathStyle: true }],
    answer: (c) => {
      if (c.url.startsWith("https://r2.")) return new Response(null, { status: 200 });
      if (c.url.includes("fields=status")) return json({ status: "FINISHED" });
      if (c.url.includes("fields=permalink")) return json({ permalink: "https://www.threads.com/@m/post/x" });
      return json({ id: `t${++id}` });
    },
  });
  const units = [{ id: "u1", kind: "carousel", text: "Hi", topic: "Kafka", media: [jpg(s), mp4(s)] }];
  await assert.rejects(s.service.publish(post("threads", units)), /linked cloud/);
  s.service.savePrefs({ imageHost: { connectionId: "c1", clientId: "" } });
  await s.service.publish(post("threads", units));
  await settle(s);
  const made = s.calls.filter((c) => c.url.endsWith("/me/threads")).map((c) => c.body);
  assert.match(made[1].video_url, /^https:\/\/r2\.example\.com\/b\/social-temp\/[0-9a-f]{32}\.mp4\?/);
  assert.deepEqual([made[2].media_type, made[2].children, made[2].topic_tag], ["CAROUSEL", "t1,t2", "Kafka"]);
  assert.equal(s.calls.find((c) => c.url.endsWith("threads_publish")).body.creation_id, "t3");
  assert.equal(s.calls.filter((c) => c.method === "DELETE" && c.url.startsWith("https://r2.")).length, 2);
  assert.equal(s.job().results[0].url, "https://www.threads.com/@m/post/x");
});

test("Threads: the token is renewed long before its end, and a failed renewal does not stop a post", async () => {
  let fail = true;
  const s = setup({ tokens: { threads: { expiresAt: T0 + 20 * DAY } }, answer: () => (fail ? json({ error: { message: "down" } }, 500) : json({ access_token: "tok-new", expires_in: 5184000 })) });
  assert.equal(await s.service.accessToken("acc-threads"), "tok-threads");
  fail = false;
  assert.equal(await s.service.accessToken("acc-threads"), "tok-new");
  const n = s.calls.length;
  await s.service.accessToken("acc-threads");
  assert.equal(s.calls.length, n);
});

// ---- YouTube extras ----

test("YouTube: subtitles and a playlist are added after the upload; a failure there is told, not retried", async () => {
  const s = setup({
    answer: (c) => {
      if (c.url.includes("uploadType=resumable")) return json({}, 200, { location: "https://www.googleapis.com/upload/s" });
      if (c.url.endsWith("/upload/s")) return json({ id: "v1" });
      if (c.url.includes("/captions")) return json({ id: "c1" });
      if (c.url.includes("/playlists")) return c.method === "POST" ? json({ id: "PL2" }) : json({ items: [{ id: "PL1", snippet: { title: "Kafka" } }] });
      return json({ error: { message: "Playlist not found" } }, 404);
    },
  });
  assert.deepEqual(await s.service.playlists("acc-youtube"), [{ id: "PL1", title: "Kafka" }]);
  assert.deepEqual(await s.service.createPlaylist("acc-youtube", "New"), { id: "PL2", title: "New" });
  await assert.rejects(s.service.playlists("acc-facebook"), /no playlists/);
  const media = [mp4(s, { captions: { file: s.put("WEBVTT", "vtt"), mime: "text/vtt", lang: "ar" } })];
  await s.service.publish(post("youtube", [{ id: "u1", kind: "video", title: "T", text: "", media, youtube: { privacy: "public", playlistId: "PL1" } }]));
  await settle(s);
  assert.match(s.calls.find((c) => c.url.includes("/captions")).headers.get("content-type"), /^multipart\/related; boundary=ls-/);
  assert.equal(body(s.calls.at(-1)).snippet.resourceId.videoId, "v1");
  assert.equal(s.job().results[0].warning, "The video is up, but it was not added to the playlist. YouTube playlist: Playlist not found");
});

// ---- Comments ----

test("comments: read, answered under the right one, liked where the platform allows; unknown ones are refused", async () => {
  const s = setup({
    answer: (c) => {
      if (c.url.includes("published_posts")) return json({ data: [{ id: "p_1", message: "Post" }] });
      if (c.url.includes("/comments?")) return json({ data: [{ id: "c1", message: "سؤال", from: { id: "7", name: "Sara" }, like_count: 2, comments: { data: [{ id: "c2", message: "Answer", from: { id: "facebook-1", name: "Page" } }] } }] });
      return json({ id: "c3" });
    },
  });
  await assert.rejects(s.service.comments("acc-facebook", "p_1"), /not in the list/);
  await s.service.libraryRead("acc-facebook");
  const list = await s.service.comments("acc-facebook", "p_1");
  assert.deepEqual(list.map((c) => [c.author, c.mine, c.nested, c.can.like]), [["Sara", false, false, true], ["Page", true, true, true]]);
  await s.service.reply("acc-facebook", "p_1", "c1", " شكرا ");
  assert.match(s.calls.at(-1).url, /\/c1\/comments$/);
  assert.equal(s.calls.at(-1).body.message, "شكرا");
  await s.service.likeComment("acc-facebook", "p_1", "c1");
  assert.match(s.calls.at(-1).url, /\/c1\/likes$/);
  const n = s.calls.length;
  await assert.rejects(s.service.reply("acc-facebook", "p_1", "other", "x"), /Read the comments again/);
  await assert.rejects(s.service.reply("acc-facebook", "p_1", null, "  "), /empty/);
  assert.equal(s.calls.length, n);
});

const COMMENTS = {
  instagram: { list: { data: [{ id: "i1" }] }, read: { data: [{ id: "c1", text: "Q", username: "sara", replies: { data: [{ id: "c2", text: "R", username: "ali" }] } }] }, answer: /\/c1\/replies$/ },
  youtube: { list: { items: [{ id: "i1", contentDetails: { videoId: "i1" }, snippet: {} }] }, read: { items: [{ snippet: { topLevelComment: { id: "c1", snippet: { textDisplay: "Q", authorDisplayName: "@sara" } } }, replies: { comments: [{ id: "c2", snippet: { textDisplay: "R" } }] } }] }, answer: /\/comments\?part=snippet$/, sent: (b) => b.snippet.parentId === "c1" },
  mastodon: { list: [{ id: "i1", content: "P" }], read: { descendants: [{ id: "c1", content: "<p>Q</p>", in_reply_to_id: "i1", account: { id: "9", acct: "sara@x" } }, { id: "c2", content: "R", in_reply_to_id: "c1", visibility: "unlisted", account: { id: "8", acct: "ali" } }] }, answer: /\/statuses$/, sent: (b) => b.in_reply_to_id === "c2" && b.status === "@ali Thanks" && b.visibility === "unlisted" },
  bluesky: { list: { feed: [{ post: { uri: "i1", cid: "ci", author: { did: "did:plc:me" }, record: { text: "P" } } }] }, read: { thread: { replies: [{ post: { uri: "c1", cid: "x1", author: { handle: "sara", did: "d" }, record: { text: "Q" } }, replies: [{ post: { uri: "c2", cid: "x2", author: { handle: "ali", did: "e" }, record: { text: "R" } } }] }] } }, answer: /createRecord$/, sent: (b) => b.record.reply.root.uri === "i1" && b.record.reply.parent.cid === "x2" },
  threads: { list: { data: [{ id: "i1", media_type: "TEXT_POST", text: "P" }] }, read: { data: [{ id: "c1", text: "Q", username: "sara", replied_to: { id: "i1" } }, { id: "c2", text: "R", username: "ali", replied_to: { id: "c1" } }] }, answer: /threads_publish$/ },
  wordpress: { list: [{ id: "i1", title: { raw: "P" }, date_gmt: "2026-01-01T00:00:00" }], read: [{ id: "c1", author_name: "Sara", content: { rendered: "<p>Q</p>" } }, { id: "c2", parent: "c1", author_name: "Ali", content: { rendered: "R" } }], answer: /\/comments$/, sent: (b) => b.content === "Thanks" },
};
for (const [platform, d] of Object.entries(COMMENTS)) {
  test(`comments on ${platform}: two levels are read, and an answer to the second goes where the platform wants it`, async () => {
    let reading = false;
    const s = setup({
      answer: (c) => {
        if (c.url.includes("fields=status")) return json({ status: "FINISHED" });
        if (c.method !== "GET") return json({ id: "n1", uri: "n1", cid: "n" });
        return json(reading ? d.read : d.list);
      },
    });
    await s.service.libraryRead(`acc-${platform}`);
    reading = true;
    const list = await s.service.comments(`acc-${platform}`, "i1");
    assert.deepEqual(list.map((c) => [c.text, c.nested, c.can.reply]), [["Q", false, true], ["R", true, true]]);
    await s.service.reply(`acc-${platform}`, "i1", "c2", "Thanks");
    const sent = s.calls.findLast((c) => c.method === "POST");
    assert.match(sent.url, d.answer);
    if (d.sent) assert.ok(d.sent(body(sent)), sent.body);
  });
}

test("DEV comments can be read, not answered", async () => {
  const s = setup({ answer: (c) => json(c.url.includes("/me/all") ? [{ id: 3, title: "T", published: true }] : [{ id_code: "a1", body_html: "<p>Q</p>", user: { username: "sara" }, children: [] }]) });
  await s.service.libraryRead("acc-dev");
  assert.deepEqual((await s.service.comments("acc-dev", "3")).map((c) => [c.author, c.text, c.can.reply]), [["@sara", "Q", false]]);
  await assert.rejects(s.service.reply("acc-dev", "3", "a1", "x"), /does not let/);
});

// ---- Every connector ----

test("every connector says what it takes, and none is reached by an inherited name", () => {
  for (const [name, c] of Object.entries(CONNECTORS)) {
    assert.ok(c.rules.kinds.length && c.textLimit && c.publish && c.library.remove, name);
    assert.ok(c.provider || c.connect, name);
    assert.ok(c.remembers || c.library.list, name);
    assert.equal(!!c.hold, !!c.cancel, `${name}: a post the platform holds can be cancelled there`);
  }
  assert.equal(connector("constructor"), null);
  assert.equal(connector("x"), null);
});

test("connecting from the page: an account is kept with its limits, and no secret is shown", async () => {
  const s = setup({ answer: () => json({ id: 1, username: "me" }) });
  await s.service.connect("dev", { fields: { key: "k".repeat(24) } });
  const shown = s.service.snapshot().accounts.filter((a) => a.platform === "dev");
  assert.equal(shown.length, 2);
  assert.equal(JSON.stringify(s.service.snapshot()).includes("kkkk"), false);
  await assert.rejects(s.service.connect("x", {}), /Unknown platform/);
  await assert.rejects(s.service.connect("__proto__", {}), /Unknown platform/);
});
