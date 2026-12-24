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
import { RIG_CHANGED_EVENT, rigSourceFor, type RigSource } from "@/lib/avatars/rigStore";
import type { Seen } from "@/lib/avatars/handsInFrame";
import { roomAround } from "@/lib/avatars/rigFraming";
import type { RigPlayer } from "@/lib/avatars/rigPlayer";
import { LIGHTING_CHANGED_EVENT, lightingFor, type RigLighting } from "@/lib/avatars/rigLighting";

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

function loadPlayer(rig: RigSource): Promise<RigPlayer | null> {
  if (!players.has(rig.key)) {
    players.set(
      rig.key,
      (async () => {
        const file = await rig.load();
        if (!file) return null;
        const { RigPlayer } = await import("@/lib/avatars/rigPlayer");
        return RigPlayer.load(file);
      })().catch(() => null)
    );
  }
  return players.get(rig.key)!;
}

export interface PresenterPerformance {
  pose: PresenterPose | null;
  rig: React.ReactNode | null;
  /** The script frame for a kit Cartoon picture's own face; null when the picture's face stays still. */
  face: Frame | null;
  /** The script's time of that frame, for what a picture moves by itself. */
  timeMs?: number;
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

  const rig = avatar && mediaId ? rigSourceFor(avatar, getMediaStore) : null;
  const rigId = rig?.key ?? null;
  const rigNow = React.useRef(rig);
  rigNow.current = rig;
  React.useEffect(() => {
    if (!rigId || !rigNow.current) return;
    let live = true;
    void loadPlayer(rigNow.current).then((p) => live && setPlayer({ id: rigId, p }));
    return () => {
      live = false;
    };
  }, [rigId, rigVersion]);

  if (!hit || !avatar || !script || script.id !== mediaId || !script.s) return null;
  const { delivery } = personaFor(avatar);
  const visible = hit.clip.payload.visibleParts ?? delivery.visibleParts;
  const frame = visibleFrame(script.s, hit.scriptMs, visible, hit.clip.payload.emotions ?? delivery.emotions);
  const p = rigId && player?.id === rigId ? player.p : null;
  if (p) return { pose: null, rig: <RigView player={p} frame={frame} visible={visible} avatarId={avatar.id} />, face: null };
  const face = faceMapFor(avatar);
  if (face) return { pose: bodyPose(frame, face.planted), rig: null, face: frame, timeMs: hit.scriptMs };
  return { pose: presenterPose(frame), rig: null, face: null };
}

/** The avatar's lighting on this device, kept current when it is edited anywhere in the studio. */
export function useAvatarLighting(avatarId: string | undefined): RigLighting | null {
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    const on = (e: Event) => {
      if (!avatarId || (e as CustomEvent<string>).detail === avatarId) setVersion((v) => v + 1);
    };
    window.addEventListener(LIGHTING_CHANGED_EVENT, on);
    return () => window.removeEventListener(LIGHTING_CHANGED_EVENT, on);
  }, [avatarId]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- version re-reads the stored value
  return React.useMemo(() => (avatarId ? lightingFor(avatarId) : null), [avatarId, version]);
}

/** The posed model, drawn into the presenter's box at its size, lit with the avatar's lighting. */
export function RigView({ player, frame, visible, avatarId }: { player: RigPlayer; frame: Frame; visible: VisibleParts; avatarId?: string }) {
  const host = React.useRef<HTMLDivElement>(null);
  const lighting = useAvatarLighting(avatarId);
  React.useEffect(() => {
    const el = host.current;
    const canvas = player.canvas as HTMLCanvasElement;
    if (!el || !(canvas instanceof HTMLCanvasElement)) return;
    canvas.style.position = "absolute";
    canvas.style.maxWidth = "none";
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
    let seen: Seen | undefined;
    if (r.width > 0 && r.height > 0) {
      const room = roomAround(visible, r.width / r.height);
      player.resize(r.width * dpr, r.height * dpr, room);
      const canvas = player.canvas as HTMLCanvasElement;
      Object.assign(canvas.style, { left: `${-room.side * 100}%`, top: `${-room.top * 100}%`, width: `${(1 + room.side * 2) * 100}%`, height: `${(1 + room.top) * 100}%` });
      const s = el.closest("[data-stage-frame]")?.getBoundingClientRect();
      if (s) seen = { left: (s.left - r.left) / r.width, right: (s.right - r.left) / r.width, top: (s.top - r.top) / r.height, bottom: Math.min(1, (s.bottom - r.top) / r.height) };
    }
    if (lighting) player.setLighting(lighting);
    player.render(frame, visible, seen);
  });
  return <div ref={host} className="relative h-full w-full" aria-label="Rigged model playing the animation script" />;
}
