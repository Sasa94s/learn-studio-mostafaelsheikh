"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildAuthUrl, createPkce, signInWithBrowser, TOKEN_ENDPOINT } = require("../src/googleAuth");

test("auth URL uses PKCE, loopback redirect and the account chooser", () => {
  const url = new URL(buildAuthUrl({ clientId: "cid", redirectUri: "http://127.0.0.1:5000/callback", state: "s", codeChallenge: "c" }));
  assert.equal(url.origin, "https://accounts.google.com");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("redirect_uri"), "http://127.0.0.1:5000/callback");
  assert.equal(url.searchParams.get("scope"), "openid email profile");
  assert.equal(url.searchParams.get("prompt"), "select_account");
});

test("PKCE verifier and challenge are url-safe and differ", () => {
  const { verifier, challenge } = createPkce();
  assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.match(challenge, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(verifier, challenge);
});

test("full loopback flow returns the Google ID token", async () => {
  let tokenRequest = null;
  const fetchImpl = async (url, init) => {
    if (url === TOKEN_ENDPOINT) {
      tokenRequest = new URLSearchParams(init.body);
      return { ok: true, status: 200, json: async () => ({ id_token: "ID", access_token: "AT" }) };
    }
    return fetch(url, init);
  };
  const openExternal = async (authUrl) => {
    const u = new URL(authUrl);
    const back = new URL(u.searchParams.get("redirect_uri"));
    back.searchParams.set("code", "CODE");
    back.searchParams.set("state", u.searchParams.get("state"));
    setImmediate(() => fetch(back).catch(() => {}));
  };
  const result = await signInWithBrowser({ clientId: "cid", clientSecret: "sec", openExternal, fetchImpl });
  assert.deepEqual(result, { idToken: "ID", accessToken: "AT" });
  assert.equal(tokenRequest.get("code"), "CODE");
  assert.equal(tokenRequest.get("client_secret"), "sec");
  assert.ok(tokenRequest.get("code_verifier"));
});

test("a wrong state is refused", async () => {
  const openExternal = async (authUrl) => {
    const back = new URL(new URL(authUrl).searchParams.get("redirect_uri"));
    back.searchParams.set("code", "CODE");
    back.searchParams.set("state", "forged");
    setImmediate(() => fetch(back).catch(() => {}));
  };
  await assert.rejects(signInWithBrowser({ clientId: "cid", openExternal }), /unexpected answer/);
});

test("missing client ID is a clear error", async () => {
  await assert.rejects(signInWithBrowser({ clientId: "", openExternal: async () => {} }), /not set up/);
});
