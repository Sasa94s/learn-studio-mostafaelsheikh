"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { T0, json, setup, post } = require("./helpers/social");
const { createQueue, startTime, MINUTE, DAY } = require("../src/social/queue");
const { authUrl, connect, SCOPES } = require("../src/social/auth");
const { presign } = require("../src/social/hosting");
const { parsePost } = require("../src/social/validate");
const { PublishError } = require("../src/social/http");

test("Facebook: pictures go up unpublished with their captions, then one post holds them and Facebook keeps the time", async () => {
  let n = 0;
  const s = setup({ answer: (c) => (c.url.endsWith("/photos") ? json({ id: `ph${++n}` }) : json({ id: "page_9" })) });
  const at = T0 + DAY;
  const file = s.put("one", "jpg");
  await s.service.publish(post("facebook", [{ id: "u1", kind: "photos", text: "Hello", media: [{ file, mime: "image/jpeg", caption: "First" }, { file, mime: "image/jpeg" }] }], at));
  await s.service.tick();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(s.calls.length, 3);
  assert.equal(s.calls[0].body.published, "false");
  assert.equal(s.calls[0].body.temporary, "true");
  assert.equal(s.calls[0].body.caption, "First");
  const feed = s.calls[2];
  assert.equal(feed.body["attached_media[1]"], '{"media_fbid":"ph2"}');
  assert.equal(feed.body.scheduled_publish_time, String(at / 1000));
  assert.equal(feed.body.unpublished_content_type, "SCHEDULED");
  assert.equal(feed.headers.get("authorization"), "Bearer tok-facebook");
  assert.ok(s.calls.every((c) => !c.url.includes("tok-")), "no token in a URL");
  assert.equal(s.job().state, "scheduled");
  s.clock.t = at + 1;
  await s.service.tick();
  assert.equal(s.job().state, "published");
});

test("Facebook: a post it is holding is deleted there when removed here", async () => {
  const s = setup({ answer: () => json({ id: "page_9" }) });
  await s.service.publish(post("facebook", [{ id: "u1", kind: "text", text: "Later" }], T0 + DAY));
  await new Promise((r) => setTimeout(r, 20));
  await s.service.remove(s.job().id);
  assert.equal(s.calls.at(-1).method, "DELETE");
  assert.match(s.calls.at(-1).url, /page_9$/);
  assert.equal(s.service.snapshot().jobs.length, 0);
});

test("YouTube: cancelling a scheduled video deletes the upload", async () => {
  const s = setup({ answer: (c) => (c.url.includes("uploadType") ? json({}, 200, { location: "https://www.googleapis.com/upload/s" }) : json({ id: "v7" })) });
  const file = s.put("clip", "mp4");
  await s.service.publish(post("youtube", [{ id: "u1", kind: "video", title: "T", text: "", media: [{ file, mime: "video/mp4" }], youtube: { privacy: "public" } }], T0 + DAY));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(s.job().state, "scheduled");
  await s.service.remove(s.job().id);
  assert.deepEqual([s.calls.at(-1).method, s.calls.at(-1).url], ["DELETE", "https://www.googleapis.com/youtube/v3/videos?id=v7"]);
  assert.equal(s.service.snapshot().jobs.length, 0);
});

test("Facebook: a video goes up in the pieces Facebook asks for", async () => {
  const s = setup({
    answer: (c) => {
      if (c.body.upload_phase === "start") return json({ upload_session_id: "s1", video_id: "v1", start_offset: "0", end_offset: "4" });
      if (c.body.upload_phase === "transfer") return json(c.body.start_offset === "0" ? { start_offset: "4", end_offset: "6" } : { start_offset: "6", end_offset: "6" });
      return json({ success: true });
    },
  });
  await s.service.publish(post("facebook", [{ id: "u1", kind: "video", text: "Clip", title: "T", media: [{ file: s.put("sixsix", "mp4"), mime: "video/mp4" }] }]));
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(s.calls.map((c) => c.body.upload_phase), ["start", "transfer", "transfer", "finish"]);
  assert.equal(s.calls[3].body.description, "Clip");
  assert.equal(s.calls[3].body.published, undefined);
  assert.equal(s.job().state, "published");
  assert.match(s.job().results[0].url, /videos\/v1$/);
});

const s3 = { id: "c1", provider: "s3", endpoint: "https://r2.example.com", region: "auto", bucket: "b", prefix: "learn/", accessKeyId: "AK", secretAccessKey: "SK", pathStyle: true };

test("Instagram: a picture is lent through the user's cloud and taken down; a video is sent directly", async () => {
  let id = 0;
  const s = setup({
    cloud: [s3],
    answer: (c) => {
      if (c.url.startsWith("https://r2.")) return new Response(null, { status: 200 });
      if (c.url.includes("fields=status_code")) return json({ status_code: "FINISHED" });
      if (c.url.includes("fields=permalink")) return json({ permalink: "https://www.instagram.com/p/x/" });
      if (c.url.includes("rupload")) return json({ success: true });
      return json({ id: `m${++id}` });
    },
  });
  s.service.savePrefs({ imageHost: { connectionId: "c1", clientId: "" } });
  const media = [{ file: s.put("pic", "jpg"), mime: "image/jpeg", alt: "A" }, { file: s.put("vid", "mp4"), mime: "video/mp4" }];
  await s.service.publish(post("instagram", [{ id: "u1", kind: "carousel", text: "Mixed", media }]));
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(s.job().error, null);
  assert.equal(s.job().state, "published");
  const cloud = s.calls.filter((c) => c.url.startsWith("https://r2."));
  assert.deepEqual(cloud.map((c) => c.method), ["PUT", "DELETE"]);
  assert.match(cloud[0].url, /\/b\/learn\/social-temp\/[0-9a-f]{32}\.jpg\?/);
  assert.equal(cloud[0].url.includes("SK"), false);
  const created = s.calls.filter((c) => c.url.endsWith("/media"));
  assert.match(created[0].body.image_url, /^https:\/\/r2\.example\.com/);
  assert.equal(created[1].body.upload_type, "resumable");
  assert.equal(created[2].body.children, "m1,m2");
  assert.equal(s.calls.find((c) => c.url.includes("rupload")).headers.get("file_size"), "3");
  assert.equal(s.job().results[0].url, "https://www.instagram.com/p/x/");
});

test("Instagram: pictures without a linked cloud are refused before anything is queued", async () => {
  const s = setup({ answer: () => assert.fail("no request") });
  await assert.rejects(s.service.publish(post("instagram", [{ id: "u1", kind: "photos", media: [{ file: s.put("p", "jpg"), mime: "image/jpeg" }] }])), /linked cloud/);
  assert.equal(s.service.snapshot().jobs.length, 0);
});

test("YouTube: a scheduled video is private with its publish time; a refused thumbnail does not fail it", async () => {
  const s = setup({
    answer: (c) => {
      if (c.url.includes("uploadType=resumable")) return new Response(null, { status: 200, headers: { location: "https://www.googleapis.com/upload/session" } });
      if (c.url.endsWith("/session")) return json({ id: "yt1" });
      return json({ error: { message: "Not allowed" } }, 403);
    },
  });
  const file = s.put("vid", "mp4");
  const unit = { id: "u1", kind: "video", title: "درس", text: "D", media: [{ file, mime: "video/mp4" }], thumbnail: { file: s.put("t", "jpg"), mime: "image/jpeg" }, youtube: { privacy: "public", synthetic: true, tags: ["a"] } };
  await s.service.publish(post("youtube", [unit], T0 + 3 * DAY));
  await new Promise((r) => setTimeout(r, 50));
  const meta = JSON.parse(s.calls[0].body);
  assert.equal(meta.status.privacyStatus, "private");
  assert.equal(meta.status.publishAt, "2026-12-25T12:00:00.000Z");
  assert.equal(meta.status.containsSyntheticMedia, true);
  assert.equal(s.calls[1].headers.get("content-range"), "bytes 0-2/3");
  assert.equal(s.job().state, "scheduled");
  assert.match(s.job().results[0].warning, /thumbnail was not set/);
  // YouTube refuses the delete here, so the post must stay in the list: it is still going out.
  await assert.rejects(s.service.remove(s.job().id), /Not allowed/);
  assert.equal(s.job().state, "scheduled");
});

test("a dropped connection while posting is never repeated by itself; one before posting is", async () => {
  let drop = "/sendMessage";
  const s = setup({
    answer: (c) => {
      if (c.url.endsWith(drop)) throw new TypeError("fetch failed");
      return json({ ok: true, id: "m1", result: { message_id: 7 } });
    },
  });
  await s.service.publish(post("telegram", [{ id: "u1", kind: "text", text: "Hi" }]));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(s.job().state, "check");
  s.clock.t += DAY;
  await s.service.tick();
  assert.equal(s.calls.length, 1);
  s.service.markPublished(s.job().id);

  drop = "/api/v2/media";
  await s.service.publish(post("mastodon", [{ id: "u1", kind: "photos", media: [{ file: s.put("p", "png"), mime: "image/png" }] }]));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(s.job(1).state, "waiting");
  drop = "nothing";
  s.clock.t += 2 * MINUTE;
  await s.service.tick();
  assert.equal(s.job(1).state, "published");
});

const queueWith = (publishUnit, clock, file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ls-q-")), "q.json")) => ({ file, q: createQueue({ file, publishUnit, cancelResult: async () => {}, now: () => clock.t }) });
const job = (over) => ({ postId: "p", title: "", platform: "telegram", accountId: "a", accountName: "a", at: null, units: [{ id: "u1", kind: "text", text: "t", media: [] }], ...over });

test("a post goes out late when the Mac is back within the hour, and asks after that", async () => {
  const clock = { t: T0 };
  let sent = 0;
  const { q } = queueWith(async () => ({ id: String(++sent), url: "" }), clock);
  q.add([job({ at: T0 + 10 * MINUTE }), job({ platform: "instagram", at: T0 + 100 * MINUTE })]);
  await q.tick();
  assert.equal(sent, 0);
  clock.t = T0 + 69 * MINUTE;
  await q.tick();
  assert.equal(sent, 1);
  clock.t = T0 + 161 * MINUTE;
  await q.tick();
  assert.equal(sent, 1);
  const missed = q.list()[1];
  assert.equal(missed.state, "missed");
  q.retry(missed.id);
  await q.tick();
  assert.equal(q.list()[1].state, "published");
});

test("trying again goes on after the units that are up, also after a restart", async () => {
  const clock = { t: T0 };
  const seen = [];
  let fail = true;
  const publish = async (_job, unit) => {
    seen.push(unit.id);
    if (unit.id === "u2" && fail) throw new PublishError("Refused");
    return { id: unit.id, url: "" };
  };
  const { q, file } = queueWith(publish, clock);
  q.add([job({ units: [{ id: "u1", media: [] }, { id: "u2", media: [] }] })]);
  await q.tick();
  assert.equal(q.list()[0].state, "failed");
  fail = false;
  const again = queueWith(publish, clock, file).q;
  again.retry(again.list()[0].id);
  await again.tick();
  assert.deepEqual(seen, ["u1", "u2", "u2"]);
  assert.equal(again.list()[0].state, "published");
});

test("a post cut off by the app closing must be checked, not repeated", async () => {
  const clock = { t: T0 };
  const { q, file } = queueWith(() => new Promise(() => {}), clock);
  q.add([job()]);
  void q.tick();
  const again = queueWith(async () => assert.fail("posted twice"), clock, file).q;
  assert.equal(again.list()[0].state, "check");
  await again.tick();
});

test("who holds the time: Facebook, YouTube, WordPress and single Mastodon posts early, the rest on this Mac", () => {
  const at = T0 + 60 * DAY;
  const start = (platform, over) => startTime(job({ platform, at, ...over }), T0);
  assert.equal(start("youtube"), T0);
  assert.equal(start("wordpress"), T0);
  assert.equal(start("facebook"), at - 28 * DAY);
  assert.equal(start("facebook", { at: T0 + 5 * MINUTE }), T0 + 5 * MINUTE);
  assert.equal(start("mastodon"), T0);
  assert.equal(start("mastodon", { units: [{ id: "a", media: [] }, { id: "b", media: [] }] }), at, "a thread needs the first post's id");
  for (const p of ["instagram", "threads", "linkedin", "telegram", "discord", "bluesky", "dev"]) assert.equal(start(p), at, p);
});

test("the queue refuses files outside the media store, foreign accounts and wrong mixes", () => {
  const accounts = [{ id: "acc-bluesky", platform: "bluesky", name: "b" }, { id: "acc-youtube", platform: "youtube", name: "y" }];
  const good = { file: `${"a".repeat(64)}.jpg`, mime: "image/jpeg" };
  assert.throws(() => parsePost(post("bluesky", [{ id: "u", kind: "photos", media: [{ file: "../../etc/passwd", mime: "image/jpeg" }] }]), accounts, T0), /media store/);
  assert.throws(() => parsePost(post("facebook", [{ id: "u", kind: "text", text: "a" }]), accounts, T0), /not connected/);
  assert.throws(() => parsePost(post("bluesky", [{ id: "u", kind: "photos", media: Array(5).fill(good) }]), accounts, T0), /too many/);
  assert.throws(() => parsePost(post("youtube", [{ id: "u", kind: "photos", media: [good] }]), accounts, T0), /does not take this kind/);
  assert.throws(() => parsePost(post("bluesky", [{ id: "u", kind: "text", text: "a" }], T0 - DAY), accounts, T0), /past/);
});

test("the page sees names only: no token, no secret", () => {
  const s = setup({ answer: () => json({}) });
  s.service.saveApp("meta", { clientId: "123456", clientSecret: "topsecret" });
  s.service.saveApp("meta", { clientId: "123456", clientSecret: "" });
  const seen = JSON.stringify(s.service.snapshot());
  assert.equal(/tok-|topsecret|gsec|"r1"/.test(seen), false);
  assert.equal(s.service.snapshot().apps.meta.hasSecret, true);
});

test("one Meta sign-in brings the Pages and their Instagram accounts", async () => {
  const bodies = [];
  const found = await connect({
    provider: "meta",
    apps: { meta: { clientId: "1234", clientSecret: "sec" } },
    port: 53711,
    openExternal: async (u) => {
      const url = new URL(u);
      assert.equal(url.searchParams.get("scope"), SCOPES.meta.join(","));
      void fetch(`http://127.0.0.1:53711/social/callback?code=C&state=${url.searchParams.get("state")}`);
    },
    fetch: async (url, init) => {
      if (url.includes("/oauth/access_token")) {
        bodies.push(new URLSearchParams(init.body));
        return json({ access_token: bodies.length === 1 ? "short" : "long" });
      }
      assert.equal(init.headers.authorization, "Bearer long");
      return json({ data: [{ id: "1", name: "Page", access_token: "pt", instagram_business_account: { id: "2", username: "me" } }] });
    },
  });
  assert.equal(bodies[1].get("grant_type"), "fb_exchange_token");
  assert.deepEqual(found.map((f) => [f.platform, f.name, f.tokens.expiresAt]), [["facebook", "Page", null], ["instagram", "@me", null]]);
});

test("YouTube signs in with PKCE; missing apps are named", async () => {
  const url = new URL(authUrl("youtube", { clientId: "gid" }, { state: "s", challenge: "c" }));
  assert.equal(url.searchParams.get("redirect_uri"), "http://127.0.0.1:53682/social/callback");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  await assert.rejects(connect({ provider: "meta", apps: {} }), /Meta app/);
});

test("presigned links match AWS's published example", () => {
  const conn = { endpoint: "https://s3.amazonaws.com", region: "us-east-1", bucket: "examplebucket", accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", pathStyle: false };
  assert.match(presign(conn, "GET", "test.txt", new Date("2013-05-24T00:00:00Z"), 86400), /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/);
});

test("old posts: Facebook says which ones this app may edit, and pages go on from the last", async () => {
  const s = setup({
    answer: (c) => {
      if (c.method === "DELETE") return json({ success: true });
      if (c.url.includes("after=c1")) return json({ data: [{ id: "p_3", message: "Oldest", created_time: "2025-01-01T00:00:00+0000" }] });
      if (c.url.includes("published_posts"))
        return json({
          data: [
            { id: "p_1", message: "Ours", application: { id: "meta1" }, reactions: { summary: { total_count: 4 } }, shares: { count: 2 }, full_picture: "javascript:alert(1)" },
            { id: "p_2", message: "By hand" },
          ],
          paging: { cursors: { after: "c1" }, next: "https://graph.facebook.com/next" },
        });
      return json({ success: true });
    },
  });
  await s.service.libraryRead("acc-facebook");
  await s.service.libraryRead("acc-facebook", true);
  const list = () => s.service.library()["acc-facebook"];
  assert.deepEqual(list().posts.map((p) => p.id), ["p_1", "p_2", "p_3"]);
  assert.equal(list().next, null);
  assert.equal(list().posts[0].stats.likes, 4);
  assert.equal(list().posts[0].image, null, "only https pictures");
  assert.deepEqual(list().posts.map((p) => p.can.edit), [["text"], [], []]);
  await s.service.libraryUpdate("acc-facebook", "p_1", { text: "Better" });
  assert.equal(s.calls.at(-1).body.message, "Better");
  assert.equal(list().posts[0].text, "Better");
  await assert.rejects(s.service.libraryUpdate("acc-facebook", "p_2", { text: "x" }), /does not let/);
  const before = s.calls.length;
  await assert.rejects(s.service.libraryRemove("acc-facebook", "someone_else"), /not in the list/);
  assert.equal(s.calls.length, before, "nothing was sent");
  await s.service.libraryRemove("acc-facebook", "p_2");
  assert.equal(s.calls.at(-1).method, "DELETE");
  assert.deepEqual(list().posts.map((p) => p.id), ["p_1", "p_3"]);
  assert.ok(s.calls.every((c) => !c.url.includes("tok-")));
});

test("old posts: a YouTube change sends back what is there, so nothing else is cleared", async () => {
  const video = {
    id: "v1",
    snippet: { title: "Old", description: "Text", tags: ["a"], categoryId: "27", publishedAt: "2026-01-01T00:00:00Z", defaultAudioLanguage: "ar" },
    status: { privacyStatus: "private", publishAt: "2027-01-01T00:00:00Z", embeddable: true, license: "youtube", publicStatsViewable: true, containsSyntheticMedia: true },
    statistics: { viewCount: "12" },
  };
  const s = setup({
    answer: (c) => {
      if (c.url.includes("playlistItems")) return json({ items: [{ contentDetails: { videoId: "v1" } }] });
      return c.method === "PUT" ? json({ id: "v1" }) : json({ items: [video] });
    },
  });
  await s.service.libraryRead("acc-youtube");
  assert.equal(s.service.library()["acc-youtube"].posts[0].stats.views, 12);
  await s.service.libraryUpdate("acc-youtube", "v1", { title: "New" });
  let sent = JSON.parse(s.calls.at(-1).body);
  assert.match(s.calls.at(-1).url, /part=snippet$/);
  assert.deepEqual(sent.snippet, { title: "New", description: "Text", tags: ["a"], categoryId: "27", defaultAudioLanguage: "ar" });
  await s.service.libraryUpdate("acc-youtube", "v1", { privacy: "public" });
  sent = JSON.parse(s.calls.at(-1).body);
  assert.deepEqual(sent.status, { embeddable: true, license: "youtube", publicStatsViewable: true, containsSyntheticMedia: true, privacyStatus: "public" });
  const post = s.service.library()["acc-youtube"].posts[0];
  assert.equal(post.privacy, "public");
  assert.equal(post.publishAt, null);
});

test("old posts: Instagram captions stay, and a disconnected account's list is forgotten", async () => {
  const s = setup({ answer: () => json({ data: [{ id: "i1", caption: "Hi", media_type: "IMAGE", media_url: "https://cdn/x.jpg" }] }) });
  await s.service.libraryRead("acc-instagram");
  await assert.rejects(s.service.libraryUpdate("acc-instagram", "i1", { text: "x" }), /does not let/);
  s.service.disconnect("acc-instagram");
  assert.equal(s.service.library()["acc-instagram"], undefined);
});

test("live streaming's permission is asked for only when it is turned on", () => {
  const scope = (feature) => new URL(authUrl("meta", { clientId: "abcd" }, { state: "s", challenge: "c", feature })).searchParams.get("scope").split(",");
  assert.ok(!scope().includes("publish_video"));
  assert.ok(scope("live").includes("publish_video"));
  assert.ok(!scope("constructor").includes("publish_video"));
});

