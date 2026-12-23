"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Coffee, ExternalLink, Gauge, Mic, MicOff, Monitor, Play, Radio, RotateCw, Square, Volume2 } from "lucide-react";
import { MediaBox } from "@/components/workspace/MediaBox";
import { getDesktopBridge, type DesktopCaptureSource, type DesktopLiveKeys, type LiveShape } from "@/lib/desktop";
import type { LiveSources } from "@/lib/live/engine";
import {
  LIVE_PLATFORMS,
  LIVE_QUALITIES,
  chosenPlatforms,
  defaultLiveSettings,
  livePlatform,
  liveQuality,
  mbit,
  outputProblem,
  parseLiveSettings,
  uploadNeeded,
  uploadVerdict,
  type LiveAccount,
  type LiveOutput,
  type LivePlatform,
  type LivePlatformId,
  type LivePrivacy,
  type LiveSettings,
} from "@/lib/live/platforms";
import { LAYOUT_PRESETS } from "@/lib/recording/layouts";
import { useLive } from "./LiveBar";
import { liveBridge, liveController } from "./liveController";

const SETTINGS_KEY = "learn-studio.live.v1";
const SOURCES_KEY = "learn-studio.live-sources.v1";
const DEFAULT_SOURCES: LiveSources = { camera: true, mic: true, screen: false, systemAudio: false };

const field = "w-full rounded border border-edge bg-ground px-2 py-1 text-ink";
const button = "flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent disabled:opacity-40";
const words = (err: unknown) => (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

/** Accounts connected in Publish (desktop/src/social). Older app builds have none. */
const socialBridge = () => getDesktopBridge()?.social ?? null;

function loadSources(): LiveSources {
  try {
    return { ...DEFAULT_SOURCES, ...(JSON.parse(window.localStorage.getItem(SOURCES_KEY) ?? "null") ?? {}) };
  } catch {
    return DEFAULT_SOURCES;
  }
}

/** The live picture, copied from the canvas that is sent. */
function LivePicture({ shape }: { shape: LiveShape }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let id = 0;
    let last = 0;
    const paint = (at = 0) => {
      id = requestAnimationFrame(paint);
      // Half the live's rate is enough to look at, and leaves the machine to the live itself.
      if (at - last < 60) return;
      last = at;
      const from = liveController.picture(shape);
      const to = ref.current;
      if (from && to) {
        const width = shape === "portrait" ? 270 : 640;
        const height = Math.round((width * from.height) / from.width);
        if (to.width !== width || to.height !== height) Object.assign(to, { width, height });
        to.getContext("2d")?.drawImage(from, 0, 0, width, height);
      }
    };
    paint();
    return () => cancelAnimationFrame(id);
  }, [shape]);
  return <canvas ref={ref} aria-label={shape === "portrait" ? "Upright live picture" : "Wide live picture"} className="h-full w-full object-contain" />;
}

function MicLevel() {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setLevel(liveController.level()), 100);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="h-1.5 flex-1 overflow-hidden rounded bg-raised" role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
      <div className={`h-full ${level > 0.95 ? "bg-danger" : "bg-accent"}`} style={{ width: `${level * 100}%` }} />
    </div>
  );
}

function KeyForm({ platform, saved, onSaved }: { platform: LivePlatform; saved?: { url: string }; onSaved: (keys: DesktopLiveKeys) => void }) {
  const [url, setUrl] = useState(saved?.url ?? platform.serverUrl ?? "");
  const [key, setKey] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const save = async (value: { url: string; key: string } | null) => {
    try {
      onSaved(await liveBridge()!.call("saveKey", platform.id, value));
      setKey("");
      setMessage(value ? "Saved in this Mac's keychain." : null);
    } catch (err) {
      setMessage(words(err));
    }
  };
  return (
    <form
      className="space-y-1.5"
      data-no-record
      onSubmit={(e) => {
        e.preventDefault();
        void save({ url, key });
      }}
    >
      <p className="text-ink-muted">
        {platform.keyHelp}{" "}
        {platform.keyUrl && (
          <a href={platform.keyUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-accent underline">
            Open {platform.label} <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </p>
      <label className="block">
        <span className="text-ink-muted">Server address</span>
        <input className={field} dir="ltr" value={url} placeholder="rtmps://…" spellCheck={false} onChange={(e) => setUrl(e.target.value)} />
      </label>
      <label className="block">
        <span className="text-ink-muted">Stream key{platform.keyOnce ? " (new for each live)" : ""}</span>
        <input className={field} dir="ltr" type="password" autoComplete="off" value={key} placeholder={saved ? "Saved. Paste a new one to change it." : ""} onChange={(e) => setKey(e.target.value)} />
      </label>
      <div className="flex items-center gap-1.5">
        <button type="submit" className={button} disabled={!url.trim() || (!key.trim() && !saved)}>
          Save key
        </button>
        {saved && (
          <button type="button" className={button} onClick={() => void save(null)}>
            Forget key
          </button>
        )}
        {message && <span className="text-ink-muted" role="status">{message}</span>}
      </div>
    </form>
  );
}

const STATE_LABEL = { connecting: "Connecting", live: "Live", reconnecting: "Connecting again", failed: "Stopped", ended: "Ended" } as const;

/**
 * The Live stream panel: pick the camera, screen and platforms, check the picture, go live on all
 * of them at once and watch each one's connection.
 */
export function LivePanel() {
  const live = useLive();
  const bridge = liveBridge();
  const recording = getDesktopBridge()?.recording;
  const [settings, setSettings] = useState<LiveSettings>(defaultLiveSettings);
  const [sources, setSources] = useState<LiveSources>(DEFAULT_SOURCES);
  const [loaded, setLoaded] = useState(false);
  const [keys, setKeys] = useState<DesktopLiveKeys>({});
  const [accounts, setAccounts] = useState<LiveAccount[]>([]);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [screens, setScreens] = useState<DesktopCaptureSource[]>([]);
  const [systemAudio, setSystemAudio] = useState(false);
  const [screenId, setScreenId] = useState<string | null>(null);
  const [upload, setUpload] = useState<number | "measuring" | null>(null);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setSettings(parseLiveSettings(window.localStorage.getItem(SETTINGS_KEY)));
    setSources(loadSources());
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    liveController.refresh(settings);
  }, [settings, loaded]);
  useEffect(() => {
    if (loaded) window.localStorage.setItem(SOURCES_KEY, JSON.stringify(sources));
  }, [sources, loaded]);

  const readAccounts = useCallback(() => {
    void socialBridge()
      ?.call("snapshot")
      .then((s) => setAccounts(s.accounts))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!bridge) return;
    void bridge.call("savedKeys").then(setKeys).catch((err) => setNotice(words(err)));
    readAccounts();
    return socialBridge()?.onChange(readAccounts);
  }, [bridge, readAccounts]);

  const opened = live.phase !== "idle" && live.phase !== "opening";
  useEffect(() => {
    const list = () => navigator.mediaDevices?.enumerateDevices?.().then(setDevices).catch(() => setDevices([]));
    void list();
    navigator.mediaDevices?.addEventListener?.("devicechange", list);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", list);
    // Names appear once the devices were allowed.
  }, [opened]);
  useEffect(() => {
    if (!recording || !sources.screen) return;
    let gone = false;
    void recording.sources().then((s) => {
      if (gone) return;
      setScreens(s.sources);
      setSystemAudio(s.systemAudio);
      setScreenId((id) => id ?? s.sources.find((x) => x.kind === "screen")?.id ?? null);
    }, () => undefined); // macOS lists no screens until Screen Recording is allowed.
    return () => {
      gone = true;
    };
  }, [recording, sources.screen]);

  if (!bridge) {
    return (
      <p className="text-xs text-ink-muted">
        Live streaming works in the Learn Studio Mac app: a browser cannot send video to YouTube, Facebook, Instagram or X. Open this project in the Mac app to go live.
      </p>
    );
  }

  const busy = live.phase === "live" || live.phase === "starting" || live.phase === "ending";
  const chosen = chosenPlatforms(settings);
  const quality = liveQuality(settings.quality);
  const need = uploadNeeded(chosen.length, quality);
  const verdict = typeof upload === "number" && chosen.length ? uploadVerdict(upload, chosen.length, quality) : null;
  const problems = chosen.map((p) => ({ p, problem: outputProblem(p.id, settings, accounts, keys) })).filter((x) => x.problem);
  const viaAccount = chosen.filter((p) => settings.outputs[p.id].accountId);

  const patch = (value: Partial<LiveSettings>) => {
    setAsking(false);
    setSettings((s) => ({ ...s, ...value }));
  };
  const patchOutput = (id: LivePlatformId, value: Partial<LiveOutput>) => {
    setAsking(false);
    setSettings((s) => ({ ...s, outputs: { ...s.outputs, [id]: { ...s.outputs[id], ...value } } }));
  };
  const open = async () => {
    if (sources.screen && screenId) await recording?.choose(screenId, { systemAudio: sources.systemAudio && systemAudio });
    await liveController.open({ ...sources, systemAudio: sources.systemAudio && systemAudio }, settings);
  };
  const measure = async () => {
    setUpload("measuring");
    try {
      setUpload(await bridge.call("measureUpload"));
    } catch (err) {
      setUpload(null);
      setNotice(words(err));
    }
  };
  const allowFacebookLive = async () => {
    try {
      await socialBridge()?.call("connect", "meta", { feature: "live" });
      readAccounts();
    } catch (err) {
      setNotice(words(err));
    }
  };

  const source = (key: "camera" | "mic" | "screen", label: string, icon: React.ReactNode) => (
    <label className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 ${sources[key] ? "border-accent bg-raised" : "border-line bg-ground"}`}>
      <input type="checkbox" checked={sources[key]} onChange={(e) => setSources((s) => ({ ...s, [key]: e.target.checked }))} />
      {icon} {label}
    </label>
  );
  const picker = (key: "cameraId" | "micId", kind: MediaDeviceKind, label: string) => {
    const list = devices.filter((d) => d.kind === kind);
    return list.length > 1 ? (
      <label className="block">
        <span className="text-ink-muted">{label}</span>
        <select className={field} value={sources[key] ?? ""} onChange={(e) => setSources((s) => ({ ...s, [key]: e.target.value || undefined }))}>
          <option value="">Default</option>
          {list.map((d, i) => (
            <option key={d.deviceId || i} value={d.deviceId}>
              {d.label || `${label} ${i + 1}`}
            </option>
          ))}
        </select>
      </label>
    ) : null;
  };
  const choice = (on: boolean) => `rounded border px-2 py-1 disabled:opacity-40 ${on ? "border-accent font-semibold text-accent" : "border-edge text-ink hover:border-accent"}`;

  return (
    <div className="space-y-3 text-xs">
      {!opened ? (
        <section className="space-y-1.5">
          <h3 className="font-semibold text-ink">1. Camera, sound and screen</h3>
          <div className="grid grid-cols-3 gap-1.5">
            {source("camera", "Camera", <Camera className="h-3.5 w-3.5" />)}
            {source("mic", "Microphone", <Mic className="h-3.5 w-3.5" />)}
            {source("screen", "Screen", <Monitor className="h-3.5 w-3.5" />)}
          </div>
          {sources.camera && picker("cameraId", "videoinput", "Camera")}
          {sources.mic && picker("micId", "audioinput", "Microphone")}
          {sources.screen && screens.length > 0 && (
            <label className="block">
              <span className="text-ink-muted">Screen or window to show</span>
              <select className={field} value={screenId ?? ""} onChange={(e) => setScreenId(e.target.value)}>
                {screens.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.kind === "screen" ? "Screen: " : "Window: "}
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {sources.screen && (
            <label className="flex items-center gap-1.5 text-ink-muted">
              <input type="checkbox" disabled={!systemAudio} checked={sources.systemAudio && systemAudio} onChange={(e) => setSources((s) => ({ ...s, systemAudio: e.target.checked }))} />
              <Volume2 className="h-3.5 w-3.5" /> The Mac&apos;s sound too{systemAudio ? "" : " (needs macOS 14.2)"}
            </label>
          )}
          <button type="button" className={button} disabled={live.phase === "opening"} onClick={() => void open()}>
            <Play className="h-3.5 w-3.5" /> {live.phase === "opening" ? "Opening…" : "Show the picture"}
          </button>
          <p className="text-ink-muted">Only you see it until you go live. The open project&apos;s stage is always there to show.</p>
        </section>
      ) : (
        <section className="space-y-1.5">
          <div className="flex flex-wrap items-start gap-2">
            {live.shapes.map((s) => (
              <MediaBox key={s} name={s === "portrait" ? "the upright picture" : "the wide picture"} id={`live-${s}`} aspect={s === "portrait" ? 9 / 16 : 16 / 9} width={s === "portrait" ? 140 : 240}>
                <LivePicture shape={s} />
              </MediaBox>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {live.hasMic ? (
              <>
                <button type="button" className={`${button} ${live.micMuted ? "text-danger" : ""}`} aria-pressed={live.micMuted} onClick={() => liveController.toggleMic()}>
                  {live.micMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />} {live.micMuted ? "Muted" : "Mic on"}
                </button>
                <MicLevel />
              </>
            ) : (
              <p className="flex items-center gap-1 text-ink-muted">
                <MicOff className="h-3.5 w-3.5" /> No microphone: viewers hear only the lesson and the Mac&apos;s sound.
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="What viewers see">
            <button type="button" role="radio" aria-checked={live.scene.content === "stage"} className={choice(live.scene.content === "stage")} onClick={() => liveController.setScene({ content: "stage" })}>
              Stage
            </button>
            <button type="button" role="radio" aria-checked={live.scene.content === "screen"} disabled={!live.hasScreen} className={choice(live.scene.content === "screen")} onClick={() => liveController.setScene({ content: "screen" })}>
              Screen
            </button>
            <button type="button" className={button} disabled={live.scene.content !== "stage"} onClick={() => void liveController.toggleLesson()}>
              {live.lessonPlaying ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {live.lessonPlaying ? "Stop lesson" : "Play lesson"}
            </button>
          </div>
          {live.hasCamera && (
            <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label="Layout">
              {LAYOUT_PRESETS.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={live.scene.layout === p.id} className={choice(live.scene.layout === p.id)} onClick={() => liveController.setScene({ layout: p.id })}>
                  {p.label.replace("Screen", "Content")}
                </button>
              ))}
              <label className="flex items-center gap-1 text-ink-muted">
                <input type="checkbox" checked={live.scene.mirror} onChange={(e) => liveController.setScene({ mirror: e.target.checked })} /> Swap sides
              </label>
            </div>
          )}
          <div className="flex flex-wrap gap-1">
            {(["starting", "break"] as const).map((h) => (
              <button key={h} type="button" aria-pressed={live.scene.holding === h} className={choice(live.scene.holding === h)} onClick={() => liveController.setScene({ holding: live.scene.holding === h ? null : h })}>
                <Coffee className="mr-1 inline h-3.5 w-3.5" />
                {h === "starting" ? "Starting soon" : "Break"}
              </button>
            ))}
            {live.scene.holding && <span className="self-center text-ink-muted">Sound is off for viewers.</span>}
          </div>
          {live.phase === "preview" && (
            <button type="button" className={button} onClick={() => liveController.close()}>
              Turn the camera and picture off
            </button>
          )}
        </section>
      )}

      {!busy && (
        <section className="space-y-1.5 border-t border-line pt-2">
          <h3 className="font-semibold text-ink">2. Platforms</h3>
          {LIVE_PLATFORMS.map((p) => {
            const o = settings.outputs[p.id];
            const mine = accounts.filter((a) => a.platform === p.id);
            return (
              <div key={p.id} className={`rounded-lg border px-2 py-1.5 ${o.enabled ? "border-accent bg-raised" : "border-line bg-ground"}`}>
                <label className="flex items-center gap-1.5 font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={o.enabled}
                    onChange={(e) => patchOutput(p.id, { enabled: e.target.checked, ...(e.target.checked && !o.accountId && mine.length && !keys[p.id] ? { accountId: mine[0].id } : {}) })}
                  />
                  {p.label}
                </label>
                {o.enabled && (
                  <div className="mt-1.5 space-y-1.5">
                    <p className="text-ink-muted">{p.needs}</p>
                    {p.viaAccount && (
                      <label className="block">
                        <span className="text-ink-muted">Go live with</span>
                        <select className={field} value={o.accountId ?? ""} onChange={(e) => patchOutput(p.id, { accountId: e.target.value || null })}>
                          {mine.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                          <option value="">A stream key</option>
                        </select>
                      </label>
                    )}
                    {o.accountId ? (
                      <div className="flex items-end gap-1.5">
                        <label className="block flex-1">
                          <span className="text-ink-muted">Who can watch</span>
                          <select className={field} value={o.privacy} onChange={(e) => patchOutput(p.id, { privacy: e.target.value as LivePrivacy })}>
                            {p.privacy?.map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        {p.id === "facebook" && (
                          <button type="button" className={button} title="Signs in again and asks Facebook for the live video permission" onClick={() => void allowFacebookLive()}>
                            Allow live video
                          </button>
                        )}
                      </div>
                    ) : (
                      <KeyForm key={keys[p.id]?.url ?? "new"} platform={p} saved={keys[p.id]} onSaved={setKeys} />
                    )}
                    <label className="flex items-center gap-1.5 text-ink-muted">
                      <input type="checkbox" checked={o.shape === "portrait"} onChange={(e) => patchOutput(p.id, { shape: e.target.checked ? "portrait" : "landscape" })} />
                      Upright picture (9:16)
                    </label>
                  </div>
                )}
              </div>
            );
          })}
          {viaAccount.length > 0 && (
            <div className="space-y-1.5">
              <label className="block">
                <span className="text-ink-muted">Title</span>
                <input className={field} dir="auto" maxLength={100} value={settings.title} onChange={(e) => patch({ title: e.target.value })} />
              </label>
              <label className="block">
                <span className="text-ink-muted">Description</span>
                <textarea className={field} dir="auto" rows={2} maxLength={5000} value={settings.description} onChange={(e) => patch({ description: e.target.value })} />
              </label>
              {viaAccount.some((p) => p.id === "youtube") && (
                <label className="flex items-center gap-1.5 text-ink-muted">
                  <input type="checkbox" checked={settings.madeForKids} onChange={(e) => patch({ madeForKids: e.target.checked })} /> Made for kids (YouTube asks)
                </label>
              )}
            </div>
          )}
          <label className="block">
            <span className="text-ink-muted">Quality</span>
            <select className={field} value={settings.quality} onChange={(e) => patch({ quality: e.target.value })}>
              {LIVE_QUALITIES.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label} · {mbit(q.videoBitrate)} for each platform
                </option>
              ))}
            </select>
          </label>
          {chosen.length > 0 && (
            <div className="space-y-1 rounded border border-line bg-ground px-2 py-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink">
                  Needs <strong>{mbit(need)}</strong> of upload for {chosen.length} platform{chosen.length === 1 ? "" : "s"}.
                </span>
                <button type="button" className={button} disabled={upload === "measuring"} title="Uses macOS's own test, about ten seconds" onClick={() => void measure()}>
                  <Gauge className="h-3.5 w-3.5" /> {upload === "measuring" ? "Measuring…" : "Test my upload"}
                </button>
              </div>
              {verdict && typeof upload === "number" && (
                <p className={verdict.fits === "yes" ? "text-ink-muted" : "text-danger"} role="status">
                  Your upload is {mbit(upload)}.{" "}
                  {verdict.fits === "yes" ? "That is enough." : verdict.fits === "tight" ? "That is just enough, and any dip will show." : "That is not enough."}
                  {verdict.fits !== "yes" &&
                    (verdict.best ? ` ${verdict.best.label} at ${mbit(verdict.best.videoBitrate)} fits well.` : " Pick fewer platforms, or send one stream to a relay service such as Restream.")}
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {busy && (
        <section className="space-y-1.5 border-t border-line pt-2" aria-live="polite">
          <h3 className="font-semibold text-ink">Platforms</h3>
          {live.lighter && <p className="text-danger">Your internet is slow now, so the picture is lighter. It gets better by itself.</p>}
          <ul className="divide-y divide-line rounded-lg border border-line bg-ground">
            {live.outputs.map((o) => (
              <li key={o.id} className="space-y-0.5 px-2 py-1.5">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${o.state === "live" ? "bg-ok" : o.state === "ended" ? "bg-line" : "bg-danger"}`} aria-hidden />
                  <span className="font-medium text-ink">{livePlatform(o.id as LivePlatformId).label}</span>
                  <span className="flex-1 text-ink-muted">
                    {STATE_LABEL[o.state]}
                    {o.state === "live" ? ` · ${mbit(o.kbps * 1000)}` : ""}
                    {o.dropped ? ` · ${o.dropped} pictures skipped` : ""}
                  </span>
                  {live.watch[o.id] && (
                    <a href={live.watch[o.id]} target="_blank" rel="noreferrer" className="text-accent underline">
                      Watch
                    </a>
                  )}
                  {o.state === "failed" ? (
                    <button type="button" className={button} onClick={() => liveController.again(o.id)}>
                      <RotateCw className="h-3 w-3" /> Try again
                    </button>
                  ) : o.state !== "ended" ? (
                    <button type="button" className={button} onClick={() => window.confirm(`End the live on ${livePlatform(o.id as LivePlatformId).label} only?`) && liveController.stopOne(o.id)}>
                      End here
                    </button>
                  ) : null}
                </div>
                {o.error && o.state !== "live" && <p className="text-danger">{o.error}</p>}
              </li>
            ))}
            {Object.entries(live.failures).map(([id, why]) => (
              <li key={id} className="px-2 py-1.5">
                <span className="font-medium text-ink">{livePlatform(id as LivePlatformId).label}</span> <span className="text-danger">did not start. {why}</span>
              </li>
            ))}
          </ul>
          {chosen.some((p) => !settings.outputs[p.id].accountId) && (
            <p className="text-ink-muted">Instagram and X, and Facebook with a key, show the live only after you press Go live on their own page.</p>
          )}
        </section>
      )}

      {(live.error || notice) && (
        <p className="flex items-start justify-between gap-2 rounded border border-danger px-2 py-1 text-danger" role="alert">
          {live.error ?? notice}
          <button
            type="button"
            className="underline"
            onClick={() => {
              liveController.clearError();
              setNotice(null);
            }}
          >
            Dismiss
          </button>
        </p>
      )}

      <section className="border-t border-line pt-2">
        {live.phase === "live" ? (
          <button type="button" className="flex items-center gap-1.5 rounded-full border border-danger px-3 py-1.5 font-semibold text-danger" onClick={() => window.confirm("End the live on every platform?") && void liveController.end()}>
            <Square className="h-3.5 w-3.5 fill-current" /> End the live
          </button>
        ) : live.phase === "starting" || live.phase === "ending" ? (
          <p className="text-ink-muted">{live.phase === "starting" ? "Starting on every platform…" : "Ending on every platform…"}</p>
        ) : asking ? (
          <div className="space-y-1.5 rounded border border-danger p-2" role="alertdialog" aria-label="Go live now?">
            <p className="font-semibold text-ink">Go live now on:</p>
            <ul className="list-disc ps-4 text-ink">
              {chosen.map((p) => {
                const o = settings.outputs[p.id];
                const a = accounts.find((x) => x.id === o.accountId);
                return (
                  <li key={p.id}>
                    {p.label}
                    {a ? `: ${a.name}, ${p.privacy?.find((x) => x.id === o.privacy)?.label ?? ""}` : ": with your stream key"}
                  </li>
                );
              })}
            </ul>
            <div className="flex gap-1.5">
              <button
                type="button"
                className="rounded-full bg-danger px-3 py-1.5 font-semibold text-white"
                onClick={() => {
                  setAsking(false);
                  void liveController.goLive(settings);
                }}
              >
                Go live
              </button>
              <button type="button" className={button} onClick={() => setAsking(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <button
              type="button"
              className="flex items-center gap-1.5 rounded-full bg-danger px-3 py-1.5 font-semibold text-white disabled:opacity-40"
              disabled={live.phase !== "preview" || !chosen.length || problems.length > 0}
              onClick={() => setAsking(true)}
            >
              <Radio className="h-3.5 w-3.5" /> Go live{chosen.length ? ` on ${chosen.length} platform${chosen.length === 1 ? "" : "s"}` : ""}…
            </button>
            <p className="mt-1 text-ink-muted">
              {!chosen.length ? "Pick at least one platform." : problems.length ? problems.map((x) => `${x.p.label}: ${x.problem}`).join(" ") : live.phase !== "preview" ? "Show the picture first." : "You are asked once more before anyone can see you."}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
