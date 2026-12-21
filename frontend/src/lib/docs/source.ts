import type { AuthMode } from "@/lib/session/authMode";

export interface DocsBundle {
  /** Markdown by page slug (file name without .md). */
  pages: Record<string, string>;
  publishedAt: string | null;
  commit: string | null;
  origin: "firestore" | "development";
}

export const DOCS_COLLECTION = "docs_pages";

/**
 * Loads the documentation wiki. In production it comes only from Firestore `docs_pages`,
 * which the rules let only the owner read, so the content is never part of the static site.
 * In `next dev` it falls back to reading docs/ directly.
 */
export async function loadDocs(mode: AuthMode | "disabled"): Promise<DocsBundle> {
  if (mode === "firebase") {
    const bundle = await loadFromFirestore();
    if (Object.keys(bundle.pages).length > 0) return bundle;
  }
  if (process.env.NODE_ENV === "development") {
    const { devDocsPages } = await import("./devDocs");
    return { pages: devDocsPages(), publishedAt: null, commit: null, origin: "development" };
  }
  if (mode === "firebase") {
    throw new Error("No documentation has been published yet. Run `npm run docs:publish` in firebase/.");
  }
  throw new Error("The documentation is served through Firebase sign-in. Set NEXT_PUBLIC_AUTH_MODE=firebase.");
}

async function loadFromFirestore(): Promise<DocsBundle> {
  const [{ getFirebaseServices }, { collection, getDocs }] = await Promise.all([
    import("@/lib/session/firebaseClient"),
    import("firebase/firestore"),
  ]);
  const services = getFirebaseServices();
  if (!services) throw new Error("Firebase is not configured.");
  const snap = await getDocs(collection(services.db, DOCS_COLLECTION));
  const pages: Record<string, string> = {};
  let publishedAt: string | null = null;
  let commit: string | null = null;
  for (const d of snap.docs) {
    const data = d.data() as { markdown?: unknown; publishedAt?: unknown; commit?: unknown };
    if (typeof data.markdown === "string") pages[d.id] = data.markdown;
    if (typeof data.publishedAt === "string") publishedAt = data.publishedAt;
    if (typeof data.commit === "string") commit = data.commit;
  }
  return { pages, publishedAt, commit, origin: "firestore" };
}
