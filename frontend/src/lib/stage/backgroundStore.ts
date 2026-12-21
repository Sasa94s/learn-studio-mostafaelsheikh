/** The user's own backgrounds, listed on this device (the files are in the asset library). */
import { parseOwnBackgrounds, type OwnBackground } from "./componentTemplates";

const KEY = "learn-studio.backgrounds.v1";

export function loadOwnBackgrounds(): OwnBackground[] {
  if (typeof localStorage === "undefined") return [];
  try {
    return parseOwnBackgrounds(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
  } catch {
    return [];
  }
}

/** Returns false when the list could not be kept, so the studio can say so. */
export function saveOwnBackgrounds(backgrounds: OwnBackground[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(backgrounds));
    return true;
  } catch {
    return false;
  }
}
