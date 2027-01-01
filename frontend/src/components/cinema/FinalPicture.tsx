"use client";

/**
 * The final picture over the stage: the same drawing the video export uses, at the playhead, so
 * effects, moving subtitles, the presenter's acting and scene changes are seen before exporting.
 * It never takes the pointer, so the stage under it stays editable.
 */
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { AvatarProfile } from "@/types/avatar";
import type { BlueprintPreset } from "@/types/blueprint";
import type { StageTheme } from "@/types/theme";
import type { Motions } from "@/types/voiceMotion";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { loadActor, loadPerformer } from "@/lib/avatars/loadPerformer";
import { graphFor } from "@/lib/cinema/compositor";
import { cinemaKey, prepareCinema, type CinemaAssets } from "@/lib/cinema/prepare";
import { loadMotions, motionsKey } from "@/lib/voiceMotion/motions";
import { avatarVoiceMotion } from "@/lib/voiceMotion/settings";
import { nextPreviewScale, previewMode, subscribePreviewMode } from "@/lib/cinema/previewMode";
import { actingClip, captionLookOf, sceneIsCinematic } from "@/lib/cinema/timeline";
import { cartoonActs, presenterActs } from "@/lib/skits/scene";
import { loadStageAssets } from "@/lib/export/assets";
import { loadFonts } from "@/lib/export/encode";
import { phraseFontKey } from "@/lib/cinema/labels/fonts";
import { drawStageFrame, type PresenterPerformer, type StageAssets } from "@/lib/export/frame";
import { frameSize } from "@/lib/export/presets";
import { timelineExportSource } from "@/lib/export/source";
import { sceneStarts } from "@/lib/timeline";

interface Props {
  preset: BlueprintPreset;
  avatar: AvatarProfile;
  /** The presenter's Cartoon version, who plays their part in an acted scene. */
  cartoon: AvatarProfile;
  stageTheme: StageTheme;
  theme: "light" | "dark";
  presenter: "primary" | "secondary";
  reducedMotion: boolean;
  /** The Cinema panel is open: "auto" then shows the picture while paused too. */
  editing: boolean;
  /** The lesson preview is playing on the stage instead. */
  off: boolean;
}

export const usePreviewMode = () => useSyncExternalStore(subscribePreviewMode, previewMode, () => "auto" as const);

export function FinalPicture(props: Props) {
  const { scene, playing } = useStudioScene();
  const mode = usePreviewMode();
  const cinematic = sceneIsCinematic(scene) || !!scene?.transitionIn;
  const show = !!scene && !props.off && (mode === "on" || (mode === "auto" && (props.editing || !!scene.skit || !!scene.story || !!scene.walk || (playing && cinematic))));
  return show ? <Picture {...props} /> : null;
}

/** The value a resource was loaded for, so a late load for an older one is dropped. */
function useLoaded<T extends { dispose?(): void }>(key: string, load: () => Promise<T | null>): T | null {
  const [got, setGot] = useState<{ key: string; value: T | null } | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    let gone = false;
    let mine: T | null = null;
    loadRef
      .current()
      .catch(() => null)
      .then((value) => {
        mine = value;
        if (gone) value?.dispose?.();
        else setGot({ key, value });
      });
    return () => {
      gone = true;
      mine?.dispose?.();
    };
  }, [key]);
  // While the next one loads, the last one still shows, unless it holds files that were closed.
  return got && (got.key === key || !got.value?.dispose) ? got.value : null;
}

function Picture({ preset, avatar, cartoon, stageTheme, theme, presenter, reducedMotion }: Props) {
  const { lesson, video, scene, timeMs, playing } = useStudioScene();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const [boxWidth, setBoxWidth] = useState(0);

  const source = useMemo(() => {
    try {
      return lesson && video.scenes.length ? timelineExportSource({ ...lesson, video }) : null;
    } catch {
      return null;
    }
  }, [lesson, video]);

  const stageKey = JSON.stringify([avatar.id, avatar.updatedAt, theme, stageTheme.id, preset.droneDesign, preset.stageLayout?.components, preset.stageLayout?.droneStyleId, preset.stageLayout?.assets?.map((a) => [a.id, a.role])]);
  const stage = useLoaded<StageAssets & { dispose?(): void }>(stageKey, () => loadStageAssets(preset, avatar, theme, stageTheme));
  const filesKey = source ? cinemaKey(source, preset) : "";
  const files = useLoaded<CinemaAssets>(filesKey, async () => (source ? prepareCinema(source, preset, { live: true }) : null));
  const own = useMemo(() => avatarVoiceMotion(avatar), [avatar]);
  // Apart from the files: it can take seconds, and until then the last movement, or the simple one, plays.
  const motions = useLoaded<Motions & { dispose?(): void }>(source ? motionsKey(source, own) : "", async () => (source ? loadMotions(source, own) : null));
  const cinema = useMemo(() => files && { ...files, motions: motions ?? undefined }, [files, motions]);
  const actKey = JSON.stringify([avatar.id, source?.performances?.map((p) => p.media.mediaId), video.scenes.some((s) => actingClip(s)) || presenterActs(video), stage ? stageKey : ""]);
  const performer = useLoaded<PresenterPerformer & { dispose?(): void }>(actKey, async () => (source && stage ? loadPerformer(source, avatar, async () => stage.presenter) : null));
  const actorKey = JSON.stringify([cartoon.id, cartoon.updatedAt, avatar.id, cartoonActs(video), source?.performances?.map((p) => p.media.mediaId)]);
  const actor = useLoaded<NonNullable<StageAssets["actor"]> & { dispose?(): void }>(actorKey, async () => (source ? loadActor(source, cartoon, avatar) : null));
  const [fonts, setFonts] = useState(0);
  const fontKey = JSON.stringify([preset.dialogueTheme.arabicFont, preset.dialogueTheme.latinFont, preset.dialogueTheme.monoFont, preset.typography, video.scenes.flatMap((s) => s.tracks.map((t) => (t.kind === "caption" ? captionLookOf(t)?.fontFamily : undefined))).filter(Boolean), phraseFontKey(video)]);
  const presetRef = useRef(preset);
  presetRef.current = preset;
  const videoRef = useRef(video);
  videoRef.current = video;
  useEffect(() => {
    let live = true;
    void loadFonts(presetRef.current, videoRef.current).then(() => live && setFonts((n) => n + 1));
    return () => {
      live = false;
    };
  }, [fontKey]);

  useEffect(() => {
    const el = canvas.current?.parentElement;
    if (!el) return;
    const measure = () => setBoxWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Paused, the picture is as sharp as the screen; playing, as large as it can be drawn in time.
  const aspect = preset.primaryChar.aspectRatio;
  const full = Math.min(aspect === "16:9" ? 1920 : 1080, Math.max(320, Math.ceil((boxWidth * (typeof devicePixelRatio === "number" ? devicePixelRatio : 1)) / 160) * 160));
  const width = full * (playing ? scale : 1);
  const size = frameSize(aspect, aspect === "16:9" ? (width * 9) / 16 : width);

  const sceneStart = useMemo(() => {
    const i = scene ? video.scenes.findIndex((s) => s.id === scene.id) : -1;
    return i >= 0 ? sceneStarts(video)[i] : 0;
  }, [scene, video]);
  // The very end of the last scene shows nothing, so its last moment stays on.
  const t = source ? Math.min(sceneStart + Math.min(timeMs, (scene?.durationMs ?? 1) - 1), source.durationSec * 1000 - 1) / 1000 : 0;

  const pace = useRef({ sum: 0, n: 0 });
  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext("2d", { alpha: false });
    if (!cv || !ctx || !source || !stage || !boxWidth) return;
    let gone = false;
    const assets: StageAssets = { ...stage, performer, actor, cinema };
    const draw = () => {
      if (cv.width !== size.width || cv.height !== size.height) Object.assign(cv, size);
      const began = performance.now();
      try {
        drawStageFrame(ctx, preset, source, assets, t, { theme, presenter, reducedMotion });
        if (error) setError(null);
      } catch (err) {
        const why = err instanceof Error ? err.message : "The final picture could not be drawn.";
        if (why !== error) setError(why);
      }
      return performance.now() - began;
    };
    const took = draw();
    if (playing) {
      const p = pace.current;
      p.sum += took;
      if (++p.n >= 20) {
        const next = nextPreviewScale(scale, p.sum / p.n);
        pace.current = { sum: 0, n: 0 };
        if (next !== scale) setScale(next);
      }
    } else if (cinema) {
      // Paused on a video: its frame may still be on its way. The first wait can be for an older moment.
      const graph = graphFor(source, preset, size, t, cinema);
      if (graph?.scenes.some((s) => s.media.length))
        void cinema
          .load(graph)
          .then(() => cinema.load(graph))
          .then(() => void (gone || draw()));
    }
    return () => {
      gone = true;
    };
    // `size` follows `width` and `aspect`; `error` is only what the last drawing said.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, source, stage, performer, actor, cinema, preset, theme, presenter, reducedMotion, width, aspect, boxWidth, playing, fonts]);

  return (
    <div className="pointer-events-none absolute inset-0 z-[50]" data-final-picture={error ? "error" : stage ? "ready" : "loading"} data-voice-motion={motions?.size ? "model" : "simple"}>
      {/* A tall or square stage is narrower than its box, and centred in it, as the preview draws it. */}
      <canvas ref={canvas} className={`h-full w-full object-contain ${error || !stage ? "invisible" : ""}`} aria-label="Final picture of the scene" role="img" />
      {error ? <p className="absolute inset-x-0 bottom-0 bg-surface p-1 text-center text-[11px] text-danger">The final picture could not be drawn: {error}</p> : null}
    </div>
  );
}
