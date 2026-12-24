/**
 * Plays a source's animation scripts, or its live acting, on the presenter, for the video export: loads each script
 * once, and the avatar's rigged model when it has one on this device. With a model, each frame is
 * the posed model's picture; without one, a kit Cartoon picture moves its lips, eyelids and head,
 * and any other picture follows the head and body as a whole.
 * See docs/Motion-Capture.md#on-the-timeline-and-in-the-export.
 */
import type { AnimationScript, EmotionSettings, VisibleParts } from "@/types/animationScript";
import type { LocalMediaRef } from "@/types/timeline";
import type { PresenterPerformer } from "@/lib/export/frame";
import { performanceAtSec, type ExportSource } from "@/lib/export/source";
import { parseAnimationScript, type Frame } from "./animationScript";
import type { SceneState } from "@/types/cinema";
import { channelsWithMood } from "@/lib/cinema/avatar";
import type { Seen } from "./handsInFrame";
import { roomAround, type Room } from "./rigFraming";
import { bodyPose, onlyVisible, presenterPose, visibleFrame } from "./performance";

export interface Renderer {
  resize(width: number, height: number, room?: Room): void;
  render(frame: Frame, visible: VisibleParts, seen?: Seen): CanvasImageSource & { width: number; height: number };
}

/** Draws a kit Cartoon picture with the face of a frame, at a time of its script or, in live acting, of the video (PictureFacePlayer). */
export interface FaceRenderer {
  readonly map?: { planted?: boolean };
  render(frame: Frame, timeMs: number): CanvasImageSource & { width: number; height: number };
}

/**
 * A performer from loaded scripts (by media id), an optional model renderer and an optional
 * picture-face renderer, used when there is no model. Pure, so it is tested without files or WebGL.
 */
export function makePerformer(scripts: Map<string, AnimationScript>, avatarParts: VisibleParts, rig: Renderer | null, face: FaceRenderer | null = null, avatarEmotions?: EmotionSettings): PresenterPerformer {
  return {
    model: !!rig,
    at(source: ExportSource, t: number, box: { w: number; h: number; seen?: Seen }, scene?: SceneState) {
      const sec = scene ? null : performanceAtSec(source, t);
      const hit = scene?.performance ?? (sec && { assetId: sec.performance.media.mediaId, scriptMs: sec.scriptMs, visibleParts: sec.performance.visibleParts, emotions: sec.performance.emotions });
      const script = hit ? scripts.get(hit.assetId) : undefined;
      const visible = hit?.visibleParts ?? avatarParts;
      let frame: Frame;
      if (hit && script) frame = visibleFrame(script, hit.scriptMs, visible, hit.emotions ?? avatarEmotions);
      else if (scene?.avatar) {
        // A plain picture cannot strike a pose, so it keeps the small natural moves. A designed one poses, softly.
        const own = rig ? undefined : face ? (face.map?.planted ? scene.avatar.soft : undefined) : scene.avatar.flat;
        const live = own ? { ...scene.avatar, channels: own } : scene.avatar;
        frame = onlyVisible(channelsWithMood(live, avatarEmotions), visible);
      }
      else return null;
      if (rig) {
        // Arms reach past the presenter's box to the sides and above it. Under it nothing is drawn.
        const room = roomAround(visible, box.w / box.h);
        const seen = box.seen && { ...box.seen, bottom: Math.min(1, box.seen.bottom) };
        rig.resize(box.w, box.h, room);
        const image = rig.render(frame, visible, seen);
        return { image, width: image.width, height: image.height, room };
      }
      if (face) {
        const image = face.render(frame, hit && script ? hit.scriptMs : t * 1000);
        return { pose: bodyPose(frame, face.map?.planted), picture: { image, width: image.width, height: image.height } };
      }
      return { pose: presenterPose(frame) };
    },
  };
}

/** Loads the scripts a source uses. A script missing from this device is skipped (the presenter stays still). */
export async function loadSourceScripts(
  source: ExportSource,
  resolveMedia: (ref: LocalMediaRef) => Promise<Blob | null>
): Promise<Map<string, AnimationScript>> {
  const out = new Map<string, AnimationScript>();
  for (const p of source.performances ?? []) {
    if (out.has(p.media.mediaId)) continue;
    try {
      const blob = await resolveMedia(p.media);
      if (blob) out.set(p.media.mediaId, parseAnimationScript(JSON.parse(await blob.text())));
    } catch {
      /* unreadable script: skipped */
    }
  }
  return out;
}
