import { describe, expect, it } from "vitest";
import { DEMO_USERS, hasPermission } from "@/lib/auth";
import { DEFAULT_COURSES } from "@/lib/defaults";
import { applyLessonGovernance } from "@/lib/governance";
import type { Course } from "@/types/course";
import { demoAuthAllowed, resolveAuthMode } from "./authMode";
import { roleForAccount, toStudioUser } from "./roles";
import { applySignoffs, lessonContentHash, signoffsToWrite, type SignoffRecord } from "./signoffs";

describe("auth mode", () => {
  it("allows demo sign-in outside production builds", () => {
    expect(resolveAuthMode({ NODE_ENV: "development" }, "localhost")).toEqual({ mode: "demo" });
    expect(resolveAuthMode({ NODE_ENV: "test" }, null).mode).toBe("demo");
  });

  it("refuses demo sign-in in a production build by default", () => {
    const d = resolveAuthMode({ NODE_ENV: "production" }, "studio.learn.mostafaelsheikh.com");
    expect(d.mode).toBe("disabled");
    expect(d.reason).toMatch(/NEXT_PUBLIC_AUTH_MODE/);
  });

  it("allows demo in production only on an allowlisted preview host", () => {
    const env = { NODE_ENV: "production", NEXT_PUBLIC_ALLOW_DEMO_AUTH: "1", NEXT_PUBLIC_DEMO_AUTH_HOSTS: "preview.learn-studio.pages.dev" };
    expect(demoAuthAllowed(env, "preview.learn-studio.pages.dev")).toBe(true);
    expect(demoAuthAllowed(env, "other.pages.dev")).toBe(false);
    expect(demoAuthAllowed({ ...env, NEXT_PUBLIC_ALLOW_DEMO_AUTH: "" }, "preview.learn-studio.pages.dev")).toBe(false);
  });

  it("never allows demo on the real domains, even if allowlisted", () => {
    const env = { NODE_ENV: "production", NEXT_PUBLIC_ALLOW_DEMO_AUTH: "1", NEXT_PUBLIC_DEMO_AUTH_HOSTS: "learn.mostafaelsheikh.com,studio.learn.mostafaelsheikh.com" };
    expect(demoAuthAllowed(env, "learn.mostafaelsheikh.com")).toBe(false);
    expect(demoAuthAllowed(env, "STUDIO.learn.mostafaelsheikh.com")).toBe(false);
  });

  it("uses the configured provider and rejects unknown modes", () => {
    expect(resolveAuthMode({ NODE_ENV: "production", NEXT_PUBLIC_AUTH_MODE: "firebase" }, "x").mode).toBe("firebase");
    expect(resolveAuthMode({ NODE_ENV: "production", NEXT_PUBLIC_AUTH_MODE: "oidc" }, "x").mode).toBe("oidc");
    expect(resolveAuthMode({ NODE_ENV: "development", NEXT_PUBLIC_AUTH_MODE: "magic" }, "x").mode).toBe("disabled");
  });
});

describe("account roles", () => {
  const owner = "owner@example.com";
  it("gives the owner email the owner role, case-insensitively", () => {
    expect(roleForAccount({ email: "Owner@Example.com", emailVerified: true }, owner, null)).toBe("owner");
  });
  it("refuses unverified emails", () => {
    expect(roleForAccount({ email: owner, emailVerified: false }, owner, null)).toBeNull();
    expect(roleForAccount({ email: null, emailVerified: true }, owner, null)).toBeNull();
  });
  it("uses assigned roles, never owner, and defaults to learner", () => {
    expect(roleForAccount({ email: "r@example.com", emailVerified: true }, owner, "reviewer")).toBe("reviewer");
    expect(roleForAccount({ email: "x@example.com", emailVerified: true }, owner, "owner")).toBe("learner");
    expect(roleForAccount({ email: "x@example.com", emailVerified: true }, owner, undefined)).toBe("learner");
    expect(roleForAccount({ email: "x@example.com", emailVerified: true }, "", "author")).toBe("author");
  });
  it("builds a studio user with lower-case email and scope", () => {
    const u = toStudioUser({ uid: "u1", email: "A.B@Example.com", emailVerified: true, displayName: "Ada Byron" }, "learner");
    expect(u).toMatchObject({ id: "u1", email: "a.b@example.com", avatarInitials: "AB", subdomainScope: "learn.mostafaelsheikh.com" });
  });
});

describe("RBAC matrix", () => {
  it("lets only owner and reviewer approve human-supervised", () => {
    const approvers = Object.values(DEMO_USERS).filter((u) => hasPermission(u.role, "governance:approve_human")).map((u) => u.role);
    expect(approvers.sort()).toEqual(["owner", "reviewer"]);
  });
  it("keeps learners read-and-submit only", () => {
    expect(hasPermission("learner", "course:write")).toBe(false);
    expect(hasPermission("learner", "bundle:export")).toBe(false);
    expect(hasPermission("learner", "concept:submit")).toBe(true);
  });
});

describe("review sign-offs", () => {
  const course: Course = JSON.parse(JSON.stringify(DEFAULT_COURSES[0]));
  const lesson = course.lessons[0];
  const reviewer = DEMO_USERS.reviewer;
  const approved = applyLessonGovernance(null, { ...lesson, contentSource: "human-supervised", reviewerSignoff: undefined }, reviewer, "2026-12-21T10:00:00Z").lesson;
  const signedCourse: Course = { ...course, lessons: [approved, ...course.lessons.slice(1)] };

  it("records a sign-off only for the approver's own approvals", async () => {
    expect(await signoffsToWrite(signedCourse, DEMO_USERS.author, {})).toEqual([]);
    const records = await signoffsToWrite(signedCourse, reviewer, {});
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ lessonId: approved.id, approvedBy: reviewer.email });
    expect(records[0].contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("keeps a matching sign-off and demotes missing or stale ones", async () => {
    const [record] = await signoffsToWrite(signedCourse, reviewer, {});
    const store: Record<string, SignoffRecord> = { [record.lessonId]: record };

    const ok = await applySignoffs([signedCourse], store);
    expect(ok.courses[0].lessons[0].contentSource).toBe("human-supervised");
    expect(ok.demotedLessonIds).toEqual([]);

    const missing = await applySignoffs([signedCourse], {});
    expect(missing.courses[0].lessons[0].contentSource).toBe("ai-generated");
    expect(missing.courses[0].lessons[0].reviewerSignoff).toBeUndefined();

    // Content changed behind the reviewer's back (for example a direct database write).
    const tampered: Course = { ...signedCourse, lessons: [{ ...approved, summary: "changed" }, ...signedCourse.lessons.slice(1)] };
    const stale = await applySignoffs([tampered], store);
    expect(stale.demotedLessonIds).toEqual([approved.id]);
  });

  it("hashes content independent of key order and review fields", async () => {
    const reordered = Object.fromEntries(Object.entries(approved).reverse()) as typeof approved;
    expect(await lessonContentHash(reordered)).toBe(await lessonContentHash(approved));
    expect(await lessonContentHash({ ...approved, contentSource: "ai-generated", reviewerSignoff: undefined })).toBe(
      await lessonContentHash(approved)
    );
  });
});
