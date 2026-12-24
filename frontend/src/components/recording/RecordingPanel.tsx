"use client";

import React, { useEffect, useState } from "react";
import { Camera, Circle, FileText, Monitor, MousePointer2, Mic, Trash2, Volume2, Plus, Eye, ScanFace, Layers } from "lucide-react";
import { requestMotionCapture } from "@/lib/avatars/captureRequest";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { getDesktopBridge, type DesktopCaptureSource } from "@/lib/desktop";
import { getMediaStore } from "@/lib/media/localStore";
import { LAYOUT_PRESETS } from "@/lib/recording/layouts";
import { captionsOf, findCaption } from "@/lib/recording/captionTakes";
import { getPartStore } from "@/lib/recording/parts";
import { lengthOf } from "@/lib/recording/redo";
import { SOURCE_LABELS, canRecord, canRecordSelf, videoBitrate, type RecordingMode, type RecordingOptions, type SourceKind } from "@/lib/recording/session";
import { takeKept, type RecordedTake } from "@/lib/recording/take";
import { ScriptReader, type ReaderMode } from "./ScriptReader";
import { SourceCheck } from "./SourceCheck";
import { TakeReview } from "./TakeReview";
import { captionNear } from "./CaptionTakes";
import { openCaptionTakes } from "./captionTakesStore";
import { hearsBefore, setHearsBefore } from "./recordingController";
import { changeRecordingSettings, optionsFor, useRecordingSettings } from "./recordingSettings";
import { formatDuration, useRecording } from "./useRecording";

const ICONS: Record<SourceKind, React.ReactNode> = {
  screen: <Monitor className="h-3.5 w-3.5" />,
  camera: <Camera className="h-3.5 w-3.5" />,
  mic: <Mic className="h-3.5 w-3.5" />,
  "system-audio": <Volume2 className="h-3.5 w-3.5" />,
};

const MODES: { id: RecordingMode; label: string; hint: string; Icon: typeof Monitor }[] = [
  { id: "screen", label: "Screen lesson", hint: "Show and explain", Icon: Monitor },
  { id: "camera", label: "Me on camera", hint: "Talk to them", Icon: Camera },
  { id: "voice", label: "Voice only", hint: "Narration", Icon: Mic },
];

/** How long there is room for on the disk, in words. */
function roomFor(bytes: number, options: RecordingOptions): string {
  const bits = (options.screen ? videoBitrate() : 0) + (options.camera ? videoBitrate() : 0) + 192_000;
  const hours = (bytes * 8) / bits / 3600;
  if (hours >= 48) return "Plenty of room on this device";
  return hours >= 1 ? `Room for about ${Math.floor(hours)} h on this device` : `Room for about ${Math.floor(hours * 60)} min on this device`;
}

/** The Recording panel: what to record, a check of the sound and picture, the record button and this device's takes. */
export function RecordingPanel({ maxCharsPerLine }: { /** The preset's `maxCharsPerCaptionLine`, for captions made from the script. */ maxCharsPerLine: number }) {
  const rec = useRecording();
  const settings = useRecordingSettings();
  const { scene, timeMs } = useStudioScene();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [desktopSources, setDesktopSources] = useState<DesktopCaptureSource[] | null>(null);
  const [sourcesRefused, setSourcesRefused] = useState(false);
  const [desktopSystemAudio, setDesktopSystemAudio] = useState(true);
  const [chosen, setChosen] = useState<string | null>(null);
  const [preview, setPreview] = useState<RecordedTake | null>(null);
  const [reader, setReader] = useState<ReaderMode | null>(null);
  const [storeKind, setStoreKind] = useState<string>("");
  const [checking, setChecking] = useState(false);
  const [hearBefore, setHearBefore] = useState(hearsBefore);
  const [free, setFree] = useState<number | null>(null);
  const bridge = getDesktopBridge()?.recording;
  const { layout, mirror, readScript, skipReview } = settings;
  const screenOk = canRecord();
  const mode: RecordingMode = settings.mode === "screen" && !screenOk ? "camera" : settings.mode;
  const options = optionsFor({ ...settings, mode });
  const busy = rec.phase !== "idle";
  const withScript = mode !== "screen" && readScript;
  const setOpt = (patch: Partial<RecordingOptions>) => changeRecordingSettings({ options: { ...settings.options, ...patch } });

  useEffect(() => {
    setStoreKind(getMediaStore().kind);
    const list = () => navigator.mediaDevices?.enumerateDevices?.().then(setDevices).catch(() => setDevices([]));
    void list();
    navigator.mediaDevices?.addEventListener?.("devicechange", list);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", list);
  }, []);

  useEffect(() => {
    if (busy) return;
    void getPartStore().free().then(setFree, () => undefined);
  }, [busy]);

  useEffect(() => {
    if (!bridge || !options.screen) return;
    let cancelled = false;
    void bridge.sources().then(
      ({ sources, systemAudio }) => {
        if (cancelled) return;
        setSourcesRefused(false);
        setDesktopSources(sources);
        setDesktopSystemAudio(systemAudio);
        setChosen((c) => c ?? sources.find((s) => s.kind === "screen")?.id ?? sources[0]?.id ?? null);
      },
      // macOS lists no screens until Screen Recording is allowed.
      () => !cancelled && setSourcesRefused(true)
    );
    return () => {
      cancelled = true;
    };
  }, [bridge, options.screen]);

  const cameras = devices.filter((d) => d.kind === "videoinput");
  const mics = devices.filter((d) => d.kind === "audioinput");

  const start = async () => {
    setChecking(false);
    rec.controller.clearError();
    if (withScript) return setReader(mode === "camera" ? "video" : "voice");
    if (bridge && options.screen && chosen) await bridge.choose(chosen, { systemAudio: options.systemAudio });
    await rec.controller.start(options);
  };

  if (!canRecordSelf()) return <p className="text-xs text-ink-muted">This browser cannot record. Use the Mac app, or a current Chrome, Edge, Firefox or Safari.</p>;

  const check = (label: React.ReactNode, on: boolean, onChange: (v: boolean) => void, note?: string, disabled = false) => (
    <label className={`flex items-start gap-2 text-ink ${disabled ? "opacity-40" : ""}`}>
      <input type="checkbox" className="mt-0.5" checked={on} disabled={disabled || busy} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0">
        <span className="flex items-center gap-1">{label}</span>
        {note && <span className="block text-[10px] text-ink-muted">{note}</span>}
      </span>
    </label>
  );

  const deviceMenu = (label: string, list: MediaDeviceInfo[], value: string | undefined, onChange: (id: string | undefined) => void) =>
    list.length > 1 && (
      <label className="block">
        <span className="text-ink-muted">{label}</span>
        <select className="mt-0.5 w-full rounded border border-edge bg-ground px-2 py-1 text-ink" value={value ?? ""} disabled={busy} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">Default {label.toLowerCase()}</option>
          {list.map((d, i) => (
            <option key={d.deviceId || i} value={d.deviceId}>
              {d.label || `${label} ${i + 1}`}
            </option>
          ))}
        </select>
      </label>
    );

  return (
    <div className="space-y-3 text-xs">
      {rec.unfinished.map((u) => (
        <div key={u.key} className="flex flex-wrap items-center gap-2 rounded-lg border border-accent bg-ground px-2 py-1.5 text-ink">
          <span className="min-w-0 flex-1">Cut off on {new Date(u.startedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span>
          <button type="button" disabled={busy} onClick={() => void rec.controller.recover(u.key)} className="rounded bg-accent px-2 py-0.5 font-semibold text-white disabled:opacity-40">
            Recover it
          </button>
          <button
            type="button"
            disabled={busy}
            aria-label="Delete the cut-off take"
            onClick={() => window.confirm("Delete this cut-off recording? It cannot be brought back.") && void rec.controller.discardUnfinished(u.key)}
            className="rounded p-1 text-danger hover:bg-raised disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}

      <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="What to record">
        {MODES.map(({ id, label, hint, Icon }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={mode === id}
            disabled={busy || (id === "screen" && !screenOk)}
            title={id === "screen" && !screenOk ? "This browser cannot record the screen. Use the Mac app or a browser on a computer." : undefined}
            onClick={() => changeRecordingSettings({ mode: id })}
            className={`flex flex-col items-center gap-0.5 rounded-lg border px-1 py-2 text-center disabled:opacity-40 ${mode === id ? "border-accent bg-raised" : "border-line bg-ground hover:border-accent"}`}
          >
            <Icon className={`h-5 w-5 ${mode === id ? "text-accent" : "text-ink-muted"}`} />
            <span className="font-semibold text-ink">{label}</span>
            <span className="text-[10px] text-ink-muted">{hint}</span>
          </button>
        ))}
      </div>

      {mode === "screen" ? (
        <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
          {check(<>{ICONS.camera} My camera too</>, options.camera, (v) => setOpt({ camera: v }))}
          {check(<>{ICONS.mic} Microphone</>, options.mic, (v) => setOpt({ mic: v }))}
          {check(
            <>{ICONS["system-audio"]} System audio</>,
            options.systemAudio,
            (v) => setOpt({ systemAudio: v }),
            bridge ? (desktopSystemAudio ? undefined : "Needs macOS 14.2 or later") : "Tick Share audio in the browser's picker",
            !!bridge && !desktopSystemAudio
          )}
        </div>
      ) : (
        check(<><FileText className="h-3.5 w-3.5 text-accent" /> Read the script while I record</>, readScript, (v) => changeRecordingSettings({ readScript: v }), "The script moves on the screen beside the camera")
      )}

      {bridge && options.screen && sourcesRefused && (
        <p className="rounded border border-danger px-2 py-1 text-danger" role="alert">
          The screens could not be listed. Allow Learn Studio in System Settings &gt; Privacy &amp; Security &gt; Screen Recording, then open it again.
        </p>
      )}
      {bridge && options.screen && desktopSources && (
        <div>
          <div className="mb-1 text-ink-muted">What to record</div>
          <div className="grid max-h-48 grid-cols-3 gap-1.5 overflow-y-auto" role="radiogroup" aria-label="Screen or window to record">
            {desktopSources.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={chosen === s.id}
                disabled={busy}
                onClick={() => setChosen(s.id)}
                className={`overflow-hidden rounded border text-left ${chosen === s.id ? "border-accent" : "border-line"}`}
                title={s.name}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from the Mac app */}
                {s.thumbnail ? <img src={s.thumbnail} alt="" className="aspect-video w-full bg-ground object-contain" /> : <div className="aspect-video bg-ground" />}
                <div className="truncate px-1 py-0.5 text-[10px] text-ink">{s.name}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {mode === "screen" && options.camera && (
        <label className="flex items-center gap-2 text-ink-muted">
          Layout
          <select className="flex-1 rounded border border-edge bg-ground px-2 py-1 text-ink" value={layout} onChange={(e) => changeRecordingSettings({ layout: e.target.value as typeof layout })}>
            {LAYOUT_PRESETS.map((p) => (
              <option key={p.id} value={p.id} title={p.hint}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      )}

      {options.camera && deviceMenu("Camera", cameras, options.cameraId, (id) => setOpt({ cameraId: id }))}
      {options.mic && deviceMenu("Microphone", mics, options.micId, (id) => setOpt({ micId: id }))}

      {/* The reader shows the camera and the level itself. */}
      {!withScript && (options.camera || options.mic) && (
        <>
          {checking && !busy && <SourceCheck options={options} />}
          <button type="button" aria-expanded={checking} disabled={busy} onClick={() => setChecking((c) => !c)} className="text-accent underline-offset-2 hover:underline disabled:opacity-40">
            {checking ? "Close the check" : options.camera ? "Check my picture and sound" : "Check my sound"}
          </button>
        </>
      )}

      <div className="flex items-center gap-2">
        {rec.phase === "countdown" ? (
          <button type="button" onClick={() => rec.controller.cancel()} className="rounded-full border border-edge px-3 py-1.5 text-ink">
            Starting in {rec.countdown}… Cancel
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void start()}
            disabled={busy}
            title={withScript ? "Opens the script; recording starts when you press Record there" : "Starts after a 3 second countdown"}
            className="flex items-center gap-1.5 rounded-full bg-danger px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            <Circle className="h-3.5 w-3.5 fill-current" /> {rec.live ? "Recording…" : rec.phase === "saving" ? "Saving…" : withScript ? "Open the script" : "Record"}
          </button>
        )}
        {free !== null && !busy && <span className="text-[10px] text-ink-muted">{roomFor(free, options)}</span>}
      </div>
      {rec.error && <p className="rounded border border-danger px-2 py-1 text-danger" role="alert">{rec.error}</p>}
      <p className="text-ink-muted">
        Made a mistake? Press <b className="text-ink">Say it again</b> and carry on. The recording goes back to the start of the sentence by itself, and it is saved to this device as you talk.
      </p>

      {mode !== "screen" && (
        <button
          type="button"
          disabled={busy || captionsOf(scene).length === 0}
          title={captionsOf(scene).length ? "Record one caption several times, compare the takes, and use one or the best part of each" : "This scene has no captions yet. Make them in the Captions panel."}
          onClick={() => openCaptionTakes(captionNear(captionsOf(scene), timeMs))}
          className="flex w-full items-center justify-center gap-1.5 rounded border border-edge px-2 py-1.5 font-semibold text-ink hover:border-accent disabled:opacity-40"
        >
          <Layers className="h-3.5 w-3.5 text-accent" /> One caption at a time, several takes
        </button>
      )}

      <details className="rounded-lg border border-line px-2 py-1.5">
        <summary className="cursor-pointer text-ink">More options</summary>
        <div className="mt-2 space-y-2">
          {check(
            "Play the words before it when I say it again",
            hearBefore,
            (v) => {
              setHearsBefore(v);
              setHearBefore(v);
            },
            "Helps you carry on in the same tone. It never gets into the take."
          )}
          {check("Clean up my voice while recording", !!options.micCleanup, (v) => setOpt({ micCleanup: v }), "For a noisy room or loudspeakers. Off keeps your natural voice; noise can be removed later in Audio.")}
          {check("Add each take to the timeline without a review", skipReview, (v) => changeRecordingSettings({ skipReview: v }))}
          {mode === "screen" &&
            check(
              <><MousePointer2 className="h-3.5 w-3.5" /> Cursor track</>,
              options.cursor,
              (v) => setOpt({ cursor: v }),
              `${bridge ? "Pointer over the whole screen; clicks" : "Pointer, clicks"} and keys inside the studio window. Password fields are never recorded.`
            )}
          {mode === "screen" && options.camera && check("Mirror the layout for a right-to-left lesson", mirror, (v) => changeRecordingSettings({ mirror: v }))}
          {bridge && <p className="text-ink-muted">From any app while recording: ⌃⌥⌘P pause, ⌃⌥⌘R say it again, ⌃⌥⌘M mark, ⌃⌥⌘S stop. The same is in the menu bar.</p>}
        </div>
      </details>

      <div>
        <div className="mb-1 flex items-baseline justify-between">
          <span className="font-semibold text-ink">Takes on this device</span>
          <span className="text-[10px] text-ink-muted">{storeKind === "desktop" ? "Saved in the Mac app's folder" : storeKind === "opfs" ? "Saved in this browser" : "Not saved: this browser has no file storage"}</span>
        </div>
        {rec.takes.length === 0 ? (
          <p className="text-ink-muted">No takes yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-ground">
            {rec.takes.map((t) => (
              <li key={t.id} className="flex items-center gap-2 px-2 py-1.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-ink">{t.name}</div>
                  {t.caption && (
                    <button
                      type="button"
                      dir="auto"
                      disabled={busy || !findCaption(scene, t.caption.id)}
                      title="A take of this caption. Open its takes"
                      onClick={() => openCaptionTakes(t.caption!.id)}
                      className="block max-w-full truncate text-[10px] text-ink-muted enabled:hover:text-accent"
                    >
                      {t.caption.text}
                    </button>
                  )}
                  <div className="flex items-center gap-1 text-[10px] text-ink-muted">
                    {formatDuration(lengthOf(takeKept(t)))}
                    {t.media.map((m) => (
                      <span key={m.kind} title={SOURCE_LABELS[m.kind]}>
                        {ICONS[m.kind]}
                      </span>
                    ))}
                    {t.cursor ? <MousePointer2 className="h-3 w-3" aria-label="Cursor track" /> : null}
                  </div>
                </div>
                <button type="button" title="Watch it, and choose what stays in" aria-label={`Review ${t.name}`} onClick={() => setPreview(t)} className="rounded p-1 text-ink hover:bg-raised">
                  <Eye className="h-3.5 w-3.5" />
                </button>
                {t.media.some((m) => m.kind === "camera") && (
                  <button
                    type="button"
                    title="Make animation script (Motion capture)"
                    aria-label={`Make animation script from ${t.name}`}
                    onClick={() => requestMotionCapture(t.id)}
                    className="rounded p-1 text-ink hover:bg-raised"
                  >
                    <ScanFace className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  title={rec.canPlace ? "Add to the timeline at the playhead" : "Pick a lesson you can edit first"}
                  aria-label={`Add ${t.name} to the timeline`}
                  disabled={!rec.canPlace}
                  onClick={() => void rec.addTake(t, maxCharsPerLine)}
                  className="rounded p-1 text-ink hover:bg-raised disabled:opacity-30"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title="Delete the take's files from this device"
                  aria-label={`Delete ${t.name}`}
                  onClick={() => window.confirm(`Delete "${t.name}" from this device? Clips that use it will have no media.`) && void rec.controller.deleteTake(t.id)}
                  className="rounded p-1 text-danger hover:bg-raised"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {preview && <TakeReview take={preview} maxCharsPerLine={maxCharsPerLine} onClose={() => setPreview(null)} />}
      {reader && (
        <ScriptReader
          mode={reader}
          cameraId={options.cameraId}
          micId={options.micId}
          micCleanup={options.micCleanup}
          onDevices={setOpt}
          devices={devices}
          maxCharsPerLine={maxCharsPerLine}
          onClose={() => setReader(null)}
        />
      )}
    </div>
  );
}
