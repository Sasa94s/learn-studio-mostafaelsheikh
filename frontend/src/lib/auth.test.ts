import { expect, it } from "vitest";
import type { UserRole } from "@/types/auth";
import { hasPermission } from "./auth";

it("gives the owner's own voice to the owner alone", () => {
  const roles: Record<UserRole, boolean> = { owner: true, reviewer: false, author: false, ai_pipeline: false, learner: false };
  for (const [role, allowed] of Object.entries(roles)) expect(hasPermission(role as UserRole, "voice:manage"), role).toBe(allowed);
});
