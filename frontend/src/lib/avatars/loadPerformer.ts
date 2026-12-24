/** Everything a render needs to make an avatar play a source's animation scripts. */
import type { AvatarProfile } from "@/types/avatar";
import type { LocalMediaRef } from "@/types/timeline";
import type { PresenterPerformer, StageAssets } from "@/lib/export/frame";
import type { ExportSource } from "@/lib/export/source";
import { loadPresenterPicture } from "@/lib/export/assets";
import { cartoonActs, presenterActs } from "@/lib/skits/scene";
import { actingClip } from "@/lib/cinema/timeline";
import { getMediaStore } from "@/lib/media/localStore";
import { loadSourceScripts, makePerformer } from "./performer";
import { personaFor } from "./persona";
import { faceMapFor, loadPictureFace } from "./pictureFace";
import { lightingFor } from "./rigLighting";
import { rigSourceFor } from "./rigStore";

/** A file of the timeline, from this device's media store. */
export const mediaOnDevice = async (ref: LocalMediaRef): Promise<Blob | null> => (await getMediaStore().getMedia(ref.mediaId))?.blob ?? null;

/**
 * The timeline's animation scripts on an avatar: its rigged model when this device has one, else
 * its picture. `presenter` gives the avatar's loaded picture; it is asked for only when needed.
 */
export async function loadPerformer(
  source: ExportSource,
  avatar: AvatarProfile,
  presenter: () => Promise<StageAssets["presenter"]>,
  resolveMedia: (ref: LocalMediaRef) => Promise<Blob | null> = mediaOnDevice
): Promise<PresenterPerformer | null> {
  const video = source.cinema?.video;
  const acts = !!video && (video.scenes.some(actingClip) || presenterActs(video));
  if (!source.performances?.length && !acts) return null;
  const rig = rigSourceFor(avatar, getMediaStore);
  const scripts = await loadSourceScripts(source, resolveMedia);
  let player = null;
  if (rig) {
    try {
      const file = await rig.load();
      if (file) player = await (await import("./rigPlayer")).RigPlayer.load(file);
      player?.setLighting(lightingFor(avatar.id));
    } catch {
      player = null; // the flat picture follows the script instead
    }
  }
  const faceMap = player ? null : faceMapFor(avatar);
  const picture = faceMap ? await presenter() : null;
  const face = faceMap && picture ? await loadPictureFace(picture.image, avatar.imageUrl, faceMap) : null;
  return makePerformer(scripts, personaFor(avatar).delivery.visibleParts, player, face, personaFor(avatar).delivery.emotions);
}

/**
 * The presenter's Cartoon version, ready to act, when an acted scene gives it a part and the stage
 * shows another avatar. Null means the presenter on the stage plays the part.
 */
export async function loadActor(source: ExportSource, cartoon: AvatarProfile, onStage: AvatarProfile, resolveMedia = mediaOnDevice): Promise<NonNullable<StageAssets["actor"]> | null> {
  const video = source.cinema?.video;
  if (!video || cartoon.id === onStage.id || !cartoonActs(video)) return null;
  const picture = await loadPresenterPicture(cartoon);
  return { ...picture, performer: await loadPerformer(source, cartoon, async () => picture.presenter, resolveMedia) };
}
