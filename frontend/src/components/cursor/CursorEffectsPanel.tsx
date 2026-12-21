"use client";

/**
 * The Cursor effects panel: cursor look and size, smoothing and jitter, idle hiding, highlight
 * (halo, spotlight, magnify), click effects and keystroke callouts, with a live preview. Until
 * a screen recording is selected on the timeline, the preview plays a made-up demo track and
 * the settings are the defaults that new screen recordings start with (kept on this device).
 * While paused, dragging on the preview edits the cursor path at the playhead.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Trash2 } from "lucide-react";
import { DEMO_TRACK_SIZE, demoCursorTrack } from "@/lib/cursor/demo";
import { cursorDurationMs, cursorFrameAt, prepareCursor } from "@/lib/cursor/frame";
import { removePin, upsertPin } from "@/lib/cursor/path";
import { drawCursorFrame } from "@/lib/cursor/render";
import {
  CLICK_KINDS,
  CURSOR_LOOKS,
  DEFAULT_CURSOR_EFFECTS,
  EFFECT_SWATCHES,
  HIGHLIGHT_KINDS,
  KEYSTROKE_POSITIONS,
  KEY_LABEL_STYLES,
  LIMITS,
  sanitizeCursorEffects,
} from "@/lib/cursor/settings";
import type { CursorEffects, CursorTrack } from "@/lib/cursor/types";
import { clipCursorEffects, generateKeystrokeTrack, setClipCursorEffects } from "@/lib/cursor/timeline";
import type { Clip, Scene } from "@/types/timeline";
import { useStudioScene } from "@/components/timeline/useStudioScene";

const STORAGE_KEY = "learn-studio.cursorEffects.default";

export function loadDefaultCursorEffects(): CursorEffects {
  if (typeof window === "undefined") return DEFAULT_CURSOR_EFFECTS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? sanitizeCursorEffects(JSON.parse(raw)) : DEFAULT_CURSOR_EFFECTS;
  } catch {
    return DEFAULT_CURSOR_EFFECTS;
  }
}

function saveDefaultCursorEffects(e: CursorEffects) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(e));
  } catch {
    // Storage full or blocked: the settings still apply for this session.
  }
}

/** A plain mock screen (editor window with code lines) so highlight and magnify have something to show. */
function drawMockScreen(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#1c1a16";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#2a2620";
  ctx.fillRect(0, 0, w, 44);
  ["#ffb4a8", "#e4b15a", "#b7e0c8"].forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(24 + i * 22, 22, 7, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = "#24211c";
  ctx.fillRect(0, 44, 220, h - 44);
  ctx.font = "16px ui-monospace, monospace";
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = "#6f675a";
    ctx.fillText(`${i + 1}`.padStart(2, " "), 240, 84 + i * 30);
    const widths = [220, 340, 180, 420, 260, 300, 150, 380, 240, 200, 360, 280, 190, 310];
    ctx.fillStyle = i % 3 === 0 ? "#e4b15a" : i % 3 === 1 ? "#d8cfc0" : "#b7e0c8";
    ctx.fillRect(280 + (i % 4) * 16, 74 + i * 30, widths[i], 10);
  }
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = "#3a352c";
    ctx.fillRect(20, 70 + i * 34, 160, 16);
  }
  // The button the demo cursor clicks.
  ctx.fillStyle = "#e4b15a";
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") ctx.roundRect(580, 280, 124, 44, 8);
  else ctx.rect(580, 280, 124, 44);
  ctx.fill();
  ctx.fillStyle = "#1a140c";
  ctx.font = "600 18px system-ui, sans-serif";
  ctx.fillText("Run", 624, 309);
  // The text field the demo types into.
  ctx.strokeStyle = "#6f675a";
  ctx.lineWidth = 2;
  ctx.strokeRect(900, 450, 240, 40);
}

function playClick(ac: AudioContext) {
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = "triangle";
  o.frequency.setValueAtTime(1800, ac.currentTime);
  o.frequency.exponentialRampToValueAtTime(600, ac.currentTime + 0.04);
  g.gain.setValueAtTime(0.18, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.06);
  o.connect(g).connect(ac.destination);
  o.start();
  o.stop(ac.currentTime + 0.07);
}

interface Props {
  canWrite: boolean;
  /** A recorded track to preview instead of the demo (from a selected screen recording). */
  track?: CursorTrack | null;
  /** The selected clip's settings; without them the panel edits the defaults for new recordings. */
  value?: CursorEffects | null;
  onChange?: (effects: CursorEffects) => void;
}

export function CursorEffectsPanel({ canWrite, track: recorded, value, onChange }: Props) {
  const track = useMemo(() => recorded ?? demoCursorTrack(), [recorded]);
  const [local, setLocal] = useState<CursorEffects>(DEFAULT_CURSOR_EFFECTS);
  useEffect(() => setLocal(loadDefaultCursorEffects()), []);
  const effects = value ?? local;
  const setEffects = useCallback(
    (next: CursorEffects) => {
      const clean = sanitizeCursorEffects(next);
      if (onChange) onChange(clean);
      else {
        setLocal(clean);
        saveDefaultCursorEffects(clean);
      }
    },
    [onChange]
  );

  const prepared = useMemo(() => prepareCursor(track, effects), [track, effects]);
  const duration = useMemo(() => cursorDurationMs(track, prepared) + 600, [track, prepared]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const screenRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(2200);
  const timeRef = useRef(time);
  timeRef.current = time;
  const dragging = useRef(false);

  const view = { width: 640, height: Math.round((640 * track.height) / track.width) };
  const scale = view.width / track.width;

  const draw = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;
      if (!screenRef.current) {
        const s = document.createElement("canvas");
        s.width = DEMO_TRACK_SIZE.width;
        s.height = DEMO_TRACK_SIZE.height;
        const sctx = s.getContext("2d");
        if (sctx) drawMockScreen(sctx, s.width, s.height);
        screenRef.current = s;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(screenRef.current, 0, 0, canvas.width, canvas.height);
      const frame = cursorFrameAt(prepared, t);
      if (!playing && canWrite) {
        // The cleaned path and the author's edits, shown only while paused.
        ctx.save();
        ctx.strokeStyle = "rgba(228, 177, 90, 0.45)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        prepared.path.forEach((p, i) => (i ? ctx.lineTo(p.x * scale, p.y * scale) : ctx.moveTo(p.x * scale, p.y * scale)));
        ctx.stroke();
        ctx.fillStyle = "#e4b15a";
        for (const pin of effects.pins) {
          ctx.beginPath();
          ctx.arc(pin.x * scale, pin.y * scale, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      drawCursorFrame(ctx, frame, effects, {
        scale,
        source: screenRef.current,
        sourceSize: DEMO_TRACK_SIZE,
        recorded: { width: track.width, height: track.height },
        pixelRatio: 1,
      });
    },
    [prepared, effects, playing, canWrite, scale, track.width, track.height]
  );

  useEffect(() => {
    if (!playing) draw(time);
  }, [playing, draw, time]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const prev = timeRef.current;
      let t = prev + (now - last);
      last = now;
      if (t > duration) t = 0;
      if (effects.clicks.sound && effects.clicks.kind !== "off" && audioRef.current) {
        for (const c of track.clicks) {
          if (c.t > prev && c.t <= t && (!effects.clicks.leftOnly || c.button === "left")) playClick(audioRef.current);
        }
      }
      setTime(t);
      draw(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // `time` is read through timeRef while playing.
  }, [playing, draw, duration, effects.clicks, track.clicks]);

  const togglePlay = () => {
    if (!playing && effects.clicks.sound && !audioRef.current && typeof AudioContext !== "undefined") audioRef.current = new AudioContext();
    setPlaying((p) => !p);
  };

  const pinFromEvent = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * track.width;
    const y = ((e.clientY - r.top) / r.height) * track.height;
    setEffects({ ...effects, pins: upsertPin(effects.pins, { t: Math.round(time), x, y }) });
  };

  const set = <K extends keyof CursorEffects>(k: K, v: CursorEffects[K]) => setEffects({ ...effects, [k]: v });
  const setH = (patch: Partial<CursorEffects["highlight"]>) => set("highlight", { ...effects.highlight, ...patch });
  const setC = (patch: Partial<CursorEffects["clicks"]>) => set("clicks", { ...effects.clicks, ...patch });
  const setK = (patch: Partial<CursorEffects["keystrokes"]>) => set("keystrokes", { ...effects.keystrokes, ...patch });

  const field = "w-full rounded border border-edge bg-ground px-2 py-1 text-xs text-ink disabled:opacity-60";
  const label = "block text-[11px] font-medium text-ink-muted";
  const section = "space-y-2 rounded-lg border border-line bg-ground p-3";
  const range = (
    name: string,
    v: number,
    lim: { min: number; max: number },
    on: (n: number) => void,
    unit = "",
    step = 1
  ) => (
    <label className={label}>
      <span className="flex justify-between">
        <span>{name}</span>
        <span className="font-mono text-ink">
          {v}
          {unit}
        </span>
      </span>
      <input type="range" min={lim.min} max={lim.max} step={step} value={v} disabled={!canWrite} onChange={(e) => on(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
    </label>
  );
  const swatches = (v: string, on: (c: string) => void) => (
    <div className="flex gap-1.5" role="radiogroup" aria-label="Colour">
      {EFFECT_SWATCHES.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={v === c}
          aria-label={c}
          disabled={!canWrite}
          onClick={() => on(c)}
          className={`h-5 w-5 rounded-full border ${v === c ? "border-ink ring-2 ring-accent" : "border-edge"}`}
          style={{ background: c }}
        />
      ))}
    </div>
  );

  const pinAtPlayhead = effects.pins.some((p) => Math.abs(p.t - time) < 125);

  return (
    <div className="space-y-3 text-xs">
      <p className="text-ink-muted">
        {recorded
          ? "Settings of the selected screen recording."
          : value
            ? "Settings of this screen recording, previewed on a demo track until its cursor track is loaded."
            : "Defaults for new screen recordings, shown on a demo track. Add a screen recording to the scene to change its own settings."}
      </p>

      <div className="space-y-1.5">
        <canvas
          ref={canvasRef}
          width={view.width}
          height={view.height}
          aria-label="Cursor effects preview"
          className={`w-full rounded border border-edge ${!playing && canWrite ? "cursor-crosshair" : ""}`}
          onPointerDown={(e) => {
            if (playing || !canWrite) return;
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            pinFromEvent(e);
          }}
          onPointerMove={(e) => dragging.current && pinFromEvent(e)}
          onPointerUp={() => (dragging.current = false)}
        />
        <div className="flex items-center gap-2">
          <button type="button" onClick={togglePlay} aria-label={playing ? "Pause" : "Play"} className="rounded border border-edge bg-raised p-1 text-ink hover:border-accent">
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <input
            type="range"
            min={0}
            max={duration}
            value={Math.round(time)}
            aria-label="Preview time"
            onChange={(e) => {
              setPlaying(false);
              setTime(Number(e.target.value));
            }}
            className="flex-1 accent-[var(--accent)]"
          />
          <span className="w-12 text-right font-mono text-ink-muted">{(time / 1000).toFixed(1)}s</span>
        </div>
        {canWrite && (
          <div className="flex flex-wrap items-center gap-2 text-ink-muted">
            <span>Paused: drag on the preview to move the cursor at this moment.</span>
            {pinAtPlayhead && (
              <button type="button" onClick={() => setEffects({ ...effects, pins: removePin(effects.pins, time) })} className="inline-flex items-center gap-1 text-ink hover:text-accent">
                <Trash2 className="h-3 w-3" /> Remove this edit
              </button>
            )}
            {effects.pins.length > 0 && (
              <button type="button" onClick={() => set("pins", [])} className="inline-flex items-center gap-1 text-ink hover:text-accent">
                <RotateCcw className="h-3 w-3" /> Clear {effects.pins.length} path edit{effects.pins.length > 1 ? "s" : ""}
              </button>
            )}
          </div>
        )}
      </div>

      <div className={section}>
        <div className="font-semibold text-ink">Cursor</div>
        <label className={label}>
          Look
          <select className={field} value={effects.look} disabled={!canWrite} onChange={(e) => set("look", e.target.value as CursorEffects["look"])}>
            {CURSOR_LOOKS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {range("Size", effects.scalePercent, LIMITS.scalePercent, (n) => set("scalePercent", n), "%", 10)}
        {range("Smoothing", effects.smoothing, LIMITS.smoothing, (n) => set("smoothing", n))}
        {range("Remove jitter under", effects.jitterPx, LIMITS.jitterPx, (n) => set("jitterPx", n), " px")}
        <label className="flex items-center gap-2 text-ink">
          <input type="checkbox" checked={effects.straightenMoves} disabled={!canWrite} onChange={(e) => set("straightenMoves", e.target.checked)} />
          Straight moves between stops
        </label>
        {range("Hide when still for", effects.hideIdleAfterMs, LIMITS.hideIdleAfterMs, (n) => set("hideIdleAfterMs", n), " ms", 250)}
        <p className="text-ink-muted">0 ms keeps the cursor on screen.</p>
      </div>

      <div className={section}>
        <div className="font-semibold text-ink">Highlight</div>
        <div className="grid grid-cols-4 gap-1">
          {HIGHLIGHT_KINDS.map((o) => (
            <button
              key={o.id}
              type="button"
              title={o.note}
              disabled={!canWrite}
              onClick={() => setH({ kind: o.id })}
              className={`rounded border px-1 py-1 ${effects.highlight.kind === o.id ? "border-accent bg-raised text-ink" : "border-edge text-ink-muted"}`}
            >
              {o.label}
            </button>
          ))}
        </div>
        {effects.highlight.kind !== "off" && (
          <>
            {range("Radius", effects.highlight.radiusPx, LIMITS.highlightRadiusPx, (n) => setH({ radiusPx: n }), " px")}
            {effects.highlight.kind === "magnify"
              ? range("Zoom", effects.highlight.magnifyPercent, LIMITS.magnifyPercent, (n) => setH({ magnifyPercent: n }), "%", 10)
              : range(effects.highlight.kind === "spotlight" ? "Dim" : "Strength", effects.highlight.opacityPercent, LIMITS.highlightOpacityPercent, (n) => setH({ opacityPercent: n }), "%")}
            {effects.highlight.kind !== "spotlight" && swatches(effects.highlight.color, (c) => setH({ color: c }))}
          </>
        )}
      </div>

      <div className={section}>
        <div className="font-semibold text-ink">Clicks</div>
        <select className={field} value={effects.clicks.kind} disabled={!canWrite} onChange={(e) => setC({ kind: e.target.value as CursorEffects["clicks"]["kind"] })}>
          {CLICK_KINDS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
        {effects.clicks.kind !== "off" && (
          <>
            {range("Size", effects.clicks.radiusPx, LIMITS.clickRadiusPx, (n) => setC({ radiusPx: n }), " px")}
            {range("Length", effects.clicks.durationMs, LIMITS.clickDurationMs, (n) => setC({ durationMs: n }), " ms", 50)}
            {swatches(effects.clicks.color, (c) => setC({ color: c }))}
            <label className="flex items-center gap-2 text-ink">
              <input type="checkbox" checked={effects.clicks.leftOnly} disabled={!canWrite} onChange={(e) => setC({ leftOnly: e.target.checked })} />
              Left clicks only (right clicks show a dashed ring)
            </label>
            <label className="flex items-center gap-2 text-ink">
              <input type="checkbox" checked={effects.clicks.sound} disabled={!canWrite} onChange={(e) => setC({ sound: e.target.checked })} />
              Click sound
            </label>
          </>
        )}
      </div>

      <div className={section}>
        <label className="flex items-center gap-2 font-semibold text-ink">
          <input type="checkbox" checked={effects.keystrokes.enabled} disabled={!canWrite} onChange={(e) => setK({ enabled: e.target.checked })} />
          Keystroke callouts
        </label>
        {effects.keystrokes.enabled && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <label className={label}>
                Where
                <select className={field} value={effects.keystrokes.position} disabled={!canWrite} onChange={(e) => setK({ position: e.target.value as CursorEffects["keystrokes"]["position"] })}>
                  {KEYSTROKE_POSITIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                Key names
                <select className={field} value={effects.keystrokes.labelStyle} disabled={!canWrite} onChange={(e) => setK({ labelStyle: e.target.value as CursorEffects["keystrokes"]["labelStyle"] })}>
                  {KEY_LABEL_STYLES.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="flex items-center gap-2 text-ink">
              <input type="checkbox" checked={effects.keystrokes.showTyping} disabled={!canWrite} onChange={(e) => setK({ showTyping: e.target.checked })} />
              Show typing too, not only shortcuts
            </label>
            {range("Join keys within", effects.keystrokes.joinWithinMs, LIMITS.joinWithinMs, (n) => setK({ joinWithinMs: n }), " ms", 50)}
            {range("Stay on screen", effects.keystrokes.holdMs, LIMITS.holdMs, (n) => setK({ holdMs: n }), " ms", 100)}
            {range("Text size", effects.keystrokes.fontSizePx, LIMITS.fontSizePx, (n) => setK({ fontSizePx: n }), " px")}
            <p className="text-ink-muted">Keys typed in password fields are recorded only as dots.</p>
          </>
        )}
      </div>

      {canWrite && (
        <button type="button" onClick={() => setEffects({ ...DEFAULT_CURSOR_EFFECTS })} className="inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-ink hover:border-accent">
          <RotateCcw className="h-3 w-3" /> Reset to defaults
        </button>
      )}
    </div>
  );
}

/** The screen recording the panel edits: the one under the playhead, else the scene's first. */
function pickScreenClip(scene: Scene | null, timeMs: number): Clip | null {
  if (!scene) return null;
  const isScreen = (c: Clip) => c.kind === "media" && c.payload.mediaType === "video";
  const tracks = scene.tracks.filter((t) => t.kind === "video" && !t.hidden);
  const under = tracks.flatMap((t) => t.clips).find((c) => isScreen(c) && timeMs >= c.startMs && timeMs < c.startMs + c.durationMs);
  return under ?? tracks.flatMap((t) => t.clips).find(isScreen) ?? null;
}

/**
 * The panel on the studio canvas: it edits the cursor effects of the scene's screen recording
 * through the shared scene (so changes can be undone), or the defaults when the scene has no
 * screen recording yet.
 */
export function StudioCursorEffectsPanel({ canWrite, track }: { canWrite: boolean; track?: CursorTrack | null }) {
  const { scene, timeMs, editScene, canEdit } = useStudioScene();
  const clip = pickScreenClip(scene, timeMs);
  if (!clip) return <CursorEffectsPanel canWrite={canWrite} track={track} />;
  const value = clipCursorEffects(clip) ?? loadDefaultCursorEffects();
  return (
    <div className="space-y-2">
      <p className="text-ink">
        Screen recording: <span className="font-medium">{clip.label ?? clip.id}</span>
      </p>
      <CursorEffectsPanel
        canWrite={canWrite && canEdit}
        track={track}
        value={value}
        onChange={(next) => editScene((s) => setClipCursorEffects(s, clip.id, next))}
      />
      {track && canWrite && canEdit && (
        <button
          type="button"
          onClick={() => editScene((s) => generateKeystrokeTrack(s, clip.id, track, value))}
          className="rounded border border-edge bg-raised px-2 py-1 text-xs text-ink hover:border-accent"
        >
          Make keystroke callouts on the timeline
        </button>
      )}
    </div>
  );
}
