/**
 * Series backup to the user's own linked cloud (OneDrive, Google Drive, Dropbox, S3 or WebDAV, as
 * in Save in cloud). Off until the user turns it on: no file appears in anyone's cloud by itself.
 * Only the series text is sent (names, parts, captions, hashtags); videos stay on the device.
 *
 * The connectors name a file by its SHA-256, so the device keeps the record of its last backup
 * (where it is). Another device cannot find that file yet: restoring works on the device that
 * made the backup. See docs/Series.md, "Backup to your cloud".
 */
import type { CloudConnector } from "@/lib/cloud/connector";
import { sha256OfBlob } from "@/lib/cloud/crypto";
import type { CloudMediaLocation, CloudProviderId } from "@/types/cloud";
import type { Series } from "@/types/series";
import { MAX_SERIES, parseSeriesList, serializeSeriesList } from "./series";

export const BACKUP_MIME = "application/json";
export const backupKey = (scope: string) => `learn-studio.series-backup.v1.${scope}`;
export const backupOnKey = (scope: string) => `learn-studio.series-backup-on.v1.${scope}`;

/** Where the last backup is: the connection it went to and the file's name there. */
export interface SeriesBackupRecord {
  sha256: string;
  connectionId: string;
  provider: CloudProviderId;
  remoteId: string;
  remotePath: string;
  sizeBytes: number;
  savedAt: string;
}

/** Off unless the user turned it on for this user. */
export function backupIsOn(scope: string, storage: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): boolean {
  return storage?.getItem(backupOnKey(scope)) === "on";
}

/** Uploads the series as one file, and gives back the record of where it went. */
export async function backupWith(
  connector: CloudConnector,
  target: { connectionId: string; provider: CloudProviderId },
  list: Series[],
  now = Date.now()
): Promise<SeriesBackupRecord> {
  const blob = new Blob([serializeSeriesList(list)], { type: BACKUP_MIME });
  const sha256 = await sha256OfBlob(blob);
  const { remoteId, remotePath } = await connector.upload({ blob, sha256, mimeType: BACKUP_MIME });
  return { sha256, connectionId: target.connectionId, provider: target.provider, remoteId, remotePath, sizeBytes: blob.size, savedAt: new Date(now).toISOString() };
}

/**
 * Downloads the backup and merges it into what is on this device. The file is refused unless its
 * SHA-256 matches the record. For a series on both sides, the one edited last wins.
 */
export async function restoreWith(connector: CloudConnector, record: SeriesBackupRecord, local: Series[]): Promise<Series[]> {
  const location: CloudMediaLocation = { ...record, mimeType: BACKUP_MIME };
  const blob = await connector.download(location);
  const actual = await sha256OfBlob(blob);
  if (actual !== record.sha256) throw new Error("The backup in the cloud does not match the record on this device, so it was not used.");
  const text = await blob.text();
  const remote = parseSeriesList(text);
  if (!remote.length && !text.includes('"series":[]')) throw new Error("The file in the cloud is not a series backup.");
  return mergeSeries(local, remote);
}

/** Series by id: the version edited last wins; the order is this device's, then the new ones from the backup. */
export function mergeSeries(local: Series[], remote: Series[]): Series[] {
  const byId = new Map(local.map((s) => [s.id, s]));
  for (const r of remote) {
    const mine = byId.get(r.id);
    if (!mine || r.updatedAt > mine.updatedAt) byId.set(r.id, r);
  }
  const order = [...local.map((s) => s.id), ...remote.map((s) => s.id).filter((id) => !local.some((s) => s.id === id))];
  return order.map((id) => byId.get(id)!).slice(0, MAX_SERIES);
}

export function loadBackupRecord(scope: string): SeriesBackupRecord | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const v = JSON.parse(localStorage.getItem(backupKey(scope)) ?? "null") as SeriesBackupRecord | null;
    return v && typeof v.sha256 === "string" && typeof v.remoteId === "string" ? v : null;
  } catch {
    return null;
  }
}

export function saveBackupRecord(scope: string, record: SeriesBackupRecord | null): void {
  if (typeof localStorage === "undefined") return;
  if (record) localStorage.setItem(backupKey(scope), JSON.stringify(record));
  else localStorage.removeItem(backupKey(scope));
}
