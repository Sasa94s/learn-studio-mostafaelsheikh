"use strict";

// A social service on a temporary folder against a scripted network, for the tests.
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createSocialService } = require("../../src/social/service");

const T0 = Date.parse("2026-12-22T12:00:00Z");
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const memorySecrets = (start = {}) => {
  const data = { ...start };
  return { data, get: (k) => data[k] ?? null, set: (k, v) => void (data[k] = v), delete: (k) => void delete data[k] };
};

const ALL = ["facebook", "instagram", "youtube", "telegram", "discord", "mastodon", "bluesky", "wordpress", "dev", "linkedin", "threads"];
/** What the connectors read from their own accounts. */
const REAL = {
  telegram: { externalId: "-1001234567890" },
  discord: { externalId: "998877", handle: "g1/c1" },
  mastodon: { externalId: "https://social.example/42", handle: "https://social.example/@mostafa", limits: { text: 500, media: 4, link: 23 } },
  bluesky: { externalId: "did:plc:me", handle: "me.bsky.social", tokens: { accessToken: "tok-bluesky", refreshToken: null, expiresAt: null, home: "https://pds.example", server: "https://bsky.social", password: "aaaa-bbbb-cccc-dddd" } },
  wordpress: { externalId: "https://blog.example/wp-json/#5", handle: "https://blog.example", tokens: { accessToken: "dXNlcjpwYXNz", refreshToken: null, expiresAt: null, root: "https://blog.example/wp-json/" } },
};

/** A service on a temporary folder, with one account per platform and a scripted network. */
function setup({ answer, tokens = {}, cloud = [], jobs } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ls-social-"));
  const put = (content, ext) => {
    const name = `${crypto.createHash("sha256").update(content).digest("hex")}.${ext}`;
    fs.writeFileSync(path.join(dir, name), content);
    return name;
  };
  const clock = { t: T0 };
  const calls = [];
  const account = (platform, extra) => ({ id: `acc-${platform}`, platform, externalId: `${platform}-1`, name: platform, handle: "mostafa", connectedAt: "", tokens: { accessToken: `tok-${platform}`, refreshToken: "r1", expiresAt: null, ...(tokens[platform] || {}) }, ...extra });
  const secrets = memorySecrets({
    me_learn_studio_social_accounts_v1: JSON.stringify(ALL.map((p) => account(p, REAL[p]))),
    me_learn_studio_social_apps_v1: JSON.stringify({ meta: { clientId: "meta1", clientSecret: "msec" }, youtube: { clientId: "gid1", clientSecret: "gsec" } }),
  });
  const queueFile = path.join(dir, "queue.json");
  if (jobs) fs.writeFileSync(queueFile, JSON.stringify({ jobs }));
  const service = createSocialService({
    queueFile,
    libraryFile: path.join(dir, "library.json"),
    mediaDir: dir,
    secrets,
    cloudSecrets: memorySecrets({ me_learn_studio_cloud_connections_v1: JSON.stringify(cloud) }),
    cloudRefresh: async () => ({ accessToken: "fresh" }),
    now: () => clock.t,
    sleep: async (ms) => void (clock.t += ms),
    openExternal: async () => {},
    fetch: async (url, init = {}) => {
      const body = init.body instanceof Blob ? `${init.body.size} bytes` : init.body instanceof URLSearchParams || init.body instanceof FormData ? Object.fromEntries(init.body) : init.body;
      const c = { url: String(url), method: init.method || "GET", headers: new Headers(init.headers), body };
      calls.push(c);
      return answer(c, calls.length);
    },
  });
  return { service, put, clock, calls, secrets, queueFile, job: (i = 0) => service.snapshot().jobs[i] };
}

const post = (platform, units, at = null) => ({ postId: "p1", title: "Post", targets: [{ accountId: `acc-${platform}`, at, units }] });
/** Lets the queue finish what it started. */
const settle = async (s, state = "published", i = 0) => {
  for (let n = 0; n < 100 && s.job(i).state !== state; n++) await new Promise((r) => setTimeout(r, 5));
  if (s.job(i).state !== state) throw new Error(`The post is ${s.job(i).state}: ${s.job(i).error}`);
};

module.exports = { T0, json, memorySecrets, setup, post, settle };
