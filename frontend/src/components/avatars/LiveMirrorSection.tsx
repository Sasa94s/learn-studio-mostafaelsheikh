"use client";

import React from "react";
import { Square, Video } from "lucide-react";
import { MediaBox } from "@/components/workspace/MediaBox";
import type { AvatarProfile } from "@/types/avatar";
import type { VisibleParts } from "@/types/animationScript";
import { getMediaStore } from "@/lib/media/localStore";
import { VISIBLE_PARTS, partOf, type Frame } from "@/lib/avatars/animationScript";
import { KIT_SECONDARY_AVATAR_ID } from "@/lib/avatars/library";
import type { LiveMirror, LiveMirrorState } from "@/lib/avatars/liveMirror";
import { bodyPose, poseTransform } from "@/lib/avatars/performance";
import { personaFor } from "@/lib/avatars/persona";
import { faceMapFor } from "@/lib/avatars/pictureFace";
import { RIG_CHANGED_EVENT, rigSourceFor } from "@/lib/avatars/rigStore";
import type { RigPlayer } from "@/lib/avatars/rigPlayer";
import { AvatarPortraitView } from "./AvatarPortraitView";
import { ScriptFigure } from "./ScriptFigure";
import { RigView } from "./usePresenterPerformance";

const btn = "inline-flex items-center gap-1 rounded border border-edge px-2 py-1 text-ink hover:border-accent disabled:opacity-40";

/** Its own copy of the avatar's rigged model, so it never takes the canvas the stage is using. */
function useOwnRig(avatar: AvatarProfile | undefined): RigPlayer | null {
  const [version, setVersion] = React.useState(0);
  const [player, setPlayer] = React.useState<RigPlayer | null>(null);
  React.useEffect(() => {
    const on = () => setVersion((v) => v + 1);
    window.addEventListener(RIG_CHANGED_EVENT, on);
    return () => window.removeEventListener(RIG_CHANGED_EVENT, on);
  }, []);
  React.useEffect(() => {
    const rig = avatar ? rigSourceFor(avatar, getMediaStore) : null;
    if (!rig) return;
    let live = true;
    let own: RigPlayer | null = null;
    void (async () => {
      const file = await rig.load();
      if (!file || !live) return;
      const { RigPlayer } = await import("@/lib/avatars/rigPlayer");
      const p = await RigPlayer.load(file);
      if (!live) return p.dispose();
      own = p;
      setPlayer(p);
    })().catch(() => undefined); // an unreadable model: the picture or the figure moves instead
    return () => {
      live = false;
      setPlayer(null);
      own?.dispose();
    };
  }, [avatar, version]);
  return player;
}

function cameraError(e: unknown): string {
  const name = (e as Error)?.name;
  if (name === "NotAllowedError") return "The camera is blocked. Allow it for the studio, then try again.";
  if (name === "NotFoundError") return "No camera was found.";
  if (name === "NotReadableError") return "Another app is using the camera.";
  return e instanceof Error ? e.message : String(e);
}

interface Props {
  avatars: AvatarProfile[];
  defaultVisible: VisibleParts;
  /** The camera or the tracker is busy with something else. */
  blocked: boolean;
}

/** The camera drives an avatar live. Nothing is recorded. See docs/Motion-Capture.md#live-from-the-camera. */
export function LiveMirrorSection({ avatars, defaultVisible, blocked }: Props) {
  const [avatarId, setAvatarId] = React.useState(() => (avatars.some((a) => a.id === KIT_SECONDARY_AVATAR_ID) ? KIT_SECONDARY_AVATAR_ID : (avatars[0]?.id ?? "")));
  const [phase, setPhase] = React.useState<"off" | "starting" | "on">("off");
  const [state, setState] = React.useState<LiveMirrorState | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const video = React.useRef<HTMLVideoElement>(null);
  /** Ends whatever is running: the camera, the tracker, or a start that has not finished. */
  const end = React.useRef<(() => void) | null>(null);

  const stop = React.useCallback(() => {
    end.current?.();
    end.current = null;
    setPhase("off");
    setState(null);
  }, []);
  React.useEffect(() => () => end.current?.(), []);

  const start = async () => {
    setError(null);
    setPhase("starting");
    let stream: MediaStream | null = null;
    let mirror: LiveMirror | null = null;
    let ended = false;
    const finish = () => {
      ended = true;
      mirror?.stop();
      stream?.getTracks().forEach((t) => t.stop());
      if (video.current) video.current.srcObject = null;
    };
    end.current = finish;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot use the camera here.");
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }, audio: false });
      if (ended) return finish();
      const el = video.current;
      if (!el) return finish();
      el.srcObject = stream;
      await el.play();
      const [{ loadMotionTracker }, { startLiveMirror }] = await Promise.all([import("@/lib/avatars/motionTracker"), import("@/lib/avatars/liveMirror")]);
      const tracker = await loadMotionTracker();
      if (ended) return tracker.close();
      const fail = (e: unknown) => {
        if (ended) return;
        stop();
        setError(cameraError(e));
      };
      stream.getVideoTracks()[0]?.addEventListener("ended", () => fail(new Error("The camera was turned off.")));
      mirror = startLiveMirror(el, tracker, setState, fail);
      setPhase("on");
    } catch (e) {
      if (ended) return;
      stop();
      setError(cameraError(e));
    }
  };

  const avatar = avatars.find((a) => a.id === avatarId);
  const player = useOwnRig(avatar);
  const visible = avatar ? personaFor(avatar).delivery.visibleParts : defaultVisible;
  const parts = new Set(VISIBLE_PARTS[visible]);
  const frame: Frame = Object.fromEntries(
    Object.entries(state?.frame ?? {}).filter(([k]) => {
      const part = partOf(k);
      return part !== null && parts.has(part);
    })
  );
  const picture = !player && avatar && faceMapFor(avatar) ? avatar : null;

  return (
    <section className="space-y-2 rounded border border-line bg-ground p-2">
      <h5 className="font-semibold text-ink">Live from the camera</h5>
      <div className="flex flex-wrap items-center gap-2">
        <select value={avatarId} onChange={(e) => setAvatarId(e.target.value)} aria-label="Avatar that follows the camera" className="min-w-0 flex-1 rounded border border-edge bg-surface px-2 py-1 text-ink">
          {avatars.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        {phase === "off" ? (
          <button type="button" className={btn} disabled={blocked} onClick={() => void start()}>
            <Video className="h-3 w-3" /> Follow me live
          </button>
        ) : (
          <button type="button" className={btn} onClick={stop}>
            <Square className="h-3 w-3" /> {phase === "starting" ? "Starting… stop" : "Stop"}
          </button>
        )}
      </div>
      {error && <p className="text-danger">{error}</p>}
      {/* Always in the page, so the camera has somewhere to play while it starts. */}
      <div className={phase === "off" ? "hidden" : "grid grid-cols-2 gap-2"}>
        <div className="flex h-56 items-center">
          <MediaBox name="your camera" id="mirror-camera">
            <video ref={video} muted playsInline aria-label="Your camera" className="h-full w-full -scale-x-100 object-contain" />
          </MediaBox>
        </div>
        <div className="h-56 w-full overflow-hidden rounded bg-surface">
          {player ? (
            <RigView player={player} frame={frame} visible={visible} avatarId={avatarId} />
          ) : picture ? (
            <div className="h-full w-full" style={{ transform: poseTransform(bodyPose(frame, faceMapFor(picture)?.planted)), transformOrigin: "50% 100%" }}>
              <AvatarPortraitView avatar={picture} faceFrame={frame} className="h-full w-full" />
            </div>
          ) : (
            <ScriptFigure frame={frame} visible={visible} />
          )}
        </div>
      </div>
      {phase === "on" && state && (
        <p className="text-ink-muted" role="status">
          {state.seen.face ? "Face" : "No face"} · {state.seen.hands ? "hands" : "no hands"} · {state.seen.body ? "body" : "no body"} · {state.fps} pictures a second
        </p>
      )}
      <p className="text-ink-muted">
        {player
          ? "The avatar's 3D model follows your face, hands and body."
          : picture
            ? "This picture follows your lips, eyelids and head. Hands need a 3D model."
            : "This avatar has no 3D model on this device, so a figure shows the motion."}{" "}
        Nothing is recorded, and the camera picture stays on this device.
      </p>
    </section>
  );
}
