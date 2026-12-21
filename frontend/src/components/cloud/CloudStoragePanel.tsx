"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Cloud, CloudUpload, Download, HardDrive, Link2, RefreshCw, Settings, Trash2, Unlink } from "lucide-react";
import type { CloudConnection, CloudMediaLocation, OAuthProviderId, S3Connection, WebDavConnection } from "@/types/cloud";
import { PROVIDERS, oauthClientIds, providerInfo } from "@/lib/cloud/providers";
import { CloudSettingsStore, defaultCloudSettings, effectiveClientIds, isValidClientId, isValidClientSecret, type CloudSettings } from "@/lib/cloud/settings";
import { CALLBACK_PATH } from "@/lib/cloud/oauth";
import { ConnectionStore, describeConnection, deviceSecretStore, isAllowedServerUrl } from "@/lib/cloud/connectionStore";
import { LocationStore, type LocationIndex } from "@/lib/cloud/mediaLocations";
import { connectOAuth, NeedsReconnectError } from "@/lib/cloud/oauth";
import { connectorFor, disconnect, openFromCloud, removeFromCloud, saveInCloud, type CloudStorageDeps } from "@/lib/cloud/cloudStorage";
import { sha256OfBlob, randomToken } from "@/lib/cloud/crypto";
import { getDesktopBridge } from "@/lib/desktop";

const btn =
  "inline-flex items-center gap-1.5 rounded border border-edge bg-raised px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent disabled:opacity-40";
const input = "w-full rounded border border-edge bg-surface px-2 py-1 text-xs text-ink";

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

function useCloudDeps(): CloudStorageDeps | null {
  const [deps, setDeps] = useState<CloudStorageDeps | null>(null);
  useEffect(() => {
    setDeps({ connections: new ConnectionStore(deviceSecretStore()), locations: new LocationStore(window.localStorage), bridge: getDesktopBridge() });
  }, []);
  return deps;
}

/** Link your own clouds and keep copies of project media there. Media stays on this device by default. */
export function CloudStoragePanel() {
  const deps = useCloudDeps();
  const [connections, setConnections] = useState<CloudConnection[]>([]);
  const [index, setIndex] = useState<LocationIndex>({});
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<"s3" | "webdav" | null>(null);
  const [target, setTarget] = useState<string>("");
  const fileInput = useRef<HTMLInputElement>(null);
  const buildIds = useMemo(() => oauthClientIds(), []);
  const [settings, setSettings] = useState<CloudSettings>(defaultCloudSettings);
  const [showSettings, setShowSettings] = useState(false);
  const clientIds = useMemo(() => effectiveClientIds(settings, buildIds), [settings, buildIds]);
  const [desktop, setDesktop] = useState(false);
  useEffect(() => setDesktop(!!getDesktopBridge()?.cloudSignIn), []);
  const settingsStore = useMemo(() => (deps ? new CloudSettingsStore(deviceSecretStore(deps.bridge)) : null), [deps]);
  // Client ids from Settings (or the build) feed sign-in and token refresh.
  const live = useMemo<CloudStorageDeps | null>(
    () => (deps ? { ...deps, clientIds, googleDesktop: settings.googleDesktop.clientId ? settings.googleDesktop : undefined } : null),
    [deps, clientIds, settings]
  );

  const reload = useCallback(async () => {
    if (!deps) return;
    if (settingsStore) setSettings(await settingsStore.read());
    const list = await deps.connections.list();
    setConnections(list);
    setIndex(deps.locations.read());
    setTarget((t) => (list.some((c) => c.id === t) ? t : list[0]?.id ?? ""));
  }, [deps, settingsStore]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const run = async (label: string, fn: () => Promise<string | void>) => {
    setBusy(label);
    setStatus(null);
    try {
      const msg = await fn();
      if (msg) setStatus(msg);
    } catch (err) {
      setStatus(err instanceof NeedsReconnectError ? err.message : err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
      await reload();
    }
  };

  const linkOAuth = (provider: OAuthProviderId) =>
    run(`link-${provider}`, async () => {
      if (!live) return;
      const tokens = await connectOAuth(provider, { bridge: live.bridge, clientIds, googleDesktop: live.googleDesktop });
      const draft: CloudConnection = {
        id: `cloud-${randomToken(9)}`,
        provider,
        label: providerInfo(provider).label,
        createdAt: new Date().toISOString(),
        tokens,
      };
      const { account } = await connectorFor(draft, live).check();
      const conn = { ...draft, account, label: account ? `${providerInfo(provider).label} (${account})` : draft.label };
      await live.connections.save(conn);
      return `Linked ${conn.label}.`;
    });

  const saveManual = (conn: S3Connection | WebDavConnection) =>
    run(`link-${conn.provider}`, async () => {
      if (!live) return;
      await connectorFor(conn, live).check();
      await live.connections.save(conn);
      setForm(null);
      return `Linked ${conn.label}.`;
    });

  const uploadFile = (file: File) =>
    run("upload", async () => {
      if (!live) return;
      const conn = connections.find((c) => c.id === target);
      if (!conn) throw new Error("Link a cloud first.");
      setStatus("Hashing…");
      const sha256 = await sha256OfBlob(file);
      const loc = await saveInCloud({ sha256, mimeType: file.type || "application/octet-stream" }, file, conn, live);
      return `Saved ${file.name} to ${conn.label} as ${loc.remotePath}.`;
    });

  const openCopy = (loc: CloudMediaLocation) =>
    run(`open-${loc.sha256}-${loc.connectionId}`, async () => {
      if (!live) return;
      const blob = await openFromCloud(loc, live);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = loc.remotePath.split("/").pop() || loc.sha256;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return "Downloaded and checked: the SHA-256 matches.";
    });

  const copies = Object.values(index).flat();
  const nameOf = (id: string) => connections.find((c) => c.id === id)?.label ?? "Unlinked cloud";

  return (
    <div className="space-y-4 text-xs text-ink-body">
      <p className="flex items-start gap-2 rounded border border-line bg-surface p-2">
        <HardDrive className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
        <span>
          Media stays on this device by default. Link your own cloud to keep copies there. Sign-ins, keys and passwords stay on
          this device{desktop ? " (in the macOS keychain)" : ""}; nothing goes through our servers.
        </span>
      </p>

      <div className="flex justify-end">
        <button type="button" className={btn} onClick={() => setShowSettings(!showSettings)} aria-expanded={showSettings}>
          <Settings className="h-3.5 w-3.5" /> {showSettings ? "Close settings" : "Settings"}
        </button>
      </div>
      {showSettings && settingsStore && (
        <ConnectorSettings
          value={settings}
          buildIds={buildIds}
          desktop={desktop}
          onSave={(next) =>
            run("settings", async () => {
              setSettings(await settingsStore.write(next));
              setShowSettings(false);
              return "Connector settings saved on this device.";
            })
          }
        />
      )}

      <section className="space-y-2">
        <h3 className="font-semibold text-ink">Linked clouds</h3>
        {connections.length === 0 && <p className="text-ink-muted">No cloud linked yet.</p>}
        {connections.map((c) => {
          const d = describeConnection(c);
          return (
            <div key={c.id} className="flex items-center justify-between gap-2 rounded border border-edge bg-raised p-2">
              <div className="min-w-0">
                <div className="truncate font-semibold text-ink">{d.label}</div>
                <div className="truncate text-ink-muted">{providerInfo(c.provider).folder}{d.detail ? ` · ${d.detail}` : ""}</div>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  className={btn}
                  title="Check the connection"
                  disabled={!!busy}
                  onClick={() => run(`check-${c.id}`, async () => (live ? (await connectorFor(c, live).check(), `${c.label} works.`) : undefined))}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  className={btn}
                  title="Unlink on this device (files stay in your cloud)"
                  disabled={!!busy}
                  onClick={() => run(`unlink-${c.id}`, async () => (live ? (await disconnect(c.id, live), `Unlinked ${c.label}. Its files stay in your cloud.`) : undefined))}
                >
                  <Unlink className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold text-ink">Link a cloud</h3>
        <div className="flex flex-wrap gap-1.5">
          {PROVIDERS.filter((p) => p.kind === "oauth" && settings.enabled[p.id]).map((p) => {
            const id = p.id as OAuthProviderId;
            // The Mac app signs in to Google Drive with a desktop client (built in or from Settings).
            const ready = !!clientIds[id] || (desktop && id === "google-drive");
            return (
              <button
                key={p.id}
                type="button"
                className={btn}
                disabled={!ready || !!busy}
                title={ready ? `Link your ${p.label}` : `Not set up yet: add the ${p.label} client id in Settings.`}
                onClick={() => linkOAuth(id)}
              >
                <Link2 className="h-3.5 w-3.5" /> {busy === `link-${p.id}` ? "Waiting for sign-in…" : p.label}
              </button>
            );
          })}
          {settings.enabled.s3 && (
            <button type="button" className={btn} disabled={!!busy} onClick={() => setForm(form === "s3" ? null : "s3")}>
              <Cloud className="h-3.5 w-3.5" /> S3-compatible
            </button>
          )}
          {settings.enabled.webdav && (
            <button type="button" className={btn} disabled={!!busy} onClick={() => setForm(form === "webdav" ? null : "webdav")}>
              <Cloud className="h-3.5 w-3.5" /> WebDAV
            </button>
          )}
          {!PROVIDERS.some((p) => settings.enabled[p.id]) && <p className="text-ink-muted">Every connector is turned off in Settings.</p>}
        </div>
        {form === "s3" && settings.enabled.s3 && <S3Form onSubmit={saveManual} busy={!!busy} />}
        {form === "webdav" && settings.enabled.webdav && <WebDavForm onSubmit={saveManual} busy={!!busy} />}
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold text-ink">Save in cloud</h3>
        <div className="flex flex-wrap items-center gap-1.5">
          <select className={`${input} w-auto`} value={target} onChange={(e) => setTarget(e.target.value)} disabled={connections.length === 0}>
            {connections.length === 0 && <option value="">Link a cloud first</option>}
            {connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <button type="button" className={btn} disabled={!target || !!busy} onClick={() => fileInput.current?.click()}>
            <CloudUpload className="h-3.5 w-3.5" /> {busy === "upload" ? "Saving…" : "Choose a file"}
          </button>
          <input
            ref={fileInput}
            type="file"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void uploadFile(f);
            }}
          />
        </div>
        {copies.length === 0 ? (
          <p className="text-ink-muted">No cloud copies on this device&apos;s list yet.</p>
        ) : (
          <ul className="space-y-1">
            {copies.map((loc) => (
              <li key={`${loc.sha256}-${loc.connectionId}`} className="flex items-center justify-between gap-2 rounded border border-line p-1.5">
                <div className="min-w-0">
                  <div className="truncate font-mono text-[11px] text-ink">{loc.sha256.slice(0, 16)}… · {formatBytes(loc.sizeBytes)}</div>
                  <div className="truncate text-ink-muted">{nameOf(loc.connectionId)} · {loc.remotePath}</div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button type="button" className={btn} title="Download and check the SHA-256" disabled={!!busy} onClick={() => openCopy(loc)}>
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    className={btn}
                    title="Delete the cloud copy (the device copy stays)"
                    disabled={!!busy}
                    onClick={() => run(`rm-${loc.sha256}`, async () => (live ? (await removeFromCloud(loc, live), "Cloud copy deleted.") : undefined))}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {status && <p className="rounded border border-line bg-surface p-2 text-ink" role="status">{status}</p>}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-0.5">
      <span className="text-[11px] text-ink-muted">{label}</span>
      {children}
    </label>
  );
}

function S3Form({ onSubmit, busy }: { onSubmit: (c: S3Connection) => void; busy: boolean }) {
  const [v, setV] = useState({ label: "", endpoint: "", region: "auto", bucket: "", prefix: "learn-studio/", accessKeyId: "", secretAccessKey: "", pathStyle: true });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const ok = isAllowedServerUrl(v.endpoint) && v.bucket && v.accessKeyId && v.secretAccessKey;
  return (
    <form
      className="space-y-1.5 rounded border border-edge p-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        onSubmit({
          id: `cloud-${randomToken(9)}`,
          provider: "s3",
          createdAt: new Date().toISOString(),
          ...v,
          label: v.label.trim() || `S3 (${v.bucket})`,
          endpoint: v.endpoint.trim().replace(/\/+$/, ""),
        });
      }}
    >
      <p className="text-ink-muted">Amazon S3, Cloudflare R2, Backblaze B2, Wasabi, MinIO… The bucket needs a CORS rule for this studio.</p>
      <Field label="Name"><input className={input} value={v.label} onChange={set("label")} placeholder="Cloudflare R2" /></Field>
      <Field label="Endpoint (https)"><input className={input} value={v.endpoint} onChange={set("endpoint")} placeholder="https://<account>.r2.cloudflarestorage.com" /></Field>
      <div className="grid grid-cols-2 gap-1.5">
        <Field label="Region"><input className={input} value={v.region} onChange={set("region")} /></Field>
        <Field label="Bucket"><input className={input} value={v.bucket} onChange={set("bucket")} /></Field>
      </div>
      <Field label="Folder prefix"><input className={input} value={v.prefix} onChange={set("prefix")} /></Field>
      <Field label="Access key id"><input className={input} value={v.accessKeyId} onChange={set("accessKeyId")} autoComplete="off" /></Field>
      <Field label="Secret access key"><input className={input} type="password" value={v.secretAccessKey} onChange={set("secretAccessKey")} autoComplete="off" /></Field>
      <label className="flex items-center gap-1.5"><input type="checkbox" checked={v.pathStyle} onChange={set("pathStyle")} /> Path-style URLs (R2, MinIO, B2)</label>
      <button type="submit" className={btn} disabled={!ok || busy}>Check and link</button>
    </form>
  );
}

function WebDavForm({ onSubmit, busy }: { onSubmit: (c: WebDavConnection) => void; busy: boolean }) {
  const [v, setV] = useState({ label: "", baseUrl: "", username: "", password: "" });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const ok = isAllowedServerUrl(v.baseUrl) && v.username;
  return (
    <form
      className="space-y-1.5 rounded border border-edge p-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        onSubmit({
          id: `cloud-${randomToken(9)}`,
          provider: "webdav",
          createdAt: new Date().toISOString(),
          ...v,
          label: v.label.trim() || `WebDAV (${new URL(v.baseUrl).host})`,
        });
      }}
    >
      <p className="text-ink-muted">Nextcloud, ownCloud, pCloud, Box, a NAS… Use an app password, not your main password.</p>
      <Field label="Name"><input className={input} value={v.label} onChange={set("label")} placeholder="Nextcloud" /></Field>
      <Field label="Folder URL (https)"><input className={input} value={v.baseUrl} onChange={set("baseUrl")} placeholder="https://cloud.example.com/remote.php/dav/files/me/" /></Field>
      <Field label="User name"><input className={input} value={v.username} onChange={set("username")} autoComplete="off" /></Field>
      <Field label="App password"><input className={input} type="password" value={v.password} onChange={set("password")} autoComplete="off" /></Field>
      <button type="submit" className={btn} disabled={!ok || busy}>Check and link</button>
    </form>
  );
}

/** Which connectors are offered, and the OAuth app (client id) behind each one. Kept on this device. */
function ConnectorSettings({
  value,
  buildIds,
  desktop,
  onSave,
}: {
  value: CloudSettings;
  buildIds: Record<OAuthProviderId, string>;
  desktop: boolean;
  onSave: (next: CloudSettings) => void;
}) {
  const [v, setV] = useState<CloudSettings>(value);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const webRedirect = origin.startsWith("http") ? `${origin}${CALLBACK_PATH}` : "";
  const bad = (["onedrive", "google-drive", "dropbox"] as OAuthProviderId[]).some((p) => v.clientIds[p] && !isValidClientId(v.clientIds[p].trim()));
  const badDesktop =
    (v.googleDesktop.clientId && !isValidClientId(v.googleDesktop.clientId.trim())) ||
    (v.googleDesktop.clientSecret && !isValidClientSecret(v.googleDesktop.clientSecret.trim()));
  return (
    <section className="space-y-2 rounded border border-edge bg-surface p-2">
      <h3 className="font-semibold text-ink">Connector settings</h3>
      <p className="text-ink-muted">
        Turn on the connectors you want, and paste the client id of the OAuth app you registered for each one (steps in the
        Cloud Storage docs). An empty id uses the build setting. Register these redirect URIs:{" "}
        {webRedirect && <code className="font-mono text-[11px]">{webRedirect}</code>}
        {webRedirect && " and "}
        <code className="font-mono text-[11px]">http://localhost:53682/cloud/callback</code> (Mac app).
      </p>
      {PROVIDERS.map((p) => (
        <div key={p.id} className="space-y-1 rounded border border-line p-1.5">
          <label className="flex items-center gap-1.5 font-semibold text-ink">
            <input type="checkbox" checked={v.enabled[p.id]} onChange={(e) => setV({ ...v, enabled: { ...v.enabled, [p.id]: e.target.checked } })} />
            {p.label}
          </label>
          {p.kind === "oauth" && v.enabled[p.id] && (
            <Field label={p.id === "dropbox" ? "App key" : p.id === "onedrive" ? "Application (client) id" : "Web client id"}>
              <input
                className={input}
                value={v.clientIds[p.id as OAuthProviderId]}
                placeholder={buildIds[p.id as OAuthProviderId] || "Not set"}
                autoComplete="off"
                onChange={(e) => setV({ ...v, clientIds: { ...v.clientIds, [p.id]: e.target.value } })}
              />
            </Field>
          )}
          {p.id === "google-drive" && desktop && v.enabled[p.id] && (
            <div className="grid grid-cols-2 gap-1.5">
              <Field label="Desktop client id (Mac app)">
                <input
                  className={input}
                  value={v.googleDesktop.clientId}
                  placeholder="Built in, if set"
                  autoComplete="off"
                  onChange={(e) => setV({ ...v, googleDesktop: { ...v.googleDesktop, clientId: e.target.value } })}
                />
              </Field>
              <Field label="Desktop client secret">
                <input
                  className={input}
                  type="password"
                  value={v.googleDesktop.clientSecret}
                  autoComplete="off"
                  onChange={(e) => setV({ ...v, googleDesktop: { ...v.googleDesktop, clientSecret: e.target.value } })}
                />
              </Field>
            </div>
          )}
        </div>
      ))}
      {(bad || badDesktop) && <p className="text-ink">A client id or secret has characters that OAuth ids never use.</p>}
      <button type="button" className={btn} disabled={!!bad || !!badDesktop} onClick={() => onSave(v)}>
        Save settings
      </button>
    </section>
  );
}
