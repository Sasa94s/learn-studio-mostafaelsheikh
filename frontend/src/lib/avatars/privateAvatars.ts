/**
 * Private avatars: cartoons whose rights belong to others, kept for the owner's own previews and
 * experiments. Only the owner can see them, and nothing that uses one can be published or
 * exported, by anyone. The "private-" id says so wherever an avatar is named, so a preset can be
 * refused without loading the avatar. See docs/Private-Avatars.md.
 */
import type { AvatarPortrait, AvatarProfile } from "@/types/avatar";
import type { BlueprintPreset } from "@/types/blueprint";
import { DEFAULT_AVATAR_SELECTION, DEFAULT_FRAMING, newAvatarId, validateAvatar } from "./library";
import { isFaceMap } from "./pictureFace";
import { PRIVATE_AVATAR_PREFIX, isPrivateAvatarId } from "./privateId";

export { isPrivateAvatarId };

/** A new private cartoon. It starts empty: its picture is the one the owner picks. */
export function createPrivateAvatar(portrait?: AvatarPortrait, now = new Date().toISOString()): AvatarProfile {
  return {
    id: newAvatarId(PRIVATE_AVATAR_PREFIX),
    name: "Private cartoon",
    kind: "secondary-cartoon-3d",
    locked: false,
    portraitReferenceFile: portrait?.fileName ?? "private-cartoon.png",
    ...(portrait ? { portrait } : {}),
    framing: { ...DEFAULT_FRAMING },
    lookDescription: "",
    garmentLabel: "",
    garmentColorHex: "#2B2D2F",
    noGlassesEnforced: true,
    palette: "brand",
    updatedAt: now,
  };
}

/** Problems that stop a private avatar, or an archived one, from being saved. */
export function validatePrivateAvatar(a: AvatarProfile): string[] {
  const problems = validateAvatar(a);
  if (a.faceMap !== undefined && (!a.portrait || !isFaceMap(a.faceMap))) problems.push("The face map needs the avatar's own picture and its measured parts.");
  if (!isPrivateAvatarId(a.id)) problems.push("This is not a private avatar.");
  if (a.kind !== "secondary-cartoon-3d") problems.push("A private avatar is always a Cartoon avatar.");
  if (!a.portrait) problems.push("Browse for the cartoon's picture first.");
  if (a.imageUrl) problems.push("A private avatar uses its own picture, not a kit image.");
  return problems;
}

/** The private avatars in use now, and everything the archive holds, the latest first. */
export function splitPrivate(all: AvatarProfile[]): { current: AvatarProfile[]; archived: AvatarProfile[] } {
  return {
    current: all.filter((a) => !a.archive).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    archived: all.filter((a) => a.archive).sort((a, b) => b.archive!.at.localeCompare(a.archive!.at)),
  };
}

/** What a change to the private library writes, and which 3D models go along with it, in order. */
export interface PrivateChange {
  writes: AvatarProfile[];
  models: { from: string; to: string }[];
}

const content = (a: AvatarProfile) => JSON.stringify({ ...a, updatedAt: "", archive: undefined }, (_k, v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => x.localeCompare(y))) : v
);

/** A copy of an avatar as it is now, for the archive. */
export function versionOf(a: AvatarProfile, now = new Date().toISOString()): AvatarProfile {
  return { ...a, id: newAvatarId(PRIVATE_AVATAR_PREFIX), archive: { at: now, versionOf: a.id } };
}

/** Saving an edit: what was there before goes to the archive first, unless nothing changed. */
export function saveChange(all: AvatarProfile[], next: AvatarProfile, now = new Date().toISOString()): PrivateChange {
  const before = all.find((a) => a.id === next.id && !a.archive);
  const saved: AvatarProfile = { ...next, updatedAt: now };
  delete saved.archive;
  if (!before || content(before) === content(saved)) return { writes: [saved], models: [] };
  const old = versionOf(before, now);
  return { writes: [old, saved], models: [{ from: before.id, to: old.id }] };
}

/** Holds a 3D model while two avatars change places. */
const SWAP_ID = `${PRIVATE_AVATAR_PREFIX}swap`;

/** Removing moves an avatar to the archive; nothing is lost. */
export function removeChange(all: AvatarProfile[], id: string, now = new Date().toISOString()): PrivateChange {
  const a = all.find((x) => x.id === id && !x.archive);
  return { writes: a ? [{ ...a, archive: { at: now } }] : [], models: [] };
}

/**
 * Brings back something from the archive. A removed avatar returns as it was. An earlier version
 * changes places with the avatar in use, so this can be undone too and leaves no second copy.
 */
export function restoreChange(all: AvatarProfile[], archivedId: string, now = new Date().toISOString()): PrivateChange {
  const a = all.find((x) => x.id === archivedId && x.archive);
  if (!a) return { writes: [], models: [] };
  const target = a.archive!.versionOf ?? a.id;
  const back: AvatarProfile = { ...a, id: target, updatedAt: now };
  delete back.archive;
  if (target === a.id) return { writes: [back], models: [] };
  const present = all.find((x) => x.id === target);
  if (!present) return { writes: [back], models: [{ from: a.id, to: target }] };
  return {
    writes: [{ ...versionOf(present, now), id: a.id }, back],
    models: [
      { from: target, to: SWAP_ID },
      { from: a.id, to: target },
      { from: SWAP_ID, to: a.id },
      { from: "", to: SWAP_ID },
    ],
  };
}

// ---- Nothing made with one leaves the studio ----

type WithAvatars = Pick<BlueprintPreset, "avatars">;

/** Whether either presenter slot holds a private avatar, shown now or not. */
export function usesPrivateAvatar(preset: WithAvatars): boolean {
  return [preset.avatars?.primaryId, preset.avatars?.secondaryId].some((id) => !!id && isPrivateAvatarId(id));
}

export const PRIVATE_AVATAR_BLOCK =
  "This project uses a private avatar, which is for the owner's previews only. It cannot be exported, published, shared for review or shown live. Put another avatar on stage first.";

export class PrivateAvatarError extends Error {
  constructor(message = PRIVATE_AVATAR_BLOCK) {
    super(message);
    this.name = "PrivateAvatarError";
  }
}

/** Throws when a preset uses a private avatar. Every way out of the studio calls this. */
export function assertPublishable(preset: WithAvatars): void {
  if (usesPrivateAvatar(preset)) throw new PrivateAvatarError();
}

/** The preset with its private avatars taken off the stage; the theme's own avatars show again. */
export function withoutPrivateAvatars(preset: BlueprintPreset): BlueprintPreset {
  if (!usesPrivateAvatar(preset)) return preset;
  const { avatars, ...rest } = preset;
  const primaryId = avatars?.primaryId;
  const secondaryId = avatars?.secondaryId;
  const keep = {
    primaryId: primaryId && !isPrivateAvatarId(primaryId) ? primaryId : DEFAULT_AVATAR_SELECTION.primaryId,
    secondaryId: secondaryId && !isPrivateAvatarId(secondaryId) ? secondaryId : DEFAULT_AVATAR_SELECTION.secondaryId,
  };
  const isDefault = keep.primaryId === DEFAULT_AVATAR_SELECTION.primaryId && keep.secondaryId === DEFAULT_AVATAR_SELECTION.secondaryId;
  return isDefault ? rest : { ...rest, avatars: keep };
}
