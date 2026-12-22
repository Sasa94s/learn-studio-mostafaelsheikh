/**
 * The rigged model (.glb) each avatar plays animation scripts with, kept on this device: the
 * file in the local media store and a small map from avatar id to file in localStorage. Nothing
 * goes to Firestore, like recordings. See docs/Motion-Capture.md#playing-it-on-a-model.
 */
import type { MediaStore } from "@/lib/media/localStore";

export const RIGS_STORAGE_KEY = "learn-studio.avatar-rigs.v1";
/** Sent on window when an avatar's model is set or removed, so open previews reload it. */
export const RIG_CHANGED_EVENT = "learn-studio:avatar-rig";

function changed(avatarId: string) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(RIG_CHANGED_EVENT, { detail: avatarId }));
}

export interface AvatarRig {
  mediaId: string;
  sha256: string;
  name: string;
}

type Storage2 = Pick<Storage, "getItem" | "setItem">;

export function readRigs(storage: Pick<Storage, "getItem"> = localStorage): Record<string, AvatarRig> {
  try {
    const data = JSON.parse(storage.getItem(RIGS_STORAGE_KEY) ?? "{}");
    if (!data || typeof data !== "object" || Array.isArray(data)) return {};
    const out: Record<string, AvatarRig> = {};
    for (const [id, r] of Object.entries(data as Record<string, AvatarRig>)) {
      if (r && typeof r.mediaId === "string" && typeof r.sha256 === "string") out[id] = { mediaId: r.mediaId, sha256: r.sha256, name: String(r.name ?? "model.glb") };
    }
    return out;
  } catch {
    return {};
  }
}

export function rigFor(avatarId: string, storage: Pick<Storage, "getItem"> = localStorage): AvatarRig | null {
  return readRigs(storage)[avatarId] ?? null;
}

export async function setRig(store: MediaStore, avatarId: string, file: File, storage: Storage2 = localStorage): Promise<AvatarRig> {
  const rec = await store.putMedia(file, { name: file.name, source: "upload", mime: "model/gltf-binary" });
  const rig: AvatarRig = { mediaId: rec.id, sha256: rec.sha256, name: file.name };
  storage.setItem(RIGS_STORAGE_KEY, JSON.stringify({ ...readRigs(storage), [avatarId]: rig }));
  changed(avatarId);
  return rig;
}

export function clearRig(avatarId: string, storage: Storage2 = localStorage): void {
  const all = readRigs(storage);
  delete all[avatarId];
  storage.setItem(RIGS_STORAGE_KEY, JSON.stringify(all));
  changed(avatarId);
}
