"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { connect, refresh, REDIRECTS } = require("./auth");
const { PublishError } = require("./http");
const { lend } = require("./hosting");
const { publishFacebook, cancelFacebook, publishInstagram } = require("./meta");
const { publishX } = require("./x");
const { publishYouTube } = require("./youtube");
const { LIBRARY, parsePatch } = require("./library");
const { ID, parsePost, when } = require("./validate");
const { MINUTE, DAY, FACEBOOK_NEAR, createQueue, heldByPlatform } = require("./queue");

const APPS_KEY = "me_learn_studio_social_apps_v1";
const ACCOUNTS_KEY = "me_learn_studio_social_accounts_v1";
const CLOUD_KEY = "me_learn_studio_cloud_connections_v1";
const PROVIDERS = ["meta", "x", "youtube"];
const CLIENT = /^[A-Za-z0-9._~:-]{4,200}$/;
/** Google asks apps not to keep a channel's data for longer than this without reading it again. */
const LIBRARY_KEEP = 30 * DAY;
const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

/**
 * Social publishing for the Mac app: the connected accounts, the queue and the posting itself.
 * It runs in the main process, so tokens never reach the page and a scheduled post goes out even
 * with the window closed.
 *
 * `secrets` is the keychain-backed store for this feature alone; the page has no way to read it.
 * `cloudSecrets` holds the Cloud storage connections, used to lend Instagram a picture.
 */
function createSocialService({ queueFile, libraryFile, mediaDir, secrets, cloudSecrets, cloudRefresh, config = {}, openExternal, fetch = globalThis.fetch, onChange = () => {}, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), signIn = connect }) {
  const read = (store, key, fallback) => {
    try {
      return JSON.parse(store.get(key) || "null") || fallback;
    } catch {
      return fallback;
    }
  };
  const apps = () => read(secrets, APPS_KEY, {});
  const accounts = () => read(secrets, ACCOUNTS_KEY, []);
  const saveAccounts = (list) => secrets.set(ACCOUNTS_KEY, JSON.stringify(list));
  const refreshing = new Map();

  /** A token that works now. X and Google tokens are renewed shortly before they end. */
  async function accessToken(accountId) {
    const account = accounts().find((a) => a.id === accountId);
    if (!account) throw new PublishError("This account is no longer connected.");
    const { tokens } = account;
    if (tokens.expiresAt === null || tokens.expiresAt - 5 * MINUTE > now()) return tokens.accessToken;
    // X's refresh token works once, so two posts must not renew at the same time.
    if (!refreshing.has(accountId)) {
      refreshing.set(
        accountId,
        refresh({ account, apps: apps(), config, fetch, now })
          .then((next) => {
            saveAccounts(accounts().map((a) => (a.id === accountId ? { ...a, tokens: next } : a)));
            return next.accessToken;
          })
          .finally(() => refreshing.delete(accountId))
      );
    }
    return refreshing.get(accountId);
  }

  async function openMedia(media) {
    try {
      // A Blob over the file on disk: it is read as it is sent, not loaded into memory.
      return await fs.openAsBlob(path.join(mediaDir, media.file), { type: media.mime });
    } catch {
      throw new PublishError("A file of this post is no longer on this Mac.");
    }
  }

  function cloudConnection() {
    const host = queue.prefs().imageHost;
    const list = read(cloudSecrets, CLOUD_KEY, []);
    return (host && Array.isArray(list) && list.find((c) => c && c.id === host.connectionId)) || null;
  }

  async function dropboxToken(connection) {
    if (connection.tokens.expiresAt - MINUTE > now()) return connection.tokens.accessToken;
    const { clientId } = queue.prefs().imageHost;
    return (await cloudRefresh({ provider: "dropbox", clientId, refreshToken: connection.tokens.refreshToken, config })).accessToken;
  }

  async function publishUnit(job, unit, previous, progress) {
    const account = accounts().find((a) => a.id === job.accountId);
    if (!account) throw new PublishError(`${job.accountName} is no longer connected.`);
    const lent = [];
    const ctx = {
      account,
      at: job.at,
      now,
      fetch,
      sleep,
      progress,
      accessToken: () => accessToken(account.id),
      file: openMedia,
      async publicUrl(media) {
        const loan = await lend({ connection: cloudConnection(), dropboxToken, file: await openMedia(media), ext: EXT[media.mime] || "jpg", fetch });
        lent.push(loan);
        return loan.url;
      },
      mayBeScheduled: () => heldByPlatform(job, now()),
      /** The time to give Facebook, or null to post at once. Uploads take time, so it is asked for last. */
      async publishTime() {
        if (job.at === null || job.at <= now()) return null;
        if (job.at - now() > FACEBOOK_NEAR - 4 * MINUTE) return job.at;
        await sleep(job.at - now());
        return null;
      },
    };
    try {
      const post = { facebook: publishFacebook, instagram: publishInstagram, x: publishX, youtube: publishYouTube }[job.platform];
      return await post(ctx, unit, previous);
    } finally {
      // The links end by themselves; a failed clean-up must not fail a post that is up.
      await Promise.all(lent.map((l) => l.remove().catch(() => undefined)));
    }
  }

  async function cancelResult(job, result) {
    const ctx = { fetch, accessToken: () => accessToken(job.accountId) };
    // YouTube holds a scheduled post as an uploaded private video, so taking it back deletes that.
    if (job.platform === "youtube") await LIBRARY.youtube.remove(ctx, result);
    else await cancelFacebook(ctx, result);
  }

  const queue = createQueue({ file: queueFile, publishUnit, cancelResult, onChange, now });

  // ---- The posts that are already on the platforms ----

  // Kept on this Mac so that opening the list reads nothing: X charges for every post it returns.
  let library = {};
  try {
    const saved = JSON.parse(fs.readFileSync(libraryFile, "utf8"));
    library = Object.fromEntries(Object.entries(saved).filter(([, v]) => v && Array.isArray(v.posts) && now() - v.fetchedAt < LIBRARY_KEEP));
  } catch {
    // Nothing read yet.
  }
  function saveLibrary() {
    fs.mkdirSync(path.dirname(libraryFile), { recursive: true });
    fs.writeFileSync(libraryFile, JSON.stringify(library), { mode: 0o600 });
  }
  function libraryContext(accountId) {
    const account = accounts().find((a) => a.id === accountId);
    if (!account) throw new Error("This account is no longer connected.");
    const clientId = (apps()[account.platform === "facebook" ? "meta" : account.platform] || {}).clientId || "";
    return { account, clientId, now, fetch, accessToken: () => accessToken(account.id) };
  }
  /** Only a post that was read from this account can be changed or deleted. */
  function knownPost(accountId, postId) {
    const post = library[accountId] && library[accountId].posts.find((p) => p.id === postId);
    if (!post) throw new Error("This post is not in the list any more. Refresh it first.");
    return post;
  }

  /** What the page may see: names, never a token or a secret. */
  function snapshot() {
    const saved = apps();
    return {
      apps: Object.fromEntries(
        PROVIDERS.map((p) => {
          const a = saved[p] || {};
          const builtIn = !a.clientId && !!{ youtube: config.googleClientId, x: config.xClientId }[p];
          return [p, { clientId: a.clientId || "", hasSecret: !!a.clientSecret, configId: a.configId || "", builtIn, redirectUri: REDIRECTS[p] }];
        })
      ),
      accounts: accounts().map(({ id, platform, name, connectedAt }) => ({ id, platform, name, connectedAt })),
      jobs: queue.list(),
      prefs: queue.prefs(),
    };
  }

  return {
    snapshot,
    tick: () => queue.tick(),
    nextLocal: () => queue.nextLocal(),
    needsFile: (name) => queue.files().some((f) => f.slice(0, 64) === String(name).slice(0, 64)),
    /** For live streaming (src/live): a working token and who it is for. Main process only. */
    accessToken,
    account: (id) => {
      const a = accounts().find((x) => x.id === id);
      return a ? { id: a.id, platform: a.platform, externalId: a.externalId, name: a.name, handle: a.handle } : null;
    },
    /** `feature: "live"` also asks for what live streaming needs. */
    async connect(provider, { feature } = {}) {
      if (!PROVIDERS.includes(provider)) throw new Error("Unknown platform.");
      const found = await signIn({ provider, feature, apps: apps(), config, openExternal, fetch, now });
      const list = accounts();
      for (const f of found) {
        const at = list.findIndex((a) => a.platform === f.platform && a.externalId === f.externalId);
        // The same account keeps its id, so its queued posts go on.
        const account = { ...f, id: at < 0 ? crypto.randomUUID() : list[at].id, connectedAt: new Date(now()).toISOString() };
        if (at < 0) list.push(account);
        else list[at] = account;
      }
      saveAccounts(list);
      onChange();
      return found.map((f) => f.name);
    },
    disconnect(id) {
      if (queue.list().some((j) => j.accountId === id && ["waiting", "running"].includes(j.state))) {
        throw new Error("Posts are waiting for this account. Remove them from the queue first.");
      }
      saveAccounts(accounts().filter((a) => a.id !== id));
      delete library[id];
      saveLibrary();
      onChange();
    },
    /** The posts read so far, by account. */
    library: () => structuredClone(library),
    /** Reads an account's newest posts, or with `more` the next page of older ones. */
    async libraryRead(accountId, more) {
      const ctx = libraryContext(accountId);
      const old = library[accountId];
      if (more === true && !(old && old.next)) return;
      const page = await LIBRARY[ctx.account.platform].list(ctx, more === true ? old.next : null);
      const seen = new Set(more === true ? old.posts.map((p) => p.id) : []);
      library[accountId] = { posts: [...(more === true ? old.posts : []), ...page.posts.filter((p) => !seen.has(p.id))], next: page.next, fetchedAt: more === true ? old.fetchedAt : now() };
      saveLibrary();
    },
    async libraryUpdate(accountId, postId, value) {
      const ctx = libraryContext(accountId);
      const post = knownPost(accountId, postId);
      const next = await LIBRARY[ctx.account.platform].update(ctx, post, parsePatch(ctx.account.platform, post, value));
      const entry = library[accountId];
      if (entry) entry.posts = entry.posts.map((p) => (p.id === postId ? next : p));
      saveLibrary();
    },
    /** Deletes the post on the platform. This cannot be undone. */
    async libraryRemove(accountId, postId) {
      const ctx = libraryContext(accountId);
      const post = knownPost(accountId, postId);
      await LIBRARY[ctx.account.platform].remove(ctx, post);
      const entry = library[accountId];
      if (entry) entry.posts = entry.posts.filter((p) => p.id !== postId);
      saveLibrary();
    },
    /** An empty secret keeps the one that is stored; an empty id forgets the app. */
    saveApp(provider, value) {
      if (!PROVIDERS.includes(provider)) throw new Error("Unknown platform.");
      const v = value || {};
      const clean = (s, what) => {
        const t = typeof s === "string" ? s.trim() : "";
        if (t && !CLIENT.test(t)) throw new Error(`The ${what} has characters it cannot have.`);
        return t;
      };
      const all = apps();
      const clientId = clean(v.clientId, "client id");
      const clientSecret = clean(v.clientSecret, "secret");
      const old = all[provider] || {};
      if (!clientId) delete all[provider];
      else all[provider] = { clientId, clientSecret: clientSecret || (old.clientId === clientId ? old.clientSecret || "" : ""), configId: clean(v.configId, "configuration id") };
      secrets.set(APPS_KEY, JSON.stringify(all));
      onChange();
    },
    savePrefs(patch) {
      const p = patch || {};
      const next = {};
      if (Number.isInteger(p.lateMinutes) && p.lateMinutes >= 5 && p.lateMinutes <= 7 * 24 * 60) next.lateMinutes = p.lateMinutes;
      if (typeof p.keepAwake === "boolean") next.keepAwake = p.keepAwake;
      if (p.imageHost === null) next.imageHost = null;
      else if (p.imageHost && ID.test(String(p.imageHost.connectionId))) {
        next.imageHost = { connectionId: p.imageHost.connectionId, clientId: CLIENT.test(String(p.imageHost.clientId)) ? p.imageHost.clientId : "" };
      }
      queue.setPrefs(next);
    },
    async publish(post) {
      const jobs = parsePost(post, accounts(), now());
      const files = jobs.flatMap((j) => j.units.flatMap((u) => [...u.media, ...(u.thumbnail ? [u.thumbnail] : [])]));
      for (const m of files) await openMedia(m);
      const pictures = jobs.some((j) => j.platform === "instagram" && j.units.some((u) => u.media.some((m) => m.mime.startsWith("image/"))));
      if (pictures && !cloudConnection()) throw new Error("Instagram pictures need a linked cloud. Pick one in Publish → Accounts.");
      const ids = queue.add(jobs);
      void queue.tick();
      return ids;
    },
    retry(id, atOnce) {
      queue.retry(id, atOnce === true);
      void queue.tick();
    },
    reschedule(id, at) {
      const time = when(at, now());
      if (time === null) throw new Error("Pick a time.");
      queue.reschedule(id, time);
      void queue.tick();
    },
    markPublished: (id) => queue.markPublished(id),
    remove: (id) => queue.remove(id),
  };
}

module.exports = { createSocialService };
