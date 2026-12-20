import type { RoleLensId, SiteRoleLensId } from "@/types/blueprint";

/**
 * Mirrors mostafaelsheikh.com components/role-lens/roleLens.motion.ts at commit d328f34.
 * Change these only when that file changes, and bump ROLE_LENS_SYNCED_COMMIT with it.
 */
export const ROLE_LENS_SYNCED_COMMIT = "d328f34";
export const ROLE_LENS_TRANSITION_MS = 330;
export const ROLE_LENS_EASING_CSS = "cubic-bezier(0.22, 1, 0.36, 1)";

const STUDIO_TO_SITE: Record<RoleLensId, SiteRoleLensId> = {
  all: "all",
  "technical-lead": "leader",
  "solution-architect": "architect",
};

const SITE_TO_STUDIO: Record<SiteRoleLensId, RoleLensId> = {
  all: "all",
  leader: "technical-lead",
  architect: "solution-architect",
};

export function toSiteLensId(id: RoleLensId): SiteRoleLensId {
  return STUDIO_TO_SITE[id];
}

export function fromSiteLensId(id: SiteRoleLensId): RoleLensId {
  return SITE_TO_STUDIO[id];
}
