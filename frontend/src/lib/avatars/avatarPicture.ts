import type { AvatarProfile } from "@/types/avatar";
import { designUrls } from "./designer/draw";

/**
 * The picture an avatar shows, everywhere: the owner's own upload, or the design, or the kit's
 * image. A cut-out has nothing behind the person and is drawn whole; an upload fills its frame.
 */
export function avatarPicture(avatar: Pick<AvatarProfile, "portrait" | "design" | "imageUrl">): { src: string | undefined; cutout: boolean } {
  if (avatar.portrait) return { src: avatar.portrait.dataUrl, cutout: false };
  const src = avatar.design ? designUrls(avatar.design).whole : avatar.imageUrl;
  return { src, cutout: !!src };
}
