// Firestore rules tests. Run with: npm run test:rules (from firebase/), which starts the emulator.
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, it } from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, getDocs, collection, query, where, updateDoc } from "firebase/firestore";

const OWNER = "owner@example.test";
const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8").replaceAll("<OWNER_EMAIL>", OWNER);

let env;
const as = (email, verified = true) => env.authenticatedContext(email, { email, email_verified: verified }).firestore();
const HASH = "a".repeat(64);

before(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-learn-studio", firestore: { rules, host: "127.0.0.1", port: 8080 } });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "studio_roles", "rev@example.test"), { role: "reviewer" });
    await setDoc(doc(db, "studio_roles", "author@example.test"), { role: "author" });
    await setDoc(doc(db, "studio_roles", "bot@example.test"), { role: "ai_pipeline" });
    await setDoc(doc(db, "courses", "c1"), { id: "c1", lessons: [] });
    await setDoc(doc(db, "submissions", "s1"), { id: "s1", learnerEmail: "l1@example.test", status: "submitted", notes: "" });
  });
});

describe("roles", () => {
  it("only the owner assigns roles, and never owner", async () => {
    await assertSucceeds(setDoc(doc(as(OWNER), "studio_roles", "new@example.test"), { role: "author" }));
    await assertFails(setDoc(doc(as(OWNER), "studio_roles", "new@example.test"), { role: "owner" }));
    await assertFails(setDoc(doc(as("rev@example.test"), "studio_roles", "rev@example.test"), { role: "author" }));
    await assertFails(setDoc(doc(as("l1@example.test"), "studio_roles", "l1@example.test"), { role: "reviewer" }));
  });
  it("users read their own role only", async () => {
    await assertSucceeds(getDoc(doc(as("rev@example.test"), "studio_roles", "rev@example.test")));
    await assertFails(getDoc(doc(as("rev@example.test"), "studio_roles", "author@example.test")));
  });
  it("an unverified owner email is not the owner", async () => {
    await assertFails(setDoc(doc(as(OWNER, false), "studio_roles", "x@example.test"), { role: "author" }));
  });
});

describe("courses and presets", () => {
  it("learners read courses but cannot write them", async () => {
    await assertSucceeds(getDoc(doc(as("l1@example.test"), "courses", "c1")));
    await assertFails(setDoc(doc(as("l1@example.test"), "courses", "c1"), { id: "c1", lessons: [] }));
  });
  it("authors and the AI pipeline write courses", async () => {
    await assertSucceeds(setDoc(doc(as("author@example.test"), "courses", "c1"), { id: "c1", lessons: [] }));
    await assertSucceeds(setDoc(doc(as("bot@example.test"), "courses", "c2"), { id: "c2", lessons: [] }));
  });
  it("learners cannot read presets; reviewers cannot write them", async () => {
    await assertFails(getDocs(collection(as("l1@example.test"), "presets")));
    await assertFails(setDoc(doc(as("rev@example.test"), "presets", "p1"), { id: "p1" }));
    await assertSucceeds(setDoc(doc(as("author@example.test"), "presets", "p1"), { id: "p1" }));
  });
});

describe("human-supervised sign-offs", () => {
  const signoff = (by) => ({ lessonId: "l1", approvedBy: by, approvedAt: "2026-12-21T10:00:00Z", contentHash: HASH });
  it("owner and reviewer sign off in their own name", async () => {
    await assertSucceeds(setDoc(doc(as("rev@example.test"), "lesson_signoffs", "l1"), signoff("rev@example.test")));
    await assertSucceeds(setDoc(doc(as(OWNER), "lesson_signoffs", "l1"), signoff(OWNER)));
  });
  it("nobody signs off in someone else's name", async () => {
    await assertFails(setDoc(doc(as("rev@example.test"), "lesson_signoffs", "l1"), signoff(OWNER)));
  });
  it("authors and the AI pipeline cannot sign off", async () => {
    await assertFails(setDoc(doc(as("author@example.test"), "lesson_signoffs", "l1"), signoff("author@example.test")));
    await assertFails(setDoc(doc(as("bot@example.test"), "lesson_signoffs", "l1"), signoff("bot@example.test")));
  });
});

describe("submissions", () => {
  const sub = (id, email) => ({ id, learnerEmail: email, status: "submitted", notes: "hi", courseId: "c1", lessonId: "l1" });
  it("learners submit only as themselves", async () => {
    await assertSucceeds(setDoc(doc(as("l2@example.test"), "submissions", "s2"), sub("s2", "l2@example.test")));
    await assertFails(setDoc(doc(as("l2@example.test"), "submissions", "s3"), sub("s3", "l1@example.test")));
  });
  it("learners read only their own submissions", async () => {
    const db = as("l2@example.test");
    await assertFails(getDoc(doc(db, "submissions", "s1")));
    await assertSucceeds(getDocs(query(collection(db, "submissions"), where("learnerEmail", "==", "l2@example.test"))));
    await assertFails(getDocs(collection(db, "submissions")));
  });
  it("reviewers mark submissions reviewed; learners cannot", async () => {
    await assertSucceeds(updateDoc(doc(as("rev@example.test"), "submissions", "s1"), { status: "reviewed" }));
    await assertFails(updateDoc(doc(as("l1@example.test"), "submissions", "s1"), { status: "reviewed" }));
  });
});

describe("documentation pages", () => {
  it("only the signed-in owner reads them, and nobody writes them from a client", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "docs_pages", "README"), { slug: "README", markdown: "# Docs" });
    });
    await assertSucceeds(getDoc(doc(as(OWNER), "docs_pages", "README")));
    await assertSucceeds(getDocs(collection(as(OWNER), "docs_pages")));
    await assertFails(getDoc(doc(as(OWNER, false), "docs_pages", "README")));
    await assertFails(getDoc(doc(as("rev@example.test"), "docs_pages", "README")));
    await assertFails(getDoc(doc(as("author@example.test"), "docs_pages", "README")));
    await assertFails(getDoc(doc(as("l1@example.test"), "docs_pages", "README")));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "docs_pages", "README")));
    await assertFails(setDoc(doc(as(OWNER), "docs_pages", "README"), { slug: "README", markdown: "x" }));
  });
});
