"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { browserFor, connect, refresh, REDIRECTS } = require("./auth");
const { connector } = require("./connectors");
const { PublishError } = require("./http");
const { lend } = require("./hosting");
const { parsePatch } = require("./library");
const { ID, parsePost, when } = require("./validate");
const { MINUTE, DAY, createQueue, heldByPlatform, unitFiles } = require("./queue");

const APPS_KEY = "me_learn_studio_social_apps_v1";
const ACCOUNTS_KEY = "me_learn_studio_social_accounts_v1";
const CLOUD_KEY = "me_learn_studio_cloud_connections_v1";
/** Sign-ins that need an app registered by the studio's owner. The other platforms need nothing registered. */
const PROVIDERS = ["meta", "youtube"];
const CLIENT = /^[A-Za-z0-9._~:-]{4,200}$/;
/** Google asks apps not to keep a channel's data for longer than this without reading it again. */
const LIBRARY_KEEP = 30 * DAY;
const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "video/quicktime": "mov" };
/** How many sent posts are remembered for an account whose platform cannot list them. */
const REMEMBER = 1000;

/**
 * Social publishing for the Mac app: the connected accounts, the queue and the posting itself.
 * It runs in the main process, so tokens never reach the page and a scheduled post goes out even
 * with the window closed.
 *
 * `secrets` is the keychain-backed store for this feature alone; the page has no way to read it.
 * `cloudSecrets` holds the Cloud storage connections, used to lend files to platforms that fetch them.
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

  /** A token that works now, renewed shortly before it ends where the platform allows that. */
  async function accessToken(accountId) {
    const account = accounts().find((a) => a.id === accountId);
    if (!account) throw new PublishError("This account is no longer connected.");
    const { tokens, platform } = account;
    const { provider, refresh: own, refreshEarly = 5 * MINUTE } = connector(platform);
    if (tokens.expiresAt === null || tokens.expiresAt - refreshEarly > now()) return tokens.accessToken;
    if (!provider && !own) {
      if (tokens.expiresAt > now()) return tokens.accessToken;
      throw new PublishError(`Connect ${account.name} again: its sign-in ran out.`);
    }
    // Two posts must not renew at the same time.
    if (!refreshing.has(accountId)) {
      refreshing.set(
        accountId,
        (own ? own({ account, fetch, now }) : refresh({ account, apps: apps(), config, fetch, now }))
          .then(
            (next) => {
              saveAccounts(accounts().map((a) => (a.id === accountId ? { ...a, tokens: next } : a)));
              return next.accessToken;
            },
            (err) => {
              // Renewed early and it failed: the old one still works for a while.
              if (tokens.expiresAt - MINUTE > now()) return tokens.accessToken;
              throw err;
            }
          )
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
      /** Lets a platform that knows it refuse a second copy of the same post. */
      key: `${job.id}-${unit.id}`,
      accessToken: () => accessToken(account.id),
      file: openMedia,
      async publicUrl(media) {
        const loan = await lend({ connection: cloudConnection(), dropboxToken, file: await openMedia(media), ext: EXT[media.mime] || "jpg", fetch });
        lent.push(loan);
        return loan.url;
      },
      mayBeScheduled: () => heldByPlatform(job, now()),
      /** The time to give a platform that holds posts, or null to post at once. Uploads take time, so it is asked for last. */
      async publishTime() {
        if (job.at === null || job.at <= now()) return null;
        const { hold } = connector(job.platform);
        if (hold && !(hold.single && job.units.length > 1) && job.at - now() > hold.min) return job.at;
        await sleep(job.at - now());
        return null;
      },
    };
    try {
      const { text = unit.text, ...result } = await connector(job.platform).publish(ctx, unit, previous);
      remember(account, { ...unit, text }, result);
      return result;
    } finally {
      // The links end by themselves; a failed clean-up must not fail a post that is up.
      await Promise.all(lent.map((l) => l.remove().catch(() => undefined)));
    }
  }

  const cancelResult = (job, result) => connector(job.platform).cancel(contextFor(job.accountId), result);

  const queue = createQueue({ file: queueFile, publishUnit, cancelResult, onChange, now });

  // ---- The posts that are already on the platforms ----

  // Kept on this Mac so that the list opens at once. What the studio alone remembers (`kept`) does not expire.
  let library = {};
  try {
    const saved = JSON.parse(fs.readFileSync(libraryFile, "utf8"));
    library = Object.fromEntries(Object.entries(saved).filter(([, v]) => v && Array.isArray(v.posts) && (v.kept || now() - v.fetchedAt < LIBRARY_KEEP)));
  } catch {
    // Nothing read yet.
  }
  function saveLibrary() {
    fs.mkdirSync(path.dirname(libraryFile), { recursive: true });
    fs.writeFileSync(libraryFile, JSON.stringify(library), { mode: 0o600 });
  }
  function contextFor(accountId) {
    const account = accounts().find((a) => a.id === accountId);
    if (!account) throw new Error("This account is no longer connected.");
    const { provider } = connector(account.platform);
    return { account, clientId: (provider && (apps()[provider] || {}).clientId) || "", now, fetch, sleep, file: openMedia, progress: () => {}, accessToken: () => accessToken(account.id) };
  }
  /** Telegram, Discord and LinkedIn let no app like this list posts, so the studio lists what it sent. */
  function remember(account, unit, result) {
    const { remembers, editable, textLimit, textLimitOf } = connector(account.platform);
    if (!remembers) return;
    const kind = { text: "text", video: "video", photos: unit.media.length > 1 ? "album" : "photo" }[unit.kind] || "album";
    const post = {
      id: result.id,
      kind,
      text: unit.text,
      createdAt: new Date(now()).toISOString(),
      url: result.url,
      image: null,
      stats: { views: null, likes: null, comments: null, shares: null },
      can: { edit: editable, remove: true },
      maxText: textLimitOf ? textLimitOf(unit) : textLimit,
      ...(result.ref ? { ref: result.ref } : {}),
    };
    try {
      const old = library[account.id] ? library[account.id].posts : [];
      library[account.id] = { posts: [post, ...old].slice(0, REMEMBER), next: null, fetchedAt: now(), kept: true };
      saveLibrary();
    } catch (err) {
      // The post is up: a full disk must not make it look failed.
      console.error("Social library:", err.message);
    }
  }
  /** Only a post that was read from this account can be changed or deleted. */
  function knownPost(accountId, postId) {
    const post = library[accountId] && library[accountId].posts.find((p) => p.id === postId);
    if (!post) throw new Error("This post is not in the list any more. Refresh it first.");
    return post;
  }

  const known = new Map();
  /** A post with its connector and context, for the calls about its comments. */
  function discussion(accountId, postId) {
    const ctx = contextFor(accountId);
    return { ctx, from: connector(ctx.account.platform), post: knownPost(accountId, postId), key: `${accountId} ${postId}` };
  }
  /** Only a comment that was read here can be answered or liked. */
  function knownComment(key, commentId) {
    const comment = (known.get(key) || []).find((c) => c.id === commentId);
    if (!comment) throw new Error("This comment is not in the list any more. Read the comments again.");
    return comment;
  }

  /** What the page may see: names, never a token or a secret. */
  function snapshot() {
    const saved = apps();
    return {
      apps: Object.fromEntries(
        PROVIDERS.map((p) => {
          const a = saved[p] || {};
          const builtIn = !a.clientId && !!{ youtube: config.googleClientId }[p];
          return [p, { clientId: a.clientId || "", hasSecret: !!a.clientSecret, configId: a.configId || "", builtIn, redirectUri: REDIRECTS[p] }];
        })
      ),
      accounts: accounts()
        .filter((a) => connector(a.platform))
        .map(({ id, platform, name, connectedAt, limits, tokens }) => ({
          id,
          platform,
          name,
          connectedAt,
          ...(limits ? { limits } : {}),
          // A sign-in that nothing renews, so the person sees the end coming.
          ...(tokens.expiresAt && !connector(platform).provider && !connector(platform).refresh ? { endsAt: tokens.expiresAt } : {}),
        })),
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
    /** `feature: "live"` also asks for what live streaming needs; `fields` is what the person typed. */
    async connect(provider, { feature, fields } = {}) {
      const own = connector(provider);
      if (!PROVIDERS.includes(provider) && !(own && own.connect)) throw new Error("Unknown platform.");
      const found = own && own.connect ? await own.connect({ fields, fetch, now, browser: browserFor({ openExternal }) }) : await signIn({ provider, feature, apps: apps(), config, openExternal, fetch, now });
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
      const ctx = contextFor(accountId);
      const { library: from, remembers } = connector(ctx.account.platform);
      if (remembers) {
        library[accountId] = { posts: [], next: null, kept: true, ...library[accountId], fetchedAt: now() };
        return saveLibrary();
      }
      const old = library[accountId];
      if (more === true && !(old && old.next)) return;
      const page = await from.list(ctx, more === true ? old.next : null);
      const seen = new Set(more === true ? old.posts.map((p) => p.id) : []);
      library[accountId] = { posts: [...(more === true ? old.posts : []), ...page.posts.filter((p) => !seen.has(p.id))], next: page.next, fetchedAt: more === true ? old.fetchedAt : now() };
      saveLibrary();
    },
    async libraryUpdate(accountId, postId, value) {
      const { ctx, from, post } = discussion(accountId, postId);
      const { limits } = ctx.account;
      const text = post.maxText || (limits && limits.text) || from.textLimit;
      const next = await from.library.update(ctx, post, parsePatch(ctx.account.platform, post, value, { text, tags: from.tagLimit }));
      const entry = library[accountId];
      if (entry) entry.posts = entry.posts.map((p) => (p.id === postId ? next : p));
      saveLibrary();
    },
    /** Deletes the post on the platform. This cannot be undone. */
    async libraryRemove(accountId, postId) {
      const { ctx, from, post } = discussion(accountId, postId);
      await from.library.remove(ctx, post);
      const entry = library[accountId];
      if (entry) entry.posts = entry.posts.filter((p) => p.id !== postId);
      saveLibrary();
    },
    /** The comments under a post, oldest page first as the platform gives them. Kept in memory only. */
    async comments(accountId, postId) {
      const { ctx, from, post, key } = discussion(accountId, postId);
      if (!from.comments) throw new Error("This platform does not let an app read comments.");
      const list = await from.comments(ctx, post);
      known.set(key, list);
      return list.map(({ ref: _ref, ...c }) => ({ ...c, can: { reply: !!from.reply, like: !!from.like && !c.liked } }));
    },
    /** Answers a comment, or the post itself when `commentId` is null. Public at once. */
    async reply(accountId, postId, commentId, value) {
      const { ctx, from, post, key } = discussion(accountId, postId);
      if (!from.reply) throw new Error("This platform does not let an app write comments.");
      const text = typeof value === "string" ? value.trim() : "";
      if (!text || text.length > 8 * ((ctx.account.limits && ctx.account.limits.text) || from.textLimit)) throw new Error("The answer is empty or too long.");
      await from.reply(ctx, post, commentId === null ? null : knownComment(key, commentId), text);
    },
    async likeComment(accountId, postId, commentId) {
      const { ctx, from, key } = discussion(accountId, postId);
      if (!from.like) throw new Error("This platform does not let an app like comments.");
      await from.like(ctx, knownComment(key, commentId));
    },
    /** A YouTube channel's playlists, and a new one. */
    async playlists(accountId) {
      const ctx = contextFor(accountId);
      const { playlists } = connector(ctx.account.platform);
      if (!playlists) throw new Error("This platform has no playlists.");
      return playlists(ctx);
    },
    async createPlaylist(accountId, title) {
      const ctx = contextFor(accountId);
      const { createPlaylist } = connector(ctx.account.platform);
      const name = typeof title === "string" ? title.trim() : "";
      if (!createPlaylist) throw new Error("This platform has no playlists.");
      if (!name || name.length > 150 || /[<>]/.test(name)) throw new Error("Give the playlist a name of up to 150 characters without < or >.");
      return createPlaylist(ctx, name);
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
      for (const m of jobs.flatMap((j) => j.units.flatMap(unitFiles))) await openMedia(m);
      const lent = jobs.some((j) => {
        const { needsLink } = connector(j.platform);
        return needsLink && j.units.some((u) => u.media.some((m) => needsLink === true || m.mime.startsWith("image/")));
      });
      if (lent && !cloudConnection()) throw new Error("Pictures for Instagram and files for Threads need a linked cloud. Pick one in Publish → Accounts.");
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
