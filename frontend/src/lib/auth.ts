import { Permission, StudioUser, UserRole } from "@/types/auth";

export const DEMO_USERS: Record<UserRole, StudioUser> = {
  owner: {
    id: "usr_mostafa",
    name: "Mostafa ElSheikh",
    email: "mostafa@mostafaelsheikh.com",
    role: "owner",
    avatarInitials: "ME",
    subdomainScope: "*.mostafaelsheikh.com",
  },
  reviewer: {
    id: "usr_reviewer",
    name: "Technical Reviewer",
    email: "reviewer@learn.mostafaelsheikh.com",
    role: "reviewer",
    avatarInitials: "TR",
    subdomainScope: "studio.learn.mostafaelsheikh.com",
  },
  author: {
    id: "usr_author",
    name: "Curriculum Author",
    email: "author@learn.mostafaelsheikh.com",
    role: "author",
    avatarInitials: "CA",
    subdomainScope: "studio.learn.mostafaelsheikh.com",
  },
  ai_pipeline: {
    id: "svc_ai_pipeline",
    name: "AI Content Pipeline",
    email: "pipeline@learn.mostafaelsheikh.com",
    role: "ai_pipeline",
    avatarInitials: "AI",
    subdomainScope: "api.learn.mostafaelsheikh.com",
  },
  learner: {
    id: "usr_learner",
    name: "Engineering Learner",
    email: "learner@example.com",
    role: "learner",
    avatarInitials: "EL",
    subdomainScope: "learn.mostafaelsheikh.com",
  },
};

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  owner: [
    "course:read",
    "course:write",
    "concept:submit",
    "blueprint:read",
    "blueprint:write",
    "preset:manage",
    "avatar:manage",
    "voice:manage",
    "media:manage",
    "bundle:export",
    "social:publish",
    "governance:approve_human",
    "governance:assign_ai",
    "admin:manage_roles",
  ],
  reviewer: [
    "course:read",
    "course:write",
    "concept:submit",
    "blueprint:read",
    "bundle:export",
    "governance:approve_human",
    "governance:assign_ai",
  ],
  author: [
    "course:read",
    "course:write",
    "concept:submit",
    "blueprint:read",
    "blueprint:write",
    "preset:manage",
    "media:manage",
    "bundle:export",
    "governance:assign_ai",
  ],
  ai_pipeline: [
    "course:read",
    "course:write",
    "blueprint:read",
    "media:manage",
    "bundle:export",
    "governance:assign_ai",
  ],
  learner: ["course:read", "concept:submit"],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function getRoleLabel(role: UserRole): { title: string; summary: string } {
  switch (role) {
    case "owner":
      return {
        title: "Owner (Admin)",
        summary: "Full studio control, blueprint authority, RBAC, and بإشراف مصطفى sign-off.",
      };
    case "reviewer":
      return {
        title: "Technical Reviewer",
        summary: "Audits technical accuracy and approves human-supervised promotion.",
      };
    case "author":
      return {
        title: "Course Author",
        summary: "Writes lessons/concepts, tunes blueprints, and exports generator kits.",
      };
    case "ai_pipeline":
      return {
        title: "AI Pipeline Agent",
        summary: "Drafts automated lessons locked to مولّد بالذكاء الاصطناعي + Secondary Avatar.",
      };
    case "learner":
      return {
        title: "Learner",
        summary: "Interactive study mode: readings, videos, quizzes, code runner & project uploads.",
      };
  }
}
