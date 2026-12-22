"use client";

import React from "react";
import { Box, Circle, Plus, Download, FileVideo, Pause, Play, Square, Trash2, Upload, Wand2 } from "lucide-react";
import type { AvatarProfile } from "@/types/avatar";
import type { AnimationScript, VisibleParts } from "@/types/animationScript";
import { getMediaStore } from "@/lib/media/localStore";
import { useBusyWork } from "@/components/project/busyWork";
import { recordingController } from "@/components/recording/recordingController";
import {
  VISIBLE_PARTS,
  VISIBLE_PARTS_IDS,
  VISIBLE_PARTS_LABELS,
  forVisibleParts,
  keyframeCount,
  parseAnimationScript,
  sampleScript,
  type Frame,
} from "@/lib/avatars/animationScript";
import { deleteScript, listScripts, loadScript, saveScript, type AnimationScriptEntry } from "@/lib/avatars/animationLibrary";
import { placePerformance } from "@/lib/avatars/performance";
import { clearRig, rigFor, setRig } from "@/lib/avatars/rigStore";
import type { RigPlayer } from "@/lib/avatars/rigPlayer";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { RigView } from "./usePresenterPerformance";
import { personaFor } from "@/lib/avatars/persona";
import { MOTION_CAPTURE_EVENT, takeMotionCaptureRequest } from "@/lib/avatars/captureRequest";
import type { RecordedTake } from "@/lib/recording/take";

const btn = "inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent disabled:opacity-40";
const field = "w-full rounded border border-edge bg-surface px-2 py-1 text-ink";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** A front-view figure driven by script channels. Only the parts the avatar shows are drawn. */
export function ScriptFigure({ frame, visible }: { frame: Frame; visible: VisibleParts }) {
  const parts = new Set(VISIBLE_PARTS[visible]);
  const g = (k: string, d = 0) => (Number.isFinite(frame[k]) ? frame[k] : d);
  const faceOnly = visible === "face";
  // Face-only avatars fill the box with the head.
  const scale = faceOnly ? 2 : 1;
  const headY = faceOnly ? 100 : 62;
  const lean = parts.has("torso") ? g("body.side") * 40 : 0;
  const yaw = g("head.yaw");
  const pitch = g("head.pitch");
  const roll = g("head.roll");
  const blinkL = g("face.eyeBlinkLeft");
  const blinkR = g("face.eyeBlinkRight");
  const jaw = g("face.jawOpen");
  const smile = (g("face.mouthSmileLeft") + g("face.mouthSmileRight")) / 2 - (g("face.mouthFrownLeft") + g("face.mouthFrownRight")) / 2;
  const pucker = g("face.mouthPucker");
  const brow = g("face.browInnerUp") - (g("face.browDownLeft") + g("face.browDownRight")) / 2;

  const arm = (side: "L" | "R") => {
    // The avatar faces the viewer, so its left arm is on the viewer's right.
    const dir = side === "L" ? 1 : -1;
    const sx = 100 + dir * 30;
    const sy = 118;
    const raise = g(`arm.${side}.raise`, 0.15);
    const elbow = g(`arm.${side}.elbow`, 0.2);
    // An arm reaching toward the camera looks shorter sideways in a front view.
    const across = 1 - 0.7 * Math.min(1, Math.abs(g(`arm.${side}.forward`, 0)));
    const ex = sx + dir * Math.sin(raise) * 34 * across;
    const ey = sy + Math.cos(raise) * 34;
    const fore = raise + elbow;
    const wx = ex + dir * Math.sin(fore) * 30 * across;
    const wy = ey + Math.cos(fore) * 30;
    const fist = g(`hand.${side}.fist`, 0.2);
    return (
      <g key={side}>
        <polyline points={`${sx},${sy} ${ex},${ey} ${wx},${wy}`} fill="none" stroke="currentColor" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
        {parts.has("hands") && (
          <g>
            {["thumb", "index", "middle", "ring", "pinky"].map((f, i) => {
              const curl = g(`hand.${side}.${f}.curl`, fist);
              const a = fore + dir * (i - 2) * 0.25;
              const l = 10 * (1 - 0.7 * curl);
              return <line key={f} x1={wx} y1={wy} x2={wx + dir * Math.sin(a) * l} y2={wy + Math.cos(a) * l} stroke="currentColor" strokeWidth={2} strokeLinecap="round" />;
            })}
          </g>
        )}
      </g>
    );
  };

  const leg = (side: "L" | "R") => {
    const dir = side === "L" ? 1 : -1;
    const hx = 100 + dir * 14;
    const raise = g(`leg.${side}.raise`, 0.05);
    const knee = g(`leg.${side}.knee`, 0.05);
    const kx = hx + dir * Math.sin(raise) * 30;
    const ky = 186 + Math.cos(raise) * 30;
    const ax = kx - dir * Math.sin(knee) * 10;
    const ay = ky + Math.cos(knee) * 28;
    return <polyline key={side} points={`${hx},186 ${kx},${ky} ${ax},${ay}`} fill="none" stroke="currentColor" strokeWidth={8} strokeLinecap="round" />;
  };

  return (
    <svg viewBox={visible === "full-body" ? "0 0 200 250" : "0 0 200 200"} className="h-56 w-full text-ink-muted" role="img" aria-label="Animation script figure">
      <g transform={`rotate(${lean} 100 186)`}>
        {(parts.has("torso") || visible === "face-hands") && !faceOnly && (
          <path d="M66 118 Q100 108 134 118 L128 186 L72 186 Z" className="fill-surface stroke-edge" strokeWidth={1.5} opacity={parts.has("torso") ? 1 : 0.25} />
        )}
        {parts.has("arms") && !faceOnly && (
          <>
            {arm("L")}
            {arm("R")}
          </>
        )}
        <g transform={`translate(${yaw * -18 * scale} ${pitch * 14 * scale}) rotate(${(roll * 180) / Math.PI} 100 ${headY})`}>
          <g transform={`translate(100 ${headY}) scale(${scale}) translate(-100 -62)`}>
            <ellipse cx={100} cy={62} rx={30} ry={36} className="fill-surface stroke-edge" strokeWidth={1.5} />
            <line x1={84} y1={47 - brow * 6} x2={94} y2={45 - brow * 6} stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
            <line x1={106} y1={45 - brow * 6} x2={116} y2={47 - brow * 6} stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
            {/* The avatar's left eye is on the viewer's right. */}
            <ellipse cx={89} cy={56} rx={5} ry={Math.max(0.4, 4.5 * (1 - blinkR))} fill="currentColor" />
            <ellipse cx={111} cy={56} rx={5} ry={Math.max(0.4, 4.5 * (1 - blinkL))} fill="currentColor" />
            <path d={`M${88 + pucker * 6} 78 Q100 ${78 + smile * 8} ${112 - pucker * 6} 78`} fill="none" stroke="currentColor" strokeWidth={1.5} />
            <ellipse cx={100} cy={79 + jaw * 3} rx={(12 - pucker * 6) * (0.6 + jaw * 0.4)} ry={1 + jaw * 9} fill="currentColor" opacity={jaw > 0.05 ? 0.85 : 0} />
          </g>
        </g>
        {parts.has("legs") && (
          <>
            {leg("L")}
            {leg("R")}
          </>
        )}
      </g>
    </svg>
  );
}

function describeRig(name: string, p: RigPlayer): string {
  const s = p.summary;
  return `${name}: ${s.bones} bones, ${s.blendShapes} of the 52 face shapes${s.arms ? ", arms" : ", no arm bones"}${s.fingers ? ", fingers" : ""}.`;
}

function useTakes(): RecordedTake[] {
  const snap = React.useSyncExternalStore(recordingController.subscribe, recordingController.getSnapshot, recordingController.getServerSnapshot);
  return snap.takes.filter((t) => t.media.some((m) => m.kind === "camera"));
}

interface Props {
  avatars: AvatarProfile[];
  /** Fallback when no avatar is picked: the parts to show. */
  defaultVisible?: VisibleParts;
}

/**
 * Motion capture: read a recorded camera take or a video file into an animation script, keep it
 * on this device, play it on a figure or a rigged model with only the parts an avatar shows, and
 * export or import it as a file. See docs/Motion-Capture.md.
 */
export function MotionCapturePanel({ avatars, defaultVisible = "upper-body" }: Props) {
  const takes = useTakes();
  const recorder = React.useSyncExternalStore(recordingController.subscribe, recordingController.getSnapshot, recordingController.getServerSnapshot);
  const [entries, setEntries] = React.useState<AnimationScriptEntry[]>([]);
  const [script, setScript] = React.useState<AnimationScript | null>(null);
  const [busy, setBusy] = React.useState<{ label: string; progress: number } | null>(null);
  useBusyWork(busy ? "Motion capture" : null);
  const [error, setError] = React.useState<string | null>(null);
  const [avatarId, setAvatarId] = React.useState<string>("");
  const [visibleOverride, setVisibleOverride] = React.useState<VisibleParts | null>(null);
  const [t, setT] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);
  const [rigStatus, setRigStatus] = React.useState("");
  const abort = React.useRef<AbortController | null>(null);
  const [player, setPlayer] = React.useState<RigPlayer | null>(null);
  const studio = useStudioScene();

  const avatar = avatars.find((a) => a.id === avatarId);
  const visible: VisibleParts = visibleOverride ?? (avatar ? personaFor(avatar).delivery.visibleParts : defaultVisible);
  const view = React.useMemo(() => (script ? forVisibleParts(script, visible) : null), [script, visible]);

  React.useEffect(() => setEntries(listScripts()), []);

  React.useEffect(() => {
    if (!playing || !view) return;
    const start = performance.now() - t;
    let raf = 0;
    const tick = () => {
      const now = performance.now() - start;
      if (now >= view.script.durationMs) {
        setT(view.script.durationMs);
        setPlaying(false);
        return;
      }
      setT(now);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // The start time is taken once when play begins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, view, visible]);

  // The avatar's own rigged model on this device, if it has one.
  const savedRig = avatarId ? rigFor(avatarId) : null;
  const savedRigId = savedRig?.mediaId ?? null;
  const savedRigName = savedRig?.name ?? "";
  const loadedRigId = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!savedRigId || loadedRigId.current === savedRigId) return;
    let live = true;
    setRigStatus(`Loading ${savedRigName}…`);
    void (async () => {
      try {
        const got = await getMediaStore().getMedia(savedRigId);
        if (!got) throw new Error("the file is no longer on this device");
        const { RigPlayer } = await import("@/lib/avatars/rigPlayer");
        const p = await RigPlayer.load(got.blob);
        if (!live) return p.dispose();
        loadedRigId.current = savedRigId;
        setPlayer(p);
        setRigStatus(describeRig(savedRigName, p));
      } catch (e) {
        if (live) setRigStatus(`${savedRigName} could not be played: ${(e as Error).message}.`);
      }
    })();
    return () => {
      live = false;
    };
  }, [savedRigId, savedRigName]);

  const run = async (label: string, blob: Blob, opts: Parameters<typeof import("@/lib/avatars/motionCapture").captureMotionFromVideo>[1]) => {
    setError(null);
    setBusy({ label, progress: 0 });
    abort.current = new AbortController();
    try {
      const { captureMotionFromVideo } = await import("@/lib/avatars/motionCapture");
      const made = await captureMotionFromVideo(blob, { ...opts, signal: abort.current.signal, onProgress: (p) => setBusy({ label, progress: p }) });
      await saveScript(getMediaStore(), made);
      setEntries(listScripts());
      setScript(made);
      setT(0);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    } finally {
      setBusy(null);
      abort.current = null;
    }
  };

  const fromTake = async (take: RecordedTake) => {
    const cam = take.media.find((m) => m.kind === "camera");
    if (!cam) return;
    const got = await getMediaStore().getMedia(cam.ref.mediaId);
    if (!got) return setError("This take's camera file is no longer on this device.");
    const scriptRef = (take as RecordedTake & { script?: { mediaId: string } }).script;
    let spokenText: string | undefined;
    if (scriptRef) {
      const s = await getMediaStore().getMedia(scriptRef.mediaId);
      try {
        const data = s ? JSON.parse(await s.blob.text()) : null;
        spokenText = Array.isArray(data?.lines) ? data.lines.map((l: { text: string }) => l.text).join("\n") : undefined;
      } catch {
        spokenText = undefined;
      }
    }
    await run(take.name, got.blob, {
      name: `${take.name} - motion`,
      durationMs: cam.ref.durationMs,
      source: { kind: "camera-take", takeId: take.id, mediaId: cam.ref.mediaId, sha256: cam.ref.sha256 },
      spokenText,
    });
  };

  const fromFile = async (file: File) => {
    if (file.name.endsWith(".json")) {
      try {
        const s = parseAnimationScript(JSON.parse(await file.text()));
        await saveScript(getMediaStore(), s);
        setEntries(listScripts());
        setScript(s);
        setT(0);
      } catch (e) {
        setError((e as Error).message);
      }
      return;
    }
    await run(file.name, file, { name: file.name.replace(/\.[^.]+$/, ""), source: { kind: "video-file" } });
  };

  // A take sent from the Recording panel or the script reader.
  const fromTakeRef = React.useRef(fromTake);
  fromTakeRef.current = fromTake;
  React.useEffect(() => {
    const pick = () => {
      const id = takeMotionCaptureRequest();
      const take = id ? recordingController.getSnapshot().takes.find((t) => t.id === id) : undefined;
      if (take) void fromTakeRef.current(take);
    };
    pick();
    window.addEventListener(MOTION_CAPTURE_EVENT, pick);
    return () => window.removeEventListener(MOTION_CAPTURE_EVENT, pick);
  }, []);

  const open = async (entry: AnimationScriptEntry) => {
    setError(null);
    try {
      const s = await loadScript(getMediaStore(), entry);
      if (!s) return setError("This script's file is no longer on this device.");
      setScript(s);
      setT(0);
      setPlaying(false);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const exportFile = () => {
    if (!view) return;
    const blob = new Blob([JSON.stringify(view.script)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${view.script.name.replace(/[^\p{L}\p{N} _-]+/gu, "_")}.${visible}.anim.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const loadRig = async (file: File) => {
    setRigStatus("Loading the model…");
    try {
      const { RigPlayer } = await import("@/lib/avatars/rigPlayer");
      const p = await RigPlayer.load(file);
      setPlayer(p);
      if (avatar) {
        loadedRigId.current = (await setRig(getMediaStore(), avatar.id, file)).mediaId;
        setRigStatus(`${describeRig(file.name, p)} Saved on this device as ${avatar.name}'s model, for the stage and the export.`);
      } else {
        setRigStatus(`${describeRig(file.name, p)} Pick an avatar to keep it as that avatar's model.`);
      }
    } catch (e) {
      setRigStatus(`This model could not be played: ${(e as Error).message}`);
    }
  };

  const addToTimeline = () => {
    const entry = entries.find((e) => e.id === script?.id);
    if (!entry || !studio.canEdit || !studio.scene) return;
    studio.editScene((scene) => placePerformance(scene, entry, studio.timeMs, visibleOverride ?? undefined));
    setError(null);
    setRigStatus(`Added to the timeline at ${secs(studio.timeMs)}. The presenter plays it on the stage and in the export.`);
  };

  const recording = recorder.phase !== "idle";
  const frame = view ? sampleScript(view.script, t) : {};
  return (
    <div className="space-y-3 text-xs">
      <p className="text-ink-muted">
        Record yourself, or pick a video, and the app reads your face, lips, head, hands and body into an animation script. Any
        avatar can play it, using only the parts it shows. Everything stays on this device.
      </p>

      <section className="space-y-2">
        <div className="flex flex-wrap gap-2">
          {!recording ? (
            <button
              type="button"
              className={btn}
              disabled={!!busy}
              onClick={() => void recordingController.start({ screen: false, camera: true, mic: true, systemAudio: false, cursor: false })}
            >
              <Circle className="h-3 w-3 text-danger" /> Record myself
            </button>
          ) : (
            <button type="button" className={btn} onClick={() => void recordingController.stop()}>
              <Square className="h-3 w-3" /> {recorder.phase === "countdown" ? `Starting in ${recorder.countdown}` : "Stop recording"}
            </button>
          )}
          <label className={`${btn} cursor-pointer`}>
            <Upload className="h-3 w-3" /> Video or script file
            <input
              type="file"
              accept="video/*,.json,application/json"
              className="hidden"
              disabled={!!busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void fromFile(f);
              }}
            />
          </label>
        </div>
        {recorder.error && <p className="text-danger">{recorder.error}</p>}
        {busy && (
          <div className="flex items-center gap-2">
            <span className="text-ink-muted">
              Reading {busy.label}… {pct(busy.progress)}
            </span>
            <button type="button" className={btn} onClick={() => abort.current?.abort()}>
              Stop
            </button>
          </div>
        )}
        {error && <p className="text-danger">{error}</p>}
      </section>

      {takes.length > 0 && (
        <section>
          <h5 className="mb-1 font-semibold text-ink">Camera takes on this device</h5>
          <ul className="space-y-1">
            {takes.slice(0, 8).map((take) => (
              <li key={take.id} className="flex items-center justify-between gap-2 rounded border border-line bg-ground px-2 py-1">
                <span className="truncate text-ink-body">
                  <FileVideo className="mr-1 inline h-3 w-3" />
                  {take.name} · {secs(take.durationMs)}
                </span>
                <button type="button" className={btn} disabled={!!busy} onClick={() => void fromTake(take)}>
                  <Wand2 className="h-3 w-3" /> Make animation script
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {entries.length > 0 && (
        <section>
          <h5 className="mb-1 font-semibold text-ink">Animation scripts</h5>
          <ul className="space-y-1">
            {entries.map((e) => (
              <li key={e.id} className={`flex items-center justify-between gap-2 rounded border px-2 py-1 ${script?.id === e.id ? "border-accent" : "border-line"} bg-ground`}>
                <button type="button" className="min-w-0 flex-1 truncate text-left text-ink-body" onClick={() => void open(e)}>
                  {e.name} · {secs(e.durationMs)} · face {pct(e.coverage.face)} · hands {pct(e.coverage.hands)} · body {pct(e.coverage.body)}
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${e.name}`}
                  className="rounded border border-edge px-1.5 py-1 text-danger hover:border-danger"
                  onClick={async () => {
                    await deleteScript(getMediaStore(), e);
                    setEntries(listScripts());
                    if (script?.id === e.id) setScript(null);
                  }}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {view && (
        <section className="space-y-2 rounded border border-line bg-ground p-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-ink-muted">Apply to avatar</span>
              <select value={avatarId} onChange={(e) => setAvatarId(e.target.value)} className={field}>
                <option value="">No avatar (pick the parts)</option>
                {avatars.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-ink-muted">Parts it shows</span>
              <select value={visible} onChange={(e) => setVisibleOverride(e.target.value as VisibleParts)} className={field}>
                {VISIBLE_PARTS_IDS.map((v) => (
                  <option key={v} value={v}>
                    {VISIBLE_PARTS_LABELS[v]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            <ScriptFigure frame={frame} visible={visible} />
            {player && (
              <div className="h-56 w-full rounded bg-surface">
                <RigView player={player} frame={frame} visible={visible} />
              </div>
            )}
          </div>
          {rigStatus && <p className="text-ink-muted">{rigStatus}</p>}
          <input
            type="range"
            min={0}
            max={view.script.durationMs}
            value={Math.round(t)}
            onChange={(e) => {
              setPlaying(false);
              setT(Number(e.target.value));
            }}
            aria-label="Position"
            className="w-full accent-[var(--accent)]"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={btn}
              onClick={() => {
                if (playing) {
                  setPlaying(false);
                } else {
                  if (t >= view.script.durationMs) setT(0);
                  setPlaying(true);
                }
              }}
            >
              {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />} {playing ? "Pause" : "Play"}
            </button>
            <label className={`${btn} cursor-pointer`}>
              <Box className="h-3 w-3" /> Rigged model (.glb)
              <input
                type="file"
                accept=".glb,model/gltf-binary"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void loadRig(f);
                }}
              />
            </label>
            {savedRig && avatar && (
              <button
                type="button"
                className={btn}
                onClick={() => {
                  clearRig(avatar.id);
                  loadedRigId.current = null;
                  setPlayer(null);
                  setRigStatus(`${avatar.name} has no model now; the stage moves its picture instead.`);
                }}
              >
                Remove model
              </button>
            )}
            <button
              type="button"
              className={btn}
              disabled={!studio.canEdit || !studio.scene || !entries.some((e) => e.id === script?.id)}
              title={studio.canEdit && studio.scene ? "Put the script on the timeline at the playhead" : "Pick a lesson and scene you can edit first"}
              onClick={addToTimeline}
            >
              <Plus className="h-3 w-3" /> Add to timeline
            </button>
            <button type="button" className={btn} onClick={exportFile}>
              <Download className="h-3 w-3" /> Export script
            </button>
            <span className="text-ink-muted">
              {secs(t)} / {secs(view.script.durationMs)} · {view.kept} channels used, {view.dropped} left out · {keyframeCount(view.script)} keyframes
            </span>
          </div>
        </section>
      )}
    </div>
  );
}
