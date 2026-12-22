"use client";

import React, { useEffect, useState } from "react";
import { Camera, Circle, FileText, Monitor, MousePointer2, Mic, Pause, Play, Square, Trash2, Volume2, Plus, Eye, ScanFace } from "lucide-react";
import { requestMotionCapture } from "@/lib/avatars/captureRequest";
import { getDesktopBridge, type DesktopCaptureSource } from "@/lib/desktop";
import { getMediaStore } from "@/lib/media/localStore";
import { DEFAULT_OPTIONS, SOURCE_LABELS, canRecord, canRecordSelf, optionsProblem, type RecordingOptions, type SourceKind } from "@/lib/recording/session";
import { LAYOUT_PRESETS, type LayoutPresetId } from "@/lib/recording/layouts";
import type { RecordedTake } from "@/lib/recording/take";
import { formatDuration, useRecording } from "./useRecording";
import { ScriptReader, type ReaderMode } from "./ScriptReader";
import { TakePreview } from "./TakePreview";

const OPTIONS_KEY = "learn-studio.recording-options.v1";

function loadOptions(): { options: RecordingOptions; layout: LayoutPresetId; mirror: boolean; autoPlace: boolean } {
  const base = { options: DEFAULT_OPTIONS, layout: "screen-focused" as LayoutPresetId, mirror: false, autoPlace: true };
  if (typeof window === "undefined") return base;
  try {
    const raw = JSON.parse(window.localStorage.getItem(OPTIONS_KEY) ?? "null");
    if (!raw || typeof raw !== "object") return base;
    return {
      options: { ...DEFAULT_OPTIONS, ...(raw.options ?? {}) },
      layout: LAYOUT_PRESETS.some((p) => p.id === raw.layout) ? raw.layout : base.layout,
      mirror: raw.mirror === true,
      autoPlace: raw.autoPlace !== false,
    };
  } catch {
    return base;
  }
}

const ICONS: Record<SourceKind, React.ReactNode> = {
  screen: <Monitor className="h-3.5 w-3.5" />,
  camera: <Camera className="h-3.5 w-3.5" />,
  mic: <Mic className="h-3.5 w-3.5" />,
  "system-audio": <Volume2 className="h-3.5 w-3.5" />,
};

/** The Recording panel: sources, devices, layout, the record button and this device's takes. */
export function RecordingPanel({ maxCharsPerLine }: { /** The preset's `maxCharsPerCaptionLine`, for captions made from the script. */ maxCharsPerLine: number }) {
  const rec = useRecording();
  const [settings, setSettings] = useState(loadOptions);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [desktopSources, setDesktopSources] = useState<DesktopCaptureSource[] | null>(null);
  const [desktopSystemAudio, setDesktopSystemAudio] = useState(true);
  const [chosen, setChosen] = useState<string | null>(null);
  const [preview, setPreview] = useState<RecordedTake | null>(null);
  const [reader, setReader] = useState<ReaderMode | null>(null);
  const [storeKind, setStoreKind] = useState<string>("");
  const bridge = getDesktopBridge()?.recording;
  const { options, layout, mirror, autoPlace } = settings;
  const busy = rec.phase !== "idle";

  useEffect(() => {
    window.localStorage.setItem(OPTIONS_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    setStoreKind(getMediaStore().kind);
    const list = () => navigator.mediaDevices?.enumerateDevices?.().then(setDevices).catch(() => setDevices([]));
    void list();
    navigator.mediaDevices?.addEventListener?.("devicechange", list);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", list);
  }, []);

  useEffect(() => {
    if (!bridge || !options.screen) return;
    let cancelled = false;
    void bridge.sources().then(({ sources, systemAudio }) => {
      if (cancelled) return;
      setDesktopSources(sources);
      setDesktopSystemAudio(systemAudio);
      setChosen((c) => c ?? sources.find((s) => s.kind === "screen")?.id ?? sources[0]?.id ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [bridge, options.screen]);

  // A finished take goes on the timeline at the playhead, if that is switched on. The script
  // reader shows its takes first and places them itself.
  const { lastTake, place, controller } = rec;
  useEffect(() => {
    if (!lastTake || reader) return;
    if (autoPlace) place(lastTake, { layout, mirror });
    controller.clearLastTake();
  }, [lastTake, reader, autoPlace, layout, mirror, place, controller]);

  const setOpt = (patch: Partial<RecordingOptions>) => setSettings((s) => ({ ...s, options: { ...s.options, ...patch } }));
  const problem = optionsProblem(options);
  const cameras = devices.filter((d) => d.kind === "videoinput");
  const mics = devices.filter((d) => d.kind === "audioinput");

  const start = async () => {
    if (bridge && options.screen && chosen) await bridge.choose(chosen, { systemAudio: options.systemAudio });
    await rec.controller.start(options);
  };

  const toggle = (label: string, icon: React.ReactNode, on: boolean, onChange: (v: boolean) => void, disabled = false, note?: string) => (
    <label className={`flex items-start gap-2 rounded-lg border px-2 py-1.5 ${on ? "border-accent bg-raised" : "border-line bg-ground"} ${disabled ? "opacity-40" : ""}`}>
      <input type="checkbox" className="mt-0.5" checked={on} disabled={disabled || busy} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0">
        <span className="flex items-center gap-1 font-medium text-ink">
          {icon}
          {label}
        </span>
        {note ? <span className="block text-[10px] text-ink-muted">{note}</span> : null}
      </span>
    </label>
  );

  const readerButton = (mode: ReaderMode, icon: React.ReactNode, label: string, hint: string) => (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        rec.controller.clearError();
        setReader(mode);
      }}
      className="rounded-lg border border-edge bg-ground px-2 py-1.5 text-left hover:border-accent disabled:opacity-40"
    >
      <span className="flex items-center gap-1 font-medium text-ink">
        {icon}
        {label}
      </span>
      <span className="block text-[10px] text-ink-muted">{hint}</span>
    </button>
  );
  const scriptSection = (
    <div>
      <div className="mb-1 flex items-center gap-1 font-semibold text-ink">
        <FileText className="h-3.5 w-3.5 text-accent" /> Read the script and record
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {readerButton("video", ICONS.camera, "Me on video", "Camera and microphone")}
        {readerButton("voice", ICONS.mic, "Voice only", "Microphone")}
      </div>
      {reader && (
        <ScriptReader
          mode={reader}
          cameraId={options.cameraId}
          micId={options.micId}
          onDevices={setOpt}
          devices={devices}
          maxCharsPerLine={maxCharsPerLine}
          onClose={() => setReader(null)}
        />
      )}
    </div>
  );

  if (!canRecord()) {
    return (
      <div className="space-y-3 text-xs">
        {canRecordSelf() && scriptSection}
        <p className="text-ink-muted">This browser cannot record the screen. Use the Mac app, or a current Chrome, Edge, Firefox or Safari on a computer.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3 text-xs">
      {scriptSection}
      <div className="border-t border-line pt-2 font-semibold text-ink">Screen, camera and sound</div>
      <div className="grid grid-cols-2 gap-1.5">
        {toggle("Screen", ICONS.screen, options.screen, (v) => setOpt({ screen: v, ...(v ? {} : { systemAudio: false }) }))}
        {toggle("Camera", ICONS.camera, options.camera, (v) => setOpt({ camera: v }))}
        {toggle("Microphone", ICONS.mic, options.mic, (v) => setOpt({ mic: v }))}
        {toggle(
          "System audio",
          ICONS["system-audio"],
          options.systemAudio,
          (v) => setOpt({ systemAudio: v }),
          !options.screen || (!!bridge && !desktopSystemAudio),
          bridge ? (desktopSystemAudio ? "macOS 14.2 or later" : "Needs macOS 14.2 or later") : "Tick Share audio in the browser's picker"
        )}
        <div className="col-span-2">
          {toggle(
            "Cursor track",
            <MousePointer2 className="h-3.5 w-3.5" />,
            options.cursor,
            (v) => setOpt({ cursor: v }),
            false,
            bridge
              ? "Pointer over the whole screen; clicks and keys inside the studio window. Password fields are never recorded."
              : "Pointer, clicks and keys inside the studio window. Password fields are never recorded."
          )}
        </div>
      </div>

      {options.camera && cameras.length > 1 && (
        <label className="block">
          <span className="text-ink-muted">Camera</span>
          <select className="mt-0.5 w-full rounded border border-edge bg-ground px-2 py-1 text-ink" value={options.cameraId ?? ""} disabled={busy} onChange={(e) => setOpt({ cameraId: e.target.value || undefined })}>
            <option value="">Default camera</option>
            {cameras.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId}>
                {d.label || `Camera ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
      )}
      {options.mic && mics.length > 1 && (
        <label className="block">
          <span className="text-ink-muted">Microphone</span>
          <select className="mt-0.5 w-full rounded border border-edge bg-ground px-2 py-1 text-ink" value={options.micId ?? ""} disabled={busy} onChange={(e) => setOpt({ micId: e.target.value || undefined })}>
            <option value="">Default microphone</option>
            {mics.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId}>
                {d.label || `Microphone ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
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

      <div>
        <div className="mb-1 text-ink-muted">Layout on the stage</div>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Layout of screen and camera">
          {LAYOUT_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={layout === p.id}
              title={p.hint}
              onClick={() => setSettings((s) => ({ ...s, layout: p.id }))}
              className={`rounded border px-2 py-1 ${layout === p.id ? "border-accent font-semibold text-accent" : "border-edge text-ink hover:border-accent"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <label className="mt-1.5 flex items-center gap-1.5 text-ink-muted">
          <input type="checkbox" checked={mirror} onChange={(e) => setSettings((s) => ({ ...s, mirror: e.target.checked }))} />
          Mirror for an Arabic (right-to-left) lesson
        </label>
        <label className="mt-1 flex items-center gap-1.5 text-ink-muted">
          <input type="checkbox" checked={autoPlace} onChange={(e) => setSettings((s) => ({ ...s, autoPlace: e.target.checked }))} />
          Add each take to the timeline at the playhead
        </label>
      </div>

      <div className="flex items-center gap-2">
        {rec.phase === "idle" && (
          <button
            type="button"
            onClick={start}
            disabled={!!problem}
            title={problem ?? "Start after a 3 second countdown"}
            className="flex items-center gap-1.5 rounded-full bg-danger px-3 py-1.5 font-semibold text-white disabled:opacity-40"
          >
            <Circle className="h-3.5 w-3.5 fill-current" /> Record
          </button>
        )}
        {rec.phase === "countdown" && (
          <button type="button" onClick={() => rec.controller.cancel()} className="rounded-full border border-edge px-3 py-1.5 text-ink">
            Starting in {rec.countdown}… Cancel
          </button>
        )}
        {rec.live && (
          <>
            <span className="font-mono text-sm text-danger" role="timer">
              ● {formatDuration(rec.elapsed)}
            </span>
            {rec.phase === "recording" ? (
              <button type="button" onClick={() => rec.controller.pause()} className="flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent">
                <Pause className="h-3.5 w-3.5" /> Pause
              </button>
            ) : (
              <button type="button" onClick={() => rec.controller.resume()} className="flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent">
                <Play className="h-3.5 w-3.5" /> Resume
              </button>
            )}
            <button type="button" onClick={() => void rec.controller.stop()} className="flex items-center gap-1 rounded border border-danger px-2 py-1 text-danger">
              <Square className="h-3.5 w-3.5 fill-current" /> Stop
            </button>
          </>
        )}
        {rec.phase === "saving" && <span className="text-ink-muted">Saving the take on this device…</span>}
      </div>
      {problem && rec.phase === "idle" && <p className="text-ink-muted">{problem}</p>}
      {rec.error && <p className="rounded border border-danger px-2 py-1 text-danger" role="alert">{rec.error}</p>}

      <div>
        <div className="mb-1 flex items-baseline justify-between">
          <span className="font-semibold text-ink">Takes on this device</span>
          <span className="text-[10px] text-ink-muted">{storeKind === "desktop" ? "Saved in the Mac app's folder" : storeKind === "opfs" ? "Saved in this browser" : "Not saved: this browser has no file storage"}</span>
        </div>
        {rec.takes.length === 0 ? (
          <p className="text-ink-muted">No takes yet. Each source of a take becomes its own track on the timeline.</p>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-ground">
            {rec.takes.map((t) => (
              <li key={t.id} className="flex items-center gap-2 px-2 py-1.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-ink">{t.name}</div>
                  <div className="flex items-center gap-1 text-[10px] text-ink-muted">
                    {formatDuration(t.durationMs)}
                    {t.media.map((m) => (
                      <span key={m.kind} title={SOURCE_LABELS[m.kind]}>
                        {ICONS[m.kind]}
                      </span>
                    ))}
                    {t.cursor ? <MousePointer2 className="h-3 w-3" aria-label="Cursor track" /> : null}
                  </div>
                </div>
                <button type="button" title="Preview" aria-label={`Preview ${t.name}`} onClick={() => setPreview(t)} className="rounded p-1 text-ink hover:bg-raised">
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
                  onClick={() => rec.place(t, { layout, mirror })}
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
      {preview && <TakePreview take={preview} layout={layout} mirror={mirror} onClose={() => setPreview(null)} />}
    </div>
  );
}
