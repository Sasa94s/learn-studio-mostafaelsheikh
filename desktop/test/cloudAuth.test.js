"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildAuthUrl, cloudSignIn, cloudRefresh, resolveClient, PROVIDERS, REDIRECT_URI } = require("../src/cloudAuth");

const config = { googleClientId: "gdesk", googleClientSecret: "gsec" };

test("each provider asks for the least access, with PKCE and the fixed loopback redirect", () => {
  const od = new URL(buildAuthUrl("onedrive", { clientId: "ms", state: "s", codeChallenge: "c" }));
  assert.equal(od.searchParams.get("scope"), "Files.ReadWrite.AppFolder User.Read offline_access");
  assert.equal(od.searchParams.get("redirect_uri"), "http://localhost:53682/cloud/callback");
  assert.equal(od.searchParams.get("code_challenge_method"), "S256");
  const g = new URL(buildAuthUrl("google-drive", { clientId: "g", state: "s", codeChallenge: "c" }));
  assert.equal(g.searchParams.get("scope"), "https://www.googleapis.com/auth/drive.file");
  assert.equal(g.searchParams.get("access_type"), "offline");
  const d = new URL(buildAuthUrl("dropbox", { clientId: "d", state: "s", codeChallenge: "c" }));
  assert.equal(d.searchParams.get("token_access_type"), "offline");
});

test("Google Drive uses the app's desktop client, else the one set in the studio; others need a public id", () => {
  assert.deepEqual(resolveClient("google-drive", "page-id", config), { clientId: "gdesk", clientSecret: "gsec" });
  assert.deepEqual(resolveClient("google-drive", "set-in-app.apps.googleusercontent.com", {}, "GOCSPX-abc"), {
    clientId: "set-in-app.apps.googleusercontent.com",
    clientSecret: "GOCSPX-abc",
  });
  assert.throws(() => resolveClient("google-drive", "", {}), /Cloud storage settings/);
  assert.deepEqual(resolveClient("dropbox", "abc123", config), { clientId: "abc123", clientSecret: "" });
  assert.throws(() => resolveClient("dropbox", "", config), /not set up/);
  assert.throws(() => resolveClient("dropbox", "bad id with spaces", config), /not set up/);
  assert.throws(() => resolveClient("ftp", "abc123", config), /Unknown/);
  assert.throws(() => resolveClient("__proto__", "abc123", config), /Unknown/);
});

test("full loopback flow returns tokens and sends no secret for Dropbox", async () => {
  let tokenBody = null;
  const fetchImpl = async (url, init) => {
    if (url === PROVIDERS.dropbox.tokenUrl) {
      tokenBody = new URLSearchParams(init.body);
      return { ok: true, status: 200, json: async () => ({ access_token: "AT", refresh_token: "RT", expires_in: 14400 }) };
    }
    return fetch(url, init);
  };
  const openExternal = async (authUrl) => {
    const u = new URL(authUrl);
    const back = new URL(REDIRECT_URI.replace("53682", "53699"));
    back.searchParams.set("code", "CODE");
    back.searchParams.set("state", u.searchParams.get("state"));
    setImmediate(() => fetch(back).catch(() => {}));
  };
  const tokens = await cloudSignIn({ provider: "dropbox", clientId: "dbkey", config, openExternal, fetchImpl, port: 53699 });
  assert.deepEqual(tokens, { accessToken: "AT", refreshToken: "RT", expiresIn: 14400 });
  assert.equal(tokenBody.get("code"), "CODE");
  assert.equal(tokenBody.get("redirect_uri"), REDIRECT_URI);
  assert.ok(tokenBody.get("code_verifier"));
  assert.equal(tokenBody.has("client_secret"), false);
});

test("a forged state is refused", async () => {
  const openExternal = async () => {
    const back = new URL("http://localhost:53698/cloud/callback?code=C&state=forged");
    setImmediate(() => fetch(back).catch(() => {}));
  };
  await assert.rejects(cloudSignIn({ provider: "onedrive", clientId: "msid", config, openExternal, port: 53698 }), /unexpected answer/);
});

test("refresh adds Google's desktop secret and OneDrive's scopes", async () => {
  const bodies = [];
  const fetchImpl = async (_url, init) => {
    bodies.push(new URLSearchParams(init.body));
    return { ok: true, status: 200, json: async () => ({ access_token: "N", expires_in: 3600 }) };
  };
  assert.deepEqual(await cloudRefresh({ provider: "google-drive", clientId: "", refreshToken: "R", config, fetchImpl }), { accessToken: "N", refreshToken: null, expiresIn: 3600 });
  assert.equal(bodies[0].get("client_secret"), "gsec");
  await cloudRefresh({ provider: "onedrive", clientId: "msid", refreshToken: "R", config, fetchImpl });
  assert.equal(bodies[1].get("scope"), "Files.ReadWrite.AppFolder User.Read offline_access");
  await assert.rejects(cloudRefresh({ provider: "onedrive", clientId: "msid", refreshToken: "", config, fetchImpl }), /refresh token/);
});
