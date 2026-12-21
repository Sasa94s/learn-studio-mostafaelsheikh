import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import type { StudioUser } from "@/types/auth";
import type { ReviewComment, ReviewDecision, ReviewLink } from "@/types/review";
import { REVIEW_STAFF, isLinkActive } from "@/lib/review/comments";
import { buildReviewBundle, type ReviewBundle } from "@/lib/review/bundle";
import { assertSavableComment, sortDecisions, sortLinks, type CommentPatch, type ReviewStore } from "@/lib/review/store";

/**
 * Review data in Firestore (see firestore.rules):
 * - lesson_reviews/{lessonId}/comments/{id}: time-pinned comments and replies, read live.
 * - lesson_reviews/{lessonId}/decisions/{id}: owner and reviewer verdicts, never edited.
 * - lesson_reviews/{lessonId}/guests/{email}: who opened a review link for the lesson.
 * - review_links/{token}: the links; expiresAt is a Timestamp so the rules can compare it.
 */
export class FirestoreReviewStore implements ReviewStore {
  readonly supportsLinks = true;
  // The rules only accept comments in the signed-in person's own name, so others' comments
  // from a file cannot be written here; import is for the offline app.
  readonly supportsImport = false;
  constructor(
    private db: Firestore,
    private user: StudioUser
  ) {}

  private comments(lessonId: string) {
    return collection(this.db, "lesson_reviews", lessonId, "comments");
  }

  watchComments(lessonId: string, onChange: (comments: ReviewComment[]) => void, onError?: (e: Error) => void): () => void {
    return onSnapshot(
      this.comments(lessonId),
      (snap) => onChange(snap.docs.map((d) => d.data() as ReviewComment)),
      (e) => onError?.(e)
    );
  }

  async addComment(input: ReviewComment): Promise<void> {
    const comment = assertSavableComment(input);
    await setDoc(doc(this.comments(comment.lessonId), comment.id), comment);
  }

  async updateComment(lessonId: string, id: string, patch: CommentPatch): Promise<void> {
    const ref = doc(this.comments(lessonId), id);
    if ("status" in patch && patch.status === "open") {
      await updateDoc(ref, { status: "open", resolvedBy: deleteField(), resolvedAt: deleteField() });
      return;
    }
    await updateDoc(ref, { ...patch });
  }

  async deleteComment(lessonId: string, id: string): Promise<void> {
    const replies = await getDocs(query(this.comments(lessonId), where("parentId", "==", id)));
    if (replies.empty) {
      await deleteDoc(doc(this.comments(lessonId), id));
      return;
    }
    const batch = writeBatch(this.db);
    replies.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(this.comments(lessonId), id));
    await batch.commit();
  }

  async listLinks(lessonId: string): Promise<ReviewLink[]> {
    if (!REVIEW_STAFF.includes(this.user.role)) return [];
    const snap = await getDocs(query(collection(this.db, "review_links"), where("lessonId", "==", lessonId)));
    return sortLinks(snap.docs.map((d) => fromStoredLink(d.data())));
  }

  async createLink(link: ReviewLink): Promise<void> {
    await setDoc(doc(this.db, "review_links", link.id), toStoredLink(link));
  }

  async revokeLink(id: string): Promise<void> {
    await updateDoc(doc(this.db, "review_links", id), { revoked: true });
  }

  async openLink(id: string): Promise<ReviewLink | null> {
    const snap = await getDoc(doc(this.db, "review_links", id));
    if (!snap.exists()) return null;
    const link = fromStoredLink(snap.data());
    // Staff read the lesson's review anyway; a guest records the link so the rules let them in.
    if (!REVIEW_STAFF.includes(this.user.role) && isLinkActive(link)) {
      await setDoc(doc(this.db, "lesson_reviews", link.lessonId, "guests", this.user.email), {
        email: this.user.email,
        linkId: link.id,
        joinedAt: new Date().toISOString(),
      });
    }
    return link;
  }

  async exportReview(lessonId: string): Promise<ReviewBundle> {
    const [comments, decisions] = await Promise.all([
      getDocs(this.comments(lessonId)).then((s) => s.docs.map((d) => d.data() as ReviewComment)),
      this.listDecisions(lessonId),
    ]);
    return buildReviewBundle(lessonId, comments, decisions);
  }

  async importReview(): Promise<{ added: number; updated: number }> {
    throw new Error("Importing review files works in the offline app.");
  }

  async listDecisions(lessonId: string): Promise<ReviewDecision[]> {
    const snap = await getDocs(collection(this.db, "lesson_reviews", lessonId, "decisions"));
    return sortDecisions(snap.docs.map((d) => d.data() as ReviewDecision));
  }

  async addDecision(decision: ReviewDecision): Promise<void> {
    await setDoc(doc(this.db, "lesson_reviews", decision.lessonId, "decisions", decision.id), decision);
  }
}

export function toStoredLink(link: ReviewLink): Record<string, unknown> {
  return { ...link, expiresAt: Timestamp.fromDate(new Date(link.expiresAt)) };
}

export function fromStoredLink(data: Record<string, unknown>): ReviewLink {
  const exp = data.expiresAt;
  const expiresAt = exp instanceof Timestamp ? exp.toDate().toISOString() : String(exp);
  return { ...(data as unknown as ReviewLink), expiresAt };
}
