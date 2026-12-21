"use strict";

const crypto = require("node:crypto");
const http = require("node:http");

/**
 * Google sign-in for the Mac app. Google refuses sign-in inside embedded app windows, so the app
 * opens the system browser and listens on a one-time loopback address (127.0.0.1, random port),
 * the flow Google documents for desktop apps (OAuth 2.0 with PKCE). The Google ID token goes back
 * to the page, which signs in to Firebase with signInWithCredential: roles and rules stay the same.
 */

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;

function base64url(buffer) {
  return Buffer.from(buffer).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function createPkce() {
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

function buildAuthUrl({ clientId, redirectUri, state, codeChallenge }) {
  const url = new URL(AUTH_ENDPOINT);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

const DONE_PAGE = `<!doctype html><meta charset="utf-8"><title>Learn Studio</title>
<body style="font-family:-apple-system,system-ui,sans-serif;padding:3rem;text-align:center">
<h1>Signed in</h1><p>You can close this tab and go back to Learn Studio.</p></body>`;
const FAIL_PAGE = `<!doctype html><meta charset="utf-8"><title>Learn Studio</title>
<body style="font-family:-apple-system,system-ui,sans-serif;padding:3rem;text-align:center">
<h1>Sign-in did not finish</h1><p>Close this tab and try again from Learn Studio.</p></body>`;

/**
 * Runs the whole browser sign-in and resolves with { idToken, accessToken }.
 * openExternal opens a URL in the system browser; fetchImpl defaults to global fetch.
 */
function signInWithBrowser({ clientId, clientSecret, openExternal, fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  if (!clientId) {
    return Promise.reject(new Error("Google sign-in is not set up for the Mac app (missing desktop OAuth client ID)."));
  }
  const { verifier, challenge } = createPkce();
  const state = base64url(crypto.randomBytes(16));

  return new Promise((resolve, reject) => {
    let settled = false;
    let redirectUri = "";
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      if (url.pathname !== "/callback") {
        res.writeHead(404).end();
        return;
      }
      const error = url.searchParams.get("error");
      const code = url.searchParams.get("code");
      if (url.searchParams.get("state") !== state || error || !code) {
        res.writeHead(400, { "content-type": "text/html; charset=utf-8" }).end(FAIL_PAGE);
        finish(new Error(error ? `Google sign-in failed: ${error}` : "Google sign-in returned an unexpected answer."));
        return;
      }
      try {
        const body = new URLSearchParams({
          code,
          client_id: clientId,
          code_verifier: verifier,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        });
        // Google's "Desktop app" clients still send their (non-confidential) secret.
        if (clientSecret) body.set("client_secret", clientSecret);
        const response = await fetchImpl(TOKEN_ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: body.toString(),
        });
        const json = await response.json();
        if (!response.ok || !json.id_token) {
          throw new Error(`Google token exchange failed: ${json.error_description || json.error || response.status}`);
        }
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(DONE_PAGE);
        finish(null, { idToken: json.id_token, accessToken: json.access_token || null });
      } catch (err) {
        res.writeHead(500, { "content-type": "text/html; charset=utf-8" }).end(FAIL_PAGE);
        finish(err);
      }
    });

    const timer = setTimeout(() => finish(new Error("Google sign-in timed out.")), timeoutMs);

    function finish(err, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      server.close();
      if (err) reject(err);
      else resolve(result);
    }

    server.on("error", (err) => finish(err));
    server.listen(0, "127.0.0.1", async () => {
      redirectUri = `http://127.0.0.1:${server.address().port}/callback`;
      try {
        await openExternal(buildAuthUrl({ clientId, redirectUri, state, codeChallenge: challenge }));
      } catch (err) {
        finish(err);
      }
    });
  });
}

module.exports = { buildAuthUrl, createPkce, signInWithBrowser, TOKEN_ENDPOINT };
