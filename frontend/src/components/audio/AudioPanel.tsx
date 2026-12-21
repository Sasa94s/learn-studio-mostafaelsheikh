"use client";

/**
 * The Audio panel: audio tracks of the current scene with waveforms, fades, volume points,
 * levelling, noise removal, ducking, effects, auto sync, a visualizer and WAV export.
 * Everything runs on this device; edits go through the shared timeline (`editScene`) so they
 * can be undone and are saved with the lesson.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AudioLines, Download, FilePlus2, Play, Sparkles, Square, Wand2 } from "lucide-react";
import type { Clip, Scene } from "@/types/timeline";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { addClip, createTrack, locateClip, moveClip, newId } from "@/lib/timeline";
import {
  AUDIO_ROLES,
  DEFAULT_TARGET_LUFS,
  PITCH_LIMIT,
  clipDuration,
  clipGainAt,
  defaultDucking,
  defaultTrackSettings,
  projectDuration,
  removeVolumePoint,
  setVolumePoint,
  voiceClarityPreset,
  type AudioClip,
  type AudioClipSettings,
  type AudioProject,
  type AudioRole,
  type AudioTrackSettings,
  type DuckingSettings,
} from "@/lib/audio/mix";
import { sceneAudioProject, trackAudioSettings, updateSceneClipAudio, withTrackAudio } from "@/lib/audio/timelineAudio";
import { ACCEPTED_AUDIO, cachedAudio, importAudioFile, loadLocalAudio, setDenoised } from "@/lib/audio/localAudio";
import { renderProject, encodeWavChannels, processClip, MIX_RATE } from "@/lib/audio/render";
import { measureLoudness, levelGainDb } from "@/lib/audio/loudness";
import { autoSync, duckDbAt, visualizerBars, waveformPeaks } from "@/lib/audio/analysis";
import { denoiseChannels, loadRnnoise } from "@/lib/audio/denoise";

type MixSettings = Pick<AudioProject, "ducking" | "masterTargetLufs" | "ceilingDbtp">;
const MIX_KEY = "learn-studio.audio-mix.v1";

function loadMix(sceneId: string | null): MixSettings {
  const base: MixSettings = { ducking: defaultDucking(), masterTargetLufs: DEFAULT_TARGET_LUFS, ceilingDbtp: -1 };
  if (!sceneId || typeof localStorage === "undefined") return base;
  try {
    const all = JSON.parse(localStorage.getItem(MIX_KEY) ?? "{}") as Record<string, Partial<MixSettings>>;
    const s = all[sceneId];
    return s ? { ...base, ...s, ducking: { ...base.ducking, ...(s.ducking ?? {}) } } : base;
  } catch {
    return base;
  }
}

function saveMix(sceneId: string, mix: MixSettings) {
  try {
    const all = JSON.parse(localStorage.getItem(MIX_KEY) ?? "{}") as Record<string, MixSettings>;
    all[sceneId] = mix;
    localStorage.setItem(MIX_KEY, JSON.stringify(all));
  } catch {
    /* storage full or blocked: the mix settings stay for this session */
  }
}

/** The theme's accent, read as the canvas's own resolved text color (it has `text-accent`). */
const accentOf = (el: Element) => getComputedStyle(el).color || "#7a4e0d";
const GAIN_LINE = "rgba(110, 110, 100, 0.9)";

const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
const btn = "inline-flex items-center gap-1 rounded border border-edge bg-raised px-2 py-1 text-[11px] font-semibold text-ink hover:border-accent disabled:opacity-40";
const label = "flex items-center justify-between gap-2 text-[11px] text-ink-muted";

/** A range input that shows its value while dragging and commits once, on release. */
function Slider(props: { label: string; value: number; min: number; max: number; step: number; unit?: string; disabled?: boolean; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null);
  const v = draft ?? props.value;
  const commit = () => {
    if (draft !== null && draft !== props.value) props.onCommit(draft);
    setDraft(null);
  };
  return (
    <label className={label}>
      <span className="w-24 shrink-0">{props.label}</span>
      <input
        type="range"
        className="min-w-0 flex-1"
        style={{ accentColor: "var(--accent)" }}
        min={props.min}
        max={props.max}
        step={props.step}
        value={v}
        disabled={props.disabled}
        aria-label={props.label}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span className="w-14 text-right tabular-nums text-ink">
        {Number.isInteger(props.step) ? v : v.toFixed(1)}
        {props.unit ?? ""}
      </span>
    </label>
  );
}

/** Waveform of one track's clips across the scene, with fades, volume, ducking and the playhead. */
function TrackWave(props: {
  clips: AudioClip[];
  sceneS: number;
  timeS: number;
  selected: string | null;
  duck: { t: number; gainDb: number }[];
  ducked: boolean;
  /** Changes when decoded media arrives, to redraw. */
  version: number;
  onSelect: (id: string) => void;
  onSeek: (s: number) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const w = cv.clientWidth || 300;
    const h = 44;
    cv.width = w * 2;
    cv.height = h * 2;
    const g = cv.getContext("2d");
    if (!g) return;
    g.scale(2, 2);
    g.clearRect(0, 0, w, h);
    const accent = accentOf(cv);
    const ink = GAIN_LINE;
    const px = (s: number) => (s / Math.max(0.001, props.sceneS)) * w;
    for (const c of props.clips) {
      const x0 = px(c.start);
      const x1 = px(c.start + clipDuration(c));
      g.fillStyle = c.id === props.selected ? "rgba(127,127,127,0.25)" : "rgba(127,127,127,0.12)";
      g.fillRect(x0, 0, x1 - x0, h);
      const m = cachedAudio(c.media.mediaId);
      if (m) {
        const src = c.settings.denoise && m.denoised ? m.denoised : m.channels;
        const a = Math.floor(c.sourceIn * m.sampleRate);
        const b = Math.floor(c.sourceOut * m.sampleRate);
        const cols = Math.max(1, Math.round(x1 - x0));
        const peaks = waveformPeaks(src, cols, a, b);
        g.fillStyle = accent;
        for (let i = 0; i < cols; i++) {
          const t = (i / cols) * clipDuration(c);
          // Full height while the gain line shows the level; ducked parts are drawn fainter.
          g.globalAlpha = props.ducked && duckDbAt(props.duck, c.start + t) < -1 ? 0.4 : 1;
          const lo = peaks.data[i * 2];
          const hi = peaks.data[i * 2 + 1];
          g.fillRect(x0 + i, h / 2 - hi * (h / 2), 1, Math.max(1, (hi - lo) * (h / 2)));
        }
        g.globalAlpha = 1;
      } else {
        g.fillStyle = ink;
        g.font = "10px sans-serif";
        g.fillText("Not on this device", x0 + 4, h / 2 + 3);
      }
      // Gain line (fades and volume points).
      g.strokeStyle = ink;
      g.lineWidth = 1;
      g.beginPath();
      const steps = Math.max(2, Math.round(x1 - x0) / 3);
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * clipDuration(c);
        const gain = Math.min(2, clipGainAt(c.settings, clipDuration(c), t));
        const y = h - 2 - (gain / 2) * (h - 4);
        if (i === 0) g.moveTo(x0 + (i / steps) * (x1 - x0), y);
        else g.lineTo(x0 + (i / steps) * (x1 - x0), y);
      }
      g.stroke();
    }
    g.fillStyle = "rgb(255 80 80)";
    g.fillRect(px(props.timeS), 0, 1, h);
  }, [props.clips, props.sceneS, props.timeS, props.selected, props.duck, props.ducked, props.version]);
  return (
    <canvas
      ref={ref}
      className="h-11 w-full cursor-pointer rounded bg-surface text-accent"
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const s = ((e.clientX - r.left) / r.width) * props.sceneS;
        const hit = props.clips.find((c) => s >= c.start && s <= c.start + clipDuration(c));
        if (hit) props.onSelect(hit.id);
        props.onSeek(s);
      }}
    />
  );
}

function Visualizer({ getSamples }: { getSamples: () => { mono: Float32Array; t: number } | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const cv = ref.current;
      const s = getSamples();
      if (cv && s) {
        const g = cv.getContext("2d");
        const w = (cv.width = cv.clientWidth || 200);
        const h = (cv.height = 28);
        if (g) {
          const bars = visualizerBars(s.mono, MIX_RATE, s.t, 24);
          g.fillStyle = accentOf(cv);
          const bw = w / bars.length;
          bars.forEach((v, i) => g.fillRect(i * bw + 1, h - v * h, bw - 2, v * h));
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [getSamples]);
  return <canvas ref={ref} aria-label="Audio visualizer" className="h-7 w-full rounded bg-surface text-accent" />;
}

export function AudioPanel() {
  const { lesson, scene, sceneId, timeMs, setTimeMs, editScene, ensureScene, canEdit, playing, setPlaying } = useStudioScene();
  const [mix, setMix] = useState<MixSettings>(() => loadMix(sceneId));
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(0); // bumps when decoded media arrives
  const fileRef = useRef<HTMLInputElement>(null);
  const play = useRef<{ ctx: AudioContext; src: AudioBufferSourceNode; startedAt: number; fromS: number; mono: Float32Array } | null>(null);

  useEffect(() => setMix(loadMix(sceneId)), [sceneId]);
  const updateMix = (m: MixSettings) => {
    setMix(m);
    if (sceneId) saveMix(sceneId, m);
  };

  const project = useMemo(() => (scene ? sceneAudioProject(scene, mix) : null), [scene, mix]);
  const sceneS = Math.max(1, (scene?.durationMs ?? 0) / 1000, project ? projectDuration(project) : 0);

  // Decode every clip's file once; clean the ones marked for noise removal.
  useEffect(() => {
    if (!project) return;
    let cancelled = false;
    (async () => {
      for (const t of project.tracks)
        for (const c of t.clips) {
          const m = await loadLocalAudio(c.media);
          if (cancelled) return;
          if (m && c.settings.denoise && !m.denoised) await runDenoise(c.media.mediaId, true);
          setLoaded((n) => n + 1);
        }
    })();
    return () => {
      cancelled = true;
    };
  }, [project]);

  const runDenoise = async (mediaId: string, quiet = false) => {
    const m = cachedAudio(mediaId);
    if (!m || m.denoised) return;
    setBusy("Removing background noise on this device…");
    try {
      const make = await loadRnnoise();
      // Let the label paint before the CPU work starts.
      await new Promise((r) => setTimeout(r, 30));
      const r = denoiseChannels(m.channels, m.sampleRate, make);
      setDenoised(mediaId, r.channels);
      if (!quiet) setMessage("Background noise removed.");
    } catch (err) {
      setMessage(`Noise removal failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
      setLoaded((n) => n + 1);
    }
  };

  // The scene provider owns the playback clock; the mix plays along whenever the scene plays.
  const stopAudio = useCallback(() => {
    const p = play.current;
    play.current = null;
    if (p) {
      p.src.onended = null;
      try {
        p.src.stop();
      } catch {
        /* already stopped */
      }
      p.ctx.close();
    }
  }, []);
  useEffect(() => () => stopAudio(), [stopAudio]);
  const render = (from = 0) => renderProject(project!, cachedAudio, { from });

  const startAudio = async (fromS: number) => {
    if (!project || !project.tracks.length) return;
    stopAudio();
    const r = render(fromS);
    if (r.missing.length) setMessage(`${r.missing.length} clip(s) are not on this device and were left out. Add the files again to relink them.`);
    const ctx = new AudioContext({ sampleRate: r.sampleRate });
    const buf = ctx.createBuffer(2, r.channels[0].length, r.sampleRate);
    buf.copyToChannel(r.channels[0] as Float32Array<ArrayBuffer>, 0);
    buf.copyToChannel(r.channels[1] as Float32Array<ArrayBuffer>, 1);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const mono = new Float32Array(r.channels[0].length);
    for (let i = 0; i < mono.length; i++) mono[i] = (r.channels[0][i] + r.channels[1][i]) / 2;
    src.start();
    play.current = { ctx, src, startedAt: ctx.currentTime, fromS, mono };
  };

  // Start the mix when the scene starts playing (from this panel or the timeline), stop with it.
  const timeRef = useRef(timeMs);
  timeRef.current = timeMs;
  useEffect(() => {
    if (playing) void startAudio(timeRef.current / 1000);
    else stopAudio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const exportWav = async () => {
    if (!project) return;
    setBusy("Mixing the whole scene…");
    await new Promise((r) => setTimeout(r, 20));
    const r = render(0);
    setBusy(null);
    const wav = encodeWavChannels(r.channels, r.sampleRate);
    const url = URL.createObjectURL(new Blob([wav as BlobPart], { type: "audio/wav" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(scene?.title || "scene").replace(/[^\w\u0600-\u06FF-]+/g, "-")}-mix.wav`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setMessage(`Exported the mix: ${r.loudness.integratedLufs.toFixed(1)} LUFS, peak ${r.loudness.truePeakDbtp.toFixed(1)} dBTP.`);
  };

  const addFile = async (file: File) => {
    setBusy(`Adding ${file.name}…`);
    try {
      const imp = await importAudioFile(file);
      const role: AudioRole = /music|موسيق/i.test(file.name) ? "music" : "voice";
      const track = withTrackAudio(createTrack("audio", file.name.replace(/\.[^.]+$/, "")), defaultTrackSettings(role));
      const clip: Clip<"audio"> = {
        id: newId("clip"),
        kind: "audio",
        startMs: timeMs,
        durationMs: Math.max(40, imp.ref.durationMs),
        sourceInMs: 0,
        speed: 1,
        label: imp.name,
        payload: { media: imp.ref, volume: role === "music" ? 0.25 : 1, fadeInMs: 0, fadeOutMs: 0 },
      };
      editScene((s: Scene) => addClip({ ...s, tracks: [...s.tracks, track] }, track.id, clip));
      setSelected(clip.id);
      setMessage(imp.persisted ? `Added ${imp.name}. The file stays on this device.` : `Added ${imp.name} for this session only: this browser has no local file storage.`);
    } catch (err) {
      setMessage(`Could not add the file: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const sel = project?.tracks.flatMap((t) => t.clips.map((c) => ({ track: t, clip: c }))).find((x) => x.clip.id === selected) ?? null;
  const editClip = (fn: (s: AudioClipSettings) => AudioClipSettings) => sel && editScene((s) => updateSceneClipAudio(s, sel.clip.id, fn));
  const editTrack = (trackId: string, patch: Partial<AudioTrackSettings>) =>
    editScene((s) => ({ ...s, tracks: s.tracks.map((t) => (t.id === trackId ? withTrackAudio(t, { ...trackAudioSettings(t), ...patch }) : t)) }));

  const level = () => {
    if (!sel) return;
    const m = cachedAudio(sel.clip.media.mediaId);
    if (!m) return;
    const chans = processClip({ ...sel.clip, settings: { ...sel.clip.settings, levelGainDb: 0 } }, m, MIX_RATE);
    const report = measureLoudness(chans, MIX_RATE);
    const g = levelGainDb({ ...report, integratedLufs: report.integratedLufs + sel.clip.settings.gainDb, truePeakDbtp: report.truePeakDbtp + sel.clip.settings.gainDb }, mix.masterTargetLufs, mix.ceilingDbtp);
    editClip((s) => ({ ...s, levelGainDb: g, levelTargetLufs: mix.masterTargetLufs }));
    setMessage(Number.isFinite(report.integratedLufs) ? `Levelled to ${mix.masterTargetLufs} LUFS (${g >= 0 ? "+" : ""}${g} dB).` : "The clip is silent; nothing to level.");
  };

  const syncToVoice = () => {
    if (!sel || !project) return;
    const ref = project.tracks.find((t) => t.settings.role === "voice" && t.id !== sel.track.id)?.clips[0];
    const ma = ref && cachedAudio(ref.media.mediaId);
    const mb = cachedAudio(sel.clip.media.mediaId);
    if (!ref || !ma || !mb) {
      setMessage("Auto sync needs another voice track on this device to line up with.");
      return;
    }
    const r = autoSync(ma.channels[0], ma.sampleRate, mb.channels[0], mb.sampleRate, 15);
    // Media time of B lines up with media time of A shifted by the offset.
    const startS = ref.start - ref.sourceIn + sel.clip.sourceIn + r.offsetS;
    if (r.confidence < 1.2) {
      setMessage("No clear match between the two recordings; nothing moved.");
      return;
    }
    editScene((s) => (locateClip(s, sel.clip.id) ? moveClip(s, sel.clip.id, Math.max(0, Math.round(startS * 1000))) : s));
    setMessage(`Synced by ${r.offsetS >= 0 ? "+" : ""}${r.offsetS.toFixed(3)} s.`);
  };

  const duckOn = (role: AudioRole) => role === "music" || (mix.ducking.includeSfx && role === "sfx");
  const duck = useMemo(() => {
    if (!project || !mix.ducking.enabled || !project.tracks.some((t) => duckOn(t.settings.role))) return [];
    try {
      return renderProject({ ...project, tracks: project.tracks.filter((t) => t.settings.role === "voice") }, cachedAudio, { levelMaster: false, sampleRate: 16000 }).ducking;
    } catch {
      return [];
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, mix.ducking, loaded]);

  const getSamples = useCallback(() => {
    const p = play.current;
    return p ? { mono: p.mono, t: p.ctx.currentTime - p.startedAt } : null;
  }, []);

  if (!project) {
    return (
      <div className="space-y-2 text-xs text-ink-muted">
        {lesson ? (
          <>
            <p>This lesson has no video scenes yet.</p>
            <button type="button" className={btn} disabled={!canEdit} onClick={ensureScene}>
              Start the lesson video
            </button>
          </>
        ) : (
          <p>Pick a lesson to edit its audio.</p>
        )}
      </div>
    );
  }

  const s = sel?.clip.settings;
  const setDuck = (patch: Partial<DuckingSettings>) => updateMix({ ...mix, ducking: { ...mix.ducking, ...patch } });

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={btn} disabled={!canEdit || !!busy} onClick={() => fileRef.current?.click()}>
          <FilePlus2 className="h-3 w-3" /> Add audio
        </button>
        <input ref={fileRef} type="file" accept={ACCEPTED_AUDIO} className="hidden" onChange={(e) => e.target.files?.[0] && addFile(e.target.files[0]).finally(() => (e.target.value = ""))} />
        <button type="button" className={btn} disabled={!project.tracks.length || !!busy} onClick={() => setPlaying(!playing)}>
          {playing ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />} {playing ? "Stop" : "Play"}
        </button>
        <button type="button" className={btn} disabled={!project.tracks.length || !!busy} onClick={exportWav}>
          <Download className="h-3 w-3" /> Export WAV
        </button>
        <span className="ml-auto tabular-nums text-ink-muted">{fmt(timeMs / 1000)}</span>
      </div>
      {playing && <Visualizer getSamples={getSamples} />}
      {(busy || message) && (
        <p role="status" className={busy ? "text-accent" : "text-ink-muted"}>
          {busy ?? message}
        </p>
      )}

      {project.tracks.length === 0 ? (
        <p className="text-ink-muted">No audio in this scene yet. Add narration, music or sound effects; the files stay on this device.</p>
      ) : (
        <ul className="space-y-2">
          {project.tracks.map((t) => (
            <li key={t.id} className="space-y-1 rounded border border-edge p-1.5">
              <div className="flex items-center gap-1.5">
                <AudioLines className="h-3 w-3 text-accent" />
                <span className="min-w-0 flex-1 truncate font-semibold text-ink" title={t.name}>
                  {t.name}
                </span>
                <select
                  aria-label={`Role of ${t.name}`}
                  className="rounded border border-edge bg-raised px-1 text-[11px] text-ink"
                  value={t.settings.role}
                  disabled={!canEdit}
                  onChange={(e) => editTrack(t.id, { role: e.target.value as AudioRole })}
                >
                  {AUDIO_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <button type="button" aria-pressed={t.settings.muted} className={`${btn} ${t.settings.muted ? "border-accent" : ""}`} disabled={!canEdit} onClick={() => editTrack(t.id, { muted: !t.settings.muted })}>
                  M
                </button>
                <button type="button" aria-pressed={t.settings.solo} className={`${btn} ${t.settings.solo ? "border-accent" : ""}`} disabled={!canEdit} onClick={() => editTrack(t.id, { solo: !t.settings.solo })}>
                  S
                </button>
              </div>
              <TrackWave
                clips={t.clips}
                sceneS={sceneS}
                timeS={timeMs / 1000}
                selected={selected}
                duck={duck}
                ducked={mix.ducking.enabled && duckOn(t.settings.role)}
                version={loaded}
                onSelect={setSelected}
                onSeek={(sec) => setTimeMs(sec * 1000)}
              />
              <Slider label="Track gain" value={t.settings.gainDb} min={-40} max={12} step={0.5} unit=" dB" disabled={!canEdit} onCommit={(v) => editTrack(t.id, { gainDb: v })} />
            </li>
          ))}
        </ul>
      )}

      <section className="space-y-1.5 rounded border border-edge p-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Mix</h3>
        <label className={label}>
          <span>Duck music under the voice</span>
          <input type="checkbox" checked={mix.ducking.enabled} onChange={(e) => setDuck({ enabled: e.target.checked })} />
        </label>
        <Slider label="Duck amount" value={mix.ducking.amountDb} min={-30} max={-3} step={1} unit=" dB" disabled={!mix.ducking.enabled} onCommit={(v) => setDuck({ amountDb: v })} />
        <Slider label="Duck release" value={mix.ducking.releaseMs} min={100} max={2000} step={50} unit=" ms" disabled={!mix.ducking.enabled} onCommit={(v) => setDuck({ releaseMs: v })} />
        <label className={label}>
          <span>Duck sound effects too</span>
          <input type="checkbox" checked={mix.ducking.includeSfx} disabled={!mix.ducking.enabled} onChange={(e) => setDuck({ includeSfx: e.target.checked })} />
        </label>
        <label className={label}>
          <span>Loudness target</span>
          <select className="rounded border border-edge bg-raised px-1 text-[11px] text-ink" value={mix.masterTargetLufs} onChange={(e) => updateMix({ ...mix, masterTargetLufs: Number(e.target.value) })}>
            <option value={-16}>−16 LUFS (online, podcasts)</option>
            <option value={-14}>−14 LUFS (YouTube)</option>
            <option value={-19}>−19 LUFS (quiet speech)</option>
            <option value={-23}>−23 LUFS (EBU R128 broadcast)</option>
          </select>
        </label>
      </section>

      {sel && s ? (
        <section className="space-y-1.5 rounded border border-edge p-2">
          <h3 className="truncate text-[11px] font-semibold uppercase tracking-wide text-ink-muted" title={sel.clip.media.name}>
            Clip: {sel.clip.media.name ?? sel.clip.id}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={btn} disabled={!canEdit || !!busy} onClick={level} title="Measure the clip's loudness (EBU R128) and set its gain to the target">
              <Sparkles className="h-3 w-3" /> Level
            </button>
            <button
              type="button"
              className={`${btn} ${s.denoise ? "border-accent" : ""}`}
              aria-pressed={s.denoise}
              disabled={!canEdit || !!busy}
              title="RNNoise, in this browser: nothing is uploaded"
              onClick={async () => {
                if (!s.denoise) await runDenoise(sel.clip.media.mediaId);
                editClip((x) => ({ ...x, denoise: !x.denoise }));
              }}
            >
              <Wand2 className="h-3 w-3" /> Remove noise
            </button>
            <button type="button" className={btn} disabled={!canEdit} onClick={() => editClip(voiceClarityPreset)}>
              Voice clarity
            </button>
            <button type="button" className={btn} disabled={!canEdit} onClick={syncToVoice} title="Line this clip up with the voice track by their sound">
              Auto sync
            </button>
          </div>
          <Slider label="Clip gain" value={Math.round(s.gainDb * 2) / 2} min={-40} max={12} step={0.5} unit=" dB" disabled={!canEdit} onCommit={(v) => editClip((x) => ({ ...x, gainDb: v }))} />
          {s.levelGainDb !== 0 && (
            <p className="text-[11px] text-ink-muted">
              Levelling: {s.levelGainDb > 0 ? "+" : ""}
              {s.levelGainDb} dB{s.levelTargetLufs !== null ? ` to ${s.levelTargetLufs} LUFS` : ""}.{" "}
              <button type="button" className="underline" onClick={() => editClip((x) => ({ ...x, levelGainDb: 0, levelTargetLufs: null }))}>
                Reset
              </button>
            </p>
          )}
          <Slider label="Fade in" value={s.fadeInS} min={0} max={10} step={0.1} unit=" s" disabled={!canEdit} onCommit={(v) => editClip((x) => ({ ...x, fadeInS: v }))} />
          <Slider label="Fade out" value={s.fadeOutS} min={0} max={10} step={0.1} unit=" s" disabled={!canEdit} onCommit={(v) => editClip((x) => ({ ...x, fadeOutS: v }))} />
          <label className={label}>
            <span>Fade curve</span>
            <select className="rounded border border-edge bg-raised px-1 text-[11px] text-ink" value={s.fadeCurve} disabled={!canEdit} onChange={(e) => editClip((x) => ({ ...x, fadeCurve: e.target.value as AudioClipSettings["fadeCurve"] }))}>
              <option value="equal-power">Smooth (equal power)</option>
              <option value="linear">Linear</option>
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
            <span>Volume points: {s.volume.length}</span>
            <button
              type="button"
              className={btn}
              disabled={!canEdit}
              onClick={() => {
                const t = Math.max(0, timeMs / 1000 - sel.clip.start);
                const db = 20 * Math.log10(Math.max(1e-3, clipGainAt({ ...s, gainDb: 0, levelGainDb: 0, fadeInS: 0, fadeOutS: 0 }, clipDuration(sel.clip), t)));
                editClip((x) => ({ ...x, volume: setVolumePoint(x.volume, { t, gainDb: Math.round(db) }) }));
              }}
            >
              Add at playhead
            </button>
            {s.volume.length > 0 && (
              <button type="button" className={btn} disabled={!canEdit} onClick={() => editClip((x) => ({ ...x, volume: [] }))}>
                Clear
              </button>
            )}
          </div>
          {s.volume.map((p) => (
            <div key={p.t} className="flex items-center gap-1">
              <span className="w-12 text-[11px] tabular-nums text-ink-muted">{fmt(sel.clip.start + p.t)}</span>
              <div className="flex-1">
                <Slider label="Point" value={p.gainDb} min={-60} max={12} step={1} unit=" dB" disabled={!canEdit} onCommit={(v) => editClip((x) => ({ ...x, volume: setVolumePoint(x.volume, { t: p.t, gainDb: v }) }))} />
              </div>
              <button type="button" aria-label="Remove point" className="px-1 text-ink-muted hover:text-ink" onClick={() => editClip((x) => ({ ...x, volume: removeVolumePoint(x.volume, p.t) }))}>
                ×
              </button>
            </div>
          ))}
          <details>
            <summary className="cursor-pointer text-[11px] font-semibold text-ink">Effects</summary>
            <div className="mt-1 space-y-1.5">
              <Slider label="Low cut" value={s.eq.highPassHz} min={0} max={300} step={10} unit=" Hz" disabled={!canEdit} onCommit={(v) => editClip((x) => ({ ...x, eq: { ...x.eq, highPassHz: v } }))} />
              <Slider label="Bass" value={s.eq.lowDb} min={-12} max={12} step={0.5} unit=" dB" disabled={!canEdit} onCommit={(v) => editClip((x) => ({ ...x, eq: { ...x.eq, lowDb: v } }))} />
              <Slider label="Presence" value={s.eq.midDb} min={-12} max={12} step={0.5} unit=" dB" disabled={!canEdit} onCommit={(v) => editClip((x) => ({ ...x, eq: { ...x.eq, midDb: v } }))} />
              <Slider label="Treble" value={s.eq.highDb} min={-12} max={12} step={0.5} unit=" dB" disabled={!canEdit} onCommit={(v) => editClip((x) => ({ ...x, eq: { ...x.eq, highDb: v } }))} />
              <label className={label}>
                <span>Compressor</span>
                <input type="checkbox" checked={s.compressor.enabled} disabled={!canEdit} onChange={(e) => editClip((x) => ({ ...x, compressor: { ...x.compressor, enabled: e.target.checked } }))} />
              </label>
              {s.compressor.enabled && (
                <>
                  <Slider label="Threshold" value={s.compressor.thresholdDb} min={-50} max={0} step={1} unit=" dB" disabled={!canEdit} onCommit={(v) => editClip((x) => ({ ...x, compressor: { ...x.compressor, thresholdDb: v } }))} />
                  <Slider label="Ratio" value={s.compressor.ratio} min={1} max={12} step={0.5} unit=":1" disabled={!canEdit} onCommit={(v) => editClip((x) => ({ ...x, compressor: { ...x.compressor, ratio: v } }))} />
                </>
              )}
              <label className={label}>
                <span>Noise gate</span>
                <input type="checkbox" checked={s.gate.enabled} disabled={!canEdit} onChange={(e) => editClip((x) => ({ ...x, gate: { ...x.gate, enabled: e.target.checked } }))} />
              </label>
              {s.gate.enabled && (
                <Slider label="Gate level" value={s.gate.thresholdDb} min={-80} max={-20} step={1} unit=" dB" disabled={!canEdit} onCommit={(v) => editClip((x) => ({ ...x, gate: { ...x.gate, thresholdDb: v } }))} />
              )}
              <Slider label="Pitch" value={s.pitchSemitones} min={-PITCH_LIMIT} max={PITCH_LIMIT} step={1} unit=" st" disabled={!canEdit} onCommit={(v) => editClip((x) => ({ ...x, pitchSemitones: v }))} />
            </div>
          </details>
        </section>
      ) : (
        project.tracks.length > 0 && <p className="text-ink-muted">Click a clip&apos;s waveform to edit it.</p>
      )}
      <p className="text-[10px] text-ink-muted">
        Audio edits keep the narration&apos;s source label: AI narration stays مولّد بالذكاء الاصطناعي until the owner or a reviewer signs it off. Pitch is a restyle of the same voice, never another person&apos;s voice.
      </p>
    </div>
  );
}
