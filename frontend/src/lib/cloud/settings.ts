/**
 * Cloud connector settings, set in the app (Cloud storage → Settings) instead of at build time:
 * which connectors are offered, and the OAuth client id of each provider app the owner
 * registered. Build settings (NEXT_PUBLIC_*) are only the starting values. Settings are kept on
 * this device with the connections (macOS keychain in the Mac app), because the Mac app's
 * Google desktop client comes with a (non-confidential) secret.
 */

import type { CloudProviderId, OAuthProviderId } from "@/types/cloud";
import type { KeyValueStore } from "./connectionStore";
import { oauthClientIds } from "./providers";

export const SETTINGS_KEY = "me_learn_studio_cloud_settings_v1";

const ALL: CloudProviderId[] = ["onedrive", "google-drive", "dropbox", "s3", "webdav"];
const OAUTH: OAuthProviderId[] = ["onedrive", "google-drive", "dropbox"];
/** Microsoft GUIDs, Google "<n>-<x>.apps.googleusercontent.com", Dropbox app keys. */
const CLIENT_ID = /^[A-Za-z0-9._-]{4,200}$/;
const SECRET = /^[A-Za-z0-9._~-]{4,200}$/;

export interface CloudSettings {
  /** Connectors offered under "Link a cloud". */
  enabled: Record<CloudProviderId, boolean>;
  /** Client ids typed in the app; empty means "use the build setting". */
  clientIds: Record<OAuthProviderId, string>;
  /** Mac app only: a Google "Desktop app" client, used when the app was built without one. */
  googleDesktop: { clientId: string; clientSecret: string };
}

export function defaultCloudSettings(): CloudSettings {
  return {
    enabled: Object.fromEntries(ALL.map((p) => [p, true])) as Record<CloudProviderId, boolean>,
    clientIds: { onedrive: "", "google-drive": "", dropbox: "" },
    googleDesktop: { clientId: "", clientSecret: "" },
  };
}

export function isValidClientId(value: string): boolean {
  return CLIENT_ID.test(value);
}

export function isValidClientSecret(value: string): boolean {
  return SECRET.test(value);
}

/** Reads stored settings; anything missing or malformed falls back to the default. */
export function parseCloudSettings(raw: string | null): CloudSettings {
  const out = defaultCloudSettings();
  if (!raw) return out;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!data || typeof data !== "object") return out;
  const d = data as Partial<Record<keyof CloudSettings, Record<string, unknown>>>;
  for (const p of ALL) if (typeof d.enabled?.[p] === "boolean") out.enabled[p] = d.enabled[p] as boolean;
  for (const p of OAUTH) {
    const v = d.clientIds?.[p];
    if (typeof v === "string" && isValidClientId(v.trim())) out.clientIds[p] = v.trim();
  }
  const g = d.googleDesktop;
  if (g && typeof g.clientId === "string" && isValidClientId(g.clientId.trim())) {
    out.googleDesktop.clientId = g.clientId.trim();
    if (typeof g.clientSecret === "string" && isValidClientSecret(g.clientSecret.trim())) out.googleDesktop.clientSecret = g.clientSecret.trim();
  }
  return out;
}

/** The client id each provider uses: the one set in the app, else the build setting. */
export function effectiveClientIds(settings: CloudSettings, build: Record<OAuthProviderId, string> = oauthClientIds()): Record<OAuthProviderId, string> {
  return {
    onedrive: settings.clientIds.onedrive || build.onedrive,
    "google-drive": settings.clientIds["google-drive"] || build["google-drive"],
    dropbox: settings.clientIds.dropbox || build.dropbox,
  };
}

export class CloudSettingsStore {
  constructor(private readonly store: KeyValueStore) {}

  async read(): Promise<CloudSettings> {
    return parseCloudSettings(await this.store.get(SETTINGS_KEY));
  }

  /** Saves after the same checks as reading, so a bad value never sticks. */
  async write(settings: CloudSettings): Promise<CloudSettings> {
    const clean = parseCloudSettings(JSON.stringify(settings));
    await this.store.set(SETTINGS_KEY, JSON.stringify(clean));
    return clean;
  }
}
