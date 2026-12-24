/**
 * The rigged model (.glb) each avatar plays animation scripts with, kept on this device: the
 * file in the local media store and a small map from avatar id to file in localStorage. Nothing
 * goes to Firestore, like recordings. The kit's Cartoon avatar comes with a model of its own, built
 * by scripts/character, and plays it until another is chosen.
 * See docs/Motion-Capture.md#playing-it-on-a-model and docs/Character-Model.md.
 */
import type { AvatarProfile } from "@/types/avatar";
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

/** Models that ship with the studio, by the kit picture they were built from. */
export const KIT_MODELS: Record<string, string> = {
  "/brand-kit/derived/presenters/studio-cartoon.webp": "/brand-kit/derived/models/studio-cartoon.glb",
};

/** Where an avatar's model comes from. `key` changes when the model does. */
export interface RigSource {
  key: string;
  name: string;
  load(): Promise<Blob | null>;
}

/** The avatar's own model on this device, or the one its kit picture comes with. */
export function rigSourceFor(
  avatar: Pick<AvatarProfile, "id" | "kind" | "portrait" | "imageUrl" | "design">,
  store: () => MediaStore,
  storage: Pick<Storage, "getItem"> = localStorage
): RigSource | null {
  const own = rigFor(avatar.id, storage);
  if (own) return { key: own.sha256, name: own.name, load: async () => (await store().getMedia(own.mediaId))?.blob ?? null };
  if (avatar.kind !== "secondary-cartoon-3d" || avatar.portrait || avatar.design || !avatar.imageUrl || !Object.hasOwn(KIT_MODELS, avatar.imageUrl)) return null;
  const url = KIT_MODELS[avatar.imageUrl];
  return {
    key: url,
    name: "The Cartoon avatar's own model",
    load: async () => {
      const res = await fetch(url);
      return res.ok ? res.blob() : null;
    },
  };
}

export async function setRig(store: MediaStore, avatarId: string, file: File, storage: Storage2 = localStorage): Promise<AvatarRig> {
  const rec = await store.putMedia(file, { name: file.name, source: "upload", mime: "model/gltf-binary" });
  const rig: AvatarRig = { mediaId: rec.id, sha256: rec.sha256, name: file.name };
  storage.setItem(RIGS_STORAGE_KEY, JSON.stringify({ ...readRigs(storage), [avatarId]: rig }));
  changed(avatarId);
  return rig;
}

/** Gives one avatar the model of another, or none when that one has none. The file is shared, not copied. */
export function copyRig(fromId: string, toId: string, storage: Storage2 = localStorage): void {
  const all = readRigs(storage);
  if (all[fromId]) all[toId] = all[fromId];
  else delete all[toId];
  storage.setItem(RIGS_STORAGE_KEY, JSON.stringify(all));
  changed(toId);
}

/** Forgets an avatar's model and deletes its file, unless another avatar still plays it. */
export async function deleteRig(store: MediaStore, avatarId: string, storage: Storage2 = localStorage): Promise<void> {
  const rig = rigFor(avatarId, storage);
  if (!rig) return;
  clearRig(avatarId, storage);
  if (!Object.values(readRigs(storage)).some((r) => r.mediaId === rig.mediaId)) await store.deleteMedia(rig.mediaId);
}

export function clearRig(avatarId: string, storage: Storage2 = localStorage): void {
  const all = readRigs(storage);
  delete all[avatarId];
  storage.setItem(RIGS_STORAGE_KEY, JSON.stringify(all));
  changed(avatarId);
}
