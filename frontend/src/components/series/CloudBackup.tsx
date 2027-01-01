"use client";

import React, { useEffect, useState } from "react";
import { ConnectionStore, deviceSecretStore } from "@/lib/cloud/connectionStore";
import { LocationStore } from "@/lib/cloud/mediaLocations";
import { connectorFor, type CloudStorageDeps } from "@/lib/cloud/cloudStorage";
import { getDesktopBridge } from "@/lib/desktop";
import type { CloudConnection } from "@/types/cloud";
import type { Series } from "@/types/series";
import { backupFileName, backupIsOn, backupOnKey, backupWith, loadBackupRecord, restoreWith, saveBackupRecord, type SeriesBackupRecord } from "@/lib/series/backup";
import { card, field, ghost, primary } from "@/components/social/ui";

interface Props {
  scope: string;
  list: Series[];
  /** Replaces this device's series with the merged list. */
  onMerged: (list: Series[]) => void;
}

/** Opt-in backup of the series text to one of the user's own linked clouds. Nothing is sent until it is switched on and used. */
export function CloudBackup({ scope, list, onMerged }: Props) {
  const [on, setOn] = useState(() => backupIsOn(scope));
  const [connections, setConnections] = useState<CloudConnection[]>([]);
  const [connectionId, setConnectionId] = useState("");
  const [record, setRecord] = useState<SeriesBackupRecord | null>(() => loadBackupRecord(scope));
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    void backupFileName(scope).then(setName);
  }, [scope]);

  useEffect(() => {
    if (!on) return;
    void new ConnectionStore(deviceSecretStore()).list().then((c) => {
      setConnections(c);
      setConnectionId((id) => id || c[0]?.id || "");
    });
  }, [on]);

  const deps = (): CloudStorageDeps => ({
    connections: new ConnectionStore(deviceSecretStore()),
    locations: new LocationStore(window.localStorage),
    bridge: getDesktopBridge(),
  });

  const connection = connections.find((c) => c.id === connectionId) ?? null;

  const toggle = (value: boolean) => {
    setOn(value);
    try {
      if (value) localStorage.setItem(backupOnKey(scope), "on");
      else localStorage.removeItem(backupOnKey(scope));
    } catch {
      setStatus("This browser would not keep the setting.");
    }
  };

  const backUp = async () => {
    if (!connection || !name) return;
    setBusy(true);
    setStatus(null);
    try {
      const next = await backupWith(connectorFor(connection, deps()), { connectionId: connection.id, provider: connection.provider }, name, list);
      saveBackupRecord(scope, next);
      setRecord(next);
      setStatus(`Backed up ${list.length} series to ${connection.provider}. Videos are not in the backup.`);
    } catch (e) {
      setStatus(`Not backed up: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  /** Any device signed in to this account with the cloud linked finds the backup by its name. */
  const restore = async () => {
    if (!connection || !name) return;
    setBusy(true);
    setStatus(null);
    try {
      const merged = await restoreWith(connectorFor(connection, deps()), name, list);
      onMerged(merged);
      setStatus(`Restored: ${merged.length} series on this device now.`);
    } catch (e) {
      setStatus(`Not restored: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`${card} space-y-2`} aria-label="Cloud backup">
      <h2 className="font-semibold">Back up to your cloud</h2>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-0.5" checked={on} onChange={(e) => toggle(e.target.checked)} />
        <span>Back up my series to one of my linked clouds and restore them on my other devices. Off until you turn it on; only series text is sent, never the videos.</span>
      </label>
      {on && (
        <div className="space-y-2">
          {connections.length === 0 ? (
            <p className="text-ink-muted">No cloud is linked yet. Link one under Cloud storage first.</p>
          ) : (
            <>
              <label className="block">
                <span className="text-ink-muted">Cloud</span>
                <select className={field} value={connectionId} onChange={(e) => setConnectionId(e.target.value)}>
                  {connections.map((c) => (
                    <option key={c.id} value={c.id}>{c.provider}</option>
                  ))}
                </select>
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={primary} disabled={busy || !connection} onClick={() => void backUp()}>Back up now</button>
                <button type="button" className={ghost} disabled={busy || !connection || !name} onClick={() => void restore()}>Restore and merge</button>
              </div>
              {record && <p className="text-ink-muted">Last backup from this device: {new Date(record.savedAt).toLocaleString()}</p>}
              <p className="text-ink-muted">To restore on another device, sign in to the same account there and link the same cloud.</p>
            </>
          )}
          {status && <p role="status" className="text-ink-body">{status}</p>}
        </div>
      )}
    </section>
  );
}
