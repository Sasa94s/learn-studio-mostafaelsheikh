"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { MediaBox, mediaBoxIsBig } from "@/components/workspace/MediaBox";
import { pointerIsTracked } from "@/components/workspace/ResizeHandles";
import { WindowFrame } from "@/components/workspace/WindowFrame";
import { getMediaStore } from "@/lib/media/localStore";
import { cursorAt, type CursorTrack } from "@/lib/recording/cursorTrack";
import { layoutPreset, mirrorRect, type LayoutPresetId, type StageRect } from "@/lib/recording/layouts";
import { EMPTY_EDIT, lengthOf, toKept, type RedoGroup, type TakeEdit } from "@/lib/recording/redo";
import { loadSound, phrasesOf, waveform, type TakeRange, type TakeSound } from "@/lib/recording/sound";
import { loadCursorTrack, takeKept, type RecordedTake } from "@/lib/recording/take";
import { recordingController } from "./recordingController";
import { formatDuration } from "./useRecording";

const box = (r: StageRect): React.CSSProperties => ({ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` });
const NO_PHRASES: TakeRange[] = [];
/** Pauses are shortened to this, about a breath. */
const SHORT_PAUSE_MS = 700;

/**
 * Plays a take from this device with the chosen layout, the way it will be used: what was said
 * again plays once, and cut silence is skipped. Below it, the take's sound with everything left out shaded, and
 * the choices: which try of each line to use, and the silence. The files are never changed.
 */
export function TakePreview({
  take,
  layout,
  mirror,
  onClose,
  footer,
}: {
  take: RecordedTake;
  layout: LayoutPresetId;
  mirror: boolean;
  onClose: () => void;
  /** Gets the take with the choices made here and the parts that are used. */
  footer?: (take: RecordedTake, kept: TakeRange[]) => React.ReactNode;
}) {
  const [urls, setUrls] = useState<Partial<Record<string, string>>>({});
  const [cursor, setCursor] = useState<CursorTrack | null>(null);
  const [sound, setSound] = useState<TakeSound | null>(null);
  const [missing, setMissing] = useState(false);
  const [timeMs, setTimeMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [edit, setEdit] = useState<TakeEdit>(take.edit ?? EMPTY_EDIT);
  const refs = useRef<Record<string, HTMLMediaElement | null>>({});
  /** Playing one try alone: stop at its end and skip nothing. */
  const only = useRef<TakeRange | null>(null);

  const phrases = useMemo(() => (sound ? phrasesOf(sound.db, { stepMs: sound.stepMs }) : NO_PHRASES), [sound]);
  const edited = useMemo(() => ({ ...take, edit }), [take, edit]);
  const kept = useMemo(() => takeKept(edited, phrases), [edited, phrases]);
  const usedMs = lengthOf(kept);

  const change = (next: TakeEdit) => {
    setEdit(next);
    recordingController.editTake(take.id, next);
  };

  useEffect(() => {
    const store = getMediaStore();
    const made: string[] = [];
    let cancelled = false;
    void (async () => {
      const next: Record<string, string> = {};
      for (const m of take.media) {
        const got = await store.getMedia(m.ref.mediaId);
        if (cancelled) return;
        if (!got) {
          setMissing(true);
          continue;
        }
        const url = URL.createObjectURL(got.blob);
        made.push(url);
        next[m.kind] = url;
      }
      const track = take.cursor ? await loadCursorTrack(store, take.cursor) : null;
      const levels = take.sound ? await loadSound(store, take.sound) : null;
      if (cancelled) return;
      setUrls(next);
      setCursor(track);
      setSound(levels);
    })();
    return () => {
      cancelled = true;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [take.media, take.cursor, take.sound]);

  // The screen (else the camera, else the mic) is the clock; the others follow it.
  const lead = urls.screen ? "screen" : urls.camera ? "camera" : urls.mic ? "mic" : "system-audio";
  const seek = (ms: number) => {
    for (const el of Object.values(refs.current)) if (el) el.currentTime = ms / 1000;
    setTimeMs(ms);
  };
  const toggle = () => {
    const el = refs.current[lead];
    if (!el) return;
    if (!el.paused) return el.pause();
    only.current = null;
    if (kept.length && timeMs >= kept[kept.length - 1].endMs - 50) seek(kept[0].startMs);
    void el.play().catch(() => {});
  };
  const playOnly = (r: TakeRange) => {
    only.current = r;
    seek(r.startMs);
    void refs.current[lead]?.play().catch(() => {});
  };

  const loop = useRef({ lead, kept });
  loop.current = { lead, kept };
  useEffect(() => {
    let raf = 0;
    let was = -1;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const { lead: l, kept: parts } = loop.current;
      const el = refs.current[l];
      if (!el) return;
      const now = el.currentTime * 1000;
      if (!el.paused && !el.seeking) {
        if (only.current) {
          if (now >= only.current.endMs) {
            el.pause();
            only.current = null;
          }
        } else if (!parts.some((r) => now >= r.startMs - 5 && now < r.endMs)) {
          const next = parts.find((r) => r.startMs > now);
          if (!next) el.pause();
          else for (const e of Object.values(refs.current)) if (e) e.currentTime = next.startMs / 1000;
        }
      }
      for (const [k, e] of Object.entries(refs.current)) {
        if (!e || k === l) continue;
        if (!e.seeking && Math.abs(e.currentTime - el.currentTime) > 0.12) e.currentTime = el.currentTime;
        if (el.paused !== e.paused) void (el.paused ? e.pause() : e.play().catch(() => {}));
      }
      setPlaying(!el.paused);
      if (now !== was) setTimeMs(now);
      was = now;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Minimized, the studio behind is in use: the take waits, and the keys are the studio's.
  const [minimized, setMinimized] = useState(false);
  const keys = useRef({ onClose, toggle, minimized });
  keys.current = { onClose, toggle, minimized };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (keys.current.minimized || (e.key === "Escape" && (mediaBoxIsBig() || pointerIsTracked()))) return;
      if (e.key === "Escape") return keys.current.onClose();
      const tag = (e.target as HTMLElement | null)?.tagName ?? "";
      if (e.code !== "Space" || ["INPUT", "SELECT", "TEXTAREA", "BUTTON"].includes(tag)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) keys.current.toggle();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const soundOnly = !take.media.some((m) => m.kind === "screen" || m.kind === "camera");
  const p = layoutPreset(layout);
  const screenRect = mirror ? mirrorRect(p.screen) : p.screen;
  const cameraRect = mirror ? mirrorRect(p.camera) : p.camera;
  const dot = cursor && screenRect ? cursorAt(cursor, timeMs) : null;
  const pick = (g: RedoGroup, use: number) => change({ ...edit, redos: edit.redos.map((x) => (x.id === g.id ? { ...x, use } : x)) });
  const choice = (on: boolean) => `rounded border px-1.5 py-0.5 ${on ? "border-accent font-semibold text-accent" : "border-edge text-ink hover:border-accent"}`;
  const refTo = (kind: string) => (el: HTMLMediaElement | null) => {
    refs.current[kind] = el;
  };

  return (
    <WindowFrame
      id="take-review"
      name="the review"
      label={`Review of ${take.name}`}
      onClose={onClose}
      closeLabel="Close the review"
      closeTitle="The take stays under Takes on this device (Esc)"
      onMode={(mode) => {
        setMinimized(mode === "min");
        if (mode === "min") refs.current[loop.current.lead]?.pause();
      }}
      title={
        <input
          aria-label="Name of the take"
          title="Rename the take"
          defaultValue={take.name}
          onBlur={(e) => recordingController.renameTake(take.id, e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="w-72 max-w-full rounded border border-transparent bg-transparent px-1 py-0.5 font-semibold text-ink hover:border-edge focus:border-accent"
        />
      }
    >
      <div className={soundOnly ? "hidden" : "mx-auto w-full max-w-[min(100%,calc(var(--frame-h)*0.55*16/9))]"}>
        <MediaBox name="the take" id="take-video">
          <div className="absolute inset-0" onClick={toggle}>
            {urls.screen && (
              <div className={screenRect ? "absolute" : "hidden"} style={screenRect ? box(screenRect) : undefined}>
                <video ref={refTo("screen")} src={urls.screen} preload="auto" playsInline className="h-full w-full object-contain" />
                {dot && cursor && (
                  <span
                    className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-accent"
                    style={{ left: `${(dot.x / cursor.width) * 100}%`, top: `${(dot.y / cursor.height) * 100}%` }}
                    aria-hidden
                  />
                )}
              </div>
            )}
            {urls.camera && (
              <div className={cameraRect ? "absolute overflow-hidden" : "hidden"} style={cameraRect ? { ...box(cameraRect), borderRadius: `${p.cameraRadius}%` } : undefined}>
                <video ref={refTo("camera")} src={urls.camera} preload="auto" playsInline muted className="h-full w-full object-cover" />
              </div>
            )}
            {urls.mic && <audio ref={refTo("mic")} src={urls.mic} preload="auto" className="hidden" />}
            {urls["system-audio"] && <audio ref={refTo("system-audio")} src={urls["system-audio"]} preload="auto" className="hidden" />}
          </div>
        </MediaBox>
      </div>

      <div className="mt-2 flex items-center gap-2 text-xs">
        <button type="button" aria-label={playing ? "Pause" : "Play"} title="Space" onClick={toggle} className="rounded border border-edge p-1.5 text-ink hover:border-accent">
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
        <Strip sound={sound} durationMs={take.durationMs} kept={kept} marks={edit.marks.map((m) => m.atMs)} timeMs={timeMs} onSeek={(ms) => ((only.current = null), seek(ms))} />
        <span className="w-24 text-right font-mono text-ink-muted" title={usedMs < take.durationMs - 50 ? `${formatDuration(take.durationMs)} were recorded` : undefined}>
          {formatDuration(Math.min(usedMs, toKept(timeMs, kept)))} / {formatDuration(usedMs)}
        </span>
      </div>

      {edit.redos.length > 0 && (
        <div className="mt-3 text-xs text-ink">
          <div className="mb-1 font-semibold">
            Said again <span className="font-normal text-ink-muted">· the last try is used unless you pick another</span>
          </div>
          <ul className="max-h-40 divide-y divide-line overflow-y-auto rounded-lg border border-line bg-ground">
            {edit.redos.map((g, i) => {
              const openEnd = g.tries[g.tries.length - 1].endMs === null;
              return (
                <li key={g.id} className="flex flex-wrap items-center gap-2 px-2 py-1.5">
                  <button type="button" className="min-w-0 flex-1 truncate text-start hover:text-accent" dir="auto" title={g.label ?? "Show it"} onClick={() => ((only.current = null), seek(g.tries[0].startMs))}>
                    {g.label ?? `At ${formatDuration(toKept(g.tries[0].startMs, kept))}`}
                  </button>
                  <span className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label={`Try to use for ${g.label ?? `redo ${i + 1}`}`}>
                    {g.tries.map((t, n) => (
                      <span key={n} className="flex items-center">
                        <button
                          type="button"
                          aria-label={`Hear try ${n + 1}`}
                          title={`Hear try ${n + 1}`}
                          className="rounded p-1 hover:bg-raised"
                          onClick={() => playOnly({ startMs: t.startMs, endMs: t.endMs ?? Math.min(take.durationMs, t.startMs + 6000) })}
                        >
                          <Play className="h-3 w-3" />
                        </button>
                        <button type="button" role="radio" aria-checked={g.use === n} className={choice(g.use === n)} onClick={() => pick(g, n)}>
                          {openEnd && n < g.tries.length - 1 ? `Keep ${n + 1} too` : `Try ${n + 1}`}
                        </button>
                      </span>
                    ))}
                    {g.tries.length === 1 && (
                      <button type="button" role="radio" aria-checked={g.use === -1} className={choice(g.use === -1)} onClick={() => pick(g, -1)}>
                        Leave out
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {phrases.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={edit.trimEnds} onChange={(e) => change({ ...edit, trimEnds: e.target.checked })} /> Cut the silence at the start and the end
          </label>
          <label className="flex items-center gap-1.5" title="Pauses longer than a breath are shortened. Nothing you said is cut.">
            <input type="checkbox" checked={edit.maxPauseMs !== null} onChange={(e) => change({ ...edit, maxPauseMs: e.target.checked ? SHORT_PAUSE_MS : null })} /> Shorten long pauses
          </label>
          {usedMs < take.durationMs - 50 && <span className="text-ink-muted">{formatDuration(take.durationMs - usedMs)} left out. The recording itself keeps everything.</span>}
        </div>
      )}
      {missing && <p className="mt-2 text-xs text-danger">Some files of this take are not on this device any more.</p>}
      {take.warnings.length > 0 && <p className="mt-2 text-xs text-ink-muted">{take.warnings.join(" ")}</p>}
      {footer?.(edited, kept)}
    </WindowFrame>
  );
}

/** The take's sound from start to end, with what is left out dimmed. Click or drag to go there. */
function Strip({ sound, durationMs, kept, marks, timeMs, onSeek }: { sound: TakeSound | null; durationMs: number; kept: TakeRange[]; marks: number[]; timeMs: number; onSeek: (ms: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const seen = new ResizeObserver(() => setWidth(el.clientWidth));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g || width === 0) return;
    const scale = window.devicePixelRatio || 1;
    const h = el.clientHeight;
    el.width = width * scale;
    el.height = h * scale;
    g.scale(scale, scale);
    const css = getComputedStyle(el);
    const used = css.getPropertyValue("--ok");
    const out = css.getPropertyValue("--danger");
    const bars = Math.floor(width / 3);
    const levels = sound ? waveform(sound, durationMs, bars) : Array<number>(bars).fill(0.05);
    levels.forEach((v, i) => {
      const at = ((i + 0.5) / bars) * durationMs;
      const isKept = kept.some((r) => at >= r.startMs && at < r.endMs);
      g.globalAlpha = isKept ? 1 : 0.35;
      g.fillStyle = isKept ? used : out;
      const tall = Math.max(2, v * (h - 6));
      g.fillRect(i * 3, (h - tall) / 2, 2, tall);
    });
  }, [sound, durationMs, kept, width]);
  const at = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    onSeek(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * durationMs);
  };
  return (
    <div
      className="relative h-12 min-w-0 flex-1 cursor-pointer rounded border border-line bg-ground"
      dir="ltr"
      role="slider"
      tabIndex={0}
      aria-label="Position"
      aria-valuemin={0}
      aria-valuemax={Math.round(durationMs / 1000)}
      aria-valuenow={Math.round(timeMs / 1000)}
      aria-valuetext={formatDuration(timeMs)}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        at(e);
      }}
      onPointerMove={(e) => e.buttons === 1 && at(e)}
      onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? 1000 : e.key === "ArrowLeft" ? -1000 : 0;
        if (!step) return;
        e.preventDefault();
        onSeek(Math.min(durationMs, Math.max(0, timeMs + step)));
      }}
    >
      <canvas ref={canvas} className="h-full w-full" aria-hidden />
      {marks.map((m, i) => (
        <span key={i} className="absolute inset-y-0 w-px bg-accent" style={{ left: `${(m / durationMs) * 100}%` }} title={`Mark ${i + 1}`} aria-hidden />
      ))}
      <span className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${Math.min(100, (timeMs / durationMs) * 100)}%` }} aria-hidden />
    </div>
  );
}
