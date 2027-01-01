import { isBluePurple } from "@/lib/blueprint/contrast";
import { tabsOf, type AvatarDesign } from "./settings";

/**
 * The settings of a design whose color only the neon palette allows. Eyes are left out: a blue eye
 * is a person's own, not an accent.
 */
export function offPaletteColors(design: AvatarDesign): string[] {
  return tabsOf(design.base).filter((t) => t.id !== "eyes").flatMap((t) => t.settings).filter((s) => {
    const v = design.values[s.id];
    return s.type === "color" && typeof v === "string" && v !== "" && isBluePurple(v);
  }).map((s) => s.label);
}
