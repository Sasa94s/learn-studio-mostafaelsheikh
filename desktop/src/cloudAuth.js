"use strict";

const crypto = require("node:crypto");
const http = require("node:http");

/**
 * Cloud storage sign-in for the Mac app (OneDrive, Google Drive, Dropbox). Like Google sign-in,
 * it opens the system browser and listens on a loopback address. The port is fixed (53682) so
 * the same redirect URI can be registered with every provider; Dropbox needs the exact URI.
 * Token exchange and refresh run here, in the main process, because Microsoft and Google refuse
 * cross-origin token requests from a desktop client. The page gets only the tokens back.
 *
 * Endpoints and scopes are fixed in this file: the page names a provider and passes its public
 * client id, nothing else.
 */

const LOOPBACK_PORT = 53682;
const REDIRECT_URI = `http://localhost:${LOOPBACK_PORT}/cloud/callback`;
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;

const PROVIDERS = {
  onedrive: {
    authorizeUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scopes: ["Files.ReadWrite.AppFolder", "User.Read", "offline_access"],
    extra: { prompt: "select_account" },
  },
  "google-drive": {
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: ["https://www.googleapis.com/auth/drive.file"],
    // offline + consent: Google returns a refresh token.
    extra: { access_type: "offline", prompt: "consent" },
  },
  dropbox: {
    authorizeUrl: "https://www.dropbox.com/oauth2/authorize",
    tokenUrl: "https://api.dropboxapi.com/oauth2/token",
    scopes: ["files.content.read", "files.content.write", "account_info.read"],
    extra: { token_access_type: "offline" },
  },
};

const CLIENT_ID = /^[A-Za-z0-9._-]{4,200}$/;

function base64url(buffer) {
  return Buffer.from(buffer).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const CLIENT_SECRET = /^[A-Za-z0-9._~-]{4,200}$/;

/**
 * Which client to use. Google Drive uses the Mac app's own Google desktop client (the one Google
 * sign-in uses) with its non-confidential secret; when the app was built without one, the
 * desktop client set in the studio's Cloud storage settings. The others use the page's public id.
 */
function resolveClient(provider, clientId, config, clientSecret) {
  if (!Object.prototype.hasOwnProperty.call(PROVIDERS, provider)) throw new Error(`Unknown cloud provider: ${provider}`);
  if (provider === "google-drive") {
    if (config.googleClientId) return { clientId: config.googleClientId, clientSecret: config.googleClientSecret || "" };
    if (typeof clientId !== "string" || !CLIENT_ID.test(clientId)) {
      throw new Error("Google Drive is not set up for the Mac app: add a Google desktop client in Cloud storage settings.");
    }
    return { clientId, clientSecret: typeof clientSecret === "string" && CLIENT_SECRET.test(clientSecret) ? clientSecret : "" };
  }
  if (typeof clientId !== "string" || !CLIENT_ID.test(clientId)) throw new Error(`${provider} is not set up yet: its OAuth client id is missing.`);
  return { clientId, clientSecret: "" };
}

function buildAuthUrl(provider, { clientId, state, codeChallenge }) {
  const def = PROVIDERS[provider];
  const url = new URL(def.authorizeUrl);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", REDIRECT_URI);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", def.scopes.join(" "));
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  for (const [k, v] of Object.entries(def.extra)) url.searchParams.set(k, v);
  return url.toString();
}

function toTokens(json) {
  if (!json || typeof json.access_token !== "string") throw new Error("The provider did not return an access token.");
  return {
    accessToken: json.access_token,
    refreshToken: typeof json.refresh_token === "string" ? json.refresh_token : null,
    expiresIn: Number(json.expires_in) || 3600,
  };
}

async function tokenRequest(fetchImpl, provider, body) {
  const response = await fetchImpl(PROVIDERS[provider].tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Token request failed: ${json.error_description || json.error || response.status}`);
  return toTokens(json);
}

const PAGE = (title, text) => `<!doctype html><meta charset="utf-8"><title>Learn Studio</title>
<body style="font-family:-apple-system,system-ui,sans-serif;padding:3rem;text-align:center">
<h1>${title}</h1><p>${text}</p></body>`;

/** Runs the browser sign-in for one provider and resolves with { accessToken, refreshToken, expiresIn }. */
function cloudSignIn({ provider, clientId, clientSecret, config, openExternal, fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS, port = LOOPBACK_PORT }) {
  let client;
  try {
    client = resolveClient(provider, clientId, config, clientSecret);
  } catch (err) {
    return Promise.reject(err);
  }
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash("sha256").update(verifier).digest());
  const state = base64url(crypto.randomBytes(16));

  return new Promise((resolve, reject) => {
    let settled = false;
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url || "/", "http://localhost");
      if (url.pathname !== "/cloud/callback") {
        res.writeHead(404).end();
        return;
      }
      const error = url.searchParams.get("error_description") || url.searchParams.get("error");
      const code = url.searchParams.get("code");
      if (url.searchParams.get("state") !== state || error || !code) {
        res.writeHead(400, { "content-type": "text/html; charset=utf-8" }).end(PAGE("Linking did not finish", "Close this tab and try again from Learn Studio."));
        finish(new Error(error ? `Cloud sign-in failed: ${error}` : "Cloud sign-in returned an unexpected answer."));
        return;
      }
      try {
        const body = { grant_type: "authorization_code", code, client_id: client.clientId, code_verifier: verifier, redirect_uri: REDIRECT_URI };
        if (client.clientSecret) body.client_secret = client.clientSecret;
        const tokens = await tokenRequest(fetchImpl, provider, body);
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(PAGE("Linked", "You can close this tab and go back to Learn Studio."));
        finish(null, tokens);
      } catch (err) {
        res.writeHead(500, { "content-type": "text/html; charset=utf-8" }).end(PAGE("Linking did not finish", "Close this tab and try again from Learn Studio."));
        finish(err);
      }
    });

    const timer = setTimeout(() => finish(new Error("Cloud sign-in timed out.")), timeoutMs);
    function finish(err, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      server.close();
      if (err) reject(err);
      else resolve(result);
    }

    server.on("error", (err) =>
      finish(err && err.code === "EADDRINUSE" ? new Error(`Port ${port} is busy. Close the other sign-in and try again.`) : err)
    );
    server.listen(port, "127.0.0.1", async () => {
      try {
        await openExternal(buildAuthUrl(provider, { clientId: client.clientId, state, codeChallenge: challenge }));
      } catch (err) {
        finish(err);
      }
    });
  });
}

/** Refreshes an access token for the page. */
async function cloudRefresh({ provider, clientId, clientSecret, refreshToken, config, fetchImpl = fetch }) {
  const client = resolveClient(provider, clientId, config, clientSecret);
  if (typeof refreshToken !== "string" || refreshToken.length === 0 || refreshToken.length > 20_000) throw new Error("Missing refresh token.");
  const body = { grant_type: "refresh_token", refresh_token: refreshToken, client_id: client.clientId };
  if (client.clientSecret) body.client_secret = client.clientSecret;
  if (provider === "onedrive") body.scope = PROVIDERS.onedrive.scopes.join(" ");
  return tokenRequest(fetchImpl, provider, body);
}

module.exports = { LOOPBACK_PORT, REDIRECT_URI, PROVIDERS, buildAuthUrl, cloudSignIn, cloudRefresh, resolveClient };
