"use client";

/**
 * The timeline's animation script on the stage's presenter at the playhead: the posed rigged
 * model when the avatar has one on this device, otherwise a pose for its flat picture, with a
 * face frame when it is a kit Cartoon picture. The same rules as the video export (lib/avatars/performer.ts). See docs/Motion-Capture.md.
 */
import React from "react";
import type { Scene } from "@/types/timeline";
import type { AvatarProfile } from "@/types/avatar";
import type { AnimationScript, VisibleParts } from "@/types/animationScript";
import { getMediaStore } from "@/lib/media/localStore";
import { parseAnimationScript, type Frame } from "@/lib/avatars/animationScript";
import { bodyPose, performanceAt, presenterPose, visibleFrame, type PresenterPose } from "@/lib/avatars/performance";
import { faceMapFor } from "@/lib/avatars/pictureFace";
import { personaFor } from "@/lib/avatars/persona";
import { RIG_CHANGED_EVENT, rigFor } from "@/lib/avatars/rigStore";
import type { RigPlayer } from "@/lib/avatars/rigPlayer";

const scripts = new Map<string, Promise<AnimationScript | null>>();
const players = new Map<string, Promise<RigPlayer | null>>();

function loadScript(mediaId: string): Promise<AnimationScript | null> {
  if (!scripts.has(mediaId)) {
    scripts.set(
      mediaId,
      getMediaStore()
        .getMedia(mediaId)
        .then(async (m) => (m ? parseAnimationScript(JSON.parse(await m.blob.text())) : null))
        .catch(() => null)
    );
  }
  return scripts.get(mediaId)!;
}

function loadPlayer(mediaId: string): Promise<RigPlayer | null> {
  if (!players.has(mediaId)) {
    players.set(
      mediaId,
      (async () => {
        const m = await getMediaStore().getMedia(mediaId);
        if (!m) return null;
        const { RigPlayer } = await import("@/lib/avatars/rigPlayer");
        return RigPlayer.load(m.blob);
      })().catch(() => null)
    );
  }
  return players.get(mediaId)!;
}

export interface PresenterPerformance {
  pose: PresenterPose | null;
  rig: React.ReactNode | null;
  /** The script frame for a kit Cartoon picture's own face; null when the picture's face stays still. */
  face: Frame | null;
}

export function usePresenterPerformance(scene: Scene | null, timeMs: number, avatar: AvatarProfile | undefined, off: boolean): PresenterPerformance | null {
  const hit = scene && !off ? performanceAt(scene, timeMs) : null;
  const mediaId = hit?.clip.payload.script.mediaId ?? null;
  const [script, setScript] = React.useState<{ id: string; s: AnimationScript | null } | null>(null);
  const [rigVersion, setRigVersion] = React.useState(0);
  const [player, setPlayer] = React.useState<{ id: string; p: RigPlayer | null } | null>(null);

  React.useEffect(() => {
    if (!mediaId || script?.id === mediaId) return;
    let live = true;
    void loadScript(mediaId).then((s) => live && setScript({ id: mediaId, s }));
    return () => {
      live = false;
    };
  }, [mediaId, script?.id]);

  React.useEffect(() => {
    const on = () => setRigVersion((v) => v + 1);
    window.addEventListener(RIG_CHANGED_EVENT, on);
    return () => window.removeEventListener(RIG_CHANGED_EVENT, on);
  }, []);

  const rig = avatar && mediaId ? rigFor(avatar.id) : null;
  const rigId = rig?.mediaId ?? null;
  React.useEffect(() => {
    if (!rigId) return;
    let live = true;
    void loadPlayer(rigId).then((p) => live && setPlayer({ id: rigId, p }));
    return () => {
      live = false;
    };
  }, [rigId, rigVersion]);

  if (!hit || !avatar || !script || script.id !== mediaId || !script.s) return null;
  const visible = hit.clip.payload.visibleParts ?? personaFor(avatar).delivery.visibleParts;
  const frame = visibleFrame(script.s, hit.scriptMs, visible);
  const p = rigId && player?.id === rigId ? player.p : null;
  if (p) return { pose: null, rig: <RigView player={p} frame={frame} visible={visible} />, face: null };
  if (faceMapFor(avatar)) return { pose: bodyPose(frame), rig: null, face: frame };
  return { pose: presenterPose(frame), rig: null, face: null };
}

/** The posed model, drawn into the presenter's box at its size. */
export function RigView({ player, frame, visible }: { player: RigPlayer; frame: Frame; visible: VisibleParts }) {
  const host = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = host.current;
    const canvas = player.canvas as HTMLCanvasElement;
    if (!el || !(canvas instanceof HTMLCanvasElement)) return;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.objectFit = "contain";
    el.appendChild(canvas);
    return () => {
      if (canvas.parentElement === el) el.removeChild(canvas);
    };
  }, [player]);
  React.useEffect(() => {
    const el = host.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (r.width > 0 && r.height > 0) player.resize(r.width * dpr, r.height * dpr);
    player.render(frame, visible);
  });
  return <div ref={host} className="h-full w-full" aria-label="Rigged model playing the animation script" />;
}
