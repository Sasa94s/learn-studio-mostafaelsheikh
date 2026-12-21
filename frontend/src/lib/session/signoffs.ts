import type { Course, Lesson } from "@/types/course";
import type { StudioUser } from "@/types/auth";
import { hasPermission } from "@/lib/auth";
import { stripReview } from "@/lib/governance";
import { lessonContentText } from "@/lib/lessonContent";

/**
 * Review sign-offs stored apart from the course, where only an owner or reviewer can write
 * (see firestore.rules). A lesson shows بإشراف مصطفى only when a sign-off exists for it,
 * matches its reviewerSignoff, and was made for exactly this content. Anything else is shown
 * as مولّد بالذكاء الاصطناعي, so a direct write to the course document cannot fake approval.
 */
export interface SignoffRecord {
  lessonId: string;
  approvedBy: string;
  approvedAt: string;
  contentHash: string;
}

/** SHA-256 of the lesson's content, leaving out the review fields themselves. */
export async function lessonContentHash(lesson: Lesson): Promise<string> {
  const bytes = new TextEncoder().encode(lessonContentText(lesson));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface VerifiedCourses {
  courses: Course[];
  /** Lessons shown as AI-generated because their sign-off was missing or stale. */
  demotedLessonIds: string[];
}

export async function applySignoffs(courses: Course[], signoffs: Record<string, SignoffRecord>): Promise<VerifiedCourses> {
  const demoted: string[] = [];
  const out: Course[] = [];
  for (const course of courses) {
    const lessons: Lesson[] = [];
    for (const lesson of course.lessons) {
      if (lesson.contentSource !== "human-supervised") {
        lessons.push(lesson.reviewerSignoff ? stripReview(lesson) : lesson);
        continue;
      }
      const record = signoffs[lesson.id];
      const valid =
        !!record &&
        !!lesson.reviewerSignoff &&
        record.approvedBy === lesson.reviewerSignoff.approvedBy &&
        record.approvedAt === lesson.reviewerSignoff.approvedAt &&
        record.contentHash === (await lessonContentHash(lesson));
      if (valid) lessons.push(lesson);
      else {
        demoted.push(lesson.id);
        lessons.push(stripReview(lesson));
      }
    }
    out.push({ ...course, lessons });
  }
  return { courses: out, demotedLessonIds: demoted };
}

/** Sign-offs this user should record after saving a course: their own new approvals only. */
export async function signoffsToWrite(
  course: Course,
  user: StudioUser,
  existing: Record<string, SignoffRecord>
): Promise<SignoffRecord[]> {
  if (!hasPermission(user.role, "governance:approve_human")) return [];
  const records: SignoffRecord[] = [];
  for (const lesson of course.lessons) {
    const s = lesson.reviewerSignoff;
    if (lesson.contentSource !== "human-supervised" || !s || s.approvedBy !== user.email) continue;
    const contentHash = await lessonContentHash(lesson);
    const prev = existing[lesson.id];
    if (prev && prev.approvedAt === s.approvedAt && prev.contentHash === contentHash && prev.approvedBy === s.approvedBy) continue;
    records.push({ lessonId: lesson.id, approvedBy: s.approvedBy, approvedAt: s.approvedAt, contentHash });
  }
  return records;
}
