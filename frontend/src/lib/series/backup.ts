/**
 * Series backup to the user's own linked cloud (OneDrive, Google Drive, Dropbox, S3 or WebDAV, as
 * in Save in cloud). Off until the user turns it on: no file appears in anyone's cloud by itself.
 * Only the series text is sent (names, parts, captions, hashtags); videos stay on the device.
 *
 * The file has a fixed name for the account (from its scope), so any device signed in to the same
 * account that has the same cloud linked finds it and restores it. See docs/Series.md, "Backup to
 * your cloud". Each connector keeps the file in the studio's own folder; the connector's optional
 * putNamed and getNamed do that, and a connector without them cannot back up.
 */
import type { CloudConnector } from "@/lib/cloud/connector";
import { sha256OfBlob } from "@/lib/cloud/crypto";
import type { CloudProviderId } from "@/types/cloud";
import type { Series } from "@/types/series";
import { MAX_SERIES, parseSeriesList, serializeSeriesList } from "./series";

export const BACKUP_MIME = "application/json";
export const backupKey = (scope: string) => `learn-studio.series-backup.v1.${scope}`;
export const backupOnKey = (scope: string) => `learn-studio.series-backup-on.v1.${scope}`;

/** What this device knows of its last backup: where it went and when. Not needed to restore. */
export interface SeriesBackupRecord {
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

/** The file's name in the cloud: the same for every device of one account, and not readable from the account. */
export async function backupFileName(scope: string): Promise<string> {
  const hash = await sha256OfBlob(new Blob([`learn-studio-series-backup:${scope}`]));
  return `series-${hash}.json`;
}

/** Saves the series as one file under the account's name, replacing the last backup. */
export async function backupWith(
  connector: CloudConnector,
  target: { connectionId: string; provider: CloudProviderId },
  name: string,
  list: Series[],
  now = Date.now()
): Promise<SeriesBackupRecord> {
  if (!connector.putNamed) throw new Error("This cloud cannot keep a named backup yet.");
  const blob = new Blob([serializeSeriesList(list)], { type: BACKUP_MIME });
  const { remoteId, remotePath } = await connector.putNamed(name, blob, BACKUP_MIME);
  return { connectionId: target.connectionId, provider: target.provider, remoteId, remotePath, sizeBytes: blob.size, savedAt: new Date(now).toISOString() };
}

/**
 * Reads the account's backup from the cloud and merges it into what is on this device. A file that
 * is not a series backup is refused; nothing is changed then.
 */
export async function restoreWith(connector: CloudConnector, name: string, local: Series[]): Promise<Series[]> {
  if (!connector.getNamed) throw new Error("This cloud cannot keep a named backup yet.");
  const blob = await connector.getNamed(name);
  if (!blob) throw new Error("There is no backup in this cloud yet.");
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
    return v && typeof v.remoteId === "string" ? v : null;
  } catch {
    return null;
  }
}

export function saveBackupRecord(scope: string, record: SeriesBackupRecord | null): void {
  if (typeof localStorage === "undefined") return;
  if (record) localStorage.setItem(backupKey(scope), JSON.stringify(record));
  else localStorage.removeItem(backupKey(scope));
}
