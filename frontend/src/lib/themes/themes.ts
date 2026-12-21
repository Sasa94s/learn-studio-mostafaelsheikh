/**
 * Themes (collections): presenters, drone style, badge style and palette that go together.
 * A track (course) picks a theme; the Studio theme is the default. Built-in themes and
 * drone styles are read-only. Images live in brand-kit/derived/, never in original/.
 */
import type { BlueprintPreset, RoleLensId } from "@/types/blueprint";
import type { AvatarKind, AvatarProfile } from "@/types/avatar";
import type { DroneStyle, StageTheme } from "@/types/theme";
import { KIT_AVATARS, KIT_CONCEPT_PRIMARY_ID, KIT_CONCEPT_SECONDARY_ID, KIT_PRIMARY_AVATAR_ID, KIT_SECONDARY_AVATAR_ID } from "@/lib/avatars/library";

const RENDERS = "/brand-kit/derived/drone-renders";

export const DRONE_STYLES: DroneStyle[] = [
  {
    id: "kit-drone-sphere",
    name: "Studio sphere drone",
    kind: "render",
    locked: true,
    description: "Cream sphere with bronze accents and the Role Lens eye; crown, hard hat or graduation cap per lens.",
    variants: {
      all: `${RENDERS}/studio-drone-all.webp`,
      "technical-lead": `${RENDERS}/studio-drone-technical-lead.webp`,
      "solution-architect": `${RENDERS}/studio-drone-solution-architect.webp`,
    },
    aspect: 1.04,
  },
  {
    id: "kit-drone-vector",
    name: "Kit vector drone",
    kind: "vector",
    locked: true,
    description: "The production kit's drone SVGs, colored by the drone domain's shell colors.",
    variants: {},
    aspect: 420 / 300,
  },
  {
    id: "kit-drone-quadcopter",
    name: "Concept quadcopter",
    kind: "render",
    locked: true,
    description: "Cartoon quadcopter with a face and an M crown. One design for every lens.",
    variants: { all: `${RENDERS}/concept-drone.webp` },
    aspect: 1.47,
  },
];

export const DEFAULT_THEME_ID = "kit-theme-studio";

export const THEMES: StageTheme[] = [
  {
    id: DEFAULT_THEME_ID,
    name: "Studio (default)",
    locked: true,
    description: "The approved brand set: grey crew-neck presenter, his cartoon version, the cream sphere drone, warm brand palette.",
    primaryAvatarId: KIT_PRIMARY_AVATAR_ID,
    secondaryAvatarId: KIT_SECONDARY_AVATAR_ID,
    droneStyleId: "kit-drone-sphere",
    badgeStyle: "brand-pill",
    palette: "brand",
  },
  {
    id: "kit-theme-concept",
    name: "Concept",
    locked: true,
    description: "The earlier concept set: navy-tee host, cartoon avatar with glasses and hoodie, quadcopter drone, neon accents.",
    primaryAvatarId: KIT_CONCEPT_PRIMARY_ID,
    secondaryAvatarId: KIT_CONCEPT_SECONDARY_ID,
    droneStyleId: "kit-drone-quadcopter",
    badgeStyle: "glow-pill",
    palette: "neon",
  },
];

export function resolveTheme(id: string | undefined): StageTheme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export function resolveDroneStyle(id: string | undefined): DroneStyle {
  return DRONE_STYLES.find((d) => d.id === id) ?? DRONE_STYLES[0];
}

/** The image a render drone shows for a lens, or null for the vector style. */
export function droneImageFor(style: DroneStyle, lens: RoleLensId): string | null {
  if (style.kind === "vector") return null;
  return style.variants[lens] ?? style.variants.all ?? null;
}

/**
 * The avatar on stage for a slot: the preset's own choice when it made one, otherwise the
 * theme's avatar, otherwise the Studio kit original.
 */
export function themeAvatar(
  preset: BlueprintPreset,
  theme: StageTheme,
  kind: AvatarKind,
  library: AvatarProfile[]
): AvatarProfile {
  const chosen = kind === "primary-human-3d" ? preset.avatars?.primaryId : preset.avatars?.secondaryId;
  const themeId = kind === "primary-human-3d" ? theme.primaryAvatarId : theme.secondaryAvatarId;
  for (const id of [chosen, themeId]) {
    const found = id && library.find((a) => a.id === id && a.kind === kind);
    if (found) return found;
  }
  return KIT_AVATARS.find((a) => a.kind === kind)!;
}

/**
 * The drone style on stage: the preset's choice (stageLayout.droneStyleId) when set,
 * otherwise the theme's.
 */
export function stageDroneStyle(preset: BlueprintPreset, theme: StageTheme): DroneStyle {
  return resolveDroneStyle(preset.stageLayout?.droneStyleId ?? theme.droneStyleId);
}
