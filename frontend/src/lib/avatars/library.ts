/**
 * Avatar library: the presenters a preset can put on the stage.
 *
 * The kit originals (the themes' presenters and the original looks) are read-only.
 * The owner creates, edits and clones custom avatars; a clone of a kit original is how
 * an original gets a new portrait or look without the original changing.
 */
import type { AvatarFraming, AvatarKind, AvatarMotionSource, AvatarProfile, PresetAvatarSelection } from "@/types/avatar";
import type { BlueprintPreset } from "@/types/blueprint";
import { isBluePurple } from "@/lib/blueprint/contrast";
import { cleanDesign } from "./designer/settings";
import { offPaletteColors } from "./designer/palette";
import { NARRATOR } from "./designer/libraryDesigns";
import { normalizePersona, validatePersona } from "./persona";
import { PRIVATE_AVATAR_PREFIX, isPrivateAvatarId } from "./privateId";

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

export const PRESENTER_IMAGE_DIR = "/brand-kit/derived/presenters";

/** The library's two sections. Real avatars move like recorded studio video; cartoon ones are animated. */
export const AVATAR_SECTIONS: { kind: AvatarKind; label: string; motion: AvatarMotionSource; motionLabel: string }[] = [
  { kind: "primary-human-3d", label: "Real", motion: "recorded-video", motionLabel: "Real motion from recorded studio video" },
  { kind: "secondary-cartoon-3d", label: "Cartoon", motion: "generated-animation", motionLabel: "Generated or rigged animation" },
];

export function motionSourceFor(kind: AvatarKind): AvatarMotionSource {
  return AVATAR_SECTIONS.find((s) => s.kind === kind)!.motion;
}

export const KIT_CONCEPT_PRIMARY_ID = "kit-concept-host";
export const KIT_CONCEPT_SECONDARY_ID = "kit-concept-ai-avatar";

/**
 * Original characters, each in its own drawing style, that anyone may use and publish. They are
 * drawn by us (scripts/looks/) and are nobody's character. See docs/Original-Looks.md.
 */
const ORIGINAL_LOOKS: AvatarProfile[] = [
  {
    look: "bold",
    name: "Bold line",
    lookDescription:
      "A cheerful young teacher with a big curly afro, small gold earrings and green dungarees. Flat colors, one thick even dark outline, a big head on a small body.",
    garmentLabel: "Green dungarees over a cream shirt",
    garmentColorHex: "#2F7D5B",
  },
  {
    look: "paper",
    name: "Cut paper",
    lookDescription:
      "An older man with grey hair and a full grey beard, in an open burnt-orange jacket. Flat pieces of cut paper with straight edges, paper grain and small shadows.",
    garmentLabel: "Burnt-orange jacket",
    garmentColorHex: "#C8642D",
  },
  {
    look: "ink",
    name: "Loose ink",
    lookDescription:
      "A long-faced young man with dot eyes and dark red headphones, in a mustard hoodie. A thin, uneven hand-drawn ink line with muted flat colors.",
    garmentLabel: "Mustard hoodie",
    garmentColorHex: "#C49A4A",
  },
  {
    look: "flow",
    name: "Flowing line",
    lookDescription:
      "A woman in a green hijab and a sand-colored top, waving. Long tapering curves, flat colors with one darker shade for each.",
    garmentLabel: "Sand top and green hijab",
    garmentColorHex: "#E7D3A7",
  },
  {
    look: "soft",
    name: "Soft creature",
    lookDescription:
      "A round amber creature with two leaves on its head, big green eyes and short arms. Soft 3D shading, one simple body shape.",
    garmentLabel: "None",
    garmentColorHex: "#EAA23A",
  },
  // The everyday people, drawn by scripts/looks/people.py: characters of our own, not a likeness of anyone.
  {
    look: "teal",
    name: "Teal tee",
    lookDescription: "A friendly man with short dark hair and a short beard, one hand raised. Thick even outline, flat colors with one darker shade.",
    garmentLabel: "Teal T-shirt",
    garmentColorHex: "#22505C",
  },
  {
    look: "figure",
    name: "Full figure",
    lookDescription: "A friendly man with short dark hair and a short beard, drawn from head to shoes, with a watch on his raised arm.",
    garmentLabel: "Black T-shirt and dark jeans",
    garmentColorHex: "#2B2A2D",
  },
  {
    look: "hoodie",
    name: "Zip hoodie",
    lookDescription: "A friendly man with short dark hair and a short beard in a zipped hoodie, one hand raised.",
    garmentLabel: "Navy zip hoodie",
    garmentColorHex: "#28335A",
    // Blue clothes, which the brand palette does not allow.
    palette: "neon" as const,
  },
  {
    look: "glasses",
    name: "Curls and glasses",
    lookDescription: "A man with big dark curls, a full beard and black-framed glasses, one hand raised.",
    garmentLabel: "Light grey T-shirt",
    garmentColorHex: "#B9B6B1",
    noGlassesEnforced: false,
  },
  {
    look: "curls",
    name: "Curls and beard",
    lookDescription: "A man with big dark curls and a full beard, one hand raised.",
    garmentLabel: "Charcoal T-shirt",
    garmentColorHex: "#3B3F48",
  },
  {
    look: "check",
    name: "Checked shirt",
    lookDescription: "A smiling young man with big dark curls and light stubble, one hand raised.",
    garmentLabel: "Green and cream checked shirt",
    garmentColorHex: "#E9DDC4",
  },
  {
    look: "denim",
    name: "Denim jacket",
    lookDescription: "A man with short dark hair, a short beard and black-framed glasses in a denim jacket over a ribbed sweater.",
    garmentLabel: "Denim jacket over a blue sweater",
    garmentColorHex: "#36588A",
    noGlassesEnforced: false,
    // Blue clothes, which the brand palette does not allow.
    palette: "neon" as const,
  },
  {
    look: "bowtie",
    name: "Bow tie",
    lookDescription: "A smiling man with combed-back dark hair and a short beard in a black suit with a pink bow tie.",
    garmentLabel: "Black suit, white shirt, pink bow tie",
    garmentColorHex: "#26262B",
  },
].map(({ look, name, ...rest }) => ({
  id: `kit-look-${look}`,
  name: `${name} (kit original)`,
  kind: "secondary-cartoon-3d",
  locked: true,
  portraitReferenceFile: `look-${look}.svg`,
  framing: DEFAULT_FRAMING,
  noGlassesEnforced: true,
  palette: "brand",
  imageUrl: `${PRESENTER_IMAGE_DIR}/look-${look}.webp`,
  updatedAt: "2026-12-24T00:00:00Z",
  ...rest,
}));

/** Characters made in the avatar designer. A clone opens in the designer. */
const DESIGNED_LOOKS: AvatarProfile[] = [
  {
    id: "kit-look-narrator",
    name: "Narrator (kit original)",
    kind: "secondary-cartoon-3d",
    locked: true,
    portraitReferenceFile: "avatar-designer",
    framing: DEFAULT_FRAMING,
    lookDescription: "A calm man with cropped curls, thick tapered brows and a trimmed beard, both hands explaining, a watch on his wrist.",
    garmentLabel: "Dark blue T-shirt",
    garmentColorHex: "#1E3642",
    noGlassesEnforced: true,
    // Blue clothes, which the brand palette does not allow.
    palette: "neon",
    design: NARRATOR,
    updatedAt: "2026-12-25T00:00:00Z",
  },
];

/** An original look names its own drawing, so there is no portrait to wait for. */
export function isOriginalLookFile(portraitReferenceFile: string): boolean {
  return ORIGINAL_LOOKS.some((a) => a.portraitReferenceFile === portraitReferenceFile);
}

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
    palette: "brand",
    imageUrl: `${PRESENTER_IMAGE_DIR}/studio-primary.webp`,
    glassesAnchor: { xPercent: 55.9, yPercent: 19, widthPercent: 19 },
    themeId: "kit-theme-studio",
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
    garmentLabel: "Dark charcoal crew-neck",
    garmentColorHex: "#2B2D2F",
    noGlassesEnforced: true,
    palette: "brand",
    imageUrl: `${PRESENTER_IMAGE_DIR}/studio-cartoon.webp`,
    glassesAnchor: { xPercent: 56, yPercent: 19.2, widthPercent: 19.4 },
    themeId: "kit-theme-studio",
    updatedAt: "2026-12-20T00:00:00Z",
  },
  {
    id: KIT_CONCEPT_PRIMARY_ID,
    name: "Concept host (kit original)",
    kind: "primary-human-3d",
    locked: true,
    portraitReferenceFile: KIT_PORTRAIT_FILE,
    framing: DEFAULT_FRAMING,
    lookDescription: "Mostafa as the expert host, filmed in the studio. No glasses, short beard, navy tee with the M mark.",
    garmentLabel: "Navy tee with M mark",
    garmentColorHex: "#1C2238",
    noGlassesEnforced: true,
    palette: "neon",
    imageUrl: `${PRESENTER_IMAGE_DIR}/concept-primary.webp`,
    glassesAnchor: { xPercent: 54.6, yPercent: 24.5, widthPercent: 20.8 },
    themeId: "kit-theme-concept",
    updatedAt: "2026-12-21T00:00:00Z",
  },
  {
    id: KIT_CONCEPT_SECONDARY_ID,
    name: "Concept AI avatar (kit original)",
    kind: "secondary-cartoon-3d",
    locked: true,
    portraitReferenceFile: KIT_PORTRAIT_FILE,
    framing: DEFAULT_FRAMING,
    lookDescription: "3D cartoon of Mostafa with glasses, navy zip hoodie over a navy tee with the M mark.",
    garmentLabel: "Navy zip hoodie",
    garmentColorHex: "#232A45",
    noGlassesEnforced: false,
    palette: "neon",
    imageUrl: `${PRESENTER_IMAGE_DIR}/concept-cartoon.webp`,
    themeId: "kit-theme-concept",
    updatedAt: "2026-12-21T00:00:00Z",
  },
  // After the themes' own presenters: the first avatar of each kind is the fallback.
  ...ORIGINAL_LOOKS,
  ...DESIGNED_LOOKS,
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

/** Kit images an avatar may point at; anything else is uploaded as a portrait. */
export const KIT_IMAGE_URL = /^\/brand-kit\/derived\/presenters\/[a-z0-9-]+\.webp$/;

/** Problems that stop an avatar from being saved. Empty means it can be saved. */
export function validateAvatar(avatar: AvatarProfile): string[] {
  const problems: string[] = [];
  if (isKitAvatarId(avatar.id) || avatar.locked) problems.push("Kit originals are read-only. Clone it and edit the clone.");
  if (!avatar.name.trim()) problems.push("Give the avatar a name.");
  if (!avatar.portraitReferenceFile.trim()) problems.push("Name the portrait reference file.");
  if (!/^#[0-9a-fA-F]{6}$/.test(avatar.garmentColorHex)) problems.push("Wardrobe color must be a hex color like #2F3336.");
  else if (avatar.palette !== "neon" && isBluePurple(avatar.garmentColorHex)) {
    problems.push("Wardrobe color is blue or purple. Switch the palette to neon to allow it.");
  }
  if (typeof avatar.noGlassesEnforced !== "boolean") problems.push("Say whether the avatar wears glasses.");
  if (avatar.imageUrl && !KIT_IMAGE_URL.test(avatar.imageUrl)) problems.push("The stage image must be a kit image.");
  if (avatar.portrait && avatar.portrait.dataUrl.length > MAX_PORTRAIT_DATA_URL_CHARS) {
    problems.push("The portrait is too large to store. Upload a smaller image.");
  }
  if (avatar.design && avatar.palette !== "neon") {
    const off = offPaletteColors(avatar.design);
    if (off.length) problems.push(`Blue or purple needs the neon palette: ${off.join(", ")}.`);
  }
  if (avatar.persona) problems.push(...validatePersona(avatar.persona));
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
    noGlassesEnforced: raw.noGlassesEnforced !== false,
    palette: raw.palette === "neon" ? "neon" : "brand",
    ...(raw.design ? { design: cleanDesign(raw.design) } : {}),
    ...(raw.persona ? { persona: normalizePersona(raw.persona, raw.kind) } : {}),
  };
}

/** Kit originals first, then custom avatars, newest first. Stored copies of kit ids, and private ids, are ignored. */
export function mergeWithKit(stored: AvatarProfile[]): AvatarProfile[] {
  const custom = stored
    .filter((a) => !isKitAvatarId(a.id) && !isPrivateAvatarId(a.id))
    .map(normalizeAvatar)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return [...KIT_AVATARS, ...custom];
}

/** `prefix` is what the id starts with; it decides what kind of avatar this is. */
export function newAvatarId(prefix = "avatar_"): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}${Date.now().toString(36)}_${rand}`;
}

/** A new, editable avatar that starts from the kit original of the same kind. */
export function createAvatar(kind: AvatarKind, now = new Date().toISOString()): AvatarProfile {
  const base = KIT_AVATARS.find((a) => a.kind === kind)!;
  return {
    ...base,
    id: newAvatarId(),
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
    // A copy of a private avatar is private too.
    id: newAvatarId(isPrivateAvatarId(source.id) ? PRIVATE_AVATAR_PREFIX : undefined),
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
        noGlassesEnforced: avatar.noGlassesEnforced,
      },
      background: { ...preset.background, forbidBluePurpleNeon: avatar.palette !== "neon" },
    };
  }
  const secondaryChar = preset.secondaryChar.syncWardrobeWithPrimary
    ? preset.secondaryChar
    : { ...preset.secondaryChar, garmentColorHex: avatar.garmentColorHex };
  return {
    ...preset,
    avatars: { ...sel, secondaryId: avatar.id },
    secondaryChar: { ...secondaryChar, noGlassesEnforced: avatar.noGlassesEnforced },
  };
}

/** Presets whose stage uses this avatar, so a delete can say what it affects. */
export function presetsUsingAvatar(presets: BlueprintPreset[], avatarId: string): BlueprintPreset[] {
  return presets.filter((p) => {
    const sel = avatarSelection(p);
    return sel.primaryId === avatarId || sel.secondaryId === avatarId;
  });
}

export interface StageChange {
  label: string;
  from: string;
  to: string;
}

/** What the stage preview shows for one avatar under a preset: the rows a switch can change. */
function stageLook(preset: BlueprintPreset, avatar: AvatarProfile): Record<string, [string, string]> {
  const primary = avatar.kind === "primary-human-3d";
  const char = primary ? preset.primaryChar : preset.secondaryChar;
  const section = AVATAR_SECTIONS.find((s) => s.kind === avatar.kind)!;
  return {
    preview: ["Stage preview", `${section.label} avatar`],
    presenter: ["Presenter on stage", avatar.name],
    motion: ["Motion", section.motionLabel],
    badge: ["Content badge in the preview", char.badgeTextAr],
    glasses: ["Glasses", char.noGlassesEnforced ? "No glasses" : "Glasses"],
    palette: ["Palette", avatar.palette === "neon" ? "Neon" : "Brand"],
    wardrobe: ["Wardrobe color", char.garmentColorHex],
    portrait: ["Portrait reference file", primary ? preset.primaryChar.portraitReferenceFile : avatar.portraitReferenceFile],
    neon: [
      "Blue or purple neon in the background",
      preset.background.forbidBluePurpleNeon ? "Not allowed" : "Allowed",
    ],
  };
}

/**
 * The settings that change when `target` goes on stage in place of the avatar shown now.
 * `slotAvatar` is the avatar that holds the target's slot (Real or Cartoon) in the preset today.
 * Only rows whose value changes are returned.
 */
export function stageSwitchChanges(
  preset: BlueprintPreset,
  shown: AvatarProfile,
  target: AvatarProfile,
  slotAvatar: AvatarProfile
): StageChange[] {
  const before = stageLook(preset, shown);
  const after = stageLook(slotAvatar.id === target.id ? preset : assignAvatar(preset, target), target);
  const rows: StageChange[] = [];
  for (const key of Object.keys(after)) {
    const [label, to] = after[key];
    const from = before[key][1];
    if (from !== to) rows.push({ label, from, to });
  }
  if (shown.kind !== target.kind && slotAvatar.id !== target.id) {
    const section = AVATAR_SECTIONS.find((s) => s.kind === target.kind)!;
    rows.push({ label: `${section.label} slot of this preset`, from: slotAvatar.name, to: target.name });
  }
  return rows;
}
