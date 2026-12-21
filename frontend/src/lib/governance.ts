import type { ContentSourceType } from "@/types/blueprint";
import type { Lesson } from "@/types/course";
import type { StudioUser } from "@/types/auth";
import { hasPermission } from "@/lib/auth";
import { sameLessonContent } from "@/lib/lessonContent";

export interface GovernanceResult {
  lesson: Lesson;
  /** Set when the change was adjusted; show it to the user. */
  notice: string | null;
}

export function stripReview(lesson: Lesson): Lesson {
  const { reviewerSignoff: _drop, ...rest } = lesson;
  void _drop;
  return { ...rest, contentSource: "ai-generated" };
}

/** Whether the user may approve (or keep) the human-supervised label. */
export function canApproveHuman(user: StudioUser): boolean {
  return hasPermission(user.role, "governance:approve_human");
}

/**
 * Applies content-source governance to a lesson edit.
 *
 * - Only owner or reviewer can set human-supervised; doing so records their sign-off.
 * - The AI pipeline's lessons are always AI-generated.
 * - When anyone else edits a human-supervised lesson, it becomes an unreviewed draft again
 *   (AI-generated, sign-off removed) until an owner or reviewer approves it.
 */
export function applyLessonGovernance(
  prev: Lesson | null,
  next: Lesson,
  user: StudioUser,
  now: string = new Date().toISOString()
): GovernanceResult {
  const approver = canApproveHuman(user);

  if (user.role === "ai_pipeline") {
    if (next.contentSource === "human-supervised" || next.reviewerSignoff) {
      return { lesson: stripReview(next), notice: "AI pipeline lessons are always labelled مولّد بالذكاء الاصطناعي." };
    }
    return { lesson: next, notice: null };
  }

  const wantsHuman = next.contentSource === "human-supervised";
  const wasHuman = prev?.contentSource === "human-supervised";

  if (wantsHuman && !approver) {
    if (wasHuman && prev) {
      // A non-approver edited reviewed content: it needs review again.
      return {
        lesson: stripReview(next),
        notice: "Edited after review: the lesson is back to مولّد بالذكاء الاصطناعي until an owner or reviewer approves it.",
      };
    }
    return { lesson: stripReview(next), notice: "Only an owner or reviewer can approve بإشراف مصطفى." };
  }

  if (wantsHuman && approver) {
    // Keep an earlier sign-off only when the approved content is unchanged; otherwise this
    // approver is signing off on the new content.
    const keep = wasHuman && prev && next.reviewerSignoff?.approvedBy && sameLessonContent(prev, next);
    const signoff = keep && next.reviewerSignoff ? next.reviewerSignoff : { approvedBy: user.email, approvedAt: now };
    return { lesson: { ...next, reviewerSignoff: signoff }, notice: wasHuman ? null : `Approved as بإشراف مصطفى by ${user.email}.` };
  }

  // AI-generated: never carries a sign-off.
  if (next.reviewerSignoff) return { lesson: stripReview(next), notice: null };
  return { lesson: next, notice: null };
}

/** New lessons start as unreviewed drafts. */
export const NEW_LESSON_SOURCE: ContentSourceType = "ai-generated";
