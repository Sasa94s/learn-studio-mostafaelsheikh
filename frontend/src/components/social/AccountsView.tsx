"use client";

import React, { useEffect, useState } from "react";
import type { CloudConnection } from "@/types/cloud";
import type { SocialApp, SocialProvider } from "@/types/social";
import { ConnectionStore, describeConnection, deviceSecretStore } from "@/lib/cloud/connectionStore";
import { CloudSettingsStore, effectiveClientIds } from "@/lib/cloud/settings";
import type { Social } from "./useSocial";
import { Check, PlatformMark, card, field, ghost, linkButton, primary, showTime } from "./ui";

const PROVIDERS: { id: SocialProvider; label: string; platforms: ("facebook" | "instagram" | "x" | "youtube")[]; note: string; console: string; idLabel: string; secret: "required" | "none" }[] = [
  { id: "meta", label: "Facebook and Instagram", platforms: ["facebook", "instagram"], note: "One sign-in brings your Facebook Pages and the Instagram professional accounts linked to them. Personal profiles cannot be posted to by any app.", console: "https://developers.facebook.com/apps/", idLabel: "App ID", secret: "required" },
  { id: "x", label: "X", platforms: ["x"], note: "X charges its developer account for every post and every read. Set a spending limit there.", console: "https://console.x.com/", idLabel: "Client ID (Native App)", secret: "none" },
  { id: "youtube", label: "YouTube", platforms: ["youtube"], note: "Signs in with Google and uses the channel you pick.", console: "https://console.cloud.google.com/auth/clients", idLabel: "Client ID (Desktop app)", secret: "required" },
];

function AppForm({ provider, app, social, onDone }: { provider: (typeof PROVIDERS)[number]; app: SocialApp; social: Social; onDone: () => void }) {
  const [clientId, setClientId] = useState(app.clientId);
  const [clientSecret, setClientSecret] = useState("");
  const [configId, setConfigId] = useState(app.configId);
  return (
    <form
      className="mt-3 space-y-2 border-t border-line pt-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await social.call(`app-${provider.id}`, "saveApp", provider.id, { clientId, clientSecret, configId })) onDone();
      }}
    >
      <p className="text-ink-muted">
        Register an app at <a className="underline" href={provider.console} target="_blank" rel="noreferrer">{new URL(provider.console).host}</a>
        {provider.id === "youtube" ? "." : <> with this redirect address: <code className="select-all break-all rounded bg-raised px-1">{app.redirectUri}</code></>}
      </p>
      <label className="block"><span className="text-ink-muted">{provider.idLabel}</span><input className={field} dir="ltr" autoComplete="off" value={clientId} onChange={(e) => setClientId(e.target.value)} /></label>
      {provider.secret === "required" && (
        <label className="block">
          <span className="text-ink-muted">Secret{app.hasSecret ? " (saved; leave empty to keep it)" : ""}</span>
          <input className={field} dir="ltr" type="password" autoComplete="off" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} />
        </label>
      )}
      {provider.id === "meta" && (
        <label className="block"><span className="text-ink-muted">Configuration ID (only for Facebook Login for Business)</span><input className={field} dir="ltr" autoComplete="off" value={configId} onChange={(e) => setConfigId(e.target.value)} /></label>
      )}
      <div className="flex gap-2">
        <button type="submit" className={primary}>Save</button>
        <button type="button" className={ghost} onClick={onDone}>Cancel</button>
      </div>
      <p className="text-ink-muted">Kept in the macOS keychain on this Mac.</p>
    </form>
  );
}

/** Accounts, the platforms' apps, and how scheduled posts behave. */
export function AccountsView({ social }: { social: Social }) {
  const { snapshot, call, busy } = social;
  const [form, setForm] = useState<SocialProvider | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [clouds, setClouds] = useState<{ list: CloudConnection[]; dropboxId: string }>({ list: [], dropboxId: "" });
  useEffect(() => {
    const store = deviceSecretStore();
    void Promise.all([new ConnectionStore(store).list(), new CloudSettingsStore(store).read()]).then(
      ([list, settings]) => setClouds({ list: list.filter((c) => c.provider === "s3" || c.provider === "dropbox"), dropboxId: effectiveClientIds(settings).dropbox }),
      () => undefined
    );
  }, []);
  if (!snapshot)
    return <p className={`${card} text-ink-body`}>{social.available === false ? "Accounts are connected in the Mac app: it keeps their sign-ins in the macOS keychain and posts at the times you set. On this page you can write a post and see how each platform would show it." : "Loading…"}</p>;
  const { prefs } = snapshot;
  const pictures = snapshot.accounts.some((a) => a.platform === "instagram") && !prefs.imageHost;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        {PROVIDERS.map((p) => {
          const app = snapshot.apps[p.id];
          const ready = app.builtIn || (!!app.clientId && (p.secret === "none" || app.hasSecret));
          const mine = snapshot.accounts.filter((a) => p.platforms.includes(a.platform));
          const connecting = busy.has(`connect-${p.id}`);
          return (
            <section key={p.id} className={card} aria-label={p.label}>
              <div className="flex flex-wrap items-center gap-2">
                {p.platforms.map((x) => <PlatformMark key={x} platform={x} />)}
                <h2 className="font-semibold">{p.label}</h2>
                <span className="ms-auto" />
                <button type="button" className={linkButton} aria-expanded={form === p.id} onClick={() => setForm(form === p.id ? null : p.id)}>App settings</button>
                <button type="button" className={ready ? primary : ghost} disabled={connecting} onClick={() => (ready ? void call(`connect-${p.id}`, "connect", p.id) : setForm(p.id))}>
                  {connecting ? "Finish in the browser…" : ready ? (mine.length ? "Connect again" : "Connect") : "Set up"}
                </button>
              </div>
              <p className="mt-1 text-ink-muted">{p.note}</p>
              <ul className="mt-2 space-y-1">
                {mine.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-2">
                    <PlatformMark platform={a.platform} />
                    <span dir="auto" className="font-medium">{a.name}</span>
                    <span className="text-ink-muted">since {showTime(a.connectedAt)}</span>
                    <span className="ms-auto" />
                    {leaving === a.id ? (
                      <>
                        <button type="button" className={`${linkButton} !text-danger`} onClick={() => { setLeaving(null); void call(a.id, "disconnect", a.id); }}>Yes, disconnect</button>
                        <button type="button" autoFocus className={linkButton} onClick={() => setLeaving(null)}>Keep</button>
                      </>
                    ) : (
                      <button type="button" className={linkButton} onClick={() => setLeaving(a.id)}>Disconnect</button>
                    )}
                  </li>
                ))}
              </ul>
              {form === p.id && <AppForm provider={p} app={app} social={social} onDone={() => setForm(null)} />}
            </section>
          );
        })}
      </div>

      <div className="space-y-3">
        <section className={`${card} ${pictures ? "border-danger" : ""}`}>
          <h2 className="font-semibold">Pictures for Instagram</h2>
          <p className="mt-1 text-ink-muted">Instagram takes a picture only from a web address. The app puts it in your own cloud under a private link that ends within hours, and deletes it once Instagram has it. Videos are sent directly.</p>
          <select
            aria-label="Cloud for Instagram pictures"
            className={`${field} mt-2`}
            value={prefs.imageHost?.connectionId ?? ""}
            onChange={(e) => void call("prefs", "savePrefs", { imageHost: e.target.value ? { connectionId: e.target.value, clientId: clouds.list.find((c) => c.id === e.target.value)?.provider === "dropbox" ? clouds.dropboxId : "" } : null })}
          >
            <option value="">None: Instagram gets videos only</option>
            {clouds.list.map((c) => {
              const d = describeConnection(c);
              return <option key={c.id} value={c.id}>{`${d.label} (${d.detail || d.provider})`}</option>;
            })}
          </select>
          {!clouds.list.length && <p className="mt-1 text-ink-body">Link a Dropbox or an S3 bucket in the canvas&apos;s Cloud storage panel first.</p>}
        </section>

        <section className={card}>
          <h2 className="font-semibold">Scheduled posts</h2>
          <p className="mt-1 text-ink-muted">Facebook and YouTube keep the time themselves. Instagram and X have no scheduling for apps, so this Mac posts them.</p>
          <label className="mt-2 flex flex-wrap items-center gap-2">
            If this Mac was off at the time, post by itself when it is up to
            <select className={`${field} !w-auto`} value={prefs.lateMinutes} onChange={(e) => void call("prefs", "savePrefs", { lateMinutes: Number(e.target.value) })}>
              {[...new Set([5, 15, 60, 180, 720, 1440, prefs.lateMinutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutes` : `${m / 60} hour${m === 60 ? "" : "s"}`}</option>)}
            </select>
            late, and ask me after that.
          </label>
          <div className="mt-2">
            <Check label="Keep the Mac from sleeping while a post waits (the screen may still turn off)" checked={prefs.keepAwake} onChange={(keepAwake) => void call("prefs", "savePrefs", { keepAwake })} />
            <Check label="Open Learn Studio when I log in, so a post is not missed after a restart" checked={snapshot.openAtLogin} onChange={(on) => void call("prefs", "openAtLogin", on)} />
          </div>
        </section>
      </div>
    </div>
  );
}
