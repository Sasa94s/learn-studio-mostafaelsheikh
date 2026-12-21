/**
 * Cloud connections stay on this device. They hold OAuth tokens or keys, so they never go to
 * Firestore or FastAPI. The Mac app keeps them encrypted with Electron safeStorage (the macOS
 * keychain); the website keeps them in this browser's localStorage.
 */

import type { CloudConnection, CloudProviderId, S3Connection, WebDavConnection } from "@/types/cloud";
import { getDesktopBridge, type DesktopBridge } from "@/lib/desktop";

export const CONNECTIONS_KEY = "me_learn_studio_cloud_connections_v1";
const PROVIDER_IDS: CloudProviderId[] = ["onedrive", "google-drive", "dropbox", "s3", "webdav"];

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export function localStorageStore(storage: Pick<Storage, "getItem" | "setItem" | "removeItem">): KeyValueStore {
  return {
    async get(key) {
      return storage.getItem(key);
    },
    async set(key, value) {
      storage.setItem(key, value);
    },
    async delete(key) {
      storage.removeItem(key);
    },
  };
}

/** The keychain in the Mac app, localStorage on the website. */
export function deviceSecretStore(bridge: DesktopBridge | null = getDesktopBridge()): KeyValueStore {
  if (bridge?.secretStore) return bridge.secretStore;
  return localStorageStore(window.localStorage);
}

/** http is allowed only for a server on this machine (MinIO, a local Nextcloud). */
export function isAllowedServerUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (url.protocol === "https:") return true;
  return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

const str = (v: unknown, max = 4096): v is string => typeof v === "string" && v.length > 0 && v.length <= max;

/** Drops anything malformed, so a bad entry never reaches a provider call. */
export function parseConnections(raw: string | null): CloudConnection[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data.filter((c): c is CloudConnection => {
    if (!c || typeof c !== "object") return false;
    const v = c as Record<string, unknown>;
    if (!str(v.id, 100) || !str(v.label, 200) || !PROVIDER_IDS.includes(v.provider as CloudProviderId)) return false;
    if (v.provider === "s3") {
      const s = v as unknown as S3Connection;
      return isAllowedServerUrl(s.endpoint) && str(s.bucket, 255) && str(s.accessKeyId) && str(s.secretAccessKey) && typeof s.prefix === "string" && typeof s.pathStyle === "boolean";
    }
    if (v.provider === "webdav") {
      const w = v as unknown as WebDavConnection;
      return isAllowedServerUrl(w.baseUrl) && str(w.username, 500) && typeof w.password === "string";
    }
    const t = v.tokens as Record<string, unknown> | undefined;
    return !!t && str(t.accessToken, 20_000) && typeof t.expiresAt === "number";
  });
}

export class ConnectionStore {
  constructor(private readonly store: KeyValueStore) {}

  async list(): Promise<CloudConnection[]> {
    return parseConnections(await this.store.get(CONNECTIONS_KEY));
  }

  async save(connection: CloudConnection): Promise<CloudConnection[]> {
    const all = (await this.list()).filter((c) => c.id !== connection.id);
    const next = [...all, connection];
    await this.store.set(CONNECTIONS_KEY, JSON.stringify(next));
    return next;
  }

  async update(id: string, patch: Partial<CloudConnection>): Promise<CloudConnection | null> {
    const current = (await this.list()).find((c) => c.id === id);
    if (!current) return null;
    const next = { ...current, ...patch, id: current.id, provider: current.provider } as CloudConnection;
    await this.save(next);
    return next;
  }

  async remove(id: string): Promise<CloudConnection[]> {
    const next = (await this.list()).filter((c) => c.id !== id);
    if (next.length === 0) await this.store.delete(CONNECTIONS_KEY);
    else await this.store.set(CONNECTIONS_KEY, JSON.stringify(next));
    return next;
  }
}

/** What the studio may show about a connection: never a token, key or password. */
export function describeConnection(c: CloudConnection): { id: string; provider: CloudProviderId; label: string; detail: string } {
  if (c.provider === "s3") return { id: c.id, provider: c.provider, label: c.label, detail: `${c.bucket} @ ${new URL(c.endpoint).host}` };
  if (c.provider === "webdav") return { id: c.id, provider: c.provider, label: c.label, detail: `${c.username} @ ${new URL(c.baseUrl).host}` };
  return { id: c.id, provider: c.provider, label: c.label, detail: c.account ?? "" };
}
