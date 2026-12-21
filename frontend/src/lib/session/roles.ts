import type { StudioUser, UserRole } from "@/types/auth";

/** Roles an owner can grant through the studio_roles collection. Owner comes from config only. */
export const ASSIGNABLE_ROLES: readonly UserRole[] = ["reviewer", "author", "ai_pipeline", "learner"];

export interface SignedInAccount {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
}

const SCOPES: Record<UserRole, string> = {
  owner: "*.mostafaelsheikh.com",
  reviewer: "studio.learn.mostafaelsheikh.com",
  author: "studio.learn.mostafaelsheikh.com",
  ai_pipeline: "api.learn.mostafaelsheikh.com",
  learner: "learn.mostafaelsheikh.com",
};

/**
 * The role of a signed-in account. Unverified emails get no role. The owner is the single
 * configured email (as on mostafaelsheikh.com); others take the role an owner assigned them,
 * and anyone else is a learner.
 */
export function roleForAccount(
  account: Pick<SignedInAccount, "email" | "emailVerified">,
  ownerEmail: string,
  assignedRole: unknown
): UserRole | null {
  const email = account.email?.trim().toLowerCase();
  if (!email || !account.emailVerified) return null;
  const owner = ownerEmail.trim().toLowerCase();
  if (owner && email === owner) return "owner";
  if (typeof assignedRole === "string" && (ASSIGNABLE_ROLES as readonly string[]).includes(assignedRole)) {
    return assignedRole as UserRole;
  }
  return "learner";
}

export function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

export function toStudioUser(account: SignedInAccount, role: UserRole): StudioUser {
  const email = (account.email ?? "").toLowerCase();
  const name = account.displayName?.trim() || email.split("@")[0] || "Signed-in user";
  return {
    id: account.uid,
    name,
    email,
    role,
    avatarInitials: initialsFor(name),
    subdomainScope: SCOPES[role],
  };
}
