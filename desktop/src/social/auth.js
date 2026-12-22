"use strict";

const crypto = require("node:crypto");
const { waitForCode } = require("../loopback");
const { GRAPH, VERSION } = require("./meta");
const { API: X_API } = require("./x");
const { call, form } = require("./http");

/**
 * Connecting social accounts: the system browser opens the platform's own sign-in page and the
 * answer comes back to this Mac. Tokens stay in this process; the page only learns the accounts'
 * names. One Meta sign-in brings every Page the person picks and the Instagram accounts linked
 * to those Pages.
 */

const PORT = 53682;
const PATH = "/social/callback";
/** Meta and Google take localhost; X refuses the word localhost and wants the number. */
const REDIRECTS = {
  meta: `http://localhost:${PORT}${PATH}`,
  x: `http://127.0.0.1:${PORT}${PATH}`,
  youtube: `http://127.0.0.1:${PORT}${PATH}`,
};
const SCOPES = {
  meta: ["pages_show_list", "pages_read_engagement", "pages_read_user_content", "pages_manage_posts", "instagram_basic", "instagram_content_publish", "instagram_manage_contents"],
  x: ["tweet.read", "tweet.write", "users.read", "media.write", "offline.access"],
  // Uploading, reading, changing and deleting videos, and live broadcasts.
  youtube: ["https://www.googleapis.com/auth/youtube.force-ssl"],
};
/** Asked for only when the feature is turned on: connect(provider, { feature: "live" }). */
const EXTRA_SCOPES = { live: { meta: ["publish_video"] } };
const NAMES = { meta: "Facebook and Instagram", x: "X", youtube: "YouTube" };
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const X_TOKEN = `${X_API}/oauth2/token`;

const base64url = (buf) => Buffer.from(buf).toString("base64url");

/** The registered app to sign in with, or an error that says what is missing. */
function clientFor(provider, apps, config = {}) {
  if (!Object.prototype.hasOwnProperty.call(REDIRECTS, provider)) throw new Error("Unknown platform.");
  const app = apps[provider] || {};
  if (provider === "meta") {
    if (!app.clientId || !app.clientSecret) throw new Error("Add the Meta app's id and secret in Accounts first.");
    return app;
  }
  if (provider === "youtube") {
    const own = app.clientId ? app : { clientId: config.googleClientId, clientSecret: config.googleClientSecret };
    if (!own.clientId) throw new Error("Add a Google desktop client in Accounts first.");
    return own;
  }
  const clientId = app.clientId || config.xClientId;
  if (!clientId) throw new Error("Add the X app's client id in Accounts first.");
  return { ...app, clientId };
}

function authUrl(provider, client, { state, challenge, feature }) {
  const extra = (Object.hasOwn(EXTRA_SCOPES, String(feature)) && EXTRA_SCOPES[feature][provider]) || [];
  const base = {
    meta: `https://www.facebook.com/${VERSION}/dialog/oauth`,
    x: "https://x.com/i/oauth2/authorize",
    youtube: "https://accounts.google.com/o/oauth2/v2/auth",
  }[provider];
  const url = new URL(base);
  const set = (k, v) => url.searchParams.set(k, v);
  set("client_id", client.clientId);
  set("redirect_uri", REDIRECTS[provider]);
  set("response_type", "code");
  set("state", state);
  if (provider === "meta" && client.configId) set("config_id", client.configId);
  else set("scope", [...SCOPES[provider], ...extra].join(provider === "meta" ? "," : " "));
  if (provider !== "meta") {
    set("code_challenge", challenge);
    set("code_challenge_method", "S256");
  }
  if (provider === "youtube") {
    set("access_type", "offline");
    set("prompt", "consent select_account");
  }
  return url.toString();
}

function tokensFrom(json, now, previousRefresh) {
  if (!json || typeof json.access_token !== "string") throw new Error("The platform did not return a sign-in.");
  return {
    accessToken: json.access_token,
    refreshToken: typeof json.refresh_token === "string" ? json.refresh_token : previousRefresh || null,
    expiresAt: now + (Number(json.expires_in) || 3600) * 1000,
  };
}

const post = (fields) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form(fields).toString() });

async function metaAccounts({ fetch, client, code }) {
  const secret = { client_id: client.clientId, client_secret: client.clientSecret };
  const short = (await call(fetch, "Facebook sign-in", `${GRAPH}/oauth/access_token`, post({ ...secret, redirect_uri: REDIRECTS.meta, code }))).json || {};
  // A Page's token from a long-lived sign-in has no fixed end date.
  const long = (await call(fetch, "Facebook sign-in", `${GRAPH}/oauth/access_token`, post({ ...secret, grant_type: "fb_exchange_token", fb_exchange_token: short.access_token }))).json || {};
  const headers = { authorization: `Bearer ${long.access_token || short.access_token}` };
  const accounts = [];
  let url = `${GRAPH}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=100`;
  for (let i = 0; url && i < 10; i++) {
    const { json } = await call(fetch, "Facebook Pages", url, { headers });
    for (const p of (json && json.data) || []) {
      if (!p.id || !p.access_token) continue;
      const tokens = { accessToken: p.access_token, refreshToken: null, expiresAt: null };
      accounts.push({ platform: "facebook", externalId: String(p.id), name: String(p.name || p.id), handle: "", tokens });
      const ig = p.instagram_business_account;
      if (ig && ig.id) accounts.push({ platform: "instagram", externalId: String(ig.id), name: `@${ig.username || ig.id}`, handle: String(ig.username || ""), tokens });
    }
    const next = json && json.paging && json.paging.next;
    url = typeof next === "string" && next.startsWith("https://graph.facebook.com/") ? next : null;
  }
  if (!accounts.length) throw new Error("No Facebook Page was shared with Learn Studio. Posting works for Pages, not personal profiles: sign in again and pick your Page.");
  return accounts;
}

async function xAccounts({ fetch, client, code, verifier, now }) {
  const { json } = await call(fetch, "X sign-in", X_TOKEN, post({ grant_type: "authorization_code", code, client_id: client.clientId, redirect_uri: REDIRECTS.x, code_verifier: verifier }));
  const tokens = tokensFrom(json, now);
  const me = (await call(fetch, "X account", `${X_API}/users/me`, { headers: { authorization: `Bearer ${tokens.accessToken}` } })).json;
  if (!me || !me.data || !me.data.id) throw new Error("X did not say which account signed in.");
  return [{ platform: "x", externalId: String(me.data.id), name: `@${me.data.username}`, handle: String(me.data.username || ""), tokens }];
}

async function youtubeAccounts({ fetch, client, code, verifier, now }) {
  const { json } = await call(
    fetch,
    "YouTube sign-in",
    GOOGLE_TOKEN,
    post({ grant_type: "authorization_code", code, client_id: client.clientId, client_secret: client.clientSecret, redirect_uri: REDIRECTS.youtube, code_verifier: verifier })
  );
  const tokens = tokensFrom(json, now);
  const list = (await call(fetch, "YouTube channel", "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { headers: { authorization: `Bearer ${tokens.accessToken}` } })).json;
  const channel = list && list.items && list.items[0];
  if (!channel) throw new Error("This Google account has no YouTube channel yet.");
  return [{ platform: "youtube", externalId: String(channel.id), name: String((channel.snippet && channel.snippet.title) || channel.id), handle: "", tokens }];
}

/** Runs the browser sign-in and resolves with the accounts it brought, tokens included. */
async function connect({ provider, feature, apps, config, openExternal, fetch, now = Date.now, port = PORT, timeoutMs }) {
  const client = clientFor(provider, apps, config);
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash("sha256").update(verifier).digest());
  const state = base64url(crypto.randomBytes(16));
  const read = { meta: metaAccounts, x: xAccounts, youtube: youtubeAccounts }[provider];
  return waitForCode({
    what: `${NAMES[provider]} sign-in`,
    path: PATH,
    port,
    state,
    timeoutMs,
    open: () => openExternal(authUrl(provider, client, { state, challenge, feature })),
    onCode: (code) => read({ fetch, client, code, verifier, now: now() }),
  });
}

/** Fresh tokens for an X or YouTube account. X gives a new refresh token each time: store it at once. */
async function refresh({ account, apps, config, fetch, now = Date.now }) {
  const client = clientFor(account.platform, apps, config);
  if (!account.tokens.refreshToken) throw new Error(`Connect ${account.name} again: its sign-in ran out.`);
  const isX = account.platform === "x";
  const { json } = await call(
    fetch,
    `${NAMES[account.platform]} sign-in`,
    isX ? X_TOKEN : GOOGLE_TOKEN,
    post({ grant_type: "refresh_token", refresh_token: account.tokens.refreshToken, client_id: client.clientId, client_secret: isX ? "" : client.clientSecret })
  );
  return tokensFrom(json, now(), account.tokens.refreshToken);
}

module.exports = { PORT, PATH, REDIRECTS, SCOPES, authUrl, clientFor, connect, refresh };
