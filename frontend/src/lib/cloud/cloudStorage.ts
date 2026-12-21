/**
 * Save in cloud: the one entry point the studio uses. It builds the right connector for a
 * connection, keeps OAuth tokens fresh, checks every file's SHA-256 on the way up and on the way
 * back, and records each cloud copy as another location of the same file.
 */

import type { CloudConnection, CloudMediaLocation, MediaRefLike, OAuthConnection, OAuthProviderId } from "@/types/cloud";
import type { DesktopBridge } from "@/lib/desktop";
import type { CloudConnector, ConnectorContext } from "./connector";
import { sha256OfBlob, isSha256Hex } from "./crypto";
import { ensureAccessToken, type GoogleDesktopClient } from "./oauth";
import { oneDriveConnector } from "./connectors/onedrive";
import { googleDriveConnector } from "./connectors/googleDrive";
import { dropboxConnector } from "./connectors/dropbox";
import { s3Connector } from "./connectors/s3";
import { webDavConnector } from "./connectors/webdav";
import type { ConnectionStore } from "./connectionStore";
import type { LocationStore } from "./mediaLocations";

export class HashMismatchError extends Error {
  constructor(expected: string, actual: string) {
    super(`The file's SHA-256 (${actual.slice(0, 12)}…) does not match the media reference (${expected.slice(0, 12)}…).`);
    this.name = "HashMismatchError";
  }
}

export interface CloudStorageDeps {
  connections: ConnectionStore;
  locations: LocationStore;
  fetchImpl?: typeof fetch;
  bridge?: DesktopBridge | null;
  clientIds?: Record<OAuthProviderId, string>;
  googleDesktop?: GoogleDesktopClient;
  now?: () => number;
}

export function connectorFor(connection: CloudConnection, deps: CloudStorageDeps): CloudConnector {
  const fetchImpl = deps.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  let current = connection;
  const ctx: ConnectorContext = {
    fetchImpl,
    async accessToken() {
      if (current.provider === "s3" || current.provider === "webdav") return "";
      const { accessToken, updated } = await ensureAccessToken(current as OAuthConnection, {
        bridge: deps.bridge,
        clientIds: deps.clientIds,
        googleDesktop: deps.googleDesktop,
        fetchImpl,
        now: deps.now?.(),
      });
      if (updated) {
        current = { ...(current as OAuthConnection), tokens: updated };
        await deps.connections.update(current.id, { tokens: updated } as Partial<CloudConnection>);
      }
      return accessToken;
    },
    async update(patch) {
      current = { ...current, ...patch } as CloudConnection;
      await deps.connections.update(current.id, patch);
    },
  };
  switch (connection.provider) {
    case "onedrive":
      return oneDriveConnector(ctx);
    case "google-drive":
      return googleDriveConnector(connection, ctx);
    case "dropbox":
      return dropboxConnector(ctx);
    case "s3":
      return s3Connector(connection, ctx);
    case "webdav":
      return webDavConnector(connection, ctx);
  }
}

/** Uploads a device file to a linked cloud and records the copy. The device copy stays. */
export async function saveInCloud(ref: MediaRefLike, blob: Blob, connection: CloudConnection, deps: CloudStorageDeps): Promise<CloudMediaLocation> {
  if (!isSha256Hex(ref.sha256)) throw new Error("The media reference has no valid SHA-256.");
  const actual = await sha256OfBlob(blob);
  if (actual !== ref.sha256) throw new HashMismatchError(ref.sha256, actual);
  const mimeType = ref.mimeType || blob.type || "application/octet-stream";
  const { remoteId, remotePath } = await connectorFor(connection, deps).upload({ blob, sha256: ref.sha256, mimeType });
  const location: CloudMediaLocation = {
    sha256: ref.sha256,
    provider: connection.provider,
    connectionId: connection.id,
    remoteId,
    remotePath,
    sizeBytes: blob.size,
    mimeType,
    savedAt: new Date(deps.now?.() ?? Date.now()).toISOString(),
  };
  deps.locations.add(location);
  return location;
}

/** Downloads a cloud copy and refuses it unless its SHA-256 matches the reference. */
export async function openFromCloud(location: CloudMediaLocation, deps: CloudStorageDeps): Promise<Blob> {
  const connection = (await deps.connections.list()).find((c) => c.id === location.connectionId);
  if (!connection) throw new Error("That cloud is no longer linked on this device. Link it again to open the copy.");
  const blob = await connectorFor(connection, deps).download(location);
  const actual = await sha256OfBlob(blob);
  if (actual !== location.sha256) throw new HashMismatchError(location.sha256, actual);
  return blob.type ? blob : new Blob([blob], { type: location.mimeType });
}

/** Deletes the cloud copy and forgets it. The device copy is untouched. */
export async function removeFromCloud(location: CloudMediaLocation, deps: CloudStorageDeps): Promise<void> {
  const connection = (await deps.connections.list()).find((c) => c.id === location.connectionId);
  if (connection) await connectorFor(connection, deps).remove(location);
  deps.locations.remove(location.sha256, location.connectionId);
}

/** Unlinks a cloud on this device. Files already saved there stay in the user's cloud. */
export async function disconnect(connectionId: string, deps: CloudStorageDeps): Promise<CloudConnection[]> {
  deps.locations.forgetConnection(connectionId);
  return deps.connections.remove(connectionId);
}
