/** The owner's saved templates, on this device (their imported files are in the asset library). */
import { parseCustomTemplates, type CustomTemplate } from "./templates";

const KEY = "learn-studio.templates.v1";

export function loadCustomTemplates(): CustomTemplate[] {
  if (typeof localStorage === "undefined") return [];
  try {
    return parseCustomTemplates(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
  } catch {
    return [];
  }
}

export function saveCustomTemplates(templates: CustomTemplate[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(templates));
  } catch {
    // Storage full or blocked: the templates still work for this visit.
  }
}

/** Adds templates, replacing any with the same id. */
export function mergeTemplates(current: CustomTemplate[], incoming: CustomTemplate[]): CustomTemplate[] {
  const ids = new Set(incoming.map((t) => t.id));
  return [...current.filter((t) => !ids.has(t.id)), ...incoming];
}
