import type { StudioUser } from "@/types/auth";

/**
 * Who may read the documentation wiki at /docs (Mostafa's decision, 2026-12-21):
 * the studio domain only, and only the signed-in owner. The page checks this for a clear
 * message; the real lock is firestore.rules, which lets only the owner read docs_pages.
 */
export const DOCS_BLOCKED_HOSTS = ["learn.mostafaelsheikh.com"];
export const STUDIO_DOCS_URL = "https://studio.learn.mostafaelsheikh.com/docs";

export type DocsAccess = "redirect" | "sign-in" | "forbidden" | "ok";

export function docsAccess(hostname: string | null, user: StudioUser | null): DocsAccess {
  if (hostname && DOCS_BLOCKED_HOSTS.includes(hostname.toLowerCase())) return "redirect";
  if (!user) return "sign-in";
  return user.role === "owner" ? "ok" : "forbidden";
}

/** Whether the studio should link to /docs on this host for this user. */
export function showDocsLink(hostname: string | null, user: StudioUser | null): boolean {
  return docsAccess(hostname, user) === "ok";
}
