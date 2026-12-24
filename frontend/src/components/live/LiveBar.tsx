"use client";

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Coffee, Mic, MicOff, Square } from "lucide-react";
import type { AvatarProfile } from "@/types/avatar";
import type { BlueprintPreset } from "@/types/blueprint";
import type { StageTheme } from "@/types/theme";
import { formatDuration } from "@/components/recording/useRecording";
import { useStudioScene } from "@/components/timeline/useStudioScene";
import { loadActor, loadPerformer, mediaOnDevice } from "@/lib/avatars/loadPerformer";
import { PRIVATE_AVATAR_BLOCK, usesPrivateAvatar } from "@/lib/avatars/privateAvatars";
import { isPrivateAvatarId } from "@/lib/avatars/privateId";
import { KIT_AVATARS } from "@/lib/avatars/library";
import { loadStageAssets } from "@/lib/export/assets";
import { loadFonts, mixAudio } from "@/lib/export/encode";
import { prepareCinema } from "@/lib/cinema/prepare";
import { drawStageFrame } from "@/lib/export/frame";
import { frameSize } from "@/lib/export/presets";
import { exportSourceFor } from "@/lib/export/source";
import { sceneStarts } from "@/lib/timeline";
import { liveController } from "./liveController";

interface StageProps {
  preset: BlueprintPreset;
  avatar: AvatarProfile;
  /** The presenter's Cartoon version, who plays their part in an acted scene. */
  cartoon: AvatarProfile;
  stageTheme: StageTheme;
  theme: "light" | "dark";
  presenter: "primary" | "secondary";
  reducedMotion: boolean;
}

export function useLive() {
  return useSyncExternalStore(liveController.subscribe, liveController.getSnapshot, liveController.getServerSnapshot);
}

/** Hands the open project's stage to the live picture, and again after each change. Drawn like the video export, badge included. */
function useLiveStage(on: boolean, { preset, avatar: onStage, cartoon: ownCartoon, stageTheme, theme, presenter, reducedMotion }: StageProps) {
  // Put on stage during a live, a private avatar still never reaches the picture that is sent.
  const publicly = (a: AvatarProfile) => (isPrivateAvatarId(a.id) ? KIT_AVATARS.find((k) => k.kind === a.kind)! : a);
  const avatar = publicly(onStage);
  const cartoon = publicly(ownCartoon);
  const studio = useStudioScene();
  const lesson = useMemo(() => (studio.lesson ? { ...studio.lesson, video: studio.video } : null), [studio.lesson, studio.video]);
  const source = useMemo(() => {
    try {
      return exportSourceFor(lesson);
    } catch {
      return exportSourceFor(null);
    }
  }, [lesson]);
  const { scene, video, timeMs } = studio;
  const restSec = useMemo(() => {
    const i = scene ? video.scenes.findIndex((s) => s.id === scene.id) : -1;
    return ((i >= 0 ? sceneStarts(video)[i] : 0) + timeMs) / 1000;
  }, [scene, video, timeMs]);
  // The playhead moves often; the stage reads it without being built again.
  const rest = useRef(restSec);
  useEffect(() => {
    rest.current = restSec;
  }, [restSec]);

  useEffect(() => {
    if (!on) return;
    let gone = false;
    let close = () => {};
    void (async () => {
      await loadFonts(preset);
      const assets = await loadStageAssets(preset, avatar, theme, stageTheme);
      const performer = await loadPerformer(source, avatar, async () => assets.presenter).catch(() => null);
      const actor = await loadActor(source, cartoon, avatar).catch(() => null);
      const cinema = source.cinema ? await prepareCinema(source, preset, { live: true, voiceMotion: assets.voiceMotion }) : null;
      if (gone) return cinema?.dispose();
      close = () => cinema?.dispose();
      const { width, height } = frameSize(preset.primaryChar.aspectRatio, 1080);
      liveController.setStage({
        width,
        height,
        durationSec: source.durationSec,
        blocked: usesPrivateAvatar(preset) ? PRIVATE_AVATAR_BLOCK : undefined,
        get restSec() {
          return Math.min(rest.current, source.durationSec);
        },
        draw: (ctx, t) => drawStageFrame(ctx, preset, source, { ...assets, performer, actor, cinema }, t, { theme, presenter, reducedMotion }),
        audio: () => mixAudio({ source, resolveMedia: mediaOnDevice }),
      });
    })();
    return () => {
      gone = true;
      close();
    };
  }, [on, preset, avatar, cartoon, stageTheme, theme, presenter, reducedMotion, source]);
}

/** On screen for as long as a live runs, even with the panel closed or the interface hidden. */
export function LiveBar(props: StageProps) {
  const live = useLive();
  useLiveStage(live.phase !== "idle", props);
  const [now, setNow] = useState(0);
  const onAir = live.phase === "live";
  useEffect(() => {
    if (!onAir) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [onAir]);

  if (live.phase !== "live" && live.phase !== "starting" && live.phase !== "ending") return null;
  const up = live.outputs.filter((o) => o.state === "live").length;
  const trouble = live.outputs.some((o) => o.state === "reconnecting" || o.state === "failed" || o.behind);
  const { holding } = live.scene;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[90] flex justify-center" data-no-record>
      <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-danger bg-surface px-3 py-1 text-xs text-ink shadow-brand" role="status">
        <span className={`h-2 w-2 rounded-full bg-danger ${onAir ? "animate-pulse" : ""}`} aria-hidden />
        {live.phase === "starting" && <span>Starting the live…</span>}
        {live.phase === "ending" && <span>Ending the live on every platform…</span>}
        {onAir && (
          <>
            <span className="font-semibold">LIVE</span>
            <span className="font-mono">{formatDuration(Math.max(0, now - live.startedAt))}</span>
            <span className={trouble ? "text-danger" : "text-ink-muted"}>
              {up} of {live.outputs.length} connected
            </span>
            {live.hasMic && (
              <button
                type="button"
                aria-pressed={live.micMuted}
                aria-label={live.micMuted ? "Turn the microphone on" : "Mute the microphone"}
                onClick={() => liveController.toggleMic()}
                className={`rounded p-0.5 hover:bg-raised ${live.micMuted ? "text-danger" : ""}`}
              >
                {live.micMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              </button>
            )}
            <button
              type="button"
              aria-pressed={holding === "break"}
              title="Shows a break picture and turns the sound off"
              onClick={() => liveController.setScene({ holding: holding ? null : "break" })}
              className={`flex items-center gap-1 rounded px-1 py-0.5 hover:bg-raised ${holding ? "font-semibold text-danger" : ""}`}
            >
              <Coffee className="h-3.5 w-3.5" /> {holding ? "Back on air" : "Break"}
            </button>
            <button
              type="button"
              onClick={() => window.confirm("End the live on every platform?") && void liveController.end()}
              className="flex items-center gap-1 rounded px-1 py-0.5 text-danger hover:bg-raised"
            >
              <Square className="h-3.5 w-3.5 fill-current" /> End
            </button>
          </>
        )}
      </div>
    </div>
  );
}
