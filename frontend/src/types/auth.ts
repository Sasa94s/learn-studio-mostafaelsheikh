export type UserRole = "owner" | "reviewer" | "author" | "ai_pipeline" | "learner";

export interface StudioUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarInitials: string;
  subdomainScope: string;
}

export type Permission =
  | "course:read"
  | "course:write"
  | "concept:submit"
  | "blueprint:read"
  | "blueprint:write"
  | "preset:manage"
  | "avatar:manage"
  | "voice:manage"
  | "media:manage"
  | "bundle:export"
  | "social:publish"
  | "governance:approve_human"
  | "governance:assign_ai"
  | "admin:manage_roles";
