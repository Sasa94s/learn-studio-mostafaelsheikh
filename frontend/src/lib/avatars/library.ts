/**
 * Avatar library: the presenters a preset can put on the stage.
 *
 * The two kit originals come from the production kit's presenter notes and are read-only.
 * The owner creates, edits and clones custom avatars; a clone of a kit original is how
 * an original gets a new portrait or look without the original changing.
 */
import type { AvatarFraming, AvatarKind, AvatarProfile, PresetAvatarSelection } from "@/types/avatar";
import type { BlueprintPreset } from "@/types/blueprint";
import { isBluePurple } from "@/lib/blueprint/contrast";

/** The portrait file the kit's presets name. It was never part of either uploaded zip. */
export const KIT_PORTRAIT_FILE = "88433858-F163-4683-85C2-78B6DB00058B.png";

export const KIT_PRIMARY_AVATAR_ID = "kit-primary-presenter";
export const KIT_SECONDARY_AVATAR_ID = "kit-ai-avatar";

export const DEFAULT_FRAMING: AvatarFraming = { zoom: 1, offsetXPercent: 0, offsetYPercent: 0 };

export const FRAMING_LIMITS = {
  zoom: { min: 1, max: 2.5 },
  offsetXPercent: { min: -50, max: 50 },
  offsetYPercent: { min: -50, max: 50 },
} as const;

/** Largest stored portrait, as a data URL. Keeps one avatar well under Firestore's 1 MiB document limit. */
export const MAX_PORTRAIT_DATA_URL_CHARS = 700_000;

export const KIT_AVATARS: AvatarProfile[] = [
  {
    id: KIT_PRIMARY_AVATAR_ID,
    name: "Primary presenter (kit original)",
    kind: "primary-human-3d",
    locked: true,
    portraitReferenceFile: KIT_PORTRAIT_FILE,
    framing: DEFAULT_FRAMING,
    lookDescription:
      "Semi-realistic stylized 3D likeness of Mostafa. No glasses, short dark hair, short beard, warm and approachable. Same framing and tone across all 4 treatments.",
    garmentLabel: "Dark slate crew-neck",
    garmentColorHex: "#2F3336",
    noGlassesEnforced: true,
    updatedAt: "2026-12-20T00:00:00Z",
  },
  {
    id: KIT_SECONDARY_AVATAR_ID,
    name: "AI avatar (kit original)",
    kind: "secondary-cartoon-3d",
    locked: true,
    portraitReferenceFile: KIT_PORTRAIT_FILE,
    framing: DEFAULT_FRAMING,
    lookDescription:
      "Polished adult 3D cartoon avatar derived from the same portrait. No glasses. Same framing and tone across all 4 treatments.",
    garmentLabel: "Dark charcoal zip hoodie",
    garmentColorHex: "#2B2D2F",
    noGlassesEnforced: true,
    updatedAt: "2026-12-20T00:00:00Z",
  },
];

export const DEFAULT_AVATAR_SELECTION: PresetAvatarSelection = {
  primaryId: KIT_PRIMARY_AVATAR_ID,
  secondaryId: KIT_SECONDARY_AVATAR_ID,
};

export function isKitAvatarId(id: string): boolean {
  return id.startsWith("kit-");
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(n) ? n : min));
}

export function clampFraming(f: Partial<AvatarFraming> | undefined): AvatarFraming {
  const v = { ...DEFAULT_FRAMING, ...(f ?? {}) };
  return {
    zoom: clamp(v.zoom, FRAMING_LIMITS.zoom.min, FRAMING_LIMITS.zoom.max),
    offsetXPercent: clamp(v.offsetXPercent, FRAMING_LIMITS.offsetXPercent.min, FRAMING_LIMITS.offsetXPercent.max),
    offsetYPercent: clamp(v.offsetYPercent, FRAMING_LIMITS.offsetYPercent.min, FRAMING_LIMITS.offsetYPercent.max),
  };
}

/** Problems that stop an avatar from being saved. Empty means it can be saved. */
export function validateAvatar(avatar: AvatarProfile): string[] {
  const problems: string[] = [];
  if (isKitAvatarId(avatar.id) || avatar.locked) problems.push("Kit originals are read-only. Clone it and edit the clone.");
  if (!avatar.name.trim()) problems.push("Give the avatar a name.");
  if (!avatar.portraitReferenceFile.trim()) problems.push("Name the portrait reference file.");
  if (!/^#[0-9a-fA-F]{6}$/.test(avatar.garmentColorHex)) problems.push("Wardrobe color must be a hex color like #2F3336.");
  else if (isBluePurple(avatar.garmentColorHex)) problems.push("Wardrobe color is blue or purple, which the brand forbids.");
  if (avatar.noGlassesEnforced !== true) problems.push("The no-glasses portrait lock cannot be turned off.");
  if (avatar.portrait && avatar.portrait.dataUrl.length > MAX_PORTRAIT_DATA_URL_CHARS) {
    problems.push("The portrait is too large to store. Upload a smaller image.");
  }
  return problems;
}

/** Fills missing fields of a stored avatar and re-applies the locks. */
export function normalizeAvatar(raw: AvatarProfile): AvatarProfile {
  return {
    ...raw,
    locked: isKitAvatarId(raw.id),
    framing: clampFraming(raw.framing),
    lookDescription: raw.lookDescription ?? "",
    garmentLabel: raw.garmentLabel ?? "",
    noGlassesEnforced: true,
  };
}

/** Kit originals first, then custom avatars, newest first. Stored copies of kit ids are ignored. */
export function mergeWithKit(stored: AvatarProfile[]): AvatarProfile[] {
  const custom = stored
    .filter((a) => !isKitAvatarId(a.id))
    .map(normalizeAvatar)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return [...KIT_AVATARS, ...custom];
}

function newId(): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `avatar_${Date.now().toString(36)}_${rand}`;
}

/** A new, editable avatar that starts from the kit original of the same kind. */
export function createAvatar(kind: AvatarKind, now = new Date().toISOString()): AvatarProfile {
  const base = KIT_AVATARS.find((a) => a.kind === kind)!;
  return {
    ...base,
    id: newId(),
    name: kind === "primary-human-3d" ? "New presenter" : "New AI avatar",
    locked: false,
    clonedFromId: undefined,
    portrait: undefined,
    updatedAt: now,
  };
}

/** An editable copy. The source, kit original or not, stays as it is. */
export function cloneAvatar(source: AvatarProfile, now = new Date().toISOString()): AvatarProfile {
  return {
    ...JSON.parse(JSON.stringify(source)),
    id: newId(),
    name: `${source.name.replace(/ \(kit original\)$/, "")} (copy)`,
    locked: false,
    clonedFromId: source.id,
    updatedAt: now,
  };
}

export function avatarSelection(preset: BlueprintPreset): PresetAvatarSelection {
  return { ...DEFAULT_AVATAR_SELECTION, ...(preset.avatars ?? {}) };
}

/** The avatar a preset shows for a slot; falls back to the kit original if it was deleted. */
export function resolveAvatar(preset: BlueprintPreset, kind: AvatarKind, library: AvatarProfile[]): AvatarProfile {
  const sel = avatarSelection(preset);
  const id = kind === "primary-human-3d" ? sel.primaryId : sel.secondaryId;
  const found = library.find((a) => a.id === id && a.kind === kind);
  return found ?? KIT_AVATARS.find((a) => a.kind === kind)!;
}

/**
 * Puts an avatar on a preset's stage. A primary avatar also sets the portrait reference
 * file and wardrobe color that the prompts use, so the kit describes the same person.
 */
export function assignAvatar(preset: BlueprintPreset, avatar: AvatarProfile): BlueprintPreset {
  const sel = avatarSelection(preset);
  if (avatar.kind === "primary-human-3d") {
    return {
      ...preset,
      avatars: { ...sel, primaryId: avatar.id },
      primaryChar: {
        ...preset.primaryChar,
        portraitReferenceFile: avatar.portraitReferenceFile,
        garmentColorHex: avatar.garmentColorHex,
      },
    };
  }
  return {
    ...preset,
    avatars: { ...sel, secondaryId: avatar.id },
    secondaryChar: preset.secondaryChar.syncWardrobeWithPrimary
      ? preset.secondaryChar
      : { ...preset.secondaryChar, garmentColorHex: avatar.garmentColorHex },
  };
}

/** Presets whose stage uses this avatar, so a delete can say what it affects. */
export function presetsUsingAvatar(presets: BlueprintPreset[], avatarId: string): BlueprintPreset[] {
  return presets.filter((p) => {
    const sel = avatarSelection(p);
    return sel.primaryId === avatarId || sel.secondaryId === avatarId;
  });
}
