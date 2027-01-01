"use client";

/**
 * The Cinema panel: how the presenter acts, how subtitles move, effects, how the scene comes in,
 * and the framing of the media clip at the playhead. Every change is one undoable step on the
 * scene's timeline, where the same clips can be moved, trimmed and deleted. See
 * docs/Cinematic-Animation.md.
 */
import React, { useRef, useState } from "react";
import { Crosshair, FileUp, Plus, Trash2 } from "lucide-react";
import type { AvatarProfile } from "@/types/avatar";
import type { AudioBand, CinemaColor, Mood, SubtitleStyle } from "@/types/cinema";
import type { Clip, LocalMediaRef, Track, TransitionType } from "@/types/timeline";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { AUDIO_BANDS, VFX, VFX_GROUPS, vfxDef } from "@/lib/cinema/effects";
import { parseCube } from "@/lib/cinema/lut";
import { PREVIEW_MODES, setPreviewMode } from "@/lib/cinema/previewMode";
import { SUBTITLE_PRESETS, resolveSubtitleStyle } from "@/lib/cinema/subtitles";
import { TALK_PRESETS, TALK_STYLES, talkPreset } from "@/lib/cinema/talkStyles";
import { DEFAULT_ACTING, MOODS, actingClip, addVfx, captionLookOf, moodMarkers, moodsFromScript, removeMarker, setActing, setMoodAt, setOwnMoves, setVfx, startActing, vfxClips, type ActingClipPayload, type CaptionLook } from "@/lib/cinema/timeline";
import { getMediaStore } from "@/lib/media/localStore";
import { TRANSITION_TYPES, clipEnd, clipsAt, formatTimecode, removeClip, updateClip, updateScene } from "@/lib/timeline";
import { usePreviewMode } from "./FinalPicture";
import { Check, Pick, Range, Section, Words, btn, field, pressed } from "./fields";
import { SceneVoiceMotion } from "./VoiceMotionControls";
import { KeyPhrases } from "./labels/KeyPhrases";

const COLORS: { id: CinemaColor; label: string }[] = [
  { id: "white", label: "White" },
  { id: "black", label: "Black" },
  { id: "ink", label: "Ink" },
  { id: "surface", label: "Surface" },
  { id: "accent", label: "Accent" },
  { id: "marker", label: "Marker yellow" },
  { id: "ok", label: "OK green" },
  { id: "danger", label: "Red" },
  { id: "none", label: "None" },
];
const TRANSITIONS: Record<TransitionType, string> = {
  cut: "Cut",
  fade: "Cross-dissolve",
  "slide-left": "Slide left",
  "slide-right": "Slide right",
  "slide-up": "Slide up",
  wipe: "Wipe",
  zoom: "Zoom",
  "whip-pan": "Whip pan",
  glitch: "Glitch",
};
const FRAMES = [
  { id: "none", label: "No frame" },
  { id: "circle", label: "Circle" },
  { id: "rounded", label: "Rounded" },
] as const;

export function CinemaPanel({ avatar }: { avatar: AvatarProfile }) {
  const { scene, canEdit } = useStudioScene();
  const mode = usePreviewMode();
  if (!scene) return <p className="text-xs text-ink-muted">Open a lesson and add a scene to use cinematic effects.</p>;
  return (
    <div className="space-y-3 text-xs" data-cinema-panel>
      <div role="group" aria-label="Final picture on the stage" className="flex items-center gap-1">
        <span className="mr-1 text-ink-muted">Final picture</span>
        {PREVIEW_MODES.map((m) => (
          <button key={m.id} type="button" className={pressed(mode === m.id)} aria-pressed={mode === m.id} onClick={() => setPreviewMode(m.id)}>
            {m.label}
          </button>
        ))}
      </div>
      <p className="text-ink-muted">
        The stage shows exactly what the video export draws. Auto shows it while this panel is open and while a scene with effects plays.
        {canEdit ? "" : " You can look but not edit."}
      </p>
      <Effects />
      <Presenter avatar={avatar} />
      <Subtitles />
      <KeyPhrases />
      <SceneChange />
      <MediaFrame />
    </div>
  );
}

function Effects() {
  const { scene, timeMs, setTimeMs, editScene, canEdit } = useStudioScene();
  const [openId, setOpenId] = useState<string | null>(null);
  const clips = vfxClips(scene);
  return (
    <Section title="Effects">
      {VFX_GROUPS.map((g) => (
        <div key={g.id}>
          <p className="mb-1 text-ink-muted">{g.label}</p>
          <div className="flex flex-wrap gap-1">
            {VFX.filter((v) => v.group === g.id).map((v) => (
              <button
                key={v.id}
                type="button"
                className={btn}
                disabled={!canEdit}
                title={`${v.note}. Added at the playhead.`}
                onClick={() => {
                  if (!scene) return;
                  const made = addVfx(scene, v.id, timeMs);
                  editScene(() => made.scene);
                  setOpenId(made.clipId);
                }}
              >
                <Plus className="h-3 w-3" /> {v.label}
              </button>
            ))}
          </div>
        </div>
      ))}
      {clips.length ? (
        <ul className="space-y-1" aria-label="Effects of the scene">
          {clips.map((c) => (
            <li key={c.id} className="rounded border border-edge bg-raised">
              <div className="flex items-center gap-1 px-2 py-1">
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate text-left text-ink"
                  aria-expanded={openId === c.id}
                  onClick={() => {
                    setOpenId(openId === c.id ? null : c.id);
                    // Settings make sense only while the effect shows.
                    if (timeMs < c.startMs || timeMs >= clipEnd(c)) setTimeMs(c.startMs + Math.min(700, c.durationMs / 2));
                  }}
                >
                  {vfxDef(c.payload.type)?.label} <span className="font-mono text-ink-muted">{formatTimecode(c.startMs)}</span>
                </button>
                <button type="button" className="p-1 text-ink-muted hover:text-ink" disabled={!canEdit} aria-label={`Delete ${vfxDef(c.payload.type)?.label}`} onClick={() => editScene((s) => removeClip(s, c.id))}>
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
              {openId === c.id ? <EffectSettings clip={c} /> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-muted">No effects in this scene yet. Each one is added at the playhead and becomes a clip on the timeline.</p>
      )}
    </Section>
  );
}

function EffectSettings({ clip }: { clip: Clip<"vfx"> }) {
  const { scene, editScene, canEdit } = useStudioScene();
  const [note, setNote] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const def = vfxDef(clip.payload.type)!;
  const hasSound = !!scene?.tracks.some((t) => t.kind === "audio" && t.clips.length);
  const set = (key: string, value: string | number) => editScene((s) => setVfx(s, clip.id, (p) => ({ ...p, params: { ...p.params, [key]: value } })));
  const react = clip.payload.react;
  const setReact = (band: AudioBand | "", amount = react?.amount ?? 0.7) =>
    editScene((s) =>
      setVfx(s, clip.id, ({ react: _old, ...p }) => {
        void _old;
        return band ? { ...p, react: { band, amount } } : p;
      })
    );
  const setLut = async (f: File | null) => {
    setNote(null);
    try {
      let ref: LocalMediaRef | null = null;
      if (f) {
        parseCube(await f.text());
        const rec = await getMediaStore().putMedia(f, { name: f.name, source: "upload", mime: "text/plain" });
        ref = { mediaId: rec.id, sha256: rec.sha256, durationMs: 0, mimeType: rec.mime };
      }
      editScene((s) =>
        setVfx(s, clip.id, ({ lut: _old, ...p }) => {
          void _old;
          return ref ? { ...p, lut: ref } : p;
        })
      );
    } catch (err) {
      setNote(err instanceof Error ? err.message : "This look could not be read.");
    }
  };
  return (
    <div className="space-y-2 border-t border-edge p-2">
      <p className="text-ink-muted">{def.note}.</p>
      {Object.entries(def.params).map(([key, p]) => {
        const v = clip.payload.params[key];
        if (p.kind === "number") return <Range key={key} label={p.label} value={Number(v)} min={p.min} max={p.max} step={p.step} disabled={!canEdit} onCommit={(n) => set(key, n)} />;
        if (p.kind === "text") return <Words key={key} label={p.label} value={String(v)} max={p.max} lines={p.lines} disabled={!canEdit} onCommit={(t) => set(key, t)} />;
        return <Pick key={key} label={p.label} value={String(v)} options={p.options} disabled={!canEdit} onChange={(c) => set(key, c)} />;
      })}
      {clip.payload.type === "grade" ? (
        <div className="flex items-center gap-1">
          <button type="button" className={btn} disabled={!canEdit} onClick={() => file.current?.click()}>
            <FileUp className="h-3 w-3" /> {clip.payload.lut ? "Change the .cube look" : "Add a .cube look"}
          </button>
          {clip.payload.lut ? (
            <button type="button" className={btn} disabled={!canEdit} onClick={() => void setLut(null)}>
              Remove it
            </button>
          ) : null}
          <input
            ref={file}
            type="file"
            accept=".cube"
            aria-label="Look file"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void setLut(f);
              e.target.value = "";
            }}
          />
        </div>
      ) : null}
      {note ? <p role="status" className="text-danger">{note}</p> : null}
      {def.reacts ? (
        <>
          <Pick label="Moves with the sound" value={react?.band ?? ""} options={[{ id: "", label: "No" }, ...AUDIO_BANDS]} disabled={!canEdit || (!hasSound && !react)} onChange={(b) => setReact(b as AudioBand | "")} />
          {react ? <Range label="How much" value={react.amount} min={0.05} max={1} step={0.05} disabled={!canEdit} onCommit={(n) => setReact(react.band, n)} /> : null}
        </>
      ) : null}
    </div>
  );
}

function Presenter({ avatar }: { avatar: AvatarProfile }) {
  const { scene, video, lesson, timeMs, setTimeMs, editScene, setVideo, canEdit } = useStudioScene();
  const [intensity, setIntensity] = useState(1);
  if (!scene) return null;
  const on = actingClip(scene);
  const acting = on?.payload ?? DEFAULT_ACTING;
  const set = (patch: Partial<ActingClipPayload>) => editScene((s) => setActing(s, { ...acting, ...patch }));
  const marks = moodMarkers(scene);
  const now = [...marks].reverse().find((m) => m.timeMs <= timeMs)?.payload.mood ?? "neutral";
  const segments = lesson?.concepts.find((c) => c.id === scene.conceptId)?.videoMeta?.scriptSegments ?? [];
  return (
    <Section title="Presenter">
      <Check label="Speak, blink, breathe and look around with the voice" checked={!!on} disabled={!canEdit} onChange={(v) => editScene((s) => setActing(s, v ? startActing(video.scenes) : null))} />
      {on ? (
        <>
          <p className="text-ink-muted">The kit&apos;s Cartoon pictures and avatars with a 3D model move their lips. A picture of a real person only sways and breathes: its face is never changed.</p>
          <Pick
            label="Lips follow"
            value={acting.lipSync}
            options={[
              { id: "auto", label: "Automatic (words, else loudness)" },
              { id: "viseme", label: "The words" },
              { id: "amplitude", label: "The loudness of the voice" },
            ]}
            disabled={!canEdit}
            onChange={(lipSync) => set({ lipSync })}
          />
          <Pick
            label="Acting style"
            value={acting.style}
            options={TALK_STYLES.map((id) => ({ id, label: TALK_PRESETS[id].label }))}
            disabled={!canEdit}
            onChange={(style) => set({ style })}
          />
          <p className="text-ink-muted">{talkPreset(acting.style, acting.sharedMoves).hint}. Also on the presenter&apos;s right-click menu.</p>
          <Check label="Each style has its own hands and face" checked={!acting.sharedMoves} disabled={!canEdit} onChange={(own) => setVideo({ ...video, scenes: setOwnMoves(video.scenes, own) })} />
          <p className="text-ink-muted">Off shows all the styles as they were before, with the gestures they shared. It changes the whole lesson.</p>
          <Range label="How much it moves" value={acting.idle} min={0} max={1} step={0.05} disabled={!canEdit} onCommit={(idle) => set({ idle })} />
          <SceneVoiceMotion value={acting.motion} avatar={avatar} disabled={!canEdit} onChange={(motion) => set({ motion })} />
          <Pick label="Picture-in-picture frame" value={acting.frame} options={FRAMES} disabled={!canEdit} onChange={(frame) => set({ frame })} />
          <Check label="Shadow behind the presenter" checked={acting.groundShadow} disabled={!canEdit} onChange={(groundShadow) => set({ groundShadow })} />
          <div>
            <p className="mb-1 text-ink-muted">Mood from the playhead on</p>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Mood">
              {MOODS.map((m) => (
                <button key={m.id} type="button" className={pressed(now === m.id)} aria-pressed={now === m.id} disabled={!canEdit} onClick={() => editScene((s) => setMoodAt(s, timeMs, m.id as Mood, intensity))}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          <Range label="Strength of the next mood" value={intensity} min={0.1} max={1} step={0.1} disabled={!canEdit} onCommit={setIntensity} />
          {segments.length ? (
            <button type="button" className={btn} disabled={!canEdit} title="Replaces this scene's moods" onClick={() => editScene((s) => moodsFromScript(s, segments))}>
              Take the moods from the script
            </button>
          ) : null}
          {marks.length ? (
            <ul className="space-y-0.5" aria-label="Moods of the scene">
              {marks.map((m) => (
                <li key={m.id} className="flex items-center gap-1">
                  <button type="button" className="flex-1 truncate text-left text-ink hover:underline" onClick={() => setTimeMs(m.timeMs)}>
                    <span className="font-mono text-ink-muted">{formatTimecode(m.timeMs)}</span> {m.label} · {Math.round(m.payload.intensity * 100)}%
                  </button>
                  <button type="button" className="p-1 text-ink-muted hover:text-ink" disabled={!canEdit} aria-label={`Delete mood ${m.label} at ${formatTimecode(m.timeMs)}`} onClick={() => editScene((s) => removeMarker(s, m.id))}>
                    <Trash2 className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </Section>
  );
}

function Subtitles() {
  const { scene, timeMs, editScene, canEdit } = useStudioScene();
  const tracks = scene?.tracks.filter((t) => t.kind === "caption") ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const track = tracks.find((t) => t.id === picked) ?? tracks[0];
  if (!track)
    return (
      <Section title="Subtitles">
        <p className="text-ink-muted">This scene has no captions. Make or import them in the Captions panel.</p>
      </Section>
    );
  const look = captionLookOf(track) ?? { presetId: "studio" };
  const style = resolveSubtitleStyle(look);
  const save = (next: CaptionLook) => editScene((s) => ({ ...s, tracks: s.tracks.map((t) => (t.id === track.id ? ({ ...t, captionLook: next } as Track) : t)) }));
  const set = (patch: Partial<SubtitleStyle>) => save({ ...look, ...patch } as CaptionLook);
  const cue = track.clips.find((c) => timeMs >= c.startMs && timeMs < clipEnd(c));
  const place = cue?.captionPlace;
  const setPlace = (p: { x: number; y: number } | undefined) =>
    cue &&
    editScene((s) =>
      updateClip(s, cue.id, ({ captionPlace: _old, ...c }) => {
        void _old;
        return (p ? { ...c, captionPlace: p } : c) as Clip;
      })
    );
  return (
    <Section title="Subtitles">
      {tracks.length > 1 ? <Pick label="Caption track" value={track.id} options={tracks.map((t) => ({ id: t.id, label: t.name }))} onChange={setPicked} /> : null}
      <div className="grid grid-cols-2 gap-1" role="group" aria-label="Subtitle style">
        {SUBTITLE_PRESETS.map((p) => (
          <button key={p.id} type="button" className={`${pressed(look.presetId === p.id)} justify-center`} aria-pressed={look.presetId === p.id} title={p.note} disabled={!canEdit} onClick={() => save({ presetId: p.id })}>
            {p.label}
          </button>
        ))}
      </div>
      {look.presetId !== "studio" ? (
        <>
          <Range label="Size" value={style.sizeScale} min={0.5} max={2.5} step={0.05} unit="×" disabled={!canEdit} onCommit={(sizeScale) => set({ sizeScale })} />
          <Range label="Weight" value={style.fontWeight} min={300} max={900} step={100} disabled={!canEdit} onCommit={(fontWeight) => set({ fontWeight })} />
          <Words label="Font (empty uses the preset's)" value={style.fontFamily} max={80} disabled={!canEdit} onCommit={(fontFamily) => set({ fontFamily: fontFamily.replace(/["\\;{}]/g, "").trim() })} />
          <div className="grid grid-cols-2 gap-2">
            <Pick label="Text" value={style.textColor} options={COLORS} disabled={!canEdit} onChange={(textColor) => set({ textColor })} />
            <Pick label="Word being said" value={style.activeColor} options={COLORS} disabled={!canEdit} onChange={(activeColor) => set({ activeColor })} />
            <Pick label="Background" value={style.pillColor} options={COLORS} disabled={!canEdit} onChange={(pillColor) => set({ pillColor, ...(pillColor !== "none" && !style.pillOpacity ? { pillOpacity: 0.7 } : {}) })} />
            <Pick label="Outline" value={style.strokeColor} options={COLORS} disabled={!canEdit} onChange={(strokeColor) => set({ strokeColor })} />
          </div>
          <Range label="Background opacity" value={style.pillOpacity} min={0} max={1} step={0.05} disabled={!canEdit} onCommit={(pillOpacity) => set({ pillOpacity })} />
          <Range label="Outline width" value={style.strokeWidth} min={0} max={0.3} step={0.01} disabled={!canEdit} onCommit={(strokeWidth) => set({ strokeWidth })} />
          <Range label="Shadow" value={style.shadow} min={0} max={1} step={0.05} disabled={!canEdit} onCommit={(shadow) => set({ shadow })} />
          <Range label="Words still to come" value={style.upcomingOpacity} min={0} max={1} step={0.05} disabled={!canEdit} onCommit={(upcomingOpacity) => set({ upcomingOpacity })} />
          <Pick
            label="Curve of the move"
            value={style.curve}
            options={[
              { id: "linear", label: "Even" },
              { id: "ease-out", label: "Slows at the end" },
              { id: "ease-in-out", label: "Slow, fast, slow" },
              { id: "brand", label: "Brand" },
              { id: "spring", label: "Spring" },
            ]}
            disabled={!canEdit}
            onChange={(curve) => set({ curve })}
          />
          <Range label="Length of the move" value={style.moveMs} min={0} max={1000} step={20} unit=" ms" disabled={!canEdit} onCommit={(moveMs) => set({ moveMs })} />
          {cue ? (
            <div className="space-y-1 rounded border border-edge p-2">
              <p className="text-ink-muted">
                Place of this line only: <span dir="auto" className="text-ink">{cue.kind === "caption" ? (cue as Clip<"caption">).payload.text.slice(0, 60) : ""}</span>
              </p>
              <Check label="Choose its place (otherwise it keeps clear of the face and the lower third)" checked={!!place} disabled={!canEdit} onChange={(v) => setPlace(v ? { x: 50, y: 80 } : undefined)} />
              {place ? (
                <>
                  <Range label="Across" value={place.x} min={0} max={100} step={1} unit="%" disabled={!canEdit} onCommit={(x) => setPlace({ ...place, x })} />
                  <Range label="Down" value={place.y} min={0} max={100} step={1} unit="%" disabled={!canEdit} onCommit={(y) => setPlace({ ...place, y })} />
                </>
              ) : null}
            </div>
          ) : (
            <p className="text-ink-muted">Put the playhead on a line to choose a place for it alone.</p>
          )}
        </>
      ) : null}
    </Section>
  );
}

function SceneChange() {
  const { scene, video, setVideo, setTimeMs, canEdit } = useStudioScene();
  if (!scene) return null;
  const first = video.scenes[0]?.id === scene.id;
  const tr = scene.transitionIn;
  const set = (type: TransitionType, durationMs = tr?.durationMs || 500, scope = tr?.scope ?? "scene") =>
    setVideo(
      updateScene(video, scene.id, ({ transitionIn: _old, ...s }) => {
        void _old;
        return type === "cut" ? s : { ...s, transitionIn: { type, durationMs, scope, ...(scope === "layers" ? { layerIds: tr?.layerIds?.length ? tr.layerIds : ["diagram"] } : {}) } };
      })
    );
  return (
    <Section title="How this scene comes in" open={!!tr}>
      {first ? (
        <p className="text-ink-muted">The first scene has nothing before it.</p>
      ) : (
        <>
          <Pick label="Change" value={tr?.type ?? "cut"} options={TRANSITION_TYPES.map((id) => ({ id, label: TRANSITIONS[id] }))} disabled={!canEdit} onChange={(t) => set(t)} />
          {tr ? (
            <>
              <Range label="Length" value={tr.durationMs} min={100} max={2000} step={50} unit=" ms" disabled={!canEdit} onCommit={(ms) => set(tr.type, ms)} />
              <Pick
                label="What changes"
                value={tr.scope}
                options={[
                  { id: "scene", label: "The whole picture" },
                  { id: "layers", label: "Only the text box; the rest stays" },
                ]}
                disabled={!canEdit}
                onChange={(scope) => set(tr.type, tr.durationMs, scope)}
              />
              <button type="button" className={btn} onClick={() => setTimeMs(tr.durationMs / 2)}>
                <Crosshair className="h-3 w-3" /> Show its middle
              </button>
            </>
          ) : null}
        </>
      )}
    </Section>
  );
}

const GREEN = { keyColorHex: "#00B140", tolerance: 0.3, softness: 0.15, spillSuppression: 0.5 };

function MediaFrame() {
  const { scene, timeMs, editScene, canEdit } = useStudioScene();
  const hit = scene ? clipsAt(scene, timeMs).reverse().find((x) => x.clip.kind === "media") : null;
  if (!hit) return null;
  const clip = hit.clip;
  const look = clip.mediaLook ?? { frame: "none" as const, shadow: false };
  const set = (patch: Partial<typeof look>) => editScene((s) => updateClip(s, clip.id, (c) => ({ ...c, mediaLook: { ...look, ...patch } }) as Clip));
  const chroma = look.chroma;
  return (
    <Section title="Video or picture at the playhead">
      <Pick label="Frame" value={look.frame} options={FRAMES} disabled={!canEdit} onChange={(frame) => set({ frame })} />
      <Check label="Shadow" checked={look.shadow} disabled={!canEdit} onChange={(shadow) => set({ shadow })} />
      <Check label="Remove a green screen" checked={!!chroma} disabled={!canEdit} onChange={(v) => set({ chroma: v ? GREEN : undefined })} />
      {chroma ? (
        <>
          <label className="block">
            <span className="text-ink-muted">Color to remove</span>
            <input type="color" aria-label="Color to remove" className={field} value={chroma.keyColorHex.toLowerCase()} disabled={!canEdit} onChange={(e) => set({ chroma: { ...chroma, keyColorHex: e.target.value.toUpperCase() } })} />
          </label>
          <Range label="Tolerance" value={chroma.tolerance} min={0} max={1} step={0.01} disabled={!canEdit} onCommit={(tolerance) => set({ chroma: { ...chroma, tolerance } })} />
          <Range label="Edge softness" value={chroma.softness} min={0} max={1} step={0.01} disabled={!canEdit} onCommit={(softness) => set({ chroma: { ...chroma, softness } })} />
          <Range label="Clean the edge color" value={chroma.spillSuppression} min={0} max={1} step={0.05} disabled={!canEdit} onCommit={(spillSuppression) => set({ chroma: { ...chroma, spillSuppression } })} />
        </>
      ) : null}
    </Section>
  );
}
