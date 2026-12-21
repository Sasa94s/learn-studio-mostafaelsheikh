// Publishes the documentation wiki (docs/*.md) to Firestore `docs_pages`, where only the
// signed-in owner can read it (see firestore.rules). The studio's /docs page reads it from
// there, so the docs never ship in the public static build.
//
// Usage (from firebase/):
//   FIREBASE_PROJECT=<project-id> npm run docs:publish
// Credentials: Application Default Credentials, for example
//   gcloud auth application-default login
// or GOOGLE_APPLICATION_CREDENTIALS=<service-account.json>.
// Local emulator: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_PROJECT=demo-learn-studio npm run docs:publish
// Add --dry-run to list what would change without writing.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const HERE = dirname(fileURLToPath(import.meta.url));
const DOCS = join(HERE, "..", "docs");
const COLLECTION = "docs_pages";
const MAX_BYTES = 900 * 1024; // Firestore documents are capped at 1 MiB.

const projectId = process.env.FIREBASE_PROJECT;
if (!projectId) {
  console.error("Set FIREBASE_PROJECT to the Firebase project id.");
  process.exit(1);
}
const dryRun = process.argv.includes("--dry-run");

function commit() {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: HERE, encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

const files = readdirSync(DOCS).filter((f) => f.endsWith(".md")).sort();
const publishedAt = new Date().toISOString();
const rev = commit();
const pages = files.map((file) => {
  const markdown = readFileSync(join(DOCS, file), "utf8");
  if (Buffer.byteLength(markdown, "utf8") > MAX_BYTES) {
    throw new Error(`${file} is too large for one Firestore document; split the page.`);
  }
  return { slug: file.slice(0, -3), markdown, publishedAt, commit: rev };
});

const db = getFirestore(initializeApp({ projectId }));
const existing = (await db.collection(COLLECTION).listDocuments()).map((d) => d.id);
const keep = new Set(pages.map((p) => p.slug));
const stale = existing.filter((id) => !keep.has(id));

console.log(`${dryRun ? "Would publish" : "Publishing"} ${pages.length} pages to ${projectId}/${COLLECTION} (commit ${rev}).`);
if (stale.length) console.log(`${dryRun ? "Would remove" : "Removing"}: ${stale.join(", ")}`);
if (dryRun) process.exit(0);

const batch = db.batch();
for (const p of pages) batch.set(db.collection(COLLECTION).doc(p.slug), p);
for (const id of stale) batch.delete(db.collection(COLLECTION).doc(id));
await batch.commit();
console.log("Done.");
