import type { ReviewComment, ReviewDecision, ReviewLink } from "@/types/review";
import { validateComment } from "./comments";

/** A change to a comment: new words from its author, or resolve and reopen. */
export type CommentPatch =
  | { body: string; editedAt: string }
  | { status: "resolved"; resolvedBy: string; resolvedAt: string }
  | { status: "open" };

/**
 * Where review comments, links and verdicts are kept. Demo mode uses this browser's
 * localStorage; Firebase sign-in uses Firestore (session/firestoreReviewStore.ts), where
 * comments arrive live for everyone looking at the lesson.
 */
export interface ReviewStore {
  /** Calls back with the lesson's comments now and after every change; returns a stop function. */
  watchComments(lessonId: string, onChange: (comments: ReviewComment[]) => void, onError?: (e: Error) => void): () => void;
  addComment(comment: ReviewComment): Promise<void>;
  updateComment(lessonId: string, id: string, patch: CommentPatch): Promise<void>;
  deleteComment(lessonId: string, id: string): Promise<void>;
  listLinks(lessonId: string): Promise<ReviewLink[]>;
  createLink(link: ReviewLink): Promise<void>;
  revokeLink(id: string): Promise<void>;
  /** Opens a review link: returns it and records the visitor's access, or null when it is gone. */
  openLink(id: string): Promise<ReviewLink | null>;
  listDecisions(lessonId: string): Promise<ReviewDecision[]>;
  addDecision(decision: ReviewDecision): Promise<void>;
}

export function assertSavableComment(comment: ReviewComment): ReviewComment {
  const problems = validateComment(comment);
  if (problems.length) throw new Error(problems.join(" "));
  return JSON.parse(JSON.stringify(comment)) as ReviewComment;
}

export function sortLinks(links: ReviewLink[]): ReviewLink[] {
  return [...links].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function sortDecisions(decisions: ReviewDecision[]): ReviewDecision[] {
  return [...decisions].sort((a, b) => b.at.localeCompare(a.at));
}

export const REVIEWS_KEY = "me_learn_studio_reviews_v1";

interface LocalData {
  comments: ReviewComment[];
  links: ReviewLink[];
  decisions: ReviewDecision[];
}

/** Demo storage in localStorage; other tabs of the same browser see changes too. */
export class LocalReviewStore implements ReviewStore {
  private listeners = new Set<() => void>();

  constructor(private storage: Storage | null = typeof window === "undefined" ? null : window.localStorage) {}

  private read(): LocalData {
    try {
      const raw = this.storage?.getItem(REVIEWS_KEY);
      const data = raw ? (JSON.parse(raw) as Partial<LocalData>) : {};
      return { comments: data.comments ?? [], links: data.links ?? [], decisions: data.decisions ?? [] };
    } catch {
      return { comments: [], links: [], decisions: [] };
    }
  }

  private write(data: LocalData): void {
    this.storage?.setItem(REVIEWS_KEY, JSON.stringify(data));
    this.listeners.forEach((l) => l());
  }

  watchComments(lessonId: string, onChange: (comments: ReviewComment[]) => void): () => void {
    const emit = () => onChange(this.read().comments.filter((c) => c.lessonId === lessonId));
    const onStorage = (e: StorageEvent) => {
      if (e.key === REVIEWS_KEY) emit();
    };
    this.listeners.add(emit);
    if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
    emit();
    return () => {
      this.listeners.delete(emit);
      if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
    };
  }

  async addComment(input: ReviewComment): Promise<void> {
    const comment = assertSavableComment(input);
    const data = this.read();
    this.write({ ...data, comments: [...data.comments.filter((c) => c.id !== comment.id), comment] });
  }

  async updateComment(lessonId: string, id: string, patch: CommentPatch): Promise<void> {
    const data = this.read();
    const comments = data.comments.map((c) => {
      if (c.id !== id || c.lessonId !== lessonId) return c;
      const next = { ...c, ...patch } as ReviewComment;
      if ("status" in patch && patch.status === "open") {
        delete next.resolvedBy;
        delete next.resolvedAt;
      }
      return assertSavableComment(next);
    });
    this.write({ ...data, comments });
  }

  async deleteComment(lessonId: string, id: string): Promise<void> {
    const data = this.read();
    // Replies go with their comment.
    this.write({ ...data, comments: data.comments.filter((c) => c.lessonId !== lessonId || (c.id !== id && c.parentId !== id)) });
  }

  async listLinks(lessonId: string): Promise<ReviewLink[]> {
    return sortLinks(this.read().links.filter((l) => l.lessonId === lessonId));
  }

  async createLink(link: ReviewLink): Promise<void> {
    const data = this.read();
    this.write({ ...data, links: [...data.links, link] });
  }

  async revokeLink(id: string): Promise<void> {
    const data = this.read();
    this.write({ ...data, links: data.links.map((l) => (l.id === id ? { ...l, revoked: true } : l)) });
  }

  async openLink(id: string): Promise<ReviewLink | null> {
    return this.read().links.find((l) => l.id === id) ?? null;
  }

  async listDecisions(lessonId: string): Promise<ReviewDecision[]> {
    return sortDecisions(this.read().decisions.filter((d) => d.lessonId === lessonId));
  }

  async addDecision(decision: ReviewDecision): Promise<void> {
    const data = this.read();
    this.write({ ...data, decisions: [...data.decisions, decision] });
  }
}
