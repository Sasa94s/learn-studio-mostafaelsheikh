/** Between a design and an avatar of the library, and the recipe file a design is passed around in. */
import type { AvatarProfile } from "@/types/avatar";
import { DEFAULT_FRAMING, newAvatarId } from "../library";
import { cleanDesign, designProblems, isShown, tabsOf, type AvatarDesign } from "./settings";

export const RECIPE_EXT = ".avatar.json";
const RECIPE_KIND = "learn-studio-avatar";

/** The look in words, for the prompts and the library: every choice that shows. */
export function describeDesign(design: AvatarDesign): string {
  const parts = tabsOf(design.base).flatMap((tab) =>
    tab.settings.flatMap((s) => {
      if (s.type !== "choice" || !isShown(s, design)) return [];
      const picked = s.options.find((o) => o.id === design.values[s.id])!;
      return picked.id === "none" || (picked.id === s.default && !["face", "hair", "outfit"].includes(s.id)) ? [] : [`${s.label.toLowerCase()}: ${picked.label.toLowerCase()}`];
    })
  );
  return `A cartoon made in the avatar designer. ${parts.join(", ")}.`;
}

/** The avatar with this design. What the rest of the studio reads about its look follows the design. */
export function withDesign(avatar: AvatarProfile, raw: AvatarDesign): AvatarProfile {
  const design = cleanDesign(raw);
  const outfit = tabsOf(design.base).flatMap((t) => t.settings).find((s) => s.id === "outfit");
  const garment = outfit?.type === "choice" ? outfit.options.find((o) => o.id === design.values.outfit)!.label : "";
  // Notes the owner wrote stay.
  const own = avatar.lookDescription && !(avatar.design && avatar.lookDescription === describeDesign(avatar.design));
  const out: AvatarProfile = {
    ...avatar,
    design,
    kind: "secondary-cartoon-3d",
    lookDescription: own ? avatar.lookDescription : describeDesign(design),
    garmentLabel: garment,
    garmentColorHex: String(design.values.clothColor).toUpperCase(),
    noGlassesEnforced: design.values.glasses === "none",
  };
  delete out.imageUrl;
  delete out.glassesAnchor;
  delete out.themeId;
  return out;
}

export function createDesignedAvatar(design: AvatarDesign, name = "New avatar", now = new Date().toISOString()): AvatarProfile {
  return withDesign(
    { id: newAvatarId(), name, kind: "secondary-cartoon-3d", locked: false, portraitReferenceFile: "avatar-designer", framing: { ...DEFAULT_FRAMING }, lookDescription: "", garmentLabel: "", garmentColorHex: "#2F7D5B", noGlassesEnforced: true, palette: "brand", updatedAt: now },
    design
  );
}

/** The recipe as text. It holds every setting, so it draws the same avatar anywhere. */
export function writeRecipe(name: string, design: AvatarDesign): string {
  return `${JSON.stringify({ kind: RECIPE_KIND, name, design: cleanDesign(design) }, null, 2)}\n`;
}

/** Reads a recipe file. A setting left out gets its default; a wrong one is refused, with the reason. */
export function readRecipe(text: string): { name: string; design: AvatarDesign } {
  let raw: { kind?: unknown; name?: unknown; design?: unknown } | null;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("This file is not an avatar recipe.");
  }
  if (!raw || raw.kind !== RECIPE_KIND) throw new Error("This file is not an avatar recipe.");
  const problems = designProblems(raw.design);
  if (problems.length) throw new Error(problems.join(" "));
  const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 120) : "";
  return { name: name || "New avatar", design: cleanDesign(raw.design) };
}
