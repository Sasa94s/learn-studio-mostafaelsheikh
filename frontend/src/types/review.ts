import type { UserRole } from "./auth";

/**
 * Where a review comment points. Times are whole milliseconds.
 *
 * When the lesson has a timeline (lesson.video, src/lib/timeline/), the comment is pinned to a
 * scene: `sceneId` + `sceneTimeMs` (from the scene start, like clip times), plus the track and
 * clip under the playhead. That survives edits to earlier scenes. `timeMs` is always the lesson
 * time when the comment was written; it is used when the scene is gone, and for lessons with no
 * timeline yet, where the video concept's script segment stands in for the clip.
 */
export interface ReviewAnchor {
  /** Lesson time when the comment was written. */
  timeMs: number;
  /** End of a range comment, in lesson time; missing for a comment on one moment. */
  endMs?: number;
  sceneId?: string;
  /** From the start of the scene. Set together with sceneId. */
  sceneTimeMs?: number;
  conceptId?: string;
  segmentId?: string;
  trackId?: string;
  clipId?: string;
}

export type ReviewCommentStatus = "open" | "resolved";

/** Who wrote a comment. A guest signed in and opened a review link; they have no studio role. */
export type ReviewAuthorRole = UserRole | "guest";

export interface ReviewComment {
  id: string;
  lessonId: string;
  anchor: ReviewAnchor;
  body: string;
  authorEmail: string;
  authorName: string;
  authorRole: ReviewAuthorRole;
  createdAt: string;
  editedAt?: string;
  /** Set on a reply; replies share the parent's anchor. */
  parentId?: string;
  status: ReviewCommentStatus;
  resolvedBy?: string;
  resolvedAt?: string;
  /** The review link a guest used to write this comment. */
  viaLink?: string;
}

/**
 * A link that lets someone without a studio role review one lesson: they sign in, open the
 * link, watch and leave time-pinned comments. A link never lets anyone approve.
 */
export interface ReviewLink {
  /** Random, unguessable token; also the link's document id. */
  id: string;
  lessonId: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  revoked: boolean;
  /** False makes the link view-only. */
  canComment: boolean;
}

export type ReviewDecisionKind = "approved" | "changes_requested";

/**
 * A reviewer's verdict on a lesson, kept as a log. "approved" goes with the بإشراف مصطفى
 * sign-off in lesson_signoffs, which stays the only thing that shows the badge.
 */
export interface ReviewDecision {
  id: string;
  lessonId: string;
  decision: ReviewDecisionKind;
  by: string;
  at: string;
  /** SHA-256 of the lesson content the decision was made on. */
  contentHash: string;
  note: string;
}
