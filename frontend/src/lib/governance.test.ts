import { describe, expect, it } from "vitest";
import { DEMO_USERS } from "@/lib/auth";
import { DEFAULT_COURSES } from "@/lib/defaults";
import type { Lesson } from "@/types/course";
import { applyLessonGovernance } from "./governance";

const reviewed = DEFAULT_COURSES[0].lessons[0];
const draft: Lesson = { ...reviewed, contentSource: "ai-generated", reviewerSignoff: undefined };
const NOW = "2026-12-21T10:00:00Z";

describe("lesson governance", () => {
  it("only owner and reviewer can approve human-supervised, and approval records a sign-off", () => {
    for (const role of ["owner", "reviewer"] as const) {
      const r = applyLessonGovernance(draft, { ...draft, contentSource: "human-supervised" }, DEMO_USERS[role], NOW);
      expect(r.lesson.contentSource).toBe("human-supervised");
      expect(r.lesson.reviewerSignoff).toEqual({ approvedBy: DEMO_USERS[role].email, approvedAt: NOW });
    }
    for (const role of ["author", "ai_pipeline", "learner"] as const) {
      const r = applyLessonGovernance(draft, { ...draft, contentSource: "human-supervised" }, DEMO_USERS[role], NOW);
      expect(r.lesson.contentSource, role).toBe("ai-generated");
      expect(r.lesson.reviewerSignoff, role).toBeUndefined();
      expect(r.notice, role).not.toBeNull();
    }
  });

  it("an author's edit to reviewed content sends it back for review", () => {
    const r = applyLessonGovernance(reviewed, { ...reviewed, summary: "changed" }, DEMO_USERS.author, NOW);
    expect(r.lesson.contentSource).toBe("ai-generated");
    expect(r.lesson.reviewerSignoff).toBeUndefined();
    expect(r.lesson.summary).toBe("changed");
  });

  it("a reviewer's content edit becomes their own sign-off", () => {
    const r = applyLessonGovernance(reviewed, { ...reviewed, summary: "fixed typo" }, DEMO_USERS.reviewer, NOW);
    expect(r.lesson.contentSource).toBe("human-supervised");
    expect(r.lesson.reviewerSignoff).toEqual({ approvedBy: DEMO_USERS.reviewer.email, approvedAt: NOW });
  });

  it("saving unchanged reviewed content keeps the original sign-off", () => {
    const r = applyLessonGovernance(reviewed, { ...reviewed }, DEMO_USERS.reviewer, NOW);
    expect(r.lesson.reviewerSignoff).toEqual(reviewed.reviewerSignoff);
  });

  it("AI pipeline output is always AI-generated", () => {
    const r = applyLessonGovernance(null, { ...reviewed }, DEMO_USERS.ai_pipeline, NOW);
    expect(r.lesson.contentSource).toBe("ai-generated");
    expect(r.lesson.reviewerSignoff).toBeUndefined();
  });

  it("switching to AI-generated drops the sign-off", () => {
    const r = applyLessonGovernance(reviewed, { ...reviewed, contentSource: "ai-generated" }, DEMO_USERS.owner, NOW);
    expect(r.lesson.reviewerSignoff).toBeUndefined();
  });
});
