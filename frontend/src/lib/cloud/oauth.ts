/**
 * OAuth sign-in to a user's own cloud. Nothing goes through a server of ours:
 * - Website: a popup to the provider, PKCE code flow (OneDrive, Dropbox) or the token flow
 *   (Google Drive), back to /cloud/callback, which hands the answer to this page.
 * - Mac app: the main process opens the system browser and listens on a loopback address
 *   (desktop/src/cloudAuth.js); token exchange and refresh happen there.
 * Tokens stay on the device (connectionStore.ts).
 */

import type { OAuthConnection, OAuthProviderId, OAuthTokens } from "@/types/cloud";
import { getDesktopBridge, type DesktopBridge, type DesktopCloudTokens } from "@/lib/desktop";
import { createPkce, randomToken } from "./crypto";
import { OAUTH_PROVIDERS, oauthClientIds } from "./providers";

export const CALLBACK_PATH = "/cloud/callback";
export const CALLBACK_CHANNEL = "learn-studio-cloud-oauth";
/** Refresh a token this long before it runs out. */
const EXPIRY_SKEW_MS = 60_000;

export class NeedsReconnectError extends Error {
  constructor(message = "The cloud connection has expired. Connect it again.") {
    super(message);
    this.name = "NeedsReconnectError";
  }
}

export function buildAuthorizeUrl(
  provider: OAuthProviderId,
  { clientId, redirectUri, state, codeChallenge, flow }: { clientId: string; redirectUri: string; state: string; codeChallenge?: string; flow: "code" | "token" }
): string {
  const def = OAUTH_PROVIDERS[provider];
  const url = new URL(def.authorizeUrl);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", flow);
  url.searchParams.set("scope", def.scopes.join(" "));
  url.searchParams.set("state", state);
  if (flow === "code") {
    if (!codeChallenge) throw new Error("The code flow needs a PKCE challenge.");
    url.searchParams.set("code_challenge", codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
  }
  for (const [k, v] of Object.entries(def.extraAuthParams)) {
    // Dropbox's offline access and similar only make sense with the code flow.
    if (flow === "token" && k === "token_access_type") continue;
    url.searchParams.set(k, v);
  }
  return url.toString();
}

export interface CallbackResult {
  state: string | null;
  code: string | null;
  accessToken: string | null;
  expiresIn: number | null;
  error: string | null;
}

/** Reads the provider's answer from the callback URL (query for the code flow, fragment for tokens). */
export function parseCallback(href: string): CallbackResult {
  const url = new URL(href);
  const params = new URLSearchParams(url.search);
  if (url.hash.length > 1) {
    for (const [k, v] of new URLSearchParams(url.hash.slice(1))) params.set(k, v);
  }
  const expires = Number(params.get("expires_in"));
  return {
    state: params.get("state"),
    code: params.get("code"),
    accessToken: params.get("access_token"),
    expiresIn: Number.isFinite(expires) && expires > 0 ? expires : null,
    error: params.get("error_description") || params.get("error"),
  };
}

type FetchLike = typeof fetch;

function tokensFromJson(json: Record<string, unknown>, now: number, previousRefresh?: string): OAuthTokens {
  const access = json.access_token;
  if (typeof access !== "string" || !access) throw new Error("The provider did not return an access token.");
  const expiresIn = typeof json.expires_in === "number" ? json.expires_in : Number(json.expires_in) || 3600;
  const refresh = typeof json.refresh_token === "string" && json.refresh_token ? json.refresh_token : previousRefresh;
  return { accessToken: access, refreshToken: refresh, expiresAt: now + expiresIn * 1000 };
}

async function postForm(fetchImpl: FetchLike, url: string, body: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    // Some errors come back without JSON.
  }
  if (!res.ok) {
    const reason = json.error_description || json.error || `HTTP ${res.status}`;
    throw new Error(`Token request failed: ${String(reason)}`);
  }
  return json;
}

export async function exchangeCode(
  provider: OAuthProviderId,
  { code, verifier, clientId, redirectUri }: { code: string; verifier: string; clientId: string; redirectUri: string },
  { fetchImpl = fetch, now = Date.now() }: { fetchImpl?: FetchLike; now?: number } = {}
): Promise<OAuthTokens> {
  const json = await postForm(fetchImpl, OAUTH_PROVIDERS[provider].tokenUrl, {
    grant_type: "authorization_code",
    code,
    client_id: clientId,
    code_verifier: verifier,
    redirect_uri: redirectUri,
  });
  return tokensFromJson(json, now);
}

export async function refreshInBrowser(
  provider: OAuthProviderId,
  { refreshToken, clientId }: { refreshToken: string; clientId: string },
  { fetchImpl = fetch, now = Date.now() }: { fetchImpl?: FetchLike; now?: number } = {}
): Promise<OAuthTokens> {
  const body: Record<string, string> = { grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId };
  if (provider === "onedrive") body.scope = OAUTH_PROVIDERS.onedrive.scopes.join(" ");
  const json = await postForm(fetchImpl, OAUTH_PROVIDERS[provider].tokenUrl, body);
  return tokensFromJson(json, now, refreshToken);
}

function fromDesktop(tokens: DesktopCloudTokens, now: number, previousRefresh?: string): OAuthTokens {
  return tokensFromJson(
    { access_token: tokens.accessToken, refresh_token: tokens.refreshToken ?? undefined, expires_in: tokens.expiresIn },
    now,
    previousRefresh
  );
}

/** Waits for the callback page to hand back the answer for this state. */
function waitForCallback(state: string, popup: Window, timeoutMs: number): Promise<CallbackResult> {
  return new Promise((resolve, reject) => {
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CALLBACK_CHANNEL) : null;
    let done = false;
    const finish = (err: Error | null, result?: CallbackResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearInterval(closedPoll);
      channel?.close();
      window.removeEventListener("message", onMessage);
      if (err) reject(err);
      else resolve(result!);
    };
    const accept = (data: unknown) => {
      const r = data as { type?: string; href?: string } | null;
      if (!r || r.type !== CALLBACK_CHANNEL || typeof r.href !== "string") return;
      const parsed = parseCallback(r.href);
      if (parsed.state !== state) return;
      finish(null, parsed);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin === window.location.origin) accept(event.data);
    };
    if (channel) channel.onmessage = (event) => accept(event.data);
    window.addEventListener("message", onMessage);
    const timer = setTimeout(() => finish(new Error("Cloud sign-in timed out.")), timeoutMs);
    // A popup closed before answering means the user gave up. Providers that send
    // Cross-Origin-Opener-Policy can make the popup look closed while sign-in goes on, so the
    // answer may still arrive on the channel for a while.
    let closedSeen = false;
    const closedPoll = setInterval(() => {
      if (popup.closed && !closedSeen) {
        closedSeen = true;
        setTimeout(() => finish(new Error("The sign-in window was closed.")), 90_000);
      }
    }, 700);
  });
}

async function connectInBrowser(provider: OAuthProviderId, clientId: string): Promise<OAuthTokens> {
  const def = OAUTH_PROVIDERS[provider];
  const redirectUri = `${window.location.origin}${CALLBACK_PATH}`;
  const state = randomToken(16);
  const pkce = def.webFlow === "code" ? await createPkce() : null;
  const url = buildAuthorizeUrl(provider, { clientId, redirectUri, state, codeChallenge: pkce?.challenge, flow: def.webFlow });
  const popup = window.open(url, "learn-studio-cloud", "popup,width=520,height=680");
  if (!popup) throw new Error("The browser blocked the sign-in window. Allow pop-ups for the studio and try again.");
  const result = await waitForCallback(state, popup, 5 * 60 * 1000);
  if (result.error) throw new Error(`Sign-in failed: ${result.error}`);
  if (def.webFlow === "token") {
    if (!result.accessToken) throw new Error("The provider did not return an access token.");
    return { accessToken: result.accessToken, expiresAt: Date.now() + (result.expiresIn ?? 3600) * 1000 };
  }
  if (!result.code || !pkce) throw new Error("The provider did not return a sign-in code.");
  return exchangeCode(provider, { code: result.code, verifier: pkce.verifier, clientId, redirectUri });
}

/** Mac app only: a Google "Desktop app" client set in the app's settings. */
export interface GoogleDesktopClient {
  clientId: string;
  clientSecret: string;
}

/** What the Mac app's main process gets: Google Drive uses a desktop client, the others the public id. */
function desktopRequest(provider: OAuthProviderId, clientIds: Record<OAuthProviderId, string>, googleDesktop?: GoogleDesktopClient) {
  if (provider === "google-drive") {
    // The main process prefers the desktop client the app was built with.
    return { provider, clientId: googleDesktop?.clientId ?? "", clientSecret: googleDesktop?.clientSecret || undefined };
  }
  return { provider, clientId: clientIds[provider] };
}

/** Signs in to the provider and returns fresh tokens. */
export async function connectOAuth(
  provider: OAuthProviderId,
  {
    bridge = getDesktopBridge(),
    clientIds = oauthClientIds(),
    googleDesktop,
  }: { bridge?: DesktopBridge | null; clientIds?: Record<OAuthProviderId, string>; googleDesktop?: GoogleDesktopClient } = {}
): Promise<OAuthTokens> {
  const clientId = clientIds[provider];
  if (bridge?.cloudSignIn) {
    // The Mac app signs in to Google Drive with a desktop client (built in, or set in Settings).
    if (!clientId && provider !== "google-drive") throw new Error(`${provider} is not set up yet: add its OAuth client id in Cloud storage settings.`);
    return fromDesktop(await bridge.cloudSignIn(desktopRequest(provider, clientIds, googleDesktop)), Date.now());
  }
  if (!clientId) throw new Error(`${provider} is not set up yet: add its OAuth client id in Cloud storage settings.`);
  return connectInBrowser(provider, clientId);
}

export function isFresh(tokens: OAuthTokens, now = Date.now()): boolean {
  return tokens.expiresAt - EXPIRY_SKEW_MS > now;
}

/**
 * A usable access token, refreshing it first when it is about to run out. Returns the tokens to
 * store when they changed. Throws NeedsReconnectError when there is no way to refresh.
 */
export async function ensureAccessToken(
  connection: OAuthConnection,
  {
    bridge = getDesktopBridge(),
    clientIds = oauthClientIds(),
    googleDesktop,
    fetchImpl = fetch,
    now = Date.now(),
  }: {
    bridge?: DesktopBridge | null;
    clientIds?: Record<OAuthProviderId, string>;
    googleDesktop?: GoogleDesktopClient;
    fetchImpl?: FetchLike;
    now?: number;
  } = {}
): Promise<{ accessToken: string; updated: OAuthTokens | null }> {
  if (isFresh(connection.tokens, now)) return { accessToken: connection.tokens.accessToken, updated: null };
  const refreshToken = connection.tokens.refreshToken;
  if (!refreshToken) throw new NeedsReconnectError();
  const clientId = clientIds[connection.provider];
  let updated: OAuthTokens;
  try {
    if (bridge?.cloudRefresh) {
      updated = fromDesktop(await bridge.cloudRefresh({ ...desktopRequest(connection.provider, clientIds, googleDesktop), refreshToken }), now, refreshToken);
    } else {
      if (!clientId) throw new Error("missing client id");
      updated = await refreshInBrowser(connection.provider, { refreshToken, clientId }, { fetchImpl, now });
    }
  } catch (err) {
    throw new NeedsReconnectError(`The cloud connection could not be refreshed (${err instanceof Error ? err.message : String(err)}). Connect it again.`);
  }
  return { accessToken: updated.accessToken, updated };
}
